/**
 * `HandlerTest` (compact regroup, spec §7, §12; the run split of
 * 2026-12-27): the checks and the reads of the test runs, one tool by
 * `action` — the syntax check of one object, the status and result of an
 * ABAP Unit run and of a CDS unit test run, the status, findings and
 * stored results of an ATC run, and the ATC setup a run takes its checks
 * from: the customizing, the check variants, the checks. Every action is a read, so the tool is
 * read-only; the runs themselves are HandlerRun's (`runGroup.ts`), which
 * takes the ATC item form from here ({@link atcItemsField}).
 *
 * An ATC item's `object_type` takes the kinds that system's ATC takes (on
 * premise a program and an include too): {@link atcTypesOf}.
 */

import type { AtcObjectType } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import {
  ATC_OBJECT_TYPES,
  COMPACT_CHECK,
  type ProjectionVariant,
} from '../../adtProjections';
import {
  atcRunInCall,
  atcStoredResult,
  codedPairsPurpose,
  longRunning,
  toolDescription,
} from '../../description/index';
import { withInCallSchema } from '../../handlers/argumentRules';
import type { ToolArgs } from '../../handlers/interfaces';
import { byVariant } from '../../variantDefinition';
import { hintOfActions } from '../actionFacts';
import type { CompactObjectType } from '../compactObjectTypes';
import { contractSchema, groupContract } from '../contract';
import { FIELD_TEXTS } from '../fieldTexts';
import {
  CLASS_INCLUDES,
  type SharedValue,
  sharedBackground,
  sharedCount,
  sharedEnum,
  sharedString,
  sharedVersion,
} from '../sharedFields';

export const HANDLER_TEST: 'HandlerTest' = 'HandlerTest';

/** `HandlerTest`'s actions, in the enum's order (spec §7): every one a read. */
export const TEST_ACTIONS = [
  'syntax',
  'unit_status',
  'unit_result',
  'cds_status',
  'cds_result',
  'atc_status',
  'atc_findings',
  'atc_results',
  'atc_result',
  'atc_customizing',
  'atc_variants',
  'atc_checks',
] as const;

/** The reads: every action of {@link TEST_ACTIONS}. */
export const TEST_READS = TEST_ACTIONS;

/** One of {@link TEST_ACTIONS}. */
export type TestAction = (typeof TEST_ACTIONS)[number];

/** Whether `value` is one of {@link TEST_ACTIONS}. */
export function isTestAction(value: string): value is TestAction {
  return TEST_ACTIONS.some((action) => action === value);
}

/** The ATC reads that run as long reads: `background` is theirs (SC8). */
export const TEST_LONG_READS = [
  'atc_findings',
  'atc_results',
  'atc_result',
] as const;

/** The syntax check's types (SC1): the same on both kinds. */
export type SyntaxType = (typeof COMPACT_CHECK.onprem)[number];

/** The syntax check's types on `variant`. */
export function syntaxTypesOn(
  variant: ProjectionVariant,
): readonly SyntaxType[] {
  return COMPACT_CHECK[variant];
}

/** The types whose check takes a source that is not saved. */
export const SOURCE_CODE_TYPES: readonly SyntaxType[] = [
  'CLASS',
  'STRUCTURE',
  'DDL',
];

/**
 * The ATC kind each compact type of an `atc_objects` item is (SC1); a
 * class's local include is CLASS with `include` (SC4), the kind
 * `class_include`.
 */
const ATC_KIND_OF = {
  CLASS: 'class',
  INTERFACE: 'interface',
  FUNCTION_GROUP: 'function_group',
  PACKAGE: 'package',
  DDL: 'ddl_source',
  TABLE: 'table',
  BEHAVIOR_DEFINITION: 'behavior_definition',
  PROGRAM: 'program',
  INCLUDE: 'program_include',
  FUNCTION_INCLUDE: 'function_include',
} as const satisfies Partial<Record<CompactObjectType, AtcObjectType>>;

/** A compact type an ATC item may name. */
export type AtcType = keyof typeof ATC_KIND_OF;

const ATC_TYPES: readonly AtcType[] = [
  'CLASS',
  'INTERFACE',
  'FUNCTION_GROUP',
  'PACKAGE',
  'DDL',
  'TABLE',
  'BEHAVIOR_DEFINITION',
  'PROGRAM',
  'INCLUDE',
  'FUNCTION_INCLUDE',
];

