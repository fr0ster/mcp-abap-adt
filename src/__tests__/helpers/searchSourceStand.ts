/**
 * The batch stand-in of `SearchSource`: a fake connection answering from a
 * small repository model — the node structures of the package walk, the
 * sources, the function groups' children and the package masks — envelopes
 * part by part, direct requests one by one. Real handler, real clients, real
 * `AdtBatchConnection`; only the connection is a fake.
 */
import type {
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import type { HandlerContext } from '../../handlers/interfaces';
import { handleSearchSource } from '../../handlers/system/readonly/handleSearchSource';
import { createBatchAvailability } from '../../lib/batch/availability';
import {
  type EnvelopeCalls,
  envelopeConnection,
  envelopeResponse as envelopeOf,
  type InnerRequest,
  innerRequests,
  type PartAnswer,
  type SeenEnvelope,
  statusError,
} from './batchEnvelope';
import { withinTurns } from './withinTurns';

export interface Obj {
  type: string;
  name: string;
}

export interface NodeDoc {
  objects?: Obj[];
  types?: Array<{ type: string; nodeId: string }>;
}

/** The repository the stand answers from. */
export interface Repository {
  /** Node structures, keyed by `nodeKey`. */
  nodes: Record<string, NodeDoc>;
  /** Sources, keyed `PROGRAM <name>`, `CLASS <name>`, `INCLUDE <name>`, `FM <name>`. */
  sources: Record<string, string>;
  /** A function group's children: `[objecttype, objectname, objecturi?]`. */
  fugrChildren: Record<
    string,
    Array<[string, string] | [string, string, string]>
  >;
  /** The packages each quickSearch mask finds. */
  masks: Record<string, string[]>;
}

const xmlNode = (doc: NodeDoc): string => {
  const objects = (doc.objects ?? [])
    .map(
      (o) =>
        `<SEU_ADT_REPOSITORY_OBJ_NODE><OBJECT_TYPE>${o.type}</OBJECT_TYPE><OBJECT_NAME>${o.name}</OBJECT_NAME><TECH_NAME>${o.name}</TECH_NAME><OBJECT_URI>/sap/bc/adt/x/${o.name.toLowerCase()}</OBJECT_URI></SEU_ADT_REPOSITORY_OBJ_NODE>`,
    )
    .join('');
  const types = (doc.types ?? [])
    .map(
      (t) =>
        `<SEU_ADT_OBJECT_TYPE_INFO><OBJECT_TYPE>${t.type}</OBJECT_TYPE><NODE_ID>${t.nodeId}</NODE_ID></SEU_ADT_OBJECT_TYPE_INFO>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="utf-8"?><asx:abap version="1.0" xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA><TREE_CONTENT>${objects}</TREE_CONTENT><OBJECT_TYPES>${types}</OBJECT_TYPES></DATA></asx:values></asx:abap>`;
};

export const nodeKey = (name: string, nodeId?: string | null) => {
  const id = nodeId ?? '';
  return `NODE ${name}${id === '' || Number(id) === 0 ? '' : `#${Number(id)}`}`;
};

const structureXml = (repo: Repository, name: string) =>
  `<?xml version="1.0" encoding="utf-8"?><projectexplorer:objectstructure xmlns:projectexplorer="http://www.sap.com/adt/projectexplorer">${(
    repo.fugrChildren[name] ?? []
  )
    .map(
      ([type, child, uri]) =>
        `<projectexplorer:node objecttype="${type}" objectname="${child}"${uri === undefined ? '' : ` objecturi="${uri}"`}/>`,
    )
    .join('')}</projectexplorer:objectstructure>`;

const searchXml = (names: string[]) =>
  `<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">${names
    .map(
      (name) =>
        `<adtcore:objectReference adtcore:uri="/sap/bc/adt/packages/${name.toLowerCase()}" adtcore:type="DEVC/K" adtcore:name="${name}" adtcore:packageName="${name}"/>`,
    )
    .join('')}</adtcore:objectReferences>`;

const segmentAfter = (path: string, marker: string): string => {
  const at = path.indexOf(marker);
  if (at < 0) return '';
  const rest = path.slice(at + marker.length);
  const end = rest.indexOf('/');
  return decodeURIComponent(end < 0 ? rest : rest.slice(0, end)).toUpperCase();
};

/** A request's query parameters: its URL's, then `params`. */
function searchParamsOf(url: string, params?: unknown): URLSearchParams {
  const parsed = new URL(url, 'https://system.invalid');
  const query = new URLSearchParams(parsed.search);
  for (const [k, v] of Object.entries(
    (params ?? {}) as Record<string, unknown>,
  )) {
    query.set(k, String(v));
  }
  return query;
}

/**
 * Every request a fake received, in the order sent: a direct request as
 * itself, an envelope as its parts — a phase of one read is a single
 * request, so the two interleave.
 */
export function sentInOrder(fake: {
  calls: EnvelopeCalls;
}): Array<{ url: string; params?: unknown }> {
  return fake.calls.makeAdtRequest.flatMap((request) =>
    request.url.endsWith('/batch')
      ? innerRequests(request).map((p) => ({ url: p.url }))
      : [{ url: request.url, params: request.params }],
  );
}

/** Every quick search a fake received, as `[query, maxResults]`, in the order sent. */
export function searchesOf(fake: {
  calls: EnvelopeCalls;
}): Array<[string, number]> {
  const urls = sentInOrder(fake);
  return urls
    .filter(({ url }) =>
      new URL(url, 'https://system.invalid').pathname.endsWith(
        '/informationsystem/search',
      ),
    )
    .map(({ url, params }) => {
      const query = searchParamsOf(url, params);
      return [query.get('query') ?? '', Number(query.get('maxResults'))];
    });
}

/** The key of any request the scan makes. */
export function keyOf(url: string, params?: unknown): string {
  const query = searchParamsOf(url, params);
  const path = new URL(url, 'https://system.invalid').pathname;
  if (path.endsWith('/repository/nodestructure')) {
    return nodeKey(query.get('parent_name') ?? '', query.get('node_id'));
  }
  if (path.endsWith('/informationsystem/search')) {
    return `SEARCH ${query.get('query')}`;
  }
  if (path.endsWith('/repository/objectstructure')) {
    return `STRUCTURE ${(query.get('objectname') ?? '').toUpperCase()}`;
  }
  if (path.includes('/fmodules/')) {
    return `FM ${segmentAfter(path, '/fmodules/')}`;
  }
  if (path.includes('/functions/groups/') && path.includes('/includes/')) {
    return `FINCLUDE ${segmentAfter(path, '/functions/groups/')}/${segmentAfter(path, '/includes/')}`;
  }
  if (path.includes('/oo/classes/') && path.includes('/includes/')) {
    return `CLASSINCLUDE ${segmentAfter(path, '/oo/classes/')}/${segmentAfter(path, '/includes/')}`;
  }
  if (path.includes('/oo/interfaces/')) {
    return `INTERFACE ${segmentAfter(path, '/oo/interfaces/')}`;
  }
  if (path.includes('/ddic/ddl/sources/')) {
    return `DDL ${segmentAfter(path, '/ddic/ddl/sources/')}`;
  }
  if (path.includes('/bo/behaviordefinitions/')) {
    return `BDEF ${segmentAfter(path, '/bo/behaviordefinitions/')}`;
  }
  if (path.includes('/ddic/ddlx/sources/')) {
    return `DDLX ${segmentAfter(path, '/ddic/ddlx/sources/')}`;
  }
  if (path.includes('/ddic/srvd/sources/')) {
    return `SRVD ${segmentAfter(path, '/ddic/srvd/sources/')}`;
  }
  if (path.includes('/programs/includes/')) {
    return `INCLUDE ${segmentAfter(path, '/programs/includes/')}`;
  }
  if (path.includes('/programs/programs/')) {
    return `PROGRAM ${segmentAfter(path, '/programs/programs/')}`;
  }
  if (path.includes('/oo/classes/')) {
    return `CLASS ${segmentAfter(path, '/oo/classes/')}`;
  }
  return `OTHER ${path}`;
}

export interface Model {
  /** Requests answered with this status instead (a key of `keyOf`; a quick search's round also as `SEARCH <mask>@<maxResults>`). */
  refuse?: Record<string, number>;
  /** Requests answered with this status and body instead (a key of `keyOf`). */
  refuseWith?: Record<string, { status: number; body: string }>;
  /** Direct requests that throw this plain error, no answer (a key of `keyOf`). */
  throwOn?: Record<string, string>;
  /** The first request of a key answered with this status; later ones as usual. */
  refuseOnce?: Record<string, number>;
  /** Keys answered `200` with an empty body: what SAP answers for a package that does not exist (DO26, measured). */
  emptyBody?: string[];
}

/** The keys of `refuseOnce` already answered with their status, per model. */
const refusedOnce = new WeakMap<Model, Set<string>>();

function answerOf(
  repo: Repository,
  model: Model,
  url: string,
  params?: unknown,
): PartAnswer {
  const key = keyOf(url, params);
  // A quick search is also refused by its round: `SEARCH <mask>@<maxResults>`.
  const round = key.startsWith('SEARCH ')
    ? `${key}@${searchParamsOf(url, params).get('maxResults')}`
    : key;
  if (model.emptyBody?.includes(key) === true) {
    return { status: 200, statusText: 'OK', body: '' };
  }
  const once = model.refuseOnce?.[key];
  if (once !== undefined) {
    const used = refusedOnce.get(model) ?? new Set<string>();
    refusedOnce.set(model, used);
    if (!used.has(key)) {
      used.add(key);
      return { status: once, statusText: 'Refused', body: '' };
    }
  }
  const refused = model.refuse?.[round] ?? model.refuse?.[key];
  if (refused !== undefined) {
    return { status: refused, statusText: 'Refused', body: '' };
  }
  const refusedWith = model.refuseWith?.[key];
  if (refusedWith !== undefined) {
    return {
      status: refusedWith.status,
      statusText: 'Refused',
      headers: { 'content-type': 'application/xml' },
      body: refusedWith.body,
    };
  }
  const xml = { 'content-type': 'application/xml' };
  const text = { 'content-type': 'text/plain' };
  if (key.startsWith('SEARCH ')) {
    const mask = key.slice('SEARCH '.length);
    // The quick search answers the first `maxResults` packages by name, with
    // no "more" marker (measured).
    const limit = Number(searchParamsOf(url, params).get('maxResults'));
    const found = repo.masks[mask] ?? [];
    return {
      status: 200,
      statusText: 'OK',
      headers: xml,
      body: searchXml(
        Number.isInteger(limit) && limit > 0 ? found.slice(0, limit) : found,
      ),
    };
  }
  if (key.startsWith('STRUCTURE ')) {
    return {
      status: 200,
      statusText: 'OK',
      headers: xml,
      body: structureXml(repo, key.slice('STRUCTURE '.length)),
    };
  }
  const doc = repo.nodes[key];
  if (doc !== undefined) {
    return { status: 200, statusText: 'OK', headers: xml, body: xmlNode(doc) };
  }
  const source = repo.sources[key];
  if (source !== undefined) {
    return { status: 200, statusText: 'OK', headers: text, body: source };
  }
  return { status: 404, statusText: 'Not Found', body: '' };
}

export interface SystemOptions {
  /** Throws for the envelope to fail; one it returns from is answered part by part. */
  envelope?: (parts: InnerRequest[]) => void;
  direct?: () => never;
  afterEnvelope?: (count: number) => void;
}

/**
 * The system: envelopes answered part by part, direct requests one by one;
 * `envelope` / `direct` replace either answer; `afterEnvelope` runs once each
 * envelope is answered (the clock moves there).
 */
export function standOn(
  repo: Repository,
  model: Model = {},
  options: SystemOptions = {},
) {
  let count = 0;
  return envelopeConnection(
    (parts: InnerRequest[]) => {
      if (options.envelope !== undefined) options.envelope(parts);
      const answered = envelopeOf(
        parts.map((p) => answerOf(repo, model, p.url)),
      );
      count += 1;
      options.afterEnvelope?.(count);
      return answered;
    },
    async (request: IAbapRequestOptions): Promise<IAdtWireResponse> => {
      if (options.direct !== undefined) options.direct();
      const thrown = model.throwOn?.[keyOf(request.url, request.params)];
      if (thrown !== undefined) throw new Error(thrown);
      const a = answerOf(repo, model, request.url, request.params);
      if (a.status >= 400) {
        throw statusError(a.status, a.statusText ?? '', a.body ?? '');
      }
      return {
        status: a.status,
        statusText: a.statusText ?? 'OK',
        headers: a.headers ?? {},
        data: a.body ?? '',
      } as IAdtWireResponse;
    },
  );
}

export type Fake = ReturnType<typeof standOn>;

/** A context on the fake: batch served (default) or known to be absent. */
export function contextOn(
  fake: Fake,
  batch: 'served' | 'absent' = 'served',
  partsPerEnvelope?: number,
) {
  const port = createBatchAvailability();
  if (batch === 'absent') port.noteOuterStatus(404);
  const context: HandlerContext = {
    connection: fake.connection,
    logger: undefined,
    batchAvailability: port,
    ...(partsPerEnvelope !== undefined && { partsPerEnvelope }),
  };
  return context;
}

export const textOf = (result: unknown): string =>
  String(
    (result as { content?: Array<{ text?: string }> }).content?.[0]?.text ?? '',
  );
export const payloadOf = (result: unknown) => JSON.parse(textOf(result));
export const isError = (result: unknown) =>
  (result as { isError?: boolean }).isError === true;

export const partKeys = (envelope: SeenEnvelope) =>
  envelope.parts.map((p) => keyOf(p.url));

/** Every request the fake received, envelope parts and direct requests, by URL as sent. */
export const sentUrls = (fake: Fake): string[] => [
  ...fake.envelopes.flatMap((envelope) => envelope.parts.map((p) => p.url)),
  ...fake.directs.map((request) => {
    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(request.params ?? {})) {
      query.set(k, String(v));
    }
    const text = query.toString();
    return text === '' ? request.url : `${request.url}?${text}`;
  }),
];

/**
 * `SearchSource` through the handler on the fake, bounded by event-loop
 * turns, at `detail: 'full'` — the JSON answer these cases read (terse
 * answers, step 3) — unless a case states its own.
 */
/** `SearchSource`'s arguments as its schema types them, `detail` optional here. */
export type SearchArgs = Omit<
  Parameters<typeof handleSearchSource>[1],
  'detail'
> &
  Partial<Pick<Parameters<typeof handleSearchSource>[1], 'detail'>>;

export const searchOn = (
  fake: Fake,
  args: SearchArgs,
  absent = false,
  turns = 400,
  partsPerEnvelope?: number,
) =>
  withinTurns(
    handleSearchSource(
      contextOn(fake, absent ? 'absent' : 'served', partsPerEnvelope),
      {
        detail: 'full',
        ...args,
      },
    ),
    turns,
  );

/** A hit as one label: `object/include`, or `module@group` for a function module's hit (DO18). */
export const hitLabel = (h: {
  object_name: string;
  include?: string;
  function_group_name?: string;
}) =>
  h.include === undefined
    ? `${h.object_name}@${h.function_group_name}`
    : `${h.object_name}/${h.include}`;

export const hitNames = (result: unknown) =>
  payloadOf(result).results.map(hitLabel);
