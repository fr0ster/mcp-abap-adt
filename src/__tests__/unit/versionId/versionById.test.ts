/**
 * A version is named by its object and its number (the owner, 2026-12-31):
 * the source and diff reads, core generic, core per type and compact, read
 * the object's version list once and then each version's content by the
 * address its entry gives, and no answer but detail `raw` shows an address.
 * Real adt-clients code on a recording connection; no SAP.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import {
  VERSION_LIST_KINDS,
  VERSION_SOURCE_KINDS,
  VERSIONED_KINDS,
} from '../../../lib/adtProjections';
import { READ_TYPES, versionKindOf } from '../../../lib/compact/readGroup';
import type {
  HandlerContext,
  ToolArgs,
} from '../../../lib/handlers/interfaces';
import { viewToolOf } from '../../../lib/resources/providerView';
import { resourcesListing } from '../../helpers/listedResources';
import type { RecordingConnection } from '../../helpers/recordingConnection';
import { servedEntries } from '../../helpers/servedEntries';
import type { SystemKind } from '../../helpers/servedTools';
import { toolAnswer } from '../../helpers/toolAnswer';
import {
  MODULE,
  VERSION_IDS,
  versionedSystem,
} from '../../helpers/versionFeed';

const SCRIPT = 'mcp-abap://library/workaround/read-version-history.js';
const KINDS = ['onprem', 'cloud'] as const;

/** `tool` called with `args` on `connection`: its text and whether it failed. */
async function called(
  tool: string,
  args: ToolArgs,
  kind: SystemKind = 'onprem',
  connection: RecordingConnection = versionedSystem(kind),
  extra: Partial<HandlerContext> = {},
) {
  const entry = servedEntries(kind).get(tool);
  assert.ok(entry !== undefined, `${tool} is served ${kind}`);
  const answer = toolAnswer(await entry.call({ connection, ...extra }, args));
  return {
    text: answer.content?.[0]?.text ?? '',
    isError: answer.isError === true,
    /** The requests that read versions: the lists and the contents. */
    sent: connection.requests
      .map(({ url }) => url)
      .filter((url) => url.includes('/versions')),
    all: connection.requests.length,
  };
}

/** The name `kind` is read by: a function module's is the corpus's. */
const nameOf = (kind: string) =>
  kind === 'function_module' ? MODULE.name : 'ZOBJ_A';

/** The compact type of the version kind `kind` on `variant`. */
function typeOf(kind: string, variant: SystemKind): string {
  const type = READ_TYPES[variant].find((each) => versionKindOf(each) === kind);
  assert.ok(type !== undefined, kind);
  return type;
}

/** The three ways to read a class's versions: their source and their diff. */
const FAMILIES = [
  {
    family: 'core generic',
    source: 'GetObjectVersionSource',
    diff: 'GetObjectVersionDiff',
    named: { object_type: 'class', object_name: 'zobj_a' },
    sourcePart: {},
    diffPart: {},
  },
  {
    family: 'core per type',
    source: 'GetClassVersionSource',
    diff: 'GetClassVersionDiff',
    named: { class_name: 'zobj_a' },
    sourcePart: {},
    diffPart: {},
  },
  {
    family: 'compact',
    source: 'HandlerRead',
    diff: 'HandlerRead',
    named: { object_type: 'CLASS', object_name: 'zobj_a' },
    sourcePart: { part: 'version_source' },
    diffPart: { part: 'version_diff' },
  },
] as const;

