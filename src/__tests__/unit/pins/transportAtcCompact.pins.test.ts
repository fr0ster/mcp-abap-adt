/**
 * The compact calls of Core's transport task, transport object and action
 * log tools, pinned on each variant on `recordingConnection` with
 * real adt-clients code: `HandlerTransport` `create_task` (the task
 * created, then typed),  its `add_object` and `remove_object` (one
 * request each) and `HandlerGet` `TRANSPORT` part `action_log`. The ATC
 * runs are pinned with the test group (task 19).
 */
import { describe } from 'node:test';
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
  ]);
});
