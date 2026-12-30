/**
 * The Adobe form writes (`SFPF/5F`), pinned on `recordingConnection` with
 * real adt-clients code, on premise (the cloud's type table does not list
 * the type): CreateAdobeForm alone, UpdateAdobeForm with a layout on a form
 * with an inactive version (no metadata write: the window is open), the
 * upload read back; DeleteAdobeForm under its lock; ActivateAdobeForm. SAP's
 * answers are of the shape the on-premise system answered (2026-12-25).
 */
import assert from 'node:assert/strict';
import type { McpResult } from '../../../lib/answer';
import { newFormHit } from '../../helpers/adobeFormSearch';
import { pinCases } from '../../helpers/pinCases';

const FORM_SOURCE =
  '{"formatVersion":"1","header":{"description":"pin","originalLanguage":"en"},"generalInformation":{"dataprovider":"ZPIN_SD"}}';
const XDP =
  '<?xml version="1.0" encoding="UTF-8"?><xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"/>';
const INACTIVE_METADATA =
  '<?xml version="1.0" encoding="utf-8"?><blue:blueSource xmlns:blue="http://www.sap.com/wbobj/blue" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="ZPIN" adtcore:type="SFPF/5F" adtcore:version="inactive" adtcore:description="pin"/>';

const base64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');

/** A download's result carrying `file`, as the on-premise system answers one. */
const downloaded = (file: string) => ({
  status: 200,
  data:
    '<?xml version="1.0" encoding="utf-8"?><actions:actionResult status="OK" xmlns:actions="http://www.sap.com/adt/actions">' +
    '<genericui:uiInfo xmlns:genericui="http://www.sap.com/adt/genericui">' +
    `<genericui:content><adtcore:content adtcore:type="application/json" adtcore:encoding="base64" xmlns:adtcore="http://www.sap.com/adt/core">${base64(JSON.stringify({ file: base64(file) }))}</adtcore:content></genericui:content>` +
    '</genericui:uiInfo></actions:actionResult>',
});

/** The upload's result, as measured. */
const UPLOADED = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><actions:actionResult status="OK" xmlns:actions="http://www.sap.com/adt/actions"><actions:message><actions:shortText>The file is uploaded successfully</actions:shortText></actions:message></actions:actionResult>',
};

/** The answer to the search that tells the form's kind, asked before every update: a form ADT writes. */
const NEW_FORM = { status: 200, data: newFormHit('ZPIN') };

/** The answer's text. */
const textOf = (answer: McpResult): string => answer.content[0]?.text ?? '';

