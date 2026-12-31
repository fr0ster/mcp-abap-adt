/**
 * The route-order check (the library README, "Accepting a script", rule 1
 * last sentence and rule 2): every shipped script that declares more than
 * one `@route` is run, core and compact, in real QuickJS against a fake
 * that serves every route — the data tools, an RFC destination whose allow
 * list holds every module its `@rfc` names, temporary objects allowed —
 * and answers every call successfully with plausible data. Each call is
 * classified by the route it belongs to: an ADT tool, the SQL read,
 * RFC_READ_TABLE, another function module over RFC, the temporary class's
 * tools. Per case of the request (each key the input names), the calls
 * must follow the order ADT → SQL read → RFC_READ_TABLE → a function
 * module → a temporary class, never going back to an earlier route after a
 * later one; and no call of a later route reads, for that case, the table
 * or the module an earlier route already answered with data.
 *
 * Each case also runs with the table reads closed in turn — the SQL read
 * not served; neither it nor RFC_READ_TABLE — where a script must take a
 * later route for what the tables would have given: the same order holds
 * there. With every route open the run must answer; with one closed it may
 * refuse, and its calls are checked all the same.
 *
 * The check is not written with the scripts: it reads only the header
 * (`@rfc`, the number of `@route`) and the calls. Where the generic fake
 * cannot make a script run, the case is a named skip with its reason. Not
 * seen by it: a route skipped (an earlier route open and never tried).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import type { LibraryScript } from '../catalog';
import type { LibraryRoute } from '../header';
import { shippedLibrary } from '../index';
import { FixtureServer } from './fixtures/analysisCorpus';
import { type FakeRfc, runScript, TEMPORARY_ALLOWED } from './quickjsRun';
import {
  answeredProblems,
  type Classified,
  classifyCall,
  classifyRfc,
  declaredOrderProblems,
  orderProblems,
  type Route,
  readTableAnswer,
  skipProblems,
  sqlAnswer,
} from './routeOrderCheck';

/** One run of a script: its args, and the keys that name its cases. */
interface RouteCase {
  /** What the run is, in words. */
  readonly title: string;
  readonly args: JsonObject;
  /** Each key one case of the request is named by, as it appears in the calls. */
  readonly keys: readonly string[];
  /** The run writes: the server's set serves writes (`mcp.writes`). */
  readonly writes?: boolean;
  /**
   * The declared routes that serve this case, by name, as the `when` of
   * each `@route` says; absent, every one.
   */
  readonly routes?: readonly string[];
}

/** The classic Adobe form the fake's repository search finds. */
const CLASSIC_FORM = 'ZCLASSIC_FORM';

/**
 * The runs per script, one representative call per action or case, the
 * arguments taken from the script's unit tests (workaroundScripts.test.ts).
 */
