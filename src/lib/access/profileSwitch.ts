/**
 * `UseProfile` (26.6.0, owner-approved design 2026-12-16): the model
 * switches its own tool list to a named tool profile at run time, within
 * what the restrictions allow (the start profile is only where it starts).
 *
 * The launcher hands its server a {@link ToolProfileSwitch}: the profiles a
 * model may name — each one the restrictions allow whole: every tool it
 * names under the restrictions is in the set the restrictions serve the
 * model (the set of the launch, `--set`, kept; the start profile bounds
 * nothing) —, the own ones kept as resources read when the switch is asked,
 * never kept here; and, per profile, what a start with it would
 * register for the model. The server answers `UseProfile { name }` by
 * registering the model's tools again exactly as such a start does — the
 * groups, the tools it adds beside them, the narrowed schemas, the guide
 * tools from the view, the profile's prompts — and sends one
 * `notifications/tools/list_changed` where the list changed, one
 * `notifications/prompts/list_changed` where the prompts did. A script's
 * view is not touched: it stays what the launch gave, and `UseProfile` is
 * not in it.
 */
import { TINY_PROFILE, USE_PROFILE } from '../config/profiles.js';
import type { IHandlerGroup } from '../handlers/interfaces.js';
import type { ServedAfterSwitch } from '../resources/providers.js';
import type { SessionKey } from '../state/sessionKeys.js';
import type { ToolAccess } from './toolAccess.js';

export { USE_PROFILE } from '../config/profiles.js';

/**
 * How the words of a switch name its tools: core's `UseProfile` and
 * `FindTool`, or compact's `HandlerHelp` actions (spec §7), which the
 * same words name in its own way.
 */
export interface SwitchNames {
  /** The switch as a call names it: `UseProfile`, `HandlerHelp use_profile`. */
  readonly call: string;
  /** The switch as a tool names it: `the UseProfile tool`. */
  readonly tool: string;
  /** The tool finder, which follows the switch: `FindTool`. */
  readonly find: string;
}

/**
 * Whether a `tools/call` of `name` with `args` (from the wire) is a switch
 * of the tool profile: core's `UseProfile`, or compact's `HandlerHelp`
 * with action `use_profile`.
 */
export function isProfileSwitchCall(name: unknown, args: unknown): boolean {
  if (name === USE_PROFILE) return true;
  return (
    name === 'HandlerHelp' &&
    typeof args === 'object' &&
    args !== null &&
    'action' in args &&
    args.action === 'use_profile'
  );
}

/** Core's names: `UseProfile` and `FindTool`. */
export const CORE_SWITCH_NAMES: SwitchNames = {
  call: USE_PROFILE,
  tool: `the ${USE_PROFILE} tool`,
  find: 'FindTool',
};

/** Compact's names: `HandlerHelp`'s `use_profile` and `find_tool`. */
export const COMPACT_SWITCH_NAMES: SwitchNames = {
  call: 'HandlerHelp use_profile',
  tool: 'HandlerHelp (action use_profile)',
  find: 'HandlerHelp find_tool',
};

/**
 * One profile a switch may serve: what the start's registry would hold had
 * the launch been started with it — its model groups, the filter of the
 * groups the server adds beside them (background and script runs,
 * resources, the guide tools) and its access decision — within the launch
 * bound.
 */
export interface SwitchedProfile {
  /** The model's groups under the profile, within the bound. */
  readonly groups: readonly IHandlerGroup[];
  /** The model's filter of the groups the server adds (`filterImplicitGroups` of its registry). */
  filterImplicit(groups: IHandlerGroup[]): IHandlerGroup[];
  /** The model's access decision under it, within the bound's (`ToolAccess.may`). */
  readonly may: ToolAccess['may'] | undefined;
  /** Whether the profile is the model ceiling of `tiny` (`ProviderView.ceiling`). */
  readonly ceiling: boolean;
  /** The provider prompts listed under it, by name; `undefined`: every one a provider offers (`tiny`). */
  readonly prompts: ReadonlySet<string> | undefined;
}

/** A profile a model may name, as `choose-profile` lists it. */
export interface OfferedProfile {
  readonly name: string;
  /**
   * What it is for, in one line: a shipped one's use cases, or what an own
   * profile states.
   */
  readonly purpose?: string | undefined;
  /** Where it comes from: the server's own, the config file's, or kept as a resource. */
  readonly origin: 'shipped' | 'configured' | 'stored';
}

/** A profile in force: its name, and what it shows as one string, equal for two that show the same. */
export interface ProfileInForce {
  readonly name: string;
  readonly shows: string;
}

/** The profile a name stands for when the switch is asked. */
export interface SwitchTarget extends ProfileInForce {
  readonly purpose?: string | undefined;
  readonly profile: SwitchedProfile;
}

