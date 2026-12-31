import {
  atcDocuments,
  classExecutorDocuments,
  classTestRunnerDocuments,
  feedDocuments,
  profilerDocuments,
  programExecutorDocuments,
  serviceDocuments,
  utilDocuments,
} from '@mcp-abap-adt/adt-clients';
import type { IResultStrategy } from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  asItCame,
  atcRunStatus,
  atcStartedRun,
  atcSystemCheckVariant,
  atcWaitingRun,
  atcWorklistId,
  feedDescriptors,
  feedEntries,
  feedGatewayErrorDetail,
  feedGatewayErrors,
  feedSystemMessages,
  feedVariants,
  type IObjectVersion,
  objectVersions,
  profilerDbAccesses,
  profilerHitList,
  profilerStatements,
  profilerTraceEntries,
  traceSchedulingProfilerId,
  traceSchedulingRequests,
  traceSchedulingTypes,
  unitTestRunId,
  utilActivationRunId,
  utilNodeContents,
} from '../readings';
import type { XmlNode } from '../xml/node';
import {
  type AdtReading,
  rawOf,
  statusOnly,
  structured,
  verbatim,
} from './reading';
import { sqlPreview } from './sqlPreview';
import { whereUsedListReading } from './whereUsedList';

/**
 * A version feed read: the versions as adt-strategies reads them
 * (`objectVersions`) and the document as it came — the history at
 * `detail: 'raw'`.
 */
export interface VersionFeed {
  versions: IObjectVersion[];
  document: string;
}

/** The `versions` slot's reading: the typed list and its document. */
export function versionFeed(answer: IAdtWireResponse): VersionFeed {
  return { versions: objectVersions(answer), document: rawOf(answer) };
}

/**
 * What a strategy of the table reads an answer into: a reading of the
 * document (`verbatim`, `structured`, `statusOnly`), the text as it came
 * (`asItCame`), or the version feed (`versionFeed`: the list and its
 * document).
 */
type TableReading =
  | AdtReading<string | XmlNode | null | undefined>
  | string
  | VersionFeed;

/**
 * Which reading a result-set slot wants — keyed on the slot, because that is
 * what it depends on for roughly 300 of the 308 slots. 31 sets, 39 distinct
 * names.
 *
 *  - **the document is the answer** → `verbatim`. Source, metadata, a transport
 *    document. The tools carry metadata as a string inside their JSON and have
 *    never parsed it.
 *  - **named fields are promised** → `structured`. A check's messages, an
 *    activation's verdict, a deletion's `isDeleted`, a validation's verdict.
 *  - **there is no body** → `statusOnly`. A successful write answers 200 with
 *    zero bytes. It still carries `raw` and `status`, so `detail: 'raw'` is
 *    answerable and `terseWrite` has a status to read.
 *
 * **Two named exceptions to the slot-name premise, found in review.**
 *
 * `created` is `verbatim`, not `statusOnly`: `create-class--01-oo-classes` is
 * the zero-byte case the name suggests, but `create-domain--01-ddic-domains`
 * (1878 bytes of `doma:domain`) and `create-dataelement--01-ddic-dataelements`
 * (1345 bytes) prove a DDIC create answers a document. `verbatim` carries
 * `raw` and `status` both, so a zero-byte create is unaffected — `raw` is `''`
 * and `terseWrite(value, status)` still has its status — while a DDIC create
 * stops losing the document it was sent. `updated`, `metadataUpdated` and
 * `written` stay `statusOnly`: every write fixture in the corpus
 * (`update-source-success--02-update-source`, `--03-unlock`,
 * `unlock-success--01-unlock`) is a zero-byte body, and nothing in the corpus
 * shows otherwise.
 *
 * `utilDocuments.activation` and `classTestRunnerDocuments.run` are NOT in this
 * table — they are named in `resultsFor`'s keep-list at their call sites
 * instead, because the reading they need looks at `answer.headers`, and none
 * of `verbatim`, `structured` or `statusOnly` looks anywhere but
 * `answer.data`. `/activation/runs` and `/abapunit/runs` both answer with the
 * run id only in `Location` (`unittest-run-passing--01-abapunit-runs` is a
 * 0-byte body, status 201, id only in `location`), and `getActivationRun`,
 * `getActivationResults` and a run's own follow-up calls have no other way to
 * reach it. Read every slot of both sets before assuming a third one needs
 * the same treatment — `search`, `types`, `node`, `inactive`, `status` and
 * `result` in those two sets all read only `answer.data` and are unaffected.
 */