const CASES: Readonly<Record<string, readonly RouteCase[]>> = {
  // Its writes read themselves back through ADT after a later route, which
  // this order check has no words for: adobeForm.test.ts pins their calls.
  'adobe-form': [
    {
      title: 'read',
      args: { action: 'read', name: CLASSIC_FORM },
      keys: [CLASSIC_FORM],
      routes: ['adt', 'rfc-read'],
    },
    {
      title: 'read of the inactive version',
      args: { action: 'read', name: CLASSIC_FORM, version: 'inactive' },
      keys: [CLASSIC_FORM],
      routes: ['adt', 'sql'],
    },
    {
      title: 'update',
      args: {
        action: 'update',
        name: CLASSIC_FORM,
        layouts: [{ language: 'E', layout: '<xdp/>' }],
      },
      keys: [CLASSIC_FORM],
      routes: ['adt', 'temporary-class'],
    },
  ],
  'background-jobs': [
    {
      title: 'list',
      args: { action: 'list', name: 'Z_JOB' },
      keys: ['Z_JOB'],
      routes: ['sql', 'rfc-table', 'rfc'],
    },
    {
      title: 'log',
      args: { action: 'log', jobs: [{ name: 'Z_JOB', count: '12345678' }] },
      keys: ['Z_JOB'],
      routes: ['sql', 'rfc-table', 'rfc'],
    },
    {
      title: 'status',
      args: { action: 'status', jobs: [{ name: 'Z_JOB', count: '12345678' }] },
      keys: ['Z_JOB'],
      routes: ['sql', 'rfc-table', 'rfc-read'],
    },
    {
      title: 'read',
      args: { action: 'read', name: 'Z_JOB', count: '12345678' },
      keys: ['Z_JOB'],
      routes: ['rfc-read'],
    },
    {
      title: 'spool',
      args: { action: 'spool', name: 'Z_JOB', count: '12345678', step: 1 },
      keys: ['Z_JOB'],
      routes: ['rfc-read'],
    },
    {
      title: 'delete',
      args: { action: 'delete', name: 'Z_JOB', count: '12345678' },
      keys: ['Z_JOB'],
      routes: ['rfc-write'],
      writes: true,
    },
  ],
  'read-application-logs': [
    { title: 'one log', args: { lognumbers: ['42'] }, keys: ['42'] },
  ],
  'read-class-enhancement': [
    {
      title: 'an enhancement',
      args: { enhancement: 'ZENH_X' },
      keys: ['ZENH_X'],
      routes: ['adt', 'rfc', 'temporary-class'],
    },
    { title: 'a class', args: { class: 'ZCL_X' }, keys: ['ZCL_X'] },
  ],
  'read-documentation': [
    {
      title: 'a data element',
      args: { language: 'E', documents: [{ id: 'DE', object: 'ZDTEL' }] },
      keys: ['ZDTEL'],
    },
  ],
  'read-enhancements': [
    {
      title: 'every kind',
      args: {
        badis: ['ZBADI'],
        classic: ['ZCLASSIC'],
        functions: ['EXIT_SAPMV45A_001'],
      },
      keys: ['ZBADI', 'ZCLASSIC', 'EXIT_SAPMV45A_001'],
    },
  ],
  'read-atc-setup': [
    // It names no object: every call is the one case's.
    { title: 'the setup', args: {}, keys: [''] },
  ],
  'read-field-catalog': [
    { title: 'a table', args: { objects: ['T1'] }, keys: ['T1'] },
  ],
  'read-sapscript-texts': [
    {
      title: 'a whole key',
      args: {
        texts: [{ object: 'TEXT', name: 'ZTEXT', id: 'ST', language: 'E' }],
      },
      keys: ['ZTEXT'],
    },
    {
      title: 'a pattern',
      args: { texts: [{ object: 'TEXT', name: 'ZPAT*', id: 'ST' }] },
      keys: ['ZPAT'],
      // `rfc` alone serves texts named by their whole key.
      routes: [
        'sql+rfc',
        'rfc-table+rfc',
        'sql+temporary-class',
        'rfc-table+temporary-class',
        'temporary-class',
      ],
    },
  ],
  'read-transport-keys': [
    { title: 'a request', args: { requests: ['K900001'] }, keys: ['K900001'] },
  ],
  'read-version-history': [
    {
      title: 'a program include',
      args: { name: 'ZPROG', type: 'REPS', version: 2 },
      keys: ['ZPROG'],
    },
    {
      title: 'a data element directory',
      args: { name: 'ZDE_X', type: 'DTEL' },
      keys: ['ZDE_X'],
      routes: ['sql', 'temporary-class'],
    },
  ],
  screens: [
    {
      title: 'read',
      args: { action: 'read', programs: ['ZPROG'] },
      keys: ['ZPROG'],
      routes: ['sql', 'temporary-class'],
    },
  ],
};

/**
 * Runs the generic fake cannot carry, by `<script>: <title>`, each with
 * why; every other run is checked. A skip is reported as one (`it.skip`),
 * never passed silently.
 */
