/**
 * How the corpus reads programs in many includes, in each set, over the
 * served reads: the sources of a large one go over every key, each once; a
 * small one is read in the requests one key sends; what is stored is the
 * same on one key. An include holding a unit (a FORM) comes whole with the
 * units outline (`include_texts`) and is not read again, so the programs
 * whose reads are counted here hold none; one that does is read in its
 * outline alone, and stores what it stores when the outline carries no
 * include.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, SAP played by a
 * connection in this process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import {
  FixtureServer,
  isStoreCall,
  type RecordedCall,
} from './fixtures/analysisCorpus';
import { largePrograms } from './fixtures/largeProgram';
import {
  arg,
  codeOf,
  listOf,
  objectOf,
  resourceOf,
  SETS,
  type SetName,
} from './parallelFixture';
import {
  canonical,
  canonicalResources,
  runScript,
  summaryOf,
} from './quickjsRun';

type Programs = Parameters<typeof largePrograms>[0];

const KEYS = 16;

/** A store that refuses the write of the code of the include `refused` names. */
class RefusingServer extends FixtureServer {
  constructor(
    connection: ConstructorParameters<typeof FixtureServer>[0],
    private readonly refused: string,
  ) {
    super(connection);
  }

  override async served(
    name: string,
    args: JsonValue,
    session: number,
  ): ReturnType<FixtureServer['served']> {
    const description = (args as JsonObject).description;
    if (
      isStoreCall(name, args, 'write') &&
      typeof description === 'string' &&
      description.includes(`/ declarations ${this.refused}:`)
    )
      return {
        isError: true,
        content: [{ type: 'text', text: 'the store refused it' }],
      };
    return super.served(name, args, session);
  }
}

/**
 * The served reads with the units outline carrying no include
 * (`include_texts` taken out of its text and its structured part): the
 * server before the outline carried them.
 */
/** `value` when it is a JSON object, else undefined. */
function objectIn(value: JsonValue | undefined): JsonObject | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined;
}

/** `record` without its `include_texts`. */
function uncarried(record: JsonObject): JsonObject {
  const { include_texts: _carried, ...rest } = record;
  return rest;
}

class CarryingNothing extends FixtureServer {
  override async served(
    name: string,
    args: JsonValue,
    session: number,
  ): Promise<McpResult> {
    const answer = await super.served(name, args, session);
    if (name !== 'GetObjectOutline' && name !== 'HandlerRead') return answer;
    const content = answer.content.map((entry) => {
      const text = objectIn(entry)?.text;
      if (typeof text !== 'string' || !text.startsWith('{')) return entry;
      return {
        ...objectIn(entry),
        text: JSON.stringify(uncarried(JSON.parse(text))),
      };
    });
    const inner = objectIn(answer.structuredContent?.answer);
    const data = objectIn(inner?.data);
    if (inner === undefined || data === undefined)
      return { ...answer, content };
    return {
      ...answer,
      content,
      structuredContent: {
        ...answer.structuredContent,
        answer: { ...inner, data: uncarried(data) },
      },
    };
  }
}

async function corpusOf(
  set: SetName,
  programs: Programs,
  bound = KEYS,
  served: typeof FixtureServer | string = FixtureServer,
) {
  const { connection, includes } = largePrograms(programs);
  const server =
    typeof served === 'string'
      ? new RefusingServer(connection, served)
      : new served(connection);
  const args: JsonObject = {
    objects: programs.map(({ name }) => ({ type: 'PROG', name })),
  };
  const answer = summaryOf(
    await runScript(codeOf(set, 'corpus'), args, server, bound),
  );
  return { server, includes, answer };
}

/** The name of the include a call reads, undefined for any other call. */
const includeOf = (call: RecordedCall): string | undefined => {
  const name = arg(call, 'include_name');
  return typeof name === 'string' ? name : undefined;
};

/** The program a call reads: its outline, its source or its metadata. */
const programOf = (call: RecordedCall): string | undefined => {
  // HandlerRead names an include object_name too: that one is includeOf's.
  if (call.name === 'HandlerRead' && arg(call, 'object_type') === 'INCLUDE') {
    return undefined;
  }
  const name =
    call.name === 'GetObjectOutline' || call.name === 'HandlerRead'
      ? arg(call, 'object_name')
      : arg(call, 'program_name');
  return typeof name === 'string' ? name : undefined;
};

/** Whether a call sends what its key recorded. */
const sends = (call: RecordedCall): boolean =>
  call.name === 'ExecuteReadEnvelope' ||
  (call.name === 'HandlerBatch' && arg(call, 'action') === 'end');

/** What each key read of the calls `pick` names, by key. */
function byKey(
  calls: readonly RecordedCall[],
  pick: (call: RecordedCall) => string | undefined,
): Map<number, string[]> {
  const found = new Map<number, string[]>();
  for (const call of calls) {
    const name = pick(call);
    if (name === undefined) continue;
    found.set(call.session, [...(found.get(call.session) ?? []), name]);
  }
  return found;
}

