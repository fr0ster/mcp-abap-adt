import {
  classDocuments,
  functionGroupDocuments,
  includeDocuments,
  programDocuments,
} from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import type {
  AdtTypeCode,
  IAdtError,
  IAdtResponse,
} from '@mcp-abap-adt/interfaces-adt';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import * as z from 'zod';
import {
  type AdtHeadersContext,
  withAdtHeaders,
} from '../../../lib/adtHeaders/withAdtHeaders';
import type { AdtCodes, TableMainOf } from '../../../lib/adtProjections';
import {
  answerPayload,
  type FailureEntry,
  failedPayloadOf,
  failureEntry,
  isCredentialFailure,
  isCredentialPayload,
  type ListedAnswer,
  listedAnswer,
  type McpResult,
  messageOf,
  thrownEntry,
} from '../../../lib/answer';
import { failureAnswerFromPayload } from '../../../lib/auth/answerFailure';
import { failureOf } from '../../../lib/auth/failures';
import {
  type PhaseResult,
  runPhaseOutcome,
  withSequentialFallback,
} from '../../../lib/batch/phases';
import { createAdtClient } from '../../../lib/clients';
import {
  enhancementAnchors,
  enhancementHosts,
  purpose,
  toolDescription,
} from '../../../lib/description';
import {
  about,
  asJsonResult,
  asTextResult,
  byListing,
  type DetailLevel,
  declared,
  entries,
  type Head,
  headShape,
  type JsonSchemas,
  type LabelOf,
  type ListAnswerTable,
  type Listing,
  listAnswerAt,
  listingModes,
  marks,
  omitted,
  partsOf,
  type RowSchemas,
  rows,
  sections,
  type TextResult,
  values,
  type Written,
  wholeEntries,
  wholeMarks,
  wireAnswer,
  within,
  writeJson,
  writeJsonList,
  writeListing,
  writeWhole,
} from '../../../lib/detail';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type { ReadVersion } from '../../../lib/handlers/readVersion';
import {
  isAnswerList,
  isAnswerObject,
  type JsonValue,
} from '../../../lib/json';
import {
  ASSEMBLED_DETAIL_SHAPE,
  levelOf,
} from '../../../lib/strategies/detail';
import { includeContextUriOf } from '../../../lib/strategies/metadataFields';
import {
  childNodesOf,
  endsTheCall,
  nodeItemsOf,
} from '../../../lib/strategies/packageWalk';
import { attributeOf, walkStructure } from '../../../lib/strategies/reading';
import { ourUtils } from '../../../lib/strategies/resultSets';
import {
  carryingFailure,
  carryingPayload,
  methodFailureOf,
  payloadCarriedBy,
} from '../../../lib/strategies/step';
import { thrownAs } from '../../../lib/thrownValue';
import { logger, return_error } from '../../../lib/utils';
import { bodyTextOf } from '../../../lib/wireValue';
import {
  child,
  text,
  type Visit,
  type XmlNode,
  type XmlRead,
  entries as xmlEntries,
} from '../../../lib/xml/tree';
import { enhancementRootOf } from './enhancementDocument';

/**
 * Raised deliberately by the enhancement helpers. Distinguishes "I decided this
 * input is unusable" from "something unexpected failed", which the helpers'
 * catch blocks need in order to avoid double-wrapping a message.
 */
class EnhancementInputError extends Error {}

/**
 * How a caller may name a host GetEnhancements reads by its type: the code,
 * its main type — the one its entry in the tables states (`main`) — and the
 * tool's own names, each upper-cased.
 */
type HostSpelling = {
  [C in AdtTypeCode]: {
    readonly code: C;
    readonly main?: TableMainOf<C>;
    readonly names: readonly string[];
  };
}[AdtTypeCode];

/** The hosts GetEnhancements takes a type for, as a caller may name each. */
const HOST_SPELLINGS = {
  class: { code: 'CLAS/OC', main: 'CLAS', names: ['CLASS'] },
  group: {
    code: 'FUGR/F',
    main: 'FUGR',
    names: ['FUNCTION_GROUP', 'FUNCTIONGROUP'],
  },
  program: { code: 'PROG/P', main: 'PROG', names: ['PROGRAM'] },
  include: { code: 'PROG/I', names: ['INCLUDE'] },
} as const satisfies Readonly<Record<string, HostSpelling>>;

/**
 * An object as the decision reads it: its name upper-cased, and the host
 * its type names (none: it is probed).
 */
function objectKeyOf(name: string, type: string | undefined): string {
  const kind = String(type ?? '')
    .trim()
    .toUpperCase();
  const host = Object.entries(HOST_SPELLINGS).find(([, spelling]) =>
    spelledAs(kind, spelling),
  )?.[0];
  return `${name.toUpperCase()}|${host ?? ''}`;
}

/** Whether `kind`, upper-cased, names `host`. */
function spelledAs(kind: string, host: HostSpelling): boolean {
  return kind === host.code || kind === host.main || host.names.includes(kind);
}

/** The tool's arguments, as its schema parses them. */
type GetEnhancementsArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** Where a source code plug-in sits and how: each member only when ADT gives it. */
export interface EnhancementAnchor {
  id?: string;
  /** The enhancement option's full name. */
  full_name?: string;
  mode?: string;
  replacing?: boolean;
  source_uri?: string;
  position_uri?: string;
}

/**
 * Interface for enhancement implementation data: one entry per plug-in, so
 * `anchors` holds that plug-in's one anchor; absent where the entry is of no
 * source code plug-in.
 */
export interface EnhancementImplementation {
  name: string;
  type: string;
  sourceCode?: string;
  description?: string;
  anchors?: EnhancementAnchor[];
}

/**
 * Interface for parsed enhancement response
 */
export interface EnhancementResponse {
  object_name: string;
  object_type: 'program' | 'include' | 'class' | 'function_group';
  context?: string | undefined;
  enhancements: EnhancementImplementation[];
  detailed?: boolean;
  total_enhancements?: number;
  /**
   * Probes that were refused rather than answering "not this kind of object".
   * Present only when there is something to say: an empty enhancement list and
   * a list nobody was allowed to read are different answers, and they used to
   * look the same.
   */
  unreadable?: FailureEntry[];
}

/** The first attribute of `node` whose name ends in `suffix` (`name` takes `enh:full_name` too). */
function endingIn(node: XmlRead, suffix: string): string | undefined {
  const found = xmlEntries(child(node, '@')).find(([key]) =>
    key.endsWith(suffix),
  );
  return found ? attributeOf(node, found[0]) : undefined;
}

const IMPLEMENTATION = 'enh:enhancementImplementations';
const PLUGIN = 'enh:sourceCodePlugin';

type Implementation = {
  name: string;
  type: string | undefined;
  node: XmlNode | undefined;
  plugin: boolean;
  /** Each source with the plug-in it sits in, when it sits in one. */
  sources: Array<{ source: XmlNode; plugin: XmlRead }>;
};

/** Every source code plug-in of an implementation: itself, or the ones it holds. */
function pluginsOf({
  node,
  plugin,
}: Pick<Implementation, 'node' | 'plugin'>): XmlRead[] {
  return plugin
    ? [node]
    : walkStructure(node)
        .filter((visit) => visit.name === PLUGIN)
        .map((visit) => visit.node);
}

/** The anchor of one source code plug-in. */
function anchorOf(node: XmlRead): EnhancementAnchor {
  const option = child(child(node, 'enh:option'), 'enh:sourceCodePluginOption');
  const id = attributeOf(node, 'enh:id')?.trim();
  const fullName =
    attributeOf(node, 'enh:full_name') ?? attributeOf(option, 'enh:full_name');
  const mode = attributeOf(node, 'enh:mode');
  const replacing = attributeOf(node, 'enh:replacing');
  const sourceUri = attributeOf(node, 'enh:uri');
  const positionUri = attributeOf(child(option, 'enh:position'), 'adtcore:uri');
  return {
    ...(id ? { id } : {}),
    ...(fullName ? { full_name: fullName } : {}),
    ...(mode ? { mode } : {}),
    ...(replacing === 'true' || replacing === 'false'
      ? { replacing: replacing === 'true' }
      : {}),
    ...(sourceUri ? { source_uri: sourceUri } : {}),
    ...(positionUri ? { position_uri: positionUri } : {}),
  };
}

/** The `anchors` of an entry: its plug-in's, or none when ADT says nothing of it. */
function anchorsOf(
  plugin: XmlRead,
): Pick<EnhancementImplementation, 'anchors'> {
  const anchor = anchorOf(plugin);
  return Object.keys(anchor).length === 0 ? {} : { anchors: [anchor] };
}

function implementationName(node: XmlRead): string | undefined {
  return (
    attributeOf(node, 'adtcore:name') ??
    attributeOf(node, 'enh:name') ??
    endingIn(node, 'name')
  );
}

function implementationType(node: XmlRead): string | undefined {
  return (
    attributeOf(node, 'adtcore:type') ??
    attributeOf(node, 'enh:type') ??
    endingIn(node, 'type')
  );
}

/** Both projections identify implementations from the same elements. */
function implementationsOf(document: string): Implementation[] {
  const root = enhancementRootOf(document, 'enh:enhancements');
  if (root === undefined) {
    throw new EnhancementInputError('Expected an ADT enhancements document');
  }

  const implementations: Implementation[] = [];
  const owners = new Map<Visit, Implementation>();
  let sourceCount = 0;
  for (const visit of walkStructure({ 'enh:enhancements': root })) {
    const { name, node, path } = visit;
    if (name === IMPLEMENTATION || name === PLUGIN) {
      const ownerName = implementationName(node);
      if (
        ownerName &&
        (name === IMPLEMENTATION || !path.some((parent) => owners.has(parent)))
      ) {
        const owner = {
          name: ownerName,
          type: implementationType(node),
          node,
          plugin: name === PLUGIN,
          sources: [],
        };
        owners.set(visit, owner);
        implementations.push(owner);
      }
    }
    if (name !== 'enh:source') continue;

    sourceCount++;
    const around = [...path].reverse();
    const ownerVisit = around.find((parent) => owners.has(parent));
    const owner = ownerVisit && owners.get(ownerVisit);
    const parent = around[0]?.node;
    const plugin = around.find(({ name }) => name === PLUGIN)?.node;
    if (owner !== undefined) {
      owner.type ??= implementationType(parent);
      owner.sources.push({ source: node, plugin });
      continue;
    }

    // Some documents have source outside a named implementation or plug-in.
    const named = around.find(
      (ancestor) =>
        ancestor.name.toLowerCase().includes('enhancement') &&
        implementationName(ancestor.node) !== undefined,
    )?.node;
    implementations.push({
      name:
        implementationName(parent) ??
        implementationName(named) ??
        `enhancement_${sourceCount}`,
      type: implementationType(parent),
      node: parent,
      plugin: around[0]?.name === PLUGIN,
      sources: [{ source: node, plugin }],
    });
  }
  return implementations;
}

