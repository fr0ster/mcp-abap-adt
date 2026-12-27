/**
 * `HandlerTest` (compact regroup, spec §7, §12): the checks and the test
 * runs, one tool by `action` — the syntax check of one object, the ABAP
 * Unit run with its status and result, the CDS unit test run's status and
 * result, and the ATC run with its status, findings and stored results.
 *
 * Its halves are two packages (`assembledFromHalves`): the reads in the
 * read-only half, the unit-test run in the half that runs code, which the
 * `ro` set serves too (SC14: a run changes no development object). Both
 * build their entry from this contract, and the joined tool's definition is
 * built here once, from the actions the halves serve
 * ({@link handlerTestToolDefinition}).
 *
 * The contract is stated per system kind ({@link testContract}): an ATC
 * item's `object_type` takes the kinds that system's ATC takes (on premise
 * a program and an include too).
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
  longRunning,
  pairsPurpose,
  toolDescription,
} from '../../description/index';
import { withInCallSchema } from '../../handlers/argumentRules';
import type { ToolArgs } from '../../handlers/interfaces';
import { byVariant } from '../../variantDefinition';
import { FACTS, hintOfActions } from '../actionFacts';
import type { CompactObjectType } from '../compactObjectTypes';
import { compactUnitTestRunSchema } from '../compactSchemas';
import { contractSchema, groupContract } from '../contract';
import { FIELD_TEXTS } from '../fieldTexts';
import {
  CLASS_INCLUDES,
  type SharedValue,
  sharedBackground,
  sharedEnum,
  sharedString,
} from '../sharedFields';

export const HANDLER_TEST: 'HandlerTest' = 'HandlerTest';

/** The reads: the syntax check, the runs' status and result reads, the ATC reads. */
export const TEST_READS = [
  'syntax',
  'unit_status',
  'unit_result',
  'cds_status',
  'cds_result',
  'atc_run',
  'atc_status',
  'atc_findings',
  'atc_results',
  'atc_result',
] as const;

/** What runs code: the unit-test run, served by the half that runs code. */
export const TEST_RUNS = ['unit_run'] as const;

/** `HandlerTest`'s actions, in the enum's order (spec §7). */
export const TEST_ACTIONS = [
  'syntax',
  'unit_run',
  'unit_status',
  'unit_result',
  'cds_status',
  'cds_result',
  'atc_run',
  'atc_status',
  'atc_findings',
  'atc_results',
  'atc_result',
] as const;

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

const RUN = compactUnitTestRunSchema.shape;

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
  unit_run: {
    takes: [
      'tests',
      'target',
      'runner',
      'title',
      'context',
      'scope',
      'risk_level',
      'duration',
    ],
    needs: [],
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
  atc_run: {
    takes: ['atc_objects', 'check_variant', 'max_findings', 'wait'],
    needs: ['atc_objects'],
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
    takes: ['display_id', 'detail'],
    needs: ['display_id'],
  },
} as const;

/**
 * `HandlerTest`'s contract (spec §12) on `kind`: its actions, what each
 * takes and requires, and its fields — `object_type` the syntax check's
 * types, `object_name`, `parent_name` (a function module's group),
 * `version` the subset the check takes, `run_id` (SC11), `detail` and
 * `background` the shared ones; the run's and the ATC's fields its own.
 */
export function testContract(kind: TestKind) {
  const atcTypes =
    kind === 'both'
      ? ATC_TYPES.filter(
          (type) =>
            atcTypesOn('onprem').includes(type) ||
            atcTypesOn('cloud').includes(type),
        )
      : atcTypesOn(kind);
  return groupContract({
    tool: HANDLER_TEST,
    actions: TEST_ACTIONS,
    facts: {
      syntax: FACTS.read,
      unit_run: FACTS.write,
      unit_status: FACTS.read,
      unit_result: FACTS.read,
      cds_status: FACTS.read,
      cds_result: FACTS.read,
      atc_run: FACTS.read,
      atc_status: FACTS.read,
      atc_findings: FACTS.read,
      atc_results: FACTS.read,
      atc_result: FACTS.read,
    },
    batch: {
      syntax: true,
      unit_run: true,
      unit_status: true,
      unit_result: true,
      cds_status: true,
      cds_result: true,
      atc_run: false,
      atc_status: true,
      atc_findings: true,
      atc_results: true,
      atc_result: true,
    },
    own: {
      source_code: { schema: z.string(), text: TEXTS.source_code },
      tests: { schema: RUN.tests.unwrap(), text: TEXTS.tests },
      target: { schema: RUN.target.unwrap(), text: TEXTS.target },
      runner: { schema: z.enum(['async', 'sync']), text: TEXTS.runner },
      title: { schema: z.string(), text: TEXTS.title },
      context: { schema: z.string(), text: TEXTS.context },
      scope: { schema: RUN.scope.unwrap(), text: TEXTS.scope },
      risk_level: { schema: RUN.risk_level.unwrap(), text: TEXTS.risk_level },
      duration: { schema: RUN.duration.unwrap(), text: TEXTS.duration },
      with_long_polling: {
        schema: z.boolean(),
        text: TEXTS.with_long_polling,
      },
      with_navigation_uris: {
        schema: z.boolean(),
        text: TEXTS.with_navigation_uris,
      },
      format: { schema: z.enum(['abapunit', 'junit']), text: TEXTS.format },
      atc_objects: {
        schema: z.array(atcItem(atcTypes)).min(1),
        text: TEXTS.atc_objects,
      },
      check_variant: { schema: z.string(), text: TEXTS.check_variant },
      max_findings: {
        schema: z.number().int().min(1),
        text: TEXTS.max_findings,
      },
      wait: { schema: z.boolean(), text: TEXTS.wait },
      worklist_id: { schema: z.string(), text: TEXTS.worklist_id },
      created_by: { schema: z.string(), text: TEXTS.created_by },
      central_only: { schema: z.boolean(), text: TEXTS.central_only },
      age_min: { schema: z.number().int().min(0), text: TEXTS.age_min },
      age_max: { schema: z.number().int().min(0), text: TEXTS.age_max },
      display_id: { schema: z.string(), text: TEXTS.display_id },
    },
    shared: {
      object_type: sharedEnum('object_type', syntaxTypesOn('onprem')),
      object_name: OBJECT_NAME,
      parent_name: PARENT_NAME,
      version: sharedEnum('version', SYNTAX_VERSIONS),
      run_id: sharedString('run_id'),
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
  const runsInCall = open.some(
    (action) => action === 'atc_run' || action === 'atc_status',
  );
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
      purpose: pairsPurpose(open.map((action) => TEXTS.pairs[action])),
      notes: [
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

/** The ADT state the syntax check reads: active unless stated. */
export type SyntaxVersion = (typeof SYNTAX_VERSIONS)[number];

/** The unit-test run's arguments, as `handleStartUnitTestRun` takes them. */
export type UnitRunArgs = z.output<typeof compactUnitTestRunSchema>;

/** `HandlerTest`'s arguments, each field as its schema types it, given or absent. */
export interface HandlerTestArgs extends UnitRunArgs {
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
  readonly atc_objects?: readonly AtcItemArg[] | undefined;
  readonly check_variant?: string | undefined;
  readonly max_findings?: number | undefined;
  readonly wait?: boolean | undefined;
  readonly worklist_id?: string | undefined;
  readonly created_by?: string | undefined;
  readonly central_only?: boolean | undefined;
  readonly age_min?: number | undefined;
  readonly age_max?: number | undefined;
  readonly display_id?: string | undefined;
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
