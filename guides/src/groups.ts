/**
 * The tool hints' groups (spec §7): one set of object-class groups for
 * every server kind, each with its title, its line in the index and its
 * handwritten text — one for the core names (core and tiny), one for the
 * compact names, where one `Handler*` tool serves every object type
 * through its `object_type`.
 */

import type { SetText, ToolNames } from './pages.js';
import { CDS_UNIT_TEST_CREATE, SQL_READ, TABLE_READ } from './pageTools.js';
import { cdsText as compactCds } from './texts/compact/cds.js';
import { classInterfaceText as compactClassInterface } from './texts/compact/classInterface.js';
import { ddicText as compactDdic } from './texts/compact/ddic.js';
import { debuggerText as compactDebugger } from './texts/compact/debugger.js';
import { functionText as compactFunction } from './texts/compact/function.js';
import { packageText as compactPackage } from './texts/compact/package.js';
import { programIncludeText as compactProgramInclude } from './texts/compact/programInclude.js';
import { rapText as compactRap } from './texts/compact/rap.js';
import { runtimeTraceText as compactRuntimeTrace } from './texts/compact/runtimeTrace.js';
import { scriptsResourcesText as compactScriptsResources } from './texts/compact/scriptsResources.js';
import { searchText as compactSearch } from './texts/compact/search.js';
import {
  adobeFormCallersText as compactAdobeFormCallers,
  adobeFormReadText as compactAdobeFormRead,
  adobeFormWriteText as compactAdobeFormWrite,
  textsText as compactTexts,
} from './texts/compact/texts.js';
import { transportText as compactTransport } from './texts/compact/transport.js';
import { cdsText as coreCds } from './texts/core/cds.js';
import { classInterfaceText as coreClassInterface } from './texts/core/classInterface.js';
import { ddicText as coreDdic } from './texts/core/ddic.js';
import { debuggerText as coreDebugger } from './texts/core/debugger.js';
import { functionText as coreFunction } from './texts/core/function.js';
import { packageText as corePackage } from './texts/core/package.js';
import { programIncludeText as coreProgramInclude } from './texts/core/programInclude.js';
import { rapText as coreRap } from './texts/core/rap.js';
import { runtimeTraceText as coreRuntimeTrace } from './texts/core/runtimeTrace.js';
import { scriptsResourcesText as coreScriptsResources } from './texts/core/scriptsResources.js';
import { searchText as coreSearch } from './texts/core/search.js';
import {
  adobeFormCallersText as coreAdobeFormCallers,
  adobeFormReadText as coreAdobeFormRead,
  adobeFormWriteText as coreAdobeFormWrite,
  textsText as coreTexts,
} from './texts/core/texts.js';
import { transportText as coreTransport } from './texts/core/transport.js';

/** The groups of the tool hints, in listing order. */
export const TOOL_GROUPS = [
  'class-interface',
  'program-include',
  'function',
  'cds',
  'ddic',
  'texts',
  'rap',
  'package',
  'transport',
  'search',
  'debugger',
  'runtime-trace',
  'scripts-resources',
] as const;

/** One group of the tool hints. */
export type ToolGroup = (typeof TOOL_GROUPS)[number];

/**
 * A paragraph of a tool hint shown only where every tool it needs is
 * served, and every library script it names (`<group>/<name>`) is served
 * by the library beside the guides.
 */
export interface HintExtra {
  readonly text: SetText;
  readonly needs: readonly ToolNames[];
  readonly scripts?: readonly string[];
}

/** A tool hint's words: its title, its line in the index and its text per set. */
export interface HintText {
  readonly title: string;
  readonly summary: string;
  /** The text on core and tiny, which serve the core names. */
  readonly core: string;
  /** The text on compact. */
  readonly compact: string;
  /** Paragraphs after the text, each where its tools are served. */
  readonly extras?: readonly HintExtra[];
}

const TABLE_ROWS: HintExtra = {
  text: "Data: the table read returns a table's or a view's rows.",
  needs: [TABLE_READ],
};