// `satisfies`, never a `: Record<string, IResultStrategy<TableReading>>`
// annotation — the annotation is what erased every slot's type to its
// constraint and made `resultsFor` return its input type untouched.
// `satisfies` checks the same shape (every value is an
// `IResultStrategy<TableReading>`) without
// widening a single one of them: `READING_BY_SLOT.source` stays the literal
// type of `verbatim`, `(answer) => AdtReading<string>`, which is what makes
// the mapped type below able to answer it back per slot. The package's own
// `core/class/types.d.ts` documents the identical rule above `classDocuments`.
export const READING_BY_SLOT = {
  source: verbatim,
  sourceDocument: verbatim,
  metadata: verbatim,
  transport: verbatim,
  include: verbatim,
  read: verbatim,
  created: verbatim,

  updated: statusOnly,
  metadataUpdated: statusOnly,
  written: statusOnly,

  check: structured,
  cdsCheck: structured,
  // The CDS test-doubles check moved from the unit-test handler's `cdsCheck`
  // to the DDL set in adt-clients 24; it reads the same answer.
  testDoubles: structured,
  activation: structured,
  // Arrived with adt-clients 45.0.0, on `getUtils().activateObjects`: the
  // synchronous group activation answers the same document a single object's
  // activation does (`chkl:messages`, `ioc:inactiveObjects`, or nothing), so
  // it is read the same way, and `terseActivation` projects it.
  objectActivation: structured,
  validation: structured,
  deletion: structured,
  deleted: structured,
  deletionCheck: structured,
  classification: structured,
  generation: structured,
  publication: structured,
  odata: structured,
  bindingTypes: structured,
  list: structured,
  // `AdtRequest.searchConfigurations()`'s slot: no tool reads the saved
  // transport searches (`ListTransports` lists by user, adt-clients 45.5.3),
  // and the slot keeps a reading because the table declares one per slot.
  searchConfigurations: structured,
  search: structured,
  whereUsed: structured,
  whereUsedScope: structured,
  folders: structured,
  types: structured,
  node: structured,
  objectStructure: structured,
  inactive: structured,
  results: structured,
  result: structured,
  run: structured,
  status: structured,
  query: structured,
  columns: structured,
  contents: structured,
  discovery: structured,

  // Arrived with adt-clients 20.0.0, on the four user actions a request's
  // object list answers to and the reading that lists it.
  //
  // The three echo documents get `structured` because that is what they are:
  // the server repeats the object it was asked about and says nothing else.
  // **A `200` from `removedObject` is not evidence a removal happened** —
  // measured on an on-premise system, an entry asked for without a position
  // echoed back exactly the same way while staying on the task. What settles
  // it is `actionLog` or a re-read through `objects`, which is why all four
  // are here rather than one of them standing in for the rest.
  removedObject: structured,
  addedObject: structured,
  createdTask: structured,
  actionLog: structured,
  // `objects` is stamped `structured` like its neighbours, and that is what
  // `ReadTransportObjects` reads (plain `resultsFor(transportDocuments)`): it
  // walks the parse for each entry's `tm:position` and the task it is on,
  // which adt-strategies' `transportObjectEntries` does not answer (no task
  // number, and a request's `tm:all_objects` read beside its tasks' entries,
  // every object twice). `CreateTransport` passes a reading of its own for
  // the slot (`firstTaskOf`, over `transportTree`).
  objects: structured,
  // Arrived with adt-clients 22.0.0, on `changeTaskType`. `structured` for the
  // same reason the echoes above are: the answer is the task document read
  // back, and a `200` says the request was accepted, not that the type is now
  // what was asked for — a re-read through `objects` or the request listing is
  // what settles that. Measured on BTP ABAP: a task is born `Unclassified`,
  // `tm:type` on the creating call is ignored, and CTS also assigns a type on
  // its own when the first object lands.
  taskTypeChanged: structured,
  // Arrived with adt-clients 30.0.0, on `sortAndCompress` and `moveObjects`
  // (the shipped reading of both is `rawDocument`). Measured on premise
  // (BASIS 816, 2026-10-12): *Sort and compress* answers `200` with an empty
  // body — `statusOnly`, like the other writes that answer nothing — and
  // *Move Objects* echoes the entries it was sent under the source's number —
  // `structured`, like the echoes above. Neither answer is evidence of the
  // change: a re-read through `objects` is what settles it.
  sortedAndCompressed: statusOnly,
  movedObjects: structured,

  // Arrived with adt-clients 23.0.0 in every versionable type's set. The
  // library stopped reading them (MIGRATION-23 §4): `versions` is the feed as
  // it came unless a reading is given, so the list is `objectVersions`'
  // (`IObjectVersion[]`, what `getVersions` answered in 22.x) beside the
  // document (`versionFeed`, for `detail: 'raw'`), and a version's
  // source is the text as it came — `asItCame`, the 22.x default. Without
  // them `resultsFor` threw for every versionable type's set, which is nearly
  // every handler here.
  versions: versionFeed,
  versionSource: asItCame,

  // Arrived with adt-clients 23.0.0, when the runtime, executor, abapGit and
  // feature-toggle implementations took result sets. What the tools read
  // through them is not these: `ourAtc`, `ourProfiler`, `ourFeeds`,
  // `ourClassExecutor` and `ourProgramExecutor` below carry the readings
  // adt-strategies ships for them. The table names a generic reading per slot
  // so that a `resultsFor` over one of those sets gets something rather than
  // a throw — `structured` for a document, `verbatim` for a bare text id, and
  // `statusOnly` where the answer is a header and an empty body.
  checkVariant: structured,
  worklist: verbatim,
  startedRun: structured,
  waitingRun: structured,
  runStatus: structured,
  findings: structured,
  // #497: the load into a worklist answers an empty body; an object set is
  // a worklist document.
  loadedResult: statusOnly,
  objectSet: structured,
  resultList: structured,
  checkFailures: structured,
  executionLog: structured,
  hitlist: structured,
  statements: structured,
  dbAccesses: structured,
  requests: structured,
  scheduled: statusOnly,
  feeds: structured,
  variants: structured,
  entries: structured,
  systemMessages: structured,
  gatewayErrors: structured,
  gatewayErrorDetail: structured,
  dump: verbatim,
  error: structured,
  message: structured,
  object: structured,
  graph: structured,
  trace: structured,
  records: structured,
  recordContent: structured,
  activations: structured,
  state: structured,
  directory: structured,
  linked: structured,
  pulled: structured,
  unlinked: structured,
  repos: structured,
  errorLog: structured,
  externalRepo: structured,
  switched: structured,
  runtimeState: structured,
  checkState: structured,

  // Arrived with adt-clients 26.1.0 (`listCheckVariants`): a
  // `nameditem:namedItemList`.
  checkVariants: structured,

  // Arrived with adt-clients 50.1.0, on the ATC check catalogue
  // (`atcCheckCatalogueDocuments`), which `GetATCChecks` reads through a set
  // of its own: the document as it came, the set's own shipped reading
  // (`checkDefaults` answers JSON).
  formTemplate: verbatim,
  checkDefaults: verbatim,

  // Arrived with adt-clients 26.0.0: the ABAP and AMDP debuggers and memory
  // snapshots. Generic readings so a `resultsFor` over their sets gets
  // something rather than a throw; the debugger tools read through their own.
  // Every ABAP debugger answer is a document except the deletes, the cursor
  // move and the termination, which answer nothing to read (`done`). The AMDP
  // start answers the debugger id in `Location` and the database session in
  // the body, a command only a request id in `Location`.
  breakpoints: structured,
  listener: structured,
  attach: structured,
  stack: structured,
  variables: structured,
  step: structured,
  done: statusOnly,
  watchpoints: structured,
  memory: structured,
  started: verbatim,
  events: structured,
  command: statusOnly,
  preview: structured,
  snapshot: structured,
  overview: structured,
  rankingList: structured,
  children: structured,
  references: structured,

  // Arrived with adt-clients 29.0.0, on `setDebuggerSettings`: the settings'
  // confirmation, a document like its neighbour `memory`. The debugger tools
  // read through their own.
  settings: structured,

  // Arrived with adt-clients 32.0.0 on the class, program, function group and
  // include sets: a host's enhancement elements and options. Each answers an
  // XML document, read by the tool itself (`GetEnhancements`), so the
  // document is the answer.
  enhancementElements: verbatim,
  enhancementOptions: verbatim,

  // Arrived with adt-clients 40.1.0, on the include set: its main programs, an
  // `adtcore:objectReferences` document read by the tool itself
  // (`GetMainPrograms`), so the document is the answer.
  mainPrograms: verbatim,

  // Arrived with adt-clients 37.0.0, on `getObjectProperties`: an
  // `opr:objectProperties` document — the object and its facets
  // (application component, package chain). `GetTransaction` reads it.
  objectProperties: structured,

  // Arrived with adt-clients 49.0.0 on the util set (`getObjectOutline`,
  // `getNavigationTarget`, interfaces-adt 34.0.0): `utilDocuments` names
  // both, so a `resultsFor(utilDocuments)` needs a reading for each: the
  // document. `ourUtils` keeps the shipped `rawDocument` for both.
  objectOutline: verbatim,
  navigationTarget: verbatim,

  // Arrived with adt-clients 49.0.0 on the keyword documentation set
  // (`getKeywordDocumentation()`, #404's tools): the topic and position
  // reads, each the document as it came.
  topic: verbatim,
  position: verbatim,

  // Arrived with adt-clients 49.5.0 on the Adobe form set
  // (`adobeFormDocuments`, `SFPF/5F`): `readLayout` and `updateLayout` run
  // the form's server-driven `download` / `upload` action, and each answers
  // that action's `actions:actionResult` whole — for a read, the XDP inside
  // it, encoded, which reading out is the caller's. The document is the
  // answer for both, like `created`'s: `verbatim` keeps `raw` and `status`,
  // so an update still has its status. `GetAdobeForm` reads the XDP out
  // of it (`adobeFormFile.ts`).
  layout: verbatim,
  layoutUpdated: verbatim,

  // Arrived with adt-clients 49.6.0 on the same set (2026-12-25):
  // `readSchema` runs the form's `downloadxsd` action and answers its
  // `actions:actionResult` whole, like `layout`'s — `verbatim`. The set's
  // other two new slots, `updated` (the source write) and `metadataUpdated`
  // (the metadata write), are the shared ones above (`statusOnly`), read as
  // every other set's. `GetAdobeForm` reads the XSD out of it
  // (`adobeFormFile.ts`).
  schema: verbatim,
} satisfies Record<string, IResultStrategy<TableReading>>;

