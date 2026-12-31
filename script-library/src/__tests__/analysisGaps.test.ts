/**
 * What the analysis scripts do with a partial answer, in each set: a package
 * listing with an error or a node not loaded, a transport entry without a
 * name, an outline with a refused part, a read that fails beside others, a
 * request that could not be read. Each is a gap of what it concerns, the rest
 * is read; a script that takes another's resource carries its gaps on.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, the server a fake
 * in this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import {
  DEVELOPMENT_TRANSPORT,
  FixtureServer,
  PACKAGE,
  TRANSPORT,
} from './fixtures/analysisCorpus';
import {
  arg,
  type Call,
  codeOf,
  contentsRead,
  DEVELOPMENT,
  listOf,
  modifiedRead,
  objectOf,
  outlineOf,
  packageRead,
  ROOT,
  resourceOf,
  SETS,
  type SetName,
  transportRead,
} from './parallelFixture';
import { runScript, summaryOf } from './quickjsRun';

/** What a case makes of an answer: another one, or a change of it. */
type Change = (call: Call, answer: McpResult) => McpResult;

/** The fixture server whose answers a case changes. */
class ChangedServer extends FixtureServer {
  constructor(private readonly change: Change) {
    super();
  }
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    return this.change({ name, args }, await super.answer(name, args));
  }
}

const refused = (words: string): McpResult => ({
  content: [{ type: 'text', text: words }],
  isError: true,
});

/** The answers of the calls `picks` picks, refused; the others as they are. */
const failing =
  (picks: (call: Call) => boolean, words = 'refused in the case'): Change =>
  (call, answer) =>
    picks(call) ? refused(words) : answer;

/** The data of a text answer changed by `edit`. */
const edited = (
  answer: McpResult,
  edit: (data: JsonObject) => JsonObject,
): McpResult => {
  const { text } = objectOf(answer.content[0]);
  const beside =
    answer.structuredContent === undefined
      ? undefined
      : objectOf(objectOf(answer.structuredContent).answer).data;
  const read = beside ?? JSON.parse(String(text));
  const data = edit(objectOf(read));
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    ...(answer.structuredContent === undefined
      ? {}
      : { structuredContent: { answer: { kind: 'answer', data } } }),
  };
};

/** Each package's listing with `error` and a node SAP did not load. */
const partlyListed = (answer: McpResult): McpResult =>
  edited(answer, (data) => ({
    ...data,
    packages: listOf(data.packages)
      .map(objectOf)
      .map((listing) => ({
        ...listing,
        items: [
          ...listOf(listing.items),
          {
            object_type: 'CLAS/OC',
            object_name: null,
            package: 'ZFIX_LOST',
            parent: null,
            role: 'container',
            is_package: false,
            not_loaded: true,
            tech_name: 'ZFIX_NODE',
          },
        ],
        errors: [{ code: 'sap_error', message: 'node refused' }],
      })),
  }));

/** A read of the metadata of program `name`. */
const metadataOf =
  (name: string) =>
  (call: Call): boolean =>
    arg(call, 'part') === 'metadata' && arg(call, 'program_name') === name;

/** The gaps as `code object`, the object of whatever kind the gap names. */
const gapsOf = (holder: JsonObject): string[] =>
  listOf(holder.gaps)
    .map(objectOf)
    .map(
      (gap) =>
        `${String(gap.code)} ${String(gap.object_name ?? gap.package ?? gap.transport ?? gap.object ?? '')}`,
    );

async function corpusOn(
  set: SetName,
  server: FixtureServer,
  args: JsonObject,
): Promise<{ answer: JsonObject; index: JsonObject }> {
  const answer = summaryOf(
    await runScript(codeOf(set, 'corpus'), args, server),
  );
  return { answer, index: resourceOf(server, answer, 'index_uri') };
}

async function developmentOn(
  set: SetName,
  server: FixtureServer,
  args: JsonObject = { root: ROOT, ...DEVELOPMENT },
): Promise<{ uri: string; resource: JsonObject }> {
  const answer = summaryOf(
    await runScript(codeOf(set, 'development'), args, server),
  );
  return {
    uri: String(answer.development_uri),
    resource: resourceOf(server, answer, 'development_uri'),
  };
}

/** What the marks counted in a corpus of the root that works the development out itself. */
async function corpusMarks(
  set: SetName,
  server: FixtureServer,
  transports: string[] = DEVELOPMENT.transports,
): Promise<JsonObject> {
  const answer = summaryOf(
    await runScript(codeOf(set, 'corpus'), { root: ROOT, transports }, server),
  );
  return objectOf(resourceOf(server, answer, 'index_uri').markers);
}

const objectsRead = (index: JsonObject): string[] =>
  listOf(index.objects)
    .map(objectOf)
    .map((each) => String(each.object_name));

