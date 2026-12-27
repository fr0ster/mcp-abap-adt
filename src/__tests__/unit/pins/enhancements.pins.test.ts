/**
 * GetEnhancementImpl and GetEnhancementSpot (on each variant), pinned
 * through the server's dispatch (`pinServer`: the tool answers a JSON item,
 * which the server's registration serialises): the connection's logon and
 * its one read of the spot or the plugin's source, each answered by what it
 * is (`matched`). SAP's answers are a minimal BAdI spot document and a
 * minimal plugin source; the cloud's `403` to a plugin read, answered with
 * no search after it, is `enhancementReadTools.test.ts`'s.
 *
 * Compact HandlerRead's two named reads are pinned the same way, the same
 * requests; its bindings of each host on `recordingConnection`.
 */
import { after, before, describe } from 'node:test';
import {
  BADI_IMPLEMENTATION_XML,
  SOURCE_PLUGIN_XML,
} from '../../helpers/enhancementDocuments';
import {
  type MatchedRequest,
  PIN_STAND_HOST,
  pinCases,
} from '../../helpers/pinCases';

/** A BAdI enhancement spot, as SAP answers its read. */
const SPOT_ANSWER = {
  status: 200,
  headers: { 'content-type': 'application/xml' },
  text: '<?xml version="1.0" encoding="utf-8"?><enhs:enhancementSpot xmlns:enhs="http://www.sap.com/adt/enhancements/enhs" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="ZMCP_PIN_SPOT" adtcore:type="ENHS/XSB" adtcore:description="pin"/>',
};

/** A source code plugin's source, as SAP answers its read. */
const PLUGIN_SOURCE = {
  status: 200,
  headers: { 'content-type': 'text/plain' },
  text: 'ENHANCEMENT 1  ZMCP_PIN_PLUGIN.    "active version\nENDENHANCEMENT.',
};

/**
 * SAP's answers to compact HandlerRead's binding reads (the `recording`
 * stand): a host with one source code plugin, and an include of a function
 * group.
 */
const BINDINGS = {
  status: 200,
  data: '<enh:enhancements xmlns:enh="http://www.sap.com/adt/abapsource/enhancements" xmlns:adtcore="http://www.sap.com/adt/core"><enh:enhancementImplementations adtcore:name="ZMCP_PIN_PLUGIN" adtcore:type="ENHO/XHH"/></enh:enhancements>',
};
const INCLUDE_METADATA = {
  status: 200,
  data: '<include:abapInclude xmlns:include="http://www.sap.com/adt/programs/includes" xmlns:adtcore="http://www.sap.com/adt/core"><include:contextRef adtcore:uri="/sap/bc/adt/functions/groups/zmcp_pin" adtcore:type="FUGR/F" adtcore:name="ZMCP_PIN"/></include:abapInclude>',
};

/** The documents of a BAdI implementation and of a plugin, as SAP answers their reads. */
const BADI_DOCUMENT = {
  status: 200,
  headers: { 'content-type': 'application/xml' },
  text: BADI_IMPLEMENTATION_XML,
};
const PLUGIN_DOCUMENT = {
  status: 200,
  headers: { 'content-type': 'application/xml' },
  text: SOURCE_PLUGIN_XML,
};

/** The repository search that finds a BAdI implementation by its name. */
const BADI_FOUND = {
  status: 200,
  headers: { 'content-type': 'application/xml' },
  text: '<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:objectReference adtcore:uri="/sap/bc/adt/enhancements/enhoxhb/zdemo_badi_impl" adtcore:type="ENHO/XHB" adtcore:name="ZDEMO_BADI_IMPL"/></adtcore:objectReferences>',
};

/** The requests of a plugin read on premise, answered by what each is. */
const PLUGIN_MATCHED = [
  { method: 'GET', path: '/sap/bc/adt/core/discovery' },
  { method: 'GET', path: '/sap/bc/adt/core/http/systeminformation' },
  { method: 'GET', path: '/sap/bc/adt/discovery' },
  { method: 'GET', path: '/sap/public/bc/icf/logoff' },
  {
    method: 'GET',
    path: '/sap/bc/adt/enhancements/enhoxhh/zmcp_pin_plugin/source/main',
    answer: PLUGIN_SOURCE,
  },
];

