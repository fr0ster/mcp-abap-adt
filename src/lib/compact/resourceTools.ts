/**
 * `HandlerResource`'s entry and group as a server serves them beside its
 * compact set: the four actions over the call's resource port
 * (`context.resources`), the one core's resource tools and the native
 * resources use. The contract and the definition are `resourceGroup.ts`.
 */
import { ServerRefusal } from '../auth/serverRefusal.js';
import { BaseHandlerGroup } from '../handlers/base/BaseHandlerGroup.js';
import {
  type HandlerContext,
  type HandlerEntry,
  invalidArgumentsWords,
  stateCreatingCalls,
  type ToolArgs,
} from '../handlers/interfaces.js';
import {
  acknowledgementOf,
  listingEntryOf,
  ResourceHandlersGroup,
  referenceOf,
  resourcePort,
  scriptDescription,
  selectionRefusalWords,
  throughPort,
} from '../resources/group.js';
import type { ResourceKind, ResourceScopeInfo } from '../resources/index.js';
import { isSelection, selectPart } from '../resources/selection.js';
import type { ToolResultLike } from '../toolResult.js';
import { return_error } from '../utils.js';
import {
  HANDLER_RESOURCE,
  handlerResourceDefinition,
  isGuideAddress,
  keptKinds,
  offeredResourceActions,
  type ResourceAction,
  type ResourceOffer,
} from './resourceGroup.js';

/** `HandlerResource`'s arguments: the outputs of its contract's fields, each given or absent. */
interface HandlerResourceArgs {
  readonly action: string;
  readonly uri?: string | undefined;
  readonly outline?: boolean | undefined;
  readonly path?: readonly string[] | undefined;
  readonly where?:
    | {
        readonly field: string;
        readonly equals?:
          | readonly (string | number | boolean | null)[]
          | undefined;
        readonly contains?: string | undefined;
      }
    | undefined;
  readonly from?: number | undefined;
  readonly to?: number | undefined;
  readonly kind?: ResourceKind | undefined;
  readonly text?: string | undefined;
  readonly mime_type?: string | undefined;
  readonly description?: string | undefined;
  readonly scope?: string | undefined;
  readonly query?: string | undefined;
}

/** A field the action requires, checked by the schema before the call. */
function given<T>(value: T | undefined, field: string): T {
  if (value === undefined) throw new Error(`${field} is required`);
  return value;
}

/** A guide page is `HandlerHelp`'s: here it is as no resource at all. */
function refuseGuide(uri: string): void {
  if (isGuideAddress(uri)) throw new ServerRefusal('resource_not_available');
}

/** `read`: the whole text, or the part its selection asks for. */
async function read(
  context: HandlerContext,
  { uri, outline, path, where, from, to }: HandlerResourceArgs,
): Promise<ToolResultLike> {
  const at = given(uri, 'uri');
  refuseGuide(at);
  const record = await resourcePort(context).read(at);
  const selection = {
    ...(outline === undefined ? {} : { outline }),
    ...(path === undefined ? {} : { path: [...path] }),
    ...(where === undefined
      ? {}
      : {
          where: {
            field: where.field,
            ...(where.equals === undefined
              ? {}
              : { equals: [...where.equals] }),
            ...(where.contains === undefined
              ? {}
              : { contains: where.contains }),
          },
        }),
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
  };
  if (!isSelection(selection)) {
    return {
      content: [
        { type: 'json', json: { ...referenceOf(record), text: record.text } },
      ],
    };
  }
  const part = selectPart(record, selection);
  if ('refused' in part) {
    return return_error(new Error(selectionRefusalWords(part.refused)));
  }
  return {
    content: [{ type: 'json', json: { ...referenceOf(record), ...part } }],
  };
}

