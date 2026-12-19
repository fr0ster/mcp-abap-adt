/**
 * The set a start serves (`--set` / `MCP_SET` / YAML `set`; set and profile
 * design, 2026-12-19): whether development objects may be
 * changed, by the model, its scripts and its background runs alike, as long
 * as the server runs.
 *
 * - `ro` changes no development object: reads, the debugger, class and
 *   program runs, unit tests, profiling, ATC. Running code is in it (SAP's
 *   own division: a system closed for changes still runs its programs), so
 *   it is no promise that no data changes: what a program writes is the
 *   program's, under the SAP user's authorizations.
 * - `rw` also creates, changes, activates, deletes and transports
 *   development objects.
 *
 * What the model is shown within the set is the tool profile's
 * (`profiles.ts`), a filter of its own.
 */
import type { Parameter } from './authParameters.js';

/** The two sets. */
export const SET_NAMES = ['ro', 'rw'] as const;

export type ToolSetName = (typeof SET_NAMES)[number];

/** The set of a start that names none. */
export const DEFAULT_SET: ToolSetName = 'ro';

export const SET_CLI = '--set';
export const SET_ENV = 'MCP_SET';
export const SET_YAML = 'set';

/** `--set` / `MCP_SET` / YAML `set`: another value stops the start. */
export const SET_ROW: Parameter = {
  key: 'set',
  cli: SET_CLI,
  env: SET_ENV,
  yaml: SET_YAML,
  kind: 'enum',
  values: SET_NAMES,
  section: 'OPTIONS',
  help: 'Whether development objects may be changed, by the model, its scripts and its background runs alike: ro reads, debugs and runs code (class and program runs, unit tests, profiling, ATC) and changes no development object; rw also creates, changes, activates, deletes and transports them. What a program writes when it runs is the program’s, under the SAP user’s authorizations, under ro too. Fixed while the server runs. Not given: ro.',
};
