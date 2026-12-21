/**
 * Enhancement reads, live, of SAP's own objects found by a repository search
 * (read only, nothing created):
 *
 * - on both systems, `GetEnhancementSpot` reads the first BAdI enhancement
 *   spot the search finds;
 * - on premise, `GetEnhancementImpl` reads the first source code plugin
 *   (`ENHO/XHH`) the search finds;
 * - on the cloud, `GetEnhancementImpl` answers SAP's refusal of the first
 *   one the search finds as SAP gave it. Source code plugins are not
 *   supported in ABAP Cloud (SAP's `CL_ENH_ADT_HOOK_IMPL_WB_ACCESS`), and the
 *   cloud system answers their read 403 ExceptionResourceNoAuthorization,
 *   SADT_RESOURCE 003, from the ADT dispatcher's `S_ADT_RES` check on the
 *   URI (measured 2026-11-15 and 2026-11-29; the same answer is in
 *   adt-clients' corpus,
 *   `conformance/abap-cloud/ENHO-XHH--enh_copy_test_03--03-metadata.body.xml`).
 *   The tool stays served there, and that answer is the tool's (the owner's
 *   decision, 2026-11-29);
 * - on premise, the metadata of that plugin and of the first BAdI
 *   implementation (`ENHO/XHB`) the search finds, by name alone on both sets;
 *   on the cloud, SAP's refusal of the plugin's;
 * - compact `HandlerGet` beside each: the spot and the plugin by name;
 * - the bindings (`part: "enhancements"`) of a program, an include, a class,
 *   a function group and a function module (by its include), against `GetEnhancements` of the same object: the
 *   same implementations, compared both ways. On premise the hosts come from
 *   the plugins the search answers: ENHOBJ names the objects each hooks, and
 *   the first of a type that core lists with its plugin is read; the plugin
 *   must be in both lists. A type ENHOBJ names none of is skipped with that
 *   reason. A function group lists only the plugins of its main source, and
 *   ENHOBJ does not say which those are: it names the include (`REPS`) or
 *   the function module (`FUNC`) a plugin sits in for some plugins only. So
 *   the group's host is sought among the plugins without such a row that
 *   are named after the group's main program (`…SAPL<group>`), and the first
 *   core lists with its plugin is read. A module's plugin is read on the
 *   module's include (measured 2026-12-19). On the cloud SAP reads no plugin, so no
 *   host known to have one is found there: the case states that SAP answers
 *   the read of a host and refuses none (measured for a class and a function
 *   group in adt-clients' corpus, `headers/abap-cloud`; not yet for a
 *   program and an include).
 *
 * The calls go through the in-process server (`throughServer`): these tools
 * answer a JSON content item, which the server's registration serialises to
 * text.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type LiveAnswer,
  liveCall,
  livePrepare,
  liveSuite,
  throughServer,
} from '../helpers/live';
import { assertEquals } from '../helpers/liveAssert';
import { member, orSkipped, payloadOf, succeeded } from './ownObjects';

/** The names a search table lists of `type`: a header, then name, type, … per line. */
async function found(
  objectType: string,
  kind: string,
  mask = '*',
): Promise<string[]> {
  const table = succeeded(
    `SearchObject ${objectType}`,
    await livePrepare('SearchObject', {
      object_name: mask,
      object_type: objectType,
      max_results: 1000,
    }),
  );
  return table.text
    .split('\n')
    .slice(1)
    .map((line) => line.split('\t'))
    .filter(([, type]) => type === kind)
    .map(([name]) => name ?? '');
}

/** The distinct `name`s of a list's entries, read by shape, sorted. */
function namesOf(list: unknown): string[] {
  assert.ok(Array.isArray(list), 'a list of implementations');
  return [
    ...new Set(list.map((entry) => String(member(entry, 'name')))),
  ].sort();
}

/** Core's read of an object's enhancements. */
const coreRead = (objectType: HostType, objectName: string) =>
  livePrepare('GetEnhancements', {
    object_name: objectName,
    object_type: objectType,
    detail: 'full',
  });

