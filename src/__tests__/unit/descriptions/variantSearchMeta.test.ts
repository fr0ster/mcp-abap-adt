/**
 * A compact tool's search texts (`_meta["mcp-abap-adt/search"]`) name only
 * the members its variant offers: read from the server as a client reads it
 * (`tools/list`, stdio over an in-memory transport), on a server declared
 * ABAP cloud no keyword and no word of the semantic sentence names a member
 * the tool's enum offers on premise and not there; on premise the texts are
 * the table's own for the members offered there (`toolSearchText`; the
 * abapGit actions differ by kind). The members a tool's entry groups its
 * words under, and its semantic items name, are its own (the values an
 * access list narrows: object types, actions, operations, HandlerWrite's
 * actions, HandlerGetData's modes), and each grouped keyword is one of its
 * keywords. A compact tool's keywords name no member word (a word the table
 * groups under a member, in any entry) that none of its members is.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { compactToolSet } from '../../../../compact/src/launcher';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import { NARROWINGS } from '../../../lib/access/narrowing';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import type { ServerVariant } from '../../../lib/clients';
import { TOOL_SEARCH_META_KEY, toolSearchText } from '../../../lib/toolSearch';
import { fullToolSet, registryOf, type ToolSet } from '../../../lib/toolSet';
import { PROJECTED_ARGUMENTS } from '../../helpers/projectedArguments';
import { compactReadOnlyToolSet as compactRoSet } from '../../helpers/readOnlySets';
import { repositoryRoot } from '../../helpers/repoRoot';

/**
 * The words a user names a member with (this test's own reading, not the
 * table's): a member left out on a variant leaves all of them out.
 */
const MEMBER_WORDS: Readonly<Record<string, readonly string[]>> = {
  PROGRAM: ['program', 'report', 'run program', 'execute report'],
  INCLUDE: ['include'],
};

const SETS: Readonly<Record<string, ToolSet>> = {
  compact: compactToolSet,
  'compact-ro': compactRoSet,
};

/** Every definition the full and compact sets serve, by name. */
const DEFINITIONS = new Map(
  [fullToolSet, ...Object.values(SETS)].flatMap((set) =>
    registryOf(set, 'stdio', { dataTools: true })
      .getHandlerGroups()
      .flatMap((group) => group.getHandlers())
      .map(
        (entry) => [entry.toolDefinition.name, entry.toolDefinition] as const,
      ),
  ),
);

type Listed = Awaited<ReturnType<Client['listTools']>>['tools'][number];

