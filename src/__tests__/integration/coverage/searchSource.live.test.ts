/**
 * `SearchSource`, live (plan D23b, Step 7), and `HandlerSearch`'s
 * `search_source` (D25), which calls its entry: what the search answers on the
 * systems, read-only. No package is counted (DO26): what the cases claim is
 * that a search answers no object that holds nothing of what was searched.
 *
 * - **Package masks, on premise:** a mask with several `*`, a `*` that
 *   matches zero characters, a `?` and an exact name with a literal `_`,
 *   each searched without subpackages: every hit's package is among the
 *   packages `SearchObject` over `DEVC` names for the mask (read first), the
 *   known hit of the shared package is returned, and every hit's line, read
 *   back with the hit object's own read tool, contains the query. Which
 *   packages are walked is pinned on the stand-in (the unit suites), not
 *   here. A mask past 1000 packages is not among them: walking the 1140
 *   packages such a mask names on premise took longer than a test may run
 *   (more than 600 s, measured), so the doubling is pinned, not run live.
 * - **A known hit, on both systems:** the shared function module the test
 *   config names, searched by its own name — on premise in the shared
 *   package, on ABAP Cloud in the configured build package, with its
 *   subpackages. Every hit's package is the named package or one of its
 *   descendants (`GetPackageContents` with subpackages, read first); on ABAP
 *   Cloud the shared package must be one of them, else the case fails
 *   naming that prerequisite. The answer carries no `no_hits` and no
 *   `failures`; `scanned.objects_with_hits` is the number of objects in
 *   `results`; the module's hit names the module and its group, and every
 *   hit's line, read back, contains the query. A package that does not exist
 *   yields no hit; the three `answer` levels have their shapes; `max_hits`
 *   stops the scan with `truncated.by_max_hits`.
 * - **Measurements, on both systems (their shape only, the values logged):**
 *   what a SAP `404` on a source read is through adt-clients (`origin`, the
 *   response's status, `adtType`), and the function modules named `VIEW*`
 *   (D23a Step 2): what the quick search lists and what reading one answers.
 * - **`HandlerSearch` `search_source`, on both systems, through the server's
 *   dispatch (`throughServer`):** the shared module searched by its own name
 *   in the shared package answers its hit, with `background: false` in the
 *   call and with `background: true` as a run read once with
 *   `HandlerScript` `run_get`.
 *
 * - **A logical database's program, on premise** (`search_source_readonly`
 *   `ldb_program`, `ldb_package`, `ldb_query`): SAP files it as `LDBA`, so
 *   `SearchObject` typed `LDBA` or untyped names it and typed `PROG` answers
 *   SAP's empty answer (one request); `SearchSource` over its package with
 *   `object_filter` naming it scans it (the package lists its logical
 *   database) and answers a hit.
 *   Skipped, naming the parameter, when not configured.
 *
 * Nothing is created, changed or deleted.
 */

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { classDocuments } from '@mcp-abap-adt/adt-clients';
import { createAdtClient } from '../../../lib/clients';
import { analyseException } from '../../../lib/readings';
import { getTestDestination } from '../helpers/authHelpers';
import {
  configuredSystemKind,
  getSharedDependenciesConfig,
  getTestCaseDefinition,
  resolvePackageName,
} from '../helpers/configHelpers';
import {
  type LiveAnswer,
  liveCall,
  livePrepare,
  liveSuite,
  throughServer,
} from '../helpers/live';
import { assertEquals } from '../helpers/liveAssert';
import { endTestConnection, trackConnection } from '../helpers/openConnections';
import { primeSystemContext } from '../helpers/primeSystemContext';
import {
  type GuardedConnection,
  guardedTestConnection,
} from '../helpers/refusalGuard';
import { skipRunningTest } from '../helpers/runningTest';
import { finishedRun, startedRun } from './systemRuns';

// ---------------------------------------------------------------------------
// What the config names

/** A member of a JSON value, read by shape. */
function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** A text the config states, or the case fails naming it. */
function stated(value: unknown, what: string): string {
  if (typeof value !== 'string' || value === '') {
    throw new Error(`the test config names no ${what}`);
  }
  return value;
}

