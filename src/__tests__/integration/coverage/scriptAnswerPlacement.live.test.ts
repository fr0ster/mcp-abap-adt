/**
 * A script's large answer placed into session resources, live, on premise
 * (`docs/user-guide/SCRIPT_RUNS.md`, "A large answer"): each case starts the
 * stdio binary from the build (`npm run build` first) through the live
 * harness's guarded launch (`testers/hardMode.ts`: `launchStdio`), runs one
 * inline script with `RunScript` that lists the shared package
 * (`GetPackageContents`, `detail: 'medium'`), and reads what the run
 * answered:
 *
 * - `--profile=full` with `--script-answer-max-kb=1`: the script returns
 *   `{ summary: { objects: n }, data: <the list> }`; the answer keeps the
 *   summary and its data went to session resources (`data_stored`), each
 *   resource read back with `ReadResource` and together the list the script
 *   returned;
 * - `--profile=full` with the default threshold (64 KiB): the same answer
 *   whole;
 * - `--profile=tiny` with `--script-answer-max-kb=1`: a script as a model
 *   writes one there — one `mcp.call` of `GetPackageContents`, its raw
 *   answer returned — is stored whole, the answer `data_stored` with its
 *   `shape`, and the resource read back is that raw answer.
 *
 * Each case logs the size of the script's answer (the UTF-8 bytes of its
 * JSON) in one line. Before and after the cases the suite lists the test
 * user's own `$TMP` classes named `ZCL_TMP_*` through the server's own
 * `GetPackageContents` — the `$TMP` listing shows only the logged-on user's
 * objects, so another user's `ZCL_TMP_*` classes are not in it — logs both
 * lists and asserts they are equal: the test user's own `ZCL_TMP_*` set is
 * unchanged by the cases.
 *
 * Read only: the shared package of the test config
 * (`shared_dependencies.package`); nothing is created, changed or deleted.
 * On premise only: the cases are the stdio binary on the configured
 * destination.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly, never `liveCall`; the script-run and resource tools' rows
 * are `scriptRuns.live.test.ts`'s.
 *
 * **No timer.** A call is answered by its response or ends with the child's
 * exit; a child is closed (its sessions logged off) and its exit awaited.
 */

import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import {
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunsSupported,
} from '../../../../script-runs/src/launch';
import type { McpResult } from '../../../lib/answer';
import {
  getSharedDependenciesConfig,
  loadTestConfig,
} from '../helpers/configHelpers';
import type { LaunchedServer } from '../helpers/launchedServers';
import { liveSuite } from '../helpers/live';
import { assertEquals } from '../helpers/liveAssert';
import { skipRunningTest } from '../helpers/runningTest';
import {
  destinationArgs,
  getHardModeConfig,
  type HardModeSet,
  launchStdio,
  testConnectionLogOn,
} from '../helpers/testers/hardMode';
import { member } from './ownObjects';

/** The threshold the placing cases start the server with, in KiB. */
const SMALL_KB = 1;

/** The stdio binary of `set` on the configured destination, with `extra` arguments. */
function launched(
  set: HardModeSet,
  extra: readonly string[],
): Promise<LaunchedServer> {
  const config = loadTestConfig();
  return launchStdio({
    set,
    kind: 'onprem',
    args: [...destinationArgs(getHardModeConfig(config), config), ...extra],
    logOn: testConnectionLogOn,
  });
}

/** The answer's text, or the step fails naming the tool and what was answered. */
function textOf(step: string, answer: McpResult): string {
  const text = answer.content.map((item) => item.text).join('\n');
  if (answer.isError) throw new Error(`${step}: ${text.slice(0, 2000)}`);
  return text;
}

/** The shared package of the test config, upper case, or undefined. */
function sharedPackage(): string | undefined {
  const named = member(getSharedDependenciesConfig(), 'package');
  return typeof named === 'string' && named !== ''
    ? named.toUpperCase()
    : undefined;
}