/** The requests of a plugin read on the cloud, answered by what each is. */
const CLOUD_PLUGIN_MATCHED = [
  { method: 'GET', path: '/sap/bc/adt/core/http/sessions' },
  { method: 'GET', path: '/sap/bc/adt/core/discovery' },
  { method: 'GET', path: '/sap/bc/adt/core/http/systeminformation' },
  { method: 'GET', path: '/sap/bc/adt/discovery' },
  { method: 'GET', path: '/sap/public/bc/icf/logoff' },
  {
    method: 'GET',
    path: '/sap/bc/adt/enhancements/enhoxhh/zmcp_pin_plugin/source/main',
    answer: PLUGIN_SOURCE,
  },
];

/** The requests of a plugin's metadata read, beside the session's own. */
const PLUGIN_METADATA_MATCHED = [
  {
    method: 'GET',
    path: '/sap/bc/adt/enhancements/enhoxhh/zdemo_plugin',
    answer: PLUGIN_DOCUMENT,
  },
];

/** The requests of a BAdI implementation's metadata read by its name, beside the session's own. */
const BADI_METADATA_MATCHED = [
  {
    method: 'GET',
    path: '/sap/bc/adt/repository/informationsystem/search',
    answer: BADI_FOUND,
  },
  {
    method: 'GET',
    path: '/sap/bc/adt/enhancements/enhoxhb/zdemo_badi_impl',
    answer: BADI_DOCUMENT,
  },
];

/** The requests of a spot read, answered by what each is. */
const MATCHED = {
  onprem: [
    { method: 'GET', path: '/sap/bc/adt/core/discovery' },
    { method: 'GET', path: '/sap/bc/adt/core/http/systeminformation' },
    { method: 'GET', path: '/sap/bc/adt/discovery' },
    { method: 'GET', path: '/sap/public/bc/icf/logoff' },
    {
      method: 'GET',
      path: '/sap/bc/adt/enhancements/enhsxsb/zmcp_pin_spot',
      answer: SPOT_ANSWER,
    },
  ],
  cloud: [
    { method: 'GET', path: '/sap/bc/adt/core/http/sessions' },
    { method: 'GET', path: '/sap/bc/adt/core/discovery' },
    { method: 'GET', path: '/sap/bc/adt/core/http/systeminformation' },
    { method: 'GET', path: '/sap/bc/adt/discovery' },
    { method: 'GET', path: '/sap/public/bc/icf/logoff' },
    {
      method: 'GET',
      path: '/sap/bc/adt/enhancements/enhsxsb/zmcp_pin_spot',
      answer: SPOT_ANSWER,
    },
  ],
};

/**
 * The requests of a compact read: HandlerRead's call runs in a session of its
 * own, so that session's logon and logoff come beside the server's.
 */
function ownSession(matched: readonly MatchedRequest[]): MatchedRequest[] {
  const twice = [
    '/sap/bc/adt/core/http/sessions',
    '/sap/bc/adt/core/discovery',
    '/sap/public/bc/icf/logoff',
  ];
  return matched.map((each) =>
    twice.includes(each.path) ? { ...each, times: 2 } : each,
  );
}

/**
 * `SAP_SYSTEM_TYPE` stated as `variant` for the enclosing describe's
 * cases, and restored after them.
 */
function statedAs(variant: 'onprem' | 'cloud'): void {
  let previous: string | undefined;
  before(() => {
    previous = process.env.SAP_SYSTEM_TYPE;
    process.env.SAP_SYSTEM_TYPE = variant;
  });
  after(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });
}