/** The shared package: where the shared objects live. */
function sharedPackage(): string {
  return stated(getSharedDependenciesConfig()?.package, 'shared package');
}

/** The shared function group: the one its module-list read case names. */
function sharedGroup(): string {
  return stated(
    member(
      member(
        getTestCaseDefinition('list_function_modules_readonly', 'list_modules'),
        'params',
      ),
      'function_group_name',
    ),
    'shared function group',
  );
}

/** The shared function module: the config's module of the shared group. */
function sharedModule(): string {
  const group = sharedGroup();
  const modules: unknown = getSharedDependenciesConfig()?.function_modules;
  const found = Array.isArray(modules)
    ? modules.find((each) => member(each, 'group') === group)
    : undefined;
  return stated(member(found, 'name'), `function module of ${group}`);
}

/** Where the known hit is searched: the shared package on premise, the build package on ABAP Cloud. */
function hitPackage(): string {
  return configuredSystemKind() === 'cloud'
    ? resolvePackageName()
    : sharedPackage();
}

/** A name no package or object carries. */
const MISSING = `ZMCP_NX_${randomBytes(3).toString('hex').toUpperCase()}`;

// ---------------------------------------------------------------------------
// Answers

/** The answer's JSON, or the case fails naming the step and what was answered. */
function payloadOf(step: string, answer: LiveAnswer): unknown {
  if (answer.isError) throw new Error(`${step}: ${answer.text}`);
  return JSON.parse(answer.text);
}

/** A list member of a JSON value; the case fails when it is none. */
function listOf(value: unknown, key: string): unknown[] {
  const list = member(value, key);
  if (!Array.isArray(list)) {
    throw new Error(`no ${key} list: ${JSON.stringify(value)}`);
  }
  return list;
}

/** The packages the quick search names for `mask` (`SearchObject` over `DEVC`). */
async function quickSearchPackages(mask: string): Promise<string[]> {
  const answer = await livePrepare('SearchObject', {
    object_name: mask,
    object_type: 'DEVC',
    maxResults: 100000,
  });
  if (answer.isError) throw new Error(`SearchObject ${mask}: ${answer.text}`);
  // Terse: the object count heads (`# …`), a header line, then name, type,
  // description and package per hit.
  return answer.text
    .split('\n')
    .filter((line) => !line.startsWith('# '))
    .slice(1)
    .map((line) => line.split('\t'))
    .filter((cells) => cells[1]?.startsWith('DEVC') === true)
    .map((cells) => cells[0] ?? '');
}

/** Every hit's package is among `packages` (DO26: no hit from a package the search did not name). */
function expectHitsWithin(
  results: readonly unknown[],
  packages: readonly string[],
): void {
  const named = new Set(packages.map((name) => name.toUpperCase()));
  assertEquals(
    results.filter(
      (hit) => !named.has(String(member(hit, 'devclass')).toUpperCase()),
    ),
    [],
  );
}

/**
 * The named package and every package under it: `GetPackageContents` with
 * subpackages (its walk has no depth limit), its package entries and the
 * root.
 */
async function treeOf(root: string): Promise<string[]> {
  const answer = await livePrepare('GetPackageContents', {
    detail: 'full',
    package_name: root,
    include_subpackages: true,
  });
  if (answer.isError) {
    throw new Error(`GetPackageContents ${root}: ${answer.text}`);
  }
  const listed: unknown = JSON.parse(answer.text);
  if (!Array.isArray(listed)) {
    throw new Error(`GetPackageContents ${root} answered no list`);
  }
  return [
    root.toUpperCase(),
    ...listed
      .filter((entry) => member(entry, 'isPackage') === true)
      .map((entry) => String(member(entry, 'name')).toUpperCase()),
  ];
}

/** The source text a read answered; the case fails naming the read when there is none. */
function sourceOf(read: string, answer: LiveAnswer): string {
  const source = member(payloadOf(read, answer), 'source');
  if (typeof source !== 'string') {
    throw new Error(`${read} answered no source: ${answer.text}`);
  }
  return source;
}