/**
 * Read each source with the name and type of its implementation and the
 * anchor of its plug-in; a plug-in with no source is an entry too, and so is
 * an implementation with neither.
 */
export function parseEnhancementsFromXml(
  xmlData: string,
): EnhancementImplementation[] {
  return implementationsOf(xmlData).flatMap((found) => {
    const implementation = {
      name: found.name,
      type: found.type ?? 'enhancement',
    };
    const sourced = new Set(found.sources.map(({ plugin }) => plugin));
    const read = [
      ...found.sources.map(({ source, plugin }) => {
        const base64 = text(source);
        return {
          ...implementation,
          ...(base64
            ? { sourceCode: Buffer.from(base64, 'base64').toString('utf-8') }
            : {}),
          ...anchorsOf(plugin),
        };
      }),
      ...pluginsOf(found)
        .filter((plugin) => !sourced.has(plugin))
        .map((plugin) => ({ ...implementation, ...anchorsOf(plugin) })),
    ];
    return read.length === 0 ? [implementation] : read;
  });
}

/**
 * Whose enhancements to read, and what kind of object it is.
 *
 * **The caller's `object_type` decides; guessing is the fallback.** This
 * used to ignore it and probe class → program → include. A function group's
 * main program `SAPL<fg>` is none of those addressable things — on premise
 * (2026-09-25) all three URIs answered 404 — so the tool failed outright.
 * Its enhancements are the group's, which answer 200. Each probe that remains
 * is its own metadata read through adt-clients (`getClass()`, `getProgram()`,
 * `getInclude()`) with `analyseException`, so a refusal arrives in the shape
 * every other failure has.
 *
 * The elements themselves are read by the host's own adt-clients member,
 * `readEnhancementElements` (`IAdtEnhancementHost`, and
 * `IAdtIncludeEnhancementHost` for an include, whose read names its main
 * program).
 */
async function determineObjectTypeAndPath(
  connection: IAbapConnection,
  objectName: string,
  manualProgramContext?: string,
  requestedType?: string,
): Promise<{
  type: 'program' | 'include' | 'class' | 'function_group';
  /** The host's enhancement elements, read with `analyseException`. */
  readElements: () => Promise<IAdtResponse<string, IAdtError>>;
  context?: string | undefined;
  /** Probes that were refused rather than answering "not this kind". */
  unreadable?: FailureEntry[];
}> {
  const name = objectName.toUpperCase();
  const kind = (requestedType ?? '').trim().toUpperCase();

  const client = createAdtClient(connection, logger);
  const analyse = { analyse: analyseException };
  const classPath = {
    type: 'class' as const,
    readElements: () =>
      client
        .getClass(classDocuments)
        .readEnhancementElements({ className: name }, analyse),
  };
  const programPath = {
    type: 'program' as const,
    readElements: () =>
      client
        .getProgram(programDocuments)
        .readEnhancementElements({ programName: name }, analyse),
  };
  const groupPath = (group: string) => ({
    type: 'function_group' as const,
    readElements: () =>
      client
        .getFunctionGroup(functionGroupDocuments)
        .readEnhancementElements({ functionGroupName: group }, analyse),
  });
  // `SAPL<fg>` is the group's main program: address the group.
  const saplGroup =
    name.startsWith('SAPL') && name.length > 4 ? name.slice(4) : undefined;

  /**
   * What could not be read, and why. A probe that finds nothing is how this
   * handler learns which kind of object it was given; a probe that is REFUSED is
   * something else entirely, and both used to come back as `undefined`.
   *
   * So a `404` — the object is not of that kind, or not there — keeps the probe
   * going and says nothing, and anything else is collected and travels in the
   * answer beside the enhancements that were found: the method's error as it
   * is, with the probe's step. `ExceptionResourceNoAccess` is the case that
   * mattered: an object this user may not read answered "no enhancements",
   * which is a different statement from "could not look".
   */
  const unreadable: FailureEntry[] = [];
  /** Carry the refusals out with whichever path was resolved. */
  const withReport = <T extends { type: string }>(path: T) =>
    unreadable.length > 0 ? { ...path, unreadable } : path;
  /** A metadata read: its document when found, `undefined` otherwise. */
  const probe = async (
    step: string,
    read: () => Promise<IAdtResponse<string, IAdtError>>,
  ): Promise<string | undefined> => {
    try {
      const answer = await read();
      if (answer.ok) return String(answer.getResult().value ?? '');
      const error = answer.getError();
      // The credentials are the same for every probe: the call ends, as it came.
      if (isCredentialPayload(failureEntry(error, step)))
        throw carryingFailure(new Error(error.message), error, step);
      if (error?.response?.status !== 404)
        unreadable.push(failureEntry(error, step));
      return undefined;
    } catch (error) {
      if (isCredentialPayload(thrownEntry(error, step))) throw error;
      unreadable.push(thrownEntry(error, step));
      return undefined;
    }
  };

  /**
   * The object's kind could not be resolved. When probes were refused, the
   * answer is those refusals as they are, each with its step — not words that
   * replace them; when every probe found nothing (404), the words.
   */
  const unresolved = (message: string): never => {
    const words = new EnhancementInputError(message);
    throw unreadable.length > 0
      ? carryingPayload(words, { failures: unreadable })
      : words;
  };

  const asInclude = async () => {
    const metadata = await probe('read include metadata', () =>
      client
        .getInclude(includeDocuments)
        .readMetadata(
          { includeName: name },
          { version: 'active', analyse: analyseException },
        ),
    );
    if (metadata === undefined) return undefined;
    let context: string | undefined;
    let mainProgram: string | undefined;
    if (manualProgramContext) {
      context = programContextUri(manualProgramContext);
      mainProgram = manualProgramContext;
    } else {
      context = includeContextUriOf(metadata);
      mainProgram = context ? mainProgramOf(context) : undefined;
    }
    if (!context || !mainProgram) {
      throw new EnhancementInputError(
        `Could not determine parent program context for include: ${objectName}. No contextRef found in metadata. Consider providing the 'program' parameter manually.`,
      );
    }
    // adt-clients takes the main program's name and builds its URI.
    const program = mainProgram;
    return {
      type: 'include' as const,
      readElements: () =>
        client
          .getInclude(includeDocuments)
          .readEnhancementElements(
            { includeName: name },
            { context: program, analyse: analyseException },
          ),
      context,
    };
  };

  // The type the caller named, taken at its word.
  if (spelledAs(kind, HOST_SPELLINGS.class)) {
    return withReport(classPath);
  }
  if (spelledAs(kind, HOST_SPELLINGS.group)) {
    return groupPath(saplGroup ?? name);
  }
  if (spelledAs(kind, HOST_SPELLINGS.program)) {
    return withReport(saplGroup ? groupPath(saplGroup) : programPath);
  }
  if (spelledAs(kind, HOST_SPELLINGS.include)) {
    const include = await asInclude();
    if (include) return withReport(include);
    return unresolved(`Include ${objectName} could not be read.`);
  }

  // No usable type: find out, one independent probe at a time.
  if (saplGroup) return withReport(groupPath(saplGroup));
  if (
    (await probe('read class metadata', () =>
      client
        .getClass(classDocuments)
        .readMetadata(
          { className: name },
          { version: 'active', analyse: analyseException },
        ),
    )) !== undefined
  ) {
    return withReport(classPath);
  }
  if (
    (await probe('read program metadata', () =>
      client
        .getProgram(programDocuments)
        .readMetadata(
          { programName: name },
          { version: 'active', analyse: analyseException },
        ),
    )) !== undefined
  ) {
    return withReport(programPath);
  }
  const include = await asInclude();
  if (include) return withReport(include);
  return unresolved(
    `Could not determine object type for: ${objectName}. Object is neither a valid class, program, include, nor a function group's main program.`,
  );
}

/** `text` up to the first of `stops`, or the whole of it when none is there. */
function beforeAny(text: string, stops: string): string {
  for (let end = 0; end < text.length; end++) {
    const character = text.charAt(end);
    if (stops.includes(character)) return text.slice(0, end);
  }
  return text;
}

/** Whether a node structure type is an includes folder: `PROG/I`, `FUGR/I`, any `…/I`. */
function isIncludesFolder(type: string): boolean {
  return type.endsWith('/I');
}

function programContextUri(program: string): string {
  return `/sap/bc/adt/programs/programs/${encodeURIComponent(program).toLowerCase()}`;
}

/**
 * The main program an include's `contextRef` URI names: a program's own name,
 * or `SAPL<group>` for a function group. `undefined` for any other URI.
 */
function mainProgramOf(uri: string): string | undefined {
  const last = (prefix: string) => {
    if (!uri.toLowerCase().startsWith(prefix)) return undefined;
    const segment = beforeAny(uri.slice(prefix.length), '/?#');
    return segment ? decodeURIComponent(segment).toUpperCase() : undefined;
  };
  const program = last('/sap/bc/adt/programs/programs/');
  if (program) return program;
  const group = last('/sap/bc/adt/functions/groups/');
  return group ? `SAPL${group}` : undefined;
}

/**
 * The includes a nested read reads: the first `maxIncludes` when the
 * consumer gave a count, else every one (no count of the server's, #391).
 */
export function includesWithin(
  includes: string[],
  maxIncludes: number | undefined,
): string[] {
  return maxIncludes === undefined ? includes : includes.slice(0, maxIncludes);
}

/**
 * Internal function to get includes list using SAP ADT API
 * @param objectName - Name of the object
 * @param objectType - Type of the object ('program' | 'include' | 'class')
 * @returns Array of include names
 */
