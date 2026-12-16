/**
 * The tools the use cases and workarounds name, on each set: a page names
 * one only where this server serves it (`pages.ts`). Every name is checked
 * against the tool sets (`pages.test.ts`).
 */
import type { Link, ToolNames } from './pages.js';

/** A tool link; on compact with a value and, where given, a part (`HandlerGet` `PACKAGE` `contents`). */
function tool(
  core: string | undefined,
  compact: string | undefined,
  compactValue?: string,
  compactPart?: string,
): { readonly tool: ToolNames } {
  return {
    tool: {
      ...(core === undefined ? {} : { core }),
      ...(compact === undefined ? {} : { compact }),
      ...(compactValue === undefined ? {} : { compactValue }),
      ...(compactPart === undefined ? {} : { compactPart }),
    },
  };
}

export const RUN_CLASS = tool('RuntimeRunClass', 'HandlerProfileRun', 'CLASS');
export const RUN_PROGRAM = tool(
  'RuntimeRunProgram',
  'HandlerProfileRun',
  'PROGRAM',
);
/** A run of a class or of a report. */
export const RUN_ANY: Link = { anyOf: [RUN_CLASS, RUN_PROGRAM] };
/** The version history of an object (core only: compact has no version tool). */
export const VERSIONS = tool('GetObjectVersions', undefined);
export const CREATE_CLASS = tool('CreateClass', 'HandlerCreate', 'CLASS');
export const UPDATE_CLASS = tool('UpdateClass', 'HandlerUpdate', 'CLASS');
export const LOCK_CLASS = tool(undefined, 'HandlerLock', 'CLASS');
export const ACTIVATE_CLASS = tool('ActivateClass', 'HandlerActivate', 'CLASS');
export const DELETE_CLASS = tool('DeleteClass', 'HandlerDelete', 'CLASS');
/** A table's field list: on compact, `HandlerGet` on a table (part fields). */
export const TABLE_FIELDS = tool('GetDdicFields', 'HandlerGet', 'TABLE');
/** A program's text elements: text symbols, selection texts, headings. */
export const PROGRAM_TEXTS = tool(
  'GetTextElements',
  'HandlerGet',
  'PROGRAM_TEXT_ELEMENTS',
);
export const LOCK = tool(undefined, 'HandlerLock');
export const UPDATE = tool(undefined, 'HandlerUpdate');
/** A write of the source of some object, on core one tool per type. */
export const WRITE_ANY: Link = {
  anyOf: [
    'UpdateClass',
    'UpdateInterface',
    'UpdateProgram',
    'UpdateInclude',
    'UpdateFunctionModule',
    'UpdateDdl',
    'UpdateTable',
    'UpdateStructure',
    'UpdateDataElement',
    'UpdateDomain',
    'UpdateBehaviorDefinition',
  ]
    .map((core): Link => tool(core, undefined))
    .concat([UPDATE]),
};
export const WHERE_USED = tool('GetWhereUsed', 'HandlerSystem', 'where_used');
export const SEARCH_SOURCE = tool(
  'SearchSource',
  'HandlerSystem',
  'search_source',
);
export const SEARCH_OBJECT = tool(
  'SearchObject',
  'HandlerSystem',
  'search_object',
);
export const DUMPS = tool('RuntimeListFeeds', 'HandlerDumpList');
export const DUMP = tool('RuntimeGetDumpById', 'HandlerDumpView');
export const BREAKPOINTS = tool(
  'DebugSetBreakpoints',
  'HandlerDebugBreakpoints',
);
export const LISTEN = tool(
  'DebugStartListener',
  'HandlerDebugSession',
  'listen',
);
export const DEBUG_WAIT = tool('DebugWait', undefined);
export const STACK = tool('DebugGetStack', 'HandlerDebugMaintain', 'getStack');
export const VARIABLES = tool(
  'DebugGetVariables',
  'HandlerDebugMaintain',
  'getVariables',
);
export const DEBUG_STEP = tool('DebugStep', 'HandlerDebugStep');
/** Ends debugging: core stops the debugger, compact ends the debug state. */
export const DEBUG_END = tool('DebugStop', 'HandlerDebugSession', 'end');
export const ATTACH = tool(undefined, 'HandlerDebugSession', 'attach');
export const TRACES = tool(
  'RuntimeListProfilerTraceFiles',
  'HandlerProfileList',
);
export const TRACE_VIEW = tool(
  'RuntimeAnalyzeProfilerTrace',
  'HandlerProfileView',
);
export const UNIT_TEST = tool('RunUnitTest', 'HandlerUnitTestRun');
export const ACTIVATE_GROUP = tool('ActivateObjects', 'HandlerActivate');
export const TRANSPORTS = tool('ListTransports', 'HandlerSystem', 'transports');
export const BINDING_TYPES = tool(
  'ListServiceBindingTypes',
  'HandlerServiceBindingListTypes',
);
export const CREATE_BDEF = tool(
  'CreateBehaviorDefinition',
  'HandlerCreate',
  'BEHAVIOR_DEFINITION',
);
export const CREATE_SRVD = tool(
  'CreateServiceDefinition',
  'HandlerCreate',
  'SERVICE_DEFINITION',
);
export const CREATE_SRVB = tool(
  'CreateServiceBinding',
  'HandlerCreate',
  'SERVICE_BINDING',
);
export const PUBLISH_SRVB = tool(
  'UpdateServiceBinding',
  'HandlerUpdate',
  'SERVICE_BINDING',
);
/** A table's rows. */
export const TABLE_READ: ToolNames = {
  core: 'GetTableContents',
  compact: 'HandlerGetData',
  compactProperty: 'object_name',
};
/** An ABAP SQL SELECT: on compact, `HandlerGetData` with `sql_query`. */
export const SQL_READ: ToolNames = {
  core: 'GetSqlQuery',
  compact: 'HandlerGetData',
  compactProperty: 'sql_query',
};
