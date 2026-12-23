/**
 * A script run's owner over RFC, live, on premise
 * (`docs/user-guide/SCRIPT_RUNS.md`, "Who a run's connection is"): each case
 * starts the stdio binary from the build (`npm run build` first) through the
 * live harness's guarded launch (`testers/hardMode.ts`: `launchStdio`) on the
 * test config's RFC destination and runs one inline script with `RunScript`:
 *
 * - `return 1` finishes: the run's connection identity was established — the
 *   destination's password-logon user, which SAP accepted at the logon, not
 *   `systeminformation`, which 7.40 answers `200` with an empty body (before
 *   the fix every run there was refused `script_owner_unknown`);
 * - `mcp.rfcCall('DDIF_FIELDINFO_GET', …)` of `T000-MANDT`, the module
 *   allowed through a config file the case writes (`rfc.allow`), answers
 *   the field.
 *
 * Only where the test config's destination is an RFC one
 * (`environment.connection_type: rfc`); else each case skips, saying so.
 * Measured on premise (BASIS 816) and legacy (SAP 7.40) over RFC
 * (2026-12-23).
 *
 * Read only: `DDIF_FIELDINFO_GET` reads the dictionary; nothing is created,
 * changed or deleted.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly, never `liveCall`; the script-run tools' rows are
 * `scriptRuns.live.test.ts`'s.
 *
 * **No timer.** A call is answered by its response or ends with the child's
 * exit; a child is closed (its sessions logged off) and its exit awaited.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { it } from 'node:test';
import {
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunsSupported,
} from '../../../../script-runs/src/launch';
import type { McpResult } from '../../../lib/answer';
import { loadTestConfig } from '../helpers/configHelpers';
import type { LaunchedServer } from '../helpers/launchedServers';
import { liveSuite } from '../helpers/live';
import { assertEquals } from '../helpers/liveAssert';
import { skipRunningTest } from '../helpers/runningTest';
import {
  destinationArgs,
  getHardModeConfig,
  launchStdio,
  testConnectionLogOn,
} from '../helpers/testers/hardMode';
import { member } from './ownObjects';

/** The stdio binary of the full set on the configured destination, with `extra` arguments. */
function launched(extra: readonly string[]): Promise<LaunchedServer> {
  const config = loadTestConfig();
  return launchStdio({
    set: 'full',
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

/** Whether the case can run here; else it skips with the reason. */
function rfcHere(): boolean {
  if (!scriptRunsSupported()) {
    skipRunningTest(SCRIPT_RUNS_UNSUPPORTED);
    return false;
  }
  const environment = member(loadTestConfig(), 'environment');
  if (member(environment, 'connection_type') !== 'rfc') {
    skipRunningTest(
      "the test config's destination is no RFC one (environment.connection_type is not rfc): the owner over RFC cannot be read here",
    );
    return false;
  }
  return true;
}

/** A `RunScript` of `script`, waited: its state, error and result. */
async function run(server: LaunchedServer, script: string) {
  const answered: unknown = JSON.parse(
    textOf('RunScript', await server.call('RunScript', { script })),
  );
  return {
    state: member(answered, 'state'),
    error: member(answered, 'error'),
    result: member(answered, 'result'),
  };
}

/** One field of T000 read over RFC: its name, table and key flag. */
const FIELD_SCRIPT = `
const { DFIES_TAB } = await mcp.rfcCall('DDIF_FIELDINFO_GET', { TABNAME: 'T000', FIELDNAME: 'MANDT' });
return DFIES_TAB.map((field) => ({ table: field.TABNAME, field: field.FIELDNAME, key: field.KEYFLAG }));
`;

liveSuite(['onprem'], "a script run's owner over RFC", () => {
  it("RunScript return 1 finishes: the owner is the RFC password logon's user", async () => {
    if (!rfcHere()) return;
    const server = await launched([]);
    try {
      assertEquals(await run(server, 'return 1'), {
        state: 'finished',
        error: undefined,
        result: 1,
      });
    } finally {
      await server.close();
    }
  });

  it('mcp.rfcCall of DDIF_FIELDINFO_GET, allowed by rfc.allow, answers T000-MANDT', async () => {
    if (!rfcHere()) return;
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-rfc-'));
    try {
      const conf = path.join(directory, 'rfc.yaml');
      fs.writeFileSync(conf, 'rfc:\n  allow:\n    - DDIF_FIELDINFO_GET\n');
      const server = await launched([`--conf=${conf}`]);
      try {
        assertEquals(await run(server, FIELD_SCRIPT), {
          state: 'finished',
          error: undefined,
          result: [{ table: 'T000', field: 'MANDT', key: 'X' }],
        });
      } finally {
        await server.close();
      }
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
