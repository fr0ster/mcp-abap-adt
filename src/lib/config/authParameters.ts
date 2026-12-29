/**
 * The parameter machinery, and the rows every binary shares.
 *
 * Each binary has a table of its own: `mcp-abap-adt` (core) the
 * destination, browser and login rows; `mcp-abap-adt-http` the Streamable HTTP
 * rows. Each row names a parameter in its
 * forms — CLI, environment variable and YAML key. The reader, the YAML
 * validator, the `--conf` template and the help text all read the table, so a
 * form cannot exist in one place and be missing in another, and an option of
 * another binary is in none of them. Precedence: CLI, then env, then YAML.
 *
 * A parameter of another binary, or one that is gone, is a removed parameter
 * of the table: its CLI and YAML forms stop the start, naming where it went
 *. Its environment variable is not read (an environment is inherited);
 * only `MCP_TRANSPORT`, which stated the transport, is refused there.
 *
 * A refusal names the parameter in the form the user used. It may quote the
 * user's own value (a port, an enum word): those are not secrets.
 *
 * Plain code over the arguments, no regular expression.
 */

import type { SqlLineBreak } from '@mcp-abap-adt/interfaces-adt';
import { isJsonObject, type JsonValue, jsonAt } from '../json';
import type { ProtocolOption } from '../protocol/modern.js';
import {
  DEFAULT_RESOURCE_MAX_MB,
  isResourceMaxMb,
  RESOURCE_MAX_MB_LIMIT,
  resourceMaxMbRefusal,
} from '../resources/index.js';
import {
  answerMaxKbRefusal,
  DEFAULT_SCRIPT_ANSWER_MAX_KB,
  isAnswerMaxKb,
} from '../scriptRuns/answerMaxKb.js';
import {
  DEFAULT_PARALLEL_CALLS,
  DEFAULT_SCRIPT_NESTING_DEPTH,
  DEFAULT_SCRIPT_RUNS_PARALLEL,
  isNestingDepth,
  isParallelCalls,
  nestingDepthRefusal,
  parallelCallsRefusal,
} from '../scriptRuns/parallelCalls.js';
import {
  DEFAULT_SESSION_KEEP_ALIVE_MINUTES,
  MAX_SESSION_KEEP_ALIVE_MINUTES,
  parseSessionKeepAliveMinutes,
} from '../sessionKeepAlive';
import {
  DEFAULT_STATE_IDLE_MINUTES,
  MAX_STATE_IDLE_MINUTES,
  parseStateIdleMinutes,
} from '../state/idleBound.js';
import { thrownAs } from '../thrownValue';
import type { ServedTransport } from './binaries.js';
import type { TlsConfig } from './IServerConfig.js';
import type { YamlConfig } from './yamlConfig.js';

/** A start the parameters refuse, in words that name parameters only. */
export class ParameterRefusal extends Error {
  readonly words: string;

  constructor(words: string) {
    super(words);
    this.name = 'ParameterRefusal';
    this.words = words;
  }
}

/** Whether `text` is one or more ASCII digits. Plain code. */
function isDigits(text: string): boolean {
  if (text.length === 0) return false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

export type ParameterKind =
  | 'string'
  | 'flag'
  | 'port'
  | 'enum'
  | 'list'
  | 'custom';

export type ParameterValue = string | number | boolean | readonly string[];

export interface Parameter {
  /** The field the value is read into. */
  readonly key: string;
  /** The CLI form the help shows first. */
  readonly cli: string;
  /** Further CLI forms, read after `cli` (`--http-host` beside `--host`). */
  readonly cliAliases?: readonly string[];
  /** Absent where the parameter has no environment form. */
  readonly env?: string;
  /** The YAML key; a dotted path for a nested one (`http.port`). Absent: no YAML form. */
  readonly yaml?: string;
  readonly kind: ParameterKind;
  /** An enum's words. */
  readonly values?: readonly string[];
  /** A custom row's reader: the typed value, or a throw in its own words. */
  readonly parse?: (raw: JsonValue, name: string) => ParameterValue;
  /**
   * The row's faults are told at start together with those of other lists
   * (`readActionLists`), so a launcher has the config file checked without
   * this row's value (`YamlCheck.actionListsAtStart`).
   */
  readonly refusedAtStart?: true;
  /** The value when no form gives one; also the template's value. */
  readonly default?: ParameterValue;
  /**
   * A flag the `--conf` template leaves unstated (an empty value) instead of
   * writing `false`: one whose stated `false` is refused in some starts
   * (`--restore-session` without `--deferred-logon`), so a template written
   * and used as it is never states it.
   */
  readonly unstatedInTemplate?: true;
  /**
   * The value the `--conf` template writes for a key with no default, quoted
   * as YAML must read it: a digit string (`"00"`) that YAML would otherwise
   * read as a number and lose its leading zeros.
   */
  readonly templateExample?: string;
  /**
   * A `port` that may be 0: a listener's port, where 0 is a free port the
   * system chooses (announced by the listener). Absent: 1-65535 only — a
   * port someone else must know in advance, such as a login callback.
   */
  readonly ephemeral?: true;
  /** The value placeholder of the help (`=<minutes>`); default by kind. */
  readonly valueHint?: string;
  /** The help section the row is listed under. */
  readonly section: string;
  /** The help sentence(s). */
  readonly help: string;
}

/**
 * A parameter that is not this binary's: gone (`--transport`), another
 * binary's (`--port` in core), one removed with its transport (`--sse-port`:
 * SSE was removed in 26.6.0), or one this binary refuses although the
 * parameter lives on (`--script-only-actions` under a model ceiling). Its CLI
 * and YAML forms — and its listed environment names — stop the start with
 * `words(form)`.
 */
export interface RemovedParameter {
  /** CLI names, matched as `--x` or `--x=…`. */
  readonly cli?: readonly string[];
  /** CLI name prefixes (`--http-`): every name that starts with one. */
  readonly cliPrefixes?: readonly string[];
  /**
   * Environment names that stop the start: a parameter that is gone
   * (`MCP_TRANSPORT`), and a live variable this binary refuses
   * (`MCP_SCRIPT_ONLY_ACTIONS` on a binary with a model ceiling, so a shared
   * environment setting it stops a tiny start). Another binary's own
   * variables are not listed: an environment is inherited, so they are not
   * read at all (the user's ruling).
   */
  readonly env?: readonly string[];
  /**
   * YAML keys: top-level, or a dotted path to a nested one
   * (`restrictions.script-only-actions`). A key present with any value —
   * null and an empty list included — is the parameter given.
   */
  readonly yaml?: readonly string[];
  /**
   * The refusal, given the form the user used (`--sse-port`, `MCP_TRANSPORT`,
   * `sse (config file)`) and the value it carried, as given: the text after
   * `=` or the next argument (CLI), the variable's value (env), the key's
   * value (YAML); `undefined` when the form carried none. Most refusals read
   * the form alone; a removed `--exposition` names the binary its words ask
   * for.
   */
  readonly words: (form: string, value?: JsonValue) => string;
}

/**
 * A top-level YAML key a launcher reads as a whole mapping of its own
 * (`profiles`): no CLI or environment form, its keys the configuration's
 * own names, so none is refused as unknown. The launcher refuses what it
 * cannot serve.
 */
export interface YamlMapping {
  readonly yaml: string;
}

export interface ParameterTable {
  /** The binary, for USAGE and the template's header. */
  readonly program: string;
  /**
   * The transport the binary serves: what its config file says of the SAP
   * system (one destination, or each request's headers). Absent: an
   * embedder's table, which says neither.
   */
  readonly served?: ServedTransport | undefined;
  readonly rows: readonly Parameter[];
  readonly removed: readonly RemovedParameter[];
  /** The mappings read beside the rows (`profiles`). Absent: none. */
  readonly mappings?: readonly YamlMapping[] | undefined;
}

type Source = 'cli' | 'env' | 'yaml';

function cliNames(p: Parameter): readonly string[] {
  return [p.cli, ...(p.cliAliases ?? [])];
}

/** `--x` of `--x=v`, else the argument itself. */
function argName(arg: string): string {
  const eq = arg.indexOf('=');
  return eq === -1 ? arg : arg.slice(0, eq);
}

/** The value at a dotted YAML path, or undefined. Plain code. */
function yamlAt(
  yaml: YamlConfig | null | undefined,
  dotted: string | undefined,
): JsonValue | undefined {
  if (!yaml || dotted === undefined) return undefined;
  return jsonAt(yaml, ...dotted.split('.'));
}

/**
 * The program's arguments, by contract: what a reader of a removed
 * parameter is handed (`process.argv.slice(2)`, by the embedder). A value
 * read from it is the program's input, like one read from the environment.
 */
interface ProgramArguments extends ReadonlyArray<string> {}

interface RemovedHit {
  readonly form: string;
  /** The value given: the program's input (CLI, environment, YAML). */
  readonly value: JsonValue | undefined;
  readonly removed: RemovedParameter;
}

/**
 * The value at a dotted YAML path, when the key is present (its value may
 * be null); `{ present: false }` when a section on the way is missing or not
 * a mapping. Plain code.
 */
function presentAt(
  yaml: YamlConfig,
  dotted: string,
): { readonly present: true; readonly value: JsonValue } | { present: false } {
  let at: JsonValue = yaml;
  for (const segment of dotted.split('.')) {
    if (!isJsonObject(at) || !Object.hasOwn(at, segment)) {
      return { present: false };
    }
    at = at[segment] ?? null;
  }
  return { present: true, value: at };
}

function removedYamlHits(
  table: ParameterTable,
  yaml?: YamlConfig | null,
): RemovedHit[] {
  if (!yaml) return [];
  const found: RemovedHit[] = [];
  for (const removed of table.removed) {
    for (const key of removed.yaml ?? []) {
      const read = presentAt(yaml, key);
      if (read.present) {
        found.push({
          form: `${key} (config file)`,
          value: read.value,
          removed,
        });
      }
    }
  }
  return found;
}

/** The first form of a removed parameter, as the user used it: CLI, then env, then YAML. */
function removedHit(
  table: ParameterTable,
  argv: ProgramArguments,
  env: NodeJS.ProcessEnv,
  yaml?: YamlConfig | null,
): RemovedHit | undefined {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith('--')) continue;
    const name = argName(arg);
    for (const removed of table.removed) {
      if (
        removed.cli?.includes(name) ||
        removed.cliPrefixes?.some((prefix) => name.startsWith(prefix))
      ) {
        // `--x=v` carries `v`; `--x v` the next argument unless it is a flag.
        const next = argv[index + 1];
        const value =
          arg.length > name.length
            ? arg.slice(name.length + 1)
            : next !== undefined && !next.startsWith('-')
              ? next
              : undefined;
        return { form: name, value, removed };
      }
    }
  }
  for (const removed of table.removed) {
    for (const name of removed.env ?? []) {
      if (env[name] !== undefined) {
        return { form: name, value: env[name], removed };
      }
    }
  }
  return removedYamlHits(table, yaml)[0];
}