const SKIPS: Readonly<Record<string, string>> = {};

/** The JSON of an MCP answer's text. */
const ok = (data: JsonObject): McpResult => ({
  content: [{ type: 'text', text: JSON.stringify(data) }],
});

/** A field of a call's args, as text. */
function field(args: JsonValue, name: string): string | undefined {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    return undefined;
  }
  const value = args[name];
  return typeof value === 'string' ? value : undefined;
}

/** Whether a call reads a class's where-used list (GetWhereUsed; compact HandlerSearch where_used) of a CLAS/OC object. */
function whereUsedOfClass(name: string, args: JsonValue): boolean {
  const asked =
    name === 'GetWhereUsed' ||
    (name === 'HandlerSearch' && field(args, 'action') === 'where_used');
  if (!asked || args === null || typeof args !== 'object') return false;
  if (Array.isArray(args)) return false;
  const objects = args.objects;
  if (!Array.isArray(objects)) return false;
  return objects.some((object) => field(object, 'object_type') === 'CLAS/OC');
}

/** Whether a call searches the repository for an Adobe form (SearchObject; compact HandlerSearch search_object). */
function searchesForm(name: string, args: JsonValue): boolean {
  const searches =
    name === 'SearchObject' ||
    (name === 'HandlerSearch' && field(args, 'action') === 'search_object');
  return searches && field(args, 'object_type') === 'SFPF/5F';
}

/** What the temporary class of adobe-form writes: the layout SAP holds is the one given. */
const FORM_CLASS_OUTPUT = 'AFL:SAME E\nAFL:END';

/** The rows of a table parameter, or none. */
function rowsOf(value: JsonValue | undefined): JsonObject[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (each): each is JsonObject =>
      each !== null && typeof each === 'object' && !Array.isArray(each),
  );
}

/** A successful BAPI RETURN. */
const DONE: JsonObject = { TYPE: 'S', ID: 'XM', NUMBER: '000', MESSAGE: '' };

/**
 * A plausible answer of each function module the routed scripts declare,
 * by its parameters: the text, log, source, catalog or job the call asks
 * for. A module not listed answers no outputs.
 */
const RFC_ANSWERS: Readonly<
  Record<string, (parameters: JsonObject) => JsonObject>