/** The implementations core's read lists. */
const coreNames = (read: LiveAnswer): string[] =>
  namesOf(
    member(payloadOf(succeeded('GetEnhancements', read)), 'enhancements'),
  );

/** Compact's bindings of `host`: the object asked, and core's implementations, no fewer and no more. */
function expectBindings(
  host: Host,
  objectType: HostType,
  compact: LiveAnswer,
): void {
  const bindings = payloadOf(succeeded(`HandlerGet ${host.name}`, compact));
  assert.equal(member(bindings, 'object_name'), host.name);
  assert.equal(member(bindings, 'object_type'), objectType);
  const listed = namesOf(member(bindings, 'implementations'));
  assert.deepEqual(listed, host.implementations);
  if (host.plugin !== undefined) assert.ok(listed.includes(host.plugin));
}

type HostType = 'program' | 'include' | 'class' | 'function_group';

/** An object, with the implementations core lists of it; `plugin`, one known to hook it. */
interface Host {
  readonly name: string;
  readonly plugin?: string;
  readonly implementations: readonly string[];
}

/** The host types sought among the plugins the search answered. */
type SearchedType = Exclude<HostType, 'function_group'>;

/** ENHOBJ's object type of each of them. */
const HOST_OBJECTS: Readonly<Record<SearchedType, string>> = {
  program: 'PROG',
  include: 'REPS',
  class: 'CLAS',
};

/** `list` in parts of a hundred, what one SQL read names. */
const inHundreds = (list: readonly string[]): string[][] =>
  Array.from({ length: Math.ceil(list.length / 100) }, (_, part) =>
    list.slice(part * 100, (part + 1) * 100),
  );

/** A plugin and an object it hooks. */
interface Hook {
  readonly plugin: string;
  readonly name: string;
}

/** The objects of `type` each of `plugins` hooks, by ENHOBJ. */
async function hooked(
  plugins: readonly string[],
  type: SearchedType,
): Promise<Hook[]> {
  const named = plugins.map((name) => `'${name}'`).join(', ');
  const read = succeeded(
    'GetSqlQuery ENHOBJ',
    await livePrepare('GetSqlQuery', {
      sql_query: `SELECT DISTINCT enhname, obj_name FROM enhobj WHERE version = 'A' AND obj_type = '${HOST_OBJECTS[type]}' AND enhname IN ( ${named} )`,
      row_number: 1000,
      detail: 'medium',
    }),
  );
  const listed = member(payloadOf(read), 'rows');
  assert.ok(Array.isArray(listed), read.text);
  return (
    listed
      .map((row) => ({
        plugin: String(member(row, 'ENHNAME')),
        name: String(member(row, 'OBJ_NAME')),
      }))
      // A function group's main program: compact reads it as its group.
      .filter(({ name }) => type !== 'program' || !name.startsWith('SAPL'))
  );
}

/** The first of `hooks` core lists with its plugin; what it answered for the others goes to `failed`. */
async function firstListed(
  type: HostType,
  hooks: readonly Hook[],
  failed: string[],
): Promise<Host | undefined> {
  for (const { plugin, name } of hooks) {
    const read = await coreRead(type, name);
    if (read.isError) {
      failed.push(`${name}: ${read.text}`);
      continue;
    }
    const implementations = coreNames(read);
    if (implementations.includes(plugin)) {
      return { name, plugin, implementations };
    }
    failed.push(`${name}: ${plugin} is not listed`);
  }
  return undefined;
}

