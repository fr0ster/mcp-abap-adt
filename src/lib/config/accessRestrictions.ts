/**
 * The access-restriction rows (spec §2), in every binary's table:
 * `--deny-actions`, `--script-only-actions`, `--allowed-packages`, `--allowed-requests`,
 * `--denied-tables`, `--allowed-tables`, each with its environment and YAML
 * form (`restrictions.*`). None has a default: a row given in no form
 * restricts nothing. CLI and environment take entries separated by `,`,
 * each trimmed; YAML a sequence of strings or one such string. An empty
 * entry, a stray separator, a non-string YAML item or a malformed entry
 * stops the start, named in the form it was given. The three action lists
 * are refused together, by the launcher ({@link readActionLists}). A form given with
 * nothing at all (`MCP_DENY_ACTIONS=`, a YAML `[]`) is absent. Plain code, no regular expression.
 */

import {
  type AccessLists,
  type AccessRestrictions,
  type NameEntry,
  type PackageEntry,
  parsePackageEntry,
  parseRequestEntry,
  parseTableEntry,
} from '../access/accessLists.js';
import {
  type DeniedEntry,
  parseAllowedEntry,
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../access/deniedActions.js';
import { isJsonObject, type JsonValue } from '../json.js';
import { thrownAs } from '../thrownValue';
import {
  type Parameter,
  ParameterRefusal,
  type ParameterTable,
  type ParameterValue,
  parameterSource,
  type RemovedParameter,
  readParameters,
  statedValues,
} from './authParameters.js';
import type { YamlConfig } from './yamlConfig.js';

const SECTION = 'ACCESS RESTRICTIONS';

/** The entries of one form's value, each trimmed: a list, or one text separated by `,`. */
function entriesOf(raw: JsonValue, name: string): readonly string[] {
  if (Array.isArray(raw)) {
    const entries: string[] = [];
    for (const item of raw) {
      if (typeof item !== 'string') {
        throw new ParameterRefusal(
          `Invalid ${name}: every item is a string (an entry)`,
        );
      }
      entries.push(item.trim());
    }
    return entries;
  }
  if (typeof raw !== 'string') {
    throw new ParameterRefusal(
      `Invalid ${name}: a list of entries separated by ","`,
    );
  }
  const entries: string[] = [];
  let current = '';
  for (const c of raw) {
    if (c === ',') {
      entries.push(current.trim());
      current = '';
    } else {
      current += c;
    }
  }
  entries.push(current.trim());
  // An empty entry (a stray ",") is refused by the row's entry grammar.
  return entries;
}

/** A row's reader: its entries, each checked by `check`, as given. */
function listReader(
  check: (text: string, name: string) => void,
): (raw: JsonValue, name: string) => readonly string[] {
  return (raw, name) => {
    const entries = entriesOf(raw, name);
    for (const entry of entries) check(entry, name);
    return entries;
  };
}

function row(
  key: string,
  cli: string,
  env: string,
  yaml: string,
  check: (text: string, name: string) => void,
  help: string,
): Parameter {
  return {
    key,
    cli,
    env,
    yaml: `restrictions.${yaml}`,
    kind: 'custom',
    parse: listReader(check),
    valueHint: '=<a,b>',
    section: SECTION,
    help,
  };
}

/** A row of an action list: refused at start with the other lists' faults. */
function actionRow(...given: Parameters<typeof row>): Parameter {
  return { ...row(...given), refusedAtStart: true };
}

/** What every action list says of an entry that names nothing. */
const ENTRY_RULE =
  'An entry or a pattern that names nothing among the core or the compact tools stops the start; a real tool this start does not serve, the other family’s included, is named at start.';

export const DENY_ACTIONS_ROW: Parameter = actionRow(
  'denyActions',
  '--deny-actions',
  'MCP_DENY_ACTIONS',
  'deny-actions',
  parseDeniedEntry,
  `Tools or tool actions this server does not register: Tool (DeleteClass), Prefix* (Delete*), * (all), Tool.value (HandlerGetData.sql), Tool.value.value (HandlerWrite.delete.CLASS, HandlerWrite.activate.CLAS/OC) or Tool.prefix* (HandlerDebug.get_*). Matched exactly, case included. ${ENTRY_RULE} Default: none.`,
);

export const SCRIPT_ONLY_ACTIONS_ROW: Parameter = actionRow(
  'scriptOnlyActions',
  '--script-only-actions',
  'MCP_SCRIPT_ONLY_ACTIONS',
  'script-only-actions',
  parseScriptOnlyEntry,
  `Tools or tool actions hidden from the model and callable from scripts: the deny grammar. Wins over --deny-actions; an exact --allow-actions entry opens the tool for the model too. The script-run tools cannot be named exactly. ${ENTRY_RULE} Default: none.`,
);

export const ALLOW_ACTIONS_ROW: Parameter = actionRow(
  'allowedActions',
  '--allow-actions',
  'MCP_ALLOW_ACTIONS',
  'allow-actions',
  parseAllowedEntry,
  'Exact tools or tool actions to allow, even when denied. With an allowlist, the default for other actions is deny unless --default-action=allow is stated. An entry that names nothing among the core or the compact tools stops the start; a real tool this start does not serve, the other family’s included, is named at start.',
);

export const DEFAULT_ACTION_ROW: Parameter = {
  key: 'defaultAction',
  cli: '--default-action',
  env: 'MCP_DEFAULT_ACTION',
  yaml: 'restrictions.default-action',
  kind: 'enum',
  values: ['allow', 'deny'],
  section: SECTION,
  help: 'Decision for tools or actions that match neither list: allow or deny.',
};

export const ALLOWED_PACKAGES_ROW: Parameter = row(
  'allowedPackages',
  '--allowed-packages',
  'MCP_ALLOWED_PACKAGES',
  'allowed-packages',
  parsePackageEntry,
  'The only packages a call may name in its package arguments: a name (ZFOO, $TMP), a prefix (Z*) or a subtree (ZFOO/**, read from the package tree). A call naming no package is not checked. Default: none (every package).',
);

export const ALLOWED_REQUESTS_ROW: Parameter = row(
  'allowedRequests',
  '--allowed-requests',
  'MCP_ALLOWED_REQUESTS',
  'allowed-requests',
  parseRequestEntry,
  'The only transport requests a call that changes something may name: a number or a prefix (A4HK*). A task is matched as given. A call naming no request is not checked. Default: none (every request).',
);

export const DENIED_TABLES_ROW: Parameter = row(
  'deniedTables',
  '--denied-tables',
  'MCP_DENIED_TABLES',
  'denied-tables',
  parseTableEntry,
  'Tables and views whose data is not read through this server, when the data tools are served: by name (GetTableContents, HandlerGetData by object_name) or in an SQL statement (GetSqlQuery, HandlerGetData sql), which is refused whole when it reads one. A name or a prefix (ZT*). Not with --allowed-tables. Default: none.',
);

export const ALLOWED_TABLES_ROW: Parameter = row(
  'allowedTables',
  '--allowed-tables',
  'MCP_ALLOWED_TABLES',
  'allowed-tables',
  parseTableEntry,
  'The only tables and views whose data is read through this server, when the data tools are served: by name (GetTableContents, HandlerGetData by object_name) or in an SQL statement (GetSqlQuery, HandlerGetData sql), which is refused whole when it reads another. A name or a prefix (ZT*). Not with --denied-tables. Default: none.',
);

/** The rows, in every binary's table after the shared rows. */
export const ACCESS_RESTRICTION_ROWS: readonly Parameter[] = [
  DENY_ACTIONS_ROW,
  SCRIPT_ONLY_ACTIONS_ROW,
  ALLOW_ACTIONS_ROW,
  DEFAULT_ACTION_ROW,
  ALLOWED_PACKAGES_ROW,
  ALLOWED_REQUESTS_ROW,
  DENIED_TABLES_ROW,
  ALLOWED_TABLES_ROW,
];

/** The entries one form gives a list, and what is wrong with the others. */
export interface ReadEntries<E> {
  readonly entries: readonly E[];
  /** A refusal's words each: a malformed value, or a malformed entry. */
  readonly faults: readonly string[];
}

/** What `read` returns, or the words it refuses with. */
function readOrWords<T>(
  read: () => T,
): { readonly read: T } | { readonly words: string } {
  try {
    return { read: read() };
  } catch (error) {
    const refusal = thrownAs(error, ParameterRefusal);
    if (refusal === undefined) throw error;
    return { words: refusal.words };
  }
}

/** The value of a list's item that is no string, as a refusal names it. */
function itemWords(item: JsonValue): string {
  if (Array.isArray(item)) return 'a list';
  return isJsonObject(item) ? 'a mapping' : String(item);
}

/** The entries of `raw`, given in `form`, each read by `parse`: every fault, not the first alone. */
export function readEntries<E>(
  raw: JsonValue,
  form: string,
  parse: (text: string, form: string) => E,
): ReadEntries<E> {
  const items = Array.isArray(raw)
    ? { read: raw }
    : readOrWords(() => entriesOf(raw, form));
  if ('words' in items) return { entries: [], faults: [items.words] };
  const read = items.read.map((item, i) =>
    typeof item === 'string'
      ? readOrWords(() => parse(item.trim(), form))
      : {
          words: `Invalid ${form}: item ${i + 1} (${itemWords(item)}) is not a string (an entry)`,
        },
  );
  return {
    entries: read.flatMap((each) => ('read' in each ? [each.read] : [])),
    faults: read.flatMap((each) => ('words' in each ? [each.words] : [])),
  };
}

/** One action list as a form gives it. */
export interface ActionList extends ReadEntries<DeniedEntry> {
  /** An allow list: its entries grant, so none is read as another's name. */
  readonly grants: boolean;
  readonly form: string;
}

/**
 * The action lists a start is given — denied, script-only, allowed — with
 * every fault of the grammar; a config file's list also where a flag or a
 * variable overrides it.
 */
export function readActionLists(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml?: YamlConfig | null,
): readonly ActionList[] {
  const read = (
    p: Parameter,
    grants: boolean,
    parse: (text: string, form: string) => DeniedEntry,
  ): ActionList[] =>
    statedValues(p, argv, env, yaml).map(({ form, raw }) => ({
      grants,
      form,
      ...readEntries(raw, form, parse),
    }));
  return [
    ...read(DENY_ACTIONS_ROW, false, parseDeniedEntry),
    ...read(SCRIPT_ONLY_ACTIONS_ROW, false, parseScriptOnlyEntry),
    ...read(ALLOW_ACTIONS_ROW, true, parseAllowedEntry),
  ];
}

const RESTRICTIONS_ONLY: ParameterTable = {
  program: 'access-restrictions',
  rows: ACCESS_RESTRICTION_ROWS,
  removed: [],
};

/** A row's entries as read, or `undefined` when no form gives any. */
function entriesRead(
  values: Record<string, ParameterValue>,
  key: string,
): readonly string[] | undefined {
  const value = values[key];
  // A list row's value is its entries (`listReader`); the other kinds of
  // ParameterValue are not objects.
  if (typeof value !== 'object') return undefined;
  return value.length > 0 ? value : undefined;
}

function parsed<E>(
  values: Record<string, ParameterValue>,
  key: string,
  name: string,
  parse: (text: string, name: string) => E,
): readonly E[] | undefined {
  return entriesRead(values, key)?.map((entry) => parse(entry, name));
}

/**
 * The restrictions a start configured: CLI beats env beats YAML, row by
 * row; a row given in no form is absent (`deniedActions: []`, a list left
 * out). Denied tables beside allowed tables stop the start.
 */
export function readAccessRestrictions(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml?: YamlConfig | null,
): AccessRestrictions {
  const values = readParameters(RESTRICTIONS_ONLY, argv, env, yaml);
  const formOf = (key: string): string =>
    parameterSource(RESTRICTIONS_ONLY, key, argv, env, yaml) ?? key;
  const deniedActions: readonly DeniedEntry[] =
    parsed(values, 'denyActions', formOf('denyActions'), parseDeniedEntry) ??
    [];
  const scriptOnlyActions: readonly DeniedEntry[] | undefined = parsed(
    values,
    'scriptOnlyActions',
    formOf('scriptOnlyActions'),
    parseScriptOnlyEntry,
  );
  const allowedPackages: readonly PackageEntry[] | undefined = parsed(
    values,
    'allowedPackages',
    formOf('allowedPackages'),
    parsePackageEntry,
  );
  const allowedRequests: readonly NameEntry[] | undefined = parsed(
    values,
    'allowedRequests',
    formOf('allowedRequests'),
    parseRequestEntry,
  );
  const deniedTables: readonly NameEntry[] | undefined = parsed(
    values,
    'deniedTables',
    formOf('deniedTables'),
    parseTableEntry,
  );
  const allowedTables: readonly NameEntry[] | undefined = parsed(
    values,
    'allowedTables',
    formOf('allowedTables'),
    parseTableEntry,
  );
  if (deniedTables !== undefined && allowedTables !== undefined) {
    throw new ParameterRefusal(
      `${formOf('deniedTables')} and ${formOf('allowedTables')} are not given together: list the tables whose data is not read, or the only tables whose data is`,
    );
  }
  const lists: AccessLists = {
    ...(allowedPackages !== undefined ? { allowedPackages } : {}),
    ...(allowedRequests !== undefined ? { allowedRequests } : {}),
    ...(deniedTables !== undefined ? { deniedTables } : {}),
    ...(allowedTables !== undefined ? { allowedTables } : {}),
  };
  // An explicitly empty YAML sequence is a deny-by-default allowlist.
  const allowValue = values.allowedActions;
  const allowedActions = Array.isArray(allowValue)
    ? allowValue.map((entry: string) =>
        parseAllowedEntry(entry, formOf('allowedActions')),
      )
    : undefined;
  const defaultAction = values.defaultAction;
  return {
    deniedActions,
    lists,
    ...(scriptOnlyActions === undefined ? {} : { scriptOnlyActions }),
    ...(allowedActions === undefined ? {} : { allowedActions }),
    ...(defaultAction === 'allow' || defaultAction === 'deny'
      ? { defaultAction }
      : {}),
  };
}
