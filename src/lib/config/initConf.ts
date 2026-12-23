/**
 * The config file `--init-conf <name>` writes (owner, 2026-12-22): every
 * setting a binary reads from its config file, commented out, grouped in
 * sections, each with a short comment — written from what the server knows
 * (its parameter table, its action catalogue, the script library's headers),
 * never from a hand list — into `<folder>/conf/<name>.yaml`, the folder the
 * server keeps `sessions/` and `service-keys/` in. A start then names it
 * `--conf @<name>`.
 *
 * As written, every line is a comment: the file reads as nothing given.
 * A line `# <yaml>` is a setting or an entry: removing `# ` states it (a
 * nested key needs its parent stated too); a line `##`, or one whose text
 * after `# ` and its indentation opens with `#`, explains. Plain code, no
 * regular expression.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { CatalogueEntry } from '../toolSet.js';
import {
  type Parameter,
  ParameterRefusal,
  type ParameterTable,
  type ParameterValue,
} from './authParameters.js';
import type { ServedTransport } from './binaries.js';
import { RFC_ALLOW_KEY, RFC_YAML } from './rfcAllow.js';

/** The sections of the config file, in order. */
export const CONF_SECTIONS = [
  'connection',
  'server',
  'tools',
  'restrictions',
  'rfc',
  'scripts',
] as const;

/** One section of the config file. */
export type ConfSection = (typeof CONF_SECTIONS)[number];

/** What each section holds, in its header; `connection` by the binary's transport. */
const SECTION_WORDS: { readonly [S in ConfSection]: string } = {
  connection: 'the SAP system, the destination and the logon',
  server: 'the transport, its limits and the answers',
  tools: 'the tool set, the profile and what joins it',
  restrictions:
    'what the server serves: actions, packages, requests and tables',
  rfc: 'the function modules scripts may call over RFC',
  scripts: 'script runs, the script library and the resources',
};

/** The words of a section's header for a binary of `served`. */
function sectionWords(
  section: ConfSection,
  served: ServedTransport | undefined,
): string {
  if (section === 'connection' && served === 'http') {
    return "the kind of SAP system; the system itself comes with each request's x-sap-* headers";
  }
  return SECTION_WORDS[section];
}

/**
 * The section of each top-level key of a config file. A key of a table
 * that no section takes is placed under `other` by the writer, and the
 * completeness test fails on it: a new row is placed here.
 */
const SECTION_OF_KEY: ReadonlyMap<string, ConfSection> = new Map<
  string,
  ConfSection
>([
  ['system-type', 'connection'],
  ['connection-type', 'connection'],
  ['mcp', 'connection'],
  ['env', 'connection'],
  ['env-path', 'connection'],
  ['auth-broker-path', 'connection'],
  ['ashost', 'connection'],
  ['sysnr', 'connection'],
  ['mshost', 'connection'],
  ['msserv', 'connection'],
  ['sysid', 'connection'],
  ['group', 'connection'],
  ['client', 'connection'],
  ['language', 'connection'],
  ['saprouter', 'connection'],
  ['browser', 'connection'],
  ['browser-program', 'connection'],
  ['browser-auth-port', 'connection'],
  ['login-timeout', 'connection'],
  ['renewal', 'connection'],
  ['deferred-logon', 'connection'],
  ['restore-session', 'connection'],
  ['unsafe', 'connection'],
  ['auth-debug', 'connection'],
  ['http', 'server'],
  ['state-idle-minutes', 'server'],
  ['protocol', 'server'],
  ['shutdown-timeout', 'server'],
  ['stdio-message-limit', 'server'],
  ['session-keep-alive-minutes', 'server'],
  ['batch', 'server'],
  ['requests', 'server'],
  ['read-buffer', 'server'],
  ['structured-content', 'server'],
  ['sql-line-break', 'server'],
  ['set', 'tools'],
  ['profile', 'tools'],
  ['profiles', 'tools'],
  ['enable-data-tools', 'tools'],
  ['guides', 'tools'],
  ['tool-prompts', 'tools'],
  ['annotations', 'tools'],
  ['restrictions', 'restrictions'],
  [RFC_YAML, 'rfc'],
  ['script-runs', 'scripts'],
  ['script-library', 'scripts'],
  ['resources', 'scripts'],
]);