for (const set of SETS) {
  describe(`analysis/${set}: programs in many includes`, () => {
    it('the sources of a large one go over every key evenly, each read once', async () => {
      const { server, includes } = await corpusOf(set, [
        { name: 'ZLARGE', includes: 300, forms: 0 },
      ]);
      const read = byKey(server.calls, includeOf);
      assert.equal(read.size, KEYS);
      // Its own source and its metadata go with them.
      const counts = [...read.values()].map((names) => names.length);
      assert.ok(Math.max(...counts) - Math.min(...counts) <= 2, `${counts}`);
      assert.deepEqual([...read.values()].flat().sort(), [...includes].sort());
      assert.equal(server.calls.filter(sends).length, KEYS);
    });

    it('what is stored is what one key stores', async () => {
      const programs = [
        { name: 'ZSMALL', includes: 3 },
        { name: 'ZLARGE', includes: 120, forms: 2 },
      ];
      const [wide, narrow] = [
        await corpusOf(set, programs),
        await corpusOf(set, programs, 1),
      ];
      assert.deepEqual(
        {
          answer: canonical(wide.server.resources, wide.answer),
          resources: canonicalResources(wide.server.resources),
        },
        {
          answer: canonical(narrow.server.resources, narrow.answer),
          resources: canonicalResources(narrow.server.resources),
        },
      );
    });

    it('a small one is read on one key: its outline, then its sources in one request', async () => {
      const { server, includes } = await corpusOf(set, [
        { name: 'ZSMALL', includes: 2 * KEYS - 3, forms: 0 },
      ]);
      assert.deepEqual([...byKey(server.calls, includeOf)], [[0, includes]]);
      assert.equal(server.calls.filter(sends).length, 1);
      assert.deepEqual(byKey(server.calls, programOf).get(0), [
        'ZSMALL',
        'ZSMALL',
        'ZSMALL',
      ]);
    });

    it('a few times as many sources as keys: each key it reads them on gets as many as the run has keys', async () => {
      const { server, includes } = await corpusOf(set, [
        { name: 'ZMIDDLE', includes: 3 * KEYS - 2, forms: 0 },
      ]);
      const read = byKey(server.calls, includeOf);
      assert.equal(read.size, 3);
      assert.deepEqual([...read.values()].flat().sort(), [...includes].sort());
    });

    it('more objects than keys: each outline once, the sources of all together over every key', async () => {
      const programs = Array.from({ length: KEYS + 1 }, (_each, at) => ({
        name: `ZMANY${String(at).padStart(2, '0')}`,
        includes: 2,
        forms: 0,
      }));
      const { server, includes } = await corpusOf(set, programs);
      const outlines = server.calls
        .filter(
          (call) =>
            call.name === 'GetObjectOutline' ||
            (call.name === 'HandlerRead' && arg(call, 'part') === 'outline'),
        )
        .map(programOf);
      assert.deepEqual(
        outlines.sort(),
        programs.map(({ name }) => name),
      );
      assert.equal(byKey(server.calls, includeOf).size, KEYS);
      assert.equal(
        [...byKey(server.calls, includeOf).values()].flat().length,
        includes.length,
      );
    });

    it('every kind of dynamic call is a candidate, a static one none', async () => {
      const { server, answer } = await corpusOf(set, [
        {
          name: 'ZDYNAMIC',
          includes: 1,
          body: [
            '  CALL FUNCTION lv_function.',
            '  CALL METHOD (lv_class)=>run.',
            '  PERFORM (lv_form) IN PROGRAM zother.',
            '  SUBMIT (lv_report) AND RETURN.',
            '  CREATE OBJECT lo_any TYPE (lv_class).',
            '  CREATE OBJECT lo_known TYPE zcl_known.',
            "  CALL FUNCTION 'Z_KNOWN'.",
          ],
        },
      ]);
      const candidates = listOf(
        resourceOf(server, answer, 'candidates_uri').candidates,
      ).map((each) => objectOf(each).kind);
      assert.deepEqual(candidates, [
        'CALL FUNCTION <var>',
        'CALL METHOD (…)',
        'PERFORM (…) IN PROGRAM',
        'SUBMIT (…)',
        'CREATE OBJECT … TYPE (…)',
      ]);
    });

    it('a large one among small ones: each small one on its key, then the large one’s sources over every key', async () => {
      const { server } = await corpusOf(set, [
        { name: 'ZSMALA', includes: 4, forms: 0 },
        { name: 'ZLARGE', includes: 300, forms: 0 },
        { name: 'ZSMALB', includes: 5, forms: 0 },
      ]);
      const of = (program: string) =>
        server.calls.filter(
          (call) =>
            includeOf(call)?.startsWith(program) || programOf(call) === program,
        );
      for (const small of ['ZSMALA', 'ZSMALB'])
        assert.equal(new Set(of(small).map((call) => call.session)).size, 1);
      const pooled = server.calls.filter((call) =>
        includeOf(call)?.startsWith('ZLARGE'),
      );
      assert.equal(new Set(pooled.map((call) => call.session)).size, KEYS);
      // No key has two pieces of work: the small ones are done before.
      const done = Math.max(
        ...[...of('ZSMALA'), ...of('ZSMALB')].map((call) => call.end),
      );
      assert.ok(Math.min(...pooled.map((call) => call.start)) > done);
    });

    it('the units of a large one read alone are written over every key, each once, the object after them', async () => {
      const { server } = await corpusOf(set, [
        { name: 'ZLARGE', includes: 300, forms: 2 },
      ]);
      const writes = server.calls.filter((call) =>
        isStoreCall(call.name, call.args, 'write'),
      );
      const units = writes.filter((call) =>
        String(arg(call, 'description')).includes(' / declarations '),
      );
      assert.equal(units.length, 301);
      assert.equal(new Set(units.map((call) => call.session)).size, KEYS);
      const object = writes.find((call) =>
        String(arg(call, 'description')).includes(' / object '),
      );
      assert.ok(object !== undefined);
      assert.ok(
        Math.max(...units.map((call) => call.end)) <= object.start,
        'the object is written after its units',
      );
    });

    it('a refused write of a unit fails the object, and no write begins after it', async () => {
      const { server, answer } = await corpusOf(
        set,
        [{ name: 'ZLARGE', includes: 300 }],
        KEYS,
        'ZLARGEF0040',
      );
      const index = JSON.stringify(resourceOf(server, answer, 'index_uri'));
      assert.ok(index.includes('the store refused it'), index);
      assert.equal(objectOf(answer).objects, 0);
      const units = server.calls.filter(
        (call) =>
          isStoreCall(call.name, call.args, 'write') &&
          String(arg(call, 'description')).includes(' / declarations '),
      );
      // Those begun before it, those on the other keys as it was refused.
      assert.ok(units.length <= 41 + KEYS, `${units.length}`);
    });

    it('several large ones read alone: each writes its units over keys of its own', async () => {
      const { server } = await corpusOf(set, [
        { name: 'ZLARGA', includes: 150 },
        { name: 'ZLARGB', includes: 150 },
      ]);
      const keysOf = (program: string) =>
        new Set(
          server.calls
            .filter(
              (call) =>
                isStoreCall(call.name, call.args, 'write') &&
                String(arg(call, 'description')).startsWith(
                  `PROG ${program} / declarations `,
                ),
            )
            .map((call) => call.session),
        );
      const [a, b] = [keysOf('ZLARGA'), keysOf('ZLARGB')];
      assert.equal(a.size, KEYS / 2);
      assert.equal(b.size, KEYS / 2);
      assert.deepEqual(
        [...a].filter((key) => b.has(key)),
        [],
      );
    });

    it('two large ones store what one key stores', async () => {
      const programs = [
        { name: 'ZLARGA', includes: 70, forms: 2 },
        { name: 'ZSMALL', includes: 3 },
        { name: 'ZLARGB', includes: 90, forms: 1 },
      ];
      const [wide, narrow] = [
        await corpusOf(set, programs),
        await corpusOf(set, programs, 1),
      ];
      assert.deepEqual(
        {
          answer: canonical(wide.server.resources, wide.answer),
          resources: canonicalResources(wide.server.resources),
        },
        {
          answer: canonical(narrow.server.resources, narrow.answer),
          resources: canonicalResources(narrow.server.resources),
        },
      );
    });

    it('includes holding units come with the units outline: none read again, the same store as without them', async () => {
      const programs = [{ name: 'ZUNITS', includes: 120, forms: 2 }];
      const carried = await corpusOf(set, programs);
      const before = await corpusOf(set, programs, KEYS, CarryingNothing);
      assert.deepEqual(byKey(carried.server.calls, includeOf).size, 0);
      assert.equal(
        [...byKey(before.server.calls, includeOf).values()].flat().length,
        carried.includes.length,
      );
      assert.deepEqual(
        {
          answer: canonical(carried.server.resources, carried.answer),
          resources: canonicalResources(carried.server.resources),
        },
        {
          answer: canonical(before.server.resources, before.answer),
          resources: canonicalResources(before.server.resources),
        },
      );
    });

    it('several large ones: their sources together over the keys', async () => {
      const { server, includes } = await corpusOf(set, [
        { name: 'ZLARGA', includes: 150, forms: 0 },
        { name: 'ZLARGB', includes: 150, forms: 0 },
      ]);
      const read = byKey(server.calls, includeOf);
      assert.equal(read.size, KEYS);
      assert.deepEqual([...read.values()].flat().sort(), [...includes].sort());
      assert.equal(server.calls.filter(sends).length, KEYS);
    });
  });
}