/** Source code plugins in function groups, by ENHOBJ: `joined` and `where` add to the read, `host` names the object of a row. */
async function inGroups(
  fields: string,
  joined: string,
  where: string,
  host: (row: unknown) => string,
): Promise<Hook[]> {
  const read = succeeded(
    'GetSqlQuery ENHOBJ',
    await livePrepare('GetSqlQuery', {
      sql_query: `SELECT o~enhname, ${fields} FROM enhobj AS o INNER JOIN enhheader AS h ON h~enhname = o~enhname AND h~version = o~version ${joined} WHERE o~version = 'A' AND h~enhtooltype = 'HOOK_IMPL' AND o~main_type = 'FUGR' AND o~main_name NOT LIKE '/%' AND ${where}`,
      row_number: 200,
      detail: 'medium',
    }),
  );
  const listed = member(payloadOf(read), 'rows');
  assert.ok(Array.isArray(listed), read.text);
  return listed.map((row) => ({
    plugin: String(member(row, 'ENHNAME')),
    name: host(row),
  }));
}

/** A function group whose main source holds a plugin: the first core lists, of the candidates the header names. */
async function groupWithPlugin(): Promise<Host | undefined> {
  const hooks = await inGroups(
    'o~main_name',
    '',
    "o~obj_type = 'FUGR' AND o~enhname LIKE '%SAPL%' AND NOT EXISTS ( SELECT enhname FROM enhobj AS p WHERE p~enhname = o~enhname AND p~version = o~version AND p~pgmid = 'LIMU' )",
    (row) => String(member(row, 'MAIN_NAME')),
  );
  const failed: string[] = [];
  const host = await firstListed(
    'function_group',
    hooks.filter(({ plugin, name }) => plugin.endsWith(`SAPL${name}`)),
    failed,
  );
  if (host === undefined) assert.deepEqual(failed, []);
  return host;
}

/** The include of a function module a plugin sits in (TFDIR states its number). */
async function moduleWithPlugin(): Promise<Host | undefined> {
  const hooks = await inGroups(
    'o~main_name, t~include',
    'INNER JOIN tfdir AS t ON t~funcname = o~obj_name',
    "o~obj_type = 'FUNC' AND o~pgmid = 'LIMU'",
    (row) => `L${member(row, 'MAIN_NAME')}U${member(row, 'INCLUDE')}`,
  );
  const failed: string[] = [];
  const host = await firstListed('include', hooks, failed);
  if (host === undefined) assert.deepEqual(failed, []);
  return host;
}

/**
 * A host of `type` of the plugins the first search answered (that set, no
 * more): the first whose bindings core lists with the plugin ENHOBJ names
 * for it. Undefined where ENHOBJ names no object of the type for any of
 * them. Where it names some and core lists the plugin on none, the case
 * fails, with each object's answer.
 */
async function hostWithPlugins(type: SearchedType): Promise<Host | undefined> {
  const failed: string[] = [];
  for (const some of inHundreds(names.plugins ?? [])) {
    const host = await firstListed(type, await hooked(some, type), failed);
    if (host !== undefined) return host;
  }
  assert.deepEqual(failed, [], `GetEnhancements of each ${type} ENHOBJ names`);
  return undefined;
}

/** The reason a case without a host is skipped with: what was checked. */
const noHost = (type: SearchedType) =>
  `ENHOBJ names no ${type} as a host of the ${names.plugins?.length ?? 0} source code plugins the search answered${type === 'program' ? ' (main programs of function groups aside)' : ''}`;

/**
 * What the search found: the first BAdI spot, the source code plugins, and
 * the source core read of the first of them.
 */
const names: {
  spot?: string;
  plugin?: string;
  badi?: string;
  plugins?: readonly string[];
  source?: unknown;
} = {};