for (const { family, source, diff, named, sourcePart, diffPart } of FAMILIES) {
  describe(`${family}: a version by its number`, () => {
    const readSource = (version_id: string, connection?: RecordingConnection) =>
      called(
        source,
        { ...named, ...sourcePart, version_id },
        'onprem',
        connection,
      );
    const readDiff = (version_id_from: string, version_id_to: string) =>
      called(diff, { ...named, ...diffPart, version_id_from, version_id_to });

    for (const [asked, id] of [
      ['00017', '00017'],
      ['17', '00017'],
      ['0017', '00017'],
      ['0', '00000'],
      ['00000', '00000'],
    ] as const) {
      it(`${asked} reads the version ${id}: the list, then its content`, async () => {
        const read = await readSource(asked);
        assert.equal(read.isError, false, read.text);
        assert.deepStrictEqual(JSON.parse(read.text), {
          success: true,
          object_type: 'class',
          object_name: 'ZOBJ_A',
          version_id: id,
          source: `* first line\n* version ${id}\n`,
        });
        assert.deepStrictEqual(read.sent, [
          '/sap/bc/adt/oo/classes/zobj_a/includes/main/versions',
          `/sap/bc/adt/oo/classes/zobj_a/includes/main/versions/20260101000000/${id}/content`,
        ]);
      });
    }

    for (const asked of ['99', '1', '000170', ' 17', '1x']) {
      it(`'${asked}', absent from the list: the list alone is read, and its numbers are named`, async () => {
        const read = await readSource(asked);
        assert.equal(read.isError, true, read.text);
        assert.equal(read.all, 1);
        for (const held of [...VERSION_IDS, asked, 'class ZOBJ_A']) {
          assert.ok(read.text.includes(held), read.text);
        }
        assert.ok(read.text.includes('VERSION_NOT_LISTED'), read.text);
        assert.ok(!read.text.includes('/sap/bc/adt'), read.text);
      });
    }

    it('an empty list is said to hold none', async () => {
      const read = await readSource('1', versionedSystem('onprem', []));
      assert.equal(read.isError, true, read.text);
      assert.ok(read.text.includes('it holds none'), read.text);
    });

    it('a diff reads the list once, then both contents, each side labelled by name and number', async () => {
      const read = await readDiff('3', '0');
      assert.equal(read.isError, false, read.text);
      const answer = JSON.parse(read.text);
      assert.deepStrictEqual(
        { ...answer, diff: undefined },
        {
          success: true,
          object_type: 'class',
          object_name: 'ZOBJ_A',
          version_id_from: '00003',
          version_id_to: '00000',
          identical: false,
          diff: undefined,
        },
      );
      assert.ok(answer.diff.includes('--- ZOBJ_A 00003\n'), answer.diff);
      assert.ok(answer.diff.includes('+++ ZOBJ_A 00000\n'), answer.diff);
      assert.deepStrictEqual(
        read.sent.map((url) => url.split('/versions')[1]),
        ['', '/20260101000000/00003/content', '/20260101000000/00000/content'],
      );
    });

    it('a diff names every number the list does not hold, and reads no content', async () => {
      const read = await readDiff('98', '99');
      assert.equal(read.isError, true, read.text);
      assert.equal(read.all, 1);
      assert.ok(
        read.text.includes('holds no version 98 and no version 99'),
        read.text,
      );
      const one = await readDiff('17', '99');
      assert.equal(one.all, 1);
      assert.ok(one.text.includes('holds no version 99; it holds'), one.text);
    });

    it('a content address in place of the number is refused, nothing sent', async () => {
      const connection = versionedSystem('onprem');
      await assert.rejects(async () => {
        const read = await called(
          source,
          {
            ...named,
            ...sourcePart,
            content_uri: '/sap/bc/adt/oo/classes/zobj_a/x',
          },
          'onprem',
          connection,
        );
        if (read.isError) throw new Error(read.text);
      }, /version_id|content_uri/);
      assert.equal(connection.requests.length, 0);
    });
  });
}

describe('a function module without its group', () => {
  const module = { version_id: '17' };
  for (const [tool, args] of [
    [
      'GetObjectVersionSource',
      { object_type: 'function_module', object_name: MODULE.name, ...module },
    ],
    [
      'GetFunctionModuleVersionSource',
      { function_module_name: MODULE.name, ...module },
    ],
    [
      'HandlerRead',
      {
        object_type: 'FUNCTION_MODULE',
        object_name: MODULE.name,
        part: 'version_source',
        ...module,
      },
    ],
  ] as const) {
    it(`${tool}: its group is the one the search names`, async () => {
      const read = await called(tool, args);
      assert.equal(read.isError, false, read.text);
      assert.equal(JSON.parse(read.text).version_id, '00017');
      const feed = `/sap/bc/adt/functions/groups/${MODULE.group.toLowerCase()}/fmodules/${MODULE.name.toLowerCase()}/source/main/versions`;
      assert.deepStrictEqual(read.sent, [
        feed,
        `${feed}/20260101000000/00017/content`,
      ]);
    });
  }
});

describe('no answer but raw shows an address', () => {
  for (const kind of KINDS) {
    for (const versioned of VERSIONED_KINDS[kind]) {
      const core = { object_type: versioned, object_name: nameOf(versioned) };
      const compact = {
        object_type: typeOf(versioned, kind),
        object_name: nameOf(versioned),
      };
      it(`${versioned} ${kind}: the lists, core and compact`, async () => {
        for (const detail of ['terse', 'medium', 'full'] as const) {
          for (const read of [
            await called('GetObjectVersions', { ...core, detail }, kind),
            await called(
              'HandlerRead',
              { ...compact, part: 'versions', detail },
              kind,
            ),
          ]) {
            assert.equal(read.isError, false, read.text);
            for (const id of VERSION_IDS) {
              assert.ok(read.text.includes(id), read.text);
            }
            assert.ok(!read.text.includes('/sap/bc/adt'), read.text);
            assert.ok(!read.text.includes('contentUri'), read.text);
          }
        }
        const raw = await called(
          'GetObjectVersions',
          { ...core, detail: 'raw' },
          kind,
        );
        assert.ok(raw.text.includes('/sap/bc/adt'), raw.text);
      });
      if (!VERSION_SOURCE_KINDS[kind].some((each) => each === versioned)) {
        continue;
      }
      it(`${versioned} ${kind}: the source and the diff, core and compact`, async () => {
        const one = { version_id: '17' };
        const two = { version_id_from: '3', version_id_to: '17' };
        for (const read of [
          await called('GetObjectVersionSource', { ...core, ...one }, kind),
          await called('GetObjectVersionDiff', { ...core, ...two }, kind),
          await called(
            'HandlerRead',
            { ...compact, part: 'version_source', ...one },
            kind,
          ),
          await called(
            'HandlerRead',
            { ...compact, part: 'version_diff', ...two },
            kind,
          ),
        ]) {
          assert.equal(read.isError, false, read.text);
          assert.ok(read.text.includes('00017'), read.text);
          assert.ok(!read.text.includes('/sap/bc/adt'), read.text);
        }
      });
    }
  }

  it('every per-type version list', async () => {
    const tools = [...servedEntries('onprem').values()].filter(
      ({ toolDefinition: { name } }) =>
        name.startsWith('Get') &&
        name.endsWith('Versions') &&
        name !== 'GetObjectVersions',
    );
    assert.equal(tools.length, 11);
    for (const { toolDefinition } of tools) {
      const [nameField] = toolDefinition.inputSchema.keyof().options;
      const read = await called(toolDefinition.name, {
        [String(nameField)]:
          toolDefinition.name === 'GetFunctionModuleVersions'
            ? MODULE.name
            : 'ZOBJ_A',
      });
      assert.equal(read.isError, false, read.text);
      assert.ok(read.text.includes('00017'), read.text);
      assert.ok(!read.text.includes('/sap/bc/adt'), read.text);
    }
  });
});

