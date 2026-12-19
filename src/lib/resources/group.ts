import * as z from 'zod';
import type { HandlerContext } from '../../handlers/interfaces.js';
import {
  resourceKindMissingWords,
  resourceKindNotKeptWords,
  ServerRefusal,
} from '../auth/serverRefusal.js';
import {
  purpose,
  resourceListingFrame,
  toolDescription,
} from '../description/index.js';
import { BaseHandlerGroup } from '../handlers/base/BaseHandlerGroup.js';
import { defineTool, type HandlerEntry } from '../handlers/interfaces.js';
import {
  parseScriptHeader,
  scriptHeaderRefusalWords,
  scriptSignature,
} from '../scriptHeader/index.js';
import {
  descriptionOf,
  isPrintableResourceText,
  offeredResourceKinds,
  RESOURCE_DESCRIPTION_WORDS,
  type ResourceInput,
  type ResourceKind,
  type ResourceReference,
  type ResourceScopeInfo,
} from './index.js';
import type { ListedResource } from './port.js';

export const READ_RESOURCE = 'ReadResource';
export const WRITE_RESOURCE = 'WriteResource';
export const LIST_RESOURCES = 'ListResources';
export const DISCARD_RESOURCE = 'DiscardResource';
export const WRITE_SCRIPT = 'WriteScript';

/** ListResources' `query` in its schema. */
export const LIST_QUERY_WORDS =
  "Words to look for in each resource's URI and description; every word must occur, case does not matter.";

/**
 * Which resource tools a group serves: `all` beside a store; `providers-only`
 * where only resource providers are served (no store) — ListResources and
 * ReadResource alone.
 */
export type ResourceToolsMode = 'all' | 'providers-only';

function port(context: HandlerContext) {
  if (context.resources === undefined) {
    throw new ServerRefusal('resource_store_unavailable');
  }
  return context.resources;
}

/**
 * A resource's reference as ReadResource answers it: its scope says whose
 * it is; its description as the store kept it.
 */
function referenceOf(reference: ListedResource) {
  const { uri, kind, scope, mime_type, bytes } = reference;
  return { uri, ...descriptionOf(reference), kind, scope, mime_type, bytes };
}

/**
 * A write's acknowledgement: the URI, the kind, the scope and the text's
 * size. It carries no description, so its size does not grow with one and
 * a committed write always returns its URI within one transport frame; the
 * description is read back from the listing or a read.
 */
function acknowledgementOf(reference: ResourceReference) {
  const { uri, kind, scope, bytes } = reference;
  return { uri, kind, scope, bytes };
}

/** One entry of ListResources: the reference without its MIME type. */
function listingEntryOf(reference: ListedResource) {
  const { uri, kind, scope, bytes } = reference;
  return { uri, ...descriptionOf(reference), kind, scope, bytes };
}

/** What a script's typed header does to the `description` argument, WriteResource's words. */
const SCRIPT_NOTE_RESOURCE =
  " For a kind script whose text has a typed header (@script) it is ignored: the header's interface line is the description.";

/** The same, WriteScript's words. */
const SCRIPT_NOTE_SCRIPT =
  " Ignored when the script has a typed header (@script): the header's interface line is the description; without a header, this is it.";

/** The `description` argument of WriteResource and WriteScript: printable text on one line. */
function descriptionField(scriptNote = '') {
  return {
    description: z
      .string()
      .refine(isPrintableResourceText, { message: RESOURCE_DESCRIPTION_WORDS })
      .optional()
      .describe(
        `A short summary of what the resource holds, such as an object or a part of it, in one line; shown in the resource listing.${scriptNote}`,
      ),
  };
}

/**
 * The description a script is kept with: where its text carries a typed
 * header (`@script`), its interface on one line (`scriptSignature`) alone —
 * the header is the one source of the interface, a given description is
 * not kept —; else the given one. A header that cannot be read refuses the
 * write (`script_header_invalid`), nothing written.
 */
export function scriptDescription(
  text: string,
  description: string | undefined,
): string | undefined {
  const header = parseScriptHeader(text);
  if (header === undefined) return description;
  if ('problems' in header) {
    throw new ServerRefusal(
      'script_header_invalid',
      scriptHeaderRefusalWords(
        header.problems,
        undefined,
        'nothing was written',
      ),
    );
  }
  return scriptSignature(header);
}