liveSuite(['onprem', 'cloud'], 'Enhancement reads', () => {
  // The search runs on the suite's own runner (the entry's answer, a
  // table); the reads under test through the server.
  it('the search finds a BAdI spot', async () => {
    const [spot] = await found('ENHS', 'ENHS/XSB');
    if (spot === undefined) throw new Error('the search found no BAdI spot');
    names.spot = spot;
  });

  describe('through the server', () => {
    throughServer();

    it('GetEnhancementSpot reads a BAdI enhancement spot', async () => {
      const { spot } = names;
      if (spot === undefined) throw new Error('no BAdI spot was found');
      const read = await liveCall('GetEnhancementSpot', {
        enhancement_spot: spot,
      });
      assert.ok(succeeded('GetEnhancementSpot', read).text.includes(spot));
    });

    it('HandlerGet reads the same spot', async () => {
      const { spot } = names;
      if (spot === undefined) throw new Error('no BAdI spot was found');
      const read = await liveCall('HandlerGet', {
        object_type: 'ENHANCEMENT_SPOT',
        part: 'metadata',
        enhancement_spot: spot,
      });
      assert.ok(succeeded('HandlerGet spot', read).text.includes(spot));
    });
  });
});

liveSuite(['onprem'], 'Source code plugin reads', () => {
  it('the search finds a source code plugin', async () => {
    const plugins = await found('ENHO', 'ENHO/XHH');
    const [plugin] = plugins;
    if (plugin === undefined) {
      throw new Error('the search found no source code plugin');
    }
    names.plugin = plugin;
    names.plugins = plugins;
  });

  it('the search finds a BAdI implementation', async () => {
    const [badi] = await found('ENHO', 'ENHO/XHB');
    if (badi === undefined) {
      throw new Error('the search found no BAdI implementation');
    }
    names.badi = badi;
  });

  describe('through the server', () => {
    throughServer();

    it('GetEnhancementImpl reads a source code plugin', async () => {
      const { plugin } = names;
      if (plugin === undefined)
        throw new Error('no source code plugin was found');
      const read = await liveCall('GetEnhancementImpl', {
        enhancement_spot: 'enhoxhh',
        enhancement_name: plugin,
        part: 'source',
      });
      const payload = payloadOf(succeeded('GetEnhancementImpl', read));
      assert.equal(member(payload, 'enhancement_name'), plugin);
      assert.equal(member(payload, 'status'), undefined);
      assert.equal(typeof member(payload, 'source_code'), 'string');
      names.source = member(payload, 'source_code');
    });

    it('HandlerGet reads the same plugin by its name', async () => {
      const { plugin, source } = names;
      if (plugin === undefined || source === undefined)
        throw new Error('no source code plugin was read');
      const read = await liveCall('HandlerGet', {
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        part: 'source',
        enhancement_name: plugin,
      });
      const payload = payloadOf(succeeded('HandlerGet plugin', read));
      assert.equal(member(payload, 'enhancement_name'), plugin);
      assert.equal(member(payload, 'source_code'), source);
    });

    it('GetEnhancementImpl and HandlerGet read the metadata of the plugin', async () => {
      const { plugin } = names;
      if (plugin === undefined)
        throw new Error('no source code plugin was found');
      const core = await liveCall('GetEnhancementImpl', {
        enhancement_name: plugin,
        part: 'metadata',
      });
      const metadata = member(
        payloadOf(succeeded('GetEnhancementImpl', core)),
        'metadata',
      );
      assert.equal(member(metadata, 'name'), plugin);
      assert.equal(member(metadata, 'type'), 'ENHO/XHH');
      assert.equal(member(metadata, 'tool_type'), 'HOOK_IMPL');
      const compact = await liveCall('HandlerGet', {
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        part: 'metadata',
        enhancement_name: plugin,
      });
      assert.deepEqual(
        member(payloadOf(succeeded('HandlerGet plugin', compact)), 'metadata'),
        metadata,
      );
    });

    it('GetEnhancementImpl and HandlerGet read a BAdI implementation by its name', async () => {
      const { badi } = names;
      if (badi === undefined)
        throw new Error('no BAdI implementation was found');
      const core = await liveCall('GetEnhancementImpl', {
        enhancement_name: badi,
        part: 'metadata',
      });
      const metadata = member(
        payloadOf(succeeded('GetEnhancementImpl', core)),
        'metadata',
      );
      assert.equal(member(metadata, 'name'), badi);
      assert.equal(member(metadata, 'type'), 'ENHO/XHB');
      assert.equal(member(metadata, 'tool_type'), 'BADI_IMPL');
      assert.ok(Array.isArray(member(metadata, 'badi_implementations')));
      const compact = await liveCall('HandlerGet', {
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        part: 'metadata',
        enhancement_name: badi,
      });
      assert.deepEqual(
        member(payloadOf(succeeded('HandlerGet BAdI', compact)), 'metadata'),
        metadata,
      );
    });

    it('HandlerGet lists the plugins of a program as GetEnhancements does', async (t) => {
      const host = await hostWithPlugins('program');
      if (!orSkipped(t, host, noHost('program'))) return;
      const read = await liveCall('HandlerGet', {
        object_type: 'PROGRAM',
        part: 'enhancements',
        program_name: host.name,
      });
      expectBindings(host, 'program', read);
    });

    it('HandlerGet lists the plugins of an include as GetEnhancements does', async (t) => {
      const host = await hostWithPlugins('include');
      if (!orSkipped(t, host, noHost('include'))) return;
      const read = await liveCall('HandlerGet', {
        object_type: 'INCLUDE',
        part: 'enhancements',
        include_name: host.name,
      });
      expectBindings(host, 'include', read);
    });

    it('HandlerGet lists the plugins of a class as GetEnhancements does', async (t) => {
      const host = await hostWithPlugins('class');
      if (!orSkipped(t, host, noHost('class'))) return;
      const read = await liveCall('HandlerGet', {
        object_type: 'CLASS',
        part: 'enhancements',
        class_name: host.name,
      });
      expectBindings(host, 'class', read);
    });

    it('HandlerGet lists the plugins of a function group as GetEnhancements does', async (t) => {
      const host = await groupWithPlugin();
      if (
        !orSkipped(
          t,
          host,
          'ENHOBJ names no source code plugin in the main source of a function group',
        )
      )
        return;
      const read = await liveCall('HandlerGet', {
        object_type: 'FUNCTION_GROUP',
        part: 'enhancements',
        function_group_name: host.name,
      });
      expectBindings(host, 'function_group', read);
    });

    it('HandlerGet lists the plugins of a function module on its include, as GetEnhancements does', async (t) => {
      const host = await moduleWithPlugin();
      if (
        !orSkipped(
          t,
          host,
          'ENHOBJ names no source code plugin in a function module',
        )
      )
        return;
      const read = await liveCall('HandlerGet', {
        object_type: 'INCLUDE',
        part: 'enhancements',
        include_name: host.name,
      });
      expectBindings(host, 'include', read);
    });
  });
});