/** The compact types an ATC item takes on `variant`: those whose kind that system's ATC takes. */
export function atcTypesOn(variant: ProjectionVariant): readonly AtcType[] {
  const kinds: readonly string[] = ATC_OBJECT_TYPES[variant];
  return ATC_TYPES.filter((type) => kinds.includes(ATC_KIND_OF[type]));
}

/** One kind's fields, or every kind's (`both`: what the group takes somewhere). */
export type TestKind = ProjectionVariant | 'both';

const TEXTS = FIELD_TEXTS.HandlerTest;

const OBJECT_NAME = sharedString('object_name');
const PARENT_NAME = sharedString('parent_name');
const INCLUDE = sharedEnum('include', CLASS_INCLUDES);

/** SC5: the syntax check takes the active and the inactive state. */
const SYNTAX_VERSIONS = [
  'active',
  'inactive',
] as const satisfies readonly SharedValue<'version'>[];

/** An `atc_objects` item (SC1, SC3, SC4, SC9): the group's single form, in the shared declarations. */
function atcItem(types: readonly AtcType[]) {
  const type = sharedEnum('object_type', types);
  return z.object({
    object_type: type.schema.describe(type.textFor([])),
    object_name: OBJECT_NAME.schema.describe(OBJECT_NAME.textFor([])),
    parent_name: PARENT_NAME.schema
      .optional()
      .describe(PARENT_NAME.textFor([])),
    include: INCLUDE.schema.optional().describe(INCLUDE.textFor([])),
  });
}

/** One `atc_objects` item as a call gives it. */
export type AtcItemArg = z.output<ReturnType<typeof atcItem>>;

/** The compact types an ATC item takes on `kind`: on `both`, those either kind takes. */
export function atcTypesOf(kind: TestKind): readonly AtcType[] {
  return kind === 'both'
    ? ATC_TYPES.filter(
        (type) =>
          atcTypesOn('onprem').includes(type) ||
          atcTypesOn('cloud').includes(type),
      )
    : atcTypesOn(kind);
}

/** `atc_objects` on `kind` (HandlerRun's atc_run): one item at least. */
export function atcItemsField(kind: TestKind) {
  return z.array(atcItem(atcTypesOf(kind))).min(1);
}

/** What each action takes and requires, `background` aside: the wrapper's in a background run. */
const FIELDS_IN_CALL = {
  syntax: {
    takes: [
      'object_type',
      'object_name',
      'parent_name',
      'version',
      'source_code',
    ],
    needs: ['object_type', 'object_name'],
  },
  unit_status: {
    takes: ['run_id', 'with_long_polling'],
    needs: ['run_id'],
  },
  unit_result: {
    takes: ['run_id', 'with_navigation_uris', 'format', 'detail'],
    needs: ['run_id'],
  },
  cds_status: {
    takes: ['run_id', 'with_long_polling'],
    needs: ['run_id'],
  },
  cds_result: {
    takes: ['run_id', 'with_navigation_uris', 'format', 'detail'],
    needs: ['run_id'],
  },
  atc_status: { takes: ['run_id'], needs: ['run_id'] },
  atc_findings: {
    takes: ['worklist_id', 'detail'],
    needs: ['worklist_id'],
  },
  atc_results: {
    takes: ['created_by', 'central_only', 'age_min', 'age_max', 'detail'],
    needs: ['created_by'],
  },
  atc_result: {
    takes: ['display_id', 'from', 'count', 'detail'],
    needs: ['display_id'],
  },
  // Read whole at every level; the shared `detail` is taken and changes nothing.
  atc_customizing: { takes: ['detail'], needs: [] },
  atc_variants: {
    takes: ['name', 'max_results', 'detail'],
    needs: ['name'],
  },
  atc_checks: { takes: ['check_names', 'detail'], needs: [] },
} as const;

/**
 * `HandlerTest`'s contract (spec §12) on `kind`: its actions, what each
 * takes and requires, and its fields — `object_type` the syntax check's
 * types, `object_name`, `parent_name` (a function module's group),
 * `version` the subset the check takes, `run_id` (SC11), `detail` and
 * `background` the shared ones; the reads' fields its own. The contract is
 * the same on every kind: `kind` is kept for the callers that state one.
 */
