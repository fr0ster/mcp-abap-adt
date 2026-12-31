/**
 * How the analysis scripts read many objects, in each set: what one request
 * can carry goes together (a read envelope, a batch), nothing is read twice,
 * and a source the development read is not read again by the corpus. What a
 * script stores is the same either way.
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
  NOTE_TRANSPORT,
  PACKAGE,
} from './fixtures/analysisCorpus';
import {
  arg,
  type Call,
  codeOf,
  DEVELOPMENT,
  listOf,
  modifiedRead,
  objectOf,
  packageRead,
  ROOT,
  resourceOf,
  SETS,
  type SetName,
  transportRead,
} from './parallelFixture';
import {
  canonical,
  canonicalResources,
  runScript,
  summaryOf,
} from './quickjsRun';

/** The fixture server that keeps what reaches it: each read, recorded or not, and each request that carries many. */
class CountingServer extends FixtureServer {
  readonly reads: Call[] = [];
  together = 0;
  constructor(private readonly refuseTogether = false) {
    super();
  }
  override async served(
    name: string,
    args: JsonValue,
    session: number,
  ): Promise<McpResult> {
    const opens =
      name === 'CreateReadEnvelope' ||
      (name === 'HandlerBatch' && objectOf(args).action === 'begin');
    if (opens && this.refuseTogether) {
      return {
        content: [{ type: 'text', text: `Tool ${name} not found` }],
        isError: true,
      };
    }
    if (opens) this.together += 1;
    return super.served(name, args, session);
  }
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    this.reads.push({ name, args });
    return super.answer(name, args);
  }
}

const isPart =
  (part: string) =>
  (call: Call): boolean =>
    arg(call, 'part') === part;

const searched = (name: string) => (call: Call) =>
  (call.name === 'DescribeByList' &&
    listOf(arg(call, 'objects')).some(
      (each) => objectOf(each).name === name,
    )) ||
  // HandlerSearch's search_object names its mask `query`.
  (arg(call, 'action') === 'search_object' &&
    (arg(call, 'query') ?? arg(call, 'object_name')) === name);

const enhancementsRead = (call: Call): boolean =>
  call.name === 'GetEnhancements' || isPart('enhancements')(call);

async function scriptOn(
  set: SetName,
  name: string,
  server: FixtureServer,
  args: JsonObject,
  bound?: number,
): Promise<JsonObject> {
  return summaryOf(await runScript(codeOf(set, name), args, server, bound));
}

