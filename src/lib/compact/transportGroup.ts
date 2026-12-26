/**
 * `HandlerTransport` (compact regroup, spec §7, §12): every transport write,
 * one full tool's call per `action`, stated as the group's contract. Its
 * `object_type` and `objects` are the shared table's exception (SC1, SC9):
 * an entry's object-directory (TADIR) type, which may name a LIMU
 * sub-object with no compact type.
 *
 * The definition is built from the actions it serves
 * (`handlerTransportDefinition`): a field only a closed action takes is left
 * out, and a field an open action needs is refused at run time in SC12's
 * words.
 */
import * as z from 'zod';
import { pairsPurpose, toolDescription } from '../description/index';
import { createArguments, notArgumentsOf } from '../handlers/createArguments';
import { FACTS } from './actionFacts';
import { contractSchema, groupContract } from './contract';
import { FIELD_TEXTS } from './fieldTexts';
import { sharedEnum, sharedString } from './sharedFields';

export const HANDLER_TRANSPORT = 'HandlerTransport';

/** `HandlerTransport`'s actions, each one full tool's write. */
export const TRANSPORT_ACTIONS = [
  'create_request',
  'create_task',
  'add_object',
  'remove_object',
  'move_objects',
  'sort_and_compress',
] as const;

/** One of {@link TRANSPORT_ACTIONS}. */
export type TransportAction = (typeof TRANSPORT_ACTIONS)[number];

const TEXTS = FIELD_TEXTS.HandlerTransport;

/**
 * One entry of `objects`. Strict: a key it does not take is refused by
 * name.
 */
const TRANSPORT_ENTRY = createArguments('an entry of objects', {
  object_name: z.string().describe(TEXTS.entry.object_name),
  object_type: z.string().describe(TEXTS.entry.object_type),
  position: z.string().describe(TEXTS.entry.position),
  pgmid: z.string().default('R3TR').optional().describe(TEXTS.entry.pgmid),
});

/** `HandlerTransport`'s contract (spec §12): its actions, what each takes and requires, and its fields. */
export const TRANSPORT_CONTRACT = groupContract({
  tool: HANDLER_TRANSPORT,
  actions: TRANSPORT_ACTIONS,
  facts: {
    create_request: FACTS.write,
    create_task: FACTS.write,
    add_object: FACTS.write,
    remove_object: FACTS.write,
    move_objects: FACTS.write,
    sort_and_compress: FACTS.write,
  },
  batch: {
    create_request: false,
    create_task: false,
    add_object: true,
    remove_object: true,
    move_objects: true,
    sort_and_compress: true,
  },
  own: {
    description: { schema: z.string(), text: TEXTS.description },
    transport_type: {
      schema: z.enum(['workbench', 'customizing']),
      text: TEXTS.transport_type,
    },
    target_system: { schema: z.string(), text: TEXTS.target_system },
    owner: { schema: z.string(), text: TEXTS.owner },
    transport_number: { schema: z.string(), text: TEXTS.transport_number },
    target_user: { schema: z.string(), text: TEXTS.target_user },
    task_type: { schema: z.enum(['S', 'R', 'X']), text: TEXTS.task_type },
    object_type: { schema: z.string(), text: TEXTS.object_type },
    position: { schema: z.string(), text: TEXTS.position },
    pgmid: { schema: z.string(), text: TEXTS.pgmid },
    target_number: { schema: z.string(), text: TEXTS.target_number },
    objects: {
      schema: z.array(TRANSPORT_ENTRY).min(1),
      text: TEXTS.objects,
    },
  },
  shared: {
    object_name: sharedString('object_name'),
    detail: sharedEnum('detail'),
  },
  fields: {
    create_request: {
      takes: [
        'description',
        'transport_type',
        'target_system',
        'owner',
        'task_type',
        'detail',
      ],
      needs: ['description'],
    },
    create_task: {
      takes: ['transport_number', 'target_user', 'task_type', 'detail'],
      needs: ['transport_number', 'target_user'],
    },
    add_object: {
      takes: [
        'transport_number',
        'object_name',
        'object_type',
        'pgmid',
        'detail',
      ],
      needs: ['transport_number', 'object_name', 'object_type'],
    },
    remove_object: {
      takes: [
        'transport_number',
        'object_name',
        'object_type',
        'position',
        'pgmid',
        'detail',
      ],
      needs: ['transport_number', 'object_name', 'object_type', 'position'],
    },
    move_objects: {
      takes: ['transport_number', 'target_number', 'objects', 'detail'],
      needs: ['transport_number', 'target_number', 'objects'],
    },
    sort_and_compress: {
      takes: ['transport_number', 'detail'],
      needs: ['transport_number'],
    },
  },
  actionText: (open) =>
    `${TEXTS.action}: ${open.map((action) => TEXTS.action_words[action]).join(', ')}.`,
});

/**
 * `HandlerTransport`'s input schema with `actions`: built by the contract,
 * and closed — a name no action takes is refused by name, never dropped
 * (§12.3), as the tool refused it before the contract.
 */
function schemaFor(actions: readonly TransportAction[]) {
  return contractSchema(TRANSPORT_CONTRACT, actions).catchall(
    z
      .never({
        error: ({ path }) =>
          notArgumentsOf([String(path?.at(-1))], HANDLER_TRANSPORT),
      })
      .optional(),
  );
}

/** `HandlerTransport`'s schema with every action. */
export const compactTransportSchema = schemaFor(TRANSPORT_ACTIONS);

/** `HandlerTransport`'s description, schema and members with `actions`. */
export function handlerTransportDefinition(
  actions: readonly TransportAction[],
) {
  return {
    description: toolDescription({
      purpose: pairsPurpose(
        actions.map((action) => TEXTS.transport_pairs[action]),
      ),
    }),
    inputSchema: schemaFor(actions),
    members: actions,
  };
}

/** Whether `value` is one of {@link TRANSPORT_ACTIONS}. */
export function isTransportAction(value: string): value is TransportAction {
  return TRANSPORT_ACTIONS.some((action) => action === value);
}

/** One entry of `objects`, as the schema gives it. */
export type TransportEntry = z.output<typeof TRANSPORT_ENTRY>;

/** `HandlerTransport`'s arguments, each field given or absent. */
export interface HandlerTransportArgs {
  readonly action: TransportAction;
  readonly description?: string | undefined;
  readonly transport_type?: 'workbench' | 'customizing' | undefined;
  readonly target_system?: string | undefined;
  readonly owner?: string | undefined;
  readonly transport_number?: string | undefined;
  readonly target_user?: string | undefined;
  readonly task_type?: 'S' | 'R' | 'X' | undefined;
  readonly object_name?: string | undefined;
  readonly object_type?: string | undefined;
  readonly position?: string | undefined;
  readonly pgmid?: string | undefined;
  readonly target_number?: string | undefined;
  readonly objects?: TransportEntry[] | undefined;
  readonly detail?: 'terse' | 'medium' | 'full' | 'raw' | undefined;
}
