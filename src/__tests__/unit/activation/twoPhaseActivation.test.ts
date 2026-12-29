/**
 * The second step of an activation's pre-audit (fr0ster/mcp-abap-adt#351):
 * SAP_BASIS 751 answers `POST /activation` with `ioc:inactiveObjects`, listing
 * the references to activate — the class, its includes, its changed methods.
 * Sending only the class with `preauditRequested=false` is a silent no-op for
 * a class in a transportable package: `200`, empty body, still inactive.
 *
 * `judgedActivation` posts the references SAP listed for the requested objects
 * again with `preauditRequested=false`, as Eclipse does, and answers what that
 * activation answered.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { handleUpdateClass } from '../../../handlers/class/high/handleUpdateClass';
import { handleActivateClass } from '../../../handlers/class/low/handleActivateClass';
import { handleActivateObjects } from '../../../handlers/common/high/handleActivateObjects';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { resetSystemContextCache } from '../../../lib/systemContext';
import { declareSystemKind } from '../../../lib/systemKind';
import { corpusBody } from '../../helpers/adtCorpus';
import { setSystemContext } from '../../helpers/processSystemContext';
import { LOCK_SUCCESS_XML } from '../../helpers/recordingConnection';

const CLASS = 'ZCL_AI_ACT_PROBE';
const CLASS_URI = '/sap/bc/adt/oo/classes/zcl_ai_act_probe';
const OTHER_CLASS_URI = '/sap/bc/adt/oo/classes/zcl_other_probe';

/** Reconstructed `ioc:inactiveObjects` of a class in a transportable package. */
const INACTIVE_TRANSPORTABLE = `<?xml version="1.0" encoding="utf-8"?><ioc:inactiveObjects xmlns:ioc="http://www.sap.com/abapxml/inactiveCtsObjects" xmlns:adtcore="http://www.sap.com/adt/core">
  <ioc:entry><ioc:object ioc:user="" ioc:deleted="false"><ioc:ref adtcore:uri="${CLASS_URI}" adtcore:type="CLAS/OC" adtcore:name="${CLASS}" adtcore:packageName="ZPACKAGE"/></ioc:object><ioc:transport ioc:linked="false"><ioc:ref adtcore:uri="/sap/bc/adt/cts/transportrequests/REQUEST_PLACEHOLDER" adtcore:type="/RQ" adtcore:name="REQUEST_PLACEHOLDER"/></ioc:transport></ioc:entry>
  <ioc:entry><ioc:object ioc:user="" ioc:deleted="false"><ioc:ref adtcore:uri="${CLASS_URI}/includes/definitions" adtcore:type="CLAS/OCN/definitions" adtcore:name="${CLASS}" adtcore:parentUri="${CLASS_URI}" adtcore:packageName="ZPACKAGE"/></ioc:object><ioc:transport/></ioc:entry>
  <ioc:entry><ioc:object ioc:user="" ioc:deleted="false"><ioc:ref adtcore:uri="${CLASS_URI}/includes/implementations" adtcore:type="CLAS/OCN/implementations" adtcore:name="${CLASS}" adtcore:parentUri="${CLASS_URI}" adtcore:packageName="ZPACKAGE"/></ioc:object><ioc:transport/></ioc:entry>
  <ioc:entry><ioc:object ioc:user="" ioc:deleted="false"><ioc:ref adtcore:uri="${CLASS_URI}/includes/macros" adtcore:type="CLAS/OCN/macros" adtcore:name="${CLASS}" adtcore:parentUri="${CLASS_URI}" adtcore:packageName="ZPACKAGE"/></ioc:object><ioc:transport/></ioc:entry>
  <ioc:entry><ioc:object ioc:user="" ioc:deleted="false"><ioc:ref adtcore:uri="${CLASS_URI}/includes/testclasses" adtcore:type="CLAS/OCN/testclasses" adtcore:name="${CLASS}" adtcore:parentUri="${CLASS_URI}" adtcore:packageName="ZPACKAGE"/></ioc:object><ioc:transport/></ioc:entry>
  <ioc:entry><ioc:object ioc:user="" ioc:deleted="false"><ioc:ref adtcore:uri="${CLASS_URI}/source/main#type=CLAS%2FOM;name=GET_VALUE" adtcore:type="CLAS/OM/public" adtcore:name="${CLASS}      GET_VALUE" adtcore:parentUri="${CLASS_URI}" adtcore:packageName="ZPACKAGE"/></ioc:object><ioc:transport/></ioc:entry>
  <ioc:entry><ioc:object ioc:user="" ioc:deleted="false"><ioc:ref adtcore:uri="${CLASS_URI}/source/main#type=CLAS%2FOSI" adtcore:type="CLAS/OSI" adtcore:name="${CLASS}" adtcore:parentUri="${CLASS_URI}" adtcore:packageName="ZPACKAGE"/></ioc:object><ioc:transport/></ioc:entry>
  <ioc:entry><ioc:object ioc:user="" ioc:deleted="false"><ioc:ref adtcore:uri="${CLASS_URI}/source/main#type=CLAS%2FOSO" adtcore:type="CLAS/OSO" adtcore:name="${CLASS}" adtcore:parentUri="${CLASS_URI}" adtcore:packageName="ZPACKAGE"/></ioc:object><ioc:transport/></ioc:entry>
  <ioc:entry><ioc:object ioc:user="" ioc:deleted="false"><ioc:ref adtcore:uri="${CLASS_URI}/source/main#type=CLAS%2FOSU" adtcore:type="CLAS/OSU" adtcore:name="${CLASS}" adtcore:parentUri="${CLASS_URI}" adtcore:packageName="ZPACKAGE"/></ioc:object><ioc:transport/></ioc:entry>
</ioc:inactiveObjects>`;