/** What each kind is, in WriteResource's schema. */
const KIND_WORDS: Readonly<Record<ResourceKind, string>> = Object.freeze({
  transfer: 'data handed between calls',
  script: 'JavaScript, run by its uri as script_uri',
  checkpoint: 'saved results',
  guide: 'a SKILL.md document',
  profile: 'a tool profile in YAML',
  prompt: 'an MCP prompt in Markdown',
});

/** WriteResource's `kind`: the kinds the store offers, `transfer` by default where it is one of them. */
function kindField(kinds: readonly ResourceKind[]) {
  const offered = z.enum(kinds, {
    error: ({ input }) =>
      input === undefined
        ? resourceKindMissingWords(kinds)
        : resourceKindNotKeptWords(kinds),
  });
  const words = `${kinds
    .map((kind) => `${kind}: ${KIND_WORDS[kind]}`)
    .join('; ')}. Where it is kept is the server's store's.`;
  return kinds.includes('transfer')
    ? offered.default('transfer').describe(words)
    : offered.describe(words);
}

/**
 * WriteResource's `scope` description: what the argument is, then each
 * offered scope's name and the store's words for it.
 */
function scopeDescription(scopes: readonly ResourceScopeInfo[]): string {
  const offered = scopes
    .map((scope) => `${scope.name}: ${scope.description}`)
    .join('; ');
  return `Where the resource is kept; absent, the server chooses. ${offered}`;
}

/**
 * The four resource tools (spec §4), served under the same names in the
 * full and the compact sets. Each is `read-only` in the access policy — it
 * changes no SAP object —, `connectionless` (no SAP connection is opened,
 * no SAP user resolved) and callable from a script (`scriptResource`).
 * Each reaches the store through the call's key-bound port; what a call
 * reaches is the store's to decide. Outside a long session (Streamable HTTP
 * without a `state_handle`) the store is asked without a key, and a write
 * is refused: it needs a long session.
 *
 * WriteResource shows the scopes the server's store offers (`scopes`, as
 * `offeredResourceScopes` answers them) as an optional `scope` argument —
 * the enum of their names, each name's description in the schema — and
 * passes it to the store as given; none offered: no `scope` argument. Its
 * `kind` lists the kinds those scopes list (`offeredResourceKinds`): where
 * they list none, WriteResource is not served, and WriteScript is only where
 * `script` is one of them. The group routes nothing.
 *
 * WriteResource and WriteScript take an optional `description` (printable
 * text on one line) and pass it to the store as given; a write answers
 * `uri`, `kind`, `scope` and `bytes`, and a read and the listing carry the
 * description as the store kept it, never echoed from the input.
 * ListResources lists every resource the caller reaches with its
 * description — the store's, then the resource providers' (scope
 * `provider`) —, those whose URI or description holds every word of its
 * optional `query` (`matchesQuery`).
 *
 * In `providers-only` mode (resource providers and no store) the group
 * serves ReadResource and ListResources alone.
 */