async function getIncludesListInternal(
  context: HandlerContext,
  objectName: string,
  objectType: 'program' | 'include' | 'class' | 'function_group',
): Promise<string[]> {
  const { connection, logger } = context;
  // Classes don't have includes in the traditional sense
  if (objectType === 'class') {
    logger?.info(
      `Classes don't have includes. Returning empty list for class '${objectName}'`,
    );
    return [];
  }

  const { parentName, parentType } = includesParentOf(objectName, objectType);

  if (objectType === 'include') {
    logger?.warn(
      `Include processing: assuming parent program for include ${objectName}`,
    );
  }

  const parent = { kind: 'node' as const, parentType, parentName };
  const rootResponse = await sendNodeRead(context, connection, {
    ...parent,
    nodeId: '000000',
  });

  if (!rootResponse.ok) {
    // SAP's refusal is the method's error as it is, with the step — not an
    // empty list of includes.
    throw carryingFailure(
      new Error(rootResponse.getError().message),
      rootResponse.getError(),
      'read node structure',
    );
  }

  // Step 2: Find the includes (PROG/I) node id among the type folders.
  // The includes node is `PROG/I` or `FUGR/I` (SAPMV45A's is FUGR/I,
  // with PROG/I objects under it — on premise, 2026-09-25).
  const includesNode = childNodesOf(rootResponse.getResult().value).find(
    (info) => isIncludesFolder(info.type),
  );

  if (!includesNode) {
    logger?.info(`No includes node found for ${objectType} '${objectName}'`);
    return [];
  }

  const includesResponse = await sendNodeRead(context, connection, {
    ...parent,
    nodeId: includesNode.nodeId,
  });

  if (!includesResponse.ok) {
    throw carryingFailure(
      new Error(includesResponse.getError().message),
      includesResponse.getError(),
      'read includes node',
    );
  }

  // Step 4: Names of the objects under that node — de-duplicated, matching
  // the pre-migration parser's `[...new Set(...)]`.
  const includeNames = [
    ...new Set(
      nodeItemsOf(includesResponse.getResult().value).map((o) => o.name),
    ),
  ];

  logger?.info(
    `Found ${includeNames.length} includes for ${objectType} '${objectName}' using SAP ADT API`,
  );
  return includeNames;
}

/**
 * Gets enhancements for a single object (program or include)
 * @param objectName - Name of the object
 * @param manualProgramContext - Optional manual program context for includes
 * @returns Enhancement response for the single object
 */
async function getEnhancementsForSingleObject(
  connection: IAbapConnection,
  objectName: string,
  manualProgramContext?: string,
  requestedType?: string,
): Promise<EnhancementResponse> {
  logger?.info(
    `Getting enhancements for single object: ${objectName}`,
    manualProgramContext
      ? `with manual program context: ${manualProgramContext}`
      : '',
  );

  // Determine object type and get appropriate path and context
  const objectInfo = await determineObjectTypeAndPath(
    connection,
    objectName,
    manualProgramContext,
    requestedType,
  );

  if (objectInfo.type === 'include' && objectInfo.context) {
    logger?.info(`Using context for include: ${objectInfo.context}`);
  }

  const xml = await readEnhancementDocument(objectInfo, objectName);
  return {
    object_name: objectName,
    object_type: objectInfo.type,
    context: objectInfo.context,
    enhancements: parseEnhancementsFromXml(xml),
    ...(objectInfo.unreadable ? { unreadable: objectInfo.unreadable } : {}),
  };
}

async function readEnhancementDocument(
  objectInfo: Pick<
    Awaited<ReturnType<typeof determineObjectTypeAndPath>>,
    'readElements'
  >,
  objectName: string,
): Promise<string> {
  // Preserve the method's error and the step where SAP refused the read.
  const step = 'read enhancements';
  let answer: IAdtResponse<string, IAdtError>;
  try {
    answer = await objectInfo.readElements();
  } catch (thrown) {
    // A credential failure or an error already carrying its answer: as it is.
    if (
      failureOf(thrown) !== undefined ||
      methodFailureOf(thrown) !== undefined
    )
      throw thrown;
    const message = messageOf(thrown);
    throw new EnhancementInputError(
      `Failed to retrieve enhancements for ${objectName}: ${message}`,
    );
  }
  if (!answer.ok) {
    const error = answer.getError();
    throw carryingFailure(
      new EnhancementInputError(error.message),
      error,
      step,
    );
  }

  return String(answer.getResult().value ?? '');
}

function bindingsOf(document: string) {
  return implementationsOf(document).map((found) => {
    const { name, type, node } = found;
    const switchNode = child(node, 'enh:switch');
    const switchName = attributeOf(
      child(switchNode, 'enh:ref'),
      'adtcore:name',
    );
    const state = attributeOf(switchNode, 'enh:state');
    return {
      name,
      ...(type ? { type } : {}),
      ...(switchName || state
        ? {
            switch: {
              ...(switchName ? { name: switchName } : {}),
              ...(state ? { state } : {}),
            },
          }
        : {}),
      anchors: pluginsOf(found).map(anchorOf),
    };
  });
}

/** A compact projection of the same active elements read used by GetEnhancements. */
export async function handleGetEnhancementBindings(
  context: HandlerContext,
  args: {
    object_type: 'PROGRAM' | 'INCLUDE' | 'CLASS' | 'FUNCTION_GROUP';
    object_name: string;
    program?: string | undefined;
  },
): Promise<McpResult> {
  try {
    const object = await determineObjectTypeAndPath(
      context.connection,
      args.object_name,
      args.program,
      args.object_type,
    );
    const data = {
      object_name: args.object_name.toUpperCase(),
      object_type: object.type,
      ...(object.context === undefined ? {} : { context: object.context }),
      implementations: bindingsOf(
        await readEnhancementDocument(object, args.object_name),
      ),
    };
    return {
      isError: false,
      content: [{ type: 'text', text: JSON.stringify(data) }],
    };
  } catch (error) {
    return return_error(error);
  }
}

/**
 * A credential failure, however it travels: a chain failure or a `401` on the
 * throw itself, or carried as the method's error of a read.
 */
function credentialFailure(thrown: unknown): boolean {
  return (
    isCredentialFailure(thrown) ||
    isCredentialPayload(thrownEntry(thrown, 'read enhancements'))
  );
}

/** An include whose enhancements SAP refused: its name, the step, the failures as they are. */
interface IncludeUnread {
  include: string;
  step: 'read enhancements';
  failures: FailureEntry[];
}

/** The answer with `include_nested`: every object read, the main one first. */
export interface NestedEnhancements {
  main_object: { name: string; type: EnhancementResponse['object_type'] };
  include_nested: true;
  total_objects_analyzed: number;
  total_enhancements_found: number;
  objects: EnhancementResponse[];
  includes_unread?: IncludeUnread[];
}

/** An enhancement with its whole source: an answer is never cut. */
function minimalEnhancement(enh: EnhancementImplementation) {
  return {
    name: enh.name,
    type: enh.type,
    sourceCode: enh.sourceCode,
  };
}

/** An entry's anchors in its JSON, whole. */
const anchorLists: JsonSchemas<EnhancementImplementation> = {
  anchors: wholeEntries<EnhancementAnchor, 'anchors'>('anchors'),
};

/** An object's enhancements and refused probes, each entry short: written by the JSON writer. */
const objectLists: JsonSchemas<EnhancementResponse> = {
  enhancements: entries('enhancements', minimalEnhancement, {
    lists: anchorLists,
  }),
  unreadable: entries('unreadable', (entry: FailureEntry) => entry),
};

/**
 * A nested enhancement response at medium, written from its own lists:
 * every object read — one without enhancements too, with its zero count —
 * each enhancement short, each refused probe whole.
 */
export function filterMinimalNested(response: NestedEnhancements) {
  return writeJson(
    {
      main_object: response.main_object,
      include_nested: response.include_nested,
      total_objects_analyzed: response.total_objects_analyzed,
      total_enhancements_found: response.total_enhancements_found,
    },
    response,
    {
      objects: entries(
        'objects',
        (obj: EnhancementResponse) => ({
          object_name: obj.object_name,
          object_type: obj.object_type,
          total_enhancements: obj.enhancements.length,
        }),
        { lists: objectLists },
      ),
      includes_unread: wholeEntries<IncludeUnread, 'includes_unread'>(
        'includes_unread',
      ),
    },
    {
      detailed: false,
      // The objects that have enhancements, counted; every object is listed.
      total_objects_with_enhancements: response.objects.filter(
        (obj) => obj.enhancements.length > 0,
      ).length,
    },
  );
}

/** One object's enhancement response at medium, written from its own lists. */
function filterMinimalEnhancements(response: EnhancementResponse) {
  return writeJson(
    {
      object_name: response.object_name,
      object_type: response.object_type,
      context: response.context,
      detailed: false,
      total_enhancements: response.enhancements.length,
    },
    response,
    objectLists,
  );
}

/** What an enhancements read answered: one object, or one with its includes. */
type EnhancementsRead =
  | { readonly kind: 'single'; readonly response: EnhancementResponse }
  | { readonly kind: 'nested'; readonly response: NestedEnhancements };

/** A read and whether the caller asked for every source whole. */
interface EnhancementsShown {
  readonly read: EnhancementsRead;
  readonly detailed: boolean;
}

/** One object's heads: its `# object`, its context where SAP gave one, and its count. */
const objectHeads = (
  response: EnhancementResponse,
): Head<LabelOf<typeof OBJECT_ENHANCEMENTS_HEADS>>[] => [
  {
    head: 'object' as const,
    value: `${response.object_type} ${response.object_name}`,
  },
  ...(response.context
    ? [{ head: 'context' as const, value: response.context }]
    : []),
  { head: 'count' as const, value: String(response.enhancements.length) },
];

/** The heads {@link objectHeads} writes, with what each tells. */
export const OBJECT_ENHANCEMENTS_HEADS = [
  headShape('object', "the object's type and name"),
  headShape('context', "the object's context, where SAP gives one"),
  headShape('count', 'how many enhancements it has'),
];

/** The head a response with its includes opens with. */
export const NESTED_ENHANCEMENTS_HEADS = [
  headShape('total', 'how many enhancements all the objects read have'),
];

