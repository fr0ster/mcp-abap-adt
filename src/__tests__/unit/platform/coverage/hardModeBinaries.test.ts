/**
 * Hard mode starts the real binaries (plan C2 Step 4c), from the build
 * (`npm run build` first), against the ADT stand-in — nothing reaches SAP.
 *
 * Per transport (stdio, Streamable HTTP), set (full, compact, tiny, tiny-ro) and kind
 * (`--system-type=onprem`, `--system-type=cloud`): the child is ready by its
 * own answer, its complete `tools/list` — every tool's name and listed
 * schema — equals what the same binary's server lists in the process
 * (`servedTools()`, with the resource providers its launcher registers,
 * so the guide tools are listed) on that kind (the data tools among them: hard mode
 * starts every child with `--enable-data-tools`, and the in-process servers
 * serve them too), and a tool call reaches the stand carrying the destination's
 * credential (stdio: its session file; HTTP: the request's headers) — on a
 * tiny binary through a script (`RunScript`), the one way its model reaches
 * a tool. Each child is stopped by `SIGTERM` and its exit awaited.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import { scriptRunsSupported } from '../../../../../script-runs/src/launch';
import { launcherStart } from '../../../../../server-runtime/src/profiles';
import { coreToolSets, toolSetNameOf } from '../../../../lib/toolSet';
import {
  type AdtStandIn,
  adtStandIn,
  basicOf,
} from '../../../helpers/adtStandIn';
import {
  SERVED_STARTS,
  type ServedTool,
  type SystemKind,
  servedTools,
  startOf,
  toolSets,
} from '../../../helpers/servedTools';
import { assertEquals } from '../../../integration/helpers/liveAssert';
import { endTestConnection } from '../../../integration/helpers/openConnections';
import { guardedTestConnection } from '../../../integration/helpers/refusalGuard';
import {
  createHardModeClient,
  type HardModeClient,
  type HardModeSet,
  launchHttp,
  launchStdio,
} from '../../../integration/helpers/testers/hardMode';

const USER = 'HARD_USER';
const PASSWORD = 'hard-password';

/** The binary each transport and set start, as `servedTools()` names it. */
const COMMANDS: Record<'stdio' | 'http', Record<HardModeSet, string>> = {
  stdio: {
    full: startOf('stdio', coreToolSets.rw),
    compact: startOf('stdio', toolSets.stdio.compact),
    tiny: startOf('stdio', coreToolSets.rw, 'tiny'),
    'tiny-ro': startOf('stdio', coreToolSets.ro, 'tiny'),
  },
  http: {
    full: startOf('http', coreToolSets.rw),
    compact: startOf('http', toolSets.http.compact),
    tiny: startOf('http', coreToolSets.rw, 'tiny'),
    'tiny-ro': startOf('http', coreToolSets.ro, 'tiny'),
  },
};

/** A tiny binary's call: a script that reaches `GetAdtTypes`. */
const SCRIPT_CALL = {
  name: 'RunScript',
  args: {
    script:
      "const answer = await mcp.call('GetAdtTypes', {}); return answer.isError ? 'error' : 'reached';",
  },
};

/** The tool each set's check calls, with arguments every kind serves. */
const CALLS: Record<
  HardModeSet,
  { name: string; args: Record<string, unknown> }
> = {
  full: { name: 'GetAdtTypes', args: {} },
  compact: {
    name: 'HandlerRead',
    args: { object_type: 'CLASS', object_name: 'ZCL_HARD_PROBE' },
  },
  tiny: SCRIPT_CALL,
  'tiny-ro': SCRIPT_CALL,
};

/**
 * A tiny Streamable HTTP binary's call: its script runs inside a long
 * session (`SessionOpen`, the call with its `state_handle`, `SessionClose`).
 */
async function inSession(launched: HardModeClient): Promise<void> {
  const opened = await launched.call('SessionOpen', {});
  assert.equal(opened.isError, false);
  const document: { state_handle?: unknown } = JSON.parse(
    opened.content.map((item) => item.text).join(''),
  );
  const handle = document.state_handle;
  assert.equal(typeof handle, 'string');
  try {
    const run = await launched.call(SCRIPT_CALL.name, {
      ...SCRIPT_CALL.args,
      state_handle: handle,
    });
    assert.equal(run.isError, false);
  } finally {
    await launched.call('SessionClose', { state_handle: handle });
  }
}