pinCases([
  {
    tool: 'CreateAdobeForm',
    variant: 'onprem',
    stand: 'recording',
    args: {
      adobe_form_name: 'ZPIN',
      package_name: '$TMP',
      description: 'pin',
      abap_language_version: 'cloudDevelopment',
    },
    ran: (answer) => assert.equal(answer.isError, false, textOf(answer)),
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f',
        headers: {
          Accept: 'application/vnd.sap.adt.blues.v1+xml',
          'Content-Type': 'application/vnd.sap.adt.blues.v1+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><blue:blueSource xmlns:blue="http://www.sap.com/wbobj/blue" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:description="pin" adtcore:abapLanguageVersion="cloudDevelopment" adtcore:name="ZPIN" adtcore:type="SFPF/5F">\n  <adtcore:packageRef adtcore:name="$TMP"/>\n</blue:blueSource>',
      },
    ],
  },
  {
    tool: 'UpdateAdobeForm',
    variant: 'onprem',
    stand: 'recording',
    args: { adobe_form_name: 'ZPIN', layout: XDP },
    answers: [
      NEW_FORM,
      undefined,
      { status: 200, data: INACTIVE_METADATA },
      { status: 200, data: FORM_SOURCE },
      UPLOADED,
      downloaded(XDP),
    ],
    ran: (answer) => assert.equal(answer.isError, false, textOf(answer)),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=ZPIN&objectType=SFPF',
        headers: { Accept: 'application/xml' },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin?_action=LOCK&accessMode=MODIFY',
        headers: {
          Accept:
            'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin?version=inactive',
        headers: {
          Accept: 'application/vnd.sap.adt.blues.v1+xml',
        },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/source/main?version=inactive',
        headers: {
          Accept: 'application/json',
        },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/actions/upload?objectUri=%2Fsap%2Fbc%2Fadt%2Fformobjects%2Fsfpf5f%2Fzpin&OBJECT_NAME=ZPIN&model_version=inactive',
        headers: {
          Accept:
            'application/vnd.sap.adt.serverdriven.actions.simple.result.v1+xml',
          'Content-Type':
            'application/vnd.sap.adt.serverdriven.actions.simple.input.v1+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><actions:actionInput xmlns:actions="http://www.sap.com/adt/actions" xmlns:genericui="http://www.sap.com/adt/genericui" xmlns:adtcore="http://www.sap.com/adt/core"><actions:parameter><adtcore:content adtcore:type="application/vnd.sap.adt.serverdriven.actions.parameters.content.v1+json" adtcore:encoding="base64">eyJmaWxlIjoiUEQ5NGJXd2dkbVZ5YzJsdmJqMGlNUzR3SWlCbGJtTnZaR2x1WnowaVZWUkdMVGdpUHo0OGVHUndPbmhrY0NCNGJXeHVjenA0WkhBOUltaDBkSEE2THk5dWN5NWhaRzlpWlM1amIyMHZlR1J3THlJdlBnPT0ifQ==</adtcore:content></actions:parameter><genericui:modelInstance><genericui:source><adtcore:content adtcore:type="application/json" adtcore:encoding="base64">eyJmb3JtYXRWZXJzaW9uIjoiMSIsImhlYWRlciI6eyJkZXNjcmlwdGlvbiI6InBpbiIsIm9yaWdpbmFsTGFuZ3VhZ2UiOiJlbiJ9LCJnZW5lcmFsSW5mb3JtYXRpb24iOnsiZGF0YXByb3ZpZGVyIjoiWlBJTl9TRCJ9fQ==</adtcore:content></genericui:source></genericui:modelInstance></actions:actionInput>',
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/actions/download?objectUri=%2Fsap%2Fbc%2Fadt%2Fformobjects%2Fsfpf5f%2Fzpin&OBJECT_NAME=ZPIN&model_version=inactive',
        headers: {
          Accept:
            'application/vnd.sap.adt.serverdriven.actions.simple.result.v1+xml',
          'Content-Type':
            'application/vnd.sap.adt.serverdriven.actions.simple.input.v1+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><actions:actionInput xmlns:actions="http://www.sap.com/adt/actions" xmlns:genericui="http://www.sap.com/adt/genericui" xmlns:adtcore="http://www.sap.com/adt/core"><genericui:modelInstance><genericui:source><adtcore:content adtcore:type="application/json" adtcore:encoding="base64">eyJmb3JtYXRWZXJzaW9uIjoiMSIsImhlYWRlciI6eyJkZXNjcmlwdGlvbiI6InBpbiIsIm9yaWdpbmFsTGFuZ3VhZ2UiOiJlbiJ9LCJnZW5lcmFsSW5mb3JtYXRpb24iOnsiZGF0YXByb3ZpZGVyIjoiWlBJTl9TRCJ9fQ==</adtcore:content></genericui:source></genericui:modelInstance></actions:actionInput>',
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {},
        body: undefined,
      },
    ],
  },
  {
    tool: 'DeleteAdobeForm',
    variant: 'onprem',
    stand: 'recording',
    args: { adobe_form_name: 'ZPIN' },
    ran: (answer) => assert.equal(answer.isError, false, textOf(answer)),
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin?_action=LOCK&accessMode=MODIFY',
        headers: {
          Accept:
            'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
        },
        body: undefined,
      },
      {
        method: 'DELETE',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'application/xml',
          'Content-Type': 'application/xml',
        },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {},
        body: undefined,
      },
    ],
  },
  {
    tool: 'ActivateAdobeForm',
    variant: 'onprem',
    stand: 'recording',
    args: { adobe_form_name: 'ZPIN' },
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/activation?method=activate&preauditRequested=true',
        headers: {
          Accept: 'application/xml',
          'Content-Type':
            'application/vnd.sap.adt.core.objectreferences.v1+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?>\n<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">\n  <adtcore:objectReference adtcore:uri="/sap/bc/adt/formobjects/sfpf5f/zpin" adtcore:name="ZPIN"/>\n</adtcore:objectReferences>',
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/activation/inactiveobjects',
        headers: {
          Accept:
            'application/vnd.sap.adt.inactivectsobjects.v1+xml, application/xml;q=0.8',
        },
        body: undefined,
      },
    ],
  },
]);

/** The form's source with its ETag, as the inactive read answers it. */
const SOURCE_WITH_ETAG = {
  status: 200,
  data: FORM_SOURCE,
  headers: { etag: 'PIN_ETAG' },
};

/** The source naming the data provider written, as the read-back answers it. */
const SOURCE_NAMING_NEW = {
  status: 200,
  data: '{"formatVersion":"1","header":{"description":"pin","originalLanguage":"en"},"generalInformation":{"dataprovider":"ZPIN_SD2"}}',
};