/** Throws naming the first removed parameter found, in the form it was used. */
export function refuseRemovedParameters(
  table: ParameterTable,
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml?: YamlConfig | null,
): void {
  const hit = removedHit(table, argv, env, yaml);
  if (hit) throw new ParameterRefusal(hit.removed.words(hit.form, hit.value));
}

function nameIn(p: Parameter, source: Source, cliName?: string): string {
  if (source === 'cli') return cliName ?? p.cli;
  if (source === 'env') return p.env ?? p.cli;
  return `${p.yaml} (config file)`;
}

function valueHint(p: Parameter): string {
  if (p.valueHint !== undefined) return p.valueHint;
  if (p.kind === 'flag') return '[=true|false]';
  if (p.kind === 'port') return '=<port>';
  if (p.kind === 'enum') return `=<${p.values?.join('|')}>`;
  if (p.kind === 'list') return '=<a,b>';
  return '=<value>';
}

/** `a,b;c` → `['a', 'b', 'c']`, blanks dropped. Plain code. */
function splitList(text: string): string[] {
  const items: string[] = [];
  let current = '';
  for (const c of text) {
    if (c === ',' || c === ';') {
      items.push(current);
      current = '';
    } else {
      current += c;
    }
  }
  items.push(current);
  return items.map((item) => item.trim()).filter((item) => item.length > 0);
}

/** Convert one raw value to its typed form, or say why not. */
/**
 * What a config file value is when it is not one value: `a list`, `a
 * mapping`; `undefined` for a string, a number or a boolean.
 */
function compoundShapeOf(raw: JsonValue): string | undefined {
  if (Array.isArray(raw)) return 'a list';
  return raw !== null && typeof raw === 'object' ? 'a mapping' : undefined;
}

function convert(
  p: Parameter,
  name: string,
  raw: JsonValue | undefined,
): ParameterValue | undefined {
  if (raw === undefined || raw === null) return undefined;

  // Only a config file gives a list or a mapping: where the row takes one
  // value (a list row: a list of values), it is refused, naming the key —
  // never read through its text (`[object Object]`, `a,b`).
  const shape = compoundShapeOf(raw);
  if (p.kind === 'list') {
    if (shape === 'a mapping') {
      throw new ParameterRefusal(
        `Invalid ${name}: a mapping where a list is expected`,
      );
    }
    if (
      Array.isArray(raw) &&
      raw.some((item) => item !== null && typeof item === 'object')
    ) {
      throw new ParameterRefusal(
        `Invalid ${name}: every item of the list is one value, not a list or a mapping`,
      );
    }
  } else if (shape !== undefined && p.kind !== 'custom' && p.kind !== 'flag') {
    throw new ParameterRefusal(
      `Invalid ${name}: ${shape} where one value is expected`,
    );
  }

  if (p.kind === 'custom') {
    if (typeof raw === 'string' && raw.trim() === '') return undefined;
    try {
      return p.parse?.(raw, name);
    } catch (error) {
      // A row's reader words its refusal as a ParameterRefusal; any other
      // throw gets fixed words — its message never reaches the refusal.
      const refusal = thrownAs(error, ParameterRefusal);
      throw new ParameterRefusal(
        refusal !== undefined ? refusal.words : `Invalid ${name}`,
      );
    }
  }

  if (p.kind === 'flag') {
    if (typeof raw === 'boolean') return raw;
    // A list or a map is no flag, whatever its text (`[true]`).
    if (typeof raw === 'object') {
      throw new ParameterRefusal(`Invalid ${name}. Must be true or false`);
    }
    const word = String(raw).trim().toLowerCase();
    if (word === '') return undefined;
    if (word === 'true') return true;
    if (word === 'false') return false;
    throw new ParameterRefusal(
      `Invalid ${name}: "${String(raw)}". Must be true or false`,
    );
  }

  if (p.kind === 'list') {
    const items = Array.isArray(raw)
      ? raw.flatMap((item) => splitList(String(item)))
      : splitList(String(raw));
    return items.length > 0 ? items : undefined;
  }

  const text = String(raw).trim();
  if (text === '') return undefined;

  if (p.kind === 'port') {
    const port = isDigits(text) ? Number.parseInt(text, 10) : Number.NaN;
    const lowest = p.ephemeral === true ? 0 : 1;
    if (!Number.isInteger(port) || port < lowest || port > 65535) {
      throw new ParameterRefusal(
        p.ephemeral === true
          ? `Invalid ${name}: "${text}". Must be a port between 0 and 65535 (0: one the system chooses)`
          : `Invalid ${name}: "${text}". Must be a port between 1 and 65535`,
      );
    }
    return port;
  }

  if (p.kind === 'enum') {
    const word = text.toLowerCase();
    if (!p.values?.includes(word)) {
      throw new ParameterRefusal(
        `Invalid ${name}: "${text}". Must be one of: ${p.values?.join(', ')}`,
      );
    }
    return word;
  }

  return text;
}

/** The CLI form: `--x=v`, `--x v`, or a bare flag, by the first name given. */
function readCli(
  p: Parameter,
  argv: readonly string[],
): { name: string; raw: string | boolean } | undefined {
  for (const name of cliNames(p)) {
    for (let i = 0; i < argv.length; i++) {
      const arg = argv[i];
      if (arg === name) {
        const next = argv[i + 1];
        if (p.kind === 'flag') {
          // A flag's value follows `=`: a separate `true` / `false` after a
          // bare flag is refused, never read as its value nor left behind.
          const word = next?.trim().toLowerCase();
          if (next !== undefined && (word === 'true' || word === 'false')) {
            throw new ParameterRefusal(
              `${name} ${next}: a flag's value follows "=" — write ${name}=${word}`,
            );
          }
          return { name, raw: true };
        }
        if (next === undefined || next.startsWith('-')) {
          throw new ParameterRefusal(
            `${name} needs a value: ${name}${valueHint(p)}`,
          );
        }
        return { name, raw: next };
      }
      if (arg.startsWith(`${name}=`)) {
        return { name, raw: arg.slice(name.length + 1) };
      }
    }
  }
  return undefined;
}

/** One row's value and the form it came from; undefined when set nowhere. */
function readRow(
  p: Parameter,
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml?: YamlConfig | null,
): { value: ParameterValue; source: string } | undefined {
  const cli = readCli(p, argv);
  const cliName = nameIn(p, 'cli', cli?.name);
  const fromCli = convert(p, cliName, cli?.raw);
  if (fromCli !== undefined) return { value: fromCli, source: cliName };
  const envName = nameIn(p, 'env');
  const fromEnv = convert(
    p,
    envName,
    p.env === undefined ? undefined : env[p.env],
  );
  if (fromEnv !== undefined) return { value: fromEnv, source: envName };
  const yamlName = nameIn(p, 'yaml');
  const fromYaml = convert(p, yamlName, yamlAt(yaml, p.yaml));
  if (fromYaml !== undefined) return { value: fromYaml, source: yamlName };
  return undefined;
}

/** A value a row is given, as given, and the form that gives it. */
export interface StatedValue {
  readonly form: string;
  readonly raw: JsonValue;
}

/**
 * What the row `p` is given: the value in force (CLI over env over YAML; a
 * blank one is not given) and the config file's where another overrides it,
 * since a config file is checked whole.
 */
export function statedValues(
  p: Parameter,
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml?: YamlConfig | null,
): readonly StatedValue[] {
  const given = (form: string, raw: JsonValue | undefined): StatedValue[] =>
    raw === undefined ||
    raw === null ||
    (typeof raw === 'string' && raw.trim() === '')
      ? []
      : [{ form, raw }];
  const cli = readCli(p, argv);
  return [
    ...[
      ...given(nameIn(p, 'cli', cli?.name), cli?.raw),
      ...given(nameIn(p, 'env'), p.env === undefined ? undefined : env[p.env]),
    ].slice(0, 1),
    ...given(nameIn(p, 'yaml'), yamlAt(yaml, p.yaml)),
  ];
}

/**
 * Read every row of the table: CLI beats env beats YAML; a row set nowhere
 * takes its default, or is absent. A removed parameter's CLI or YAML form (or
 * the env name of one that is gone) is refused first.
 */
export function readParameters(
  table: ParameterTable,
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml?: YamlConfig | null,
): Record<string, ParameterValue> {
  refuseRemovedParameters(table, argv, env, yaml);
  const out: Record<string, ParameterValue> = {};
  for (const p of table.rows) {
    const read = readRow(p, argv, env, yaml);
    if (read !== undefined) out[p.key] = read.value;
    else if (p.default !== undefined) out[p.key] = p.default;
  }
  return out;
}