/** One object's lists: its enhancements as rows (no source), then each probe that was refused. */
const objectSchemas: RowSchemas<EnhancementResponse> = {
  enhancements: about(
    'for each enhancement',
    rows('enhancements', {
      columns: [
        {
          name: 'name',
          means: 'its name',
          cell: (enh: EnhancementImplementation) => enh.name,
        },
        {
          name: 'type',
          means: 'its type',
          cell: (enh: EnhancementImplementation) => enh.type,
        },
        {
          name: 'description',
          means: 'its description',
          cell: (enh: EnhancementImplementation) =>
            (enh.description ?? '').split('\n')[0] ?? '',
        },
        {
          name: 'full_name',
          means: 'the full name of the enhancement option it fills',
          cell: ({ anchors }: EnhancementImplementation) =>
            anchors?.[0]?.full_name ?? '',
        },
        {
          name: 'mode',
          means: 'its mode',
          cell: ({ anchors }: EnhancementImplementation) =>
            anchors?.[0]?.mode ?? '',
        },
        {
          name: 'replacing',
          means: 'whether it replaces the code of the option',
          cell: ({ anchors }: EnhancementImplementation) =>
            String(anchors?.[0]?.replacing ?? ''),
        },
        {
          name: 'position_uri',
          means: 'the address of its position in the source of the object',
          cell: ({ anchors }: EnhancementImplementation) =>
            anchors?.[0]?.position_uri ?? '',
        },
      ],
      header: 'when-rows',
      lists: {
        anchors: omitted(
          'anchors',
          'an entry has the one anchor of its plug-in: the columns of its row',
        ),
      },
    }),
  ),
  unreadable: about(
    'what SAP answered to each read it refused while finding the kind of an object',
    marks('unreadable', 'unreadable', (entry: FailureEntry) => [
      JSON.stringify(entry),
    ]),
  ),
};

/** The lists of a response with its includes: each object's section, then every include not read. */
const nestedSchemas: RowSchemas<NestedEnhancements> = {
  objects: about(
    'for each object read, the main one first',
    sections('objects', objectHeads, objectSchemas, OBJECT_ENHANCEMENTS_HEADS),
  ),
  // Each include whose enhancements could not be read, whole: its
  // failures inside it.
  includes_unread: about(
    'the includes whose enhancements SAP refused to read, with what it answered',
    wholeMarks<IncludeUnread, 'includes_unread'>(
      'includes_unread',
      'include_unread',
    ),
  ),
};

/** One object's read as its terse listing reads it. */
interface SingleTerse {
  readonly single: EnhancementResponse;
}

/** A read with its includes as its terse listing reads it. */
interface NestedTerse {
  readonly nested: NestedEnhancements;
}

/** One object's listing: its heads, its enhancements and its refused probes. */
const ENHANCEMENTS_SINGLE_DECLARATION = {
  heads: OBJECT_ENHANCEMENTS_HEADS,
  lists: {
    single: within<EnhancementResponse, 'single'>('single', objectSchemas),
  },
};

/** A listing with the includes: the total, each object's section, each include not read. */
const ENHANCEMENTS_NESTED_DECLARATION = {
  heads: NESTED_ENHANCEMENTS_HEADS,
  lists: {
    nested: within<NestedEnhancements, 'nested'>('nested', nestedSchemas),
  },
};

/** One object's listing, written. */
const singleListing = (
  read: SingleTerse,
): Listing<SingleTerse, LabelOf<typeof OBJECT_ENHANCEMENTS_HEADS>> => ({
  declaration: TOOL_DEFINITION.listing[declared].single,
  heads: objectHeads(read.single),
  reading: read,
});

/** A listing with the includes, written. */
const nestedListing = (
  read: NestedTerse,
): Listing<NestedTerse, LabelOf<typeof NESTED_ENHANCEMENTS_HEADS>> => ({
  declaration: TOOL_DEFINITION.listing[declared].nested,
  heads: [
    { head: 'total', value: String(read.nested.total_enhancements_found) },
  ],
  reading: read,
});

/** A list call's part heads: a failed object under its `# object` line and its `# error`. */
const LIST_CALL_PART_HEADS = [
  headShape('object', "the object's type and name, when its read failed"),
  headShape('error', 'what SAP answered when its read failed'),
];

/** A list call's lists without includes: each object asked a part, its listing or its failure. */
const ENHANCEMENTS_SINGLE_LIST_CALL_LISTS = {
  answered: partsOf(
    'answered',
    ({ asked, answer, read }: AnsweredSingle) =>
      read === undefined
        ? [
            {
              head: 'object' as const,
              value: `${asked?.object_type ?? ''} ${asked?.object_name ?? ''}`,
            },
            { head: 'error' as const, value: JSON.stringify(answer) },
          ]
        : [],
    'read',
    byListing(
      ENHANCEMENTS_SINGLE_DECLARATION,
      (read) => singleListing(read).heads,
    ),
    LIST_CALL_PART_HEADS,
  ),
};

/** A list call's lists with the includes: each object asked a part, its listing or its failure. */
const ENHANCEMENTS_NESTED_LIST_CALL_LISTS = {
  answered: partsOf(
    'answered',
    ({ asked, answer, read }: AnsweredNested) =>
      read === undefined
        ? [
            {
              head: 'object' as const,
              value: `${asked?.object_type ?? ''} ${asked?.object_name ?? ''}`,
            },
            { head: 'error' as const, value: JSON.stringify(answer) },
          ]
        : [],
    'read',
    byListing(
      ENHANCEMENTS_NESTED_DECLARATION,
      (read) => nestedListing(read).heads,
    ),
    LIST_CALL_PART_HEADS,
  ),
};

/** A list call's listings, without and with the includes. */
const ENHANCEMENTS_LIST_CALL_DECLARATIONS = {
  single: { heads: [], lists: ENHANCEMENTS_SINGLE_LIST_CALL_LISTS },
  nested: { heads: [], lists: ENHANCEMENTS_NESTED_LIST_CALL_LISTS },
} as const;

export const TOOL_DEFINITION = {
  name: 'GetEnhancements',
  listing: listingModes({
    single: {
      when: [
        { argument: 'objects', stated: false },
        { argument: 'include_nested', equals: false, default: false },
      ],
      declaration: ENHANCEMENTS_SINGLE_DECLARATION,
    },
    nested: {
      when: [
        { argument: 'objects', stated: false },
        { argument: 'include_nested', equals: true, default: false },
      ],
      declaration: ENHANCEMENTS_NESTED_DECLARATION,
    },
    listCallSingle: {
      when: [
        { argument: 'objects', stated: true },
        { argument: 'include_nested', equals: false, default: false },
      ],
      declaration: ENHANCEMENTS_LIST_CALL_DECLARATIONS.single,
    },
    listCallNested: {
      when: [
        { argument: 'objects', stated: true },
        { argument: 'include_nested', equals: true, default: false },
      ],
      declaration: ENHANCEMENTS_LIST_CALL_DECLARATIONS.nested,
    },
  }),
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads the enhancement implementations of ABAP programs, includes, function groups or classes at their active version, and of their includes when asked.',
    ),
    notes: [enhancementAnchors, enhancementHosts],
  }),
  inputSchema: z.object({
    object_name: z
      .string()
      .optional()
      .describe('Name of the ABAP object (with object_type; or give objects)'),
    object_type: z
      .string()
      .optional()
      .describe(
        '[read-only] Type of the ABAP object. A class enhancement (ENHO/XH) is not listed: it is among the users of the class.',
      ),
    objects: z
      .array(
        z.object({
          object_name: z.string().describe('Name of the ABAP object'),
          object_type: z.string().describe('Type of the ABAP object'),
        }),
      )
      .optional()
      .describe(
        '[read-only] Several objects, read together (give this or object_name and object_type)',
      ),
    program: z
      .string()
      .optional()
      .describe(
        "[read-only] An include's main program, when its metadata names none",
      ),
    include_nested: z
      .boolean()
      .optional()
      .describe(
        '[read-only] true: also the enhancements of every include of a program or function group, the includes of its function modules left out: read each of those by name, as an include',
      ),
    detailed: z
      .boolean()
      .optional()
      .describe(
        '[read-only] true: every field of each enhancement, as read; false (default): each enhancement by name, type, source and the anchor of its plug-in (option, mode, position). Either way every object read is answered, one without enhancements with total_enhancements 0',
      ),
    max_includes: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe(
        '[read-only] With include_nested true, the number of includes to read. Use 0 to read none. Omit to read every include found.',
      ),
    ...ASSEMBLED_DETAIL_SHAPE,
  }),
} as const;

/** The terse text of a read. */
const terseText = ({ read }: EnhancementsShown): Written<string> =>
  read.kind === 'single'
    ? writeListing(singleListing({ single: read.response }))
    : writeListing(nestedListing({ nested: read.response }));

/**
 * What `GetEnhancements` answers at each `detail`, selected before the reads
 * (`src/lib/detail`): the answer is built from several requests, so each
 * level is a formatter of what they read. Terse is TSV — each object's
 * enhancements, name, type and description, no source; medium, full and raw
 * the JSON answer, every source whole and every object read, one without
 * enhancements with its zero count (`detailed` adds every field).
 */
const ENHANCEMENT_ANSWERS: ListAnswerTable<EnhancementsShown, string | object> =
  (() => {
    // Detailed: the reading whole, every field; else every object and
    // enhancement written short by the JSON writer.
    const former = ({ read, detailed }: EnhancementsShown): Written<object> =>
      detailed
        ? writeWhole<object>({ ...read.response, detailed: true })
        : read.kind === 'single'
          ? filterMinimalEnhancements(read.response)
          : filterMinimalNested(read.response);
    return {
      // Every enhancement and every part not read, by the listing writer.
      terse: terseText,
      medium: former,
      full: (shown) => former(shown).answer,
      raw: (shown) => former(shown).answer,
    };
  })();

/** The answer a read is shown as, at the level asked. */
type EnhancementsAnswerOf = (shown: EnhancementsShown) => string | object;

/**
 * Each answered read, by the answer it became: a list call writes every
 * object's terse text from these by the listing writer, never by splicing the
 * single answers' texts.
 */
const readsOf = new WeakMap<McpResult, EnhancementsShown>();

/** A read's answer at the level asked, the read kept for a list call. */
function shownResult(
  shown: EnhancementsAnswerOf,
  read: EnhancementsShown,
): McpResult {
  const result = enhancementsResult(shown(read));
  readsOf.set(result, read);
  return result;
}

/** An answer's text: TSV as it is, JSON serialised. */
function enhancementsResult(answer: string | object): McpResult {
  return {
    isError: false,
    content: [
      {
        type: 'text',
        text: typeof answer === 'string' ? answer : JSON.stringify(answer),
      },
    ],
  };
}

/** The failures a throw carries as its payload's `failures`, when it carries a list. */
function carriedFailures(error: unknown): FailureEntry[] | undefined {
  const failures = payloadCarriedBy(error)?.failures;
  return isAnswerList(failures) ? failures.filter(isAnswerObject) : undefined;
}

