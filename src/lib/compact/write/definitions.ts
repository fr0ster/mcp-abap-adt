/**
 * `HandlerWrite` (compact regroup, spec §7, §12, D1): every object write of
 * the compact set — create, update (a whole source, a part, or unified
 * diffs of the source: `part: edits`), delete, lock and unlock, activate —
 * and its reads: delete_check, validate, binding_types and an activation
 * run's status and results. One `action` each; the object is
 * `object_type` + `object_name`, its holder `parent_name` (SC2, SC3), a
 * class's local include `include` and an include of a program or function
 * group `program_include` (SC4). What each action's route takes beside
 * those is the group's own field, typed as the route typed it
 * (`WRITE_TOOL_FIELDS`); what a type of an action takes is the route's to
 * check (`../write/routes` maps each to it, `writeArgumentsOf`).
 *
 * Its halves are packages of their own: the reads are
 * `compact-readonly-entries`', served under `ro` (SC14); the writes are
 * `compact-modify`'s. In the `rw` set the two are one tool, its definition
 * this module's (`assembledFromHalves`).
 */

import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { checksField } from '../../../handlers/atc/checkVariantFields';
import {
  ACTIVATION_CODES,
  COMPACT_ACTIVATE,
  COMPACT_CREATE,
  COMPACT_DELETE,
  COMPACT_DELETION_CHECK,
  COMPACT_LOCK,
  COMPACT_UNLOCK,
  COMPACT_UPDATE,
  COMPACT_VALIDATE,
  type ProjectionVariant,
} from '../../adtProjections';
import { pairsPurpose, toolDescription } from '../../description/index';
import {
  editsUpdate,
  lockAnswersStateHandle,
  type Note,
  underLock,
  unlockUnderLock,
} from '../../description/notes';
import { listedValues } from '../../handlers/listedValues';
import { CLASS_PART_TYPES } from '../../sourceParts/elementTypes';
import { editField } from '../../sourceParts/schema';
import { hintOfActions } from '../actionFacts';
import type { CompactObjectType } from '../compactObjectTypes';
import { WRITE_TOOL_FIELDS } from '../compactSchemas';
import { contractSchema, groupContract } from '../contract';
import { FIELD_TEXTS, OBJECT_TYPE_TEXTS } from '../fieldTexts';
import { fieldLed } from '../refusalPath';
import {
  type SharedValue,
  sharedEnum,
  sharedObjects,
  sharedObjectType,
  sharedString,
} from '../sharedFields';

export const HANDLER_WRITE = 'HandlerWrite';

/** Its writes: each changes a repository object, or takes an enqueue (SC14). */
export const WRITE_CHANGES = [
  'create',
  'update',
  'delete',
  'lock',
  'unlock',
  'activate',
] as const;

/** Its reads: served under `ro` (SC14). */
export const WRITE_READS = [
  'delete_check',
  'validate',
  'binding_types',
  'activation_status',
  'activation_results',
] as const;

/** `HandlerWrite`'s actions, in the enum's order (spec §7, O5). */
export const WRITE_ACTIONS = [
  'create',
  'update',
  'delete',
  'delete_check',
  'lock',
  'unlock',
  'activate',
  'validate',
  'binding_types',
  'activation_status',
  'activation_results',
] as const;
export type WriteAction = (typeof WRITE_ACTIONS)[number];

/** Whether `value` is one of {@link WRITE_ACTIONS}. */
export function isWriteAction(value: string): value is WriteAction {
  return WRITE_ACTIONS.some((action) => action === value);
}

/** Whether `action` is a read (SC14). */
export function isWriteRead(action: WriteAction): boolean {
  return WRITE_READS.some((read) => read === action);
}

/** The actions that name no object: no `object_type` is theirs. */
export const UNTYPED_WRITE_ACTIONS = [
  'binding_types',
  'activation_status',
  'activation_results',
] as const satisfies readonly WriteAction[];

/** An action that names its object by `object_type`. */
export type TypedWriteAction = Exclude<
  WriteAction,
  (typeof UNTYPED_WRITE_ACTIONS)[number]
>;

/** Whether `action` names its object by `object_type`. */
export function isTypedWriteAction(
  action: WriteAction,
): action is TypedWriteAction {
  return !UNTYPED_WRITE_ACTIONS.some((untyped) => untyped === action);
}

/**
 * The types D5 drops from the compact writes: a class's local include is
 * `CLASS` with `include`, the unit tests are HandlerTest's.
 */