/** The edit distance of two names, by plain code (two rows of the table). */
function editDistance(a: string, b: string): number {
  let previous: number[] = [];
  for (let j = 0; j <= b.length; j += 1) previous.push(j);
  for (let i = 1; i <= a.length; i += 1) {
    const current: number[] = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current.push(
        Math.min(
          (previous[j] ?? 0) + 1,
          (current[j - 1] ?? 0) + 1,
          (previous[j - 1] ?? 0) + cost,
        ),
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/**
 * The known name `name` may mean: the same once `_` reads `-` and case is
 * folded, else the closest within two edits. Plain string comparison.
 */
function closestName(
  name: string,
  known: readonly string[],
): string | undefined {
  const folded = (text: string) => text.toLowerCase().split('_').join('-');
  const same = known.find((each) => folded(each) === folded(name));
  if (same !== undefined) return same;
  let best: string | undefined;
  let bestDistance = 3;
  for (const each of known) {
    const distance = editDistance(folded(name), folded(each));
    if (distance < bestDistance) {
      best = each;
      bestDistance = distance;
    }
  }
  return best;
}

/** Whether a CLI name is a removed parameter's of the table. */
function isRemovedCli(table: ParameterTable, name: string): boolean {
  return table.removed.some(
    (removed) =>
      (removed.cli?.includes(name) ?? false) ||
      (removed.cliPrefixes?.some((prefix) => name.startsWith(prefix)) ?? false),
  );
}

/**
 * Every argument of a start must be read: each is a row's CLI name (or its
 * `=` form) or a removed parameter's (whose own words refuse it later); a
 * row's two-word value (`--port 3000`) is its value. Anything else — an
 * unknown name, a positional, a single-dash word other than `-h` / `-v`,
 * which are answered before — is refused naming it, and a row stated twice
 * (in any of its names) is refused naming both forms. Called with a binary's
 * whole table, before its rows are read.
 */
export function refuseUnreadArguments(
  table: ParameterTable,
  argv: readonly string[],
): void {
  // `--conf` is read for every table (`readConfigFile`), listed or not.
  const rows = table.rows.includes(CONF_ROW)
    ? table.rows
    : [CONF_ROW, ...table.rows];
  const seen = new Map<Parameter, string>();
  const known = rows.flatMap(cliNames);
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? '';
    if (!arg.startsWith('-')) {
      throw new ParameterRefusal(
        `"${arg}" is not an argument of ${table.program}: every argument is --name or --name=<value>`,
      );
    }
    if (
      arg === '-h' ||
      arg === '-v' ||
      arg === '--help' ||
      arg === '--version'
    ) {
      continue;
    }
    const name = argName(arg);
    const row = rows.find((each) => cliNames(each).includes(name));
    const twoWord = arg.length === name.length;
    const next = argv[index + 1];
    const takesNext = twoWord && next !== undefined && !next.startsWith('-');
    if (row === undefined) {
      if (name.startsWith('--') && isRemovedCli(table, name)) {
        if (takesNext) index += 1;
        continue;
      }
      const near = name.startsWith('--') ? closestName(name, known) : undefined;
      throw new ParameterRefusal(
        `${name} is not an argument of ${table.program}${near === undefined ? '' : `; did you mean ${near}?`}`,
      );
    }
    const word = next?.trim().toLowerCase();
    if (
      row.kind === 'flag' &&
      twoWord &&
      next !== undefined &&
      (word === 'true' || word === 'false')
    ) {
      throw new ParameterRefusal(
        `${name} ${next}: a flag's value follows "=" — write ${name}=${word}`,
      );
    }
    let form = arg;
    if (row.kind !== 'flag' && takesNext) {
      form = `${arg} ${next}`;
      index += 1;
    }
    const earlier = seen.get(row);
    if (earlier !== undefined) {
      throw new ParameterRefusal(
        `${row.cli} is given twice (${earlier}, ${form}): state it once`,
      );
    }
    seen.set(row, form);
  }
}

/**
 * The form a parameter was read from, named as a refusal names it: `--env`,
 * `MCP_ENV_PATH`, `env-path (config file)`. Undefined when it is set nowhere.
 * Same precedence as `readParameters`.
 */
export function parameterSource(
  table: ParameterTable,
  key: string,
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml?: YamlConfig | null,
): string | undefined {
  const p = table.rows.find((row) => row.key === key);
  if (!p) return undefined;
  return readRow(p, argv, env, yaml)?.source;
}

/**
 * A YAML key that names a secret or a session value. YAML is configuration
 * only: secrets and the session live in .env or the environment.
 */
const SECRET_KEY_FRAGMENTS = [
  'password',
  'passphrase',
  'secret',
  'token',
  'cookie',
  'refresh',
  'credential',
] as const;

/** Every secret- or session-looking key at any depth, by its dotted path. Never a value. */
export function findSecretYamlKeys(value: JsonValue, prefix = ''): string[] {
  if (value === null || typeof value !== 'object') return [];
  const found: string[] = [];
  const members: [string, JsonValue][] = Array.isArray(value)
    ? value.map((v, i) => [String(i), v])
    : Object.entries(value);
  for (const [key, inner] of members) {
    const path = prefix ? `${prefix}.${key}` : key;
    const lower = key.toLowerCase();
    if (
      !Array.isArray(value) &&
      SECRET_KEY_FRAGMENTS.some((f) => lower.includes(f))
    ) {
      found.push(path);
    }
    found.push(...findSecretYamlKeys(inner, path));
  }
  return found;
}

/**
 * Every key of a config file that is no row's: at each level a key must be a
 * row's YAML key or the section of one (`http` of `http.port`); the key of
 * a removed parameter (top-level or dotted) is refused in its own words,
 * not here. Each is
 * named by its dotted path, with the known key of its level it may mean.
 */
function unknownYamlKeys(table: ParameterTable, yaml: YamlConfig): string[] {
  const paths = [
    ...table.rows.flatMap((p) =>
      p.yaml === undefined ? [] : [p.yaml.split('.')],
    ),
    // A mapping is a leaf: its keys are the configuration's own names.
    ...(table.mappings ?? []).map((mapping) => [mapping.yaml]),
  ];
  // A removed key by its segments: a literal dotted key
  // (`restrictions.script-only-actions` at the top level) is not the nested
  // one the removal names, so it is judged as any other key.
  const removed = table.removed.flatMap((each) =>
    (each.yaml ?? []).map((key) => key.split('.')),
  );
  const isRemoved = (path: readonly string[]) =>
    removed.some(
      (segments) =>
        segments.length === path.length &&
        segments.every((segment, i) => segment === path[i]),
    );
  const found: string[] = [];
  const walk = (value: JsonValue, prefix: readonly string[]) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return;
    }
    const under = paths.filter((segments) =>
      prefix.every((segment, i) => segments[i] === segment),
    );
    const known = [
      ...new Set(
        under.flatMap((segments) => {
          const next = segments[prefix.length];
          return next === undefined ? [] : [next];
        }),
      ),
    ];
    for (const [key, inner] of Object.entries(value)) {
      const path = [...prefix, key];
      if (isRemoved(path)) continue;
      if (!known.includes(key)) {
        const near = closestName(key, known);
        found.push(
          `Config file key "${path.join('.')}" is not a parameter of this binary${near === undefined ? '' : `; did you mean "${[...prefix, near].join('.')}"?`}`,
        );
        continue;
      }
      const leaf = under.some(
        (segments) =>
          segments.length === path.length &&
          segments.every((segment, i) => segment === path[i]),
      );
      if (!leaf) walk(inner, path);
    }
  };
  walk(yaml, []);
  return found;
}

/**
 * Every section of a config file that is not a mapping of its keys: at each
 * level a row's YAML key passes through (`http` and `http.tls` of
 * `http.tls.cert`), the value must be a mapping, YAML null or an empty
 * value (not given). A list or a value there is refused, naming the key and
 * the keys it holds — never skipped, so nothing stated is ignored. The keys
 * under a refused section are not read (and not refused again).
 */
function sectionShapeErrors(table: ParameterTable, yaml: YamlConfig): string[] {
  const sections = new Map<string, Set<string>>();
  for (const p of table.rows) {
    if (p.yaml === undefined) continue;
    const segments = p.yaml.split('.');
    for (let depth = 1; depth < segments.length; depth += 1) {
      const section = segments.slice(0, depth).join('.');
      const held = sections.get(section) ?? new Set<string>();
      held.add(segments[depth] ?? '');
      sections.set(section, held);
    }
  }
  const found: string[] = [];
  for (const [section, held] of sections) {
    const value = jsonAt(yaml, ...section.split('.'));
    if (value === undefined || value === null || isJsonObject(value)) continue;
    if (typeof value === 'string' && value.trim() === '') continue;
    const shape = Array.isArray(value) ? 'a list' : 'a value';
    found.push(
      `Config file key "${section}" is ${shape}: it must be a mapping of its keys (${[...held].join(', ')})`,
    );
  }
  return found;
}

/** How a config file is checked; the whole of it by default. */
export interface YamlCheck {
  /**
   * The caller tells the faults of the action lists itself, with those of
   * their other forms (`readActionLists`): a launcher at its start. Their
   * values are then left unchecked here.
   */
  readonly actionListsAtStart?: true;
}

/** Every refusal of a YAML file against the table: removed keys, secrets, values. */
export function validateYamlParameters(
  table: ParameterTable,
  yaml: YamlConfig,
  check: YamlCheck = {},
): string[] {
  const errors: string[] = removedYamlHits(table, yaml).map(
    ({ form, value, removed }) => removed.words(form, value),
  );
  errors.push(
    ...findSecretYamlKeys(yaml).map(
      (key) =>
        `Config file key "${key}" looks like a secret or a session value. YAML is configuration only: put secrets and the session in .env or the environment`,
    ),
  );
  errors.push(...sectionShapeErrors(table, yaml));
  errors.push(...unknownYamlKeys(table, yaml));
  for (const p of table.rows) {
    if (p.yaml === undefined) continue;
    if (check.actionListsAtStart === true && p.refusedAtStart === true) {
      continue;
    }
    try {
      convert(p, nameIn(p, 'yaml'), yamlAt(yaml, p.yaml));
    } catch (error) {
      const refusal = thrownAs(error, ParameterRefusal);
      errors.push(refusal !== undefined ? refusal.words : `Invalid ${p.yaml}`);
    }
  }
  return errors;
}

const HELP_COLUMN = 35;
const HELP_WIDTH = 100;

/** `text` wrapped at word boundaries, each further line indented by `indent`. */
function wrap(text: string, indent: number): string {
  const words = text.split(' ').filter((word) => word.length > 0);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (
      line.length > 0 &&
      indent + line.length + 1 + word.length > HELP_WIDTH
    ) {
      lines.push(line);
      line = word;
    } else {
      line = line.length > 0 ? `${line} ${word}` : word;
    }
  }
  if (line.length > 0) lines.push(line);
  return lines.join(`\n${' '.repeat(indent)}`);
}

function rowHelp(p: Parameter): string {
  const head = `  ${p.cli}${valueHint(p)}`;
  const pad =
    head.length < HELP_COLUMN
      ? head.padEnd(HELP_COLUMN)
      : `${head}\n${' '.repeat(HELP_COLUMN)}`;
  const forms: string[] = [];
  if (p.cliAliases?.length) forms.push(`also: ${p.cliAliases.join(', ')}`);
  if (p.env) forms.push(`env: ${p.env}`);
  if (p.yaml) forms.push(`yaml: ${p.yaml}`);
  const formLine =
    forms.length > 0 ? `\n${' '.repeat(HELP_COLUMN)}${forms.join(', ')}` : '';
  return `${pad}${wrap(p.help, HELP_COLUMN)}${formLine}`;
}

