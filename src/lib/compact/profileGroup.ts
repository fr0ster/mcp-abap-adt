/**
 * `HandlerProfile` (compact regroup, spec §7, §12): the ABAP profiler in one
 * tool — `list` and `view` read the traces, `schedule` prepares a trace and
 * `run` runs a class or a report, under a scheduled trace or plain. Each
 * action is one full tool's call, as the four tools before it were.
 *
 * The two reads are the read-only half's (`@mcp-abap-adt/compact-readonly-entries`),
 * the schedule and the run the run half's (`@mcp-abap-adt/compact-modify`):
 * each half states its actions with {@link handlerProfileDefinition}, and the
 * tool both halves share is joined from this one contract
 * (`CONTRACT_DEFINITIONS`, `group.ts`), never from the halves' schemas.
 *
 * What `run` takes differs by system kind — the cloud runs a class only — so
 * the contract is stated per kind ({@link profileContract}). `background` is
 * the shared field with two tails (SC8): `view` is a listed long read, `run`
 * a background run.
 */

import * as z from 'zod';
import { COMPACT_PROFILE, type ProjectionVariant } from '../adtProjections';
import {
  longRunning,
  pairsPurpose,
  toolDescription,
} from '../description/index';
import { withInCallSchema } from '../handlers/argumentRules';
import { listedValues } from '../handlers/listedValues';
import { FACTS, hintOfActions } from './actionFacts';
import { contractSchema, groupContract } from './contract';
import { FIELD_TEXTS } from './fieldTexts';
import {
  requiredForWords,
  sharedBackground,
  sharedCount,
  sharedEnum,
} from './sharedFields';

export const HANDLER_PROFILE = 'HandlerProfile';

/** The reads, the read-only half's. */
export const PROFILE_READS = ['list', 'view'] as const;

/** The schedule and the run, the run half's. */
export const PROFILE_RUNS = ['run', 'schedule'] as const;

/** `HandlerProfile`'s actions, in the enum's order. */
export const PROFILE_ACTIONS = [...PROFILE_READS, ...PROFILE_RUNS] as const;
export type ProfileAction = (typeof PROFILE_ACTIONS)[number];

/** Whether `value` is one of {@link PROFILE_ACTIONS}. */
export function isProfileAction(value: string): value is ProfileAction {
  return PROFILE_ACTIONS.some((action) => action === value);
}

/** One kind's fields, or every kind's (`both`: the union). */
export type ProfileKind = ProjectionVariant | 'both';

const TEXTS = FIELD_TEXTS.HandlerProfile;

/** A target `run` runs: a class or a program. */
export type ProfileTarget = (typeof COMPACT_PROFILE.onprem)[number];

/** The run targets on `kind`: the cloud runs a class only. */
export const targetsOn = (kind: ProfileKind): readonly ProfileTarget[] =>
  kind === 'cloud' ? COMPACT_PROFILE.cloud : COMPACT_PROFILE.onprem;

/** The schedule's profiling parameters, each SAP's own. */
const SCHEDULE_OWN = {
  description: { schema: z.string(), text: TEXTS.description },
  all_procedural_units: {
    schema: z.boolean(),
    text: TEXTS.all_procedural_units,
  },
  all_misc_abap_statements: {
    schema: z.boolean(),
    text: TEXTS.all_misc_abap_statements,
  },
  all_internal_table_events: {
    schema: z.boolean(),
    text: TEXTS.all_internal_table_events,
  },
  all_dynpro_events: { schema: z.boolean(), text: TEXTS.all_dynpro_events },
  aggregate: { schema: z.boolean(), text: TEXTS.aggregate },
  explicit_on_off: { schema: z.boolean(), text: TEXTS.explicit_on_off },
  with_rfc_tracing: { schema: z.boolean(), text: TEXTS.with_rfc_tracing },
  all_system_kernel_events: {
    schema: z.boolean(),
    text: TEXTS.all_system_kernel_events,
  },
  sql_trace: { schema: z.boolean(), text: TEXTS.sql_trace },
  all_db_events: { schema: z.boolean(), text: TEXTS.all_db_events },
  max_size_for_trace_file: {
    schema: z.number(),
    text: TEXTS.max_size_for_trace_file,
  },
  amdp_trace: { schema: z.boolean(), text: TEXTS.amdp_trace },
  max_time_for_tracing: {
    schema: z.number(),
    text: TEXTS.max_time_for_tracing,
  },
};

