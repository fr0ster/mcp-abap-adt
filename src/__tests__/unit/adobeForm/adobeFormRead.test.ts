/**
 * GetAdobeForm (`SFPF/5F`, on premise), driven through the real adt-clients
 * against a recording connection: each `part` sends the client call it
 * names — `read`, `readMetadata`, `readLayout` and `readSchema`, the last two
 * after the source read of the same version, with that version stated — and
 * the layout and the schema are answered as the file the action's answer
 * carries. On the cloud the tool is not listed, and a connection declared
 * cloud is refused before anything is sent.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  handleGetAdobeForm,
  TOOL_DEFINITION,
} from '../../../handlers/adobe_form/readonly/handleGetAdobeForm';
import { adobeFormFileOf } from '../../../lib/strategies/adobeFormFile';
import { declareSystemKind } from '../../../lib/systemKind';
import { servedDefinition } from '../../../lib/variantToolSet';
import {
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
const SOURCE =
  '{"formatVersion":"1","header":{"description":"A form","originalLanguage":"en"},"generalInformation":{"dataprovider":"ZF1_SD"}}';
const ACTION_RESULT_TYPE =
  'application/vnd.sap.adt.serverdriven.actions.simple.result.v1+xml';
const ACTION_INPUT_TYPE =
  'application/vnd.sap.adt.serverdriven.actions.simple.input.v1+xml';
const XDP =
  '<?xml version="1.0" encoding="UTF-8"?><xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"/>';
const XSD = '<xsd:schema xmlns:xsd="http://www.w3.org/2001/XMLSchema"/>';

const base64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');

/**
 * An `actions:actionResult` as the on-premise system answered `download`
 * (2026-12-25): the UI description's `adtcore:content` beside the file's.
 */
function actionResult(content: object): string {
  return (
    '<?xml version="1.0" encoding="utf-8"?><actions:actionResult status="OK" xmlns:actions="http://www.sap.com/adt/actions">' +
    '<genericui:uiInfo xmlns:genericui="http://www.sap.com/adt/genericui">' +
    `<genericui:schema><adtcore:content adtcore:type="application/vnd.sap.adt.serverdriven.schema.v1+json" adtcore:encoding="base64" xmlns:adtcore="http://www.sap.com/adt/core">${base64('{"type":"object"}')}</adtcore:content></genericui:schema>` +
    `<genericui:configuration><adtcore:content adtcore:type="application/vnd.sap.adt.serverdriven.configuration.v1+json" adtcore:encoding="base64" xmlns:adtcore="http://www.sap.com/adt/core">${base64('{}')}</adtcore:content></genericui:configuration>` +
    `<genericui:content><adtcore:content adtcore:type="application/json" adtcore:encoding="base64" xmlns:adtcore="http://www.sap.com/adt/core">${base64(JSON.stringify(content))}</adtcore:content></genericui:content>` +
    '</genericui:uiInfo></actions:actionResult>'
  );
}

const ctx = (connection: RecordingConnection) => ({
  connection,
  logger: undefined,
});

/** The JSON a successful call answered. */
function payload(result: { content: { text: string }[] }): unknown {
  return JSON.parse(result.content[0]?.text ?? '');
}

/** The model instance an action's body carries, decoded. */
function modelSourceOf(body: unknown): string {
  const text = String(body);
  const open = 'adtcore:encoding="base64">';
  const start = text.lastIndexOf(open) + open.length;
  return Buffer.from(
    text.slice(start, text.indexOf('<', start)),
    'base64',
  ).toString('utf8');
}