/** The table's rows, under their sections, in the table's order. */
export function parametersHelp(table: ParameterTable): string {
  const sections: string[] = [];
  const rows = new Map<string, Parameter[]>();
  for (const p of table.rows) {
    if (!rows.has(p.section)) {
      rows.set(p.section, []);
      sections.push(p.section);
    }
    rows.get(p.section)?.push(p);
  }
  return sections
    .map(
      (section) =>
        `${section}:\n${(rows.get(section) ?? []).map(rowHelp).join('\n')}`,
    )
    .join('\n\n');
}

/**
 * The help text of a binary: USAGE, its description, its table, then the
 * sections it adds (the tools, the environment, examples). Every
 * option listed is one the binary reads; none of another binary's is.
 */
export function generateHelp(
  table: ParameterTable,
  options: { description: string; sections?: readonly string[] },
): string {
  return `
MCP ABAP ADT Server - SAP ABAP Development Tools MCP Integration

USAGE:
  ${table.program} [options]

DESCRIPTION:
${options.description}

  --help, -h                       Show this help message
  --version, -v                    Show the version
  --init-conf <name>               Write the config <name>, every setting commented out, into
                                   conf/ of the folder that holds sessions/ and exit; start
                                   with --conf @<name>

  Each parameter has a CLI form, and an environment and a YAML form where listed; the
  CLI wins over the environment, which wins over the YAML file. A flag is --flag (true)
  or --flag=true|false; --flag false, in two words, is refused. An invalid value is
  refused at startup, and so is a parameter of another binary, naming the binary that
  serves it, an argument or a YAML key no row of this binary reads, and a parameter
  given twice. Secrets and the session live in .env or the environment, never in YAML:
  the server refuses a YAML key that looks like one.

${parametersHelp(table)}
${(options.sections ?? []).join('\n')}
`;
}

// ============================================================================
// The shared rows
// ============================================================================

/** `--conf` / `--config`: the YAML file. Read before the others; no env or YAML form. */
export const CONF_ROW: Parameter = {
  key: 'configFile',
  cli: '--conf',
  cliAliases: ['--config'],
  kind: 'string',
  valueHint: '=<path|@name>',
  section: 'OPTIONS',
  help: 'The YAML config file: @<name> reads the config <name> that --init-conf <name> wrote into conf/ of the folder that holds sessions/; anything else is a path, and a path where no file is gets a template of this binary written there, and the start ends. Command-line arguments and the environment override its values',
};

export const STATE_IDLE_CLI = '--state-idle-minutes';
export const STATE_IDLE_ENV = 'MCP_STATE_IDLE_MINUTES';
export const STATE_IDLE_YAML = 'state-idle-minutes';

/**
 * `--state-idle-minutes` / `MCP_STATE_IDLE_MINUTES` / `state-idle-minutes`:
 * the idle bound on held state, the owner's one exception to "no timeouts",
 * as main reads it (a whole number, 30 to 35 791, default 30), in the
 * Streamable HTTP binaries' tables. stdio has no idle bound: core's table refuses
 * the CLI flag and the YAML key as a removed parameter, and does not read
 * the environment variable (another binary's).
 */
export const STATE_IDLE_ROW: Parameter = {
  key: 'stateIdleMinutes',
  cli: STATE_IDLE_CLI,
  env: STATE_IDLE_ENV,
  yaml: STATE_IDLE_YAML,
  kind: 'custom',
  parse: (raw, name) => {
    try {
      return parseStateIdleMinutes(raw, name);
    } catch (error) {
      // main's own reader words the refusal (it quotes only the user's value);
      // the row hands those words on as its refusal, as main prints them.
      const failure = thrownAs(error, Error);
      throw new ParameterRefusal(
        failure !== undefined ? failure.message : `Invalid ${name}`,
      );
    }
  },
  default: DEFAULT_STATE_IDLE_MINUTES,
  valueHint: '=<minutes>',
  section: 'HELD STATE',
  help: `Held state (a debug session) ends after this many minutes without a tool call. Default and minimum: 30; maximum: ${MAX_STATE_IDLE_MINUTES}; a whole number. Activity is a tool call on the instance; a call in flight (a wait on the server) pauses the bound, and a listener's own background re-poll does not count.`,
};

export const BATCH_KEEP_RAW_PARTS_CLI = '--batch-keep-raw-parts';
export const BATCH_KEEP_RAW_PARTS_ENV = 'MCP_BATCH_KEEP_RAW_PARTS';
export const BATCH_KEEP_RAW_PARTS_YAML = 'batch.keepRawParts';

/**
 * `--batch-keep-raw-parts` / `MCP_BATCH_KEEP_RAW_PARTS` / YAML
 * `batch.keepRawParts`: whether each answer of a batch keeps the raw part
 * it came in (status, status text, headers, body). `true` or `false`,
 * default `false`; anything else is refused at startup. In every binary's
 * table, read alone by `readBatchKeepRawParts`.
 */
export const BATCH_KEEP_RAW_PARTS_ROW: Parameter = {
  key: 'batchKeepRawParts',
  cli: BATCH_KEEP_RAW_PARTS_CLI,
  env: BATCH_KEEP_RAW_PARTS_ENV,
  yaml: BATCH_KEEP_RAW_PARTS_YAML,
  kind: 'flag',
  default: false,
  section: 'BATCH MODE',
  help: "Each answer of a batch (HandlerBatch answers, DebugBatchAnswers) also carries the raw part it came in: SAP's status, status text, headers and body, as they came. Default: false.",
};

export const BATCH_PARTS_PER_ENVELOPE_CLI = '--batch-parts-per-envelope';
export const BATCH_PARTS_PER_ENVELOPE_ENV = 'MCP_BATCH_PARTS_PER_ENVELOPE';
export const BATCH_PARTS_PER_ENVELOPE_YAML = 'batch.partsPerEnvelope';

/** The fewest reads a consumer's bound on an envelope may set. */
export const MIN_PARTS_PER_ENVELOPE = 1;

/**
 * The parts one ADT batch envelope carries when the consumer sets no bound
 * (the owner, 2026-12-29): large envelopes load the system.
 */
export const DEFAULT_PARTS_PER_ENVELOPE = 100;

/** The start log's line of the bound in force: the consumer's, or the default and why. */
export function partsPerEnvelopeStartLine(bound: number | undefined): string {
  return bound === undefined
    ? `[MCP] ADT batch envelopes: at most ${DEFAULT_PARTS_PER_ENVELOPE} parts each (the default: large envelopes load the system; --batch-parts-per-envelope sets another)`
    : `[MCP] ADT batch envelopes: at most ${bound} parts each (--batch-parts-per-envelope)`;
}

/** The refusal of a parts-per-envelope bound, in fixed words: the value is never echoed. */
export function partsPerEnvelopeRefusal(name: string): string {
  return `Invalid ${name}: must be a positive whole number of parts`;
}

/**
 * `--batch-parts-per-envelope`'s value: a whole number from
 * `MIN_PARTS_PER_ENVELOPE`, read by plain code — ASCII digits as a string,
 * or a YAML integer; a list, a mapping, a boolean or a fraction is refused.
 */
export function parsePartsPerEnvelope(raw: JsonValue, name: string): number {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const value =
    typeof raw === 'number'
      ? raw
      : isDigits(text)
        ? Number.parseInt(text, 10)
        : Number.NaN;
  if (!Number.isSafeInteger(value) || value < MIN_PARTS_PER_ENVELOPE) {
    throw new ParameterRefusal(partsPerEnvelopeRefusal(name));
  }
  return value;
}

/**
 * `--batch-parts-per-envelope` / `MCP_BATCH_PARTS_PER_ENVELOPE` / YAML
 * `batch.partsPerEnvelope`: the consumer's bound on the parts (requests) one ADT batch
 * envelope carries (`runPhaseOutcome`, the batch end, `ExecuteReadEnvelope`).
 * Not given (or blank): `DEFAULT_PARTS_PER_ENVELOPE` (100), because large
 * envelopes load the system. In every binary's table.
 */
export const BATCH_PARTS_PER_ENVELOPE_ROW: Parameter = {
  key: 'batchPartsPerEnvelope',
  cli: BATCH_PARTS_PER_ENVELOPE_CLI,
  env: BATCH_PARTS_PER_ENVELOPE_ENV,
  yaml: BATCH_PARTS_PER_ENVELOPE_YAML,
  kind: 'custom',
  parse: parsePartsPerEnvelope,
  valueHint: '=<parts>',
  section: 'BATCH MODE',
  help: `The most parts (requests) one ADT batch envelope carries — when a single tool call reads several objects at once (GetEnhancements, SearchSource, package listings and walks, function module group checks, …), at a batch end and at ExecuteReadEnvelope: the parts go in consecutive envelopes of balanced size, a read's (a call's) requests always together in one envelope; one that needs more parts than this is answered an error naming both numbers, and nothing of it is sent. A positive whole number. Default (not given or blank): ${DEFAULT_PARTS_PER_ENVELOPE}, because large envelopes load the system.`,
};

export const REQUESTS_IN_FLIGHT_CLI = '--requests-in-flight';
export const REQUESTS_IN_FLIGHT_ENV = 'MCP_REQUESTS_IN_FLIGHT';
export const REQUESTS_IN_FLIGHT_YAML = 'requests.inFlight';

/** The refusal of a requests-in-flight bound, in fixed words: the value is never echoed. */
export function requestsInFlightRefusal(name: string): string {
  return `Invalid ${name}: must be a positive whole number of requests`;
}

/**
 * `--requests-in-flight`'s value: a whole number of at least 1, read by plain
 * code — ASCII digits as a string, or a YAML integer.
 */
export function parseRequestsInFlight(raw: JsonValue, name: string): number {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const value =
    typeof raw === 'number'
      ? raw
      : isDigits(text)
        ? Number.parseInt(text, 10)
        : Number.NaN;
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new ParameterRefusal(requestsInFlightRefusal(name));
  }
  return value;
}

/**
 * `--requests-in-flight` / `MCP_REQUESTS_IN_FLIGHT` / YAML
 * `requests.inFlight`: the consumer's bound on the requests a call keeps in
 * flight at once where it reads several objects one request each (#391, the
 * owner: no number of the server's). No default: not given, one at a time.
 * An RFC connection keeps one whatever this says (`readsInFlight`). In every
 * binary's table.
 */
export const REQUESTS_IN_FLIGHT_ROW: Parameter = {
  key: 'requestsInFlight',
  cli: REQUESTS_IN_FLIGHT_CLI,
  env: REQUESTS_IN_FLIGHT_ENV,
  yaml: REQUESTS_IN_FLIGHT_YAML,
  kind: 'custom',
  parse: parseRequestsInFlight,
  valueHint: '=<requests>',
  section: 'OPTIONS',
  help: 'The most requests one tool call keeps in flight at once where it reads several objects one request each (SearchSource without an ADT batch, package listings and walks with descriptions, …). A positive whole number. Default (not given or blank): one at a time. Over RFC always one at a time: one RFC session answers one call at a time.',
};