describe('onprem', () => {
  statedAs('onprem');
  pinCases([
    {
      tool: 'GetEnhancementImpl',
      variant: 'onprem',
      stand: 'server',
      matched: [...PLUGIN_MATCHED.slice(0, -1), ...PLUGIN_METADATA_MATCHED],
      args: {
        enhancement_spot: 'enhoxhh',
        enhancement_name: 'ZDEMO_PLUGIN',
        part: 'metadata',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'bb577fe3-aa70-4082-aa41-7d63e69a64e5',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'bb577fe3-aa70-4082-aa41-7d63e69a64e5',
            'sap-adt-request-id': '71a47b9806244491a603e7f78cb7c6dd',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-request-id': '7f93d6874dd54c0ba55d01065fdb2425',
            'sap-adt-connection-id': 'bb577fe3-aa70-4082-aa41-7d63e69a64e5',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/enhancements/enhoxhh/zdemo_plugin?version=active',
          headers: {
            accept: 'application/vnd.sap.adt.enh.enhoxhh.v3+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'bb577fe3-aa70-4082-aa41-7d63e69a64e5',
            'sap-adt-request-id': '0ded5ffe63e34c42ae706f52300f27f2',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'server',
      settle: 'own-session',
      matched: ownSession([
        ...PLUGIN_MATCHED.slice(0, -1),
        ...BADI_METADATA_MATCHED,
      ]),
      args: {
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        part: 'metadata',
        object_name: 'ZDEMO_BADI_IMPL',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'b740a495-4788-4c4d-a713-3fa3831bfcae',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '39c646d6-dd8b-4ad1-aa09-fc52977865c9',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'b740a495-4788-4c4d-a713-3fa3831bfcae',
            'sap-adt-request-id': '1156841041c74fd4aac2a8668851380e',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-request-id': 'd2300633ff26450faebf3cea8cb68a6c',
            'sap-adt-connection-id': 'b740a495-4788-4c4d-a713-3fa3831bfcae',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/enhancements/enhoxhb/zdemo_badi_impl?version=active',
          headers: {
            accept: 'application/vnd.sap.adt.enh.enhoxhb.v4+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '39c646d6-dd8b-4ad1-aa09-fc52977865c9',
            'sap-adt-request-id': '1429807cf6b24332ad2c118e1ccd5499',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=ZDEMO_BADI_IMPL&objectType=ENHO',
          headers: {
            accept: 'application/xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '39c646d6-dd8b-4ad1-aa09-fc52977865c9',
            'sap-adt-request-id': '4f6a6b6ff97e4af7ad9625a6a39e3e72',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': '39c646d6-dd8b-4ad1-aa09-fc52977865c9',
            'sap-adt-request-id': '12cfdad00c994604a261fbbe02061d2d',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetEnhancementSpot',
      variant: 'onprem',
      stand: 'server',
      matched: MATCHED.onprem,
      args: { enhancement_spot: 'ZMCP_PIN_SPOT' },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'aae0cb02-018a-4026-a9ca-3bc9c758b509',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'aae0cb02-018a-4026-a9ca-3bc9c758b509',
            'sap-adt-request-id': 'c195096826964868a9bb42cd1c43d805',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-request-id': '533be76b27244216a0b25a5139919bf9',
            'sap-adt-connection-id': 'aae0cb02-018a-4026-a9ca-3bc9c758b509',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/enhancements/enhsxsb/zmcp_pin_spot?version=active',
          headers: {
            accept: 'application/vnd.sap.adt.enh.enhs.v2+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'aae0cb02-018a-4026-a9ca-3bc9c758b509',
            'sap-adt-request-id': 'f1a58351562a4492a97832c8643499c2',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetEnhancementImpl',
      variant: 'onprem',
      stand: 'server',
      matched: PLUGIN_MATCHED,
      args: {
        enhancement_spot: 'enhoxhh',
        enhancement_name: 'ZMCP_PIN_PLUGIN',
        part: 'source',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'd02606dc-526d-4791-ac3e-07b5c678eed5',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'd02606dc-526d-4791-ac3e-07b5c678eed5',
            'sap-adt-request-id': '7dad6c0562be42e5a3a67a85fdb04c5e',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-request-id': '5f57604979034d34aedd0e23c811a044',
            'sap-adt-connection-id': 'd02606dc-526d-4791-ac3e-07b5c678eed5',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/enhancements/enhoxhh/zmcp_pin_plugin/source/main?version=active',
          headers: {
            accept: 'text/plain',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'd02606dc-526d-4791-ac3e-07b5c678eed5',
            'sap-adt-request-id': '87822593453f4d91a6df0e9cdcee7758',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'PROGRAM',
        part: 'enhancements',
        object_name: 'ZMCP_PIN_REPORT',
      },
      answers: [BINDINGS],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zmcp_pin_report/source/main/enhancements/elements',
          headers: { Accept: 'application/vnd.sap.adt.enhancements.v3+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'INCLUDE',
        part: 'enhancements',
        object_name: 'LZMCP_PINTOP',
      },
      answers: [INCLUDE_METADATA, BINDINGS],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/lzmcp_pintop?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.programs.includes.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/lzmcp_pintop/source/main/enhancements/elements?context=%2Fsap%2Fbc%2Fadt%2Fprograms%2Fprograms%2Fsaplzmcp_pin',
          headers: { Accept: 'application/vnd.sap.adt.enhancements.v3+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'CLASS',
        part: 'enhancements',
        object_name: 'ZCL_MCP_PIN',
      },
      answers: [BINDINGS],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_mcp_pin/source/main/enhancements/elements',
          headers: { Accept: 'application/vnd.sap.adt.enhancements.v3+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'FUNCTION_GROUP',
        part: 'enhancements',
        object_name: 'ZMCP_PIN',
      },
      answers: [BINDINGS],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zmcp_pin/source/main/enhancements/elements',
          headers: { Accept: 'application/vnd.sap.adt.enhancements.v3+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'server',
      settle: 'own-session',
      matched: ownSession(PLUGIN_MATCHED),
      args: {
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        part: 'source',
        object_name: 'ZMCP_PIN_PLUGIN',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '39e811ca-d936-468a-a1d3-ea24cbeeee67',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'b6f4a2ce-9d90-4303-a99a-3f1221c75d5d',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '39e811ca-d936-468a-a1d3-ea24cbeeee67',
            'sap-adt-request-id': 'ce6d3afe8e6f4715aa23131d17e99552',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-request-id': 'fe3d550373924e13a109f2a6261f09e5',
            'sap-adt-connection-id': '39e811ca-d936-468a-a1d3-ea24cbeeee67',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/enhancements/enhoxhh/zmcp_pin_plugin/source/main?version=active',
          headers: {
            accept: 'text/plain',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'b6f4a2ce-9d90-4303-a99a-3f1221c75d5d',
            'sap-adt-request-id': '56c4a169d46c432da234fdb0f2a42576',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': 'b6f4a2ce-9d90-4303-a99a-3f1221c75d5d',
            'sap-adt-request-id': '31f8d1475f104f9aa2ba4cacb0c37816',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'server',
      settle: 'own-session',
      matched: ownSession(MATCHED.onprem),
      args: {
        object_type: 'ENHANCEMENT_SPOT',
        part: 'metadata',
        object_name: 'ZMCP_PIN_SPOT',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'c5731793-0ad3-48bb-a599-aaa052954a9e',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '65a3fb44-15f9-4f4d-a0a7-fa053e0b2b7e',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': 'c5731793-0ad3-48bb-a599-aaa052954a9e',
            'sap-adt-request-id': '0dcf1133e8c14291aee485415322752e',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-request-id': 'd73b49689f034ddca99010884c0892a2',
            'sap-adt-connection-id': 'c5731793-0ad3-48bb-a599-aaa052954a9e',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/enhancements/enhsxsb/zmcp_pin_spot?version=active',
          headers: {
            accept: 'application/vnd.sap.adt.enh.enhs.v2+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '65a3fb44-15f9-4f4d-a0a7-fa053e0b2b7e',
            'sap-adt-request-id': '2bfe7336833d4d04a65b7c7bc5694c05',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': '65a3fb44-15f9-4f4d-a0a7-fa053e0b2b7e',
            'sap-adt-request-id': '747566d2a4334056aff2d4d4f072b3be',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
  ]);
});

describe('cloud', () => {
  statedAs('cloud');
  pinCases([
    {
      tool: 'GetEnhancementImpl',
      variant: 'cloud',
      stand: 'server',
      matched: [
        ...CLOUD_PLUGIN_MATCHED.slice(0, -1),
        ...PLUGIN_METADATA_MATCHED,
      ],
      args: {
        enhancement_spot: 'enhoxhh',
        enhancement_name: 'ZDEMO_PLUGIN',
        part: 'metadata',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '9b9da744-f97f-4cab-ab48-372f57a13443',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '9b9da744-f97f-4cab-ab48-372f57a13443',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '9b9da744-f97f-4cab-ab48-372f57a13443',
            'sap-adt-request-id': '4b37c352fc1347c1ae01eceecbde2092',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-request-id': '4675f8c0a3044070a3e38224fc336ef3',
            'sap-adt-connection-id': '9b9da744-f97f-4cab-ab48-372f57a13443',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/enhancements/enhoxhh/zdemo_plugin?version=active',
          headers: {
            accept: 'application/vnd.sap.adt.enh.enhoxhh.v3+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '9b9da744-f97f-4cab-ab48-372f57a13443',
            'sap-adt-request-id': '500690f8d5694cc4ab07bafd2c57fa9f',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'server',
      settle: 'own-session',
      matched: ownSession([
        ...CLOUD_PLUGIN_MATCHED.slice(0, -1),
        ...BADI_METADATA_MATCHED,
      ]),
      args: {
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        part: 'metadata',
        object_name: 'ZDEMO_BADI_IMPL',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '7dfc5133-d22b-4d3f-af79-8ca862105500',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '687dab42-b20a-448d-ad07-8ea3b355eb57',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '7dfc5133-d22b-4d3f-af79-8ca862105500',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '687dab42-b20a-448d-ad07-8ea3b355eb57',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '7dfc5133-d22b-4d3f-af79-8ca862105500',
            'sap-adt-request-id': '98ebde4f81bc44cea62b203627c3eef5',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-request-id': 'de32f4603b334fa9ab9406dec15fa699',
            'sap-adt-connection-id': '7dfc5133-d22b-4d3f-af79-8ca862105500',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/enhancements/enhoxhb/zdemo_badi_impl?version=active',
          headers: {
            accept: 'application/vnd.sap.adt.enh.enhoxhb.v4+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '687dab42-b20a-448d-ad07-8ea3b355eb57',
            'sap-adt-request-id': '65eebaf3e9264c66a08d56d06e6350e0',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=ZDEMO_BADI_IMPL&objectType=ENHO',
          headers: {
            accept: 'application/xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '687dab42-b20a-448d-ad07-8ea3b355eb57',
            'sap-adt-request-id': '7a6315d594a44130a6648ff03e35a8f4',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': '687dab42-b20a-448d-ad07-8ea3b355eb57',
            'sap-adt-request-id': '4116a60b710447eaa1e23259225b089d',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetEnhancementSpot',
      variant: 'cloud',
      stand: 'server',
      matched: MATCHED.cloud,
      args: { enhancement_spot: 'ZMCP_PIN_SPOT' },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '9ef42dd7-ed12-474f-add2-e8219d370c93',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '9ef42dd7-ed12-474f-add2-e8219d370c93',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '9ef42dd7-ed12-474f-add2-e8219d370c93',
            'sap-adt-request-id': '1c4bb6b18dcd4808a5f4b76fe7b30b5e',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-request-id': '6a770aa1b3eb449ea8c336ebe15f2ddb',
            'sap-adt-connection-id': '9ef42dd7-ed12-474f-add2-e8219d370c93',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/enhancements/enhsxsb/zmcp_pin_spot?version=active',
          headers: {
            accept: 'application/vnd.sap.adt.enh.enhs.v2+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '9ef42dd7-ed12-474f-add2-e8219d370c93',
            'sap-adt-request-id': 'c32d6dea04c34718aeea4462d36aa471',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetEnhancementImpl',
      variant: 'cloud',
      stand: 'server',
      matched: CLOUD_PLUGIN_MATCHED,
      args: {
        enhancement_spot: 'enhoxhh',
        enhancement_name: 'ZMCP_PIN_PLUGIN',
        part: 'source',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '90293df5-11a6-495e-aa44-5188fe170b35',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '90293df5-11a6-495e-aa44-5188fe170b35',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '90293df5-11a6-495e-aa44-5188fe170b35',
            'sap-adt-request-id': '1b2ddd180da54ddea64ae037cea760f9',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-request-id': '676d2ace19924f8fa9ba0f07714f4278',
            'sap-adt-connection-id': '90293df5-11a6-495e-aa44-5188fe170b35',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/enhancements/enhoxhh/zmcp_pin_plugin/source/main?version=active',
          headers: {
            accept: 'text/plain',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '90293df5-11a6-495e-aa44-5188fe170b35',
            'sap-adt-request-id': 'dec571c228bf4542ab1a8d3e5f799285',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'PROGRAM',
        part: 'enhancements',
        object_name: 'ZMCP_PIN_REPORT',
      },
      answers: [BINDINGS],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zmcp_pin_report/source/main/enhancements/elements',
          headers: { Accept: 'application/vnd.sap.adt.enhancements.v3+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'INCLUDE',
        part: 'enhancements',
        object_name: 'LZMCP_PINTOP',
      },
      answers: [INCLUDE_METADATA, BINDINGS],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/lzmcp_pintop?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.programs.includes.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/lzmcp_pintop/source/main/enhancements/elements?context=%2Fsap%2Fbc%2Fadt%2Fprograms%2Fprograms%2Fsaplzmcp_pin',
          headers: { Accept: 'application/vnd.sap.adt.enhancements.v3+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'CLASS',
        part: 'enhancements',
        object_name: 'ZCL_MCP_PIN',
      },
      answers: [BINDINGS],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_mcp_pin/source/main/enhancements/elements',
          headers: { Accept: 'application/vnd.sap.adt.enhancements.v3+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'FUNCTION_GROUP',
        part: 'enhancements',
        object_name: 'ZMCP_PIN',
      },
      answers: [BINDINGS],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zmcp_pin/source/main/enhancements/elements',
          headers: { Accept: 'application/vnd.sap.adt.enhancements.v3+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'server',
      settle: 'own-session',
      matched: ownSession(CLOUD_PLUGIN_MATCHED),
      args: {
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        part: 'source',
        object_name: 'ZMCP_PIN_PLUGIN',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'ce411f3a-7389-4abb-a3cd-5ef44af0e63d',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '7d1f843e-2bcf-4b8a-a496-f0bc1fca63df',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'ce411f3a-7389-4abb-a3cd-5ef44af0e63d',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '7d1f843e-2bcf-4b8a-a496-f0bc1fca63df',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': 'ce411f3a-7389-4abb-a3cd-5ef44af0e63d',
            'sap-adt-request-id': '326cd88732264718a4a6372a55d4e98e',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-request-id': '0a1f3d778b954bb7a76f400a92c6c92e',
            'sap-adt-connection-id': 'ce411f3a-7389-4abb-a3cd-5ef44af0e63d',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/enhancements/enhoxhh/zmcp_pin_plugin/source/main?version=active',
          headers: {
            accept: 'text/plain',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '7d1f843e-2bcf-4b8a-a496-f0bc1fca63df',
            'sap-adt-request-id': 'ce7acc62705a401ea88270c55e60b682',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': '7d1f843e-2bcf-4b8a-a496-f0bc1fca63df',
            'sap-adt-request-id': 'eae70617e6f54d88a2cd677f8b8422fb',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'server',
      settle: 'own-session',
      matched: ownSession(MATCHED.cloud),
      args: {
        object_type: 'ENHANCEMENT_SPOT',
        part: 'metadata',
        object_name: 'ZMCP_PIN_SPOT',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'f58987b9-0624-4f38-af4b-6bbd2215f9a4',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '49fde05c-c5e1-47a7-aa15-d822de46aa89',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'f58987b9-0624-4f38-af4b-6bbd2215f9a4',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '49fde05c-c5e1-47a7-aa15-d822de46aa89',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': 'f58987b9-0624-4f38-af4b-6bbd2215f9a4',
            'sap-adt-request-id': '7b6021e9bf334a64ae1db1845f455920',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-request-id': 'b2456063bda2423faeb76d6e14c80285',
            'sap-adt-connection-id': 'f58987b9-0624-4f38-af4b-6bbd2215f9a4',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/enhancements/enhsxsb/zmcp_pin_spot?version=active',
          headers: {
            accept: 'application/vnd.sap.adt.enh.enhs.v2+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '49fde05c-c5e1-47a7-aa15-d822de46aa89',
            'sap-adt-request-id': 'a4d9e001815a4c09a86b4ae9deaaa670',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': '49fde05c-c5e1-47a7-aa15-d822de46aa89',
            'sap-adt-request-id': '836a025ec0744a1eae284856f291c3c8',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
  ]);
});