/**
 * Handler to retrieve enhancement implementations for ABAP programs/includes
 * Automatically determines if object is a program or include and handles accordingly
 *
 * @param args - Tool arguments containing:
 *   - object_name: Name of the ABAP object
 *   - program: Optional manual program context for includes
 *   - include_nested: Optional boolean - if true, also searches enhancements in all nested includes
 *   - detailed: Optional boolean - if false (default), returns minimal info; if true, returns full details including raw XML
 *   - max_includes: Optional maximum number of includes to process; absent, every one
 * @returns Response with parsed enhancement data or error
 */
async function enhancementsOf(
  context: HandlerContext,
  args: GetEnhancementsArgs,
  shown: EnhancementsAnswerOf,
): Promise<McpResult> {
  const { connection, logger } = context;
  try {
    logger?.info('handleGetEnhancements called with args:', args);

    if (!args?.object_name) {
      return return_error('Object name is required');
    }

    const objectName = args.object_name;
    const manualProgram = args.program; // Optional manual program context for includes
    const includeNested = args.include_nested === true; // Optional boolean for recursive include search
    const isDetailed = args.detailed === true; // Optional boolean for detailed output

    // The consumer's count as given; absent, every include (#391).
    const maxIncludes = args.max_includes;

    logger?.info(`Getting enhancements for object: ${objectName}`, {
      manualProgram: manualProgram || '(not provided)',
      includeNested: includeNested,
      maxIncludes: maxIncludes,
    });

    // Get enhancements for the main object
    const mainEnhancementResponse = await getEnhancementsForSingleObject(
      connection,
      objectName,
      manualProgram,
      args.object_type,
    );

    if (!includeNested) {
      // Return only main object enhancements
      // Apply filtering if not detailed; add the detailed flag for consistency
      return shownResult(shown, {
        read: { kind: 'single', response: mainEnhancementResponse },
        detailed: isDetailed,
      });
    }

    // If include_nested is true, also get enhancements from all nested includes
    logger?.info('Searching for nested includes and their enhancements...');

    // Simplified nested processing - no recursion, just flat list
    const processNestedIncludes = async () => {
      // Get flat list of all includes using the optimized GetIncludesList logic
      let includesList = await getIncludesListInternal(
        context,
        objectName,
        mainEnhancementResponse.object_type,
      );

      logger?.info(
        `Found ${includesList.length} includes (flat list, no recursion):`,
        includesList,
      );

      // The consumer's count, when given.
      includesList = includesWithin(includesList, maxIncludes);

      // An include whose request SAP refused is listed, the method's error as
      // it is with the step and the include's name, beside the others' results.
      const includesUnread: IncludeUnread[] = [];

      // Collect all enhancement responses
      const allEnhancementResponses: EnhancementResponse[] = [
        mainEnhancementResponse,
      ];

      // Sequential processing. No deadline of the server's: each read waits
      // for SAP's answer.
      const program = nestedIncludeProgram(mainEnhancementResponse);
      for (const includeName of includesList) {
        try {
          logger?.info(`Getting enhancements for include: ${includeName}`);

          const includeEnhancements = await getEnhancementsForSingleObject(
            connection,
            includeName,
            program,
            'include',
          );

          allEnhancementResponses.push(includeEnhancements);
        } catch (error) {
          // The credentials are the same for every include: the call ends.
          if (credentialFailure(error)) throw error;
          includesUnread.push({
            include: includeName,
            step: 'read enhancements',
            failures: carriedFailures(error) ?? [
              thrownEntry(error, 'read enhancements'),
            ],
          });
          // Continue with the other includes
        }
      }

      return { allEnhancementResponses, includesUnread };
    };

    let allEnhancementResponses: EnhancementResponse[];
    let includesUnread: Awaited<
      ReturnType<typeof processNestedIncludes>
    >['includesUnread'];
    try {
      ({ allEnhancementResponses, includesUnread } =
        await processNestedIncludes());
    } catch (error) {
      if (credentialFailure(error)) throw error; // as it came
      logger?.error('Nested enhancement processing failed:', error);
      // The whole result or an error: the step's failure as it is, with
      // its step — never the main object alone as a partial result.
      return failureAnswerFromPayload(thrownEntry(error, 'list includes'));
    }

    // Create combined response
    const combinedResponse: NestedEnhancements = {
      main_object: {
        name: objectName,
        type: mainEnhancementResponse.object_type,
      },
      include_nested: true,
      total_objects_analyzed: allEnhancementResponses.length,
      total_enhancements_found: allEnhancementResponses.reduce(
        (sum, resp) => sum + resp.enhancements.length,
        0,
      ),
      objects: allEnhancementResponses,
      ...(includesUnread.length > 0 ? { includes_unread: includesUnread } : {}),
    };

    return shownResult(shown, {
      read: { kind: 'nested', response: combinedResponse },
      detailed: isDetailed,
    });
  } catch (error) {
    return return_error(error);
  }
}

/** A read of a node structure level: an object's root node, or its includes node. */
interface NodeRead {
  kind: 'node';
  parentType: AdtTypeCode;
  parentName: string;
  nodeId: string;
}

/** A read answered by a document: a probe, or a host's elements. */
type DocumentRead =
  | { kind: 'metadata'; host: 'class' | 'program' | 'include'; name: string }
  | {
      kind: 'elements';
      host: 'class' | 'program' | 'function_group';
      name: string;
    }
  | { kind: 'elements'; host: 'include'; name: string; program: string };

/** One read of the batched version: a probe, a host's elements, a node structure. */
type EnhancementRead = DocumentRead | NodeRead;

const enhancementKey = (read: EnhancementRead): string =>
  read.kind === 'node'
    ? `node:${read.parentType}:${read.parentName}:${read.nodeId}`
    : read.kind === 'elements'
      ? `elements:${read.host}:${read.name}:${read.host === 'include' ? read.program : ''}`
      : `metadata:${read.host}:${read.name}`;

/** The step a read's failure carries, as the sequential version names it. */
function enhancementStep(read: EnhancementRead): string {
  if (read.kind === 'elements') return 'read enhancements';
  if (read.kind === 'metadata') return `read ${read.host} metadata`;
  return read.nodeId === '000000'
    ? 'read node structure'
    : 'read includes node';
}

/** The enhancement walk requires a node document at each level it reads. */
const enhancementUtils = {
  ...ourUtils,
  node: (wire: Parameters<typeof ourUtils.node>[0]) => {
    if (enhancementRootOf(bodyTextOf(wire), 'asx:abap') === undefined) {
      throw new EnhancementInputError(
        'Expected an ADT node structure document',
      );
    }
    return ourUtils.node(wire);
  },
};

/** A node structure level's read, sent on `connection`. */
function sendNodeRead(
  context: AdtHeadersContext,
  connection: IAbapConnection,
  read: NodeRead,
) {
  const client = createAdtClient(connection, logger);
  return withAdtHeaders(context, 'utils.fetchNodeStructure', (headers) =>
    client
      .getUtils(enhancementUtils)
      .fetchNodeStructure(read.parentType, read.parentName, {
        headers,
        analyse: analyseException,
        nodeId: read.nodeId,
        withShortDescriptions: true,
      }),
  );
}

/** A node structure level's answer. */
type NodeAnswer = Awaited<ReturnType<typeof sendNodeRead>>;

/** A read's answer, by what the read was: a document, or a node structure level. */
type EnhancementAnswer =
  | { of: 'document'; response: IAdtResponse<string, IAdtError> }
  | { of: 'node'; response: NodeAnswer };

/** `read` sent on `connection`, as the sequential version sends it. */
async function sendEnhancementRead(
  context: AdtHeadersContext,
  connection: IAbapConnection,
  read: EnhancementRead,
): Promise<EnhancementAnswer> {
  if (read.kind === 'node') {
    return {
      of: 'node',
      response: await sendNodeRead(context, connection, read),
    };
  }
  return { of: 'document', response: await sendDocumentRead(connection, read) };
}

/** A probe's or a host's elements' read, sent on `connection`. */
function sendDocumentRead(
  connection: IAbapConnection,
  read: DocumentRead,
): Promise<IAdtResponse<string, IAdtError>> {
  const client = createAdtClient(connection, logger);
  const analyse = { analyse: analyseException };
  const active: { version: ReadVersion; analyse: typeof analyseException } = {
    version: 'active',
    analyse: analyseException,
  };
  if (read.kind === 'metadata') {
    if (read.host === 'class')
      return client
        .getClass(classDocuments)
        .readMetadata({ className: read.name }, active);
    if (read.host === 'program')
      return client
        .getProgram(programDocuments)
        .readMetadata({ programName: read.name }, active);
    return client
      .getInclude(includeDocuments)
      .readMetadata({ includeName: read.name }, active);
  }
  switch (read.host) {
    case 'class':
      return client
        .getClass(classDocuments)
        .readEnhancementElements({ className: read.name }, analyse);
    case 'program':
      return client
        .getProgram(programDocuments)
        .readEnhancementElements({ programName: read.name }, analyse);
    case 'function_group':
      return client
        .getFunctionGroup(functionGroupDocuments)
        .readEnhancementElements({ functionGroupName: read.name }, analyse);
    case 'include':
      return client
        .getInclude(includeDocuments)
        .readEnhancementElements(
          { includeName: read.name },
          { context: read.program, analyse: analyseException },
        );
  }
}

/** A read the walk needs before it can go on: the next phase sends it. */
class Unanswered {
  constructor(readonly read: EnhancementRead) {}
}

/**
 * The answers of the batched version's phases, by read. Each phase sends the
 * reads not answered yet in one envelope (`runPhase`); a credential failure
 * any of them answers — thrown, or SAP's `401` — ends the call: thrown, as
 * the sequential version throws it at that read.
 */
