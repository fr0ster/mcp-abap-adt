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
import { return_error } from '../utils.js';
import {
  descriptionOf,
  isPrintableResourceText,
  offeredResourceKinds,
  RESOURCE_DESCRIPTION_WORDS,
  type ResourceInput,
  type ResourceKind,
  type ResourceScopeInfo,
} from './index.js';
import type { ListedResource, WrittenResource } from './port.js';
import { isSelection, selectPart } from './selection.js';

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

export function resourcePort(context: HandlerContext) {
  if (context.resources === undefined) {
    throw new ServerRefusal('resource_store_unavailable');
  }
  return context.resources;
}

/**
 * A resource's reference as ReadResource answers it: its scope says whose
 * it is; its description as the store kept it.
 */
export function referenceOf(reference: ListedResource) {
  const { uri, kind, scope, mime_type, bytes } = reference;
  return { uri, ...descriptionOf(reference), kind, scope, mime_type, bytes };
}

/** What a write says where the scripts it checked a name against could not all be read. */
export const NAME_UNCHECKED_WORDS =
  "Some of the user's own scripts could not be read: its name was not checked against theirs.";

/**
 * A write's acknowledgement: the URI, the kind, the scope and the text's
 * size. It carries no description, so its size does not grow with one and
 * a committed write always returns its URI within one transport frame; the
 * description is read back from the listing or a read. A `note` says where
 * the name of a script could not be checked against every other.
 */
export function acknowledgementOf(written: WrittenResource) {
  const { uri, kind, scope, bytes, nameUnchecked } = written;
  return {
    uri,
    kind,
    scope,
    bytes,
    ...(nameUnchecked === true ? { note: NAME_UNCHECKED_WORDS } : {}),
  };
}

/** One entry of ListResources: the reference without its MIME type. */
export function listingEntryOf(reference: ListedResource) {
  const { uri, kind, scope, bytes } = reference;
  return { uri, ...descriptionOf(reference), kind, scope, bytes };
}

/** A JSON scalar `where.equals` compares a field with. */
const SCALAR = z.union([z.string(), z.number(), z.boolean(), z.null()]);

/**
 * ReadResource's selection: the outline, or one part of the resource —
 * nothing of it given, the whole text, as before (`selection.ts`).
 */
export const SELECTION_FIELDS = {
  outline: z
    .boolean()
    .optional()
    .describe(
      'true: the outline of the resource (its parts and their sizes) instead of its text; given alone.',
    ),
  path: z
    .array(z.string())
    .min(1)
    .optional()
    .describe(
      "Of a JSON resource, the member to answer: keys, and a list item's place from 0, in order.",
    ),
  where: z
    .object({
      field: z.string().min(1).describe("The items' field to compare."),
      equals: z
        .array(SCALAR)
        .min(1)
        .optional()
        .describe('Keeps the items whose field equals one of these.'),
      contains: z
        .string()
        .min(1)
        .optional()
        .describe(
          'Keeps the items whose field is text holding this, case ignored.',
        ),
    })
    .refine(
      (where) =>
        (where.equals === undefined) !== (where.contains === undefined),
      { message: 'where takes exactly one of equals and contains' },
    )
    .optional()
    .describe(
      'Of the list at path (or the root), keeps the items whose field matches.',
    ),
  from: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      'The first item (of a list, after where) or line (of a text) to answer, from 1.',
    ),
  to: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('The last item or line to answer, included.'),
};

/** The words of a selection the resource cannot answer. */
export function selectionRefusalWords(why: string): string {
  return `The part asked for cannot be read: ${why}.`;
}

/** What a script's typed header does to the `description` argument, WriteResource's words. */
const SCRIPT_NOTE_RESOURCE =
  " For a kind script whose text has a typed header (@script) it is ignored: the header's interface line is the description.";

/** The same, WriteScript's words. */
const SCRIPT_NOTE_SCRIPT =
  " Ignored when the script has a typed header (@script): the header's interface line is the description; without a header, this is it.";

