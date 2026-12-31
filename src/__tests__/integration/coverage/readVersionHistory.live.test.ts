/**
 * `workaround/read-version-history.js`, live, on premise: the stdio
 * binaries of core and compact, started from the build with the flags of
 * each route the test system serves (`workaroundScripts.ts`), read the
 * version directory of a domain (`ZAS_RATING`, DOMD: six transported
 * versions and the active one) and of a program (`ZZAA_R_ADBC`, REPS: one
 * transported version and the active one), and version 0 of each:
 *
 * - route sql (`--enable-data-tools`, the directory alone) and route
 *   temporary-class (`--allow-workaround` alone): the directory lists
 *   the versions ADT's version list lists (`GetObjectVersions`), number for
 *   number, each with ADT's request and author — version 0 the active
 *   version, the newest transported one numbered above the others;
 * - route temporary-class, `version: 0`: the domain's definition names the
 *   author of ADT's active version, and the program's code is the active
 *   source `GetProgram` reads, line for line;
 * - route sql+rfc (a REPS version over RFC) needs the RFC allow list, which
 *   the test config does not name: the case skips saying so;
 * - the answer of these small reads carries its versions inline;
 * - compact answers the same versions as core on each route, and the helper
 *   class is deleted by its run.
 *
 * Read only, except the run's own helper class in `$TMP`, created and
 * deleted by the run; `$TMP`'s `ZCL_TMP_*` classes are listed before the
 * first run and after the last and must be the same. On premise only.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { liveSuite } from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import { member } from './ownObjects';
import {
  answered,
  assertCarriedInline,
  assertHelperDeleted,
  type Binary,
  call,
  closeScriptServer,
  factsOf,
  finished,
  masked,
  NO_RFC_DESTINATION,
  once,
  ROUTE_FLAGS,
  rfcDestination,
  type ScriptServer,
  scriptRunsHere,
  serverFor,
  sorted,
  startScriptServer,
  temporaryClassesUnchanged,
  unitsOf,
} from './workaroundScripts';

const SCRIPT = 'read-version-history';

/** The objects read: the script's type, ADT's kind of it. */
const OBJECTS = [
  { name: 'ZAS_RATING', type: 'DOMD', kind: 'domain' },
  { name: 'ZZAA_R_ADBC', type: 'REPS', kind: 'program' },
] as const;

type Name = (typeof OBJECTS)[number]['name'];

interface Expected {
  /** Per object, ADT's versions as `number|request|author` (author '' where ADT names none). */
  readonly versions: ReadonlyMap<Name, readonly string[]>;
  /** Per object, the author ADT names for the active version. */
  readonly activeAuthor: ReadonlyMap<Name, string>;
  /** The program's active source, line by line. */
  readonly source: readonly string[];
}

let expected: Promise<Expected> | undefined;

function expectedOn(core: ScriptServer): Promise<Expected> {
  expected ??= (async () => {
    const versions = new Map<Name, string[]>();
    const activeAuthor = new Map<Name, string>();
    for (const { name, kind } of OBJECTS) {
      const read = answered(
        `GetObjectVersions ${kind} ${name}`,
        await call(core, 'GetObjectVersions', {
          object_type: kind,
          object_name: name,
          detail: 'medium',
        }),
      );
      const listed = member(read, 'versions');
      assert.ok(Array.isArray(listed), JSON.stringify(read));
      versions.set(
        name,
        sorted(
          listed.map(
            (version) =>
              `${Number(member(version, 'versionId'))}|${String(member(version, 'transportRequest') ?? '')}|${String(member(version, 'author') ?? '')}`,
          ),
        ),
      );
      const active: unknown = listed.find(
        (version) => Number(member(version, 'versionId')) === 0,
      );
      activeAuthor.set(name, String(member(active, 'author') ?? ''));
    }
    const program = answered(
      'GetProgram ZZAA_R_ADBC',
      await call(core, 'GetProgram', {
        program_name: 'ZZAA_R_ADBC',
        detail: 'medium',
      }),
    );
    const source = String(member(program, 'source')).split('\n');
    return { versions, activeAuthor, source };
  })();
  return expected;
}

