/**
 * HandlerActivate's text elements members, pinned on each variant on
 * `recordingConnection`: a program's and a function group's in an activation
 * run of the one reference, answered finished with an activated checklist; a
 * class's by the synchronous `/activation`, then the list of inactive objects.
 */

import { describe } from 'node:test';
import { pinCases } from '../../helpers/pinCases';

const RUN = '/sap/bc/adt/activation/runs/RUN0001';
const ACTIVATED =
  '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties checkExecuted="true" activationExecuted="true" generationExecuted="true"/></chkl:messages>';

/** The run's start, its status and its results. */
const runAnswers = () => [
  { status: 202, headers: { location: RUN } },
  {
    status: 200,
    data: '<?xml version="1.0" encoding="utf-8"?><runs:run xmlns:runs="http://www.sap.com/adt/activation/runs" runs:status="finished"/>',
  },
  { status: 200, data: ACTIVATED },
];

describe('onprem', () => {
  pinCases([
    {
      tool: 'HandlerWrite',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'activate',
        object_type: 'PROGRAM_TEXT_ELEMENTS',
        object_name: 'ZMCP_PIN_TP',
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
          body: '<?xml version="1.0" encoding="UTF-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">\n  <adtcore:objectReference adtcore:uri="/sap/bc/adt/textelements/programs/zmcp_pin_tp" adtcore:type="PROG/PX" adtcore:name="ZMCP_PIN_TP"/>\n</adtcore:objectReferences>',
        },
      ],
    },
    {
      tool: 'HandlerWrite',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'activate',
        object_type: 'FUNCTION_GROUP_TEXT_ELEMENTS',
        object_name: 'ZMCP_PIN_TG',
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
          body: '<?xml version="1.0" encoding="UTF-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">\n  <adtcore:objectReference adtcore:uri="/sap/bc/adt/textelements/functiongroups/zmcp_pin_tg" adtcore:type="PROG/PX" adtcore:name="ZMCP_PIN_TG"/>\n</adtcore:objectReferences>',
        },
      ],
    },
    {
      tool: 'HandlerWrite',
      variant: 'onprem',
      stand: 'recording',
      args: {
        action: 'activate',
        object_type: 'CLASS_TEXT_ELEMENTS',
        object_name: 'ZCL_MCP_PIN_TC',
      },
      answers: [{ status: 200, data: ACTIVATED }],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/activation?method=activate&preauditRequested=true',
          headers: {
            Accept: 'application/xml',
            'Content-Type': 'application/xml',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">\n  <adtcore:objectReference adtcore:uri="/sap/bc/adt/textelements/classes/zcl_mcp_pin_tc" adtcore:type="CLAS/OCX" adtcore:name="ZCL_MCP_PIN_TC"/>\n</adtcore:objectReferences>',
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
});

describe('cloud', () => {
  pinCases([
    {
      // The cloud offers no activation of a program's text elements: nothing
      // writes them there. Refused at the boundary, nothing sent.
      tool: 'HandlerWrite',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'activate',
        object_type: 'PROGRAM_TEXT_ELEMENTS',
        object_name: 'ZMCP_PIN_TP',
      },
      refusal: 'thrown',
      expected: 'nothing-sent',
    },
    {
      tool: 'HandlerWrite',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'activate',
        object_type: 'FUNCTION_GROUP_TEXT_ELEMENTS',
        object_name: 'ZMCP_PIN_TG',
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
          body: '<?xml version="1.0" encoding="UTF-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">\n  <adtcore:objectReference adtcore:uri="/sap/bc/adt/textelements/functiongroups/zmcp_pin_tg" adtcore:type="PROG/PX" adtcore:name="ZMCP_PIN_TG"/>\n</adtcore:objectReferences>',
        },
      ],
    },
    {
      tool: 'HandlerWrite',
      variant: 'cloud',
      stand: 'recording',
      args: {
        action: 'activate',
        object_type: 'CLASS_TEXT_ELEMENTS',
        object_name: 'ZCL_MCP_PIN_TC',
      },
      answers: [{ status: 200, data: ACTIVATED }],
      expected: [
        {
          method: 'POST',
          url: '/sap/bc/adt/activation?method=activate&preauditRequested=true',
          headers: {
            Accept: 'application/xml',
            'Content-Type': 'application/xml',
          },
          body: '<?xml version="1.0" encoding="UTF-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">\n  <adtcore:objectReference adtcore:uri="/sap/bc/adt/textelements/classes/zcl_mcp_pin_tc" adtcore:type="CLAS/OCX" adtcore:name="ZCL_MCP_PIN_TC"/>\n</adtcore:objectReferences>',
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
});
