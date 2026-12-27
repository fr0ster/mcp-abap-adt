/**
 * `HandlerResource` (compact regroup, owner 2026-12-27 "Най 15"): every MCP
 * resource this caller reaches — large tool answers, data handed between
 * calls, scripts, checkpoints, own guides, profiles and prompts —, one tool
 * by `action`.
 *
 * - `read`: one resource by its `uri`, whole or a part of it (the outline,
 *   a JSON member, a range of items or lines);
 * - `write`: a new resource of text, its `kind` among those the store
 *   keeps; a script is written with kind `script` (WriteScript is gone);
 * - `list`: the resources the caller reaches, those whose URI or
 *   description holds every word of `query`;
 * - `discard`: one resource by its `uri`.
 *
 * The guide pages (`mcp-abap://guide/…`) are `HandlerHelp`'s alone
 * (`read_guide`): `read` serves none and `list` lists none, so a deny of
 * `HandlerHelp.read_guide` closes every route to them. The store's offer
 * (its scopes and the kinds they keep) is the definition's: `write`'s `kind`
 * and `scope` list what it offers, and `write` is served only where it keeps
 * a kind. Tagged `[read-only]` — it changes no SAP object — and hinted only
 * where it serves no write (`read`, `list`; §12.5).
 */
import * as z from 'zod';
import {
  resourceKindMissingWords,
  resourceKindNotKeptWords,
} from '../auth/serverRefusal.js';
import {
  pairsPurpose,
  resourceListingFrame,
  toolDescription,
} from '../description/index.js';
import {
  isPrintableResourceText,
  offeredResourceKinds,
  RESOURCE_DESCRIPTION_WORDS,
  type ResourceKind,
  type ResourceScopeInfo,
} from '../resources/index.js';
import { FACTS, hintOfActions } from './actionFacts.js';
import { contractSchema, groupContract } from './contract.js';
import { FIELD_TEXTS } from './fieldTexts.js';
import { sharedString } from './sharedFields.js';

export const HANDLER_RESOURCE = 'HandlerResource';

/** `HandlerResource`'s actions, in their order. */
export const RESOURCE_ACTIONS = ['read', 'write', 'list', 'discard'] as const;

/** One of {@link RESOURCE_ACTIONS}. */
export type ResourceAction = (typeof RESOURCE_ACTIONS)[number];

/** Whether `value` is one of {@link RESOURCE_ACTIONS}. */
export function isResourceAction(value: string): value is ResourceAction {
  return RESOURCE_ACTIONS.some((action) => action === value);
}

/** Every guide page's URI starts with it: `HandlerHelp`'s, never `HandlerResource`'s. */
export const GUIDE_URI_PREFIX = 'mcp-abap://guide/';

/** Whether `uri` is a guide page's address. */
export function isGuideAddress(uri: string): boolean {
  return uri.startsWith(GUIDE_URI_PREFIX);
}

const TEXTS = FIELD_TEXTS.HandlerResource;

/**
 * What the store offers `write`: its scopes, and the kinds they keep.
 * `providersOnly`: no store, the resource providers alone — `read` and
 * `list` are all it serves.
 */
export interface ResourceOffer {
  readonly scopes: readonly ResourceScopeInfo[];
  readonly providersOnly: boolean;
}

/** No store's offer: nothing to write. */
export const NO_RESOURCE_OFFER: ResourceOffer = {
  scopes: [],
  providersOnly: false,
};

/** The kinds `offer` keeps. */
export function keptKinds(offer: ResourceOffer): readonly ResourceKind[] {
  return offeredResourceKinds(offer.scopes);
}

/** What each kind is, in `kind`'s words. */
const KIND_WORDS: Readonly<Record<ResourceKind, string>> = Object.freeze({
  transfer: 'data handed between calls',
  script: 'JavaScript, run by its uri as script_uri',
  checkpoint: 'saved results',
  guide: 'a SKILL.md document',
  profile: 'a tool profile in YAML',
  prompt: 'an MCP prompt in Markdown',
});

/** `kind`: the kinds `kinds` lists, absent meaning `transfer` where it is one (applied by the call, never by the schema). */
function kindField(kinds: readonly ResourceKind[]) {
  const [first, ...rest] = kinds;
  const offered =
    first === undefined
      ? z.never()
      : z.enum([first, ...rest], {
          error: ({ input }) =>
            input === undefined
              ? resourceKindMissingWords(kinds)
              : resourceKindNotKeptWords(kinds),
        });
  const words = kinds.map((kind) => `${kind}: ${KIND_WORDS[kind]}`).join('; ');
  return {
    schema: offered,
    text: `${words}${kinds.includes('transfer') ? `; ${TEXTS.kind_default}` : '.'}`,
  };
}

/** `scope`: the names of `scopes`, with the store's words for each. */
function scopeField(scopes: readonly ResourceScopeInfo[]) {
  const [first, ...rest] = scopes;
  return {
    schema:
      first === undefined
        ? z.never()
        : z.enum([first.name, ...rest.map((scope) => scope.name)]),
    text: `${TEXTS.scope} ${scopes
      .map((scope) => `${scope.name}: ${scope.description}`)
      .join('; ')}`,
  };
}

/** A JSON scalar `where.equals` compares a field with. */
const SCALAR = z.union([z.string(), z.number(), z.boolean(), z.null()]);

/** `read`'s `where`: one of `equals` and `contains`, on one field. */
const WHERE = z
  .object({
    field: z.string().min(1).describe(TEXTS.where_field),
    equals: z.array(SCALAR).min(1).optional().describe(TEXTS.where_equals),
    contains: z.string().min(1).optional().describe(TEXTS.where_contains),
  })
  .refine(
    (where) => (where.equals === undefined) !== (where.contains === undefined),
    { message: 'where takes exactly one of equals and contains' },
  );

