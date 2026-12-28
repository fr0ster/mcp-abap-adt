/**
 * `workaround/screens.js`, live, on premise: the stdio binaries of core and
 * compact, started from the build with the flags of each route the test
 * system serves (`workaroundScripts.ts`).
 *
 * **read**, on SAP's own screens: `SAPMV45A` 4001 (a normal screen, the
 * large one: 33 fields) and 8309 (a subscreen), and
 * `DEMO_DYNPRO_INPUT_OUTPUT` 0100 (the typical one):
 *
 * - routes sql+temporary-class (`--enable-data-tools
 *   --allow-workaround`), sql (`--enable-data-tools` alone) and
 *   temporary-class (`--allow-workaround` alone): each screen's type
 *   is D020S's (a blank there is N, a normal screen), its size D020S's
 *   (defined NOLI / NOCO, used BZMX / BZBR), its titles D020T's,
 *   language for language, and its field texts D021T's (`GetSqlQuery`);
 *   where the class ran, the header, fields and flow logic are there
 *   (4001: 33 fields; a flow logic opening with PROCESS BEFORE OUTPUT);
 *   on route sql, unread names first the header, fields and flow logic and
 *   how to get them;
 * - compact answers the same screens as core on each route, and the
 *   temporary class is deleted by its run.
 *
 * **write**, only on a program the test creates (`ZMCP_TMP_SCR_CORE`,
 * `ZMCP_TMP_SCR_CMPT` in `$TMP`, by `CreateProgram`): a new screen 0100 is
 * written and read back — header, the written field and flow logic as
 * written —, its flow logic changed and written again (the screen replaced,
 * `created` false) and read back, then the program is deleted
 * (`DeleteProgram`) and TADIR and D020S hold nothing of it.
 *
 * The RFC route is not built: RPY_DYNPRO_READ and RPY_DYNPRO_INSERT are not
 * RFC-enabled (TFDIR-FMODE empty, 2026-12-23).
 *
 * Each run logs the UTF-8 bytes of the answer's `summary` and `data` (read
 * back where the run placed it), whether it was placed, the run's calls and
 * the SAP requests on the child's wire (`DEBUG_HTTP_WIRE=true` in the run's
 * environment; none counted without it). `$TMP`'s `ZCL_TMP_*` classes and
 * the test programs are listed through TADIR before the first run and after
 * the last.
 *
 * Writes only the test's own programs and the runs' temporary classes in
 * `$TMP`. On premise only.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { scriptRunsSupported } from '../../../../script-runs/src/launch';
import { liveSuite } from '../helpers/live';
import { member } from './ownObjects';
import {
  answered,
  type Binary,
  bytesOf,
  call,
  closeScriptServer,
  col,
  masked,
  once,
  oneRun,
  ROUTE_FLAGS,
  resource,
  type ScriptServer,
  scriptCall,
  scriptUri,
  serverFor,
  sorted,
  sqlRows,
  startScriptServer,
  temporaryClassesUnchanged,
} from './workaroundScripts';

const SCRIPT = 'screens';
const ORDER = 'SAPMV45A';
const ORDER_SCREENS = ['4001', '8309'];
const DEMO = 'DEMO_DYNPRO_INPUT_OUTPUT';
const DEMO_SCREEN = '0100';
const PROGRAMS: Readonly<Record<Binary, string>> = {
  core: 'ZMCP_TMP_SCR_CORE',
  compact: 'ZMCP_TMP_SCR_CMPT',
};

/** The routes of the read, by the flags that serve them. */
type ReadRoute = 'sql+temporary-class' | 'sql' | 'temporary-class';
const READ_FLAGS: Readonly<Record<ReadRoute, readonly string[]>> = {
  'sql+temporary-class': ROUTE_FLAGS['sql+helper-class'],
  sql: ROUTE_FLAGS.sql,
  'temporary-class': ROUTE_FLAGS['helper-class'],
};

interface Screen {
  readonly type: string;
  /** `language|title`, sorted. */
  readonly titles: readonly string[];
  readonly fieldTexts: number;
  /** D020S's sizes, each named: defined NOLI / NOCO, used BZMX / BZBR. */
  readonly size: unknown;
}

/** A screen type as SE51 names it: D020S-TYPE holds a blank for a normal screen. */
function screenType(letter: string): string {
  return letter.trim() === '' ? 'N' : letter.trim();
}

let expected: Promise<ReadonlyMap<string, Screen>> | undefined;

