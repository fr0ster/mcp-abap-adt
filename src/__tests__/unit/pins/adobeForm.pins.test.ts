/**
 * GetAdobeForm (`SFPF/5F`), pinned on `recordingConnection` with real
 * adt-clients code, on premise (the cloud's type table does not list the
 * type): the source, the metadata, the layout and the schema, each read
 * naming its version. The layout and the schema are the source read at that
 * version, then the action (`download`, `downloadxsd`) carrying it. SAP's
 * answers are a minimal form document, metadata document and action result
 * of the shape the on-premise system answered (2026-12-25).
 */
import assert from 'node:assert/strict';
import type { McpResult } from '../../../lib/answer';
import { pinCases } from '../../helpers/pinCases';

const FORM_SOURCE =
  '{"formatVersion":"1","header":{"description":"pin","originalLanguage":"en"},"generalInformation":{"dataprovider":"ZPIN_SD"}}';
const SOURCE = { status: 200, data: FORM_SOURCE };
const METADATA = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><blue:blueSource xmlns:blue="http://www.sap.com/wbobj/blue" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="ZPIN" adtcore:type="SFPF/5F" adtcore:description="pin"/>',
};
const XDP =
  '<?xml version="1.0" encoding="UTF-8"?><xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"/>';
const XSD = '<xsd:schema xmlns:xsd="http://www.w3.org/2001/XMLSchema"/>';

/** The action's input: the form's source, base64, as its model instance. */
const MODEL_INPUT =
  '<?xml version="1.0" encoding="UTF-8"?><actions:actionInput xmlns:actions="http://www.sap.com/adt/actions" xmlns:genericui="http://www.sap.com/adt/genericui" xmlns:adtcore="http://www.sap.com/adt/core"><genericui:modelInstance><genericui:source><adtcore:content adtcore:type="application/json" adtcore:encoding="base64">eyJmb3JtYXRWZXJzaW9uIjoiMSIsImhlYWRlciI6eyJkZXNjcmlwdGlvbiI6InBpbiIsIm9yaWdpbmFsTGFuZ3VhZ2UiOiJlbiJ9LCJnZW5lcmFsSW5mb3JtYXRpb24iOnsiZGF0YXByb3ZpZGVyIjoiWlBJTl9TRCJ9fQ==</adtcore:content></genericui:source></genericui:modelInstance></actions:actionInput>';

const base64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');

/** An action's result carrying `file`, as the on-premise system answers one. */
const actionAnswer = (file: string) => ({
  status: 200,
  data:
    '<?xml version="1.0" encoding="utf-8"?><actions:actionResult status="OK" xmlns:actions="http://www.sap.com/adt/actions">' +
    '<genericui:uiInfo xmlns:genericui="http://www.sap.com/adt/genericui">' +
    `<genericui:content><adtcore:content adtcore:type="application/json" adtcore:encoding="base64" xmlns:adtcore="http://www.sap.com/adt/core">${base64(JSON.stringify({ file: base64(file) }))}</adtcore:content></genericui:content>` +
    '</genericui:uiInfo></actions:actionResult>',
});

/** The answer's text. */
const textOf = (answer: McpResult): string => answer.content[0]?.text ?? '';

/** The answer's JSON member `key`. */
const fieldOf = (answer: McpResult, key: string): unknown =>
  Reflect.get(JSON.parse(textOf(answer)), key);

