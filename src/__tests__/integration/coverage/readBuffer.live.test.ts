/**
 * The partial-read buffer, live (docs/architecture/ARCHITECTURE.md "Transport Servers"): parts read
 * through `GetSourcePart`'s handler with a context holding one scope of a
 * fresh `InstanceReadBuffer` — the wiring a binary's server instance gives
 * its calls, and an embedder's session scope the same way
 * (`codeAnalyzerOf(context)`: buffered members on the call's own
 * HTTP connection). Every request the reads send is recorded on the suite's
 * connection (method, path, `If-None-Match` sent, status), and the counts are
 * read from that record.
 *
 * On premise, on objects the case creates in `$TMP`:
 * - a program with one include: the second read of the same parts sends
 *   every source read conditionally and SAP answers each `304`; the parts
 *   answer as the first time. The program's outline is read whole on every
 *   read (only a class's outline is kept, the goal's invariant);
 * - the include updated and activated: only the include answers `200`, and
 *   its part shows the change.
 *
 * On premise and in the cloud, on a class the case creates (in `$TMP` on
 * premise; in the configured package on the cloud, which has no `$TMP`),
 * with a local class defined in its local definitions include:
 * - the second read sends one class metadata request, answered `304`, and
 *   the definitions include conditionally, answered `304`; neither the
 *   outline nor `source/main` is read again; the parts answer as the first
 *   time;
 * - the class source updated and activated: the metadata answers `200`, then
 *   the outline and `source/main` are read, and the part shows the change.
 *
 * Off by default: `read_buffer.test_cases[name=conditional_reads]` runs only
 * with `enabled: true`, an owner switch, off until the owner turns it on: its
 * reads go through a buffered context of its own, outside `liveCall`, so no
 * ledger key stands for them. Everything created is recorded before its
 * create (`createOwn`) and deleted by `deleteRecorded`,
 * then read back absent, also when a case fails.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it, mock } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
} from '@mcp-abap-adt/interfaces-adt-connection';
import {
  TOOL_DEFINITION as GetSourcePart,
  handleGetSourcePart,
} from '../../../handlers/source/readonly/handleGetSourcePart';
import {
  TOOL_DEFINITION as GetObjectOutline,
  handleGetObjectOutline,
} from '../../../handlers/system/readonly/handleGetObjectOutline';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { InstanceReadBuffer } from '../../../lib/sourceParts/readBuffer';
import {
  getEnabledTestCase,
  resolvePackageName,
  resolveTransportRequest,
} from '../helpers/configHelpers';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  type LiveAnswer,
  liveAnswerOf,
  liveConnection,
  livePrepare,
  liveSuite,
  recordCreated,
} from '../helpers/live';
import { createTestLogger } from '../helpers/loggerHelpers';
import { skipRunningTest } from '../helpers/runningTest';
import { createHandlerContext } from '../helpers/testHelpers';

const logger = createTestLogger('readBuffer');

/** One request the reads sent, in dispatch order, and SAP's status once answered. */
interface Sent {
  readonly method: string;
  /** The path, lower-cased, without its query. */
  readonly path: string;
  /** The `If-None-Match` sent, or `undefined`. */
  readonly ifNoneMatch: string | undefined;
  /** SAP's status; `undefined` when the failure carried none. */
  status: number | undefined;
  /** Whether the request has settled. */
  settled: boolean;
}

/** A header value of `headers`, its name in any letter case. */
function headerOf(
  headers: Record<string, string> | undefined,
  name: string,
): string | undefined {
  if (headers === undefined) return undefined;
  const found = Object.entries(headers).find(
    ([key]) => key.toLowerCase() === name,
  );
  return found?.[1];
}

/** The status a thrown request failure carries, if any. */
function thrownStatus(thrown: unknown): number | undefined {
  if (typeof thrown !== 'object' || thrown === null) return undefined;
  const response = Reflect.get(thrown, 'response');
  const status =
    typeof response === 'object' && response !== null
      ? Reflect.get(response, 'status')
      : Reflect.get(thrown, 'status');
  return typeof status === 'number' ? status : undefined;
}

/**
 * Runs `work` with every `makeAdtRequest` of `connection` recorded at its
 * dispatch, in that order, its status filled when it settles; the record is
 * answered only once every request `work` started has settled. The
 * connection object stays the same one (the buffer reads only through the
 * call's own connection, the same object).
 */
