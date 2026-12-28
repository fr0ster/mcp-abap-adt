/**
 * The tools the use cases and workarounds name, on each set: a page names
 * one only where this server serves it (`pages.ts`). Every name is checked
 * against the tool sets (`pages.test.ts`).
 */
import type { Link, ToolNames } from './pages.js';

/** A tool link; on compact with a value and, where given, a part (`HandlerRead` `PACKAGE` `contents`). */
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

/** A run of `target` (compact `HandlerRun` `run` with that `object_type`). */
function run(core: string, target: 'CLASS' | 'PROGRAM') {
  return {
    tool: {
      core,
      compact: 'HandlerRun',
      compactValue: 'run',
      compactPart: target,
      compactField: 'object_type',
    },
  } as const;
}

export const RUN_CLASS = run('RuntimeRunClass', 'CLASS');
export const RUN_PROGRAM = run('RuntimeRunProgram', 'PROGRAM');
/** A run of a class or of a report. */
export const RUN_ANY: Link = { anyOf: [RUN_CLASS, RUN_PROGRAM] };
export const VERSIONS = tool(
  'GetObjectVersions',
  'HandlerRead',
  undefined,
  'versions',
);
/** A HandlerWrite action on a class: `` `HandlerWrite` `create` object_type `CLASS` ``. */
function classWrite(
  core: string | undefined,
  action: string,
): { readonly tool: ToolNames } {
  return {
    tool: {
      ...(core === undefined ? {} : { core }),
      compact: 'HandlerWrite',
      compactValue: action,
      compactPart: 'CLASS',
      compactField: 'object_type',
    },
  };
}

export const CREATE_CLASS = classWrite('CreateClass', 'create');
export const UPDATE_CLASS = classWrite('UpdateClass', 'update');
export const LOCK_CLASS = classWrite(undefined, 'lock');
export const ACTIVATE_CLASS = classWrite('ActivateClass', 'activate');
export const DELETE_CLASS = classWrite('DeleteClass', 'delete');
/** A table's field list: on compact, `HandlerRead` on a table (part fields). */
export const TABLE_FIELDS = tool('GetDdicFields', 'HandlerRead', 'TABLE');
export const WHERE_USED = tool('GetWhereUsed', 'HandlerSearch', 'where_used');
/** The lines of usages already listed: where-used with its `object_identifiers`. */
export const USAGE_LINES = {
  tool: { ...WHERE_USED.tool, compactProperty: 'object_identifiers' },
} as const;
/** A source search; with `objects`, in the objects named and their includes. */
export const SEARCH_SOURCE = tool(
  'SearchSource',
  'HandlerSearch',
  'search_source',
);
export const SEARCH_OBJECT = tool(
  'SearchObject',
  'HandlerSearch',
  'search_object',
);
export const DUMPS = tool('RuntimeListFeeds', 'HandlerFeed', 'list');
/**
 * SAPscript texts read from their tables and decoded: no data tool (owner,
 * 2026-12-24). Compact reads them with `HandlerRead`, `object_type` `FORM`,
 * `STYLE`, `STANDARD_TEXT` or `LONG_TEXT`: served where one of them is, so
 * the READ_TEXT fallback stays where all four are denied or left out.
 */
export const LONG_TEXT: Link = {
  anyOf: (['FORM', 'STYLE', 'STANDARD_TEXT', 'LONG_TEXT'] as const).map(
    (type) => tool('GetLongText', 'HandlerRead', type),
  ),
};
/**
 * Application logs read from their tables and decoded: no data tool, as
 * the long texts. Compact reads them with `HandlerRead`, `object_type`
 * `APPLICATION_LOG`.
 */
export const APPLICATION_LOG = tool(
  'GetApplicationLog',
  'HandlerRead',
  'APPLICATION_LOG',
);
/**
 * A program's variants read from their tables and decoded: no data tool, as
 * the application logs. Compact reads them with `HandlerRead`, `object_type`
 * `PROGRAM_VARIANT`.
 */