export const BATCH_OPEN_ENVELOPES_CLI = '--batch-open-envelopes';
export const BATCH_OPEN_ENVELOPES_ENV = 'MCP_BATCH_OPEN_ENVELOPES';
export const BATCH_OPEN_ENVELOPES_YAML = 'batch.openEnvelopes';

/** The refusal of an open-envelopes bound, in fixed words: the value is never echoed. */
export function openEnvelopesRefusal(name: string): string {
  return `Invalid ${name}: must be a positive whole number of envelopes`;
}

/**
 * `--batch-open-envelopes`'s value: a whole number from 1, read by plain
 * code — ASCII digits as a string, or a YAML integer; a list, a mapping, a
 * boolean or a fraction is refused.
 */
export function parseOpenEnvelopes(raw: JsonValue, name: string): number {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const value =
    typeof raw === 'number'
      ? raw
      : isDigits(text)
        ? Number.parseInt(text, 10)
        : Number.NaN;
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new ParameterRefusal(openEnvelopesRefusal(name));
  }
  return value;
}

/**
 * `value` when it is a bound an owner can keep — a whole number from 1 —,
 * else a throw naming `name`. For the bound an embedder states in its
 * options (`openEnvelopes`); the configured one is read by
 * `BATCH_OPEN_ENVELOPES_ROW`.
 */
export function openEnvelopesOf(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(openEnvelopesRefusal(name));
  }
  return value;
}

/**
 * `--batch-open-envelopes` / `MCP_BATCH_OPEN_ENVELOPES` / YAML
 * `batch.openEnvelopes`: the consumer's bound on the envelopes one long
 * session holds open (the core binaries' read envelopes). No default:
 * not given (or blank), the server sets no bound. In every binary's table.
 */
export const BATCH_OPEN_ENVELOPES_ROW: Parameter = {
  key: 'batchOpenEnvelopes',
  cli: BATCH_OPEN_ENVELOPES_CLI,
  env: BATCH_OPEN_ENVELOPES_ENV,
  yaml: BATCH_OPEN_ENVELOPES_YAML,
  kind: 'custom',
  parse: parseOpenEnvelopes,
  valueHint: '=<envelopes>',
  section: 'BATCH MODE',
  help: 'The most envelopes one long session holds open at once (the core binaries: CreateReadEnvelope collects read calls under an envelope_handle, sent together by ExecuteReadEnvelope). A create at the bound is refused, and nothing is evicted: execute or discard one first. A positive whole number. Default (not given or blank): no bound.',
};

export const READ_BUFFER_CLI = '--read-buffer';
export const READ_BUFFER_ENV = 'MCP_READ_BUFFER';
export const READ_BUFFER_YAML = 'read-buffer.enabled';

/**
 * `--read-buffer` / `MCP_READ_BUFFER` / YAML `read-buffer.enabled`: whether
 * each instance keeps the sources a partial read fetched, so the next read
 * of the same object downloads only what SAP answers changed (a kept text
 * is used only on SAP's `304`). `true` or `false`, default
 * `true`; `false` reads every partial read whole. In every binary's table.
 */
export const READ_BUFFER_ROW: Parameter = {
  key: 'readBuffer',
  cli: READ_BUFFER_CLI,
  env: READ_BUFFER_ENV,
  yaml: READ_BUFFER_YAML,
  kind: 'flag',
  default: true,
  section: 'OPTIONS',
  help: 'Keeps in memory, per server instance, the sources and class outlines a partial read (GetSourcePart, GetObjectOutline, compact HandlerRead outline and elements) fetched, with the ETag SAP answered. A later partial read of the same object asks SAP whether each kept text changed (If-None-Match) and downloads only what did: a kept text is used only when SAP answers 304 Not Modified on that read. true or false; on by default (an empty value counts as not given). false: every partial read reads whole. The size of the memory is --read-buffer-mb.',
};

export const READ_BUFFER_MB_CLI = '--read-buffer-mb';
export const READ_BUFFER_MB_ENV = 'MCP_READ_BUFFER_MB';
export const READ_BUFFER_MB_YAML = 'read-buffer.mb';

/** The refusal of a read-buffer bound, in fixed words: the value is never echoed. */
export function readBufferMbRefusal(name: string): string {
  return `Invalid ${name}: must be a whole number of megabytes from 1`;
}

/**
 * `--read-buffer-mb`'s value: a whole number from 1, read by plain code —
 * ASCII digits as a string, or a YAML integer.
 */
export function parseReadBufferMb(raw: JsonValue, name: string): number {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const value =
    typeof raw === 'number'
      ? raw
      : isDigits(text)
        ? Number.parseInt(text, 10)
        : Number.NaN;
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new ParameterRefusal(readBufferMbRefusal(name));
  }
  return value;
}

/**
 * `--read-buffer-mb` / `MCP_READ_BUFFER_MB` / YAML `read-buffer.mb`: the
 * most megabytes of sources and class outlines one instance's read buffer holds. A whole number
 * from 1, no default (not given: the buffer is unbounded). Given while the buffer is off it is refused
 * (`readBufferSettings`). In every binary's table.
 */
export const READ_BUFFER_MB_ROW: Parameter = {
  key: 'readBufferMb',
  cli: READ_BUFFER_MB_CLI,
  env: READ_BUFFER_MB_ENV,
  yaml: READ_BUFFER_MB_YAML,
  kind: 'custom',
  parse: parseReadBufferMb,
  valueHint: '=<megabytes>',
  section: 'OPTIONS',
  help: 'The most megabytes of sources and class outlines one instance keeps in the read buffer; when a new entry does not fit, the least recently used are dropped. A whole number from 1. Not given or blank: the buffer is unbounded and drops nothing. Refused when the buffer is off (--read-buffer=false).',
};

/**
 * The read buffer's settings a binary hands to its host: `false` when the
 * buffer is off, else its bound in megabytes. A bound given while the buffer
 * is off is refused, naming both forms as they were given.
 */
export function readBufferSettings(
  table: ParameterTable,
  values: Record<string, ParameterValue>,
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml?: YamlConfig | null,
): { maxMegabytes?: number | undefined } | false {
  if (values.readBuffer === false) {
    const bound = parameterSource(table, 'readBufferMb', argv, env, yaml);
    if (bound !== undefined) {
      const buffer =
        parameterSource(table, 'readBuffer', argv, env, yaml) ??
        READ_BUFFER_CLI;
      throw new ParameterRefusal(
        `${bound} is given while ${buffer} turns the read buffer off: give one of them`,
      );
    }
    return false;
  }
  const mb = values.readBufferMb;
  return typeof mb === 'number' ? { maxMegabytes: mb } : {};
}

export const RESOURCE_MAX_MB_CLI = '--resource-max-mb';
export const RESOURCE_MAX_MB_ENV = 'MCP_RESOURCE_MAX_MB';
export const RESOURCE_MAX_MB_YAML = 'resources.max-mb';

/**
 * `--resource-max-mb`'s value (spec §3.3): a whole number of MiB from 4 to
 * the largest representable bound (`RESOURCE_MAX_MB_LIMIT`), read by plain
 * code — ASCII digits as a string, or a YAML integer. Any other value is
 * refused in fixed words, never repeated.
 */
export function parseResourceMaxMb(raw: JsonValue, name: string): number {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const value =
    typeof raw === 'number'
      ? raw
      : isDigits(text)
        ? Number.parseInt(text, 10)
        : Number.NaN;
  if (!isResourceMaxMb(value)) {
    throw new ParameterRefusal(resourceMaxMbRefusal(name));
  }
  return value;
}

/**
 * `--resource-max-mb` / `MCP_RESOURCE_MAX_MB` / YAML `resources.max-mb`: the
 * bound of one resource's text and description together, in MiB —
 * at least 4 (the default; the owner's exception lets it be raised, not
 * lowered). In the table of every binary that serves script runs and their
 * resources.
 */
export const RESOURCE_MAX_MB_ROW: Parameter = {
  key: 'resourceMaxMb',
  cli: RESOURCE_MAX_MB_CLI,
  env: RESOURCE_MAX_MB_ENV,
  yaml: RESOURCE_MAX_MB_YAML,
  kind: 'custom',
  parse: parseResourceMaxMb,
  valueHint: '=<megabytes>',
  default: DEFAULT_RESOURCE_MAX_MB,
  section: 'OPTIONS',
  help: `The largest text and description one resource (WriteResource) may hold together, in megabytes; a larger write is refused. A whole number from ${DEFAULT_RESOURCE_MAX_MB} to ${RESOURCE_MAX_MB_LIMIT}. Default (not given or blank): ${DEFAULT_RESOURCE_MAX_MB}.`,
};

export const RESOURCE_DIR_CLI = '--resource-dir';
export const RESOURCE_DIR_ENV = 'MCP_RESOURCE_DIR';
export const RESOURCE_DIR_YAML = 'resources.dir';

/**
 * `--resource-dir` / `MCP_RESOURCE_DIR` / YAML `resources.dir`: the
 * directory of the global resources — the own profiles and prompts kept
 * there among them. Read as stated; the resource store judges it at the
 * start.
 */
export const RESOURCE_DIR_ROW: Parameter = {
  key: 'resourceDir',
  cli: RESOURCE_DIR_CLI,
  env: RESOURCE_DIR_ENV,
  yaml: RESOURCE_DIR_YAML,
  kind: 'string',
  valueHint: '=<directory>',
  section: 'OPTIONS',
  help: 'The directory of the global resources: what WriteResource keeps for every session, and the own profiles and prompts kept as global resources. Default (not given or blank): none — no global resources. Created at the start when missing (mode 0700); one reached through a link stops the start.',
};

export const SCRIPT_DIR_CLI = '--script-dir';
export const SCRIPT_DIR_ENV = 'MCP_SCRIPT_DIR';
export const SCRIPT_DIR_YAML = 'resources.script-dir';

/**
 * `--script-dir` / `MCP_SCRIPT_DIR` / YAML `resources.script-dir`: the
 * operator's scripts, served read-only as resources.
 */
export const SCRIPT_DIR_ROW: Parameter = {
  key: 'scriptDir',
  cli: SCRIPT_DIR_CLI,
  env: SCRIPT_DIR_ENV,
  yaml: SCRIPT_DIR_YAML,
  kind: 'string',
  valueHint: '=<directory>',
  section: 'OPTIONS',
  help: "The directory of the operator's scripts: served read-only as resources, beside the script library, for any session to run. Default (not given or blank): none.",
};

