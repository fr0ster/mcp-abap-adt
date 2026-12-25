/**
 * `HandlerSystem` (D25, DO21): one compact tool, eleven actions, each the
 * call of exactly one full tool's entry, picked by `action` alone.
 *
 * Each case runs real adt-clients code over a recording connection declared
 * the variant (no SAP): a `HandlerSystem` call sends, literal for literal,
 * what its full tool sends for the same arguments, and answers what it
 * answers. The routing itself is pinned with recording doubles of the
 * targets (`systemCall`): the target of the action sees the call, no other.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { format } from 'node:util';
import {
  SYSTEM_ACTIONS,
  type SystemAction,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  defineTool,
  type HandlerContext,
  invalidArgumentsWords,
  type ToolArgs,
  type ToolResultLike,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleGetAbapKeywordDocumentation,
  handleGetATCFindings,
  handleGetATCResult,
  handleGetATCRunStatus,
  handleGetPackageTree,
  handleGetWhereUsed,
  handleListATCResults,
  handleListTransports,
  handleRunATC,
  handleSearchObject,
  handleSearchSource,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import { corpusBody } from '../../../src/__tests__/helpers/adtCorpus';
import { setSystemContext } from '../../../src/__tests__/helpers/processSystemContext';
import {
  type RecordedRequest,
  recordingConnection,
} from '../../../src/__tests__/helpers/recordingConnection';
import type { ProjectionVariant } from '../../../src/lib/adtProjections';
import { resetSystemContextCache } from '../../../src/lib/systemContext';
import { declareSystemKind } from '../../../src/lib/systemKind';
import {
  handleHandlerSystem,
  type SystemTarget,
  systemCall,
  TOOL_DEFINITION,
} from '../handlers/handleHandlerSystem';

const VARIANTS: readonly ProjectionVariant[] = ['onprem', 'cloud'];

const D = READ_DEFINITIONS;

/** Each action's full tool, by its own entry: what a HandlerSystem call must equal. */
const FULL: Readonly<
  Record<SystemAction, { readonly tool: string; readonly call: SystemTarget }>
> = {
  search_source: {
    tool: 'SearchSource',
    call: defineTool(D.SearchSource, handleSearchSource).call,
  },
  search_object: {
    tool: 'SearchObject',
    call: defineTool(D.SearchObject, handleSearchObject).call,
  },
  where_used: {
    tool: 'GetWhereUsed',
    call: defineTool(D.GetWhereUsed, handleGetWhereUsed).call,
  },
  package_tree: {
    tool: 'GetPackageTree',
    call: defineTool(D.GetPackageTree, handleGetPackageTree).call,
  },
  transports: {
    tool: 'ListTransports',
    call: defineTool(D.ListTransports, handleListTransports).call,
  },
  atc_run: {
    tool: 'RunATC',
    call: defineTool(D.RunATC, handleRunATC).call,
  },
  atc_status: {
    tool: 'GetATCRunStatus',
    call: defineTool(D.GetATCRunStatus, handleGetATCRunStatus).call,
  },
  atc_findings: {
    tool: 'GetATCFindings',
    call: defineTool(D.GetATCFindings, handleGetATCFindings).call,
  },
  atc_results: {
    tool: 'ListATCResults',
    call: defineTool(D.ListATCResults, handleListATCResults).call,
  },
  atc_result: {
    tool: 'GetATCResult',
    call: defineTool(D.GetATCResult, handleGetATCResult).call,
  },
  keyword_documentation: {
    tool: 'GetAbapKeywordDocumentation',
    call: defineTool(
      D.GetAbapKeywordDocumentation,
      handleGetAbapKeywordDocumentation,
    ).call,
  },
};

/** Each action's arguments: valid, enough for its first request. Placeholder names only. */
const ARGS: Readonly<Record<SystemAction, ToolArgs>> = {
  search_source: { query: 'placeholder', packages: ['ZPKG_A'] },
  search_object: { object_name: 'ZCL_A*' },
  where_used: { object_name: 'ZCL_A', object_type: 'class' },
  package_tree: { package_name: 'ZPKG_A' },
  transports: { user: 'USER_A' },
  atc_run: {
    atc_objects: [{ name: 'ZCL_A', type: 'class' }],
    check_variant: 'DEFAULT',
    max_findings: 10,
    wait: true,
  },
  atc_status: { run_id: 'RUN_A' },
  atc_findings: { worklist_id: 'WORKLIST_A' },
  atc_results: { created_by: '*' },
  atc_result: { display_id: 'RESULT_A' },
  keyword_documentation: { query: 'placeholder' },
};