function readFacts(): Promise<Expected> {
  if (expected === undefined) {
    throw new Error('the core sql group read no facts: it did not run');
  }
  return expected;
}

/** An answered directory as `number|request|author`, author '' where ADT names none. */
function directoryOf(
  versions: readonly unknown[],
  adt: readonly string[],
): string[] {
  const unnamed = new Set(
    adt.filter((line) => line.endsWith('|')).map((line) => line.split('|')[0]),
  );
  return sorted(
    versions.map((version) => {
      const number = String(member(version, 'version'));
      const author = unnamed.has(number)
        ? ''
        : String(member(version, 'author'));
      return `${number}|${String(member(version, 'request') ?? '')}|${author}`;
    }),
  );
}

const answers = new Map<string, unknown[]>();

function routeCases(
  binary: Binary,
  route: 'sql' | 'temporary-class',
  facts: (started: ScriptServer) => Promise<Expected>,
): void {
  const server = serverFor(binary, ROUTE_FLAGS[route]);
  for (const { name, type } of OBJECTS) {
    const run = once(async () => {
      const started = server();
      if (started === undefined) return undefined;
      const want = await facts(started);
      const result = await finished(started, SCRIPT, { name, type });
      const units = await unitsOf(started, result, 'versions');
      // One unit holds the whole directory, or the answer lists the versions.
      const versions =
        units.length === 1 && Array.isArray(units[0]) ? units[0] : units;
      answers.set(`${binary} ${route} ${name}`, versions);
      return { result, versions, want };
    });

    it(`${binary}, route ${route}: the directory of ${type} ${name} is ADT's version list`, async () => {
      const ran = await run();
      if (ran === undefined) return;
      assert.deepEqual(
        member(factsOf(ran.result), 'routes'),
        route.split('+'),
        JSON.stringify(ran.result),
      );
      const adt = ran.want.versions.get(name) ?? [];
      // The table holds the stored versions alone: the answer says first
      // that the active one is not in it, and lists every other.
      const listed =
        route === 'sql' ? adt.filter((line) => !line.startsWith('0|')) : adt;
      assert.ok(listed.length > 0, JSON.stringify(adt));
      assert.deepEqual(directoryOf(ran.versions, adt), listed);
      if (route !== 'sql') return;
      assert.equal(listed.length, adt.length - 1, JSON.stringify(adt));
      const facts_ = factsOf(ran.result);
      assert.equal(Object.keys(facts_ as object)[0], 'unread');
      const unread = member(facts_, 'unread');
      assert.ok(Array.isArray(unread), JSON.stringify(facts_));
      assert.ok(
        String(member(unread[0], 'what')).startsWith('the active version (0)'),
        JSON.stringify(unread),
      );
    });

    it(`${binary}, route ${route}: the small directory of ${name} is carried inline`, async () => {
      const ran = await run();
      if (ran === undefined) return;
      assertCarriedInline(ran.result, 'versions', ran.versions);
    });

    if (binary === 'compact') {
      it(`compact, route ${route}: the same directory of ${name} as core`, async () => {
        const ran = await run();
        if (ran === undefined) return;
        const core = answers.get(`core ${route} ${name}`);
        assert.ok(
          core !== undefined,
          `core answered nothing on route ${route}`,
        );
        assert.deepEqual(masked(ran.versions), masked(core));
      });
    }
  }

  if (route !== 'temporary-class') return;

  const domain = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const result = await finished(started, SCRIPT, {
      name: 'ZAS_RATING',
      type: 'DOMD',
      version: 0,
    });
    const [definition] = await unitsOf(started, result, 'definition');
    return { result, definition, want };
  });
  const program = once(async () => {
    const started = server();
    if (started === undefined) return undefined;
    const want = await facts(started);
    const result = await finished(started, SCRIPT, {
      name: 'ZZAA_R_ADBC',
      type: 'REPS',
      version: 0,
    });
    const code = await unitsOf(started, result, 'code');
    return { result, code, want };
  });

  it(`${binary}, route temporary-class: the program's newest stored version is read by the number the directory gives it`, async () => {
    const started = server();
    if (started === undefined) return;
    const want = await facts(started);
    const numbers = (want.versions.get('ZZAA_R_ADBC') ?? []).map((line) =>
      Number(line.split('|')[0]),
    );
    const newest = Math.max(...numbers);
    assert.ok(newest > 0, `no stored version: ${numbers.join(', ')}`);
    const result = await finished(started, SCRIPT, {
      name: 'ZZAA_R_ADBC',
      type: 'REPS',
      version: newest,
    });
    assertHelperDeleted(result, 'ZCL_TMP_RVH_');
    const [code] = await unitsOf(started, result, 'code');
    assert.equal(member(code, 'version'), newest, JSON.stringify(code));
    const lines = member(code, 'lines');
    assert.ok(Array.isArray(lines) && lines.length > 0, JSON.stringify(code));
  });

  it(`${binary}, route temporary-class: version 0 of the domain names ADT's active author`, async () => {
    const ran = await domain();
    if (ran === undefined) return;
    assertHelperDeleted(ran.result, 'ZCL_TMP_RVH_');
    const lines = member(ran.definition, 'lines');
    assert.ok(Array.isArray(lines), JSON.stringify(ran.definition));
    const author = ran.want.activeAuthor.get('ZAS_RATING') ?? '';
    assert.ok(
      lines.some((line) => String(line).includes(`Last changed: ${author}`)),
      JSON.stringify(lines),
    );
  });

  it(`${binary}, route temporary-class: version 0 of the program is GetProgram's active source`, async () => {
    const ran = await program();
    if (ran === undefined) return;
    assertHelperDeleted(ran.result, 'ZCL_TMP_RVH_');
    assert.equal(ran.code.length, 1, JSON.stringify(ran.code));
    const lines = member(ran.code[0], 'lines');
    assert.ok(Array.isArray(lines), JSON.stringify(ran.code[0]));
    assert.deepEqual(
      lines.map((line) => String(line).trimEnd()),
      ran.want.source.map((line) => line.trimEnd()),
    );
  });
}