/** The screens' facts from D020S, D020T and D021T, read once on a core server with the data tools. */
function expectedOn(core: ScriptServer): Promise<ReadonlyMap<string, Screen>> {
  expected ??= (async () => {
    const screens = new Map<string, Screen>();
    for (const [program, numbers] of [
      [ORDER, ORDER_SCREENS],
      [DEMO, [DEMO_SCREEN]],
    ] as const) {
      const list = numbers.map((screen) => `'${screen}'`).join(', ');
      const types = await sqlRows(
        core,
        `SELECT dnum, type, noli, noco, bzmx, bzbr FROM d020s WHERE prog = '${program}' AND dnum IN ( ${list} )`,
      );
      const titles = await sqlRows(
        core,
        `SELECT dynr, lang, dtxt FROM d020t WHERE prog = '${program}' AND dynr IN ( ${list} )`,
      );
      const texts = await sqlRows(
        core,
        `SELECT dynr, lang, fldn FROM d021t WHERE prog = '${program}' AND dynr IN ( ${list} )`,
      );
      for (const screen of numbers) {
        const type = types.find((row) => col(row, 'DNUM') === screen);
        assert.ok(type !== undefined, `D020S holds no screen ${screen}`);
        screens.set(`${program} ${screen}`, {
          type: screenType(col(type, 'TYPE')),
          titles: sorted(
            titles
              .filter((row) => col(row, 'DYNR') === screen)
              .map((row) => `${col(row, 'LANG')}|${col(row, 'DTXT')}`),
          ),
          fieldTexts: texts.filter((row) => col(row, 'DYNR') === screen).length,
          size: {
            defined: {
              lines: Number(col(type, 'NOLI')),
              columns: Number(col(type, 'NOCO')),
            },
            used: {
              lines: Number(col(type, 'BZMX')),
              columns: Number(col(type, 'BZBR')),
            },
          },
        });
      }
    }
    return screens;
  })();
  return expected;
}

function readFacts(): Promise<ReadonlyMap<string, Screen>> {
  if (expected === undefined) {
    throw new Error('the core group read no facts: it did not run');
  }
  return expected;
}

/** The SAP requests the child logged on its wire so far. */
function wireLines(started: ScriptServer): number {
  const written = started.server.child?.stderr() ?? '';
  return written.split('\n').filter((line) => line.startsWith('[WIRE ')).length;
}

/** What one run answered: its summary, and its data read back where the run placed it. */
interface Ran {
  readonly summary: unknown;
  readonly data: unknown[];
}