describe("a type whose versions' content SAP refuses", () => {
  const RUNNER = viewToolOf('RunScript', '', z.object({ uri: z.string() }), {});
  /** The library's script listed, and a tool that runs it. */
  const listing: Partial<HandlerContext> = {
    resources: resourcesListing([SCRIPT]),
    servedTools: () => new Map([[RUNNER.name, RUNNER]]),
  };
  const withScript = (type: string) =>
    `through ADT: the script ${SCRIPT} reads it, args { name: 'ZOBJ_A', type: '${type}', version: <version id> }.`;

  for (const [kind, type] of [
    ['domain', 'DOMA'],
    ['data_element', 'DTEL'],
  ] as const) {
    it(`${kind}: its list says so at every level, with the script where it can be run`, async () => {
      for (const detail of ['terse', 'medium', 'full'] as const) {
        const args = { object_type: kind, object_name: 'zobj_a', detail };
        const plain = await called('GetObjectVersions', args);
        assert.ok(
          plain.text.includes(
            'through ADT: there is no version source to read or compare.',
          ),
          plain.text,
        );
        assert.ok(!plain.text.includes('mcp-abap://'), plain.text);
        const pointed = await called(
          'GetObjectVersions',
          args,
          'onprem',
          undefined,
          listing,
        );
        assert.ok(pointed.text.includes(withScript(type)), pointed.text);
      }
    });

    it(`${kind}: a source and a diff are refused with the script, nothing sent`, async () => {
      for (const [tool, ids] of [
        ['GetObjectVersionSource', { version_id: '17' }],
        ['GetObjectVersionDiff', { version_id_from: '3', version_id_to: '17' }],
      ] as const) {
        const read = await called(
          tool,
          { object_type: kind, object_name: 'zobj_a', ...ids },
          'onprem',
          undefined,
          listing,
        );
        assert.equal(read.isError, true, read.text);
        assert.equal(read.all, 0);
        assert.ok(read.text.includes(withScript(type)), read.text);
        assert.ok(
          read.text.includes('guide workaround/version-history'),
          read.text,
        );
      }
    });
  }

  it('table_type: its list says so, and names no script', async () => {
    for (const [tool, args] of [
      [
        'GetObjectVersions',
        { object_type: 'table_type', object_name: 'ZOBJ_A' },
      ],
      ['GetTableTypeVersions', { table_type_name: 'ZOBJ_A' }],
      [
        'HandlerRead',
        { object_type: 'TABLE_TYPE', object_name: 'ZOBJ_A', part: 'versions' },
      ],
    ] as const) {
      const read = await called(tool, args, 'onprem', undefined, listing);
      assert.ok(
        read.text.includes(
          'SAP refuses the content of the versions of a table type through ADT: there is no version source to read or compare.',
        ),
        read.text,
      );
      assert.ok(!read.text.includes('mcp-abap://'), read.text);
    }
  });

  it('a type with version sources says nothing of the kind', async () => {
    assert.deepStrictEqual(VERSION_LIST_KINDS.cloud, []);
    const read = await called(
      'GetObjectVersions',
      { object_type: 'class', object_name: 'ZOBJ_A' },
      'onprem',
      undefined,
      listing,
    );
    assert.ok(!read.text.includes('# note'), read.text);
  });
});

describe('a class enhancement', () => {
  const INCLUDE = `${'ZOBJ_A'.padEnd(30, '=')}EIMP`;
  it("an include of it is read by the include's name", async () => {
    const read = await called('GetObjectVersionSource', {
      object_type: 'include',
      object_name: INCLUDE,
      version_id: '17',
    });
    assert.equal(read.isError, false, read.text);
    assert.equal(JSON.parse(read.text).object_name, INCLUDE);
  });
});