/** The UTF-8 bytes of `value`'s JSON text. */
function bytesOf(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

/** The test user's own `$TMP` classes named `ZCL_TMP_*`, sorted, as `server` lists `$TMP` (only the logged-on user's objects). */
async function temporaryClasses(server: LaunchedServer): Promise<string[]> {
  const listed: unknown = JSON.parse(
    textOf(
      'GetPackageContents $TMP',
      await server.call('GetPackageContents', {
        package_name: '$TMP',
        detail: 'medium',
        background: false,
      }),
    ),
  );
  if (!Array.isArray(listed)) {
    throw new Error('GetPackageContents $TMP answered no list');
  }
  return listed
    .map((object) => member(object, 'name'))
    .filter(
      (name): name is string =>
        typeof name === 'string' && name.startsWith('ZCL_TMP_'),
    )
    .sort();
}

/**
 * The script that splits its answer: the package listed, the list returned
 * as the data and its length as the summary.
 */
const SPLIT_SCRIPT = `
const listed = await mcp.call('GetPackageContents', { package_name: args.package, detail: 'medium' });
const text = listed.content.map((item) => item.text).join('\\n');
if (listed.isError) throw new Error('GetPackageContents: ' + text);
const objects = JSON.parse(text);
return { summary: { objects: objects.length }, data: objects };
`;

/** The script as a model writes one under tiny: one call, its raw answer returned. */
const RAW_SCRIPT = `
return await mcp.call('GetPackageContents', { package_name: args.package, detail: 'medium' });
`;

/** A `RunScript` answer, waited: `finished`, no error; its JSON document. */
async function finishedRun(
  server: LaunchedServer,
  script: string,
  pkg: string,
): Promise<unknown> {
  const run: unknown = JSON.parse(
    textOf(
      'RunScript',
      await server.call('RunScript', { script, args: { package: pkg } }),
    ),
  );
  assertEquals(
    { state: member(run, 'state'), error: member(run, 'error') },
    { state: 'finished', error: undefined },
  );
  return run;
}

/** The resources of a `data_stored`, each read back with `ReadResource` and parsed. */
async function storedParts(
  server: LaunchedServer,
  dataStored: unknown,
): Promise<unknown[]> {
  const resources = member(dataStored, 'resources');
  if (!Array.isArray(resources) || resources.length === 0) {
    throw new Error(
      `data_stored names no resource: ${JSON.stringify(dataStored)}`,
    );
  }
  const parts: unknown[] = [];
  for (const resource of resources) {
    const uri = member(resource, 'uri');
    if (typeof uri !== 'string' || uri === '') {
      throw new Error(`a stored part has no uri: ${JSON.stringify(resource)}`);
    }
    const read: unknown = JSON.parse(
      textOf(`ReadResource ${uri}`, await server.call('ReadResource', { uri })),
    );
    const text = member(read, 'text');
    if (typeof text !== 'string') {
      throw new Error(`ReadResource ${uri} answered no text`);
    }
    parts.push(JSON.parse(text));
  }
  return parts;
}

/** The package's listing as the full set's own `GetPackageContents` answers it. */
async function listing(server: LaunchedServer, pkg: string): Promise<unknown> {
  return JSON.parse(
    textOf(
      `GetPackageContents ${pkg}`,
      await server.call('GetPackageContents', {
        package_name: pkg,
        detail: 'medium',
        background: false,
      }),
    ),
  );
}

/** The case's package, when it can run here; else it skips with the reason. */
function packageHere(): string | undefined {
  if (!scriptRunsSupported()) {
    skipRunningTest(SCRIPT_RUNS_UNSUPPORTED);
    return undefined;
  }
  const pkg = sharedPackage();
  if (pkg === undefined) {
    skipRunningTest('the config names no shared_dependencies.package');
    return undefined;
  }
  return pkg;
}

/** The test user's own `$TMP` classes named `ZCL_TMP_*`, logged under `when`. */
async function logTemporaryClasses(when: string): Promise<string[]> {
  const server = await launched('full', []);
  try {
    const names = await temporaryClasses(server);
    console.log(
      `[scriptAnswerPlacement] $TMP ZCL_TMP_* of the test user (other users' not listed) ${when}: ${names.join(', ') || '(none)'}`,
    );
    return names;
  } finally {
    await server.close();
  }
}

liveSuite(['onprem'], "a script's answer placed by its size", () => {
  let before_: string[] | undefined;

  before(async () => {
    if (!scriptRunsSupported()) return;
    before_ = await logTemporaryClasses('before');
  });

  after(async () => {
    if (before_ === undefined) return;
    const after_ = await logTemporaryClasses('after');
    assertEquals(after_, before_);
  });

  it(`--script-answer-max-kb=${SMALL_KB}: { summary, data } keeps its summary, its data stored in resources ReadResource returns`, async () => {
    const pkg = packageHere();
    if (pkg === undefined) return;
    const server = await launched('full', [
      `--script-answer-max-kb=${SMALL_KB}`,
    ]);
    try {
      const expected = await listing(server, pkg);
      if (!Array.isArray(expected)) {
        throw new Error(`GetPackageContents ${pkg} answered no list`);
      }
      const whole = { summary: { objects: expected.length }, data: expected };
      const size = bytesOf(whole);
      console.log(
        `[scriptAnswerPlacement] split, threshold ${SMALL_KB} KiB, ${pkg}: answer ${size} bytes, ${expected.length} objects`,
      );
      assert.ok(
        size > SMALL_KB * 1024,
        `the answer of ${pkg} is ${size} bytes, not above ${SMALL_KB} KiB`,
      );
      const result = member(
        await finishedRun(server, SPLIT_SCRIPT, pkg),
        'result',
      );
      assertEquals(member(result, 'summary'), { objects: expected.length });
      assert.equal(member(result, 'data'), undefined, JSON.stringify(result));
      const dataStored = member(result, 'data_stored');
      assert.equal(member(dataStored, 'shape'), undefined);
      assert.equal(member(dataStored, 'refused'), undefined);
      assert.equal(member(dataStored, 'bytes'), bytesOf(expected));
      const parts = await storedParts(server, dataStored);
      assertEquals(
        parts.flatMap((part) => {
          if (!Array.isArray(part)) {
            throw new Error(
              `a stored part is no list: ${JSON.stringify(part)}`,
            );
          }
          return part;
        }),
        expected,
      );
    } finally {
      await server.close();
    }
  });

  it('the default threshold: the same answer whole', async () => {
    const pkg = packageHere();
    if (pkg === undefined) return;
    const server = await launched('full', []);
    try {
      const expected = await listing(server, pkg);
      if (!Array.isArray(expected)) {
        throw new Error(`GetPackageContents ${pkg} answered no list`);
      }
      const result = member(
        await finishedRun(server, SPLIT_SCRIPT, pkg),
        'result',
      );
      console.log(
        `[scriptAnswerPlacement] whole, default threshold, ${pkg}: answer ${bytesOf(result)} bytes, ${expected.length} objects`,
      );
      assertEquals(result, {
        summary: { objects: expected.length },
        data: expected,
      });
    } finally {
      await server.close();
    }
  });

  it(`--profile=tiny, --script-answer-max-kb=${SMALL_KB}: a raw answer returned unsplit is stored whole, data_stored with its shape`, async () => {
    const pkg = packageHere();
    if (pkg === undefined) return;
    const server = await launched('tiny', [
      `--script-answer-max-kb=${SMALL_KB}`,
    ]);
    try {
      const result = member(
        await finishedRun(server, RAW_SCRIPT, pkg),
        'result',
      );
      assertEquals(Object.keys(result as object), ['data_stored']);
      const dataStored = member(result, 'data_stored');
      const parts = await storedParts(server, dataStored);
      assert.equal(parts.length, 1, JSON.stringify(dataStored));
      const [raw] = parts;
      const size = bytesOf(raw);
      console.log(
        `[scriptAnswerPlacement] raw, tiny, threshold ${SMALL_KB} KiB, ${pkg}: answer ${size} bytes`,
      );
      assert.ok(size > SMALL_KB * 1024, `the raw answer is ${size} bytes`);
      assert.equal(member(dataStored, 'bytes'), size);
      assertEquals(member(dataStored, 'shape'), {
        type: 'object',
        keys: Object.keys(raw as object),
      });
      const content = member(raw, 'content');
      assert.ok(Array.isArray(content), JSON.stringify(raw).slice(0, 2000));
      const text = member(content[0], 'text');
      assert.equal(typeof text, 'string');
      assert.ok(Array.isArray(JSON.parse(text as string)));
    } finally {
      await server.close();
    }
  });
});