/**
 * The hit's line, read back with the hit object's own read tool (a function
 * module with its group; a group's include as a function include, else as
 * an include; a program, else a program include; a class, or its local
 * include; an interface; a CDS, BDEF, DDLX or SRVD source).
 */
async function hitLine(hit: unknown): Promise<string> {
  const type = member(hit, 'object_type');
  const name = member(hit, 'object_name');
  const include = member(hit, 'include');
  const line = member(hit, 'line');
  if (typeof name !== 'string' || typeof line !== 'number') {
    throw new Error(`the hit has no object and line: ${JSON.stringify(hit)}`);
  }
  switch (type) {
    case 'FUGR/FF':
      return sourceOf(
        'GetFunctionModule',
        await livePrepare('GetFunctionModule', {
          function_module_name: name,
          function_group_name: member(hit, 'function_group_name'),
          part: 'source',
          start_line: line,
          end_line: line,
        }),
      );
    case 'FUGR/I':
      return sourceOf(
        'GetFunctionInclude',
        await livePrepare('GetFunctionInclude', {
          function_group_name: member(hit, 'function_group_name'),
          include_name: name,
          part: 'source',
          start_line: line,
          end_line: line,
        }),
      );
    case 'PROG':
      return sourceOf(
        'GetProgram',
        await livePrepare('GetProgram', {
          program_name: name,
          part: 'source',
          start_line: line,
          end_line: line,
        }),
      );
    case 'PROG/I':
      return sourceOf(
        'GetInclude',
        await livePrepare('GetInclude', {
          include_name: name,
          part: 'source',
          start_line: line,
          end_line: line,
        }),
      );
    case 'CLAS':
      switch (include) {
        case 'definitions':
          return sourceOf(
            'GetLocalDefinitions',
            await livePrepare('GetLocalDefinitions', {
              class_name: name,
              start_line: line,
              end_line: line,
            }),
          );
        case 'implementations':
          return sourceOf(
            'GetLocalTypes',
            await livePrepare('GetLocalTypes', {
              class_name: name,
              start_line: line,
              end_line: line,
            }),
          );
        case 'macros':
          return sourceOf(
            'GetLocalMacros',
            await livePrepare('GetLocalMacros', {
              class_name: name,
              start_line: line,
              end_line: line,
            }),
          );
        case 'testclasses':
          return sourceOf(
            'GetLocalTestClass',
            await livePrepare('GetLocalTestClass', {
              class_name: name,
              start_line: line,
              end_line: line,
            }),
          );
        default:
          return sourceOf(
            'GetClass',
            await livePrepare('GetClass', {
              class_name: name,
              part: 'source',
              start_line: line,
              end_line: line,
            }),
          );
      }
    case 'INTF':
      return sourceOf(
        'GetInterface',
        await livePrepare('GetInterface', {
          interface_name: name,
          part: 'source',
          start_line: line,
          end_line: line,
        }),
      );
    case 'DDLS':
      return sourceOf(
        'GetDdl',
        await livePrepare('GetDdl', {
          ddl_name: name,
          part: 'source',
          start_line: line,
          end_line: line,
        }),
      );
    case 'BDEF':
      return sourceOf(
        'GetBehaviorDefinition',
        await livePrepare('GetBehaviorDefinition', {
          behavior_definition_name: name,
          part: 'source',
          start_line: line,
          end_line: line,
        }),
      );
    case 'DDLX':
      return sourceOf(
        'GetMetadataExtension',
        await livePrepare('GetMetadataExtension', {
          metadata_extension_name: name,
          part: 'source',
          start_line: line,
          end_line: line,
        }),
      );
    case 'SRVD':
      return sourceOf(
        'GetServiceDefinition',
        await livePrepare('GetServiceDefinition', {
          service_definition_name: name,
          part: 'source',
          start_line: line,
          end_line: line,
        }),
      );
    default:
      throw new Error(`a hit of an unknown type: ${JSON.stringify(hit)}`);
  }
}

