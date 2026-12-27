/**
 * The definitions a deny list narrows (spec §3.1, plan Task 4): with every
 * value, each narrowing builds the tool's own registered definition (its
 * members every value where the tool states none); with a
 * value removed, that value is gone from the enum, from the description and
 * from every property description, and from the search members, and every
 * other value stays; with a code removed, the code arguments take the codes
 * left, as written, only.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { NARROWINGS } from '../../../lib/access/narrowing';
import type { ProjectionVariant } from '../../../lib/adtProjections';
import { TOOL_DEFINITION as abapGit } from '../../../lib/compact/abapGit/handleHandlerAbapGit';
import { TOOL_DEFINITION as batch } from '../../../lib/compact/batch/handleHandlerBatch';
import { handlerGetDataDefinition } from '../../../lib/compact/compactSchemas';
import { TOOL_DEFINITION as debug } from '../../../lib/compact/debug/handleHandlerDebug';
import {
  HELP_ACTIONS,
  handlerHelpDefinition,
} from '../../../lib/compact/helpGroup';
import {
  handlerResourceDefinition,
  NO_RESOURCE_OFFER,
  RESOURCE_ACTIONS,
} from '../../../lib/compact/resourceGroup';
import {
  handlerScriptDefinition,
  SCRIPT_ACTIONS,
} from '../../../lib/compact/scriptRuns/handleHandlerScript';
import {
  handlerSessionTool,
  SESSION_ACTIONS,
} from '../../../lib/compact/session/handleHandlerSession';
import {
  handlerTestToolDefinition,
  TEST_ACTIONS,
} from '../../../lib/compact/test/definitions';
import {
  HANDLER_WRITE,
  handlerWriteToolDefinition,
} from '../../../lib/compact/write/definitions';
import type {
  ToolDefinition,
  VariantToolDefinition,
} from '../../../lib/handlers/interfaces';
import { type JsonSchema, listedJson } from '../../helpers/listedJson';

const VARIANTS: readonly ProjectionVariant[] = ['onprem', 'cloud'];

/**
 * Every registered definition of a narrowed tool, by name. HandlerWrite's
 * is the one a set serving both halves joins (its two halves register one
 * each).
 */
const REGISTERED: ReadonlyMap<string, ToolDefinition> = new Map(
  [
    ...[
      ...compactModifyEntries(),
      ...compactReadOnlyEntries(),
      ...compactDataEntries(),
    ]
      .map((entry) => entry.toolDefinition)
      .filter((definition) => definition.name !== HANDLER_WRITE),
    handlerWriteToolDefinition('all'),
    batch,
    debug,
    handlerSessionTool(SESSION_ACTIONS),
    abapGit,
    handlerScriptDefinition(SCRIPT_ACTIONS),
    handlerTestToolDefinition(TEST_ACTIONS),
    // HandlerHelp: registered by the server beside the sets (its facets
    // read from what the start listed; none here).
    handlerHelpDefinition(HELP_ACTIONS, undefined),
    // HandlerResource: registered by the server beside the sets, here over
    // no store's scopes (every kind kept).
    handlerResourceDefinition(RESOURCE_ACTIONS, NO_RESOURCE_OFFER),
  ].map((definition) => [definition.name, definition]),
);

/**
 * The argument a narrowing's `value` is of: HandlerRun's values are its
 * run's targets and its other actions.
 */
function dispatchOf(tool: string, value: string): string {
  if (tool === 'HandlerRun') {
    return value === 'CLASS' || value === 'PROGRAM' ? 'object_type' : 'action';
  }
  if (
    tool === 'HandlerBatch' ||
    tool === 'HandlerDebug' ||
    tool === 'HandlerSession' ||
    tool === 'HandlerSearch' ||
    tool === 'HandlerAbapGit' ||
    tool === 'HandlerTransport' ||
    tool === 'HandlerFeed' ||
    tool === 'HandlerHelp' ||
    tool === 'HandlerScript' ||
    tool === 'HandlerResource'
  ) {
    return 'action';
  }
  return 'object_type';
}

/** What a definition states, as compared: its description, listed schema and members. */
function stated(definition: {
  readonly description: string;
  readonly inputSchema: VariantToolDefinition['inputSchema'];
  readonly members?: readonly string[];
}) {
  return {
    description: definition.description,
    inputSchema: listedJson(definition.inputSchema),
    members: definition.members,
  };
}

