/**
 * `analysis/development.js`, live, on premise: the stdio binaries of core
 * and compact, each started from the build with `--set=rw
 * --profile=read-code` alone (`analysisScripts.ts`), compute the development
 * of the report `PROG ZZAA_R_ADOBE_FORM` given as `root` alone, so every
 * default of the script's contract applies. Each fact is checked against a
 * direct read of a core server with the data tools:
 *
 * - the root's package (TADIR) is one of the development's packages;
 * - the packages are, as the contract defines the default, the top package
 *   above the root's package with every package below it (TDEVC's
 *   `PARENTCL`, walked up from the root's package and down from the top);
 * - every own and enhancement member that names its package names one of
 *   those packages (the contract promises no package for a member a request
 *   lists);
 * - the transports hold every request of the root's version history (VRSD);
 * - the namespace is the root's (`Z`);
 * - the answer names each thing it could not read and says first that it
 *   is incomplete;
 * - compact answers the same development as core (resource URIs masked,
 *   lists compared as sets).
 *
 * The inline rule is not checked: the development's resource is far above
 * the server's answer bound.
 *
 * Read only: nothing created; `$TMP`'s `ZCL_TMP_*` classes are listed before
 * the first run and after the last and must be the same. On premise only.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { liveSuite } from '../helpers/live';
import {
  analysisRun,
  analysisServerFor,
  assertNamesGaps,
  assertSaysIncompleteFirst,
  listOf,
  ROOT,
  resourceJson,
  sqlList,
  text,
  urisMasked,
} from './analysisScripts';
import { member } from './ownObjects';
import {
  type Binary,
  col,
  once,
  ROUTE_FLAGS,
  type ScriptServer,
  serverFor,
  sorted,
  sqlRows,
  temporaryClassesUnchanged,
} from './workaroundScripts';

const LABEL = 'analysis development';

interface Facts {
  readonly rootPackage: string;
  readonly top: string;
  readonly packages: readonly string[];
  readonly transports: readonly string[];
}

const developments = new Map<
  Binary,
  { result: Record<string, unknown>; development: unknown }
>();

async function readFacts(facts: ScriptServer): Promise<Facts> {
  const tadir = await sqlRows(
    facts,
    `SELECT devclass FROM tadir WHERE pgmid = 'R3TR' AND object = '${ROOT.type}' AND obj_name = '${ROOT.name}'`,
  );
  const rootPackage = col(tadir[0], 'DEVCLASS');
  assert.ok(rootPackage !== '', `TADIR names no package of ${ROOT.name}`);
  // Up: the parent of each package, to the one without a parent.
  let top = rootPackage;
  for (;;) {
    const rows = await sqlRows(
      facts,
      `SELECT parentcl FROM tdevc WHERE devclass = '${top}'`,
    );
    const parent = col(rows[0], 'PARENTCL');
    if (parent === '') break;
    top = parent;
  }
  // Down: every package below the top, level by level.
  const packages = new Set([top]);
  let level = [top];
  while (level.length > 0) {
    const rows = await sqlRows(
      facts,
      `SELECT devclass FROM tdevc WHERE parentcl IN ( ${sqlList(level)} )`,
    );
    level = rows
      .map((row) => col(row, 'DEVCLASS'))
      .filter((name) => !packages.has(name));
    for (const name of level) packages.add(name);
  }
  const versions = await sqlRows(
    facts,
    `SELECT korrnum FROM vrsd WHERE objtype = 'REPS' AND objname = '${ROOT.name}'`,
  );
  return {
    rootPackage,
    top,
    packages: sorted(packages),
    transports: sorted(
      new Set(
        versions
          .map((row) => col(row, 'KORRNUM'))
          .filter((name) => name !== ''),
      ),
    ),
  };
}

function developmentCases(
  binary: Binary,
  facts: () => ScriptServer | undefined,
): void {
  const server = analysisServerFor(binary);
  const run = once(async () => {
    const started = server();
    const factsServer = facts();
    if (started === undefined || factsServer === undefined) return undefined;
    const want = await readFacts(factsServer);
    const result = await analysisRun(started, 'development', { root: ROOT });
    const development = await resourceJson(started, result.development_uri);
    developments.set(binary, { result, development });
    return { want, result, development };
  });

  const scope = (development: unknown) => member(development, 'development');

  it(`${binary}: the root's package (TADIR) is one of its packages`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assert.ok(
      listOf(member(scope(ran.development), 'packages'), 'packages').includes(
        ran.want.rootPackage,
      ),
      `${ran.want.rootPackage} is not among its packages`,
    );
  });

  it(`${binary}: its packages are the top package above the root's package with every package below it (TDEVC)`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assert.deepEqual(
      sorted(
        listOf(member(scope(ran.development), 'packages'), 'packages').map(
          String,
        ),
      ),
      ran.want.packages,
      `the top package is ${ran.want.top}`,
    );
  });

  it(`${binary}: every own and enhancement member that names its package names one of its packages`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const packages = new Set(
      listOf(member(scope(ran.development), 'packages'), 'packages').map(
        String,
      ),
    );
    const outside = listOf(member(ran.development, 'members'), 'members')
      .filter((item) => {
        const kind = text(item, 'kind');
        return (
          (kind === 'own' || kind === 'enhancement') &&
          text(item, 'package') !== '' &&
          !packages.has(text(item, 'package'))
        );
      })
      .map(
        (item) =>
          `${text(item, 'object_type')} ${text(item, 'object_name')} (${text(item, 'package')})`,
      );
    assert.deepEqual(outside, []);
  });

  it(`${binary}: its transports hold every request of the root's version history (VRSD)`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const transports = listOf(
      member(scope(ran.development), 'transports'),
      'transports',
    ).map(String);
    assert.deepEqual(
      ran.want.transports.filter((request) => !transports.includes(request)),
      [],
    );
  });

  it(`${binary}: its namespace is the root's`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assert.equal(member(scope(ran.development), 'namespace'), 'Z');
  });

  it(`${binary}: the answer names each thing it could not read`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertNamesGaps(
      'development',
      ran.result,
      listOf(member(ran.development, 'gaps'), 'gaps'),
    );
  });

  it(`${binary}: the answer says first that it is incomplete`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertSaysIncompleteFirst(
      'development',
      ran.result,
      listOf(member(ran.development, 'gaps'), 'gaps'),
    );
  });

  if (binary === 'compact') {
    it('compact: the same development as core', async () => {
      const ran = await run();
      if (ran === undefined) return;
      const core = developments.get('core');
      assert.ok(core !== undefined, 'core answered nothing');
      const factsOf = (answer: {
        result: Record<string, unknown>;
        development: unknown;
      }) => ({
        result: urisMasked(answer.result),
        packages: sorted(
          listOf(member(scope(answer.development), 'packages'), 'packages').map(
            String,
          ),
        ),
        namespace: member(scope(answer.development), 'namespace'),
        transports: sorted(
          listOf(
            member(scope(answer.development), 'transports'),
            'transports',
          ).map(String),
        ),
        members: sorted(
          listOf(member(answer.development, 'members'), 'members').map(
            (item) =>
              `${text(item, 'kind')} ${text(item, 'object_type')} ${text(item, 'object_name')} ${text(item, 'package')}`,
          ),
        ),
        gaps: urisMasked(member(answer.development, 'gaps')),
      });
      assert.deepEqual(factsOf(ran), factsOf(core));
    });
  }
}

liveSuite(['onprem'], 'analysis: development of a root', () => {
  temporaryClassesUnchanged(LABEL);
  const facts = serverFor('core', ROUTE_FLAGS.sql);
  describe('core', () => developmentCases('core', facts));
  describe('compact', () => developmentCases('compact', facts));
});
