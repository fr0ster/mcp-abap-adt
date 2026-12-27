/**
 * `HandlerTest`, against the real adt-clients over a recording connection
 * declared each variant (and HandlerRun's `atc_run`, the run its reads
 * follow):
 *
 * - each ATC action is its full tool's call: the same requests and answer
 *   (`atc_run` over SAP's recorded answers of a package run), its items
 *   given in the compact vocabulary (`object_type`, `object_name`,
 *   `parent_name`, `include`) and handed on in ATC's;
 * - the contract refuses, before anything is sent, a field the action does
 *   not take and one it needs (SC12's words);
 * - the syntax check names a function module's group in `parent_name`, and
 *   reads `source_code` for the types whose check takes it alone;
 * - each variant offers the syntax and ATC types it serves.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { format } from 'node:util';
import { compactRunEntries } from '@mcp-abap-adt/compact-modify';
import {
  atcRunObjects,
  syntaxTypesOn,
  TEST_ACTIONS,
  TEST_READS,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  defineTool,
  type HandlerContext,
  type ToolArgs,
  type ToolResultLike,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleGetATCFindings,
  handleGetATCResult,
  handleGetATCRunStatus,
  handleListATCResults,
  handleRunATC,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import { corpusBody } from '../../../src/__tests__/helpers/adtCorpus';
import { listedJson } from '../../../src/__tests__/helpers/listedJson';
import { setSystemContext } from '../../../src/__tests__/helpers/processSystemContext';
import { recordingConnection } from '../../../src/__tests__/helpers/recordingConnection';
import {
  ATC_OBJECT_TYPES,
  COMPACT_CHECK,
  type ProjectionVariant,
} from '../../../src/lib/adtProjections';
import { resetSystemContextCache } from '../../../src/lib/systemContext';
import { declareSystemKind } from '../../../src/lib/systemKind';
import {
  handleHandlerTest,
  TOOL_DEFINITION,
} from '../handlers/handleHandlerTest';

const VARIANTS: readonly ProjectionVariant[] = ['onprem', 'cloud'];

const D = READ_DEFINITIONS;

/** Each ATC action's full tool, through its entry. */
const FULL = {
  atc_run: defineTool(D.RunATC, handleRunATC),
  atc_status: defineTool(D.GetATCRunStatus, handleGetATCRunStatus),
  atc_findings: defineTool(D.GetATCFindings, handleGetATCFindings),
  atc_results: defineTool(D.ListATCResults, handleListATCResults),
  atc_result: defineTool(D.GetATCResult, handleGetATCResult),
} as const;

/** The ATC reads, each with valid arguments: the same in both tools. */
const ATC_READS = [
  ['atc_status', { run_id: 'RUN_A' }],
  ['atc_findings', { worklist_id: 'WORKLIST_A' }],
  ['atc_results', { created_by: '*' }],
  ['atc_result', { display_id: 'RESULT_A' }],
] as const;

const entry = defineTool(TOOL_DEFINITION, handleHandlerTest);

/** HandlerRun's entry: the ATC run is its `atc_run`. */
const runEntry = compactRunEntries().find(
  (each) => each.toolDefinition.name === 'HandlerRun',
);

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

/** The requests and the answer of one call on a fresh recording connection. */
async function run(
  variant: ProjectionVariant,
  send: (context: HandlerContext) => Promise<ToolResultLike>,
  answers: ReadonlyArray<{ status: number; data: string }> = [],
): Promise<{ requests: string; answered: string; sent: number }> {
  process.env.SAP_SYSTEM_TYPE = variant;
  const connection = recordingConnection([...answers]);
  declareSystemKind(connection, variant);
  const answered = await answerOf(send({ connection, logger: undefined }));
  return {
    requests: JSON.stringify(connection.requests),
    answered,
    sent: connection.requests.length,
  };
}

/** A HandlerTest call of `action` with `args` (an `atc_run` HandlerRun's), through its entry. */
const testOf =
  (action: string, args: ToolArgs) => (context: HandlerContext) => {
    const tool = action === 'atc_run' ? runEntry : entry;
    assert.ok(tool !== undefined, 'HandlerRun is a run entry');
    return tool.call(context, { action, ...args });
  };

/** The call refused with `words`, nothing sent, on both variants. */
async function refusedWith(action: string, args: ToolArgs, words: string) {
  for (const variant of VARIANTS) {
    const { answered, sent } = await run(variant, testOf(action, args));
    assert.ok(answered.includes(words), answered);
    assert.equal(sent, 0, `${variant}: ${answered}`);
  }
}

