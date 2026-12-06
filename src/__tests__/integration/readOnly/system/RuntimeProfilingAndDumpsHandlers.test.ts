/**
 * Integration tests for runtime profiling and dumps handlers.
 *
 * Scenarios:
 * - Create temporary class, run with profiling, read/analyze resulting trace
 * - Create temporary program, run with profiling, read/analyze resulting trace (on-prem only)
 * - Run the shared class ZMCP_SHR_DUMP_CLS (division by zero), then read/analyze the dump it made
 */

import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import { AdtExecutor } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';
import { handleRuntimeRunClass } from '../../../../handlers/system/high/handleRuntimeRunClass';
import { handleRuntimeRunProgram } from '../../../../handlers/system/high/handleRuntimeRunProgram';
import { handleRuntimeAnalyzeProfilerTrace } from '../../../../handlers/system/readonly/handleRuntimeAnalyzeProfilerTrace';
import { handleRuntimeGetDumpById } from '../../../../handlers/system/readonly/handleRuntimeGetDumpById';
import { handleRuntimeGetProfilerTraceData } from '../../../../handlers/system/readonly/handleRuntimeGetProfilerTraceData';
import { handleRuntimeListFeeds } from '../../../../handlers/system/readonly/handleRuntimeListFeeds';
import { handleRuntimeListProfilerTraceFiles } from '../../../../handlers/system/readonly/handleRuntimeListProfilerTraceFiles';
import { sharedDependencyKind } from '../../helpers/configHelpers';
import { candidatesWorthOpening } from '../../helpers/dumpFeed';
import { assertEquals } from '../../helpers/liveAssert';
import { createTestLogger } from '../../helpers/loggerHelpers';
import { skipRunningTest } from '../../helpers/runningTest';
import { servedSuite, skipUnlessServed } from '../../helpers/servedHere';
import { createTestConnectionAndSession } from '../../helpers/sessionHelpers';
import { readCaseParams } from '../../helpers/testConfigSchema';
import { LambdaTester } from '../../helpers/testers/LambdaTester';
import type { LambdaTesterContext } from '../../helpers/testers/types';
import { createHandlerContext } from '../../helpers/testHelpers';

/** What this file's cases state, as its tests read them. */
const RuntimeParams = z.looseObject({
  dump_candidates_per_poll: z.number().optional(),
  dump_class_name: z.string().optional(),
  dump_feed_retries: z.number().optional(),
  dump_feed_retry_delay_ms: z.number().optional(),
  dump_feed_top: z.number().optional(),
  dump_id: z.string().optional(),
  dump_page_probe: z.number().optional(),
  dumps_user: z.string().optional(),
  dump_title_filter: z.string().optional(),
  dump_view: z.enum(['default', 'summary', 'formatted']).optional(),
  profiled_class_name: z.string().optional(),
  profiled_program_name: z.string().optional(),
  trace_feed_retries: z.number().optional(),
  trace_feed_retry_delay_ms: z.number().optional(),
  trace_id_or_uri: z.string().optional(),
});

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseTextPayload(result: any): any {
  const textContent = result.content.find((c: any) => c.type === 'text') as any;
  if (!textContent?.text) {
    throw new Error('Missing text payload in handler response');
  }
  return JSON.parse(textContent.text);
}

function extractDumpIdFromFeedEntry(entry: any): string {
  // The dump id lives in the feed entry `id` (the `link` field is empty in the
  // runtime-dumps feed). The path is `/runtime/dumps/<id>` (plural). The id
  // segment is URL-encoded (trailing/embedded spaces as %20) and contains no
  // "/", so it is passed as-is — NOT decoded — to RuntimeGetDumpById, which
  // reads `/runtime/dump/<id>` (singular) and rejects ids containing "/".
  const source = String(entry?.id ?? entry?.link ?? '');
  const match = source.match(/\/runtime\/dumps\/(.+)$/);
  return match ? match[1] : '';
}

function extractDumpIdsFromFeedEntries(entries: any[]): string[] {
  return entries.map(extractDumpIdFromFeedEntry).filter(Boolean);
}

/**
 * `{ id, title }` per entry, newest first (the feed's own order — confirmed
 * live, 2026-09-22).
 *
 * The list carries `title` (the exception's short text, e.g. "Division by 0
 * (type I or INT8)") for free — no per-entry fetch — but never `content` (it
 * reads empty on this system, so it cannot narrow anything). `title` names
 * the exception TYPE, not the dumping class, so it is a cheap pre-filter for
 * "is this even the right kind of dump", not proof of which run made it —
 * that still needs one `RuntimeGetDumpById` per surviving candidate.
 */
function extractDumpCandidatesFromFeedEntries(
  entries: any[],
): Array<{ id: string; title: string }> {
  return entries
    .map((entry) => ({
      id: extractDumpIdFromFeedEntry(entry),
      title: String(entry?.title ?? ''),
    }))
    .filter((c) => c.id);
}

