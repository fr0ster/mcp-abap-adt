/**
 * The JSON input schema every tool lists, read from each of the twelve
 * binaries' servers as a client reads it (`tools/list`): stdio over an
 * in-memory transport, SSE over a real SSE stream, Streamable HTTP over real
 * HTTP — per declared system type (`SAP_SYSTEM_TYPE`, which a launcher
 * requires), so the variant projection (`listedTool`), the declared
 * `state_handle` of the HTTP binaries and every other edit a server makes
 * to a tool's schema before it lists it are in what is compared.
 *
 * Beside the schemas, the search texts every binary lists under
 * `_meta["mcp-abap-adt/search"]`, and a check of them against
 * `tools/tool-search.json`, the file they are projected from: every listed
 * tool has its entry, and every listed keyword is the file's.
 *
 * The fixture holds, per tool, each distinct value listed and every
 * `<system type> <binary>` that lists it: every listing, each value once.
 * Each server gets the background-run store where its launcher hands one
 * over; none strips `background` from a schema (only `HandlerExporter`, an
 * embedder's path, does, and it is not one of the twelve binaries).
 *
 * The fixture is the baseline of the move of the tool definitions to zod: a
 * difference after it is a defect of the migration, unless it is a stated fix.
 *
 * `WRITE_LISTED_SCHEMAS=1 npm test -- src/__tests__/unit/toolSet/listedSchemas.test.ts`
 * writes the fixture first (refused under CI).
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, before, describe, it, mock } from 'node:test';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { SYSTEM_ACTIONS } from '../../../lib/compact';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import {
  field,
  type Grouped,
  grouped,
  keysOf,
  renderListedSchemas,
  searchOf,
} from '../../helpers/fixtureRenderings';
import { repositoryRoot } from '../../helpers/repoRoot';
import {
  type Listing,
  listBinaries,
  type SystemType,
} from '../../helpers/servedTools';

const REPO = repositoryRoot(__dirname);
const FIXTURE = path.join(
  REPO,
  'tests',
  'fixtures',
  'tools',
  'listed-schemas.json',
);
const TOOL_SEARCH_FILE = path.join(REPO, 'tools', 'tool-search.json');

const SYSTEM_TYPES: readonly SystemType[] = ['onprem', 'cloud', 'legacy'];

/** `tools/tool-search.json` as the file states it: tool → every keyword it names. */
function fileKeywords(): Map<string, Set<string>> {
  const parsed: unknown = JSON.parse(fs.readFileSync(TOOL_SEARCH_FILE, 'utf8'));
  const out = new Map<string, Set<string>>();
  if (typeof parsed !== 'object' || parsed === null) return out;
  for (const [name, entry] of Object.entries(parsed)) {
    const words = new Set<string>();
    const keywords = field(entry, 'keywords');
    if (Array.isArray(keywords)) for (const k of keywords) words.add(String(k));
    const members = field(entry, 'members');
    if (typeof members === 'object' && members !== null) {
      for (const list of Object.values(members)) {
        if (Array.isArray(list)) for (const k of list) words.add(String(k));
      }
    }
    out.set(name, words);
  }
  return out;
}

/** The keywords a listed search text names, `[]` when it names none. */
function listedKeywords(search: unknown): string[] {
  const keywords = field(search, 'keywords');
  return Array.isArray(keywords) ? keywords.map(String) : [];
}