async function recorded<T>(
  connection: IAbapConnection,
  work: () => Promise<T>,
): Promise<{ result: T; sent: Sent[] }> {
  const sent: Sent[] = [];
  const started: Promise<unknown>[] = [];
  const original = connection.makeAdtRequest.bind(connection);
  const spy = mock.method(
    connection,
    'makeAdtRequest',
    (options: IAbapRequestOptions) => {
      const entry: Sent = {
        method: options.method,
        path: decodeURIComponent(options.url.split('?')[0] ?? '').toLowerCase(),
        ifNoneMatch: headerOf(options.headers, 'if-none-match'),
        status: undefined,
        settled: false,
      };
      sent.push(entry);
      const answered = original(options).then(
        (response) => {
          entry.status = response.status;
          entry.settled = true;
          return response;
        },
        (thrown: unknown) => {
          entry.status = thrownStatus(thrown);
          entry.settled = true;
          throw thrown;
        },
      );
      started.push(answered.catch(() => undefined));
      return answered;
    },
  );
  try {
    return { result: await work(), sent };
  } finally {
    // Every request the work started has settled — whether the work answered
    // or rejected — before the record is read and the spy restored, so no
    // request overlaps what follows.
    for (let awaited = 0; awaited < started.length; awaited += 1) {
      await started[awaited];
    }
    spy.mock.restore();
  }
}

/** A request, one line for the log. */
function lineOf(request: Sent): string {
  const status = request.settled
    ? (request.status ?? 'thrown, no status')
    : 'unsettled';
  return `${request.method} ${request.path} If-None-Match=${request.ifNoneMatch ?? '-'} -> ${status}`;
}

/** What one request is expected to be: whole or conditional, and SAP's status. */
interface Expected {
  readonly method: string;
  readonly path: string;
  readonly conditional: boolean;
  /** SAP's status; `'2xx'` (any of 200–299) for a request read whole whose success status is SAP's choice. */
  readonly status: number | '2xx';
}

/** The request's line, without its status, for matching. */
const requestKey = (method: string, path: string, conditional: boolean) =>
  `${method} ${path} ${conditional ? 'conditional' : 'whole'}`;

/** `request` as an expectation, for comparing whole request lists. */
function asExpected(request: Sent): string {
  return `${requestKey(request.method, request.path, request.ifNoneMatch !== undefined)} ${String(request.status)}`;
}

/**
 * `expected` as a line: a `'2xx'` status takes the status of the request
 * sent to it when that is any of 200–299, so it matches; every other status
 * is compared exactly.
 */
function expectedLine(expected: Expected, sent: readonly Sent[]): string {
  const key = requestKey(expected.method, expected.path, expected.conditional);
  if (expected.status !== '2xx') return `${key} ${expected.status}`;
  const answered = sent.find(
    (request) =>
      requestKey(
        request.method,
        request.path,
        request.ifNoneMatch !== undefined,
      ) === key &&
      typeof request.status === 'number' &&
      request.status >= 200 &&
      request.status < 300,
  );
  return `${key} ${answered === undefined ? '2xx' : String(answered.status)}`;
}

/**
 * The read sent exactly the `expected` requests, each once, in any order:
 * nothing missing, nothing else.
 */
function sentExactly(
  sent: readonly Sent[],
  expected: readonly Expected[],
  step: string,
): void {
  assert.deepStrictEqual(
    sent.map(asExpected).sort(),
    expected.map((each) => expectedLine(each, sent)).sort(),
    `${step}: the requests sent\n${sent.map(lineOf).join('\n')}`,
  );
}

/** `path` was dispatched after `before` (dispatch order). */
function dispatchedAfter(
  sent: readonly Sent[],
  before: string,
  path: string,
  step: string,
): void {
  const first = sent.findIndex((each) => each.path === before);
  const later = sent.findIndex((each) => each.path === path);
  assert.ok(
    first >= 0 && later > first,
    `${step}: ${path} dispatched after ${before}\n${sent.map(lineOf).join('\n')}`,
  );
}

/** The answer, or the case fails naming the step and what was answered. */
function succeeded(step: string, answer: LiveAnswer): LiveAnswer {
  if (answer.isError) throw new Error(`${step}: ${answer.text}`);
  return answer;
}

/** A member of a JSON value, read by shape. */
function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** The context of one server instance's calls: the suite's connection and a buffer scope. */
function bufferedContext(scopeKey: string): HandlerContext {
  const base = createHandlerContext({ connection: liveConnection(), logger });
  return {
    ...base,
    readBuffer: new InstanceReadBuffer({ maxMegabytes: 64 }).scope(scopeKey),
  };
}

