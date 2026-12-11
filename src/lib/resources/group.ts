import * as z from 'zod';
import type { HandlerContext } from '../../handlers/interfaces.js';
import { ServerRefusal } from '../auth/serverRefusal.js';
import {
  purpose,
  resourceListingFrame,
  toolDescription,
} from '../description/index.js';
import { BaseHandlerGroup } from '../handlers/base/BaseHandlerGroup.js';
import { defineTool, type HandlerEntry } from '../handlers/interfaces.js';
import {
  isPrintableResourceText,
  namesOf,
  RESOURCE_KINDS,
  RESOURCE_NAME_WORDS,
  type ResourceInput,
  type ResourceReference,
  type ResourceScopeInfo,
} from './index.js';

export const READ_RESOURCE = 'ReadResource';
export const WRITE_RESOURCE = 'WriteResource';
export const LIST_RESOURCES = 'ListResources';
export const DISCARD_RESOURCE = 'DiscardResource';
export const WRITE_SCRIPT = 'WriteScript';

function port(context: HandlerContext) {
  if (context.resources === undefined) {
    throw new ServerRefusal('resource_store_unavailable');
  }
  return context.resources;
}

/**
 * A resource's reference as ReadResource answers it: its scope says whose
 * it is; its name and description as the store kept them.
 */
function referenceOf(reference: ResourceReference) {
  const { uri, kind, scope, mime_type, bytes } = reference;
  return { uri, ...namesOf(reference), kind, scope, mime_type, bytes };
}

/**
 * A write's acknowledgement: the URI, the kind, the scope and the text's
 * size. It carries neither the name nor the description, so its size does
 * not grow with them and a committed write always returns its URI within
 * one transport frame; they are read back from the listing or a read.
 */
function acknowledgementOf(reference: ResourceReference) {
  const { uri, kind, scope, bytes } = reference;
  return { uri, kind, scope, bytes };
}

/** One entry of ListResources: the reference without its MIME type. */
function listingEntryOf(reference: ResourceReference) {
  const { uri, kind, scope, bytes } = reference;
  return { uri, ...namesOf(reference), kind, scope, bytes };
}

/** A `name` or `description` argument: printable text on one line. */
function printableText() {
  return z
    .string()
    .refine(isPrintableResourceText, { message: RESOURCE_NAME_WORDS });
}

/** The `name` and `description` arguments of WriteResource and WriteScript. */
function nameFields() {
  return {
    name: printableText()
      .optional()
      .describe(
        'What the resource holds, such as an object or a part of it; shown in the resource listing.',
      ),
    description: printableText()
      .optional()
      .describe(
        'A short summary of what is in the resource, in one line; shown in the resource listing.',
      ),
  };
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
 * passes it to the store as given; none offered: no `scope` argument. The
 * group routes nothing.
 *
 * WriteResource and WriteScript take an optional `name` and `description`
 * (printable text on one line) and pass them to the store as given; every
 * answer carries them as the store kept them, never echoed from the input.
 * ListResources takes no argument and lists every resource the caller
 * reaches with its name and description.
 */
export class ResourceHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'ResourceHandlers';
  private readonly scopes: readonly ResourceScopeInfo[];

  constructor(
    context: HandlerContext,
    scopes: readonly ResourceScopeInfo[] = [],
  ) {
    super(context);
    this.scopes = scopes;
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
      kind: z
        .enum(RESOURCE_KINDS)
        .default('transfer')
        .describe(
          "transfer: data handed between calls; script: JavaScript, run by its uri as script_uri; checkpoint: saved results. Where it is kept is the server's store's.",
        ),
      text: z.string().describe('The text to store.'),
      mime_type: z
        .string()
        .min(1)
        .max(127)
        .optional()
        .describe('The MIME type of the text.'),
      ...nameFields(),
    };
    const written = async (context: HandlerContext, input: ResourceInput) => {
      const reference = await port(context).write(input);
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
          ...nameFields(),
        }),
      },
      async (context, { script, name, description }) => {
        const reference = await port(context).write({
          kind: 'script',
          text: script,
          ...namesOf({ name, description }),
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
            'Lists the resources this caller reaches, each with its name and description.',
          ),
          notes: [resourceListingFrame],
        }),
        inputSchema: z.object({}),
      },
      async (context) => {
        const resources = await port(context).list();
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
    return [
      read,
      { ...write, createsState: true as const },
      { ...writeScript, createsState: true as const },
      list,
      discard,
    ].map((entry) => ({
      ...entry,
      connectionless: true,
      scriptResource: true,
    }));
  }
}