export const SCRIPT_PARALLEL_CALLS_CLI = '--script-parallel-calls';
export const SCRIPT_PARALLEL_CALLS_ENV = 'MCP_SCRIPT_PARALLEL_CALLS';
export const SCRIPT_PARALLEL_CALLS_YAML = 'script-runs.parallel-calls';

/**
 * `--script-parallel-calls`'s value: a whole number of at least 1, read by
 * plain code — ASCII digits as a string, or a YAML integer. Any other value
 * is refused in fixed words (`parallelCallsRefusal`), never repeated.
 */
export function parseScriptParallelCalls(raw: JsonValue, name: string): number {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const value =
    typeof raw === 'number'
      ? raw
      : isDigits(text)
        ? Number.parseInt(text, 10)
        : Number.NaN;
  if (!isParallelCalls(value)) {
    throw new ParameterRefusal(parallelCallsRefusal(name));
  }
  return value;
}

/**
 * `--script-parallel-calls` / `MCP_SCRIPT_PARALLEL_CALLS` / YAML
 * `script-runs.parallel-calls`: how many SAP sessions one script run has;
 * a call names one with `{ session: n }`. In the table of every
 * binary that serves script runs.
 */
export const SCRIPT_PARALLEL_CALLS_ROW: Parameter = {
  key: 'scriptParallelCalls',
  cli: SCRIPT_PARALLEL_CALLS_CLI,
  env: SCRIPT_PARALLEL_CALLS_ENV,
  yaml: SCRIPT_PARALLEL_CALLS_YAML,
  kind: 'custom',
  parse: parseScriptParallelCalls,
  valueHint: '=<calls>',
  default: DEFAULT_PARALLEL_CALLS,
  section: 'OPTIONS',
  help: `How many SAP sessions one script run (RunScript) has: a call names one with { session: n }, n from 0 to the bound minus 1, and the calls of one session run in order. A whole number of at least 1. Default (not given or blank): ${DEFAULT_PARALLEL_CALLS}.`,
};

export const SCRIPT_RUNS_PARALLEL_CLI = '--script-runs-parallel';
export const SCRIPT_RUNS_PARALLEL_ENV = 'MCP_SCRIPT_RUNS_PARALLEL';
export const SCRIPT_RUNS_PARALLEL_YAML = 'script-runs.parallel';

/**
 * `--script-runs-parallel` / `MCP_SCRIPT_RUNS_PARALLEL` / YAML
 * `script-runs.parallel`: how many scripts of one RunScripts call run at
 * once — apart from `--script-parallel-calls` and from the session's run
 * limit. Checked as `--script-parallel-calls` is. In the table of every
 * binary that serves script runs.
 */
export const SCRIPT_RUNS_PARALLEL_ROW: Parameter = {
  key: 'scriptRunsParallel',
  cli: SCRIPT_RUNS_PARALLEL_CLI,
  env: SCRIPT_RUNS_PARALLEL_ENV,
  yaml: SCRIPT_RUNS_PARALLEL_YAML,
  kind: 'custom',
  parse: parseScriptParallelCalls,
  valueHint: '=<scripts>',
  default: DEFAULT_SCRIPT_RUNS_PARALLEL,
  section: 'OPTIONS',
  help: `How many scripts of one RunScripts call run at once; the rest wait in order. A whole number of at least 1. Default (not given or blank): ${DEFAULT_SCRIPT_RUNS_PARALLEL}.`,
};

export const SCRIPT_NESTING_DEPTH_CLI = '--script-nesting-depth';
export const SCRIPT_NESTING_DEPTH_ENV = 'MCP_SCRIPT_NESTING_DEPTH';
export const SCRIPT_NESTING_DEPTH_YAML = 'script-runs.nesting-depth';

/**
 * `--script-nesting-depth`'s value: a whole number of at least 0, read by
 * plain code — ASCII digits as a string, or a YAML integer. Any other value
 * is refused in fixed words (`nestingDepthRefusal`), never repeated.
 */
export function parseScriptNestingDepth(raw: JsonValue, name: string): number {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const value =
    typeof raw === 'number'
      ? raw
      : isDigits(text)
        ? Number.parseInt(text, 10)
        : Number.NaN;
  if (!isNestingDepth(value)) {
    throw new ParameterRefusal(nestingDepthRefusal(name));
  }
  return value;
}

/**
 * `--script-nesting-depth` / `MCP_SCRIPT_NESTING_DEPTH` / YAML
 * `script-runs.nesting-depth`: how many levels of scripts a script may
 * start below itself; 0, no script runs a script. Apart from the two
 * bounds of script runs. In the table of every binary that serves script
 * runs.
 */
export const SCRIPT_NESTING_DEPTH_ROW: Parameter = {
  key: 'scriptNestingDepth',
  cli: SCRIPT_NESTING_DEPTH_CLI,
  env: SCRIPT_NESTING_DEPTH_ENV,
  yaml: SCRIPT_NESTING_DEPTH_YAML,
  kind: 'custom',
  parse: parseScriptNestingDepth,
  valueHint: '=<levels>',
  default: DEFAULT_SCRIPT_NESTING_DEPTH,
  section: 'OPTIONS',
  help: `How many levels of scripts a script may start below itself (RunScript, or HandlerScript run, called from a script in wait mode): 0, no script runs a script. A whole number of at least 0. Default (not given or blank): ${DEFAULT_SCRIPT_NESTING_DEPTH}.`,
};

export const SCRIPT_ANSWER_MAX_KB_CLI = '--script-answer-max-kb';
export const SCRIPT_ANSWER_MAX_KB_ENV = 'MCP_SCRIPT_ANSWER_MAX_KB';
export const SCRIPT_ANSWER_MAX_KB_YAML = 'script-runs.answer-max-kb';

/**
 * `--script-answer-max-kb`'s value: a whole number of KiB, at least 1, read
 * by plain code — ASCII digits as a string, or a YAML integer. Any other
 * value is refused in fixed words (`answerMaxKbRefusal`), never repeated.
 */
export function parseScriptAnswerMaxKb(raw: JsonValue, name: string): number {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const value =
    typeof raw === 'number'
      ? raw
      : isDigits(text)
        ? Number.parseInt(text, 10)
        : Number.NaN;
  if (!isAnswerMaxKb(value)) {
    throw new ParameterRefusal(answerMaxKbRefusal(name));
  }
  return value;
}

/**
 * `--script-answer-max-kb` / `MCP_SCRIPT_ANSWER_MAX_KB` / YAML
 * `script-runs.answer-max-kb`: the threshold of a script's answer, in KiB. In
 * the table of every binary that serves script runs.
 */
export const SCRIPT_ANSWER_MAX_KB_ROW: Parameter = {
  key: 'scriptAnswerMaxKb',
  cli: SCRIPT_ANSWER_MAX_KB_CLI,
  env: SCRIPT_ANSWER_MAX_KB_ENV,
  yaml: SCRIPT_ANSWER_MAX_KB_YAML,
  kind: 'custom',
  parse: parseScriptAnswerMaxKb,
  valueHint: '=<kilobytes>',
  default: DEFAULT_SCRIPT_ANSWER_MAX_KB,
  section: 'OPTIONS',
  help: `The size of a script's answer above which its result is not handed to the model whole, in KiB of the result's JSON text. A whole number of at least 1. Default (not given or blank): ${DEFAULT_SCRIPT_ANSWER_MAX_KB}.`,
};

export const ALLOW_WORKAROUND_CLI = '--allow-workaround';
export const ALLOW_WORKAROUND_ENV = 'MCP_ALLOW_WORKAROUND';
export const ALLOW_WORKAROUND_YAML = 'script-runs.allow-workaround';

/**
 * `--allow-workaround` / `MCP_ALLOW_WORKAROUND` / YAML
 * `script-runs.allow-workaround`: whether the library's workaround scripts
 * (the group `workaround`) are served — listed, found, run and offered as
 * prompts — whatever each does (SQL or RFC reads, temporary objects,
 * temporary links); without it none is. Under it a script run may also
 * create temporary objects — a class in the local package under the
 * server's prefix — and change, activate, run and delete only the classes
 * that same run created; the server enforces it on every call of a run,
 * and a run's cleanup deletes what it left. On the set `ro` it adds those
 * class tools for scripts alone. No temporary object on ABAP Cloud, which
 * has no local package; the model's own calls stay as the set gives them.
 * On top of any set and profile. `true` or `false`, default `false`; an
 * empty value is not given. In the table of every binary that serves
 * script runs.
 */
export const ALLOW_WORKAROUND_ROW: Parameter = {
  key: 'allowWorkaround',
  cli: ALLOW_WORKAROUND_CLI,
  env: ALLOW_WORKAROUND_ENV,
  yaml: ALLOW_WORKAROUND_YAML,
  kind: 'flag',
  default: false,
  section: 'OPTIONS',
  help: "Serves the library's workaround scripts, whatever each does (SQL or RFC reads, temporary objects, temporary links); without it none is listed, found or run. Lets a script run create temporary classes: in the local package, under the server's prefix, changed, run and deleted only by the run that created them, and deleted by the run's cleanup when it leaves one. Adds those class tools for scripts on the set ro; the model's tools stay the set's. No temporary class on ABAP Cloud. On top of any set and profile. true or false; off by default (an empty value counts as not given).",
};

export const SCRIPT_LIBRARY_CLI = '--script-library';
export const SCRIPT_LIBRARY_ENV = 'MCP_SCRIPT_LIBRARY';
export const SCRIPT_LIBRARY_YAML = 'script-library.enabled';

/** The refusal of a `--script-library` value that is none of its words: fixed, the value not repeated. */
export function scriptLibraryRefusal(name: string): string {
  return `Invalid ${name}: must be on, off, true or false`;
}

/**
 * `--script-library`'s value, read by plain code: `on` / `true` shows the
 * library, `off` / `false` hides it, in any case, around white space; a
 * YAML boolean as it is. Any other value is refused in fixed words
 * (`scriptLibraryRefusal`), never repeated.
 */
export function parseScriptLibrary(raw: JsonValue, name: string): boolean {
  if (typeof raw === 'boolean') return raw;
  const word = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (word === 'on' || word === 'true') return true;
  if (word === 'off' || word === 'false') return false;
  throw new ParameterRefusal(scriptLibraryRefusal(name));
}

