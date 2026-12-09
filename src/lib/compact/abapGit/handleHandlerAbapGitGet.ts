/**
 * `HandlerAbapGitGet`: the abapGit reads in the compact sets, one `action`
 * per full read. The action's arguments are handed to that full tool's entry
 * as they came, in the call's context — the same admission, the same request,
 * the same answer; a refusal of its arguments names that tool.
 */

import type * as z from 'zod';
import { abapGitReadEntries } from '../../handlers/groups/AbapGitHandlersGroup';
import type { HandlerContext } from '../../handlers/interfaces';
import {
  ABAPGIT_ACTION_TOOLS,
  ABAPGIT_GET_ACTIONS,
  handlerAbapGitGetDefinition,
} from './definitions';
import { actionsListing, runFullTool } from './runFullTool';

export const TOOL_DEFINITION = {
  name: 'HandlerAbapGitGet',
  ...handlerAbapGitGetDefinition(),
  listing: actionsListing(
    abapGitReadEntries(),
    ABAPGIT_GET_ACTIONS,
    ABAPGIT_ACTION_TOOLS,
  ),
} as const;

export async function handleHandlerAbapGitGet(
  context: HandlerContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  const { action, ...rest } = args;
  return runFullTool(
    abapGitReadEntries(),
    ABAPGIT_ACTION_TOOLS[action],
    context,
    rest,
  );
}
