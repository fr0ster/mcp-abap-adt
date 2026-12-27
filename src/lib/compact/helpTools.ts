/**
 * `HandlerHelp`'s entry and compact's guide tools as a server registers
 * them (spec §7): the guide actions over the providers' pages and cards,
 * each answered by the guide tool core serves for it, and `use_profile` over
 * the server's switch. The contract and the definition are `helpGroup.ts`.
 */

import { COMPACT_GUIDE_NOT_AVAILABLE_WORDS } from '../auth/serverRefusal.js';
import type { LibraryScriptInterface } from '../description/librarySection.js';
import { BaseHandlerGroup } from '../handlers/base/BaseHandlerGroup.js';
import {
  type HandlerContext,
  type HandlerEntry,
  type IHandlerGroup,
  invalidArgumentsWords,
  type ToolArgs,
} from '../handlers/interfaces.js';
import { noConnectionContext } from '../handlers/registry/expositionRegistry.js';
import { currentRequestSignal } from '../requestSignal.js';
import {
  cardFacets,
  findGuide,
  findTool,
  type GuidePage,
  type GuideToolsOf,
  readGuide,
  type ToolCard,
} from '../resources/guideTools.js';
import { findScript } from '../resources/scriptTools.js';
import { schemaFields } from '../schemaFields.js';
import type { ToolResultLike } from '../toolResult.js';
import {
  HANDLER_HELP,
  HELP_ACTIONS,
  type HelpAction,
  handlerHelpDefinition,
  helpFacetsOf,
  isHelpAction,
  type UseProfileWords,
} from './helpGroup.js';

/** find_tool's refusal of a call with none of its filters: a run-time word, not a listed text. */
const AT_LEAST_ONE_WORDS =
  'find_tool takes at least one of task, object, query';

/** `HandlerHelp`'s arguments, each field given or absent. */
interface HandlerHelpArgs {
  readonly action: string;
  readonly task?: string | undefined;
  readonly object?: string | undefined;
  readonly query?: string | undefined;
  readonly uri?: string | undefined;
  readonly name?: string | undefined;
}

/** The switch `use_profile` calls: the server's, answered as a tool result. */
export type UseProfileCall = (
  name: string,
  signal: AbortSignal,
) => Promise<ToolResultLike>;

/** What a server's providers offer `HandlerHelp` in its view, and the switch where one is served. */
export interface HelpOf {
  readonly pages: readonly GuidePage[];
  readonly cards: readonly ToolCard[];
  /** The ready scripts `find_tool` names beside the tools, for the words asked. */
  readonly scripts: readonly LibraryScriptInterface[];
  /** Own guides are looked for by `find_guide`. */
  readonly ownGuides: boolean;
  /** The switch, with its description's notes; absent: `use_profile` is not served. */
  readonly useProfile?:
    | { readonly call: UseProfileCall; readonly words: UseProfileWords }
    | undefined;
}

/**
 * `HandlerHelp`'s entry over what the providers offer: `find_guide` where a
 * provider offers pages, `read_guide` where one of them is no tool page,
 * `find_tool` where one offers tool cards, `use_profile` where a switch is
 * given — of those `only` keeps; `undefined` where none is served. The arguments are checked by the
 * served schema first; each guide action then runs the guide tool core
 * serves for it, its arguments named as that tool names them.
 */
export function handlerHelpEntry(
  of: HelpOf,
  only: readonly HelpAction[] = HELP_ACTIONS,
): HandlerEntry | undefined {
  const guide =
    of.pages.length === 0 ? undefined : findGuide(of.pages, of.ownGuides);
  // Where read_guide is left out, find_guide names no page of the
  // providers: nothing reads one then (HandlerResource serves none). The
  // user's own guides stay: HandlerResource reads them.
  const unreadGuide =
    guide === undefined ? undefined : findGuide([], of.ownGuides);
  const read = readGuide(of.pages, COMPACT_GUIDE_NOT_AVAILABLE_WORDS);
  const find = findTool(of.cards, of.scripts);
  const switchTo = of.useProfile;
  const offered: Readonly<Record<HelpAction, boolean>> = {
    find_tool: find !== undefined,
    find_guide: guide !== undefined,
    read_guide: read !== undefined,
    use_profile: switchTo !== undefined,
  };
  const actions = HELP_ACTIONS.filter(
    (action) => only.includes(action) && offered[action],
  );
  if (actions.length === 0) return undefined;
  const { actions: tasks, objects } = cardFacets(of.cards);
  const definition = handlerHelpDefinition(
    actions,
    { tasks, objects },
    switchTo?.words,
  );
  const callFor =
    (readable: boolean) =>
    async (
      context: HandlerContext,
      args: ToolArgs,
    ): Promise<ToolResultLike> => {
      const found = readable ? guide : unreadGuide;
      const parsed = definition.inputSchema.safeParse(args);
      if (!parsed.success) {
        throw new Error(
          invalidArgumentsWords(HANDLER_HELP, parsed.error.issues),
        );
      }
      const given: HandlerHelpArgs = parsed.data;
      switch (given.action) {
        case 'find_tool': {
          if (find === undefined) break;
          const filters = {
            ...(given.task === undefined ? {} : { action: given.task }),
            ...(given.object === undefined ? {} : { object: given.object }),
            ...(given.query === undefined ? {} : { query: given.query }),
          };
          if (Object.keys(filters).length === 0) {
            throw new Error(AT_LEAST_ONE_WORDS);
          }
          return find.call(context, filters);
        }
        case 'find_guide':
          if (found === undefined) break;
          return found.call(
            context,
            given.query === undefined ? {} : { query: given.query },
          );
        case 'read_guide':
          if (read === undefined || given.uri === undefined) break;
          return read.call(context, { uri: given.uri });
        case 'use_profile':
          if (switchTo === undefined || given.name === undefined) break;
          return switchTo.call(
            given.name,
            currentRequestSignal() ?? new AbortController().signal,
          );
      }
      throw new Error(`HandlerHelp does not serve ${given.action}`);
    };
  return {
    toolDefinition: definition,
    call: callFor(true),
    callServing: (members) => callFor(members.includes('read_guide')),
    // No SAP connection: it reads the providers through the resource port.
    connectionless: true,
    // The model's own help: no script calls it.
    scriptExcluded: 'guidance',
  };
}

