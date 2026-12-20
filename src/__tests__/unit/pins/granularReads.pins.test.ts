/**
 * The granular reads, pinned (granular reads spec 2026-12-17): each tool's
 * whole recorded request list on `recordingConnection` with real
 * adt-clients code and the shipped analyzer — a class's outline and its
 * source; a program's outline and the includes holding its events; a form
 * located by its FORM statement in the include the outline links (no
 * navigation since adt-code-analyzer 0.3.0); a program's main source alone;
 * a function module's source alone.
 */
import { describe } from 'node:test';
import { corpusBody } from '../../helpers/adtCorpus';
import { pinCases } from '../../helpers/pinCases';
import { fixture } from '../../helpers/sourcePartsWorld';

const text = (data: string) => ({
  status: 200,
  data,
  headers: { 'content-type': 'text/plain; charset=utf-8' },
});
const CLASS_OUTLINE = {
  status: 200,
  data: corpusBody('read-outline-local-class--01-objectstructure'),
};
const CLASS_SOURCE = text(fixture('zcl_main.abap.txt'));
const PROGRAM_OUTLINE = { status: 200, data: fixture('program-outline.xml') };
const PROGRAM_SOURCE = text(fixture('zprog.abap.txt'));
const INCLUDE_SOURCE = text(fixture('zprog_i01.abap.txt'));
const MODULE_SOURCE = text(fixture('z_fg_run.abap.txt'));
describe('granular reads, on premise and on ABAP Cloud', () => {
  pinCases([
    {
      tool: 'ListClassMethods',
      variant: 'onprem',
      stand: 'recording',
      args: { class_name: 'ZMCP_D1_276D_CL' },
      answers: [CLASS_OUTLINE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetClassDefinition',
      variant: 'onprem',
      stand: 'recording',
      args: { class_name: 'ZMCP_D1_276D_CL' },
      answers: [CLASS_OUTLINE, CLASS_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetMethodSignature',
      variant: 'onprem',
      stand: 'recording',
      args: { class_name: 'ZMCP_D1_276D_CL', method_name: 'PUB' },
      answers: [CLASS_OUTLINE, CLASS_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetMethodBody',
      variant: 'onprem',
      stand: 'recording',
      args: { class_name: 'ZMCP_D1_276D_CL', method_name: 'PUB' },
      answers: [CLASS_OUTLINE, CLASS_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetProgramMain',
      variant: 'onprem',
      stand: 'recording',
      args: { program_name: 'ZPROG' },
      answers: [PROGRAM_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'ListProgramEvents',
      variant: 'onprem',
      stand: 'recording',
      args: { program_name: 'ZPROG' },
      answers: [PROGRAM_OUTLINE, PROGRAM_SOURCE, INCLUDE_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zprog_i01/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetEventBody',
      variant: 'onprem',
      stand: 'recording',
      args: { program_name: 'ZPROG', event_name: 'GET PERNR' },
      answers: [PROGRAM_OUTLINE, INCLUDE_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zprog_i01/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'ListProgramForms',
      variant: 'onprem',
      stand: 'recording',
      args: { program_name: 'ZPROG' },
      answers: [PROGRAM_OUTLINE, PROGRAM_SOURCE, INCLUDE_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zprog_i01/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetFormBody',
      variant: 'onprem',
      stand: 'recording',
      args: { program_name: 'ZPROG', form_name: 'INC_FORM' },
      answers: [PROGRAM_OUTLINE, INCLUDE_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zprog_i01/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetFunctionModuleSignature',
      variant: 'onprem',
      stand: 'recording',
      args: { function_module_name: 'Z_FG_RUN', function_group_name: 'ZFG' },
      answers: [MODULE_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fg_run/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetFunctionModuleBody',
      variant: 'onprem',
      stand: 'recording',
      args: { function_module_name: 'Z_FG_RUN', function_group_name: 'ZFG' },
      answers: [MODULE_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fg_run/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'ListClassMethods',
      variant: 'cloud',
      stand: 'recording',
      args: { class_name: 'ZMCP_D1_276D_CL' },
      answers: [CLASS_OUTLINE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetClassDefinition',
      variant: 'cloud',
      stand: 'recording',
      args: { class_name: 'ZMCP_D1_276D_CL' },
      answers: [CLASS_OUTLINE, CLASS_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetMethodSignature',
      variant: 'cloud',
      stand: 'recording',
      args: { class_name: 'ZMCP_D1_276D_CL', method_name: 'PUB' },
      answers: [CLASS_OUTLINE, CLASS_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetMethodBody',
      variant: 'cloud',
      stand: 'recording',
      args: { class_name: 'ZMCP_D1_276D_CL', method_name: 'PUB' },
      answers: [CLASS_OUTLINE, CLASS_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/oo/classes/zmcp_d1_276d_cl/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetProgramMain',
      variant: 'cloud',
      stand: 'recording',
      args: { program_name: 'ZPROG' },
      answers: [PROGRAM_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'ListProgramEvents',
      variant: 'cloud',
      stand: 'recording',
      args: { program_name: 'ZPROG' },
      answers: [PROGRAM_OUTLINE, PROGRAM_SOURCE, INCLUDE_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zprog_i01/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetEventBody',
      variant: 'cloud',
      stand: 'recording',
      args: { program_name: 'ZPROG', event_name: 'GET PERNR' },
      answers: [PROGRAM_OUTLINE, INCLUDE_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zprog_i01/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'ListProgramForms',
      variant: 'cloud',
      stand: 'recording',
      args: { program_name: 'ZPROG' },
      answers: [PROGRAM_OUTLINE, PROGRAM_SOURCE, INCLUDE_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zprog_i01/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetFormBody',
      variant: 'cloud',
      stand: 'recording',
      args: { program_name: 'ZPROG', form_name: 'INC_FORM' },
      answers: [PROGRAM_OUTLINE, INCLUDE_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/programs/zprog/objectstructure?version=active',
          headers: {
            Accept: 'application/vnd.sap.adt.objectstructure.v2+xml',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/programs/includes/zprog_i01/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetFunctionModuleSignature',
      variant: 'cloud',
      stand: 'recording',
      args: { function_module_name: 'Z_FG_RUN', function_group_name: 'ZFG' },
      answers: [MODULE_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fg_run/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetFunctionModuleBody',
      variant: 'cloud',
      stand: 'recording',
      args: { function_module_name: 'Z_FG_RUN', function_group_name: 'ZFG' },
      answers: [MODULE_SOURCE],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/functions/groups/zfg/fmodules/z_fg_run/source/main?version=active',
          headers: {
            Accept: 'text/plain',
          },
          body: undefined,
        },
      ],
    },
  ]);
});