/** A target's short-form address: type and name, and the side when the element has one. */
interface ShortAddress {
  readonly type: string;
  readonly name: string;
  readonly side?: string;
}

/**
 * The short-form address (type, name, side; no include) of the parts view's
 * readable element named `name` (on `side`, when given) whose include path
 * holds `includePart`. A short form is resolved against the outline, so a
 * part read of it reads the outline in the same call (a `ref` needs none).
 */
async function addressOf(
  objectType: 'CLAS/OC' | 'PROG/P',
  objectName: string,
  name: string,
  includePart: string,
  side?: 'definition' | 'implementation',
): Promise<ShortAddress> {
  const answer = liveAnswerOf(
    await handleGetObjectOutline(
      createHandlerContext({ connection: liveConnection(), logger }),
      GetObjectOutline.inputSchema.parse({
        object_type: objectType,
        object_name: objectName,
        view: 'parts',
      }),
    ),
  );
  const view: unknown = JSON.parse(
    succeeded(`GetObjectOutline ${objectName}`, answer).text,
  );
  const found = list(member(view, 'elements')).find((element) => {
    const address = member(element, 'address');
    const include = String(member(address, 'include'));
    return (
      (side === undefined || member(address, 'side') === side) &&
      String(member(element, 'name')).toUpperCase() === name.toUpperCase() &&
      typeof member(element, 'ref') === 'string' &&
      include.toLowerCase().includes(includePart)
    );
  });
  const address = member(found, 'address');
  const type = member(address, 'type');
  const named = member(address, 'name');
  const sideOf = member(address, 'side');
  if (typeof type !== 'string' || typeof named !== 'string') {
    throw new Error(
      `the parts view of ${objectName} names no readable ${name} in ${includePart}: ${answer.text}`,
    );
  }
  return typeof sideOf === 'string'
    ? { type, name: named, side: sideOf }
    : { type, name: named };
}

/** One read of the `targets` of the object through `context`, its requests recorded. */
async function readParts(
  context: HandlerContext,
  objectType: 'CLAS/OC' | 'PROG/P',
  objectName: string,
  targets: readonly ShortAddress[],
  step: string,
): Promise<{ parts: unknown[]; sent: Sent[] }> {
  const { result, sent } = await recorded(context.connection, async () =>
    liveAnswerOf(
      await handleGetSourcePart(
        context,
        GetSourcePart.inputSchema.parse({
          object_type: objectType,
          object_name: objectName,
          targets: targets.map((address) => ({ address })),
        }),
      ),
    ),
  );
  console.log(
    `[read buffer] ${step}: ${sent.length} requests\n${sent.map((each) => `  ${lineOf(each)}`).join('\n')}`,
  );
  const parts = list(member(JSON.parse(succeeded(step, result).text), 'parts'));
  const refused = parts.filter((part) => member(part, 'kind') !== 'part');
  assert.deepStrictEqual(refused, [], `${step}: every part located`);
  assert.equal(parts.length, targets.length, step);
  return { parts, sent };
}

/** Whether the case is switched on; else the case is skipped, naming the key. */
function switchedOn(): boolean {
  if (getEnabledTestCase('read_buffer', 'conditional_reads') === null) {
    skipRunningTest(
      'read_buffer.test_cases[name=conditional_reads] is not enabled in the test config: an owner switch, off until turned on',
    );
    return false;
  }
  return true;
}

/** A part's text, by its position in the answer. */
const textOf = (parts: readonly unknown[], at: number): string =>
  String(member(parts[at], 'text'));

