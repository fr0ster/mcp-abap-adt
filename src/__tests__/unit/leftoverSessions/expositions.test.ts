/**
 * Which leftover-session tools a tool set serves: the list and the logoff in
 * both sets (the server only tells SAP to end the session, and SAP frees its
 * locks: no object changes), and no resume in any: a stdio process is born on
 * the one leftover session of its destination at its start, before any tool
 * call, so a resume tool could only refuse. The leftover-session tools are
 * stdio's only: an http binary lists none (`toolSet.test.ts`).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import type { HandlerSet } from '../../../lib/config/IServerConfig';
import { registryForExposition } from '../../../lib/handlers/registry/expositionRegistry';
import {
  compactReadOnlyToolSetOf,
  compactToolSetOf,
  fullReadOnlyToolSet,
  fullToolSet,
  registryOf,
  type ToolSet,
} from '../../../lib/toolSet';

const FULL = ['ListLeftoverSessions', 'LogoffLeftoverSession'];
const COMPACT = [
  'HandlerSession.leftover_list',
  'HandlerSession.leftover_logoff',
];
const LIST = ['ListLeftoverSessions'];

/** The leftover-session tools among `tools`, a resume of any name included. */
const leftoverOf = (tools: string[]) =>
  tools.filter((t) => t.includes('Leftover') || t.includes('.leftover_'));

/** Each tool by name; compact's HandlerSession by its actions (spec R6). */
const namesOf = (
  groups: {
    getHandlers(): {
      toolDefinition: { name: string; members?: readonly string[] };
    }[];
  }[],
) =>
  groups.flatMap((g) =>
    g
      .getHandlers()
      .flatMap(({ toolDefinition: { name, members } }) =>
        name === 'HandlerSession'
          ? (members ?? []).map((member) => `${name}.${member}`)
          : [name],
      ),
  );

describe('the object-oriented handler sets an embedder combines', () => {
  for (const [exposition, expected] of [
    [['readonly'], LIST],
    [['readonly', 'debug'], LIST],
    [['debug'], LIST],
    [['readonly', 'high'], FULL],
    [['high'], FULL],
  ] satisfies ReadonlyArray<[HandlerSet[], string[]]>) {
    it(format('%j serves %j, no resume', exposition, expected), () => {
      const tools = namesOf(
        registryForExposition(exposition).getHandlerGroups(),
      );
      assert.deepStrictEqual(leftoverOf(tools), expected);
    });
  }
});

describe('the stdio binaries', () => {
  for (const [_kind, set, expected] of [
    ['core', fullToolSet, FULL],
    ['core-ro', fullReadOnlyToolSet, FULL],
    [
      'compact-ro',
      compactReadOnlyToolSetOf({
        readOnly: compactReadOnlyEntries,
        data: compactDataEntries,
        run: compactRunEntries,
      }),
      COMPACT,
    ],
    [
      'compact',
      compactToolSetOf({
        readOnly: compactReadOnlyEntries,
        data: compactDataEntries,
        modify: compactModifyEntries,
      }),
      COMPACT,
    ],
  ] satisfies ReadonlyArray<[string, ToolSet, string[]]>) {
    it(format('%s serves %j and no resume', _kind, set), () => {
      const tools = namesOf(
        registryOf(set, 'stdio', { dataTools: false }).getHandlerGroups(),
      );
      assert.deepStrictEqual(leftoverOf(tools), expected);
      assert.equal(
        tools.some((t) => t.includes('Resume')),
        false,
      );
    });
  }
});