function enhancementAnswers(context: HandlerContext) {
  const documents = new Map<
    string,
    PhaseResult<IAdtResponse<string, IAdtError>>
  >();
  const nodes = new Map<string, PhaseResult<NodeAnswer>>();
  /**
   * The answers of `pending`, kept by read. A credential failure ends the
   * call, thrown at the first read answering it — except, with `probes`,
   * a probe's: kept as its answer, so it decides only when the decision
   * reaches that probe (`pathFromAnswers` throws it there), as the
   * sequential version, which sends no probe past the one that decides.
   */
  const keep = (
    pending: readonly EnhancementRead[],
    results: readonly PhaseResult<
      Awaited<ReturnType<typeof sendEnhancementRead>>
    >[],
    probes: boolean,
  ): void => {
    results.forEach((result, i) => {
      const read = pending[i];
      const key = enhancementKey(read);
      const deferred = probes && read.kind === 'metadata';
      if (!result.ok) {
        if (!deferred && endsTheCall(result.error)) throw result.error;
        if (read.kind === 'node') nodes.set(key, result);
        else documents.set(key, result);
        return;
      }
      const answer = result.value;
      const step = enhancementStep(read);
      if (
        !deferred &&
        answer.response.ok === false &&
        isCredentialPayload(failureEntry(answer.response.getError(), step))
      ) {
        const error = answer.response.getError();
        throw carryingFailure(
          read.kind === 'elements'
            ? new EnhancementInputError(error.message)
            : new Error(error.message),
          error,
          step,
        );
      }
      if (answer.of === 'node') {
        nodes.set(key, { ok: true, value: answer.response });
      } else {
        documents.set(key, { ok: true, value: answer.response });
      }
    });
  };
  return {
    /** The answer to a document's read; `Unanswered` thrown when no phase sent it yet. */
    answered(read: DocumentRead): PhaseResult<IAdtResponse<string, IAdtError>> {
      const result = documents.get(enhancementKey(read));
      if (result === undefined) throw new Unanswered(read);
      return result;
    },
    /** The answer to a node's read; `Unanswered` thrown when no phase sent it yet. */
    answeredNode(read: NodeRead): PhaseResult<NodeAnswer> {
      const result = nodes.get(enhancementKey(read));
      if (result === undefined) throw new Unanswered(read);
      return result;
    },
    /**
     * The reads not answered yet. Reads of two or more objects go in ADT
     * batch envelopes (`runPhaseOutcome`: the consumer's bound counted in
     * parts, else one), and a failed envelope, a credential failure or a
     * part SAP answered `401` sends no later one; an envelope
     * whose own request answered `404` (the endpoint once served) is every
     * read's failure, never each read's "not found". Reads of one object
     * go as single requests, one after another, as the sequential version
     * sends them. `probes`: the probes' credential failures are kept, not
     * thrown (`keep`).
     */
    async phase(
      reads: readonly EnhancementRead[],
      probes = false,
    ): Promise<void> {
      const asked = new Map<string, EnhancementRead>();
      for (const read of reads) {
        const key = enhancementKey(read);
        if (!documents.has(key) && !nodes.has(key)) asked.set(key, read);
      }
      const pending = [...asked.values()];
      if (new Set(pending.map(ownerOf)).size < 2) {
        for (const read of pending) {
          const result = await sendEnhancementRead(
            context,
            context.connection,
            read,
          ).then(
            (value) => ({ ok: true as const, value }),
            (error: unknown) => ({ ok: false as const, error }),
          );
          keep([read], [result], probes);
        }
        return;
      }
      const { results, envelope } = await runPhaseOutcome(
        context,
        pending,
        (read, connection) => sendEnhancementRead(context, connection, read),
      );
      keep(
        pending,
        envelope.failed && envelope.outer === NOT_FOUND
          ? results.map((result, i) =>
              i >= (envelope.from ?? 0)
                ? envelopeFailureOf(result, pending[i])
                : result,
            )
          : results,
        probes,
      );
    },
  };
}

type EnhancementAnswers = ReturnType<typeof enhancementAnswers>;

/** The status of an envelope request answered "not found". */
const NOT_FOUND = 404;

/**
 * A read's answer when its envelope failed with an outer `404`: the part's
 * failure (SAP's status, the envelope's request) carried as a thrown
 * failure, so it is reported as a failure of that read — never read as
 * the `404` that means "not this kind".
 */
function envelopeFailureOf(
  result: PhaseResult<Awaited<ReturnType<typeof sendEnhancementRead>>>,
  read: EnhancementRead | undefined,
): PhaseResult<Awaited<ReturnType<typeof sendEnhancementRead>>> {
  if (!result.ok || result.value.response.ok || read === undefined) {
    return result;
  }
  const error = result.value.response.getError();
  return {
    ok: false,
    error: carryingFailure(
      new Error(error.message),
      error,
      enhancementStep(read),
    ),
  };
}

/** The object a read is about: the host it names, or the node's parent. */
function ownerOf(read: EnhancementRead): string {
  if (read.kind === 'node') return read.parentName;
  if (read.kind === 'elements' && read.host === 'include') {
    return nestedIncludeKey(read.name, read.program);
  }
  return read.name;
}

/** A resolved object: what kind it is, and the read of its elements. */
interface EnhancementPath {
  type: 'program' | 'include' | 'class' | 'function_group';
  elements: DocumentRead;
  context?: string | undefined;
  unreadable?: FailureEntry[];
}

/**
 * `determineObjectTypeAndPath` over the phases' answers: the same decision,
 * the same refusals collected, the same throws. A probe no phase sent yet
 * is thrown as `Unanswered`: the next phase sends it, one probe per object.
 */
function pathFromAnswers(
  answers: Pick<EnhancementAnswers, 'answered'>,
  objectName: string,
  manualProgramContext?: string,
  requestedType?: string,
): EnhancementPath {
  const name = objectName.toUpperCase();
  const kind = (requestedType ?? '').trim().toUpperCase();
  const classElements: DocumentRead = { kind: 'elements', host: 'class', name };
  const classPath = { type: 'class' as const, elements: classElements };
  const programElements: DocumentRead = {
    kind: 'elements',
    host: 'program',
    name,
  };
  const programPath = { type: 'program' as const, elements: programElements };
  const groupPath = (group: string) => {
    const elements: DocumentRead = {
      kind: 'elements',
      host: 'function_group',
      name: group,
    };
    return { type: 'function_group' as const, elements };
  };
  const saplGroup =
    name.startsWith('SAPL') && name.length > 4 ? name.slice(4) : undefined;

  const unreadable: FailureEntry[] = [];
  const withReport = <T extends { type: string }>(path: T) =>
    unreadable.length > 0 ? { ...path, unreadable } : path;
  const probe = (step: string, read: DocumentRead): string | undefined => {
    const result = answers.answered(read);
    try {
      if (!result.ok) throw result.error;
      const answer = result.value;
      if (answer.ok) return String(answer.getResult().value ?? '');
      const error = answer.getError();
      if (isCredentialPayload(failureEntry(error, step)))
        throw carryingFailure(new Error(error.message), error, step);
      if (error?.response?.status !== 404)
        unreadable.push(failureEntry(error, step));
      return undefined;
    } catch (error) {
      if (isCredentialPayload(thrownEntry(error, step))) throw error;
      unreadable.push(thrownEntry(error, step));
      return undefined;
    }
  };
  const unresolved = (message: string): never => {
    const words = new EnhancementInputError(message);
    throw unreadable.length > 0
      ? carryingPayload(words, { failures: unreadable })
      : words;
  };
  const asInclude = () => {
    const metadata = probe('read include metadata', {
      kind: 'metadata',
      host: 'include',
      name,
    });
    if (metadata === undefined) return undefined;
    let context: string | undefined;
    let mainProgram: string | undefined;
    if (manualProgramContext) {
      context = programContextUri(manualProgramContext);
      mainProgram = manualProgramContext;
    } else {
      context = includeContextUriOf(metadata);
      mainProgram = context ? mainProgramOf(context) : undefined;
    }
    if (!context || !mainProgram) {
      throw new EnhancementInputError(
        `Could not determine parent program context for include: ${objectName}. No contextRef found in metadata. Consider providing the 'program' parameter manually.`,
      );
    }
    const elements: DocumentRead = {
      kind: 'elements',
      host: 'include',
      name,
      program: mainProgram,
    };
    return { type: 'include' as const, elements, context };
  };

  if (spelledAs(kind, HOST_SPELLINGS.class)) {
    return withReport(classPath);
  }
  if (spelledAs(kind, HOST_SPELLINGS.group)) {
    return groupPath(saplGroup ?? name);
  }
  if (spelledAs(kind, HOST_SPELLINGS.program)) {
    return withReport(saplGroup ? groupPath(saplGroup) : programPath);
  }
  if (spelledAs(kind, HOST_SPELLINGS.include)) {
    const include = asInclude();
    if (include) return withReport(include);
    return unresolved(`Include ${objectName} could not be read.`);
  }
  if (saplGroup) return withReport(groupPath(saplGroup));
  if (
    probe('read class metadata', { kind: 'metadata', host: 'class', name }) !==
    undefined
  ) {
    return withReport(classPath);
  }
  if (
    probe('read program metadata', {
      kind: 'metadata',
      host: 'program',
      name,
    }) !== undefined
  ) {
    return withReport(programPath);
  }
  const include = asInclude();
  if (include) return withReport(include);
  return unresolved(
    `Could not determine object type for: ${objectName}. Object is neither a valid class, program, include, nor a function group's main program.`,
  );
}

/** A path resolved, or the throw resolving it came to. */
type Resolved =
  | { ok: true; path: EnhancementPath }
  | { ok: false; error: unknown };

/** What a speculative probe answers: nothing, so the decision asks its next probe. */
const NOT_ASKED: PhaseResult<IAdtResponse<string, IAdtError>> = {
  ok: false,
  error: new Error('not asked'),
};

/**
 * Every probe `pathFromAnswers` may send for `objectName`, in its order:
 * the probes it asks when each answers nothing (the class, program and
 * include metadata of an object of no known type; the include metadata of
 * an include; none for a type that decides alone). Asked of the decision
 * itself, so the set is the one it reads.
 */
function probesOf(
  objectName: string,
  manualProgramContext?: string,
  requestedType?: string,
): DocumentRead[] {
  const asked: DocumentRead[] = [];
  try {
    pathFromAnswers(
      {
        answered(read) {
          asked.push(read);
          return NOT_ASKED;
        },
      },
      objectName,
      manualProgramContext,
      requestedType,
    );
  } catch {
    // Every probe answered nothing: the object resolves to no path.
  }
  return asked;
}

type EnhancementTarget = {
  name: string;
  type?: string | undefined;
  program?: string | undefined;
};

/**
 * Every object's path. Two or more objects that probe: every probe of each
 * (class, program and include metadata — independent reads) goes in one
 * phase, and each path is decided over those answers as the sequential
 * version decides it, a probe it never reaches unread by the decision. One
 * object's probes are not put together: each phase sends the next probe of
 * every object still unresolved (class, then program, then include — each
 * only when the earlier answered none), one per object. One path per
 * object, in the objects' order.
 */