describe('the input schema every binary lists, per system type (WRITE_LISTED_SCHEMAS=1 rewrites the fixture)', () => {
  let standIn: AdtStandIn;
  const listings: Listing[] = [];
  let schemas: Grouped = {};
  let search: Grouped = {};
  let savedSystemType: string | undefined;

  before(async () => {
    mock.method(console, 'error', () => {});
    resetProcessLatchForTests();
    savedSystemType = process.env.SAP_SYSTEM_TYPE;
    standIn = await adtStandIn();
    listings.push(...(await listBinaries(SYSTEM_TYPES, standIn)));
    schemas = grouped(listings, (tool) => tool.inputSchema);
    search = grouped(listings, searchOf);
    if (process.env.WRITE_LISTED_SCHEMAS === '1') {
      if (process.env.CI) {
        throw new Error('WRITE_LISTED_SCHEMAS is refused under CI');
      }
      fs.writeFileSync(FIXTURE, renderListedSchemas({ schemas, search }));
    }
  });

  after(async () => {
    await standIn?.close();
    if (savedSystemType === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = savedSystemType;
    resetProcessLatchForTests();
    mock.restoreAll();
  });

  /** The fixture's `section`, as the file states it. */
  const frozen = (section: 'schemas' | 'search'): unknown =>
    field(JSON.parse(fs.readFileSync(FIXTURE, 'utf8')), section);

  it('lists all twelve binaries on every system type, and many tools on onprem and cloud, so the comparison is not vacuous', () => {
    for (const systemType of SYSTEM_TYPES) {
      const bins = listings
        .filter((listing) => listing.systemType === systemType)
        .map((listing) => listing.bin);
      assert.deepStrictEqual(
        { systemType, bins: new Set(bins).size },
        {
          systemType,
          bins: 12,
        },
      );
    }
    for (const listing of listings) {
      if (listing.systemType === 'legacy') continue;
      assert.ok(listing.tools.length > 10);
    }
  });

  it('every binary on every system type lists exactly the input schemas of the fixture', () => {
    const fixture = frozen('schemas');
    for (const [tool, listed] of Object.entries(schemas)) {
      assert.deepStrictEqual(
        { tool, listed },
        { tool, listed: field(fixture, tool) },
      );
    }
    assert.deepStrictEqual(Object.keys(schemas), keysOf(fixture));
  });

  it('GetObjectOutline is listed with the kinds SAP serves an outline for on each system type, and the three ABAP-parsing tools are gone (D5)', () => {
    for (const removed of [
      'GetAbapAST',
      'GetAbapSemanticAnalysis',
      'GetAbapSystemSymbols',
    ]) {
      assert.deepStrictEqual(
        { removed, listed: field(schemas, removed) },
        {
          removed,
          listed: undefined,
        },
      );
    }
    const listed = field(schemas, 'GetObjectOutline');
    const kinds = new Map<string, unknown>();
    if (Array.isArray(listed)) {
      for (const each of listed) {
        const listedBy = field(each, 'listedBy');
        const kind = field(
          field(field(field(each, 'value'), 'properties'), 'object_type'),
          'enum',
        );
        if (!Array.isArray(listedBy)) continue;
        for (const by of listedBy) {
          kinds.set(String(by).split(' ')[0] ?? '', kind);
        }
      }
    }
    assert.deepStrictEqual(Object.fromEntries(kinds), {
      onprem: ['CLAS/OC', 'INTF/OI', 'PROG/P', 'PROG/I', 'FUGR/F'],
      cloud: ['CLAS/OC', 'INTF/OI', 'PROG/P', 'PROG/I', 'FUGR/F'],
    });
  });

  it('every binary on every system type lists exactly the search texts of the fixture', () => {
    const fixture = frozen('search');
    for (const [tool, listed] of Object.entries(search)) {
      assert.deepStrictEqual(
        { tool, listed },
        { tool, listed: field(fixture, tool) },
      );
    }
    assert.deepStrictEqual(Object.keys(search), keysOf(fixture));
  });

  it('every listed tool has its entry in tools/tool-search.json, and every keyword it lists is the file’s', () => {
    const file = fileKeywords();
    const missing = new Set<string>();
    const foreign = new Set<string>();
    for (const { tools } of listings) {
      for (const tool of tools) {
        const words = file.get(tool.name);
        if (words === undefined) {
          missing.add(tool.name);
          continue;
        }
        for (const keyword of listedKeywords(searchOf(tool))) {
          if (!words.has(keyword)) foreign.add(`${tool.name}: ${keyword}`);
        }
      }
    }
    assert.deepStrictEqual(
      { missing: [...missing], foreign: [...foreign] },
      {
        missing: [],
        foreign: [],
      },
    );
    assert.equal(
      listings.some(({ tools }) =>
        tools.some((t) => searchOf(t) !== undefined),
      ),
      true,
    );
  });

  it('HandlerSystem’s member groups and semantic items in tools/tool-search.json name only SYSTEM_ACTIONS', () => {
    const parsed: unknown = JSON.parse(
      fs.readFileSync(TOOL_SEARCH_FILE, 'utf8'),
    );
    const entry = field(parsed, 'HandlerSystem');
    const actions: readonly string[] = SYSTEM_ACTIONS;
    const groups = keysOf(field(entry, 'members'));
    const items = field(field(entry, 'semantic'), 'items');
    const named = (Array.isArray(items) ? items : []).flatMap((item) => {
      const member = field(item, 'member');
      const members = field(item, 'members');
      return [
        ...(member === undefined ? [] : [String(member)]),
        ...(Array.isArray(members) ? members.map(String) : []),
      ];
    });
    assert.ok(groups.length > 0 && named.length > 0, 'nothing to check');
    assert.deepEqual(
      [...groups, ...named].filter((member) => !actions.includes(member)),
      [],
    );
  });
});
