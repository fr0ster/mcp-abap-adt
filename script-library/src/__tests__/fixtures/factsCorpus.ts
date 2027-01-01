/**
 * A corpus written by hand for `analysis/code-facts.js`, the run of the
 * script over it and what it stored, read back.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
} from '../../../../script-runs/src/runner/wire';
import { shippedLibrary } from '../../index';
import { dataRowsOf, runScript, summaryOf } from '../quickjsRun';
import { FixtureServer } from './analysisCorpus';
import { storedCode } from './storedCode';

export const SETS = ['core', 'compact'] as const;
export type SetName = (typeof SETS)[number];

export const MAIN = '/sap/bc/adt/programs/programs/zcf_main/source/main';
export const INC = '/sap/bc/adt/programs/includes/zcf_inc/source/main';

export interface Unit {
  readonly level: string;
  readonly part: string;
  readonly text: readonly string[];
  /** Absent: the whole text from line 1 of the main program. */
  readonly segments?: readonly JsonObject[];
  /** Of a source code plug-in: the places it stands in. */
  readonly hooks?: readonly JsonObject[];
}

export interface Entry {
  readonly type: string;
  readonly name: string;
  readonly units: readonly Unit[];
  readonly elements?: readonly JsonObject[];
  readonly declarations?: readonly JsonObject[];
  readonly index?: JsonObject;
  /** More of the object's resource: its sources with their lines. */
  readonly more?: JsonObject;
}

/** `corpus` in the store of `server`: the URI of its index. */
function seeded(
  server: FixtureServer,
  corpus: readonly Entry[],
  gaps: JsonValue,
  scope: JsonObject | undefined,
): string {
  const put = (uri: string, text: string): string => {
    server.resources.set(uri, {
      uri,
      text,
      description: undefined,
      mimeType: undefined,
    });
    return uri;
  };
  const objects = corpus.map((entry, at): JsonValue => {
    const units = entry.units.map((unit, place): JsonValue => {
      const segments = unit.segments ?? [
        {
          include: MAIN,
          first_line: 1,
          last_line: unit.text.length,
          unit_line: 1,
        },
      ];
      return {
        uri: put(
          `mcp-abap://resource/unit-${at}-${place}`,
          storedCode(unit.text, segments),
        ),
        unit: `${entry.type.slice(0, 4)} ${entry.name} / ${unit.level} ${unit.part}`,
        object_type: entry.type,
        object_name: entry.name,
        level: unit.level,
        part: unit.part,
        name: unit.part,
        complete: true,
        segments: [...segments],
        ...(unit.hooks === undefined ? {} : { hooks: [...unit.hooks] }),
      };
    });
    return {
      object_type: entry.type,
      object_name: entry.name,
      uri: put(
        `mcp-abap://resource/object-${at}`,
        JSON.stringify({
          elements: entry.elements ?? [],
          declarations: entry.declarations ?? [],
          units,
          ...entry.more,
        }),
      ),
      units: units.length,
      in_development: true,
      boundary: false,
      ...entry.index,
    };
  });
  return put(
    'mcp-abap://resource/index',
    JSON.stringify({
      corpus: 'DEVC ZCF',
      ...(scope === undefined ? {} : { scope }),
      objects,
      gaps,
    }),
  );
}

export type Row = { readonly [column: string]: JsonValue };

export interface Facts {
  readonly answer: Row;
  readonly rows: (table: string) => readonly Row[];
  /** The table as it is stored to be read: its text. */
  readonly text: (table: string) => string;
  /** What the code and the corpus lack, and what SAP's texts and dictionary do. */
  readonly gaps: readonly Row[];
  readonly sapGaps: readonly Row[];
  readonly overview: Row;
  readonly server: FixtureServer;
}

function codeOf(set: SetName): string {
  const found = shippedLibrary().scripts.find(
    (script) =>
      script.group === 'analysis' &&
      script.set === set &&
      script.name === 'code-facts',
  );
  assert.ok(found !== undefined, `${set}: code-facts.js ships`);
  return found.code;
}