/** Every hit is real: its line, read back, contains `query`. */
async function expectHitsReal(
  results: readonly unknown[],
  query: string,
): Promise<void> {
  for (const hit of results) {
    assertEquals(
      {
        hit: `${member(hit, 'object_name')}:${member(hit, 'line')}`,
        holds: (await hitLine(hit)).toUpperCase().includes(query.toUpperCase()),
      },
      {
        hit: `${member(hit, 'object_name')}:${member(hit, 'line')}`,
        holds: true,
      },
    );
  }
}

/** A counter of the answer's `scanned`. */
function scanned(payload: unknown, counter: string): unknown {
  return member(member(payload, 'scanned'), counter);
}

/** The distinct objects of hits: each module and include of a group counts apart. */
function objectsOf(results: readonly unknown[]): number {
  return new Set(
    results.map(
      (hit) => `${member(hit, 'object_type')} ${member(hit, 'object_name')}`,
    ),
  ).size;
}

/** The shared module's hit among `results`; the case fails when there is none. */
function moduleHit(results: readonly unknown[]): unknown {
  const found = results.find(
    (hit) =>
      member(hit, 'object_type') === 'FUGR/FF' &&
      member(hit, 'object_name') === sharedModule(),
  );
  if (found === undefined) {
    throw new Error(
      `no hit in ${sharedModule()}: ${JSON.stringify(results.slice(0, 20))}`,
    );
  }
  return found;
}

/** No `no_hits` and no `failures` key: hits and counters only. */
function expectHitsOnly(payload: unknown): void {
  assertEquals(
    {
      no_hits: member(payload, 'no_hits'),
      failures: member(payload, 'failures'),
    },
    { no_hits: undefined, failures: undefined },
  );
}

// ---------------------------------------------------------------------------
// The cases

liveSuite(['onprem'], 'SearchSource package masks', () => {
  /**
   * The mask searched without subpackages, for the shared module in its
   * group: every hit's package is among `named`, the module's hit is there,
   * and every hit's line holds the query.
   */
  async function expectMaskAnswer(
    payload: unknown,
    named: readonly string[],
  ): Promise<void> {
    expectHitsOnly(payload);
    const results = listOf(payload, 'results');
    expectHitsWithin(results, named);
    moduleHit(results);
    await expectHitsReal(results, sharedModule());
  }

  it('a mask with several *: hits only from the packages the quick search names', async () => {
    const shared = sharedPackage();
    const mask = `*${shared.slice(1, 4)}*${shared.slice(-3)}*`;
    const named = await quickSearchPackages(mask);
    assert.ok(named.length > 1);
    assert.ok(named.includes(shared));
    const answer = await liveCall('SearchSource', {
      detail: 'full',
      packages: [mask],
      include_subpackages: false,
      object_types: ['FUGR'],
      object_filter: sharedGroup(),
      query: sharedModule(),
    });
    await expectMaskAnswer(payloadOf('SearchSource', answer), named);
  });

  it('a * matching zero characters: hits only from the packages the quick search names', async () => {
    const mask = `${sharedPackage()}*`;
    const named = await quickSearchPackages(mask);
    assert.ok(named.includes(sharedPackage()));
    const answer = await liveCall('SearchSource', {
      detail: 'full',
      packages: [mask],
      include_subpackages: false,
      object_types: ['FUGR'],
      object_filter: sharedGroup(),
      query: sharedModule(),
    });
    await expectMaskAnswer(payloadOf('SearchSource', answer), named);
  });

  it('a mask with ?: hits only from the packages the quick search names', async () => {
    const mask = `${sharedPackage().slice(0, -1)}?`;
    const named = await quickSearchPackages(mask);
    assert.ok(named.includes(sharedPackage()));
    const answer = await liveCall('SearchSource', {
      detail: 'full',
      packages: [mask],
      include_subpackages: false,
      object_types: ['FUGR'],
      object_filter: sharedGroup(),
      query: sharedModule(),
    });
    await expectMaskAnswer(payloadOf('SearchSource', answer), named);
  });

  it('an exact name with a literal _: hits only from that package', async () => {
    const exact = sharedPackage();
    assert.ok(exact.includes('_'));
    const named = await quickSearchPackages(exact);
    assertEquals(named, [exact]);
    const answer = await liveCall('SearchSource', {
      detail: 'full',
      packages: [exact],
      include_subpackages: false,
      object_types: ['FUGR'],
      object_filter: sharedGroup(),
      query: sharedModule(),
    });
    await expectMaskAnswer(payloadOf('SearchSource', answer), named);
  });
});

