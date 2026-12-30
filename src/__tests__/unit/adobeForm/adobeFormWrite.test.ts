/**
 * The Adobe form writes (`SFPF/5F`, on premise), driven through the real
 * adt-clients against a recording connection answering as the on-premise
 * system answered (2026-12-25): CreateAdobeForm, UpdateAdobeForm,
 * DeleteAdobeForm, ActivateAdobeForm and the part writer under the caller's
 * lock. Each write to an active form runs in one lock window in the order
 * SAP keeps — metadata (only without an inactive version), layout, source —
 * and each is checked against what SAP kept.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  TOOL_DEFINITION as CREATE,
  handleCreateAdobeForm,
} from '../../../handlers/adobe_form/high/handleCreateAdobeForm';
import { handleDeleteAdobeForm } from '../../../handlers/adobe_form/high/handleDeleteAdobeForm';
import { handleUpdateAdobeForm } from '../../../handlers/adobe_form/high/handleUpdateAdobeForm';
import { writeAdobeFormPart } from '../../../handlers/adobe_form/low/adobeFormPartUnderLock';
import { handleActivateAdobeForm } from '../../../handlers/adobe_form/low/handleActivateAdobeForm';
import { declareSystemKind } from '../../../lib/systemKind';
import {
  isKindSearch,
  KIND_SEARCH,
  newFormHit,
} from '../../helpers/adobeFormSearch';
import {
  INACTIVE_LIST_URL,
  NOTHING_INACTIVE,
} from '../../helpers/inactiveList';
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
const XDP_A =
  '<?xml version="1.0" encoding="UTF-8"?><xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"><template>A</template></xdp:xdp>';
const XDP_B =
  '<?xml version="1.0" encoding="UTF-8"?><xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"><template>B</template></xdp:xdp>';
const ETAG = '19710401000000000application/json_ThQofru4VHVNwaY4j6MNo6eKL+Q=';

const base64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');

/** The form's source as SAP holds it, naming `provider` (or none). */
function sourceNaming(provider: string | undefined): string {
  return JSON.stringify(
    {
      formatVersion: '1',
      header: {
        description: 'A form',
        originalLanguage: 'en',
        abapLanguageVersion: 'cloudDevelopment',
      },
      generalInformation:
        provider === undefined ? {} : { dataprovider: provider },
    },
    null,
    2,
  );
}

/** The object document at `version`, as the on-premise system answers it. */
function metadataAt(version: 'active' | 'inactive'): string {
  return `<?xml version="1.0" encoding="utf-8"?><blue:blueSource adtcore:abapLanguageVersion="cloudDevelopment" adtcore:name="ZF1" adtcore:type="SFPF/5F" adtcore:version="${version}" adtcore:description="A form" adtcore:language="EN" xmlns:blue="http://www.sap.com/wbobj/blue" xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:name="$TMP"/></blue:blueSource>`;
}

/** A download's `actions:actionResult` carrying `file` (none when absent). */
function downloadAnswer(file: string | undefined): string {
  const content = base64(
    JSON.stringify(file === undefined ? {} : { file: base64(file) }),
  );
  return (
    '<?xml version="1.0" encoding="utf-8"?><actions:actionResult status="OK" xmlns:actions="http://www.sap.com/adt/actions">' +
    '<genericui:uiInfo xmlns:genericui="http://www.sap.com/adt/genericui">' +
    `<genericui:content><adtcore:content adtcore:type="application/json" adtcore:encoding="base64" xmlns:adtcore="http://www.sap.com/adt/core">${content}</adtcore:content></genericui:content>` +
    '</genericui:uiInfo></actions:actionResult>'
  );
}

/** The upload's answer, measured: status OK, "uploaded successfully". */
const UPLOADED =
  '<?xml version="1.0" encoding="utf-8"?><actions:actionResult status="OK" xmlns:actions="http://www.sap.com/adt/actions"><actions:message><actions:shortText>The file is uploaded successfully</actions:shortText></actions:message></actions:actionResult>';

const ACTIVATED =
  '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties checkExecuted="true" activationExecuted="true" generationExecuted="true"/></chkl:messages>';