export class ResourceHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'ResourceHandlers';
  private readonly scopes: readonly ResourceScopeInfo[];
  private readonly mode: ResourceToolsMode;

  constructor(
    context: HandlerContext,
    scopes: readonly ResourceScopeInfo[] = [],
    mode: ResourceToolsMode = 'all',
  ) {
    super(context);
    this.scopes = scopes;
    this.mode = mode;
  }

  getHandlers(): HandlerEntry[] {
    const read = defineTool(
      {
        name: READ_RESOURCE,
        description: toolDescription({
          tag: 'read-only',
          purpose: purpose("Reads a resource's text and metadata."),
        }),
        inputSchema: z.object({
          uri: z
            .string()
            .min(1)
            .describe(
              "The URI WriteResource or ListResources gave, or another URI the server's store reads.",
            ),
        }),
      },
      async (context, { uri }) => {
        const record = await port(context).read(uri);
        return {
          content: [
            {
              type: 'json',
              json: { ...referenceOf(record), text: record.text },
            },
          ],
        };
      },
    );
    const kinds = offeredResourceKinds(this.scopes);
    const writeDefinition = {
      name: WRITE_RESOURCE,
      description: toolDescription({
        tag: 'read-only',
        purpose: purpose(
          'Writes text to a resource for later retrieval by URI.',
        ),
      }),
    };
    const writeFields = {
      kind: kindField(kinds),
      text: z.string().describe('The text to store.'),
      mime_type: z
        .string()
        .min(1)
        .max(127)
        .optional()
        .describe('The MIME type of the text.'),
      ...descriptionField(SCRIPT_NOTE_RESOURCE),
    };
    const written = async (context: HandlerContext, input: ResourceInput) => {
      const described =
        input.kind === 'script'
          ? scriptDescription(input.text, input.description)
          : input.description;
      const reference = await port(context).write(
        described === input.description
          ? input
          : { ...input, description: described },
      );
      return {
        content: [
          { type: 'json' as const, json: acknowledgementOf(reference) },
        ],
      };
    };
    const [first, ...rest] = this.scopes;
    const write =
      first === undefined
        ? defineTool(
            { ...writeDefinition, inputSchema: z.object(writeFields) },
            written,
          )
        : defineTool(
            {
              ...writeDefinition,
              inputSchema: z.object({
                ...writeFields,
                scope: z
                  .enum([first.name, ...rest.map((scope) => scope.name)])
                  .optional()
                  .describe(scopeDescription(this.scopes)),
              }),
            },
            written,
          );
    const writeScript = defineTool(
      {
        name: WRITE_SCRIPT,
        description: toolDescription({
          tag: 'read-only',
          purpose: purpose(
            'Writes a QuickJS script for later runs by its uri.',
          ),
        }),
        inputSchema: z.object({
          script: z
            .string()
            .describe(
              "The program's body, run as an async function when its uri is passed as script_uri.",
            ),
          ...descriptionField(SCRIPT_NOTE_SCRIPT),
        }),
      },
      async (context, { script, description }) => {
        const reference = await port(context).write({
          kind: 'script',
          text: script,
          ...descriptionOf({
            description: scriptDescription(script, description),
          }),
        });
        return {
          content: [{ type: 'json', json: acknowledgementOf(reference) }],
        };
      },
    );
    const list = defineTool(
      {
        name: LIST_RESOURCES,
        description: toolDescription({
          tag: 'read-only',
          purpose: purpose(
            'Lists the resources this caller reaches, each with its description.',
          ),
          notes: [resourceListingFrame],
        }),
        inputSchema: z.object({
          query: z.string().optional().describe(LIST_QUERY_WORDS),
        }),
      },
      async (context, { query }) => {
        const resources = await port(context).list(query);
        return {
          content: [
            {
              type: 'json',
              json: { resources: resources.map(listingEntryOf) },
            },
          ],
        };
      },
    );
    const discard = defineTool(
      {
        name: DISCARD_RESOURCE,
        description: toolDescription({
          tag: 'read-only',
          purpose: purpose('Discards a resource this caller reaches.'),
        }),
        inputSchema: z.object({
          uri: z
            .string()
            .min(1)
            .describe('The URI WriteResource or ListResources gave.'),
        }),
      },
      async (context, { uri }) => {
        const discarded = await port(context).discard(uri);
        return { content: [{ type: 'json', json: { discarded } }] };
      },
    );
    const served: HandlerEntry[] =
      this.mode === 'providers-only'
        ? [read, list]
        : [
            read,
            ...(kinds.length === 0
              ? []
              : [{ ...write, createsState: true as const }]),
            ...(kinds.includes('script')
              ? [{ ...writeScript, createsState: true as const }]
              : []),
            list,
            discard,
          ];
    for (const entry of served) PORT_CALLS.add(entry.call);
    return served.map((entry) => ({
      ...entry,
      connectionless: true,
      scriptResource: true,
    }));
  }
}

/**
 * The calls of the resource tools `ResourceHandlersGroup` makes: each
 * answers through the port of its call's context (`context.resources`),
 * the one a server's native resources use.
 */
const PORT_CALLS = new WeakSet<HandlerEntry['call']>();

/**
 * Whether `entry` is a resource tool of `ResourceHandlersGroup` — a call
 * that answers through the server's resource port —, and not a tool of
 * the same name a registry serves itself (spec §5: a native method is
 * served only where the server's own tool of that name is).
 */
export function answersThroughPort(entry: HandlerEntry): boolean {
  return PORT_CALLS.has(entry.call);
}