/** The section a top-level key of a config file is written under; `undefined`: none takes it. */
export function confSectionOf(key: string): ConfSection | undefined {
  return SECTION_OF_KEY.get(key);
}

/** A function module a library script calls over RFC, as its header declares it. */
export interface ConfRfcModule {
  readonly name: string;
  /** Declared `[MODULE]`: the script has another route. */
  readonly optional: boolean;
  /** Declared `writes`: the author's word that the module changes the system. */
  readonly writes: boolean;
}

/** A library script as the config file lists it: what it calls over RFC and the tables it reads. */
export interface ConfLibraryScript {
  /** `<group>/<name>`. */
  readonly script: string;
  /** Its `@purpose`, where it declares one. */
  readonly purpose?: string | undefined;
  readonly modules: readonly ConfRfcModule[];
  /** Its `@tables`. */
  readonly tables: readonly string[];
}

/**
 * How the config file came to be, which is how a start names it:
 * `--init-conf <name>` into `conf/` of the folder of the stores — `folder`
 * where that is not the platform's, so the start line names it too — or
 * `--conf <path>` where no file was.
 */
export type ConfWritten =
  | {
      readonly by: 'init-conf';
      /** The config's name: what `--conf @<name>` names. */
      readonly name: string;
      /** The folder it was written into, given by `--auth-broker-path` or `AUTH_BROKER_PATH`. */
      readonly folder?: string | undefined;
    }
  | {
      readonly by: 'conf';
      /** The path `--conf` named. */
      readonly path: string;
    };

/** What the config file is written from. */
export interface InitConfSource {
  readonly table: ParameterTable;
  /** The binary's version; empty where it is not known. */
  readonly version: string;
  readonly written: ConfWritten;
  /** The binary's action catalogue (`actionCatalogue`). */
  readonly catalogue: readonly CatalogueEntry[];
  /** The shipped library's scripts. */
  readonly library: readonly ConfLibraryScript[];
}

/** The CLI form of the folder of the stores, where a binary reads one. */
const AUTH_BROKER_PATH_CLI = '--auth-broker-path';
/** Its environment form, which every binary's `--conf @<name>` reads. */
const AUTH_BROKER_PATH_ENV = 'AUTH_BROKER_PATH';

/** The characters a start line writes bare: a POSIX shell reads none of them as anything but itself. */
const SHELL_SAFE =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789/._-+:@%,=';

/**
 * A value as a start line writes it, for a POSIX shell: bare where every
 * character is safe, else in single quotes, a quote in it written `'\''`
 * — so a folder holding a space, `$`, `"` or `'` pastes as it is.
 */
function shellWord(value: string): string {
  if (value !== '' && [...value].every((char) => SHELL_SAFE.includes(char))) {
    return value;
  }
  return `'${value.split("'").join("'\\''")}'`;
}

/**
 * How a start names the file: `--conf <path>`, or `--conf @<name>` with the
 * folder too where it is not the platform's — by `--auth-broker-path` where
 * the binary reads it, else by `AUTH_BROKER_PATH`.
 */
export function confStartCommand(
  table: ParameterTable,
  written: ConfWritten,
): string {
  if (written.by === 'conf') {
    return `${table.program} --conf ${shellWord(written.path)}`;
  }
  const named = `${table.program} --conf @${written.name}`;
  if (written.folder === undefined) return named;
  const readsCli = table.rows.some((row) => row.cli === AUTH_BROKER_PATH_CLI);
  return readsCli
    ? `${named} ${AUTH_BROKER_PATH_CLI} ${shellWord(written.folder)}`
    : `${named}, with ${AUTH_BROKER_PATH_ENV}=${shellWord(written.folder)} in the environment`;
}

