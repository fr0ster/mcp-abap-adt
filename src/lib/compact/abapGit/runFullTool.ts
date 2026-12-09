/** A compact abapGit action run as its full tool: the tool's own entry, the call's context. */

import { routedListing, type ToolListing } from '../../detail/toolListing';
import type {
  HandlerContext,
  HandlerEntry,
  ToolArgs,
} from '../../handlers/interfaces';

/** The answer of `tool`'s entry among `entries` for `args`, in `context`. */
export async function runFullTool(
  entries: readonly HandlerEntry[],
  tool: string,
  context: HandlerContext,
  args: ToolArgs,
) {
  const entry = entries.find((each) => each.toolDefinition.name === tool);
  if (entry === undefined) {
    throw new Error(`the compact abapGit action has no tool ${tool}`);
  }
  return entry.call(context, args);
}

/**
 * The listing of a compact abapGit tool: for each of `actions`, the listing
 * of the full tool it runs among `entries` (`ABAPGIT_ACTION_TOOLS`), selected
 * by `action`; an action whose tool writes no listing has none.
 */
export function actionsListing<A extends string>(
  entries: readonly HandlerEntry[],
  actions: readonly A[],
  tools: Readonly<Record<A, string>>,
): ToolListing {
  return routedListing(
    'action',
    Object.fromEntries(
      actions.map((action) => [
        action,
        entries.find((each) => each.toolDefinition.name === tools[action])
          ?.toolDefinition.listing,
      ]),
    ),
  );
}
