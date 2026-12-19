/**
 * The profile `tiny`, live, on premise: each binary is started as a child
 * from the build (`npm run build` first) through the live harness's guarded
 * launches (`testers/hardMode.ts`: `launchStdio`, `launchHttp` — the parent
 * logs on with the same credential first, and every answer is read for a
 * credential refusal), and its model reaches SAP only through scripts:
 *
 * - `mcp-abap-adt --set rw --profile tiny`: `tools/list` is the stdio ceiling — the
 *   script and resource tools, nothing else —, and one `RunScripts` call of
 *   two scripts, each reading another shared class (`GetClass`) through
 *   `mcp.call` on a session key of its own, answers two `finished` runs in
 *   input order, each its own class's source and not the other's;
 * - `mcp-abap-adt-http --set rw --profile tiny`: `tools/list` is the HTTP
 *   ceiling — the stdio one with `SessionOpen` and `SessionClose` —, and
 *   `SessionOpen`, a `RunScripts` call of the same two reads carrying its
 *   `state_handle`, then `SessionClose` with it, answering `closed: true`;
 * - `mcp-abap-adt --set ro --profile tiny`: a script's read of a shared class
 *   answers its source, and its `CreateClass` of a name read free before is
 *   refused at admission (`Tool CreateClass not found`: the read-only set
 *   has no such tool, so nothing is sent) — the name reads free after it.
 *
 * Read only: the classes are the shared ones the suites already have
 * (`shared_dependencies.classes`), named by the case `script_runs` /
 * `outline_method_counts`; nothing is created. On premise only: each session
 * key of a script opens a SAP connection of its own.
 *
 * **What is covered.** No coverage key: the script-run, resource and long
 * session tools' rows are `scriptRuns.live.test.ts`'s (or debt), so every
 * call here goes to the launched child directly — never `liveCall` — and
 * the tools a script reaches are its own calls, not this test's. The suite
 * starts its children whatever the hard-mode switch says: the binaries are
 * what it is about. The stdio children take the test config's destination
 * (`destinationArgs`), the HTTP child its credential headers from the
 * session file (`sessionHeaders`), as hard mode gives them.
 *
 * **No timer.** A call is answered by its response or ends with the
 * child's exit (`McpSession`); a child is stopped with `SIGTERM` and its exit
 * awaited.
 */

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, it } from 'node:test';
import {
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunsSupported,
} from '../../../../script-runs/src/launch';
import type { McpResult } from '../../../lib/answer';
import { getTestCase, loadTestConfig } from '../helpers/configHelpers';
import {
  isNotFound,
  type LiveAnswer,
  liveAnswerOf,
  liveSuite,
} from '../helpers/live';
import { assertEquals } from '../helpers/liveAssert';
import { skipRunningTest } from '../helpers/runningTest';
import {
  destinationArgs,
  getHardModeConfig,
  type HardModeClient,
  type HardModeSet,
  launchHttp,
  launchStdio,
  sessionHeaders,
  testConnectionLogOn,
} from '../helpers/testers/hardMode';
import { member } from './ownObjects';

// ---------------------------------------------------------------------------
// The ceilings, as the model sees them

/** What tiny's model sees over stdio: the script runs and the resources. */
const STDIO_CEILING = [
  'DiscardResource',
  'GetScriptRun',
  'ListResources',
  'ReadResource',
  'RunScript',
  'RunScripts',
  'StopScript',
  'WriteResource',
  'WriteScript',
];

/** Over Streamable HTTP: the stdio ceiling and the long session. */
const HTTP_CEILING = [...STDIO_CEILING, 'SessionClose', 'SessionOpen'];

/** A launched child's `tools/list`, its names sorted. */
async function listedNames(server: HardModeClient): Promise<string[]> {
  return (await server.listTools()).map((tool) => tool.name).sort();
}

// ---------------------------------------------------------------------------
// The launches

/** The stdio binary of `set`, with the test config's destination. */
function startStdio(set: HardModeSet): Promise<HardModeClient> {
  const config = loadTestConfig();
  return launchStdio({
    set,
    kind: 'onprem',
    args: destinationArgs(getHardModeConfig(config), config),
    logOn: testConnectionLogOn,
  });
}

/** The Streamable HTTP binary of `set`, its credential in the session file's headers. */
function startHttp(set: HardModeSet): Promise<HardModeClient> {
  const config = loadTestConfig();
  return launchHttp({
    set,
    kind: 'onprem',
    headers: getHardModeConfig(config).headers ?? sessionHeaders(config),
    logOn: testConnectionLogOn,
  });
}

/**
 * The enclosing suite's child: the binary `start` launches, started before
 * its cases and stopped after them. On a Node that cannot launch the runner
 * nothing is started; each case skips.
 */
function launched(
  start: () => Promise<HardModeClient>,
): () => HardModeClient | undefined {
  let server: HardModeClient | undefined;
  before(async () => {
    if (!scriptRunsSupported()) return;
    server = await start();
  });
  after(async () => {
    const ending = server;
    server = undefined;
    if (ending !== undefined) await ending.close();
  });
  return () => server;
}