/** Every description text of a definition: the tool's and every property's. */
function textsOf(definition: VariantToolDefinition): string[] {
  const texts = [definition.description];
  const walk = (node: JsonSchema) => {
    if (node.description !== undefined) texts.push(node.description);
    for (const child of Object.values(node.properties ?? {})) {
      if (typeof child !== 'boolean') walk(child);
    }
    const items = node.items;
    if (
      items !== undefined &&
      typeof items !== 'boolean' &&
      !Array.isArray(items)
    ) {
      walk(items);
    }
  };
  walk(listedJson(definition.inputSchema));
  return texts;
}

/** Whether `c` continues a value's token (a code holds `/`). */
const tokenCharacter = (c: string | undefined): boolean =>
  c !== undefined &&
  ((c >= 'a' && c <= 'z') ||
    (c >= 'A' && c <= 'Z') ||
    (c >= '0' && c <= '9') ||
    c === '_' ||
    c === '/');

/** Prose that holds a value's name as a plain word, not the value. */
const PROSE: ReadonlyArray<readonly [string, string]> = [
  ['DDL', 'Complete DDL source code of the DDL source'],
  ['DDL', 'Complete DDL source code'],
  ['open', 'an open batch'],
  // The host's state_handle words: where the handle comes from (HandlerSession).
  ['open', 'HandlerSession open answered'],
  ['end', "the program's end"],
  ['answers', 'answers with empty content'],
  ['answers', 'answers the number of recorded calls'],
  ['answers', 'answers that error'],
  ['answers', 'then answers it'],
  // A full abapGit tool's words, which a compact action states.
  ['checks', 'checks an external git repository'],
  ['checks', 'checks a remote repository'],
  ['file', 'each ignored file'],
  ['file', 'each staged file'],
  ['file', 'each changed file'],
  ['file', 'its file name'],
  // A profiler trace view's words (HandlerRead).
  ['list', 'a hit list item'],
  ['list', 'the trace list'],
  // HandlerResource's: the read-only tag every resource action keeps, and a
  // JSON part's path (read).
  ['read', '[read-only]'],
  ['list', "a list item's place"],
  ['list', 'Of the list at path'],
  ['list', 'of a list, after where'],
];

/** Whether `text` names `value` as a token of its own, prose left aside. */
function names(text: string, value: string): boolean {
  let plain = text;
  for (const [word, phrase] of PROSE) {
    if (word === value) plain = plain.split(phrase).join('');
  }
  let at = plain.indexOf(value);
  while (at !== -1) {
    if (
      !tokenCharacter(plain[at - 1]) &&
      !tokenCharacter(plain[at + value.length])
    ) {
      return true;
    }
    at = plain.indexOf(value, at + 1);
  }
  return false;
}

/** The enum a property lists, as strings. */
function enumOf(definition: VariantToolDefinition, argument: string): string[] {
  const node = listedJson(definition.inputSchema).properties?.[argument];
  if (node === undefined || typeof node === 'boolean') return [];
  if (node.const !== undefined) return [String(node.const)];
  return (node.enum ?? []).map(String);
}

for (const [tool, narrowing] of NARROWINGS) {
  describe(tool, () => {
    for (const variant of VARIANTS) {
      const all = narrowing.values(variant);
      const registered = REGISTERED.get(tool);

      it(`${variant}: with every value, builds the registered definition`, () => {
        assert.ok(registered !== undefined, `${tool} is registered`);
        const own = registered.variants?.[variant] ?? registered;
        // A tool that states no members of its own is narrowed to every
        // value as its members (HandlerGetData: its two modes), so its
        // search texts keep every word.
        const members =
          own.members ??
          (tool === 'HandlerGetData' ? ['sql', 'table'] : [...all]);
        assert.deepEqual(
          stated(narrowing.definition(variant, all, undefined)),
          {
            ...stated(own),
            members,
          },
        );
      });

      if (tool === 'HandlerGetData') continue;
      for (const removed of all) {
        it(`${variant}: ${removed} removed leaves no trace of it`, () => {
          const argument = dispatchOf(tool, removed);
          const left = all.filter((value) => value !== removed);
          // HandlerWrite is narrowed by its pairs: a type gone from every
          // action is the pair rule's, the values decide nothing.
          const definition =
            tool === HANDLER_WRITE
              ? narrowing.definition(
                  variant,
                  left,
                  undefined,
                  undefined,
                  undefined,
                  (type) => type !== removed,
                )
              : narrowing.definition(variant, left, undefined);
          const listed = enumOf(definition, argument);
          assert.equal(listed.includes(removed), false, 'in the enum');
          for (const value of left.filter(
            (value) => dispatchOf(tool, value) === argument,
          )) {
            assert.ok(listed.includes(value), `${value} kept in the enum`);
          }
          for (const text of textsOf(definition)) {
            assert.equal(names(text, removed), false, text);
          }
          if (definition.members !== undefined) {
            assert.equal(definition.members.includes(removed), false);
          }
        });
      }

      const codesOf = narrowing.codes;
      if (codesOf === undefined) continue;
      const codes = codesOf(variant);
      for (const removed of codes) {
        it(`${variant}: code ${removed} removed leaves no trace of it`, () => {
          const left = codes.filter((code) => code !== removed);
          const definition = narrowing.definition(variant, all, left);
          assert.equal(
            enumOf(definition, 'object_adt_type').includes(removed),
            false,
          );
          for (const text of textsOf(definition)) {
            assert.equal(names(text, removed), false, text);
          }
          assert.deepEqual(
            enumOf(definition, 'object_type'),
            enumOf(
              narrowing.definition(variant, all, undefined),
              'object_type',
            ),
          );
        });
      }
    }
  });
}

