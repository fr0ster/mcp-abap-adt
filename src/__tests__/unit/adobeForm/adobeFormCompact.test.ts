/**
 * The compact type `ADOBE_FORM` (on premise only): HandlerRead reads through
 * GetAdobeForm, each part and version as the core tool reads them;
 * HandlerWrite create sends the create request alone; its update writes one
 * part under the caller's lock (metadata, layout or the data provider),
 * never locking itself; its delete deletes under the caller's lock;
 * HandlerActivate activates `SFPF/5F`. On cloud every compact tool refuses
 * the type in its schema, as it refuses a type group's writes.
 *
 * Replayed over a recording connection: real adt-clients code, no SAP.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { TOOL_DEFINITION as HandlerWrite } from '../../../../compact-modify/src/handlers/handleHandlerWrite';
import {
  TOOL_DEFINITION as HandlerRead,
  handleHandlerRead,
} from '../../../../compact-readonly-entries/src/handlers/handleHandlerRead';
import { COMPACT_ACTIVATE } from '../../../lib/adtProjections';
import { COMPACT_CREATE_TAKES } from '../../../lib/compact/compactSchemas';
import { defineTool, schemaOn } from '../../../lib/handlers';
import { declareSystemKind } from '../../../lib/systemKind';
import {
  isKindSearch,
  KIND_SEARCH,
  newFormHit,
} from '../../helpers/adobeFormSearch';
import { callWrite } from '../../helpers/handlerWriteCalls';
import { holding } from '../../helpers/heldLocks';
import {
  type RecordedRequest,
  type RecordingConnection,
  recordingConnection,
} from '../../helpers/recordingConnection';

const previous = process.env.SAP_SYSTEM_TYPE;

beforeEach(() => {
  process.env.SAP_SYSTEM_TYPE = 'onprem';
});

afterEach(() => {
  if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
  else process.env.SAP_SYSTEM_TYPE = previous;
});

const FORM = '/sap/bc/adt/formobjects/sfpf5f/zf1';
const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';
const ETAG = '19710401000000000application/json_ThQofru4VHVNwaY4j6MNo6eKL+Q=';
const XDP =
  '<?xml version="1.0" encoding="UTF-8"?><xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"><template>B</template></xdp:xdp>';
const METADATA =
  '<?xml version="1.0" encoding="utf-8"?><blue:blueSource adtcore:name="ZF1" adtcore:type="SFPF/5F" adtcore:version="inactive" adtcore:description="A form" adtcore:language="EN" xmlns:blue="http://www.sap.com/wbobj/blue" xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:name="$TMP"/></blue:blueSource>';

const base64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');

/** The form's source as SAP holds it, naming `provider`. */
function sourceNaming(provider: string): string {
  return JSON.stringify({
    formatVersion: '1',
    header: { description: 'A form', originalLanguage: 'en' },
    generalInformation: { dataprovider: provider },
  });
}

/** A download's `actions:actionResult` carrying `file`. */
function downloadAnswer(file: string): string {
  const content = base64(JSON.stringify({ file: base64(file) }));
  return (
    '<?xml version="1.0" encoding="utf-8"?><actions:actionResult status="OK" xmlns:actions="http://www.sap.com/adt/actions">' +
    '<genericui:uiInfo xmlns:genericui="http://www.sap.com/adt/genericui">' +
    `<genericui:content><adtcore:content adtcore:type="application/json" adtcore:encoding="base64" xmlns:adtcore="http://www.sap.com/adt/core">${content}</adtcore:content></genericui:content>` +
    '</genericui:uiInfo></actions:actionResult>'
  );
}

const UPLOADED =
  '<?xml version="1.0" encoding="utf-8"?><actions:actionResult status="OK" xmlns:actions="http://www.sap.com/adt/actions"><actions:message><actions:shortText>The file is uploaded successfully</actions:shortText></actions:message></actions:actionResult>';