/** The header's words on where the SAP system and its secrets come from. */
function systemWords(served: ServedTransport | undefined): readonly string[] {
  if (served === 'stdio') {
    return [
      'One start serves one destination: mcp, or the env file (env or env-path), never',
      'both. For several systems: one config and one process each.',
      'Secrets and sessions live in .env files, service keys and sessions/, never here:',
      'a key that looks like a secret is refused.',
    ];
  }
  if (served === 'http') {
    return [
      'The SAP system comes with each request, in its x-sap-* headers: x-sap-url, and',
      'x-sap-jwt-token or x-sap-login and x-sap-password (x-sap-client and the system',
      'context beside them). One server serves any system a request names; nothing here',
      'names or stores one, and a key that looks like a secret is refused.',
    ];
  }
  return [
    'Secrets never live here: a key that looks like a secret is refused.',
  ];
}

/** A switch read only from the environment: its name and what it does. */
interface EnvironmentSwitch {
  readonly name: string;
  readonly words: string;
  /** Read by the stdio binaries only. */
  readonly stdioOnly?: true;
}

/** The debug and log switches: environment only, no key here. */
const ENVIRONMENT_SWITCHES: readonly EnvironmentSwitch[] = [
  {
    name: 'DEBUG_HTTP_WIRE',
    words:
      'true: every HTTP exchange with SAP on stderr, header values redacted.',
  },
  {
    name: 'DEBUG_HTTP_BODY_CHARS',
    words:
      'How much of each body DEBUG_HTTP_WIRE prints: default 2000, 0 the size alone, Infinity all.',
  },
  {
    name: 'DEBUG_RFC_WIRE',
    words: 'true: every RFC call on stderr, the twin of DEBUG_HTTP_WIRE.',
    stdioOnly: true,
  },
  {
    name: 'DEBUG_RFC_BODY_CHARS',
    words:
      'How much of each RFC payload DEBUG_RFC_WIRE prints, as DEBUG_HTTP_BODY_CHARS.',
    stdioOnly: true,
  },
  {
    name: 'DEBUG_CONNECTORS',
    words:
      "true: the connection's debug lines (sessions, CSRF token) on stderr.",
  },
  {
    name: 'DEBUG_CONNECTION_MANAGER',
    words: "true: the connection manager's debug lines on stderr.",
  },
  {
    name: 'DEBUG_AUTH_LOG',
    words: "true: the auth broker's debug lines on stderr.",
    stdioOnly: true,
  },
  {
    name: 'HANDLER_LOG_SILENT',
    words: 'true: no handler log line at all.',
  },
];

/** The widest line of the file's explanations, its `# ` and indentation included. */
const NOTE_WIDTH = 88;

/** `text` in lines of words, none wider than `width` unless one word is. */
function wrapWords(text: string, width: number): readonly string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (word.length === 0) continue;
    if (line.length > 0 && line.length + 1 + word.length > width) {
      out.push(line);
      line = word;
    } else {
      line = line.length > 0 ? `${line} ${word}` : word;
    }
  }
  if (line.length > 0) out.push(line);
  return out;
}

/** A YAML scalar of a row's default, after `: `; empty where none is written. */
function settingValue(p: Parameter): string {
  if (p.unstatedInTemplate === true) return '';
  const value: ParameterValue | undefined = p.default;
  if (value === undefined)
    return p.templateExample === undefined ? '' : ` ${p.templateExample}`;
  if (Array.isArray(value))
    return value.length === 0 ? '' : ` ${value.join(',')}`;
  return ` ${String(value)}`;
}

/** The comment of a row: its whole help, its values and its other forms. */
function rowWords(p: Parameter): string {
  const values = p.values === undefined ? '' : ` (${p.values.join(' | ')})`;
  const forms = [
    p.cli,
    ...(p.cliAliases ?? []),
    ...(p.env === undefined ? [] : [p.env]),
  ].join(', ');
  const help = p.help.trim();
  const body = help.endsWith('.') ? help.slice(0, -1) : help;
  return `${body}${values}. Also: ${forms}.`;
}

/**
 * Lines as written: a setting (`# ` before it) or an explanation (`#` and
 * its indentation before `# `), wrapped over as many lines as it takes.
 */
interface Lines {
  setting(depth: number, text: string): void;
  note(depth: number, text: string): void;
  raw(text: string): void;
  readonly all: string[];
}