liveSuite(['onprem', 'cloud'], 'SearchSource finds a known hit', () => {
  it('the shared function module is a hit of its own: hits only from the named tree, each real', async () => {
    const tree = await treeOf(hitPackage());
    if (!tree.includes(sharedPackage().toUpperCase())) {
      throw new Error(
        'the configured shared package must be a descendant of the configured build package on ABAP Cloud',
      );
    }
    const answer = await liveCall('SearchSource', {
      detail: 'full',
      packages: [hitPackage()],
      object_types: ['FUGR'],
      query: sharedModule(),
    });
    const payload = payloadOf('SearchSource', answer);
    expectHitsOnly(payload);
    const results = listOf(payload, 'results');
    assert.equal(scanned(payload, 'objects_with_hits'), objectsOf(results));
    expectHitsWithin(results, tree);
    const hit = moduleHit(results);
    assertEquals(
      {
        function_group_name: member(hit, 'function_group_name'),
        include: member(hit, 'include'),
      },
      { function_group_name: sharedGroup(), include: undefined },
    );
    await expectHitsReal(results, sharedModule());

    // The module's hit, read with exactly the fields it names: the case
    // GetFunctionModule#source stands for live.
    const line = member(hit, 'line');
    const snippet = member(hit, 'snippet');
    if (typeof line !== 'number' || typeof snippet !== 'string') {
      throw new Error(
        `the hit has no line and snippet: ${JSON.stringify(hit)}`,
      );
    }
    const read = await liveCall('GetFunctionModule', {
      function_module_name: member(hit, 'object_name'),
      function_group_name: member(hit, 'function_group_name'),
      part: 'source',
      start_line: line,
      end_line: line,
    });
    const source = sourceOf('GetFunctionModule', read);
    assert.ok(source.toUpperCase().includes(sharedModule()));
    // The snippet is the hit's whole statement on one line: the line read is
    // where it begins.
    const [text = ''] = source.split('\n');
    assert.ok(snippet.startsWith(text.slice(text.indexOf(': ') + 2).trim()));
  });

  it('a package that does not exist yields no hit', async () => {
    const both = await liveCall('SearchSource', {
      detail: 'full',
      packages: [sharedPackage(), MISSING],
      include_subpackages: false,
      object_types: ['FUGR'],
      query: sharedModule(),
    });
    const payload = payloadOf('SearchSource', both);
    expectHitsOnly(payload);
    const results = listOf(payload, 'results');
    moduleHit(results);
    expectHitsWithin(results, [sharedPackage()]);

    const alone = await liveCall('SearchSource', {
      detail: 'full',
      packages: [MISSING],
      include_subpackages: false,
      object_types: ['FUGR'],
      query: sharedModule(),
    });
    const missing = payloadOf('SearchSource', alone);
    assertEquals(
      {
        results: listOf(missing, 'results'),
        objects: scanned(missing, 'objects'),
      },
      { results: [], objects: 0 },
    );
  });

  it('answer objects names each object with its hit count', async () => {
    const answer = await liveCall('SearchSource', {
      detail: 'full',
      packages: [sharedPackage()],
      include_subpackages: false,
      object_types: ['FUGR'],
      query: sharedModule(),
      answer: 'objects',
    });
    const payload = payloadOf('SearchSource', answer);
    const results = listOf(payload, 'results');
    assert.ok(results.length > 0);
    for (const entry of results) {
      assertEquals(
        {
          line: member(entry, 'line'),
          snippet: member(entry, 'snippet'),
          counted: typeof member(entry, 'hits') === 'number',
        },
        { line: undefined, snippet: undefined, counted: true },
      );
    }
    assert.equal(
      member(moduleHit(results), 'function_group_name'),
      sharedGroup(),
    );
  });

  it('answer lines carries line numbers and no snippets', async () => {
    const answer = await liveCall('SearchSource', {
      detail: 'full',
      packages: [sharedPackage()],
      include_subpackages: false,
      object_types: ['FUGR'],
      query: sharedModule(),
      answer: 'lines',
    });
    const results = listOf(payloadOf('SearchSource', answer), 'results');
    assert.ok(results.length > 0);
    for (const hit of results) {
      assertEquals(
        {
          line: typeof member(hit, 'line'),
          snippet: member(hit, 'snippet'),
        },
        { line: 'number', snippet: undefined },
      );
    }
  });

  it('answer snippets carries line and snippet', async () => {
    const answer = await liveCall('SearchSource', {
      detail: 'full',
      packages: [sharedPackage()],
      include_subpackages: false,
      object_types: ['FUGR'],
      query: sharedModule(),
      answer: 'snippets',
    });
    const results = listOf(payloadOf('SearchSource', answer), 'results');
    assert.ok(results.length > 0);
    for (const hit of results) {
      assertEquals(
        {
          line: typeof member(hit, 'line'),
          snippet: typeof member(hit, 'snippet'),
        },
        { line: 'number', snippet: 'string' },
      );
    }
  });

  it('max_hits stops the scan with truncated.by_max_hits', async () => {
    const answer = await liveCall('SearchSource', {
      detail: 'full',
      packages: [sharedPackage()],
      include_subpackages: false,
      object_types: ['FUGR'],
      query: 'FUNCTION',
      max_hits: 1,
    });
    const payload = payloadOf('SearchSource', answer);
    assert.equal(listOf(payload, 'results').length, 1);
    assert.equal(member(member(payload, 'truncated'), 'by_max_hits'), true);
  });
});