/** A form system: the source names `provider`, the layout is `layout`. */
function system(): RecordingConnection {
  let provider = 'ZF1_SD';
  let layout = XDP;
  const route = (request: RecordedRequest) => {
    const { method, url } = request;
    if (isKindSearch(url)) return { data: newFormHit('ZF1') };
    if (method === 'GET' && url.startsWith(`${FORM}/source/main`))
      return { data: sourceNaming(provider), headers: { etag: ETAG } };
    if (method === 'GET' && url.startsWith(`${FORM}?`))
      return { data: METADATA };
    if (method === 'PUT' && url.startsWith(`${FORM}/source/main`)) {
      const sent = String(request.data);
      const general = Reflect.get(
        Object(JSON.parse(sent)),
        'generalInformation',
      );
      provider = String(Reflect.get(Object(general), 'dataprovider'));
      return { data: sent };
    }
    if (method === 'PUT' && url.startsWith(`${FORM}?`))
      return { data: String(request.data) };
    if (method === 'POST' && url.startsWith(`${FORM}/actions/upload`)) {
      const body = String(request.data);
      const open = body.indexOf('adtcore:encoding="base64">');
      const value = body.slice(
        open + 'adtcore:encoding="base64">'.length,
        body.indexOf('<', open),
      );
      const file = Reflect.get(
        Object(JSON.parse(Buffer.from(value, 'base64').toString('utf8'))),
        'file',
      );
      layout = Buffer.from(String(file), 'base64').toString('utf8');
      return { data: UPLOADED };
    }
    if (method === 'POST' && url.includes('/actions/download'))
      return { data: downloadAnswer(layout) };
    if (method === 'POST' && url === '/sap/bc/adt/formobjects/sfpf5f')
      return { status: 201, data: METADATA };
    if (method === 'DELETE') return {};
    return { status: 500, data: `unrouted ${method} ${url}` };
  };
  const connection = recordingConnection(
    Array.from({ length: 20 }, () => route),
  );
  declareSystemKind(connection, 'onprem');
  return connection;
}

/** Each request as `METHOD address` and its version, without the query. */
function sent(connection: RecordingConnection): string[] {
  return connection.requests
    .filter((request) => request.url !== '/sap/bc/adt/discovery')
    .map((request) => {
      const { method, url } = request;
      const version = url.includes('version=active')
        ? ' active'
        : url.includes('version=inactive')
          ? ' inactive'
          : '';
      if (url.includes('/actions/')) {
        const action = url.slice(
          url.indexOf('/actions/') + 9,
          url.indexOf('?'),
        );
        return `${method} ${action}${version}`;
      }
      return `${method} ${url.split('?')[0]}${version}`;
    });
}

const text = (result: { content?: ReadonlyArray<{ text?: string }> }) =>
  result.content?.[0]?.text ?? '';

describe('HandlerRead ADOBE_FORM: GetAdobeForm’s reads', () => {
  const cases = [
    [undefined, undefined, [`GET ${FORM}/source/main active`]],
    ['source', 'inactive', [`GET ${FORM}/source/main inactive`]],
    ['metadata', 'active', [`GET ${FORM} active`]],
    [
      'layout',
      'inactive',
      [`GET ${FORM}/source/main inactive`, 'POST download inactive'],
    ],
    [
      'schema',
      'active',
      [`GET ${FORM}/source/main active`, 'POST downloadxsd active'],
    ],
  ] as const;
  for (const [part, version, expected] of cases) {
    it(`part ${part ?? '(none)'}, version ${version ?? '(none)'}: ${expected.join(', ')}`, async () => {
      const connection = system();
      const result = await defineTool(HandlerRead, handleHandlerRead).call(
        { connection, logger: undefined },
        {
          object_type: 'ADOBE_FORM',
          object_name: 'zf1',
          ...(part === undefined ? {} : { part }),
          ...(version === undefined ? {} : { version }),
        },
      );
      assert.notEqual(result.isError, true, text(result));
      assert.deepStrictEqual(sent(connection), [...expected]);
    });
  }

  it('the layout part answers the XDP as SAP holds it', async () => {
    const connection = system();
    const result = await defineTool(HandlerRead, handleHandlerRead).call(
      { connection, logger: undefined },
      { object_type: 'ADOBE_FORM', object_name: 'zf1', part: 'layout' },
    );
    assert.ok(text(result).includes('<template>B</template>'), text(result));
  });

  it('the schema lists the layout and schema parts for ADOBE_FORM only', () => {
    const schema = schemaOn(HandlerRead, 'onprem');
    assert.equal(
      schema.safeParse({
        object_type: 'ADOBE_FORM',
        object_name: 'ZF1',
        part: 'layout',
      }).success,
      true,
    );
    assert.equal(
      schema.safeParse({
        object_type: 'PROGRAM',
        object_name: 'ZP',
        part: 'layout',
      }).success,
      false,
    );
  });
});

/** HandlerWrite's `action`, through its entry, named as the type's write names its object. */
const write =
  (action: 'create' | 'update' | 'delete') =>
  (
    context: Parameters<typeof callWrite>[1],
    args: Parameters<typeof callWrite>[2],
  ) =>
    callWrite(action, context, args);
const handleHandlerCreate = write('create');
const handleHandlerUpdate = write('update');
const handleHandlerDelete = write('delete');

