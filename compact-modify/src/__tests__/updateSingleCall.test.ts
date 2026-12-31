/**
 * Compact `HandlerWrite` update is one ADT request: the write of the type under the
 * caller's `lock_handle`, for every type but a function module — no lock,
 * unlock, check, activation, no read before the write and none after it. A
 * function module's metadata is read first, at the group given, and the
 * write is sent only when that group holds it (#2: SAP ignores the group of
 * a module's address) (spec §4.6, the owner's rule:
 * compact is one request per tool call, the consumer chains HandlerWrite
 * `lock` → `update` → `unlock` → `activate`). There is no flag and no mode.
 *
 * Real adt-clients code runs over a recording connection; nothing of it is
 * doubled. Pinned per type:
 *
 * - exactly one request, the write, held open or answered (an empty `200`,
 *   a `404`) alike, carrying the given lock handle and the transport request;
 * - PACKAGE, DOMAIN, DATA_ELEMENT and FUNCTION_GROUP: the body is `source_code`
 *   byte for byte — no read of the document first;
 * - without `lock_handle`, refused before any request;
 * - the schema names `lock_handle` required, and no argument the write does
 *   not carry;
 * - HandlerWrite `lock` and `unlock` take SERVICE_DEFINITION and SERVICE_BINDING,
 *   one request each.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { format, isDeepStrictEqual } from 'node:util';
import {
  CLASS_INCLUDE_TYPES,
  COMPACT_UPDATE,
  memberTokens,
  WRITE_TYPES,
} from '@mcp-abap-adt/lib/compact-shared';
import type { HandlerContext, ToolArgs } from '@mcp-abap-adt/lib/handlers';
import { HeldLocks } from '@mcp-abap-adt/lib/state';
import { newFormFound } from '../../../src/__tests__/helpers/adobeFormSearch';
import { moduleMetadataDocument } from '../../../src/__tests__/helpers/functionModuleMetadata';
import {
  callLock,
  callWrite,
} from '../../../src/__tests__/helpers/handlerWriteCalls';
import { holding } from '../../../src/__tests__/helpers/heldLocks';
import { jsonAt, listedJson } from '../../../src/__tests__/helpers/listedJson';
import { setSystemContext } from '../../../src/__tests__/helpers/processSystemContext';
import { LOCK_SUCCESS_XML } from '../../../src/__tests__/helpers/recordingConnection';
import { handleUpdateUnderLock } from '../../../src/handlers/common/low/handleUpdateUnderLock';
import { COMPACT_UPDATE_TAKES } from '../../../src/lib/compact/compactSchemas';
import { WRITE_CONTRACT } from '../../../src/lib/compact/write/definitions';
import { resetSystemContextCache } from '../../../src/lib/systemContext';
import { TOOL_DEFINITION } from '../handlers/handleHandlerWrite';
import { unlockAction } from '../handlers/unlockAction';

/** An unlock: HandlerWrite's `action: 'unlock'`. */
const handleHandlerUnlock = (context: HandlerContext, args: ToolArgs) =>
  callLock(context, { ...args, action: 'unlock' });

// The process declares its system type, as every launcher requires: the ADT
// client is the declared variant's (`variantOf`), never a default.
process.env.SAP_SYSTEM_TYPE = 'onprem';

type Sent = { method: string; url: string; data?: unknown; params?: unknown };
type Mode = 'pending' | 'answered' | 'not-found' | 'forbidden';
type Answer = { isError?: boolean; content?: Array<{ text?: string }> };

const LOCK = 'LOCK_HANDLE_PLACEHOLDER';
const TRANSPORT = 'XXXK900001';

/** A connection that records every request and answers per `mode`. */
function recording(mode: Mode) {
  const sent: Sent[] = [];
  const connection = {
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId() {
      return null;
    },
    setSessionType() {},
    async makeAdtRequest(options: Sent) {
      sent.push({
        method: options.method,
        url: String(options.url),
        data: options.data,
        params: options.params,
      });
      if (mode === 'pending') return new Promise<never>(() => {});
      if (mode === 'not-found') {
        return { status: 404, statusText: 'Not Found', headers: {}, data: '' };
      }
      if (mode === 'forbidden') {
        return { status: 403, statusText: 'Forbidden', headers: {}, data: '' };
      }
      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        data: String(options.url).includes('_action=LOCK')
          ? LOCK_SUCCESS_XML
          : String(options.url) === MODULE_METADATA
            ? moduleMetadataDocument('Z_FM_A', 'ZFG_A')
            : (newFormFound(String(options.url)) ?? ''),
      };
    },
  };
  return { connection, sent };
}

/** The function module's metadata read, at its group (#2). */
const MODULE_METADATA =
  '/sap/bc/adt/functions/groups/zfg_a/fmodules/z_fm_a?version=workingArea';

/** Every type but the function module, whose group is checked first (#2). */
const notModule = ([type]: readonly [string, unknown]) =>
  type !== 'FUNCTION_MODULE';

const silent = { debug() {}, info() {}, warn() {}, error() {} };

