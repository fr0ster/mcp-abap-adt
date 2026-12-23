/**
 * The JSON input schema every tool lists, read from each of the fourteen
 * starts (a binary, a set, a profile) as a client reads it (`tools/list`): stdio over an
 * in-memory transport, Streamable HTTP over real
 * HTTP — per declared system type (`SAP_SYSTEM_TYPE`, which a launcher
 * requires), so the variant projection (`listedTool`) and every other edit a
 * server makes to a tool's schema before it lists it are in what is read.
 *
 * Beside the schemas, the search texts every binary lists under
 * `_meta["mcp-abap-adt/search"]`, checked against `tools/tool-search.json`,
 * the file they are projected from: every listed tool has its entry, and
 * every listed keyword is the file's.
 *
 * Each server gets the background-run store where its launcher hands one
 * over; none strips `background` from a schema (only `HandlerExporter`, an
 * embedder's path, does, and it is not one of the fourteen starts).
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
  searchOf,
} from '../../helpers/fixtureRenderings';
import { repositoryRoot } from '../../helpers/repoRoot';
import {
  type Listing,
  listBinaries,
  SERVED_STARTS,
  type SystemType,
} from '../../helpers/servedTools';
import { profileOf } from '../../helpers/tinySets';

const TOOL_SEARCH_FILE = path.join(
  repositoryRoot(__dirname),
  'tools',
  'tool-search.json',
);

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

describe('the input schema every binary lists, per system type', () => {
  let standIn: AdtStandIn;
  const listings: Listing[] = [];
  let schemas: Grouped = {};
  let savedSystemType: string | undefined;

  before(async () => {
    mock.method(console, 'error', () => {});
    resetProcessLatchForTests();
    savedSystemType = process.env.SAP_SYSTEM_TYPE;
    standIn = await adtStandIn();
    listings.push(...(await listBinaries(SYSTEM_TYPES, standIn)));
    schemas = grouped(listings, (tool) => tool.inputSchema);
  });

  after(async () => {
    await standIn?.close();
    if (savedSystemType === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = savedSystemType;
    resetProcessLatchForTests();
    mock.restoreAll();
  });

  it('lists all fourteen starts on every system type, and many tools on onprem and cloud, so the checks are not vacuous', () => {
    for (const systemType of SYSTEM_TYPES) {
      const bins = listings
        .filter((listing) => listing.systemType === systemType)
        .map((listing) => listing.bin);
      assert.deepStrictEqual(
        { systemType, bins: new Set(bins).size },
        {
          systemType,
          bins: 14,
        },
      );
    }
    for (const listing of listings) {
      if (listing.systemType === 'legacy') continue;
      // Under tiny the model ceiling's tools alone are listed, the script
      // runs among them; every other start lists many tools.
      const start = SERVED_STARTS.find((each) => each.bin === listing.bin);
      assert.ok(start !== undefined, listing.bin);
      const ceiling = profileOf(start.toolSet)?.modelCeiling;
      if (ceiling === undefined) assert.ok(listing.tools.length > 10);
      else {
        const names = listing.tools.map((tool) => tool.name);
        assert.deepStrictEqual(
          names.filter((name) => !ceiling.has(name)),
          [],
        );
        assert.ok(names.includes('RunScripts'));
      }
    }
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