/**
 * `--script-library` / `MCP_SCRIPT_LIBRARY` / YAML `script-library.enabled`:
 * whether our binaries serve the script library
 * (`@mcp-abap-adt/script-library`) beside the guides. On by default;
 * `off` or `false` hides it — nothing of it is listed, read or run. In
 * every binary's table. No lib option: an embedder that does not want the
 * library does not register its provider.
 */
export const SCRIPT_LIBRARY_ROW: Parameter = {
  key: 'scriptLibrary',
  cli: SCRIPT_LIBRARY_CLI,
  env: SCRIPT_LIBRARY_ENV,
  yaml: SCRIPT_LIBRARY_YAML,
  kind: 'custom',
  parse: parseScriptLibrary,
  valueHint: '=on|off',
  default: true,
  section: 'OPTIONS',
  help: 'Serves the script library: ready scripts the model runs by their URI (mcp-abap://library/<group>/<name>.js) and one catalog per group, listed by ListResources. on or off (true or false); on by default (not given or blank). off hides it: nothing of it is listed, read or run.',
};

export const GUIDES_CLI = '--guides';
export const GUIDES_ENV = 'MCP_GUIDES';
export const GUIDES_YAML = 'guides.enabled';

/** The refusal of a `--guides` value that is none of its words: fixed, the value not repeated. */
export function guidesRefusal(name: string): string {
  return `Invalid ${name}: must be on, off, true or false`;
}

/**
 * `--guides`'s value, read by plain code: `on` / `true` serves the guides,
 * `off` / `false` hides them, in any case, around white space; a YAML
 * boolean as it is. Any other value is refused in fixed words
 * (`guidesRefusal`), never repeated.
 */
export function parseGuides(raw: JsonValue, name: string): boolean {
  if (typeof raw === 'boolean') return raw;
  const word = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (word === 'on' || word === 'true') return true;
  if (word === 'off' || word === 'false') return false;
  throw new ParameterRefusal(guidesRefusal(name));
}

/**
 * `--guides` / `MCP_GUIDES` / YAML `guides.enabled`: whether our binaries
 * serve the guides (`@mcp-abap-adt/guides`). On by default; `off` or
 * `false` hides them — nothing of them is listed, read or found: no guide
 * tool (`FindGuide`, `ReadGuide`, `FindTool`), no guide resource and no
 * pointer to a guide in the instructions. In every binary's table, beside
 * `--script-library`, which is independent of it. No lib option: an
 * embedder that does not want the guides does not register their provider.
 */
export const GUIDES_ROW: Parameter = {
  key: 'guides',
  cli: GUIDES_CLI,
  env: GUIDES_ENV,
  yaml: GUIDES_YAML,
  kind: 'custom',
  parse: parseGuides,
  valueHint: '=on|off',
  default: true,
  section: 'OPTIONS',
  help: 'Serves the guides: what to call and how (mcp-abap://guide/…), found and read through ListResources, ReadResource, FindGuide, ReadGuide and FindTool. on or off (true or false); on by default (not given or blank). off hides them: nothing of them is listed, read or found, and the instructions do not point to them.',
};

export const TOOL_PROMPTS_CLI = '--tool-prompts';
export const TOOL_PROMPTS_ENV = 'MCP_TOOL_PROMPTS';
export const TOOL_PROMPTS_YAML = 'tool-prompts.enabled';

/** The refusal of a `--tool-prompts` value that is none of its words: fixed, the value not repeated. */
export function toolPromptsRefusal(name: string): string {
  return `Invalid ${name}: must be on, off, true or false`;
}

/**
 * `--tool-prompts`'s value, read by plain code: `on` / `true` lists the
 * operation prompts, `off` / `false` hides them, in any case, around white
 * space; a YAML boolean as it is. Any other value is refused in fixed words
 * (`toolPromptsRefusal`), never repeated.
 */
export function parseToolPrompts(raw: JsonValue, name: string): boolean {
  if (typeof raw === 'boolean') return raw;
  const word = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (word === 'on' || word === 'true') return true;
  if (word === 'off' || word === 'false') return false;
  throw new ParameterRefusal(toolPromptsRefusal(name));
}

/**
 * `--tool-prompts` / `MCP_TOOL_PROMPTS` / YAML `tool-prompts.enabled`
 * (owner, 2026-12-16): whether our binaries list the operation prompts —
 * the nine prompts lib builds, each a start of one tool's work (`create`,
 * `get`, `update`, `delete`, `activate`, `check`, `unit_test`,
 * `where_used`, `transport`). Off by default: only the prompts that run a
 * script or are tailored to a use case (the guides' catalog) are listed;
 * `on` or `true` lists the operation prompts before them. In every
 * binary's table. lib: `BaseMcpServer`'s `toolPrompts` option.
 */
export const TOOL_PROMPTS_ROW: Parameter = {
  key: 'toolPrompts',
  cli: TOOL_PROMPTS_CLI,
  env: TOOL_PROMPTS_ENV,
  yaml: TOOL_PROMPTS_YAML,
  kind: 'custom',
  parse: parseToolPrompts,
  valueHint: '=on|off',
  default: false,
  section: 'OPTIONS',
  help: "Lists the operation prompts: create, get, update, delete, activate, check, unit_test, where_used and transport, each the start of one tool's work. on or off (true or false); off by default (not given or blank): only the prompts that run a script or are tailored to a use case are listed, and prompts/get answers an operation prompt as unknown.",
};

export const ENABLE_DATA_TOOLS_CLI = '--enable-data-tools';
export const ENABLE_DATA_TOOLS_ENV = 'MCP_ENABLE_DATA_TOOLS';
export const ENABLE_DATA_TOOLS_YAML = 'enable-data-tools';

/**
 * `--enable-data-tools` / `MCP_ENABLE_DATA_TOOLS` / YAML `enable-data-tools`:
 * whether the binary serves the tools that read business data —
 * `GetSqlQuery` and `GetTableContents`, compact `HandlerGetData`. `true` or
 * `false`, default `false`; an empty value or YAML null is not given (the
 * next form decides, as for every row), and any other value is refused at
 * startup. In every binary's table: on Streamable HTTP it is a start parameter of the
 * server, never a request header. SAP API Policy FAQ v1.3 (June 2026), Q33,
 * is the reason for the default; whether to turn it on is the customer's.
 */
export const ENABLE_DATA_TOOLS_ROW: Parameter = {
  key: 'enableDataTools',
  cli: ENABLE_DATA_TOOLS_CLI,
  env: ENABLE_DATA_TOOLS_ENV,
  yaml: ENABLE_DATA_TOOLS_YAML,
  kind: 'flag',
  default: false,
  section: 'DATA TOOLS',
  help: "Serves the tools that read business data: GetSqlQuery and GetTableContents (compact: HandlerGetData). true or false; off by default (an empty value counts as not given). SAP API Policy FAQ v1.3 (June 2026), Q33, says ADT APIs are not intended for reading application tables, exporting business data or running SQL against SAP systems. Whether to turn this on is the customer's decision.",
};

export const STRUCTURED_CONTENT_ROW: Parameter = {
  key: 'structuredContent',
  cli: '--structured-content',
  env: 'MCP_STRUCTURED_CONTENT',
  yaml: 'structured-content',
  kind: 'flag',
  default: false,
  section: 'STRUCTURED CONTENT',
  help: "Deliver structured tool answers over MCP; compact also lists their output schemas, core's tools/list carries none. true or false; off by default.",
};

export const SQL_LINE_BREAK_CLI = '--sql-line-break';
export const SQL_LINE_BREAK_ENV = 'SAP_SQL_LINE_BREAK';
export const SQL_LINE_BREAK_YAML = 'sql-line-break';

/** The line breaks a data read may send its statement with (`SqlLineBreak`). */
export const SQL_LINE_BREAKS = [
  'crlf',
  'lf',
] as const satisfies readonly SqlLineBreak[];

/**
 * `--sql-line-break` / `SAP_SQL_LINE_BREAK` / YAML `sql-line-break`: how
 * every line break of a data read's statement is sent (`GetSqlQuery`,
 * `GetTableContents`, compact `HandlerGetData`) — the caller's and the
 * 255-column wrap's alike. The destination's, decided by the consumer, never
 * by a tool argument; stdio also reads it from the destination's `.env`, as
 * `SAP_SYSTEM_TYPE`. No default of the server's: not given, nothing is
 * passed and adt-clients sends CRLF; a value other than `crlf` or `lf` is
 * refused at startup. SAP_BASIS 751 ends a freestyle-preview line only at
 * CRLF (#363); newer releases take CR, LF and CRLF alike.
 */
export const SQL_LINE_BREAK_ROW: Parameter = {
  key: 'sqlLineBreak',
  cli: SQL_LINE_BREAK_CLI,
  env: SQL_LINE_BREAK_ENV,
  yaml: SQL_LINE_BREAK_YAML,
  kind: 'enum',
  values: SQL_LINE_BREAKS,
  section: 'DATA TOOLS',
  help: "How the data tools send every line break of an SQL statement: crlf or lf. Default (not given): crlf, which every release reads; lf only for a system that needs it — SAP_BASIS 751 ends a statement's line only at CRLF.",
};

export const PROTOCOL_CLI = '--protocol';
export const PROTOCOL_ENV = 'MCP_PROTOCOL';
export const PROTOCOL_YAML = 'protocol';

/** The words of `--protocol` (`ProtocolOption`). */
export const PROTOCOL_OPTIONS = [
  'auto',
  'legacy',
] as const satisfies readonly ProtocolOption[];

/**
 * `--protocol` / `MCP_PROTOCOL` / YAML `protocol`: which MCP protocol eras
 * the server answers. `auto` (the default) serves the 2026-07-28 era to a
 * client that asks for it and every earlier one as before; `legacy` serves
 * only the earlier ones — no shim is installed and `server/discover` is
 * refused. In every binary's table; a value other than `auto` or `legacy`
 * is refused at startup.
 */
export const PROTOCOL_ROW: Parameter = {
  key: 'protocol',
  cli: PROTOCOL_CLI,
  env: PROTOCOL_ENV,
  yaml: PROTOCOL_YAML,
  kind: 'enum',
  values: PROTOCOL_OPTIONS,
  default: 'auto',
  section: 'PROTOCOL',
  help: 'Which MCP protocol eras the server answers: auto serves the 2026-07-28 era to a client that asks for it and every earlier one as before; legacy serves only the eras before 2026-07-28 (server/discover is refused).',
};