/** What the in-process servers list: every binary on onprem and cloud. */
let served: readonly ServedTool[] = [];

/** The in-process listing of one binary on one kind: name → schema. */
function projection(command: string, kind: SystemKind): Map<string, unknown> {
  return new Map(
    served
      .filter((tool) => tool.binary === command && tool.variant === kind)
      .map((tool) => [tool.name, tool.schema]),
  );
}

/**
 * The tools a launcher serves beside its registry's, derived as the
 * launchers derive them (`launcherStart`, as `stdio/launcher.ts`
 * and `http/launcher.ts` call it: the set, the profile, its transport, no
 * restriction): `UseProfile` where the switch offers any profile. The
 * in-process listings (`servedTools()`) start no launcher, so they hold
 * none of these.
 */
function launcherAdditions(command: string, kind: SystemKind): Set<string> {
  const binary = SERVED_STARTS.find((each) => each.bin === command);
  assert.ok(binary !== undefined, command);
  const start = launcherStart(
    { set: toolSetNameOf(binary.toolSet), profile: binary.profile },
    binary.toolSet,
    binary.transport,
    { dataTools: false },
    {
      resourceTools: true,
      scriptRuns: true,
      sessionKeys: 16,
      nestingDepth: 1,
      systemType: kind,
    },
    undefined,
  );
  assert.ok(!('refusal' in start));
  return new Set(start.profileSwitch === undefined ? [] : ['UseProfile']);
}

let stand: AdtStandIn;
let base: string;
let envFile: string;
let runDir: string;

/** The parent's own logon before each launch, with the destination's credential. */
const logOn = async (): Promise<void> => {
  const own = guardedTestConnection(
    { url: stand.url, client: '100', authType: 'basic', username: USER },
    new BasicAuthProvider(USER, PASSWORD),
    { kind: 'onprem' },
  );
  await own.connect();
  await endTestConnection(own);
};

before(async () => {
  served = await servedTools();
  runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hard-mode-run-'));
  process.env.MCP_ABAP_ADT_COVERAGE_RUN = runDir;
  stand = await adtStandIn();
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'hard-mode-binaries-'));
  envFile = path.join(base, 'stand.env');
  fs.writeFileSync(
    envFile,
    [
      `SAP_URL=${stand.url}`,
      'SAP_CLIENT=100',
      'SAP_AUTH_TYPE=basic',
      'SAP_CONNECTION_TYPE=http',
      `SAP_USERNAME=${USER}`,
      `SAP_PASSWORD=${PASSWORD}`,
      '',
    ].join('\n'),
  );
});

after(async () => {
  await stand.close();
  delete process.env.MCP_ABAP_ADT_COVERAGE_RUN;
  fs.rmSync(runDir, { recursive: true, force: true });
  fs.rmSync(base, { recursive: true, force: true });
});

/** The child's listing against the in-process one, then a call reaching the stand. */
async function check(
  launched: HardModeClient,
  command: string,
  kind: SystemKind,
  set: HardModeSet,
  reach: () => Promise<unknown> = () =>
    launched.call(CALLS[set].name, CALLS[set].args),
): Promise<void> {
  try {
    const listing = await launched.listTools();
    const served = new Map(
      listing.map((tool) => [tool.name, tool.inputSchema]),
    );
    const expected = projection(command, kind);
    assert.ok(expected.size > 0);
    // The registry's tools, as the in-process listing serves them, and the
    // tools the launcher adds beside them.
    assertEquals(
      [...served.keys()].sort(),
      [...expected.keys(), ...launcherAdditions(command, kind)].sort(),
    );
    for (const [name, schema] of expected) {
      assertEquals({ name, schema: served.get(name) }, { name, schema });
    }
    const from = stand.requests.length;
    await reach();
    const sent = stand.requests.slice(from);
    assert.ok(sent.length > 0);
    assert.ok(
      sent.filter((r) => r.authorization === basicOf(USER, PASSWORD)).length >
        0,
    );
  } finally {
    await launched.close();
    const child = launched.child;
    // The child has ended: an exit code or the signal that ended it.
    const ended = child?.process.exitCode ?? child?.process.signalCode;
    assert.ok(ended !== null && ended !== undefined);
  }
}