/**
 * What `resultsFor` answers for one slot that is NOT in the keep-list: the
 * table's own reading if it declares the slot's name, `never` otherwise —
 * matching the throw `resultsFor` raises at runtime for exactly that slot.
 * `never` rather than `IResultStrategy<unknown>` because the whole point of
 * the exercise is that a caller of a slot the table does not know should not
 * type-check quietly; it should fail to compile, the same way it fails to run.
 */
type SlotReading<P extends PropertyKey> = P extends keyof typeof READING_BY_SLOT
  ? (typeof READING_BY_SLOT)[P]
  : never;

/**
 * Stamp the table over a shipped result set, keeping that set's own keys.
 *
 * `keep` names the slots to leave exactly as the shipped set has them —
 * for the rare slot whose shipped reading sees something none of `verbatim`,
 * `structured` or `statusOnly` can: a header, not the body. `activation` on
 * `utilDocuments` and `run` on the ABAP Unit runner documents are the two known cases;
 * see the exceptions documented on `READING_BY_SLOT` above.
 *
 * **The return type is a per-slot map, not `R`.** `K` is a `const` type
 * parameter so a call site's `keep` array is known at the type level as the
 * literal slots it names, not widened to `(keyof R)[]` — that is what lets a
 * kept slot answer `R[P]` (the shipped strategy's own type) while every other
 * slot answers `SlotReading<P>` (the table's). Returning `R` here — the bug
 * this function shipped with — typed every slot as the shipped strategy's
 * type even where the runtime had swapped it for `verbatim`/`structured`/
 * `statusOnly`, so `getClass(resultsFor(classDocuments)).read(...)` type
 * checked as answering `string` when it actually answers `AdtReading<string>`.
 */