function lines(): Lines {
  const all: string[] = [];
  const pad = (depth: number) => '  '.repeat(depth);
  return {
    all,
    setting: (depth, text) => all.push(`# ${pad(depth)}${text}`),
    note: (depth, text) => {
      const prefix = `# ${pad(depth)}# `;
      for (const line of wrapWords(text, NOTE_WIDTH - prefix.length)) {
        all.push(`${prefix}${line}`);
      }
    },
    raw: (text) => all.push(text),
  };
}

/** An entry line of a list: `- <text>`, its words after `#`. */
function entry(text: string, words: string): string {
  return `- ${text}  # ${words}`;
}

/** The catalogue's lines, each a list entry: `(w)` before what writes. */
function catalogueLines(
  catalogue: readonly CatalogueEntry[],
): readonly string[] {
  return catalogue.map((each) =>
    entry(each.text, `${each.writes ? '(w) ' : ''}${each.words}`),
  );
}

/** Each script that declares what `pick` gives: a note naming it, then its entries. */
function byScript(
  library: readonly ConfLibraryScript[],
  pick: (script: ConfLibraryScript) => readonly string[],
): readonly { readonly note: string; readonly entries: readonly string[] }[] {
  return library
    .filter((script) => pick(script).length > 0)
    .map((script) => ({
      note: `${script.script}${script.purpose === undefined ? '' : `: ${script.purpose}`}`,
      entries: pick(script),
    }));
}

/** The words of an RFC module: `(w)` where its script declares it writing, optional where it has another route. */
function moduleWords(module: ConfRfcModule): string {
  const words = [
    ...(module.writes ? ['(w)'] : []),
    module.optional
      ? 'optional: the script has another route'
      : 'the script needs it',
  ];
  return words.join(' ');
}

/** A node of the dotted keys: its leaves (rows) and its sections, in table order. */
interface KeyNode {
  readonly order: string[];
  readonly rows: Map<string, Parameter>;
  readonly children: Map<string, KeyNode>;
}

function keyNode(): KeyNode {
  return { order: [], rows: new Map(), children: new Map() };
}

/** What a leaf adds under its key: the entries of a list. */
type ListLines = ReadonlyMap<string, readonly (readonly [string, string])[]>;

function writeNode(
  out: Lines,
  node: KeyNode,
  depth: number,
  dotted: string,
  lists: ListLines,
): void {
  for (const key of node.order) {
    const at = dotted === '' ? key : `${dotted}.${key}`;
    const child = node.children.get(key);
    if (child !== undefined) {
      out.setting(depth, `${key}:`);
      writeNode(out, child, depth + 1, at, lists);
      continue;
    }
    const p = node.rows.get(key);
    if (p === undefined) continue;
    out.note(depth, rowWords(p));
    out.setting(depth, `${key}:${settingValue(p)}`);
    for (const [kind, text] of lists.get(at) ?? []) {
      if (kind === 'note') out.note(depth + 1, text);
      else out.setting(depth + 1, text);
    }
  }
}