> = {
  RFC_READ_TABLE: readTableAnswer,
  RFC_READ_TEXT: (parameters) => ({
    TEXT_LINES: rowsOf(parameters.TEXT_LINES).map((text) => ({
      ...text,
      COUNTER: '000001',
      TDFORMAT: '*',
      TDLINE: 'a line of the text',
    })),
    MESSAGES: [],
  }),
  BAPI_APPLICATIONLOG_GETDETAIL: (parameters) => ({
    LOGDATA: rowsOf(parameters.LOGKEYS).map((log) => ({
      LOGNUMBER: log.LOGNUMBER ?? '',
      MSGNUMBER: '000001',
      TYPE: 'I',
      ID: 'ZZ',
      NUMBER: '001',
      MESSAGE: 'a message of the log',
    })),
    RETURN: { TYPE: '' },
  }),
  RPY_PROGRAM_READ: () => ({
    SOURCE_EXTENDED: [{ LINE: '* a line of the include' }],
  }),
  SVRS_GET_VERSION_REPS_40: () => ({
    REPOS_TAB: [{ LINE: '* a line of the version' }],
  }),
  DDIF_FIELDINFO_GET: (parameters) => ({
    DFIES_TAB: [
      {
        TABNAME: parameters.TABNAME ?? '',
        FIELDNAME: 'K',
        LFIELDNAME: 'K',
        POSITION: '0001',
        OFFSET: '000000',
        INTTYPE: 'C',
        INTLEN: '000008',
        LENG: '000004',
        DATATYPE: 'CHAR',
        KEYFLAG: 'X',
        ROLLNAME: 'DE_K',
        FIELDTEXT: 'Key',
      },
    ],
    FIXED_VALUES: [],
  }),
  BAPI_XBP_JOB_JOBLOG_READ: () => ({
    RETURN: DONE,
    JOB_PROTOCOL_NEW: [
      {
        ENTERDATE: '20261201',
        ENTERTIME: '120000',
        MSGID: '00',
        MSGNO: '516',
        MSGTYPE: 'S',
        TEXT: 'Job started',
      },
    ],
  }),
  BAPI_XBP_JOB_READ: (parameters) => ({
    RETURN: DONE,
    JOBHEAD: {
      JOBNAME: parameters.JOBNAME ?? '',
      JOBCOUNT: parameters.JOBCOUNT ?? '',
      STATUS: 'F',
    },
    STEPS: [{ PROGRAM: 'ZPROG', VARIANT: '' }],
  }),
  BAPI_XBP_JOB_STATUS_GET: () => ({ RETURN: DONE, STATUS: 'F' }),
  BAPI_XBP_JOB_SPOOLLIST_READ_20: () => ({
    RETURN: DONE,
    SPOOL_LIST_PLAIN: [{ LINE: 'a line of the spool list' }],
  }),
  BAPI_XBP_JOB_SELECT: (parameters) => ({
    RETURN: DONE,
    JOB_HEAD: [
      {
        JOBNAME: field(parameters.JOB_SELECT_PARAM ?? null, 'JOBNAME') ?? '',
        JOBCOUNT: '12345678',
        STATUS: 'F',
      },
    ],
  }),
  BAPI_XBP_JOB_DELETE: () => ({ RETURN: DONE }),
  BAPI_XMI_LOGON: () => ({ RETURN: DONE }),
  BAPI_XMI_LOGOFF: () => ({ RETURN: DONE }),
  SVRS_GET_VERSION_SFPI_40: () => ({
    RDATA_TAB: [
      {
        LENGTH: 4,
        INTERFACE: { $base64: Buffer.from('<i/>').toString('base64') },
      },
    ],
  }),
  SVRS_GET_VERSION_SFPF_40: () => {
    const form = '<asx:abap><INTERFACE>ZIF</INTERFACE><LAYOUTT/></asx:abap>';
    return {
      RDATA_TAB: [
        {
          LENGTH: form.length,
          FORM: { $base64: Buffer.from(form).toString('base64') },
        },
      ],
    };
  },
};

/** The SQL read tool of each set. */
const SQL_TOOL = { core: 'GetSqlQuery', compact: 'HandlerGetData' } as const;

/**
 * A server that serves every tool a script calls: the SQL read, where it is
 * served, answers by its statement (`sqlAnswer`), the class tools succeed, the resource tools
 * are the fixture's store, and every other tool answers a successful read.
 * It records each call answered, by its route, in `sent`.
 */
class RouteServer extends FixtureServer {
  constructor(
    private readonly set: 'core' | 'compact',
    private readonly sqlServed: boolean,
    private readonly sent: Classified[],
  ) {
    super();
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const [result, data] = await this.reply(name, args);
    this.sent.push(classifyCall(name, args, data));
    return result;
  }