/**
 * What a launcher hands its server for `UseProfile`. `key` is the session
 * the call runs in (`undefined`: none): the own profiles it reaches in the
 * resource store are read at each call, so one saved or changed a moment
 * ago counts. A store that cannot be read rejects with the refusal
 * `resource_store_unavailable`; any other rejection is an internal error.
 */
export interface ToolProfileSwitch {
  /** The profile the start serves; `undefined`: none (the whole bound). */
  readonly initial: ProfileInForce | undefined;
  /** The profiles fixed at the start, in the order listed: the shipped ones and the config file's. */
  readonly fixed: readonly string[];
  /** Whether it takes own profiles kept as resources too. */
  readonly takesStored: boolean;
  /** Whether one of `fixed` lists prompts a provider offers. */
  readonly listsPrompts: boolean;
  /** The profiles a model may name, in the order listed. */
  offered(key: SessionKey | undefined): Promise<readonly OfferedProfile[]>;
  /**
   * The profile `name`; `undefined` where there is none, `refusal` where a
   * stored one of that name cannot be switched to.
   */
  target(
    key: SessionKey | undefined,
    name: string,
  ): Promise<SwitchTarget | { readonly refusal: string } | undefined>;
  /** What the model is served after a switch to one of `fixed`; the same function for every server of the launch. */
  readonly serves: ServedAfterSwitch;
}

/** Whether `profiles` has anything to switch to, so `UseProfile` is served. */
export const offersSwitch = ({
  fixed,
  takesStored,
}: Pick<ToolProfileSwitch, 'fixed' | 'takesStored'>): boolean =>
  fixed.length > 0 || takesStored;

/** The prompt paired with `UseProfile`: the agent proposes profiles, the user chooses. */
export const CHOOSE_PROFILE = 'choose-profile';

/** The `choose-profile` prompt's description. */
export const CHOOSE_PROFILE_DESCRIPTION =
  'Choose a tool profile with the user — by the kind of work, or from the task already discussed — then switch to it with UseProfile.';

/** The `choose-profile` prompt's description with the switch named by `names`. */
export function chooseProfileDescription(names: SwitchNames): string {
  return names === CORE_SWITCH_NAMES
    ? CHOOSE_PROFILE_DESCRIPTION
    : `Choose a tool profile with the user — by the kind of work, or from the task already discussed — then switch to it with ${names.call}.`;
}

/** The group a profile is listed under: a shipped one by the work, the configuration's own and the stored ones each together, whatever the name says. */
function groupOf({ name, origin }: OfferedProfile): string {
  if (origin === 'stored') return 'kept as resources';
  if (origin === 'configured') return "this server's configuration";
  return name === TINY_PROFILE ? 'any task, by scripts' : 'by the work';
}

/**
 * The text of `choose-profile` (no argument: the agent works from the
 * conversation): the profiles `profiles` offers — exactly those `UseProfile`
 * can switch to, never one outside the restrictions' bound —, the shipped
 * ones, `tiny` and the configuration's own apart, each with its purpose; and
 * how to choose with the user — ask which fits when no task was given, else
 * offer those that fit, always with "something else", and switch only once
 * the user has chosen.
 */