/** A stored table says how many rows it has and has a line for each, one place under one heading. */
function holdsEveryRow(text: string, rows: readonly Row[]): void {
  const lines = text.split('\n');
  assert.match(
    lines[1] ?? '',
    new RegExp(`^# rows ${rows.length}(;|$)`, 'u'),
    text,
  );
  const [columns, ...told] = lines.filter((line) => !line.startsWith('# '));
  assert.ok(columns !== undefined);
  assert.equal(told.length, rows.length, text);
  rows.forEach((row, at) => {
    const line = told[at] ?? '';
    for (const column of ['name', 'text', 'title', 'target', 'number']) {
      const value = row[column];
      if (typeof value === 'string') assert.ok(line.includes(value), line);
    }
  });
}

/** The gaps of what SAP is read for. */
const SAP_GAPS = new Set([
  'texts_unread',
  'text_missing',
  'fields_unread',
  'field_unknown',
]);

export async function factsOf(
  set: SetName,
  corpus: readonly Entry[],
  gaps: JsonValue = [],
  server: FixtureServer = new FixtureServer(),
  /** The scope the corpus was read by, as its index states it. */
  scope?: JsonObject,
): Promise<Facts> {
  const index = seeded(server, corpus, gaps, scope);
  const result = await runScript(codeOf(set), { index }, server);
  const answer = summaryOf(result);
  const stored = (uri: JsonValue | undefined): Row => {
    const text = server.resources.get(String(uri))?.text;
    assert.ok(text !== undefined, `${String(uri)} is stored`);
    return JSON.parse(text) as Row;
  };
  const tables = stored(answer.facts_uri).tables as {
    readonly [name: string]: Row;
  };
  const rows = (name: string): readonly Row[] => dataRowsOf(result, name);
  const text = (name: string): string => {
    const found = server.resources.get(String(tables[name]?.uri))?.text;
    assert.ok(found !== undefined, `${name} is stored`);
    return found;
  };
  for (const [name, { uri }] of Object.entries(tables)) {
    if (uri !== null && name !== 'enhancement_calls') {
      holdsEveryRow(text(name), rows(name));
    }
  }
  const gapsOf =
    answer.gaps_uri === undefined
      ? []
      : (stored(answer.gaps_uri).gaps as readonly Row[]);
  return {
    answer,
    text,
    rows,
    gaps: gapsOf.filter((gap) => !SAP_GAPS.has(String(gap.code))),
    sapGaps: gapsOf.filter((gap) => SAP_GAPS.has(String(gap.code))),
    overview: stored(answer.overview_uri),
    server,
  };
}

/** A program whose whole code is one unit, read from line 1. */
export const program = (...text: string[]): Entry[] => [
  {
    type: 'PROG/P',
    name: 'ZCF_MAIN',
    units: [{ level: 'declarations', part: 'ZCF_MAIN', text }],
  },
];

/** The named columns of each row; a column a row lacks is left out. */
export const pick = (rows: readonly Row[], ...columns: string[]): Row[] =>
  rows.map((row) =>
    Object.fromEntries(
      columns.flatMap((column) => {
        const value = row[column];
        return value === undefined ? [] : [[column, value]];
      }),
    ),
  );

/** A test in both families. */
export function inBoth(
  name: string,
  work: (set: SetName) => Promise<void>,
): void {
  for (const set of SETS) it(`${set}: ${name}`, () => work(set));
}

/** A tool's failure in text: SAP's message is in its exception document alone. */
export const failureText = (message: string): string =>
  JSON.stringify({
    message: 'Request failed with status code 404',
    origin: 'refusal',
    status: 404,
    raw_body: `<?xml version="1.0"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><type id="ExceptionResourceNotFound"/><message lang="EN">${message}</message><localizedMessage lang="EN">${message}</localizedMessage></exc:exception>`,
  });
