/**
 * Compact's `tools/list`, recorded (compact regroup, task 9 on).
 *
 * The compact set is regrouped task by task; each task states what it changes
 * in the compact `tools/list` by recording it again, and a task that means to
 * change nothing there proves it against this record. For each profile × set
 * (`ro`, `rw`) × system kind (`onprem`, `cloud`) × transport (`stdio`,
 * `http`) it holds the ordered tool names and a sha256 of each tool's
 * description, input schema and annotations, each as `tools/list` serialises
 * it, in `tests/fixtures/tools/compact-tools-list/`, and compares every start
 * with it. A difference names the first tool and field that changed.
 *
 * `WRITE_COMPACT_TOOLS_LIST=1` records the fixtures again, deliberately, when
 * a task changes what compact serves; refused under CI. Starts use a deferred
 * logon against the local ADT stand-in: nothing leaves the machine.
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
import { compactToolSetsOf } from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import {
  type Digested,
  firstDifference,
  listed,
  recordOf,
  TRANSPORTS,
} from '../../helpers/listedTools';
import { repositoryRoot } from '../../helpers/repoRoot';

const PROFILES = [
  'full',
  'tiny',
  'read-code',
  'model',
  'changes',
  'quality',
  'support',
  'debug',
  'development',
];
const SETS = ['ro', 'rw'] as const;
const KINDS = ['onprem', 'cloud'] as const;

const compactSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});

const DIRECTORY = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'tools',
  'compact-tools-list',
);
const writing = process.env.WRITE_COMPACT_TOOLS_LIST === '1';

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

describe('compact tools/list is as recorded (profile × set × kind × transport)', () => {
  for (const profile of PROFILES) {
    for (const set of SETS) {
      for (const kind of KINDS) {
        for (const transport of TRANSPORTS) {
          const where = `${profile} ${set} ${kind} ${transport}`;
          it(`${where} lists what was recorded`, async () => {
            const now = await listed(
              compactSets,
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
              `${where}: compact's tools/list differs from its record (record it again with WRITE_COMPACT_TOOLS_LIST=1 only where the task means to change it)`,
            );
          });
        }
      }
    }
  }
});