describe('HandlerTest, every action a read', () => {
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

  it('serves every action, each a read: the runs are in HandlerRun', () => {
    assert.deepStrictEqual([...TEST_READS], [...TEST_ACTIONS]);
    const actions: readonly string[] = TEST_ACTIONS;
    assert.equal(actions.includes('unit_run'), false);
    assert.equal(actions.includes('atc_run'), false);
    assert.equal(TOOL_DEFINITION.readOnlyHint, true);
    for (const variant of VARIANTS) {
      const action = listedJson(TOOL_DEFINITION.variants[variant].inputSchema)
        .properties?.action;
      assert.ok(typeof action === 'object');
      assert.deepStrictEqual(action.enum, [...TEST_READS]);
    }
  });

  describe('each ATC action is its full tool', () => {
    for (const [name, rest] of [
      ["the system's default variant", {}],
      ['a variant given', { check_variant: 'DEFAULT', max_findings: 10 }],
    ] as const) {
      it(`atc_run over SAP's recorded answers, ${name}: the full tool's requests and answer`, async () => {
        const recorded = (document: string) => ({
          status: 200,
          data: corpusBody(`atc-run-package-with-findings--${document}`),
        });
        const started = [recorded('02-atc-worklists'), recorded('03-atc-runs')];
        const answers =
          'check_variant' in rest
            ? started
            : [recorded('01-atc-customizing'), ...started];
        const full = await run(
          'onprem',
          (c) =>
            FULL.atc_run.call(c, {
              objects: [{ name: 'ZPKG_A', type: 'package' }],
              wait: true,
              ...rest,
            }),
          answers,
        );
        const compact = await run(
          'onprem',
          testOf('atc_run', {
            atc_objects: [{ object_type: 'PACKAGE', object_name: 'ZPKG_A' }],
            wait: true,
            ...rest,
          }),
          answers,
        );
        assert.equal(full.sent, answers.length, full.answered);
        assert.equal(compact.requests, full.requests);
        assert.ok(!compact.answered.includes('"isError":true'));
      });
    }

    for (const variant of VARIANTS) {
      for (const [action, args] of ATC_READS) {
        it(
          format('%s on %s sends what its full tool sends', action, variant),
          async () => {
            const full = await run(variant, (c) =>
              FULL[action].call(c, { ...args }),
            );
            const compact = await run(variant, testOf(action, args));
            assert.ok(full.sent > 0, full.answered);
            assert.equal(compact.requests, full.requests);
          },
        );
      }
    }
  });

  describe('an ATC item in the compact vocabulary', () => {
    it('is handed on in ATC words', () => {
      assert.deepStrictEqual(
        atcRunObjects([
          { object_type: 'CLASS', object_name: 'ZCL_A' },
          {
            object_type: 'CLASS',
            object_name: 'ZCL_A',
            include: 'testclasses',
          },
          { object_type: 'INCLUDE', object_name: 'ZINC_A' },
          {
            object_type: 'FUNCTION_INCLUDE',
            object_name: 'LZFG_AU01',
            parent_name: 'ZFG_A',
          },
          { object_type: 'DDL', object_name: 'ZI_A' },
        ]),
        [
          { name: 'ZCL_A', type: 'class' },
          { name: 'ZCL_A', type: 'class_include', include_kind: 'testclasses' },
          { name: 'ZINC_A', type: 'program_include' },
          {
            name: 'LZFG_AU01',
            type: 'function_include',
            function_group: 'ZFG_A',
          },
          { name: 'ZI_A', type: 'ddl_source' },
        ],
      );
    });

    for (const [name, item, words] of [
      [
        'a parent_name beside a class',
        { object_type: 'CLASS', object_name: 'ZCL_A', parent_name: 'ZFG_A' },
        'atc_objects[0].parent_name is read for object_type FUNCTION_INCLUDE alone',
      ],
      [
        'an include beside an interface',
        {
          object_type: 'INTERFACE',
          object_name: 'ZIF_A',
          include: 'testclasses',
        },
        'atc_objects[0].include is read for object_type CLASS alone',
      ],
      [
        'a function include without its group',
        { object_type: 'FUNCTION_INCLUDE', object_name: 'LZFG_AU01' },
        'atc_objects[0].parent_name is required for object_type FUNCTION_INCLUDE',
      ],
    ] as const) {
      it(`refuses ${name}, nothing sent`, async () => {
        await refusedWith('atc_run', { atc_objects: [item] }, words);
      });
    }

    it('refuses a type outside its enum at the parse, nothing sent', async () => {
      await refusedWith(
        'atc_run',
        { atc_objects: [{ object_type: 'TRANSPORT', object_name: 'X' }] },
        'object_type',
      );
    });
  });

  describe('the contract, before anything is sent', () => {
    it('refuses a field the action does not take, by name', async () => {
      await refusedWith(
        'syntax',
        { object_type: 'CLASS', object_name: 'ZCL_A', worklist_id: 'W' },
        'worklist_id is not an argument of action syntax',
      );
      await refusedWith(
        'atc_status',
        { run_id: 'RUN_A', worklist_id: 'W' },
        'worklist_id is not an argument of action atc_status',
      );
    });

    for (const [action, args, field] of [
      ['syntax', { object_type: 'CLASS' }, 'object_name'],
      ['unit_status', {}, 'run_id'],
      ['unit_result', {}, 'run_id'],
      ['cds_status', {}, 'run_id'],
      ['cds_result', {}, 'run_id'],
      ['atc_run', {}, 'atc_objects'],
      ['atc_status', {}, 'run_id'],
      ['atc_findings', {}, 'worklist_id'],
      ['atc_results', {}, 'created_by'],
      ['atc_result', {}, 'display_id'],
    ] as const) {
      it(`${action} without ${field}: "${field} is required for ${action}"`, async () => {
        await refusedWith(action, args, `${field} is required for ${action}`);
      });
    }

    it('refuses a name no action declares', async () => {
      await refusedWith(
        'syntax',
        { object_type: 'CLASS', object_name: 'ZCL_A', objects: [] },
        'objects is not an argument of HandlerTest',
      );
    });
  });

  describe('the syntax check', () => {
    it("names a function module's group in parent_name: one request, the module under its group", async () => {
      const { requests, sent } = await run(
        'onprem',
        testOf('syntax', {
          object_type: 'FUNCTION_MODULE',
          object_name: 'ZFM_A',
          parent_name: 'ZFG_A',
        }),
      );
      assert.equal(sent, 1, requests);
      assert.ok(
        requests.includes('/sap/bc/adt/functions/groups/zfg_a/fmodules/zfm_a'),
        requests,
      );
    });

    it('refuses parent_name beside another type, nothing sent', async () => {
      await refusedWith(
        'syntax',
        { object_type: 'CLASS', object_name: 'ZCL_A', parent_name: 'ZFG_A' },
        'parent_name is read for object_type FUNCTION_MODULE alone, not CLASS',
      );
    });

    it('reads source_code for CLASS, STRUCTURE and DDL alone, nothing sent', async () => {
      await refusedWith(
        'syntax',
        {
          object_type: 'PROGRAM',
          object_name: 'ZPROG_A',
          source_code: 'REPORT zprog_a.',
        },
        'source_code is read for object_type CLASS, STRUCTURE, DDL alone, not PROGRAM',
      );
    });

    for (const variant of VARIANTS) {
      it(`on ${variant}: one check request of a class`, async () => {
        const { requests, sent } = await run(
          variant,
          testOf('syntax', { object_type: 'CLASS', object_name: 'ZCL_A' }),
        );
        assert.equal(sent, 1, requests);
        assert.ok(requests.includes('/sap/bc/adt/checkruns'), requests);
      });
    }
  });

  describe('each variant offers what it serves', () => {
    for (const variant of VARIANTS) {
      it(`${variant}: the syntax check's types, and the ATC item types SAP serves there (HandlerRun's atc_run)`, () => {
        const json = listedJson(TOOL_DEFINITION.variants[variant].inputSchema);
        const syntax = json.properties?.object_type;
        assert.ok(typeof syntax === 'object');
        assert.deepStrictEqual(syntax.enum, [...COMPACT_CHECK[variant]]);
        assert.deepStrictEqual(
          [...syntaxTypesOn(variant)],
          [...COMPACT_CHECK[variant]],
        );
        assert.ok(runEntry !== undefined, 'HandlerRun is a run entry');
        const runVariants = runEntry.toolDefinition.variants;
        assert.ok(runVariants !== undefined, 'HandlerRun states its variants');
        const items = listedJson(runVariants[variant].inputSchema).properties
          ?.atc_objects;
        assert.ok(typeof items === 'object' && typeof items.items === 'object');
        const itemType =
          !Array.isArray(items.items) &&
          typeof items.items.properties?.object_type === 'object'
            ? items.items.properties.object_type.enum
            : undefined;
        assert.ok(itemType !== undefined && itemType.length > 0);
        // Each listed item type maps to an ATC kind this variant serves.
        const served: readonly string[] = ATC_OBJECT_TYPES[variant];
        for (const type of itemType) {
          const mapped = atcRunObjects([
            {
              object_type: String(type) as never,
              object_name: 'X',
              ...(type === 'FUNCTION_INCLUDE' ? { parent_name: 'G' } : {}),
            },
          ]);
          assert.ok(!(mapped instanceof Error), String(type));
          assert.ok(
            served.includes(String(mapped[0]?.type)),
            `${variant}: ${String(type)}`,
          );
        }
      });
    }
  });
});