/** The `description` argument of WriteResource and WriteScript: printable text on one line. */
export function descriptionField(scriptNote = '') {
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
export const KIND_WORDS: Readonly<Record<ResourceKind, string>> = Object.freeze(
  {
    transfer: 'data handed between calls',
    script: 'JavaScript, run by its uri as script_uri',
    checkpoint: 'saved results',
    guide: 'a SKILL.md document',
    profile: 'a tool profile in YAML',
    prompt: 'an MCP prompt in Markdown',
  },
);

/** Where a text is kept, where the store names no scope. */
export const STORE_DECIDES = "Where it is kept is the server's store's.";

/** What a write answers and what becomes of a changed text: no tool updates one. */
export const NEW_COPY =
  'The answer gives its URI. A change is written as a new copy with a URI of its own.';

/** WriteResource's `kind`: the kinds the store offers, `transfer` by default where it is one of them. */
function kindField(
  kinds: readonly ResourceKind[],
  scopes: readonly ResourceScopeInfo[],
) {
  const offered = z.enum(kinds, {
    error: ({ input }) =>
      input === undefined
        ? resourceKindMissingWords(kinds)
        : resourceKindNotKeptWords(kinds),
  });
  const words = `${kinds
    .map((kind) => `${kind}: ${KIND_WORDS[kind]}`)
    .join('; ')}.${scopes.length === 0 ? ` ${STORE_DECIDES}` : ''}`;
  return kinds.includes('transfer')
    ? offered.default('transfer').describe(words)
    : offered.describe(words);
}

/**
 * The `scope` argument of a writing tool: the names of `scopes`, with what
 * the argument is and the store's words for each; no argument where there
 * are fewer than `from`.
 */
function scopeField(scopes: readonly ResourceScopeInfo[], from: number) {
  const [first, ...rest] = scopes;
  if (first === undefined || scopes.length < from) return undefined;
  const offered = scopes
    .map((scope) => `${scope.name}: ${scope.description}`)
    .join('; ');
  return z
    .enum([first.name, ...rest.map((scope) => scope.name)])
    .optional()
    .describe(
      `Where the resource is kept; absent, the server chooses. ${offered}`,
    );
}

/** Where a script is kept, for a tool without `scope`: the one scope in the store's words. */
function keptWords(scopes: readonly ResourceScopeInfo[]): string {
  const [only] = scopes;
  return only === undefined ? STORE_DECIDES : `It is ${only.description}.`;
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
 * passes it to the store as given; none offered: no `scope` argument.
 * WriteScript takes it alike where more than one of them takes a script, and
 * says in its `script` where a script is kept where it does not. Its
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
          purpose: purpose(
            "Reads a resource's text and metadata, whole or a part of it.",
          ),
        }),
        inputSchema: z.object({
          uri: z
            .string()
            .min(1)
            .describe(
              "The URI WriteResource or ListResources gave, or another URI the server's store reads.",
            ),
          ...SELECTION_FIELDS,
        }),
      },
      async (context, { uri, ...selection }) => {
        const record = await resourcePort(context).read(uri);
        if (!isSelection(selection)) {
          return {
            content: [
              {
                type: 'json',
                json: { ...referenceOf(record), text: record.text },
              },
            ],
          };
        }
        const part = selectPart(record, selection);
        if ('refused' in part) {
          return return_error(new Error(selectionRefusalWords(part.refused)));
        }
        return {
          content: [
            { type: 'json', json: { ...referenceOf(record), ...part } },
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
      kind: kindField(kinds, this.scopes),
      text: z.string().describe(`The text to store. ${NEW_COPY}`),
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
      const reference = await resourcePort(context).write(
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
    const scope = scopeField(this.scopes, 1);
    const write =
      scope === undefined
        ? defineTool(
            { ...writeDefinition, inputSchema: z.object(writeFields) },
            written,
          )
        : defineTool(
            {
              ...writeDefinition,
              inputSchema: z.object({ ...writeFields, scope }),
            },
            written,
          );
    const scriptScopes = this.scopes.filter((each) =>
      each.kinds.includes('script'),
    );
    const scriptScope = scopeField(scriptScopes, 2);
    const scriptDefinition = {
      name: WRITE_SCRIPT,
      description: toolDescription({
        tag: 'read-only',
        purpose: purpose('Writes a QuickJS script for later runs by its uri.'),
      }),
    };
    const scriptFields = {
      script: z
        .string()
        .describe(
          `The program's body, run as an async function when its uri is passed as script_uri. ${NEW_COPY}${scriptScope === undefined ? ` ${keptWords(scriptScopes)}` : ''}`,
        ),
      ...descriptionField(SCRIPT_NOTE_SCRIPT),
    };
    const scriptWritten = (
      context: HandlerContext,
      {
        script,
        ...input
      }: Pick<ResourceInput, 'scope' | 'description'> & {
        readonly script: string;
      },
    ) => written(context, { kind: 'script', text: script, ...input });
    const writeScript =
      scriptScope === undefined
        ? defineTool(
            { ...scriptDefinition, inputSchema: z.object(scriptFields) },
            scriptWritten,
          )
        : defineTool(
            {
              ...scriptDefinition,
              inputSchema: z.object({ ...scriptFields, scope: scriptScope }),
            },
            scriptWritten,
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
        const resources = await resourcePort(context).list(query);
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
        const discarded = await resourcePort(context).discard(uri);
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
 * `entry`, marked as answering through its call's resource port, as the
 * resource tools of `ResourceHandlersGroup` are: compact's `HandlerResource`
 * (`answersThroughPort`).
 */
export function throughPort(entry: HandlerEntry): HandlerEntry {
  PORT_CALLS.add(entry.call);
  return entry;
}

/**
 * Whether `entry` is a resource tool of `ResourceHandlersGroup` — a call
 * that answers through the server's resource port —, and not a tool of
 * the same name a registry serves itself (spec §5: a native method is
 * served only where the server's own tool of that name is).
 */
export function answersThroughPort(entry: HandlerEntry): boolean {
  return PORT_CALLS.has(entry.call);
}