async function resolvePaths(
  answers: EnhancementAnswers,
  objects: readonly EnhancementTarget[],
  probesDecide = false,
): Promise<Resolved[]> {
  // Objects counted as the decision reads them: two spellings of one
  // object ask the same probes, and are one object.
  const probing = new Map<string, DocumentRead[]>();
  for (const o of objects) {
    const probes = probesOf(o.name, o.program, o.type);
    if (probes.length > 0)
      probing.set(probes.map(enhancementKey).join(), probes);
  }
  if (probing.size > 1) {
    await answers.phase([...probing.values()].flat(), probesDecide);
  }
  const resolved: Array<Resolved | undefined> = objects.map(() => undefined);
  for (;;) {
    const next: EnhancementRead[] = [];
    objects.forEach((o, i) => {
      if (resolved[i] !== undefined) return;
      try {
        resolved[i] = {
          ok: true,
          path: pathFromAnswers(answers, o.name, o.program, o.type),
        };
      } catch (error) {
        const unanswered = thrownAs(error, Unanswered);
        if (unanswered !== undefined) next.push(unanswered.read);
        else resolved[i] = { ok: false, error };
      }
    });
    // With nothing left to send, every object was resolved.
    if (next.length === 0) {
      return resolved.flatMap((path) => (path === undefined ? [] : [path]));
    }
    await answers.phase(next, probesDecide);
  }
}

/** The node structure an object's includes are listed under: parent type and name. */
function includesParentOf(
  objectName: string,
  objectType: EnhancementPath['type'],
): { parentType: AdtCodes<'FUGR/F' | 'PROG/P'>; parentName: string } {
  const upper = objectName.toUpperCase();
  const isGroup =
    objectType === 'function_group' ||
    (upper.startsWith('SAPL') && upper.length > 4);
  return {
    parentName: isGroup && upper.startsWith('SAPL') ? upper.slice(4) : upper,
    parentType: isGroup ? 'FUGR/F' : 'PROG/P',
  };
}

/** Use the main program that owns the walk rather than the include's own metadata. */
function nestedIncludeProgram(
  host: Pick<EnhancementResponse, 'object_name' | 'object_type' | 'context'>,
): string | undefined {
  if (host.object_type === 'include') {
    return host.context === undefined ? undefined : mainProgramOf(host.context);
  }
  const parent = includesParentOf(host.object_name, host.object_type);
  return (
    parent.parentType === 'FUGR/F'
      ? `SAPL${parent.parentName}`
      : parent.parentName
  ).toLowerCase();
}

function nestedIncludeKey(name: string, program: string | undefined): string {
  return `${name.toUpperCase()}|${program?.toUpperCase() ?? ''}`;
}

/** The includes node's read, once the root node structure answered one. */
function includesNodeRead(
  answers: EnhancementAnswers,
  objectName: string,
  objectType: EnhancementPath['type'],
): NodeRead | undefined {
  if (objectType === 'class') return undefined;
  const parent = includesParentOf(objectName, objectType);
  let root: PhaseResult<NodeAnswer>;
  try {
    root = answers.answeredNode({ kind: 'node', ...parent, nodeId: '000000' });
  } catch {
    return undefined;
  }
  if (!root.ok) return undefined;
  const response = root.value;
  if (!response.ok) return undefined;
  const node = childNodesOf(response.getResult().value).find((info) =>
    isIncludesFolder(info.type),
  );
  return node === undefined
    ? undefined
    : { kind: 'node', ...parent, nodeId: node.nodeId };
}

/** `getIncludesListInternal` over the phases' answers: the same names, the same throws. */
function includesFromAnswers(
  context: HandlerContext,
  answers: EnhancementAnswers,
  objectName: string,
  objectType: EnhancementPath['type'],
): string[] {
  const { logger } = context;
  if (objectType === 'class') {
    logger?.info(
      `Classes don't have includes. Returning empty list for class '${objectName}'`,
    );
    return [];
  }
  const parent = includesParentOf(objectName, objectType);
  if (objectType === 'include') {
    logger?.warn(
      `Include processing: assuming parent program for include ${objectName}`,
    );
  }
  const settled = (read: NodeRead) => {
    const result = answers.answeredNode(read);
    if (!result.ok) throw result.error;
    return result.value;
  };
  const rootResponse = settled({ kind: 'node', ...parent, nodeId: '000000' });
  if (!rootResponse.ok) {
    throw carryingFailure(
      new Error(rootResponse.getError().message),
      rootResponse.getError(),
      'read node structure',
    );
  }
  const includesNode = includesNodeRead(answers, objectName, objectType);
  if (includesNode === undefined) {
    logger?.info(`No includes node found for ${objectType} '${objectName}'`);
    return [];
  }
  const includesResponse = settled(includesNode);
  if (!includesResponse.ok) {
    throw carryingFailure(
      new Error(includesResponse.getError().message),
      includesResponse.getError(),
      'read includes node',
    );
  }
  const includeNames = [
    ...new Set(
      nodeItemsOf(includesResponse.getResult().value).map((o) => o.name),
    ),
  ];
  logger?.info(
    `Found ${includeNames.length} includes for ${objectType} '${objectName}' using SAP ADT API`,
  );
  return includeNames;
}

/** `getEnhancementsForSingleObject` over a resolved path and the phases' answers. */
function responseFromAnswers(
  answers: EnhancementAnswers,
  objectName: string,
  resolved: Resolved,
): EnhancementResponse {
  if (!resolved.ok) throw resolved.error;
  const objectInfo = resolved.path;
  const step = 'read enhancements';
  const result = answers.answered(objectInfo.elements);
  if (!result.ok) {
    const thrown = result.error;
    if (
      failureOf(thrown) !== undefined ||
      methodFailureOf(thrown) !== undefined
    )
      throw thrown;
    const message = messageOf(thrown);
    throw new EnhancementInputError(
      `Failed to retrieve enhancements for ${objectName}: ${message}`,
    );
  }
  const answer = result.value;
  if (!answer.ok) {
    const error = answer.getError();
    throw carryingFailure(
      new EnhancementInputError(error.message),
      error,
      step,
    );
  }
  const enhancements = parseEnhancementsFromXml(
    String(answer.getResult().value ?? ''),
  );
  return {
    object_name: objectName,
    object_type: objectInfo.type,
    context: objectInfo.context,
    enhancements: enhancements,
    ...(objectInfo.unreadable ? { unreadable: objectInfo.unreadable } : {}),
  };
}

/** The call's options every object is read with. */
interface EnhancementOptions {
  manualProgram?: string | undefined;
  includeNested: boolean;
  isDetailed: boolean;
  /** The consumer's count of includes; absent, every one (#391). */
  maxIncludes?: number | undefined;
  /** The answer at the level asked, selected by the handler. */
  shown: EnhancementsAnswerOf;
}

function enhancementOptionsOf(
  args: GetEnhancementsArgs,
  shown: EnhancementsAnswerOf,
): EnhancementOptions {
  return {
    shown,
    manualProgram: args.program,
    includeNested: args.include_nested === true,
    isDetailed: args.detailed === true,
    maxIncludes: args.max_includes,
  };
}

/**
 * One object's answer from the phases' answers — the sequential version's
 * assembly: the same response, the same nested objects and `includes_unread`,
 * the same failure answer.
 */
function enhancementsAnswerFrom(
  context: HandlerContext,
  answers: EnhancementAnswers,
  objectName: string,
  resolved: Resolved,
  includes: string[] | { thrown: unknown } | undefined,
  includePaths: Map<string, Resolved>,
  options: EnhancementOptions,
): McpResult {
  const { logger } = context;
  try {
    const mainEnhancementResponse = responseFromAnswers(
      answers,
      objectName,
      resolved,
    );
    if (!options.includeNested) {
      return shownResult(options.shown, {
        read: { kind: 'single', response: mainEnhancementResponse },
        detailed: options.isDetailed,
      });
    }
    let allEnhancementResponses: EnhancementResponse[];
    const includesUnread: IncludeUnread[] = [];
    try {
      // No list: the walk of the includes threw (`undefined` when it did
      // not run, which the main object's read rules out).
      const listed = includes ?? { thrown: undefined };
      if (!Array.isArray(listed)) throw listed.thrown;
      allEnhancementResponses = [mainEnhancementResponse];
      const program = nestedIncludeProgram(mainEnhancementResponse);
      for (const includeName of listed) {
        try {
          const includePath = includePaths.get(
            nestedIncludeKey(includeName, program),
          );
          if (includePath === undefined) {
            throw new Error(`Include ${includeName} was not resolved.`);
          }
          allEnhancementResponses.push(
            responseFromAnswers(answers, includeName, includePath),
          );
        } catch (error) {
          if (credentialFailure(error)) throw error;
          includesUnread.push({
            include: includeName,
            step: 'read enhancements',
            failures: carriedFailures(error) ?? [
              thrownEntry(error, 'read enhancements'),
            ],
          });
        }
      }
    } catch (error) {
      if (credentialFailure(error)) throw error;
      logger?.error('Nested enhancement processing failed:', error);
      // The whole result or an error, as the sequential version answers.
      return failureAnswerFromPayload(thrownEntry(error, 'list includes'));
    }
    const combinedResponse: NestedEnhancements = {
      main_object: {
        name: objectName,
        type: mainEnhancementResponse.object_type,
      },
      include_nested: true,
      total_objects_analyzed: allEnhancementResponses.length,
      total_enhancements_found: allEnhancementResponses.reduce(
        (sum, resp) => sum + resp.enhancements.length,
        0,
      ),
      objects: allEnhancementResponses,
      ...(includesUnread.length > 0 ? { includes_unread: includesUnread } : {}),
    };
    return shownResult(options.shown, {
      read: { kind: 'nested', response: combinedResponse },
      detailed: options.isDetailed,
    });
  } catch (error) {
    return return_error(error);
  }
}

/**
 * Every object's enhancements in ADT batch envelopes (spec §11): (1) the
 * type probes (`resolvePaths`), a probe's credential refusal deciding only
 * where the decision reaches it, and ending the list at that object; (2)
 * every object's enhancements; (3) with `include_nested`, the root node
 * structure of every object whose enhancements answered; (4) the includes
 * node of every object that lists one; (5) the metadata of every include,
 * up to `max_includes` per object; (6) the enhancements of every include
 * resolved. A phase of one object's reads sends them as single requests.
 * Each answer is then the sequential version's assembly over these
 * answers; past a cut, the answer that ended the list is the last. Any
 * other credential failure ends the call: thrown.
 */