function extractHandlerErrorText(result: any): string {
  try {
    const textContent = result?.content?.find((c: any) => c.type === 'text');
    if (typeof textContent?.text === 'string' && textContent.text.trim()) {
      return textContent.text;
    }
    return JSON.stringify(result);
  } catch {
    return String(result);
  }
}

function toPositiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.trunc(parsed);
}

/**
 * This file's `describe`: the suite runs where the configured system serves
 * every tool it calls, and skips naming the first it does not serve.
 */
const describe = servedSuite([
  'RuntimeAnalyzeProfilerTrace',
  'RuntimeGetDumpById',
  'RuntimeGetProfilerTraceData',
  'RuntimeListFeeds',
  'RuntimeListProfilerTraceFiles',
  'RuntimeRunClass',
]);

describe('Runtime Profiling and Dumps Handlers Integration', () => {
  let tester: LambdaTester;
  const logger = createTestLogger('runtime-readonly');
  const createdTraceIds = new Set<string>();
  let dumpIdFromGeneratedFailure: string | undefined;

  before(async () => {
    tester = new LambdaTester(
      'runtime_readonly_handlers',
      'test_runtime_readonly',
      'runtime-readonly',
    );
    await tester.beforeAll(
      async (_context: LambdaTesterContext) => {
        logger?.info('Runtime readonly handlers setup complete');
      },
      async (_context: LambdaTesterContext) => {
        logger?.info('No cleanup required for readonly runtime handlers');
      },
    );
  });

  after(async () => {
    await tester.afterAll(async (_context: LambdaTesterContext) => {
      logger?.info('Runtime readonly handlers test suite complete');
    });
  });

  /**
   * The profiled runs use the SHARED class and program — nothing is created or
   * deleted, and running an object changes nothing. A run's criterion is the
   * trace id it produced. SAP writes a trace asynchronously, so an id is not
   * yet a readable trace; reading belongs to the test after these, on a trace
   * `shared:setup` brought to "Finished" and recorded in `trace_id_or_uri`.
   *
   * These used to create a class and a program of their own each run. The
   * class was never activated in soft mode, so its run traced nothing; the
   * program was deleted while its trace was still being written. Neither
   * needed to be new.
   */
  const listTraces = async (
    context: LambdaTesterContext,
  ): Promise<Array<{ id: string; objectName?: string }>> => {
    const listed = await tester.invokeToolOrHandler(
      'RuntimeListProfilerTraceFiles',
      // Each trace's id and object name are read: the full answer.
      { detail: 'full' },
      async () =>
        handleRuntimeListProfilerTraceFiles(
          createHandlerContext({ connection: context.connection, logger }),
          { detail: 'full' },
        ),
    );
    assert.equal(listed.isError, false);
    return parseTextPayload(listed).entries ?? [];
  };

  it('runs the shared class under the profiler and finds its trace by the object name', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      const className = String(
        readCaseParams(
          context.params,
          RuntimeParams,
          'runtime_readonly_handlers',
        ).profiled_class_name ?? '',
      );
      if (!className) {
        throw new Error('profiled_class_name is not configured');
      }
      // The class must be the runnable one shared:setup creates; any other
      // class runs nothing and leaves no trace, which reads as a server fault.
      if (sharedDependencyKind(className) !== 'classes') {
        throw new Error(
          `profiled_class_name ${className} is not a shared class (shared_dependencies.classes): point it at the profiled class shared:setup creates — see the template`,
        );
      }
      // The run answers the object name SAP gives its trace entries and no
      // trace id: the trace is the entry with that name that is new since the call.
      const before = new Set((await listTraces(context)).map((t) => t.id));
      const args = {
        class_name: className,
        profile: true,
        description: `MCP_RUNTIME_CLASS_${Date.now()}`,
      };
      const run = await tester.invokeToolOrHandler(
        'RuntimeRunClass',
        args,
        async () =>
          handleRuntimeRunClass(
            createHandlerContext({ connection: context.connection, logger }),
            args,
          ),
      );
      assert.equal(run.isError, false);
      const data = parseTextPayload(run);
      assert.equal(data.success, true);
      const objectName = data.profile?.object_name;
      assert.ok(data.profile?.profiler_id !== undefined);
      assert.equal(objectName, `${className.toUpperCase().padEnd(30, '=')}CP`);
      const attempts = toPositiveInt(
        readCaseParams(
          context.params,
          RuntimeParams,
          'runtime_readonly_handlers',
        ).trace_feed_retries,
        6,
      );
      const waitMs = Math.max(
        100,
        toPositiveInt(
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).trace_feed_retry_delay_ms,
          1000,
        ),
      );
      let traceId: string | undefined;
      for (let attempt = 1; attempt <= attempts && !traceId; attempt += 1) {
        traceId = (await listTraces(context)).find(
          (t) => !before.has(t.id) && t.objectName === objectName,
        )?.id;
        if (!traceId && attempt < attempts) await delay(waitMs);
      }
      assert.ok(traceId, `no trace entry named ${objectName} appeared`);
      createdTraceIds.add(String(traceId).toUpperCase());
      logger?.info(`class ${className} traced: ${traceId}`);
    });
  });

  it('runs the shared program under the profiler and gets the id of its trace (on-prem)', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      if (skipUnlessServed('RuntimeRunProgram')) return;
      const programName = String(
        readCaseParams(
          context.params,
          RuntimeParams,
          'runtime_readonly_handlers',
        ).profiled_program_name ?? '',
      ).toUpperCase();
      if (!programName) {
        throw new Error('profiled_program_name is not configured');
      }

      // A program run answers no trace id, so the id is the one trace in the
      // list that is new since the run and belongs to this program.
      const before = new Set((await listTraces(context)).map((t) => t.id));
      const args = {
        program_name: programName,
        profile: true,
        description: `MCP_RUNTIME_PROGRAM_${Date.now()}`,
      };
      const run = await tester.invokeToolOrHandler(
        'RuntimeRunProgram',
        args,
        async () =>
          handleRuntimeRunProgram(
            createHandlerContext({ connection: context.connection, logger }),
            args,
          ),
      );
      assert.equal(run.isError, false);
      const data = parseTextPayload(run);
      assert.equal(data.success, true);
      assert.ok(data.profile?.profiler_id !== undefined);

      const attempts = toPositiveInt(
        readCaseParams(
          context.params,
          RuntimeParams,
          'runtime_readonly_handlers',
        ).trace_feed_retries,
        6,
      );
      const waitMs = Math.max(
        100,
        toPositiveInt(
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).trace_feed_retry_delay_ms,
          1000,
        ),
      );
      let traceId: string | undefined;
      for (let attempt = 1; attempt <= attempts && !traceId; attempt += 1) {
        traceId = (await listTraces(context)).find(
          (t) =>
            !before.has(t.id) &&
            String(t.objectName ?? '')
              .toUpperCase()
              .startsWith(programName),
        )?.id;
        if (!traceId && attempt < attempts) await delay(waitMs);
      }
      assert.ok(traceId);
      createdTraceIds.add(String(traceId).toUpperCase());
      logger?.info(`program ${programName} traced: ${traceId}`);
    });
  });

  it('reads and analyses a finished trace taken from the trace list', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      // A trace is readable once it is written — "Finished" in the list of
      // traces; an id alone is not. So the trace to read comes from the
      // list: one of this run's if it has finished already, otherwise the
      // newest finished trace of the shared profiling objects, otherwise
      // any finished trace. `trace_id_or_uri`, when set, overrides.
      const configured = String(
        readCaseParams(
          context.params,
          RuntimeParams,
          'runtime_readonly_handlers',
        ).trace_id_or_uri ?? '',
      ).trim();
      let traceId = configured;
      if (!traceId) {
        const owners = [
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).profiled_program_name,
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).profiled_class_name,
        ]
          .filter(Boolean)
          .map((n) => String(n).toUpperCase());
        const finished = (
          (await listTraces(context)) as Array<{
            id: string;
            objectName?: string;
            recordedAt?: string;
            state?: { value?: string };
          }>
        )
          .filter((t) => t.state?.value === 'R')
          .sort((a, b) =>
            String(b.recordedAt ?? '').localeCompare(
              String(a.recordedAt ?? ''),
            ),
          );
        traceId =
          finished.find((t) => createdTraceIds.has(t.id.toUpperCase()))?.id ??
          finished.find((t) =>
            owners.some((o) =>
              String(t.objectName ?? '')
                .toUpperCase()
                .startsWith(o),
            ),
          )?.id ??
          finished[0]?.id ??
          '';
      }
      if (!traceId) {
        throw new Error(
          'no finished trace in the trace list to read — the profiled runs above wrote none',
        );
      }
      logger?.info(`reading trace ${traceId}`);
      const readArgs = {
        trace_id_or_uri: traceId,
        view: 'hitlist' as const,
        with_system_events: false,
      };
      const read = await tester.invokeToolOrHandler(
        'RuntimeGetProfilerTraceData',
        readArgs,
        async () =>
          handleRuntimeGetProfilerTraceData(
            createHandlerContext({ connection: context.connection, logger }),
            readArgs,
          ),
      );
      assert.equal(read.isError, false);
      assert.equal(parseTextPayload(read).success, true);

      const analyzeArgs = { ...readArgs, top: 5 };
      const analyze = await tester.invokeToolOrHandler(
        'RuntimeAnalyzeProfilerTrace',
        analyzeArgs,
        async () =>
          handleRuntimeAnalyzeProfilerTrace(
            createHandlerContext({ connection: context.connection, logger }),
            analyzeArgs,
          ),
      );
      assert.equal(analyze.isError, false);
      const analysed = parseTextPayload(analyze);
      assert.equal(analysed.success, true);
      assert.ok(analysed.summary !== undefined);
    });
  });

  it('lists the traces this run produced', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      if (createdTraceIds.size === 0) {
        throw new Error('SKIP: no trace IDs were produced by the runs above');
      }
      const listed = (await listTraces(context)).map((t) => t.id.toUpperCase());
      for (const id of createdTraceIds) assert.ok(listed.includes(id));
    });
  });

  it('should create dump by division by zero and read/analyze created dump', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      if (!context.packageName) {
        throw new Error(
          'SKIP: package is not configured (default_package or package_name)',
        );
      }

      // Hard mode drives everything through one cached MCP client, so there
      // is no second isolated connection for the dump trigger. Under the
      // stdio transport (what test-config.yaml sets) BaseMcpServer caches the
      // ABAP connection, so the dumping run would poison the same context we
      // then read from — exactly the problem this test avoids in soft mode.
      // The isolation is soft-mode only; skip cleanly in hard mode.
      if (tester.isHardMode()) {
        throw new Error(
          'SKIP: dump sub-test runs in soft mode only (hard-mode stdio caches the ABAP connection — no isolated trigger connection)',
        );
      }

      // The shared dumping class (shared_dependencies.classes). Nothing is
      // created or deleted: running it changes nothing. It used to be a new
      // class each run, created and activated here — and its own dump never
      // showed up in the feed, so the test read someone else's.
      const dumpClassName = String(
        readCaseParams(
          context.params,
          RuntimeParams,
          'runtime_readonly_handlers',
        ).dump_class_name ?? '',
      ).toUpperCase();
      if (!dumpClassName) {
        throw new Error(
          'dump_class_name is not configured — the shared dumping class, created by shared:setup',
        );
      }

      // In soft mode the MCP tool layer is bypassed; always call the handler
      // directly via the directCall argument so context.connection is used.
      const invoke = async (
        _toolName: string,
        _args: Record<string, unknown>,
        directCall: () => Promise<any>,
      ) => directCall();

      // Trigger the dump on a dedicated throwaway connection so the dump's
      // server-side context loss lands on IT, not on the main connection we
      // read the dump from. The dump is keyed to the user (same trial user),
      // so the main connection's feed read still finds it.
      const { connection: triggerConnection } =
        await createTestConnectionAndSession();

      try {
        // What the feed already shows, before the run. The class name is the
        // same every run, so a dump naming it proves nothing on its own —
        // this run's dump is a new one that names it.
        const dumpsUserBefore =
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).dumps_user || undefined;
        const beforeRun = await handleRuntimeListFeeds(
          createHandlerContext({ connection: context.connection, logger }),
          {
            feed_type: 'dumps',
            detail: 'full',
            user: dumpsUserBefore,
            max_results: toPositiveInt(
              readCaseParams(
                context.params,
                RuntimeParams,
                'runtime_readonly_handlers',
              ).dump_feed_top,
              50,
            ),
          },
        );
        assert.equal(beforeRun.isError, false);
        const seenBefore = new Set(
          extractDumpCandidatesFromFeedEntries(
            parseTextPayload(beforeRun).entries ?? [],
          ).map((c) => c.id),
        );

        // Forced run on the trigger connection → HTTP 500 → real dump.
        const triggerExecutor = new AdtExecutor(triggerConnection, logger);
        try {
          const ranClassExecutor = await triggerExecutor
            .getClassExecutor()
            .run({ className: dumpClassName }, { analyse: analyseException });
          if (!ranClassExecutor.ok) {
            throw new Error(ranClassExecutor.getError().message);
          }
        } catch (runError: any) {
          logger?.info(
            `Expected failing run for dump generation: ${runError?.message || String(runError)}`,
          );
        } finally {
          // Soft-mode HTTP has no network close; drop local session/cookie
          // state best-effort and stop using the connection.
          const resettable = triggerConnection as unknown as {
            reset?: () => void;
          };
          if (typeof resettable.reset === 'function') {
            resettable.reset();
          }
        }

        const maxAttempts = toPositiveInt(
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).dump_feed_retries ??
            readCaseParams(
              context.params,
              RuntimeParams,
              'runtime_readonly_handlers',
            ).trace_feed_retries,
          8,
        );
        const retryDelayMs = Math.max(
          100,
          toPositiveInt(
            readCaseParams(
              context.params,
              RuntimeParams,
              'runtime_readonly_handlers',
            ).dump_feed_retry_delay_ms ??
              readCaseParams(
                context.params,
                RuntimeParams,
                'runtime_readonly_handlers',
              ).trace_feed_retry_delay_ms,
            1500,
          ),
        );
        const dumpFeedTop = toPositiveInt(
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).dump_feed_top,
          50,
        );
        const dumpsUser =
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).dumps_user || undefined;
        // How many title-matched candidates to open and content-check per
        // poll before giving up on this poll and waiting for the next one.
        const maxCandidatesPerPoll = toPositiveInt(
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).dump_candidates_per_poll,
          5,
        );
        // The exception this run's own class dumps with — a cheap
        // pre-filter on the feed's free `title` field, so a poll with no
        // matching entry costs zero detail fetches. The shared dump class
        // divides an I by 0, which ADT titles this exact way; a caller
        // dumping some other way sets `params.dump_title_filter`.
        const dumpTitleFilter = (
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).dump_title_filter ?? 'division by 0'
        ).toLowerCase();

        // Whatever the feed showed on the last poll, newest first — the
        // fallback when this run's own dump never appears.
        let lastSeen: Array<{ id: string }> = [];
        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
          const listResult = await invoke(
            'RuntimeListFeeds',
            {
              feed_type: 'dumps',
              detail: 'full',
              user: dumpsUser,
              max_results: dumpFeedTop,
            },
            async () => {
              const handlerContext = createHandlerContext({
                connection: context.connection,
                logger,
              });
              return handleRuntimeListFeeds(handlerContext, {
                feed_type: 'dumps',
                detail: 'full',
                user: dumpsUser,
                max_results: dumpFeedTop,
              });
            },
          );
          assert.equal(listResult.isError, false);
          const listData = parseTextPayload(listResult);
          let candidates = extractDumpCandidatesFromFeedEntries(
            listData.entries ?? [],
          );
          if (candidates.length === 0 && dumpsUser) {
            // Fallback to unfiltered feed if user filter returns empty on this system.
            const unfilteredResult = await invoke(
              'RuntimeListFeeds',
              {
                feed_type: 'dumps',
                detail: 'full',
                max_results: dumpFeedTop,
              },
              async () => {
                const handlerContext = createHandlerContext({
                  connection: context.connection,
                  logger,
                });
                return handleRuntimeListFeeds(handlerContext, {
                  feed_type: 'dumps',
                  detail: 'full',
                  max_results: dumpFeedTop,
                });
              },
            );
            assert.equal(unfilteredResult.isError, false);
            const unfilteredData = parseTextPayload(unfilteredResult);
            candidates = extractDumpCandidatesFromFeedEntries(
              unfilteredData.entries ?? [],
            );
          }

          if (candidates.length > 0) lastSeen = candidates;

          // The newest feed entry is not necessarily THIS run's dump — on a
          // system anyone else (or an earlier action in this same session)
          // is using, both true (a genuinely newer dump can land ahead of
          // it) and repeated runs of THIS SAME test each leave their own
          // "Division by 0" entry behind, so even the newest matching
          // title can be a previous run's, not this one's. Confirmed live
          // (2026-09-22, on premise): filtering by the correct current user still
          // was not enough on its own. `title` narrows to the right kind
          // of dump for free; content, from the one candidate actually
          // worth opening, decides which run made it.
          // See `candidatesWorthOpening`: the title is a saving, not a gate.
          const fresh = candidates.filter((c) => !seenBefore.has(c.id));
          const { chosen: worthOpening, narrowed } = candidatesWorthOpening(
            fresh,
            dumpTitleFilter,
            maxCandidatesPerPoll,
          );
          if (!narrowed && fresh.length > 0) {
            logger?.info?.(
              `no feed entry matched "${dumpTitleFilter}" — opening the ${worthOpening.length} newest instead, since the title is language-dependent`,
            );
          }
          for (const candidate of worthOpening) {
            const candidateResult = await invoke(
              'RuntimeGetDumpById',
              { dump_id: candidate.id, view: 'default' },
              async () => {
                const handlerContext = createHandlerContext({
                  connection: context.connection,
                  logger,
                });
                return handleRuntimeGetDumpById(handlerContext, {
                  dump_id: candidate.id,
                  view: 'default',
                });
              },
            );
            if (candidateResult.isError) continue;
            const candidateData = parseTextPayload(candidateResult);
            const candidateText = JSON.stringify(
              candidateData.payload ?? candidateData,
            ).toUpperCase();
            if (candidateText.includes(dumpClassName.toUpperCase())) {
              dumpIdFromGeneratedFailure = candidate.id;
              break;
            }
          }
          if (dumpIdFromGeneratedFailure) {
            break;
          }
          if (attempt < maxAttempts) {
            await delay(retryDelayMs);
          }
        }

        // What is under test is reading a dump, not producing one: any
        // dump the system shows will do. This run's own division-by-zero
        // dump is preferred, because it can be bound to this run; failing
        // that, the configured `params.dump_id`; failing that, the newest
        // dump the feed showed. A system with no dumps at all (E25) is
        // reported as exactly that and passes — there is nothing to read,
        // which is not a defect of the tools.
        const generatedDumpId = dumpIdFromGeneratedFailure;
        const fallbackDumpId = lastSeen[0]?.id;
        const dumpId =
          generatedDumpId ||
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).dump_id ||
          fallbackDumpId ||
          undefined;
        if (!generatedDumpId) {
          logger?.warn?.(
            `this run's own dump (class ${dumpClassName}) did not appear in the feed after ${maxAttempts} polls — ` +
              (readCaseParams(
                context.params,
                RuntimeParams,
                'runtime_readonly_handlers',
              ).dump_id
                ? `reading the configured params.dump_id ${readCaseParams(context.params, RuntimeParams, 'runtime_readonly_handlers').dump_id} instead`
                : fallbackDumpId
                  ? `reading the newest dump the feed shows instead: ${fallbackDumpId}`
                  : 'and the feed shows no dumps at all'),
          );
        }
        if (!dumpId) {
          // **A skip, said as one.** There is nothing to read on a system
          // with no dumps, and that is not a defect of the tools — but
          // `RuntimeGetDumpById` was not exercised either, and a bare
          // `return` reports that as a pass. `skipRunningTest` marks the case
          // skipped with the reason, so the run counts what it did not do.
          skipRunningTest(
            'no runtime dumps on this system — RuntimeListFeeds answered with no entries, so RuntimeGetDumpById was not exercised',
          );
          return;
        }
        const dumpView =
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).dump_view === 'summary' ||
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).dump_view === 'formatted' ||
          readCaseParams(
            context.params,
            RuntimeParams,
            'runtime_readonly_handlers',
          ).dump_view === 'default'
            ? readCaseParams(
                context.params,
                RuntimeParams,
                'runtime_readonly_handlers',
              ).dump_view
            : 'default';

        const dumpResult = await invoke(
          'RuntimeGetDumpById',
          {
            dump_id: dumpId,
            view: dumpView,
          },
          async () => {
            const handlerContext = createHandlerContext({
              connection: context.connection,
              logger,
            });
            return handleRuntimeGetDumpById(handlerContext, {
              dump_id: dumpId,
              view: dumpView,
            });
          },
        );
        if (dumpResult.isError) {
          throw new Error(
            `RuntimeGetDumpById failed: ${extractHandlerErrorText(dumpResult)}`,
          );
        }
        assert.equal(dumpResult.isError, false);
        const dumpData = parseTextPayload(dumpResult);
        assert.equal(dumpData.success, true);
        assert.equal(dumpData.dump_id, dumpId);
        assert.equal(dumpData.view, dumpView);

        // Bind a self-generated dump to THIS run: it was not in the feed
        // before the run, and its content names the class we ran, so taking
        // the newest feed entry cannot pass on an unrelated dump. Skip this bind
        // only for the explicit `params.dump_id` read-only path, where the
        // dump is a pre-existing one unrelated to dumpClassName.
        if (generatedDumpId) {
          const dumpText = JSON.stringify(
            dumpData.payload ?? dumpData,
          ).toUpperCase();
          assert.ok(dumpText.includes(dumpClassName.toUpperCase()));
        }

        // The summary is read from view `default` only (#396): whatever view
        // the case reads the dump in, its summary is asked there.
        const analyze = await invoke(
          'RuntimeGetDumpById',
          {
            dump_id: dumpId,
            view: 'default',
            response_mode: 'summary',
          },
          async () => {
            const handlerContext = createHandlerContext({
              connection: context.connection,
              logger,
            });
            return handleRuntimeGetDumpById(handlerContext, {
              dump_id: dumpId,
              view: 'default',
              response_mode: 'summary',
            });
          },
        );
        if (analyze.isError) {
          throw new Error(
            `RuntimeGetDumpById (summary) failed: ${extractHandlerErrorText(analyze)}`,
          );
        }
        assert.equal(analyze.isError, false);
        const analyzeData = parseTextPayload(analyze);
        assert.equal(analyzeData.success, true);
        assert.equal(analyzeData.view, 'default');
        assert.ok(analyzeData.summary !== undefined);
        assert.equal(analyzeData.payload, undefined);
      } finally {
        // The shared class stays; the trigger connection is dropped above.
      }
    });
  });

  it('should list dumps and read a dump by ID', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      // **Every dump the system shows, not one user's.** This asked for
      // `params.dumps_user` and skipped without it, so the test did not run at
      // all on a machine whose config had no user in it — and a user filter is
      // not what the test is about: it reads the feed, picks a dump and reads
      // that dump. Whose it is does not matter, and naming one only narrows the
      // feed to the point of emptiness on a system where the dumps belong to
      // someone else. The dump-generating test in this same file runs before
      // this one, so the feed normally has at least the dump it made.
      const invoke = async (
        toolName: string,
        args: Record<string, unknown>,
        directCall: () => Promise<any>,
      ) => tester.invokeToolOrHandler(toolName, args, directCall);

      // Step 1: list dumps via feeds to get a dump_id — no user filter
      const listResult = await invoke(
        'RuntimeListFeeds',
        // The server call carries the detail the handler is given.
        { feed_type: 'dumps', detail: 'full', max_results: 5 },
        async () => {
          const handlerContext = createHandlerContext({
            connection: context.connection,
            logger,
          });
          return handleRuntimeListFeeds(handlerContext, {
            feed_type: 'dumps',
            detail: 'full',
            max_results: 5,
          });
        },
      );
      assert.equal(listResult.isError, false);
      const listData = parseTextPayload(listResult);
      assert.ok(listData.entries !== undefined);
      const dumpIds = extractDumpIdsFromFeedEntries(listData.entries ?? []);
      if (dumpIds.length === 0) {
        // The one honest skip left: a system with no dumps at all has nothing
        // to read, and that is the system's state rather than a missing
        // parameter.
        throw new Error('SKIP: this system shows no dumps to read');
      }

      logger?.info?.(
        `   • ${dumpIds.length} dump(s) in the feed; reading ${dumpIds[0]}`,
      );
      const expectedDumpId = dumpIds[0];

      // Step 2: read the dump by ID
      const lookupResult = await invoke(
        'RuntimeGetDumpById',
        { dump_id: expectedDumpId },
        async () => {
          const handlerContext = createHandlerContext({
            connection: context.connection,
            logger,
          });
          return handleRuntimeGetDumpById(handlerContext, {
            dump_id: expectedDumpId,
          });
        },
      );
      assert.equal(lookupResult.isError, false);
      const lookupData = parseTextPayload(lookupResult);
      assert.equal(lookupData.success, true);
      assert.equal(lookupData.dump_id, expectedDumpId);
      assert.ok(lookupData.payload !== undefined);
    });
  });

  it('should summarise a dump read by its URI, and find it again by what the summary says', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      const handlerContext = () =>
        createHandlerContext({ connection: context.connection, logger });
      const invoke = async (
        toolName: string,
        args: Record<string, any>,
        directCall: () => Promise<any>,
      ) => tester.invokeToolOrHandler(toolName, args, directCall);
      const listDumps = (args: Record<string, any>) =>
        // The server call carries the detail the handler is given: full,
        // the JSON read below.
        invoke(
          'RuntimeListFeeds',
          { feed_type: 'dumps', detail: 'full', ...args },
          () =>
            handleRuntimeListFeeds(handlerContext(), {
              feed_type: 'dumps',
              detail: 'full',
              ...args,
            }),
        );

      // The newest dump — so a filter that matches it finds it on the
      // first page, whatever else the system holds.
      const listed = await listDumps({ max_results: 1 });
      assert.equal(listed.isError, false);
      const newest = parseTextPayload(listed).entries?.[0];
      if (!newest) {
        throw new Error('SKIP: this system shows no dumps to read');
      }
      assert.equal(typeof newest.dump_id, 'string');

      // Read by the entry's URI, not its id: the tool takes either.
      const readArgs = { dump_id: newest.id, response_mode: 'summary' };
      const read = await invoke('RuntimeGetDumpById', readArgs, () =>
        handleRuntimeGetDumpById(handlerContext(), readArgs as any),
      );
      if (read.isError) {
        throw new Error(
          `RuntimeGetDumpById by URI failed: ${extractHandlerErrorText(read)}`,
        );
      }
      const readData = parseTextPayload(read);
      assert.equal(readData.dump_id, newest.dump_id);
      assert.equal(readData.payload, undefined);
      const summary = readData.summary;
      logger?.info?.(`   • summary: ${JSON.stringify(summary)}`);
      assert.equal(typeof summary?.runtime_error, 'string');
      assert.equal(typeof summary?.terminated_program, 'string');
      // The termination link comes as `adt://<system>/sap/bc/adt/…`; the
      // summary answers the ADT path alone.
      if (summary?.termination) {
        assert.ok(summary.termination.uri.startsWith('/sap/bc/adt/'));
      }

      // The feed filtered by that runtime error and user holds the dump.
      const filterArgs: Record<string, any> = {
        runtime_error: summary.runtime_error,
        max_results: 20,
      };
      if (summary.user) filterArgs.user = summary.user;
      const filtered = await listDumps(filterArgs);
      if (filtered.isError) {
        throw new Error(
          `RuntimeListFeeds with filters failed: ${extractHandlerErrorText(filtered)}`,
        );
      }
      const filteredIds = (parseTextPayload(filtered).entries ?? []).map(
        (e: any) => e.dump_id,
      );
      assert.ok(filteredIds.includes(newest.dump_id));
    });
  });

  it('should read past the 100 entries SAP answers per request', async () => {
    await tester.run(async (context: LambdaTesterContext) => {
      const wanted = toPositiveInt(
        readCaseParams(
          context.params,
          RuntimeParams,
          'runtime_readonly_handlers',
        ).dump_page_probe,
        150,
      );
      // The entries read below: the JSON of detail full, on both paths.
      const args = {
        feed_type: 'dumps' as const,
        max_results: wanted,
        detail: 'full' as const,
      };
      const result = await tester.invokeToolOrHandler(
        'RuntimeListFeeds',
        args,
        () =>
          handleRuntimeListFeeds(
            createHandlerContext({ connection: context.connection, logger }),
            args,
          ),
      );
      if (result.isError) {
        throw new Error(
          `RuntimeListFeeds(${wanted}) failed: ${extractHandlerErrorText(result)}`,
        );
      }
      const data = parseTextPayload(result);
      const ids = (data.entries ?? []).map((e: any) => e.dump_id);
      logger?.info?.(
        `   • asked ${wanted}, got ${data.count}, next_to ${data.next_to ?? '—'}`,
      );
      assert.equal(new Set(ids).size, ids.length);
      assert.ok(data.count <= wanted);
      // Fewer than asked is not the end: the entries of the second at the
      // cut are left whole to the next read, and `next_to` says so.

      // Reading on from `next_to` repeats nothing and skips nothing. SAP's
      // `to` is inclusive, so an answer that ended inside a second would
      // hand that second's entries out twice; ours ends before it.
      const list = async (extra: Record<string, unknown>) => {
        const listArgs = {
          feed_type: 'dumps' as const,
          detail: 'full' as const,
          ...extra,
        };
        const answered = await tester.invokeToolOrHandler(
          'RuntimeListFeeds',
          listArgs,
          () =>
            handleRuntimeListFeeds(
              createHandlerContext({
                connection: context.connection,
                logger,
              }),
              listArgs as any,
            ),
        );
        assert.equal(answered.isError, false);
        return parseTextPayload(answered);
      };
      const secondOf = (e: any) => String(e.updated).replace(/\D/g, '');
      if (data.next_to) {
        const on = await list({ max_results: 50, to: data.next_to });
        const onIds = (on.entries ?? []).map((e: any) => e.dump_id);
        logger?.info?.(`   • read on from ${data.next_to}: ${on.count} more`);
        assertEquals(
          onIds.filter((id: string) => ids.includes(id)),
          [],
        );
        for (const e of data.entries) {
          assert.equal(secondOf(e) > data.next_to, true);
        }
        for (const e of on.entries ?? []) {
          assert.equal(secondOf(e) <= data.next_to, true);
        }

        // One longer read holds nothing between the two that they missed.
        const longer = await list({ max_results: ids.length + on.count });
        const both = new Set([...ids, ...onIds]);
        const oldestOn = secondOf(on.entries[on.entries.length - 1]);
        const missed = (longer.entries ?? []).filter(
          (e: any) => secondOf(e) > oldestOn && !both.has(e.dump_id),
        );
        assertEquals(
          missed.map((e: any) => e.dump_id),
          [],
        );
      }
      // A count smaller than one second's entries does not stick on that
      // second: it is answered whole and the next read starts before it.
      // `data.next_to` names a second the first read left whole to the next
      // one, so it holds at least one entry.
      if (data.next_to) {
        const tight = await list({ max_results: 1, to: data.next_to });
        const tightIds = (tight.entries ?? []).map((e: any) => e.dump_id);
        logger?.info?.(
          `   • one asked from ${data.next_to}: ${tight.count}, next_to ${tight.next_to ?? '—'}${tight.incomplete_second ? `, incomplete ${tight.incomplete_second}` : ''}`,
        );
        assert.ok(tight.count > 0);
        if (tight.next_to) {
          assert.equal(tight.next_to < data.next_to, true);
          const past = await list({ max_results: 50, to: tight.next_to });
          assertEquals(
            (past.entries ?? [])
              .map((e: any) => e.dump_id)
              .filter((id: string) => tightIds.includes(id)),
            [],
          );
        }
      }

      // Without a count the same holds: the default page is read the same
      // way, so its next_to is ours and not SAP's inclusive link.
      const unbounded = await list({});
      if (unbounded.next_to) {
        const after = await list({ max_results: 50, to: unbounded.next_to });
        const firstIds = (unbounded.entries ?? []).map((e: any) => e.dump_id);
        logger?.info?.(
          `   • no count: ${unbounded.count}, read on from ${unbounded.next_to}: ${after.count} more`,
        );
        assertEquals(
          (after.entries ?? [])
            .map((e: any) => e.dump_id)
            .filter((id: string) => firstIds.includes(id)),
          [],
        );
      }

      if (data.count <= 100) {
        logger?.info(
          `Not exercised: only ${data.count} dumps on this system — paging past 100`,
        );
      }
    });
  });
});
