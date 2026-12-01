/**
 * The partial-read buffer, live (spec §4, §7 "Live"; plan task 8): parts read
 * through `GetSourcePart`'s handler with a context holding one identity's
 * view of a fresh `InstanceReadBuffer` — the wiring a server instance gives
 * its calls (`codeAnalyzerOf(context)`: buffered members on the call's own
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
 * with `enabled: true` (it creates, changes and deletes objects). Everything
 * created is recorded before its create and deleted by `deleteRecorded`,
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

/** One request the reads sent, and SAP's status. */
interface Sent {
  readonly method: string;
  /** The path, lower-cased, without its query. */
  readonly path: string;
  /** The `If-None-Match` sent, or `undefined`. */
  readonly ifNoneMatch: string | undefined;
  readonly status: number | undefined;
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
 * Runs `work` with every `makeAdtRequest` of `connection` recorded; the
 * connection object stays the same one (the buffer reads only through the
 * call's own connection, by identity).
 */
async function recorded<T>(
  connection: IAbapConnection,
  work: () => Promise<T>,
): Promise<{ result: T; sent: Sent[] }> {
  const sent: Sent[] = [];
  const original = connection.makeAdtRequest.bind(connection);
  const spy = mock.method(
    connection,
    'makeAdtRequest',
    async (options: IAbapRequestOptions) => {
      const path = decodeURIComponent(
        options.url.split('?')[0] ?? '',
      ).toLowerCase();
      const ifNoneMatch = headerOf(options.headers, 'if-none-match');
      try {
        const response = await original(options);
        sent.push({
          method: options.method,
          path,
          ifNoneMatch,
          status: response.status,
        });
        return response;
      } catch (thrown) {
        sent.push({
          method: options.method,
          path,
          ifNoneMatch,
          status: thrownStatus(thrown),
        });
        throw thrown;
      }
    },
  );
  try {
    return { result: await work(), sent };
  } finally {
    spy.mock.restore();
  }
}

/** A request, one line for the log. */
function lineOf(request: Sent): string {
  return `${request.method} ${request.path} If-None-Match=${request.ifNoneMatch ?? '-'} -> ${request.status ?? 'thrown'}`;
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
function bufferedContext(identity: string): HandlerContext {
  const base = createHandlerContext({ connection: liveConnection(), logger });
  return {
    ...base,
    readBuffer: new InstanceReadBuffer({ maxMegabytes: 64 }).scope(identity),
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

/** The requests whose path is `path` exactly. */
const at = (sent: readonly Sent[], path: string) =>
  sent.filter((request) => request.path === path);

/** The one request at `path`; the case fails naming the step otherwise. */
function oneAt(sent: readonly Sent[], path: string, step: string): Sent {
  const found = at(sent, path);
  assert.equal(
    found.length,
    1,
    `${step}: one request to ${path}\n${sent.map(lineOf).join('\n')}`,
  );
  const [request] = found;
  if (request === undefined) throw new Error(`${step}: no request to ${path}`);
  return request;
}

/** Whether the case is switched on; else the case is skipped, naming the key. */
function switchedOn(): boolean {
  if (getEnabledTestCase('read_buffer', 'conditional_reads') === null) {
    skipRunningTest(
      'read_buffer.test_cases[name=conditional_reads] is not enabled in the test config (it creates, changes and deletes objects)',
    );
    return false;
  }
  return true;
}

/** A part's text, by its position in the answer. */
const textOf = (parts: readonly unknown[], at: number): string =>
  String(member(parts[at], 'text'));

/** A class with a method and a local class in its local definitions include. */
function classSources(name: string, word: string) {
  const lower = name.toLowerCase();
  return {
    main: [
      `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
      '  PUBLIC SECTION.',
      '    METHODS run RETURNING VALUE(result) TYPE string.',
      'ENDCLASS.',
      '',
      `CLASS ${lower} IMPLEMENTATION.`,
      '  METHOD run.',
      `    result = \`${word}\`.`,
      '  ENDMETHOD.',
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
    await expectNameFree({ tool: 'GetClass', args: { class_name: name } });
    recordCreated('DeleteClass', { class_name: name, ...onRequest });
    createdClasses.push(name);
    succeeded(
      `CreateClass ${name}`,
      await livePrepare('CreateClass', {
        class_name: name,
        package_name: packageName,
        description: 'MCP read buffer',
        ...onRequest,
      }),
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
    assert.equal(oneAt(one.sent, classPath, 'read 1').ifNoneMatch, undefined);
    assert.equal(oneAt(one.sent, mainPath, 'read 1').status, 200);
    assert.equal(oneAt(one.sent, outlinePath, 'read 1').status, 200);
    assert.equal(oneAt(one.sent, definitionsPath, 'read 1').status, 200);

    // The second read: one metadata request and the definitions include,
    // each conditional and answered 304; nothing else is sent.
    const two = await readParts(
      context,
      'CLAS/OC',
      name,
      targets,
      'class, read 2',
    );
    const metadata2 = oneAt(two.sent, classPath, 'read 2');
    assert.notEqual(metadata2.ifNoneMatch, undefined, 'read 2: metadata');
    assert.equal(metadata2.status, 304, 'read 2: metadata');
    const definitions2 = oneAt(two.sent, definitionsPath, 'read 2');
    assert.notEqual(definitions2.ifNoneMatch, undefined, 'read 2: definitions');
    assert.equal(definitions2.status, 304, 'read 2: definitions');
    assert.equal(two.sent.length, 2, two.sent.map(lineOf).join('\n'));
    assert.deepStrictEqual(two.parts, one.parts);
    assert.ok(textOf(two.parts, 0).includes('`one`'), textOf(two.parts, 0));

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
    const metadata3 = oneAt(three.sent, classPath, 'read 3');
    assert.notEqual(metadata3.ifNoneMatch, undefined, 'read 3: metadata');
    assert.equal(metadata3.status, 200, 'read 3: metadata');
    assert.equal(oneAt(three.sent, outlinePath, 'read 3').status, 200);
    assert.equal(oneAt(three.sent, mainPath, 'read 3').status, 200);
    const firstOf3 = three.sent.indexOf(metadata3);
    for (const path of [outlinePath, mainPath]) {
      assert.ok(
        three.sent.findIndex((each) => each.path === path) > firstOf3,
        `read 3: ${path} after the metadata`,
      );
    }
    const definitions3 = oneAt(three.sent, definitionsPath, 'read 3');
    assert.notEqual(definitions3.ifNoneMatch, undefined, 'read 3: definitions');
    console.log(
      `[read buffer] read 3: the unchanged definitions include answered ${definitions3.status}`,
    );
    assert.ok(textOf(three.parts, 0).includes('`two`'), textOf(three.parts, 0));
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
    await deleteRecorded();
    for (const name of createdPrograms) {
      await expectAbsent({ tool: 'GetProgram', args: { program_name: name } });
    }
    for (const name of createdIncludes) {
      await expectAbsent({ tool: 'GetInclude', args: { include_name: name } });
    }
    for (const name of createdClasses) {
      await expectAbsent({ tool: 'GetClass', args: { class_name: name } });
    }
    const gone = [...createdPrograms, ...createdIncludes, ...createdClasses];
    if (gone.length > 0) {
      console.log(`[read buffer] deleted and read absent: ${gone.join(', ')}`);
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
    await expectNameFree({
      tool: 'GetInclude',
      args: { include_name: include },
    });
    await expectNameFree({
      tool: 'GetProgram',
      args: { program_name: program },
    });
    recordCreated('DeleteInclude', { include_name: include });
    createdIncludes.push(include);
    succeeded(
      `CreateInclude ${include}`,
      await livePrepare('CreateInclude', {
        include_name: include,
        package_name: '$TMP',
        description: 'MCP read buffer include',
      }),
    );
    succeeded(
      `UpdateInclude ${include}`,
      await livePrepare('UpdateInclude', {
        include_name: include,
        source_code: includeSource('include one'),
        activate: true,
      }),
    );
    recordCreated('DeleteProgram', { program_name: program });
    createdPrograms.push(program);
    succeeded(
      `CreateProgram ${program}`,
      await livePrepare('CreateProgram', {
        program_name: program,
        package_name: '$TMP',
        description: 'MCP read buffer program',
      }),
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
          'FORM rb_main_form.',
          "  WRITE / 'main'.",
          'ENDFORM.',
        ].join('\n'),
        activate: true,
      }),
    );

    const programPath = `/sap/bc/adt/programs/programs/${program.toLowerCase()}/source/main`;
    const includePath = `/sap/bc/adt/programs/includes/${include.toLowerCase()}/source/main`;
    const isSource = (request: Sent) =>
      request.path === programPath || request.path === includePath;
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
    assert.equal(oneAt(one.sent, programPath, 'read 1').status, 200);
    assert.equal(oneAt(one.sent, includePath, 'read 1').status, 200);

    // The second read: every source read is conditional and answered 304.
    // Every other request is read whole, as designed: the program's outline
    // (only a class's outline is kept) and the analyzer's communication
    // batch, which runs on a view of the connection (spec §4.3).
    const two = await readParts(
      context,
      'PROG/P',
      program,
      targets,
      'program, read 2',
    );
    for (const path of [programPath, includePath]) {
      const request = oneAt(two.sent, path, 'read 2');
      assert.notEqual(request.ifNoneMatch, undefined, `read 2: ${path}`);
      assert.equal(request.status, 304, `read 2: ${path}`);
    }
    for (const other of two.sent.filter((request) => !isSource(request))) {
      assert.equal(other.ifNoneMatch, undefined, lineOf(other));
      assert.ok(
        other.path.endsWith('/objectstructure') ||
          other.path === '/sap/bc/adt/communication/batch',
        lineOf(other),
      );
    }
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
    const program3 = oneAt(three.sent, programPath, 'read 3');
    assert.notEqual(program3.ifNoneMatch, undefined, 'read 3: program');
    assert.equal(program3.status, 304, 'read 3: program');
    const include3 = oneAt(three.sent, includePath, 'read 3');
    assert.notEqual(include3.ifNoneMatch, undefined, 'read 3: include');
    assert.equal(include3.status, 200, 'read 3: include');
    assert.deepStrictEqual(three.parts[0], one.parts[0]);
    assert.ok(
      textOf(three.parts, 1).includes("'include two'"),
      textOf(three.parts, 1),
    );
  });

  classCase('onprem');
});

liveSuite(['cloud'], 'The read buffer, in the cloud', () => {
  deletesWhatItCreated();
  classCase('cloud');
});