/** The same arguments as the action's full tool names them: the ATC run's objects are its `objects`. */
function fullArgs(action: SystemAction): ToolArgs {
  if (action !== 'atc_run') return ARGS[action];
  const { atc_objects, ...rest } = ARGS.atc_run;
  return { ...rest, objects: atc_objects };
}

/** A well-typed argument only another action takes, per action. */
const FOREIGN: Readonly<Record<SystemAction, ToolArgs>> = {
  search_source: { display_id: 'RESULT_A' },
  search_object: { worklist_id: 'WORKLIST_A' },
  where_used: { display_id: 'RESULT_A' },
  package_tree: { created_by: '*' },
  transports: { query: 'placeholder' },
  atc_run: { worklist_id: 'WORKLIST_A' },
  atc_status: { worklist_id: 'WORKLIST_A' },
  atc_findings: { package_name: 'ZPKG_A' },
  atc_results: { worklist_id: 'WORKLIST_A' },
  atc_result: { packages: ['Z*'] },
  keyword_documentation: { display_id: 'RESULT_A' },
};

/** A wrong-typed argument only another action takes, per action. */
const FOREIGN_WRONG: Readonly<Record<SystemAction, ToolArgs>> = {
  search_source: { display_id: 1 },
  search_object: { worklist_id: 123 },
  where_used: { display_id: 1 },
  package_tree: { created_by: false },
  transports: { query: 7 },
  atc_run: { worklist_id: 9 },
  atc_status: { worklist_id: 9 },
  atc_findings: { package_name: 5 },
  atc_results: { worklist_id: 9 },
  atc_result: { packages: 'Z*' },
  keyword_documentation: { display_id: 1 },
};

/** A wrong-typed or ill-valued argument of the action itself, per action. */
const MALFORMED: Readonly<Record<SystemAction, ToolArgs>> = {
  search_source: { query: '', packages: ['ZPKG_A'] },
  search_object: { object_name: 'Z*', maxResults: 'x' },
  where_used: { object_name: 'ZCL_A', object_type: 'class', objects: 'x' },
  package_tree: { package_name: 'ZPKG_A', include_subpackages: 'yes' },
  transports: { modifiable_only: 'true' },
  atc_run: { atc_objects: [{ name: 'ZCL_A', type: 'no_such_type' }] },
  atc_status: { run_id: 7 },
  atc_findings: { worklist_id: 7 },
  atc_results: { created_by: '*', age_min: '1' },
  atc_result: { display_id: 'RESULT_A', detail: 'everything' },
  keyword_documentation: { query: 'placeholder', topic: 'TOPIC_A' },
};

/** The actions that refuse what they do not take. */
const ATC_RUN_ACTIONS: readonly SystemAction[] = ['atc_run', 'atc_status'];

/** What a call answered, thrown or returned, as text. */
async function answerOf(work: Promise<ToolResultLike>): Promise<string> {
  const answered = await work.then(
    ({ structuredContent: _structured, ...legacy }) => legacy,
    (thrown: unknown) => ({
      thrown: thrown instanceof Error ? thrown.message : String(thrown),
    }),
  );
  return JSON.stringify(answered);
}

/** The length of the random part of an ADT batch envelope's boundary (a UUID). */
const BOUNDARY_ID = 36;

/** `text` with every envelope boundary's random part as `<boundary>`, read by plain string search. */
function boundaryFree(text: string): string {
  const parts = text.split('batch_');
  return parts
    .map((part, i) => (i === 0 ? part : `<boundary>${part.slice(BOUNDARY_ID)}`))
    .join('batch_');
}

/** The requests and the answer of one call on a fresh recording connection. */
async function run(
  variant: ProjectionVariant,
  send: (context: HandlerContext) => Promise<ToolResultLike>,
): Promise<{ requests: string; answered: string; sent: number }> {
  process.env.SAP_SYSTEM_TYPE = variant;
  const connection = recordingConnection();
  declareSystemKind(connection, variant);
  const answered = await answerOf(send({ connection, logger: undefined }));
  const requests: readonly RecordedRequest[] = connection.requests;
  return {
    requests: boundaryFree(JSON.stringify(requests)),
    answered: boundaryFree(answered),
    sent: requests.length,
  };
}

const entry = defineTool(TOOL_DEFINITION, handleHandlerSystem);