/** A compact activation run's start, its status and its results. */
const runAnswers = () => [
  { status: 202, headers: { location: '/sap/bc/adt/activation/runs/RUN0001' } },
  {
    status: 200,
    data: '<?xml version="1.0" encoding="utf-8"?><runs:run xmlns:runs="http://www.sap.com/adt/activation/runs" runs:status="finished"/>',
  },
  {
    status: 200,
    data: '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties checkExecuted="true" activationExecuted="true" generationExecuted="true"/></chkl:messages>',
  },
];

/** A free name with a description: `CHECK_RESULT` `X`, as measured (2026-12-25). */
const FREE_NAME = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><asx:abap version="1.0" xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA><CHECK_RESULT>X</CHECK_RESULT></DATA></asx:values></asx:abap>',
};

const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';

/**
 * The compact type `ADOBE_FORM` (on premise): HandlerCreate's create
 * request alone, HandlerLock's lock, HandlerUpdate's one part under the
 * caller's lock (no lock or unlock of its own), HandlerDelete under the
 * caller's lock, HandlerActivate's run and HandlerValidate's check.
 */
pinCases([
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'create',
      object_type: 'ADOBE_FORM',
      object_name: 'ZPIN',
      package_name: '$TMP',
      description: 'pin',
    },
    ran: (answer) => assert.equal(answer.isError, false, textOf(answer)),
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f',
        headers: {
          Accept: 'application/vnd.sap.adt.blues.v1+xml',
          'Content-Type': 'application/vnd.sap.adt.blues.v1+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><blue:blueSource xmlns:blue="http://www.sap.com/wbobj/blue" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:description="pin" adtcore:name="ZPIN" adtcore:type="SFPF/5F">\n  <adtcore:packageRef adtcore:name="$TMP"/>\n</blue:blueSource>',
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: { action: 'lock', object_type: 'ADOBE_FORM', object_name: 'ZPIN' },
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin?_action=LOCK&accessMode=MODIFY',
        headers: {
          Accept:
            'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result;q=0.8, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2;q=0.9',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'update',
      object_type: 'ADOBE_FORM',
      object_name: 'ZPIN',
      part: 'metadata',
      source_code: INACTIVE_METADATA,
      lock_handle: HANDLE,
    },
    ran: (answer) => assert.equal(answer.isError, false, textOf(answer)),
    answers: [NEW_FORM],
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=ZPIN&objectType=SFPF',
        headers: { Accept: 'application/xml' },
        body: undefined,
      },
      {
        method: 'PUT',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'application/vnd.sap.adt.blues.v1+xml',
          'Content-Type': 'application/vnd.sap.adt.blues.v1+xml',
        },
        body: '<?xml version="1.0" encoding="utf-8"?><blue:blueSource xmlns:blue="http://www.sap.com/wbobj/blue" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="ZPIN" adtcore:type="SFPF/5F" adtcore:version="inactive" adtcore:description="pin"/>',
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'update',
      object_type: 'ADOBE_FORM',
      object_name: 'ZPIN',
      part: 'layout',
      layout: XDP,
      lock_handle: HANDLE,
    },
    answers: [
      NEW_FORM,
      { status: 200, data: FORM_SOURCE },
      UPLOADED,
      downloaded(XDP),
    ],
    ran: (answer) => assert.equal(answer.isError, false, textOf(answer)),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=ZPIN&objectType=SFPF',
        headers: { Accept: 'application/xml' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/source/main?version=inactive',
        headers: {
          Accept: 'application/json',
        },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/actions/upload?objectUri=%2Fsap%2Fbc%2Fadt%2Fformobjects%2Fsfpf5f%2Fzpin&OBJECT_NAME=ZPIN&model_version=inactive',
        headers: {
          Accept:
            'application/vnd.sap.adt.serverdriven.actions.simple.result.v1+xml',
          'Content-Type':
            'application/vnd.sap.adt.serverdriven.actions.simple.input.v1+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><actions:actionInput xmlns:actions="http://www.sap.com/adt/actions" xmlns:genericui="http://www.sap.com/adt/genericui" xmlns:adtcore="http://www.sap.com/adt/core"><actions:parameter><adtcore:content adtcore:type="application/vnd.sap.adt.serverdriven.actions.parameters.content.v1+json" adtcore:encoding="base64">eyJmaWxlIjoiUEQ5NGJXd2dkbVZ5YzJsdmJqMGlNUzR3SWlCbGJtTnZaR2x1WnowaVZWUkdMVGdpUHo0OGVHUndPbmhrY0NCNGJXeHVjenA0WkhBOUltaDBkSEE2THk5dWN5NWhaRzlpWlM1amIyMHZlR1J3THlJdlBnPT0ifQ==</adtcore:content></actions:parameter><genericui:modelInstance><genericui:source><adtcore:content adtcore:type="application/json" adtcore:encoding="base64">eyJmb3JtYXRWZXJzaW9uIjoiMSIsImhlYWRlciI6eyJkZXNjcmlwdGlvbiI6InBpbiIsIm9yaWdpbmFsTGFuZ3VhZ2UiOiJlbiJ9LCJnZW5lcmFsSW5mb3JtYXRpb24iOnsiZGF0YXByb3ZpZGVyIjoiWlBJTl9TRCJ9fQ==</adtcore:content></genericui:source></genericui:modelInstance></actions:actionInput>',
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/actions/download?objectUri=%2Fsap%2Fbc%2Fadt%2Fformobjects%2Fsfpf5f%2Fzpin&OBJECT_NAME=ZPIN&model_version=inactive',
        headers: {
          Accept:
            'application/vnd.sap.adt.serverdriven.actions.simple.result.v1+xml',
          'Content-Type':
            'application/vnd.sap.adt.serverdriven.actions.simple.input.v1+xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><actions:actionInput xmlns:actions="http://www.sap.com/adt/actions" xmlns:genericui="http://www.sap.com/adt/genericui" xmlns:adtcore="http://www.sap.com/adt/core"><genericui:modelInstance><genericui:source><adtcore:content adtcore:type="application/json" adtcore:encoding="base64">eyJmb3JtYXRWZXJzaW9uIjoiMSIsImhlYWRlciI6eyJkZXNjcmlwdGlvbiI6InBpbiIsIm9yaWdpbmFsTGFuZ3VhZ2UiOiJlbiJ9LCJnZW5lcmFsSW5mb3JtYXRpb24iOnsiZGF0YXByb3ZpZGVyIjoiWlBJTl9TRCJ9fQ==</adtcore:content></genericui:source></genericui:modelInstance></actions:actionInput>',
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'update',
      object_type: 'ADOBE_FORM',
      object_name: 'ZPIN',
      part: 'source',
      data_provider: 'zpin_sd2',
      lock_handle: HANDLE,
    },
    answers: [NEW_FORM, SOURCE_WITH_ETAG, undefined, SOURCE_NAMING_NEW],
    ran: (answer) => assert.equal(answer.isError, false, textOf(answer)),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=ZPIN&objectType=SFPF',
        headers: { Accept: 'application/xml' },
        body: undefined,
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/source/main?version=inactive',
        headers: {
          Accept: 'application/json',
        },
        body: undefined,
      },
      {
        method: 'PUT',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'If-Match': 'PIN_ETAG',
        },
        body: '{"formatVersion":"1","header":{"description":"pin","originalLanguage":"en"},"generalInformation":{"dataprovider":"ZPIN_SD2"}}',
      },
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/source/main?version=inactive',
        headers: {
          Accept: 'application/json',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'delete',
      object_type: 'ADOBE_FORM',
      object_name: 'ZPIN',
      lock_handle: HANDLE,
    },
    ran: (answer) => assert.equal(answer.isError, false, textOf(answer)),
    expected: [
      {
        method: 'DELETE',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {
          Accept: 'application/xml',
          'Content-Type': 'application/xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'activate',
      object_type: 'ADOBE_FORM',
      object_name: 'ZPIN',
    },
    answers: runAnswers(),
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/activation/runs?method=activate&preauditRequested=true',
        headers: {
          Accept: 'application/xml',
          'Content-Type': 'application/xml',
        },
        body: '<?xml version="1.0" encoding="UTF-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">\n  <adtcore:objectReference adtcore:uri="/sap/bc/adt/formobjects/sfpf5f/zpin" adtcore:type="SFPF/5F" adtcore:name="ZPIN"/>\n</adtcore:objectReferences>',
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'validate',
      object_type: 'ADOBE_FORM',
      object_name: 'ZPIN',
      package_name: '$TMP',
      description: 'pin',
    },
    answers: [FREE_NAME],
    ran: (answer) =>
      assert.equal(
        Reflect.get(JSON.parse(textOf(answer)), 'admissible'),
        true,
        textOf(answer),
      ),
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/validation?objname=ZPIN&packagename=%24TMP&description=pin',
        headers: {
          Accept: 'application/vnd.sap.as+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerWrite',
    variant: 'onprem',
    stand: 'recording',
    args: {
      action: 'unlock',
      object_type: 'ADOBE_FORM',
      object_name: 'ZPIN',
      lock_handle: 'B92E65858E83454C783181344F429D4BFD8E395D',
    },
    answers: [{ status: 200 }],
    expected: [
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D',
        headers: {},
        body: undefined,
      },
    ],
  },
]);
