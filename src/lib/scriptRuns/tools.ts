/**
 * The script-run tools by name (spec §2): `RunScript`, `RunScripts`,
 * `StopScript`, `GetScriptRun`, and compact's `HandlerScriptRun`,
 * `HandlerScriptRuns`, `HandlerScriptStop`, `HandlerScriptGet` — listed
 * only where the host gave an owner of script runs (a server instance given
 * `scriptRunOwner`).
 */

export const SCRIPT_RUN_TOOL_NAMES: readonly string[] = [
  'RunScript',
  'RunScripts',
  'StopScript',
  'GetScriptRun',
  'HandlerScriptRun',
  'HandlerScriptRuns',
  'HandlerScriptStop',
  'HandlerScriptGet',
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
  ['HandlerScriptRuns', 'HandlerScriptRun'],
]);

/**
 * Whether `name` starts a script run: `RunScript`, compact's
 * `HandlerScriptRun`, and the tools of several runs in one call.
 */
export function startsScriptRun(name: string, action?: string): boolean {
  if (name === 'HandlerScript' && action !== undefined) return action === 'run';
  return (
    name === 'RunScript' ||
    name === 'HandlerScriptRun' ||
    SEVERAL_SCRIPTS.has(name)
  );
}

/** Whether `name` runs several scripts in one call: `RunScripts`, compact's `HandlerScriptRuns`. */
export function startsScriptRuns(name: string, action?: string): boolean {
  if (name === 'HandlerScript' && action !== undefined) return action === 'run';
  return SEVERAL_SCRIPTS.has(name);
}

/**
 * The tool whose access verdict `name` takes unless its own name is listed
 * exactly: `RunScript` for `RunScripts`, `HandlerScriptRun` for
 * `HandlerScriptRuns`; `undefined` for every other tool.
 */
export function accessBaseOf(name: string): string | undefined {
  return SEVERAL_SCRIPTS.get(name);
}
