/**
 * The compact tools that change nothing: those of `compactReadOnlyEntries`,
 * and the data tool `HandlerGetData`, opt-in, of `compactDataEntries`.
 *
 * **Why a group of its own, and why it matters what it imports.** Compact is a
 * different decomposition of the same surface: the operation is the tool and the
 * object moves into `object_type`. That makes the tool list small, which is the
 * point when an LLM's context is tight — but it also puts create, update and
 * delete one argument away from a read. A consumer that means to hand an agent a
 * surface which cannot change the system therefore needs more than a flag: it
 * needs a tool list assembled from modules that carry no write route at all.
 *
 * This group is that list. Its module graph reaches `compactReadRoutes` and never
 * `compactWriteRoutes`, and `compactCapabilitySplit.test.ts` asserts that of the
 * imports rather than of the intention.
 *
 * **Where the line is: whether the call changes the system.** A lock is an
 * enqueue, so it is not here. `HandlerTest`'s unit_run and `HandlerProfileRun`
 * change no repository object but they EXECUTE ABAP and leave traces, so they
 * are the other half's. `HandlerValidate` asks whether a name would be
 * admissible, `HandlerTest` runs a syntax check or ATC (its reads half) and
 * `HandlerDeletionCheck` asks whether an object can be deleted; they answer
 * without writing, so they are here.
 */

import {
  BaseHandlerGroup,
  defineTool,
  type HandlerEntry,
} from '@mcp-abap-adt/lib/handlers';
import {
  TOOL_DEFINITION as HandlerDeletionCheck_Tool,
  handleHandlerDeletionCheck,
} from './handlers/handleHandlerDeletionCheck';
import {
  TOOL_DEFINITION as HandlerFeed_Tool,
  handleHandlerFeed,
} from './handlers/handleHandlerFeed';
import {
  TOOL_DEFINITION as HandlerGet_Tool,
  handleHandlerGet,
} from './handlers/handleHandlerGet';
import {
  TOOL_DEFINITION as HandlerGetData_Tool,
  handleHandlerGetData,
} from './handlers/handleHandlerGetData';
import {
  TOOL_DEFINITION as HandlerGetPartial_Tool,
  handleHandlerGetPartial,
} from './handlers/handleHandlerGetPartial';
import {
  TOOL_DEFINITION as HandlerProfileList_Tool,
  handleHandlerProfileList,
} from './handlers/handleHandlerProfileList';
import {
  TOOL_DEFINITION as HandlerProfileView_Tool,
  handleHandlerProfileView,
} from './handlers/handleHandlerProfileView';
import {
  TOOL_DEFINITION as HandlerRepository_Tool,
  handleHandlerRepository,
} from './handlers/handleHandlerRepository';
import {
  TOOL_DEFINITION as HandlerServiceBindingListTypes_Tool,
  handleHandlerServiceBindingListTypes,
} from './handlers/handleHandlerServiceBindingListTypes';
import {
  TOOL_DEFINITION as HandlerServiceBindingValidate_Tool,
  handleHandlerServiceBindingValidate,
} from './handlers/handleHandlerServiceBindingValidate';
import {
  TOOL_DEFINITION as HandlerSystem_Tool,
  handleHandlerSystem,
} from './handlers/handleHandlerSystem';
import {
  TOOL_DEFINITION as HandlerTest_Tool,
  handleHandlerTest,
} from './handlers/handleHandlerTest';
import {
  TOOL_DEFINITION as HandlerValidate_Tool,
  handleHandlerValidate,
} from './handlers/handleHandlerValidate';
import {
  TOOL_DEFINITION as HandlerVersionHistory_Tool,
  handleHandlerVersionHistory,
} from './handlers/handleHandlerVersionHistory';

/**
 * The entries: each takes the call's context at the call, from whichever
 * registration path runs it, so no entry holds a context of its own.
 */
export function compactReadOnlyEntries(): HandlerEntry[] {
  return [
    defineTool(HandlerGet_Tool, handleHandlerGet),
    defineTool(HandlerGetPartial_Tool, handleHandlerGetPartial),
    defineTool(HandlerSystem_Tool, handleHandlerSystem),
    defineTool(HandlerRepository_Tool, handleHandlerRepository),
    defineTool(HandlerVersionHistory_Tool, handleHandlerVersionHistory),
    defineTool(HandlerValidate_Tool, handleHandlerValidate),
    defineTool(HandlerDeletionCheck_Tool, handleHandlerDeletionCheck),
    defineTool(HandlerTest_Tool, handleHandlerTest),
    defineTool(HandlerProfileList_Tool, handleHandlerProfileList),
    defineTool(HandlerProfileView_Tool, handleHandlerProfileView),
    defineTool(HandlerFeed_Tool, handleHandlerFeed),
    defineTool(
      HandlerServiceBindingListTypes_Tool,
      handleHandlerServiceBindingListTypes,
    ),
    defineTool(
      HandlerServiceBindingValidate_Tool,
      handleHandlerServiceBindingValidate,
    ),
  ];
}

export class CompactReadOnlyHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'CompactReadOnlyHandlers';

  getHandlers(): HandlerEntry[] {
    return compactReadOnlyEntries();
  }
}

/**
 * The compact data tool, `HandlerGetData`: the rows of a table or CDS view,
 * or of a freestyle `SELECT`, through ADT's data preview — the compact form
 * of `GetTableContents` and `GetSqlQuery`.
 *
 * **Opt-in**, and so not among {@link compactReadOnlyEntries}: a compact
 * binary serves it only with `--enable-data-tools` (`MCP_ENABLE_DATA_TOOLS`,
 * `enable-data-tools`), handed in as the set's `data` builder; an embedder
 * only by using this builder or {@link CompactDataHandlersGroup}. SAP API
 * Policy FAQ v1.3 (June 2026), Q33, says ADT APIs are not intended for
 * reading application tables, exporting business data or running SQL against
 * SAP systems; whether to serve it is the customer's decision.
 */
export function compactDataEntries(): HandlerEntry[] {
  return [defineTool(HandlerGetData_Tool, handleHandlerGetData)];
}

/** {@link compactDataEntries} as a group: the compact data tool, opt-in. */
export class CompactDataHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'CompactDataHandlers';

  getHandlers(): HandlerEntry[] {
    return compactDataEntries();
  }
}