liveSuite(
  ['onprem'],
  'read-version-history: version directories and versions',
  () => {
    temporaryClassesUnchanged(SCRIPT);
    describe('core, route sql', () => routeCases('core', 'sql', expectedOn));
    describe('compact, route sql', () =>
      routeCases('compact', 'sql', readFacts));
    describe('core, route temporary-class', () =>
      routeCases('core', 'temporary-class', readFacts));
    describe('compact, route temporary-class', () =>
      routeCases('compact', 'temporary-class', readFacts));
    describe('route sql+rfc', () => {
      for (const binary of ['core', 'compact'] as const) {
        it(`${binary}, route sql+rfc: version 0 of the program over RFC is GetProgram's source`, async () => {
          if (!scriptRunsHere()) return;
          if (!rfcDestination()) {
            skipRunningTest(NO_RFC_DESTINATION);
            return;
          }
          const started = await startScriptServer(
            binary,
            ROUTE_FLAGS.sql,
            SCRIPT,
          );
          try {
            const want = await readFacts();
            const result = await finished(started, SCRIPT, {
              name: 'ZZAA_R_ADBC',
              type: 'REPS',
              version: 0,
            });
            assert.deepEqual(
              member(factsOf(result), 'routes'),
              ['sql', 'rfc'],
              JSON.stringify(result),
            );
            const [code] = await unitsOf(started, result, 'code');
            const lines = member(code, 'lines');
            assert.ok(Array.isArray(lines), JSON.stringify(code));
            assert.equal(lines.length, want.source.length);
          } finally {
            await closeScriptServer(started);
          }
        });
      }
    });
  },
);
