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
 * - the recorded long-text fixture's form, where STXH holds it: by value,
 *   as the bench case states it — its windows with type and default
 *   paragraph, its page, the main window's elements and its one INCLUDE,
 *   whose state follows from STXH read here; nothing unparsed;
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
import { after, describe, it } from 'node:test';
import { longTextFixture } from '../../helpers/longTextPreview';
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
  oneRun,
  ROUTE_FLAGS,
  resource,
  type ScriptServer,
  scriptCall,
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

/** A core server with the SQL read, for the direct reads beside a compact run; closed at the end of the file. */
let reader: ScriptServer | undefined;
async function coreReader(): Promise<ScriptServer> {
  reader ??= await startScriptServer('core', ROUTE_FLAGS.sql);
  return reader;
}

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
  const [tool, runArgs] = scriptCall(started.binary, {
    script_uri: SCRIPT_URI,
    args: { form },
  });
  const run = oneRun(
    started.binary,
    answered(`${tool} ${SCRIPT}`, await call(started, tool, runArgs)),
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

/**
 * The form of the recorded long-text fixture, as the bench case states it
 * (by value, not counted by this file; read once on the system with
 * GetLongText, 2026-12-24): its description, its windows with type and default
 * paragraph, its page, the main window's elements and its one INCLUDE.
 */
const RECORDED_FORM = longTextFixture('FORM_ZSK_INVOICE_SS_DEF_E.json').key
  .TDNAME;
const EXPECTED = {
  description: 'Invoice Form',
  language: 'E',
  pages: [{ name: 'PAGE1', next: 'PAGE1', description: 'New Page' }],
  windows: [
    ['ADDRESS', 'VAR', 'AD'],
    ['CL_INFO', 'VAR', 'CN'],
    ['DATE', 'VAR', 'AD'],
    ['D_ADDR', 'VAR', 'DA'],
    ['FOOTER', 'VAR', 'FT'],
    ['INVOICE', 'VAR', 'IN'],
    ['ITEMS', 'VAR', undefined],
    ['LOGO', 'VAR', undefined],
    ['MAIN', 'MAIN', 'HD'],
    ['ON_BEH', 'VAR', 'DA'],
  ],
  main: ['HD', 'IB', 'TH', 'TD', 'TL'],
  include: {
    window: 'LOGO',
    element: '',
    name: 'ZHEX-MACRO-BCOL',
    object: 'TEXT',
    id: 'ST',
  },
};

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
          [
            'read',
            'not-in-language',
            'not-in-system',
            'filled-at-run-time',
            'unread',
          ].includes(String(member(include, 'state'))),
          JSON.stringify(include),
        );
      }
    } finally {
      await closeScriptServer(started);
    }
  });

  it('the recorded form, by value: windows, page, main elements and its INCLUDE as the bench states them', async () => {
    if (!scriptRunsHere()) return;
    const want = await facts();
    if (want === undefined) {
      skipRunningTest(NO_SQL);
      return;
    }
    const started = await startScriptServer(binary, ROUTE_FLAGS.sql);
    try {
      const held = await sqlRows(
        started.binary === 'core' ? started : await coreReader(),
        `SELECT tdname FROM stxh WHERE tdobject = 'FORM' AND tdname = '${RECORDED_FORM}' AND tdid = 'DEF'`,
      );
      if (held.length === 0) {
        skipRunningTest(
          `STXH holds no form ${RECORDED_FORM} here: the by-value case is not run`,
        );
        return;
      }
      const included = await sqlRows(
        started.binary === 'core' ? started : await coreReader(),
        `SELECT tdspras FROM stxh WHERE tdobject = '${EXPECTED.include.object}' AND tdname = '${EXPECTED.include.name}' AND tdid = '${EXPECTED.include.id}'`,
      );
      const { summary, data } = await ran(
        started,
        'recorded form',
        RECORDED_FORM,
      );
      const form = member(summary, 'form');
      assert.equal(member(form, 'description'), EXPECTED.description);
      assert.equal(member(form, 'language'), EXPECTED.language);
      assert.deepEqual(member(summary, 'pages'), EXPECTED.pages);
      const windows = member(summary, 'windows');
      assert.ok(Array.isArray(windows));
      assert.deepEqual(
        windows.map((each) => [
          member(each, 'name'),
          member(each, 'type'),
          member(each, 'paragraph'),
        ]),
        EXPECTED.windows,
      );
      const main = windows.find((each) => member(each, 'name') === 'MAIN');
      assert.deepEqual(member(main, 'elements'), EXPECTED.main);
      const includes = member(summary, 'includes');
      assert.ok(Array.isArray(includes));
      assert.equal(includes.length, 1);
      const [include] = includes;
      for (const [key, value] of Object.entries(EXPECTED.include)) {
        assert.equal(member(include, key), value, key);
      }
      // Its state from STXH, read here: absent there, it is not in the system.
      assert.equal(
        member(include, 'state'),
        included.length === 0
          ? 'not-in-system'
          : included.some((row) => col(row, 'TDSPRAS') === EXPECTED.language)
            ? 'read'
            : 'not-in-language',
      );
      assert.equal(member(data, 'unparsed'), undefined);
      assert.equal(member(summary, 'unparsed'), undefined);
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
  after(async () => {
    await closeScriptServer(reader);
  });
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