/** The text `--init-conf <name>` — and `--conf <path>` where no file is — writes for `source`. */
export function initConfText(source: InitConfSource): string {
  const { table, written } = source;
  const program = table.program;
  const served = table.served;
  const out = lines();
  const binary =
    source.version === '' ? program : `${program} ${source.version}`;
  for (const text of [
    written.by === 'init-conf'
      ? `${binary}: the configuration "${written.name}", written by --init-conf ${written.name}.`
      : `${binary}: the configuration written by --conf ${written.path}.`,
    'Every setting is commented out: remove "# " before a line to state it; a nested',
    'key needs its parent stated too. A line "##", or "#" and then "#", explains.',
    `Start: ${confStartCommand(table, written)}`,
    'The command line wins over the environment, which wins over this file.',
    ...systemWords(served),
    '(w): it changes the ABAP system. A tool is marked by its own definition, and its',
    'values and actions take its mark; a function module is marked where its script',
    'declares it writing.',
  ]) {
    out.raw(`## ${text}`);
  }
  // Each top-level key: a row of its own, or the rows under it, by section.
  const topRows = new Map<string, Parameter>();
  const tops = new Map<string, KeyNode>();
  const topOrder: string[] = [];
  for (const p of table.rows) {
    if (p.yaml === undefined) continue;
    const [first, ...rest] = p.yaml.split('.');
    if (first === undefined) continue;
    if (!topOrder.includes(first)) topOrder.push(first);
    if (rest.length === 0) {
      topRows.set(first, p);
      continue;
    }
    let node = tops.get(first);
    if (node === undefined) {
      node = keyNode();
      tops.set(first, node);
    }
    rest.forEach((segment, index) => {
      if (node === undefined) return;
      if (index === rest.length - 1) {
        node.rows.set(segment, p);
        node.order.push(segment);
        return;
      }
      let child = node.children.get(segment);
      if (child === undefined) {
        child = keyNode();
        node.children.set(segment, child);
        node.order.push(segment);
      }
      node = child;
    });
  }
  const mappings = (table.mappings ?? []).map((mapping) => mapping.yaml);
  for (const key of mappings) {
    if (!topOrder.includes(key)) topOrder.push(key);
  }
  const tableEntries = byScript(source.library, (script) => script.tables);
  const writing = source.catalogue.some((each) => each.writes);
  const lists: ListLines = new Map<
    string,
    readonly (readonly [string, string])[]
  >([
    [
      'restrictions.allow-actions',
      [
        ...(writing
          ? [
              [
                'note',
                'Under set: ro (the default) an entry marked (w) matches nothing: no tool that changes the system is served, and the start names those entries in a notice. State set: rw to serve them.',
              ] as const,
            ]
          : []),
        ...catalogueLines(source.catalogue).map(
          (text) => ['entry', text] as const,
        ),
      ],
    ],
    [
      'restrictions.allowed-tables',
      tableEntries.flatMap(({ note, entries }) => [
        ['note', note] as const,
        ...entries.map(
          (table) =>
            ['entry', entry(table, 'read with the SQL read tool')] as const,
        ),
      ]),
    ],
  ]);
  const sectionOf = (key: string): ConfSection | 'other' =>
    confSectionOf(key) ?? 'other';
  for (const section of [...CONF_SECTIONS, 'other' as const]) {
    const keys = topOrder.filter((key) => sectionOf(key) === section);
    if (keys.length === 0) continue;
    out.raw('');
    out.raw(
      `## ---- ${section}${section === 'other' ? '' : `: ${sectionWords(section, served)}`} ----`,
    );
    for (const key of keys) {
      out.raw('');
      const row = topRows.get(key);
      const node = tops.get(key);
      if (row !== undefined) {
        out.note(0, rowWords(row));
        out.setting(0, `${key}:${settingValue(row)}`);
      } else if (node !== undefined) {
        out.setting(0, `${key}:`);
        if (key === 'restrictions') {
          out.note(1, restrictionsWords(source.catalogue));
        }
        writeNode(out, node, 1, key, lists);
      } else if (key === RFC_YAML) {
        writeRfc(out, source.library);
      } else {
        writeProfiles(out, key, source.catalogue);
      }
    }
  }
  writeEnvironmentOnly(out, served);
  return `${out.all.join('\n')}\n`;
}

/** The restrictions' note: what the lists take, the tools that also take an ADT code named where the family has them. */
function restrictionsWords(catalogue: readonly CatalogueEntry[]): string {
  const byCode = catalogue
    .filter((each) => each.takesAdtCode === true)
    .map((each) => each.text);
  const codes =
    byCode.length === 0
      ? ''
      : ` ${joinNames(byCode)} also ${byCode.length === 1 ? 'takes' : 'take'} a value by its ADT code.`;
  return `deny-actions and script-only-actions take the names listed under allow-actions, and Prefix*, * and Tool.prefix*.${codes}`;
}

