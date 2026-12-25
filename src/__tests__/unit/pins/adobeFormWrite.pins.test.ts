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
      undefined,
      { status: 200, data: INACTIVE_METADATA },
      { status: 200, data: FORM_SOURCE },
      UPLOADED,
      downloaded(XDP),
    ],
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
    ],
  },
]);
