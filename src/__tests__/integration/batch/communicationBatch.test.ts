/**
 * The communication batch through the served tools (spec §9.3, plan Task 28),
 * on the configured system.
 *
 * Hard mode: the test starts the compact server over stdio — the compact
 * command's own `main` (`compact/src/launcher.ts`), run from source through
 * tsx with `tsconfig.test.json`'s package paths — and calls its tools by name
 * through an MCP client, as a model does. The server connects with the
 * session file the config names (`environment.env`), over the transport the
 * config names (`environment.connection_type`, `--connection-type`).
 *
 * Where it runs: the system the config names, when the case
 * `batch.test_cases.communication` is in the test config (its data; its
 * `enabled` is not read) — one case per kind of destination: on premise
 * over HTTP, on premise over RFC (a config with `connection_type: rfc`,
 * e.g. through `MCP_TEST_CONFIG`) and ABAP Cloud.
 * The case of the configured kind runs; the other two skip, saying why.
 * Without a configuration, or with the case disabled, all three skip.
 *
 * What it does, each phase one batch (`HandlerBatch` begin, the calls, end,
 * then the answers by number):
 * 1. reads — `HandlerRead` part metadata of each of the N objects: each
 *    answers `404`, so every name is free (nothing is created otherwise);
 * 2. create — compact HandlerWrite `create` × N into the configured package and
 *    transport request;
 * 3. reads — `HandlerRead` part metadata of the domain: the document its write
 *    sends whole;
 * 4. lock — HandlerWrite `lock` × N, the lock handles read from the answers;
 * 5. write — HandlerWrite `update` × N under those handles: the class's and the
 *    interface's sources, the domain's whole document in `source_code`;
 * 6. unlock — HandlerWrite `unlock` × N;
 * 7. activate — HandlerWrite `activate` × N, one object each, each answering
 *    `activated: true`;
 * 8. reads — `HandlerRead` × N: the sources and the document as written.
 *
 * Every recorded call answers nothing; `end` answers how many calls were
 * recorded, how many requests were sent and how many parts came — as many
 * as were sent; every number's answer, built when it is read, is checked on
 * its own.
 *
 * Cleanup, in `finally`, whatever happened: a lock still held is released;
 * HandlerWrite `delete_check` × created objects, then `delete` × the ones
 * it permits, each a batch; then a read of each answers `404` — every
 * deletion proven. Then the client ends the server's stdin: the server logs
 * every session off and exits `0`, which the test asserts.
 *
 * Every phase's time (recording and `end`) is written to stderr, one
 * `batch-live` line each.
 *
 * Run (HTTP): npm run test:integration -- src/__tests__/integration/batch/communicationBatch.test.ts
 * Run (RFC):  MCP_TEST_CONFIG=tests/test-config.rfc.yaml with the same command,
 *             the RFC SDK's libraries on LD_LIBRARY_PATH and SAPNWRFC_HOME set.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { patchDomainDocument } from '@mcp-abap-adt/adt-clients';
import { getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js';
import { repositoryRoot } from '../../helpers/repoRoot';
import {
  assertNotSharedDependency,
  getSharedDependenciesConfig,
  getTestCase,
  loadTestConfig,
  resolvePackageName,
  resolveTransportRequest,
  testAuthBrokerPath,
} from '../helpers/configHelpers';
import { stderrTail } from '../helpers/failureText';
import { assertEquals } from '../helpers/liveAssert';
import { createTestLogger } from '../helpers/loggerHelpers';
import { skipRunningTest } from '../helpers/runningTest';
import {
  launchStdioScript,
  testConnectionLogOn,
} from '../helpers/testers/hardMode';

const testLogger = createTestLogger('communication-batch');

/** The first shared function module the configuration names, with its group: read only. */
function sharedFunctionModule(): { name: string; group: string } {
  const first = getSharedDependenciesConfig()?.function_modules?.[0];
  const group = first?.group;
  if (first === undefined || group === undefined || group === '') {
    throw new Error('the test config names no shared function module');
  }
  return { name: first.name.toUpperCase(), group: group.toUpperCase() };
}