async function listed(
  set: ToolSet,
  variant: ServerVariant,
): Promise<readonly Listed[]> {
  process.env.SAP_SYSTEM_TYPE = variant;
  const server = new StdioServer(
    registryOf(set, 'stdio', { dataTools: true }),
    undefined,
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  const client = new Client({ name: 'variant-search-meta', version: '1' });
  await client.connect(clientSide);
  try {
    const { tools } = await client.listTools();
    return tools;
  } finally {
    await client.close();
  }
}

/** The members `tool`'s `object_type` / `target_type` offers on each variant. */
function membersOf(
  tool: string,
): Readonly<Record<ServerVariant, readonly string[]>> | undefined {
  const projected = PROJECTED_ARGUMENTS.find(
    (argument) =>
      argument.tool === tool &&
      (argument.argument === 'object_type' ||
        argument.argument === 'target_type'),
  );
  if (projected !== undefined) return projected.values;
  // A tool whose members ride on another argument (UpdateTextElements'
  // object_kind) declares them per variant, as its search meta reads them.
  const variants = DEFINITIONS.get(tool)?.variants;
  if (variants === undefined) return undefined;
  const onprem = variants.onprem.members;
  const cloud = variants.cloud.members;
  if (onprem === undefined && cloud === undefined) return undefined;
  return { onprem: onprem ?? [], cloud: cloud ?? [] };
}

/**
 * Every member `tool` may name on either variant: its projected values, and
 * the values an access list narrows (its actions where it has them;
 * HandlerGetData's two modes, `table` a name only its search texts use).
 */
function ownMembers(tool: string): ReadonlySet<string> {
  const members = membersOf(tool);
  const narrowing = NARROWINGS.get(tool);
  return new Set([
    ...(members?.onprem ?? []),
    ...(members?.cloud ?? []),
    ...(narrowing?.values('onprem') ?? []),
    ...(narrowing?.values('cloud') ?? []),
    ...(narrowing?.actions ?? []),
    ...(tool === 'HandlerGetData' ? ['table'] : []),
  ]);
}

/** The members the semantic items of an entry name, as the file states them. */
function itemMembersOf(entry: unknown): string[] {
  const semantic: unknown = Reflect.get(Object(entry), 'semantic');
  const items: unknown = Reflect.get(Object(semantic), 'items');
  return (Array.isArray(items) ? items : []).flatMap((item) => {
    const member: unknown = Reflect.get(Object(item), 'member');
    const members: unknown = Reflect.get(Object(item), 'members');
    return [
      ...(typeof member === 'string' ? [member] : []),
      ...(Array.isArray(members) ? members.map(String) : []),
    ];
  });
}

/** The search texts a listed tool carries. */
function searchOf(
  tool: Listed,
): { keywords: string[]; semantic: string } | undefined {
  const meta = tool._meta?.[TOOL_SEARCH_META_KEY];
  if (typeof meta !== 'object' || meta === null) return undefined;
  const keywords: unknown = Reflect.get(meta, 'keywords');
  const semantic: unknown = Reflect.get(meta, 'semantic');
  if (!Array.isArray(keywords) || typeof semantic !== 'string') return;
  return { keywords: keywords.map(String), semantic };
}

/** Whether `word` stands in `text` as a whole word, in any case. */
function namesWord(text: string, word: string): boolean {
  const haystack = text.toLowerCase();
  const needle = word.toLowerCase();
  let from = haystack.indexOf(needle);
  while (from !== -1) {
    const before = haystack[from - 1] ?? ' ';
    const after = haystack[from + needle.length] ?? ' ';
    const letter = (c: string) => (c >= 'a' && c <= 'z') || c === '_';
    if (!letter(before) && !letter(after)) return true;
    from = haystack.indexOf(needle, from + 1);
  }
  return false;
}

/** `tools/tool-search.json` as the file states it (data from outside the types). */
function searchTable(): object {
  const table: unknown = JSON.parse(
    fs.readFileSync(
      path.join(repositoryRoot(__dirname), 'tools', 'tool-search.json'),
      'utf8',
    ),
  );
  if (typeof table !== 'object' || table === null) throw new Error('table');
  return table;
}

/** The words an entry groups under each member, as the file states them. */
function groupsOf(entry: unknown): ReadonlyMap<string, readonly string[]> {
  const groups: unknown = Reflect.get(Object(entry), 'members');
  return new Map(
    Object.entries(Object(groups)).map(([member, words]) => [
      member,
      Array.isArray(words) ? words.map(String) : [],
    ]),
  );
}

describe('a compact tool’s search texts name only the members its variant offers', () => {
  const previous = process.env.SAP_SYSTEM_TYPE;

  after(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
    resetProcessLatchForTests();
  });

  for (const [kind, set] of Object.entries(SETS)) {
    it(`${kind} on cloud: no search word names a member the tool offers on premise only`, async () => {
      const tools = await listed(set, 'cloud');
      const naming: string[] = [];
      const checked: string[] = [];
      for (const tool of tools) {
        const members = membersOf(tool.name);
        const search = searchOf(tool);
        if (members === undefined || search === undefined) continue;
        const gone = members.onprem.filter(
          (member) => !members.cloud.includes(member),
        );
        if (gone.length > 0) checked.push(tool.name);
        for (const member of gone) {
          for (const word of MEMBER_WORDS[member] ?? []) {
            if (search.keywords.some((keyword) => namesWord(keyword, word))) {
              naming.push(`${tool.name} keyword ${word} (${member})`);
            }
            if (namesWord(search.semantic, word)) {
              naming.push(`${tool.name} semantic ${word} (${member})`);
            }
          }
        }
      }
      // The tools offering a member on premise only (2026-12-27): the check
      // reads each of them, so it is not vacuous.
      assert.deepStrictEqual(checked.sort(), [
        'HandlerProfile',
        'HandlerRead',
        'HandlerWrite',
      ]);
      assert.deepStrictEqual(naming, []);
    });

    it(`${kind} on onprem: every tool carries the table's own search texts for the members offered there`, async () => {
      const tools = await listed(set, 'onprem');
      // This set's own definition: a name two sets serve with other members
      // (HandlerAbapGit's reads alone under --set ro) is read from its set,
      // and a tool stated without variants by its members (HandlerSession,
      // the transport's actions).
      const own = new Map(
        registryOf(set, 'stdio', { dataTools: true })
          .getHandlerGroups()
          .flatMap((group) => group.getHandlers())
          .map((entry) => [entry.toolDefinition.name, entry.toolDefinition]),
      );
      const differing: string[] = [];
      for (const tool of tools) {
        const definition = own.get(tool.name);
        const text = toolSearchText(
          tool.name,
          definition?.variants?.onprem.members ?? definition?.members,
        );
        if (text === undefined) continue;
        const search = searchOf(tool);
        if (
          JSON.stringify(search) !==
          JSON.stringify({ keywords: text.keywords, semantic: text.semantic })
        ) {
          differing.push(tool.name);
        }
      }
      assert.deepStrictEqual(differing, []);
    });
  }

  it('groups a tool’s words and names its items only under its own members, each grouped keyword one of its keywords', () => {
    const table = searchTable();
    const misgrouped: string[] = [];
    let grouped = 0;
    for (const [name, entry] of Object.entries(table)) {
      const own = ownMembers(name);
      for (const member of itemMembersOf(entry)) {
        if (!own.has(member)) misgrouped.push(`${name}: item ${member}`);
      }
      const groups: unknown = Reflect.get(Object(entry), 'members');
      if (groups === undefined) continue;
      const keywords: unknown = Reflect.get(Object(entry), 'keywords');
      const listedKeywords = Array.isArray(keywords) ? keywords : [];
      for (const [member, words] of Object.entries(Object(groups))) {
        grouped += 1;
        if (!own.has(member)) misgrouped.push(`${name}: ${member}`);
        for (const word of Array.isArray(words) ? words : []) {
          if (!listedKeywords.includes(word)) {
            misgrouped.push(`${name}: ${member} ${String(word)}`);
          }
        }
      }
    }
    assert.ok(grouped > 0);
    assert.deepStrictEqual(misgrouped, []);
  });

  it('names in its keywords only the object kinds its members are', () => {
    const table = searchTable();
    const compact = new Set(
      Object.values(SETS).flatMap((set) =>
        registryOf(set, 'stdio', { dataTools: true })
          .getHandlerGroups()
          .flatMap((group) => group.getHandlers())
          .map((entry) => entry.toolDefinition.name),
      ),
    );
    // A kind word: one the table groups under a member, in any entry.
    const kinds = new Map<string, Set<string>>();
    for (const entry of Object.values(table)) {
      for (const [member, words] of groupsOf(entry)) {
        for (const word of words) {
          const named = kinds.get(word) ?? new Set<string>();
          named.add(member);
          kinds.set(word, named);
        }
      }
    }
    const foreign: string[] = [];
    let checked = 0;
    for (const [name, entry] of Object.entries(table)) {
      const own = ownMembers(name);
      if (!compact.has(name) || own.size === 0) continue;
      checked += 1;
      const keywords: unknown = Reflect.get(Object(entry), 'keywords');
      for (const keyword of Array.isArray(keywords) ? keywords : []) {
        const named = kinds.get(String(keyword));
        if (named === undefined) continue;
        if (![...named].some((member) => own.has(member))) {
          foreign.push(`${name}: ${String(keyword)}`);
        }
      }
    }
    assert.ok(checked >= 8);
    assert.deepStrictEqual(foreign, []);
  });
});