/** A HandlerSystem call of `action` with `args`, through its entry. */
const systemOf =
  (action: string, args: ToolArgs) => (context: HandlerContext) =>
    entry.call(context, { action, ...args });

/** Recording doubles of the targets: each records the call it sees. */
function recordingTargets() {
  const seen: Array<{ action: SystemAction; args: ToolArgs }> = [];
  const double =
    (action: SystemAction): SystemTarget =>
    async (_context, args) => {
      seen.push({ action, args });
      return { isError: false, content: [{ type: 'text', text: action }] };
    };
  const targets: Record<SystemAction, SystemTarget> = {
    search_source: double('search_source'),
    search_object: double('search_object'),
    where_used: double('where_used'),
    package_tree: double('package_tree'),
    transports: double('transports'),
    atc_run: double('atc_run'),
    atc_status: double('atc_status'),
    atc_findings: double('atc_findings'),
    atc_results: double('atc_results'),
    atc_result: double('atc_result'),
    keyword_documentation: double('keyword_documentation'),
  };
  return { seen, targets };
}

const context: HandlerContext = {
  connection: recordingConnection(),
  logger: undefined,
};

describe('HandlerSystem', () => {
  const previous = process.env.SAP_SYSTEM_TYPE;

  beforeEach(() => {
    setSystemContext({
      masterSystem: 'SYSTEM_PLACEHOLDER',
      responsible: 'USER_PLACEHOLDER',
    });
  });

  afterEach(() => {
    resetSystemContextCache();
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });

  const perVariant = VARIANTS.flatMap((variant) =>
    SYSTEM_ACTIONS.map((action) => [action, variant] as const),
  );

  it('offers exactly the eleven actions, each one full tool', () => {
    assert.deepStrictEqual(SYSTEM_ACTIONS, [
      'search_source',
      'search_object',
      'where_used',
      'package_tree',
      'transports',
      'atc_run',
      'atc_status',
      'atc_findings',
      'atc_results',
      'atc_result',
      'keyword_documentation',
    ]);
    assert.deepStrictEqual(
      Object.values(FULL).map((full) => full.tool),
      [
        'SearchSource',
        'SearchObject',
        'GetWhereUsed',
        'GetPackageTree',
        'ListTransports',
        'RunATC',
        'GetATCRunStatus',
        'GetATCFindings',
        'ListATCResults',
        'GetATCResult',
        'GetAbapKeywordDocumentation',
      ],
    );
  });

  for (const [action, variant] of perVariant) {
    it(
      format(
        "each action calls exactly its full tool's path: %s on %s",
        action,
        variant,
      ),
      async () => {
        const full = await run(variant, (c) =>
          FULL[action].call(c, fullArgs(action)),
        );
        const system = await run(variant, systemOf(action, ARGS[action]));
        assert.ok(full.sent > 0);
        assert.deepStrictEqual(system, full);
      },
    );
  }

  for (const [action, variant] of perVariant) {
    it(
      format(
        'background is HandlerSystem’s own: %s on %s with background false sends what the full tool sends',
        action,
        variant,
      ),
      async () => {
        const full = await run(variant, (c) =>
          FULL[action].call(c, fullArgs(action)),
        );
        const system = await run(
          variant,
          systemOf(action, { ...ARGS[action], background: false }),
        );
        assert.deepStrictEqual(system, full);
      },
    );
  }

  for (const action of SYSTEM_ACTIONS) {
    it(
      format("each action goes through its target's entry: %s", action),
      async () => {
        const { seen, targets } = recordingTargets();
        const parsed = TOOL_DEFINITION.inputSchema.parse({
          action,
          background: false,
          ...ARGS[action],
        });
        await systemCall(targets, context, parsed);
        // The target gets the call's arguments without action and background.
        assert.deepStrictEqual(seen, [{ action, args: fullArgs(action) }]);
      },
    );
  }

  describe('argument errors, nothing sent', () => {
    it('action is required', async () => {
      const { requests, answered } = await run('onprem', (c) =>
        entry.call(c, { object_name: 'Z*' }),
      );
      assert.ok(
        answered.includes(
          'Input validation error: Invalid arguments for tool HandlerSystem',
        ),
      );
      assert.ok(answered.includes('at action'));
      assert.equal(requests, '[]');
    });

    it('an action outside the list is refused, naming every one', async () => {
      const { requests, answered } = await run('onprem', (c) =>
        entry.call(c, { action: 'search', object_name: 'Z*' }),
      );
      const parsed = TOOL_DEFINITION.inputSchema.safeParse({
        action: 'search',
        object_name: 'Z*',
      });
      assert.equal(parsed.success, false);
      assert.deepStrictEqual(JSON.parse(answered), {
        thrown: invalidArgumentsWords(
          'HandlerSystem',
          parsed.error?.issues ?? [],
        ),
      });
      for (const action of SYSTEM_ACTIONS) assert.ok(answered.includes(action));
      assert.equal(requests, '[]');
    });

    /** Each argument its full tool requires, missing, and the target's words. */
    const MISSING: ReadonlyArray<
      readonly [SystemAction, string, ToolArgs, string]
    > = [
      [
        'search_source',
        'query',
        { packages: ['ZPKG_A'] },
        'HandlerSystem: SearchSource: Invalid input: expected string, received undefined at query',
      ],
      [
        'search_source',
        'packages',
        { query: 'placeholder' },
        'HandlerSystem: SearchSource: Give exactly one of packages and objects: packages when it is not known where the text is, objects when it is. at source_objects',
      ],
      [
        'search_object',
        'object_name',
        {},
        'HandlerSystem: SearchObject: object_name is required at object_name',
      ],
      [
        'where_used',
        'object_name',
        { object_type: 'class' },
        'Object name is required',
      ],
      [
        'where_used',
        'object_type',
        { object_name: 'ZCL_A' },
        'Object type is required',
      ],
      ['package_tree', 'package_name', {}, 'package_name is required'],
      [
        'atc_run',
        'atc_objects',
        {},
        'HandlerSystem: atc_objects is required: the objects to check at atc_objects',
      ],
      [
        'atc_status',
        'run_id',
        {},
        'HandlerSystem: run_id is required: an atc_run without wait answers one at run_id',
      ],
      [
        'atc_status',
        'run_id that is not blank',
        { run_id: ' ' },
        'HandlerSystem: run_id is required: an atc_run without wait answers one at run_id',
      ],
      [
        'atc_findings',
        'worklist_id',
        {},
        'HandlerSystem: GetATCFindings: worklist_id is required. RunATC answers one on every run. at worklist_id',
      ],
      [
        'atc_results',
        'created_by',
        {},
        'HandlerSystem: ListATCResults: created_by is required: a user name, or * for every user. at created_by',
      ],
      [
        'atc_result',
        'display_id',
        {},
        'HandlerSystem: GetATCResult: display_id is required. ListATCResults answers one per result. at display_id',
      ],
    ];

    for (const [action, _argument, args, words] of MISSING) {
      it(
        format(
          "%s without %s: refused in the target's words",
          action,
          _argument,
        ),
        async () => {
          for (const variant of VARIANTS) {
            const { requests, answered } = await run(
              variant,
              systemOf(action, args),
            );
            assert.ok(answered.includes(words));
            assert.equal(requests, '[]');
          }
        },
      );
    }

    for (const action of SYSTEM_ACTIONS) {
      it(
        format(
          'a malformed argument of the action itself is refused before dispatch: %s',
          action,
        ),
        async () => {
          const { seen, targets } = recordingTargets();
          const args = { action, ...MALFORMED[action] };
          const parsed = TOOL_DEFINITION.inputSchema.safeParse(args);
          assert.equal(parsed.success, false);
          const { requests, answered } = await run('onprem', (c) =>
            entry.call(c, args),
          );
          assert.deepStrictEqual(JSON.parse(answered), {
            thrown: invalidArgumentsWords(
              'HandlerSystem',
              parsed.error?.issues ?? [],
            ),
          });
          assert.equal(requests, '[]');
          // The handler never ran: no target saw a call.
          assert.deepStrictEqual(seen, []);
          assert.notEqual(targets, undefined);
        },
      );
    }

    for (const action of SYSTEM_ACTIONS) {
      it(
        format(
          'a wrong-typed argument of another action is refused before dispatch: %s',
          action,
        ),
        async () => {
          const args = { action, ...ARGS[action], ...FOREIGN_WRONG[action] };
          const parsed = TOOL_DEFINITION.inputSchema.safeParse(args);
          assert.equal(parsed.success, false);
          const { requests, answered } = await run('onprem', (c) =>
            entry.call(c, args),
          );
          assert.deepStrictEqual(JSON.parse(answered), {
            thrown: invalidArgumentsWords(
              'HandlerSystem',
              parsed.error?.issues ?? [],
            ),
          });
          assert.equal(requests, '[]');
        },
      );
    }
  });

  describe('the ATC run and its status read', () => {
    /** The call refused with `words`, nothing sent, on both variants. */
    const refusedWith = async (
      action: SystemAction,
      args: ToolArgs,
      words: string,
    ) => {
      for (const variant of VARIANTS) {
        const { requests, answered } = await run(
          variant,
          systemOf(action, args),
        );
        assert.ok(answered.includes(words), answered);
        assert.equal(requests, '[]');
      }
    };

    for (const [name, rest] of [
      ["the system's default variant", {}],
      ['a variant given', { check_variant: 'DEFAULT', max_findings: 10 }],
    ] as const) {
      it(`a run over SAP's recorded answers, ${name}: the full tool's requests and answer`, async () => {
        const recorded = (document: string) => ({
          status: 200,
          data: corpusBody(`atc-run-package-with-findings--${document}`),
        });
        const started = [recorded('02-atc-worklists'), recorded('03-atc-runs')];
        const answers =
          'check_variant' in rest
            ? started
            : [recorded('01-atc-customizing'), ...started];
        const objects = [{ name: 'ZPKG_A', type: 'package' }];
        const calls = [
          (c: HandlerContext) =>
            FULL.atc_run.call(c, { objects, wait: true, ...rest }),
          systemOf('atc_run', { atc_objects: objects, wait: true, ...rest }),
        ];
        const seen = [];
        for (const call of calls) {
          process.env.SAP_SYSTEM_TYPE = 'onprem';
          const connection = recordingConnection(answers);
          declareSystemKind(connection, 'onprem');
          const answered = await call({ connection, logger: undefined });
          assert.ok(!answered.isError, JSON.stringify(answered));
          seen.push({ answered, requests: connection.requests });
        }
        assert.equal(seen[0]?.requests.length, answers.length);
        assert.deepStrictEqual(seen[1], seen[0]);
      });
    }

    it('refuse an argument of another action by name', async () => {
      for (const action of ATC_RUN_ACTIONS) {
        await refusedWith(
          action,
          { ...ARGS[action], ...FOREIGN[action] },
          `worklist_id is not an argument of action ${action} at worklist_id`,
        );
      }
    });

    it("name atc_objects where a run is given where_used's objects", async () => {
      await refusedWith(
        'atc_run',
        { objects: [{ object_name: 'ZCL_A', object_type: 'class' }] },
        'objects is not an argument of action atc_run: its objects are given as atc_objects at objects',
      );
    });

    it('refuse their own arguments on every other action', async () => {
      for (const action of SYSTEM_ACTIONS) {
        if (ATC_RUN_ACTIONS.includes(action)) continue;
        for (const [name, value] of Object.entries({
          ...ARGS.atc_run,
          ...ARGS.atc_status,
        })) {
          await refusedWith(
            action,
            { ...ARGS[action], [name]: value },
            `${name} is not an argument of action ${action} at ${name}`,
          );
        }
      }
    });

    it('a false asks for nothing: wait false on another action passes, other-action flags false on a run too', async () => {
      const findings = await run(
        'onprem',
        systemOf('atc_findings', { ...ARGS.atc_findings, wait: false }),
      );
      assert.deepStrictEqual(
        findings,
        await run('onprem', systemOf('atc_findings', ARGS.atc_findings)),
      );
      const started = await run(
        'onprem',
        systemOf('atc_run', { ...ARGS.atc_run, central_only: false }),
      );
      assert.deepStrictEqual(
        started,
        await run('onprem', systemOf('atc_run', ARGS.atc_run)),
      );
    });

    it('answer at terse alone: terse passes, another level is refused', async () => {
      for (const action of ATC_RUN_ACTIONS) {
        assert.deepStrictEqual(
          await run(
            'onprem',
            systemOf(action, { ...ARGS[action], detail: 'terse' }),
          ),
          await run('onprem', systemOf(action, ARGS[action])),
        );
        for (const detail of ['medium', 'full', 'raw']) {
          await refusedWith(
            action,
            { ...ARGS[action], detail },
            `action ${action} answers at detail terse alone at detail`,
          );
        }
      }
    });

    it("refuse a run's object by the argument it was given in", async () => {
      await refusedWith(
        'atc_run',
        { atc_objects: [{ name: 'ZCL_A', type: 'no_such_type' }] },
        'at atc_objects.0.type',
      );
      await refusedWith('atc_run', { atc_objects: [] }, 'at atc_objects');
    });

    it('offer the object kinds of each variant, as the full tool does', () => {
      const program = {
        action: 'atc_run',
        atc_objects: [{ name: 'ZDEMO', type: 'program' }],
      };
      const { onprem, cloud } = TOOL_DEFINITION.variants;
      const full = D.RunATC.variants;
      const asked = { objects: program.atc_objects };
      assert.equal(
        onprem.inputSchema.safeParse(program).success,
        full.onprem.inputSchema.safeParse(asked).success,
      );
      assert.equal(
        cloud.inputSchema.safeParse(program).success,
        full.cloud.inputSchema.safeParse(asked).success,
      );
    });
  });

  // keyword_documentation's full tool is strict (the spec, §4.2): another
  // action's argument given with it is refused by name, nothing sent.
  for (const variant of VARIANTS) {
    it(
      format(
        "a well-typed argument of another action is refused by keyword_documentation's strict tool on %s",
        variant,
      ),
      async () => {
        const foreign = await run(
          variant,
          systemOf('keyword_documentation', {
            ...ARGS.keyword_documentation,
            ...FOREIGN.keyword_documentation,
          }),
        );
        assert.equal(foreign.sent, 0);
        assert.ok(
          foreign.answered.includes('Unrecognized key'),
          foreign.answered,
        );
        assert.ok(foreign.answered.includes('display_id'), foreign.answered);
      },
    );
  }

  for (const [action, variant] of perVariant.filter(
    ([action]) =>
      action !== 'keyword_documentation' && !ATC_RUN_ACTIONS.includes(action),
  )) {
    it(
      format(
        'a well-typed argument of another action is dropped: %s on %s',
        action,
        variant,
      ),
      async () => {
        const plain = await run(variant, systemOf(action, ARGS[action]));
        const foreign = await run(
          variant,
          systemOf(action, { ...ARGS[action], ...FOREIGN[action] }),
        );
        assert.deepStrictEqual(foreign, plain);
      },
    );
  }

  for (const [action, variant] of perVariant) {
    it(
      format('a key no action declares is dropped: %s on %s', action, variant),
      async () => {
        const plain = await run(variant, systemOf(action, ARGS[action]));
        const undeclared = await run(
          variant,
          systemOf(action, { ...ARGS[action], made_up_key: 'x' }),
        );
        assert.deepStrictEqual(undeclared, plain);
      },
    );
  }

  const DETAIL_TAKERS: readonly SystemAction[] = [
    'search_source',
    'search_object',
    'where_used',
    'package_tree',
    'transports',
    'atc_findings',
    'atc_results',
    'atc_result',
  ];

  for (const [action, detail] of DETAIL_TAKERS.flatMap((action) =>
    (['terse', 'medium', 'full', 'raw'] as const).map(
      (detail) => [action, detail] as const,
    ),
  )) {
    it(
      format(
        "detail is each detail-taking action's own: %s with %s answers as the full tool",
        action,
        detail,
      ),
      async () => {
        const args = { ...ARGS[action], detail };
        const full = await run('onprem', (c) => FULL[action].call(c, args));
        const system = await run('onprem', systemOf(action, args));
        assert.deepStrictEqual(system, full);
      },
    );
  }

  for (const action of SYSTEM_ACTIONS.filter(
    (action) =>
      !DETAIL_TAKERS.includes(action) && !ATC_RUN_ACTIONS.includes(action),
  )) {
    it(format('the other actions drop detail: %s', action), async () => {
      const plain = await run('onprem', systemOf(action, ARGS[action]));
      const detailed = await run(
        'onprem',
        systemOf(action, { ...ARGS[action], detail: 'full' }),
      );
      assert.deepStrictEqual(detailed, plain);
    });
  }

  describe('the action alone picks the tool', () => {
    it('atc_results with a worklist_id still lists the ATC results', async () => {
      const full = await run('onprem', (c) =>
        FULL.atc_results.call(c, ARGS.atc_results),
      );
      const system = await run(
        'onprem',
        systemOf('atc_results', {
          ...ARGS.atc_results,
          worklist_id: 'WORKLIST_A',
        }),
      );
      assert.deepStrictEqual(system, full);
    });

    it('atc_findings with a display_id and no worklist_id is refused for the worklist_id', async () => {
      const { requests, answered } = await run(
        'onprem',
        systemOf('atc_findings', { display_id: 'RESULT_A' }),
      );
      assert.ok(
        answered.includes(
          'HandlerSystem: GetATCFindings: worklist_id is required. RunATC answers one on every run. at worklist_id',
        ),
      );
      assert.equal(requests, '[]');
    });
  });
});