/** The suite's child, when the case can run here; else it skips with the reason. */
function childHere(
  server: () => HardModeClient | undefined,
): HardModeClient | undefined {
  if (!scriptRunsSupported()) {
    skipRunningTest(SCRIPT_RUNS_UNSUPPORTED);
    return undefined;
  }
  const started = server();
  if (started === undefined) throw new Error('no server was started');
  return started;
}

/** What the child answered `tool` with `args`, as a live answer. */
async function call(
  server: HardModeClient,
  tool: string,
  args: Record<string, unknown>,
): Promise<LiveAnswer> {
  const answer: McpResult = await server.call(tool, args);
  return liveAnswerOf(answer);
}

/** The answer's JSON, or the case fails naming the step and what was answered. */
function answered(step: string, answer: LiveAnswer): unknown {
  if (answer.isError) throw new Error(`${step}: ${answer.text}`);
  return JSON.parse(answer.text);
}

// ---------------------------------------------------------------------------
// The shared classes and their reads

/** The two shared classes the script-run case names, or why not. */
function sharedClasses():
  | { classNames: [string, string] }
  | { skipped: string } {
  const key = 'script_runs.test_cases[name=outline_method_counts].params';
  const classNames = member(
    getTestCase('script_runs', 'outline_method_counts')?.params,
    'class_names',
  );
  if (!Array.isArray(classNames) || classNames.length !== 2) {
    return { skipped: `${key}.class_names does not name two classes` };
  }
  const [first, second] = classNames;
  if (
    typeof first !== 'string' ||
    first === '' ||
    typeof second !== 'string' ||
    second === ''
  ) {
    return { skipped: `${key}.class_names does not name two classes` };
  }
  return { classNames: [first.toUpperCase(), second.toUpperCase()] };
}

/**
 * The read script: `GetClass` of the class its args name, on the session
 * key they name; the source returned under the class's name.
 */
const READ_SCRIPT = `
const textOf = (answer) => answer.content[0].text;
const read = await mcp.call('GetClass', { class_name: args.name }, { session: args.session });
if (read.isError) throw new Error('GetClass ' + args.name + ': ' + textOf(read));
return { name: args.name, text: textOf(read) };
`;

/** The `RunScripts` items: the read script for each class, sessions 1 and 2. */
function readItems(classNames: readonly [string, string]) {
  return classNames.map((name, index) => ({
    script: READ_SCRIPT,
    args: { name, session: index + 1 },
  }));
}

/** What a class's source states first: its definition. */
function definitionOf(className: string): string {
  return `CLASS ${className.toUpperCase()} DEFINITION`;
}

/**
 * An item of a `RunScripts` answer: no handle, `finished` with its one read,
 * no error and no cleanup or store failure, its result the source of `own`
 * and not of `other`.
 */
function ownRead(item: unknown, own: string, other: string): void {
  const shown = JSON.stringify(item);
  assertEquals(
    {
      handle: member(item, 'handle'),
      state: member(item, 'state'),
      error: member(item, 'error'),
      calls: member(item, 'calls'),
      cleanup_failures: member(item, 'cleanup_failures'),
      store_failure: member(item, 'store_failure'),
    },
    {
      handle: undefined,
      state: 'finished',
      error: undefined,
      calls: 1,
      cleanup_failures: undefined,
      store_failure: undefined,
    },
  );
  const result = member(item, 'result');
  assert.equal(member(result, 'name'), own, shown);
  const text = member(result, 'text');
  if (typeof text !== 'string') {
    throw new Error(`the read of ${own} answered no text: ${shown}`);
  }
  const source = text.toUpperCase();
  assert.ok(source.includes(definitionOf(own)), `the read of ${own}: ${text}`);
  assert.ok(
    !source.includes(definitionOf(other)),
    `the read of ${own} is ${other}'s: ${text}`,
  );
}

/** A `RunScripts` answer of the two reads: two runs in input order, each its own class's. */
function twoOwnReads(
  answer: LiveAnswer,
  classNames: readonly [string, string],
): void {
  const runs = member(answered('RunScripts', answer), 'runs');
  if (!Array.isArray(runs) || runs.length !== 2) {
    throw new Error(`RunScripts answered no two runs: ${answer.text}`);
  }
  const [first, second] = classNames;
  const [firstRun, secondRun] = runs;
  ownRead(firstRun, first, second);
  ownRead(secondRun, second, first);
}

// ---------------------------------------------------------------------------
// The read-only case: a read, and a write refused at admission

const SUFFIX = randomBytes(2).toString('hex').toUpperCase();
/** The class the read-only script tries to create: read free before and after. */
const UNCREATED = `ZCL_MCP_TINY_RO${SUFFIX}`;

/**
 * The read-only script: the shared class read, the new name read, its
 * `CreateClass` tried, the name read again; each answer returned as it came
 * (a throw of the call, never expected, as its words).
 */
