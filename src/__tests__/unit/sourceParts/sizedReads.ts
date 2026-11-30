/**
 * The 17 source reads that answer `part: "size"` (spec §5.2), each with the
 * arguments of one call and the ADT address of the source it reads: what the
 * whole-read pins (`wholeReadsUnchanged.test.ts`) and the size tests
 * (`sizePart.test.ts`) run.
 */

import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { corpusBody } from '../../helpers/adtCorpus';

export interface SizedRead {
  readonly tool: string;
  readonly args: ToolArgs;
  /** The source's ADT address, as the read's one GET sends it. */
  readonly address: string;
  /** SAP's answers to what the read sends before its source GET (a module's metadata). */
  readonly before?: readonly { status: number; data: string }[];
}

const ADT = '/sap/bc/adt';

export const SIZED_READS: readonly SizedRead[] = [
  {
    tool: 'GetClass',
    args: { class_name: 'ZCL_SP' },
    address: `${ADT}/oo/classes/zcl_sp/source/main`,
  },
  {
    tool: 'GetLocalTypes',
    args: { class_name: 'ZCL_SP' },
    address: `${ADT}/oo/classes/zcl_sp/includes/implementations`,
  },
  {
    tool: 'GetLocalDefinitions',
    args: { class_name: 'ZCL_SP' },
    address: `${ADT}/oo/classes/zcl_sp/includes/definitions`,
  },
  {
    tool: 'GetLocalMacros',
    args: { class_name: 'ZCL_SP' },
    address: `${ADT}/oo/classes/zcl_sp/includes/macros`,
  },
  {
    tool: 'GetLocalTestClass',
    args: { class_name: 'ZCL_SP' },
    address: `${ADT}/oo/classes/zcl_sp/includes/testclasses`,
  },
  {
    tool: 'GetInterface',
    args: { interface_name: 'ZIF_SP' },
    address: `${ADT}/oo/interfaces/zif_sp/source/main`,
  },
  {
    tool: 'GetProgram',
    args: { program_name: 'ZSP_PROG' },
    address: `${ADT}/programs/programs/zsp_prog/source/main`,
  },
  {
    tool: 'GetInclude',
    args: { include_name: 'ZSP_INCL' },
    address: `${ADT}/programs/includes/zsp_incl/source/main`,
  },
  {
    tool: 'GetFunctionModule',
    args: {
      function_module_name: 'Z_MCP_SHR_FM',
      function_group_name: 'ZMCP_SHR_FGRP',
    },
    address: `${ADT}/functions/groups/zmcp_shr_fgrp/fmodules/z_mcp_shr_fm/source/main`,
    // The module's metadata first: it names the group that holds it.
    before: [
      {
        status: 200,
        data: corpusBody(
          'read-metadata-function-module--01-fmodules-zmcpshrfm',
        ),
      },
    ],
  },
  {
    tool: 'GetFunctionInclude',
    args: { function_group_name: 'ZSP_FG', include_name: 'LZSP_FGF01' },
    address: `${ADT}/functions/groups/zsp_fg/includes/lzsp_fgf01/source/main`,
  },
  {
    tool: 'GetDdl',
    args: { ddl_name: 'ZSP_DDL' },
    address: `${ADT}/ddic/ddl/sources/zsp_ddl/source/main`,
  },
  {
    tool: 'GetBehaviorDefinition',
    args: { behavior_definition_name: 'ZSP_BDEF' },
    address: `${ADT}/bo/behaviordefinitions/zsp_bdef/source/main`,
  },
  {
    tool: 'GetBehaviorImplementation',
    args: { behavior_implementation_name: 'ZBP_SP' },
    address: `${ADT}/oo/classes/zbp_sp/source/main`,
  },
  {
    tool: 'GetServiceDefinition',
    args: { service_definition_name: 'ZSP_SRVD' },
    address: `${ADT}/ddic/srvd/sources/zsp_srvd/source/main`,
  },
  {
    tool: 'GetMetadataExtension',
    args: { metadata_extension_name: 'ZSP_DDLX' },
    address: `${ADT}/ddic/ddlx/sources/zsp_ddlx/source/main`,
  },
  {
    tool: 'GetTable',
    args: { table_name: 'ZSP_TAB' },
    address: `${ADT}/ddic/tables/zsp_tab/source/main`,
  },
  {
    tool: 'GetStructure',
    args: { structure_name: 'ZSP_STRU' },
    address: `${ADT}/ddic/structures/zsp_stru/source/main`,
  },
];

/** The source every case's GET answers: two lines, CRLF and LF. */
export const SIZED_SOURCE = 'LINE ONE.\r\nLINE TWO.\n';