export function resultsFor<
  R extends Readonly<Record<string, object>>,
  const K extends readonly (keyof R)[] = [],
>(
  shipped: R,
  keep?: K,
): { [P in keyof R]: P extends K[number] ? R[P] : SlotReading<P> };
// The signature above is the contract; TypeScript cannot follow a mapped
// type through an object built slot by slot, so the body is checked against
// this wider one (an overload, not an assertion).
export function resultsFor(
  shipped: Readonly<Record<string, object>>,
  keep: readonly PropertyKey[] = [],
): Record<string, object> {
  const kept = new Set<PropertyKey>(keep);
  const out: Record<string, object> = {};
  const table: Readonly<Record<string, object>> = READING_BY_SLOT;
  for (const slot of Object.keys(shipped)) {
    if (kept.has(slot)) {
      out[slot] = shipped[slot];
      continue;
    }
    const reading = table[slot];
    if (reading === undefined) {
      throw new Error(`resultsFor: no reading declared for the slot "${slot}"`);
    }
    out[slot] = reading;
  }
  return out;
}

/**
 * The util set, its node reading adt-strategies' `utilNodeContents` (0.28.1:
 * descriptions, incomplete objects and the nodes SAP could not load kept).
 * `activation` is kept as shipped: `activationRunId` reads
 * the `Location` header a started activation run answers with, which is not a
 * question `structured` (the table's default for the slot name `activation`)
 * can even see.
 */