  /** The answer of one call, and the data it carries. */
  private async reply(
    name: string,
    args: JsonValue,
  ): Promise<[McpResult, JsonValue]> {
    if (
      name === 'WriteResource' ||
      name === 'ReadResource' ||
      name === 'HandlerResource'
    ) {
      return [await super.answer(name, args), null];
    }
    if (name === SQL_TOOL[this.set] && !this.sqlServed) {
      // As the server answers a tool its run does not serve.
      return [
        {
          content: [
            { type: 'text', text: `MCP error -32602: Tool ${name} not found` },
          ],
          isError: true,
        },
        null,
      ];
    }
    if (name === SQL_TOOL[this.set]) {
      const rows = sqlAnswer(field(args, 'sql_query') ?? '');
      const data = { rows, total_rows: rows.length };
      return [ok(data), data];
    }
    if (searchesForm(name, args)) {
      const data = {
        items: [
          {
            object_name: CLASSIC_FORM,
            object_type: 'SFPF/5F',
            package: '$TMP',
            uri: `/sap/bc/adt/vit/wb/object_type/sfpf5f/object_name/${CLASSIC_FORM}`,
          },
        ],
      };
      return [ok(data), data];
    }
    if (whereUsedOfClass(name, args)) {
      // A class's where-used list, read: it names no user.
      const data = {
        queries: [
          { items: [], totals: { references_sap: 0, references_returned: 0 } },
        ],
      };
      return [ok(data), data];
    }
    if (
      name === 'HandlerWrite' &&
      (field(args, 'action') === 'lock' || field(args, 'action') === 'unlock')
    ) {
      const data =
        field(args, 'action') === 'lock'
          ? { success: true, lock_handle: 'LOCK-1' }
          : { success: true };
      return [ok(data), data];
    }
    if (name === 'RuntimeRunClass' || name === 'HandlerRun') {
      const className =
        field(args, 'class_name') ?? field(args, 'object_name') ?? '';
      const data = {
        success: true,
        class_name: className,
        output: className.includes('AFL_') ? FORM_CLASS_OUTPUT : '',
      };
      return [ok(data), data];
    }
    const data = { success: true };
    return [ok(data), data];
  }
}

/** What a run did: its calls by route, in the order answered, and the words of a failed run. */
interface RouteRun {
  readonly sent: readonly Classified[];
  readonly failed: string | undefined;
  /** The `routes` it answered. */
  readonly answered: readonly string[];
}

/**
 * Which routes a run serves. Every route open is the check the README
 * names; the table reads closed in turn show the order where a script must
 * take a later route for what the tables would have given.
 */
interface Opened {
  readonly title: string;
  /** The SQL read is served (`--enable-data-tools`). */
  readonly sql: boolean;
  /** RFC_READ_TABLE is on the RFC destination's allow list. */
  readonly readTable: boolean;
}

const OPENED: readonly Opened[] = [
  { title: 'every route open', sql: true, readTable: true },
  { title: 'the SQL read not served', sql: false, readTable: true },
  {
    title: 'no table read (no SQL read, RFC_READ_TABLE not allowed)',
    sql: false,
    readTable: false,
  },
];

/** The `routes` of a run's answer: at the top, or in its summary. */
function routesIn(answer: JsonValue | undefined): string[] {
  if (answer === null || typeof answer !== 'object' || Array.isArray(answer)) {
    return [];
  }
  const routes = answer.routes;
  if (Array.isArray(routes)) {
    return routes.filter((each): each is string => typeof each === 'string');
  }
  return routesIn(answer.summary);
}

/**
 * Runs `code` (a script of `script`'s header) with `routeCase`'s args and
 * the routes `opened` serves; the RFC destination allows every other
 * module the script's `@rfc` names, and temporary objects are allowed.
 */
async function routeRun(
  script: LibraryScript,
  code: string,
  routeCase: RouteCase,
  opened: Opened = OPENED[0] ?? { title: '', sql: true, readTable: true },
): Promise<RouteRun> {
  const sent: Classified[] = [];
  const server = new RouteServer(script.set, opened.sql, sent);
  const rfc: FakeRfc = {
    modules: [...script.header.rfc, ...script.header.rfcWhenAllowed].filter(
      (module) => opened.readTable || module !== 'RFC_READ_TABLE',
    ),
    calls: [],
    answer: (module, parameters) => {
      const answered = { outputs: RFC_ANSWERS[module]?.(parameters) ?? {} };
      sent.push(classifyRfc(module, parameters, answered));
      return answered;
    },
  };
  let failed: string | undefined;
  let answer: JsonValue | undefined;
  try {
    answer = await runScript(code, routeCase.args, server, undefined, {
      temporary: TEMPORARY_ALLOWED,
      rfc,
      writes: routeCase.writes ?? false,
    });
  } catch (error) {
    failed = error instanceof Error ? error.message : String(error);
  }
  return { sent, failed, answered: routesIn(answer) };
}