/** The activation of a form whose data provider does not exist (measured). */
const NO_SUCH_PROVIDER =
  '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties checkExecuted="true" activationExecuted="false" generationExecuted="false"/><msg objDescr="" type="W" line="0" href=""><shortText><txt>Activation was cancelled.</txt></shortText></msg><msg objDescr="Form ZF1" type="E" line="1" href="/sap/bc/adt/formobjects/sfpf5f/zf1/source/main#start=9,21" code="SWB_TOOL(004)" forceSupported="true"><shortText><txt>Data Provider does not exist</txt></shortText><t100Key msgid="SWB_TOOL" msgno="004" msgv1="Data Provider does not exist"/></msg></chkl:messages>';

/** What the simulated system holds and how it answers. */
interface FormState {
  /** Whether the form has an inactive version. */
  inactive: boolean;
  activeLayout: string | undefined;
  inactiveLayout: string | undefined;
  provider: string | undefined;
  /**
   * Whether a source write keeps nothing of the data provider sent: SAP's
   * echo still names it (the write answers the body sent, as measured),
   * the inactive source read back does not.
   */
  dropsProvider?: boolean;
  /** What an upload keeps: the file sent when absent. */
  keeps?: (sent: string) => string | undefined;
  /** The upload's answer. */
  uploadAnswer?: { status: number; data: string };
  activation?: string;
}

/** The layout file an upload request carries. */
function uploadedFile(request: RecordedRequest): string {
  // The action's first base64 content is its parameter, `{"file": base64}`
  // (adt-clients' `layoutActionBody`); the model instance comes after it.
  const body = String(request.data);
  const open = body.indexOf('adtcore:encoding="base64">');
  const value = body.slice(
    open + 'adtcore:encoding="base64">'.length,
    body.indexOf('<', open),
  );
  const json: unknown = JSON.parse(
    Buffer.from(value, 'base64').toString('utf8'),
  );
  const file = Reflect.get(Object(json), 'file');
  return Buffer.from(String(file), 'base64').toString('utf8');
}

/** The system: each request answered from `state`, by method and address. */
function system(state: FormState): RecordingConnection {
  const route = (request: RecordedRequest) => {
    const { method, url } = request;
    if (url.includes('_action=LOCK') || url.includes('_action=UNLOCK')) {
      return {};
    }
    if (isKindSearch(url)) return { data: newFormHit('ZF1') };
    if (method === 'GET' && url.startsWith(`${FORM}/source/main`)) {
      return {
        data: sourceNaming(state.provider),
        headers: { etag: ETAG },
      };
    }
    if (method === 'GET' && url.startsWith(`${FORM}?version=`)) {
      return { data: metadataAt(state.inactive ? 'inactive' : 'active') };
    }
    if (method === 'PUT' && url.startsWith(`${FORM}/source/main`)) {
      const sent = String(request.data);
      state.inactive = true;
      if (state.dropsProvider !== true) {
        const provider = Reflect.get(
          Object(Reflect.get(Object(JSON.parse(sent)), 'generalInformation')),
          'dataprovider',
        );
        state.provider = typeof provider === 'string' ? provider : undefined;
      }
      return { data: sent };
    }
    if (method === 'PUT' && url.startsWith(`${FORM}?`)) {
      state.inactive = true;
      state.inactiveLayout = state.activeLayout;
      return { data: String(request.data) };
    }
    if (method === 'POST' && url.startsWith(`${FORM}/actions/upload`)) {
      if (state.uploadAnswer) return state.uploadAnswer;
      const sent = uploadedFile(request);
      state.inactiveLayout = state.keeps ? state.keeps(sent) : sent;
      return { data: UPLOADED };
    }
    if (method === 'POST' && url.startsWith(`${FORM}/actions/download`)) {
      const active = url.includes('model_version=active');
      return {
        data: downloadAnswer(
          active ? state.activeLayout : state.inactiveLayout,
        ),
      };
    }
    if (method === 'POST' && url.startsWith('/sap/bc/adt/activation')) {
      return { data: state.activation ?? ACTIVATED };
    }
    if (method === 'POST' && url === '/sap/bc/adt/formobjects/sfpf5f') {
      return { status: 201, data: metadataAt('inactive') };
    }
    if (url === INACTIVE_LIST_URL) return { data: NOTHING_INACTIVE };
    if (method === 'DELETE') return {};
    return { status: 500, data: `unrouted ${method} ${url}` };
  };
  const connection = recordingConnection(
    Array.from({ length: 40 }, () => route),
  );
  declareSystemKind(connection, 'onprem');
  return connection;
}