describe('GetAdobeForm', () => {
  it('part source: one GET of source/main at the active version, answered as SAP sent it', async () => {
    const connection = recordingConnection([{ data: SOURCE }]);
    declareSystemKind(connection, 'onprem');
    const result = await handleGetAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
    });
    assert.equal(result.isError, false, result.content[0]?.text);
    assert.deepStrictEqual(
      connection.requests.map((r) => `${r.method} ${r.url}`),
      [`GET ${FORM}/source/main?version=active`],
    );
    assert.equal(connection.requests[0]?.headers?.Accept, 'application/json');
    assert.deepStrictEqual(payload(result), {
      success: true,
      adobe_form_name: 'ZF1',
      part: 'source',
      version: 'active',
      source: SOURCE,
    });
  });

  it('part metadata: one GET of the object document at the version asked', async () => {
    const connection = recordingConnection([
      { data: '<blue:blueSource adtcore:name="ZF1"/>' },
    ]);
    declareSystemKind(connection, 'onprem');
    const result = await handleGetAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      part: 'metadata',
      version: 'inactive',
    });
    assert.equal(result.isError, false, result.content[0]?.text);
    assert.deepStrictEqual(
      connection.requests.map((r) => `${r.method} ${r.url}`),
      [`GET ${FORM}?version=inactive`],
    );
    assert.equal(
      connection.requests[0]?.headers?.Accept,
      'application/vnd.sap.adt.blues.v1+xml',
    );
    assert.equal(
      Reflect.get(Object(payload(result)), 'metadata'),
      '<blue:blueSource adtcore:name="ZF1"/>',
    );
  });

  for (const version of ['active', 'inactive'] as const) {
    it(`part layout (${version}): the source at ${version}, then download with model_version=${version}, answered as the XDP`, async () => {
      const connection = recordingConnection([
        { data: SOURCE },
        { data: actionResult({ file: base64(XDP) }) },
      ]);
      declareSystemKind(connection, 'onprem');
      const result = await handleGetAdobeForm(ctx(connection), {
        adobe_form_name: 'zf1',
        part: 'layout',
        version,
      });
      assert.equal(result.isError, false, result.content[0]?.text);
      assert.deepStrictEqual(
        connection.requests.map((r) => `${r.method} ${r.url}`),
        [
          `GET ${FORM}/source/main?version=${version}`,
          `POST ${FORM}/actions/download?objectUri=%2Fsap%2Fbc%2Fadt%2Fformobjects%2Fsfpf5f%2Fzf1&OBJECT_NAME=ZF1&model_version=${version}`,
        ],
      );
      const action = connection.requests[1];
      assert.equal(action?.headers?.Accept, ACTION_RESULT_TYPE);
      assert.equal(action?.headers?.['Content-Type'], ACTION_INPUT_TYPE);
      assert.equal(modelSourceOf(action?.data), SOURCE);
      assert.deepStrictEqual(payload(result), {
        success: true,
        adobe_form_name: 'ZF1',
        part: 'layout',
        version,
        layout: XDP,
      });
    });
  }

  it('part layout on a form with none: layout null', async () => {
    const connection = recordingConnection([
      { data: SOURCE },
      { data: actionResult({}) },
    ]);
    declareSystemKind(connection, 'onprem');
    const result = await handleGetAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      part: 'layout',
    });
    assert.equal(result.isError, false, result.content[0]?.text);
    assert.equal(Reflect.get(Object(payload(result)), 'layout'), null);
  });

  it('part schema: an action answer whose file is no string is refused, naming the action', async () => {
    const connection = recordingConnection([
      { data: SOURCE },
      { data: actionResult({ file: 5 }) },
    ]);
    declareSystemKind(connection, 'onprem');
    const result = await handleGetAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      part: 'schema',
    });
    assert.equal(result.isError, true);
    const text = result.content[0]?.text ?? '';
    assert.ok(
      text.includes(
        'The downloadxsd action answered no file this tool can read',
      ),
      text,
    );
    assert.equal(connection.requests.length, 2);
  });

  /** SAP's refusal of an action, as the on-premise system answered `downloadxsd` of a form built on an interface (2026-12-29). */
  const REFUSED_ACTION =
    '<?xml version="1.0" encoding="utf-8"?><actions:actionResult status="ERROR" xmlns:actions="http://www.sap.com/adt/actions"><actions:message><actions:shortText>No data provider is saved for this form yet</actions:shortText></actions:message></actions:actionResult>';

  for (const [part, action] of [
    ['schema', 'downloadxsd'],
    ['layout', 'download'],
  ] as const) {
    it(`part ${part}: an action answered status ERROR is SAP's refusal, its words first`, async () => {
      const connection = recordingConnection([
        { data: SOURCE },
        { data: REFUSED_ACTION },
      ]);
      declareSystemKind(connection, 'onprem');
      const result = await handleGetAdobeForm(ctx(connection), {
        adobe_form_name: 'zf1',
        part,
      });
      assert.equal(result.isError, true, result.content[0]?.text);
      const text = result.content[0]?.text ?? '';
      assert.ok(
        text.includes(
          `SAP refused the ${action} action (status ERROR): No data provider is saved for this form yet`,
        ),
        text,
      );
      assert.ok(!text.includes('no file this tool can read'), text);
      assert.equal(connection.requests.length, 2);
    });
  }

  it("part layout: SAP's 422 to the action is the call's answer, nothing more is sent", async () => {
    const connection = recordingConnection([
      { data: SOURCE },
      {
        status: 422,
        data: '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionUnprocessableEntity"/><message lang="EN">The model could not be retrieved from the database</message></exc:exception>',
      },
    ]);
    declareSystemKind(connection, 'onprem');
    const result = await handleGetAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      part: 'layout',
      version: 'inactive',
    });
    assert.equal(result.isError, true);
    assert.equal(connection.requests.length, 2);
    assert.ok(
      (result.content[0]?.text ?? '').includes('422'),
      result.content[0]?.text,
    );
  });

  it('part schema: the source at the active version, then downloadxsd with model_version=active, answered as the XSD', async () => {
    const connection = recordingConnection([
      { data: SOURCE },
      { data: actionResult({ file: base64(XSD) }) },
    ]);
    declareSystemKind(connection, 'onprem');
    const result = await handleGetAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      part: 'schema',
    });
    assert.equal(result.isError, false, result.content[0]?.text);
    assert.deepStrictEqual(
      connection.requests.map((r) => `${r.method} ${r.url}`),
      [
        `GET ${FORM}/source/main?version=active`,
        `POST ${FORM}/actions/downloadxsd?objectUri=%2Fsap%2Fbc%2Fadt%2Fformobjects%2Fsfpf5f%2Fzf1&OBJECT_NAME=ZF1&model_version=active`,
      ],
    );
    assert.equal(connection.requests[1]?.headers?.Accept, ACTION_RESULT_TYPE);
    assert.equal(Reflect.get(Object(payload(result)), 'schema'), XSD);
  });

  it('is refused variant_not_served on a connection declared cloud, sending nothing', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'cloud');
    const result = await handleGetAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
    });
    assert.equal(result.isError, true);
    assert.ok(
      (result.content[0]?.text ?? '').includes('variant_not_served'),
      result.content[0]?.text,
    );
    assert.equal(connection.requests.length, 0);
  });

  it('is listed on premise only', () => {
    assert.deepStrictEqual(TOOL_DEFINITION.available_in, ['onprem']);
    assert.notEqual(servedDefinition(TOOL_DEFINITION, 'onprem'), undefined);
    assert.equal(servedDefinition(TOOL_DEFINITION, 'cloud'), undefined);
  });
});

describe('adobeFormFileOf', () => {
  it('reads the file of genericui:content, not the UI description beside it', () => {
    assert.deepStrictEqual(
      adobeFormFileOf(actionResult({ file: base64(XDP) })),
      { kind: 'file', file: XDP },
    );
  });

  it('reads none from {}', () => {
    assert.deepStrictEqual(adobeFormFileOf(actionResult({})), {
      kind: 'none',
    });
  });

  it('reads nothing from a document without genericui:content, or a file that is no text', () => {
    assert.deepStrictEqual(adobeFormFileOf('<actions:actionResult/>'), {
      kind: 'unreadable',
    });
    assert.deepStrictEqual(adobeFormFileOf(''), { kind: 'unreadable' });
    assert.deepStrictEqual(adobeFormFileOf(actionResult({ file: 7 })), {
      kind: 'unreadable',
    });
  });
});
