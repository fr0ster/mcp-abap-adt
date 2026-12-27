/**
 * A compact tool whose `object_type` (or `target_type`) picks the member
 * offers, on each declared variant, exactly the properties some member it
 * offers there takes: read from the server as a client reads it
 * (`tools/list`, stdio over an in-memory transport), each property is taken
 * by an offered member or by every call, and every property an offered
 * member takes is listed. What each member takes is the tool's takes
 * (`compactSchemas.ts`); the arguments a description names for a member
 * (`TYPE(arg*, …)`) are held to the same takes.
 */

import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { compactToolSet } from '../../../../compact/src/launcher';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import type { ServerVariant } from '../../../lib/clients';
import {
  isObjectTypeTool,
  memberTokens,
} from '../../../lib/compact/compactDescriptions';
import {
  READ_FIELD_TAKES,
  READ_TYPE_PARTS,
  READ_TYPES,
  type Takes as ReadTakes,
  readPartsOn,
} from '../../../lib/compact/readGroup';
import { registryOf, type ToolSet } from '../../../lib/toolSet';
import { compactReadOnlyToolSet as compactRoSet } from '../../helpers/readOnlySets';

/** One tool's takes, read as plain lists. */
interface Takes {
  readonly every: readonly string[];
  readonly members: {
    readonly [member: string]: readonly string[] | undefined;
  };
}

/** One tool's takes and members on a variant. */
interface Declared {
  readonly takes: Takes;
  readonly members: readonly string[];
}

/**
 * HandlerRead's takes on `variant`, from its field table: a field with no
 * part and no type taken by every call, any other by each type it names
 * (or every type) that reads one of its parts there.
 */
function handlerReadOn(variant: ServerVariant): Declared {
  const fields = Object.entries(READ_FIELD_TAKES);
  // A part no type reads (object_structure) is read by a call with no
  // type: a field taken there is taken by every call.
  const typeless = (takes: ReadTakes): boolean =>
    takes.types === undefined &&
    (takes.parts ?? []).some(
      (part) => !READ_TYPE_PARTS.some((typed) => typed === part),
    );
  const restricted = (takes: ReadTakes): boolean =>
    (takes.parts !== undefined || takes.types !== undefined) &&
    !typeless(takes);
  const members = [...READ_TYPES[variant]];
  return {
    takes: {
      every: fields
        .filter(([, takes]) => !restricted(takes))
        .map(([field]) => field),
      members: Object.fromEntries(
        members.map((type) => [
          type,
          fields
            .filter(
              ([, takes]) =>
                restricted(takes) &&
                (takes.types === undefined || takes.types.includes(type)) &&
                (takes.parts === undefined ||
                  takes.parts.some((part) =>
                    readPartsOn(variant, type).includes(part),
                  )),
            )
            .map(([field]) => field),
        ]),
      ),
    },
    members,
  };
}

/**
 * The tools whose members pick what they take, on a variant. HandlerWrite's
 * takes are per action (its contract's refinement), not one table: its own
 * tests check them.
 */
const TOOLS: Readonly<Record<string, (variant: ServerVariant) => Declared>> = {
  HandlerRead: handlerReadOn,
};

const SETS: Readonly<Record<string, ToolSet>> = {
  compact: compactToolSet,
  'compact-ro': compactRoSet,
};

const VARIANTS: readonly ServerVariant[] = ['onprem', 'cloud'];

type Listed = Awaited<ReturnType<Client['listTools']>>['tools'][number];