const ctx = (connection: RecordingConnection) => ({
  connection,
  logger: undefined,
});

/** Each request as `METHOD address`, without its query. */
function sent(connection: RecordingConnection): string[] {
  return connection.requests
    .filter((request) => request.url !== '/sap/bc/adt/discovery')
    .map((request) => {
      const { method, url } = request;
      if (url.includes('_action=LOCK')) return 'LOCK';
      if (url.includes('_action=UNLOCK')) return 'UNLOCK';
      if (url.includes('/actions/')) {
        const action = url.slice(
          url.indexOf('/actions/') + 9,
          url.indexOf('?'),
        );
        const version = url.includes('model_version=active')
          ? 'active'
          : 'inactive';
        return `${method} ${action} ${version}`;
      }
      return `${method} ${url.split('?')[0]}${url.includes('version=active') ? ' active' : url.includes('version=inactive') ? ' inactive' : ''}`;
    });
}

const text = (result: { content: { text: string }[] }) =>
  result.content[0]?.text ?? '';

/** The source write's body, as sent. */
function sourceSent(
  connection: RecordingConnection,
): RecordedRequest | undefined {
  return connection.requests.find(
    (request) =>
      request.method === 'PUT' && request.url.startsWith(`${FORM}/source/main`),
  );
}

describe('UpdateAdobeForm', () => {
  it('a layout on an active form: the metadata written back as read, then the upload, read back, in one lock window', async () => {
    const state: FormState = {
      inactive: false,
      activeLayout: XDP_A,
      inactiveLayout: undefined,
      provider: 'ZF1_SD',
    };
    const connection = system(state);
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      layout: XDP_B,
    });
    assert.equal(result.isError, false, text(result));
    assert.deepStrictEqual(sent(connection), [
      KIND_SEARCH,
      'LOCK',
      `GET ${FORM} inactive`,
      `PUT ${FORM}`,
      `GET ${FORM}/source/main inactive`,
      'POST upload inactive',
      'POST download inactive',
      'UNLOCK',
    ]);
    const metadataPut = connection.requests.find(
      (request) => request.method === 'PUT',
    );
    assert.equal(String(metadataPut?.data), metadataAt('active'));
    assert.equal(
      metadataPut?.headers?.['Content-Type'],
      'application/vnd.sap.adt.blues.v1+xml',
    );
    assert.equal(sourceSent(connection), undefined);
  });

  it('a layout on a form with an inactive version: no metadata write (the window is open)', async () => {
    const state: FormState = {
      inactive: true,
      activeLayout: XDP_A,
      inactiveLayout: XDP_A,
      provider: 'ZF1_SD',
    };
    const connection = system(state);
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'ZF1',
      layout: XDP_B,
    });
    assert.equal(result.isError, false, text(result));
    assert.deepStrictEqual(sent(connection), [
      KIND_SEARCH,
      'LOCK',
      `GET ${FORM} inactive`,
      `GET ${FORM}/source/main inactive`,
      'POST upload inactive',
      'POST download inactive',
      'UNLOCK',
    ]);
    assert.equal(state.inactiveLayout, XDP_B);
  });

  it('both parts: metadata, layout, then the source naming the data provider (the order SAP keeps), activated', async () => {
    const state: FormState = {
      inactive: false,
      activeLayout: XDP_A,
      inactiveLayout: undefined,
      provider: 'ZF1_SD',
    };
    const connection = system(state);
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      data_provider: 'ZF2_SD',
      layout: XDP_B,
      activate: true,
    });
    assert.equal(result.isError, false, text(result));
    assert.deepStrictEqual(sent(connection), [
      KIND_SEARCH,
      'LOCK',
      `GET ${FORM} inactive`,
      `PUT ${FORM}`,
      `GET ${FORM}/source/main inactive`,
      'POST upload inactive',
      'POST download inactive',
      `GET ${FORM}/source/main inactive`,
      `PUT ${FORM}/source/main`,
      `GET ${FORM}/source/main inactive`,
      'UNLOCK',
      'POST /sap/bc/adt/activation',
      `GET ${INACTIVE_LIST_URL}`,
    ]);
    const write = sourceSent(connection);
    assert.equal(write?.headers?.['If-Match'], ETAG);
    const body: unknown = JSON.parse(String(write?.data));
    assert.deepStrictEqual(Reflect.get(Object(body), 'generalInformation'), {
      dataprovider: 'ZF2_SD',
    });
    // The header (the description) goes back as SAP holds it.
    assert.equal(
      Reflect.get(Object(Reflect.get(Object(body), 'header')), 'description'),
      'A form',
    );
  });

  it('a data provider alone: the active layout is uploaded with it, in the same order', async () => {
    const state: FormState = {
      inactive: false,
      activeLayout: XDP_A,
      inactiveLayout: undefined,
      provider: 'ZF1_SD',
    };
    const connection = system(state);
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      data_provider: 'zf2_sd',
    });
    assert.equal(result.isError, false, text(result));
    assert.deepStrictEqual(sent(connection), [
      KIND_SEARCH,
      'LOCK',
      `GET ${FORM} inactive`,
      `GET ${FORM}/source/main active`,
      'POST download active',
      `PUT ${FORM}`,
      `GET ${FORM}/source/main inactive`,
      'POST upload inactive',
      'POST download inactive',
      `GET ${FORM}/source/main inactive`,
      `PUT ${FORM}/source/main`,
      `GET ${FORM}/source/main inactive`,
      'UNLOCK',
    ]);
    const upload = connection.requests.find((request) =>
      request.url.includes('/actions/upload'),
    );
    assert.ok(upload);
    assert.equal(uploadedFile(upload), XDP_A);
    // Sent as SAP stores it (Review Focus 1).
    assert.equal(state.provider, 'ZF2_SD');
  });

  it('a data provider alone on a form with an inactive version: the inactive layout uploaded again, no metadata write', async () => {
    const state: FormState = {
      inactive: true,
      activeLayout: XDP_A,
      inactiveLayout: XDP_B,
      provider: 'ZF1_SD',
    };
    const connection = system(state);
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      data_provider: 'ZF2_SD',
    });
    assert.equal(result.isError, false, text(result));
    assert.deepStrictEqual(sent(connection), [
      KIND_SEARCH,
      'LOCK',
      `GET ${FORM} inactive`,
      `GET ${FORM}/source/main inactive`,
      'POST download inactive',
      `GET ${FORM}/source/main inactive`,
      'POST upload inactive',
      'POST download inactive',
      `GET ${FORM}/source/main inactive`,
      `PUT ${FORM}/source/main`,
      `GET ${FORM}/source/main inactive`,
      'UNLOCK',
    ]);
    const upload = connection.requests.find((request) =>
      request.url.includes('/actions/upload'),
    );
    assert.ok(upload);
    // The saved, not activated layout, not the active one.
    assert.equal(uploadedFile(upload), XDP_B);
    assert.equal(state.provider, 'ZF2_SD');
  });

  it('a data provider alone on a fresh form with no layout: the source written alone, no upload', async () => {
    const state: FormState = {
      inactive: true,
      activeLayout: undefined,
      inactiveLayout: undefined,
      provider: undefined,
    };
    const connection = system(state);
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      data_provider: 'ZF2_SD',
    });
    assert.equal(result.isError, false, text(result));
    assert.deepStrictEqual(sent(connection), [
      KIND_SEARCH,
      'LOCK',
      `GET ${FORM} inactive`,
      `GET ${FORM}/source/main inactive`,
      'POST download inactive',
      `GET ${FORM}/source/main inactive`,
      `PUT ${FORM}/source/main`,
      `GET ${FORM}/source/main inactive`,
      'UNLOCK',
    ]);
    assert.equal(state.provider, 'ZF2_SD');
  });

  it("a data provider SAP did not keep is the call's failure, naming it, though the write's echo names it (the read-back decides); the lock is released", async () => {
    const state: FormState = {
      inactive: true,
      activeLayout: XDP_A,
      inactiveLayout: XDP_A,
      provider: 'ZF1_SD',
      dropsProvider: true,
    };
    const connection = system(state);
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      data_provider: 'ZF2_SD',
    });
    assert.equal(result.isError, true);
    assert.ok(
      text(result).includes('SAP did not keep the data provider of ZF1'),
      text(result),
    );
    assert.equal(sent(connection).at(-1), 'UNLOCK');
  });

  it("a layout SAP did not keep (the read-back differs) is the call's failure, naming the layout; nothing more is written", async () => {
    const state: FormState = {
      inactive: false,
      activeLayout: XDP_A,
      inactiveLayout: undefined,
      provider: 'ZF1_SD',
      keeps: () => XDP_A,
    };
    const connection = system(state);
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      data_provider: 'ZF2_SD',
      layout: XDP_B,
      activate: true,
    });
    assert.equal(result.isError, true);
    assert.ok(
      text(result).includes('SAP did not keep the layout of ZF1'),
      text(result),
    );
    assert.equal(sourceSent(connection), undefined);
    assert.equal(sent(connection).at(-1), 'UNLOCK');
  });

  it("SAP's refusal of the upload is the call's answer as SAP gave it (Review Focus 4); nothing claims success", async () => {
    const state: FormState = {
      inactive: true,
      activeLayout: XDP_A,
      inactiveLayout: XDP_A,
      provider: 'ZF1_SD',
      uploadAnswer: {
        status: 422,
        data: '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionUnprocessableEntity"/><message lang="EN">The model could not be retrieved from the database</message></exc:exception>',
      },
    };
    const connection = system(state);
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      layout: 'not an XDP',
    });
    assert.equal(result.isError, true);
    assert.ok(
      text(result).includes(
        'The model could not be retrieved from the database',
      ),
      text(result),
    );
    assert.equal(sent(connection).at(-1), 'UNLOCK');
  });

  it("an upload SAP answered without status OK is the call's failure with its words", async () => {
    const state: FormState = {
      inactive: true,
      activeLayout: XDP_A,
      inactiveLayout: XDP_A,
      provider: 'ZF1_SD',
      uploadAnswer: {
        status: 200,
        data: '<?xml version="1.0" encoding="utf-8"?><actions:actionResult status="ERROR" xmlns:actions="http://www.sap.com/adt/actions"><actions:message><actions:shortText>No file</actions:shortText></actions:message></actions:actionResult>',
      },
    };
    const connection = system(state);
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      layout: XDP_B,
    });
    assert.equal(result.isError, true);
    assert.ok(text(result).includes('status ERROR'), text(result));
    assert.ok(text(result).includes('No file'), text(result));
    assert.equal(sourceSent(connection), undefined);
  });

  it("a data provider that does not exist: SAP keeps the name, activation's messages are the answer (Review Focus 3)", async () => {
    const state: FormState = {
      inactive: false,
      activeLayout: XDP_A,
      inactiveLayout: undefined,
      provider: 'ZF1_SD',
      activation: NO_SUCH_PROVIDER,
    };
    const connection = system(state);
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      data_provider: 'ZNO_SUCH_SD',
      activate: true,
    });
    assert.equal(result.isError, true);
    assert.equal(state.provider, 'ZNO_SUCH_SD');
    assert.ok(
      text(result).includes('Data Provider does not exist'),
      text(result),
    );
    assert.ok(!text(result).includes('did not keep'), text(result));
  });

  it('refuses a call naming neither part, sending nothing', async () => {
    const connection = system({
      inactive: false,
      activeLayout: XDP_A,
      inactiveLayout: undefined,
      provider: undefined,
    });
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
    });
    assert.equal(result.isError, true);
    assert.equal(connection.requests.length, 0);
  });
});

