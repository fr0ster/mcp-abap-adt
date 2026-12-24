/**
 * `analysis/read-sapscript-form.js`, live, on premise: the stdio binaries of
 * core and compact, started from the build (`workaroundScripts.ts`), read
 * the customer form (Z or Y) with the most text lines (FORM, TXT, English)
 * whose definition `STXH` holds in this client. The answer is `{ summary, data }`; where the
 * run's handler placed `data` in session resources it is read back.
 *
 * The facts are read directly, right before the first run: the form's
 * definition and texts with `GetLongText` (its `WINDOW`, `PAGE` and
 * `PARAGRAPH` commands, its `/E` elements and `INCLUDE` commands counted by
 * plain code over the lines) and its package from `TADIR` by the SQL read.
 *
 * - with the SQL read (`--enable-data-tools`): every window, page and
 *   paragraph the definition names is answered, as many elements and
 *   INCLUDEs as the texts hold, each INCLUDE with a state; the package is
 *   TADIR's; nothing unread; compact answers the same as core;
 * - without it: the same form, the package named unread first with how to
 *   get it.
 *
 * Each run logs the UTF-8 bytes of `summary` and `data`, whether `data` was
 * placed and the run's calls. Read only. On premise only.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { liveSuite } from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import { member } from './ownObjects';
import {
  answered,
  type Binary,
  bytesOf,
  call,
  closeScriptServer,
  col,
  once,
  ROUTE_FLAGS,
  resource,
  type ScriptServer,
  scriptRunsHere,
  sqlRows,
  sqlServed,
  startScriptServer,
} from './workaroundScripts';

const SCRIPT = 'read-sapscript-form';
const SCRIPT_URI = `mcp-abap://library/analysis/${SCRIPT}.js`;

type Line = readonly [string, string];

/** What the form's own lines say, counted here by plain code. */
interface Facts {
  readonly name: string;
  readonly package: string;
  readonly windows: readonly string[];
  readonly pages: readonly string[];
  readonly paragraphs: readonly string[];
  readonly elements: number;
  readonly includes: number;
}

const NO_FORM =
  'STXH holds the definition of no customer form (Z or Y, in English) in this client: nothing to read';
const NO_SQL =
  'the release serves no SQL read: the form is chosen through STXH and its package read from TADIR by it';

/** The second word of each `/:` line that opens with `keyword`, each once, in order. */
function namesOf(lines: readonly Line[], keyword: string): string[] {
  const names: string[] = [];
  for (const [format, text] of lines) {
    if (format !== '/:') continue;
    const words = text.trim().split(' ');
    const name = (words[1] ?? '').split(';').join('');
    if (words[0] === keyword && name !== '' && !names.includes(name)) {
      names.push(name);
    }
  }
  return names;
}

/** The lines of one text of a GetLongText answer, by its ID and language. */
function linesOf(read: unknown, id: string, language: string): Line[] {
  const texts = member(read, 'texts');
  assert.ok(Array.isArray(texts), JSON.stringify(read).slice(0, 2000));
  const text = texts.find(
    (each) =>
      member(each, 'id') === id && member(each, 'language') === language,
  );
  const lines = member(text, 'lines');
  return Array.isArray(lines) ? (lines as Line[]) : [];
}

const facts = once(async (): Promise<Facts | undefined> => {
  const core = await startScriptServer('core', ROUTE_FLAGS.sql);
  try {
    if (!(await sqlServed(core))) return undefined;
    // The customer form with the most text lines, its definition in English.
    const forms = await sqlRows(
      core,
      "SELECT tdname, tdtxtlines FROM stxh WHERE tdobject = 'FORM' AND tdid = 'TXT' AND tdspras = 'E' AND ( tdname LIKE 'Z%' OR tdname LIKE 'Y%' )",
    );
    const defined = new Set(
      (
        await sqlRows(
          core,
          "SELECT tdname FROM stxh WHERE tdobject = 'FORM' AND tdid = 'DEF' AND tdspras = 'E' AND ( tdname LIKE 'Z%' OR tdname LIKE 'Y%' )",
        )
      ).map((row) => col(row, 'TDNAME')),
    );
    const name = forms
      .filter((row) => defined.has(col(row, 'TDNAME')))
      .sort(
        (first, second) =>
          Number(col(second, 'TDTXTLINES')) -
            Number(col(first, 'TDTXTLINES')) ||
          (col(first, 'TDNAME') < col(second, 'TDNAME') ? -1 : 1),
      )
      .map((row) => col(row, 'TDNAME'))[0];
    if (name === undefined) return undefined;
    const read = answered(
      'GetLongText',
      await call(core, 'GetLongText', { kind: 'FORM', name, language: 'E' }),
    );
    const def = linesOf(read, 'DEF', 'E');
    const txt = linesOf(read, 'TXT', 'E');
    const tadir = await sqlRows(
      core,
      `SELECT devclass FROM tadir WHERE pgmid = 'R3TR' AND object = 'FORM' AND obj_name = '${name}'`,
    );
    const windows = namesOf(def, 'WINDOW');
    const found: Facts = {
      name,
      package: col(tadir[0], 'DEVCLASS'),
      windows,
      pages: namesOf(def, 'PAGE'),
      paragraphs: namesOf(def, 'PARAGRAPH'),
      elements: txt.filter(([format]) => format === '/E').length,
      includes: txt.filter(
        ([format, text]) =>
          format === '/:' && text.trim().startsWith('INCLUDE '),
      ).length,
    };
    console.log(
      `[${SCRIPT}] facts: form ${name}, ${windows.length} windows, ${found.pages.length} pages, ${found.paragraphs.length} paragraphs, ${found.elements} elements, ${found.includes} INCLUDEs, package ${found.package || '(none)'}`,
    );
    return found;
  } finally {
    await closeScriptServer(core);
  }
});