describe('the narrowed cases the plan names', () => {
  const narrowing = (tool: string) => {
    const found = NARROWINGS.get(tool);
    assert.ok(found !== undefined, tool);
    return found;
  };

  it('HandlerBatch with end removed lists begin and answers', () => {
    const definition = narrowing('HandlerBatch').definition(
      'onprem',
      ['begin', 'answers'],
      undefined,
    );
    assert.deepEqual(enumOf(definition, 'action'), ['begin', 'answers']);
  });

  it('HandlerSearch with where_used removed lists the other actions and no argument where_used alone takes', () => {
    const system = narrowing('HandlerSearch');
    for (const variant of VARIANTS) {
      const left = system
        .values(variant)
        .filter((action) => action !== 'where_used');
      const definition = system.definition(variant, left, undefined);
      assert.deepEqual(enumOf(definition, 'action'), left);
      const properties = Object.keys(
        listedJson(definition.inputSchema).properties ?? {},
      );
      for (const gone of [
        'enable_all_types',
        'enable_only_types',
        'disable_types',
      ]) {
        assert.equal(properties.includes(gone), false, gone);
      }
      // object_list takes these, and describe and object_list objects: they
      // stay, in their words alone.
      assert.ok(properties.includes('objects'));
      assert.ok(properties.includes('object_name'));
      assert.ok(properties.includes('object_type'));
      assert.equal(
        definition.inputSchema.safeParse({
          action: 'where_used',
          object_name: 'ZCL_A',
          object_type: 'class',
        }).success,
        false,
      );
    }
  });

  it("HandlerWrite's activate without CLAS/OC: the code arguments take the codes left, as written only", () => {
    const activate = narrowing('HandlerWrite');
    const codes = activate.codes?.('onprem') ?? [];
    const definition = activate.definition(
      'onprem',
      activate.values('onprem'),
      codes.filter((code) => code !== 'CLAS/OC'),
    );
    const objectType = enumOf(definition, 'object_type');
    assert.ok(objectType.includes('CLASS'));
    assert.ok(objectType.includes('BEHAVIOR_IMPLEMENTATION'));
    for (const args of [
      { action: 'activate', object_adt_type: 'clas/oc', object_name: 'Z' },
      { action: 'activate', object_adt_type: 'CLAS/OC', object_name: 'Z' },
      {
        action: 'activate',
        objects: [{ object_name: 'Z', object_adt_type: 'CLAS/OC' }],
      },
    ]) {
      assert.equal(definition.inputSchema.safeParse(args).success, false);
    }
    assert.equal(
      definition.inputSchema.safeParse({
        action: 'activate',
        object_adt_type: 'INTF/OI',
        object_name: 'Z',
      }).success,
      true,
    );
  });

  it('HandlerRead without CLAS/OC: object_adt_type lacks it, part keeps every value', () => {
    const get = narrowing('HandlerRead');
    const codes = get.codes?.('onprem') ?? [];
    const definition = get.definition(
      'onprem',
      get.values('onprem'),
      codes.filter((code) => code !== 'CLAS/OC'),
    );
    assert.equal(
      enumOf(definition, 'object_adt_type').includes('CLAS/OC'),
      false,
    );
    assert.deepEqual(
      enumOf(definition, 'part'),
      enumOf(get.definition('onprem', get.values('onprem'), undefined), 'part'),
    );
  });

  it('HandlerGetData without sql names no sql_query', () => {
    const definition = handlerGetDataDefinition(false);
    assert.equal(
      'sql_query' in (listedJson(definition.inputSchema).properties ?? {}),
      false,
    );
    for (const text of textsOf(definition)) {
      assert.equal(text.includes('sql_query'), false, text);
    }
  });
});
