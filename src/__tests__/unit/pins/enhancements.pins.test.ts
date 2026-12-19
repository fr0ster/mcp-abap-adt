/**
 * GetEnhancementImpl and GetEnhancementSpot (on each variant), pinned
 * through the server's dispatch (`pinServer`: the tool answers a JSON item,
 * which the server's registration serialises): the connection's logon and
 * its one read of the spot or the plugin's source, each answered by what it
 * is (`matched`). SAP's answers are a minimal BAdI spot document and a
 * minimal plugin source; the cloud's `403` to a plugin read, answered with
 * no search after it, is `enhancementReadTools.test.ts`'s.
 *
 * Compact HandlerGet's two named reads are pinned the same way, the same
 * requests; its bindings of each host on `recordingConnection`.
 */
import { after, before, describe } from 'node:test';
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
 * SAP's answers to compact HandlerGet's binding reads (the `recording`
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

/** The requests of a plugin read on premise, answered by what each is. */
const PLUGIN_MATCHED = [
  { method: 'GET', path: '/sap/bc/adt/core/discovery' },
  { method: 'GET', path: '/sap/bc/adt/core/http/systeminformation' },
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
  { method: 'GET', path: '/sap/public/bc/icf/logoff' },
  {
    method: 'GET',
    path: '/sap/bc/adt/enhancements/enhoxhh/zmcp_pin_plugin/source/main',
    answer: PLUGIN_SOURCE,
  },
];

/** The requests of a spot read, answered by what each is. */
const MATCHED = {
  onprem: [
    { method: 'GET', path: '/sap/bc/adt/core/discovery' },
    { method: 'GET', path: '/sap/bc/adt/core/http/systeminformation' },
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
    { method: 'GET', path: '/sap/public/bc/icf/logoff' },
    {
      method: 'GET',
      path: '/sap/bc/adt/enhancements/enhsxsb/zmcp_pin_spot',
      answer: SPOT_ANSWER,
    },
  ],
};

/**
 * The requests of a compact read: HandlerGet's call runs in a session of its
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
            'user-agent': 'axios/1.20.0',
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
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-request-id': '533be76b27244216a0b25a5139919bf9',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'f63b72f0-6a7a-4e71-ad03-15eaec48d08f',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': 'f63b72f0-6a7a-4e71-ad03-15eaec48d08f',
            'sap-adt-request-id': '471b6e57e1a3465ea6c1e43d7733aeb6',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': 'f63b72f0-6a7a-4e71-ad03-15eaec48d08f',
            'sap-adt-request-id': 'bf75034c89874a19a0119f6024c74d1d',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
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
        object_type: 'PROGRAM',
        part: 'enhancements',
        program_name: 'ZMCP_PIN_REPORT',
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
      tool: 'HandlerGet',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'INCLUDE',
        part: 'enhancements',
        include_name: 'LZMCP_PINTOP',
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
      tool: 'HandlerGet',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'CLASS',
        part: 'enhancements',
        class_name: 'ZCL_MCP_PIN',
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
      tool: 'HandlerGet',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'FUNCTION_GROUP',
        part: 'enhancements',
        function_group_name: 'ZMCP_PIN',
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
      tool: 'HandlerGet',
      variant: 'onprem',
      stand: 'server',
      settle: 'own-session',
      matched: ownSession(PLUGIN_MATCHED),
      args: {
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        part: 'source',
        enhancement_name: 'ZMCP_PIN_PLUGIN',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '6a4a7e32-4c10-49e4-abfc-ec929b7d9f1d',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': 'cee8797d-1121-4956-a84d-733ad37e1820',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '6a4a7e32-4c10-49e4-abfc-ec929b7d9f1d',
            'sap-adt-request-id': 'b8e9ad0ab0014633a89286d0091ea706',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': 'cee8797d-1121-4956-a84d-733ad37e1820',
            'sap-adt-request-id': '1a37c4b431354746afb0d73ae3c50f85',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': 'cee8797d-1121-4956-a84d-733ad37e1820',
            'sap-adt-request-id': 'ea179cf96bbf4bbaa842ff372499ef2e',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerGet',
      variant: 'onprem',
      stand: 'server',
      settle: 'own-session',
      matched: ownSession(MATCHED.onprem),
      args: {
        object_type: 'ENHANCEMENT_SPOT',
        part: 'metadata',
        enhancement_spot: 'ZMCP_PIN_SPOT',
      },
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '5c2b17cb-0557-4b97-a3c2-fed48ad7b7c8',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '2c32a3d4-513a-4b52-aa57-83f555dfcdf5',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '5c2b17cb-0557-4b97-a3c2-fed48ad7b7c8',
            'sap-adt-request-id': '27ec83353a524e41a7b5a4d9b5fdb73b',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '2c32a3d4-513a-4b52-aa57-83f555dfcdf5',
            'sap-adt-request-id': 'fcad58b1113f48c2aaa8520f342acf84',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '2c32a3d4-513a-4b52-aa57-83f555dfcdf5',
            'sap-adt-request-id': '7f5a84509f8d42d0aa7fc313726d864c',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'user-agent': 'axios/1.20.0',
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
            'user-agent': 'axios/1.20.0',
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
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-request-id': '6a770aa1b3eb449ea8c336ebe15f2ddb',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '7ab31ec7-ab54-4023-ace3-7e00accb0f8a',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '7ab31ec7-ab54-4023-ace3-7e00accb0f8a',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '7ab31ec7-ab54-4023-ace3-7e00accb0f8a',
            'sap-adt-request-id': '858f0ef5228e47eca5e9c6c03dc15afb',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '7ab31ec7-ab54-4023-ace3-7e00accb0f8a',
            'sap-adt-request-id': 'c8fb51a6092c4665a44b9955945b6fd6',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerGet',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'PROGRAM',
        part: 'enhancements',
        program_name: 'ZMCP_PIN_REPORT',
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
      tool: 'HandlerGet',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'INCLUDE',
        part: 'enhancements',
        include_name: 'LZMCP_PINTOP',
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
      tool: 'HandlerGet',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'CLASS',
        part: 'enhancements',
        class_name: 'ZCL_MCP_PIN',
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
      tool: 'HandlerGet',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'FUNCTION_GROUP',
        part: 'enhancements',
        function_group_name: 'ZMCP_PIN',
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
      tool: 'HandlerGet',
      variant: 'cloud',
      stand: 'server',
      settle: 'own-session',
      matched: ownSession(CLOUD_PLUGIN_MATCHED),
      args: {
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        part: 'source',
        enhancement_name: 'ZMCP_PIN_PLUGIN',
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
            'sap-adt-connection-id': '90019013-2998-4653-ad22-35af96e75fd5',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': 'c64910c5-97b0-4878-a741-7ee58b5a7fe5',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '90019013-2998-4653-ad22-35af96e75fd5',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': 'c64910c5-97b0-4878-a741-7ee58b5a7fe5',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '90019013-2998-4653-ad22-35af96e75fd5',
            'sap-adt-request-id': '0ad2392c6fc74961ae577146f324ec02',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': 'c64910c5-97b0-4878-a741-7ee58b5a7fe5',
            'sap-adt-request-id': '69cb858e527441d1a7e25bb2ffa6023d',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': 'c64910c5-97b0-4878-a741-7ee58b5a7fe5',
            'sap-adt-request-id': 'f0ed944b197642b7a1c0c7db3f9d6ca8',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerGet',
      variant: 'cloud',
      stand: 'server',
      settle: 'own-session',
      matched: ownSession(MATCHED.cloud),
      args: {
        object_type: 'ENHANCEMENT_SPOT',
        part: 'metadata',
        enhancement_spot: 'ZMCP_PIN_SPOT',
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
            'sap-adt-connection-id': '23afc957-d2ae-4b44-a502-f757fd76e580',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '858c4a8e-07f9-4a08-a9f0-d1a87dfc06e4',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '23afc957-d2ae-4b44-a502-f757fd76e580',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '858c4a8e-07f9-4a08-a9f0-d1a87dfc06e4',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '23afc957-d2ae-4b44-a502-f757fd76e580',
            'sap-adt-request-id': 'a02f424ca6d94914aa38d434623f1b9b',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '858c4a8e-07f9-4a08-a9f0-d1a87dfc06e4',
            'sap-adt-request-id': 'bb5452ee86cc4871a775ea08890d9ec6',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
            'sap-adt-connection-id': '858c4a8e-07f9-4a08-a9f0-d1a87dfc06e4',
            'sap-adt-request-id': '2192cc77baa04e66afea2c8696f49c32',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.20.0',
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