liveSuite(['onprem', 'cloud'], 'HandlerSearch search_source', () => {
  /** The shared module's hits in the shared package: hits only, the module's among them, each real. */
  async function expectModuleHits(answer: LiveAnswer): Promise<void> {
    const payload = payloadOf('HandlerSearch search_source', answer);
    expectHitsOnly(payload);
    const results = listOf(payload, 'results');
    expectHitsWithin(results, [sharedPackage()]);
    moduleHit(results);
    await expectHitsReal(results, sharedModule());
  }

  describe('through the server', () => {
    throughServer();

    it('background false answers the hits in the call', async () => {
      const answer = await liveCall('HandlerSearch', {
        action: 'search_source',
        detail: 'full',
        packages: [sharedPackage()],
        include_subpackages: false,
        object_types: ['FUGR'],
        query: sharedModule(),
        background: false,
      });
      await expectModuleHits(answer);
    });

    it('with background true it starts a run, whose answer HandlerScript run_get reads once', async () => {
      const started = await liveCall('HandlerSearch', {
        action: 'search_source',
        detail: 'full',
        packages: [sharedPackage()],
        include_subpackages: false,
        object_types: ['FUGR'],
        query: sharedModule(),
        background: true,
      });
      await expectModuleHits(
        await finishedRun(
          startedRun(started, 'HandlerSearch'),
          'HandlerSearch',
        ),
      );
    });
  });
});

