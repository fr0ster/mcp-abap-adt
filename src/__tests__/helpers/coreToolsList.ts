/**
 * Core's frozen `tools/list` (scope rule D10 of the compact regroup): where
 * each start's record lives, and how a start is compared with it. The guard
 * itself is `coreToolsListFrozen.test.ts`, which also records the files;
 * the compact matrix (`compactGroupsMatrix.test.ts`, item 8) asks the same
 * question of every start it makes.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  type Digested,
  type Frozen,
  firstDifference,
  recordOf,
} from './listedTools';
import { repositoryRoot } from './repoRoot';

/** The profiles, sets and system kinds of the matrix every start is made over (with `TRANSPORTS`). */
export const MATRIX_PROFILES = [
  'full',
  'tiny',
  'read-code',
  'model',
  'changes',
  'quality',
  'development',
  'support',
  'debug',
] as const;
export const MATRIX_SETS = ['ro', 'rw'] as const;
export const MATRIX_KINDS = ['onprem', 'cloud'] as const;

/** Where core's records are. */
export const CORE_TOOLS_LIST_DIRECTORY = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'tools',
  'core-tools-list',
);

/** The record of one core start. */
export const coreToolsListFile = (
  profile: string,
  set: string,
  kind: string,
  transport: string,
): string =>
  path.join(
    CORE_TOOLS_LIST_DIRECTORY,
    `${profile}-${set}-${kind}-${transport}.json`,
  );

/**
 * How the core start `now` differs from its record `file`: the first tool
 * and field that changed; `undefined`, none. A record that lists no tool
 * fails: it proves nothing.
 */
export function coreDifference(
  now: readonly Frozen[],
  file: string,
  where: string,
): string | undefined {
  const was: Digested = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(was.tools.length > 0, `${where}: the fixture lists no tool`);
  return firstDifference(recordOf(now), was);
}
