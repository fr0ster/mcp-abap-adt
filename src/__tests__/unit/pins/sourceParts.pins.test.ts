/**
 * Source code read in parts, pinned (spec §5.2–§5.7): every new coverage
 * key — `part: "size"` on each of the 17 source reads and on each compact
 * type that has one, the four local-include reads' `part: "source"`,
 * `GetObjectOutline` of an include, and `GetSourcePart` on each of its six
 * kinds (by `ref`: no outline, the include's source alone) — its whole
 * recorded request list, on `recordingConnection` with real adt-clients
 * code.
 */
import { describe } from 'node:test';
import { corpusBody } from '../../helpers/adtCorpus';
import { pinCases } from '../../helpers/pinCases';
import { fixture } from '../../helpers/sourcePartsWorld';

/** A source as SAP answers it: two lines, CRLF and LF. */
const SOURCE = { status: 200, data: 'LINE ONE.\r\nLINE TWO.\n' };

/** A function module's metadata, naming the group that holds it. */
const MODULE_METADATA = {
  status: 200,
  data: corpusBody('read-metadata-function-module--01-fmodules-zmcpshrfm'),
};

/** A program's outline, answered for its include. */
const OUTLINE = [{ status: 200, data: fixture('program-outline.xml') }];

/** An include holding one handler, for a part read by ref. */
const PART_SOURCE = [
  { status: 200, data: 'REPORT z.\nSTART-OF-SELECTION.\n  WRITE 1.\n' },
];