for (const set of SETS) {
  describe(`analysis/${set}: a partial answer is a gap, the rest is read`, () => {
    it('corpus of a package: an error of the listing and a node not loaded are gaps; what is listed is read', async () => {
      const server = new ChangedServer((call, answer) =>
        arg(call, 'package_name') === PACKAGE &&
        answer.structuredContent !== undefined
          ? partlyListed(answer)
          : answer,
      );
      const { answer, index } = await corpusOn(set, server, {
        package: PACKAGE,
      });
      assert.equal(answer.objects, 3);
      assert.deepEqual(gapsOf(index).sort(), [
        `contents_unread ${PACKAGE}`,
        'not_loaded ZFIX_LOST',
      ]);
      assert.ok(JSON.stringify(index.gaps).includes('ZFIX_NODE'));
    });

    it('corpus of a transport: an entry SAP lists without a name is a gap', async () => {
      const server = new ChangedServer((call, answer) =>
        transportRead(call)
          ? edited(answer, (data) => ({
              ...data,
              incomplete_objects: [{ pgmid: 'R3TR', type: 'CLAS' }],
            }))
          : answer,
      );
      const { index } = await corpusOn(set, server, { transport: TRANSPORT });
      assert.deepEqual(
        gapsOf(index).filter((gap) => gap.startsWith('incomplete')),
        [`incomplete_object ${TRANSPORT}`],
      );
    });

    it('corpus: what SAP refuses of an outline is a gap of that object, read whole or as its outline alone', async () => {
      const server = new ChangedServer((call, answer) =>
        outlineOf('ZROOT')(call) || outlineOf('CL_STD_X')(call)
          ? answer.isError === true || arg(call, 'targets') !== undefined
            ? answer
            : edited(answer, (data) => ({
                ...data,
                errors: [
                  {
                    code: 'part_refused',
                    message: 'no',
                    details: { element_index: 0 },
                  },
                ],
              }))
          : answer,
      );
      const { index } = await corpusOn(set, server, {
        root: ROOT,
        ...DEVELOPMENT,
      });
      assert.deepEqual(
        gapsOf(index).filter((gap) => gap.startsWith('part_refused')),
        ['part_refused ZROOT', 'part_refused CL_STD_X'],
      );
    });

    it('corpus: a program whose metadata is refused, and one whose TOP include is, keep their units', async () => {
      const whole = await corpusOn(set, new FixtureServer(), {
        package: PACKAGE,
      });
      const noMetadata = await corpusOn(
        set,
        new ChangedServer(failing(metadataOf('ZFIX_P'))),
        { package: PACKAGE },
      );
      assert.deepEqual(objectsRead(noMetadata.index), objectsRead(whole.index));
      assert.equal(noMetadata.answer.units, whole.answer.units);
      assert.deepEqual(gapsOf(noMetadata.index), ['metadata_unread ZFIX_P']);

      const rooted = { root: ROOT, ...DEVELOPMENT };
      const all = await corpusOn(set, new FixtureServer(), rooted);
      const noTop = await corpusOn(
        set,
        new ChangedServer(
          failing(
            (call) =>
              modifiedRead(call) &&
              String(arg(call, 'include_name')).endsWith('TOP'),
          ),
        ),
        rooted,
      );
      assert.deepEqual(objectsRead(noTop.index), objectsRead(all.index));
      assert.ok(Number(noTop.answer.units) < Number(all.answer.units));
      assert.ok(
        gapsOf(noTop.index).some((gap) => gap.startsWith('read_failed')),
        JSON.stringify(noTop.index.gaps),
      );
    });

    it('corpus of objects: one given twice is one; one that cannot be read is a gap, the others are read', async () => {
      const server = new ChangedServer(failing(outlineOf('ZFIX_P')));
      const { answer, index } = await corpusOn(set, server, {
        objects: [
          { type: 'CLAS', name: 'ZCL_FIX_A' },
          { type: 'CLAS/OC', name: 'zcl_fix_a' },
          { type: 'PROG', name: 'ZFIX_P' },
        ],
      });
      assert.equal(answer.objects, 1);
      assert.deepEqual(objectsRead(index), ['ZCL_FIX_A']);
      assert.deepEqual(gapsOf(index), ['read_failed ZFIX_P']);
      assert.equal(
        server.calls
          .filter(outlineOf('ZCL_FIX_A'))
          .filter((call) => arg(call, 'view') === 'parts').length,
        1,
      );
    });

    it('development: an error of a listing, a node not loaded, a nameless entry and a module without its group are its gaps', async () => {
      const server = new ChangedServer((call, answer) => {
        if (contentsRead(call)) return partlyListed(answer);
        if (!transportRead(call) || answer.isError === true) return answer;
        return edited(answer, (data) => ({
          ...data,
          objects: [
            ...listOf(data.objects ?? []),
            { pgmid: 'LIMU', type: 'FUNC', name: 'Z_GONE', position: null },
          ],
          incomplete_objects: [{ pgmid: 'R3TR', type: 'CLAS' }],
        }));
      });
      const { resource } = await developmentOn(set, server);
      const gaps = gapsOf(resource);
      for (const gap of [
        'contents_unread ZFIX_SUB',
        'not_loaded ZFIX_LOST',
        `incomplete_object ${DEVELOPMENT_TRANSPORT}`,
        'function_group_unread Z_GONE',
      ]) {
        assert.ok(gaps.includes(gap), `${gap} in ${JSON.stringify(gaps)}`);
      }
      // The node SAP did not load is no member.
      assert.equal(
        listOf(resource.members)
          .map(objectOf)
          .some(
            (each) => each.object_name === 'NULL' || each.object_name === '',
          ),
        false,
      );
    });

    it('a request that cannot be read is unread, not missing, and its marks are no patch; a task of an own request is the development’s', async () => {
      const server = new ChangedServer((call, answer) => {
        if (!transportRead(call)) return answer;
        const number = arg(call, 'transport_number');
        if (number === 'ZFXK999999') return refused('SAP is down');
        return number === DEVELOPMENT_TRANSPORT
          ? edited(answer, (data) => ({
              ...data,
              objects: listOf(data.objects ?? [])
                .map(objectOf)
                .map((each) => ({ ...each, task: 'ZFXK900004' })),
            }))
          : answer;
      });
      const { resource } = await developmentOn(set, server);
      assert.deepEqual(resource.requests_checked, {
        ZFXK900003: 'own',
        ZFXK900004: 'own',
        ZFXK999998: 'foreign',
        ZFXK999999: 'unread',
      });
      assert.deepEqual(resource.markers, {
        found: 6,
        counted: 4,
        dropped_not_in_system: 0,
        dropped_foreign: 1,
        dropped_unread: 1,
      });
      assert.ok(gapsOf(resource).includes('transport_unread ZFXK999999'));
      // Its own request is read for what it is too: a mark is of none of
      // them, and one that is a task makes its request the development's.
      assert.deepEqual(
        server.calls
          .filter(transportRead)
          .map((call) => arg(call, 'transport_number'))
          .sort(),
        [
          DEVELOPMENT_TRANSPORT,
          DEVELOPMENT_TRANSPORT,
          'ZFXK999998',
          'ZFXK999999',
        ],
      );
      assert.deepEqual(await corpusMarks(set, server), resource.markers);
    });

    it('a development given one of its tasks holds the marks of the task’s request', async () => {
      const server = new ChangedServer((_call, answer) => answer);
      // The task lists what the request lists; the marks name both.
      const base = server.answer.bind(server);
      server.answer = async (name, args) =>
        arg({ name, args }, 'transport_number') === 'ZFXK900004' &&
        name !== 'GetTransport' &&
        arg({ name, args }, 'part') !== 'metadata'
          ? base(name, {
              ...objectOf(args),
              // HandlerRead names the request object_name.
              ...(name === 'HandlerRead'
                ? { object_name: DEVELOPMENT_TRANSPORT }
                : { transport_number: DEVELOPMENT_TRANSPORT }),
            })
          : base(name, args);
      const { resource } = await developmentOn(set, server, {
        root: { type: 'PROG', name: 'ZROOT' },
        transports: ['ZFXK900004'],
      });
      assert.deepEqual(resource.requests_checked, {
        ZFXK900003: 'own',
        ZFXK900004: 'own',
        ZFXK999998: 'foreign',
        ZFXK999999: 'missing',
      });
      assert.deepEqual(
        await corpusMarks(set, server, ['ZFXK900004']),
        resource.markers,
      );
    });

    it('corpus and impact carry the gaps of the development and of the index they are given', async () => {
      const server = new ChangedServer(
        failing(
          (call) =>
            packageRead(call) && arg(call, 'package_name') === 'ZFIX_SUB',
        ),
      );
      const { uri, resource } = await developmentOn(set, server);
      const [gap] = listOf(resource.gaps)
        .map(objectOf)
        .filter((each) => JSON.stringify(each).includes('ZFIX_SUB'));
      assert.ok(gap !== undefined, JSON.stringify(resource.gaps));
      const times = (holder: JsonObject) =>
        listOf(holder.gaps).filter(
          (each) => JSON.stringify(each) === JSON.stringify(gap),
        ).length;
      const { answer, index } = await corpusOn(set, server, {
        development: uri,
      });
      assert.equal(times(index), 1);
      const targets = [{ type: 'CLAS', name: 'ZCL_FIX_B' }];
      for (const args of [
        { targets, development: uri, depth: 1 },
        { index: String(answer.index_uri), depth: 1 },
      ]) {
        const impact = summaryOf(
          await runScript(codeOf(set, 'where-used'), args, server),
        );
        assert.equal(times(resourceOf(server, impact, 'graph_uri')), 1);
      }
    });

    it('the overview names a function group’s main program SAPL<group>', async () => {
      const server = new FixtureServer();
      const { answer } = await corpusOn(set, server, {
        root: ROOT,
        ...DEVELOPMENT,
      });
      const overview = resourceOf(server, answer, 'overview_uri');
      const named = listOf(overview.objects)
        .map(objectOf)
        .flatMap((each) =>
          each.includes === undefined ? [] : listOf(each.includes),
        );
      assert.ok(named.includes('SAPLZFG'), JSON.stringify(named));
      assert.equal(named.includes('ZFG'), false);
    });
  });
}