liveSuite(['cloud'], 'Source code plugin reads refused', () => {
  it('the search finds a source code plugin', async () => {
    const [plugin] = await found('ENHO', 'ENHO/XHH');
    if (plugin === undefined) {
      throw new Error('the search found no source code plugin');
    }
    names.plugin = plugin;
  });

  describe('through the server', () => {
    throughServer();

    it("GetEnhancementImpl answers SAP's 403 as SAP gave it", async () => {
      const { plugin } = names;
      if (plugin === undefined)
        throw new Error('no source code plugin was found');
      const read = await liveCall('GetEnhancementImpl', {
        enhancement_spot: 'enhoxhh',
        enhancement_name: plugin,
        part: 'source',
      });
      assert.equal(read.isError, true, read.text);
      const payload = payloadOf(read);
      assert.equal(member(payload, 'status'), 403, read.text);
      assert.equal(member(payload, 'step'), 'read enhancement source');
      assert.equal(
        member(payload, 'adt_type'),
        'ExceptionResourceNoAuthorization',
        read.text,
      );
      const messages = member(payload, 'messages');
      const first: unknown = Array.isArray(messages) ? messages[0] : undefined;
      const t100 = member(first, 't100');
      assertEquals(
        {
          code: member(first, 'code'),
          id: member(t100, 'id'),
          no: member(t100, 'no'),
        },
        {
          code: 'ExceptionResourceNoAuthorization',
          id: 'SADT_RESOURCE',
          no: '003',
        },
      );
      assert.equal(typeof member(first, 'text'), 'string', read.text);
    });

    it('HandlerGet answers the same refusal', async () => {
      const { plugin } = names;
      if (plugin === undefined)
        throw new Error('no source code plugin was found');
      const read = await liveCall('HandlerGet', {
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        part: 'source',
        enhancement_name: plugin,
      });
      assert.equal(read.isError, true, read.text);
      assert.equal(member(payloadOf(read), 'status'), 403, read.text);
    });

    it('the metadata read answers the same refusal on both sets', async () => {
      const { plugin } = names;
      if (plugin === undefined)
        throw new Error('no source code plugin was found');
      const core = await liveCall('GetEnhancementImpl', {
        enhancement_spot: 'enhoxhh',
        enhancement_name: plugin,
        part: 'metadata',
      });
      assert.equal(core.isError, true, core.text);
      assert.equal(member(payloadOf(core), 'status'), 403, core.text);
      const compact = await liveCall('HandlerGet', {
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        part: 'metadata',
        enhancement_name: plugin,
      });
      assert.equal(compact.isError, true, compact.text);
      assert.equal(member(payloadOf(compact), 'status'), 403, compact.text);
    });
  });
});