/** `write`: kind `transfer` where none is given and the store keeps it. */
async function write(
  context: HandlerContext,
  offer: ResourceOffer,
  { kind, text, mime_type, description, scope }: HandlerResourceArgs,
): Promise<ToolResultLike> {
  const body = given(text, 'text');
  const kept: ResourceKind = kind ?? 'transfer';
  if (!keptKinds(offer).includes(kept)) {
    throw new Error(`kind is required for write`);
  }
  const described =
    kept === 'script' ? scriptDescription(body, description) : description;
  const reference = await resourcePort(context).write({
    kind: kept,
    text: body,
    ...(mime_type === undefined ? {} : { mime_type }),
    ...(described === undefined ? {} : { description: described }),
    ...(scope === undefined ? {} : { scope }),
  });
  return {
    content: [{ type: 'json', json: acknowledgementOf(reference) }],
  };
}

/** `list`: the caller's resources but the guide pages, `HandlerHelp`'s. */
async function list(
  context: HandlerContext,
  { query }: HandlerResourceArgs,
): Promise<ToolResultLike> {
  const resources = await resourcePort(context).list(query);
  return {
    content: [
      {
        type: 'json',
        json: {
          resources: resources
            .filter((each) => !isGuideAddress(each.uri))
            .map(listingEntryOf),
        },
      },
    ],
  };
}

/** `discard`: one resource by its URI; a guide page is none. */
async function discard(
  context: HandlerContext,
  { uri }: HandlerResourceArgs,
): Promise<ToolResultLike> {
  const at = given(uri, 'uri');
  refuseGuide(at);
  const discarded = await resourcePort(context).discard(at);
  return { content: [{ type: 'json', json: { discarded } }] };
}

/**
 * `HandlerResource`'s entry over `offer` with the actions it lets serve of
 * `only`; `undefined` where none is. The served schema checks the
 * arguments first. Connectionless, callable from a script
 * (`scriptResource`), answering through the port (`throughPort`); a write
 * is state of the long session (`createsState`).
 */
export function handlerResourceEntry(
  offer: ResourceOffer,
  only?: readonly ResourceAction[] | undefined,
): HandlerEntry | undefined {
  const actions = offeredResourceActions(offer, only);
  if (actions.length === 0) return undefined;
  const definition = handlerResourceDefinition(actions, offer);
  const call = async (
    context: HandlerContext,
    args: ToolArgs,
  ): Promise<ToolResultLike> => {
    const parsed = definition.inputSchema.safeParse(args);
    if (!parsed.success) {
      throw new Error(
        invalidArgumentsWords(HANDLER_RESOURCE, parsed.error.issues),
      );
    }
    const given: HandlerResourceArgs = parsed.data;
    switch (given.action) {
      case 'read':
        return read(context, given);
      case 'write':
        return write(context, offer, given);
      case 'list':
        return list(context, given);
      case 'discard':
        return discard(context, given);
    }
    throw new Error(`HandlerResource does not serve ${given.action}`);
  };
  return throughPort({
    toolDefinition: definition,
    call,
    createsState: stateCreatingCalls(definition, 'action', ['write']),
    connectionless: true,
    scriptResource: true,
  });
}

/**
 * Compact's resource tool beside its set: `HandlerResource` over the
 * store's offer (`scopes`), or over the resource providers alone
 * (`providers-only`: `read` and `list`).
 */
export class CompactResourceHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'ResourceHandlers';
  private readonly offer: ResourceOffer;

  constructor(
    context: HandlerContext,
    scopes: readonly ResourceScopeInfo[] = [],
    mode: 'all' | 'providers-only' = 'all',
  ) {
    super(context);
    this.offer = { scopes, providersOnly: mode === 'providers-only' };
  }

  getHandlers(): HandlerEntry[] {
    const entry = handlerResourceEntry(this.offer);
    return entry === undefined ? [] : [entry];
  }
}

/**
 * The resource tools a server of `family` serves beside its set: compact's
 * `HandlerResource`, core's four (and WriteScript).
 */
export function resourceHandlersGroupOf(
  family: 'core' | 'compact',
  context: HandlerContext,
  scopes: readonly ResourceScopeInfo[] = [],
  mode: 'all' | 'providers-only' = 'all',
): BaseHandlerGroup {
  return family === 'compact'
    ? new CompactResourceHandlersGroup(context, scopes, mode)
    : new ResourceHandlersGroup(context, scopes, mode);
}