const DROPPED_TYPES = [
  'LOCAL_TEST_CLASS',
  'LOCAL_TYPES',
  'LOCAL_DEFINITIONS',
  'LOCAL_MACROS',
  'UNIT_TEST',
] as const satisfies readonly CompactObjectType[];

const kept = <T extends string>(types: readonly T[]) =>
  types.filter((type) => !DROPPED_TYPES.some((dropped) => dropped === type));

/** The types each typed action takes on each kind. */
export const WRITE_TYPES: {
  readonly [A in TypedWriteAction]: {
    readonly [V in ProjectionVariant]: readonly CompactObjectType[];
  };
} = {
  create: COMPACT_CREATE,
  update: {
    onprem: kept(COMPACT_UPDATE.onprem),
    cloud: kept(COMPACT_UPDATE.cloud),
  },
  delete: {
    onprem: kept(COMPACT_DELETE.onprem),
    cloud: kept(COMPACT_DELETE.cloud),
  },
  delete_check: COMPACT_DELETION_CHECK,
  lock: COMPACT_LOCK,
  unlock: COMPACT_UNLOCK,
  activate: COMPACT_ACTIVATE,
  validate: COMPACT_VALIDATE,
};

/** The types `action` takes on `variant`; none for an action that names no object. */
export function writeTypesOf(
  action: WriteAction,
  variant: ProjectionVariant,
): readonly CompactObjectType[] {
  return isTypedWriteAction(action) ? WRITE_TYPES[action][variant] : [];
}

/** Every type some action takes on `variant`, in the first action's order then the next's. */
export function writeTypesOn(
  variant: ProjectionVariant,
  actions: readonly WriteAction[] = WRITE_ACTIONS,
  allowsPair: (type: string, action: string) => boolean = () => true,
): CompactObjectType[] {
  const types: CompactObjectType[] = [];
  for (const action of actions) {
    for (const type of writeTypesOf(action, variant)) {
      if (!types.includes(type) && allowsPair(type, action)) types.push(type);
    }
  }
  return types;
}

/** What a set serves: every action, its reads alone (`ro`), or its writes alone (the write half). */
export type WriteScope = 'all' | 'reads' | 'writes';

/** The actions `scope` serves. */
export function writeActionsOf(scope: WriteScope): readonly WriteAction[] {
  if (scope === 'reads') return WRITE_ACTIONS.filter(isWriteRead);
  if (scope === 'writes')
    return WRITE_ACTIONS.filter((action) => !isWriteRead(action));
  return WRITE_ACTIONS;
}

const TEXTS = FIELD_TEXTS.HandlerWrite;
const { create: C, update: U } = WRITE_TOOL_FIELDS;

/** The `part` values of an update: today's parts, and `edits` (the partial update, spec §7). */
export const WRITE_PARTS = ['source', 'metadata', 'layout', 'edits'] as const;

/** The ADT state a diff rests on (SC5: the subset an update with edits takes). */
const EDIT_VERSIONS: readonly SharedValue<'version'>[] = ['active', 'inactive'];

/**
 * The `OBJECT_TYPE_TEXTS` of each action whose member's call does something
 * its verb does not say (carried from the tools HandlerWrite replaced).
 */
const ACTION_TYPE_TEXTS: Partial<
  Record<WriteAction, keyof typeof OBJECT_TYPE_TEXTS>
> = {
  update: 'HandlerUpdate',
  delete: 'HandlerDelete',
  delete_check: 'HandlerDeletionCheck',
  validate: 'HandlerValidate',
};

/** The facts of the types each open action takes, each once, in the actions' order. */
function typeFactsOf(
  open: readonly string[],
  takenBy: (action: WriteAction) => readonly string[],
): string[] {
  const facts: string[] = [];
  for (const action of WRITE_ACTIONS) {
    if (!open.includes(action)) continue;
    const key = ACTION_TYPE_TEXTS[action];
    if (key === undefined) continue;
    const texts: Readonly<Record<string, string>> =
      OBJECT_TYPE_TEXTS[key].facts;
    for (const type of takenBy(action)) {
      const fact = texts[type];
      if (fact !== undefined && !facts.includes(fact)) facts.push(fact);
    }
  }
  return facts;
}

/** The code of a class, whose parts have types of their own. */
const CLASS_CODE = 'CLAS/OC' satisfies AdtTypeCode;

/**
 * `codes` with the types of a class's parts, where the class itself is among
 * them: a part is activated wherever its class may be.
 */
