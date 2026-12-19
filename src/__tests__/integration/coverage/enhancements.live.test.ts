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
 * - compact `HandlerGet` beside each: the spot and the plugin by name, and
 *   the bindings (`part: "enhancements"`) of a program, an include, a class
 *   and a function group SAP delivers, compared with `GetEnhancements` of the
 *   same object: the same implementations, or the same refusal.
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
import { member, payloadOf, succeeded } from './ownObjects';

/** The names a search table lists of `type`: a header, then name, type, … per line. */
async function found(objectType: string, kind: string): Promise<string[]> {
  const table = succeeded(
    `SearchObject ${objectType}`,
    await livePrepare('SearchObject', {
      object_name: '*',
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

/** The `name` of each entry of a list, read by shape, in order. */
function namesOf(list: unknown): unknown[] {
  assert.ok(Array.isArray(list), 'a list of implementations');
  return list.map((entry) => member(entry, 'name'));
}

/**
 * Compact's bindings of an object against core's read of the same one: the
 * same implementations (core lists one entry per plugin's source, so a name
 * may repeat there), or the same refusal of both.
 */
async function sameAsCore(
  objectType: string,
  objectName: string,
  compact: LiveAnswer,
  program?: string,
): Promise<void> {
  const core = await livePrepare('GetEnhancements', {
    object_name: objectName,
    object_type: objectType,
    detail: 'full',
    ...(program === undefined ? {} : { program }),
  });
  assert.equal(compact.isError, core.isError, compact.text);
  if (compact.isError) {
    assert.equal(
      member(payloadOf(compact), 'status'),
      member(payloadOf(core), 'status'),
      compact.text,
    );
    return;
  }
  const bindings = payloadOf(compact);
  assert.equal(member(bindings, 'object_name'), objectName);
  assert.equal(member(bindings, 'object_type'), objectType);
  const listed = new Set(namesOf(member(bindings, 'implementations')));
  const read = namesOf(member(payloadOf(core), 'enhancements'));
  assert.deepEqual(
    read.filter((name) => !listed.has(name)),
    [],
  );
}

/**
 * What the search found: the first BAdI spot and the first source code
 * plugin, with the source core read of it.
 */
const names: { spot?: string; plugin?: string; source?: unknown } = {};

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

    it('HandlerGet lists the bindings of a program', async () => {
      const read = await liveCall('HandlerGet', {
        object_type: 'PROGRAM',
        part: 'enhancements',
        program_name: 'SAPMV45A',
      });
      await sameAsCore('program', 'SAPMV45A', read);
    });

    it('HandlerGet lists the bindings of an include', async () => {
      const read = await liveCall('HandlerGet', {
        object_type: 'INCLUDE',
        part: 'enhancements',
        include_name: 'MV45AFZZ',
        program: 'SAPMV45A',
      });
      await sameAsCore('include', 'MV45AFZZ', read, 'SAPMV45A');
    });

    it('HandlerGet lists the bindings of a class', async () => {
      const read = await liveCall('HandlerGet', {
        object_type: 'CLASS',
        part: 'enhancements',
        class_name: 'CL_GUI_ALV_GRID',
      });
      await sameAsCore('class', 'CL_GUI_ALV_GRID', read);
    });

    it('HandlerGet lists the bindings of a function group', async () => {
      const read = await liveCall('HandlerGet', {
        object_type: 'FUNCTION_GROUP',
        part: 'enhancements',
        function_group_name: 'SLVC_FULLSCREEN',
      });
      await sameAsCore('function_group', 'SLVC_FULLSCREEN', read);
    });
  });
});

liveSuite(['onprem'], 'Source code plugin reads', () => {
  it('the search finds a source code plugin', async () => {
    const [plugin] = await found('ENHO', 'ENHO/XHH');
    if (plugin === undefined) {
      throw new Error('the search found no source code plugin');
    }
    names.plugin = plugin;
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

    it('the bindings of a standard program name the plugins added to it', async () => {
      const read = await liveCall('HandlerGet', {
        object_type: 'PROGRAM',
        part: 'enhancements',
        program_name: 'SAPMV45A',
      });
      const bindings = payloadOf(succeeded('HandlerGet bindings', read));
      assert.notEqual(namesOf(member(bindings, 'implementations')).length, 0);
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
  });
});