describe('CreateAdobeForm', () => {
  it('refuses activate without a layout before any request', async () => {
    const connection = system({
      inactive: true,
      activeLayout: undefined,
      inactiveLayout: undefined,
      provider: undefined,
    });
    const result = await handleCreateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      package_name: '$TMP',
      description: 'A form',
      data_provider: 'ZF1_SD',
      activate: true,
    });
    assert.equal(result.isError, true);
    assert.ok(text(result).includes('layout is required'), text(result));
    assert.equal(connection.requests.length, 0);
  });

  it('creates in the language version given, then layout and data provider in one window (no metadata write), then activates', async () => {
    const state: FormState = {
      inactive: true,
      activeLayout: undefined,
      inactiveLayout: undefined,
      provider: undefined,
    };
    const connection = system(state);
    const result = await handleCreateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      package_name: '$TMP',
      description: 'A form',
      abap_language_version: 'cloudDevelopment',
      data_provider: 'zf1_sd',
      layout: XDP_A,
      activate: true,
    });
    assert.equal(result.isError, false, text(result));
    assert.deepStrictEqual(sent(connection), [
      'POST /sap/bc/adt/formobjects/sfpf5f',
      'LOCK',
      `GET ${FORM} inactive`,
      `GET ${FORM}/source/main inactive`,
      'POST upload inactive',
      'POST download inactive',
      `GET ${FORM}/source/main inactive`,
      `PUT ${FORM}/source/main`,
      `GET ${FORM}/source/main inactive`,
      'UNLOCK',
      'POST /sap/bc/adt/activation',
      `GET ${INACTIVE_LIST_URL}`,
    ]);
    const create = connection.requests[0];
    assert.ok(
      String(create?.data).includes(
        'adtcore:abapLanguageVersion="cloudDevelopment"',
      ),
      String(create?.data),
    );
    assert.ok(String(create?.data).includes('adtcore:name="ZF1"'));
    assert.equal(state.provider, 'ZF1_SD');
  });

  it('creates alone when given neither part', async () => {
    const connection = system({
      inactive: true,
      activeLayout: undefined,
      inactiveLayout: undefined,
      provider: undefined,
    });
    const result = await handleCreateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      package_name: '$TMP',
      description: 'A form',
    });
    assert.equal(result.isError, false, text(result));
    assert.deepStrictEqual(sent(connection), [
      'POST /sap/bc/adt/formobjects/sfpf5f',
    ]);
  });

  it('takes no undeclared argument', () => {
    const parsed = CREATE.inputSchema.safeParse({
      adobe_form_name: 'zf1',
      package_name: '$TMP',
      description: 'A form',
      dataProvider: 'ZF1_SD',
    });
    assert.equal(parsed.success, false);
  });
});