/** The fields `schedule` takes, none required. */
const SCHEDULE_TAKES = [
  'description',
  'all_procedural_units',
  'all_misc_abap_statements',
  'all_internal_table_events',
  'all_dynpro_events',
  'aggregate',
  'explicit_on_off',
  'with_rfc_tracing',
  'all_system_kernel_events',
  'sql_trace',
  'all_db_events',
  'max_size_for_trace_file',
  'amdp_trace',
  'max_time_for_tracing',
] as const;

/** The fields `view` takes but `background`. */
const VIEW_TAKES = [
  'trace_id_or_uri',
  'view',
  'mode',
  'top',
  'with_system_events',
  'id',
  'with_details',
  'auto_drill_down_threshold',
  'name',
  'limit',
  'offset',
] as const;

/** `HandlerProfile`'s `action` words with `open` served. */
/** The action words of `action`, its run's naming the `targets` it runs. */
const actionWordsOf = (
  action: ProfileAction,
  targets: readonly ProfileTarget[],
): string => {
  if (action !== 'run' || targets.length !== 1) {
    return TEXTS.action_words[action];
  }
  return targets.includes('CLASS')
    ? TEXTS.action_words.run_class
    : TEXTS.action_words.run_program;
};

/** The `action` field's text with `open`, its run running `targets`. */
const profileActionText =
  (targets: readonly ProfileTarget[]) => (open: readonly ProfileAction[]) =>
    `${TEXTS.action}: ${open.map((action) => actionWordsOf(action, targets)).join(', ')}.`;

/**
 * `HandlerProfile`'s contract (spec §12) on `kind`: `list` and `view` read,
 * `run` and `schedule` change no repository object but run and trace code
 * (writes in `ACTION_FACTS`, served under `ro`, SC14); every action in
 * HandlerBatch, as the four tools were. `detail`, `top`, `limit`, `offset`
 * and `background` are the shared fields; `background` is taken where the
 * call may outlive it (`view` a read, `run` a run).
 */
export function profileContract(
  kind: ProfileKind,
  targets: readonly ProfileTarget[] = targetsOn(kind),
) {
  const program = targets.includes('PROGRAM');
  return groupContract({
    tool: HANDLER_PROFILE,
    actions: PROFILE_ACTIONS,
    facts: {
      list: FACTS.read,
      view: FACTS.read,
      run: FACTS.write,
      schedule: FACTS.write,
    },
    batch: { list: true, view: true, run: true, schedule: true },
    own: {
      trace_id_or_uri: {
        schema: z.string().trim().min(1),
        text: TEXTS.trace_id_or_uri,
      },
      view: {
        schema: z.enum(['hitlist', 'statements', 'db_accesses']),
        text: TEXTS.view,
      },
      mode: { schema: z.enum(['raw', 'analyze']), text: TEXTS.mode },
      with_system_events: {
        schema: z.boolean(),
        text: TEXTS.with_system_events,
      },
      id: { schema: z.number(), text: TEXTS.id },
      with_details: { schema: z.boolean(), text: TEXTS.with_details },
      auto_drill_down_threshold: {
        schema: z.number(),
        text: TEXTS.auto_drill_down_threshold,
      },
      name: { schema: z.string(), text: TEXTS.name },
      target_type: {
        schema: listedValues(targets),
        text: TEXTS.target_type,
      },
      class_name: { schema: z.string(), text: TEXTS.class_name },
      program_name: { schema: z.string(), text: TEXTS.program_name },
      profiler_id: { schema: z.string(), text: TEXTS.profiler_id },
      ...SCHEDULE_OWN,
    },
    shared: {
      detail: sharedEnum('detail'),
      top: sharedCount('top'),
      limit: sharedCount('limit'),
      offset: sharedCount('offset'),
      background: sharedBackground({ read: ['view'], run: ['run'] }),
    },
    fields: {
      list: { takes: ['detail'], needs: [] },
      view: {
        takes: [...VIEW_TAKES, 'background'],
        needs: ['trace_id_or_uri', 'view'],
      },
      run: {
        takes: [
          'target_type',
          'class_name',
          ...(program ? (['program_name'] as const) : []),
          'profiler_id',
          'background',
        ],
        needs: ['target_type'],
      },
      schedule: { takes: SCHEDULE_TAKES, needs: [] },
    },
    actionText: profileActionText(targets),
  });
}