describe('HandlerWrite create ADOBE_FORM: the create request alone', () => {
  it('sends one POST with the name, package, description and language version', async () => {
    const connection = system();
    const result = await handleHandlerCreate(
      { connection, logger: undefined },
      {
        object_type: 'ADOBE_FORM',
        adobe_form_name: 'zf1',
        package_name: '$TMP',
        description: 'A form',
        abap_language_version: 'standard',
      },
    );
    assert.notEqual(result.isError, true, text(result));
    assert.deepStrictEqual(sent(connection), [
      'POST /sap/bc/adt/formobjects/sfpf5f',
    ]);
    const body = String(connection.requests.at(-1)?.data);
    assert.ok(body.includes('adtcore:name="ZF1"'), body);
    assert.ok(body.includes('adtcore:description="A form"'), body);
  });

  it('takes no data provider, layout or activation', async () => {
    const takes: readonly string[] = [
      ...COMPACT_CREATE_TAKES.every,
      ...(COMPACT_CREATE_TAKES.members.ADOBE_FORM ?? []),
    ];
    for (const absent of ['data_provider', 'layout', 'activate'])
      assert.equal(takes.includes(absent), false, absent);
    assert.ok(takes.includes('adobe_form_name'));
    assert.ok(takes.includes('abap_language_version'));
    // Given, each is refused before any request.
    for (const [absent, value] of [
      ['data_provider', 'zf2_sd'],
      ['layout', XDP],
      ['activate', true],
    ] as const) {
      const connection = system();
      const result = await handleHandlerCreate(
        { connection, logger: undefined },
        {
          object_type: 'ADOBE_FORM',
          adobe_form_name: 'zf1',
          package_name: '$TMP',
          description: 'A form',
          [absent]: value,
        },
      );
      assert.equal(result.isError, true, absent);
      assert.ok(text(result).includes(absent), text(result));
      assert.deepStrictEqual(sent(connection), [], absent);
    }
  });
});

describe('HandlerWrite update ADOBE_FORM: one part under the caller’s lock', () => {
  const ctx = (connection: RecordingConnection) => ({
    connection,
    logger: undefined,
    heldLocks: holding(HANDLE),
  });

  it('metadata: the document written as given, no lock or unlock', async () => {
    const connection = system();
    const result = await handleHandlerUpdate(ctx(connection), {
      object_type: 'ADOBE_FORM',
      adobe_form_name: 'zf1',
      part: 'metadata',
      source_code: METADATA,
      lock_handle: HANDLE,
    });
    assert.notEqual(result.isError, true, text(result));
    assert.deepStrictEqual(sent(connection), [KIND_SEARCH, `PUT ${FORM}`]);
    const body = connection.requests.at(-1)?.data;
    // adt-clients sends the document as its UTF-8 bytes.
    assert.equal(
      Buffer.isBuffer(body) ? body.toString('utf8') : body,
      METADATA,
    );
    assert.ok(connection.requests.at(-1)?.url.includes(`lockHandle=${HANDLE}`));
  });

  it('layout: the upload, read back', async () => {
    const connection = system();
    const result = await handleHandlerUpdate(ctx(connection), {
      object_type: 'ADOBE_FORM',
      adobe_form_name: 'zf1',
      part: 'layout',
      layout: XDP,
      lock_handle: HANDLE,
    });
    assert.notEqual(result.isError, true, text(result));
    assert.deepStrictEqual(sent(connection), [
      KIND_SEARCH,
      `GET ${FORM}/source/main inactive`,
      'POST upload inactive',
      'POST download inactive',
    ]);
  });

  it('source: the data provider set under the source’s ETag, read back', async () => {
    const connection = system();
    const result = await handleHandlerUpdate(ctx(connection), {
      object_type: 'ADOBE_FORM',
      adobe_form_name: 'zf1',
      part: 'source',
      data_provider: 'zf2_sd',
      lock_handle: HANDLE,
    });
    assert.notEqual(result.isError, true, text(result));
    assert.deepStrictEqual(sent(connection), [
      KIND_SEARCH,
      `GET ${FORM}/source/main inactive`,
      `PUT ${FORM}/source/main`,
      `GET ${FORM}/source/main inactive`,
    ]);
    const put = connection.requests.find((request) => request.method === 'PUT');
    assert.equal(put?.headers?.['If-Match'], ETAG);
    assert.ok(String(put?.data).includes('"dataprovider":"ZF2_SD"'));
  });

  it('without part, or without the part’s content, refused before any request', async () => {
    for (const args of [
      { source_code: METADATA },
      { part: 'metadata' },
      { part: 'layout' },
      { part: 'source' },
      { part: 'layout', source_code: METADATA },
    ]) {
      const connection = system();
      const result = await handleHandlerUpdate(ctx(connection), {
        object_type: 'ADOBE_FORM',
        adobe_form_name: 'zf1',
        lock_handle: HANDLE,
        ...args,
      });
      assert.equal(result.isError, true, JSON.stringify(args));
      assert.deepStrictEqual(sent(connection), [], JSON.stringify(args));
    }
  });

  it('a lock handle this session does not hold is refused before any request', async () => {
    const connection = system();
    const result = await handleHandlerUpdate(
      { connection, logger: undefined, heldLocks: holding('OTHER') },
      {
        object_type: 'ADOBE_FORM',
        adobe_form_name: 'zf1',
        part: 'layout',
        layout: XDP,
        lock_handle: HANDLE,
      },
    );
    assert.equal(result.isError, true);
    assert.deepStrictEqual(sent(connection), []);
  });
});