/** A run's calls in words, one per line: what a failed check shows. */
const callsOf = (run: RouteRun): string =>
  run.sent
    .filter((each) => each.route !== 'neutral')
    .map(
      (each) =>
        `  ${each.route}: ${each.what}${each.withData ? ' (answered with data)' : ''}`,
    )
    .join('\n');

/** Every shipped script that declares more than one route. */
const ROUTED: readonly LibraryScript[] = shippedLibrary().scripts.filter(
  (each) =>
    each.header.routes.filter((route) => route.needs.length > 0).length > 1,
);

describe('every script with several @route has its runs listed here', () => {
  it('no routed script is left out', () => {
    for (const name of new Set(ROUTED.map((each) => each.name))) {
      assert.ok(
        CASES[name] !== undefined,
        `${name} declares several routes and has no runs listed`,
      );
    }
  });
});

/** The declared routes serving `routeCase`: those it names, else every one; a name no `@route` has is an error of the list. */
function routesOf(script: LibraryScript, routeCase: RouteCase): LibraryRoute[] {
  const names = routeCase.routes;
  if (names === undefined) return [...script.header.routes];
  return names.map((name) => {
    const route = script.header.routes.find((each) => each.name === name);
    assert.ok(route !== undefined, `${script.name} declares no @route ${name}`);
    return route;
  });
}

/**
 * Whether a route's means is open in a run of `opened`: the SQL read where
 * served; RFC_READ_TABLE only where the SQL read is not (README, rule 2);
 * the server's tools, the modules on the allow list and the temporary
 * class always.
 */
function openIn(opened: Opened): (route: Route) => boolean {
  return (route) =>
    route === 'sql'
      ? opened.sql
      : route === 'rfc-table'
        ? opened.readTable && !opened.sql
        : true;
}

/** A known red: the rework that fixes it, and the exact problems it reports until then. */
interface KnownRed {
  readonly rework: string;
  readonly problems: readonly string[];
}

/**
 * The reds known and left to their rework, by `<set>/<script>: <case>`
 * (`declared order` for the static check): each runs as a node:test `todo`,
 * reporting its problems without failing the suite, and a guard beside it
 * fails the suite when its problems are no longer exactly these — fixed
 * (remove the todo) or changed. None is left: read-class-enhancement asks
 * the where-used list (ADT) before the SQL read (2026-12-29, the owner's
 * route order).
 */
const KNOWN_REDS: Readonly<Record<string, KnownRed>> = {};

function knownRed(set: 'core' | 'compact', key: string): KnownRed | undefined {
  return KNOWN_REDS[`${set}/${key}`];
}

/**
 * One check: an `it` that asserts no problem, or, for a known red, a
 * `todo` that runs and reports them and a guard that fails the suite when
 * they are no longer exactly the known ones.
 */
function check(
  title: string,
  red: KnownRed | undefined,
  problemsOf: () => Promise<{ problems: string[]; calls: string }>,
): void {
  if (red === undefined) {
    it(title, async () => {
      const { problems, calls } = await problemsOf();
      assert.deepEqual(problems, [], `the calls:\n${calls}`);
    });
    return;
  }
  // One run for both: the todo and its guard read the same problems.
  let ran: Promise<{ problems: string[]; calls: string }> | undefined;
  const once = () => {
    ran ??= problemsOf();
    return ran;
  };
  it(title, { todo: `${red.rework}: ${red.problems.join('; ')}` }, async () => {
    const { problems, calls } = await once();
    assert.deepEqual(problems, [], `the calls:\n${calls}`);
  });
  it(`${title}: the known red of ${red.rework} still reports exactly its problems`, async () => {
    const { problems, calls } = await once();
    assert.notDeepEqual(
      problems,
      [],
      `it passes now: remove the todo (${red.rework})`,
    );
    assert.deepEqual(
      problems,
      [...red.problems],
      `the known red changed: update or remove the todo (${red.rework})\nthe calls:\n${calls}`,
    );
  });
}