// The instance locked what the cases write under: its owner holds the handle.
const contextOver = (connection: unknown) =>
  ({
    connection,
    logger: silent,
    heldLocks: holding(LOCK),
  }) as unknown as HandlerContext;

/** Lets every queued callback and immediate run, so a held handler sends all it can. */
async function settle(): Promise<void> {
  for (let i = 0; i < 50; i += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

type Run = { sent: Sent[]; answer?: Answer };

async function run(
  mode: Mode,
  call: (context: HandlerContext) => Promise<unknown>,
): Promise<Run> {
  const { connection, sent } = recording(mode);
  const pending = call(contextOver(connection)) as Promise<Answer>;
  if (mode === 'pending') {
    pending.catch(() => undefined);
    await settle();
    return { sent: [...sent] };
  }
  const answer = await pending.catch((thrown: unknown) => ({
    isError: true,
    content: [{ text: String(thrown) }],
  }));
  return { sent, answer };
}

const textOf = (answer?: Answer) => answer?.content?.[0]?.text ?? '';

/** A metadata document as `HandlerRead` part `metadata` answers it, changed by the caller. */
const DOCUMENT = (root: string) =>
  `<?xml version="1.0" encoding="utf-8"?><${root} xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="Z_A" adtcore:description="Changed  text &amp; more">\n  <keep untouched="yes"/>\n</${root}>`;

/** The types whose write is their metadata document: `source_code` sent byte for byte. */
const DOCUMENTS: Array<[string, Record<string, unknown>]> = [
  ['PACKAGE', { package_name: 'ZPKG_A', source_code: DOCUMENT('pak:package') }],
  ['DOMAIN', { domain_name: 'ZDOM_A', source_code: DOCUMENT('doma:domain') }],
  [
    'DATA_ELEMENT',
    {
      data_element_name: 'ZDTEL_A',
      source_code: DOCUMENT('blue:wbobj'),
    },
  ],
  [
    'FUNCTION_GROUP',
    {
      function_group_name: 'ZFG_A',
      source_code: DOCUMENT('group:abapFunctionGroup'),
    },
  ],
  [
    'TABLE_TYPE',
    { table_type_name: 'ZTTYP_A', source_code: DOCUMENT('ttyp:tableType') },
  ],
  [
    'INCLUDE',
    {
      include_name: 'ZINCL_A',
      part: 'metadata',
      source_code: DOCUMENT('include:abapInclude'),
    },
  ],
];

const SOURCES: Array<[string, Record<string, unknown>]> = [
  ['TABLE', { table_name: 'ZTAB_A', ddl_code: 'source text' }],
  ['STRUCTURE', { structure_name: 'ZSTRU_A', ddl_code: 'source text' }],
  ['DDL', { ddl_name: 'ZDDL_A', ddl_source: 'source text' }],
  [
    'SERVICE_DEFINITION',
    { service_definition_name: 'ZSRVD_A', source_code: 'source text' },
  ],
  ['CLASS', { class_name: 'ZCL_A', source_code: 'source text' }],
  ['LOCAL_TEST_CLASS', { class_name: 'ZCL_A', test_class_code: 'source text' }],
  ['LOCAL_TYPES', { class_name: 'ZCL_A', local_types_code: 'source text' }],
  [
    'LOCAL_DEFINITIONS',
    { class_name: 'ZCL_A', definitions_code: 'source text' },
  ],
  ['LOCAL_MACROS', { class_name: 'ZCL_A', macros_code: 'source text' }],
  ['UNIT_TEST', { class_name: 'ZCL_A', test_class_source: 'source text' }],
  ['CDS_UNIT_TEST', { class_name: 'ZCL_T', test_class_source: 'source text' }],
  ['PROGRAM', { program_name: 'ZPROG_A', source_code: 'source text' }],
  ['INCLUDE', { include_name: 'ZINCL_A', source_code: 'source text' }],
  ['TYPE_GROUP', { type_group_name: 'ZTG_A', source_code: 'source text' }],
  ['INTERFACE', { interface_name: 'ZIF_A', source_code: 'source text' }],
  [
    'FUNCTION_MODULE',
    {
      function_module_name: 'Z_FM_A',
      function_group_name: 'ZFG_A',
      source_code: 'source text',
    },
  ],
  ['BEHAVIOR_DEFINITION', { name: 'ZBDEF_A', source_code: 'source text' }],
  [
    'BEHAVIOR_IMPLEMENTATION',
    { class_name: 'ZBP_A', implementation_code: 'source text' },
  ],
  ['METADATA_EXTENSION', { name: 'ZDDLX_A', source_code: 'source text' }],
];

/** The service binding's write is its publication request. */
const PUBLICATIONS: Array<[string, Record<string, unknown>]> = [
  [
    'SERVICE_BINDING',
    {
      service_binding_name: 'ZSRVB_A',
      desired_publication_state: 'published',
      binding_variant: 'ODATA_V4_UI',
    },
  ],
  [
    'SERVICE_BINDING',
    {
      service_binding_name: 'ZSRVB_A',
      desired_publication_state: 'unpublished',
      binding_variant: 'ODATA_V2_UI',
      service_name: 'ZSRV_A',
    },
  ],
];

const TYPES = [...DOCUMENTS, ...SOURCES, ...PUBLICATIONS];

/**
 * An Adobe form: one part under the lock, its metadata document one PUT
 * after the search that tells the form's kind;
 * its layout and data provider are a write and its read-back each, held in
 * `src/__tests__/unit/adobeForm/adobeFormCompact.test.ts`.
 */
const FORMS: Array<[string, Record<string, unknown>]> = [
  [
    'ADOBE_FORM',
    {
      adobe_form_name: 'ZAF_A',
      part: 'metadata',
      source_code: '<?xml version="1.0" encoding="utf-8"?><document/>',
    },
  ],
];

/**
 * The sub-resources: one operation under the caller's lock each — the
 * settings' patch (its read and its PUT), the text elements' one PUT per
 * part given — and no lock, unlock or activation of their own.
 */
const SUB_RESOURCES: Array<[string, Record<string, unknown>]> = [
  ['TABLE_SETTINGS', { table_name: 'ZTAB_A', data_class: 'APPL1' }],
  [
    'PROGRAM_TEXT_ELEMENTS',
    {
      program_name: 'ZPROG_A',
      symbols: [{ key: '001', text: 'Text', max_length: 10 }],
    },
  ],
  [
    'FUNCTION_GROUP_TEXT_ELEMENTS',
    {
      function_group_name: 'ZFG_A',
      symbols: [{ key: '001', text: 'Text', max_length: 10 }],
    },
  ],
  [
    'CLASS_TEXT_ELEMENTS',
    {
      class_name: 'ZCL_A',
      symbols: [{ key: '001', text: 'Text', max_length: 10 }],
    },
  ],
];

/** The update target alone, called as HandlerWrite calls it. */
const updateUnderLock =
  (object_type: string, fields: Record<string, unknown>) =>
  (context: HandlerContext) =>
    handleUpdateUnderLock(context, { object_type, ...fields } as never);

/**
 * HandlerWrite update, named as the type's write names its object; the unit
 * tests, which HandlerWrite does not write (HandlerTest's, D5), through the
 * update target alone.
 */
const update = (object_type: string, fields: Record<string, unknown>) =>
  object_type === 'UNIT_TEST'
    ? updateUnderLock(object_type, fields)
    : (context: HandlerContext) =>
        callWrite('update', context, { object_type, ...fields });

const underLock = (fields: Record<string, unknown>) => ({
  ...fields,
  lock_handle: LOCK,
  transport_request: TRANSPORT,
});

/** A publication under the lock: it takes no transport request. */
const publicationUnderLock = (fields: Record<string, unknown>) => ({
  ...fields,
  lock_handle: LOCK,
});

const withSystemContext = () => {
  beforeEach(() => {
    setSystemContext({
      masterSystem: 'SYSTEM_PLACEHOLDER',
      responsible: 'USER_PLACEHOLDER',
    });
  });
  afterEach(() => resetSystemContextCache());
};

/**
 * The message class and its messages run their core tools' chains, held to
 * them in `src/__tests__/unit/compact/messageClasses.test.ts`.
 */
const CORE_CHAINS = ['MESSAGE_CLASS', 'MESSAGE_CLASS_MESSAGE'];

/**
 * A check variant's update reads whose it is and what it holds, then writes
 * the whole document once: held in
 * `src/__tests__/unit/checkVariants/checkVariantWrites.test.ts`.
 */
const READ_FIRST = ['CHECK_VARIANT'];

describe('HandlerWrite update is one write under lock_handle', () => {
  withSystemContext();

  it('covers every type it writes', () => {
    assert.deepStrictEqual(
      [...COMPACT_UPDATE.onprem].sort(),
      [
        ...new Set([...TYPES, ...SUB_RESOURCES, ...FORMS].map(([t]) => t)),
        ...CORE_CHAINS,
        ...READ_FIRST,
      ].sort(),
    );
  });

  for (const [objectType, fields] of SUB_RESOURCES) {
    it(
      format(
        '%s: its write alone, under the given lock_handle: no lock, unlock or activation',
        objectType,
      ),
      async () => {
        const answered = await run(
          'answered',
          update(objectType, underLock(fields)),
        );
        assert.ok(answered.sent.length > 0);
        for (const request of answered.sent) {
          assert.ok(!request.url.includes('_action='), request.url);
          assert.ok(!request.url.includes('/activation'), request.url);
          if (request.method === 'PUT') {
            assert.ok(request.url.includes(`lockHandle=${LOCK}`));
          }
        }
      },
    );
  }

  for (const [objectType, fields] of TYPES.filter(notModule)) {
    it(
      format(
        '%s: exactly one request, under the given lock_handle, the same held, answered or 404',
        objectType,
      ),
      async () => {
        const call = update(
          objectType,
          objectType === 'SERVICE_BINDING'
            ? publicationUnderLock(fields)
            : underLock(fields),
        );
        const held = await run('pending', call);
        const answered = await run('answered', call);
        const notFound = await run('not-found', call);

        assert.equal(held.sent.length, 1);
        const [write] = held.sent;
        assert.equal(
          write.method,
          objectType === 'SERVICE_BINDING' ? 'POST' : 'PUT',
        );
        assert.ok(!write.url.includes('_action='));
        // No read after the write: answered, nothing more goes out.
        assert.deepStrictEqual(answered.sent, held.sent);
        assert.deepStrictEqual(notFound.sent, held.sent);
        assert.equal(notFound.answer?.isError, true);
        if (objectType === 'SERVICE_BINDING') {
          // The publication request carries no transport request.
          assert.ok(!write.url.includes('corrNr'));
        } else {
          assert.ok(write.url.includes(`lockHandle=${LOCK}`));
          assert.ok(write.url.includes(`corrNr=${TRANSPORT}`));
          assert.notEqual(answered.answer?.isError, true);
        }
      },
    );
  }

  for (const [objectType, fields] of FORMS) {
    it(
      format(
        '%s part metadata: the kind search, then one PUT of source_code byte for byte under the given lock_handle',
        objectType,
      ),
      async () => {
        const held = await run(
          'pending',
          update(objectType, underLock(fields)),
        );
        const answered = await run(
          'answered',
          update(objectType, underLock(fields)),
        );
        assert.equal(held.sent.length, 1);
        assert.equal(answered.sent.length, 2);
        const [search, write] = answered.sent;
        assert.deepStrictEqual(search, held.sent[0]);
        assert.ok(newFormFound(search.url) !== undefined, search.url);
        assert.equal(write.method, 'PUT');
        assert.ok(
          write.url.startsWith('/sap/bc/adt/formobjects/sfpf5f/zaf_a?'),
        );
        assert.ok(write.url.includes(`lockHandle=${LOCK}`));
        assert.ok(write.url.includes(`corrNr=${TRANSPORT}`));
        // adt-clients sends the document as its UTF-8 bytes.
        assert.equal(
          Buffer.isBuffer(write.data)
            ? write.data.toString('utf8')
            : write.data,
          fields.source_code,
        );
        assert.notEqual(answered.answer?.isError, true);
      },
    );
  }

  for (const [objectType, fields] of DOCUMENTS) {
    it(
      format('%s: the body is source_code byte for byte, no read', objectType),
      async () => {
        const answered = await run(
          'answered',
          update(objectType, underLock(fields)),
        );
        assert.equal(answered.sent.length, 1);
        assert.equal(answered.sent[0].method, 'PUT');
        assert.equal(answered.sent[0].data, fields.source_code);
        assert.notEqual(answered.answer?.isError, true);
      },
    );
  }

  it('FUNCTION_MODULE: the metadata read at its group, then the one write under the given lock_handle, its body the source byte for byte (#2)', async () => {
    const [, fields] = SOURCES.find(([type]) => !notModule([type, 0])) ?? [];
    const call = update('FUNCTION_MODULE', underLock(fields ?? {}));
    const held = await run('pending', call);
    const answered = await run('answered', call);
    const notFound = await run('not-found', call);

    assert.deepStrictEqual(
      held.sent.map(({ method, url }) => `${method} ${url}`),
      [`GET ${MODULE_METADATA}`],
    );
    assert.deepStrictEqual(
      answered.sent.map(({ method }) => method),
      ['GET', 'PUT'],
    );
    const write = answered.sent[1];
    assert.ok(write?.url.includes(`lockHandle=${LOCK}`));
    assert.ok(write?.url.includes(`corrNr=${TRANSPORT}`));
    assert.equal(write?.data, 'source text');
    assert.notEqual(answered.answer?.isError, true);
    // SAP refused the metadata read: nothing is written.
    assert.deepStrictEqual(notFound.sent, held.sent);
    assert.equal(notFound.answer?.isError, true);
  });

  for (const [objectType, fields] of SOURCES.filter(notModule)) {
    it(
      format('%s: the body is the given source, byte for byte', objectType),
      async () => {
        const held = await run(
          'pending',
          update(objectType, underLock(fields)),
        );
        assert.equal(held.sent[0]?.data, 'source text');
      },
    );
  }

  it('the publication carries the requested state', async () => {
    const [, publish] = PUBLICATIONS[0];
    const [, unpublish] = PUBLICATIONS[1];
    const one = await run(
      'pending',
      update('SERVICE_BINDING', publicationUnderLock(publish)),
    );
    const two = await run(
      'pending',
      update('SERVICE_BINDING', publicationUnderLock(unpublish)),
    );
    assert.ok(one.sent[0].url.includes('publish'));
    assert.ok(two.sent[0].url.includes('unpublish'));
  });

  it('an OData V2 publication carries service_name and service_version', async () => {
    const [, v2] = PUBLICATIONS[1];
    const held = await run(
      'pending',
      update(
        'SERVICE_BINDING',
        publicationUnderLock({ ...v2, service_version: '0002' }),
      ),
    );
    const wire = JSON.stringify(held.sent[0]);
    assert.ok(wire.includes('ZSRV_A'));
    assert.ok(wire.includes('0002'));
  });

  for (const [objectType, fields] of TYPES) {
    it(
      format('%s: without lock_handle refused before any request', objectType),
      async () => {
        // A service binding's publication runs under the empty handle its
        // lock may answer; every other type needs one.
        // Absent, HandlerWrite refuses it (its rule of the type); empty, the
        // update target does — as it does absent, for the unit tests it
        // writes alone.
        const absent: Array<[string | undefined, string]> = [
          [
            undefined,
            objectType === 'UNIT_TEST'
              ? 'lock_handle is required'
              : 'Input validation error: Invalid arguments for tool HandlerWrite: lock_handle is required for update',
          ],
        ];
        if (objectType !== 'SERVICE_BINDING') {
          absent.push(['', 'lock_handle is required']);
        }
        for (const [lock_handle, words] of absent) {
          const answered = await run(
            'answered',
            update(objectType, { ...fields, lock_handle }),
          );
          assert.deepStrictEqual(answered.sent, []);
          assert.equal(answered.answer?.isError, true);
          // HandlerWrite's own refusal is the whole issue (§12): no tail.
          assert.ok(
            words.startsWith('Input validation error')
              ? textOf(answered.answer).endsWith(words)
              : textOf(answered.answer).includes(words),
            textOf(answered.answer),
          );
        }
      },
    );
  }

  for (const [objectType, fields] of DOCUMENTS) {
    it(
      format('%s: without source_code refused before any request', objectType),
      async () => {
        const answered = await run(
          'answered',
          update(objectType, underLock({ ...fields, source_code: undefined })),
        );
        assert.deepStrictEqual(answered.sent, []);
        assert.ok(textOf(answered.answer).includes('source_code is required'));
      },
    );
  }

  // A type whose write is a target tool's is parsed with that tool's
  // schema: a name it requires, absent, is refused in its words, naming the
  // target, before any request (spec §3). Through HandlerWrite the name is
  // its object_name, which update needs: its contract refuses the call.
  for (const [objectType, name, target] of [
    ['TABLE', 'table_name', 'UpdateTableLow'],
    ['STRUCTURE', 'structure_name', 'UpdateStructureLow'],
    ['DDL', 'ddl_name', 'UpdateDdlLow'],
    ['CLASS', 'class_name', 'UpdateClassLow'],
    ['PROGRAM', 'program_name', 'UpdateProgramLow'],
    ['INTERFACE', 'interface_name', 'UpdateInterfaceLow'],
    ['FUNCTION_MODULE', 'function_module_name', 'UpdateFunctionModuleLow'],
    ['BEHAVIOR_DEFINITION', 'name', 'UpdateBehaviorDefinitionLow'],
    ['METADATA_EXTENSION', 'name', 'UpdateMetadataExtensionLow'],
  ]) {
    it(
      format(
        "%s without %s: refused by HandlerWrite's contract, and by %s's schema called alone, before any request",
        objectType,
        name,
        target,
      ),
      async () => {
        const fields = TYPES.find(([type]) => type === objectType)?.[1] ?? {};
        const answered = await run(
          'answered',
          update(objectType, underLock({ ...fields, [name]: undefined })),
        );
        assert.deepStrictEqual(answered.sent, []);
        assert.equal(answered.answer?.isError, true);
        assert.ok(
          textOf(answered.answer).endsWith(
            'Input validation error: Invalid arguments for tool HandlerWrite: object_name is required for update',
          ),
        );
        const alone = await run(
          'answered',
          updateUnderLock(
            objectType,
            underLock({ ...fields, [name]: undefined }),
          ),
        );
        assert.deepStrictEqual(alone.sent, []);
        assert.ok(
          textOf(alone.answer).includes(
            `Input validation error: Invalid arguments for tool ${target}: `,
          ),
        );
        assert.ok(textOf(alone.answer).includes(` at ${name}`));
      },
    );
  }

  for (const objectType of ['TRANSPORT', 'RUNTIME_DUMP', 'NO_SUCH_TYPE']) {
    it(
      format(
        '%s: a type with no update is refused, nothing sent; the update target answers in its own words',
        objectType,
      ),
      async () => {
        const answered = await run(
          'answered',
          update(objectType, { object_name: 'ZOBJ', lock_handle: LOCK }),
        );
        assert.deepStrictEqual(answered.sent, []);
        assert.ok(
          textOf(answered.answer).includes(
            'Input validation error: Invalid arguments for tool HandlerWrite: ',
          ),
        );
        const alone = await run(
          'answered',
          updateUnderLock(objectType, { lock_handle: LOCK }),
        );
        assert.deepStrictEqual(alone.sent, []);
        assert.ok(
          textOf(alone.answer).includes(
            `Unsupported update for object_type: ${objectType}`,
          ),
        );
      },
    );
  }
});

/** The types `part` is taken by, as the refusal names them. */
const PART_WORDS = 'part is not an argument of object_type';

describe('HandlerWrite update part: the include’s source or its metadata', () => {
  withSystemContext();

  const include = { include_name: 'ZINCL_A', source_code: 'source text' };

  for (const [_label, part] of [
    ['absent', {}],
    ['source', { part: 'source' }],
  ] satisfies [string, Record<string, unknown>][]) {
    it(format('INCLUDE part %s: one PUT of the source', _label), async () => {
      const held = await run(
        'pending',
        update('INCLUDE', underLock({ ...include, ...part })),
      );
      assert.equal(held.sent.length, 1);
      assert.equal(held.sent[0].method, 'PUT');
      assert.ok(
        held.sent[0].url.includes('/programs/includes/zincl_a/source/main'),
      );
    });
  }

  it('INCLUDE part metadata: one PUT of the metadata document, as given', async () => {
    const document = DOCUMENT('include:abapInclude');
    const held = await run(
      'pending',
      update(
        'INCLUDE',
        underLock({ ...include, part: 'metadata', source_code: document }),
      ),
    );
    assert.equal(held.sent.length, 1);
    assert.equal(held.sent[0].method, 'PUT');
    assert.ok(held.sent[0].url.includes('/programs/includes/zincl_a?'));
    assert.ok(!held.sent[0].url.includes('/source/main'));
    assert.equal(held.sent[0].data, document);
  });

  // A part the contract does not list is refused by its parse, in its words.
  it('INCLUDE with a part of no such name: refused before any request', async () => {
    const answered = await run(
      'answered',
      update('INCLUDE', underLock({ ...include, part: 'urls' })),
    );
    assert.deepStrictEqual(answered.sent, []);
    assert.equal(answered.answer?.isError, true);
    assert.ok(
      textOf(answered.answer).includes(
        'Input validation error: Invalid arguments for tool HandlerWrite: Invalid option: expected one of "source"|"metadata"|"layout"|"edits" at part',
      ),
    );
  });

  const others = TYPES.filter(([type]) => type !== 'INCLUDE');

  const written = others.filter(([type]) => type !== 'UNIT_TEST');

  for (const [objectType, fields] of written) {
    it(
      format(
        '%s with part metadata: refused before any request, naming the types that take it',
        objectType,
      ),
      async () => {
        const answered = await run(
          'answered',
          update(objectType, underLock({ ...fields, part: 'metadata' })),
        );
        assert.deepStrictEqual(answered.sent, []);
        assert.equal(answered.answer?.isError, true);
        assert.ok(
          textOf(answered.answer).includes(`${PART_WORDS} ${objectType}`),
        );
      },
    );
  }

  // HandlerWrite's part source is the object's source, of every type (D5):
  // the same write as without a part.
  for (const [objectType, fields] of written) {
    it(
      format('%s with part source: the write without a part', objectType),
      async () => {
        // A publication takes no transport request.
        const locked =
          objectType === 'SERVICE_BINDING' ? publicationUnderLock : underLock;
        const plain = await run('pending', update(objectType, locked(fields)));
        const sourced = await run(
          'pending',
          update(objectType, locked({ ...fields, part: 'source' })),
        );
        assert.ok(plain.sent.length > 0);
        assert.deepStrictEqual(sourced.sent, plain.sent);
      },
    );
  }

  it('UNIT_TEST with a part: not a type HandlerWrite updates (D5), refused before any request', async () => {
    const fields = others.find(([type]) => type === 'UNIT_TEST')?.[1] ?? {};
    for (const part of ['metadata', 'source']) {
      const answered = await run('answered', (context) =>
        callWrite('update', context, {
          object_type: 'UNIT_TEST',
          ...underLock({ ...fields, part }),
        }),
      );
      assert.deepStrictEqual(answered.sent, [], part);
      assert.ok(
        textOf(answered.answer).includes(
          'Input validation error: Invalid arguments for tool HandlerWrite: ',
        ),
        part,
      );
    }
  });

  it('part declares no schema default', () => {
    const part = schemaProperties.part;
    assert.ok(typeof part === 'object');
    const { description, ...rest } = part;
    assert.equal(typeof description, 'string');
    assert.deepStrictEqual(rest, {
      type: 'string',
      enum: ['source', 'metadata', 'layout', 'edits'],
    });
  });
});

const schemaProperties =
  listedJson(TOOL_DEFINITION.inputSchema).properties ?? {};

/** Every field some type of update takes (`COMPACT_UPDATE_TAKES`). */
const UPDATE_FIELDS = new Set<string>([
  ...COMPACT_UPDATE_TAKES.every,
  ...Object.values(COMPACT_UPDATE_TAKES.members).flatMap(
    (names) => names ?? [],
  ),
]);

describe('HandlerWrite update: its rules and the types it advertises', () => {
  withSystemContext();

  it('needs lock_handle of every type but the message types', async () => {
    for (const object_type of WRITE_TYPES.update.onprem) {
      const answered = await run(
        'answered',
        update(object_type, { object_name: 'ZOBJ' }),
      );
      assert.deepStrictEqual(answered.sent, [], object_type);
      assert.equal(
        textOf(answered.answer).endsWith(
          'HandlerWrite: lock_handle is required for update',
        ),
        !CORE_CHAINS.includes(object_type),
        object_type,
      );
    }
  });

  for (const name of [
    'properties',
    'datatype',
    'length',
    'decimals',
    'conversion_exit',
    'lowercase',
    'sign_exists',
    'value_table',
    'fixed_values',
    'activate',
    'super_package',
    'behavior_definition',
  ]) {
    it(format('%s is not taken by update', name), () => {
      assert.ok(
        !WRITE_CONTRACT.fields.update.takes.some((field) => field === name),
      );
    });
  }

  it('names transport_request for each type whose write sends it, and only those', () => {
    const description: string = memberTokens('HandlerUpdate', 'onprem');
    for (const [type] of TYPES) {
      const args = description.match(
        new RegExp(`\\b${type}\\(([^)]*)\\)`),
      )?.[1];
      assert.deepStrictEqual(
        { type, transport: args?.includes('transport_request') },
        {
          type,
          transport: type !== 'SERVICE_BINDING',
        },
      );
    }
  });

  it('names no other tool', () => {
    assert.doesNotMatch(TOOL_DEFINITION.description, /Handler[A-Z]/);
  });

  it('transport_request is in the contract', () => {
    assert.ok(Object.keys(schemaProperties).includes('transport_request'));
  });

  it('desired_publication_state names only states a request sets', () => {
    assert.deepStrictEqual(
      (
        schemaProperties.desired_publication_state as {
          enum: readonly string[];
        }
      ).enum,
      ['published', 'unpublished'],
    );
  });

  it('advertises every type it writes, with only arguments a type takes', () => {
    const description: string = memberTokens('HandlerUpdate', 'onprem');
    const start = description.indexOf('object_type required:');
    assert.ok(start >= 0);
    const tail = description.slice(start);
    const segment = tail.slice(0, tail.indexOf('. '));
    const advertised = [...segment.matchAll(/([A-Z_]+)\(([^)]*)\)/g)].map(
      ([, type, args]) => [
        type,
        args
          .split(',')
          .map((arg) => arg.trim().replace(/\*$/, ''))
          .filter((arg) => arg.length > 0),
      ],
    ) as Array<[string, string[]]>;
    assert.deepStrictEqual(
      advertised.map(([type]) => type).sort(),
      [
        ...new Set([...TYPES, ...SUB_RESOURCES, ...FORMS].map(([t]) => t)),
        ...CORE_CHAINS,
        ...READ_FIRST,
      ].sort(),
    );
    for (const [type, args] of advertised) {
      assert.deepStrictEqual(
        {
          type,
          foreign: args.filter((arg) => !UPDATE_FIELDS.has(arg)),
        },
        { type, foreign: [] },
      );
    }
  });
});

describe('HandlerWrite lock and unlock take the service types', () => {
  withSystemContext();

  it('they take the service types, and the schema names them', () => {
    const named = jsonAt(
      listedJson(TOOL_DEFINITION.inputSchema),
      'object_type',
    ).enum;
    assert.ok(Array.isArray(named));
    for (const type of ['SERVICE_DEFINITION', 'SERVICE_BINDING']) {
      assert.ok(named.some((e) => isDeepStrictEqual(e, type)));
      for (const action of ['lock', 'unlock'] as const) {
        for (const variant of ['onprem', 'cloud'] as const) {
          assert.ok(
            WRITE_TYPES[action][variant].some((t) => t === type),
            `${action} ${variant} ${type}`,
          );
        }
      }
    }
  });

  for (const [object_type, object_name, uri] of [
    ['INCLUDE', 'ZINCL_A', '/sap/bc/adt/programs/includes/zincl_a'],
    ['TABLE_TYPE', 'ZTTYP_A', '/sap/bc/adt/ddic/tabletypes/zttyp_a'],
  ] as const) {
    it(
      format('%s: the lock is one LOCK, the unlock one UNLOCK', object_type),
      async () => {
        const locked = await run('answered', (context) =>
          callLock(context, { object_type, object_name }),
        );
        assert.equal(locked.sent.length, 1);
        assert.ok(locked.sent[0].url.toLowerCase().includes(uri));
        assert.ok(locked.sent[0].url.includes('_action=LOCK'));
        assert.notEqual(locked.answer?.isError, true);
        assert.ok(textOf(locked.answer).includes('lock_handle'));

        const unlocked = await run('answered', (context) =>
          handleHandlerUnlock(context, {
            object_type,
            object_name,
            lock_handle: LOCK,
          }),
        );
        assert.equal(unlocked.sent.length, 1);
        assert.ok(unlocked.sent[0].url.toLowerCase().includes(uri));
        assert.ok(unlocked.sent[0].url.includes('_action=UNLOCK'));
        assert.notEqual(unlocked.answer?.isError, true);
      },
    );
  }

  for (const action of ['lock', 'unlock'] as const) {
    it(
      format(
        'HandlerWrite %s locks a table type on both variants, an include on premise only',
        action,
      ),
      () => {
        const onprem: readonly string[] = WRITE_TYPES[action].onprem;
        const cloud: readonly string[] = WRITE_TYPES[action].cloud;
        for (const type of ['INCLUDE', 'TABLE_TYPE']) {
          assert.ok(onprem.includes(type), type);
        }
        assert.ok(cloud.includes('TABLE_TYPE'));
        assert.ok(!cloud.includes('INCLUDE'));
      },
    );
  }

  it('HandlerWrite’s schema names every type it writes, a class include as CLASS', () => {
    const named = jsonAt(
      listedJson(TOOL_DEFINITION.inputSchema),
      'object_type',
    ).enum;
    assert.ok(Array.isArray(named));
    const includes: readonly string[] = Object.values(CLASS_INCLUDE_TYPES);
    for (const type of new Set(TYPES.map(([t]) => t))) {
      // The unit tests are HandlerTest's (D5).
      if (type === 'UNIT_TEST') continue;
      const written = includes.includes(type) ? 'CLASS' : type;
      assert.ok(
        named.some((e) => isDeepStrictEqual(e, written)),
        type,
      );
    }
  });

  for (const [object_type, object_name, uri] of [
    ['SERVICE_DEFINITION', 'ZSRVD_A', '/sap/bc/adt/ddic/srvd/sources/zsrvd_a'],
    [
      'SERVICE_BINDING',
      'ZSRVB_A',
      '/sap/bc/adt/businessservices/bindings/zsrvb_a',
    ],
  ]) {
    it(
      format('%s: the lock is one LOCK, the unlock one UNLOCK', object_type),
      async () => {
        const locked = await run('answered', (context) =>
          callLock(context, {
            object_type: object_type as never,
            object_name,
          }),
        );
        assert.equal(locked.sent.length, 1);
        assert.ok(locked.sent[0].url.toLowerCase().includes(uri));
        assert.ok(locked.sent[0].url.includes('_action=LOCK'));
        assert.notEqual(locked.answer?.isError, true);
        assert.ok(textOf(locked.answer).includes('lock_handle'));

        const unlocked = await run('answered', (context) =>
          handleHandlerUnlock(context, {
            object_type: object_type as never,
            object_name,
            lock_handle: LOCK,
          }),
        );
        assert.equal(unlocked.sent.length, 1);
        assert.ok(unlocked.sent[0].url.toLowerCase().includes(uri));
        assert.ok(unlocked.sent[0].url.includes('_action=UNLOCK'));
        assert.notEqual(unlocked.answer?.isError, true);
      },
    );
  }

  it('a service binding open in an editing session: its LOCK’s 403 is a lock with an empty handle, and the publication runs under it', async () => {
    const locked = await run('forbidden', (context) =>
      callLock(context, {
        object_type: 'SERVICE_BINDING' as never,
        object_name: 'ZSRVB_A',
      }),
    );
    assert.equal(locked.sent.length, 1);
    assert.notEqual(locked.answer?.isError, true);
    assert.equal(JSON.parse(textOf(locked.answer)).lock_handle, '');

    const [, publish] = PUBLICATIONS[0];
    const held = await run(
      'pending',
      update('SERVICE_BINDING', { ...publish, lock_handle: '' }),
    );
    assert.equal(held.sent.length, 1);
    assert.equal(held.sent[0].method, 'POST');
  });

  for (const [_where, heldLocks] of [
    ['holding the lock of the other cases', undefined],
    ['with held locks (Streamable HTTP)', new HeldLocks()],
  ]) {
    it(
      format(
        'unlocking a service binding with an empty lock_handle, %s: nothing to unlock, nothing sent',
        _where,
      ),
      async () => {
        // The unlock's target: HandlerWrite refuses a blank lock_handle
        // before it (`WRITE_FILLED_NEEDS`), as the lock's route did.
        const answered = await run('answered', (context) =>
          unlockAction(
            {
              ...context,
              ...(heldLocks ? { heldLocks } : {}),
            } as HandlerContext,
            {
              object_type: 'SERVICE_BINDING',
              object_name: 'ZSRVB_A',
              lock_handle: '',
            },
          ),
        );
        assert.deepStrictEqual(answered.sent, []);
        assert.notEqual(answered.answer?.isError, true);
        assert.ok(
          textOf(answered.answer).includes(
            'Nothing to unlock: the service binding holds no lock handle',
          ),
        );
      },
    );
  }

  it('a 403 LOCK of another type stays a refusal', async () => {
    const refused = await run('forbidden', (context) =>
      callLock(context, {
        object_type: 'SERVICE_DEFINITION' as never,
        object_name: 'ZSRVD_A',
      }),
    );
    assert.equal(refused.answer?.isError, true);
  });

  it('a refused LOCK of a service binding is answered as SAP sent it', async () => {
    const refused = await run('not-found', (context) =>
      callLock(context, {
        object_type: 'SERVICE_BINDING' as never,
        object_name: 'ZSRVB_A',
      }),
    );
    assert.equal(refused.sent.length, 1);
    assert.equal(refused.answer?.isError, true);
    assert.ok(textOf(refused.answer).includes('404'));
  });
});