/** The same answer, naming another class the caller did not ask about. */
const INACTIVE_WITH_OTHER = corpusBody(
  'activation-preaudit-still-inactive-751--01-activation',
).replace(
  '</ioc:inactiveObjects>',
  `  <ioc:entry><ioc:object ioc:user="" ioc:deleted="false"><ioc:ref adtcore:uri="${OTHER_CLASS_URI}" adtcore:type="CLAS/OC" adtcore:name="ZCL_OTHER_PROBE" xmlns:adtcore="http://www.sap.com/adt/core"/></ioc:object><ioc:transport/></ioc:entry>
</ioc:inactiveObjects>`,
);

const SYNTAX_ERROR =
  '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties activationExecuted="false"/><msg objDescr="Class ZCL_AI_ACT_PROBE, Method GET_VALUE" type="E" line="1" href="/sap/bc/adt/oo/classes/zcl_ai_act_probe/source/main#start=16,15" forceSupported="true"><shortText><txt>Field "LV_UNDEFINED" is unknown.</txt></shortText></msg></chkl:messages>';

interface SentRequest {
  readonly options: IAbapRequestOptions;
}

/** A connection answering by request; every request is kept. */
function scripting(
  route: (
    options: IAbapRequestOptions,
    index: number,
  ) => Partial<IAdtWireResponse> | undefined,
): { connection: IAbapConnection; requests: SentRequest[] } {
  const requests: SentRequest[] = [];
  const connection: IAbapConnection = {
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId() {
      return null;
    },
    setSessionType() {},
    async makeAdtRequest<T = unknown, D = unknown>(
      options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<T, D>> {
      const answer = route(options, requests.length);
      requests.push({ options });
      const data = answer?.data ?? '';
      return {
        data: data as T,
        status: answer?.status ?? 200,
        statusText: answer?.statusText ?? 'OK',
        headers: answer?.headers ?? {},
      };
    },
  };
  return { connection, requests };
}

function contextOver(connection: IAbapConnection): HandlerContext {
  declareSystemKind(connection, 'onprem');
  return { connection, logger: undefined };
}

function isError(result: object): boolean {
  return 'isError' in result && result.isError === true;
}

function payloadOf(result: object): Record<string, unknown> {
  const content = 'content' in result ? result.content : undefined;
  const first = Array.isArray(content) ? content[0] : undefined;
  const text =
    typeof first === 'object' &&
    first !== null &&
    'text' in first &&
    typeof first.text === 'string'
      ? first.text
      : '{}';
  return JSON.parse(text);
}

/** The activation POSTs among the requests, in order. */
function activations(requests: SentRequest[]): SentRequest[] {
  return requests.filter((request) =>
    String(request.options.url).startsWith('/sap/bc/adt/activation?'),
  );
}

before(() => {
  setSystemContext({ masterSystem: 'SID', responsible: 'SAPUSER01' });
});
after(() => resetSystemContextCache());

describe('activation pre-audit answered with the objects still inactive', () => {
  it('ActivateClass posts every listed reference with preauditRequested=false and answers the activation', async () => {
    const { connection, requests } = scripting((options) => {
      if (options.url.includes('preauditRequested=true')) {
        return { data: INACTIVE_TRANSPORTABLE };
      }
      if (options.url.includes('preauditRequested=false')) {
        return { data: '' };
      }
      return undefined;
    });
    const result = await handleActivateClass(contextOver(connection), {
      class_name: CLASS,
    });
    assert.equal(isError(result), false);
    const posts = activations(requests);
    assert.equal(posts.length, 2);
    assert.equal(
      posts[0]?.options.url,
      '/sap/bc/adt/activation?method=activate&preauditRequested=true',
    );
    const followUp = posts[1];
    assert.equal(
      followUp?.options.url,
      '/sap/bc/adt/activation?method=activate&preauditRequested=false',
    );
    assert.equal(followUp?.options.method, 'POST');
    const body = String(followUp?.options.data);
    assert.ok(body.includes(`adtcore:uri="${CLASS_URI}"`), body);
    assert.ok(body.includes('adtcore:type="CLAS/OCN/definitions"'), body);
    assert.ok(body.includes('adtcore:type="CLAS/OCN/implementations"'), body);
    assert.ok(body.includes('adtcore:type="CLAS/OM/public"'), body);
    assert.ok(
      body.includes(
        `adtcore:uri="${CLASS_URI}/source/main#type=CLAS%2FOM;name=GET_VALUE"`,
      ),
      body,
    );
    assert.ok(body.includes(`adtcore:parentUri="${CLASS_URI}"`), body);
    assert.ok(body.includes(`adtcore:name="${CLASS}      GET_VALUE"`), body);
    assert.ok(
      !body.includes('REQUEST_PLACEHOLDER'),
      'a transport reference is not an object to activate',
    );
    assert.equal(
      (followUp?.options.headers as Record<string, string> | undefined)?.[
        'Content-Type'
      ],
      'application/vnd.sap.adt.activation+xml',
    );
  });

  it('UpdateClass with activate:true follows the pre-audit answer and succeeds', async () => {
    const { connection, requests } = scripting((options) => {
      if (options.url.includes('_action=LOCK')) {
        return { data: LOCK_SUCCESS_XML };
      }
      if (options.url.includes('preauditRequested=true')) {
        return { data: INACTIVE_TRANSPORTABLE };
      }
      if (options.url.includes('preauditRequested=false')) {
        return { data: '' };
      }
      return undefined;
    });
    const result = await handleUpdateClass(contextOver(connection), {
      class_name: CLASS,
      source_code: 'CLASS zcl_ai_act_probe DEFINITION. ENDCLASS.',
      activate: true,
    });
    assert.equal(isError(result), false);
    const posts = activations(requests);
    assert.equal(posts.length, 2);
    assert.equal(
      posts[1]?.options.url,
      '/sap/bc/adt/activation?method=activate&preauditRequested=false',
    );
    assert.ok(
      String(posts[1]?.options.data).includes('adtcore:type="CLAS/OM/public"'),
    );
  });

  it('ActivateObjects follows the pre-audit answer for one class', async () => {
    const { connection, requests } = scripting((options) => {
      if (options.url.includes('preauditRequested=true')) {
        return { data: INACTIVE_TRANSPORTABLE };
      }
      if (options.url.includes('preauditRequested=false')) {
        return { data: '' };
      }
      return undefined;
    });
    const result = await handleActivateObjects(contextOver(connection), {
      objects: [{ name: CLASS, type: 'CLAS/OC' }],
    });
    assert.equal(isError(result), false);
    const posts = activations(requests);
    assert.equal(posts.length, 2);
    assert.equal(
      posts[1]?.options.url,
      '/sap/bc/adt/activation?method=activate&preauditRequested=false',
    );
    const body = String(posts[1]?.options.data);
    assert.ok(body.includes('CLAS/OCN/definitions'));
    assert.ok(body.includes('CLAS/OM/public'));
  });

  it('does not post references of objects the caller did not name', async () => {
    const { connection, requests } = scripting((options) => {
      if (options.url.includes('preauditRequested=true')) {
        return { data: INACTIVE_WITH_OTHER };
      }
      if (options.url.includes('preauditRequested=false')) {
        return { data: '' };
      }
      return undefined;
    });
    const result = await handleActivateClass(contextOver(connection), {
      class_name: CLASS,
    });
    assert.equal(isError(result), false);
    const posts = activations(requests);
    assert.equal(posts.length, 2);
    const body = String(posts[1]?.options.data);
    assert.ok(body.includes(`adtcore:uri="${CLASS_URI}"`));
    assert.ok(!body.includes(OTHER_CLASS_URI));
  });

  it('a refused follow-up activation is the tool error, with its messages', async () => {
    const { connection, requests } = scripting((options) => {
      if (options.url.includes('_action=LOCK')) {
        return { data: LOCK_SUCCESS_XML };
      }
      if (options.url.includes('preauditRequested=true')) {
        return { data: INACTIVE_TRANSPORTABLE };
      }
      if (options.url.includes('preauditRequested=false')) {
        return { data: SYNTAX_ERROR };
      }
      return undefined;
    });
    const result = await handleUpdateClass(contextOver(connection), {
      class_name: CLASS,
      source_code: 'CLASS zcl_ai_act_probe DEFINITION. ENDCLASS.',
      activate: true,
    });
    assert.equal(isError(result), true);
    const payload = payloadOf(result);
    assert.equal(payload.step, 'activate');
    assert.ok(
      typeof payload.message === 'string' &&
        payload.message.includes('Field "LV_UNDEFINED" is unknown.'),
      String(payload.message),
    );
    assert.equal(activations(requests).length, 2);
  });
});