export const SESSION_KEEP_ALIVE_CLI = '--session-keep-alive-minutes';
export const SESSION_KEEP_ALIVE_ENV = 'MCP_SESSION_KEEP_ALIVE_MINUTES';
export const SESSION_KEEP_ALIVE_YAML = 'session-keep-alive-minutes';

/**
 * `--session-keep-alive-minutes` / `MCP_SESSION_KEEP_ALIVE_MINUTES` / YAML
 * `session-keep-alive-minutes`: the session keep-alive's interval
 * (`sessionKeepAlive.ts`), a whole number of minutes from 0 (off) to
 * 35 791, default 10; an empty value or YAML null is not given, anything
 * else is refused at startup. In every binary's table; the launchers hand
 * it to their servers in milliseconds.
 */
export const SESSION_KEEP_ALIVE_ROW: Parameter = {
  key: 'sessionKeepAliveMinutes',
  cli: SESSION_KEEP_ALIVE_CLI,
  env: SESSION_KEEP_ALIVE_ENV,
  yaml: SESSION_KEEP_ALIVE_YAML,
  kind: 'custom',
  parse: (raw, name) => {
    try {
      return parseSessionKeepAliveMinutes(raw, name);
    } catch (error) {
      const failure = thrownAs(error, Error);
      throw new ParameterRefusal(
        failure !== undefined ? failure.message : `Invalid ${name}`,
      );
    }
  },
  default: DEFAULT_SESSION_KEEP_ALIVE_MINUTES,
  valueHint: '=<minutes>',
  section: 'SESSION',
  help: `The session keep-alive of the server's own connection to SAP (HTTP or RFC): a tick every this many minutes sends one stateful discovery request in the server's own session when no request in the stateful session went out since the previous tick (fresh connections for background runs and long reads are not pinged), so SAP does not end the idle ABAP session (the first call after a long pause would otherwise fail); the first ping comes one to two intervals after the last request in the stateful session. Default: 10; 0 turns it off; at most ${MAX_SESSION_KEEP_ALIVE_MINUTES}; a whole number. It starts at the connection's logon and stops at its logoff or end; it never opens a connection, and a connection the host injected is never pinged.`,
};

/** The longest `--shutdown-timeout`: a day. */
export const MAX_SHUTDOWN_TIMEOUT_SECONDS = 86_400;

/**
 * `--shutdown-timeout`'s value: a whole number of seconds from 1 to 86 400,
 * read by plain code — ASCII digits only, as a string or a YAML number.
 */
export function parseShutdownTimeout(raw: JsonValue, name: string): number {
  const shape = compoundShapeOf(raw);
  if (shape !== undefined) {
    throw new ParameterRefusal(
      `Invalid ${name}: ${shape} where a whole number of seconds is expected`,
    );
  }
  const text = typeof raw === 'string' ? raw.trim() : String(raw);
  let digits = text.length > 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (c < 48 || c > 57) digits = false;
  }
  const value =
    typeof raw === 'number'
      ? raw
      : digits
        ? Number.parseInt(text, 10)
        : Number.NaN;
  if (
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_SHUTDOWN_TIMEOUT_SECONDS
  ) {
    throw new ParameterRefusal(
      `Invalid ${name}: "${text}". Must be a whole number of seconds from 1 to ${MAX_SHUTDOWN_TIMEOUT_SECONDS}`,
    );
  }
  return value;
}

/**
 * `--shutdown-timeout` / `MCP_SHUTDOWN_TIMEOUT` / `shutdown-timeout`,
 * in every binary's table: the forced close after this many seconds of a
 * shutdown. **No default**: without it a shutdown waits for every running
 * tool, every state undo and every session write, as long as they take; a
 * second `SIGTERM` / `SIGINT` is the other way to end the waiting.
 */
export const SHUTDOWN_TIMEOUT_ROW: Parameter = {
  key: 'shutdownTimeout',
  cli: '--shutdown-timeout',
  env: 'MCP_SHUTDOWN_TIMEOUT',
  yaml: 'shutdown-timeout',
  kind: 'custom',
  parse: parseShutdownTimeout,
  valueHint: '=<seconds>',
  section: 'OPTIONS',
  help: `Ends a shutdown that has not finished after this many seconds (1-${MAX_SHUTDOWN_TIMEOUT_SECONDS}): running tools are no longer waited for, every ADT session is logged off, exit 1 naming what was still running. Default: none — a shutdown waits for running tools to finish and session writes to land; a second SIGTERM/SIGINT ends the waiting the same way. What it costs: a tool cut short, a session write lost (a discarded refresh token can come back)`,
};

/**
 * The TLS rows, read by `mcp-abap-adt-http`:
 * `--tls-cert` / `--tls-key` / `--tls-ca`, `MCP_TLS_*`, YAML
 * `<transport>.tls.*` as before.
 */
export function tlsRows(yamlPrefix: 'http'): readonly Parameter[] {
  return [
    {
      key: 'tlsCert',
      cli: '--tls-cert',
      env: 'MCP_TLS_CERT',
      yaml: `${yamlPrefix}.tls.cert`,
      kind: 'string',
      valueHint: '=<path>',
      section: 'TLS/HTTPS',
      help: 'TLS certificate file (PEM). With --tls-key, the server starts in HTTPS mode',
    },
    {
      key: 'tlsKey',
      cli: '--tls-key',
      env: 'MCP_TLS_KEY',
      yaml: `${yamlPrefix}.tls.key`,
      kind: 'string',
      valueHint: '=<path>',
      section: 'TLS/HTTPS',
      help: 'TLS private key file (PEM). With --tls-cert, the server starts in HTTPS mode',
    },
    {
      key: 'tlsCa',
      cli: '--tls-ca',
      env: 'MCP_TLS_CA',
      yaml: `${yamlPrefix}.tls.ca`,
      kind: 'string',
      valueHint: '=<path>',
      section: 'TLS/HTTPS',
      help: 'Intermediate CA certificate(s) (PEM) the server sends with its own certificate, completing the chain clients verify. Not a trust store for clients: no client certificate is requested. A root CA given here is not sent. Only beside --tls-cert and --tls-key',
    },
  ];
}

/** A text parameter's value; any other kind is none. */
function textValue(value: ParameterValue | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** The TLS configuration of the read values: cert and key together, or no TLS. */
export function tlsConfigOf(
  values: Record<string, ParameterValue>,
): TlsConfig | undefined {
  const cert = textValue(values.tlsCert);
  const key = textValue(values.tlsKey);
  const ca = textValue(values.tlsCa);
  if (cert === undefined && key === undefined && ca === undefined) {
    return undefined;
  }
  if (cert === undefined || key === undefined) {
    throw new ParameterRefusal(
      'TLS needs both --tls-cert and --tls-key (MCP_TLS_CERT, MCP_TLS_KEY); --tls-ca only beside them',
    );
  }
  return { cert, key, ...(ca !== undefined && { ca }) };
}

// ============================================================================
// The removed parameters the binaries share
// ============================================================================

/** The removed-parameter sentences, per binary family (verbatim). */
export const TRANSPORT_GONE = {
  stdio:
    '`--transport` is gone: `mcp-abap-adt` serves stdio; for Streamable HTTP run `mcp-abap-adt-http` (compact: `mcp-abap-adt-compact-http`)',
  http: '`--transport` is gone: `mcp-abap-adt-http` serves Streamable HTTP; for stdio run `mcp-abap-adt`',
} as const;

/** `--transport` / `MCP_TRANSPORT` / YAML `transport`, with any value: the binary's sentence. */
export function transportRemoved(
  family: keyof typeof TRANSPORT_GONE,
): RemovedParameter {
  return {
    cli: ['--transport'],
    env: ['MCP_TRANSPORT'],
    yaml: ['transport'],
    words: () => TRANSPORT_GONE[family],
  };
}

/** SSE (HTTP+SSE) was removed in 26.6.0; its Streamable HTTP twin serves the same tools. */
export const SSE_ELSEWHERE = 'SSE was removed in 26.6.0; use mcp-abap-adt-http';
export const HTTP_ELSEWHERE =
  'Streamable HTTP is served by `mcp-abap-adt-http` (`@mcp-abap-adt/http`)';
export const TLS_ELSEWHERE = 'TLS is an option of `mcp-abap-adt-http`';
export const DESTINATIONS_ELSEWHERE =
  'destinations and logins are served only by `mcp-abap-adt` (stdio); send `x-sap-*` headers';

/** The options of the removed SSE binaries, in every binary. */
export const SSE_OPTIONS_REMOVED: RemovedParameter = {
  cli: [
    '--sse-host',
    '--sse-port',
    '--sse-path',
    '--post-path',
    '--sse-enable-dns-protection',
  ],
  cliPrefixes: ['--sse-allowed-'],
  yaml: ['sse'],
  words: (form) => `${form}: ${SSE_ELSEWHERE}`,
};

/** The Streamable HTTP options, in a binary that is not `mcp-abap-adt-http`. */
export const HTTP_OPTIONS_REMOVED: RemovedParameter = {
  cli: ['--host', '--port', '--path'],
  cliPrefixes: ['--http-'],
  yaml: ['http'],
  words: (form) => `${form}: ${HTTP_ELSEWHERE}`,
};

/** The TLS options, in the stdio binary. */
export const TLS_OPTIONS_REMOVED: RemovedParameter = {
  cliPrefixes: ['--tls-'],
  words: (form) => `${form}: ${TLS_ELSEWHERE}`,
};

/**
 * The destination and login options, in the Streamable HTTP binaries: their
 * credentials come only from the `x-sap-*` headers.
 */
export const DESTINATION_OPTIONS_REMOVED: RemovedParameter = {
  cli: [
    '--mcp',
    '--env',
    '--env-path',
    '--auth-broker-path',
    '--allow-destination-header',
    '--unsafe',
    '--connection-type',
    '--ashost',
    '--sysnr',
    '--mshost',
    '--msserv',
    '--sysid',
    '--group',
    '--saprouter',
    '--client',
    '--language',
    '--login-timeout',
    '--renewal',
    '--auth-debug',
  ],
  cliPrefixes: ['--browser'],
  yaml: [
    'mcp',
    'env',
    'env-path',
    'auth-broker-path',
    'allow-destination-header',
    'unsafe',
    'connection-type',
    'ashost',
    'sysnr',
    'mshost',
    'msserv',
    'sysid',
    'group',
    'saprouter',
    'client',
    'language',
    'browser',
    'browser-program',
    'browser-auth-port',
    'login-timeout',
    'renewal',
    'auth-debug',
  ],
  words: (form) => `${form}: ${DESTINATIONS_ELSEWHERE}`,
};