/** The contract of each kind, and of both (the union). */
export const PROFILE_CONTRACTS: {
  readonly [K in ProfileKind]: ReturnType<typeof profileContract>;
} = {
  onprem: profileContract('onprem'),
  cloud: profileContract('cloud'),
  both: profileContract('both'),
};

/** {@link profileContract} as a call without background runs sees it: the same, `background` the wrapper's. */
function profileInCallContract(
  kind: ProfileKind,
  targets: readonly ProfileTarget[],
) {
  const full = profileContract(kind, targets);
  const { background: _background, ...shared } = full.shared;
  const without = <F extends string>(fields: {
    readonly takes: readonly F[];
    readonly needs: readonly F[];
  }) => ({
    takes: fields.takes.filter(
      (field): field is Exclude<F, 'background'> => field !== 'background',
    ),
    needs: fields.needs.filter(
      (field): field is Exclude<F, 'background'> => field !== 'background',
    ),
  });
  return groupContract({
    ...full,
    shared,
    fields: {
      list: without(full.fields.list),
      view: without(full.fields.view),
      run: without(full.fields.run),
      schedule: without(full.fields.schedule),
    },
  });
}

/** The arguments `run`'s target rule reads. */
interface RunTarget {
  readonly action?: unknown;
  readonly target_type?: unknown;
  readonly class_name?: unknown;
  readonly program_name?: unknown;
}

/** The name field each run target takes. */
const TARGET_NAME = { CLASS: 'class_name', PROGRAM: 'program_name' } as const;

/**
 * `run`'s target rule beyond the contract: the target's name field is
 * required for that target, and the other target's is not its argument.
 */
function runTargetRule(args: RunTarget, ctx: z.RefinementCtx): void {
  if (args.action !== 'run') return;
  const target = args.target_type;
  if (target !== 'CLASS' && target !== 'PROGRAM') return;
  const own = TARGET_NAME[target];
  const other = target === 'CLASS' ? 'program_name' : 'class_name';
  if (args[own] === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: [own],
      message: requiredForWords(own, `run of a ${target}`),
    });
  }
  if (args[other] !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: [other],
      message: `${other} is not an argument of run of a ${target}`,
    });
  }
}

/** `HandlerProfile`'s schema on `kind` with `actions`: built by its contract, `background` listed, the in-call one recorded beside it. */
function profileSchemaFor(
  kind: ProjectionVariant,
  actions: readonly ProfileAction[],
  targets: readonly ProfileTarget[],
) {
  return withInCallSchema(
    contractSchema(profileContract(kind, targets), actions).superRefine(
      runTargetRule,
    ),
    contractSchema(profileInCallContract(kind, targets), actions).superRefine(
      runTargetRule,
    ),
  );
}

