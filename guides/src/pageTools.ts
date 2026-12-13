/**
 * The tools the use cases and workarounds name, on each set: a page names
 * one only where this server serves it (`pages.ts`). Every name is checked
 * against the tool sets (`pages.test.ts`).
 */
import type { Link } from './pages.js';

/** A tool link. */
function tool(
  core: string | undefined,
  compact: string | undefined,
  compactValue?: string,
): Link {
  return {
    tool: {
      ...(core === undefined ? {} : { core }),
      ...(compact === undefined ? {} : { compact }),
      ...(compactValue === undefined ? {} : { compactValue }),
    },
  };
}

export const RUN_CLASS = tool('RuntimeRunClass', 'HandlerProfileRun', 'CLASS');
export const RUN_PROGRAM = tool(
  'RuntimeRunProgram',
  'HandlerProfileRun',
  'PROGRAM',
);
export const CREATE_CLASS = tool('CreateClass', 'HandlerCreate', 'CLASS');
export const UPDATE_CLASS = tool('UpdateClass', 'HandlerUpdate', 'CLASS');
export const ACTIVATE_CLASS = tool('ActivateClass', 'HandlerActivate', 'CLASS');
export const DELETE_CLASS = tool('DeleteClass', 'HandlerDelete', 'CLASS');
export const LOCK = tool(undefined, 'HandlerLock');
export const WHERE_USED = tool('GetWhereUsed', 'HandlerSystem', 'where_used');
export const SEARCH_SOURCE = tool(
  'SearchSource',
  'HandlerSystem',
  'search_source',
);
export const SQL = tool('GetSqlQuery', 'HandlerGetData');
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
export const PROFILE_SCHEDULE = tool(
  'RuntimeCreateProfilerTraceParameters',
  'HandlerProfileSchedule',
);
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