/**
 * `HandlerResource`'s contract (spec §12) over `offer`: its actions, what
 * each takes and requires, and its fields — `query` the shared one. `write`
 * needs `kind` where `transfer` is not kept (nothing to default to), and
 * takes `scope` only where the store offers one.
 */
export function resourceContractOf(offer: ResourceOffer) {
  const kinds = keptKinds(offer);
  const scoped = offer.scopes.length > 0;
  return groupContract({
    tool: HANDLER_RESOURCE,
    actions: RESOURCE_ACTIONS,
    facts: {
      read: FACTS.read,
      // Keeps what the store keeps for the caller: server state, a write.
      write: FACTS.write,
      list: FACTS.read,
      discard: FACTS.write,
    },
    batch: { read: false, write: false, list: false, discard: false },
    own: {
      uri: {
        schema: z.string().min(1),
        text: TEXTS.uri,
        facts: TEXTS.uri_facts,
      },
      outline: { schema: z.boolean(), text: TEXTS.outline },
      path: { schema: z.array(z.string()).min(1), text: TEXTS.path },
      where: { schema: WHERE, text: TEXTS.where },
      from: { schema: z.number().int().min(1), text: TEXTS.from },
      to: { schema: z.number().int().min(1), text: TEXTS.to },
      kind: kindField(kinds),
      text: { schema: z.string(), text: TEXTS.text },
      mime_type: {
        schema: z.string().min(1).max(127),
        text: TEXTS.mime_type,
      },
      description: {
        schema: z.string().refine(isPrintableResourceText, {
          message: RESOURCE_DESCRIPTION_WORDS,
        }),
        text: TEXTS.description,
      },
      scope: scopeField(offer.scopes),
    },
    shared: { query: sharedString('query') },
    fields: {
      read: {
        takes: ['uri', 'outline', 'path', 'where', 'from', 'to'],
        needs: ['uri'],
      },
      write: {
        takes: [
          'kind',
          'text',
          'mime_type',
          'description',
          ...(scoped ? (['scope'] as const) : []),
        ],
        needs: kinds.includes('transfer') ? ['text'] : ['kind', 'text'],
      },
      list: { takes: ['query'], needs: [] },
      discard: { takes: ['uri'], needs: ['uri'] },
    },
    actionText: (open) =>
      `${TEXTS.action}: ${open.map((action) => TEXTS.action_words[action]).join('; ')}.`,
  });
}

/** The actions `offer` lets `HandlerResource` serve, of `only`. */
export function offeredResourceActions(
  offer: ResourceOffer,
  only: readonly ResourceAction[] = RESOURCE_ACTIONS,
): readonly ResourceAction[] {
  const writes = !offer.providersOnly && keptKinds(offer).length > 0;
  return RESOURCE_ACTIONS.filter(
    (action) =>
      only.includes(action) &&
      (action === 'read' ||
        action === 'list' ||
        (action === 'write' ? writes : !offer.providersOnly)),
  );
}

/** The offer each definition was built over: a narrowing builds it again over the same one. */
const OFFERS = new WeakMap<z.ZodObject, ResourceOffer>();

/** The offer `inputSchema` (a `HandlerResource` definition's) was built over; none known: no store's. */
export function resourceOfferOf(inputSchema: z.ZodObject): ResourceOffer {
  return OFFERS.get(inputSchema) ?? NO_RESOURCE_OFFER;
}

/** `narrowed`, a narrowing of the definition whose schema is `original`, built over the same offer. */
export function carryResourceOffer(
  original: z.ZodObject,
  narrowed: z.ZodObject,
): void {
  const offer = OFFERS.get(original);
  if (offer !== undefined) OFFERS.set(narrowed, offer);
}

/**
 * `HandlerResource`'s definition with `actions` over `offer`: tagged
 * `[read-only]` (no SAP object changes), hinted where every action is a
 * read (§12.5).
 */
export function handlerResourceDefinition(
  actions: readonly ResourceAction[],
  offer: ResourceOffer,
) {
  const hinted = hintOfActions(HANDLER_RESOURCE, [actions]) === true;
  const inputSchema = contractSchema(resourceContractOf(offer), actions);
  OFFERS.set(inputSchema, offer);
  return {
    name: HANDLER_RESOURCE,
    description: toolDescription({
      tag: 'read-only' as const,
      purpose: pairsPurpose(actions.map((action) => TEXTS.pairs[action])),
      ...(actions.includes('list') ? { notes: [resourceListingFrame] } : {}),
    }),
    inputSchema,
    members: actions,
    ...(hinted ? { readOnlyHint: true as const } : {}),
  };
}

/** The core tool that does each of `read` and `list`, as the family-blind checks name it. */
const CORE_RESOURCE_TOOLS = {
  read: 'ReadResource',
  list: 'ListResources',
} as const;

/**
 * Whether a tool of `served` — core's (`ReadResource`, `ListResources`) or
 * compact's `HandlerResource` with that action — does `action` of the
 * resources; `actionsOf` gives a served tool's actions. The two families'
 * names differ, so one check serves both.
 */
export function servesResourceAction<T>(
  served: ReadonlyMap<string, T>,
  action: 'read' | 'list',
  actionsOf: (tool: T) => readonly string[],
): boolean {
  if (served.has(CORE_RESOURCE_TOOLS[action])) return true;
  const compact = served.get(HANDLER_RESOURCE);
  return compact !== undefined && actionsOf(compact).includes(action);
}