describe('source parts', () => {
  pinCases([
    {
      tool: 'GetClass',
      variant: 'onprem',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalTypes',
      variant: 'onprem',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/implementations?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalDefinitions',
      variant: 'onprem',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/definitions?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalMacros',
      variant: 'onprem',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/macros?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalTestClass',
      variant: 'onprem',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/testclasses?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetInterface',
      variant: 'onprem',
      stand: 'recording',
      args: {
        interface_name: 'ZIF_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetProgram',
      variant: 'onprem',
      stand: 'recording',
      args: {
        program_name: 'ZSP_PROG',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zsp_prog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetInclude',
      variant: 'onprem',
      stand: 'recording',
      args: {
        include_name: 'ZSP_INCL',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zsp_incl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetFunctionModule',
      variant: 'onprem',
      stand: 'recording',
      args: {
        function_module_name: 'Z_MCP_SHR_FM',
        function_group_name: 'ZMCP_SHR_FGRP',
        part: 'size',
      },
      answers: [MODULE_METADATA, SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zmcp_shr_fgrp/fmodules/z_mcp_shr_fm?version=active',
          headers: {
            Accept:
              'application/vnd.sap.adt.functions.fmodules+xml, application/vnd.sap.adt.functions.fmodules.v2+xml, application/vnd.sap.adt.functions.fmodules.v3+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zmcp_shr_fgrp/fmodules/z_mcp_shr_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetFunctionInclude',
      variant: 'onprem',
      stand: 'recording',
      args: {
        function_group_name: 'ZSP_FG',
        include_name: 'LZSP_FGF01',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zsp_fg/includes/lzsp_fgf01/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetDdl',
      variant: 'onprem',
      stand: 'recording',
      args: {
        ddl_name: 'ZSP_DDL',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/ddl/sources/zsp_ddl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetBehaviorDefinition',
      variant: 'onprem',
      stand: 'recording',
      args: {
        behavior_definition_name: 'ZSP_BDEF',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/bo/behaviordefinitions/zsp_bdef/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetBehaviorImplementation',
      variant: 'onprem',
      stand: 'recording',
      args: {
        behavior_implementation_name: 'ZBP_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zbp_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetServiceDefinition',
      variant: 'onprem',
      stand: 'recording',
      args: {
        service_definition_name: 'ZSP_SRVD',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/srvd/sources/zsp_srvd/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetMetadataExtension',
      variant: 'onprem',
      stand: 'recording',
      args: {
        metadata_extension_name: 'ZSP_DDLX',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/ddlx/sources/zsp_ddlx/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetTable',
      variant: 'onprem',
      stand: 'recording',
      args: {
        table_name: 'ZSP_TAB',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/tables/zsp_tab/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetStructure',
      variant: 'onprem',
      stand: 'recording',
      args: {
        structure_name: 'ZSP_STRU',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/structures/zsp_stru/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'CLASS',
        part: 'size',
        object_name: 'ZCL_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'CLASS',
        include: 'implementations',
        part: 'size',
        object_name: 'ZCL_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/implementations?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'CLASS',
        include: 'definitions',
        part: 'size',
        object_name: 'ZCL_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/definitions?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'CLASS',
        include: 'macros',
        part: 'size',
        object_name: 'ZCL_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/macros?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'CLASS',
        include: 'testclasses',
        part: 'size',
        object_name: 'ZCL_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/testclasses?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'INTERFACE',
        part: 'size',
        object_name: 'ZIF_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        part: 'size',
        object_name: 'ZSP_PROG',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zsp_prog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'INCLUDE',
        part: 'size',
        object_name: 'ZSP_INCL',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zsp_incl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'FUNCTION_MODULE',
        part: 'size',
        object_name: 'Z_MCP_SHR_FM',
        parent_name: 'ZMCP_SHR_FGRP',
      },
      answers: [MODULE_METADATA, SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zmcp_shr_fgrp/fmodules/z_mcp_shr_fm?version=active',
          headers: {
            Accept:
              'application/vnd.sap.adt.functions.fmodules+xml, application/vnd.sap.adt.functions.fmodules.v2+xml, application/vnd.sap.adt.functions.fmodules.v3+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zmcp_shr_fgrp/fmodules/z_mcp_shr_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'DDL',
        part: 'size',
        object_name: 'ZSP_DDL',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/ddl/sources/zsp_ddl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'BEHAVIOR_DEFINITION',
        part: 'size',
        object_name: 'ZSP_BDEF',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/bo/behaviordefinitions/zsp_bdef/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'BEHAVIOR_IMPLEMENTATION',
        part: 'size',
        object_name: 'ZBP_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zbp_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'SERVICE_DEFINITION',
        part: 'size',
        object_name: 'ZSP_SRVD',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/srvd/sources/zsp_srvd/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'METADATA_EXTENSION',
        part: 'size',
        object_name: 'ZSP_DDLX',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/ddlx/sources/zsp_ddlx/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'TABLE',
        part: 'size',
        object_name: 'ZSP_TAB',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/tables/zsp_tab/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'STRUCTURE',
        part: 'size',
        object_name: 'ZSP_STRU',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/structures/zsp_stru/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalTypes',
      variant: 'onprem',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'source',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/implementations?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalDefinitions',
      variant: 'onprem',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'source',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/definitions?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalMacros',
      variant: 'onprem',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'source',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/macros?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalTestClass',
      variant: 'onprem',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'source',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/testclasses?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetObjectOutline',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'PROG/I',
        object_name: 'ZPROG_I01',
      },
      answers: OUTLINE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zprog_i01/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetSourcePart',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'CLAS/OC',
        object_name: 'ZCL_SP',
        targets: [
          {
            ref: 'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9vby9jbGFzc2VzL3pjbF9zcC9zb3VyY2UvbWFpbiIsInR5cGUiOiJDTEFTL09NIiwibmFtZSI6IlJVTiIsInNjb3BlIjpbIlpDTF9TUCJdLCJzaWRlIjoiaW1wbGVtZW50YXRpb24ifSwibGluayI6IkwiLCJwb3NpdGlvbiI6eyJzdGFydCI6WzIsMl0sImVuZCI6WzMsMTFdfX0',
          },
        ],
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetSourcePart',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'INTF/OI',
        object_name: 'ZIF_SP',
        targets: [
          {
            ref: 'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9vby9pbnRlcmZhY2VzL3ppZl9zcC9zb3VyY2UvbWFpbiIsInR5cGUiOiJJTlRGL0lPIiwibmFtZSI6IlJVTiIsInNjb3BlIjpbIlpJRl9TUCJdLCJzaWRlIjoiZGVmaW5pdGlvbiJ9LCJsaW5rIjoiTCIsInBvc2l0aW9uIjp7InN0YXJ0IjpbMiwyXSwiZW5kIjpbMywxMV19fQ',
          },
        ],
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetSourcePart',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'PROG/P',
        object_name: 'ZSP_PROG',
        targets: [
          {
            ref: 'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9wcm9ncmFtcy9wcm9ncmFtcy96c3BfcHJvZy9zb3VyY2UvbWFpbiIsInR5cGUiOiJQUk9HL1BFIiwibmFtZSI6IlNUQVJULU9GLVNFTEVDVElPTiIsInNjb3BlIjpbXSwic2lkZSI6ImltcGxlbWVudGF0aW9uIiwib2NjdXJyZW5jZSI6MX0sImxpbmsiOiJMIiwiaGFuZGxlcnMiOjEsImdldF9oYW5kbGVycyI6W119',
          },
        ],
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zsp_prog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetSourcePart',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'PROG/I',
        object_name: 'ZSP_INCL',
        targets: [
          {
            ref: 'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9wcm9ncmFtcy9pbmNsdWRlcy96c3BfaW5jbC9zb3VyY2UvbWFpbiIsInR5cGUiOiJQUk9HL1BFIiwibmFtZSI6IlNUQVJULU9GLVNFTEVDVElPTiIsInNjb3BlIjpbXSwic2lkZSI6ImltcGxlbWVudGF0aW9uIiwib2NjdXJyZW5jZSI6MX0sImxpbmsiOiJMIiwiaGFuZGxlcnMiOjEsImdldF9oYW5kbGVycyI6W119',
          },
        ],
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zsp_incl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetSourcePart',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'FUGR/F',
        object_name: 'ZSP_FG',
        targets: [
          {
            ref: 'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9mdW5jdGlvbnMvZ3JvdXBzL3pzcF9mZy9mbW9kdWxlcy96X3NwX2ZtL3NvdXJjZS9tYWluIiwidHlwZSI6IkZVR1IvRkYiLCJuYW1lIjoiWl9TUF9GTSIsInNjb3BlIjpbIlpTUF9GRyJdLCJzaWRlIjoiaW1wbGVtZW50YXRpb24ifSwibGluayI6IkwifQ',
          },
        ],
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zsp_fg/fmodules/z_sp_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetSourcePart',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'FUGR/FF',
        object_name: 'Z_SP_FM',
        function_group: 'ZSP_FG',
        targets: [
          {
            address: {
              type: 'FUGR/FF',
              name: 'Z_SP_FM',
            },
          },
        ],
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zsp_fg/fmodules/z_sp_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetClass',
      variant: 'cloud',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalTypes',
      variant: 'cloud',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/implementations?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalDefinitions',
      variant: 'cloud',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/definitions?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalMacros',
      variant: 'cloud',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/macros?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalTestClass',
      variant: 'cloud',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/testclasses?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetInterface',
      variant: 'cloud',
      stand: 'recording',
      args: {
        interface_name: 'ZIF_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetProgram',
      variant: 'cloud',
      stand: 'recording',
      args: {
        program_name: 'ZSP_PROG',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zsp_prog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetInclude',
      variant: 'cloud',
      stand: 'recording',
      args: {
        include_name: 'ZSP_INCL',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zsp_incl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetFunctionModule',
      variant: 'cloud',
      stand: 'recording',
      args: {
        function_module_name: 'Z_MCP_SHR_FM',
        function_group_name: 'ZMCP_SHR_FGRP',
        part: 'size',
      },
      answers: [MODULE_METADATA, SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zmcp_shr_fgrp/fmodules/z_mcp_shr_fm?version=active',
          headers: {
            Accept:
              'application/vnd.sap.adt.functions.fmodules+xml, application/vnd.sap.adt.functions.fmodules.v2+xml, application/vnd.sap.adt.functions.fmodules.v3+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zmcp_shr_fgrp/fmodules/z_mcp_shr_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetFunctionInclude',
      variant: 'cloud',
      stand: 'recording',
      args: {
        function_group_name: 'ZSP_FG',
        include_name: 'LZSP_FGF01',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zsp_fg/includes/lzsp_fgf01/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetDdl',
      variant: 'cloud',
      stand: 'recording',
      args: {
        ddl_name: 'ZSP_DDL',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/ddl/sources/zsp_ddl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetBehaviorDefinition',
      variant: 'cloud',
      stand: 'recording',
      args: {
        behavior_definition_name: 'ZSP_BDEF',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/bo/behaviordefinitions/zsp_bdef/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetBehaviorImplementation',
      variant: 'cloud',
      stand: 'recording',
      args: {
        behavior_implementation_name: 'ZBP_SP',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zbp_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetServiceDefinition',
      variant: 'cloud',
      stand: 'recording',
      args: {
        service_definition_name: 'ZSP_SRVD',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/srvd/sources/zsp_srvd/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetMetadataExtension',
      variant: 'cloud',
      stand: 'recording',
      args: {
        metadata_extension_name: 'ZSP_DDLX',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/ddlx/sources/zsp_ddlx/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetTable',
      variant: 'cloud',
      stand: 'recording',
      args: {
        table_name: 'ZSP_TAB',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/tables/zsp_tab/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetStructure',
      variant: 'cloud',
      stand: 'recording',
      args: {
        structure_name: 'ZSP_STRU',
        part: 'size',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/structures/zsp_stru/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'CLASS',
        part: 'size',
        object_name: 'ZCL_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'CLASS',
        include: 'implementations',
        part: 'size',
        object_name: 'ZCL_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/implementations?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'CLASS',
        include: 'definitions',
        part: 'size',
        object_name: 'ZCL_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/definitions?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'CLASS',
        include: 'macros',
        part: 'size',
        object_name: 'ZCL_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/macros?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'CLASS',
        include: 'testclasses',
        part: 'size',
        object_name: 'ZCL_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/testclasses?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'INTERFACE',
        part: 'size',
        object_name: 'ZIF_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        part: 'size',
        object_name: 'ZSP_PROG',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zsp_prog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'INCLUDE',
        part: 'size',
        object_name: 'ZSP_INCL',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zsp_incl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'FUNCTION_MODULE',
        part: 'size',
        object_name: 'Z_MCP_SHR_FM',
        parent_name: 'ZMCP_SHR_FGRP',
      },
      answers: [MODULE_METADATA, SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zmcp_shr_fgrp/fmodules/z_mcp_shr_fm?version=active',
          headers: {
            Accept:
              'application/vnd.sap.adt.functions.fmodules+xml, application/vnd.sap.adt.functions.fmodules.v2+xml, application/vnd.sap.adt.functions.fmodules.v3+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zmcp_shr_fgrp/fmodules/z_mcp_shr_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'DDL',
        part: 'size',
        object_name: 'ZSP_DDL',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/ddl/sources/zsp_ddl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'BEHAVIOR_DEFINITION',
        part: 'size',
        object_name: 'ZSP_BDEF',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/bo/behaviordefinitions/zsp_bdef/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'BEHAVIOR_IMPLEMENTATION',
        part: 'size',
        object_name: 'ZBP_SP',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zbp_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'SERVICE_DEFINITION',
        part: 'size',
        object_name: 'ZSP_SRVD',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/srvd/sources/zsp_srvd/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'METADATA_EXTENSION',
        part: 'size',
        object_name: 'ZSP_DDLX',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/ddlx/sources/zsp_ddlx/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'TABLE',
        part: 'size',
        object_name: 'ZSP_TAB',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/tables/zsp_tab/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'STRUCTURE',
        part: 'size',
        object_name: 'ZSP_STRU',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/ddic/structures/zsp_stru/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalTypes',
      variant: 'cloud',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'source',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/implementations?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalDefinitions',
      variant: 'cloud',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'source',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/definitions?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalMacros',
      variant: 'cloud',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'source',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/macros?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetLocalTestClass',
      variant: 'cloud',
      stand: 'recording',
      args: {
        class_name: 'ZCL_SP',
        part: 'source',
      },
      answers: [SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/includes/testclasses?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetObjectOutline',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'PROG/I',
        object_name: 'ZPROG_I01',
      },
      answers: OUTLINE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zprog_i01/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetSourcePart',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'CLAS/OC',
        object_name: 'ZCL_SP',
        targets: [
          {
            ref: 'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9vby9jbGFzc2VzL3pjbF9zcC9zb3VyY2UvbWFpbiIsInR5cGUiOiJDTEFTL09NIiwibmFtZSI6IlJVTiIsInNjb3BlIjpbIlpDTF9TUCJdLCJzaWRlIjoiaW1wbGVtZW50YXRpb24ifSwibGluayI6IkwiLCJwb3NpdGlvbiI6eyJzdGFydCI6WzIsMl0sImVuZCI6WzMsMTFdfX0',
          },
        ],
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetSourcePart',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'INTF/OI',
        object_name: 'ZIF_SP',
        targets: [
          {
            ref: 'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9vby9pbnRlcmZhY2VzL3ppZl9zcC9zb3VyY2UvbWFpbiIsInR5cGUiOiJJTlRGL0lPIiwibmFtZSI6IlJVTiIsInNjb3BlIjpbIlpJRl9TUCJdLCJzaWRlIjoiZGVmaW5pdGlvbiJ9LCJsaW5rIjoiTCIsInBvc2l0aW9uIjp7InN0YXJ0IjpbMiwyXSwiZW5kIjpbMywxMV19fQ',
          },
        ],
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetSourcePart',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'PROG/P',
        object_name: 'ZSP_PROG',
        targets: [
          {
            ref: 'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9wcm9ncmFtcy9wcm9ncmFtcy96c3BfcHJvZy9zb3VyY2UvbWFpbiIsInR5cGUiOiJQUk9HL1BFIiwibmFtZSI6IlNUQVJULU9GLVNFTEVDVElPTiIsInNjb3BlIjpbXSwic2lkZSI6ImltcGxlbWVudGF0aW9uIiwib2NjdXJyZW5jZSI6MX0sImxpbmsiOiJMIiwiaGFuZGxlcnMiOjEsImdldF9oYW5kbGVycyI6W119',
          },
        ],
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zsp_prog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetSourcePart',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'PROG/I',
        object_name: 'ZSP_INCL',
        targets: [
          {
            ref: 'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9wcm9ncmFtcy9pbmNsdWRlcy96c3BfaW5jbC9zb3VyY2UvbWFpbiIsInR5cGUiOiJQUk9HL1BFIiwibmFtZSI6IlNUQVJULU9GLVNFTEVDVElPTiIsInNjb3BlIjpbXSwic2lkZSI6ImltcGxlbWVudGF0aW9uIiwib2NjdXJyZW5jZSI6MX0sImxpbmsiOiJMIiwiaGFuZGxlcnMiOjEsImdldF9oYW5kbGVycyI6W119',
          },
        ],
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zsp_incl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetSourcePart',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'FUGR/F',
        object_name: 'ZSP_FG',
        targets: [
          {
            ref: 'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9mdW5jdGlvbnMvZ3JvdXBzL3pzcF9mZy9mbW9kdWxlcy96X3NwX2ZtL3NvdXJjZS9tYWluIiwidHlwZSI6IkZVR1IvRkYiLCJuYW1lIjoiWl9TUF9GTSIsInNjb3BlIjpbIlpTUF9GRyJdLCJzaWRlIjoiaW1wbGVtZW50YXRpb24ifSwibGluayI6IkwifQ',
          },
        ],
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zsp_fg/fmodules/z_sp_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetSourcePart',
      variant: 'cloud',
      stand: 'recording',
      args: {
        object_type: 'FUGR/FF',
        object_name: 'Z_SP_FM',
        function_group: 'ZSP_FG',
        targets: [
          {
            address: {
              type: 'FUGR/FF',
              name: 'Z_SP_FM',
            },
          },
        ],
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zsp_fg/fmodules/z_sp_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
  ]);
});

const CLASS_REF =
  'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9vby9jbGFzc2VzL3pjbF9zcC9zb3VyY2UvbWFpbiIsInR5cGUiOiJDTEFTL09NIiwibmFtZSI6IlJVTiIsInNjb3BlIjpbIlpDTF9TUCJdLCJzaWRlIjoiaW1wbGVtZW50YXRpb24ifSwibGluayI6IkwiLCJwb3NpdGlvbiI6eyJzdGFydCI6WzIsMl0sImVuZCI6WzMsMTFdfX0';
const INTERFACE_REF =
  'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9vby9pbnRlcmZhY2VzL3ppZl9zcC9zb3VyY2UvbWFpbiIsInR5cGUiOiJJTlRGL0lPIiwibmFtZSI6IlJVTiIsInNjb3BlIjpbIlpJRl9TUCJdLCJzaWRlIjoiZGVmaW5pdGlvbiJ9LCJsaW5rIjoiTCIsInBvc2l0aW9uIjp7InN0YXJ0IjpbMiwyXSwiZW5kIjpbMywxMV19fQ';
const PROGRAM_REF =
  'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9wcm9ncmFtcy9wcm9ncmFtcy96c3BfcHJvZy9zb3VyY2UvbWFpbiIsInR5cGUiOiJQUk9HL1BFIiwibmFtZSI6IlNUQVJULU9GLVNFTEVDVElPTiIsInNjb3BlIjpbXSwic2lkZSI6ImltcGxlbWVudGF0aW9uIiwib2NjdXJyZW5jZSI6MX0sImxpbmsiOiJMIiwiaGFuZGxlcnMiOjEsImdldF9oYW5kbGVycyI6W119';
const INCLUDE_REF =
  'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9wcm9ncmFtcy9pbmNsdWRlcy96c3BfaW5jbC9zb3VyY2UvbWFpbiIsInR5cGUiOiJQUk9HL1BFIiwibmFtZSI6IlNUQVJULU9GLVNFTEVDVElPTiIsInNjb3BlIjpbXSwic2lkZSI6ImltcGxlbWVudGF0aW9uIiwib2NjdXJyZW5jZSI6MX0sImxpbmsiOiJMIiwiaGFuZGxlcnMiOjEsImdldF9oYW5kbGVycyI6W119';
const FUNCTION_GROUP_REF =
  'eyJ2IjoxLCJhZGRyZXNzIjp7ImluY2x1ZGUiOiIvc2FwL2JjL2FkdC9mdW5jdGlvbnMvZ3JvdXBzL3pzcF9mZy9mbW9kdWxlcy96X3NwX2ZtL3NvdXJjZS9tYWluIiwidHlwZSI6IkZVR1IvRkYiLCJuYW1lIjoiWl9TUF9GTSIsInNjb3BlIjpbIlpTUF9GRyJdLCJzaWRlIjoiaW1wbGVtZW50YXRpb24ifSwibGluayI6IkwifQ';

describe('Compact partial source requests', () => {
  pinCases([
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'CLASS',
        object_name: 'ZCL_SP',
        targets: [
          {
            ref: CLASS_REF,
          },
        ],
        part: 'elements',
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'INTERFACE',
        object_name: 'ZIF_SP',
        targets: [
          {
            ref: INTERFACE_REF,
          },
        ],
        part: 'elements',
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_name: 'ZSP_PROG',
        targets: [
          {
            ref: PROGRAM_REF,
          },
        ],
        part: 'elements',
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zsp_prog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'INCLUDE',
        object_name: 'ZSP_INCL',
        targets: [
          {
            ref: INCLUDE_REF,
          },
        ],
        part: 'elements',
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zsp_incl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'FUNCTION_GROUP',
        object_name: 'ZSP_FG',
        targets: [
          {
            ref: FUNCTION_GROUP_REF,
          },
        ],
        part: 'elements',
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zsp_fg/fmodules/z_sp_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'FUNCTION_MODULE',
        object_name: 'Z_SP_FM',
        parent_name: 'ZSP_FG',
        targets: [
          {
            address: {
              type: 'FUGR/FF',
              name: 'Z_SP_FM',
            },
          },
        ],
        part: 'elements',
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zsp_fg/fmodules/z_sp_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'CLASS',
        object_name: 'ZCL_SP',
        targets: [
          {
            ref: CLASS_REF,
          },
        ],
        part: 'elements',
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zcl_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'INTERFACE',
        object_name: 'ZIF_SP',
        targets: [
          {
            ref: INTERFACE_REF,
          },
        ],
        part: 'elements',
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/interfaces/zif_sp/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_name: 'ZSP_PROG',
        targets: [
          {
            ref: PROGRAM_REF,
          },
        ],
        part: 'elements',
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zsp_prog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'INCLUDE',
        object_name: 'ZSP_INCL',
        targets: [
          {
            ref: INCLUDE_REF,
          },
        ],
        part: 'elements',
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zsp_incl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'FUNCTION_GROUP',
        object_name: 'ZSP_FG',
        targets: [
          {
            ref: FUNCTION_GROUP_REF,
          },
        ],
        part: 'elements',
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zsp_fg/fmodules/z_sp_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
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
        object_type: 'FUNCTION_MODULE',
        object_name: 'Z_SP_FM',
        parent_name: 'ZSP_FG',
        targets: [
          {
            address: {
              type: 'FUGR/FF',
              name: 'Z_SP_FM',
            },
          },
        ],
        part: 'elements',
      },
      answers: PART_SOURCE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zsp_fg/fmodules/z_sp_fm/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
  ]);
});

/** `HandlerRead` `part: "outline"` of an include (26.6.0): its outline read. */
describe('Compact include outline', () => {
  pinCases([
    {
      tool: 'HandlerRead',
      variant: 'onprem',
      stand: 'recording',
      args: {
        object_type: 'INCLUDE',
        object_name: 'ZPROG_I01',
        part: 'outline',
      },
      answers: OUTLINE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zprog_i01/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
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
        object_type: 'INCLUDE',
        object_name: 'ZPROG_I01',
        part: 'outline',
      },
      answers: OUTLINE,
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zprog_i01/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
      ],
    },
  ]);
});
