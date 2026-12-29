/**
 * Core's `tools/list` carries no `outputSchema` (owner, 2026-12-29): with
 * `--structured-content` on, every core profile × set (`ro`, `rw`) × system
 * kind × transport lists its tools without one — before, the analysis
 * profile's ten structured tools carried about 96 KB of it. The structured
 * answers themselves are still sent (`dataToolsAtStart.test.ts`,
 * `frame.test.ts`). Starts use a deferred logon against the local ADT
 * stand-in: nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { coreToolSets } from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import {
  MATRIX_KINDS as KINDS,
  MATRIX_PROFILES as PROFILES,
  MATRIX_SETS as SETS,
} from '../../helpers/coreToolsList';
import { startHttp, startStdio, TRANSPORTS } from '../../helpers/listedTools';

let standIn: AdtStandIn;
const savedEnv = { ...process.env };

before(async () => {
  standIn = await adtStandIn();
});
after(async () => {
  await standIn.close();
});
beforeEach(() => {
  resetProcessLatchForTests();
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('SAP_') || name.startsWith('MCP_')) {
      delete process.env[name];
    }
  }
});
afterEach(() => {
  process.env = { ...savedEnv };
});

describe('core lists no output schema, structured content on', () => {
  for (const profile of PROFILES) {
    for (const set of SETS) {
      for (const kind of KINDS) {
        for (const transport of TRANSPORTS) {
          const where = `${profile} ${set} ${kind} ${transport}`;
          it(`${where} lists no tool with an outputSchema`, async () => {
            const argv = [
              `--system-type=${kind}`,
              `--set=${set}`,
              `--profile=${profile}`,
              '--structured-content',
            ];
            const started =
              transport === 'stdio'
                ? await startStdio(coreToolSets, argv)
                : await startHttp(coreToolSets, argv, standIn.url);
            try {
              assert.ok(
                started.client !== undefined,
                started.stderr.join('\n'),
              );
              const { tools } = await started.client.listTools();
              assert.ok(
                tools.length > 0,
                'a start that lists nothing proves nothing',
              );
              assert.deepEqual(
                tools
                  .filter((tool) => tool.outputSchema !== undefined)
                  .map((tool) => tool.name),
                [],
                `${where}: core listed an output schema`,
              );
            } finally {
              await started.stop();
            }
          });
        }
      }
    }
  }
});