/** The script run to its end with `args`, its sizes and requests logged under `label`; a failed run fails the case with its error. */
async function ran(
  started: ScriptServer,
  label: string,
  args: Record<string, unknown>,
): Promise<Ran> {
  const wireBefore = wireLines(started);
  const [tool, runArgs] = scriptCall(started.binary, {
    script_uri: scriptUri(SCRIPT),
    args,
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
  let reads = 0;
  if (stored !== undefined) {
    const parts = member(stored, 'resources');
    assert.ok(Array.isArray(parts), JSON.stringify(stored));
    const items: unknown[] = [];
    for (const part of parts) {
      reads += 1;
      const read = await resource(started, member(part, 'uri'));
      if (Array.isArray(read)) items.push(...read);
      else items.push(read);
    }
    data = items;
  }
  assert.ok(
    Array.isArray(data),
    `${label}: no data: ${JSON.stringify(result)}`,
  );
  console.log(
    `[screens] ${started.binary} ${label}: summary ${bytesOf(summary)} bytes, data ${bytesOf(data)} bytes, placed ${stored === undefined ? 'no' : `yes, ${reads} ReadResource call(s) to read it back`}, calls ${String(member(run, 'calls'))}, SAP requests on the wire ${wireLines(started) - wireBefore}`,
  );
  console.log(
    `[screens] ${started.binary} ${label} summary: ${JSON.stringify(summary)}`,
  );
  return { summary, data };
}

/** The screen `program` `screen` in `data`. */
function screenOf(
  data: readonly unknown[],
  program: string,
  screen: string,
): unknown {
  const found = data.find(
    (item) =>
      member(item, 'program') === program && member(item, 'screen') === screen,
  );
  assert.ok(
    found !== undefined,
    `${program} ${screen} is not answered: ${JSON.stringify(data).slice(0, 1000)}`,
  );
  return found;
}

/** The number of field texts a screen answers, every language. */
function fieldTextCount(value: unknown): number {
  if (value === null || typeof value !== 'object') return 0;
  return Object.values(value).reduce<number>(
    (sum, item) =>
      sum +
      (item !== null && typeof item === 'object'
        ? Object.keys(item).length
        : 1),
    0,
  );
}

/** The list facts of a screen as answered. */
function listFacts(unit: unknown): Screen {
  const titles = member(unit, 'titles');
  assert.ok(
    titles !== null && typeof titles === 'object',
    JSON.stringify(unit),
  );
  return {
    type: screenType(String(member(unit, 'type'))),
    titles: sorted(
      Object.entries(titles).map(
        ([language, text]) => `${language}|${String(text).trim()}`,
      ),
    ),
    fieldTexts: fieldTextCount(member(unit, 'field_texts')),
    size: member(unit, 'size'),
  };
}

const answers = new Map<string, unknown[]>();

function readCases(
  binary: Binary,
  route: ReadRoute,
  facts: (started: ScriptServer) => Promise<ReadonlyMap<string, Screen>>,
): void {
  const server = serverFor(binary, READ_FLAGS[route]);
  const run = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const order = await ran(
      started,
      `read ${route} ${ORDER} ${ORDER_SCREENS.join(' ')} (large)`,
      {
        action: 'read',
        programs: [ORDER],
        screens: ORDER_SCREENS,
      },
    );
    const demo = await ran(
      started,
      `read ${route} ${DEMO} ${DEMO_SCREEN} (typical)`,
      {
        action: 'read',
        programs: [DEMO],
        screens: [DEMO_SCREEN],
      },
    );
    const data = [...order.data, ...demo.data];
    answers.set(`${binary} ${route}`, data);
    return { order, demo, data, want };
  });

  it(`${binary}, route ${route}: each screen's type, titles and field texts are D020S's, D020T's and D021T's`, async () => {
    const done = await run();
    if (done === undefined) return;
    for (const [key, want] of done.want) {
      const [program = '', screen = ''] = key.split(' ');
      assert.deepEqual(
        listFacts(screenOf(done.data, program, screen)),
        want,
        key,
      );
    }
  });

  if (route === 'sql') {
    it(`${binary}, route sql: unread names first the header, fields and flow logic and how to get them; no class`, async () => {
      const done = await run();
      if (done === undefined) return;
      for (const answer of [done.order, done.demo]) {
        const unread = member(answer.summary, 'unread');
        assert.ok(Array.isArray(unread), JSON.stringify(answer.summary));
        assert.deepEqual(unread[0], {
          what: 'the header, containers, fields and flow logic of every screen',
          why: 'a temporary class is the one way to RPY_DYNPRO_READ and RPY_DYNPRO_INSERT, which are not RFC-enabled, and the server allows no temporary objects',
          how: 'start the server with --allow-workaround',
        });
        assert.equal(member(answer.summary, 'class_name'), undefined);
      }
    });
  } else {
    it(`${binary}, route ${route}: the class read the header, fields and flow logic, and was deleted`, async () => {
      const done = await run();
      if (done === undefined) return;
      for (const answer of [done.order, done.demo]) {
        assert.equal(
          member(answer.summary, 'unread'),
          undefined,
          JSON.stringify(answer.summary),
        );
        assert.ok(
          String(member(answer.summary, 'class_name')).startsWith(
            'ZCL_TMP_RSC_',
          ),
        );
        assert.equal(member(answer.summary, 'deleted'), true);
      }
      const large = screenOf(done.data, ORDER, '4001');
      const fields = member(large, 'fields');
      assert.ok(Array.isArray(fields), JSON.stringify(large).slice(0, 500));
      assert.equal(fields.length, 33);
      const demo = screenOf(done.data, DEMO, DEMO_SCREEN);
      assert.deepEqual(member(demo, 'header'), {
        language: 'E',
        descript: 'Demo of Input and Output Fields on Dynpros',
        type: 'N',
        nextscreen: '0100',
        lines: '021',
        columns: '083',
      });
      assert.deepEqual(member(demo, 'flow_logic'), [
        'PROCESS BEFORE OUTPUT.',
        '  MODULE INIT_SCREEN_100.',
        '',
        'PROCESS AFTER INPUT.',
        ' MODULE USER_COMMAND_0100.',
      ]);
      const demoFields = member(demo, 'fields');
      assert.ok(Array.isArray(demoFields));
      assert.deepEqual(
        demoFields.map(
          (field) => member(field, 'name') ?? member(field, 'type'),
        ),
        [
          'INPUT',
          'OUTPUT',
          'BOX1',
          'BOX2',
          'BOX3',
          'OKCODE',
          'RADIO1',
          'RADIO2',
          'RADIO3',
        ],
      );
    });
  }

  if (binary === 'compact') {
    it(`compact, route ${route}: the same screens as core`, async () => {
      const done = await run();
      if (done === undefined) return;
      const core = answers.get(`core ${route}`);
      assert.ok(core !== undefined, `core answered nothing on route ${route}`);
      assert.deepEqual(masked(done.data), masked(core));
    });
  }
}

