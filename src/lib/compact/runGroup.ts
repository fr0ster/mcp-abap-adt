/**
 * `HandlerRun` (compact regroup, spec §7, §12, the run split of
 * 2026-12-27): every run in one tool — `run` runs a class or a report,
 * under a scheduled profiler trace or plain; `schedule` prepares that trace;
 * `unit_run` runs ABAP Unit tests; `atc_run` starts an ATC run. Each action
 * is one full tool's call, as the tools before it were. The traces a run
 * writes are read through HandlerRead (`RUNTIME_PROFILE`), the unit-test
 * and ATC runs' status and results through HandlerTest.
 *
 * A run changes no repository object, so the `ro` set serves the tool
 * (SC14); its runs are no reads (`ACTION_FACTS`), so it carries no
 * read-only hint. The run half (`@mcp-abap-adt/compact-modify`) serves it
 * whole.
 *
 * What `run` takes differs by system kind — the cloud runs a class only —
 * and an ATC item's `object_type` takes the kinds that system's ATC takes,
 * so the contract is stated per kind ({@link runContract}). `run` names its
 * object by `object_type` + `object_name` (SC1, SC2). `background` is the
 * shared field with its run tail (SC8), taken by `run`.
 */

import * as z from 'zod';
import { COMPACT_PROFILE, type ProjectionVariant } from '../adtProjections';
import { codedPairsPurpose, toolDescription } from '../description/index';
import { withInCallSchema } from '../handlers/argumentRules';
import { byVariant } from '../variantDefinition';
import { FACTS, hintOfActions } from './actionFacts';
import { compactUnitTestRunSchema } from './compactSchemas';
import { contractSchema, groupContract } from './contract';
import { FIELD_TEXTS } from './fieldTexts';
import { sharedBackground, sharedEnum, sharedString } from './sharedFields';
import { type AtcItemArg, atcItemsField } from './test/definitions';

export const HANDLER_RUN: 'HandlerRun' = 'HandlerRun';

/** `HandlerRun`'s actions, in the enum's order. */
export const RUN_ACTIONS = ['run', 'schedule', 'unit_run', 'atc_run'] as const;
export type RunAction = (typeof RUN_ACTIONS)[number];

/** Whether `value` is one of {@link RUN_ACTIONS}. */
export function isRunAction(value: string): value is RunAction {
  return RUN_ACTIONS.some((action) => action === value);
}

/** One kind's fields, or every kind's (`both`: the union). */
export type RunKind = ProjectionVariant | 'both';

const TEXTS = FIELD_TEXTS.HandlerRun;

/** A target `run` runs: a class or a program. */
export type RunTarget = (typeof COMPACT_PROFILE.onprem)[number];

/** The run targets on `kind`: the cloud runs a class only. */
export const runTargetsOn = (kind: RunKind): readonly RunTarget[] =>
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

const UNIT = compactUnitTestRunSchema.shape;

/** What each action takes and requires, `background` aside: the wrapper's in a background run. */
const FIELDS_IN_CALL = {
  run: {
    takes: ['object_type', 'object_name', 'profiler_id'],
    needs: ['object_type', 'object_name'],
  },
  schedule: { takes: SCHEDULE_TAKES, needs: [] },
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
  atc_run: {
    takes: ['atc_objects', 'check_variant', 'max_findings', 'wait'],
    needs: ['atc_objects'],
  },
} as const;

/** The action words of `action`, its run's naming the `targets` it runs. */
const actionWordsOf = (
  action: RunAction,
  targets: readonly RunTarget[],
): string => {
  if (action !== 'run' || targets.length !== 1) {
    return TEXTS.action_words[action];
  }
  return targets.includes('CLASS')
    ? TEXTS.action_words.run_class
    : TEXTS.action_words.run_program;
};

/**
 * `HandlerRun`'s contract (spec §12) on `kind`, `run` running `targets`:
 * every action changes no repository object but runs code or traces it
 * (served under `ro`, SC14). `run` names its object by the shared
 * `object_type` (its targets) and `object_name`; `background` is taken by
 * `run`, a run that may outlive the call (SC8).
 */