/** The tools `set` lists on a server declared `variant`. */
async function listed(
  set: ToolSet,
  variant: ServerVariant,
): Promise<readonly Listed[]> {
  process.env.SAP_SYSTEM_TYPE = variant;
  // As the launcher builds it: every set keeps background runs.
  const server = new StdioServer(
    registryOf(set, 'stdio', { dataTools: true }),
    undefined,
    {
      backgroundRuns: new InMemoryBackgroundRuns(),
    },
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  const client = new Client({ name: 'variant-properties', version: '1' });
  await client.connect(clientSide);
  try {
    const { tools } = await client.listTools();
    return tools;
  } finally {
    await client.close();
  }
}

/** The properties `takes` names for a call on one of `members`. */
function takenOn(takes: Takes, members: readonly string[]): Set<string> {
  return new Set([
    ...takes.every,
    ...members.flatMap((member) => takes.members[member] ?? []),
  ]);
}

const isMemberChar = (char: string): boolean =>
  char === '_' || (char >= 'A' && char <= 'Z');
const isNameChar = (char: string): boolean =>
  char === '_' || char === '*' || (char >= 'a' && char <= 'z');

/** `[MEMBER, inner]` for each `MEMBER(inner)` in the text, left to right. */
function memberCalls(text: string): Array<[string, string]> {
  const calls: Array<[string, string]> = [];
  let from = 0;
  for (;;) {
    const open = text.indexOf('(', from);
    if (open === -1) return calls;
    let start = open;
    while (start > from && isMemberChar(text.charAt(start - 1))) start -= 1;
    if (start === open) {
      from = open + 1;
      continue;
    }
    const close = text.indexOf(')', open + 1);
    if (close === -1) return calls;
    calls.push([text.slice(start, open), text.slice(open + 1, close)]);
    from = close + 1;
  }
}

/** The runs of lower-case letters, underscores and `*` in the text. */
function nameWords(text: string): string[] {
  const words: string[] = [];
  let word = '';
  for (const char of text) {
    if (isNameChar(char)) word += char;
    else if (word !== '') {
      words.push(word);
      word = '';
    }
  }
  if (word !== '') words.push(word);
  return words;
}

/**
 * `[member, argument]` for each argument a description names as
 * `MEMBER(argument …)`: a word the tool takes, a word with an underscore, or
 * a word marked required (`*`); `a*=b*` names `a`.
 */
function namedArguments(
  description: string,
  members: readonly string[],
  properties: ReadonlySet<string>,
): Array<[string, string]> {
  const named: Array<[string, string]> = [];
  for (const [member, inner] of memberCalls(description)) {
    if (!members.includes(member)) continue;
    for (const part of inner.split(',')) {
      const [named0 = ''] = part.split('=');
      for (const word of nameWords(named0)) {
        const bare = word.endsWith('*') ? word.slice(0, -1) : word;
        if (bare === '') continue;
        if (properties.has(bare) || bare.includes('_') || word.endsWith('*')) {
          named.push([member, bare]);
        }
      }
    }
  }
  return named;
}

describe('a compact tool offers on each variant the properties its offered members take', () => {
  const previous = process.env.SAP_SYSTEM_TYPE;

  after(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
    resetProcessLatchForTests();
  });

  for (const [kind, set] of Object.entries(SETS)) {
    for (const variant of VARIANTS) {
      it(`${kind} on ${variant}: every property is taken by an offered member, and every property an offered member takes is listed`, async () => {
        const tools = await listed(set, variant);
        const untaken: Record<string, string[]> = {};
        const missing: Record<string, string[]> = {};
        let checked = 0;
        for (const tool of tools) {
          const declared = TOOLS[tool.name]?.(variant);
          if (declared === undefined) continue;
          checked += 1;
          const taken = takenOn(declared.takes, declared.members);
          const properties = Object.keys(tool.inputSchema.properties ?? {});
          const extra = properties.filter((property) => !taken.has(property));
          if (extra.length > 0) untaken[tool.name] = extra;
          const absent = [...taken].filter(
            (property) => !properties.includes(property),
          );
          if (absent.length > 0) missing[tool.name] = absent;
        }
        // HandlerRead, on every set (2026-12-27).
        assert.equal(checked, 1);
        assert.deepStrictEqual(
          { untaken, missing },
          { untaken: {}, missing: {} },
        );
      });

      it(`${kind} on ${variant}: every argument a served description names for a member is one that member takes`, async () => {
        const tools = await listed(set, variant);
        let read = 0;
        for (const tool of tools) {
          const declared = TOOLS[tool.name]?.(variant);
          const onprem = TOOLS[tool.name]?.('onprem');
          if (declared === undefined || onprem === undefined) continue;
          read += 1;
          // Every property the tool takes on any variant, so a description
          // naming one its variant does not offer is caught too.
          const properties = takenOn(onprem.takes, onprem.members);
          // The description as served: a purpose of pairs names no
          // argument today, and any it comes to name is checked here.
          for (const [member, argument] of namedArguments(
            tool.description ?? '',
            declared.members,
            properties,
          )) {
            assert.deepStrictEqual(
              {
                tool: tool.name,
                member,
                argument,
                taken: takenOn(declared.takes, [member]).has(argument),
              },
              { tool: tool.name, member, argument, taken: true },
            );
          }
        }
        assert.equal(read, 1);
      });

      it(`${kind} on ${variant}: every argument the member table names for a member is one that member takes`, async () => {
        const tools = await listed(set, variant);
        let named = 0;
        for (const tool of tools) {
          const declared = TOOLS[tool.name]?.(variant);
          const onprem = TOOLS[tool.name]?.('onprem');
          if (
            declared === undefined ||
            onprem === undefined ||
            !isObjectTypeTool(tool.name)
          )
            continue;
          const properties = takenOn(onprem.takes, onprem.members);
          // The members' table (`memberTokens`): each member with the
          // arguments it takes, as the prompts and tool search read it.
          for (const [member, argument] of namedArguments(
            memberTokens(tool.name, variant),
            declared.members,
            properties,
          )) {
            named += 1;
            assert.deepStrictEqual(
              {
                tool: tool.name,
                member,
                argument,
                taken: takenOn(declared.takes, [member]).has(argument),
              },
              { tool: tool.name, member, argument, taken: true },
            );
          }
        }
        assert.ok(named > 20);
      });
    }
  }
});