describe("every routed script declares its @route list in the README's order", () => {
  for (const script of ROUTED) {
    check(
      `${script.group}/${script.set}/${script.name}.js`,
      knownRed(script.set, `${script.name}: declared order`),
      async () => ({
        problems: declaredOrderProblems(script.header.routes),
        calls: script.header.routes.map((each) => `  ${each.name}`).join('\n'),
      }),
    );
  }
  it('the check fails a list declared out of order: read-field-catalog reversed', () => {
    const script = ROUTED.find((each) => each.name === 'read-field-catalog');
    assert.ok(script !== undefined);
    assert.deepEqual(declaredOrderProblems(script.header.routes), []);
    assert.deepEqual(
      declaredOrderProblems([...script.header.routes].reverse()),
      [
        '@route adt+rfc (rfc) is declared after @route adt+temporary-class (temporary-class)',
        '@route adt+sql (sql) is declared after @route adt+temporary-class (temporary-class)',
      ],
    );
  });
});

for (const script of ROUTED) {
  describe(`${script.group}/${script.set}/${script.name}.js: calls follow its @route order`, () => {
    for (const routeCase of CASES[script.name] ?? []) {
      for (const opened of OPENED) {
        const title = `${routeCase.title}, ${opened.title}`;
        const skipped = SKIPS[`${script.name}: ${title}`];
        if (skipped !== undefined) {
          it.skip(`${title} — skipped: ${skipped}`, () => undefined);
          continue;
        }
        check(
          title,
          knownRed(script.set, `${script.name}: ${title}`),
          async () => {
            const run = await routeRun(script, script.code, routeCase, opened);
            // With every route open the script answers; with a route closed
            // it may refuse, naming what it could not read: its calls are
            // checked either way.
            if (opened === OPENED[0]) {
              assert.equal(
                run.failed,
                undefined,
                `the run failed:\n${callsOf(run)}`,
              );
            }
            return {
              problems: [
                ...orderProblems(run.sent, routeCase.keys),
                ...skipProblems(
                  run.sent,
                  routeCase.keys,
                  routesOf(script, routeCase),
                  openIn(opened),
                ),
                // A closed route may leave nothing read: then none is named.
                ...(run.failed !== undefined ||
                (opened !== OPENED[0] && run.answered.length === 0)
                  ? []
                  : answeredProblems(
                      run.answered,
                      run.sent,
                      routeCase.keys,
                      script.header.routes,
                    )),
              ],
              calls: callsOf(run),
            };
          },
        );
      }
    }
  });
}

/**
 * The check is load-bearing: background-jobs with its order broken in
 * memory — every function module it calls followed by an SQL read of the
 * job's row of TBTCO — goes back from a function module to the SQL read,
 * and the check says so; the shipped code passes it above.
 */
const BREAK = [
  '',
  'async function routeOrderBreak(module, parameters) {',
  '  const outputs = await mcp.rfcCall(module, parameters);',
  `  const [tool, input] = TOOLS.sql("SELECT jobname FROM tbtco WHERE jobname = 'Z_JOB'", 1);`,
  '  await mcp.call(tool, input, { session: 0 });',
  '  return outputs;',
  '}',
  '',
].join('\n');