function withClassParts(codes: readonly string[]): readonly string[] {
  return codes.includes(CLASS_CODE) ? [...codes, ...CLASS_PART_TYPES] : codes;
}

/**
 * `HandlerWrite`'s contract (spec §12) with `types` its `object_type` enum
 * and `codes` the ADT codes activate takes by code (`undefined`: any code).
 */
export function writeContract(
  types: readonly CompactObjectType[],
  codes?: readonly string[],
  takenBy: (action: WriteAction) => readonly string[] = () => types,
) {
  const code =
    codes === undefined
      ? z.string()
      : listedValues(codes.length > 0 ? withClassParts(codes) : ['']);
  return groupContract({
    tool: HANDLER_WRITE,
    actions: WRITE_ACTIONS,
    // Each action has its rows in tools/batch-handlers.json.
    own: {
      part: { schema: z.enum(WRITE_PARTS), text: TEXTS.part },
      lock_handle: {
        schema: z.string(),
        text: TEXTS.lock_handle,
        facts: TEXTS.lock_handle_facts,
      },
      transport_request: { schema: z.string(), text: TEXTS.transport_request },
      package_name: { schema: z.string(), text: TEXTS.package_name },
      description: { schema: z.string(), text: TEXTS.description },
      master_language: { schema: z.string(), text: TEXTS.master_language },
      super_package: { schema: z.string(), text: TEXTS.super_package },
      package_type: { schema: z.string(), text: TEXTS.package_type },
      software_component: {
        schema: z.string(),
        text: TEXTS.software_component,
      },
      transport_layer: { schema: z.string(), text: TEXTS.transport_layer },
      record_changes: { schema: z.boolean(), text: TEXTS.record_changes },
      application_component: {
        schema: z.string(),
        text: TEXTS.application_component,
      },
      superclass: { schema: z.string(), text: TEXTS.superclass },
      final: { schema: z.boolean(), text: TEXTS.final },
      create_protected: { schema: z.boolean(), text: TEXTS.create_protected },
      application: { schema: z.string(), text: TEXTS.application },
      abap_language_version: {
        schema: C.abap_language_version.unwrap(),
        text: TEXTS.abap_language_version,
      },
      behavior_definition: {
        schema: z.string(),
        text: TEXTS.behavior_definition,
      },
      implementation_type: {
        schema: C.implementation_type.unwrap(),
        text: TEXTS.implementation_type,
      },
      root_entity: { schema: z.string(), text: TEXTS.root_entity },
      service_definition_name: {
        schema: z.string(),
        text: TEXTS.service_definition_name,
      },
      service_name: { schema: z.string(), text: TEXTS.service_name },
      service_version: { schema: z.string(), text: TEXTS.service_version },
      service_binding_version: {
        schema: z.string(),
        text: TEXTS.service_binding_version,
      },
      binding_variant: {
        schema: C.binding_variant.unwrap(),
        text: TEXTS.binding_variant,
      },
      desired_publication_state: {
        schema: U.desired_publication_state.unwrap(),
        text: TEXTS.desired_publication_state,
      },
      msgtext: { schema: z.string(), text: TEXTS.msgtext },
      self_explanatory: { schema: z.boolean(), text: TEXTS.self_explanatory },
      source_code: { schema: z.string(), text: TEXTS.source_code },
      ddl_code: { schema: z.string(), text: TEXTS.ddl_code },
      ddl_source: { schema: z.string(), text: TEXTS.ddl_source },
      implementation_code: {
        schema: z.string(),
        text: TEXTS.implementation_code,
      },
      test_class_source: {
        schema: z.string(),
        text: TEXTS.test_class_source,
      },
      data_provider: { schema: z.string(), text: TEXTS.data_provider },
      layout: { schema: z.string(), text: TEXTS.layout },
      checks: { schema: checksField(TEXTS.check_words), text: TEXTS.checks },
      remove_checks: {
        schema: U.remove_checks.unwrap(),
        text: TEXTS.remove_checks,
      },
      data_class: { schema: U.data_class.unwrap(), text: TEXTS.data_class },
      size_category: {
        schema: U.size_category.unwrap(),
        text: TEXTS.size_category,
      },
      buffering: { schema: U.buffering.unwrap(), text: TEXTS.buffering },
      storage_type: {
        schema: U.storage_type.unwrap(),
        text: TEXTS.storage_type,
      },
      sharing_type: {
        schema: U.sharing_type.unwrap(),
        text: TEXTS.sharing_type,
      },
      load_unit: { schema: U.load_unit.unwrap(), text: TEXTS.load_unit },
      translation: {
        schema: U.translation.unwrap(),
        text: TEXTS.translation,
      },
      logging_enabled: {
        schema: U.logging_enabled.unwrap(),
        text: TEXTS.logging_enabled,
      },
      is_writable_by_amdp: {
        schema: z.boolean(),
        text: TEXTS.is_writable_by_amdp,
      },
      symbols: { schema: U.symbols.unwrap(), text: TEXTS.symbols },
      selections: { schema: U.selections.unwrap(), text: TEXTS.selections },
      headings: { schema: U.headings.unwrap(), text: TEXTS.headings },
      source_hash: { schema: z.string(), text: TEXTS.source_hash },
      edits: {
        schema: z.array(editField(FIELD_TEXTS.HandlerUpdatePartial)).min(1),
        text: TEXTS.edits,
      },
      object_adt_type: { schema: code, text: TEXTS.object_adt_type },
      preaudit: { schema: z.boolean(), text: TEXTS.preaudit },
      response_format: {
        schema: z.enum(['xml', 'json', 'plain']),
        text: TEXTS.response_format,
      },
      with_long_polling: {
        schema: z.boolean(),
        text: TEXTS.with_long_polling,
      },
    },
    shared: {
      object_type: sharedObjectType(
        types.length > 0 ? types : ['CLASS'],
        (open) => typeFactsOf(open, takenBy),
      ),
      object_name: sharedString('object_name'),
      parent_name: sharedString('parent_name'),
      include: sharedEnum('include'),
      program_include: sharedString('program_include'),
      version: sharedEnum('version', EDIT_VERSIONS),
      detail: sharedEnum('detail'),
      objects: sharedObjects(
        {
          tool: HANDLER_WRITE,
          shared: {
            object_name: sharedString('object_name'),
            parent_name: sharedString('parent_name'),
          },
          optional: ['parent_name'],
          own: {
            object_adt_type: { schema: code, text: TEXTS.object_adt_type_item },
          },
        },
        TEXTS.objects,
      ),
      run_id: sharedString('run_id'),
    },
    fields: {
      create: {
        takes: [
          'object_type',
          'object_name',
          'parent_name',
          'transport_request',
          'package_name',
          'description',
          'master_language',
          'super_package',
          'package_type',
          'software_component',
          'transport_layer',
          'record_changes',
          'application_component',
          'superclass',
          'final',
          'create_protected',
          'application',
          'abap_language_version',
          'behavior_definition',
          'implementation_type',
          'service_definition_name',
          'service_name',
          'service_version',
          'binding_variant',
          'msgtext',
          'self_explanatory',
          'detail',
        ],
        needs: ['object_type', 'object_name'],
      },
      update: {
        takes: [
          'object_type',
          'object_name',
          'parent_name',
          'include',
          'program_include',
          'part',
          'lock_handle',
          'transport_request',
          'description',
          'msgtext',
          'self_explanatory',
          'source_code',
          'ddl_code',
          'ddl_source',
          'implementation_code',
          'test_class_source',
          'data_provider',
          'layout',
          // Check variants are written on premise only: no cloud listing pays for them.
          ...(types.includes('CHECK_VARIANT')
            ? (['checks', 'remove_checks'] as const)
            : []),
          'service_name',
          'service_version',
          'binding_variant',
          'desired_publication_state',
          'data_class',
          'size_category',
          'buffering',
          'storage_type',
          'sharing_type',
          'load_unit',
          'translation',
          'logging_enabled',
          'is_writable_by_amdp',
          'symbols',
          'selections',
          'headings',
          'source_hash',
          'version',
          'edits',
          'detail',
        ],
        needs: ['object_type', 'object_name'],
      },
      delete: {
        takes: [
          'object_type',
          'object_name',
          'parent_name',
          'include',
          'lock_handle',
          'transport_request',
          'detail',
        ],
        needs: ['object_type', 'object_name'],
      },
      delete_check: {
        takes: ['object_type', 'object_name', 'parent_name'],
        needs: ['object_type', 'object_name'],
      },
      lock: {
        takes: ['object_type', 'object_name', 'parent_name'],
        needs: ['object_type', 'object_name'],
      },
      unlock: {
        takes: ['object_type', 'object_name', 'parent_name', 'lock_handle'],
        needs: ['object_type', 'object_name', 'lock_handle'],
      },
      activate: {
        takes: [
          'object_type',
          'object_name',
          'parent_name',
          'object_adt_type',
          'objects',
          'preaudit',
        ],
        needs: [],
      },
      validate: {
        takes: [
          'object_type',
          'object_name',
          'parent_name',
          'package_name',
          'description',
          'super_package',
          'superclass',
          'behavior_definition',
          'root_entity',
          'implementation_type',
          'service_definition_name',
          'service_binding_version',
        ],
        needs: ['object_type', 'object_name'],
      },
      binding_types: { takes: ['response_format'], needs: [] },
      activation_status: {
        takes: ['run_id', 'with_long_polling'],
        needs: ['run_id'],
      },
      activation_results: { takes: ['run_id'], needs: ['run_id'] },
    },
    actionText: (open) =>
      `${TEXTS.action}: ${open.map((action) => TEXTS.action_words[action]).join(', ')}.`,
  });
}