export function testContract(_kind: TestKind) {
  return groupContract({
    tool: HANDLER_TEST,
    actions: TEST_ACTIONS,
    own: {
      source_code: { schema: z.string(), text: TEXTS.source_code },
      with_long_polling: {
        schema: z.boolean(),
        text: TEXTS.with_long_polling,
      },
      with_navigation_uris: {
        schema: z.boolean(),
        text: TEXTS.with_navigation_uris,
      },
      format: { schema: z.enum(['abapunit', 'junit']), text: TEXTS.format },
      worklist_id: { schema: z.string(), text: TEXTS.worklist_id },
      created_by: { schema: z.string(), text: TEXTS.created_by },
      central_only: { schema: z.boolean(), text: TEXTS.central_only },
      age_min: { schema: z.number().int().min(0), text: TEXTS.age_min },
      age_max: { schema: z.number().int().min(0), text: TEXTS.age_max },
      display_id: { schema: z.string(), text: TEXTS.display_id },
      from: { schema: z.number().int().min(1), text: TEXTS.from },
      count: { schema: z.number().int().min(1), text: TEXTS.count },
      name: { schema: z.string(), text: TEXTS.name },
      check_names: { schema: z.array(z.string()), text: TEXTS.check_names },
    },
    shared: {
      object_type: sharedEnum('object_type', syntaxTypesOn('onprem')),
      object_name: OBJECT_NAME,
      parent_name: PARENT_NAME,
      version: sharedVersion(SYNTAX_VERSIONS, TEXTS.version_of_main),
      run_id: sharedString('run_id'),
      max_results: sharedCount('max_results'),
      detail: sharedEnum('detail'),
      background: sharedBackground({ read: TEST_LONG_READS }),
    },
    fields: {
      ...FIELDS_IN_CALL,
      // The ATC reads run in the background when asked (SC8).
      atc_findings: {
        ...FIELDS_IN_CALL.atc_findings,
        takes: [...FIELDS_IN_CALL.atc_findings.takes, 'background'],
      },
      atc_results: {
        ...FIELDS_IN_CALL.atc_results,
        takes: [...FIELDS_IN_CALL.atc_results.takes, 'background'],
      },
      atc_result: {
        ...FIELDS_IN_CALL.atc_result,
        takes: [...FIELDS_IN_CALL.atc_result.takes, 'background'],
      },
    },
    actionText: (open) =>
      `${TEXTS.action}: ${open.map((action) => TEXTS.action_words[action]).join(', ')}.`,
  });
}

/** The contract of each kind, and of both (the union). */
export const TEST_CONTRACTS: {
  readonly [K in TestKind]: ReturnType<typeof testContract>;
} = {
  onprem: testContract('onprem'),
  cloud: testContract('cloud'),
  both: testContract('both'),
};

/**
 * `contract` as a background run calls it: the same, `background` the
 * wrapper's (zod cannot `.omit` it from a schema with a rule).
 */
function inCallOf(contract: ReturnType<typeof testContract>) {
  const { background: _wrapper, ...shared } = contract.shared;
  return groupContract({
    ...contract,
    shared,
    fields: FIELDS_IN_CALL,
  });
}

/** The actions of `actions` in the enum's order. */
const ordered = (actions: readonly string[]): TestAction[] =>
  TEST_ACTIONS.filter((action) => actions.includes(action));

/**
 * `HandlerTest`'s description and schema on `variant` with `actions` and,
 * for `syntax`, the types `types`: tagged `[read-only]` where every action
 * is a read, the long-read note where an ATC read that runs in the
 * background is open.
 */
