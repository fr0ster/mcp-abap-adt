/**
 * The tool set each declared variant registers, read from the server as a
 * client reads it (`tools/list`, stdio over an in-memory transport): for each
 * of the four kinds of binary, the tools listed and, for the tools whose
 * members pick the API, the members their enum lists and the properties
 * their schema lists.
 *
 * The variant is the process's declared system type (`SAP_SYSTEM_TYPE`):
 * `onprem` and `legacy` read `ADT_TYPES_ONPREM`, `cloud` reads
 * `ADT_TYPES_CLOUD` (`variantToolSet.ts`); `available_in` filters beside it.
 * The fixture shows exactly which tools each variant gets.
 *
 * `WRITE_VARIANT_SURFACE=1 npm test -- src/__tests__/unit/toolSet/variantSurface.test.ts`
 * writes the fixture first (refused under CI).
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { isWriteRead, WRITE_ACTIONS, writeTypesOf } from '../../../lib/compact';
import type { ToolSetKind } from '../../../lib/toolSet';
import {
  type VariantSurface,
  variantSurface,
} from '../../helpers/fixtureRenderings';
import { repositoryRoot } from '../../helpers/repoRoot';

const FIXTURE = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'tools',
  'variant-surface.json',
);

const KINDS: readonly ToolSetKind[] = [
  'core',
  'core-ro',
  'compact',
  'compact-ro',
];

type Surface = VariantSurface;

describe('the tool set of each declared variant (WRITE_VARIANT_SURFACE=1 rewrites the fixture)', () => {
  const previous = process.env.SAP_SYSTEM_TYPE;
  let current: Surface;

  before(async () => {
    current = await variantSurface();
    if (process.env.WRITE_VARIANT_SURFACE === '1') {
      if (process.env.CI) {
        throw new Error('WRITE_VARIANT_SURFACE is refused under CI');
      }
      fs.writeFileSync(FIXTURE, `${JSON.stringify(current, null, 2)}\n`);
    }
  });

  after(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
    resetProcessLatchForTests();
  });

  const frozen = (): Surface => JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));

  it('onprem (ADT_TYPES_ONPREM) registers the fixture’s tools and members', () => {
    assert.deepStrictEqual(current.onprem, frozen().onprem);
  });

  it('cloud (ADT_TYPES_CLOUD) registers the fixture’s tools and members', () => {
    assert.deepStrictEqual(current.cloud, frozen().cloud);
  });

  it('legacy (an on-premise system: ADT_TYPES_ONPREM, available_in legacy) registers the fixture’s tools and members', () => {
    assert.deepStrictEqual(current.legacy, frozen().legacy);
  });

  it('cloud serves a program’s read, check, versions and unit run (ADT_TYPES_CLOUD), and none of its writes', () => {
    const programReads = [
      'CheckProgram',
      'GetProgram',
      'GetProgramVersionDiff',
      'GetProgramVersionSource',
      'GetProgramVersions',
      'RunProgramUnitTest',
    ];
    const programWrites = [
      'ActivateProgram',
      'CreateProgram',
      'DeleteProgram',
      'UpdateProgram',
    ];
    {
      const actual = current.cloud.core.tools;
      for (const expected of programReads) {
        assert.ok(actual.some((e) => isDeepStrictEqual(e, expected)));
      }
    }
    assert.ok(current.cloud['core-ro'].tools.includes('GetProgram'));
    for (const write of programWrites) {
      assert.ok(!current.cloud.core.tools.includes(write));
    }
    assert.ok(
      current.cloud.compact.members['HandlerRead.object_type'].includes(
        'PROGRAM',
      ),
    );
    // HandlerWrite's object_type lists the types of all its actions (the
    // deletion check reads a program on cloud too); its writes take a type
    // by action, so the table of each write action is what refuses PROGRAM.
    assert.ok(current.cloud.compact.tools.includes('HandlerWrite'));
    for (const action of WRITE_ACTIONS.filter((each) => !isWriteRead(each))) {
      assert.ok(!writeTypesOf(action, 'cloud').includes('PROGRAM'), action);
    }
  });

  it('the surface is not vacuous: every kind lists tools on onprem and cloud', () => {
    for (const environment of ['onprem', 'cloud'] as const) {
      for (const kind of KINDS) {
        assert.ok(current[environment][kind].tools.length > 10);
      }
    }
  });
});