/** Source text compared as ABAP keeps it: line ends and trailing blanks aside. */
const normalised = (text: string): string =>
  text
    .split('\r\n')
    .join('\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trimEnd();

/** The part at `at` holds exactly `expected`, the text this run wrote. */
function partIs(
  parts: readonly unknown[],
  at: number,
  expected: string,
  step: string,
): void {
  assert.equal(normalised(textOf(parts, at)), normalised(expected), step);
}

/**
 * The repository's convention for an object a live case creates
 * (`createLanguage.live.test.ts`, `activatePerType.live.test.ts`): its name
 * — this run's random one — read free, then its delete recorded, then the
 * create sent. Recorded before the create so a create SAP carried out but
 * whose answer was lost is still deleted; the free read right before it
 * means the record names only an object this run attempts to create.
 */
async function createOwn(
  free: { tool: string; args: Record<string, unknown> },
  remove: { tool: string; args: Record<string, unknown> },
  create: { tool: string; args: Record<string, unknown> },
  owned: string[],
  name: string,
): Promise<void> {
  await expectNameFree(free);
  recordCreated(remove.tool, remove.args);
  owned.push(name);
  succeeded(
    `${create.tool} ${name}`,
    await livePrepare(create.tool, create.args),
  );
}

/** A class with a method and a local class in its local definitions include. */
function classSources(name: string, word: string) {
  const lower = name.toLowerCase();
  const run = ['  METHOD run.', `    result = \`${word}\`.`, '  ENDMETHOD.'];
  return {
    run: run.join('\n'),
    main: [
      `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
      '  PUBLIC SECTION.',
      '    METHODS run RETURNING VALUE(result) TYPE string.',
      'ENDCLASS.',
      '',
      `CLASS ${lower} IMPLEMENTATION.`,
      ...run,
      'ENDCLASS.',
    ].join('\n'),
    definitions: [
      'CLASS lcl_rb_helper DEFINITION.',
      '  PUBLIC SECTION.',
      '    METHODS help RETURNING VALUE(result) TYPE i.',
      'ENDCLASS.',
    ].join('\n'),
    implementations: [
      'CLASS lcl_rb_helper IMPLEMENTATION.',
      '  METHOD help.',
      '    result = 1.',
      '  ENDMETHOD.',
      'ENDCLASS.',
    ].join('\n'),
  };
}

/** The class case of `system`: create, read twice, update, read again. */
function classCase(system: 'onprem' | 'cloud'): void {
  it('a class: the second read stands on one metadata 304; a change re-reads the source and the outline', async () => {
    if (!switchedOn()) return;
    const name = `ZCL_MCP_RB_${randomBytes(3).toString('hex').toUpperCase()}`;
    const lower = name.toLowerCase();
    const packageName = system === 'onprem' ? '$TMP' : resolvePackageName();
    const request = system === 'onprem' ? undefined : resolveTransportRequest();
    const onRequest =
      request === undefined || request === ''
        ? {}
        : { transport_request: request };
    await createOwn(
      { tool: 'GetClass', args: { class_name: name } },
      { tool: 'DeleteClass', args: { class_name: name, ...onRequest } },
      {
        tool: 'CreateClass',
        args: {
          class_name: name,
          package_name: packageName,
          description: 'MCP read buffer',
          ...onRequest,
        },
      },
      createdClasses,
      name,
    );
    const first = classSources(name, 'one');
    succeeded(
      `UpdateClass ${name}`,
      await livePrepare('UpdateClass', {
        class_name: name,
        source_code: first.main,
        ...onRequest,
      }),
    );
    succeeded(
      `UpdateLocalDefinitions ${name}`,
      await livePrepare('UpdateLocalDefinitions', {
        class_name: name,
        definitions_code: first.definitions,
        ...onRequest,
      }),
    );
    succeeded(
      `UpdateLocalTypes ${name}`,
      await livePrepare('UpdateLocalTypes', {
        class_name: name,
        local_types_code: first.implementations,
        ...onRequest,
      }),
    );
    succeeded(
      `ActivateObjects ${name}`,
      await livePrepare('ActivateObjects', {
        objects: [{ name, type: 'CLAS/OC' }],
      }),
    );

    const classPath = `/sap/bc/adt/oo/classes/${lower}`;
    const mainPath = `${classPath}/source/main`;
    const definitionsPath = `${classPath}/includes/definitions`;
    const outlinePath = `${classPath}/objectstructure`;
    const targets = [
      await addressOf('CLAS/OC', name, 'RUN', '/source/main', 'implementation'),
      await addressOf(
        'CLAS/OC',
        name,
        'LCL_RB_HELPER',
        '/includes/definitions',
        'definition',
      ),
    ];
    const context = bufferedContext(`readBuffer.live:${system}`);

    const one = await readParts(
      context,
      'CLAS/OC',
      name,
      targets,
      'class, read 1',
    );
    sentExactly(
      one.sent,
      [
        { method: 'GET', path: classPath, conditional: false, status: 200 },
        { method: 'GET', path: outlinePath, conditional: false, status: 200 },
        { method: 'GET', path: mainPath, conditional: false, status: 200 },
        {
          method: 'GET',
          path: definitionsPath,
          conditional: false,
          status: 200,
        },
      ],
      'class, read 1',
    );
    // The metadata is read first: the source and the outline stand on it.
    dispatchedAfter(one.sent, classPath, outlinePath, 'class, read 1');
    dispatchedAfter(one.sent, classPath, mainPath, 'class, read 1');
    partIs(one.parts, 0, first.run, 'class, read 1: RUN');
    partIs(one.parts, 1, first.definitions, 'class, read 1: LCL_RB_HELPER');

    // The second read: one metadata request and the definitions include,
    // each conditional and answered 304; nothing else is sent.
    const two = await readParts(
      context,
      'CLAS/OC',
      name,
      targets,
      'class, read 2',
    );
    sentExactly(
      two.sent,
      [
        { method: 'GET', path: classPath, conditional: true, status: 304 },
        {
          method: 'GET',
          path: definitionsPath,
          conditional: true,
          status: 304,
        },
      ],
      'class, read 2',
    );
    assert.deepStrictEqual(two.parts, one.parts);

    // The class source changed and activated: the metadata answers 200, then
    // the outline and source/main are read; the part shows the change.
    const second = classSources(name, 'two');
    succeeded(
      `UpdateClass ${name} (changed)`,
      await livePrepare('UpdateClass', {
        class_name: name,
        source_code: second.main,
        activate: true,
        ...onRequest,
      }),
    );
    const three = await readParts(
      context,
      'CLAS/OC',
      name,
      targets,
      'class, read 3 after the change',
    );
    // The unchanged definitions include stays 304; only the class answers anew.
    sentExactly(
      three.sent,
      [
        { method: 'GET', path: classPath, conditional: true, status: 200 },
        { method: 'GET', path: outlinePath, conditional: false, status: 200 },
        { method: 'GET', path: mainPath, conditional: false, status: 200 },
        {
          method: 'GET',
          path: definitionsPath,
          conditional: true,
          status: 304,
        },
      ],
      'class, read 3',
    );
    dispatchedAfter(three.sent, classPath, outlinePath, 'class, read 3');
    dispatchedAfter(three.sent, classPath, mainPath, 'class, read 3');
    partIs(three.parts, 0, second.run, 'class, read 3: RUN');
    assert.deepStrictEqual(three.parts[1], one.parts[1]);
  });
}

/** The objects the suites created, read back absent after their deletion. */
const createdClasses: string[] = [];
const createdPrograms: string[] = [];
const createdIncludes: string[] = [];

/** Inside a suite: everything recorded is deleted, then read back absent. */
function deletesWhatItCreated(): void {
  after(async () => {
    // Every delete and every absence read runs, whatever one of them
    // answers; the failures are raised together after.
    const failures: string[] = [];
    const attempt = async (what: string, step: () => Promise<void>) => {
      try {
        await step();
      } catch (error) {
        failures.push(
          `${what}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };
    await attempt('delete', () => deleteRecorded());
    const reads: Array<{
      name: string;
      tool: string;
      args: Record<string, string>;
    }> = [
      ...createdPrograms.map((name) => ({
        name,
        tool: 'GetProgram',
        args: { program_name: name },
      })),
      ...createdIncludes.map((name) => ({
        name,
        tool: 'GetInclude',
        args: { include_name: name },
      })),
      ...createdClasses.map((name) => ({
        name,
        tool: 'GetClass',
        args: { class_name: name },
      })),
    ];
    for (const read of reads) {
      await attempt(`absent ${read.name}`, () =>
        expectAbsent({ tool: read.tool, args: read.args }),
      );
    }
    if (failures.length > 0) {
      throw new Error(`cleanup:\n${failures.join('\n')}`);
    }
    if (reads.length > 0) {
      console.log(
        `[read buffer] deleted and read absent: ${reads.map((read) => read.name).join(', ')}`,
      );
    }
  });
}