export const PROGRAM_VARIANT = tool(
  'GetProgramVariant',
  'HandlerRead',
  'PROGRAM_VARIANT',
);
export const UNIT_TEST = tool('RunUnitTest', 'HandlerRun', 'unit_run');
/** The chosen parts of a program's source. */
export const PROGRAM_PART = tool(
  'GetSourcePart',
  'HandlerRead',
  'PROGRAM',
  'elements',
);
/** The chosen parts of an include's source. */
export const INCLUDE_PART = tool(
  'GetSourcePart',
  'HandlerRead',
  'INCLUDE',
  'elements',
);
/** The outline of any object a source is read of. */
export const OUTLINE = tool(
  'GetObjectOutline',
  'HandlerRead',
  undefined,
  'outline',
);
/** A class's whole source. */
export const READ_CLASS = tool('GetClass', 'HandlerRead', 'CLASS');
/** What records reads and sends them in one request; on compact their answers are a read of their own. */
export const READ_ENVELOPE: readonly Link[] = [
  tool('CreateReadEnvelope', 'HandlerBatch', 'begin'),
  tool('ExecuteReadEnvelope', 'HandlerBatch', 'end'),
  // Core's send answers; compact reads the answers apart.
  {
    anyOf: [
      tool('ExecuteReadEnvelope', undefined),
      tool(undefined, 'HandlerBatch', 'answers'),
    ],
  },
];
/** The chosen methods or parts of a class's source. */
export const CLASS_PART = tool(
  'GetSourcePart',
  'HandlerRead',
  'CLASS',
  'elements',
);
/** A range of a function module's source. */
export const FUNCTION_MODULE_PART = tool(
  'GetSourcePart',
  'HandlerRead',
  'FUNCTION_MODULE',
  'elements',
);
/** The chosen parts of any source a step reads in parts: a class's, a program's, an include's, a function module's. */
export const SOURCE_PARTS: readonly Link[] = [
  CLASS_PART,
  PROGRAM_PART,
  INCLUDE_PART,
  FUNCTION_MODULE_PART,
];
/**
 * A granular read: on core its own tool, on compact `HandlerRead` part
 * `elements` on `type` with `list` or `read` set to `value`, named as
 * `` `HandlerRead` `PROGRAM` list `EVENTS` ``.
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
      compact: 'HandlerRead',
      compactValue: type,
      compactPart: value,
      compactField: field,
    },
  };
}

/** A class's definition alone. */
export const CLASS_DEFINITION = unit(
  'GetClassDefinition',
  'CLASS',
  'read',
  'CLASS_DEFINITION',
);
/** One method's implementation. */
export const METHOD_BODY = unit(
  'GetMethodBody',
  'CLASS',
  'read',
  'METHOD_BODY',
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
/** An enhancement spot: its BAdI definitions with their interfaces. */
export const ENHANCEMENT_SPOT = tool(
  'GetEnhancementSpot',
  'HandlerRead',
  'ENHANCEMENT_SPOT',
);
/** The objects of a package, one level: on compact, `HandlerRead` `PACKAGE` with part `contents`. */
export const PACKAGE_CONTENTS = tool(
  'GetPackageContents',
  'HandlerRead',
  'PACKAGE',
  'contents',
);
export const VERSION_SOURCE = tool(
  'GetObjectVersionSource',
  'HandlerRead',
  undefined,
  'version_source',
);
/** A table's rows. */
export const TABLE_READ: ToolNames = {
  core: 'GetTableContents',
  compact: 'HandlerGetData',
  compactProperty: 'object_name',
};
/** A CDS unit test's create: compact `HandlerWrite` `create`; core says its own. */
export const CDS_UNIT_TEST_CREATE: ToolNames = {
  compact: 'HandlerWrite',
  compactValue: 'create',
};
/** An ABAP SQL SELECT: on compact, `HandlerGetData` with `sql_query`. */
export const SQL_READ: ToolNames = {
  core: 'GetSqlQuery',
  compact: 'HandlerGetData',
  compactProperty: 'sql_query',
};
/** The model's run of a script (compact `HandlerScript` `run`). */
export const RUN_SCRIPT = tool('RunScript', 'HandlerScript', 'run');
/** A run read by its handle, while it runs or once it ended. */
/** The result of a run in the background. */
export const GET_BACKGROUND_RUN = tool(
  'GetBackgroundRun',
  'HandlerScript',
  'run_get',
);
export const GET_SCRIPT_RUN = tool('GetScriptRun', 'HandlerScript', 'get');
export const STOP_SCRIPT = tool('StopScript', 'HandlerScript', 'stop');
/** The resources: on compact, `HandlerResource`'s actions; a script is written with `write` (kind script). */
export const WRITE_RESOURCE = tool('WriteResource', 'HandlerResource', 'write');
export const WRITE_SCRIPT = tool('WriteScript', 'HandlerResource', 'write');
export const LIST_RESOURCES = tool('ListResources', 'HandlerResource', 'list');
export const READ_RESOURCE = tool('ReadResource', 'HandlerResource', 'read');
