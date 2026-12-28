/**
 * Compact HandlerRead's object parts: one part, one request (spec §4.6, the
 * owner's rule: compact is one ADT request per tool call).
 *
 * - `part: 'source'` (and an absent part) reads the source alone, `part:
 *   'metadata'` the metadata document alone — one request each, held open,
 *   answered with a document and answered `404` alike; the answer carries the
 *   part read, `{ part: 'source', source }` or `{ part: 'metadata', metadata }`,
 *   the same keys for every type;
 * - DOMAIN, DATA_ELEMENT, FUNCTION_GROUP, TABLE_TYPE and PACKAGE have no source: `source`
 *   is refused before any request, naming the parts the type has;
 * - FUNCTION_MODULE takes its group in the arguments (`parent_name`; the
 *   object parts' own reads, `readGet`, take `GROUP|MODULE` or
 *   `function_group_name`): its metadata is read at that group first, and
 *   its source is read there when the metadata names that group (#2: SAP
 *   ignores the group of a module's address) — two requests; its metadata
 *   part is the one metadata read;
 * - a package's node structure (`DEVC/K`, GetNodeStructure's one read, a
 *   part of no group since the regroup) is one request: a blank body
 *   answers an empty listing that states both of its readings;
 * - `urls` is the owner's exception and answers as before.
 *
 * Each call goes through HandlerRead's handler (`run`); what HandlerRead
 * cannot name — a class's local includes, a module named `GROUP|MODULE` —
 * goes to the object parts' own reads (`runGet`), past HandlerRead's checks.
 *
 * Real adt-clients code runs over the batch proof's counting connection.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { format } from 'node:util';
import { defineTool, type HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  handleGetNodeStructureOnce,
  handleGetServiceBindingPreviewUrl,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import { corpusBody } from '../../../src/__tests__/helpers/adtCorpus';
import {
  assertMatchObject,
  assertNoProperty,
} from '../../../src/__tests__/helpers/assertions';
import {
  type Answer,
  countingConnection,
  type Mode,
} from '../../../src/__tests__/helpers/batchHarness';
import { readGet } from '../handlers/compactGetReads';
import {
  TOOL_DEFINITION as HANDLER_READ,
  handleHandlerRead,
} from '../handlers/handleHandlerRead';

// The process declares its system type, as every launcher requires: the ADT
// client is the declared variant's (`variantOf`), never a default.
process.env.SAP_SYSTEM_TYPE = 'onprem';

const silent = { debug() {}, info() {}, warn() {}, error() {} };

/** Lets every queued callback and immediate run, so a held handler sends all it can. */
async function settle(): Promise<void> {
  for (let i = 0; i < 50; i += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

type Run = { sent: string[]; answer?: Answer };

async function runWith(
  handler: (context: HandlerContext, args: never) => unknown,
  mode: Mode,
  args: Record<string, unknown>,
  body?: string,
): Promise<Run> {
  const counting = countingConnection(mode, body);
  const context = {
    connection: counting.connection,
    logger: silent,
  } as unknown as HandlerContext;
  const pending = Promise.resolve(
    handler(context, structuredClone(args) as never),
  ) as Promise<Answer>;
  if (mode === 'pending') {
    pending.catch(() => undefined);
    await settle();
    return { sent: [...counting.sent] };
  }
  const answer = await pending.catch((thrown: unknown) => ({
    isError: true,
    content: [{ text: String(thrown) }],
  }));
  return { sent: counting.sent, answer };
}

/** A call of HandlerRead, through its entry as a client calls it. */
const run = (mode: Mode, args: Record<string, unknown>, body?: string) =>
  runWith(
    defineTool(HANDLER_READ, handleHandlerRead).call as never,
    mode,
    args,
    body,
  );

/** A call of the object parts' own reads, past HandlerRead's checks. */
const runGet = (mode: Mode, args: Record<string, unknown>, body?: string) =>
  runWith(readGet as never, mode, args, body);

const textOf = (answer?: Answer) => answer?.content?.[0]?.text ?? '';
const jsonOf = (answer?: Answer) =>
  JSON.parse(textOf(answer)) as Record<string, unknown>;

/** The types with a source and a metadata document. */
const BOTH: Array<[string, Record<string, unknown>]> = [
  ['TABLE', { object_name: 'TAB_A' }],
  ['STRUCTURE', { object_name: 'STRU_A' }],
  ['DDL', { object_name: 'DDL_A' }],
  ['SERVICE_DEFINITION', { object_name: 'SRVD_A' }],
  ['SERVICE_BINDING', { object_name: 'SRVB_A' }],
  ['CLASS', { object_name: 'CLAS_A' }],
  ['PROGRAM', { object_name: 'PROG_A' }],
  ['INCLUDE', { object_name: 'INCL_A' }],
  ['INTERFACE', { object_name: 'INTF_A' }],
  ['FUNCTION_GROUP', { object_name: 'FUGR_A' }],
  ['BEHAVIOR_DEFINITION', { object_name: 'BDEF_A' }],
  ['BEHAVIOR_IMPLEMENTATION', { object_name: 'BIMP_A' }],
  ['METADATA_EXTENSION', { object_name: 'DDLX_A' }],
];

/** The types with a source alone (a class's includes): read by `runGet`, no HandlerRead type. */
const SOURCE_ONLY: Array<[string, Record<string, unknown>]> = [
  ['LOCAL_TEST_CLASS', { class_name: 'CLAS_A' }],
  ['LOCAL_TYPES', { class_name: 'CLAS_A' }],
  ['LOCAL_DEFINITIONS', { class_name: 'CLAS_A' }],
  ['LOCAL_MACROS', { class_name: 'CLAS_A' }],
];

/** The types without a source, and the parts each has. */
const SOURCELESS: Array<[string, Record<string, unknown>, string]> = [
  [
    'DOMAIN',
    { object_name: 'DOM_A' },
    'metadata, draft, versions, version_source, version_diff',
  ],
  [
    'DATA_ELEMENT',
    { object_name: 'DTEL_A' },
    'metadata, draft, versions, version_source, version_diff',
  ],
  ['TABLE_TYPE', { object_name: 'TTYP_A' }, 'metadata, draft, versions'],
  ['PACKAGE', { object_name: 'PKG_A' }, 'metadata'],
];

const MODES: Mode[] = ['pending', 'document', 'not-found'];

describe('compact HandlerRead object parts: one part, one request', () => {
  for (const [object_type, names, read] of [
    ...BOTH.map(([t, n]) => [t, n, run] as const),
    ...SOURCE_ONLY.map(([t, n]) => [t, n, runGet] as const),
  ]) {
    describe(format('%s', object_type), () => {
      for (const [_label, part] of [
        ['source', { part: 'source' }],
        ['absent', {}],
      ] satisfies [string, Record<string, unknown>][]) {
        it(
          format(
            'part %s: exactly one request, held, answered and 404 alike',
            _label,
          ),
          async () => {
            const args = { object_type, ...names, ...part };
            const [held, documented, refused] = await Promise.all(
              MODES.map((mode) => read(mode, args)),
            );
            assert.equal(held.sent.length, 1);
            assert.deepStrictEqual(documented.sent, held.sent);
            assert.deepStrictEqual(refused.sent, held.sent);
          },
        );
      }

      it('source answers the source only', async () => {
        const { answer } = await read('document', {
          object_type,
          ...names,
          part: 'source',
        });
        assert.notEqual(answer?.isError, true);
        const body = jsonOf(answer);
        assert.equal(body.part, 'source');
        assert.ok('source' in Object(body));
        assertNoProperty(body, 'metadata');
      });
    });
  }

  for (const [object_type, names] of [
    ...BOTH,
    ...SOURCELESS.map(([t, n]) => [t, n] as [string, Record<string, unknown>]),
  ]) {
    describe(format('%s', object_type), () => {
      it('part metadata: exactly one request, held, answered and 404 alike', async () => {
        const args = { object_type, ...names, part: 'metadata' };
        const [held, documented, refused] = await Promise.all(
          MODES.map((mode) => run(mode, args)),
        );
        assert.equal(held.sent.length, 1);
        assert.deepStrictEqual(documented.sent, held.sent);
        assert.deepStrictEqual(refused.sent, held.sent);
      });

      it('metadata answers the metadata only', async () => {
        // A package's terse is TSV (its sub-packages as rows): its JSON is
        // medium's.
        const { answer } = await run('document', {
          object_type,
          ...names,
          part: 'metadata',
          ...(object_type === 'PACKAGE' ? { detail: 'medium' } : {}),
        });
        assert.notEqual(answer?.isError, true);
        const body = jsonOf(answer);
        assert.equal(body.part, 'metadata');
        assert.ok('metadata' in Object(body));
        assertNoProperty(body, 'source');
      });
    });
  }

  // A service binding has one document: its source and its metadata are the
  // same read (adt-clients' `readMetadata` fetches the resource `read` does).
  for (const [object_type, names] of BOTH.filter(
    ([t]) => t !== 'SERVICE_BINDING',
  )) {
    it(
      format('%s: source and metadata are two different requests', object_type),
      async () => {
        const source = await run('pending', { object_type, ...names });
        const metadata = await run('pending', {
          object_type,
          ...names,
          part: 'metadata',
        });
        assert.notDeepStrictEqual(source.sent[0], metadata.sent[0]);
      },
    );
  }

  for (const [object_type, names, parts] of SOURCELESS) {
    describe(format('%s has no source', object_type), () => {
      it('part source is refused before any request, naming its parts', async () => {
        const { sent, answer } = await run('document', {
          object_type,
          ...names,
          part: 'source',
        });
        assert.deepStrictEqual(sent, []);
        assert.equal(answer?.isError, true);
        assert.ok(
          textOf(answer).includes(
            `part=source is not available for object_type=${object_type}. It offers: ${parts}.`,
          ),
        );
      });

      it('part absent reads its metadata: the one request part metadata sends, answered as metadata', async () => {
        const absent = await run('document', {
          object_type,
          ...names,
          ...(object_type === 'PACKAGE' ? { detail: 'medium' } : {}),
        });
        const metadata = await run('document', {
          object_type,
          ...names,
          part: 'metadata',
          ...(object_type === 'PACKAGE' ? { detail: 'medium' } : {}),
        });
        assert.equal(absent.sent.length, 1);
        assert.deepStrictEqual(absent.sent, metadata.sent);
        assert.notEqual(absent.answer?.isError, true);
        assert.equal(jsonOf(absent.answer).part, 'metadata');
      });
    });
  }

  describe('FUNCTION_MODULE: the group in the arguments', () => {
    // The corpus module, at the group its metadata states.
    const MODULE_METADATA =
      'GET /sap/bc/adt/functions/groups/zmcp_shr_fgrp/fmodules/z_mcp_shr_fm?version=active';
    const MODULE_SOURCE =
      'GET /sap/bc/adt/functions/groups/zmcp_shr_fgrp/fmodules/z_mcp_shr_fm/source/main?version=active';

    for (const [_label, names, read] of [
      [
        'parent_name (HandlerRead)',
        { object_name: 'Z_MCP_SHR_FM', parent_name: 'ZMCP_SHR_FGRP' },
        run,
      ],
      [
        'GROUP|MODULE',
        { function_module_name: 'ZMCP_SHR_FGRP|Z_MCP_SHR_FM' },
        runGet,
      ],
      [
        'function_group_name',
        {
          function_module_name: 'Z_MCP_SHR_FM',
          function_group_name: 'ZMCP_SHR_FGRP',
        },
        runGet,
      ],
      [
        'both, agreeing',
        {
          function_module_name: 'zmcp_shr_fgrp|z_mcp_shr_fm',
          function_group_name: 'ZMCP_SHR_FGRP',
        },
        runGet,
      ],
    ] satisfies [string, Record<string, unknown>, typeof run][]) {
      it(
        format(
          'source by %s: the metadata read at that group, then the source there when the group holds the module',
          _label,
        ),
        async () => {
          const args = { object_type: 'FUNCTION_MODULE', ...names };
          const [held, documented, refused] = await Promise.all(
            MODES.map((mode) => read(mode, args)),
          );
          assert.deepStrictEqual(held.sent, [MODULE_METADATA]);
          assert.deepStrictEqual(documented.sent, [
            MODULE_METADATA,
            MODULE_SOURCE,
          ]);
          assert.deepStrictEqual(refused.sent, [MODULE_METADATA]);
          assert.equal(refused.answer?.isError, true);
        },
      );
    }

    it('part metadata: exactly one request, the metadata, held, answered and 404 alike', async () => {
      const args = {
        object_type: 'FUNCTION_MODULE',
        object_name: 'Z_MCP_SHR_FM',
        parent_name: 'ZMCP_SHR_FGRP',
        part: 'metadata',
      };
      const [held, documented, refused] = await Promise.all(
        MODES.map((mode) => run(mode, args)),
      );
      assert.deepStrictEqual(held.sent, [MODULE_METADATA]);
      assert.deepStrictEqual(documented.sent, held.sent);
      assert.deepStrictEqual(refused.sent, held.sent);
      assert.notEqual(documented.answer?.isError, true);
      const body = jsonOf(documented.answer);
      assert.equal(body.part, 'metadata');
      assert.ok('metadata' in Object(body));
      assertNoProperty(body, 'source');
    });

    it("a caller's own isError argument is sent on as an argument, the read answered", async () => {
      // HandlerRead refuses an argument it has not; the parts' own read
      // takes the call's arguments as they come.
      const { sent, answer } = await runGet('document', {
        object_type: 'FUNCTION_MODULE',
        function_module_name: 'ZMCP_SHR_FGRP|Z_MCP_SHR_FM',
        isError: true,
      });
      assert.deepStrictEqual(sent, [MODULE_METADATA, MODULE_SOURCE]);
      assert.notEqual(answer?.isError, true);
      assertMatchObject(jsonOf(answer), { part: 'source' });
    });

    it('answers the module and its group', async () => {
      const { answer } = await run('document', {
        object_type: 'FUNCTION_MODULE',
        object_name: 'Z_MCP_SHR_FM',
        parent_name: 'ZMCP_SHR_FGRP',
      });
      assert.notEqual(answer?.isError, true);
      assertMatchObject(jsonOf(answer), {
        function_module_name: 'Z_MCP_SHR_FM',
        function_group_name: 'ZMCP_SHR_FGRP',
        part: 'source',
      });
    });

    it('no group: the repository search names it first', async () => {
      const { sent } = await run('document', {
        object_type: 'FUNCTION_MODULE',
        object_name: 'FM_A',
      });
      assert.equal(
        sent[0],
        'GET /sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=FM_A&objectType=FUNC',
      );
    });

    for (const [_label, names, words] of [
      [
        'two groups',
        { function_module_name: 'FUGR_A|FM_A', function_group_name: 'FUGR_B' },
        'names group FUGR_A, function_group_name names FUGR_B',
      ],
      [
        'an empty half',
        { function_module_name: '|FM_A' },
        'FUNCTION_MODULE is named GROUP|MODULE, with function_group_name, or alone',
      ],
      [
        'more than one |',
        { function_module_name: 'FUGR_A|FM_A|EXTRA' },
        'FUNCTION_MODULE is named GROUP|MODULE, with function_group_name, or alone',
      ],
    ] satisfies [string, Record<string, unknown>, string][]) {
      it(format('%s: refused before any request', _label), async () => {
        const { sent, answer } = await runGet('document', {
          object_type: 'FUNCTION_MODULE',
          ...names,
        });
        assert.deepStrictEqual(sent, []);
        assert.equal(answer?.isError, true);
        assert.ok(textOf(answer).includes(words));
      });
    }
  });

  describe('INCLUDE: the source and the metadata document, one request each', () => {
    const SOURCE = "REPORT zincl.\n  WRITE 'x'.\n";

    for (const [_label, part, request] of [
      [
        'absent',
        {},
        'GET /sap/bc/adt/programs/includes/incl_a/source/main?version=active',
      ],
      [
        'source',
        { part: 'source' },
        'GET /sap/bc/adt/programs/includes/incl_a/source/main?version=active',
      ],
      [
        'source, inactive',
        { part: 'source', version: 'inactive' },
        'GET /sap/bc/adt/programs/includes/incl_a/source/main?version=inactive',
      ],
      [
        'source, workingArea',
        { part: 'source', version: 'workingArea' },
        'GET /sap/bc/adt/programs/includes/incl_a/source/main?version=workingArea',
      ],
      [
        'metadata',
        { part: 'metadata' },
        'GET /sap/bc/adt/programs/includes/incl_a?version=active',
      ],
      [
        'metadata, workingArea',
        { part: 'metadata', version: 'workingArea' },
        'GET /sap/bc/adt/programs/includes/incl_a?version=workingArea',
      ],
    ] satisfies [string, Record<string, unknown>, string][]) {
      it(format('part %s: exactly that request', _label), async () => {
        for (const mode of MODES) {
          const { sent } = await run(mode, {
            object_type: 'INCLUDE',
            object_name: 'INCL_A',
            ...part,
          });
          assert.deepStrictEqual(sent, [request]);
        }
      });
    }

    it('source answers { part: "source", source } beside the name', async () => {
      const { answer } = await run(
        'document',
        { object_type: 'INCLUDE', object_name: 'incl_a' },
        SOURCE,
      );
      assert.notEqual(answer?.isError, true);
      assert.deepStrictEqual(jsonOf(answer), {
        success: true,
        include_name: 'INCL_A',
        version: 'active',
        part: 'source',
        source: SOURCE,
      });
    });

    it('source with a version answers it beside the source', async () => {
      const { answer } = await run(
        'document',
        {
          object_type: 'INCLUDE',
          object_name: 'INCL_A',
          version: 'inactive',
        },
        SOURCE,
      );
      assert.deepStrictEqual(jsonOf(answer), {
        success: true,
        include_name: 'INCL_A',
        version: 'inactive',
        part: 'source',
        source: SOURCE,
      });
    });

    it('metadata answers { part: "metadata", metadata } beside the name', async () => {
      const DOCUMENT = '<include:abapInclude adtcore:name="INCL_A"/>';
      const { answer } = await run(
        'document',
        { object_type: 'INCLUDE', object_name: 'INCL_A', part: 'metadata' },
        DOCUMENT,
      );
      assert.deepStrictEqual(jsonOf(answer), {
        success: true,
        include_name: 'INCL_A',
        part: 'metadata',
        metadata: DOCUMENT,
      });
    });

    for (const part of ['source', 'metadata']) {
      it(
        format(
          'part %s with another version: refused by HandlerRead’s version before any request, naming the three',
          part,
        ),
        async () => {
          const { sent, answer } = await run('document', {
            object_type: 'INCLUDE',
            object_name: 'INCL_A',
            part,
            version: 'latest',
          });
          assert.deepStrictEqual(sent, []);
          assert.equal(answer?.isError, true);
          assert.ok(
            textOf(answer).includes(
              'Invalid arguments for tool HandlerRead: Invalid option: expected one of "active"|"inactive"|"workingArea" at version',
            ),
          );
        },
      );
    }

    describe('on ABAP cloud', () => {
      before(() => {
        process.env.SAP_SYSTEM_TYPE = 'cloud';
      });
      after(() => {
        process.env.SAP_SYSTEM_TYPE = 'onprem';
      });

      for (const [part, request] of [
        [
          'source',
          'GET /sap/bc/adt/programs/includes/incl_a/source/main?version=active',
        ],
        ['metadata', 'GET /sap/bc/adt/programs/includes/incl_a?version=active'],
      ]) {
        it(format('part %s: exactly that request', part), async () => {
          for (const mode of MODES) {
            const { sent, answer } = await run(mode, {
              object_type: 'INCLUDE',
              object_name: 'INCL_A',
              part,
            });
            assert.deepStrictEqual(sent, [request]);
            if (mode === 'document') {
              assert.notEqual(answer?.isError, true);
              assert.equal(jsonOf(answer).part, part);
            }
          }
        });
      }
    });
  });

  describe('the node structure of a package (DEVC/K): GetNodeStructure, once', () => {
    const args = { parent_type: 'DEVC/K', parent_name: 'PKG_A' };
    const node = (mode: Mode, given: Record<string, unknown>, body?: string) =>
      runWith(
        defineTool(
          READ_DEFINITIONS.GetNodeStructureLow,
          handleGetNodeStructureOnce,
        ).call as never,
        mode,
        given,
        body,
      );

    it('a blank body: one request, held, answered and 404 alike', async () => {
      const [held, documented, refused] = await Promise.all(
        MODES.map((mode) => node(mode, args, '')),
      );
      assert.equal(held.sent.length, 1);
      assert.match(
        held.sent[0],
        /^POST \/sap\/bc\/adt\/repository\/nodestructure/,
      );
      assert.deepStrictEqual(documented.sent, held.sent);
      assert.deepStrictEqual(refused.sent, held.sent);
    });

    it('a blank body answers an empty listing with both readings stated (terse)', async () => {
      const { answer } = await node('document', args, '');
      assert.notEqual(answer?.isError, true);
      assert.equal(
        textOf(answer).split('\n')[1],
        '# blank SAP answered a blank body: the package holds no objects, or no package of this name exists.',
      );
    });

    it('a blank body answers an empty listing with both readings stated (full)', async () => {
      const { answer } = await node(
        'document',
        { ...args, detail: 'full' },
        '',
      );
      assert.notEqual(answer?.isError, true);
      assert.deepStrictEqual(jsonOf(answer), {
        objects: [],
        childNodes: [],
        blank:
          'SAP answered a blank body: the package holds no objects, or no package of this name exists.',
      });
    });

    it('a listing: one request, its objects', async () => {
      const listing = corpusBody(
        'read-package-contents-structure--01-nodestructure',
      );
      const { sent, answer } = await node(
        'document',
        { ...args, detail: 'full' },
        listing,
      );
      assert.equal(sent.length, 1);
      const body = jsonOf(answer);
      assertNoProperty(body, 'blank');
      assert.ok(
        (body.objects as unknown[]).length +
          (body.childNodes as unknown[]).length >
          0,
      );
    });
  });

  describe('urls (the owner’s exception)', () => {
    const args = {
      object_type: 'SERVICE_BINDING',
      part: 'urls',
      object_name: 'SRVB_A',
    };

    for (const mode of MODES.filter((m) => m !== 'pending')) {
      it(
        format('answers as GetServiceBindingPreviewUrl does (%s)', mode),
        async () => {
          const compact = await run(mode, args);
          const full = await runWith(
            handleGetServiceBindingPreviewUrl as never,
            mode,
            { service_binding_name: 'SRVB_A' },
          );
          assert.deepStrictEqual(compact.sent, full.sent);
          assert.deepStrictEqual(textOf(compact.answer), textOf(full.answer));
        },
      );
    }
  });
});
