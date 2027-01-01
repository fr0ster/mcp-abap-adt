/**
 * `analysis/classes.js`, live, on premise: the stdio binaries of core and
 * compact, each started from the build with `--set=rw --profile=read-code`
 * alone (`analysisScripts.ts`), read three classes — `ZCL_ZAA_DEVICE_FACTORY`
 * (an interface), `ZCL_ZAA_KEYBOARD` (a superclass) and SAP's
 * `CL_ABAP_TYPEDESCR` (attributes, constants, types, an abstract method).
 * Each fact is checked against a direct read of a core server with the data
 * tools:
 *
 * - each class's package is TADIR's;
 * - each class's superclass and interfaces are SEOMETAREL's (relation 2 and
 *   1), as its overview states them;
 * - each class's attributes, constants, types and method implementations
 *   are counted as SEOCOMPO / SEOCOMPODF hold them (an attribute: `CMPTYPE
 *   0`, declared 0 or 1; a constant: declared 2; a type: `CMPTYPE 3`; a
 *   method implementation: an own method (`CMPTYPE 1`) neither abstract nor
 *   an alias (SEOCOMPODF `ALIAS`), a
 *   redefinition (SEOREDEF) or a method of an interface it implements);
 * - the small answer carries the classes inline, not only the list of its
 *   resources;
 * - compact answers the same classes as core (resource URIs masked).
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
  assertResultInline,
  listOf,
  resourceJson,
  resourceText,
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

const LABEL = 'analysis classes';
const CLASSES = [
  'ZCL_ZAA_DEVICE_FACTORY',
  'ZCL_ZAA_KEYBOARD',
  'CL_ABAP_TYPEDESCR',
] as const;

interface ClassFacts {
  readonly package: string;
  readonly superclass: string;
  readonly interfaces: readonly string[];
  readonly counts: {
    readonly attributes: number;
    readonly constants: number;
    readonly types: number;
    readonly methodImplementations: number;
  };
}

async function readFacts(
  facts: ScriptServer,
): Promise<ReadonlyMap<string, ClassFacts>> {
  const list = sqlList(CLASSES);
  const tadir = await sqlRows(
    facts,
    `SELECT obj_name, devclass FROM tadir WHERE pgmid = 'R3TR' AND object = 'CLAS' AND obj_name IN ( ${list} )`,
  );
  const relations = await sqlRows(
    facts,
    `SELECT clsname, refclsname, reltype FROM seometarel WHERE clsname IN ( ${list} )`,
  );
  const components = await sqlRows(
    facts,
    `SELECT c~clsname, c~cmpname, c~cmptype, a~attdecltyp, a~mtdabstrct, a~alias FROM seocompo AS c LEFT OUTER JOIN seocompodf AS a ON a~clsname = c~clsname AND a~cmpname = c~cmpname WHERE c~clsname IN ( ${list} )`,
  );
  const redefinitions = await sqlRows(
    facts,
    `SELECT clsname, mtdname FROM seoredef WHERE clsname IN ( ${list} )`,
  );
  const implemented = relations.filter((row) => col(row, 'RELTYPE') === '1');
  const interfaceMethods =
    implemented.length === 0
      ? []
      : await sqlRows(
          facts,
          `SELECT clsname, cmpname FROM seocompo WHERE cmptype = '1' AND clsname IN ( ${sqlList(
            [...new Set(implemented.map((row) => col(row, 'REFCLSNAME')))],
          )} )`,
        );
  const classes = new Map<string, ClassFacts>();
  for (const name of CLASSES) {
    const own = components.filter(
      (row) => col(row, 'CLSNAME') === name && col(row, 'ALIAS') !== 'X',
    );
    const of = (type: string) =>
      relations
        .filter(
          (row) => col(row, 'CLSNAME') === name && col(row, 'RELTYPE') === type,
        )
        .map((row) => col(row, 'REFCLSNAME'));
    classes.set(name, {
      package: col(
        tadir.find((row) => col(row, 'OBJ_NAME') === name),
        'DEVCLASS',
      ),
      superclass: of('2')[0] ?? 'none',
      interfaces: sorted(of('1')),
      counts: {
        attributes: own.filter(
          (row) =>
            col(row, 'CMPTYPE') === '0' && col(row, 'ATTDECLTYP') !== '2',
        ).length,
        constants: own.filter(
          (row) =>
            col(row, 'CMPTYPE') === '0' && col(row, 'ATTDECLTYP') === '2',
        ).length,
        types: own.filter((row) => col(row, 'CMPTYPE') === '3').length,
        methodImplementations:
          own.filter(
            (row) =>
              col(row, 'CMPTYPE') === '1' && col(row, 'MTDABSTRCT') !== 'X',
          ).length +
          redefinitions.filter((row) => col(row, 'CLSNAME') === name).length +
          interfaceMethods.filter((row) =>
            of('1').includes(col(row, 'CLSNAME')),
          ).length,
      },
    });
  }
  return classes;
}

/** What a class's overview text states: its superclass and interfaces. */
function overviewFacts(overview: string): {
  superclass: string;
  interfaces: string[];
} {
  const lines = overview.split('\n');
  const superLine = lines.find((line) => line.startsWith('superclass: '));
  const start = lines.indexOf('interfaces:');
  const interfaces: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  ')) break;
    const name = line.trim().split(' ')[0] ?? '';
    if (name !== 'none') interfaces.push(name.toUpperCase());
  }
  return {
    superclass: (superLine ?? '').slice('superclass: '.length).trim(),
    interfaces: sorted(interfaces),
  };
}