async function enhancementsInPhases(
  context: HandlerContext,
  every: ReadonlyArray<{ name: string; type?: string | undefined }>,
  options: EnhancementOptions,
): Promise<McpResult[]> {
  const answers = enhancementAnswers(context);
  const resolvedAll = await resolvePaths(
    answers,
    every.map((target) => ({ ...target, program: options.manualProgram })),
    true,
  );
  // A credential refusal a probe met ends the list there, as the
  // sequential version ends it: the objects before it are read whole,
  // nothing after it.
  const answerOf = (i: number, resolved: Resolved) =>
    enhancementsAnswerFrom(
      context,
      answers,
      every[i]?.name ?? '',
      resolved,
      undefined,
      new Map(),
      options,
    );
  const cut = resolvedAll.findIndex(
    (resolved, i) => !resolved.ok && endsList(answerOf(i, resolved)),
  );
  const objects = cut < 0 ? every : every.slice(0, cut);
  const paths = cut < 0 ? resolvedAll : resolvedAll.slice(0, cut);
  const ended = cut < 0 ? [] : [answerOf(cut, resolvedAll[cut])];
  // The enhancements first; an object's includes root only once they
  // answered — the read the sequential version sends next.
  await answers.phase(
    paths.flatMap((resolved) => (resolved.ok ? [resolved.path.elements] : [])),
  );

  const includes: Array<string[] | { thrown: unknown } | undefined> =
    objects.map(() => undefined);
  const includePaths = new Map<string, Resolved>();
  if (options.includeNested) {
    // Only an object whose enhancements answered goes on to its includes,
    // as in the sequential version.
    const answeredMain = objects.map((o, i) => {
      try {
        responseFromAnswers(answers, o.name, paths[i]);
        return true;
      } catch {
        return false;
      }
    });
    await answers.phase(
      objects.flatMap((o, i): EnhancementRead[] => {
        const resolved = paths[i];
        if (!resolved.ok || !answeredMain[i] || resolved.path.type === 'class')
          return [];
        return [
          {
            kind: 'node',
            ...includesParentOf(o.name, resolved.path.type),
            nodeId: '000000',
          },
        ];
      }),
    );
    const third: EnhancementRead[] = [];
    objects.forEach((o, i) => {
      const resolved = paths[i];
      if (!resolved.ok || !answeredMain[i]) return;
      const node = includesNodeRead(answers, o.name, resolved.path.type);
      if (node !== undefined) third.push(node);
    });
    await answers.phase(third);
    const targets = new Map<string, EnhancementTarget>();
    objects.forEach((o, i) => {
      const resolved = paths[i];
      if (!resolved.ok || !answeredMain[i]) return;
      try {
        let list = includesFromAnswers(
          context,
          answers,
          o.name,
          resolved.path.type,
        );
        list = includesWithin(list, options.maxIncludes);
        includes[i] = list;
        const program = nestedIncludeProgram({
          object_name: o.name,
          object_type: resolved.path.type,
          context: resolved.path.context,
        });
        for (const name of list) {
          targets.set(nestedIncludeKey(name, program), {
            name,
            type: 'include',
            program,
          });
        }
      } catch (thrown) {
        includes[i] = { thrown };
      }
    });
    const resolvedIncludes = await resolvePaths(answers, [...targets.values()]);
    [...targets.keys()].forEach((key, i) => {
      includePaths.set(key, resolvedIncludes[i]);
    });
    await answers.phase(
      resolvedIncludes.flatMap((r) => (r.ok ? [r.path.elements] : [])),
    );
  }
  return [
    ...objects.map((o, i) =>
      enhancementsAnswerFrom(
        context,
        answers,
        o.name,
        paths[i],
        includes[i],
        includePaths,
        options,
      ),
    ),
    ...ended,
  ];
}

/** Whether an answer is a credential failure: it ends a call for several objects. */
function endsList(result: McpResult): boolean {
  const failed = failedPayloadOf(result, 'read enhancements');
  return failed !== undefined && isCredentialPayload(failed);
}

/** What a list call answers from: the entries asked, and each one's answer. */
interface ListOf {
  readonly objects: ReadonlyArray<{
    readonly object_name: string;
    readonly object_type: string;
  }>;
  readonly results: readonly McpResult[];
  /** Whether the call asked each object's includes: every read is of that kind. */
  readonly includeNested: boolean;
}

/**
 * A list call's answer at each `detail`, selected through the table like
 * every other answer: terse one text written by the listing writer, the other
 * levels a JSON array of the entries.
 */
const LIST_ANSWERS: ListAnswerTable<ListOf, McpResult> = {
  terse: terseList,
  medium: jsonList,
  full: (list) => jsonList(list).answer,
  raw: (list) => jsonList(list).answer,
};

/** A list call's answer: one entry per asked, in the order asked, at the level asked. */
function listAnswer(
  objects: ReadonlyArray<{
    readonly object_name: string;
    readonly object_type: string;
  }>,
  results: readonly McpResult[],
  level: DetailLevel,
  includeNested: boolean,
): McpResult {
  return listAnswerAt(LIST_ANSWERS, level)({ objects, results, includeNested });
}

/** A list call's terse text. */
function terseList({
  objects,
  results,
  includeNested,
}: ListOf): Written<TextResult> {
  // Every object's text written by the listing writer: a failure under its
  // escaped `# object` line and one `# error` line; an answered one as its
  // own terse listing.
  const readOf = (result: McpResult) =>
    result.isError ? undefined : readsOf.get(result)?.read;
  const text = includeNested
    ? writeListing({
        declaration: TOOL_DEFINITION.listing[declared].listCallNested,
        heads: [],
        reading: {
          answered: results.map((result, i): AnsweredNested => {
            const read = readOf(result);
            return {
              asked: objects[i],
              answer: answerPayload(result),
              read:
                read?.kind === 'nested' ? { nested: read.response } : undefined,
            };
          }),
        },
      })
    : writeListing({
        declaration: TOOL_DEFINITION.listing[declared].listCallSingle,
        heads: [],
        reading: {
          answered: results.map((result, i): AnsweredSingle => {
            const read = readOf(result);
            return {
              asked: objects[i],
              answer: answerPayload(result),
              read:
                read?.kind === 'single' ? { single: read.response } : undefined,
            };
          }),
        },
      });
  return asTextResult(text);
}

/** One object of a list call without includes: what was asked, its answer, and its read when answered. */
interface AnsweredSingle {
  readonly asked: ListOf['objects'][number] | undefined;
  readonly answer: JsonValue;
  readonly read: SingleTerse | undefined;
}

/** One object of a list call with includes: what was asked, its answer, and its read when answered. */
interface AnsweredNested {
  readonly asked: ListOf['objects'][number] | undefined;
  readonly answer: JsonValue;
  readonly read: NestedTerse | undefined;
}

/** A list call's entries as a JSON array. */
function jsonList({ objects, results }: ListOf): Written<TextResult> {
  // Every answer one entry, written by the listing writer.
  return asJsonResult(
    writeJsonList(
      { answered: results.map(listedAnswer) },
      values('answered', ({ isError, answer, i }: ListedAnswer) =>
        ((isError, answer, i) => {
          const asked = objects[i];
          return isError
            ? {
                object_name: asked.object_name,
                object_type: asked.object_type,
                error: answer,
              }
            : answer;
        })(isError, answer, i),
      ),
    ),
  );
}

/**
 * The tool's answer; at `raw` what ADT sent — the documents the call's
 * reads answered, read with the tool at full (`wireAnswer`).
 */
export async function handleGetEnhancements(
  context: HandlerContext,
  args: GetEnhancementsArgs,
  structuredRaw = false,
) {
  if (levelOf(args) === 'raw') {
    return wireAnswer(
      {
        connection: context.connection,
        tool: 'GetEnhancements',
        shape: 'assembled',
        requireValidAnswer: true,
        ...(structuredRaw ? { structuredErrors: () => [] } : {}),
      },
      () => answeredGetEnhancements(context, { ...args, detail: 'full' }),
    );
  }
  return answeredGetEnhancements(context, args);
}

async function answeredGetEnhancements(
  context: HandlerContext,
  args: GetEnhancementsArgs,
) {
  const listed = args?.objects;
  const shown = listAnswerAt(ENHANCEMENT_ANSWERS, levelOf(args));
  try {
    // One object — its probes, its enhancements, its includes — is read
    // in single requests, as the sequential version reads it (an
    // implementation choice; envelopes would be as correct).
    if (listed === undefined) return await enhancementsOf(context, args, shown);
    if (
      args.object_name !== undefined ||
      args.object_type !== undefined ||
      !Array.isArray(listed) ||
      listed.length === 0
    ) {
      return return_error(
        'Give exactly one of object_name and object_type, or objects (a non-empty list of { object_name, object_type })',
      );
    }
    const objects = listed.map((o) => ({
      object_name: o.object_name,
      object_type: o.object_type,
    }));
    const single = (o: (typeof objects)[number]) => {
      const { objects: _list, ...rest } = args;
      return { ...rest, ...o };
    };
    const options = enhancementOptionsOf(args, shown);
    const oneByOne = async () => {
      // One object after another, each as the single call reads it; a
      // credential failure ends the call, and nothing after it is read.
      const results: McpResult[] = [];
      for (const o of objects) {
        const result = await enhancementsOf(context, single(o), shown);
        if (endsList(result)) return result;
        results.push(result);
      }
      return listAnswer(
        objects,
        results,
        levelOf(args),
        args.include_nested === true,
      );
    };
    // A list naming one object — two spellings of one name and type are
    // one — reads as the single call does.
    const named = new Set(
      objects.flatMap((o) =>
        o.object_name ? [objectKeyOf(o.object_name, o.object_type)] : [],
      ),
    );
    if (named.size < 2) return await oneByOne();
    return await withSequentialFallback<McpResult>(
      context,
      async () => {
        const read = objects.filter((o) => Boolean(o.object_name));
        const answered = await enhancementsInPhases(
          context,
          read.map((o) => ({ name: o.object_name, type: o.object_type })),
          options,
        );
        const results: McpResult[] = [];
        let at = 0;
        for (const o of objects) {
          const result = o.object_name
            ? answered[at++]
            : await enhancementsOf(context, single(o), shown);
          if (result === undefined) break;
          // A credential failure ends the list, as the sequential version
          // ends it: that answer alone.
          if (endsList(result)) return result;
          results.push(result);
        }
        return listAnswer(
          objects,
          results,
          levelOf(args),
          args.include_nested === true,
        );
      },
      oneByOne,
    );
  } catch (error) {
    return return_error(error);
  }
}