export const TOOL_HINTS: Readonly<Record<ToolGroup, HintText>> = {
  'class-interface': {
    title: 'Classes and interfaces',
    summary:
      'Classes and interfaces (CLAS, INTF): read, change, test, check, activate.',
    core: coreClassInterface,
    compact: compactClassInterface,
    extras: [
      {
        text: "A class enhancement's code (its pre-, post- and overwrite methods, its added methods) is spread over its includes: `mcp-abap://library/workaround/read-class-enhancement.js` reads every include of it, by the enhancement's name or by the class.",
        needs: [],
        scripts: ['workaround/read-class-enhancement'],
      },
    ],
  },
  'program-include': {
    title: 'Programs and includes',
    summary:
      'Programs and includes (PROG): read, change, check, activate, text elements.',
    core: coreProgramInclude,
    compact: compactProgramInclude,
  },
  function: {
    title: 'Function groups and function modules',
    summary:
      'Function groups and modules (FUGR): read, change, test, check, activate.',
    core: coreFunction,
    compact: compactFunction,
  },
  cds: {
    title: 'CDS views and metadata extensions',
    summary:
      'CDS views and metadata extensions (DDLS, DDLX): read, change, test, read data.',
    core: coreCds,
    compact: compactCds,
    extras: [
      {
        // Where the set creates a CDS unit test: compact's development and
        // full, never compact-ro; core names its own tools in its text.
        text: '`HandlerWrite` `create` of a `CDS_UNIT_TEST` creates its class alone; then `lock` the class (`object_type: CLASS`), `update` the `CDS_UNIT_TEST` with its tests (`test_class_source`) and the `lock_handle`, `unlock`, and `activate` the class, each a call of its own. Many tests go as one batch per step: the creates in one, the locks in the next, then the updates, the unlocks, the activations.',
        needs: [CDS_UNIT_TEST_CREATE],
      },
      TABLE_ROWS,
      {
        text: "An ABAP SQL SELECT reads a view's chosen columns and rows, its associations' fields included.",
        needs: [SQL_READ],
      },
    ],
  },
  ddic: {
    title: 'Dictionary objects',
    summary:
      'Dictionary (TABL, TTYP, DTEL, DOMA, type groups): read, change, activate together, read data.',
    core: coreDdic,
    compact: compactDdic,
    extras: [
      TABLE_ROWS,
      {
        text: "An ABAP SQL SELECT reads chosen columns and rows, joins included. Customizing kept in plain tables is read the same way: find the table behind the setting (its structure, where it is used), then select its rows; they are the logon client's.",
        needs: [SQL_READ],
      },
    ],
  },
  texts: {
    title: 'SAPscript texts',
    summary:
      'SAPscript texts (forms, styles, standard texts, document long texts): read headers and lines.',
    core: coreTexts,
    compact: compactTexts,
    extras: [
      {
        text: { core: coreAdobeFormRead, compact: compactAdobeFormRead },
        needs: [
          {
            core: 'GetAdobeForm',
            compact: 'HandlerRead',
            compactValue: 'ADOBE_FORM',
          },
        ],
      },
      {
        text: { core: coreAdobeFormCallers, compact: compactAdobeFormCallers },
        needs: [
          {
            core: 'GetAdobeForm',
            compact: 'HandlerRead',
            compactValue: 'ADOBE_FORM',
          },
          {
            core: 'SearchSource',
            compact: 'HandlerSearch',
            compactValue: 'search_source',
          },
        ],
      },
      {
        text: { core: coreAdobeFormWrite, compact: compactAdobeFormWrite },
        needs: [
          {
            core: 'UpdateAdobeForm',
            compact: 'HandlerWrite',
            compactValue: 'update',
            compactPart: 'ADOBE_FORM',
            compactField: 'object_type',
          },
        ],
      },
    ],
  },
  rap: {
    title: 'RAP: behavior definitions and services',
    summary:
      'RAP business objects and services (BDEF, SRVD, SRVB): create, change, activate, publish.',
    core: coreRap,
    compact: compactRap,
  },
  package: {
    title: 'Packages and abapGit',
    summary: 'Packages (DEVC): contents, the tree, abapGit repositories.',
    core: corePackage,
    compact: compactPackage,
  },
  transport: {
    title: 'Transports',
    summary:
      'Transport requests and tasks: create, read, add and move objects.',
    core: coreTransport,
    compact: compactTransport,
  },
  search: {
    title: 'Search and where-used',
    summary:
      'Find objects by name or source text, and where an object is used.',
    core: coreSearch,
    compact: compactSearch,
  },
  debugger: {
    title: 'The debugger',
    summary:
      'The ABAP and AMDP debugger: breakpoints, listen, step, variables.',
    core: coreDebugger,
    compact: compactDebugger,
  },
  'runtime-trace': {
    title: 'Runs, profiler traces and dumps',
    summary: 'Run a class or report, profiler traces and short dumps.',
    core: coreRuntimeTrace,
    compact: compactRuntimeTrace,
  },
  'scripts-resources': {
    title: 'Scripts, resources and sessions',
    summary:
      'Script runs, resources, background runs and sessions: the tools a script works with.',
    core: coreScriptsResources,
    compact: compactScriptsResources,
  },
};