export function handlerTestDefinitionFor(
  variant: ProjectionVariant,
  actions: readonly TestAction[],
  types: readonly SyntaxType[] = syntaxTypesOn(variant),
) {
  const open = ordered(actions);
  const reads = hintOfActions(HANDLER_TEST, [open]) === true;
  const long = open.some((action) =>
    TEST_LONG_READS.some((read) => read === action),
  );
  const runsInCall = open.includes('atc_status');
  const all = types.length === syntaxTypesOn(variant).length;
  const contract = TEST_CONTRACTS[variant];
  const narrowed = all
    ? contract
    : {
        ...contract,
        shared: {
          ...contract.shared,
          object_type: sharedEnum('object_type', types),
        },
      };
  const inCall = inCallOf(contract);
  const inCallNarrowed = all
    ? inCall
    : {
        ...inCall,
        shared: {
          ...inCall.shared,
          object_type: sharedEnum('object_type', types),
        },
      };
  return {
    description: toolDescription({
      ...(reads ? { tag: 'read-only' as const } : {}),
      purpose: codedPairsPurpose(open.map((action) => TEXTS.pairs[action])),
      notes: [
        ...(open.includes('atc_result') ? [atcStoredResult] : []),
        ...(long ? [longRunning] : []),
        ...(long && runsInCall ? [atcRunInCall] : []),
      ],
    }),
    inputSchema: withInCallSchema(
      contractSchema(narrowed, open),
      contractSchema(inCallNarrowed, open),
    ),
    members: open,
  };
}

/** `HandlerTest`'s tool definition with `actions` served, per variant; hinted where every action is a read. */
export function handlerTestToolDefinition(actions: readonly string[]) {
  const open = ordered(actions);
  const hinted = hintOfActions(HANDLER_TEST, [open]) === true;
  return {
    name: HANDLER_TEST,
    available_in: ['onprem', 'cloud'] as const,
    ...byVariant((variant) => handlerTestDefinitionFor(variant, open)),
    ...(hinted ? { readOnlyHint: true as const } : {}),
  };
}

/** The ADT state the syntax check is asked for. */
export type SyntaxVersion = (typeof SYNTAX_VERSIONS)[number];

/** `HandlerTest`'s arguments, each field as its schema types it, given or absent. */
export interface HandlerTestArgs {
  readonly action: string;
  readonly object_type?: string | undefined;
  readonly object_name?: string | undefined;
  readonly parent_name?: string | undefined;
  readonly version?: SyntaxVersion | undefined;
  readonly source_code?: string | undefined;
  readonly run_id?: string | undefined;
  readonly with_long_polling?: boolean | undefined;
  readonly with_navigation_uris?: boolean | undefined;
  readonly format?: 'abapunit' | 'junit' | undefined;
  readonly detail?: SharedValue<'detail'> | undefined;
  readonly background?: boolean | undefined;
  readonly worklist_id?: string | undefined;
  readonly created_by?: string | undefined;
  readonly central_only?: boolean | undefined;
  readonly age_min?: number | undefined;
  readonly age_max?: number | undefined;
  readonly display_id?: string | undefined;
  readonly from?: number | undefined;
  readonly count?: number | undefined;
  readonly name?: string | undefined;
  readonly max_results?: number | undefined;
  readonly check_names?: readonly string[] | undefined;
}

/**
 * RunATC's `objects` from the compact items (SC1, SC3, SC4), or the words
 * refusing an item: `parent_name` is a function include's group alone,
 * `include` a class's local include alone.
 */
export function atcRunObjects(
  items: readonly AtcItemArg[],
): ToolArgs[] | Error {
  const objects: ToolArgs[] = [];
  for (const [at, item] of items.entries()) {
    const where = `atc_objects[${at}]`;
    const given = String(item.object_type);
    if (!isAtcType(given)) {
      return new Error(
        `${where}.object_type ${given} is not one ATC checks; nothing was sent`,
      );
    }
    const type = given;
    if (item.parent_name !== undefined && type !== 'FUNCTION_INCLUDE') {
      return new Error(
        `${where}.parent_name is read for object_type FUNCTION_INCLUDE alone; nothing was sent`,
      );
    }
    if (item.include !== undefined && type !== 'CLASS') {
      return new Error(
        `${where}.include is read for object_type CLASS alone; nothing was sent`,
      );
    }
    if (type === 'FUNCTION_INCLUDE' && item.parent_name === undefined) {
      return new Error(
        `${where}.parent_name is required for object_type FUNCTION_INCLUDE: the function group of the include; nothing was sent`,
      );
    }
    objects.push({
      name: item.object_name,
      type: item.include === undefined ? ATC_KIND_OF[type] : 'class_include',
      ...(item.parent_name === undefined
        ? {}
        : { function_group: item.parent_name }),
      ...(item.include === undefined ? {} : { include_kind: item.include }),
    });
  }
  return objects;
}

/** Whether `value` is a compact type an ATC item may name. */
function isAtcType(value: string): value is AtcType {
  return Object.hasOwn(ATC_KIND_OF, value);
}
