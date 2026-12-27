/**
 * The compact dump and profiler tools, pinned on each variant on
 * `recordingConnection` with real adt-clients code: HandlerFeed `list` reads
 * one page of the dumps feed, `view` one dump (its default view, and the
 * formatted one) or one Gateway error by its link or its opid and kind;
 * HandlerRead of a RUNTIME_PROFILE the trace list, and one view of a
 * trace by its part; HandlerRun `schedule` schedules a trace (SAP answers
 * its parameters' location), and `run` runs a class under the profiler id it
 * is given. SAP's answers are minimal
 * documents of each kind; only the requests are asserted.
 */
import { describe } from 'node:test';
import { pinCases } from '../../helpers/pinCases';

const FEED = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom"/>',
};

const SCHEDULE_BODY =
  '<?xml version="1.0" encoding="UTF-8"?>\n<trc:parameters xmlns:trc="http://www.sap.com/adt/runtime/traces/abaptraces">\n  <trc:allMiscAbapStatements value="false"/>\n  <trc:allProceduralUnits value="true"/>\n  <trc:allInternalTableEvents value="false"/>\n  <trc:allDynproEvents value="false"/>\n  <trc:description value="Pin trace"/>\n  <trc:aggregate value="false"/>\n  <trc:explicitOnOff value="false"/>\n  <trc:withRfcTracing value="true"/>\n  <trc:allSystemKernelEvents value="false"/>\n  <trc:sqlTrace value="true"/>\n  <trc:allDbEvents value="true"/>\n  <trc:maxSizeForTraceFile value="30720"/>\n  <trc:amdpTrace value="true"/>\n  <trc:maxTimeForTracing value="1800"/>\n</trc:parameters>';

describe('onprem', () => {
  pinCases([
    {
      tool: 'HandlerFeed',
      variant: 'onprem',
      stand: 'recording',
      args: { action: 'list', top: 5 },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/dumps?%24top=5',
          headers: { Accept: 'application/atom+xml;type=feed' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerFeed',
      variant: 'onprem',
      stand: 'recording',
      args: { action: 'view', link: 'PINDUMP' },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/dump/PINDUMP',
          headers: { Accept: 'application/vnd.sap.adt.runtime.dump.v1+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerFeed',
      variant: 'onprem',
      stand: 'recording',
      args: { action: 'view', link: 'PINDUMP', dump_view: 'formatted' },
      answers: [
        { status: 200, data: 'text' },
        { status: 200, data: '<dump:dump/>' },
      ],
      // The formatted text and, at once, the default view for its summary.
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/dump/PINDUMP/formatted',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/dump/PINDUMP',
          headers: { Accept: 'application/vnd.sap.adt.runtime.dump.v1+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerFeed',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'view',
        link: '/sap/bc/adt/gw/errorlog/Backend%20Error/PINOPID',
        detail: 'raw',
      },
      answers: [{ status: 200, data: '<html></html>' }],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/gw/errorlog/Backend%20Error/PINOPID',
          headers: { Accept: 'text/html' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerFeed',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'view',
        opid: 'PINOPID',
        detail_kind: 'Backend Error',
        detail: 'raw',
      },
      answers: [{ status: 200, data: '<html></html>' }],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/gw/errorlog/Backend%20Error/PINOPID',
          headers: { Accept: 'text/html' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: { object_type: 'RUNTIME_PROFILE', part: 'traces' },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/traces/abaptraces',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'RUNTIME_PROFILE',
        object_name: 'PINTRACE',
        part: 'hitlist',
      },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/traces/abaptraces/PINTRACE/hitlist',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'RUNTIME_PROFILE',
        object_name: 'PINTRACE',
        part: 'statements',
      },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/traces/abaptraces/PINTRACE/statements',
          headers: {
            Accept:
              'application/vnd.sap.adt.runtime.traces.abaptraces.aggcalltree+xml, application/xml',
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
        object_type: 'RUNTIME_PROFILE',
        object_name: 'PINTRACE',
        part: 'db_accesses',
      },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/traces/abaptraces/PINTRACE/dbAccesses',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRun',
      variant: 'onprem',
      stand: 'recording',
      args: { action: 'schedule', description: 'Pin trace' },
      answers: [
        {
          status: 201,
          headers: {
            location:
              '/sap/bc/adt/runtime/traces/abaptraces/parameters/PINPROFILER',
          },
        },
      ],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/runtime/traces/abaptraces/parameters',
          headers: {
            Accept: 'application/xml',
            'Content-Type': 'application/xml',
          },
          body: SCHEDULE_BODY,
        },
      ],
    },
    {
      tool: 'HandlerRun',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'run',
        object_type: 'CLASS',
        object_name: 'ZCL_MCP_PIN',
        profiler_id: 'PINPROFILER',
      },
      answers: [{ status: 200, data: 'ran' }],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/oo/classrun/ZCL_MCP_PIN?profilerId=PINPROFILER',
          headers: {
            Accept: 'text/plain',
            'X-sap-adt-profiling': 'server-time',
          },
          body: undefined,
        },
      ],
    },
  ]);
});

