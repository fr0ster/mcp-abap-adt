/**
 * A script reaches a tool hidden from the model, live (script-only tools
 * spec, Live), in hard mode on either system kind: the full stdio binary is
 * started with `--script-only-actions=GetClass` (its launcher gives it the
 * owner of script runs), its `tools/list` lacks `GetClass`, and a `RunScript`
 * whose script calls `mcp.call('GetClass', …)` on a shared class answers
 * that class's source.
 *
 * The class is the first one the case `script_runs` / `outline_method_counts`
 * names (`shared_dependencies.classes`); it is only read, nothing is created.
 * Soft mode serves no child to start with that flag, so the case skips
 * there.
 *
 * `RunScript`, `StopScript` and the listing go through `livePrepare`: their
 * coverage rows belong to `scriptRuns.live.test.ts`, and `GetClass` is what
 * the script reaches, not a call of this test.
 */

import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import {
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunsSupported,
} from '../../../../script-runs/src/launch';
import { getTestDestination } from '../helpers/authHelpers';
import {
  configuredSystemKind,
  getTestCase,
  loadTestConfig,
} from '../helpers/configHelpers';
import {
  liveAnswerOf,
  liveConnection,
  livePrepare,
  liveSuite,
  useLiveRunner,
} from '../helpers/live';
import { assertEquals } from '../helpers/liveAssert';
import { skipRunningTest } from '../helpers/runningTest';
import {
  createHardModeClient,
  type HardModeClient,
  isHardModeEnabled,
} from '../helpers/testers/hardMode';
import { member, succeeded } from './ownObjects';

/** The tool the child hides from the model. */
const HIDDEN = 'GetClass';

/** The first shared class the script-run case names, or why not. */
function sharedClass(): { name: string } | { skipped: string } {
  const key = 'script_runs.test_cases[name=outline_method_counts].params';
  const names = member(
    getTestCase('script_runs', 'outline_method_counts')?.params,
    'class_names',
  );
  const first = Array.isArray(names) ? names[0] : undefined;
  if (typeof first !== 'string' || first === '') {
    return { skipped: `${key}.class_names names no class` };
  }
  return { name: first.toUpperCase() };
}

/** The script: the hidden tool called, its answer's text returned. */
function readScript(className: string): string {
  return `
const answer = await mcp.call(${JSON.stringify(HIDDEN)}, { class_name: ${JSON.stringify(className)} });
if (answer.isError) throw new Error(${JSON.stringify(HIDDEN)} + ': ' + answer.content[0].text);
return answer.content[0].text;
`;
}

liveSuite(['onprem', 'cloud'], 'Script-only tools', () => {
  let child: HardModeClient | undefined;

  before(async () => {
    if (!isHardModeEnabled() || !scriptRunsSupported()) return;
    const kind = configuredSystemKind();
    if (kind !== 'onprem' && kind !== 'cloud') {
      throw new Error(`no system this suite runs on is configured: ${kind}`);
    }
    const destination = await getTestDestination();
    if (destination === null) {
      throw new Error('the test config names no destination');
    }
    const connection = liveConnection();
    const launched = await createHardModeClient(
      'full',
      loadTestConfig(),
      [`--script-only-actions=${HIDDEN}`],
      'stdio',
    );
    child = launched;
    useLiveRunner({
      system: kind,
      user: destination.settings.username ?? '',
      connection: () => connection,
      call: async (tool, args) => liveAnswerOf(await launched.call(tool, args)),
      close: () => launched.close(),
    });
  });

  after(async () => {
    const ending = child;
    child = undefined;
    useLiveRunner(undefined);
    if (ending !== undefined) await ending.close();
  });

  it('hard mode, either system kind: a script calls GetClass, which tools/list does not offer, and gets the shared class source', async () => {
    if (!isHardModeEnabled()) {
      skipRunningTest('script-only actions need a launched server: hard mode');
      return;
    }
    if (!scriptRunsSupported()) {
      skipRunningTest(SCRIPT_RUNS_UNSUPPORTED);
      return;
    }
    const named = sharedClass();
    if ('skipped' in named) {
      skipRunningTest(named.skipped);
      return;
    }
    if (child === undefined) throw new Error('no server was started');
    const listed = (await child.listTools()).map((tool) => tool.name);
    assert.ok(listed.includes('RunScript'), 'the child offers RunScript');
    assert.ok(!listed.includes(HIDDEN), `${HIDDEN} is listed to the model`);

    const run = await livePrepare('RunScript', {
      script: readScript(named.name),
    });
    const document: unknown = JSON.parse(succeeded('RunScript', run).text);
    const handle = member(document, 'handle');
    assert.equal(typeof handle, 'string');
    try {
      assertEquals(
        {
          state: member(document, 'state'),
          error: member(document, 'error'),
          calls: member(document, 'calls'),
        },
        { state: 'finished', error: undefined, calls: 1 },
      );
      const source = member(document, 'result');
      assert.equal(typeof source, 'string');
      assert.ok(
        String(source)
          .toLowerCase()
          .includes(`class ${named.name.toLowerCase()}`),
        `the answer is not ${named.name}'s source`,
      );
    } finally {
      succeeded(
        'StopScript',
        await livePrepare('StopScript', { handle: String(handle) }),
      );
    }
  });
});