describe('DeleteAdobeForm and ActivateAdobeForm', () => {
  it('DeleteAdobeForm: lock, DELETE under the handle, unlock', async () => {
    const connection = system({
      inactive: false,
      activeLayout: XDP_A,
      inactiveLayout: undefined,
      provider: 'ZF1_SD',
    });
    const result = await handleDeleteAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
    });
    assert.equal(result.isError, false, text(result));
    assert.deepStrictEqual(sent(connection), [
      'LOCK',
      `DELETE ${FORM}`,
      'UNLOCK',
    ]);
  });

  it("ActivateAdobeForm: one activation; SAP's messages are the answer", async () => {
    const connection = system({
      inactive: true,
      activeLayout: undefined,
      inactiveLayout: XDP_A,
      provider: 'ZNO_SUCH_SD',
      activation: NO_SUCH_PROVIDER,
    });
    const result = await handleActivateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
    });
    assert.equal(result.isError, true);
    assert.ok(
      text(result).includes('Data Provider does not exist'),
      text(result),
    );
    assert.deepStrictEqual(sent(connection), [
      'POST /sap/bc/adt/activation',
      `GET ${INACTIVE_LIST_URL}`,
    ]);
  });

  it('a connection declared cloud is refused before anything is sent', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'cloud');
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'zf1',
      layout: XDP_B,
    });
    assert.equal(result.isError, true);
    assert.ok(text(result).includes('variant_not_served'), text(result));
    assert.equal(connection.requests.length, 0);
  });
});