export function runContract(
  kind: RunKind,
  targets: readonly RunTarget[] = runTargetsOn(kind),
) {
  return groupContract({
    tool: HANDLER_RUN,
    actions: RUN_ACTIONS,
    facts: {
      run: FACTS.write,
      schedule: FACTS.write,
      unit_run: FACTS.write,
      // An ATC run changes no object but runs the checks: a run here, so the
      // tool carries no read-only hint (the run split, 2026-12-27).
      atc_run: FACTS.write,
    },
    batch: { run: true, schedule: true, unit_run: true, atc_run: false },
    own: {
      profiler_id: { schema: z.string(), text: TEXTS.profiler_id },
      ...SCHEDULE_OWN,
      tests: { schema: UNIT.tests.unwrap(), text: TEXTS.tests },
      target: { schema: UNIT.target.unwrap(), text: TEXTS.target },
      runner: { schema: z.enum(['async', 'sync']), text: TEXTS.runner },
      title: { schema: z.string(), text: TEXTS.title },
      context: { schema: z.string(), text: TEXTS.context },
      scope: { schema: UNIT.scope.unwrap(), text: TEXTS.scope },
      risk_level: { schema: UNIT.risk_level.unwrap(), text: TEXTS.risk_level },
      duration: { schema: UNIT.duration.unwrap(), text: TEXTS.duration },
      atc_objects: {
        schema: atcItemsField(kind),
        text: TEXTS.atc_objects,
      },
      check_variant: { schema: z.string(), text: TEXTS.check_variant },
      max_findings: {
        schema: z.number().int().min(1),
        text: TEXTS.max_findings,
      },
      wait: { schema: z.boolean(), text: TEXTS.wait },
    },
    shared: {
      object_type: sharedEnum('object_type', targets),
      object_name: sharedString('object_name'),
      background: sharedBackground({ run: ['run'] }),
    },
    fields: {
      ...FIELDS_IN_CALL,
      run: {
        ...FIELDS_IN_CALL.run,
        takes: [...FIELDS_IN_CALL.run.takes, 'background'],
      },
    },
    actionText: (open) =>
      `${TEXTS.action}: ${open.map((action) => actionWordsOf(action, targets)).join(', ')}.`,
  });
}

/** The contract of each kind, and of both (the union). */
export const RUN_CONTRACTS: {
  readonly [K in RunKind]: ReturnType<typeof runContract>;
} = {
  onprem: runContract('onprem'),
  cloud: runContract('cloud'),
  both: runContract('both'),
};

/** {@link runContract} as a call without background runs sees it: the same, `background` the wrapper's. */
function runInCallContract(kind: RunKind, targets: readonly RunTarget[]) {
  const full = runContract(kind, targets);
  const { background: _background, ...shared } = full.shared;
  return groupContract({ ...full, shared, fields: FIELDS_IN_CALL });
}

/** `HandlerRun`'s schema on `kind` with `actions`: built by its contract, `background` listed, the in-call one recorded beside it. */
function runSchemaFor(
  kind: ProjectionVariant,
  actions: readonly RunAction[],
  targets: readonly RunTarget[],
) {
  return withInCallSchema(
    contractSchema(runContract(kind, targets), actions),
    contractSchema(runInCallContract(kind, targets), actions),
  );
}

/** Each action's pairs on `kind`: `run` names the targets the kind runs. */
function pairsOf(
  targets: readonly RunTarget[],
  action: RunAction,
): readonly string[] {
  switch (action) {
    case 'run':
      return targets.map((target) =>
        target === 'CLASS' ? TEXTS.pairs.run_class : TEXTS.pairs.run_program,
      );
    case 'schedule':
    case 'unit_run':
    case 'atc_run':
      return [TEXTS.pairs[action]];
  }
}

/** The actions of `actions` in the enum's order. */
const ordered = (actions: readonly string[]): RunAction[] =>
  RUN_ACTIONS.filter((action) => actions.includes(action));

/**
 * `HandlerRun`'s description, schema and members on `kind` with `actions`,
 * `run` running `targets` (the kind's, unless a deny list narrowed them).
 */
export function handlerRunDefinitionFor(
  kind: ProjectionVariant,
  actions: readonly RunAction[],
  targets: readonly RunTarget[] = runTargetsOn(kind),
) {
  const open = ordered(actions);
  return {
    description: toolDescription({
      purpose: codedPairsPurpose(
        open.flatMap((action) => pairsOf(targets, action)),
      ),
    }),
    inputSchema: runSchemaFor(kind, open, targets),
    // The run's targets beside the actions: the search texts name a target
    // only where the kind runs it (the cloud runs a class only).
    members: open.includes('run') ? [...open, ...targets] : open,
  };
}

/** `HandlerRun`'s tool definition with `actions`, per kind; hinted where every action is a read. */
export function handlerRunToolDefinition(actions: readonly string[]) {
  const open = ordered(actions);
  const hinted = hintOfActions(HANDLER_RUN, [open]) === true;
  return {
    name: HANDLER_RUN,
    available_in: ['onprem', 'cloud'] as const,
    ...byVariant((variant) => handlerRunDefinitionFor(variant, open)),
    ...(hinted ? { readOnlyHint: true as const } : {}),
  };
}

/** The unit-test run's arguments, as `handleStartUnitTestRun` takes them. */
export type RunUnitArgs = z.output<typeof compactUnitTestRunSchema>;

/** `HandlerRun`'s arguments, as its handler reads them: each field given or absent. */
export interface HandlerRunArgs extends RunUnitArgs {
  readonly action: string;
  readonly object_type?: RunTarget | undefined;
  readonly object_name?: string | undefined;
  readonly profiler_id?: string | undefined;
  readonly background?: boolean | undefined;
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
  readonly atc_objects?: readonly AtcItemArg[] | undefined;
  readonly check_variant?: string | undefined;
  readonly max_findings?: number | undefined;
  readonly wait?: boolean | undefined;
}
