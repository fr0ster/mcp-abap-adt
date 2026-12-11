/**
 * The script-run tools by name (spec §2): `RunScript`, `StopScript`,
 * `GetScriptRun`, and compact's `HandlerScriptRun`, `HandlerScriptStop`,
 * `HandlerScriptGet` — listed only where the host gave an owner of script
 * runs (a server instance given `scriptRunOwner`).
 */

export const SCRIPT_RUN_TOOL_NAMES: readonly string[] = [
  'RunScript',
  'StopScript',
  'GetScriptRun',
  'HandlerScriptRun',
  'HandlerScriptStop',
  'HandlerScriptGet',
];

const SCRIPT_RUN_TOOLS: ReadonlySet<string> = new Set(SCRIPT_RUN_TOOL_NAMES);

/** Whether `name` starts, stops or reads script runs. */
export function isScriptRunTool(name: string): boolean {
  return SCRIPT_RUN_TOOLS.has(name);
}

/** Whether `name` starts a script run: `RunScript`, compact's `HandlerScriptRun`. */
export function startsScriptRun(name: string): boolean {
  return name === 'RunScript' || name === 'HandlerScriptRun';
}
