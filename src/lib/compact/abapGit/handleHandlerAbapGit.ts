/**
 * `HandlerAbapGit`: the abapGit reads and writes in the compact sets, one
 * `action` per full tool (spec §7). The action's arguments, checked by the
 * group's contract (§12.3), are handed to that full tool's entry as they
 * came, in the call's context — the same admission, the same request, the
 * same answer. The `ro` set's definition serves the reads alone
 * (`handlerAbapGitDefinition('reads')`), so a write is refused there before
 * any tool runs.
 */

import {
  abapGitReadEntries,
  abapGitWriteEntries,
} from '../../handlers/groups/AbapGitHandlersGroup';
import type { HandlerContext } from '../../handlers/interfaces';
import {
  ABAPGIT_ACTION_TOOLS,
  ABAPGIT_ACTIONS,
  type AbapGitScope,
  HANDLER_ABAPGIT,
  type HandlerAbapGitArgs,
  handlerAbapGitDefinition,
  isAbapGitAction,
} from './definitions';
import { actionsListing, runFullTool } from './runFullTool';

/** Every full abapGit tool, reads and writes. */
const fullEntries = () => [...abapGitReadEntries(), ...abapGitWriteEntries()];

/** `HandlerAbapGit`'s definition on `scope`: every action, or the reads alone. */
export function handlerAbapGitToolDefinition(scope: AbapGitScope) {
  return {
    name: HANDLER_ABAPGIT,
    ...handlerAbapGitDefinition(scope),
    listing: actionsListing(
      fullEntries(),
      ABAPGIT_ACTIONS,
      ABAPGIT_ACTION_TOOLS,
    ),
  } as const;
}

/** The compact set's definition: every action of each kind. */
export const TOOL_DEFINITION = handlerAbapGitToolDefinition('all');

export async function handleHandlerAbapGit(
  context: HandlerContext,
  args: HandlerAbapGitArgs,
) {
  const { action, ...rest } = args;
  if (!isAbapGitAction(action)) {
    throw new Error(`${HANDLER_ABAPGIT} has no action ${action}`);
  }
  return runFullTool(
    fullEntries(),
    ABAPGIT_ACTION_TOOLS[action],
    context,
    rest,
  );
}