/** The number before `what` in a resource's `holds` line, or undefined. */
function countIn(holds: string, what: string): number | undefined {
  const at = holds.indexOf(` ${what}`);
  if (at < 0) return undefined;
  const before = holds.slice(0, at).split(' ');
  return Number.parseInt(before[before.length - 1] ?? '', 10);
}

interface Ran {
  readonly result: Record<string, unknown>;
  readonly index: unknown;
  readonly overviews: ReadonlyMap<string, string>;
}

const answers = new Map<Binary, Ran>();

function classesCases(
  binary: Binary,
  facts: () => ScriptServer | undefined,
): void {
  const server = analysisServerFor(binary);
  const run = once(async () => {
    const started = server();
    const factsServer = facts();
    if (started === undefined || factsServer === undefined) return undefined;
    const want = await readFacts(factsServer);
    const result = await analysisRun(started, 'classes', {
      classes: [...CLASSES],
    });
    const indexEntry = listOf(result.resources, 'resources').find((entry) =>
      text(entry, 'holds').startsWith('the index of the'),
    );
    const index =
      indexEntry === undefined
        ? undefined
        : await resourceJson(started, member(indexEntry, 'uri'));
    const overviews = new Map<string, string>();
    for (const object of listOf(member(index, 'objects'), 'index objects')) {
      overviews.set(
        text(object, 'object_name'),
        (await resourceText(started, member(object, 'overview_uri'))).text,
      );
    }
    const ran: Ran = { result, index, overviews };
    answers.set(binary, ran);
    return { want, ...ran };
  });

  it(`${binary}: each class's package is TADIR's`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const objects = listOf(member(ran.index, 'objects'), 'index objects');
    assert.deepEqual(
      Object.fromEntries(
        CLASSES.map((name) => [
          name,
          text(
            objects.find((object) => text(object, 'object_name') === name),
            'package',
          ),
        ]),
      ),
      Object.fromEntries(
        CLASSES.map((name) => [name, ran.want.get(name)?.package]),
      ),
    );
  });

  it(`${binary}: each class's superclass and interfaces are SEOMETAREL's`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assert.deepEqual(
      Object.fromEntries(
        CLASSES.map((name) => [
          name,
          overviewFacts(ran.overviews.get(name) ?? ''),
        ]),
      ),
      Object.fromEntries(
        CLASSES.map((name) => [
          name,
          {
            superclass: ran.want.get(name)?.superclass,
            interfaces: ran.want.get(name)?.interfaces,
          },
        ]),
      ),
    );
  });

  it(`${binary}: each class's attributes, constants, types and method implementations are SEOCOMPO's`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const holdsOf = (name: string) =>
      text(
        listOf(ran.result.resources, 'resources').find((entry) =>
          text(entry, 'holds').startsWith(`CLAS ${name} overview`),
        ),
        'holds',
      );
    assert.deepEqual(
      Object.fromEntries(
        CLASSES.map((name) => {
          const holds = holdsOf(name);
          return [
            name,
            {
              attributes: countIn(holds, 'attributes'),
              constants: countIn(holds, 'constants'),
              types: countIn(holds, 'types'),
              methodImplementations: countIn(holds, 'method implementations'),
            },
          ];
        }),
      ),
      Object.fromEntries(
        CLASSES.map((name) => [name, ran.want.get(name)?.counts]),
      ),
    );
  });

  it(`${binary}: the small answer carries the classes inline`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertResultInline(
      'classes',
      ran.result,
      CLASSES.flatMap((name) => {
        const superclass = ran.want.get(name)?.superclass ?? 'none';
        return superclass === 'none' ? [name] : [name, superclass];
      }),
      [...ran.overviews.values()],
    );
  });

  if (binary === 'compact') {
    it('compact: the same classes as core', async () => {
      const ran = await run();
      if (ran === undefined) return;
      const core = answers.get('core');
      assert.ok(core !== undefined, 'core answered nothing');
      const factsOf = (answer: Ran) =>
        urisMasked({
          result: answer.result,
          index: answer.index,
          overviews: Object.fromEntries(answer.overviews),
        });
      assert.deepEqual(factsOf(ran), factsOf(core));
    });
  }
}

liveSuite(['onprem'], 'analysis: classes by name', () => {
  temporaryClassesUnchanged(LABEL);
  const facts = serverFor('core', ROUTE_FLAGS.sql);
  describe('core', () => classesCases('core', facts));
  describe('compact', () => classesCases('compact', facts));
});