const READ_ONLY_SCRIPT = `
const shape = (answer) => ({ isError: answer.isError === true, text: answer.content.map((item) => item.text).join('\\n') });
const read = await mcp.call('GetClass', { class_name: args.shared });
const before = await mcp.call('GetClass', { class_name: args.name });
let write;
try {
  write = shape(await mcp.call('CreateClass', { class_name: args.name, package_name: '$TMP', description: 'MCP tiny-ro live case' }));
} catch (error) {
  write = { isError: true, thrown: true, text: String(error && error.message) };
}
const after = await mcp.call('GetClass', { class_name: args.name });
return { read: shape(read), before: shape(before), write, after: shape(after) };
`;

/** A step of the read-only script's result, as a live answer. */
function stepOf(result: unknown, step: string): LiveAnswer {
  const stated = member(result, step);
  const text = member(stated, 'text');
  if (typeof text !== 'string') {
    throw new Error(`the script states no ${step}: ${JSON.stringify(result)}`);
  }
  return {
    isError: member(stated, 'isError') === true,
    content: [{ type: 'text', text }],
    text,
  };
}

// ---------------------------------------------------------------------------
// The cases

liveSuite(['onprem'], 'tiny over stdio', () => {
  const server = launched(() => startStdio('tiny'));

  it('tools/list is the stdio ceiling: the script and resource tools alone', async () => {
    const child = childHere(server);
    if (child === undefined) return;
    assertEquals(await listedNames(child), [...STDIO_CEILING].sort());
  });

  it('RunScripts: two scripts, each reading another shared class through mcp.call on its own session key, answer two finished runs, each naming its own class', async () => {
    const child = childHere(server);
    if (child === undefined) return;
    const named = sharedClasses();
    if ('skipped' in named) {
      skipRunningTest(named.skipped);
      return;
    }
    const answer = await call(child, 'RunScripts', {
      runs: readItems(named.classNames),
    });
    twoOwnReads(answer, named.classNames);
  });
});

liveSuite(['onprem'], 'tiny over Streamable HTTP', () => {
  const server = launched(() => startHttp('tiny'));

  it('tools/list is the HTTP ceiling: the stdio one with SessionOpen and SessionClose', async () => {
    const child = childHere(server);
    if (child === undefined) return;
    assertEquals(await listedNames(child), [...HTTP_CEILING].sort());
  });

  it('SessionOpen, RunScripts of two reads with its state_handle, SessionClose answering closed: true', async () => {
    const child = childHere(server);
    if (child === undefined) return;
    const named = sharedClasses();
    if ('skipped' in named) {
      skipRunningTest(named.skipped);
      return;
    }
    const handle = member(
      answered('SessionOpen', await call(child, 'SessionOpen', {})),
      'state_handle',
    );
    if (typeof handle !== 'string' || handle === '') {
      throw new Error('SessionOpen answered no state_handle');
    }
    let closed: LiveAnswer;
    try {
      const answer = await call(child, 'RunScripts', {
        runs: readItems(named.classNames),
        state_handle: handle,
      });
      twoOwnReads(answer, named.classNames);
    } finally {
      closed = await call(child, 'SessionClose', { state_handle: handle });
    }
    assert.equal(
      member(answered('SessionClose', closed), 'closed'),
      true,
      closed.text,
    );
  });
});

liveSuite(['onprem'], 'tiny with --set ro over stdio', () => {
  const server = launched(() => startStdio('tiny-ro'));

  it("a script's read answers the shared class; its CreateClass is refused at admission and the name stays free", async () => {
    const child = childHere(server);
    if (child === undefined) return;
    const named = sharedClasses();
    if ('skipped' in named) {
      skipRunningTest(named.skipped);
      return;
    }
    const [shared] = named.classNames;
    const run = answered(
      'RunScripts',
      await call(child, 'RunScripts', {
        runs: [{ script: READ_ONLY_SCRIPT, args: { shared, name: UNCREATED } }],
      }),
    );
    const runs = member(run, 'runs');
    if (!Array.isArray(runs) || runs.length !== 1) {
      throw new Error(`RunScripts answered no one run: ${JSON.stringify(run)}`);
    }
    const [item] = runs;
    assertEquals(
      { state: member(item, 'state'), error: member(item, 'error') },
      { state: 'finished', error: undefined },
    );
    const result = member(item, 'result');

    // The read reaches SAP: the shared class's source.
    const read = stepOf(result, 'read');
    assert.equal(read.isError, false, read.text);
    assert.ok(
      read.text.toUpperCase().includes(definitionOf(shared)),
      `the read of ${shared}: ${read.text}`,
    );

    // The name is free before the attempt.
    const free = stepOf(result, 'before');
    assert.ok(isNotFound(free), `${UNCREATED} before: ${free.text}`);

    // The write is refused at admission: the read-only set has no
    // CreateClass, so nothing was sent.
    const write = stepOf(result, 'write');
    assert.equal(write.isError, true, write.text);
    assert.ok(
      write.text.includes('Tool CreateClass not found'),
      `CreateClass: ${write.text}`,
    );

    // Nothing was created.
    const still = stepOf(result, 'after');
    assert.ok(isNotFound(still), `${UNCREATED} after: ${still.text}`);
  });
});
