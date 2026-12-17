/**
 * The granular reads, pinned (granular reads spec 2026-12-17): each tool's
 * whole recorded request list on `recordingConnection` with real
 * adt-clients code and the shipped analyzer — a class's outline and its
 * source; a program's outline and the includes holding its events; a form
 * located through the navigation envelope; a program's main source alone; a
 * function module's source alone.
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
/** A navigation's answer: where SAP places the form. */
const placed = (include: string, line: number) =>
  `HTTP/1.1 200 OK\r\ncontent-type: application/xml\r\n\r\n<?xml version="1.0" encoding="utf-8"?><adtcore:objectReference adtcore:uri="${include}#start=${line},5" xmlns:adtcore="http://www.sap.com/adt/core"/>`;
/** The navigation envelope's answer, one part per form navigated. */
const envelope = (...parts: string[]) => ({
  status: 200,
  data: `${parts.map((part) => `--answer\r\nContent-Type: application/http\r\n\r\n${part}\r\n`).join('')}--answer--\r\n`,
  headers: { 'content-type': 'multipart/mixed; boundary=answer' },
});
const PROGRAM = '/sap/bc/adt/programs/programs/zprog/source/main';
const INCLUDE = '/sap/bc/adt/programs/includes/zprog_i01/source/main';
/** Both forms of the program: CALC in the main source, INC_FORM in its include. */
const BOTH_FORMS = envelope(placed(PROGRAM, 23), placed(INCLUDE, 1));
const INC_FORM = envelope(placed(INCLUDE, 1));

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
      answers: [PROGRAM_OUTLINE, BOTH_FORMS, PROGRAM_SOURCE, INCLUDE_SOURCE],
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
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_8c462b53-2451-45d4-ae26-32c0af562f87',
            Accept: 'multipart/mixed',
          },
          body: '--batch_8c462b53-2451-45d4-ae26-32c0af562f87\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nPOST /sap/bc/adt/navigation/target?uri=%2Fsap%2Fbc%2Fadt%2Fprograms%2Fprograms%2Fzprog%2Fsource%2Fmain%23type%3DPROG%252FPU%3Bname%3DCALC HTTP/1.1\r\nAccept: application/xml\r\n\r\n\r\n--batch_8c462b53-2451-45d4-ae26-32c0af562f87\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nPOST /sap/bc/adt/navigation/target?uri=%2Fsap%2Fbc%2Fadt%2Fprograms%2Fincludes%2Fzprog_i01%2Fsource%2Fmain%3Fcontext%3D%252fsap%252fbc%252fadt%252fprograms%252fprograms%252fzprog%23type%3DPROG%252FPU%3Bname%3DINC_FORM HTTP/1.1\r\nAccept: application/xml\r\n\r\n\r\n\r\n--batch_8c462b53-2451-45d4-ae26-32c0af562f87--\r\n',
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
      answers: [PROGRAM_OUTLINE, INC_FORM, INCLUDE_SOURCE],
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
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_93878851-9b92-4e89-a3d9-ab007346c089',
            Accept: 'multipart/mixed',
          },
          body: '--batch_93878851-9b92-4e89-a3d9-ab007346c089\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nPOST /sap/bc/adt/navigation/target?uri=%2Fsap%2Fbc%2Fadt%2Fprograms%2Fincludes%2Fzprog_i01%2Fsource%2Fmain%3Fcontext%3D%252fsap%252fbc%252fadt%252fprograms%252fprograms%252fzprog%23type%3DPROG%252FPU%3Bname%3DINC_FORM HTTP/1.1\r\nAccept: application/xml\r\n\r\n\r\n\r\n--batch_93878851-9b92-4e89-a3d9-ab007346c089--\r\n',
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
      answers: [PROGRAM_OUTLINE, BOTH_FORMS, PROGRAM_SOURCE, INCLUDE_SOURCE],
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
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_6fa1fcf3-1d7b-4e41-a499-0099f39b58fd',
            Accept: 'multipart/mixed',
          },
          body: '--batch_6fa1fcf3-1d7b-4e41-a499-0099f39b58fd\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nPOST /sap/bc/adt/navigation/target?uri=%2Fsap%2Fbc%2Fadt%2Fprograms%2Fprograms%2Fzprog%2Fsource%2Fmain%23type%3DPROG%252FPU%3Bname%3DCALC HTTP/1.1\r\nAccept: application/xml\r\n\r\n\r\n--batch_6fa1fcf3-1d7b-4e41-a499-0099f39b58fd\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nPOST /sap/bc/adt/navigation/target?uri=%2Fsap%2Fbc%2Fadt%2Fprograms%2Fincludes%2Fzprog_i01%2Fsource%2Fmain%3Fcontext%3D%252fsap%252fbc%252fadt%252fprograms%252fprograms%252fzprog%23type%3DPROG%252FPU%3Bname%3DINC_FORM HTTP/1.1\r\nAccept: application/xml\r\n\r\n\r\n\r\n--batch_6fa1fcf3-1d7b-4e41-a499-0099f39b58fd--\r\n',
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
      answers: [PROGRAM_OUTLINE, INC_FORM, INCLUDE_SOURCE],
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
          method: 'POST',
          url: '/sap/bc/adt/communication/batch',
          headers: {
            'Content-Type':
              'multipart/mixed; boundary=batch_077717a4-0a68-48c6-ab33-47a52162871f',
            Accept: 'multipart/mixed',
          },
          body: '--batch_077717a4-0a68-48c6-ab33-47a52162871f\r\nContent-Type: application/http\r\ncontent-transfer-encoding: binary\r\n\r\nPOST /sap/bc/adt/navigation/target?uri=%2Fsap%2Fbc%2Fadt%2Fprograms%2Fincludes%2Fzprog_i01%2Fsource%2Fmain%3Fcontext%3D%252fsap%252fbc%252fadt%252fprograms%252fprograms%252fzprog%23type%3DPROG%252FPU%3Bname%3DINC_FORM HTTP/1.1\r\nAccept: application/xml\r\n\r\n\r\n\r\n--batch_077717a4-0a68-48c6-ab33-47a52162871f--\r\n',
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