export function chooseProfileText(
  profiles: readonly OfferedProfile[],
  initial: string | undefined,
  routes: SwitchRoutes,
): string {
  const { call, tool } = routes.names ?? CORE_SWITCH_NAMES;
  const groups = new Map<string, string[]>();
  for (const profile of profiles) {
    const { name, purpose } = profile;
    const line =
      purpose === undefined ? `- \`${name}\`` : `- \`${name}\` — ${purpose}`;
    const group = groupOf(profile);
    const lines = groups.get(group);
    if (lines === undefined) groups.set(group, [line]);
    else lines.push(line);
  }
  const listed = [...groups].flatMap(([group, lines]) => [
    '',
    `${group}:`,
    ...lines,
  ]);
  return [
    `The tool profiles this server can switch your tools to with ${tool} — the only names it takes${initial === undefined ? '' : `; served at the start: \`${initial}\``} —, by group:`,
    ...listed,
    '',
    'Choose one with the user, working from this conversation:',
    '- If the user has not yet said what they want to do: ask which of these fits their work, each profile with its line.',
    "- If the user's task is already in the conversation: offer the one or two profiles that fit it best, each with one line on why.",
    '- Every offer ends with one more choice: "something else — describe it, or let\'s discuss", since your guess may be wrong. When the user describes something else, propose again from the list above.',
    `- Then stop and wait for the answer. Call ${call} only after the user has chosen a profile, never before; then carry on with the task with the tools it gives you.`,
    `- ${call} answers the tools served now. ${notReloadedWords(undefined, routes)}`,
  ].join('\n');
}

/**
 * The tool's description: what it does, and the profiles it takes — those
 * fixed at the start by name, and that stored ones are taken (`stored`); the
 * `choose-profile` prompt named only where it is served (`prompt`: owner,
 * 2026-12-16 — never a route to something switched off); on Streamable
 * HTTP (`longSession`) that the client's own list stays the start's. It is
 * built once, at registration, so it names no route a switch could remove
 * (owner ruling, round 5): the answer, computed at the switch, names them.
 */
export function useProfileDescription(
  names: readonly string[],
  prompt: boolean,
  longSession: boolean,
  stored: boolean,
): string {
  return [
    "Switch the tools you are served to one named tool profile (a kind of work): the tools of that profile become available and the others of this server are hidden, within what this server's configuration allows. Answers the tools served now.",
    ...useProfileNotes(names, prompt, longSession, stored),
  ].join(' ');
}

/**
 * What a switch's description says beside what it does: on Streamable
 * HTTP that the client's own list stays the start's, the profile the user
 * named first, and the profiles it takes ({@link useProfileDescription});
 * compact's `HandlerHelp` says them where it serves `use_profile`.
 */
export function useProfileNotes(
  names: readonly string[],
  prompt: boolean,
  longSession: boolean,
  stored: boolean,
): readonly string[] {
  return [
    ...(longSession
      ? [
          "On Streamable HTTP the switch belongs to a long session and your client's own tool list stays as it was at the start; the answer says how to reach the switched tools.",
        ]
      : []),
    // Owner, 2026-12-16: the user's named profile first; one agreed with
    // the user only where the user named none (worded positively).
    'Switch to the profile the user named.',
    prompt
      ? 'When the user has yet to name one, agree one with the user first (the choose-profile prompt).'
      : 'When the user has yet to name one, agree one with the user first.',
    `Profiles: ${names.join(', ')}.`,
    ...(stored
      ? [
          'A tool profile kept as a resource (kind profile) is taken by its name too; a name that is none is answered with the names there are.',
        ]
      : []),
  ];
}

/** The `name` argument's description. */
export const USE_PROFILE_NAME_WORDS = 'The tool profile to switch to.';

/**
 * The routes the words of a switch may name (owner, 2026-12-16: never a
 * route to something switched off): the model's run tool, where it is
 * served, and whether `FindTool` is.
 */
export interface SwitchRoutes {
  /** The model's run tool (`RunScript`, compact `HandlerScript` `run`); `undefined`: none served. */
  readonly runTool: string | undefined;
  /** Whether the model is served `FindTool`, which follows the switch. */
  readonly findTool: boolean;
  /**
   * Streamable HTTP: the switch is the long session's, and the client's
   * own tool list stays the start's — measured 2026-12-16, no client sends
   * `x-mcp-state-handle` on its `tools/list` or its listen (owner, round 4).
   */
  readonly longSession: boolean;
  /** How the words name the switch and the finder; absent: core's ({@link CORE_SWITCH_NAMES}). */
  readonly names?: SwitchNames | undefined;
}

/**
 * What to do when the client did not reload its tool list after a switch
 * to `profile` (`undefined`: the profile chosen): call the tools in a
 * script — a script's view is the launch's, not the profile's, so they are
 * reachable there — where the model is served a run tool, else start the
 * server with the profile; and `FindTool`, where served, to see the set.
 */
export function notReloadedWords(
  profile: string | undefined,
  routes: SwitchRoutes,
): string {
  const option =
    profile === undefined ? '--profile <name>' : `--profile ${profile}`;
  const { find } = routes.names ?? CORE_SWITCH_NAMES;
  if (routes.longSession) return longSessionWords(option, routes);
  const remedy =
    routes.runTool === undefined
      ? `start the server with ${option}`
      : `call them inside a script with mcp.call (${routes.runTool}: a script reaches every tool this server was started with, whatever the profile), or start the server with ${option}`;
  return [
    `If these tools are not among your tools, your client did not reload its tool list: ${remedy}.`,
    ...(routes.findTool
      ? [`${find} follows the switch: use it to see the tools served now.`]
      : []),
  ].join(' ');
}

/**
 * The words of a switch on Streamable HTTP (owner, 2026-12-16, after the
 * client probe): the client's own tool list stays the start's; the
 * switched tools are reached by calls that carry this long session's
 * `state_handle` — from a script with `mcp.call` where the model is served
 * a run tool, or by a client that calls tools by name —, else the profile
 * is given at the start.
 */
function longSessionWords(option: string, routes: SwitchRoutes): string {
  const { find } = routes.names ?? CORE_SWITCH_NAMES;
  const script =
    routes.runTool === undefined
      ? ''
      : `from a script with mcp.call (${routes.runTool} with this state_handle: a script reaches every tool this server was started with), or `;
  return [
    `On Streamable HTTP your client's own tool list stays as it was at the start: the switched tools are reached by calls that carry this long session's state_handle — ${script}by a client that calls tools by name with the state_handle argument (some clients do; others call only what their own list shows). For a client of the second kind, start the server with ${option}.`,
    ...(routes.findTool
      ? [
          `${find}, called with this state_handle, follows the switch: use it to see the tools served now.`,
        ]
      : []),
  ].join(' ');
}

/** What `UseProfile` answers for a switch. */
export interface UseProfileAnswer {
  readonly profile: string;
  /** What the profile is for, in one line; absent where it states nothing. */
  readonly purpose?: string | undefined;
  readonly tools: readonly string[];
  readonly if_not_offered: string;
  /** Only where the change could not be announced (`LISTS_NOT_ANNOUNCED_WORDS`). */
  readonly note?: string | undefined;
}

/** What `UseProfile` adds to its answer where the client could not be told of the change. */
export const LISTS_NOT_ANNOUNCED_WORDS =
  'the switch is done, but the change of the tool and prompt lists could not be announced: list the tools again';

/**
 * What `UseProfile` answers for a switch to `profile`: what it is for
 * (`purpose`; absent: it states none), the tools served now, what to do when
 * the client did not reload its tool list (`notReloadedWords`), and a note
 * where the change was not `announced`.
 */
export function useProfileAnswer(
  { name: profile, purpose }: Pick<OfferedProfile, 'name' | 'purpose'>,
  tools: readonly string[],
  routes: SwitchRoutes,
  announced: boolean,
): UseProfileAnswer {
  return {
    profile,
    ...(purpose === undefined ? {} : { purpose }),
    tools,
    if_not_offered: notReloadedWords(profile, routes),
    ...(announced ? {} : { note: LISTS_NOT_ANNOUNCED_WORDS }),
  };
}

/** The words of a name `UseProfile` does not take; `names`: those it does. */
export function unknownProfileWords(
  name: string,
  names: readonly string[],
): string {
  return `no tool profile "${name}" on this server; there are: ${names.join(', ')}`;
}

/** The words of a stored profile `UseProfile` does not switch to, for `reason`. */
export function profileRefusedWords(reason: string): string {
  return `${reason}; the tools and prompts served are unchanged`;
}

/** The tool that opens a long session on the set: core's, compact's, or none served. */
export type LongSessionOpener = 'SessionOpen' | 'HandlerSession' | undefined;

/**
 * The words of `UseProfile` on Streamable HTTP outside a long session: the
 * switch lives with the long session, by its `state_handle`; the opening
 * tool named only where the set serves it (`opener`).
 */
export function switchNeedsLongSessionWords(
  opener: LongSessionOpener,
  names: SwitchNames = CORE_SWITCH_NAMES,
): string {
  const how =
    opener === 'SessionOpen'
      ? ' (SessionOpen)'
      : opener === 'HandlerSession'
        ? ' (HandlerSession with action open)'
        : '';
  return `a tool profile switch on Streamable HTTP lives in a long session: open one first${how} and pass its state_handle with ${names.call} and with every later request`;
}

/**
 * The words of a switch that failed part way: the lists served before the
 * call are served again, unchanged (a switch is all or nothing). Fixed
 * words; nothing of what failed.
 */
export function switchFailedWords(name: string): string {
  return `the switch to tool profile "${name}" failed; the tools and prompts served are unchanged`;
}

/** The words of a switch that failed half way, the lists served before not registered again either. */
export function switchNotUndoneWords(name: string): string {
  return `the switch to tool profile "${name}" failed, and the tools served before could not be restored: switch to a profile again`;
}

/** The words of a switch called while another one of the same server instance runs. */
export const SWITCH_RUNNING_WORDS =
  'another switch of the tool profile is running; nothing was changed: call UseProfile again after that one has answered';

/** {@link SWITCH_RUNNING_WORDS} with the switch named by `names`. */
export function switchRunningWords(names: SwitchNames): string {
  return names === CORE_SWITCH_NAMES
    ? SWITCH_RUNNING_WORDS
    : `another switch of the tool profile is running; nothing was changed: call ${names.call} again after that one has answered`;
}

/** The words of a switch that failed for a reason never stated, what is served now not known. */
export const SWITCH_INTERNAL_ERROR_WORDS =
  'internal error: the tool profile could not be switched; list the tools to see what is served now';

/** The words of `choose-profile` where the profiles could not be listed, for a reason never stated. */
export const CHOOSE_PROFILE_FAILED_WORDS =
  'internal error: the tool profiles could not be listed';