/** `HandlerHelp` as a group. */
class CompactHelpHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'GuideHandlers';
  constructor(
    context: HandlerContext,
    private readonly entries: readonly HandlerEntry[],
  ) {
    super(context);
  }
  getHandlers(): HandlerEntry[] {
    return this.entries.map((entry) => ({ ...entry, connectionless: true }));
  }
}

/**
 * Compact's guide tools beside its providers (spec §7): `HandlerHelp` over
 * the pages and cards, with the switch where `useProfile` is given;
 * `undefined` where none is served. The scripts are found by
 * `HandlerScript` `find` ({@link compactScriptFinder}).
 */
export function compactGuideToolsGroup(
  context: HandlerContext,
  { pages, cards, scripts, own }: GuideToolsOf,
  useProfile: HelpOf['useProfile'],
): BaseHandlerGroup | undefined {
  const help = handlerHelpEntry({
    pages,
    cards,
    scripts,
    ownGuides: own.guides,
    useProfile,
  });
  return help === undefined
    ? undefined
    : new CompactHelpHandlersGroup(context, [help]);
}

/**
 * What answers compact's `HandlerScript` `find` (FindScript's answer over
 * the providers' scripts in `view`, and the user's own where they are
 * kept); `undefined` where the model is served no run or there can be no
 * script — `find` is then not served.
 */
export function compactScriptFinder({
  scripts,
  view,
  own,
}: Pick<GuideToolsOf, 'scripts' | 'view' | 'own'>): HandlerEntry | undefined {
  return findScript(scripts, view, own.scripts);
}

/** The switch `use_profile` runs, with its description's notes. */
export type HelpSwitch = NonNullable<HelpOf['useProfile']>;

/**
 * `groups` — compact's guide tools as the model's access filter left them
 * — with `use_profile` added to `HandlerHelp` where a switch is served:
 * the switch is the server's beside every profile, as core's `UseProfile`
 * is, so no allow list takes it (a deny list or a script-only one does, by
 * serving no switch). `HandlerHelp` keeps the guide actions the filter left
 * it, each answered by the entry the filter left (nothing selected again),
 * and is added with `use_profile` alone where it left none. Without a
 * switch, `groups` as they are.
 */
export function withHelpSwitch(
  groups: readonly IHandlerGroup[],
  useProfile: HelpSwitch | undefined,
): IHandlerGroup[] {
  if (useProfile === undefined) return [...groups];
  const entries = groups.flatMap((group) => group.getHandlers());
  const help = entries.find(
    (entry) => entry.toolDefinition.name === HANDLER_HELP,
  );
  const switched =
    help === undefined
      ? handlerHelpEntry(
          { pages: [], cards: [], scripts: [], ownGuides: false, useProfile },
          ['use_profile'],
        )
      : withSwitchAction(help, useProfile);
  return [
    new CompactHelpHandlersGroup(noConnectionContext(), [
      ...(switched === undefined ? [] : [switched]),
      ...entries.filter((entry) => entry !== help),
    ]),
  ];
}

/** `help` serving `use_profile` beside the guide actions it serves. */
function withSwitchAction(
  help: HandlerEntry,
  useProfile: HelpSwitch,
): HandlerEntry {
  const served = schemaFields(help.toolDefinition.inputSchema)
    .values('action')
    .filter(isHelpAction);
  const definition = handlerHelpDefinition(
    [...served, 'use_profile'],
    helpFacetsOf(help.toolDefinition.inputSchema),
    useProfile.words,
  );
  const call = async (
    context: HandlerContext,
    args: ToolArgs,
  ): Promise<ToolResultLike> => {
    const parsed = definition.inputSchema.safeParse(args);
    if (!parsed.success) {
      throw new Error(invalidArgumentsWords(HANDLER_HELP, parsed.error.issues));
    }
    const given: HandlerHelpArgs = parsed.data;
    if (given.action !== 'use_profile') return help.call(context, args);
    if (given.name === undefined) {
      throw new Error(`HandlerHelp does not serve ${given.action}`);
    }
    return useProfile.call(
      given.name,
      currentRequestSignal() ?? new AbortController().signal,
    );
  };
  return {
    toolDefinition: definition,
    call,
    connectionless: true,
    scriptExcluded: 'guidance',
  };
}
