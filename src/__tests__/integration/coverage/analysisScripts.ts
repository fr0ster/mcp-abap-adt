/**
 * What the live suites of the analysis library scripts share
 * (`script-library/scripts/analysis/{core,compact}/`): the stdio binary of
 * either set started from the build as the `read-code` profile serves it
 * (`--set=rw --profile=read-code`, no data tools, no helper classes: every
 * analysis script reads ADT alone), a script run by its library URI to its
 * end, the resources it wrote read back, the direct reads its facts are
 * checked against (on a core server with the data tools,
 * `workaroundScripts.ts`'s `serverFor('core', ROUTE_FLAGS.sql)`), and the
 * three rules every analysis answer is held to:
 *
 * - what it could not read it names — each thing, not only a count — and
 *   it says first that it is incomplete;
 * - a small answer carries its result inline, not only URIs and counts;
 * - core and compact give the same facts.
 *
 * The child's stderr, banner and all, is never printed: a failure names the
 * step and the answer.
 */

import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import { scriptRunsSupported } from '../../../../script-runs/src/launch';
import { loadTestConfig } from '../helpers/configHelpers';
import {
  binaryPath,
  childEnvironment,
  destinationArgs,
  getHardModeConfig,
  launchStdioScript,
  testConnectionLogOn,
} from '../helpers/testers/hardMode';
import { member } from './ownObjects';
import {
  answered,
  type Binary,
  bytesOf,
  call,
  closeScriptServer,
  col,
  oneRun,
  resourceRead,
  type ScriptServer,
  SMALL_ANSWER_BYTES,
  scriptCall,
  scriptRunsHere,
  sorted,
  sqlRows,
} from './workaroundScripts';

/** The root the chain of the live findings starts from: a report of three includes. */
export const ROOT = { type: 'PROG', name: 'ZZAA_R_ADOBE_FORM' } as const;

/** The depth the root's corpus is read to. */
export const DEPTH = 1;

/** The library URI of an analysis script. */
export function analysisUri(name: string): string {
  return `mcp-abap://library/analysis/${name}.js`;
}

/** The stdio binary of `binary` on the configured destination, `--set=rw --profile=read-code`, nothing else. */
export async function startAnalysisServer(
  binary: Binary,
): Promise<ScriptServer> {
  const config = loadTestConfig();
  const server = await launchStdioScript({
    argv: [
      binaryPath('stdio', binary === 'core' ? 'full' : 'compact'),
      '--system-type=onprem',
      '--set=rw',
      '--profile=read-code',
      ...destinationArgs(getHardModeConfig(config), config),
    ],
    env: childEnvironment(),
    logOn: testConnectionLogOn,
  });
  return { binary, server };
}

/**
 * One analysis server for the cases of the describe it is called in,
 * started before them and closed (its sessions logged off) after. Where
 * script runs cannot run here the case skips.
 */
export function analysisServerFor(
  binary: Binary,
): () => ScriptServer | undefined {
  let started: ScriptServer | undefined;
  before(async () => {
    if (!scriptRunsSupported()) return;
    started = await startAnalysisServer(binary);
  });
  after(async () => {
    const ending = started;
    started = undefined;
    await closeScriptServer(ending);
  });
  return () => {
    if (!scriptRunsHere()) return undefined;
    if (started === undefined) throw new Error('no server was started');
    return started;
  };
}

/**
 * An analysis script run to its end: the members of its `summary` in their
 * order, then `data` (or `data_stored`, where the run stored it), or the
 * case fails with the run.
 */
export async function analysisRun(
  started: ScriptServer,
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const [tool, runArgs] = scriptCall(started.binary, {
    script_uri: analysisUri(name),
    args,
  });
  const run = oneRun(
    started.binary,
    answered(`${tool} ${name}`, await call(started, tool, runArgs)),
  );
  if (member(run, 'state') !== 'finished') {
    throw new Error(
      `${name} did not finish (${started.binary}): ${JSON.stringify(member(run, 'error') ?? run).slice(0, 2000)}`,
    );
  }
  const result = member(run, 'result');
  assert.ok(
    result !== null && typeof result === 'object' && !Array.isArray(result),
    `${name} answered no result object: ${JSON.stringify(run).slice(0, 2000)}`,
  );
  const { summary, ...rest } = result as Record<string, unknown>;
  assert.deepEqual(
    Object.keys(rest).map((key) => key === 'data' || key === 'data_stored'),
    [true],
    `${name} answers ${Object.keys(result).join(', ')}`,
  );
  assert.ok(
    summary !== null && typeof summary === 'object' && !Array.isArray(summary),
    `${name} answered no summary: ${JSON.stringify(result).slice(0, 2000)}`,
  );
  return { ...(summary as Record<string, unknown>), ...rest };
}

