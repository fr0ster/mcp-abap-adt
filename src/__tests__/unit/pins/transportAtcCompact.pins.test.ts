/**
 * The compact calls of Core's transport task, transport object, action log
 * and ATC run tools, pinned on each variant on `recordingConnection` with
 * real adt-clients code: `HandlerTransport` `create_task` (the task
 * created, then typed),  its `add_object` and `remove_object` (one
 * request each), `HandlerGet` `TRANSPORT` part `action_log`, and
 * `HandlerTest` `atc_run` (the system's variant, a worklist, the run) and
 * `atc_status`. The ATC run's answers are SAP's recorded ones.
 */
import { describe } from 'node:test';
import { corpusBody } from '../../helpers/adtCorpus';
import { pinCases } from '../../helpers/pinCases';

/** SAP's answer to a task create: the task's number. */
const TASK_CREATED = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="PINK900002"/>',
};
/** SAP's answer to an accepted user action. */
const ACCEPTED = { status: 200, data: '' };
const LOG = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><log:log xmlns:log="http://www.sap.com/adt/log"><log:entry><log:message><log:messageText key="TK(188)">Request created</log:messageText></log:message></log:entry></log:log>',
};
const recorded = (step: string) => ({
  status: 200,
  data: corpusBody(`atc-run-package-with-findings--${step}`),
});
const CUSTOMIZING = recorded('01-atc-customizing');
const WORKLIST = recorded('02-atc-worklists');
const RUN = recorded('03-atc-runs');
const FINISHED = {
  status: 200,
  data: '<?xml version="1.0" encoding="utf-8"?><atc:run xmlns:atc="http://www.sap.com/adt/atc" status="finished"/>',
};

describe('onprem', () => {
  pinCases([
    {
      tool: 'HandlerTransport',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'create_task',
        transport_number: 'PINK900001',
        target_user: 'pin_user',
      },
      answers: [TASK_CREATED, ACCEPTED],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/cts/transportrequests/PINK900001/tasks',
          headers: {
            Accept: 'application/vnd.sap.adt.transportorganizer.v1+xml',
            'Content-Type': 'text/plain',
          },
          body: '<?xml version="1.0" encoding="ASCII"?>\n<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="PINK900001" tm:targetuser="PIN_USER" tm:useraction="newtask"/>',
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/cts/transportrequests/PINK900002',
          headers: {
            Accept: 'application/vnd.sap.adt.transportorganizer.v1+xml',
            'Content-Type': 'text/plain',
          },
          body: '<?xml version="1.0" encoding="ASCII"?>\n<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="PINK900002" tm:useraction="changetasktype"><tm:task tm:number="PINK900002" tm:type="S"/></tm:root>',
        },
      ],
    },
    {
      tool: 'HandlerTransport',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'add_object',
        transport_number: 'PINK900002',
        object_name: 'ZIF_MCP_PIN',
        object_type: 'INTF',
      },
      answers: [ACCEPTED],
      expected: [
        {
          method: 'PUT',
          url: '/sap/bc/adt/cts/transportrequests/PINK900002',
          headers: {
            Accept: 'application/vnd.sap.adt.transportorganizer.v1+xml',
            'Content-Type': 'text/plain',
          },
          body: '<?xml version="1.0" encoding="ASCII"?>\n<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="PINK900002" tm:useraction="addobject">\n  <tm:request>\n    <tm:abap_object tm:pgmid="R3TR" tm:type="INTF" tm:name="ZIF_MCP_PIN"/>\n  </tm:request>\n</tm:root>',
        },
      ],
    },
    {
      tool: 'HandlerTransport',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'remove_object',
        transport_number: 'PINK900002',
        object_name: 'ZIF_MCP_PIN',
        object_type: 'INTF',
        position: '000001',
      },
      answers: [ACCEPTED],
      expected: [
        {
          method: 'PUT',
          url: '/sap/bc/adt/cts/transportrequests/PINK900002',
          headers: {
            Accept: 'application/vnd.sap.adt.transportorganizer.v1+xml',
            'Content-Type': 'text/plain',
          },
          body: '<?xml version="1.0" encoding="ASCII"?>\n<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="PINK900002" tm:useraction="removeobject">\n  <tm:request>\n    <tm:abap_object tm:pgmid="R3TR" tm:type="INTF" tm:name="ZIF_MCP_PIN" tm:position="000001"/>\n  </tm:request>\n</tm:root>',
        },
      ],
    },
    {
      tool: 'HandlerGet',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'TRANSPORT',
        part: 'action_log',
        transport_number: 'PINK900002',
      },
      answers: [LOG],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/cts/transportrequests/PINK900002/actionlogs',
          headers: { Accept: 'application/vnd.sap.adt.logs+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerTest',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'atc_run',
        atc_objects: [{ object_type: 'PACKAGE', object_name: 'ZMCP_SHR_PKG' }],
        wait: true,
      },
      answers: [CUSTOMIZING, WORKLIST, RUN],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/customizing',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.atc.customizing-v1+xml, application/vnd.sap.atc.customizing-v2+xml',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/atc/worklists?checkVariant=ABAP_CLOUD_DEVELOPMENT_DEFAULT',
          headers: { 'Content-Type': 'text/plain', Accept: 'text/plain' },
          body: '',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/atc/runs?worklistId=2AAA2806861E1FD1AD9BD28DCA5C37ED&clientWait=true',
          headers: {
            'Content-Type': 'application/xml',
            Accept: 'application/xml',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><atc:run xmlns:atc="http://www.sap.com/adt/atc"><objectSets xmlns:adtcore="http://www.sap.com/adt/core"><objectSet kind="inclusive"><adtcore:objectReferences><adtcore:objectReference adtcore:uri="/sap/bc/adt/packages/zmcp_shr_pkg"/></adtcore:objectReferences></objectSet></objectSets></atc:run>',
        },
      ],
    },
    {
      tool: 'HandlerTest',
      variant: 'onprem',
      stand: 'recording',
      args: { action: 'atc_status', run_id: 'PINRUN1' },
      answers: [FINISHED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/runs/PINRUN1',
          headers: { Accept: 'application/vnd.sap.adt.backgroundrun.v1+xml' },
          body: undefined,
        },
      ],
    },
  ]);
});

