/**
 * The compact abapGit tool (spec §7): `HandlerAbapGit` in the compact set
 * with every action, in the compact read-only set with the reads alone.
 * Listed where the system's discovery serves abapGit; every call goes
 * through the server's admission first.
 */
import {
  BaseHandlerGroup,
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '../../handlers/index';
import type { AbapGitScope } from './definitions';
import {
  handleHandlerAbapGit,
  handlerAbapGitToolDefinition,
} from './handleHandlerAbapGit';

export function compactAbapGitEntries(scope: AbapGitScope): HandlerEntry[] {
  return [
    defineTool(handlerAbapGitToolDefinition(scope), handleHandlerAbapGit),
  ];
}

export class CompactAbapGitHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'CompactAbapGitHandlers';

  /** `reads`: the reads alone, for the compact read-only set. */
  constructor(
    context: HandlerContext,
    private readonly scope: AbapGitScope = 'all',
  ) {
    super(context);
  }

  getHandlers(): HandlerEntry[] {
    return compactAbapGitEntries(this.scope);
  }
}
