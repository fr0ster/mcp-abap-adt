/**
 * What the analysis scripts make of a refusal, in each set: a request refused
 * whole refuses none of its reads; a refused source, search, request or body
 * is a gap that names it, and what came beside it is kept; a saved
 * development is completed by the script that takes it, and a corpus index is
 * none. Beside it, what the corpus keeps of a plug-in with several codes and
 * of the kinds it reads.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, the server a fake
 * in this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import {
  DEVELOPMENT_TRANSPORT,
  FixtureServer,
  NOTE_TRANSPORT,
  PACKAGE,
} from './fixtures/analysisCorpus';
import {
  arg,
  type Call,
  codeOf,
  DEVELOPMENT,
  listOf,
  modifiedRead,
  objectOf,
  ROOT,
  resourceOf,
  SETS,
  type SetName,
  transportRead,
} from './parallelFixture';
import { canonical, runScript } from './quickjsRun';

/** A fixture server whose answers a case replaces, and that keeps the reads that reached it. */
class RefusingServer extends FixtureServer {
  readonly reads: Call[] = [];
  /** The case's own answer to a call, or undefined for the fixture's. */
  instead: (call: Call) => McpResult | undefined = () => undefined;
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    this.reads.push({ name, args });
    return this.instead({ name, args }) ?? (await super.answer(name, args));
  }
}

const refused = (words: string): McpResult => ({
  content: [{ type: 'text', text: words }],
  isError: true,
});

const json = (data: JsonValue): McpResult => ({
  content: [{ type: 'text', text: JSON.stringify(data) }],
});

const REQUESTS = { transports: [DEVELOPMENT_TRANSPORT, NOTE_TRANSPORT] };
const WALK = { root: ROOT, ...REQUESTS };

const includeNamed =
  (name: string) =>
  (call: Call): boolean =>
    modifiedRead(call) &&
    String(arg(call, 'include_name')).toUpperCase() === name;

const searchFor =
  (name: string) =>
  (call: Call): boolean =>
    arg(call, 'action') === 'search_object' &&
    arg(call, 'object_name') === name;

async function run(
  set: SetName,
  name: string,
  server: FixtureServer,
  args: JsonObject,
  bound?: number,
): Promise<JsonObject> {
  return objectOf(await runScript(codeOf(set, name), args, server, bound));
}

/** The gaps with `code`, each as an object. */
const gapsWith = (holder: JsonObject, code: string): JsonObject[] =>
  listOf(holder.gaps)
    .map(objectOf)
    // ZMISSING is the fixture's own: a program no read finds.
    .filter((gap) => gap.code === code && gap.object_name !== 'ZMISSING');

/** The resource of the object `name` in the index, and its index entry. */
function objectIn(
  server: FixtureServer,
  index: JsonObject,
  name: string,
): { entry: JsonObject; resource: JsonObject } {
  const entry = listOf(index.objects)
    .map(objectOf)
    .find((each) => each.object_name === name);
  assert.ok(entry !== undefined, `${name} is in the index`);
  return { entry, resource: resourceOf(server, entry, 'uri') };
}