liveSuite(['onprem'], 'The read buffer, on premise', () => {
  deletesWhatItCreated();
  it('a program with an include: the second read is conditional, 304 for every source; a changed include is the one 200', async () => {
    if (!switchedOn()) return;
    const run = randomBytes(3).toString('hex').toUpperCase();
    const program = `ZMCP_RB_${run}_P`;
    const include = `ZMCP_RB_${run}_I`;
    const includeSource = (word: string) =>
      ['FORM rb_incl_form.', `  WRITE / '${word}'.`, 'ENDFORM.'].join('\n');
    const mainForm = [
      'FORM rb_main_form.',
      "  WRITE / 'main'.",
      'ENDFORM.',
    ].join('\n');
    await createOwn(
      { tool: 'GetInclude', args: { include_name: include } },
      { tool: 'DeleteInclude', args: { include_name: include } },
      {
        tool: 'CreateInclude',
        args: {
          include_name: include,
          package_name: '$TMP',
          description: 'MCP read buffer include',
        },
      },
      createdIncludes,
      include,
    );
    succeeded(
      `UpdateInclude ${include}`,
      await livePrepare('UpdateInclude', {
        include_name: include,
        source_code: includeSource('include one'),
        activate: true,
      }),
    );
    await createOwn(
      { tool: 'GetProgram', args: { program_name: program } },
      { tool: 'DeleteProgram', args: { program_name: program } },
      {
        tool: 'CreateProgram',
        args: {
          program_name: program,
          package_name: '$TMP',
          description: 'MCP read buffer program',
        },
      },
      createdPrograms,
      program,
    );
    succeeded(
      `UpdateProgram ${program}`,
      await livePrepare('UpdateProgram', {
        program_name: program,
        source_code: [
          `REPORT ${program.toLowerCase()}.`,
          `INCLUDE ${include.toLowerCase()}.`,
          '',
          'START-OF-SELECTION.',
          '  PERFORM rb_main_form.',
          '  PERFORM rb_incl_form.',
          '',
          mainForm,
        ].join('\n'),
        activate: true,
      }),
    );

    const programPath = `/sap/bc/adt/programs/programs/${program.toLowerCase()}/source/main`;
    const includePath = `/sap/bc/adt/programs/includes/${include.toLowerCase()}/source/main`;
    const outlinePath = `/sap/bc/adt/programs/programs/${program.toLowerCase()}/objectstructure`;
    const batchPath = '/sap/bc/adt/communication/batch';
    // Read whole on every read, as designed: the program's outline (only a
    // class's outline is kept) and the analyzer's communication batch, which
    // runs on a view of the connection (ARCHITECTURE.md "Transport Servers").
    const wholeReads: Expected[] = [
      { method: 'GET', path: outlinePath, conditional: false, status: 200 },
      { method: 'POST', path: batchPath, conditional: false, status: '2xx' },
    ];
    const targets = [
      await addressOf(
        'PROG/P',
        program,
        'RB_MAIN_FORM',
        `/programs/programs/${program.toLowerCase()}`,
      ),
      await addressOf(
        'PROG/P',
        program,
        'RB_INCL_FORM',
        `/programs/includes/${include.toLowerCase()}`,
      ),
    ];
    const context = bufferedContext('readBuffer.live:onprem');

    const one = await readParts(
      context,
      'PROG/P',
      program,
      targets,
      'program, read 1',
    );
    sentExactly(
      one.sent,
      [
        ...wholeReads,
        { method: 'GET', path: programPath, conditional: false, status: 200 },
        { method: 'GET', path: includePath, conditional: false, status: 200 },
      ],
      'program, read 1',
    );
    partIs(one.parts, 0, mainForm, 'program, read 1: RB_MAIN_FORM');
    partIs(
      one.parts,
      1,
      includeSource('include one'),
      'program, read 1: RB_INCL_FORM',
    );

    // The second read: every source read conditional and answered 304, the
    // outline and the batch read whole, nothing else.
    const two = await readParts(
      context,
      'PROG/P',
      program,
      targets,
      'program, read 2',
    );
    sentExactly(
      two.sent,
      [
        ...wholeReads,
        { method: 'GET', path: programPath, conditional: true, status: 304 },
        { method: 'GET', path: includePath, conditional: true, status: 304 },
      ],
      'program, read 2',
    );
    assert.deepStrictEqual(two.parts, one.parts);

    // The include changed and activated: only it answers 200, and its part
    // shows the change.
    succeeded(
      `UpdateInclude ${include} (changed)`,
      await livePrepare('UpdateInclude', {
        include_name: include,
        source_code: includeSource('include two'),
        activate: true,
      }),
    );
    const three = await readParts(
      context,
      'PROG/P',
      program,
      targets,
      'program, read 3 after the change',
    );
    sentExactly(
      three.sent,
      [
        ...wholeReads,
        { method: 'GET', path: programPath, conditional: true, status: 304 },
        { method: 'GET', path: includePath, conditional: true, status: 200 },
      ],
      'program, read 3',
    );
    assert.deepStrictEqual(three.parts[0], one.parts[0]);
    partIs(
      three.parts,
      1,
      includeSource('include two'),
      'program, read 3: RB_INCL_FORM',
    );
  });

  classCase('onprem');
});

liveSuite(['cloud'], 'The read buffer, in the cloud', () => {
  deletesWhatItCreated();
  classCase('cloud');
});