/** The screen the write cases write: one text field, the flow logic given. */
function testScreen(
  program: string,
  flow: readonly string[],
): Record<string, unknown> {
  return {
    program,
    screen: '0100',
    header: {
      language: 'E',
      descript: 'MCP screens live test',
      type: 'N',
      nextscreen: '0100',
      lines: '010',
      columns: '040',
    },
    containers: [{ type: 'SCREEN', name: 'SCREEN' }],
    fields: [WRITTEN_FIELD],
    flow_logic: flow,
  };
}

const WRITTEN_FIELD = {
  cont_type: 'SCREEN',
  cont_name: 'SCREEN',
  type: 'TEXT',
  name: 'TXT_HELLO',
  text: 'Hello',
  line: '002',
  column: '002',
  length: '005',
  vislength: '005',
  height: '001',
  format: 'CHAR',
};
const FIRST_FLOW = ['PROCESS BEFORE OUTPUT.', 'PROCESS AFTER INPUT.'];
const CHANGED_FLOW = [
  'PROCESS BEFORE OUTPUT.',
  '* changed by the live test',
  'PROCESS AFTER INPUT.',
];

/** The header, the written field (each component written) and the flow logic of a screen read back. */
function assertAsWritten(screen: unknown, flow: readonly string[]): void {
  assert.deepEqual(member(screen, 'header'), testScreen('', flow).header);
  const fields = member(screen, 'fields');
  assert.ok(Array.isArray(fields), JSON.stringify(screen));
  const field = fields.find((each) => member(each, 'name') === 'TXT_HELLO');
  assert.ok(field !== undefined, JSON.stringify(fields));
  for (const [name, value] of Object.entries(WRITTEN_FIELD)) {
    assert.equal(member(field, name), value, `TXT_HELLO ${name}`);
  }
  assert.deepEqual(member(screen, 'flow_logic'), flow);
}

/** The test program in TADIR and its screens in D020S, read on a core server with the data tools. */
async function programRows(
  started: ScriptServer,
  program: string,
): Promise<string[]> {
  const tadir = await sqlRows(
    started,
    `SELECT object, obj_name, devclass FROM tadir WHERE obj_name = '${program}'`,
  );
  const screens = await sqlRows(
    started,
    `SELECT prog, dnum FROM d020s WHERE prog = '${program}'`,
  );
  return [
    ...tadir.map(
      (row) =>
        `TADIR ${col(row, 'OBJECT')} ${col(row, 'OBJ_NAME')} ${col(row, 'DEVCLASS')}`,
    ),
    ...screens.map((row) => `D020S ${col(row, 'PROG')} ${col(row, 'DNUM')}`),
  ];
}

/** `tool` on a core server, its answer or the step fails. */
async function step(
  started: ScriptServer,
  tool: string,
  args: Record<string, unknown>,
): Promise<string> {
  const answer = await call(started, tool, args);
  if (answer.isError) throw new Error(`${tool}: ${answer.text.slice(0, 2000)}`);
  return answer.text;
}