const KINDS: readonly SystemKind[] = ['onprem', 'cloud'];

for (const kind of KINDS) {
  describe(`--system-type=${kind}`, () => {
    it('the stdio binary answers initialize and a tool call reaches the stand', async () => {
      const launched = await launchStdio({
        set: 'full',
        kind,
        args: [`--env-path=${envFile}`, `--auth-broker-path=${base}`],
        logOn,
      });
      await check(launched, COMMANDS.stdio.full, kind, 'full');
    });

    it('the HTTP binary prints its listening line and an authenticated request reaches the stand', async () => {
      const launched = await launchHttp({
        set: 'full',
        kind,
        headers: {
          'x-sap-url': stand.url,
          'x-sap-client': '100',
          'x-sap-login': USER,
          'x-sap-password': PASSWORD,
        },
        logOn,
      });
      assert.ok(
        launched.child
          ?.stderr()
          .includes('[StreamableHttpServer] Server started on 127.0.0.1:'),
      );
      await check(launched, COMMANDS.http.full, kind, 'full');
    });

    it('the compact stdio binary answers initialize and a HandlerRead call reaches the stand', async () => {
      const launched = await launchStdio({
        set: 'compact',
        kind,
        args: [`--env-path=${envFile}`, `--auth-broker-path=${base}`],
        logOn,
      });
      await check(launched, COMMANDS.stdio.compact, kind, 'compact');
    });

    it('the compact HTTP binary prints its listening line and a header-authenticated HandlerRead call reaches the stand', async () => {
      const launched = await launchHttp({
        set: 'compact',
        kind,
        headers: {
          'x-sap-url': stand.url,
          'x-sap-client': '100',
          'x-sap-login': USER,
          'x-sap-password': PASSWORD,
        },
        logOn,
      });
      assert.ok(
        launched.child
          ?.stderr()
          .includes('[StreamableHttpServer] Server started on 127.0.0.1:'),
      );
      await check(launched, COMMANDS.http.compact, kind, 'compact');
    });

    for (const set of ['tiny', 'tiny-ro'] as const) {
      it(`the ${set} stdio binary lists its ceiling and a script's call reaches the stand`, {
        skip: scriptRunsSupported()
          ? false
          : 'the running Node cannot launch the runner',
      }, async () => {
        const launched = await launchStdio({
          set,
          kind,
          args: [`--env-path=${envFile}`, `--auth-broker-path=${base}`],
          logOn,
        });
        await check(launched, COMMANDS.stdio[set], kind, set);
      });

      it(`the ${set} HTTP binary lists its ceiling and a header-authenticated script's call reaches the stand`, {
        skip: scriptRunsSupported()
          ? false
          : 'the running Node cannot launch the runner',
      }, async () => {
        const launched = await launchHttp({
          set,
          kind,
          headers: {
            'x-sap-url': stand.url,
            'x-sap-client': '100',
            'x-sap-login': USER,
            'x-sap-password': PASSWORD,
          },
          logOn,
        });
        await check(launched, COMMANDS.http[set], kind, set, () =>
          inSession(launched),
        );
      });
    }
  });
}

it('an HTTP child without a system kind is not started by hard mode', async () => {
  fs.mkdirSync(path.join(base, 'sessions'), { recursive: true });
  fs.copyFileSync(envFile, path.join(base, 'sessions', 'STAND.env'));
  const config = {
    auth_broker: { paths: { service_keys_dir: base } },
    environment: { env: 'STAND.env' },
    integration_hard_mode: {
      enabled: true,
      transport: 'http',
      launch_http: true,
    },
  };
  const saved = process.env.SAP_SYSTEM_TYPE;
  delete process.env.SAP_SYSTEM_TYPE;
  const from = stand.requests.length;
  try {
    await assert.rejects(
      createHardModeClient('full', config),
      (error: unknown) =>
        error instanceof Error &&
        error.message.includes(
          'hard mode launches nothing: no system kind stated',
        ),
    );
  } finally {
    if (saved !== undefined) process.env.SAP_SYSTEM_TYPE = saved;
  }
  assert.equal(stand.requests.length, from);
});