describe('cloud', () => {
  pinCases([
    {
      tool: 'HandlerFeed',
      variant: 'cloud',
      stand: 'recording',
      args: { action: 'list', top: 5 },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/dumps?%24top=5',
          headers: { Accept: 'application/atom+xml;type=feed' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerFeed',
      variant: 'cloud',
      stand: 'recording',
      args: { action: 'view', link: 'PINDUMP' },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/dump/PINDUMP',
          headers: { Accept: 'application/vnd.sap.adt.runtime.dump.v1+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerFeed',
      variant: 'cloud',
      stand: 'recording',
      args: { action: 'view', link: 'PINDUMP', dump_view: 'formatted' },
      answers: [
        { status: 200, data: 'text' },
        { status: 200, data: '<dump:dump/>' },
      ],
      // The formatted text and, at once, the default view for its summary.
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/dump/PINDUMP/formatted',
          headers: { Accept: 'text/plain' },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/dump/PINDUMP',
          headers: { Accept: 'application/vnd.sap.adt.runtime.dump.v1+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerFeed',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'view',
        link: '/sap/bc/adt/gw/errorlog/Backend%20Error/PINOPID',
        detail: 'raw',
      },
      answers: [{ status: 200, data: '<html></html>' }],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/gw/errorlog/Backend%20Error/PINOPID',
          headers: { Accept: 'text/html' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerFeed',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'view',
        opid: 'PINOPID',
        detail_kind: 'Backend Error',
        detail: 'raw',
      },
      answers: [{ status: 200, data: '<html></html>' }],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/gw/errorlog/Backend%20Error/PINOPID',
          headers: { Accept: 'text/html' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: { object_type: 'RUNTIME_PROFILE', part: 'traces' },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/traces/abaptraces',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'RUNTIME_PROFILE',
        object_name: 'PINTRACE',
        part: 'hitlist',
      },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/traces/abaptraces/PINTRACE/hitlist',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRead',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'RUNTIME_PROFILE',
        object_name: 'PINTRACE',
        part: 'statements',
      },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/traces/abaptraces/PINTRACE/statements',
          headers: {
            Accept:
              'application/vnd.sap.adt.runtime.traces.abaptraces.aggcalltree+xml, application/xml',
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
        object_type: 'RUNTIME_PROFILE',
        object_name: 'PINTRACE',
        part: 'db_accesses',
      },
      answers: [FEED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/runtime/traces/abaptraces/PINTRACE/dbAccesses',
          headers: { Accept: 'application/xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerRun',
      variant: 'cloud',
      stand: 'recording',
      args: { action: 'schedule', description: 'Pin trace' },
      answers: [
        {
          status: 201,
          headers: {
            location:
              '/sap/bc/adt/runtime/traces/abaptraces/parameters/PINPROFILER',
          },
        },
      ],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/runtime/traces/abaptraces/parameters',
          headers: {
            Accept: 'application/xml',
            'Content-Type': 'application/xml',
          },
          body: SCHEDULE_BODY,
        },
      ],
    },
    {
      tool: 'HandlerRun',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'run',
        object_type: 'CLASS',
        object_name: 'ZCL_MCP_PIN',
        profiler_id: 'PINPROFILER',
      },
      answers: [{ status: 200, data: 'ran' }],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/oo/classrun/ZCL_MCP_PIN?profilerId=PINPROFILER',
          headers: {
            Accept: 'text/plain',
            'X-sap-adt-profiling': 'server-time',
          },
          body: undefined,
        },
      ],
    },
  ]);
});