describe('HandlerWrite delete ADOBE_FORM: under the caller’s lock', () => {
  it('one DELETE carrying the lock handle', async () => {
    const connection = system();
    const result = await handleHandlerDelete(
      { connection, logger: undefined, heldLocks: holding(HANDLE) },
      {
        object_type: 'ADOBE_FORM',
        adobe_form_name: 'zf1',
        lock_handle: HANDLE,
      },
    );
    assert.notEqual(result.isError, true, text(result));
    assert.deepStrictEqual(sent(connection), [`DELETE ${FORM}`]);
    assert.ok(connection.requests.at(-1)?.url.includes(`lockHandle=${HANDLE}`));
  });
});

// Refused on cloud before any request, as a type group's writes are (its
// read is served there; the cloud's table lists no `SFPF/5F`).
describe('ADOBE_FORM on each variant', () => {
  it('HandlerWrite activate lists the type on premise, not on cloud', () => {
    const listed = (types: readonly string[]) => types.includes('ADOBE_FORM');
    assert.equal(listed(COMPACT_ACTIVATE.onprem), true);
    assert.equal(listed(COMPACT_ACTIVATE.cloud), false);
  });

  /** A tool's schema on each variant, as the server lists it. */
  type Parse = (value: unknown) => {
    success: boolean;
    error?: { issues: ReadonlyArray<{ path: readonly PropertyKey[] }> };
  };
  const onBoth = (
    onprem: { safeParse: Parse },
    cloud: { safeParse: Parse },
  ) => ({ onprem: onprem.safeParse, cloud: cloud.safeParse });
  const tools = [
    [
      'HandlerRead',
      onBoth(schemaOn(HandlerRead, 'onprem'), schemaOn(HandlerRead, 'cloud')),
      { object_name: 'ZF1' },
    ],
    [
      'HandlerWrite create',
      onBoth(schemaOn(HandlerWrite, 'onprem'), schemaOn(HandlerWrite, 'cloud')),
      {
        action: 'create',
        object_name: 'ZF1',
        package_name: 'ZP',
        description: 'A form',
      },
    ],
    [
      'HandlerWrite update',
      onBoth(schemaOn(HandlerWrite, 'onprem'), schemaOn(HandlerWrite, 'cloud')),
      {
        action: 'update',
        object_name: 'ZF1',
        part: 'layout',
        layout: XDP,
        lock_handle: HANDLE,
      },
    ],
    [
      'HandlerWrite delete',
      onBoth(schemaOn(HandlerWrite, 'onprem'), schemaOn(HandlerWrite, 'cloud')),
      { action: 'delete', object_name: 'ZF1', lock_handle: HANDLE },
    ],
    [
      'HandlerWrite lock',
      onBoth(schemaOn(HandlerWrite, 'onprem'), schemaOn(HandlerWrite, 'cloud')),
      { action: 'lock', object_name: 'ZF1' },
    ],
    [
      'HandlerWrite activate',
      onBoth(schemaOn(HandlerWrite, 'onprem'), schemaOn(HandlerWrite, 'cloud')),
      { action: 'activate', object_name: 'ZF1' },
    ],
  ] as const;
  for (const [name, schema, args] of tools) {
    it(`${name} takes ADOBE_FORM on premise and refuses it on cloud`, () => {
      const onprem = schema.onprem({ object_type: 'ADOBE_FORM', ...args });
      assert.equal(onprem.success, true, JSON.stringify(onprem.error?.issues));
      const cloud = schema.cloud({ object_type: 'ADOBE_FORM', ...args });
      assert.equal(cloud.success, false);
      assert.ok(
        cloud.error?.issues.some((issue) => issue.path[0] === 'object_type'),
        JSON.stringify(cloud.error?.issues),
      );
    });
  }
});