liveSuite(['cloud'], 'Enhancement bindings of a host', () => {
  const hosts: Partial<Record<HostType, string>> = {};
  it('the search names an object of each type', async () => {
    const [program] = await found('PROG', 'PROG/P');
    if (program !== undefined) hosts.program = program;
    const [include] = await found('PROG', 'PROG/I');
    if (include !== undefined) hosts.include = include;
    const [ownClass] = await found('CLAS', 'CLAS/OC', 'Z*');
    if (ownClass !== undefined) hosts.class = ownClass;
    const [ownGroup] = await found('FUGR', 'FUGR/F', 'Z*');
    if (ownGroup !== undefined) hosts.function_group = ownGroup;
  });

  describe('through the server', () => {
    throughServer();

    it('SAP answers the bindings of a program, the same on both sets', async (t) => {
      const name = hosts.program;
      if (!orSkipped(t, name, 'the search finds no program on this system'))
        return;
      const read = await liveCall('HandlerGet', {
        object_type: 'PROGRAM',
        part: 'enhancements',
        program_name: name,
      });
      const implementations = coreNames(await coreRead('program', name));
      expectBindings({ name, implementations }, 'program', read);
    });

    it('SAP answers the bindings of an include, the same on both sets', async (t) => {
      const name = hosts.include;
      if (!orSkipped(t, name, 'the search finds no include on this system'))
        return;
      const read = await liveCall('HandlerGet', {
        object_type: 'INCLUDE',
        part: 'enhancements',
        include_name: name,
      });
      const implementations = coreNames(await coreRead('include', name));
      expectBindings({ name, implementations }, 'include', read);
    });

    it('SAP answers the bindings of a class, the same on both sets', async (t) => {
      const name = hosts.class;
      if (!orSkipped(t, name, 'the search finds no class on this system'))
        return;
      const read = await liveCall('HandlerGet', {
        object_type: 'CLASS',
        part: 'enhancements',
        class_name: name,
      });
      const implementations = coreNames(await coreRead('class', name));
      expectBindings({ name, implementations }, 'class', read);
    });

    it('SAP answers the bindings of a function group, the same on both sets', async (t) => {
      const name = hosts.function_group;
      if (
        !orSkipped(t, name, 'the search finds no function_group on this system')
      )
        return;
      const read = await liveCall('HandlerGet', {
        object_type: 'FUNCTION_GROUP',
        part: 'enhancements',
        function_group_name: name,
      });
      const implementations = coreNames(await coreRead('function_group', name));
      expectBindings({ name, implementations }, 'function_group', read);
    });
  });
});
