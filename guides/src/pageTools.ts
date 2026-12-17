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
/** The includes a program is made of; on compact, the structure of a program. */
export const PROGRAM_INCLUDES = tool(
  'GetIncludesList',
  'HandlerGetPartial',
  'PROGRAM',
);
/** The structure of a program: counts by type and include, its elements. */
export const PROGRAM_OUTLINE = tool(
  'GetObjectOutline',
  'HandlerGetPartial',
  'PROGRAM',
);
/** The structure of a class. */
export const CLASS_OUTLINE = tool(
  'GetObjectOutline',
  'HandlerGetPartial',
  'CLASS',
);
/** The structure of a function group. */
export const FUNCTION_GROUP_OUTLINE = tool(
  'GetObjectOutline',
  'HandlerGetPartial',
  'FUNCTION_GROUP',
);
/** The chosen parts of a program's source. */
export const PROGRAM_PART = tool(
  'GetSourcePart',
  'HandlerGetPartial',
  'PROGRAM',
);
/** The chosen parts of an include's source. */
export const INCLUDE_PART = tool(
  'GetSourcePart',
  'HandlerGetPartial',
  'INCLUDE',
);
/** The chosen methods or parts of a class's source. */
export const CLASS_PART = tool('GetSourcePart', 'HandlerGetPartial', 'CLASS');
/** A range of a function module's source. */
export const FUNCTION_MODULE_PART = tool(
  'GetSourcePart',
  'HandlerGetPartial',
  'FUNCTION_MODULE',
);
/** The chosen parts of any source a step reads in parts: a class's, a program's, an include's, a function module's. */
export const SOURCE_PARTS: readonly Link[] = [
  CLASS_PART,
  PROGRAM_PART,
  INCLUDE_PART,
  FUNCTION_MODULE_PART,
];
/**
 * A granular read: on core its own tool, on compact `HandlerGetPartial` on
 * `type` with `list` or `read` set to `value`, named as
 * `` `HandlerGetPartial` `PROGRAM` list `EVENTS` ``.
 */
function unit(
  core: string,
  type: string,
  field: 'list' | 'read',
  value: string,
): { readonly tool: ToolNames } {
  return {
    tool: {
      core,
      compact: 'HandlerGetPartial',
      compactValue: type,
      compactPart: value,
      compactField: field,
    },
  };
}

/** A class's own methods by name, with the lines of their definition and implementation. */
export const LIST_CLASS_METHODS = unit(
  'ListClassMethods',
  'CLASS',
  'list',
  'METHODS',
);
/** A class's definition alone. */
export const CLASS_DEFINITION = unit(
  'GetClassDefinition',
  'CLASS',
  'read',
  'CLASS_DEFINITION',
);
/** One method's declaration. */
export const METHOD_SIGNATURE = unit(
  'GetMethodSignature',
  'CLASS',
  'read',
  'METHOD_DEFINITION',
);
/** One method's implementation. */
export const METHOD_BODY = unit(
  'GetMethodBody',
  'CLASS',
  'read',
  'METHOD_BODY',
);
/** A program's event blocks by name, with their include and lines. */
export const LIST_EVENTS = unit(
  'ListProgramEvents',
  'PROGRAM',
  'list',
  'EVENTS',
);
/** A program's forms by name, with their include and lines. */
export const LIST_FORMS = unit('ListProgramForms', 'PROGRAM', 'list', 'FORMS');
/** A program's main source, its includes unexpanded. */
export const PROGRAM_MAIN = unit(
  'GetProgramMain',
  'PROGRAM',
  'read',
  'MAIN_PROGRAM',
);
/** One event block. */
export const EVENT_BODY = unit('GetEventBody', 'PROGRAM', 'read', 'EVENT_BODY');
/** One form. */
export const FORM_BODY = unit('GetFormBody', 'PROGRAM', 'read', 'FORM_BODY');
/** A function module's parameters. */
export const FUNCTION_MODULE_SIGNATURE = unit(
  'GetFunctionModuleSignature',
  'FUNCTION_MODULE',
  'read',
  'FUNCTION_MODULE_SIGNATURE',
);
/** A function module's source. */
export const FUNCTION_MODULE_BODY = unit(
  'GetFunctionModuleBody',
  'FUNCTION_MODULE',
  'read',
  'FUNCTION_MODULE_BODY',
);
/** The lists that name a class's methods and a program's events and forms. */
export const UNIT_LISTS: readonly Link[] = [
  LIST_CLASS_METHODS,
  LIST_EVENTS,
  LIST_FORMS,
];
/** The reads of one method, event, form or function module by its name. */
export const UNIT_READS: readonly Link[] = [
  METHOD_BODY,
  EVENT_BODY,
  FORM_BODY,
  FUNCTION_MODULE_BODY,
];
export const READ_PROGRAM = tool('GetProgram', 'HandlerGet', 'PROGRAM');
export const READ_INCLUDE = tool('GetInclude', 'HandlerGet', 'INCLUDE');
export const READ_CLASS = tool('GetClass', 'HandlerGet', 'CLASS');
export const READ_FUNCTION_MODULE = tool(
  'GetFunctionModule',
  'HandlerGet',
  'FUNCTION_MODULE',
);
/** The includes of a function group: its global data, its forms. */
export const FUNCTION_GROUP_INCLUDES = tool(
  'ListFunctionGroupIncludes',
  'HandlerGetPartial',
  'FUNCTION_GROUP',
);
/** A function include's source (core only: compact reads none alone). */
export const READ_FUNCTION_INCLUDE = tool('GetFunctionInclude', undefined);
/** The profiler's trace parameters (compact: the schedule answers the profiler id a run takes). */
export const PROFILE_SCHEDULE = tool(undefined, 'HandlerProfileSchedule');
/** A run under the profiler (compact: with the scheduled profiler id). */
export const PROFILE_RUN = tool(undefined, 'HandlerProfileRun');
/** The objects of a package, one level: on compact, `HandlerGet` `PACKAGE` with part `contents`. */
export const PACKAGE_CONTENTS = tool(
  'GetPackageContents',
  'HandlerGet',
  'PACKAGE',
  'contents',
);
/** The objects a transport request holds. */
export const TRANSPORT_OBJECTS = tool(
  'ReadTransportObjects',
  'HandlerGet',
  'TRANSPORT',
);
export const TRANSPORT_CREATE = tool(
  'CreateTransport',
  'HandlerTransportCreate',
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
/** The model's run of a script (compact `HandlerScriptRun`). */
export const RUN_SCRIPT = tool('RunScript', 'HandlerScriptRun');
/** A run read by its handle, while it runs or once it ended. */
export const GET_SCRIPT_RUN = tool('GetScriptRun', 'HandlerScriptGet');
export const STOP_SCRIPT = tool('StopScript', 'HandlerScriptStop');
export const WRITE_RESOURCE = tool('WriteResource', 'WriteResource');
export const LIST_RESOURCES = tool('ListResources', 'ListResources');
export const READ_RESOURCE = tool('ReadResource', 'ReadResource');