export const ourUtils = {
  // `objectOutline` and `navigationTarget` as shipped (adt-clients 49.0.0,
  // `rawDocument`): `GetObjectOutline` reads the document as it came, as it
  // did before the slot existed.
  ...resultsFor(utilDocuments, [
    'activation',
    'objectOutline',
    'navigationTarget',
  ]),
  // adt-clients 23 ships the document for `activation`; the run id is a
  // reading now, and `utilActivationRunId` is the one that looks at the
  // `Location` header (MIGRATION-23 §4).
  activation: utilActivationRunId,
  // One level of the repository tree as adt-strategies reads it (0.28.1):
  // complete and incomplete objects, the nodes SAP could not load.
  node: utilNodeContents,
  // `query` for the same reason as `node`: the generic `structured` parse has
  // never carried `dataPreview:columns` or `dataPreview:data` in its
  // repeatable list, so a preview read through it collapses a column's cells
  // into one. `GetSqlQuery` worked around that by projecting `reading.raw`
  // and running a regular expression over it inside the handler — which is
  // where a defect that silently reordered a caller's rows sat through the
  // whole migration. `sqlPreview` is that parse, in the place a parse
  // belongs.
  query: sqlPreview,
  // `GetTableContents` reads the same `/datapreview/freestyle` document
  // through a different slot, and carried the same regular expression.
  contents: sqlPreview,
  // The where-used scope is a document to edit, not a parse to read:
  // `modifyWhereUsedScope` edits its text and `whereUsedScopeTypesOf` reads
  // the types out of it, so the structured parse was thrown away.
  whereUsedScope: verbatim,
  // The where-used list as adt-strategies reads it (0.28.0), in the fields
  // the tools answer, with its document.
  whereUsed: whereUsedListReading,
};

/**
 * The service-binding set of the reads (`ListServiceBindingTypes`,
 * `GetServiceBindingPreviewUrl`): the binding types and the service group are
 * read as their documents — the tools answer the types' text in the format
 * asked, and the preview URL reads the group's category URLs out of its text.
 */
export const ourServiceBindingReads = {
  ...resultsFor(serviceDocuments),
  bindingTypes: verbatim,
  odata: verbatim,
};

/**
 * The service-binding set of `CreateServiceBinding`: the service group read
 * after the activation is a check — a refusal is answered, a success only
 * says it was readable, and the answer is the create's own.
 */
export const ourServiceBindingWrites = {
  ...resultsFor(serviceDocuments),
  odata: statusOnly,
};

/**
 * The unit-test set, kept as shipped. `run` is kept as shipped because
 * `runId` reads the `Location` header a started run answers with, which is
 * not a question any of `verbatim`, `structured` or `statusOnly` can see —
 * the same reason `ourUtils` keeps `activation`. A later task that calls
 * `getUnitTest`/`getCdsUnitTest` imports this instead of re-deriving the
 * exception: `getClass(resultsFor(classDocuments))`'s pattern, applied to
 * the runner documents without a keep-list, would silently discard the run id
 * again.
 */