function writeCases(binary: Binary): void {
  const program = PROGRAMS[binary];
  const server = serverFor(binary, READ_FLAGS['sql+temporary-class']);
  /** A core server with the data tools, for the program's create, delete and TADIR reads. */
  let helper: ScriptServer | undefined;
  before(async () => {
    if (!scriptRunsSupported()) return;
    helper = await startScriptServer('core', ROUTE_FLAGS.sql);
    const listed = await programRows(helper, program);
    console.log(
      `[screens] ${program} before the write: ${listed.join(', ') || '(none)'}`,
    );
    assert.deepEqual(
      listed,
      [],
      `${program} is there before the test: remove it first`,
    );
  });
  after(async () => {
    const ending = helper;
    helper = undefined;
    if (ending === undefined) return;
    try {
      // The program goes, whatever the cases did.
      if ((await programRows(ending, program)).length > 0) {
        await step(ending, 'DeleteProgram', { program_name: program });
      }
      const listed = await programRows(ending, program);
      console.log(
        `[screens] ${program} after the write: ${listed.join(', ') || '(none)'}`,
      );
      assert.deepEqual(listed, []);
    } finally {
      await closeScriptServer(ending);
    }
  });

  const run = once(async () => {
    const started = server();
    if (started === undefined || helper === undefined) return undefined;
    await step(helper, 'CreateProgram', {
      program_name: program,
      package_name: '$TMP',
      description: 'MCP screens live test',
    });
    const created = await ran(started, `write ${program} 0100 (new)`, {
      action: 'write',
      screen: testScreen(program, FIRST_FLOW),
    });
    const changed = await ran(
      started,
      `write ${program} 0100 (flow logic changed)`,
      {
        action: 'write',
        screen: testScreen(program, CHANGED_FLOW),
      },
    );
    const read = await ran(started, `read ${program}`, {
      action: 'read',
      programs: [program],
    });
    await step(helper, 'DeleteProgram', { program_name: program });
    const gone = await programRows(helper, program);
    return { created, changed, read, gone };
  });

  it(`${binary}: a new screen is written, generated and read back as written; the class deleted`, async () => {
    const done = await run();
    if (done === undefined) return;
    const summary = done.created.summary;
    assert.deepEqual(member(summary, 'written'), {
      program,
      screen: '0100',
      created: true,
    });
    assert.equal(member(summary, 'generated'), true);
    assert.ok(String(member(summary, 'class_name')).startsWith('ZCL_TMP_WSC_'));
    assert.equal(member(summary, 'deleted'), true);
    assertAsWritten(screenOf(done.created.data, program, '0100'), FIRST_FLOW);
  });

  it(`${binary}: the changed flow logic replaces the screen (created false) and is read back`, async () => {
    const done = await run();
    if (done === undefined) return;
    assert.deepEqual(member(done.changed.summary, 'written'), {
      program,
      screen: '0100',
      created: false,
    });
    assertAsWritten(screenOf(done.changed.data, program, '0100'), CHANGED_FLOW);
  });

  it(`${binary}: read finds the written screen with its title and field text`, async () => {
    const done = await run();
    if (done === undefined) return;
    const screen = screenOf(done.read.data, program, '0100');
    assert.deepEqual(member(screen, 'titles'), { E: 'MCP screens live test' });
    assert.deepEqual(member(screen, 'field_texts'), {
      TXT_HELLO: { E: 'Hello' },
    });
    assertAsWritten(screen, CHANGED_FLOW);
  });

  it(`${binary}: the deleted program leaves nothing in TADIR or D020S`, async () => {
    const done = await run();
    if (done === undefined) return;
    assert.deepEqual(done.gone, []);
  });
}

/** The test programs in TADIR, logged before the suite's first run and after its last. */
function testProgramsLogged(): void {
  const log = async (when: string): Promise<void> => {
    const started = await startScriptServer('core', ROUTE_FLAGS.sql);
    try {
      const rows = await sqlRows(
        started,
        "SELECT obj_name, devclass FROM tadir WHERE obj_name LIKE 'ZMCP_TMP_%'",
      );
      console.log(
        `[screens] ZMCP_TMP_% in TADIR ${when}: ${rows.map((row) => `${col(row, 'OBJ_NAME')} (${col(row, 'DEVCLASS')})`).join(', ') || '(none)'}`,
      );
    } finally {
      await closeScriptServer(started);
    }
  };
  before(async () => {
    if (scriptRunsSupported()) await log('before the first run');
  });
  after(async () => {
    if (scriptRunsSupported()) await log('after the last run');
  });
}

liveSuite(
  ['onprem'],
  'screens: read and write the screens of a program',
  () => {
    temporaryClassesUnchanged(SCRIPT);
    testProgramsLogged();
    describe('core, read, route sql+temporary-class', () =>
      readCases('core', 'sql+temporary-class', expectedOn));
    describe('compact, read, route sql+temporary-class', () =>
      readCases('compact', 'sql+temporary-class', readFacts));
    describe('core, read, route sql', () =>
      readCases('core', 'sql', readFacts));
    describe('compact, read, route sql', () =>
      readCases('compact', 'sql', readFacts));
    describe('core, read, route temporary-class', () =>
      readCases('core', 'temporary-class', readFacts));
    describe('compact, read, route temporary-class', () =>
      readCases('compact', 'temporary-class', readFacts));
    describe('core, write on the test program', () => writeCases('core'));
    describe('compact, write on the test program', () => writeCases('compact'));
  },
);
