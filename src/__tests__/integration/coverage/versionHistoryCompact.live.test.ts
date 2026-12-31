/**
 * `HandlerRead`, live, read only: `list`, `source` and `diff`
 * beside `GetObjectVersions`, `GetObjectVersionSource` and
 * `GetObjectVersionDiff`, the answers the same: a version is named by the
 * object and its number in the list, and no list shows its address. The
 * newest and the oldest version are read.
 *
 * - **Both systems:** the shared class, CDS view and function module; a
 *   program (the shared one on premise, SAP's on the cloud, which has no
 *   own); a class, a program and a function module in a namespace, each the
 *   first a repository search finds with a version.
 * - **On premise only** (its table alone lists their versions, or their
 *   names are set there): an include whose name holds `<`, found by a
 *   search; and the configured (`object_versions_read`) include, service
 *   binding, source code plugin and class enhancement, whose two includes'
 *   names hold `=`.
 *
 * A name neither the configuration nor the search gives is a skipped case
 * stating it. Nothing is created, changed or deleted.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { VersionSourceKind } from '../../../lib/adtProjections';
import { READ_TYPES, versionKindOf } from '../../../lib/compact/readGroup';
import { getTestCase } from '../helpers/configHelpers';
import {
  type LiveAnswer,
  liveCall,
  livePrepare,
  liveSuite,
} from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import { member, onPremise, payloadOf, succeeded } from './ownObjects';

/** The version numbers a version list (one object's, detail full) gave, newest first. */
function idsOf(listed: unknown): string[] {
  const versions = member(listed, 'versions');
  assert.ok(Array.isArray(versions), JSON.stringify(listed));
  return versions.map((version) => {
    const id = member(version, 'versionId');
    if (typeof id !== 'string' || id === '') {
      throw new Error(`no versionId: ${JSON.stringify(version)}`);
    }
    return id;
  });
}

/** The newest and the oldest of `ids`. */
function ends(ids: readonly string[]): { from: string; to: string } {
  const to = ids[0];
  const from = ids.at(-1);
  if (to === undefined || from === undefined) throw new Error('no versions');
  return { from, to };
}

/** The type `HandlerRead` names the objects of `kind` by. */
function readTypeOf(kind: VersionSourceKind): string {
  const variant = onPremise() ? 'onprem' : 'cloud';
  const type = READ_TYPES[variant].find((each) => versionKindOf(each) === kind);
  if (type === undefined) throw new Error(`HandlerRead reads no ${kind}`);
  return type;
}

/** Both succeeded with the same text; `ids` are named when they did not. */
function same(
  action: string,
  compact: LiveAnswer,
  core: LiveAnswer,
  ...ids: string[]
): void {
  const step = [action, ...ids].join(' ');
  succeeded(`${step} on core`, core);
  succeeded(`HandlerRead ${step}`, compact);
  assert.equal(compact.text, core.text, step);
}

/** The versions `ids` of the object read on compact as on core: the newest, and the oldest compared with it. */
async function readsWhatWasListed(
  object_type: VersionSourceKind,
  object_name: string,
  ids: readonly string[],
): Promise<void> {
  const { from, to } = ends(ids);
  const source = { object_type, object_name, version_id: to };
  const read = await livePrepare('HandlerRead', {
    part: 'version_source',
    ...source,
    object_type: readTypeOf(object_type),
  });
  same('source', read, await livePrepare('GetObjectVersionSource', source), to);
  const text = member(payloadOf(read), 'source');
  assert.ok(typeof text === 'string' && text !== '', `${to}: ${read.text}`);
  const two = {
    object_type,
    object_name,
    version_id_from: from,
    version_id_to: to,
  };
  same(
    'diff',
    await livePrepare('HandlerRead', {
      part: 'version_diff',
      ...two,
      object_type: readTypeOf(object_type),
    }),
    await livePrepare('GetObjectVersionDiff', two),
    from,
    to,
  );
}

/** The object's history on compact as on core, then its versions read; a function module's group is found by the tool. */
async function roundTrip(
  object_type: VersionSourceKind,
  object_name: string,
): Promise<void> {
  const asked = { object_type, object_name, detail: 'full' };
  const listed = await livePrepare('HandlerRead', {
    part: 'versions',
    ...asked,
    object_type: readTypeOf(object_type),
  });
  same('list', listed, await livePrepare('GetObjectVersions', asked));
  assert.ok(!listed.text.includes('/sap/bc/adt'), listed.text);
  await readsWhatWasListed(object_type, object_name, idsOf(payloadOf(listed)));
}

/** What a search is asked, and which of its hits a case takes. */
interface Wanted {
  readonly pattern: string;
  /** The search name the hits are filtered by. */
  readonly searched: string;
  /** The ADT type of the hits taken. */
  readonly type: string;
  /** What each name taken holds. */
  readonly holds: string;
}

/**
 * The first object `wanted` names whose history holds a version, of the
 * first five hits; `undefined` when there is none.
 */
async function withHistory(
  object_type: VersionSourceKind,
  { pattern, searched, type, holds }: Wanted,
): Promise<string | undefined> {
  const found = succeeded(
    `SearchObject ${searched} ${pattern}`,
    await livePrepare('SearchObject', {
      object_name: pattern,
      object_type: searched,
      max_results: 50,
    }),
  );
  // A table: one line per hit, tab-separated, its name and its type first.
  const hits = found.text
    .split('\n')
    .map((line) => line.split('\t'))
    .flatMap(([name, hit]) =>
      name?.includes(holds) && hit === type ? [name] : [],
    );
  for (const object_name of hits.slice(0, 5)) {
    const listed = succeeded(
      `GetObjectVersions ${object_type} ${object_name}`,
      await livePrepare('GetObjectVersions', {
        object_type,
        object_name,
        detail: 'full',
      }),
    );
    if (idsOf(payloadOf(listed)).length > 0) return object_name;
  }
  return undefined;
}