/** The contract with every type of both kinds: what the contract test holds the group to. */
export const WRITE_CONTRACT = writeContract([
  ...new Set([...writeTypesOn('onprem'), ...writeTypesOn('cloud')]),
]);

/** The notes of `actions`: the state handle a lock gives and every call under it takes. */
function notesOf(actions: readonly WriteAction[]): Note[] {
  const has = (action: WriteAction) => actions.includes(action);
  return [
    ...(has('lock') ? [lockAnswersStateHandle] : []),
    ...(has('update') || has('delete') ? [underLock] : []),
    ...(has('unlock') ? [unlockUnderLock] : []),
    ...(has('update') ? [editsUpdate] : []),
  ];
}

/** The words of a type `action` does not take: led by object_type. */
export function notWriteTypeWords(
  type: string,
  action: string,
  types: readonly string[],
): string {
  return `object_type ${type} is not taken by action ${action}; it takes ${types.join(', ')}`;
}

/**
 * `HandlerWrite`'s description and schema on `variant` with `actions`
 * served, `allowsPair` the types each keeps (a profile's grants) and
 * `codes` the ADT codes activate keeps: tagged `[read-only]` where every
 * action is a read. A type an action does not take, or the profile does
 * not grant it, is refused at run time naming those it takes.
 */
