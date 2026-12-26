/**
 * Compact's `HandlerSession` (spec §7, R6), served by every compact binary
 * with the actions of its transport: on stdio the leftover sessions an
 * ended process left open, listed or logged off by the user; on Streamable
 * HTTP the long session, opened and closed (#308). It works on no
 * connection of the instance (`connectionless`); a call of it runs at once
 * while a batch is open and is never recorded (`runsBesideBatch`).
 */
import {
  BaseHandlerGroup,
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '../../handlers/index';
import { excludedFromScripts } from '../../scriptRuns/eligibility';
import {
  handleHandlerSession,
  handlerSessionTool,
  SESSION_ACTIONS,
  type SessionAction,
} from './handleHandlerSession';

/** `HandlerSession`'s entry with `actions` served. */
export function compactSessionEntries(
  actions: readonly SessionAction[] = SESSION_ACTIONS,
): HandlerEntry[] {
  return excludedFromScripts('session', [
    {
      ...defineTool(handlerSessionTool(actions), handleHandlerSession),
      connectionless: true as const,
    },
  ]);
}

export class CompactSessionHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'CompactSessionHandlers';

  /** @param actions the actions of the transport served (`SESSION_ACTIONS_ON`) */
  constructor(
    context: HandlerContext,
    private readonly actions: readonly SessionAction[],
  ) {
    super(context);
  }

  getHandlers(): HandlerEntry[] {
    return compactSessionEntries(this.actions);
  }
}