pinCases([
  {
    tool: 'GetAdobeForm',
    variant: 'onprem',
    stand: 'recording',
    args: { adobe_form_name: 'ZPIN', part: 'source' },
    answers: [SOURCE],
    ran: (answer) =>
      assert.equal(fieldOf(answer, 'source'), FORM_SOURCE, textOf(answer)),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/source/main?version=active',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetAdobeForm',
    variant: 'onprem',
    stand: 'recording',
    args: { adobe_form_name: 'ZPIN', part: 'metadata' },
    answers: [METADATA],
    ran: (answer) =>
      assert.equal(fieldOf(answer, 'metadata'), METADATA.data, textOf(answer)),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin?version=active',
        headers: { Accept: 'application/vnd.sap.adt.blues.v1+xml' },
        body: undefined,
      },
    ],
  },
  {
    tool: 'GetAdobeForm',
    variant: 'onprem',
    stand: 'recording',
    args: { adobe_form_name: 'ZPIN', part: 'layout' },
    answers: [SOURCE, actionAnswer(XDP)],
    ran: (answer) =>
      assert.equal(fieldOf(answer, 'layout'), XDP, textOf(answer)),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/source/main?version=active',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/actions/download?objectUri=%2Fsap%2Fbc%2Fadt%2Fformobjects%2Fsfpf5f%2Fzpin&OBJECT_NAME=ZPIN&model_version=active',
        headers: {
          Accept:
            'application/vnd.sap.adt.serverdriven.actions.simple.result.v1+xml',
          'Content-Type':
            'application/vnd.sap.adt.serverdriven.actions.simple.input.v1+xml',
        },
        body: MODEL_INPUT,
      },
    ],
  },
  {
    tool: 'GetAdobeForm',
    variant: 'onprem',
    stand: 'recording',
    args: { adobe_form_name: 'ZPIN', part: 'schema' },
    answers: [SOURCE, actionAnswer(XSD)],
    ran: (answer) =>
      assert.equal(fieldOf(answer, 'schema'), XSD, textOf(answer)),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/source/main?version=active',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/actions/downloadxsd?objectUri=%2Fsap%2Fbc%2Fadt%2Fformobjects%2Fsfpf5f%2Fzpin&OBJECT_NAME=ZPIN&model_version=active',
        headers: {
          Accept:
            'application/vnd.sap.adt.serverdriven.actions.simple.result.v1+xml',
          'Content-Type':
            'application/vnd.sap.adt.serverdriven.actions.simple.input.v1+xml',
        },
        body: MODEL_INPUT,
      },
    ],
  },
]);

/**
 * Compact `HandlerGet` `ADOBE_FORM` (on premise): each part through
 * GetAdobeForm's read, the same requests as the core tool's.
 */
pinCases([
  {
    tool: 'HandlerGet',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'ADOBE_FORM',
      adobe_form_name: 'ZPIN',
      part: 'source',
    },
    answers: [SOURCE],
    ran: (answer) =>
      assert.equal(fieldOf(answer, 'source'), FORM_SOURCE, textOf(answer)),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/source/main?version=active',
        headers: {
          Accept: 'application/json',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerGet',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'ADOBE_FORM',
      adobe_form_name: 'ZPIN',
      part: 'metadata',
      version: 'inactive',
    },
    answers: [METADATA],
    ran: (answer) =>
      assert.equal(fieldOf(answer, 'metadata'), METADATA.data, textOf(answer)),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin?version=inactive',
        headers: {
          Accept: 'application/vnd.sap.adt.blues.v1+xml',
        },
        body: undefined,
      },
    ],
  },
  {
    tool: 'HandlerGet',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'ADOBE_FORM',
      adobe_form_name: 'ZPIN',
      part: 'layout',
    },
    answers: [SOURCE, actionAnswer(XDP)],
    ran: (answer) =>
      assert.equal(fieldOf(answer, 'layout'), XDP, textOf(answer)),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/source/main?version=active',
        headers: {
          Accept: 'application/json',
        },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/actions/download?objectUri=%2Fsap%2Fbc%2Fadt%2Fformobjects%2Fsfpf5f%2Fzpin&OBJECT_NAME=ZPIN&model_version=active',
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
    tool: 'HandlerGet',
    variant: 'onprem',
    stand: 'recording',
    args: {
      object_type: 'ADOBE_FORM',
      adobe_form_name: 'ZPIN',
      part: 'schema',
    },
    answers: [SOURCE, actionAnswer(XSD)],
    ran: (answer) =>
      assert.equal(fieldOf(answer, 'schema'), XSD, textOf(answer)),
    expected: [
      {
        method: 'GET',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/source/main?version=active',
        headers: {
          Accept: 'application/json',
        },
        body: undefined,
      },
      {
        method: 'POST',
        url: '/sap/bc/adt/formobjects/sfpf5f/zpin/actions/downloadxsd?objectUri=%2Fsap%2Fbc%2Fadt%2Fformobjects%2Fsfpf5f%2Fzpin&OBJECT_NAME=ZPIN&model_version=active',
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
]);
