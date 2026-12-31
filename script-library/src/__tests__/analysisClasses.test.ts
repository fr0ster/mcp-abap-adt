/**
 * `analysis/<set>/classes.js`, run in QuickJS through script-runs' job pump
 * against the class fixture (`fixtures/analysisClasses.ts`): what it reads,
 * the resources it writes — each class's overview, definition, method
 * implementations, local and test classes, the interfaces and the index —,
 * what its overview says of each declaration and use, and that excerpt reads
 * its index. Every run of the shipped script is checked against the library's
 * answer contract by `runScript`.
 *
 * Runs in the unit suite: the script in a real QuickJS, the server a fake in
 * this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
} from '../../../script-runs/src/runner/wire';
import {
  CLASS,
  CLASS_DEFINITIONS,
  CLASS_IMPLEMENTATIONS,
  CLASS_MAIN,
  fixture,
  world,
} from '../../../src/__tests__/helpers/sourcePartsWorld';
import { parseHeader, shippedLibrary } from '../index';
import {
  ClassesServer,
  ORDER_DEFINITIONS,
  ORDER_IMPLEMENTATIONS,
  ORDER_INTERFACE,
  ORDER_MAIN,
  ORDER_TESTCLASSES,
  ServedClass,
} from './fixtures/analysisClasses';
import type { FixtureServer } from './fixtures/analysisCorpus';
import { bareText } from './fixtures/storedCode';
import { overlapOnDistinctKeys, runScript, summaryOf } from './quickjsRun';

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];

function codeOf(set: SetName, name: string): string {
  const script = shippedLibrary().scripts.find(
    (each) =>
      each.group === 'analysis' && each.set === set && each.name === name,
  );
  assert.ok(script !== undefined, `analysis/${set}/${name}.js is shipped`);
  return script.code;
}

function objectOf(value: JsonValue | undefined): JsonObject {
  assert.ok(
    value !== null &&
      value !== undefined &&
      typeof value === 'object' &&
      !Array.isArray(value),
    `an object: ${JSON.stringify(value)}`,
  );
  return value;
}

function listOf(value: JsonValue | undefined): JsonValue[] {
  assert.ok(Array.isArray(value), `a list: ${JSON.stringify(value)}`);
  return value;
}

function stringOf(value: JsonValue | undefined): string {
  assert.equal(typeof value, 'string', JSON.stringify(value));
  return String(value);
}

/** A code resource's code alone, any other text as it is. */
const codeOrText = (text: string): string =>
  text.startsWith('## ') ? bareText(text) : text;

/** The text of the resource the server holds described `description`. */
function described(server: FixtureServer, description: string): string {
  const found = server.described(description);
  assert.ok(found !== undefined, `a resource described ${description}`);
  return codeOrText(found.text);
}

/** The text the server holds at `uri`. */
function held(server: ClassesServer, uri: string): string {
  const stored = server.resources.get(uri);
  assert.ok(stored !== undefined, `${uri} is written`);
  return codeOrText(stored.text);
}

/** Lines `from`..`to` (1-based, inclusive) of a fixture text. */
const lines = (text: readonly string[], from: number, to: number): string =>
  text.slice(from - 1, to).join('\n');

/** The line of the overview that starts with `start` (after its indent). */
function lineOf(overview: string, start: string): string {
  const found = overview
    .split('\n')
    .find((line) => line.trimStart().startsWith(start));
  assert.ok(found !== undefined, `a line starting ${start}:\n${overview}`);
  return found;
}

/** The URI a line of the overview ends with. */
function uriOf(line: string): string {
  const at = line.lastIndexOf('mcp-abap://');
  assert.ok(at !== -1, line);
  return line.slice(at);
}

/** The section of the overview under `title`: its lines up to the next blank one. */
function sectionOf(overview: string, title: string): string[] {
  const all = overview.split('\n');
  const at = all.indexOf(title);
  assert.ok(at !== -1, `a section ${title}:\n${overview}`);
  const end = all.indexOf('', at);
  return all.slice(at + 1, end === -1 ? all.length : end);
}

const CLASSES = ['zcl_fix_order', 'ZCL_FIX_STORE', 'ZCL_FIX_MISSING'];

