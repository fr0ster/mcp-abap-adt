/**
 * Core's `tools/list`, frozen (scope rule D10 of the compact regroup).
 *
 * The compact set is regrouped from 55 tools to 14; core must not move by one
 * byte. This records, for each core profile × set (`ro`, `rw`) × system kind
 * (`onprem`, `cloud`) × transport (`stdio`, `http`), the exact `tools/list` —
 * the ordered tool names and a sha256 of each tool's description, input
 * schema and annotations, each as `tools/list` serialises it — in
 * `tests/fixtures/tools/core-tools-list/`, and compares every start with it.
 * A difference names the first tool and field that changed.
 *
 * `WRITE_CORE_TOOLS_LIST=1` records the fixtures (and the compact baseline
 * sizes in `tests/fixtures/tools/compact-sizes-before.json`, a reference for the
 * end of the regroup); refused under CI. Starts use a deferred logon against the
 * local ADT stand-in: nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  compactToolSetsOf,
  coreToolSets,
  type ToolSets,
} from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import {
  type Digested,
  firstDifference,
  listed,
  recordOf,
  TRANSPORTS,
} from '../../helpers/listedTools';
import { repositoryRoot } from '../../helpers/repoRoot';

const PROFILES = ['full', 'tiny', 'analysis', 'development', 'support'];
const SETS = ['ro', 'rw'] as const;
const KINDS = ['onprem', 'cloud'] as const;

const compactSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});

const FIXTURES = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'tools',
);
const DIRECTORY = path.join(FIXTURES, 'core-tools-list');
const SIZES = path.join(FIXTURES, 'compact-sizes-before.json');
const writing = process.env.WRITE_CORE_TOOLS_LIST === '1';

// ---------------------------------------------------------------- starting --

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

const fileOf = (
  profile: string,
  set: string,
  kind: string,
  transport: string,
): string =>
  path.join(DIRECTORY, `${profile}-${set}-${kind}-${transport}.json`);

describe('core tools/list is frozen (profile × set × kind × transport)', () => {
  for (const profile of PROFILES) {
    for (const set of SETS) {
      for (const kind of KINDS) {
        for (const transport of TRANSPORTS) {
          const where = `${profile} ${set} ${kind} ${transport}`;
          it(`${where} lists what was recorded`, async () => {
            const now = await listed(
              coreToolSets,
              transport,
              kind,
              set,
              profile,
              standIn.url,
            );
            assert.ok(
              now.length > 0,
              'a start that lists nothing proves nothing',
            );
            const file = fileOf(profile, set, kind, transport);
            if (writing) {
              assert.equal(process.env.CI, undefined, 'refused under CI');
              fs.mkdirSync(DIRECTORY, { recursive: true });
              fs.writeFileSync(
                file,
                `${JSON.stringify(recordOf(now), undefined, 1)}\n`,
              );
              return;
            }
            const was: Digested = JSON.parse(fs.readFileSync(file, 'utf8'));
            assert.ok(
              was.tools.length > 0,
              `${where}: the fixture lists no tool`,
            );
            assert.equal(
              firstDifference(recordOf(now), was),
              undefined,
              `${where}: core's tools/list moved`,
            );
          });
        }
      }
    }
  }

  // A write-only step: registered only when recording, so no run can pass it vacuously.
  if (writing)
    it('records the compact baseline sizes (reference only)', async () => {
      assert.equal(process.env.CI, undefined, 'refused under CI');
      const sizes: Record<string, number> = {};
      for (const profile of PROFILES) {
        for (const set of SETS) {
          for (const kind of KINDS) {
            const now = await listed(
              compactSets,
              'stdio',
              kind,
              set,
              profile,
              standIn.url,
            );
            sizes[`${profile} ${set} ${kind}`] = now.reduce(
              (sum, tool) =>
                sum +
                Buffer.byteLength(tool.name) +
                Buffer.byteLength(tool.description ?? '') +
                Buffer.byteLength(JSON.stringify(tool.inputSchema)),
              0,
            );
          }
        }
      }
      fs.writeFileSync(SIZES, `${JSON.stringify(sizes, undefined, 2)}\n`);
    });
});
