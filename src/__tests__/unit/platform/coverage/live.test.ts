/**
 * The platform part of the live helpers' own behaviour (plan C1 Step 4; the
 * rest: `unit/coverage/live.test.ts`), on the ADT stand-in, so nothing
 * reaches SAP: a fixture run in a node:test process of its own records a
 * key's call with its file and name path, and a liveSuite skips with its
 * reason.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import type { SapConfig } from '@mcp-abap-adt/connection';
import { createAbapConnection } from '../../../../lib/connectionFactory';
import { credentialFromDestination } from '../../../../lib/credentialSources';
import { resetSystemContextCache } from '../../../../lib/systemContext';
import { type AdtStandIn, adtStandIn } from '../../../helpers/adtStandIn';
import { setSystemContext } from '../../../helpers/processSystemContext';
import { repositoryRoot } from '../../../helpers/repoRoot';
import { stateSystemKind } from '../../../helpers/systemKind';
import {
  callLog,
  currentTestOf,
  type LiveRunner,
  resetLiveRecords,
  softRunner,
  useCurrentTest,
  useLiveRunner,
} from '../../../integration/helpers/live';
import { assertEquals } from '../../../integration/helpers/liveAssert';
import { endTestConnection } from '../../../integration/helpers/openConnections';
import { environment } from '../../runner/toolRuns';

const REPO = repositoryRoot(__dirname);
const USER = 'LIVE_USER';

let stand: AdtStandIn;
let runner: LiveRunner;
let runDir: string;
let savedKind: string | undefined;

const settingsOf = (url: string): SapConfig => ({
  url,
  client: '100',
  authType: 'basic',
  username: USER,
});

beforeEach(async (t) => {
  // These cases call the helpers as a liveSuite case does: the current test
  // set around each, as liveSuite's own hooks set it.
  if ('fullName' in t) useCurrentTest(currentTestOf(t));
  resetLiveRecords();
  // A communication batch builds its connection for the kind the
  // environment states, as a launcher's does.
  savedKind = process.env.SAP_SYSTEM_TYPE;
  stateSystemKind();
  // The responsible person a change is made for, as a host states it.
  setSystemContext({ responsible: USER });
  runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-test-'));
  process.env.MCP_ABAP_ADT_COVERAGE_RUN = runDir;
  stand = await adtStandIn();
  const connection = createAbapConnection(
    settingsOf(stand.url),
    credentialFromDestination(new BasicAuthProvider(USER, 'live-password')),
    undefined,
    undefined,
    undefined,
    'onprem',
  );
  await connection.connect();
  runner = softRunner({
    system: 'onprem',
    user: USER,
    connection,
    source: {
      settings: settingsOf(stand.url),
      credential: new BasicAuthProvider(USER, 'live-password'),
    },
  });
  useLiveRunner(runner);
});

afterEach(async () => {
  useCurrentTest(undefined);
  useLiveRunner(undefined);
  await runner.close();
  await endTestConnection(runner.connection());
  await stand.close();
  delete process.env.MCP_ABAP_ADT_COVERAGE_RUN;
  resetSystemContextCache();
  if (savedKind === undefined) delete process.env.SAP_SYSTEM_TYPE;
  else process.env.SAP_SYSTEM_TYPE = savedKind;
  fs.rmSync(runDir, { recursive: true, force: true });
});

describe('liveCall and the refusal stop', () => {
  it('liveCall inside a case records its file and name path, whatever the test then does', () => {
    // The fixture runs in a node:test process of its own, on a stub runner.
    const build = path.join(REPO, '.test-build', 'tree');
    const run = spawnSync(
      process.execPath,
      [
        '--require',
        path.join(build, 'src', '__tests__', 'helpers', 'resolvePreload.js'),
        '--test',
        path.join(
          build,
          'src',
          '__tests__',
          'unit',
          'coverage',
          '__fixtures__',
          'live',
          'keyOutcome.fixture.js',
        ),
      ],
      {
        cwd: REPO,
        encoding: 'utf8',
        env: environment({ MCP_ABAP_ADT_COVERAGE_RUN: runDir }),
      },
    );
    if (run.error !== undefined) throw run.error;
    // One case passed, one failed after its call.
    assert.equal(run.status, 1, run.stdout);
    // The call log names each call's file (its repository source path) and
    // its name path; the run's reporter joins it with the completed
    // results (runReport.test.ts).
    const file =
      'src/__tests__/unit/coverage/__fixtures__/live/keyOutcome.fixture.ts';
    assertEquals(callLog(), [
      {
        file,
        test: 'keyOutcome > cases > calls and passes',
        key: 'GetProgram',
        system: 'onprem',
      },
      {
        file,
        test: 'keyOutcome > cases > calls and then fails',
        key: 'GetClass',
        system: 'onprem',
      },
    ]);
  });

  it('a liveSuite skips with its reason: no system kind stated, or a system it does not name', () => {
    const build = path.join(REPO, '.test-build', 'tree');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-suite-skip-'));
    try {
      const reasons = [
        ['{}\n', 'no system kind stated'],
        [
          'environment:\n  system_type: cloud\n',
          'the configured system is cloud; this suite runs on onprem',
        ],
      ];
      for (const [config, reason] of reasons) {
        const configFile = path.join(dir, 'test-config.yaml');
        fs.writeFileSync(configFile, config ?? '');
        const env = environment(
          { MCP_TEST_CONFIG: configFile, MCP_ABAP_ADT_COVERAGE_RUN: runDir },
          ['SAP_SYSTEM_TYPE'],
        );
        const run = spawnSync(
          process.execPath,
          [
            '--require',
            path.join(
              build,
              'src',
              '__tests__',
              'helpers',
              'resolvePreload.js',
            ),
            '--test',
            '--test-reporter=tap',
            path.join(
              build,
              'src',
              '__tests__',
              'unit',
              'coverage',
              '__fixtures__',
              'live',
              'suiteSkips.fixture.js',
            ),
          ],
          { cwd: REPO, encoding: 'utf8', env },
        );
        if (run.error !== undefined) throw run.error;
        assert.equal(run.status, 0, run.stdout);
        assert.ok(run.stdout.includes('# SKIP'), run.stdout);
        assert.ok(run.stdout.includes(reason ?? ''), run.stdout);
        // Skipped before its case: no call, nothing sent.
        assert.equal(run.stdout.includes('the case ran'), false);
      }
      assertEquals(callLog(), []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