export function handlerWriteDefinitionFor(
  variant: ProjectionVariant,
  actions: readonly WriteAction[],
  allowsPair: (type: string, action: string) => boolean = () => true,
  codes: readonly string[] = ACTIVATION_CODES[variant],
) {
  const types = writeTypesOn(variant, actions, allowsPair);
  const takenBy = (action: WriteAction) =>
    writeTypesOf(action, variant).filter((type) => allowsPair(type, action));
  const reads = hintOfActions(HANDLER_WRITE, [actions]) === true;
  const inputSchema = contractSchema(
    writeContract(types, codes, takenBy),
    actions,
  ).superRefine((args, ctx) => {
    const action = actions.find((each) => each === args.action);
    if (action === undefined || !isTypedWriteAction(action)) return;
    const type = args.object_type;
    if (typeof type !== 'string') return;
    const taken = takenBy(action);
    if (!taken.some((each) => each === type)) {
      const refused = fieldLed(notWriteTypeWords(type, action, taken));
      ctx.addIssue({ code: 'custom', ...refused });
    }
  });
  return {
    description: toolDescription({
      ...(reads ? { tag: 'read-only' as const } : {}),
      purpose: pairsPurpose(actions.map((action) => TEXTS.pairs[action])),
      notes: notesOf(actions),
    }),
    inputSchema,
    // Its actions and its types: the search texts group their words under them.
    members: [...actions, ...types],
  };
}

/** `HandlerWrite`'s definition serving `actions`, per variant; hinted where every action served is a read. */
export function handlerWriteDefinitionOf(actions: readonly WriteAction[]) {
  const onprem = handlerWriteDefinitionFor('onprem', actions);
  const cloud = handlerWriteDefinitionFor('cloud', actions);
  const hinted = hintOfActions(HANDLER_WRITE, [actions]) === true;
  return {
    description: onprem.description,
    inputSchema: onprem.inputSchema,
    members: onprem.members,
    variants: { onprem, cloud },
    ...(hinted ? { readOnlyHint: true as const } : {}),
  };
}

/** `HandlerWrite`'s definition on `scope`, per variant. */
export function handlerWriteDefinition(scope: WriteScope) {
  return handlerWriteDefinitionOf(writeActionsOf(scope));
}

/** One item of `objects`, as the schema gives it. */
export type WriteObjectItem = {
  readonly object_name: string;
  readonly object_adt_type: string;
  readonly parent_name?: string | undefined;
};