liveSuite(['onprem', 'cloud'], 'SearchSource measurements', () => {
  let connection: GuardedConnection | undefined;

  before(async () => {
    const kind = configuredSystemKind();
    const destination = await getTestDestination();
    if (destination === null || (kind !== 'onprem' && kind !== 'cloud')) {
      throw new Error('the test config names no destination');
    }
    const opened = trackConnection(
      guardedTestConnection(destination.settings, destination.credential, {
        kind,
      }),
    );
    await opened.connect();
    await primeSystemContext(opened);
    connection = opened;
  });

  after(async () => {
    const ending = connection;
    connection = undefined;
    if (ending !== undefined) await endTestConnection(ending);
  });

  const open = (): GuardedConnection => {
    if (connection === undefined) throw new Error('no connection');
    return connection;
  };

  it('a SAP 404 on a source read: its origin, status and adtType through adt-clients', async () => {
    const read = await createAdtClient(open())
      .getClass(classDocuments)
      .read({ className: `ZCL_${MISSING}`.slice(0, 30) }, 'active', {
        analyse: analyseException,
      });
    assert.equal(read.ok, false);
    if (read.ok) return;
    const error = read.getError();
    const shape = {
      origin: error.origin,
      status: error.response?.status,
      adtType: error.adtType,
    };
    console.log(
      `[measured] ${configuredSystemKind()} source 404: ${JSON.stringify(shape)}`,
    );
    assert.equal(typeof shape.origin, 'string');
    assert.equal(shape.status, 404);
  });

  it('function modules named VIEW*: what the quick search lists and what a read answers', async () => {
    const listed = await open().makeAdtRequest<string>({
      url: '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=VIEW*&maxResults=5&objectType=FUGR%2FFF',
      method: 'GET',
      timeout: 0,
      headers: { Accept: 'application/xml' },
    });
    const body = String(listed.data);
    const uris: string[] = [];
    for (const part of body.split('adtcore:uri="').slice(1)) {
      uris.push(part.slice(0, part.indexOf('"')));
    }
    const reads: Array<{ module: string; status: number; starts: boolean }> =
      [];
    for (const uri of uris.slice(0, 3)) {
      const read = await open().makeAdtRequest<string>({
        url: `${uri}/source/main`,
        method: 'GET',
        // No bound: adt-clients sends its reads so.
        timeout: 0,
        headers: { Accept: 'text/plain' },
      });
      reads.push({
        module: uri.slice(uri.lastIndexOf('/') + 1),
        status: read.status,
        starts: String(read.data)
          .trimStart()
          .toUpperCase()
          .startsWith('FUNCTION'),
      });
    }
    console.log(
      `[measured] ${configuredSystemKind()} VIEW* modules: ${JSON.stringify({ status: listed.status, listed: uris.length, reads })}`,
    );
    assert.equal(listed.status, 200);
    for (const read of reads) assert.equal(typeof read.status, 'number');
  });
});

/** A configured value of `search_source_readonly`; empty when not given. */
function searchParam(key: string): string {
  const value = member(
    member(
      getTestCaseDefinition('search_source_readonly', 'test_search_source'),
      'params',
    ),
    key,
  );
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

liveSuite(
  ['onprem'],
  "SearchSource and SearchObject: a logical database's program",
  () => {
    it("SearchObject typed LDBA or untyped names it, typed PROG answers SAP's empty answer; SearchSource over its package scans it", async () => {
      const program = searchParam('ldb_program');
      const pkg = searchParam('ldb_package');
      const query = searchParam('ldb_query');
      if (program === '' || pkg === '' || query === '') {
        skipRunningTest(
          'search_source_readonly names no ldb_program, ldb_package and ldb_query',
        );
        return;
      }
      // SAP files the program as LDBA: typed LDBA or untyped finds it; typed
      // PROG answers SAP's empty answer, one request (no second search).
      for (const objectType of ['LDBA', undefined]) {
        const found = await livePrepare('SearchObject', {
          object_name: program,
          ...(objectType === undefined ? {} : { object_type: objectType }),
        });
        assert.equal(found.isError, false, found.text);
        assert.ok(found.text.includes(program), found.text);
      }
      const typedProg = await livePrepare('SearchObject', {
        object_name: program,
        object_type: 'PROG',
      });
      assert.equal(typedProg.isError, false, typedProg.text);
      assert.ok(typedProg.text.startsWith('# objects 0'), typedProg.text);
      const answer = await liveCall('SearchSource', {
        detail: 'full',
        packages: [pkg],
        include_subpackages: false,
        object_types: ['PROG'],
        object_filter: program,
        query,
      });
      const payload = payloadOf('SearchSource', answer);
      const results = listOf(payload, 'results');
      assert.ok(objectsOf(results) >= 1, answer.text.slice(0, 2000));
      assert.ok(answer.text.includes(program), answer.text.slice(0, 2000));
    });
  },
);