/** A session resource's text and MIME type, as the server answers it. */
export async function resourceText(
  started: ScriptServer,
  uri: unknown,
): Promise<{ mime: string; text: string }> {
  assert.ok(
    typeof uri === 'string' && uri.startsWith('mcp-abap://'),
    `not a resource URI: ${JSON.stringify(uri)}`,
  );
  const [tool, args] = resourceRead(started.binary, uri);
  const read = answered(`${tool} ${uri}`, await call(started, tool, args));
  return {
    mime: String(member(read, 'mime_type')),
    text: String(member(read, 'text')),
  };
}

/** A JSON session resource, parsed. */
export async function resourceJson(
  started: ScriptServer,
  uri: unknown,
): Promise<unknown> {
  return JSON.parse((await resourceText(started, uri)).text);
}

/** `value` as a list, or the case fails naming what it was. */
export function listOf(value: unknown, what: string): unknown[] {
  assert.ok(
    Array.isArray(value),
    `${what} is not a list: ${JSON.stringify(value)?.slice(0, 500)}`,
  );
  return value;
}

/** A string member, or ''. */
export function text(value: unknown, key: string): string {
  const found = member(value, key);
  return typeof found === 'string' ? found : '';
}

// ---- the three rules ----------------------------------------------------

/** The prefix every session resource's URI starts with. */
const RESOURCE = 'mcp-abap://resource/';

/** `value` with every session resource URI replaced by one placeholder: what differs between two runs of the same read. */
export function urisMasked(value: unknown): unknown {
  if (typeof value === 'string') {
    if (!value.includes(RESOURCE)) return value;
    return value
      .split(RESOURCE)
      .map((part, at) => {
        if (at === 0) return part;
        let end = 0;
        while (end < part.length && /[0-9a-f]/.test(part[end] ?? '')) end += 1;
        return `<uri>${part.slice(end)}`;
      })
      .join('');
  }
  if (Array.isArray(value)) return value.map(urisMasked);
  if (value === null || typeof value !== 'object') return value;
  const kept: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === 'handle' || key === 'started_at' || key === 'ended_at') {
      continue;
    }
    kept[key] = urisMasked(item);
  }
  return kept;
}

/** The answer's own content: the result without the list of its resources, the next steps and the pointer to them. */
export function inlinePart(result: Record<string, unknown>): string {
  const own: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(result)) {
    if (key === 'resources' || key === 'next') continue;
    own[key] = item;
  }
  return JSON.stringify(own);
}

/** What a gap is about: the object, package, target or request it names. */
export function gapSubject(gap: unknown): string {
  const named =
    text(gap, 'object_name') ||
    text(gap, 'package') ||
    text(gap, 'target') ||
    text(gap, 'request') ||
    text(gap, 'object');
  const parts = named.trim().split(' ');
  return (parts[parts.length - 1] ?? '').toUpperCase();
}

/**
 * What it could not read the answer names, each thing: every gap's subject
 * is in the answer's own content (not only in a resource), not only a count.
 */
export function assertNamesGaps(
  script: string,
  result: Record<string, unknown>,
  gaps: readonly unknown[],
): void {
  const own = inlinePart(result).toUpperCase();
  const unnamed = gaps
    .map(gapSubject)
    .filter((subject) => subject !== '' && !own.includes(subject));
  assert.deepEqual(
    unnamed,
    [],
    `${script}: ${gaps.length} gap(s) in its resources; the answer does not name ${unnamed.join(', ')} — it answers ${JSON.stringify(
      {
        gaps: result.gaps,
        unread: result.unread,
        not_known: member(member(result, 'facts'), 'not_known'),
      },
    ).slice(0, 800)}`,
  );
}