/** One edit of `part: edits`, as the schema gives it. */
export type WriteEdit = z.output<ReturnType<typeof editField>>;

/**
 * The parsed arguments, as the handlers read them: the fields a handler
 * reads by name typed, every other field the route's own schema checks.
 * A type alias, not an interface, so it is a `ToolArgs`.
 */
export type HandlerWriteArgs = {
  readonly action: WriteAction;
  readonly object_type?: string | undefined;
  readonly object_name?: string | undefined;
  readonly parent_name?: string | undefined;
  readonly include?: ClassInclude | undefined;
  readonly program_include?: string | undefined;
  readonly part?: (typeof WRITE_PARTS)[number] | undefined;
  readonly lock_handle?: string | undefined;
  readonly transport_request?: string | undefined;
  readonly source_hash?: string | undefined;
  readonly edits?: readonly WriteEdit[] | undefined;
  readonly version?: 'active' | 'inactive' | undefined;
  readonly object_adt_type?: string | undefined;
  readonly preaudit?: boolean | undefined;
  readonly objects?: readonly WriteObjectItem[] | undefined;
  readonly response_format?: 'xml' | 'json' | 'plain' | undefined;
  readonly run_id?: string | undefined;
  readonly with_long_polling?: boolean | undefined;
  readonly package_name?: string | undefined;
  readonly description?: string | undefined;
  readonly super_package?: string | undefined;
  readonly superclass?: string | undefined;
  readonly behavior_definition?: string | undefined;
  readonly root_entity?: string | undefined;
  readonly implementation_type?: z.output<typeof C.implementation_type>;
  readonly service_definition_name?: string | undefined;
  readonly service_binding_version?: string | undefined;
  readonly master_language?: string | undefined;
  readonly package_type?: string | undefined;
  readonly software_component?: string | undefined;
  readonly transport_layer?: string | undefined;
  readonly record_changes?: boolean | undefined;
  readonly application_component?: string | undefined;
  readonly final?: boolean | undefined;
  readonly create_protected?: boolean | undefined;
  readonly application?: string | undefined;
  readonly abap_language_version?: z.output<typeof C.abap_language_version>;
  readonly service_name?: string | undefined;
  readonly service_version?: string | undefined;
  readonly binding_variant?: z.output<typeof C.binding_variant>;
  readonly desired_publication_state?: z.output<
    typeof U.desired_publication_state
  >;
  readonly msgtext?: string | undefined;
  readonly self_explanatory?: boolean | undefined;
  readonly source_code?: string | undefined;
  readonly ddl_code?: string | undefined;
  readonly ddl_source?: string | undefined;
  readonly implementation_code?: string | undefined;
  readonly test_class_source?: string | undefined;
  readonly data_provider?: string | undefined;
  readonly layout?: string | undefined;
  readonly data_class?: z.output<typeof U.data_class>;
  readonly size_category?: z.output<typeof U.size_category>;
  readonly buffering?: z.output<typeof U.buffering>;
  readonly storage_type?: z.output<typeof U.storage_type>;
  readonly sharing_type?: z.output<typeof U.sharing_type>;
  readonly load_unit?: z.output<typeof U.load_unit>;
  readonly translation?: z.output<typeof U.translation>;
  readonly logging_enabled?: z.output<typeof U.logging_enabled>;
  readonly is_writable_by_amdp?: boolean | undefined;
  readonly symbols?: z.output<typeof U.symbols>;
  readonly selections?: z.output<typeof U.selections>;
  readonly headings?: z.output<typeof U.headings>;
  readonly detail?: SharedValue<'detail'> | undefined;
  readonly [field: string]: unknown;
};

/** `HandlerWrite`'s tool definition serving `actions`: what the joined tool states. */
export function handlerWriteToolDefinitionFor(actions: readonly WriteAction[]) {
  return {
    name: HANDLER_WRITE,
    available_in: ['onprem', 'cloud'] as const,
    ...handlerWriteDefinitionOf(actions),
  } as const;
}

/** `HandlerWrite`'s definition as a half serves it. */
export function handlerWriteToolDefinition(scope: WriteScope) {
  return handlerWriteToolDefinitionFor(writeActionsOf(scope));
}

/** The `include` values (SC4). */
export type ClassInclude = SharedValue<'include'>;

/** Of `values`, the actions, in the enum's order. */
export const keptWriteActions = (values: readonly string[]) =>
  WRITE_ACTIONS.filter((action) => values.includes(action));
