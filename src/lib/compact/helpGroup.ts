/**
 * `HandlerHelp` (compact regroup, spec §7): the guidance a server's
 * providers offer and the switch of the tool profile, one tool by `action`.
 *
 * - `find_tool`: the tools this server serves, found by what they do
 *   (`task`), what they work on (`object`) or words of the task (`query`);
 * - `find_guide` / `read_guide`: the guide pages, found by words of the task
 *   and read by their `uri`;
 * - `use_profile`: the switch of the model's tools to a named tool profile,
 *   served where the start has another profile to switch to (never under
 *   `full`). It is the server's own: the call goes to the switch it holds.
 *
 * Each guide action answers through the guide tool core serves for it
 * (`guideTools.ts`; the entry and the group: `helpTools.ts`), so both
 * families find and read the same pages. The definition is built from the actions it serves (`handlerHelpDefinition`):
 * a field only a closed action takes is left out. It is hinted read-only
 * only where `use_profile` is not served (§12.5): a switch changes what the
 * server serves next, and runs in its order (`ordered`).
 */
import * as z from 'zod';
import {
  ownNote,
  pairsPurpose,
  toolDescription,
} from '../description/index.js';
import { schemaFields } from '../schemaFields.js';
import { FACTS, hintOfActions } from './actionFacts.js';
import { contractSchema, groupContract } from './contract.js';
import { FIELD_TEXTS } from './fieldTexts.js';
import { sharedString } from './sharedFields.js';

export const HANDLER_HELP = 'HandlerHelp';

/** `HandlerHelp`'s actions, in the mapping's order (spec §7). */
export const HELP_ACTIONS = [
  'find_tool',
  'find_guide',
  'read_guide',
  'use_profile',
] as const;

/** One of {@link HELP_ACTIONS}. */
export type HelpAction = (typeof HELP_ACTIONS)[number];

/** Whether `value` is one of {@link HELP_ACTIONS}. */
export function isHelpAction(value: string): value is HelpAction {
  return HELP_ACTIONS.some((action) => action === value);
}

const TEXTS = FIELD_TEXTS.HandlerHelp;

/** What `find_tool` filters by: the values its `task` and `object` list (the cards' facets). */
export interface HelpFacets {
  readonly tasks: readonly string[];
  readonly objects: readonly string[];
}

/** A string of `values` where there is at least one; any string where none. */
function facetSchema(values: readonly string[]): z.ZodType {
  const [first, ...rest] = values;
  return first === undefined ? z.string() : z.enum([first, ...rest]);
}

/**
 * `HandlerHelp`'s contract (spec §12) with `facets` the values `task` and
 * `object` list (none: any string): its actions, what each takes and
 * requires, and its fields — `query` the shared one.
 */
export function helpContractOf(facets: HelpFacets | undefined) {
  return groupContract({
    tool: HANDLER_HELP,
    actions: HELP_ACTIONS,
    facts: {
      find_tool: FACTS.read,
      find_guide: FACTS.read,
      read_guide: FACTS.read,
      // Changes what the server serves next, one switch at a time.
      use_profile: FACTS.ordered,
    },
    batch: {
      find_tool: false,
      find_guide: false,
      read_guide: false,
      use_profile: false,
    },
    own: {
      task: { schema: facetSchema(facets?.tasks ?? []), text: TEXTS.task },
      object: {
        schema: facetSchema(facets?.objects ?? []),
        text: TEXTS.object,
      },
      uri: { schema: z.string(), text: TEXTS.uri, facts: TEXTS.uri_facts },
      name: { schema: z.string(), text: TEXTS.name },
    },
    shared: { query: sharedString('query') },
    fields: {
      find_tool: { takes: ['task', 'object', 'query'], needs: [] },
      find_guide: { takes: ['query'], needs: [] },
      read_guide: { takes: ['uri'], needs: ['uri'] },
      use_profile: { takes: ['name'], needs: ['name'] },
    },
    actionText: (open) =>
      `${TEXTS.action}: ${open.map((action) => TEXTS.action_words[action]).join('; ')}.`,
  });
}

/** `HandlerHelp`'s contract, `task` and `object` any string: what the contract test holds it to. */
export const HELP_CONTRACT = helpContractOf(undefined);

/** What the description says where `use_profile` is served: the profiles it takes, and how to choose (`useProfileNotes`). */
export interface UseProfileWords {
  readonly notes: readonly string[];
}

/**
 * `HandlerHelp`'s definition with `actions`, `facets` the values of
 * `find_tool`'s filters and `useProfile` the switch's notes where
 * `use_profile` is served. Tagged and hinted read-only only where every
 * action is a read (§12.5): never with `use_profile`.
 */
export function handlerHelpDefinition(
  actions: readonly HelpAction[],
  facets: HelpFacets | undefined,
  useProfile?: UseProfileWords | undefined,
) {
  const hinted = hintOfActions(HANDLER_HELP, [actions]) === true;
  const notes =
    useProfile !== undefined && actions.includes('use_profile')
      ? useProfile.notes
      : [];
  return {
    name: HANDLER_HELP,
    description: toolDescription({
      ...(hinted ? { tag: 'read-only' as const } : {}),
      purpose: pairsPurpose(actions.map((action) => TEXTS.pairs[action])),
      ...(notes.length === 0 ? {} : { notes: [ownNote(notes.join(' '))] }),
    }),
    inputSchema: contractSchema(helpContractOf(facets), actions),
    members: actions,
    ...(hinted ? { readOnlyHint: true as const } : {}),
  };
}

/** The values `find_tool`'s filters list in `entry`'s schema: what a narrowed definition keeps. */
export function helpFacetsOf(inputSchema: z.ZodObject): HelpFacets {
  const fields = schemaFields(inputSchema);
  return { tasks: fields.values('task'), objects: fields.values('object') };
}