export const ourUnitTest = {
  // Every ABAP Unit runner in adt-clients 24 shares this one result set; the
  // class runner's name for it is as good as any.
  ...resultsFor(classTestRunnerDocuments, ['run']),
  // adt-clients 23 ships the document for `run`; the id is in a header, and
  // `unitTestRunId` reads it (MIGRATION-23 §6).
  run: unitTestRunId,
};

/**
 * The ATC set with the readings adt-clients 22 applied by default and 23 moved
 * to adt-strategies (MIGRATION-23 §9): the system's check variant and the
 * worklist id as text, a started run's id, a waited run's finding stats, and a
 * run's status. `findings` stays the document — `parseAtcWorklist` reads it.
 */
export const ourAtc = {
  ...atcDocuments,
  // The documents as text, a `Buffer` body as its UTF-8 (`verbatim` over
  // our `rawOf`), never its numbers (Codex round 7).
  findings: verbatimText,
  result: verbatimText,
  // adt-clients 50: a stored result loaded into a worklist (an empty body),
  // and one object set of the worklist, as GetATCResult reads them (#497).
  loadedResult: verbatimText,
  objectSet: verbatimText,
  checkVariant: atcSystemCheckVariant,
  worklist: atcWorklistId,
  startedRun: atcStartedRun,
  waitingRun: atcWaitingRun,
  runStatus: atcRunStatus,
};

/** A document as text: the body as our `rawOf` reads it. */
function verbatimText(answer: IAdtWireResponse): string {
  return rawOf(answer);
}

/**
 * The profiler set with the readings adt-clients 22 applied by default
 * (MIGRATION-23 §9): the trace list as entries, and each trace view parsed.
 * The trace tools answer the parsed views.
 */
export const ourProfiler = {
  ...profilerDocuments,
  list: profilerTraceEntries,
  hitlist: profilerHitList,
  statements: profilerStatements,
  dbAccesses: profilerDbAccesses,
};

/**
 * The executors' trace scheduling, read as in adt-clients 22: `scheduleTrace`
 * answers the profiler id that `runWithProfiler` takes (MIGRATION-23 §9).
 * `run` stays the output text it always was.
 */
const traceScheduling = {
  types: traceSchedulingTypes,
  requests: traceSchedulingRequests,
  scheduled: traceSchedulingProfilerId,
};
export const ourClassExecutor = {
  ...classExecutorDocuments,
  ...traceScheduling,
  run: classRunOutput,
};

/**
 * A class run's console output as the class wrote it. Measured on premise
 * (SAP_BASIS 816, 2026-12-14, raw body): `POST /sap/bc/adt/oo/classrun/{name}`
 * answers `text/plain` with every `&` the class wrote sent as `&amp;`, and
 * nothing else escaped — `<`, `>`, `"` and `'` arrive as written, and a
 * written `&amp;` arrives as `&amp;amp;`. adt-clients answers the body as it
 * came (`classExecutorDocuments.run` is `rawDocument`); reading it is ours.
 * Both runs read through it: the plain one and the one under the profiler.
 */
export function classRunOutput(answer: IAdtWireResponse): string {
  return decodeClassRunAmpersands(rawOf(answer));
}

/**
 * Each `&amp;` is one `&`, read left to right: `&amp;amp;` is the `&amp;`
 * the class wrote. Nothing else is touched, because SAP escapes nothing else.
 */
export function decodeClassRunAmpersands(text: string): string {
  return text.split('&amp;').join('&');
}
export const ourProgramExecutor = {
  ...programExecutorDocuments,
  ...traceScheduling,
};

/**
 * The feed set with the readings adt-clients 22 applied by default
 * (MIGRATION-23 §9). `RuntimeListFeeds`' variants are not `feedVariants`:
 * on premise `/feeds/variants` answers an empty body, and the variants are read
 * out of the feed list instead (`feedVariantsOf`).
 */
export const ourFeeds = {
  ...feedDocuments,
  feeds: feedDescriptors,
  variants: feedVariants,
  entries: feedEntries,
  systemMessages: feedSystemMessages,
  gatewayErrors: feedGatewayErrors,
  gatewayErrorDetail: feedGatewayErrorDetail,
};