/** What one run answered: its summary and its data, read back where the run placed it. */
interface Ran {
  readonly summary: unknown;
  readonly data: unknown;
}

async function ran(
  started: ScriptServer,
  label: string,
  form: string,
): Promise<Ran> {
  const tool = started.binary === 'compact' ? 'HandlerScriptRun' : 'RunScript';
  const run = answered(
    `${tool} ${SCRIPT}`,
    await call(started, tool, { script_uri: SCRIPT_URI, args: { form } }),
  );
  if (member(run, 'state') !== 'finished') {
    throw new Error(
      `${label}: the run did not finish: ${JSON.stringify(member(run, 'error') ?? run).slice(0, 2000)}`,
    );
  }
  const result = member(run, 'result');
  const summary = member(result, 'summary');
  const stored = member(result, 'data_stored');
  let data = member(result, 'data');
  if (stored !== undefined) {
    const parts = member(stored, 'resources');
    assert.ok(Array.isArray(parts), JSON.stringify(stored));
    const items: Record<string, unknown> = {};
    for (const part of parts) {
      Object.assign(items, await resource(started, member(part, 'uri')));
    }
    data = items;
  }
  console.log(
    `[${SCRIPT}] ${started.binary} ${label}: summary ${bytesOf(summary)} bytes, data ${bytesOf(data)} bytes, placed ${stored === undefined ? 'no' : 'yes'}, calls ${String(member(run, 'calls'))}`,
  );
  console.log(
    `[${SCRIPT}] ${started.binary} ${label} summary: ${JSON.stringify(summary).slice(0, 3000)}`,
  );
  return { summary, data };
}

/** The names of a summary's list, each by its `name`. */
function names(summary: unknown, list: string): string[] {
  const items = member(summary, list);
  assert.ok(Array.isArray(items), `${list}: ${JSON.stringify(summary)}`);
  return items.map((each) => String(member(each, 'name') ?? each));
}

const answers = new Map<Binary, Ran>();

function cases(binary: Binary): void {
  it('with the SQL read: every window, page, paragraph, element and INCLUDE, the package, nothing unread', async () => {
    if (!scriptRunsHere()) return;
    const want = await facts();
    if (want === undefined) {
      skipRunningTest(NO_FORM);
      return;
    }
    const started = await startScriptServer(binary, ROUTE_FLAGS.sql);
    try {
      const answer = await ran(started, 'sql', want.name);
      answers.set(binary, answer);
      const { summary, data } = answer;
      assert.equal(member(summary, 'unread'), undefined);
      assert.equal(member(member(summary, 'form'), 'name'), want.name);
      assert.equal(
        member(member(summary, 'form'), 'package'),
        want.package === '' ? undefined : want.package,
      );
      assert.deepEqual(
        names(summary, 'windows').sort(),
        [...want.windows].sort(),
      );
      assert.deepEqual(names(summary, 'pages').sort(), [...want.pages].sort());
      assert.deepEqual(
        names(summary, 'paragraphs').sort(),
        [...want.paragraphs].sort(),
      );
      const elements = member(data, 'elements');
      assert.ok(Array.isArray(elements), JSON.stringify(data).slice(0, 2000));
      assert.equal(
        elements.filter((each) => member(each, 'element') !== '').length,
        want.elements,
      );
      const includes = member(summary, 'includes');
      assert.ok(Array.isArray(includes));
      assert.equal(includes.length, want.includes);
      for (const include of includes) {
        assert.ok(
          ['read', 'not-in-system', 'name-at-run-time', 'unread'].includes(
            String(member(include, 'state')),
          ),
          JSON.stringify(include),
        );
      }
    } finally {
      await closeScriptServer(started);
    }
  });

  it('without the SQL read: the package named unread first, with how', async () => {
    if (!scriptRunsHere()) return;
    const want = await facts();
    if (want === undefined) {
      skipRunningTest(NO_SQL);
      return;
    }
    const started = await startScriptServer(binary, ROUTE_FLAGS.adt);
    try {
      const { summary } = await ran(started, 'no sql', want.name);
      const unread = member(summary, 'unread');
      assert.ok(Array.isArray(unread), JSON.stringify(summary));
      assert.equal(member(unread[0], 'what'), 'the package');
      assert.ok(
        String(member(unread[0], 'how')).includes('--enable-data-tools'),
      );
      assert.deepEqual(
        names(summary, 'windows').sort(),
        [...want.windows].sort(),
      );
    } finally {
      await closeScriptServer(started);
    }
  });
}

liveSuite(['onprem'], 'read-sapscript-form: a SAPscript form (SE71)', () => {
  describe('core', () => cases('core'));
  describe('compact', () => cases('compact'));
  it('compact answers the same as core', () => {
    const core = answers.get('core');
    const compact = answers.get('compact');
    if (core === undefined || compact === undefined) {
      skipRunningTest(
        'a set did not answer with the SQL read: nothing to compare',
      );
      return;
    }
    assert.deepEqual(compact, core);
  });
});