/** The first string the answer holds, in its own order, depth first. */
function firstText(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (value === null || typeof value !== 'object') return undefined;
  for (const item of Array.isArray(value) ? value : Object.values(value)) {
    const found = firstText(item);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** The words that say an answer is incomplete. */
const INCOMPLETE = ['PARTIAL', 'NOT READ', 'UNREAD', 'GAP', 'INCOMPLETE'];

/**
 * An answer with gaps says first that it is incomplete: its first text, in
 * its own order, says so (partial, not read, a gap).
 */
export function assertSaysIncompleteFirst(
  script: string,
  result: Record<string, unknown>,
  gaps: readonly unknown[],
): void {
  if (gaps.length === 0) return;
  const own: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(result)) {
    if (key === 'resources' || key === 'next') continue;
    own[key] = item;
  }
  const first = firstText(own) ?? '';
  assert.ok(
    INCOMPLETE.some((word) => first.toUpperCase().includes(word)),
    `${script}: ${gaps.length} gap(s), but the answer's first text is ${JSON.stringify(first.slice(0, 300))} (first key ${JSON.stringify(Object.keys(own)[0])})`,
  );
}

/**
 * The owner's rule for a small answer: below the server's default answer
 * bound, the answer carries its result itself — every item of `items` is
 * in the answer's own content, not only in the resources it names.
 * `stored` is what the resources hold of it, to measure.
 */
export function assertResultInline(
  script: string,
  result: Record<string, unknown>,
  items: readonly string[],
  stored: unknown,
): void {
  const bytes = bytesOf(stored);
  if (bytes >= SMALL_ANSWER_BYTES) return;
  const own = inlinePart(result).toUpperCase();
  const missing = items.filter((item) => !own.includes(item.toUpperCase()));
  assert.deepEqual(
    missing,
    [],
    `${script}: its result is ${bytes} bytes in resources, below the ${SMALL_ANSWER_BYTES}-byte bound, yet the answer carries ${missing.length} of ${items.length} item(s) only in resources (e.g. ${missing.slice(0, 5).join(', ')}); the answer holds ${Object.keys(
      JSON.parse(inlinePart(result)),
    ).join(', ')}`,
  );
}

// ---- direct reads -------------------------------------------------------

/** A source read whole: its name (upper case) and its lines. */
export interface Source {
  readonly name: string;
  readonly lines: readonly string[];
}

/** The text of a source answer, split into lines. */
function linesOf(step: string, read: unknown): string[] {
  const source = member(read, 'source');
  assert.ok(typeof source === 'string', `${step} answered no source`);
  const lines = source.split('\n').map((line) => line.replace(/\r$/, ''));
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** The includes the outline of a program names (elements of type `PROG/I`), upper case, in its order. */
export async function includesOf(
  facts: ScriptServer,
  program: string,
): Promise<string[]> {
  const read = answered(
    `GetObjectOutline ${program}`,
    await call(facts, 'GetObjectOutline', {
      object_name: program,
      object_type: 'PROG/P',
      view: 'parts',
      element_types: ['PROG/I'],
    }),
  );
  return ((member(read, 'elements') as unknown[]) ?? []).map((element) =>
    text(element, 'name').toUpperCase(),
  );
}

/** The program's main source and each of its includes, read whole with `GetProgram` / `GetInclude`. */
export async function programSources(
  facts: ScriptServer,
  program: string,
): Promise<Source[]> {
  const sources: Source[] = [
    {
      name: program,
      lines: linesOf(
        `GetProgram ${program}`,
        answered(
          `GetProgram ${program}`,
          await call(facts, 'GetProgram', { program_name: program }),
        ),
      ),
    },
  ];
  for (const include of await includesOf(facts, program)) {
    sources.push({
      name: include,
      lines: linesOf(
        `GetInclude ${include}`,
        answered(
          `GetInclude ${include}`,
          await call(facts, 'GetInclude', { include_name: include }),
        ),
      ),
    });
  }
  return sources;
}

/** Whether an ABAP line is a comment: `*` in its first column, or `"` first. */
function isComment(line: string): boolean {
  return line.startsWith('*') || line.trimStart().startsWith('"');
}

/** A statement's place: its source and its line there, 1-based. */
export interface Place {
  readonly source: string;
  readonly line: number;
  readonly code: string;
}

/** Every code line (no comment) whose statement starts with `keyword`, upper case. */
export function statementsStarting(
  sources: readonly Source[],
  keyword: string,
): Place[] {
  const places: Place[] = [];
  for (const source of sources) {
    source.lines.forEach((line, at) => {
      if (isComment(line)) return;
      const upper = line.trim().toUpperCase();
      const after = upper.slice(keyword.length, keyword.length + 1);
      if (
        upper.startsWith(keyword) &&
        (after === '' || after === ' ' || after === '.' || after === ':')
      ) {
        places.push({ source: source.name, line: at + 1, code: line.trim() });
      }
    });
  }
  return places;
}

/** Every code line (no comment) holding `pattern`, case ignored. */
export function linesHolding(
  sources: readonly Source[],
  pattern: string,
): Place[] {
  const places: Place[] = [];
  for (const source of sources) {
    source.lines.forEach((line, at) => {
      if (isComment(line)) return;
      if (line.toUpperCase().includes(pattern.toUpperCase())) {
        places.push({ source: source.name, line: at + 1, code: line.trim() });
      }
    });
  }
  return places;
}

/** The word after `keyword` in a statement: the called module, the form, … — quotes and the full stop removed. */
export function nameAfter(code: string, keyword: string): string {
  const rest = code.trim().slice(keyword.length).trim();
  const word = rest.split(' ')[0] ?? '';
  return word
    .replace(/[.,:]$/, '')
    .replace(/^'|'$/g, '')
    .toUpperCase();
}

/** The function modules a program's sources call by a literal name. */
export function literalFunctionCalls(sources: readonly Source[]): string[] {
  return [
    ...new Set(
      statementsStarting(sources, 'CALL FUNCTION')
        .map((place) => place.code.trim().slice('CALL FUNCTION'.length).trim())
        .filter((rest) => rest.startsWith("'"))
        .map((rest) => (rest.slice(1).split("'")[0] ?? '').toUpperCase()),
    ),
  ].sort();
}

/** The function group of each module, read from TFDIR (`PNAME` is `SAPL<group>`). */
export async function functionGroupsOf(
  facts: ScriptServer,
  modules: readonly string[],
): Promise<Map<string, string>> {
  if (modules.length === 0) return new Map();
  const rows = await sqlRows(
    facts,
    `SELECT funcname, pname FROM tfdir WHERE funcname IN ( ${modules.map((name) => `'${name}'`).join(', ')} )`,
  );
  return new Map(
    rows.map((row) => [col(row, 'FUNCNAME'), col(row, 'PNAME').slice(4)]),
  );
}

/** A row of ENHOBJ: what an enhancement implementation enhances. */
export interface Enhances {
  readonly enhname: string;
  readonly objType: string;
  readonly objName: string;
  readonly mainType: string;
  readonly mainName: string;
}

/** ENHOBJ rows matching `where`. */
export async function enhobjRows(
  facts: ScriptServer,
  where: string,
): Promise<Enhances[]> {
  const rows = await sqlRows(
    facts,
    `SELECT enhname, obj_type, obj_name, main_type, main_name FROM enhobj WHERE ${where}`,
  );
  return rows.map((row) => ({
    enhname: col(row, 'ENHNAME'),
    objType: col(row, 'OBJ_TYPE'),
    objName: col(row, 'OBJ_NAME'),
    mainType: col(row, 'MAIN_TYPE'),
    mainName: col(row, 'MAIN_NAME'),
  }));
}

/** A SQL list of quoted names. */
export function sqlList(names: readonly string[]): string {
  return names.map((name) => `'${name}'`).join(', ');
}

/** The ENHOBJ rows of the enhancements that hook a program or one of its includes. */
export async function enhancementsHooking(
  facts: ScriptServer,
  programs: readonly string[],
): Promise<Enhances[]> {
  return enhobjRows(
    facts,
    `main_name IN ( ${sqlList(programs)} ) OR obj_name IN ( ${sqlList(programs)} )`,
  );
}

// ---- the corpus ---------------------------------------------------------

/** An object of a corpus index, by `TYPE/SUB NAME`. */
export function objectId(object: unknown): string {
  return `${text(object, 'object_type')} ${text(object, 'object_name')}`;
}

/**
 * The objects of a corpus index the root reaches, as the index records the
 * walk: the root (depth 0), then each object at a depth up to `depth` whose
 * `via.from` is an object reached before it.
 */
export function reachedFromRoot(index: unknown, depth: number): Set<string> {
  const objects = listOf(member(index, 'objects'), 'the index objects');
  const reached = new Set(
    objects.filter((object) => member(object, 'depth') === 0).map(objectId),
  );
  let grew = true;
  while (grew) {
    grew = false;
    for (const object of objects) {
      const at = member(object, 'depth');
      const from = text(member(object, 'via'), 'from');
      if (
        typeof at === 'number' &&
        at > 0 &&
        at <= depth &&
        reached.has(from) &&
        !reached.has(objectId(object))
      ) {
        reached.add(objectId(object));
        grew = true;
      }
    }
  }
  return reached;
}

/** The include name an ADT source URI or a plain name names, upper case. */
export function includeName(include: string): string {
  if (!include.startsWith('/sap/bc/adt/')) return include.toUpperCase();
  const parts = include.split('/');
  const at = parts.findIndex(
    (part) => part === 'programs' || part === 'includes',
  );
  // /sap/bc/adt/programs/programs/<name>/source/main, …/programs/includes/<name>/…
  return (parts[at + 2] ?? include).toUpperCase();
}

/** The number of lines SAP counts in a program's or include's active source (`part: 'size'`). */
export async function sourceLines(
  facts: ScriptServer,
  source: string,
  main: boolean,
): Promise<number> {
  const read = answered(
    `${main ? 'GetProgram' : 'GetInclude'} ${source} size`,
    await call(
      facts,
      main ? 'GetProgram' : 'GetInclude',
      main
        ? { program_name: source, part: 'size' }
        : { include_name: source, part: 'size' },
    ),
  );
  const lines = member(read, 'lines');
  assert.ok(typeof lines === 'number', JSON.stringify(read));
  return lines;
}

/** The users SAP's where-used list names for an object, `TYPE NAME`, sorted: the object itself and the package nodes left out. */
export async function whereUsedUsers(
  facts: ScriptServer,
  type: string,
  name: string,
): Promise<string[]> {
  const read = answered(
    `GetWhereUsed ${type} ${name}`,
    await call(facts, 'GetWhereUsed', {
      object_type: type,
      object_name: name,
      detail: 'medium',
    }),
  );
  const users = new Set<string>();
  for (const reference of listOf(member(read, 'references'), 'references')) {
    const kind = text(reference, 'type');
    const user = text(reference, 'name');
    if (kind === 'DEVC/K' || (kind === type && user === name)) continue;
    users.add(`${kind} ${user}`);
  }
  return [...users].sort();
}

/** The event keywords that open an event block of a report. */
export const EVENT_KEYWORDS = [
  'LOAD-OF-PROGRAM',
  'INITIALIZATION',
  'START-OF-SELECTION',
  'END-OF-SELECTION',
  'TOP-OF-PAGE',
  'END-OF-PAGE',
] as const;

// ---- the explanation of a root: development-overview, collect-facts

/** What the direct reads say of the root. */
export interface RootFacts {
  readonly includes: readonly string[];
  readonly sources: readonly Source[];
  /** Each source's line count, as SAP counts it. */
  readonly lines: ReadonlyMap<string, number>;
  /** module → function group, for each module the root calls by a literal name. */
  readonly groups: ReadonlyMap<string, string>;
  /** The enhancement implementations ENHOBJ shows hooking the root or one of its includes. */
  readonly hookedBy: readonly string[];
}

/** The root's facts, read directly. */
export async function rootFacts(facts: ScriptServer): Promise<RootFacts> {
  const includes = await includesOf(facts, ROOT.name);
  const sources = await programSources(facts, ROOT.name);
  const lines = new Map<string, number>();
  lines.set(ROOT.name, await sourceLines(facts, ROOT.name, true));
  for (const include of includes) {
    lines.set(include, await sourceLines(facts, include, false));
  }
  return {
    includes,
    sources,
    lines,
    groups: await functionGroupsOf(facts, literalFunctionCalls(sources)),
    hookedBy: [
      ...new Set(
        (await enhancementsHooking(facts, [ROOT.name, ...includes])).map(
          (row) => row.enhname,
        ),
      ),
    ].sort(),
  };
}

/** One run of an explaining script: its result, its corpus index, and the root's facts. */
export interface Explained {
  readonly want: RootFacts;
  readonly result: Record<string, unknown>;
  readonly index: unknown;
}

/**
 * The cases every explanation of the root must pass, for `script` on
 * `binary`: what it consists of, what it uses, what enhances it, the scope
 * of its corpus, and its gaps.
 */
export function explanationCases(
  binary: Binary,
  script: string,
  run: () => Promise<Explained | undefined>,
): void {
  const factsOf = (result: Record<string, unknown>) => member(result, 'facts');

  it(`${binary}: its sources and their lines are SAP's`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const sources = listOf(
      member(member(factsOf(ran.result), 'consists_of'), 'sources'),
      'consists_of.sources',
    );
    assert.deepEqual(
      Object.fromEntries(
        sources.map((source) => [
          text(source, 'name').toUpperCase(),
          member(source, 'lines'),
        ]),
      ),
      Object.fromEntries(ran.want.lines),
    );
  });

  it(`${binary}: its units are the event blocks and forms of the sources`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const units = member(member(factsOf(ran.result), 'consists_of'), 'units');
    const named = (key: string) =>
      sorted(
        ((member(units, key) as unknown[] | undefined) ?? []).map((name) =>
          String(name).toUpperCase(),
        ),
      );
    assert.deepEqual(
      { event: named('event'), form: named('form') },
      {
        event: sorted(
          new Set(
            EVENT_KEYWORDS.filter(
              (keyword) =>
                statementsStarting(ran.want.sources, keyword).length > 0,
            ),
          ),
        ),
        form: sorted(
          new Set(
            statementsStarting(ran.want.sources, 'FORM').map((place) =>
              nameAfter(place.code, 'FORM'),
            ),
          ),
        ),
      },
    );
  });

  it(`${binary}: the function groups it uses outside are those of the modules it calls by name`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const outside = member(
      member(member(factsOf(ran.result), 'uses'), 'outside'),
      'FUGR',
    );
    assert.deepEqual(
      sorted(((outside as unknown[] | undefined) ?? []).map(String)),
      sorted(new Set(ran.want.groups.values())),
    );
  });

  it(`${binary}: what enhances it is ENHOBJ's, and unknown where the plug-ins of its includes were not read`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const enhancedBy = member(factsOf(ran.result), 'enhanced_by');
    const unread = listOf(member(ran.index, 'gaps'), 'index gaps').some(
      (gap) =>
        member(gap, 'code') === 'include_enhancements_unread' &&
        text(gap, 'object_name') === ROOT.name,
    );
    if (unread) {
      assert.ok(
        !(Array.isArray(enhancedBy) && enhancedBy.length === 0),
        `enhanced_by is [] — "not enhanced" — while its corpus says the plug-ins of the root's includes were not read (ENHOBJ holds ${ran.want.hookedBy.length}: ${ran.want.hookedBy.join(', ') || 'none'})`,
      );
      return;
    }
    assert.deepEqual(
      sorted(
        listOf(enhancedBy, 'enhanced_by').map((item) =>
          typeof item === 'string'
            ? item
            : text(item, 'name') || text(item, 'object_name'),
        ),
      ),
      ran.want.hookedBy,
    );
  });

  it(`${binary}: its corpus holds only what the root reaches within depth ${DEPTH}`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const reached = reachedFromRoot(ran.index, DEPTH);
    assert.deepEqual(
      listOf(member(ran.index, 'objects'), 'index objects')
        .map(objectId)
        .filter((id) => !reached.has(id)),
      [],
      `${script}'s corpus holds objects the walk from ${ROOT.name} did not reach`,
    );
  });

  it(`${binary}: the answer names each thing it could not read`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertNamesGaps(
      script,
      ran.result,
      listOf(member(ran.index, 'gaps'), 'index gaps'),
    );
  });

  it(`${binary}: the answer says first that it is incomplete`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertSaysIncompleteFirst(
      script,
      ran.result,
      listOf(member(ran.index, 'gaps'), 'index gaps'),
    );
  });
}