/** `a`, `a and b`, `a, b and c`. */
function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The section of the switches read only from the environment: one line each. */
function writeEnvironmentOnly(
  out: Lines,
  served: ServedTransport | undefined,
): void {
  const switches = ENVIRONMENT_SWITCHES.filter(
    (each) => served === 'stdio' || each.stdioOnly !== true,
  );
  out.raw('');
  out.raw(
    '## ---- environment only: debug and log switches, read from the environment, no key here ----',
  );
  for (const each of switches) {
    out.raw(`##   ${each.name}: ${each.words}`);
  }
}

/** The `rfc` section: `allow`, the modules each script declares, under its name. */
function writeRfc(out: Lines, library: readonly ConfLibraryScript[]): void {
  out.setting(0, `${RFC_YAML}:`);
  out.note(
    1,
    'The function modules a script may call with mcp.rfcCall on an RFC destination: exact names. Not given, none is called.',
  );
  out.setting(1, `${RFC_ALLOW_KEY}:`);
  for (const script of library) {
    if (script.modules.length === 0) continue;
    out.note(
      2,
      `${script.script}${script.purpose === undefined ? '' : `: ${script.purpose}`}`,
    );
    for (const module of script.modules) {
      out.setting(2, entry(module.name, moduleWords(module)));
    }
  }
}

/**
 * A mapping of own profiles: its key and one of them, its entry a tool of
 * this binary's family that changes nothing — so stating the example
 * starts on every binary.
 */
function writeProfiles(
  out: Lines,
  key: string,
  catalogue: readonly CatalogueEntry[],
): void {
  out.note(
    0,
    'Your own tool profiles, each a name holding allow-actions (the names listed under restrictions.allow-actions) and an optional purpose; profile: <name> selects one.',
  );
  out.setting(0, `${key}:`);
  const example = catalogue.find(
    (each) => !each.writes && !each.text.includes('.'),
  );
  if (example === undefined) return;
  out.setting(1, 'my-profile:');
  out.setting(2, 'purpose: What the profile is for, in one sentence.');
  out.setting(2, 'allow-actions:');
  out.setting(3, `- ${example.text}`);
}

/**
 * The `--conf` template of `table`: the same file `--init-conf` writes
 * (`initConfText`), for the path `--conf` named, without a catalogue or the
 * script library where the caller has neither.
 */
export function parametersTemplate(
  table: ParameterTable,
  path = '<this file>',
  version = '',
): string {
  return initConfText({
    table,
    version,
    written: { by: 'conf', path },
    catalogue: [],
    library: [],
  });
}

/** The characters a config name takes: letters, digits, `-` and `_`. */
export function isConfName(name: string): boolean {
  return (
    name.length > 0 &&
    [...name].every(
      (character) =>
        (character >= 'a' && character <= 'z') ||
        (character >= 'A' && character <= 'Z') ||
        (character >= '0' && character <= '9') ||
        character === '-' ||
        character === '_',
    )
  );
}

/** The words of a name that is none. */
export function confNameRefusal(form: string, name: string): string {
  return `${form} ${name}: a config name is letters, digits, - and _`;
}

/** Where the config `name` lives under the folder `directory`. */
export function confFileOf(directory: string, name: string): string {
  return path.join(directory, 'conf', `${name}.yaml`);
}

/**
 * Writes `text` as the config `name` under `directory` (its `conf/` made
 * when missing) and returns its path; never overwrites. A name that is none,
 * a file already there, or a folder that cannot be written stops in fixed
 * words — no error's message.
 */
export function writeInitConf(
  directory: string,
  name: string,
  text: string,
): string {
  if (!isConfName(name)) {
    throw new ParameterRefusal(confNameRefusal('--init-conf', name));
  }
  const file = confFileOf(directory, name);
  if (fs.existsSync(file)) {
    throw new ParameterRefusal(
      `--init-conf ${name}: conf/${name}.yaml exists in ${directory}: edit it, or choose another name`,
    );
  }
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // `wx`: never over a file that appeared meanwhile.
    fs.writeFileSync(file, text, { encoding: 'utf-8', flag: 'wx' });
  } catch {
    throw new ParameterRefusal(
      `--init-conf ${name}: conf/${name}.yaml cannot be written in ${directory}`,
    );
  }
  return file;
}