describe('cloud', () => {
  pinCases([
    {
      tool: 'HandlerTransport',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'create_task',
        transport_number: 'PINK900001',
        target_user: 'pin_user',
      },
      answers: [TASK_CREATED, ACCEPTED],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/cts/transportrequests/PINK900001/tasks',
          headers: {
            Accept: 'application/vnd.sap.adt.transportorganizer.v1+xml',
            'Content-Type': 'text/plain',
          },
          body: '<?xml version="1.0" encoding="ASCII"?>\n<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="PINK900001" tm:targetuser="PIN_USER" tm:useraction="newtask"/>',
        },
        {
          method: 'PUT',
          url: '/sap/bc/adt/cts/transportrequests/PINK900002',
          headers: {
            Accept: 'application/vnd.sap.adt.transportorganizer.v1+xml',
            'Content-Type': 'text/plain',
          },
          body: '<?xml version="1.0" encoding="ASCII"?>\n<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="PINK900002" tm:useraction="changetasktype"><tm:task tm:number="PINK900002" tm:type="S"/></tm:root>',
        },
      ],
    },
    {
      tool: 'HandlerTransport',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'add_object',
        transport_number: 'PINK900002',
        object_name: 'ZIF_MCP_PIN',
        object_type: 'INTF',
      },
      answers: [ACCEPTED],
      expected: [
        {
          method: 'PUT',
          url: '/sap/bc/adt/cts/transportrequests/PINK900002',
          headers: {
            Accept: 'application/vnd.sap.adt.transportorganizer.v1+xml',
            'Content-Type': 'text/plain',
          },
          body: '<?xml version="1.0" encoding="ASCII"?>\n<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="PINK900002" tm:useraction="addobject">\n  <tm:request>\n    <tm:abap_object tm:pgmid="R3TR" tm:type="INTF" tm:name="ZIF_MCP_PIN"/>\n  </tm:request>\n</tm:root>',
        },
      ],
    },
    {
      tool: 'HandlerTransport',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'remove_object',
        transport_number: 'PINK900002',
        object_name: 'ZIF_MCP_PIN',
        object_type: 'INTF',
        position: '000001',
      },
      answers: [ACCEPTED],
      expected: [
        {
          method: 'PUT',
          url: '/sap/bc/adt/cts/transportrequests/PINK900002',
          headers: {
            Accept: 'application/vnd.sap.adt.transportorganizer.v1+xml',
            'Content-Type': 'text/plain',
          },
          body: '<?xml version="1.0" encoding="ASCII"?>\n<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="PINK900002" tm:useraction="removeobject">\n  <tm:request>\n    <tm:abap_object tm:pgmid="R3TR" tm:type="INTF" tm:name="ZIF_MCP_PIN" tm:position="000001"/>\n  </tm:request>\n</tm:root>',
        },
      ],
    },
    {
      tool: 'HandlerGet',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'TRANSPORT',
        part: 'action_log',
        transport_number: 'PINK900002',
      },
      answers: [LOG],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/cts/transportrequests/PINK900002/actionlogs',
          headers: { Accept: 'application/vnd.sap.adt.logs+xml' },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerTest',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'atc_run',
        atc_objects: [{ object_type: 'PACKAGE', object_name: 'ZMCP_SHR_PKG' }],
        wait: true,
      },
      answers: [CUSTOMIZING, WORKLIST, RUN],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/customizing',
          headers: {
            Accept:
              'application/xml, application/vnd.sap.atc.customizing-v1+xml, application/vnd.sap.atc.customizing-v2+xml',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/atc/worklists?checkVariant=ABAP_CLOUD_DEVELOPMENT_DEFAULT',
          headers: { 'Content-Type': 'text/plain', Accept: 'text/plain' },
          body: '',
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/atc/runs?worklistId=2AAA2806861E1FD1AD9BD28DCA5C37ED&clientWait=true',
          headers: {
            'Content-Type': 'application/xml',
            Accept: 'application/xml',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><atc:run xmlns:atc="http://www.sap.com/adt/atc"><objectSets xmlns:adtcore="http://www.sap.com/adt/core"><objectSet kind="inclusive"><adtcore:objectReferences><adtcore:objectReference adtcore:uri="/sap/bc/adt/packages/zmcp_shr_pkg"/></adtcore:objectReferences></objectSet></objectSets></atc:run>',
        },
      ],
    },
    {
      tool: 'HandlerTest',
      variant: 'cloud',
      stand: 'recording',
      args: { action: 'atc_status', run_id: 'PINRUN1' },
      answers: [FINISHED],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/atc/runs/PINRUN1',
          headers: { Accept: 'application/vnd.sap.adt.backgroundrun.v1+xml' },
          body: undefined,
        },
      ],
    },
  ]);
});