/** Each action's pairs on `kind`: `run` names the targets the kind runs. */
function pairsOf(
  targets: readonly ProfileTarget[],
  action: ProfileAction,
): readonly string[] {
  switch (action) {
    case 'list':
      return [TEXTS.pairs.list];
    case 'view':
      return [TEXTS.pairs.view_read, TEXTS.pairs.view_analyze];
    case 'run':
      return targets.map((target) =>
        target === 'CLASS' ? TEXTS.pairs.run_class : TEXTS.pairs.run_program,
      );
    case 'schedule':
      return [TEXTS.pairs.schedule];
  }
}

/**
 * `HandlerProfile`'s description, schema and members on `kind` with
 * `actions`, `run` running `targets` (the kind's, unless a deny list
 * narrowed them): tagged `[read-only]` where every action is a read, the
 * long read's words where `view` is open.
 */
export function handlerProfileDefinitionFor(
  kind: ProjectionVariant,
  actions: readonly ProfileAction[],
  targets: readonly ProfileTarget[] = targetsOn(kind),
) {
  const reads = hintOfActions(HANDLER_PROFILE, [actions]) === true;
  return {
    description: toolDescription({
      ...(reads ? { tag: 'read-only' as const } : {}),
      purpose: pairsPurpose(
        actions.flatMap((action) => pairsOf(targets, action)),
      ),
      ...(actions.includes('view') ? { notes: [longRunning] } : {}),
    }),
    inputSchema: profileSchemaFor(kind, actions, targets),
    // The run's targets beside the actions: the search texts name a target
    // only where the kind runs it (the cloud runs a class only).
    members: actions.includes('run') ? [...actions, ...targets] : actions,
  };
}

/** `HandlerProfile`'s definition with `actions`, per kind; hinted where every action is a read. */
export function handlerProfileDefinition(actions: readonly ProfileAction[]) {
  const kept = PROFILE_ACTIONS.filter((action) => actions.includes(action));
  const onprem = handlerProfileDefinitionFor('onprem', kept);
  const cloud = handlerProfileDefinitionFor('cloud', kept);
  const hinted = hintOfActions(HANDLER_PROFILE, [kept]) === true;
  return {
    description: onprem.description,
    inputSchema: onprem.inputSchema,
    variants: { onprem, cloud },
    members: kept,
    ...(hinted ? { readOnlyHint: true as const } : {}),
  };
}

/** `HandlerProfile`'s arguments, as the halves' handlers read them: each field given or absent. */
export interface HandlerProfileArgs {
  readonly action: string;
  readonly detail?: 'terse' | 'medium' | 'full' | 'raw' | undefined;
  readonly trace_id_or_uri?: string | undefined;
  readonly view?: 'hitlist' | 'statements' | 'db_accesses' | undefined;
  readonly mode?: 'raw' | 'analyze' | undefined;
  readonly top?: number | undefined;
  readonly with_system_events?: boolean | undefined;
  readonly id?: number | undefined;
  readonly with_details?: boolean | undefined;
  readonly auto_drill_down_threshold?: number | undefined;
  readonly name?: string | undefined;
  readonly limit?: number | undefined;
  readonly offset?: number | undefined;
  readonly target_type?: 'CLASS' | 'PROGRAM' | undefined;
  readonly class_name?: string | undefined;
  readonly program_name?: string | undefined;
  readonly profiler_id?: string | undefined;
  readonly description?: string | undefined;
  readonly all_procedural_units?: boolean | undefined;
  readonly all_misc_abap_statements?: boolean | undefined;
  readonly all_internal_table_events?: boolean | undefined;
  readonly all_dynpro_events?: boolean | undefined;
  readonly aggregate?: boolean | undefined;
  readonly explicit_on_off?: boolean | undefined;
  readonly with_rfc_tracing?: boolean | undefined;
  readonly all_system_kernel_events?: boolean | undefined;
  readonly sql_trace?: boolean | undefined;
  readonly all_db_events?: boolean | undefined;
  readonly max_size_for_trace_file?: number | undefined;
  readonly amdp_trace?: boolean | undefined;
  readonly max_time_for_tracing?: number | undefined;
}