async function classesOf(
  set: SetName,
  server: ClassesServer,
  bound?: number,
): Promise<JsonObject> {
  return summaryOf(
    await runScript(
      codeOf(set, 'classes'),
      { classes: CLASSES },
      server,
      bound,
    ),
  );
}

for (const set of SETS) {
  describe(`analysis/${set}/classes.js`, () => {
    it('calls exactly the tools its header declares', async () => {
      const server = new ClassesServer();
      await classesOf(set, server);
      const header = parseHeader(codeOf(set, 'classes'));
      assert.ok(!('problems' in header), JSON.stringify(header));
      const called = [...new Set(server.calls.map((call) => call.name))].sort();
      assert.deepEqual(
        called,
        [...new Set(header.calls.map((call) => call.tool))].sort(),
      );
      // Each value the header names per tool is one the run sends, and no other.
      for (const tool of new Set(header.calls.map((call) => call.tool))) {
        // A header line names a value, or a part with its type
        // (`@calls HandlerRead outline CLASS`): a call of that part on that
        // type sends both its type and the pair.
        const named: string[] = header.calls
          .filter((call) => call.tool === tool)
          .flatMap((call) =>
            call.value === undefined
              ? []
              : [
                  call.type === undefined
                    ? call.value
                    : `${call.value} ${call.type}`,
                ],
          );
        if (named.length === 0) continue;
        const sent = new Set(
          server.calls
            .filter((call) => call.name === tool)
            .flatMap((call) => {
              const args = objectOf(call.args);
              const value = stringOf(args.object_type ?? args.action);
              const pair =
                args.part === undefined
                  ? undefined
                  : `${stringOf(args.part)} ${value}`;
              return pair !== undefined && named.includes(pair)
                ? [value, pair]
                : [value];
            }),
        );
        assert.deepEqual([...sent].sort(), [...named].sort(), tool);
      }
    });

    it('answers the resources, each class overview first, and next: the overviews and excerpt on the index', async () => {
      const server = new ClassesServer();
      const answer = await classesOf(set, server);
      const resources = listOf(answer.resources).map(objectOf);
      const holds = resources.map((each) => stringOf(each.holds));
      // Per class its overview first, then its own resources; then the interfaces and the index.
      const orderAt = holds.findIndex((line) =>
        line.startsWith('CLAS ZCL_FIX_ORDER overview'),
      );
      const storeAt = holds.findIndex((line) =>
        line.startsWith('CLAS ZCL_FIX_STORE overview'),
      );
      assert.equal(orderAt, 0, JSON.stringify(holds));
      assert.ok(storeAt > orderAt, JSON.stringify(holds));
      for (const line of holds.slice(orderAt + 1, storeAt)) {
        assert.ok(line.startsWith('CLAS ZCL_FIX_ORDER'), line);
      }
      assert.ok(
        holds.some((line) => line.startsWith('INTF ZIF_FIX_STORE')),
        JSON.stringify(holds),
      );
      // Every resource the server holds is listed, and nothing else is answered.
      assert.equal(resources.length, server.resources.size);
      assert.deepEqual(Object.keys(answer).sort(), [
        'next',
        'resources',
        'routes',
        'unread',
      ]);
      const next = listOf(answer.next).map(objectOf);
      assert.deepEqual(
        next.filter((step) => step.read !== undefined).map((step) => step.read),
        [resources[orderAt]?.uri, resources[storeAt]?.uri],
      );
      const excerpt = next.find((step) => step.run !== undefined);
      assert.equal(excerpt?.run, 'mcp-abap://library/analysis/excerpt.js');
      // A class SAP does not have is named with SAP's words; the others are read.
      assert.deepEqual(answer.unread, [
        {
          what: 'not read: CLAS/OC ZCL_FIX_MISSING',
          why: 'Resource CLASS zcl_fix_missing does not exist.',
        },
        {
          what: 'not read or not known: CLAS/OC ZCL_FIX_STORE / local definitions',
          why: 'The include could not be read.',
        },
      ]);
    });

    it('writes each unit of code as it stands in its include: the definition, each method, each local and test class', async () => {
      const server = new ClassesServer();
      await classesOf(set, server);
      const unit = (name: string) =>
        described(server, `CLAS ZCL_FIX_ORDER / ${name}: full code`);
      assert.equal(unit('definition ZCL_FIX_ORDER'), lines(ORDER_MAIN, 1, 31));
      assert.equal(unit('method CONSTRUCTOR'), lines(ORDER_MAIN, 36, 39));
      assert.equal(unit('method PLACE'), lines(ORDER_MAIN, 41, 45));
      assert.equal(unit('method NEXT_ID'), lines(ORDER_MAIN, 47, 49));
      // A local class: its definition (local definitions) and implementation (local implementations) joined.
      assert.equal(
        unit('local class LCL_COUNTER'),
        `${lines(ORDER_DEFINITIONS, 2, 5)}\n${lines(ORDER_IMPLEMENTATIONS, 1, 5)}`,
      );
      assert.equal(
        unit('test class LTCL_ORDER'),
        `${lines(ORDER_TESTCLASSES, 14, 19)}\n${lines(ORDER_TESTCLASSES, 21, 26)}`,
      );
      assert.equal(
        unit('test class LTD_STORE'),
        `${lines(ORDER_TESTCLASSES, 4, 7)}\n${lines(ORDER_TESTCLASSES, 9, 12)}`,
      );
      // What no local class covers: the deferred definition and the local friends.
      assert.equal(
        unit('other code of the test classes include'),
        lines(ORDER_TESTCLASSES, 1, 3),
      );
      assert.equal(
        server.described(
          'CLAS ZCL_FIX_ORDER / other code of the local definitions: full code',
        ),
        undefined,
        'a template comment alone is no unit',
      );
      assert.equal(
        described(server, 'INTF ZIF_FIX_ORDER / definition: full code'),
        ORDER_INTERFACE.join('\n'),
      );
    });

    it('stores each line behind its number in its include, the include named at each change', async () => {
      const server = new ClassesServer();
      await classesOf(set, server);
      const stored = (name: string) => server.described(name)?.text.split('\n');
      const numbered = (text: readonly string[], from: number, to: number) =>
        text.slice(from - 1, to).map((line, at) => `${from + at}: ${line}`);
      assert.deepEqual(stored('CLAS ZCL_FIX_ORDER / method PLACE: full code'), [
        '## ZCL_FIX_ORDER',
        ...numbered(ORDER_MAIN, 41, 45),
      ]);
      assert.deepEqual(
        stored('CLAS ZCL_FIX_ORDER / local class LCL_COUNTER: full code'),
        [
          '## ZCL_FIX_ORDER (definitions)',
          ...numbered(ORDER_DEFINITIONS, 2, 5),
          '## ZCL_FIX_ORDER (implementations)',
          ...numbered(ORDER_IMPLEMENTATIONS, 1, 5),
        ],
      );
      // Two pieces of one include: no second name, the numbers go on.
      assert.deepEqual(
        stored('CLAS ZCL_FIX_ORDER / test class LTD_STORE: full code'),
        [
          '## ZCL_FIX_ORDER (testclasses)',
          ...numbered(ORDER_TESTCLASSES, 4, 7),
          ...numbered(ORDER_TESTCLASSES, 9, 12),
        ],
      );
      assert.deepEqual(stored('INTF ZIF_FIX_ORDER / definition: full code'), [
        '## ZIF_FIX_ORDER',
        ...numbered(ORDER_INTERFACE, 1, ORDER_INTERFACE.length),
      ]);
    });

    it('states in the overview each declaration with its visibility, level and line, and the URI of each code', async () => {
      const server = new ClassesServer();
      await classesOf(set, server);
      const overview = described(
        server,
        'CLAS ZCL_FIX_ORDER / overview: declarations and code, each line with the URI of its resource',
      );
      assert.equal(
        overview.split('\n')[0],
        'CLAS ZCL_FIX_ORDER — Orders & their places',
      );
      assert.ok(overview.includes('package ZFIX_PKG'), overview);
      assert.ok(overview.includes('has unit tests'), overview);
      assert.equal(lineOf(overview, 'superclass:'), 'superclass: ZCL_FIX_BASE');
      assert.equal(
        lineOf(overview, 'friends:'),
        'friends: ZCL_FIX_STORE (one of the given classes)',
      );
      const definition = described(
        server,
        'CLAS ZCL_FIX_ORDER / definition ZCL_FIX_ORDER: full code',
      );
      assert.equal(
        held(server, uriOf(lineOf(overview, 'definition (all sections'))),
        definition,
      );
      // A structure from its BEGIN OF to its END OF; SAP's component and END are no constants of their own.
      assert.deepEqual(sectionOf(overview, 'constants:'), [
        "  public static BEGIN OF gc_state, open TYPE c LENGTH 1 VALUE 'O', closed TYPE c LENGTH 1 VALUE 'C', END OF gc_state (line 13)",
      ]);
      // A chain member alone, a comma in a literal kept, the section's visibility, the level by its keyword.
      assert.deepEqual(sectionOf(overview, 'attributes:'), [
        '  private instance mo_store TYPE REF TO zif_fix_store (line 28)',
        "  private instance mv_note TYPE string VALUE 'a, b' (line 28)",
      ]);
      assert.deepEqual(sectionOf(overview, 'types:'), [
        '  protected ty_ids TYPE STANDARD TABLE OF i WITH EMPTY KEY (line 25)',
      ]);
      assert.deepEqual(sectionOf(overview, 'events:'), [
        '  public instance placed EXPORTING VALUE(ev_id) TYPE i (line 18)',
      ]);
      // An alias with the declaration of what it names in its interface.
      assert.deepEqual(sectionOf(overview, 'aliases:'), [
        '  public place FOR zif_fix_order~place (line 11) — in ZIF_FIX_ORDER: METHODS place RAISING cx_static_check',
      ]);
      // A method's declaration without its comment; each method with the URI of its code.
      const constructorLine = lineOf(overview, 'public instance constructor');
      assert.ok(
        constructorLine.startsWith(
          '  public instance constructor IMPORTING io_store TYPE REF TO zif_fix_store (line 20) — code (4 lines): ',
        ),
        constructorLine,
      );
      assert.equal(
        held(server, uriOf(constructorLine)),
        lines(ORDER_MAIN, 36, 39),
      );
      const nextId = lineOf(overview, 'private static next_id');
      assert.equal(held(server, uriOf(nextId)), lines(ORDER_MAIN, 47, 49));
      // A method of an interface, through its alias: the interface's declaration.
      const place = lineOf(overview, 'public PLACE');
      assert.ok(
        place.startsWith(
          '  public PLACE = ZIF_FIX_ORDER~PLACE: place RAISING cx_static_check — code (5 lines): ',
        ),
        place,
      );
      assert.equal(held(server, uriOf(place)), lines(ORDER_MAIN, 41, 45));
      // Local and test classes, each with its code and its declared components.
      const counter = lineOf(overview, 'local class LCL_COUNTER');
      assert.ok(
        counter.includes('(local definitions 2-5, local implementations 1-5)'),
        counter,
      );
      assert.equal(
        held(server, uriOf(counter)),
        `${lines(ORDER_DEFINITIONS, 2, 5)}\n${lines(ORDER_IMPLEMENTATIONS, 1, 5)}`,
      );
      assert.ok(
        overview.includes(
          '    method public static next RETURNING VALUE(rv_next) TYPE i',
        ),
        overview,
      );
      assert.ok(
        lineOf(overview, 'test class LTCL_ORDER').includes(
          'CLASS ltcl_order DEFINITION FINAL FOR TESTING DURATION SHORT RISK LEVEL HARMLESS',
        ),
      );
      assert.ok(
        overview.includes(
          '    method private instance place_saves FOR TESTING',
        ),
        overview,
      );
      assert.ok(
        overview.includes(
          '    method ZIF_FIX_STORE~SAVE: save IMPORTING iv_id TYPE i',
        ),
        overview,
      );
      assert.equal(
        lineOf(overview, 'local friends of the class:'),
        '  local friends of the class: LTCL_ORDER',
      );
    });

    it('states which of the given classes each one uses and is used by, comments left out', async () => {
      const server = new ClassesServer();
      await classesOf(set, server);
      const order = described(
        server,
        'CLAS ZCL_FIX_ORDER / overview: declarations and code, each line with the URI of its resource',
      );
      const store = described(
        server,
        'CLAS ZCL_FIX_STORE / overview: declarations and code, each line with the URI of its resource',
      );
      // PLACE names ZCL_FIX_STORE in a comment only: it is not a use.
      assert.deepEqual(
        sectionOf(
          order,
          'uses among the given classes (the units that name it, or an interface of its namespace only it implements):',
        ),
        [
          '  ZCL_FIX_STORE: definition ZCL_FIX_ORDER',
          '  ZCL_FIX_STORE through ZIF_FIX_STORE: definition ZCL_FIX_ORDER, test class LTD_STORE',
        ],
      );
      assert.deepEqual(sectionOf(store, 'used by among the given classes:'), [
        '  ZCL_FIX_ORDER: definition ZCL_FIX_ORDER',
        '  ZCL_FIX_ORDER through ZIF_FIX_STORE: definition ZCL_FIX_ORDER, test class LTD_STORE',
      ]);
      // A method of an interface named IF~METHOD, with its declaration.
      const save = lineOf(store, 'public ZIF_FIX_STORE~SAVE');
      assert.ok(
        save.startsWith(
          '  public ZIF_FIX_STORE~SAVE: save IMPORTING iv_id TYPE i — code (3 lines): ',
        ),
        save,
      );
      assert.ok(
        store.includes(
          '  public static read-only gv_count TYPE i READ-ONLY (line 7)',
        ),
        store,
      );
      // SAP's 404 for an include the class lacks is no gap; another refusal is one, in SAP's words.
      assert.deepEqual(sectionOf(store, 'gaps:'), [
        '  local definitions: not read (The include could not be read.)',
      ]);
      assert.equal(order.includes('gaps:'), false, order);
    });

    it('writes an index excerpt reads: a line found with its unit, include and line', async () => {
      const server = new ClassesServer();
      const answer = await classesOf(set, server);
      const excerptStep = listOf(answer.next)
        .map(objectOf)
        .find((step) => step.run !== undefined);
      const index = stringOf(objectOf(excerptStep?.args).index);
      const found = summaryOf(
        await runScript(
          codeOf(set, 'excerpt'),
          { index, take: [{ pattern: 'lcl_counter=>next' }], format: 'lines' },
          server,
        ),
      );
      assert.equal(
        held(server, stringOf(found.excerpts_uri)),
        [
          '# CLAS ZCL_FIX_ORDER / method NEXT_ID',
          '## ZCL_FIX_ORDER',
          '48:     rv_id = lcl_counter=>next( ).',
        ].join('\n'),
      );
    });

    it('a class whose main source is not read is unread, with SAP’s words: no unit of it is written', async () => {
      const server = new ClassesServer({ ZCL_FIX_ORDER: { main: 500 } });
      const answer = await classesOf(set, server);
      assert.deepEqual(answer.unread, [
        {
          what: 'not read: CLAS/OC ZCL_FIX_ORDER',
          why: 'The include could not be read.',
        },
        {
          what: 'not read: CLAS/OC ZCL_FIX_MISSING',
          why: 'Resource CLASS zcl_fix_missing does not exist.',
        },
        {
          what: 'not read or not known: CLAS/OC ZCL_FIX_STORE / local definitions',
          why: 'The include could not be read.',
        },
      ]);
      assert.deepEqual(
        [...server.resources.values()].filter((each) =>
          each.description?.startsWith('CLAS ZCL_FIX_ORDER / '),
        ),
        [],
      );
    });

    it('a local include the outline names and SAP does not answer is a gap, its 404 too: what was read is told incomplete', async () => {
      for (const status of [404, 500]) {
        const server = new ClassesServer({
          ZCL_FIX_ORDER: { implementations: status, testclasses: status },
        });
        const answer = await classesOf(set, server);
        const incomplete = described(
          server,
          'CLAS ZCL_FIX_ORDER / local class LCL_COUNTER: incomplete code',
        );
        assert.equal(incomplete, lines(ORDER_DEFINITIONS, 2, 5));
        const index = objectOf(
          JSON.parse(
            described(server, 'CLAS ZCL_FIX_ORDER and 2 more / corpus index'),
          ),
        );
        const gaps = listOf(index.gaps)
          .map(objectOf)
          .filter((gap) => gap.object_name === 'ZCL_FIX_ORDER');
        const words =
          status === 404
            ? 'Resource does not exist.'
            : 'The include could not be read.';
        assert.deepEqual(gaps[0], {
          object_type: 'CLAS/OC',
          object_name: 'ZCL_FIX_ORDER',
          part: 'local implementations',
          code: 'include_not_read',
          message: words,
        });
        assert.deepEqual(
          gaps.map((gap) => `${stringOf(gap.part)}: ${stringOf(gap.message)}`),
          [
            `local implementations: ${words}`,
            `test classes include: ${words}`,
            'local class LCL_COUNTER: local implementations 1-5',
            'test class LTD_STORE: test classes include 4-7, test classes include 9-12',
            'test class LTCL_ORDER: test classes include 14-19, test classes include 21-26',
          ],
        );
        const units = listOf(
          objectOf(
            JSON.parse(
              described(
                server,
                'CLAS ZCL_FIX_ORDER / object ZCL_FIX_ORDER: units',
              ),
            ),
          ).units,
        ).map(objectOf);
        // A test class nothing of was read is no unit; the rest stays complete.
        assert.deepEqual(
          units.map((unit) => [unit.part, unit.complete]),
          [
            ['ZCL_FIX_ORDER', true],
            ['CONSTRUCTOR', true],
            ['NEXT_ID', true],
            ['PLACE', true],
            ['LCL_COUNTER', false],
          ],
        );
        const overview = described(
          server,
          'CLAS ZCL_FIX_ORDER / overview: declarations and code, each line with the URI of its resource',
        );
        assert.ok(
          lineOf(overview, 'test class LTCL_ORDER').endsWith(
            'its definition was not read (test classes include 14-19, test classes include 21-26) — its code was not read (see gaps)',
          ),
          overview,
        );
        assert.ok(
          lineOf(overview, 'local class LCL_COUNTER').includes(
            '— incomplete code (4 lines): ',
          ),
          overview,
        );
        assert.ok(
          listOf(answer.resources)
            .map((each) => stringOf(objectOf(each).holds))
            .some((holds) => holds.includes('its incomplete code, 4 lines')),
        );
      }
    });

    it('a method whose lines are not in the source read is named, never told as code', async () => {
      const server = new ClassesServer({
        ZCL_FIX_ORDER: { main: ORDER_MAIN.slice(0, 46) },
      });
      await classesOf(set, server);
      assert.equal(
        server.described('CLAS ZCL_FIX_ORDER / method NEXT_ID: full code'),
        undefined,
      );
      const overview = described(
        server,
        'CLAS ZCL_FIX_ORDER / overview: declarations and code, each line with the URI of its resource',
      );
      assert.deepEqual(sectionOf(overview, 'gaps:'), [
        '  method NEXT_ID: not read (main 47-49)',
      ]);
      assert.ok(
        lineOf(overview, 'private static next_id').endsWith(
          '— its code was not read (see gaps)',
        ),
      );
    });

    it('a line break at the end of a source is no line of it', async () => {
      const texts = async (macros: readonly string[]) => {
        const server = new ClassesServer({ ZCL_FIX_ORDER: { macros } });
        await classesOf(set, server);
        return [...server.resources.values()].map((each) => each.text);
      };
      const macros = [
        'DEFINE log_line.',
        '  WRITE / &1.',
        'END-OF-DEFINITION.',
      ];
      assert.deepEqual(await texts([...macros, '']), await texts(macros));
    });

    it('a unit the source read ends in keeps the lines that came, at their places; the rest is the gap', async () => {
      // Cut in NEXT_ID (47-49), then in a local class of the test include.
      for (const ending of [[], ['']]) {
        const server = new ClassesServer({
          ZCL_FIX_ORDER: { main: [...ORDER_MAIN.slice(0, 48), ...ending] },
        });
        await classesOf(set, server);
        assert.equal(
          described(
            server,
            'CLAS ZCL_FIX_ORDER / method NEXT_ID: incomplete code',
          ),
          lines(ORDER_MAIN, 47, 48),
        );
        const unit = listOf(
          objectOf(
            JSON.parse(
              described(
                server,
                'CLAS ZCL_FIX_ORDER / object ZCL_FIX_ORDER: units',
              ),
            ),
          ).units,
        )
          .map(objectOf)
          .find((each) => each.part === 'NEXT_ID');
        assert.equal(unit?.complete, false);
        assert.deepEqual(
          listOf(unit?.segments)
            .map(objectOf)
            .map((each) => [each.first_line, each.last_line, each.unit_line]),
          [[47, 48, 1]],
        );
        const overview = described(
          server,
          'CLAS ZCL_FIX_ORDER / overview: declarations and code, each line with the URI of its resource',
        );
        assert.deepEqual(sectionOf(overview, 'gaps:'), [
          '  method NEXT_ID: not read (main 49-49)',
        ]);
        assert.ok(
          lineOf(overview, 'private static next_id').includes(
            '— incomplete code (2 lines): ',
          ),
          overview,
        );
      }
    });

    it('a local class and a definition cut in the middle keep what came', async () => {
      const server = new ClassesServer({
        ZCL_FIX_ORDER: {
          main: ORDER_MAIN.slice(0, 10),
          implementations: ORDER_IMPLEMENTATIONS.slice(0, 3),
        },
      });
      await classesOf(set, server);
      assert.equal(
        described(
          server,
          'CLAS ZCL_FIX_ORDER / local class LCL_COUNTER: incomplete code',
        ),
        `${lines(ORDER_DEFINITIONS, 2, 5)}\n${lines(ORDER_IMPLEMENTATIONS, 1, 3)}`,
      );
      assert.ok(
        described(
          server,
          'CLAS ZCL_FIX_ORDER / definition ZCL_FIX_ORDER: incomplete code',
        ).endsWith(ORDER_MAIN[9] ?? '-'),
      );
      const overview = described(
        server,
        'CLAS ZCL_FIX_ORDER / overview: declarations and code, each line with the URI of its resource',
      );
      assert.ok(
        lineOf(overview, 'definition (').startsWith('definition (incomplete, '),
        overview,
      );
      assert.ok(
        sectionOf(overview, 'gaps:').includes(
          '  local class LCL_COUNTER: not read (local implementations 4-5)',
        ),
        overview,
      );
    });

    it('reads no source twice over the served outline: one read per include, each side of each block its own', async () => {
      const connection = world();
      const server = new ServedClass(connection);
      const answer = summaryOf(
        await runScript(
          codeOf(set, 'classes'),
          { classes: ['ZMCP_D1_276D_CL'] },
          server,
        ),
      );
      assert.equal(answer.unread, undefined, JSON.stringify(answer));
      const urls = connection.trace.map((each) => each.url.split('?')[0] ?? '');
      assert.deepEqual(urls.sort(), [
        CLASS_DEFINITIONS,
        CLASS_IMPLEMENTATIONS,
        `${CLASS}/objectstructure`,
        CLASS_MAIN,
      ]);
      const main = fixture('zcl_main.abap.txt').split('\n');
      const unit = (name: string) =>
        described(server, `CLAS ZMCP_D1_276D_CL / ${name}: full code`);
      assert.equal(unit('definition ZMCP_D1_276D_CL'), lines(main, 1, 7));
      assert.equal(unit('method PUB'), lines(main, 10, 13));
      assert.equal(unit('method PRIV'), lines(main, 14, 15));
      assert.equal(
        unit('local class LCL_HELPER'),
        `${lines(fixture('zcl_definitions.abap.txt').split('\n'), 3, 6)}\n${lines(
          fixture('zcl_implementations.abap.txt').split('\n'),
          2,
          6,
        )}`,
      );
    });

    it('spreads its reads over the session keys mcp.parallelCalls gives', async () => {
      const server = new ClassesServer();
      await classesOf(set, server, 3);
      const keys = new Set(server.calls.map((call) => call.session));
      assert.ok(keys.size > 1, JSON.stringify([...keys]));
      assert.ok(
        [...keys].every((key) => key >= 0 && key < 3),
        JSON.stringify([...keys]),
      );
      assert.ok(overlapOnDistinctKeys(server.calls));
      const single = new ClassesServer();
      await classesOf(set, single, 1);
      assert.deepEqual(
        [...new Set(single.calls.map((call) => call.session))],
        [0],
      );
    });
  });
}
