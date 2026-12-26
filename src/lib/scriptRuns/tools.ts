/**
 * The script-run tools by name (spec §2): `RunScript`, `RunScripts`,
 * `StopScript`, `GetScriptRun`, and compact's `HandlerScript` (by its
 * actions `run`, `stop`, `get`, `list`) — listed only where the host gave
 * an owner of script runs (a server instance given `scriptRunOwner`);
 * `HandlerScript`'s other actions are served beside them
 * (`servedScriptActions`).
 */

export const SCRIPT_RUN_TOOL_NAMES: readonly string[] = [
  'RunScript',
  'RunScripts',
  'StopScript',
  'GetScriptRun',
  'HandlerScript',
];

const SCRIPT_RUN_TOOLS: ReadonlySet<string> = new Set(SCRIPT_RUN_TOOL_NAMES);

/**
 * The actions of `HandlerScript` that start, stop or read script runs; its
 * other actions (the library, the resources) are no script-run tools. A
 * `run` runs one script or several: it answers a list.
 */
const SCRIPT_RUN_ACTIONS: ReadonlyMap<string, readonly string[]> = new Map([
  ['HandlerScript', ['run', 'stop', 'get', 'list']],
]);

/**
 * Whether `name` — with its `action`, where the tool has actions — starts,
 * stops or reads script runs. A tool with actions answers by action only
 * when one is given.
 */
export function isScriptRunTool(name: string, action?: string): boolean {
  const actions = SCRIPT_RUN_ACTIONS.get(name);
  if (actions !== undefined && action !== undefined) {
    return actions.includes(action);
  }
  return SCRIPT_RUN_TOOLS.has(name);
}

/**
 * The tools that run several scripts in one call, each by the tool whose
 * access verdict it takes unless its own name is listed exactly
 * (RunScripts design, "Access control").
 */
const SEVERAL_SCRIPTS: ReadonlyMap<string, string> = new Map([
  ['RunScripts', 'RunScript'],
]);

/**
 * Whether `name` starts a script run: `RunScript`, compact's `HandlerScript`
 * (by its `run`, where the action is given), and `RunScripts`.
 */
export function startsScriptRun(name: string, action?: string): boolean {
  if (name === 'HandlerScript') return action === undefined || action === 'run';
  return name === 'RunScript' || SEVERAL_SCRIPTS.has(name);
}

/**
 * Whether the tool `name` as served starts a script run: compact's
 * `HandlerScript` only where it serves `run` (`offers`, its served actions),
 * every other tool by its name ({@link startsScriptRun}).
 */
export function servesScriptRun(
  name: string,
  offers: (action: string) => boolean,
): boolean {
  return name === 'HandlerScript' ? offers('run') : startsScriptRun(name);
}

/** {@link servesScriptRun} of the tools that run several scripts in one call. */
export function servesScriptRuns(
  name: string,
  offers: (action: string) => boolean,
): boolean {
  return name === 'HandlerScript' ? offers('run') : startsScriptRuns(name);
}

/** Whether `name` runs several scripts in one call: `RunScripts`, compact's `HandlerScript` `run`. */
export function startsScriptRuns(name: string, action?: string): boolean {
  if (name === 'HandlerScript') return action === undefined || action === 'run';
  return SEVERAL_SCRIPTS.has(name);
}

/**
 * The tool whose access verdict `name` takes unless its own name is listed
 * exactly: `RunScript` for `RunScripts`; `undefined` for every other tool.
 */
export function accessBaseOf(name: string): string | undefined {
  return SEVERAL_SCRIPTS.get(name);
}