const REPO = repositoryRoot(__dirname);
const MARKER = 'batch-communication-live';

type Content = Array<{ type: string; text?: string }>;
type Answer = { content?: Content; isError?: boolean };
type Entry = { number: number; content?: Content; isError?: boolean };

type Kind = 'onprem-http' | 'onprem-rfc' | 'cloud';

const KIND_WORDS: Record<Kind, string> = {
  'onprem-http': 'on premise over HTTP',
  'onprem-rfc': 'on premise over RFC',
  cloud: 'ABAP Cloud',
};

/** The kind of destination the config names, or why there is none. */
function configuredKind(): Kind | { reason: string } {
  let cfg: any;
  try {
    cfg = loadTestConfig();
  } catch (error) {
    return { reason: `the test config cannot be read (${String(error)})` };
  }
  const env = cfg?.environment ?? {};
  if (!env.env) {
    return {
      reason: 'the test config names no session file (environment.env)',
    };
  }
  const system = String(env.system_type ?? '').trim();
  const transport = String(env.connection_type ?? 'http')
    .trim()
    .toLowerCase();
  if (system === 'cloud') {
    return transport === 'rfc'
      ? { reason: 'the config names ABAP Cloud over RFC, which does not exist' }
      : 'cloud';
  }
  if (system === 'onprem' || system === 'legacy') {
    return transport === 'rfc' ? 'onprem-rfc' : 'onprem-http';
  }
  return { reason: 'the test config names no system_type' };
}