for (const set of SETS) {
  describe(`analysis/${set}: many reads in one request, none twice`, () => {
    it('corpus: the TOP includes and the metadata of more programs than keys go together, and what is stored is the same', async () => {
      const args = { root: ROOT, ...DEVELOPMENT };
      const wide = new CountingServer();
      const narrow = new CountingServer();
      const refused = new CountingServer(true);
      const answers = [
        await scriptOn(set, 'corpus', wide, args, 16),
        await scriptOn(set, 'corpus', narrow, args, 1),
        // No request may carry many: each read goes by itself.
        await scriptOn(set, 'corpus', refused, args, 1),
      ];
      assert.ok(narrow.together > 0);
      assert.equal(refused.together, 0);
      const alone = (server: CountingServer): number =>
        server.calls.filter(
          (call) =>
            isPart('metadata')(call) &&
            arg(call, 'program_name') !== undefined &&
            arg(call, 'envelope_handle') === undefined,
        ).length;
      if (set === 'core') assert.equal(alone(narrow), 0, 'with its source');
      const servers = [wide, narrow, refused];
      const [first, ...others] = servers.map((server, at) => ({
        answer: canonical(server.resources, answers[at]),
        resources: canonicalResources(server.resources),
      }));
      for (const other of others) assert.deepEqual(other, first);
    });

    it('development: the modified sources are read together', async () => {
      const server = new CountingServer();
      const args = {
        root: ROOT,
        transports: [DEVELOPMENT_TRANSPORT, NOTE_TRANSPORT],
      };
      await scriptOn(set, 'development', server, args, 1);
      const sources = server.calls.filter(modifiedRead);
      assert.ok(sources.length >= 2);
      assert.ok(server.together > 0);
      if (set === 'core') {
        assert.ok(
          sources.every((call) => arg(call, 'envelope_handle') !== undefined),
        );
      }
    });

    it('corpus takes the marked blocks from the development it is given, and reads no modified source again', async () => {
      const server = new CountingServer();
      const development = await scriptOn(set, 'development', server, {
        root: ROOT,
        ...DEVELOPMENT,
      });
      const uri = String(development.development_uri);
      assert.equal(server.reads.filter(modifiedRead).length, 1);
      server.reads.splice(0);
      const answer = await scriptOn(set, 'corpus', server, {
        development: uri,
      });
      assert.deepEqual(server.reads.filter(modifiedRead), []);
      const index = resourceOf(server, answer, 'index_uri');
      const resource = resourceOf(server, development, 'development_uri');
      assert.deepEqual(index.markers, resource.markers);
      assert.deepEqual(index.dropped_requests, resource.dropped_requests);
      const modified = listOf(index.objects)
        .map(objectOf)
        .filter((each) => each.kind === 'modification');
      assert.equal(modified.length, 1);
      const stored = server.described(
        'PROG RSTD_INC / object RSTD_INC: modifications of the development',
      );
      assert.ok(stored !== undefined);
      const [unit] = listOf(objectOf(JSON.parse(stored.text)).units).map(
        objectOf,
      );
      assert.ok(
        server.resources
          .get(String(unit?.uri))
          ?.text.startsWith('## RSTD_INC\n2: *{'),
      );
    });

    it('a package and a request given twice are read once; the modules of all requests are searched once', async () => {
      const server = new CountingServer();
      const answer = server.answer.bind(server);
      // A second request that lists what the first does.
      server.answer = async (name, args) => {
        const call = { name, args };
        const again =
          transportRead(call) && arg(call, 'transport_number') === 'ZFXK999998';
        return answer(
          name,
          again
            ? { ...objectOf(args), transport_number: NOTE_TRANSPORT }
            : args,
        );
      };
      await scriptOn(set, 'development', server, {
        packages: ['ZFIX_SUB', 'zfix_sub'],
        transports: [
          NOTE_TRANSPORT,
          NOTE_TRANSPORT.toLowerCase(),
          'ZFXK999998',
        ],
      });
      const named = (key: string, value: string) => (call: Call) =>
        String(arg(call, key)).toUpperCase() === value;
      assert.equal(
        server.reads
          .filter(packageRead)
          .filter(named('package_name', 'ZFIX_SUB')).length,
        1,
      );
      assert.equal(
        server.reads
          .filter(transportRead)
          .filter(named('transport_number', NOTE_TRANSPORT)).length,
        2,
        'one for each request',
      );
      const asked = server.reads
        .filter(searched('STD_FM'))
        .flatMap((call) =>
          call.name === 'DescribeByList'
            ? listOf(arg(call, 'objects'))
            : [call.name],
        );
      assert.equal(asked.length, 1);
    });

    it('a development with many tasks: each a mark names is read once, and is its request’s', async () => {
      const tasks = Array.from({ length: 30 }, (_, at) => `ZFXT9000${10 + at}`);
      const server = new CountingServer();
      const answer = server.answer.bind(server);
      const given = (body: JsonObject): McpResult => ({
        content: [{ type: 'text', text: JSON.stringify(body) }],
      });
      server.answer = async (name, args) => {
        const call = { name, args };
        const number = String(arg(call, 'transport_number') ?? '');
        if (transportRead(call) && tasks.includes(number)) {
          await answer(name, args);
          return given({
            kind: 'task',
            task: { number },
            parent_request: { number: DEVELOPMENT_TRANSPORT },
          });
        }
        if (arg(call, 'include_name') !== 'RSTD_INC') return answer(name, args);
        await answer(name, args);
        const source = tasks
          .flatMap((task) => [
            `*{   INSERT         ${task}         1`,
            `  WRITE '${task}'.`,
            '*}   INSERT',
          ])
          .join('\n');
        return name === 'GetInclude'
          ? { content: [{ type: 'text', text: source }] }
          : given({ source });
      };
      const resource = resourceOf(
        server,
        await scriptOn(set, 'development', server, {
          root: ROOT,
          ...DEVELOPMENT,
        }),
        'development_uri',
      );
      assert.deepEqual(
        resource.requests_checked,
        Object.fromEntries(tasks.map((task) => [task, 'own'])),
      );
      assert.deepEqual(
        server.reads
          .filter(transportRead)
          .map((call) => arg(call, 'transport_number'))
          .sort(),
        [DEVELOPMENT_TRANSPORT, ...tasks],
      );
      server.reads.splice(0);
      const index = resourceOf(
        server,
        await scriptOn(set, 'corpus', server, { root: ROOT, ...DEVELOPMENT }),
        'index_uri',
      );
      assert.deepEqual(index.markers, resource.markers);
      assert.equal(server.reads.filter(transportRead).length, tasks.length + 1);
    });

    it('corpus asks the search once for the kind of an enhancement a request names', async () => {
      const server = new CountingServer();
      const answer = server.answer.bind(server);
      server.answer = async (name, args) => {
        const read = await answer(name, args);
        return transportRead({ name, args })
          ? {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    objects: ['ZENH_PKG', 'ZENH_NOWHERE'].map(
                      (enhancement) => ({
                        pgmid: 'R3TR',
                        type: 'ENHO',
                        name: enhancement,
                      }),
                    ),
                  }),
                },
              ],
            }
          : read;
      };
      const index = resourceOf(
        server,
        await scriptOn(set, 'corpus', server, {
          root: { type: 'PROG', name: 'RSTDROOT' },
          ...DEVELOPMENT,
        }),
        'index_uri',
      );
      const entry = listOf(index.objects)
        .map(objectOf)
        .find((each) => each.object_name === 'ZENH_PKG');
      assert.deepEqual(
        [entry?.object_type, entry?.package, entry?.units],
        ['ENHO/XH', 'ZFIX_SUB', 0],
      );
      const gap = listOf(index.gaps)
        .map(objectOf)
        .find((each) => each.object_name === 'ZENH_PKG');
      assert.equal(gap?.code, 'enhancement_unread');
      // No script is named: it may be one the server does not serve.
      assert.equal(String(gap?.message).includes('mcp-abap://'), false);
      for (const name of ['ZENH_PKG', 'ZENH_NOWHERE']) {
        assert.equal(server.reads.filter(searched(name)).length, 1, name);
      }
    });

    it('corpus asks once for the package of an object no search finds', async () => {
      const server = new CountingServer();
      await scriptOn(set, 'corpus', server, {
        objects: [
          { type: 'CLAS', name: 'ZCL_FIX_A' },
          { type: 'PROG', name: 'ZFIX_P' },
        ],
      });
      assert.equal(server.reads.filter(searched('ZFIX_P')).length, 1);
      const walk = new CountingServer();
      const hidden = 'ZROOT';
      const answer = walk.answer.bind(walk);
      walk.answer = async (name, args) => {
        const result = await answer(name, args);
        if (!searched(hidden)({ name, args })) return result;
        return name === 'DescribeByList'
          ? {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({ name: hidden, results: [] }),
                },
              ],
            }
          : {
              content: [{ type: 'text', text: '{"items":[]}' }],
              structuredContent: {
                answer: { kind: 'answer', data: { items: [] } },
              },
            };
      };
      await scriptOn(set, 'corpus', walk, { root: ROOT, ...DEVELOPMENT });
      assert.equal(walk.reads.filter(searched(hidden)).length, 1);
    });

    it('corpus asks for the enhancements of every hooked object in one call; one that hooks two is read once and linked to both', async () => {
      const whole = new CountingServer();
      await scriptOn(set, 'corpus', whole, { root: ROOT, ...DEVELOPMENT });
      const [asked, ...more] = whole.calls.filter(enhancementsRead);
      assert.ok(asked !== undefined);
      // The class of a BAdI implementation, known only once its metadata is
      // read, is asked after.
      assert.deepEqual(
        more.map(
          (call) =>
            arg(call, 'object_name') ??
            listOf(arg(call, 'objects')).map(
              (each) => objectOf(each).object_name,
            ),
        ),
        [['ZCL_FIX_B']],
      );
      const hosts = listOf(arg(asked, 'objects')).map((each) =>
        String(objectOf(each).object_name),
      );
      assert.ok(hosts.length >= 2, JSON.stringify(hosts));

      const server = new CountingServer();
      const answer = server.answer.bind(server);
      server.answer = async (name, args) =>
        enhancementsRead({ name, args }) && objectOf(args).objects !== undefined
          ? {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(
                    listOf(objectOf(args).objects)
                      .map(objectOf)
                      .map((host) =>
                        host.object_name === 'ZCL_FIX_B'
                          ? {
                              object_name: host.object_name,
                              object_type: host.object_type,
                              enhancements: [],
                            }
                          : hosts.indexOf(String(host.object_name)) < 2
                            ? {
                                object_name: host.object_name,
                                object_type: host.object_type,
                                enhancements: [{ name: 'ZENH_LDB' }],
                              }
                            : {
                                object_name: host.object_name,
                                object_type: host.object_type,
                                error: 'refused in the case',
                              },
                      ),
                  ),
                },
              ],
            }
          : answer(name, args);
      const read = await scriptOn(set, 'corpus', server, {
        root: ROOT,
        ...DEVELOPMENT,
      });
      assert.equal(
        // The calls as sent: the fixture answers a HandlerRead call as the
        // HandlerGet it replaced, which it records too.
        server.reads.filter(
          (call) =>
            call.name !== 'HandlerGet' &&
            arg(call, 'enhancement_name') === 'ZENH_LDB',
        ).length,
        1,
      );
      const index = resourceOf(server, read, 'index_uri');
      const linked = listOf(index.objects)
        .map(objectOf)
        .filter((each) => each.object_name === 'ZENH_LDB');
      assert.deepEqual(
        linked.map((each) => String(each.changes).split(' ')[1]),
        hosts.slice(0, 2),
      );
      assert.equal(
        new Set(linked.map((each) => each.uri)).size,
        2,
        'a resource for each link',
      );
      assert.equal(
        listOf(index.gaps)
          .map(objectOf)
          .filter((gap) => gap.code === 'enhancements_unread').length,
        hosts.length - 2,
      );
    });

    it('corpus of a package reads what it read before', async () => {
      const server = new CountingServer();
      const answer = await scriptOn(set, 'corpus', server, {
        package: PACKAGE,
      });
      assert.equal(answer.objects, 3);
      assert.equal(server.together, 3, 'the sources of each object together');
    });
  });
}