describe("the part writer under the caller's lock", () => {
  const handle = 'B92E65858E83454C783181344F429D4BFD8E395D';

  it('metadata: one PUT of the document as given', async () => {
    const connection = system({
      inactive: false,
      activeLayout: XDP_A,
      inactiveLayout: undefined,
      provider: 'ZF1_SD',
    });
    const written = await writeAdobeFormPart(ctx(connection), {
      adobeFormName: 'zf1',
      part: 'metadata',
      content: metadataAt('active'),
      lockHandle: handle,
    });
    assert.equal(written.ok, true);
    assert.deepStrictEqual(sent(connection), [KIND_SEARCH, `PUT ${FORM}`]);
    assert.ok(connection.requests.at(-1)?.url.includes(`lockHandle=${handle}`));
  });

  it('layout: the upload read back; a layout SAP did not keep fails naming it', async () => {
    const connection = system({
      inactive: true,
      activeLayout: XDP_A,
      inactiveLayout: XDP_A,
      provider: 'ZF1_SD',
      keeps: () => XDP_A,
    });
    const written = await writeAdobeFormPart(ctx(connection), {
      adobeFormName: 'zf1',
      part: 'layout',
      content: XDP_B,
      lockHandle: handle,
    });
    assert.equal(written.ok, false);
    if (!written.ok) {
      assert.ok(
        written.getError().message.includes('SAP did not keep the layout'),
      );
    }
    assert.deepStrictEqual(sent(connection), [
      KIND_SEARCH,
      `GET ${FORM}/source/main inactive`,
      'POST upload inactive',
      'POST download inactive',
    ]);
  });

  it('source: the data provider set in the inactive source under its ETag, upper case, read back', async () => {
    const connection = system({
      inactive: true,
      activeLayout: XDP_A,
      inactiveLayout: XDP_A,
      provider: 'ZF1_SD',
    });
    const written = await writeAdobeFormPart(ctx(connection), {
      adobeFormName: 'zf1',
      part: 'source',
      dataProvider: 'zf2_sd',
      lockHandle: handle,
    });
    assert.equal(written.ok, true);
    assert.deepStrictEqual(sent(connection), [
      KIND_SEARCH,
      `GET ${FORM}/source/main inactive`,
      `PUT ${FORM}/source/main`,
      `GET ${FORM}/source/main inactive`,
    ]);
    const put = sourceSent(connection);
    assert.equal(put?.headers?.['If-Match'], ETAG);
    assert.ok(put?.url.includes(`lockHandle=${handle}`));
    assert.equal(
      Reflect.get(
        Object(
          Reflect.get(
            Object(JSON.parse(String(put?.data))),
            'generalInformation',
          ),
        ),
        'dataprovider',
      ),
      'ZF2_SD',
    );
  });

  it('source: a data provider the read-back does not name fails naming it', async () => {
    const connection = system({
      inactive: true,
      activeLayout: XDP_A,
      inactiveLayout: XDP_A,
      provider: 'ZF1_SD',
      dropsProvider: true,
    });
    const written = await writeAdobeFormPart(ctx(connection), {
      adobeFormName: 'zf1',
      part: 'source',
      dataProvider: 'ZF2_SD',
      lockHandle: handle,
    });
    assert.equal(written.ok, false);
    if (!written.ok) {
      assert.ok(
        written
          .getError()
          .message.includes('SAP did not keep the data provider'),
      );
    }
    assert.deepStrictEqual(sent(connection), [
      KIND_SEARCH,
      `GET ${FORM}/source/main inactive`,
      `PUT ${FORM}/source/main`,
      `GET ${FORM}/source/main inactive`,
    ]);
  });
});