/** The round trip of the object the search finds; the case skipped when it finds none. */
async function roundTripOfFound(
  object_type: VersionSourceKind,
  wanted: Wanted,
): Promise<void> {
  const name = await withHistory(object_type, wanted);
  if (name === undefined) {
    skipRunningTest(
      `the search ${wanted.searched} ${wanted.pattern} found no ${object_type} with a version`,
    );
    return;
  }
  await roundTrip(object_type, name);
}

/** The name the configuration gives as `param`; the case skipped when it gives none. */
function configuredName(param: string): string | undefined {
  const name = member(
    getTestCase('object_versions_read', 'read_version_kinds')?.params,
    param,
  );
  if (typeof name === 'string' && name !== '') return name;
  skipRunningTest(
    `object_versions_read.test_cases[name=read_version_kinds].params.${param} is not set`,
  );
  return undefined;
}

liveSuite(['onprem', 'cloud'], 'HandlerRead answers as core', () => {
  it('list, source and diff of a class', async () => {
    const asked = { object_type: 'class', object_name: 'ZCL_MCP_SHARED_CLS' };
    const terse = await liveCall('HandlerRead', {
      part: 'versions',
      object_type: 'CLASS',
      object_name: 'ZCL_MCP_SHARED_CLS',
    });
    same('list', terse, await livePrepare('GetObjectVersions', asked));
    const full = succeeded(
      'GetObjectVersions full',
      await livePrepare('GetObjectVersions', { ...asked, detail: 'full' }),
    );
    const ids = idsOf(payloadOf(full));
    // The terse list names every version by its number.
    for (const id of ids) {
      assert.ok(terse.text.includes(id), `${id}: ${terse.text}`);
    }
    const { from, to } = ends(ids);
    const read = await liveCall('HandlerRead', {
      part: 'version_source',
      object_type: 'CLASS',
      object_name: 'ZCL_MCP_SHARED_CLS',
      version_id: to,
    });
    same(
      'source',
      read,
      await livePrepare('GetObjectVersionSource', {
        object_type: 'class',
        object_name: 'ZCL_MCP_SHARED_CLS',
        version_id: to,
      }),
      to,
    );
    assert.ok(
      read.text.toLowerCase().includes('class zcl_mcp_shared_cls'),
      read.text,
    );
    const compared = await liveCall('HandlerRead', {
      part: 'version_diff',
      object_type: 'CLASS',
      object_name: 'ZCL_MCP_SHARED_CLS',
      version_id_from: from,
      version_id_to: to,
    });
    same(
      'diff',
      compared,
      await livePrepare('GetObjectVersionDiff', {
        object_type: 'class',
        object_name: 'ZCL_MCP_SHARED_CLS',
        version_id_from: from,
        version_id_to: to,
      }),
      from,
      to,
    );
  });

  it('a CDS view', async () => {
    await roundTrip('ddl', 'ZMCP_SHR_I_ROOT');
  });

  it('a function module, its group found by the tool', async () => {
    await roundTrip('function_module', 'Z_MCP_SHR_FM');
  });

  it('a program', async () => {
    if (onPremise()) {
      await roundTrip('program', 'ZMCP_SHR_PROG');
      return;
    }
    await roundTripOfFound('program', {
      pattern: 'RS*',
      searched: 'PROG',
      type: 'PROG/P',
      holds: 'RS',
    });
  });

  it('a class in a namespace', async () => {
    await roundTripOfFound('class', {
      pattern: '/*',
      searched: 'CLAS',
      type: 'CLAS/OC',
      holds: '/',
    });
  });

  it('a program in a namespace', async () => {
    await roundTripOfFound('program', {
      pattern: '/*',
      searched: 'PROG',
      type: 'PROG/P',
      holds: '/',
    });
  });

  it('a function module in a namespace', async () => {
    await roundTripOfFound('function_module', {
      pattern: '/*',
      searched: 'FUNC',
      type: 'FUGR/FF',
      holds: '/',
    });
  });
});

liveSuite(['onprem'], 'HandlerRead answers as core, on premise', () => {
  it('an include whose name holds an angle bracket', async () => {
    await roundTripOfFound('include', {
      pattern: '<*',
      searched: 'INCL',
      type: 'PROG/I',
      holds: '<',
    });
  });

  it('an include', async () => {
    const name = configuredName('include_name');
    if (name !== undefined) await roundTrip('include', name);
  });

  it('a service binding', async () => {
    const name = configuredName('service_binding_name');
    if (name !== undefined) await roundTrip('service_binding', name);
  });

  it('a source code plugin', async () => {
    const name = configuredName('enhancement_name');
    if (name !== undefined) await roundTrip('enhancement', name);
  });

  it('a class enhancement, its two includes', async () => {
    const name = configuredName('class_enhancement_name');
    if (name === undefined) return;
    const asked = {
      object_type: 'enhancement',
      object_name: name,
      detail: 'full',
    };
    const listed = await livePrepare('HandlerRead', {
      part: 'versions',
      ...asked,
      object_type: readTypeOf('enhancement'),
    });
    same('list', listed, await livePrepare('GetObjectVersions', asked));
    const parts = payloadOf(listed);
    assert.ok(Array.isArray(parts) && parts.length === 2, listed.text);
    for (const part of parts) {
      assert.equal(member(part, 'object_type'), 'include', listed.text);
      await readsWhatWasListed(
        'include',
        String(member(part, 'object_name')),
        idsOf(part),
      );
    }
  });
});
