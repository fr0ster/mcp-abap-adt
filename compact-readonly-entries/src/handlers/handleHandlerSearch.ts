/**
 * `HandlerSearch` (compact regroup, spec §7): the system-wide searches and
 * the repository reads in one compact tool, chosen by `action`.
 *
 * Each action is the call of exactly one full tool's entry, so that tool's
 * own schema parses the arguments it is handed (`searchTargetArgs`: the
 * compact names mapped to its). `HandlerSearch`'s own schema checks each
 * action's arguments with its target's schema before dispatch
 * (`handlerSearchDefinitionFor`), so a refused call is refused on every
 * path: no connection, nothing sent. `package_tree` with `flat` is
 * GetPackageContents' list; `browse` is the virtual folders' read
 * (GetVirtualFoldersLow), called directly.
 *
 * `background` is `HandlerSearch`'s own: the server decides it at the
 * dispatch (a listed long tool), and the target's call runs inside that run
 * or that synchronous call, on its connection. The reads with no
 * background (`isLongRead`) take none.
 */

import {
  HANDLER_SEARCH,
  handlerSearchDefinition,
  isFlatTree,
  SEARCH_ACTIONS,
  type SearchAction,
  type SearchTargetTool,
  searchTargetArgs,
  searchTargetOf,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  compactAnswer,
  defineTool,
  type HandlerContext,
  type HandlerEntry,
  type ToolArgs,
  type ToolResultLike,
} from '@mcp-abap-adt/lib/handlers';
import {
  READ_DEFINITIONS as D,
  handleDescribeByList,
  handleGetAbapKeywordDocumentation,
  handleGetAdtTypes,
  handleGetInactiveObjects,
  handleGetObjectsList,
  handleGetPackageContents,
  handleGetPackageTree,
  handleGetStructuresList,
  handleGetTypeInfo,
  handleGetVirtualFolders,
  handleGetWhereUsed,
  handleListTransports,
  handleSearchObject,
  handleSearchSource,
} from '@mcp-abap-adt/lib/handlers/read';

/** One full tool's call. */
export type SearchTarget = (
  context: HandlerContext,
  args: ToolArgs,
) => Promise<ToolResultLike>;

/** Each full tool a Search action calls, by its entry: its schema parses the call. */
const SEARCH_ENTRIES = {
  SearchSource: defineTool(D.SearchSource, handleSearchSource),
  SearchObject: defineTool(D.SearchObject, handleSearchObject),
  GetWhereUsed: defineTool(D.GetWhereUsed, handleGetWhereUsed),
  GetPackageTree: defineTool(D.GetPackageTree, handleGetPackageTree),
  GetPackageContents: defineTool(
    D.GetPackageContents,
    handleGetPackageContents,
  ),
  ListTransports: defineTool(D.ListTransports, handleListTransports),
  GetAbapKeywordDocumentation: defineTool(
    D.GetAbapKeywordDocumentation,
    handleGetAbapKeywordDocumentation,
  ),
  GetInactiveObjects: defineTool(
    D.GetInactiveObjects,
    handleGetInactiveObjects,
  ),
  GetAdtTypes: defineTool(D.GetAdtTypes, handleGetAdtTypes),
  DescribeByList: defineTool(D.DescribeByList, handleDescribeByList),
  GetStructuresList: defineTool(D.GetStructuresList, handleGetStructuresList),
  GetTypeInfo: defineTool(D.GetTypeInfo, handleGetTypeInfo),
  GetObjectsList: defineTool(D.GetObjectsList, handleGetObjectsList),
  GetVirtualFoldersLow: defineTool(
    D.GetVirtualFoldersLow,
    handleGetVirtualFolders,
  ),
} as const satisfies Readonly<Record<SearchTargetTool, HandlerEntry>>;

/** The full tools' calls, by name. */
export type SearchTargets = {
  readonly [K in keyof typeof SEARCH_ENTRIES]: SearchTarget;
};

/** Each full tool's call. */
const SEARCH_TARGETS: SearchTargets = {
  SearchSource: SEARCH_ENTRIES.SearchSource.call,
  SearchObject: SEARCH_ENTRIES.SearchObject.call,
  GetWhereUsed: SEARCH_ENTRIES.GetWhereUsed.call,
  GetPackageTree: SEARCH_ENTRIES.GetPackageTree.call,
  GetPackageContents: SEARCH_ENTRIES.GetPackageContents.call,
  ListTransports: SEARCH_ENTRIES.ListTransports.call,
  GetAbapKeywordDocumentation: SEARCH_ENTRIES.GetAbapKeywordDocumentation.call,
  GetInactiveObjects: SEARCH_ENTRIES.GetInactiveObjects.call,
  GetAdtTypes: SEARCH_ENTRIES.GetAdtTypes.call,
  DescribeByList: SEARCH_ENTRIES.DescribeByList.call,
  GetStructuresList: SEARCH_ENTRIES.GetStructuresList.call,
  GetTypeInfo: SEARCH_ENTRIES.GetTypeInfo.call,
  GetObjectsList: SEARCH_ENTRIES.GetObjectsList.call,
  GetVirtualFoldersLow: SEARCH_ENTRIES.GetVirtualFoldersLow.call,
};

export const TOOL_DEFINITION = {
  name: HANDLER_SEARCH,
  available_in: ['onprem', 'cloud'] as const,
  ...handlerSearchDefinition(),
} as const;

/** `HandlerSearch`'s arguments: `action` one of its actions, every other field as its schema typed it. */
export type HandlerSearchArgs = ToolArgs & { readonly action: SearchAction };

/** The actions whose answer keeps its structured form (`compactSearchOutputSchema`). */
const STRUCTURED: ReadonlySet<SearchAction> = new Set([
  'search_object',
  'where_used',
]);

/**
 * The actions that came from HandlerSystem and HandlerGet's virtual
 * folders: their answer is the text alone where it has no structured form.
 * The repository reads answer as their full tool does.
 */
const TEXT_ALONE: ReadonlySet<SearchAction> = new Set([
  'search_source',
  'package_tree',
  'transports',
  'keyword_documentation',
  'browse',
]);

/** The call of `args.action`'s full tool among `targets`, with the arguments it reads. */
export async function searchCall(
  targets: SearchTargets,
  context: HandlerContext,
  args: HandlerSearchArgs,
): Promise<ToolResultLike> {
  const { action } = args;
  return targets[searchTargetOf(action, args)](
    context,
    searchTargetArgs(action, args),
  );
}

export async function handleHandlerSearch(
  context: HandlerContext,
  args: HandlerSearchArgs,
) {
  const { action } = args;
  if (!SEARCH_ACTIONS.includes(action)) {
    throw new Error(`HandlerSearch: no action ${action}`);
  }
  const result = await searchCall(SEARCH_TARGETS, context, args);
  // The flat list keeps GetPackageContents' structured answer, as HandlerGet's PACKAGE contents did.
  if (STRUCTURED.has(action) || isFlatTree(args)) {
    return compactAnswer(result, action, true);
  }
  if (TEXT_ALONE.has(action)) return compactAnswer(result, action, false);
  return result;
}