for (const set of SETS) {
  describe(`analysis/${set}: a refusal says what it concerns and takes nothing else`, () => {
    it('reads whose request was refused whole go one by one, and what is stored is the same; a read SAP refused is not asked again', async () => {
      for (const [script, key] of [
        ['corpus', 'index_uri'],
        ['development', 'development_uri'],
      ] as const) {
        const whole = new RefusingServer();
        const plain = new RefusingServer();
        whole.together_refused = '{"status":500,"error":"the envelope"}';
        const answers = [
          await run(set, script, whole, WALK, 1),
          await run(set, script, plain, WALK, 1),
        ];
        assert.equal(
          canonical(whole.resources, answers[0]),
          canonical(plain.resources, answers[1]),
        );
        assert.deepEqual(
          gapsWith(resourceOf(whole, answers[0], key), 'read_failed'),
          [],
        );
      }
      const own = new RefusingServer();
      own.instead = (call) =>
        includeNamed('RSTD_NOTE')(call) ? refused('its own') : undefined;
      await run(set, 'development', own, WALK, 1);
      assert.equal(own.reads.filter(includeNamed('RSTD_NOTE')).length, 1);
    });

    it('a refused modified source is a gap that names it, and the corpus reads it again: what it stores is what it stores without the refusal', async () => {
      const server = new RefusingServer();
      server.instead = (call) =>
        includeNamed('RSTD_INC')(call) ? refused('SAP is busy') : undefined;
      const development = await run(set, 'development', server, WALK);
      const resource = resourceOf(server, development, 'development_uri');
      const [gap, ...more] = gapsWith(resource, 'read_failed');
      assert.deepEqual(more, []);
      assert.equal(gap?.object_type, 'PROG/I');
      assert.equal(gap?.object_name, 'RSTD_INC');
      assert.ok(String(gap?.message).includes('SAP is busy'));

      server.instead = () => undefined;
      server.reads.length = 0;
      const uri = String(development.development_uri);
      const corpus = await run(set, 'corpus', server, {
        root: ROOT,
        development: uri,
      });
      const read = server.reads
        .filter(modifiedRead)
        .map((call) => String(arg(call, 'include_name')));
      assert.equal(read.filter((name) => name === 'RSTD_INC').length, 1);
      assert.equal(read.includes('RSTD_NOTE'), false, 'the development’s read');
      const index = resourceOf(server, corpus, 'index_uri');
      assert.deepEqual(gapsWith(index, 'read_failed'), []);

      const fresh = new RefusingServer();
      const whole = resourceOf(
        fresh,
        await run(set, 'corpus', fresh, WALK),
        'index_uri',
      );
      for (const member of ['markers', 'dropped_requests'] as const) {
        assert.deepEqual(index[member], whole[member], member);
      }
      assert.deepEqual(
        listOf(objectIn(server, index, 'RSTD_INC').resource.units).length,
        listOf(objectIn(fresh, whole, 'RSTD_INC').resource.units).length,
      );

      // Refused again: one gap, not the saved one beside it.
      server.instead = (call) =>
        includeNamed('RSTD_INC')(call) ? refused('busy still') : undefined;
      const again = await run(set, 'corpus', server, {
        root: ROOT,
        development: uri,
      });
      const gaps = gapsWith(
        resourceOf(server, again, 'index_uri'),
        'read_failed',
      );
      assert.equal(gaps.length, 1);
      assert.ok(String(gaps[0]?.message).includes('busy still'));
    });

    it('a corpus index given as development is refused, with what to give instead; nothing is read from SAP', async () => {
      const server = new RefusingServer();
      const corpus = await run(set, 'corpus', server, {
        root: ROOT,
        ...DEVELOPMENT,
      });
      const development = String(corpus.index_uri);
      server.reads.length = 0;
      for (const args of [{ development }, { root: ROOT, development }]) {
        await assert.rejects(
          run(set, 'corpus', server, args),
          (error: Error) =>
            error.message.includes('this is a corpus index') &&
            error.message.includes('development_uri'),
        );
      }
      assert.deepEqual(
        server.reads.filter(
          (call) =>
            call.name !== 'ReadResource' &&
            arg(call, 'action') !== 'search_object' &&
            call.name !== 'DescribeByList',
        ),
        [],
      );
    });

    it('a plug-in with two codes keeps both, each at its places; equal code is kept once', async () => {
      const server = new RefusingServer();
      const entry = (sourceCode: string) => ({
        name: 'ZENH_LDB',
        type: 'ENHO',
        sourceCode,
      });
      let hosts: string[] = [];
      server.instead = (call) => {
        const objects = arg(call, 'objects');
        if (
          call.name !== 'GetEnhancements' &&
          arg(call, 'part') !== 'enhancements'
        )
          return undefined;
        // The places of one host's plug-ins: none is told.
        if (objects === undefined) return json({ implementations: [] });
        // The first list; a later one is of the class of a BAdI implementation.
        if (hosts.length === 0) {
          hosts = listOf(objects).map((each) =>
            String(objectOf(each).object_name),
          );
        }
        return json(
          listOf(objects)
            .map(objectOf)
            .map((host) => ({
              object_name: host.object_name ?? '',
              object_type: host.object_type ?? '',
              enhancements:
                host.object_name === hosts[0]
                  ? [entry("  WRITE 'one'."), entry("  WRITE 'two'.")]
                  : host.object_name === hosts[1]
                    ? [entry("  WRITE 'one'.")]
                    : [],
            })),
        );
      };
      const index = resourceOf(
        server,
        await run(set, 'corpus', server, { root: ROOT, ...DEVELOPMENT }),
        'index_uri',
      );
      assert.ok(hosts.length >= 2);
      const entries = listOf(index.objects)
        .map(objectOf)
        .filter((each) => each.object_name === 'ZENH_LDB');
      assert.equal(entries.length, 3);
      const units = entries.flatMap((each) =>
        listOf(resourceOf(server, each, 'uri').units)
          .map(objectOf)
          .map((unit) => ({
            changes: String(each.changes).split(' ')[1],
            unit: unit.unit,
            text: server.resources.get(String(unit.uri))?.text,
          })),
      );
      assert.deepEqual(units, [
        {
          changes: hosts[0],
          unit: 'ENHO ZENH_LDB / enhancement ZENH_LDB',
          text: "## ZENH_LDB\n1:   WRITE 'one'.",
        },
        {
          changes: hosts[0],
          unit: 'ENHO ZENH_LDB / enhancement ZENH_LDB (2)',
          text: "## ZENH_LDB\n1:   WRITE 'two'.",
        },
      ]);
      assert.deepEqual(
        entries.map((each) => String(each.changes).split(' ')[1]).sort(),
        [hosts[0], hosts[0], hosts[1]].sort(),
      );
    });

    it('a plug-in in a class that implements a BAdI of the development is read; one of others in an object outside it is not', async () => {
      const server = new RefusingServer();
      const hosts: string[] = [];
      server.instead = (call) => {
        if (
          call.name !== 'GetEnhancements' &&
          arg(call, 'part') !== 'enhancements'
        )
          return undefined;
        const objects = arg(call, 'objects');
        if (objects === undefined) return json({ implementations: [] });
        return json(
          listOf(objects)
            .map(objectOf)
            .map((host) => {
              hosts.push(String(host.object_name));
              return {
                object_name: host.object_name ?? '',
                object_type: host.object_type ?? '',
                enhancements: ['ZCL_FIX_B', 'ZOTHER'].includes(
                  String(host.object_name),
                )
                  ? [
                      {
                        name: `ZENH_IN_${String(host.object_name)}`,
                        type: 'ENHO',
                        sourceCode: "  WRITE 'x'.",
                      },
                    ]
                  : [],
              };
            }),
        );
      };
      const index = resourceOf(
        server,
        await run(set, 'corpus', server, {
          root: ROOT,
          ...DEVELOPMENT,
          depth: 1,
        }),
        'index_uri',
      );
      assert.ok(hosts.includes('ZCL_FIX_B') && hosts.includes('ZOTHER'));
      assert.deepEqual(hosts, [...new Set(hosts)], 'each host asked once');
      const found = listOf(index.objects)
        .map(objectOf)
        .filter((each) => String(each.object_name).startsWith('ZENH_IN_'));
      assert.deepEqual(
        found.map((each) => [each.object_name, each.changes]),
        [['ZENH_IN_ZCL_FIX_B', 'CLAS/OC ZCL_FIX_B']],
      );
    });

    it('an object whose units are refused keeps its outline, its declarations and its TOP include; the refusal is a gap', async () => {
      const server = new RefusingServer();
      server.sources_refused = 'ZFG';
      const fresh = new RefusingServer();
      const of = async (on: RefusingServer) =>
        resourceOf(
          on,
          await run(set, 'corpus', on, { root: ROOT, ...DEVELOPMENT }),
          'index_uri',
        );
      const index = await of(server);
      const whole = await of(fresh);
      const { resource } = objectIn(server, index, 'ZFG');
      const { resource: full } = objectIn(fresh, whole, 'ZFG');
      assert.deepEqual(resource.elements, full.elements);
      assert.deepEqual(resource.declarations, full.declarations);
      const levels = (each: JsonObject) =>
        listOf(each.units).map((unit) => objectOf(unit).level);
      assert.ok(levels(full).some((level) => level !== 'declarations'));
      assert.deepEqual(
        levels(resource),
        levels(full).filter((level) => level === 'declarations'),
      );
      const [gap, ...more] = gapsWith(index, 'read_failed');
      assert.deepEqual(more, []);
      assert.equal(gap?.object_name, 'ZFG');
      assert.ok(String(gap?.message).includes('its units are not read'));
    });

    it('a request of the development SAP refused owns no mark: absent with a 404, unread with anything else', async () => {
      for (const [words, verdict, dropped] of [
        ['{"error":"none","status":404}', 'missing', 'dropped_not_in_system'],
        ['{"error":"down","status":500}', 'unread', 'dropped_unread'],
      ] as const) {
        const server = new RefusingServer();
        server.instead = (call) =>
          transportRead(call) &&
          arg(call, 'transport_number') === DEVELOPMENT_TRANSPORT
            ? refused(words)
            : undefined;
        // The entries come from the second request; the marks name the refused one.
        const base = server.answer.bind(server);
        server.answer = async (name, args) => {
          const call = { name, args };
          if (
            transportRead(call) &&
            arg(call, 'transport_number') === NOTE_TRANSPORT
          ) {
            return json({
              success: true,
              transport_number: NOTE_TRANSPORT,
              count: 1,
              objects: [
                {
                  pgmid: 'LIMU',
                  type: 'REPS',
                  name: 'RSTD_INC',
                  position: null,
                },
              ],
            });
          }
          return base(name, args);
        };
        const resource = resourceOf(
          server,
          await run(set, 'development', server, WALK),
          'development_uri',
        );
        const checked = objectOf(resource.requests_checked);
        assert.equal(checked[DEVELOPMENT_TRANSPORT], verdict);
        assert.equal(objectOf(resource.markers).counted, 0);
        assert.ok(Number(objectOf(resource.markers)[dropped]) >= 3);
        assert.equal(
          server.reads.filter(
            (call) =>
              transportRead(call) &&
              arg(call, 'transport_number') === DEVELOPMENT_TRANSPORT,
          ).length,
          1,
          'its refusal is not asked again',
        );
        const index = resourceOf(
          server,
          await run(set, 'corpus', server, WALK),
          'index_uri',
        );
        assert.deepEqual(index.markers, resource.markers);
      }
    });

    it('a refused package lookup is a gap in the corpus, the development and the impact', async () => {
      const lookupOf = (name: string) => (call: Call) => {
        if (searchFor(name)(call)) return refused('search is down');
        if (call.name !== 'DescribeByList') return undefined;
        const asked = listOf(arg(call, 'objects')).map(objectOf);
        if (!asked.some((each) => each.name === name)) return undefined;
        // One entry per object asked, as DescribeByList answers.
        return {
          content: asked.map((each) => ({
            type: 'text',
            text: JSON.stringify({
              name: each.name ?? '',
              ...(each.name === name
                ? { error: { status: 500, error: 'search is down' } }
                : { results: [] }),
            }),
          })),
        };
      };
      const named = (holder: JsonObject) =>
        gapsWith(holder, 'package_lookup_failed').map((gap) => {
          assert.ok(String(gap.message).includes('search is down'));
          return gap.object_name;
        });
      const server = new RefusingServer();
      server.instead = lookupOf('ZROOT');
      assert.deepEqual(
        named(
          resourceOf(
            server,
            await run(set, 'development', server, WALK),
            'development_uri',
          ),
        ),
        ['ZROOT'],
      );
      assert.deepEqual(
        named(
          resourceOf(
            server,
            await run(set, 'corpus', server, WALK),
            'index_uri',
          ),
        ),
        ['ZROOT'],
      );
      server.instead = lookupOf('ZCL_FIX_B');
      assert.deepEqual(
        named(
          resourceOf(
            server,
            await run(set, 'impact', server, {
              targets: [{ type: 'CLAS', name: 'ZCL_FIX_B' }],
              depth: 1,
            }),
            'graph_uri',
          ),
        ),
        ['ZCL_FIX_B'],
      );
    });

    it('a dialog module is a unit; readable elements of other kinds are counted on the object', async () => {
      const server = new RefusingServer();
      const base = server.answer.bind(server);
      server.answer = async (name, args) => {
        const call = { name, args };
        const result = await base(name, args);
        if (
          result.isError === true ||
          arg(call, 'object_name') !== 'ZFIX_P' ||
          objectOf(args).view !== 'parts'
        ) {
          return result;
        }
        const data = objectOf(
          objectOf(objectOf(result.structuredContent).answer).data,
        );
        const [unit] = listOf(data.elements)
          .map(objectOf)
          .filter((each) => each.readable === true);
        assert.ok(unit !== undefined);
        const changed = {
          ...data,
          elements: [
            { ...unit, type: 'PROG/PM' },
            ...listOf(data.elements).filter((each) => each !== unit),
            { ...unit, type: 'PROG/PL', name: 'LCL_X', ref: 'lcl' },
          ],
        };
        return {
          content: [{ type: 'text', text: JSON.stringify(changed) }],
          structuredContent: { answer: { kind: 'answer', data: changed } },
        };
      };
      const index = resourceOf(
        server,
        await run(set, 'corpus', server, {
          objects: [{ type: 'PROG', name: 'ZFIX_P' }],
        }),
        'index_uri',
      );
      const { resource } = objectIn(server, index, 'ZFIX_P');
      assert.deepEqual(resource.not_units, { 'PROG/PL': 1 });
      const [first] = listOf(resource.units).map(objectOf);
      assert.equal(first?.level, 'module');
      assert.ok(
        String(first?.unit).startsWith('PROG ZFIX_P / module '),
        String(first?.unit),
      );
    });

    it('a declarations include two programs share is read once, and is a unit of both', async () => {
      for (const bound of [1, 16]) {
        const server = new RefusingServer();
        const base = server.answer.bind(server);
        server.answer = async (name, args) => {
          const call = { name, args };
          const result = await base(name, args);
          if (result.isError === true || arg(call, 'view') !== 'parts')
            return result;
          const data = objectOf(
            objectOf(objectOf(result.structuredContent).answer).data,
          );
          if (String(objectOf(data.object).object_type) !== 'PROG/P') {
            return result;
          }
          const changed = {
            ...data,
            elements: [
              ...listOf(data.elements),
              {
                type: 'PROG/I',
                name: 'LZFGTOP',
                scope: [],
                include: 'LZFGTOP',
                readable: false,
              },
            ],
          };
          return {
            content: [{ type: 'text', text: JSON.stringify(changed) }],
            structuredContent: { answer: { kind: 'answer', data: changed } },
          };
        };
        const index = resourceOf(
          server,
          await run(
            set,
            'corpus',
            server,
            { root: ROOT, ...DEVELOPMENT },
            bound,
          ),
          'index_uri',
        );
        assert.equal(
          server.reads.filter(includeNamed('LZFGTOP')).length,
          1,
          `${bound} keys`,
        );
        const holding = listOf(index.objects)
          .map(objectOf)
          .filter(
            (each) =>
              each.boundary !== true &&
              listOf(resourceOf(server, each, 'uri').units)
                .map(objectOf)
                .some((unit) => unit.name === 'LZFGTOP'),
          );
        assert.ok(holding.length >= 2, String(holding.length));
      }
    });

    it('corpus of a package is what it was', async () => {
      const server = new RefusingServer();
      const answer = await run(set, 'corpus', server, { package: PACKAGE });
      assert.equal(answer.objects, 3);
    });
  });
}