describe('the check fails a script whose order is broken', () => {
  for (const script of ROUTED.filter(
    (each) => each.name === 'background-jobs',
  )) {
    it(`${script.set}: background-jobs reading TBTCO after a function module`, async () => {
      const broken = `${script.code.split('mcp.rfcCall(').join('routeOrderBreak(')}${BREAK}`;
      const routeCase = CASES['background-jobs']?.find(
        (each) => each.title === 'log',
      );
      assert.ok(routeCase !== undefined);
      const run = await routeRun(script, broken, routeCase);
      assert.equal(run.failed, undefined, `the run failed:\n${callsOf(run)}`);
      assert.deepEqual(orderProblems(run.sent, routeCase.keys), [
        `Z_JOB: ${SQL_TOOL[script.set]} (sql) after BAPI_XBP_JOB_JOBLOG_READ (rfc): back to an earlier route`,
      ]);
    });
  }
});

/** Every tool call followed by RFC_READ_TABLE of the job's row of TBTCO: what the SQL read gave, read again. */
const AGAIN = [
  '',
  'async function routeOrderAgain(tool, input, options) {',
  '  const answer = await mcp.call(tool, input, options);',
  "  await mcp.rfcCall('RFC_READ_TABLE', { QUERY_TABLE: 'TBTCO', FIELDS: [{ FIELDNAME: 'JOBNAME' }], OPTIONS: [{ TEXT: \"JOBNAME = 'Z_JOB'\" }] });",
  '  return answer;',
  '}',
  '',
].join('\n');

describe('the check fails a script that reads again what an earlier route gave', () => {
  for (const script of ROUTED.filter(
    (each) => each.name === 'background-jobs',
  )) {
    it(`${script.set}: background-jobs reading TBTCO by RFC_READ_TABLE after the SQL read gave it`, async () => {
      const broken = `${script.code.split('mcp.call(').join('routeOrderAgain(')}${AGAIN}`;
      const routeCase = CASES['background-jobs']?.find(
        (each) => each.title === 'list',
      );
      assert.ok(routeCase !== undefined);
      const run = await routeRun(script, broken, routeCase);
      assert.equal(run.failed, undefined, `the run failed:\n${callsOf(run)}`);
      assert.deepEqual(orderProblems(run.sent, routeCase.keys), [
        `Z_JOB: RFC_READ_TABLE (rfc-table) reads TBTCO again, which ${SQL_TOOL[script.set]} (sql) answered`,
      ]);
    });
  }
});

/**
 * A skipped route is caught: background-jobs whose SQL read answers "not
 * served" inside the script, while the server serves it, takes
 * RFC_READ_TABLE and the function module and never the open SQL read.
 */
const SKIP = [
  '',
  'async function routeOrderSkip(tool, input, options) {',
  "  if (tool === TOOLS.sql('', 1)[0]) return { content: [{ type: 'text', text: 'MCP error -32602: Tool ' + tool + ' not found' }], isError: true };",
  '  return mcp.call(tool, input, options);',
  '}',
  '',
].join('\n');

describe('the check fails a script that skips an open route', () => {
  for (const script of ROUTED.filter(
    (each) => each.name === 'background-jobs',
  )) {
    it(`${script.set}: background-jobs never calling the SQL read the server serves`, async () => {
      const broken = `${script.code.split('mcp.call(').join('routeOrderSkip(')}${SKIP}`;
      const routeCase = CASES['background-jobs']?.find(
        (each) => each.title === 'log',
      );
      assert.ok(routeCase !== undefined);
      const run = await routeRun(script, broken, routeCase);
      assert.equal(run.failed, undefined, `the run failed:\n${callsOf(run)}`);
      assert.deepEqual(
        skipProblems(
          run.sent,
          routeCase.keys,
          routesOf(script, routeCase),
          openIn(OPENED[0] ?? { title: '', sql: true, readTable: true }),
        ),
        [
          'skipped sql for Z_JOB: it is open, its sql never called, and BAPI_XBP_JOB_JOBLOG_READ (rfc) was taken',
        ],
        callsOf(run),
      );
    });
  }
});
