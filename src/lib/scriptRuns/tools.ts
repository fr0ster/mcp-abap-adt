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

/** Whether `name` starts, stops or reads script runs. */
export function isScriptRunTool(name: string): boolean {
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
export function startsScriptRun(name: string): boolean {
  return (
    name === 'RunScript' ||
    name === 'HandlerScriptRun' ||
    SEVERAL_SCRIPTS.has(name)
  );
}

/** Whether `name` runs several scripts in one call: `RunScripts`, compact's `HandlerScriptRuns`. */
export function startsScriptRuns(name: string): boolean {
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