/** The text of an answer's first content, parsed; `undefined` when it is not JSON. */
function payloadOf(answer: { content?: Content } | undefined): any {
  const text = answer?.content?.[0]?.text;
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The first value of `key` anywhere in a parsed answer that `accept` takes. */
function fieldIn(
  value: unknown,
  key: string,
  accept: (found: unknown) => boolean,
  depth = 0,
): unknown {
  if (depth > 6 || value === null || typeof value !== 'object')
    return undefined;
  const own = (value as Record<string, unknown>)[key];
  if (accept(own)) return own;
  for (const inner of Object.values(value as Record<string, unknown>)) {
    const found = fieldIn(inner, key, accept, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** The first integer `status` anywhere in a parsed answer. */
const statusIn = (value: unknown): number | undefined =>
  fieldIn(
    value,
    'status',
    (found) => typeof found === 'number' && Number.isInteger(found),
  ) as number | undefined;

/** The activation verdict anywhere in a parsed answer. */
const activatedIn = (value: unknown): boolean | undefined =>
  fieldIn(value, 'activated', (found) => typeof found === 'boolean') as
    | boolean
    | undefined;

const textOf = (entry: Entry | undefined): string =>
  (entry?.content ?? []).map((c) => c.text ?? '').join('\n');

/** The served compact server over stdio, and the client calling it. */
type Served = {
  call(name: string, args?: Record<string, unknown>): Promise<Answer>;
  /** Ends stdin and waits for the server's own exit; its code. */
  stop(): Promise<number | null>;
  stderrTail(): string;
};

async function serve(kind: Kind): Promise<Served> {
  const cfg = loadTestConfig();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'communication-batch-'));
  const entry = path.join(dir, 'compact-stdio.ts');
  fs.writeFileSync(
    entry,
    [
      `import { main } from ${JSON.stringify(path.join(REPO, 'compact/src/launcher'))};`,
      `import { launcherFailedLine } from ${JSON.stringify(path.join(REPO, 'server-runtime/src/stdio/launcher'))};`,
      'void main().catch((err) => {',
      '  console.error(launcherFailedLine(err));',
      '  process.exit(1);',
      '});',
      '',
    ].join('\n'),
  );

  const useUnsafe =
    process.env.MCP_UNSAFE === 'true' ||
    cfg?.auth_broker?.unsafe === true ||
    cfg?.auth_broker?.unsafe_session_store === true;
  const envName = String(cfg.environment?.env);
  const args = [
    path.join(REPO, 'node_modules/tsx/dist/cli.mjs'),
    '--tsconfig',
    path.join(REPO, 'tsconfig.test.json'),
    entry,
    ...(useUnsafe ? ['--unsafe'] : []),
  ];
  const brokerPath = testAuthBrokerPath(cfg);
  if (brokerPath) args.push(`--auth-broker-path=${brokerPath}`);
  args.push(
    /[\\/]/.test(envName) || envName.startsWith('.') || envName.startsWith('~')
      ? `--env-path=${path.resolve(envName)}`
      : `--env=${envName}`,
    // The kind is stated, never read from credentials: a cloud session
    // file need not name one, and the server refuses to start without it.
    `--system-type=${kind === 'cloud' ? 'cloud' : 'onprem'}`,
    `--connection-type=${kind === 'onprem-rfc' ? 'rfc' : 'http'}`,
    // Every compact tool: the batch, the writes and the cleanup's deletes
    // (a start without them is `--set ro --profile tiny`, since 26.6.0).
    '--set=rw',
    '--profile=full',
  );

  const env: Record<string, string> = getDefaultEnvironment();
  for (const [name, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (
      name === 'NODE_PATH' ||
      name.startsWith('DEBUG_') ||
      name.startsWith('SAP_DEBUG_') ||
      // RFC: the SDK and the libraries the addon loads.
      name === 'SAPNWRFC_HOME' ||
      name === 'LD_LIBRARY_PATH'
    ) {
      env[name] = value;
    }
  }

  // Guarded: the parent logs on first, and every answer is read for a
  // credential refusal (launchStdioScript); no SDK client, no timer.
  let server: Awaited<ReturnType<typeof launchStdioScript>>;
  try {
    server = await launchStdioScript({
      argv: [args[0] ?? '', ...args.slice(1)],
      env,
      logOn: testConnectionLogOn,
    });
  } catch (error) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw new Error(`the server did not start: ${String(error)}`);
  }
  const child = server.child;
  if (child === undefined) throw new Error('the server process did not start');
  // Its stderr for a failure, the configuration banner left out.
  const tail = stderrTail(child);

  return {
    call: (name, callArgs = {}) => server.call(name, callArgs),
    stop: async () => {
      // stdin's end is the shutdown's trigger: every session logged off, then exit.
      const code = await child.end();
      await server.close();
      fs.rmSync(dir, { recursive: true, force: true });
      return code;
    },
    stderrTail: () => tail.text(),
  };
}

type Call = { tool: string; args: Record<string, unknown> };

type Phase = {
  summary: { recorded?: number; sent?: number; received?: number };
  entries: Entry[];
  recordMs: number;
  endMs: number;
};

/**
 * One phase as one batch: begin, record every call (each answers nothing),
 * end, then read every number's answer. The time of recording and of `end`
 * goes to stderr.
 */
async function phase(
  served: Served,
  kind: Kind,
  label: string,
  calls: Call[],
): Promise<Phase> {
  const beginAnswer = await served.call('HandlerBatch', { action: 'begin' });
  const begun = payloadOf(beginAnswer);
  assert.equal(
    begun?.batch,
    'on',
    `${label}: begin answered ${JSON.stringify(beginAnswer).slice(0, 600)}`,
  );
  const started = process.hrtime.bigint();
  for (const { tool, args } of calls) {
    const recorded = await served.call(tool, args);
    if (recorded.isError === true || (recorded.content ?? []).length > 0) {
      // Not recorded: leave batch mode, then say what came.
      await served.call('HandlerBatch', { action: 'end' });
      throw new Error(
        `${label}: ${tool} was not recorded: ${(recorded.content ?? []).map((c) => c.text).join('\n')}`,
      );
    }
  }
  const recordedAt = process.hrtime.bigint();
  const ended = await served.call('HandlerBatch', { action: 'end' });
  const endedAt = process.hrtime.bigint();
  const summary = payloadOf(ended) ?? {};
  const numbers = calls.map((_, index) => index + 1);
  const entries = (payloadOf(
    await served.call('HandlerBatch', { action: 'answers', numbers }),
  ) ?? []) as Entry[];
  const recordMs = Number(recordedAt - started) / 1e6;
  const endMs = Number(endedAt - recordedAt) / 1e6;
  process.stderr.write(
    `${[
      'batch-live',
      kind,
      label,
      `calls=${calls.length}`,
      `record_ms=${recordMs.toFixed(0)}`,
      `end_ms=${endMs.toFixed(0)}`,
      `sent=${JSON.stringify(summary.sent ?? null)}`,
      `received=${JSON.stringify(summary.received ?? null)}`,
    ].join('\t')}\n`,
  );
  assert.notEqual(ended.isError, true);
  assert.equal(summary.recorded, calls.length);
  // Every call sends one request at least; every part came.
  assert.ok(summary.sent >= calls.length);
  assert.equal(summary.received, summary.sent);
  assertEquals(
    entries.map((entry) => entry.number),
    numbers,
  );
  return { summary, entries, recordMs, endMs };
}

/** Every number answered without an error; the failures named otherwise. */
function expectAllAnswered(label: string, calls: Call[], result: Phase): void {
  const failures = result.entries
    .filter((entry) => entry.isError === true)
    .map(
      (entry) =>
        `#${entry.number} ${calls[entry.number - 1]?.tool}: ${textOf(entry).slice(0, 600)}`,
    );
  if (failures.length > 0) {
    throw new Error(`${label}: ${failures.join('\n')}`);
  }
}

type TestObject = {
  type: 'CLASS' | 'INTERFACE' | 'DOMAIN';
  name: string;
  /** The create's and the write's name field. */
  field: 'class_name' | 'interface_name' | 'domain_name';
};

/** The object's name as HandlerRead takes it. */
const nameArg = (object: TestObject) => ({ object_name: object.name });

const metadataRead = (object: TestObject): Call => ({
  tool: 'HandlerRead',
  args: { object_type: object.type, ...nameArg(object), part: 'metadata' },
});

function sourceOf(object: TestObject): string {
  const lower = object.name.toLowerCase();
  if (object.type === 'CLASS') {
    return [
      `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
      '  PUBLIC SECTION.',
      `    CONSTANTS marker TYPE string VALUE '${MARKER}'.`,
      'ENDCLASS.',
      '',
      `CLASS ${lower} IMPLEMENTATION.`,
      'ENDCLASS.',
      '',
    ].join('\n');
  }
  return [
    `INTERFACE ${lower} PUBLIC.`,
    `  CONSTANTS marker TYPE string VALUE '${MARKER}'.`,
    'ENDINTERFACE.',
    '',
  ].join('\n');
}

async function runOn(kind: Kind, testCase: any): Promise<void> {
  const params = testCase.params ?? {};
  const packageName = resolvePackageName(testCase);
  const transport = resolveTransportRequest(testCase);
  const objects: TestObject[] = [
    {
      type: 'CLASS',
      name: String(params.class_name ?? 'ZMCP_BTC_CLS').toUpperCase(),
      field: 'class_name',
    },
    {
      type: 'INTERFACE',
      name: String(params.interface_name ?? 'ZMCP_BTC_INTF').toUpperCase(),
      field: 'interface_name',
    },
    {
      type: 'DOMAIN',
      name: String(params.domain_name ?? 'ZMCP_BTC_DOM').toUpperCase(),
      field: 'domain_name',
    },
  ];
  for (const object of objects) {
    assertNotSharedDependency(`${object.type}`, object.name);
  }
  const withTransport: Record<string, string> = transport
    ? { transport_request: transport }
    : {};

  const served = await serve(kind);
  /** Objects whose create was sent: the cleanup's. */
  let created: TestObject[] = [];
  /** Lock handles not yet released, by object name. */
  const held = new Map<string, string>();
  let failure: unknown;
  try {
    // 1. Reads: every name is free.
    const freeCalls = objects.map(metadataRead);
    const free = await phase(served, kind, 'reads (names free)', freeCalls);
    for (const entry of free.entries) {
      const object = objects[entry.number - 1] as TestObject;
      if (entry.isError !== true || statusIn(payloadOf(entry)) !== 404) {
        throw new Error(
          `${object.type} ${object.name} is not free (its read answered: ${textOf(entry).slice(0, 300)}); nothing is created`,
        );
      }
    }

    // 2. Create.
    const createCalls = objects.map((object) => ({
      tool: 'HandlerWrite',
      args: {
        action: 'create',
        object_type: object.type,
        object_name: object.name,
        package_name: packageName,
        description: `Batch live ${object.type.toLowerCase()}`,
        ...withTransport,
      },
    }));
    created = objects;
    const create = await phase(served, kind, 'create', createCalls);
    created = objects.filter(
      (_, index) => create.entries[index]?.isError !== true,
    );
    expectAllAnswered('create', createCalls, create);

    // 3. Read: the domain's document, sent back whole by its write.
    const domain = objects[2] as TestObject;
    const documentRead = await phase(served, kind, 'reads (domain document)', [
      metadataRead(domain),
    ]);
    expectAllAnswered(
      'reads (domain document)',
      [metadataRead(domain)],
      documentRead,
    );
    const document = payloadOf(documentRead.entries[0])?.metadata;
    assert.equal(typeof document, 'string');
    const patchedDomain = patchDomainDocument(String(document), {
      description: `Batch live domain ${MARKER}`,
      dataType: 'CHAR',
      length: 10,
    });
    if (!patchedDomain.ok) {
      throw new Error(
        `The domain document was not patched: ${JSON.stringify(patchedDomain.refusal)}`,
      );
    }
    const domainDocument = patchedDomain.document;

    // 4. Lock the class alone: its handle is the next batch's.
    const [classObject, ...others] = objects as [TestObject, ...TestObject[]];
    const lockCallOf = (object: TestObject): Call => ({
      tool: 'HandlerWrite',
      args: {
        action: 'lock',
        object_type: object.type,
        object_name: object.name,
      },
    });
    /** The handles the first `locked.length` numbers of `result` answered. */
    const keepHandles = (result: Phase, locked: readonly TestObject[]) => {
      locked.forEach((object, index) => {
        const entry = result.entries[index];
        const handle = payloadOf(entry)?.lock_handle;
        if (
          entry !== undefined &&
          entry.isError !== true &&
          typeof handle === 'string' &&
          handle !== ''
        ) {
          held.set(object.name, handle);
        }
      });
    };
    const lockClassCalls = [lockCallOf(classObject)];
    const lockClass = await phase(served, kind, 'lock (class)', lockClassCalls);
    keepHandles(lockClass, [classObject]);
    expectAllAnswered('lock (class)', lockClassCalls, lockClass);
    assert.ok(held.has(classObject.name));
    const handleOf = (object: TestObject) => held.get(object.name) as string;
    const writeCallOf = (object: TestObject): Call => ({
      tool: 'HandlerWrite',
      args: {
        action: 'update',
        object_type: object.type,
        object_name: object.name,
        lock_handle: handleOf(object),
        source_code:
          object.type === 'DOMAIN' ? domainDocument : sourceOf(object),
        ...withTransport,
      },
    });

    // 5. One batch: the locks of the interface and the domain, and the
    // class's write under its handle — a lock of one object and an update of
    // another. The server checks nothing between the calls; adt-clients
    // sends the LOCKs stateful and the write in the next envelope, in order.
    const mixedCalls = [...others.map(lockCallOf), writeCallOf(classObject)];
    const mixed = await phase(
      served,
      kind,
      'lock and write (different objects)',
      mixedCalls,
    );
    keepHandles(mixed, others);
    expectAllAnswered('lock and write (different objects)', mixedCalls, mixed);
    assert.equal(held.size, objects.length);

    // 6. Write the others under their locks.
    const writeCalls = others.map(writeCallOf);
    const write = await phase(served, kind, 'write', writeCalls);
    expectAllAnswered('write', writeCalls, write);

    // 7. Unlock.
    const unlockCalls = objects.map((object) => ({
      tool: 'HandlerWrite',
      args: {
        action: 'unlock',
        object_type: object.type,
        object_name: object.name,
        lock_handle: handleOf(object),
      },
    }));
    const unlock = await phase(served, kind, 'unlock', unlockCalls);
    for (const entry of unlock.entries) {
      if (entry.isError !== true) {
        held.delete((objects[entry.number - 1] as TestObject).name);
      }
    }
    expectAllAnswered('unlock', unlockCalls, unlock);

    // 8. Activate, one object each.
    const activateCalls = objects.map((object) => ({
      tool: 'HandlerWrite',
      args: {
        action: 'activate',
        object_type: object.type,
        object_name: object.name,
      },
    }));
    const activate = await phase(served, kind, 'activate', activateCalls);
    expectAllAnswered('activate', activateCalls, activate);
    for (const entry of activate.entries) {
      const object = objects[entry.number - 1] as TestObject;
      if (activatedIn(payloadOf(entry)) !== true) {
        throw new Error(
          `activate: ${object.type} ${object.name} was not activated: ${textOf(entry).slice(0, 600)}`,
        );
      }
    }

    // 9. Reads: what was written.
    const readCalls = objects.map((object) =>
      object.type === 'DOMAIN'
        ? metadataRead(object)
        : {
            tool: 'HandlerRead',
            args: {
              object_type: object.type,
              ...nameArg(object),
              part: 'source',
            },
          },
    );
    const readBack = await phase(served, kind, 'reads (written)', readCalls);
    expectAllAnswered('reads (written)', readCalls, readBack);
    for (const entry of readBack.entries) {
      const object = objects[entry.number - 1] as TestObject;
      const body = payloadOf(entry);
      if (object.type === 'DOMAIN') {
        assert.ok(String(body?.metadata).includes(MARKER));
        assert.ok(
          String(body?.metadata).includes(
            '<doma:datatype>CHAR</doma:datatype>',
          ),
        );
      } else {
        assert.ok(String(body?.source).includes(MARKER));
      }
    }

    // 10. Reads with their own chain, recorded in one batch: where-used of
    // the class with every type reads its scope first and builds the usage
    // read from that answer, the later step in a later envelope of the same
    // end; the class's outline beside it. Each answers what its direct call
    // answers. A shared function module's syntax check (read only) builds
    // the check from the module's metadata, read first.
    const module = sharedFunctionModule();
    const ownChains: Call[] = [
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_type: 'CLAS/OC',
          object_name: classObject.name,
          enable_all_types: true,
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          ...nameArg(classObject),
          part: 'outline',
        },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'FUNCTION_MODULE',
          object_name: module.name,
          parent_name: module.group,
        },
      },
    ];
    const chained = await phase(
      served,
      kind,
      'own chains (where-used, outline, syntax of a function module)',
      ownChains,
    );
    expectAllAnswered(
      'own chains (where-used, outline, syntax of a function module)',
      ownChains,
      chained,
    );
    // The scope read, the usage read, the outline, the module's metadata and
    // its check: five requests at least.
    assert.ok(
      (chained.summary.sent ?? 0) >= 5,
      JSON.stringify(chained.summary),
    );
    for (const [index, call] of ownChains.entries()) {
      const direct = await served.call(call.tool, call.args);
      assert.notEqual(direct.isError, true, textOf(direct as Entry));
      assert.deepEqual(
        chained.entries[index]?.content,
        direct.content,
        call.tool,
      );
    }
  } catch (error) {
    failure = error;
  } finally {
    const problems: string[] = [];
    try {
      await cleanUp(served, kind, created, held, withTransport, problems);
    } catch (error) {
      problems.push(`cleanup: ${String(error)}`);
    }
    const code = await served.stop();
    if (code !== 0) {
      problems.push(
        `the server exited ${code}, not 0: not every session was logged off cleanly.\n${served.stderrTail()}`,
      );
    }
    if (failure !== undefined) {
      if (problems.length > 0) {
        process.stderr.write(
          `communication batch cleanup:\n${problems.join('\n')}\n`,
        );
      }
      throw failure;
    }
    if (problems.length > 0) throw new Error(problems.join('\n'));
  }
}

/**
 * Releases a lock still held, then deletes every created object — deletion
 * check, delete, each a batch — and proves each gone: its read answers 404.
 */
async function cleanUp(
  served: Served,
  kind: Kind,
  created: TestObject[],
  held: Map<string, string>,
  withTransport: Record<string, string>,
  problems: string[],
): Promise<void> {
  for (const object of created) {
    const handle = held.get(object.name);
    if (handle === undefined) continue;
    const answer = await served.call('HandlerWrite', {
      action: 'unlock',
      object_type: object.type,
      object_name: object.name,
      lock_handle: handle,
    });
    if (answer.isError === true) {
      problems.push(
        `unlock of ${object.type} ${object.name}: ${textOf(answer as Entry)}`,
      );
    } else {
      held.delete(object.name);
    }
  }
  if (created.length === 0) return;

  const checkCalls = created.map((object) => ({
    tool: 'HandlerWrite',
    args: {
      action: 'delete_check',
      object_type: object.type,
      object_name: object.name,
    },
  }));
  const check = await phase(served, kind, 'deletion check', checkCalls);
  const deletable = created.filter((object, index) => {
    const entry = check.entries[index];
    const permitted =
      entry?.isError !== true && payloadOf(entry)?.deletable === true;
    if (!permitted) {
      problems.push(
        `deletion check of ${object.type} ${object.name}: ${textOf(entry).slice(0, 600)}`,
      );
    }
    return permitted;
  });
  if (deletable.length > 0) {
    const deleteCalls = deletable.map((object) => ({
      tool: 'HandlerWrite',
      args: {
        action: 'delete',
        object_type: object.type,
        object_name: object.name,
        ...withTransport,
      },
    }));
    const removed = await phase(served, kind, 'delete', deleteCalls);
    removed.entries.forEach((entry, index) => {
      if (entry.isError === true) {
        const object = deletable[index] as TestObject;
        problems.push(
          `delete of ${object.type} ${object.name}: ${textOf(entry).slice(0, 600)}`,
        );
      }
    });
  }

  // Every deletion proven: each created object's read answers 404.
  const goneCalls = created.map(metadataRead);
  const gone = await phase(served, kind, 'reads (deleted)', goneCalls);
  gone.entries.forEach((entry, index) => {
    const object = created[index] as TestObject;
    const status = entry.isError === true ? statusIn(payloadOf(entry)) : 200;
    if (status !== 404) {
      problems.push(
        `${object.type} ${object.name} still reads (${status ?? 'no status'}): not deleted`,
      );
    }
  });
}

describe('the communication batch through the served compact tools, on the system the test config names', () => {
  const kinds: Kind[] = ['onprem-http', 'onprem-rfc', 'cloud'];
  for (const kind of kinds) {
    it(`${KIND_WORDS[kind]}: reads, create, lock, write, unlock, activate, each a batch; answers per number; every object deleted`, async () => {
      const configured = configuredKind();
      if (typeof configured !== 'string') {
        skipRunningTest(`${KIND_WORDS[kind]}: ${configured.reason}`);
        return;
      }
      if (configured !== kind) {
        skipRunningTest(
          `${KIND_WORDS[kind]}: the test config names ${KIND_WORDS[configured]}; this case runs only there`,
        );
        return;
      }
      const testCase = getTestCase('batch', 'communication');
      if (!testCase) {
        skipRunningTest(
          `${KIND_WORDS[kind]}: the test config has no batch.test_cases[name=communication]`,
        );
        return;
      }
      await runOn(kind, testCase);
    });
  }
});
