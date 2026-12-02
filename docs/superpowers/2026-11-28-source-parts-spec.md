# Spec: source code read whole or in parts

The design is `docs/architecture/SOURCE_PARTS.md` (§n refers to it). This spec fixes the contracts,
the behaviour per package, the tests and the documents, so nothing is left to invent at
implementation. Packages are listed by repository. Across repositories a package is published
to the registry before a package of another repository builds against it. Inside
mcp-abap-adt-clients, its packages are workspace-linked to each other during development and up
to the release, and are published together, in dependency order (spec §7 gives the gates).

**Scope.** Reads in parts (an outline view, a part, a partial update) are for ABAP source: classes,
interfaces, programs, includes, function groups and function modules. CDS (DDL, DCL, DDLX),
behavior definitions and the other non-ABAP sources are **read whole only**: no outline view, no
`GetSourcePart`, no `UpdateSourcePart`, no `edits` for them. `part: "size"` stays for every
source, CDS included (spec §5.2).

**What size saves.** Measured on premise (the owner, 2026-11-29): SAP gives no size without the
body. The object's metadata has no size attribute; `HEAD` on `…/source/main` answers `400`; the
GET handlers (`CL_SEDI_ADT_RES_SOURCE`, and `CL_DDIC_ADT_RES_DDLS` through
`CL_WB_ADT_PLUGIN_RESOURCE`) read no size or range parameter. So `part: "size"` reads the whole
source from SAP and answers only its size: it saves the model's context, not SAP's work.

Conventions for every test below:

- Unit tests run without SAP. Live tests state where they run (`available_in` and the system
  kind) and skip elsewhere with their reason. Spec §6 is the matrix.
- A test meant to protect a rule is proven load-bearing: the rule is broken on purpose, the test
  goes red, the change is reverted.
- A **recording connection** is an `IAbapConnection` test double that answers from recorded SAP
  answers and keeps the trace of every request (method, URL, query, headers, body, stateful or
  not). "Trace" below means that list.

## 1. The contracts

Each contract lives in the package that accepts it (adt-clients' decision 17). An optional field a
consumer sets is `?: T | undefined`.

### 1.1 `@mcp-abap-adt/interfaces-adt`

```ts
/** The kinds SAP serves an outline for (measured). */
type AdtOutlineCode = 'CLAS/OC' | 'INTF/OI' | 'PROG/P' | 'PROG/I' | 'FUGR/F';

interface IAdtObjectOutlineReadable<R> {
  getObjectOutline<E extends IAdtError>(
    objectType: AdtOutlineCode, objectName: string,
    options: { version?: AdtReadVersion | undefined; accept?: string | undefined }
      & IAdtAnalyseOptions<E> & { analyse: IAnalyse<E> },
  ): Promise<IAdtResponse<R, E | IAdtError>>;
  getObjectOutline(
    objectType: AdtOutlineCode, objectName: string,
    options?: { version?: AdtReadVersion | undefined; accept?: string | undefined }
      & IAdtAnalyseOptions<IAdtError>,
  ): Promise<IAdtResponse<R, IAdtError>>;
}

/** The discovery template's parameters: `navigation/target{?uri,filter,fullname}`. */
interface IAdtNavigationTargetOptions {
  filter?: string | undefined;
  fullname?: string | undefined;
  accept?: string | undefined;
  /**
   * The source the navigation starts in, sent as the request's `text/plain` body: SAP's handler
   * reads it as `source_code` (design §2, 2026-11-29). Absent: no body.
   */
  source?: string | undefined;
}

interface IAdtNavigationTargetReadable<R> {
  getNavigationTarget<E extends IAdtError>(
    uri: string,
    options: IAdtNavigationTargetOptions & IAdtAnalyseOptions<E> & { analyse: IAnalyse<E> },
  ): Promise<IAdtResponse<R, E | IAdtError>>;
  getNavigationTarget(
    uri: string, options?: IAdtNavigationTargetOptions & IAdtAnalyseOptions<IAdtError>,
  ): Promise<IAdtResponse<R, IAdtError>>;
}
```

`IUtilResults` gains the slots `objectOutline` and `navigationTarget`. Nothing else; no logic.

### 1.2 `@mcp-abap-adt/adt-strategies`

```ts
/** What a navigation answer says. */
interface INavigationTarget {
  /** The reference's URI before `#`: the include the start is in. */
  include: string;
  /** `start` of the `#start=l,c` fragment: line from 1, column from 0. */
  start: IOutlinePoint;
}
/** No `adtcore:objectReference`, or one without a readable `start`, reads as `undefined`. */
declare const readNavigationTarget: IResultStrategy<INavigationTarget | undefined>;
```

### 1.3 `@mcp-abap-adt/adt-code-analyzer`

```ts
/** The object a call is about. */
type SourceObject =
  | { type: 'CLAS/OC' | 'INTF/OI' | 'PROG/P' | 'PROG/I' | 'FUGR/F'; name: string }
  | { type: 'FUGR/FF'; name: string; group: string };

type Side = 'definition' | 'implementation';

/** Design §5.0: names exactly one element. */
interface FullAddress {
  include: string;            // the part's one include, its unit (spec §4.1, "One include")
  type: string;               // adtcore:type
  name: string;               // adtcore:name
  scope: readonly string[];   // enclosing names, outermost first
  side: Side;
  /** An event handler only (spec §2.1): its place among the handlers of that event in `include`, from 1. */
  occurrence?: number | undefined;
}
/** Resolved only when exactly one readable element matches. */
type ShortAddress = Pick<FullAddress, 'type' | 'name'>
  & Partial<Omit<FullAddress, 'type' | 'name'>>;
type Target = { address: FullAddress } | { address: ShortAddress } | { ref: string };

interface OutlineElement {
  type: string; name: string; scope: readonly string[]; include: string;
  lines?: { first: number; last: number } | undefined;   // class and interface only
  readable: boolean;
  /** Why an element is not a part (absent on parts and on a provisional local method). */
  informational?: { reason: 'informational' | 'abbreviated_name' | 'duplicate_address' } | undefined;
  address?: FullAddress | undefined;  // readable and canonical only
  ref?: string | undefined;           // with `address` only
  /**
   * A local method's address before `resolve` (spec §4.1, "One include"): its include is the
   * link's, not yet the one SAP names. Internal to the analyzer: such an element carries no
   * `address` and no `ref`, `part` and the write path take no provisional address, and only
   * `resolve` (or `interfaces`) turns it into a canonical one.
   */
  provisional?: FullAddress | undefined;
}
interface SourceOutline {
  document: string;                   // SAP's outline as it came
  tree: IObjectOutline;               // readObjectOutline
  elements: readonly OutlineElement[];
}

type Shares = 'none' | 'line' | 'statement';
interface LocatedPart {
  address: FullAddress;
  include: string;
  text: string;                       // the include's whole text as read (or as given)
  etag?: string | undefined;          // the read's `etag` header, where SAP sent one
  firstLine: number; lastLine: number;
  columns?: { start: number; end: number } | undefined;
  shares: Shares;
}

/** A short-form candidate that dropped out of resolution (spec §1.4 `resolve`), as `not_found` carries it. */
interface DroppedCandidate { address: FullAddress; answer: AnalyzerRefusal | SapAnswer }

/** A refusal of the analyzer's own (spec §1.5). */
type AnalyzerRefusal = { kind: 'refusal'; refusal: SourcePartRefusal };
/**
 * Declared by spec §1.5's table and nowhere else: one member per analyzer code, discriminated on
 * `code`, its payload exactly the fields that row lists (lib's codes form lib's own union from
 * the same table). Plan task 4.2 writes it from the table; a typecheck holds them equal.
 */
// type SourcePartRefusal: the union of spec §1.5's analyzer rows, written by plan task 4.2.
/** SAP refused a member's request: that member's failure, unchanged. */
type SapAnswer = { kind: 'sap'; error: IAdtError };
type Located<T> = { kind: 'ok'; value: T } | AnalyzerRefusal | SapAnswer;

/** What the analyzer calls, built over a connection it chooses. */
interface AnalyzerMembers {
  outline: IAdtObjectOutlineReadable<string>;          // rawDocument
  navigation: IAdtNavigationTargetReadable<string>;    // rawDocument
  sources: IncludeReaders;                             // wireItself: text and headers
}
type AnalyzerMembersFactory = (connection: IAbapConnection) => AnalyzerMembers;

interface BlockEndScanner {
  /**
   * The block that opens at `start` in `text`: the identity check against `address`, the end
   * derived from `text` (never taken from SAP), the boundary check. `sapEnd` is SAP's end where
   * it gave one (class, interface): a derived end on another line is `end_mismatch`.
   */
  locate(text: string, start: IOutlinePoint, address: FullAddress, sapEnd?: IOutlinePoint):
    | { kind: 'ok'; firstLine: number; lastLine: number; shares: Shares }
    | AnalyzerRefusal;
  /** Where an insert goes in `text`, for a container already located (spec §8.2). */
  anchors(text: string, container: ContainerBlock, element: InsertElement):
    | { kind: 'ok'; anchors: InsertAnchors } | AnalyzerRefusal;
  /**
   * The opening statement of the form or module that opens at `start` (spec §1.4, `interfaces`): the identity
   * check against `address`, then the statement's extent up to its closing period.
   */
  statement(text: string, start: IOutlinePoint, address: FullAddress):
    | { kind: 'ok'; start: IOutlinePoint; end: IOutlinePoint }   // end: after the period
    | AnalyzerRefusal;
  /**
   * The handler `address` names in `text`, the include the outline names for it (spec §2.1):
   * the `address.occurrence`-th handler of that event there, found by its statement, never
   * navigated; its end and its boundary check as any block's. `outlineCount` is how many
   * handlers of that event the outline lists in that include.
   */
  handler(text: string, address: FullAddress, outlineCount: number, getHandlers: GetHandlers):
    | { kind: 'ok'; firstLine: number; lastLine: number; shares: Shares }
    | AnalyzerRefusal;
}

/** Spec §2.1: the outline's `PE` names that begin with `GET`, exactly as SAP writes them. */
type GetHandlers = readonly string[];

/** Spec §1.4 `interfaces`: how an element is called, without reading it. */
type ElementInterface =
  | { kind: 'statement'; include: string;                      // form, module
      firstLine: number; lastLine: number; text: string }      // text: keyword through period
  | { kind: 'definition'; part: LocatedPart }                  // spec §1.4's `interfaces` table
/** Each text once: elements that share a definition (the methods of one local class) name the same entry. */
interface InterfaceAnswer {
  entries: readonly { id: number; interface: Located<ElementInterface> }[];
  /** One per element asked that has an interface (events, function modules: absent). */
  elements: readonly {
    index: number;                     // into the `elements` given
    /** Readable elements only (a local method's canonical, spec §4.1 `resolve`); a `PNM` has none. */
    address?: Located<{ address: FullAddress; ref: string }> | undefined;
    entry: number;
  }[];
}
/** Spec §4.1, `resolve`: a target made canonical. */
interface Resolved {
  target: Target; address: FullAddress; ref: string;
  /**
   * The navigation answer that resolved a provisional candidate: kept as its start, so `part`
   * does not navigate it again (design §4.5). Absent when no navigation was needed.
   */
  start?: INavigationTarget | undefined;
}

/** What an insert needs, all derived from the text the call works on. */
type InsertElement =
  | { type: 'form' | 'module' | 'event' | 'local_class' | 'local_interface'; name: string }
  | { type: 'method'; name: string; section?: 'public' | 'protected' | 'private' | undefined };
type ContainerBlock =
  | { kind: 'include' }
  | { kind: 'class'; definition: LocatedPart; implementation: LocatedPart }
  | { kind: 'interface'; definition: LocatedPart };
type InsertAnchors =
  | { kind: 'include'; afterLine: number }                      // the last statement's last line
  | { kind: 'class'; definitionAfterLine: number;               // the section's last statement
      implementationBeforeLine: number }                        // the ENDCLASS line
  | { kind: 'interface'; definitionBeforeLine: number };        // the ENDINTERFACE line

interface AdtCodeAnalyzerOptions {
  client: AnalyzerMembersFactory;
  connection: IAbapConnection;
  variant: 'onprem' | 'cloud';
  readings: { outline: typeof readObjectOutline; navigation: typeof readNavigationTarget };
  scanner: BlockEndScanner;
  logger?: ILogger | undefined;
}
```

`IncludeReaders` has one member per row of spec §2.2, each the `IAdtReadable<…, IAdtWireResponse,
…>` atom of that kind's accessor. The shipped `AdtCodeAnalyzer` satisfies lib's `CodeAnalyzer`
structurally; the package does not import lib.

### 1.4 mcp-abap-adt `lib`

```ts
/** One entry per call below; the requests of each are design §4.5's row for it. */
interface CodeAnalyzer {
  outline(object: SourceObject, options: { version: AdtReadVersion }):
    Promise<Located<SourceOutline>>;
  resolve(object: SourceObject, targets: readonly Target[], options: {
    version: AdtReadVersion; outline: SourceOutline;
  }): Promise<Located<readonly Located<Resolved>[]>>;
  part(object: SourceObject, targets: readonly Target[], options: {
    version: AdtReadVersion;
    source?: { include: string; text: string } | undefined;
    outline?: SourceOutline | undefined;
  }): Promise<Located<readonly Located<LocatedPart>[]>>;      // one inner per target, in order
  interfaces(object: SourceObject, elements: readonly OutlineElement[], options: {
    version: AdtReadVersion; outline: SourceOutline;
  }): Promise<Located<InterfaceAnswer>>;
  member(object: SourceObject, include: string, options: { outline: SourceOutline }):
    Located<{ include: string }>;
  insertion(object: SourceObject, container: InsertContainer, element: InsertElement, options: {
    source: { include: string; text: string }; outline: SourceOutline;
    /** The locked `part`'s results for this container's sides, as they came. */
    located: readonly Located<LocatedPart>[];
  }): Located<{ container: ContainerBlock; anchors: InsertAnchors }>;
}
type CodeAnalyzerFactory =
  (client: AnalyzerMembersFactory, connection: IAbapConnection) => CodeAnalyzer;

type InsertContainer =
  | { include: string }                                         // an include container
  | { address: FullAddress | ShortAddress } | { ref: string };  // class, local class, interface

// Edit and UpdateSourcePartArgs: the next minor's (§8).
type Edit =
  | { kind: 'replace'; target: Target; code: string }
  | { kind: 'insert'; container: InsertContainer;
      element: { type: 'form' | 'module' | 'event' | 'local_class' | 'local_interface'; name: string };
      code: string }
  | { kind: 'insert'; container: InsertContainer;                 // a class's method
      element: { type: 'method'; name: string };
      section: 'public' | 'protected' | 'private';
      definition: string; implementation: string }
  | { kind: 'insert'; container: InsertContainer;                 // an interface's method
      element: { type: 'method'; name: string };
      definition: string }
  | { kind: 'diff'; relative_to: 'element'; target: Target; diff: string }
  | { kind: 'diff'; relative_to: 'include'; include: string; diff: string };

interface UpdateSourcePartArgs {
  object: SourceObject;
  source_hash: string;
  etag?: string | undefined;
  transport_request?: string | undefined;
  edits: readonly Edit[];               // at least one
}
```

The schema enforces the two method shapes structurally: one with `section`, `definition` and
`implementation`, one with `definition` alone; any other combination is refused by the schema.
Which shape fits is known only once the container is resolved: a class container with the
interface shape, or an interface container with the class shape, is `insert_shape_mismatch`,
before anything is written.

#### The calls

Each entry: what it takes, what it answers, its requests (design §4.5's row for the call,
nothing else) and its refusals. A call-level refusal is the outer `Located`; a refusal of one
target or element is its own inner `Located`, beside the others' answers. SAP refusing the
envelope as a whole is always the call's `SapAnswer`, never a partial success.

**`outline(object, { version })`** → `Located<SourceOutline>`.
- Answers SAP's document, its tree (`readObjectOutline`) and `elements`: every element SAP lists,
  with its status from design §4.5's element-kind table. A part carries a canonical `address`
  and `ref` (a handler's with its `occurrence`, and the `ref`'s `handlers` count and `get_handlers`); a local method
  carries `provisional` and neither; an informational element carries neither (an abbreviated
  handler name is informational, `abbreviated_name`), each with its `informational.reason`.
  `scope` from the outline's nesting; two entries of one full address both `duplicate_address`
  (design §5.0).
- Requests: §4.5 `outline`. Refusals: SAP's (`SapAnswer`), call-level.

**`resolve(object, targets, { version, outline })`** → `Located<readonly Located<Resolved>[]>`.
- A `ref`: decoded (else `ref_invalid` `undecodable`), its `address.include` checked against
  the include shapes the object can hold (spec §4.1's `ref` encoding; else `ref_invalid`
  `foreign_include`). A full address and a decoded `ref`'s address are then **matched against
  the outline given** (a local method's canonical address against the provisional element of
  the same `type`, `name`, `scope`, `side`): no element of that address is `not_found`; an
  informational one is its refusal (as step (2) below); a part is resolved, a handler's count
  being the outline's, never the `ref`'s. With a matching element the address is returned as
  given (a local method's include is checked by its navigation in `part`).
- A target whose `type` is not a part kind (design §4.5's element-kind table: `PNM`, `PLE`, data,
  types, …) is `not_readable` `informational` by its type alone, before any request, on every
  path. Only an informational status the outline decides (`abbreviated_name`,
  `duplicate_address`) needs the outline.
- A short form, in this order: (1) every outline element (part, provisional or informational)
  whose `type`, `name`, `scope`, `side`, `occurrence` equal the fields given; none is
  `not_found`; (2) when every match is informational, that element's refusal: `not_readable`
  (`informational`, `abbreviated_name`), or `duplicate_address` for an element marked so; otherwise the informational matches drop; (3) each
  provisional candidate is navigated without a body and takes the include SAP names, its answer
  kept as `Resolved.start`; one SAP refuses drops out, its refusal kept; no source is read and
  no scanner runs; (4) a given `include` keeps the candidates whose canonical include equals it;
  (5) exactly one is resolved; none is `not_found` (carrying the dropped refusals in
  `dropped`); more than one is `ambiguous`, listing every canonical address.
- After resolution, two elements of the outline with one canonical address (two provisional
  local methods SAP placed at one address, or one beside a part) are both `duplicate_address`;
  no target resolves to them. To see it, every provisional element sharing a candidate's (or a
  full address's) `type`, `name`, `scope` and `side` is navigated with it, also when a filter or
  the short form left it out (design §4.5's `PLM` rows).
- Requests: §4.5 `resolve` (standalone); inside `part` and `interfaces` its navigations travel
  in that call's envelope.

**`part(object, targets, { version, source?, outline? })`** →
`Located<readonly Located<LocatedPart>[]>`.
- Each target is resolved as `resolve` does against the outline in use: the `outline` given (O
  under the lock: the locked write revalidates every address and `ref` against it, its handler
  counts O's) or the one this call reads; a read by `ref` alone uses no outline, so its address
  is taken as given and a handler's count is the `ref`'s. Then it is located by its kind's row of design §4.5's
  target table: a class's or interface's element at SAP's position; a form, module, local
  interface, local class or local method by navigation (a local class's definition first with
  its link include's source as the body, or `source.text` when given, and, when that answer's
  line is not `CLASS <name> DEFINITION`, once more without a body; the answer whose line is the
  definition is used, read from the include SAP names in it; neither: `start_mismatch` `side`; its
  `implementation` side by the same rule, the answer whose line is `CLASS <name> IMPLEMENTATION`); an event handler by
  `scanner.handler` with the call's `GetHandlers` (spec §2.1: the outline's, or a `ref`'s), never
  navigated, also by `ref`; a function module as its whole source. Every start then passes
  `scanner.locate`: identity, the end derived from the text, the boundary check.
- Per-target refusals: those of `resolve`; `not_readable` (or `duplicate_address`) for an
  informational element named by a full address (the outline names it so; a `ref` is issued for
  parts only);
  `start_mismatch` (`include` when the navigation answers another include than
  `address.include`, carrying `answered_include`, and no request follows; `include` also when
  `source` is given and the target's include differs from `source.include`; `side`, `type`,
  `name`, `scope`); `end_mismatch`; `bad_nesting`; `unbalanced`; `crosses_include`; `no_end`;
  `inside_macro`; `unlexable`; `include_unknown`; for a handler `event_not_found`,
  `event_count_mismatch`; SAP refusing one navigation or one include's source `GET`: the
  targets that needed it get that `SapAnswer`.
- Call-level: SAP refusing the outline or the envelope.
- Requests: §4.5 `part`. Its locked form (`source` and `outline` given) is the next minor's (§8).

**`interfaces(object, elements, { version, outline })`** → `Located<InterfaceAnswer>`.
- `elements` are the outline's own elements as the filters kept them, passed as they are.
- Per element, by kind:

  | Element | Its entry |
  |---|---|
  | form (`PU`), dialog module (`PM`) | `statement`: navigated; `scanner.statement` checks identity and finds the closing period; `text` the exact source from its first keyword through that period, comments, blanks and line ends inside kept |
  | local class (`PL`), local interface (`PN`) | `definition`: its `definition` part (a local class navigated with its link include's source as the body, a local interface without a body) |
  | local method (`PLM`) | its local class's `definition` entry, read also when the filter excluded the class; the method navigated without a body for its canonical address |
  | local interface method (`PNM`), informational | its local interface's `definition` entry, read also when the filter excluded the interface; the method never navigated, no address |
  | a global class's or interface's method | `definition`: its `definitionBlock` (SAP's position), the end derived, `shares` as for any part |
  | a method of a local class in a global class's local include | its local class's `definitionBlock` entry |
  | event handler, function module, any other informational element | no entry, no request |

- `InterfaceAnswer.elements`: one per element with an entry, by `index` into `elements`, its
  canonical `address` and `ref` for a part (none for a `PNM`), its `entry`. Two local methods
  that resolve to one canonical address both answer `duplicate_address` in `address`. Each text is one entry,
  named by every element that shares it.
- Per-element refusals: SAP refusing its navigation or its include's `GET` (`SapAnswer`); from
  locating a definition block or a statement: `start_mismatch`, `end_mismatch`, `bad_nesting`,
  `unbalanced`, `no_end`, `inside_macro`, `unlexable`, `include_unknown`; `duplicate_address`
  for two local methods resolving to one address. Call-level: SAP refusing the envelope.
- Requests: §4.5 `interfaces`; a call whose elements all have no entry makes none.

**`member(object, include, { outline })`** → `Located<{ include }>`. *(Next minor, §8.)*
- An include is a source of the object when, in the outline, it is the root's own source, the
  include of any element, or a listed include (`PROG/I`, `FUGR/I`) or module (`FUGR/FF`); a
  class's local include is the class's by its address; a function module's one source is itself.
- Refusal: `include_not_member`. Requests: none.

**`insertion(object, container, element, { source, outline, located })`** →
`Located<{ container, anchors }>`. *(Next minor, §8.)*
- `located` is the locked `part`'s inner results for the container's sides, as they came: an
  include container needs none; a class (global or local) both sides; an interface its
  definition.
- In this order: (1) a class whose one side located and whose other is `start_mismatch`
  `include` (answered in another include) is `spans_includes`, naming `source.include` and that
  refusal's `answered_include`, with no read of the other; any other refusal of a side is
  returned as it is; (2) the new name present in the container's scope of `outline` is
  `already_exists`; (3) `scanner.anchors`: `section_missing`, `shares_lines`.
- Requests: none.

### 1.5 Refusals

Every refusal is `{ code, message, …payload }`, a discriminated union on `code`. The message is
fixed words plus the payload's values, never SAP's text. It is answered as the tool's error answer
with the payload as fields.

| Code | Raised by | Payload |
|---|---|---|
| `not_found` | `resolve`, `part` | `target`, `dropped?: DroppedCandidate[]` (spec §1.3) |
| `ambiguous` | `resolve`, `part` | `target`, `matches: FullAddress[]` |
| `not_readable` | `outline` (status), `resolve`, `part` | `address` or `type`, `reason` (`informational` \| `abbreviated_name`) |
| `event_count_mismatch` | `part` | `address`, `include`, `outline_count`, `found_count` |
| `duplicate_address` | `outline` (status), `resolve`, `part`, `interfaces` | `address` |
| `ref_invalid` | `resolve`, `part` | `reason` (`undecodable` \| `foreign_include`) |
| `start_mismatch` | `part`, `interfaces` | `address`, `field` (`include` \| `type` \| `side` \| `name` \| `scope`), `line`, `answered_include?` (with `include`, when a navigation answered another include) |
| `end_mismatch` | `part`, `interfaces` | `address`, `sap_end_line`, `derived_end_line` |
| `include_not_member` | `member` | `include`, `object` |
| `bad_nesting` | `part`, `interfaces` | `address`, `line`, `statement` (its first keyword) |
| `unbalanced` | `part`, `interfaces` | `address`, `line`, `terminator` |
| `crosses_include` | `part` | `address`, `line` |
| `no_end` | `part`, `interfaces` | `address` |
| `inside_macro` | `part`, `interfaces` | `address`, `line` |
| `unlexable` | `part`, `interfaces` | `include`, `line` |
| `include_unknown` | `part`, `interfaces` | `include` (a link of no shape of spec §2.2) |
| `event_not_found` | `part` | `address`, `include` (no statement opening that event in the include the outline names) |
| `range_outside` | lib: `GetSourcePart` | `address`, `line_count` |
| `range_needs_one_target` | lib: `GetSourcePart` | `targets` (the count) |
| `range_with_size` | lib: each source read's `part: "size"` | — |
| `filter_without_parts` | lib: `GetObjectOutline` | `filters` (their names) |
| `targets_empty`, `edits_empty` | lib: `GetSourcePart`, `UpdateSourcePart` | — |
| `not_served_on_legacy` | lib: every new read on a stated legacy system (spec §5.7) | — |
| `edits_with_source` | lib: compact `HandlerUpdate` | — |
| `source_changed` | lib: `UpdateSourcePart` | `source_hash` (current), `etag?` (current), `reason` (`hash` \| `etag` \| `include_moved`) |
| `edits_span_includes` | lib: `UpdateSourcePart` | `includes: [string, string]` |
| `edits_overlap` | lib: `UpdateSourcePart` (merge) | `edits: [number, number]` (indexes) |
| `relative_to_required` | lib: `UpdateSourcePart` schema | — |
| `diff_malformed` | lib: `UpdateSourcePart` (diff parser) | `edit`, `hunk?`, `line`, `reason` (`header` \| `counts` \| `no_newline_marker` \| `new_start` \| `line_prefix`) |
| `hunk_mismatch` | lib: `UpdateSourcePart` (merge) | `edit`, `hunk`, `line` |
| `hunk_outside` | lib: `UpdateSourcePart` (merge) | `edit`, `hunk`, `element_lines` |
| `hunks_overlap`, `hunks_order` | lib: `UpdateSourcePart` (diff parser) | `edit`, `hunks: [number, number]` |
| `shares_lines` | lib: `UpdateSourcePart` (merge); `insertion` (anchors) | `address`, `shares` |
| `spans_includes` | `insertion` | `includes: [string, string]` |
| `section_missing` | `insertion` | `address`, `section` |
| `already_exists` | `insertion` | `address` |
| `not_writable` | lib: `UpdateSourcePart` | `include` |
| `insert_shape_mismatch` | lib: `UpdateSourcePart` | `container` (`class` \| `interface`), `edit` |

SAP's refusal of a member's request is the `SapAnswer`, and reaches the model as today's `answer()`
gives a member's failure: the response kept, SAP's message as SAP wrote it.

## 2. Shared tables

### 2.1 Event handlers (design §5.2, the `PE` row)

The code holds an event's **handler**, not the event: the event belongs to the runtime or to the
logical database attached to the report (the owner). A report or an include can hold any number
of handlers, several of one event among them (ABAP keyword documentation, *Event blocks*,
`ABENEVENT_BLOCKS`: except `AT SELECTION-SCREEN …` and `GET …`, an event block can be specified
several times). **Each handler is its own part.** SAP's outline lists each as its own entry, the
same name and link each time (measured onprem 2026-11-29, design §2).

**The statements that open a handler**, a closed list from the keyword documentation's event
keywords, compared case-insensitively by their leading tokens:

| Leading tokens | Opens a handler |
|---|---|
| `LOAD-OF-PROGRAM` | yes |
| `INITIALIZATION` | yes |
| `AT SELECTION-SCREEN`, alone or with `OUTPUT`, `ON …`, `ON END OF …`, `ON BLOCK …`, `ON RADIOBUTTON GROUP …`, `ON HELP-REQUEST FOR …`, `ON VALUE-REQUEST FOR …`, `ON EXIT-COMMAND` | yes |
| `START-OF-SELECTION` | yes |
| `END-OF-SELECTION` | yes |
| `TOP-OF-PAGE`, alone or with `DURING LINE-SELECTION` | yes |
| `END-OF-PAGE` | yes |
| `AT LINE-SELECTION` | yes |
| `AT USER-COMMAND` | yes |
| `AT PF<nn>` (`PF` followed by digits only) | yes |
| `GET <node> [LATE] [FIELDS f1 f2 …]` (`ABAPGET-`: a logical database event) | yes, only for a `<node>` the outline names (the `GET` rule below) |
| `AT` with anything else (`AT FIRST`, `AT NEW`, `AT END OF`, `AT LAST`) | no: a control level in a loop |

**The `GET` rule.** A `GET <node>` is a handler only where SAP's outline names that handler
(measured onprem 2026-11-29, design §2: logical-database reports list `GET PERNR`, `GET PAYROLL`,
`GET LFA1` among their `PE` events, our test program with none lists no `GET`; the
logical-database attribute of a program's metadata is set on programs with none, so it decides
nothing and is not read). A call's **`GetHandlers`** are the outline's `PE` names that begin
with `GET`, exactly as SAP writes them (O under the lock; the outline the call reads; a `ref`'s
`get_handlers` on a read by `ref` alone).

**Matching a statement to a name**, measured on the same reports: SAP names `get pernr late.`
`GET PERNR LATE` and `GET lfa1 FIELDS lifnr name1 kunnr.` `GET LFA1`, so `LATE` is part of the
name and the `FIELDS` list is not. A statement opens a `GET` handler only when (1) its shape is
exactly `GET <node>`, then optionally `LATE`, then optionally `FIELDS` with one or more names,
then the period, `<node>` one name token; and (2) its **handler name**, `GET <node>` plus
` LATE` when `LATE` is there (the `FIELDS` list left out), blanks collapsed and compared
case-insensitively, equals one of the `GetHandlers`. The name of `GET <node> LATE FIELDS …` is
`GET <node> LATE` by the same rule (inferred: that combination is not measured). **Every other
`GET` is an ordinary statement and ends nothing**: `GET TIME FIELD t.`, `GET REFERENCE OF …` and
the like fail the shape; `GET TIME.` has the shape but its name `GET TIME` is not among the
handlers (unless the outline names one). Nothing is refused for a `GET`, and no request is made
for it: the rule reads the include and the names the call already has, so a `ref` read needs no
outline, and a stale `ref` is caught by its names and its count against the include
(`event_count_mismatch`).

- **Start: never navigated** (design §2, 2026-11-29: SAP's handler dumps `GETWA_NOT_ASSIGNED`
  without a body and answers `ED` `053` with one). The outline names the event and its include;
  `scanner.handler` reads that include alone and takes the `occurrence`-th statement that opens
  a handler of that event.
- **Identity**: the statement's tokens up to its `.`, blanks collapsed, equal the outline's name,
  compared case-insensitively. A statement that opens another event is not a candidate.
- **Addressing**: a handler's address carries `occurrence`, its place among that event's
  handlers in the include, in source order, from 1. The outline's entries of one event in one
  include are numbered in their order; the scanner counts the handlers it finds. A count that
  differs from the outline's (`outline_count` against `found_count`) refuses every handler of
  that event in that include, `event_count_mismatch`; a single outline entry for an event the
  include holds twice is such a mismatch. With `occurrence`, two handlers of one event never
  share a full address. A short form `{ type: "PE", name }` of an event with several handlers is
  `ambiguous`, listing each by its occurrence.
- **Abbreviated names** (measured onprem 2026-11-29, design §2): SAP's outline names
  `AT SELECTION-SCREEN ON VALUE-REQUEST FOR CHABASNM` as `AT ... VALUE ... CHABASNM`. A name that
  contains `...` is not the statement's text, and SAP's other abbreviations are not measured, so
  such a handler is informational (`not_readable` `abbreviated_name`) until they are; plan 4.13
  records them.
- **End**: the last statement before the next statement that opens a handler (above, `GET`
  handlers included), or `FORM`, `MODULE`, `FUNCTION`, `CLASS … IMPLEMENTATION`, or before the
  include's end.
- **Refused inside a handler's range**: `CLASS … DEFINITION`, `INTERFACE`, `DEFINE` (`bad_nesting`:
  whole lines would carry a declaration that is not the handler's); `INCLUDE` (`crosses_include`).
- **None** with that occurrence in the include is `event_not_found`; no other include is searched.
- **Implicit `START-OF-SELECTION`.** The same documentation: `START-OF-SELECTION` can also exist
  implicitly (statements outside any processing block of an executable program). Such statements
  carry no event statement; they are no handler and no part.
- **A local class's event (`PLE`) is not a part**: it is informational, declared in its class's
  definition block and read with it (`not_readable` `informational` as a target).

Unit inputs, each a planted case asserting its result and that no navigation is requested:
every row as the start; every row as the end of a preceding handler; `AT FIRST`, `AT NEW` inside
a handler (not an end); each refused statement inside a handler; one handler; three handlers of
`START-OF-SELECTION` with a form and another handler between, each its own part by occurrence 1,
2, 3; occurrence 4 (`event_not_found`); the outline listing two and the include holding three
(`event_count_mismatch`), and one entry for two handlers (the same); the statement in another
case, with a comment after it, sharing its line (`shares`), inside a comment, a literal or a macro
body (not a candidate); `AT SELECTION-SCREEN ON p_a` beside `AT SELECTION-SCREEN ON p_b`; the
event only in another include (`event_not_found`, no `GET` of any other include); statements
before the first handler (implicit, not a part); a `PLE` target (`not_readable`); the `GET` rule:
with `GetHandlers` `["GET SPFLI", "GET SPFLI LATE"]`, `GET spfli.` and `get  SPFLI .` (case,
blanks) starts of `GET SPFLI`; `GET spfli LATE.` a start of `GET SPFLI LATE`; `GET spfli FIELDS
carrid connid.` a start of `GET SPFLI` (the list left out of the name); `GET spfli LATE FIELDS
carrid.` a start of `GET SPFLI LATE`; with `["GET SPFLI"]` only, `GET spfli LATE.` ordinary (its
name not listed); with either list, `GET sflight.` (a name not listed), `GET TIME.`,
`GET TIME FIELD t.`, `GET TIME STAMP FIELD ts.`, `GET RUN TIME FIELD r.`, `GET REFERENCE OF x
INTO r.`, `GET spfli INTO x.` and `GET.` ordinary, no end; with no `GetHandlers`, `GET spfli.`
ordinary; with `["GET TIME"]`, `GET TIME.` a start and `GET TIME FIELD t.` ordinary; a `ref`
read of a handler using the `ref`'s `get_handlers` with no outline request; a `ref` whose names
or count no longer fit the include (`event_count_mismatch`). Each rule
proven load-bearingEach rule
proven load-bearing: the rule deleted, its case red, reverted.

### 2.2 Includes: link shape, reader, lock target, write

The analyzer reads an include link by plain string comparison against these shapes, names as SAP
writes them (lower case); any other shape is `include_unknown`. Lock and write targets are design
§7.2's table (adt-clients 48.0.0).

| Include link | Reader (`IncludeReaders`) | Lock target | Write |
|---|---|---|---|
| `/sap/bc/adt/oo/classes/<c>/source/main` | the class's `read` | the class | the class's `update` |
| `/sap/bc/adt/oo/classes/<c>/includes/implementations` \| `definitions` \| `macros` \| `testclasses` | `getLocalTypes()` / `getLocalDefinitions()` / `getLocalMacros()` / `getLocalTestClass()` `read` | the class | that accessor's `update` |
| `/sap/bc/adt/oo/interfaces/<i>/source/main` | the interface's `read` | the interface | its `update` |
| `/sap/bc/adt/programs/programs/<p>/source/main` | the program's `read` | the program | its `update` |
| `/sap/bc/adt/programs/includes/<i>/source/main` | the include's `read` | the include | its `update` |
| `/sap/bc/adt/functions/groups/<g>/includes/<i>/source/main` | the function include's `read` | the function include | its `update` |
| `/sap/bc/adt/functions/groups/<g>/fmodules/<f>/source/main` | the function module's `read` | the function module | its `update` |
| `/sap/bc/adt/functions/groups/<g>/source/main` | the function group's `read` | — | `not_writable` |

### 2.3 Request traces

The element kinds, the requests of every call and their order are defined once, in design §4.5
(its element-kind table, its target table, its table of every analyzer call and the
partial-update sequence); this spec restates none of them. "Navigation" there is one request per element, all of one call in one
`/communication/batch` envelope on onprem and cloud (both measured), one by one on any other
variant. Every trace test below asserts §4.5 exactly: any request it does not name, or any other
order, fails the test.


## 3. interfaces-adt, adt-clients, adt-strategies

### 3.1 `@mcp-abap-adt/interfaces-adt` (minor)

- **Added**: spec §1.1.
- **Tests**: type tests against structural fixtures only (hand-written objects): each atom
  accepts a conforming one and refuses one missing a member or with another signature. That the
  real `AdtUtils` conforms is adt-clients' test (spec §3.2), since its release adds
  `getNavigationTarget`.

- **Docs**: CHANGELOG, README atom list — at least these.

### 3.2 `@mcp-abap-adt/adt-clients` (minor)

- **Added**:
  - `AdtUtils.getNavigationTarget(uri, options)`: one request, `POST /sap/bc/adt/navigation/target`,
    query `uri` (and `filter`, `fullname` when given) encoded once as query values, no body,
    `Accept` the caller's or `application/xml`, `timeout: 0`, stateless; the answer through the
    `navigationTarget` slot (default `rawDocument`) and the caller's `analyse`.
  - A `NAVIGATION` record in `src/endpoints/objects.ts`.
  - `AdtUtils` implements both atoms; `getObjectOutline` and `getNavigationTarget` leave
    `AwaitingItsAtom`. A type test asserts the real `AdtUtils` satisfies both interfaces-adt atoms.
  - No partial-update member, no reading.
  - **Follow-up to clients #337** (merged without it): the `source` option of spec §1.1, sent as
    the body with `Content-Type: text/plain; charset=utf-8`, exactly the text given; absent, no
    body and no `Content-Type`, as today. In interfaces-adt the option is a minor; in adt-clients
    it rides PR B (plan §4).
- **Tests**:
  - Unit: method, URL, the query for each option combination, headers, no body without `source`
    and the exact body with it (an empty string, CRLF lines, non-ASCII), one request per
    call, stateless; slot and `analyse` applied; the regression checks stay green.
  - Live, onprem and cloud: a form fragment and a local method's `implementationIdentifier`
    answer `200` with a `#start=` reference; a local method's `definitionIdentifier` as measured
    per case (a function group's `400` EU/061 on both systems; a one-include program's, onprem, a
    start); each start in an include of the same
    object, not necessarily the link's include (onprem, a function group's local method);
    three navigations through `AdtBatchConnection('communication')` equal their answers alone.
  - The answers recorded, sanitised, into `corpus/adt/answers/`.
- **Docs**: `docs/usage/ERRATA.md` (the `end` column before the period; a function group include's
  outline answers the group; the local method's links per system; `HEAD` on a source `400`),
  `README.md`, `docs/usage/CLIENT_API_REFERENCE.md`, `docs/architecture/ARCHITECTURE.md`,
  CHANGELOG — at least these.

### 3.3 `@mcp-abap-adt/adt-strategies` (minor)

- **Added**: `readNavigationTarget` (spec §1.2). `readObjectOutline` is unchanged: its links
  already carry `href`, the fragment and the position.
- **Tests**: unit over the corpus answers (form, module, local class, type, local method; the
  `400` exception and a reference without `start` read as `undefined`); the public surface test.
- **Docs**: README surface list, CHANGELOG — at least these.

## 4. `@mcp-abap-adt/adt-code-analyzer` (new, 0.1.0)

`packages/adt-code-analyzer` in mcp-abap-adt-clients, last in the root's `publishOrder`,
depending on adt-clients, adt-strategies and interfaces-adt by semver range. It is released in
the same clients release as adt-clients 49.0.0; until then it builds against the workspace
adt-clients and adt-strategies. Its tests are on node:test from the start, through the
repository's shared runner (`tools/node-test/runner.mjs`, clients #317).

### 4.1 Behaviour

- `new AdtCodeAnalyzer(options: AdtCodeAnalyzerOptions)` implements the calls of spec §1.4, each
  by its row of design §4.5. It builds members only through `options.client`: over `options.connection`,
  and over `new AdtBatchConnection(options.connection, { endpoint: 'communication' })` for the
  envelope. It never calls `makeAdtRequest` and writes no ADT path beyond the shape constants of
  spec §2.2.
- **One include** (the owner's rule). A local class and an event are part of the code unit
  that holds them, one include. For a local class's definition, a local method and an event,
  the part is read from that include, a definition's navigation body is that include's source,
  and the lock target and the write are that include's. Navigation stays inside it: an answer in
  another include is refused, never followed, and no other include is searched. The unit, which
  is `address.include`:
  - an event: the include the outline names; found there by the scanner (spec §2.1);
  - a local class's definition: the include SAP names in the answer used (variant A: with the
    link include's source as the body, then, when that answer is not the definition, without it;
    design §5.2); neither answer the definition: `start_mismatch` `side`;
  - a local method: the include SAP names for its implementation, the answer of its
    navigation without a body. The outline link may name another include (measured: a function
    group's local method's link names the class-definition include `…D01`, its navigation
    answers `…P01`, design §2). So `outline()` keeps a local method's address `provisional`
    and internal (no `address`, no `ref`), and one navigation makes it canonical: the `parts`
    view through `interfaces` (whose `elements` carry each canonical address and `ref`), a short
    form in `part` and in the write path through `resolve`. Callers pass canonical addresses only;
    a canonical local method matches the outline element of the same `type`, `name`, `scope` and
    `side` whose provisional include is the link's, its include then checked by navigation.
  - a class's or an interface's element: the include of SAP's position; any other program
    element (form, module, local interface): the include its link names, its navigation's
    answer required there (`start_mismatch` `include`).
  - a local class's `implementation`: by the same rule as its definition, the answer whose line
    is `CLASS <name> IMPLEMENTATION`, read from the include SAP names in it; neither:
    `start_mismatch` `side`.
  No path crosses includes: what is read, navigated, locked and written is `address.include`.
- **`ref`**: base64url of the UTF-8 JSON
  `{ "v": 1, "address": FullAddress, "link": string, "position"?: { "start": [l, c], "end": [l, c] }, "handlers"?: number, "get_handlers"?: string[] }`
  (an event handler's: `handlers` its outline count, `get_handlers` the outline's `GetHandlers`, spec §2.1).
  Anything that does not parse to exactly this shape is `ref_invalid` `undecodable`. Its
  `address.include` must have a shape of spec §2.2 the object can hold, by plain string
  comparison, else `foreign_include`: a class's own `source/main` or its local includes; an
  interface's or a program include's own source; for a program, its own `source/main` or any
  program include (`/programs/includes/<i>/source/main`); for a function group, any include or
  module under `/functions/groups/<g>/`. That an include of the program shape is the program's
  own is not read without the outline: a read takes it as it is, and a write checks membership on
  O under the lock (`include_not_member`). How each call uses a `ref` is its entry in spec §1.4.
- **The end is derived, always**: for every kind and every path, `firstLine`/`lastLine` come from
  `scanner.locate` over the text; SAP's `end` only feeds the `end_mismatch` comparison.
- **Function modules**: a `FUGR/FF` element of a group's outline is readable, its address
  `{ include: <module source>, type: 'FUGR/FF', name, scope: [group], side: 'implementation' }`
  and a `ref` without position; its part is the whole module source. An object `FUGR/FF` is
  located the same way with no outline request; `getObjectOutline` is never called for it.
- **The lexer and `BlockEndScanner`**: design §5.2 and §5.4 and spec §2.1; identity over the whole
  address, scope from the lexer's own block stack. Plain string code.
- `LocatedPart.etag` is the `etag` header of the source read's wire answer.
- No hashing, no regular expression, no timer; the analyzer itself keeps no cache — the members lib
  hands it may be buffered (the read buffer of 26.0.1, which uses a kept text only on SAP's `304`).

### 4.2 Tests

- **Lexer** (unit): `*` and `"` comments, `'…'` and `` `…` `` with doubled escapes, `|…|` with `\|`,
  `\{` and nested `{ … }`, `##` pragmas, chains, the terminating `.`; each `unlexable` case with
  its line.
- **Scanner** (unit): each table row; each nesting row accepted and refused (`METHOD` pairs inside
  `CLASS … IMPLEMENTATION` accepted; `FORM` in `METHOD`, `CLASS` in `CLASS`, `ENDFORM` while a
  `METHOD` is open refused); every fail-closed rule; spec §2.1's inputs; `DEFERRED`, `LOAD`,
  `LOCAL FRIENDS`; a start inside a macro; a terminator inside a macro body.
- **Identity** (unit): each address field changed alone is `start_mismatch` with that `field`; a
  stale position on a same-named method of another local class; a navigated start on a `METHODS`
  declaration while `implementation` is asked, and the reverse.
- **Derived end** (unit): a class position with the right start and an end at a later method's
  `ENDMETHOD` is `end_mismatch`; a declaration block `BEGIN OF` … `END OF` (design §5.2,
  "Declaration blocks") ends at the period of its `END OF`, SAP's end on it accepted and on
  another line `end_mismatch`.
- **Declaration blocks** (unit): `TYPES`, `DATA`, `CONSTANTS`, `STATICS` and `CLASS-DATA` as
  separate statements; nested; chained; `INCLUDE TYPE` and `INCLUDE STRUCTURE` inside; other chain
  items after the `END OF` (`shares` `statement`); `ENUM` and `MESH`, and a structure named
  `ENUM`; `ENUM` and `MESH` closed by another qualifier or none; a mismatched name, an `END OF`
  without its `BEGIN OF` and one left over after the block's `END OF` in its chain
  (`unbalanced`); `BEGIN OF` under `METHODS`, `EVENTS`, `ALIASES`, `INTERFACES` (no block); a missing
  `END OF` (`no_end`); comments, literals and templates holding the words; tab and line-break
  separation.
- **`GET` rule** (unit): spec §2.1's `GET` cases by address, short form and `ref`, the `ref`
  read's trace the source `GET` alone; the `GetHandlers` passed to the scanner asserted per case
  (O's under the lock, the outline's on a read, the `ref`'s by `ref`; a typecheck refuses a
  `handler` call without them).
- **Boundary** (unit): `ENDMETHOD. METHOD b.`; a chained declaration; a trailing comment and pragma
  after the end (accepted); ABAP Doc above a declaration (outside the part).
- **Per call** (unit, recording connection; each call's requests are its design §4.5 row exactly,
  any other request or order failing the test; each refusal of its spec §1.4 entry is a planted
  case asserting the code, the payload and that the other targets or elements still answer):
  - `outline`: a class, an interface, a program, a program include, a function group (its two
    requests), a function module (none); every element kind of design §4.5's kind table with its
    status (`address` and `ref` for a part; `provisional` and neither for a local method; neither
    for `PNM`, `PLE` and the rest; a handler's `occurrence`, `handlers` count and `get_handlers`; an abbreviated
    name `abbreviated_name`), each `informational.reason` typed; duplicates (`duplicate_address`);
    SAP refusing the outline (call-level).
  - `resolve`: a `ref` round trip, a program include's `ref` issued in its program's outline and a
    function group include's and module's among them; `ref_invalid` `undecodable` and
    `foreign_include` (another class's include, another group's, a shape the object cannot
    hold); a full address matched in the outline and returned with no request; a full address
    and a `ref` whose element the outline does not hold (`not_found`) or holds as informational
    (its refusal); a handler `ref` resolved with the outline's count, not its own; two
    provisional local methods resolving to one canonical address (both `duplicate_address`,
    neither resolved), also when the short form's `include` or a filter would keep only one (the
    sibling navigated anyway); `not_found`'s `dropped` serialised as `DroppedCandidate`s, one an
    `AnalyzerRefusal`, one a `SapAnswer`; a short form of a form matched with no
    request; short forms with zero, one and two matches; a short form matching only an
    informational element (a `PNM`: `not_readable` `informational`; an abbreviated name:
    `abbreviated_name`), and one matching a part and an informational element (the part
    resolved); a local method's short form navigated once (its `start` kept), with `include`
    `…P01` (resolved), `…D01` (`not_found`), without `include` and two after resolution
    (`ambiguous`, both canonical addresses), one candidate SAP refuses (dropped, the other
    resolved; alone: `not_found` with it in `dropped`); the envelope refused (call-level).
  - `part`: every row of design §4.5's target table alone and mixed in one call (a handler and a
    form; a function module beside a form; a short form beside a full address, the resolved
    candidate not navigated again; a class's two sides), one envelope each time; the locked form
    (`source` and `outline` given: no outline, no source `GET`, `source.text` as the body); a
    handler by `ref` (the source `GET` alone, no outline, no navigation, the `ref`'s count and
    `get_handlers`); the locked form revalidating against the given O (an address O no longer holds:
    `not_found`; a handler `ref` whose count differs from O's: O's count used; a local method's
    full address whose sibling in O resolves to the same canonical address: `duplicate_address`,
    the sibling navigated in the one envelope); a function
    module by address and by `ref`; every
    per-target refusal of its entry once, in a call with another target that answers
    (`not_readable` for a `PNM` address; `start_mismatch` `include` with `answered_include` and
    no further request, `include` against `source.include`, `side`, `type`, `name`, `scope`;
    `end_mismatch`; `bad_nesting`; `unbalanced`; `crosses_include`; `no_end`; `inside_macro`;
    `unlexable`; `include_unknown`; `event_not_found`; `event_count_mismatch`; SAP refusing one
    navigation, one include's `GET`);
    the outline and the envelope refused (call-level); 500 targets in one envelope, uncapped.
    A local class's definition (variant A): the body's answer the definition (one-include program
    recording: one navigation, no second envelope); the body's answer the implementation in
    `…FC1` and the bodyless answer the definition in `…FCL` (`SEWORKINGAREA` recording: the
    second envelope after the `…FC1` source `GET`, the part read from `…FCL`); both answers the
    implementation (`start_mismatch` `side`, no third navigation); the second navigation sent
    without a body, asserted on the request. Its `implementation` side by the same rule: on
    `SEWORKINGAREA` the body's answer the implementation in `…FC1` (one navigation, the part read
    from `…FC1`); on the one-include program the body's answer the definition and the bodyless
    answer the implementation (the second envelope, the part read from the include SAP names);
    both answers the definition (`start_mismatch` `side`, no third navigation).
  - `interfaces`: every row of its entry's table: a form whose opening statement runs over
    several lines with `USING`, `CHANGING`, `TABLES`, `RAISING`, a `"` comment, a `*` comment
    line and a literal holding a `.` (`text` exact through the period); `MODULE x INPUT.` and
    `OUTPUT.`; a form in a function module's source; a local class's definition (its link
    include's `GET` before the envelope, exactly that source as the body); a local interface
    (no body); a local method alone (its class's reads and its own navigation, its canonical
    `address`); a `PNM` alone (its interface navigated without a body, the method not, no
    `address`); a global class's and interface's methods (one `GET` per include, no
    navigation; a chained declaration `shares` `statement`); a method of a global class's local
    class; two methods of one class naming one entry; a kept local method whose filtered-out
    sibling resolves to its canonical address (both `duplicate_address`, the sibling navigated);
    handlers, function modules and informational elements other than `PNM` only: zero requests; each per-element refusal of its entry (`start_mismatch`,
    e.g. a navigated `PERFORM`; `end_mismatch`; `bad_nesting`; `unbalanced`; `no_end`;
    `inside_macro`; `unlexable` for each element of the include; `include_unknown`;
    `duplicate_address`; SAP refusing one navigation and one `GET`); the envelope refused (call-level); 500 forms in
    one envelope.
  - `member`: a listed include, an element's include, a class local include with no element, a
    module; an include of another program (`include_not_member`); no request.
  - `insertion`: each anchor kind; `section_missing`; a shared `ENDCLASS` line
    (`shares_lines`); `already_exists`; a local class whose implementation side came back
    `start_mismatch` `include` (`spans_includes`, naming both includes, no request); another
    side refusal passed on as it is; a recording connection that fails on any request.
  - no call navigates a `PE` or `PLE` fragment: a recording connection that fails on one, over
    every call and path.
  The recordings include the navigation answers measured onprem on 2026-11-29 (design §2): a
  local class without a body and with its include's source as the body; recorded, sanitised, by
  the live run into the package's fixtures.
- **Sources** (unit): a scan of the package refuses `makeAdtRequest`, an ADT path literal outside
  the shape constants, a regular expression literal or `RegExp`, a timer, and any import or
  `require` of an `@abaplint/` module or `abaplint`; its `package.json` declares no such
  dependency in any section (the goal: no abaplint). An embedder's own analyzer is not checked.
- **Live**: spec §6's rows.

### 4.3 Docs

The package README (what it answers, the interfaces of spec §1.4, the seams, the closed tables, the refusals, a custom
`BlockEndScanner` example), its CHANGELOG — at least these. The repository's CLAUDE.md package list
is the owner's to change.

## 5. mcp-abap-adt 24.3.0

### 5.1 The seam and the hash

- `CodeAnalyzer`, `CodeAnalyzerFactory` (spec §1.4); the optional `codeAnalyzer` on the server
  options and the `HandlerExporter` options; every composition root passes the shipped one. lib
  builds the `AnalyzerMembersFactory` from `createAdtClient(connection, { variant })` with
  `rawDocument` for the outline and navigation and `wireItself` for every include reader.
- `sourceHash(text)`: SHA-256, lowercase hex, UTF-8 bytes of the text as received.

### 5.2 `part: "size"` on the source reads

| Tool | Sized source |
|---|---|
| `GetClass` | class `source/main` |
| `GetLocalTypes`, `GetLocalDefinitions`, `GetLocalMacros`, `GetLocalTestClass` | that class include |
| `GetInterface` | interface source |
| `GetProgram` | program source |
| `GetInclude` | program include source |
| `GetFunctionModule` | module source |
| `GetFunctionInclude` | function include source |
| `GetDdl`, `GetBehaviorDefinition`, `GetBehaviorImplementation`, `GetServiceDefinition`, `GetMetadataExtension`, `GetTable`, `GetStructure` | the source that tool reads today |

Each answers `source` (its ADT address), `version`, `bytes`, `lines`, `source_hash`, `etag?` from
the one GET, with no text; lines as `sourceRange.ts` counts them. `start_line` / `end_line` with
`part: "size"` is `range_with_size`, before the GET. Availability: the tool's `available_in`
today, off on legacy (spec §5.7).

### 5.3 `GetObjectOutline`

`PROG/I` added. `view` (`kinds` | `parts`); with `parts` only: `element_types: string[]`,
`element_name: string` (exact, or `*` as any run of characters; plain matching), `parent: string`
(the innermost `scope` name). Without `view` the answer is today's at every `detail`, byte for
byte. A filter without `view: "parts"` is `filter_without_parts`, before any request. `kinds`
answers `[{ type, count }]` and `[{ include, count }]`; `parts` answers an `OutlineElement` per
element, with `address` and `ref` on the readable ones.

**Interfaces in `parts`** (goal: the interface of each piece is in the outline; design §6.1).
After the filters, lib calls `analyzer.interfaces(object, elements, { version, outline })` with
the outline it already read, where `elements` is every kept outline element itself: a local
method, which has no `address` before resolution, is passed with its `provisional` one and never
dropped (its element is `readable: true`); a local interface method, informational, is passed so
it gets its interface's definition entry. The `parts` answer gains
`interfaces: [{ id, …entry }]`, each text once, and each kept element with an interface carries
`interface: <id>`:

| Entry | Shape |
|---|---|
| a form's or module's statement | `{ kind: "statement", include, first_line, last_line, text }` |
| a definition: a local class's or local interface's (its methods name it too), a global class's or interface's method's declaration | `{ kind: "definition", include, first_line, last_line, text, shares }` |
| refused | an `AnalyzerRefusal` serialised as `{ kind: "refusal", code, …payload }` (its `SourcePartRefusal`, spec §1.5, flattened, field names in snake case as the table writes them) or a `SapAnswer` as `{ kind: "sap", … }`, as `answer()` gives a member's failure |

An event, a function module and an informational element other than a local interface method
carry no `interface`; a local interface method carries its interface's definition entry. A filter that
keeps a method and not its class still answers the class's definition entry. A local method's
`address` (and `ref`) in the `parts` view is the one `interfaces` answers, its include the one
SAP's navigation named (spec §4.1, "One include"); a local method whose navigation SAP refuses
carries no address and answers its refusal.

- `kinds` and the answer without `view` call no `interfaces` and stay as they are.
- **The extra reads**, per call with `parts`: design §4.5's interfaces sequence; a filter that
  keeps only events, function modules and informational elements other than local interface
  methods adds none.
- **Cloud**: programs and includes have outlines there as on premise (design §2, measured). The
  cloud's `object_type` (`OUTLINE_TYPES` in `handleGetObjectOutline.ts`) gains `PROG/P` beside
  the new `PROG/I`, so the outline views, the interfaces and `GetSourcePart` serve programs,
  includes and function groups on both variants; the cloud schema refusing `PROG/P` is gone.
- The `version` of the interface reads is the outline's.

### 5.4 `GetSourcePart` (read-only and full sets)

`object_type`, `object_name`, `function_group` (with `FUGR/FF`), `version` (default `active`),
`targets` (each `{ address }` or `{ ref }`, at least one, else `targets_empty`), `start_line` /
`end_line` (relative to the element; only with one target, else `range_needs_one_target`).
Answers per element: `address`, `include`, `text` (its lines, or the range), `first_line`,
`last_line`, `line_count`, `shares`, and the include's `source_hash` and `etag?`. A range outside
the element is `range_outside`.

*§5.5 and §5.6 (the partial update and the merge) moved to §8.1 and §8.2: the next minor's.*

### 5.7 Sets, compact, batch, legacy

- `GetSourcePart` in the read-only and full sets, `available_in` per object kind (spec §6);
  `UpdateSourcePart` is the next minor's (§8).
- **Compact**:
  - `HandlerGet` `part: "size"` with the object arguments of that kind's source read;
    `part: "source_part"` with `object_type`, `object_name`, `function_group`, `version`,
    `targets`, `start_line`, `end_line`; a new `part: "outline"` with `object_adt_type` and
    `object_name`, routed to `GetObjectOutline`'s handler, with `view`, `element_types`,
    `element_name`, `parent` (compact had no outline part; `object_structure` stays the
    repository tree, `GetObjectStructure`). Its object types are the full tool's (`PROG/I`
    here, `PROG/P` on cloud from its own PR). A part, not a tool: compact's tool count is
    unchanged. Validation and answers as the full tools.
  - `HandlerUpdate`'s `edits`: the next minor (§8).
- **Batch mode**: `GetSourcePart`, `UpdateSourcePart`, `source_part` and the outline `view`s are
  "Runs outside batch mode" in `tools/batch-handlers.json`; `part: "size"` is recordable as its
  read is.
- **Legacy**: a stated `legacy` system is read as on premise (`statedSystemKind`), and tools are
  listed per variant `onprem` | `cloud` only, so legacy has no schemas of its own. Therefore:
  `GetSourcePart` has `available_in: ['onprem', 'cloud']` and is not listed on legacy; the
  schemas of the source reads, of `GetObjectOutline` and of compact `HandlerGet` stay shared
  with on premise, and `part: "size"`, the outline `view` and its filters, and compact
  `source_part` / `size` are refused on a stated legacy system at run time, before any request
  (`not_served_on_legacy`), as the compact sub-resources are (the precedent:
  `subResourceRefusal`, `src/lib/compact/subResources.ts`). `HandlerUpdate`'s `edits`: the next
  minor's.
- **Descriptions**: functional; the literal-scan test covers the new tools and parameters.

### 5.8 Tests

- **Schemas** (unit): every accepted and refused shape, per variant, legacy included; each lib
  refusal of spec §1.5 raised before any request where it can be; a CDS (DDL, DCL, DDLX), a
  behavior definition or another non-ABAP kind refused by the schemas of `GetSourcePart`,
  `UpdateSourcePart`, the compact `source_part` and `edits`, with zero requests (the scope above).
- **Whole reads unchanged** (unit): for each of the 17 tools of spec §5.2, a call without `part`
  answers byte for byte what it answered before the change and sends the same requests (recorded
  before any change, green, then kept green).
- **Size** (unit): every tool of spec §5.2; empty source, final line feed, CRLF, mixed line ends;
  `etag` taken from the wire answer's header and absent when SAP sends none; hash known vectors.
- **Local interface methods** (unit): a `PNM` target by address, short form or `ref` is
  `not_readable` `informational` by its type, with zero requests of any kind (no outline, no
  navigation, no source); the `parts` view lists it without an address
  and with its interface's definition entry.
- **Handlers in the outline** (unit): SAP's one entry per handler (the recorded
  `END-OF-SELECTION` twice) gives two readable elements, occurrence 1 and 2, each its own
  address and `ref`; a single entry for two handlers is `event_count_mismatch` for both; an
  abbreviated name (`AT ... VALUE ... CHABASNM`) informational `abbreviated_name`.
- **Outline** (unit): without `view` byte-identical to today's answers on the recorded documents;
  the views and filters; no view chosen by size (a 3 MB recorded outline answers whole when
  asked, `kinds` only when asked).
- **Interfaces in `parts`** (unit, recording connection, the shipped analyzer): every
  `interface` shape of spec §5.3 on the recorded program and function group; the trace exactly:
  the outline, then design §4.5's interfaces sequence (the link-include sources, then the
  envelope, then the remaining source `GET`s); for a class and an
  interface every kept method's declaration text in the answer (its `definitionBlock`), with one
  source `GET` per distinct include and no navigation; a filter keeping one local method and not
  its class answers the class's definition entry; two methods of one class name one entry;
  nothing for `kinds` or without `view`; a filter keeping only events and function
  modules makes the outline request alone; a filter keeping two of thirty forms navigates two;
  one refused element answers its refusal and the others their interfaces; compact
  `part: "outline"` answers the same as `GetObjectOutline`, with and without `view` (a parity
  test).
- **Seam** (unit): an embedder's `codeAnalyzer` is called and the shipped one is not.
- **Compact parity** (unit): each compact part answers exactly what the full tool
  answers on the same recording.
- **Legacy** (unit): `GetSourcePart` not listed on legacy; a call with `part: "size"`, a `view`,
  a filter or compact `source_part` / `size` on a stated legacy system refused
  `not_served_on_legacy` with zero requests.
- **Prompts and listed-tool snapshots** updated.
- **Live**: spec §6.
### 5.9 Docs

At least: `docs/architecture/SOURCE_PARTS.md` (measured facts as measured);
`docs/user-guide/SOURCE_PARTS.md` (new: the size → outline → part → update workflow with an
example; recovering from `source_changed` and `start_mismatch`; the new hash after a write, from a
size read; activation after); `AVAILABLE_TOOLS*.md` (generated); `BATCH_MODE.md`; `README.md`;
`HANDLER_EXPORTER.md` and `ARCHITECTURE.md` §5 (a custom analyzer, with an example);
`docs/development/tests/` and the test-config template (the new shared objects and keys);
CHANGELOG 24.3.0. No migration note: nothing existing changes. Before the release every measured
fact of this spec is in `SOURCE_PARTS.md` or the ERRATA; then the goal, this spec and the plan
leave the tree.

## 6. Live coverage

Objects come from the test config. The new shared objects are created by `shared:setup` and
checked by `shared:check`: a test class with local classes, local test classes and ABAP Doc; a
test interface; a test function group with forms, modules, a local class (its definition in an
include of its own) and a function module; onprem, a test program with events, forms (one whose
opening statement runs over several lines), modules, local classes, a local interface and an
include. On cloud nothing can be created, so its program rows read delivered programs,
read-only (`DEMO_ABAP_OBJECTS_EVENTS`, `RSA1H000`, `SEWORKINGAREA`, `/AIF/CHANGE_LOG` and its
include `/AIF/CONTACT_LIST_TOP`; design §2). "—" is not
available there; "unit" is covered by unit tests only.

| Object kind | Operation | Onprem | Cloud |
|---|---|---|---|
| class `source/main` | size, outline views, part (method implementation and definition, class definition) | live | live |
| class local includes | part, ABAP Doc outside the part | live | live |
| interface | size, outline views, part | live | live |
| program (main) | size, outline views, part (event, form, module, local class definition and implementation, local method) | live | live (delivered, read-only) |
| `GET` handlers | the delivered `RPLMIT00` (its outline names `GET PERNR`, design §2) and our test program `ZAC_SHR_PROG` (no `GET` handler): the outline's `GET` handler entries recorded as SAP writes them (`LATE`, `FIELDS` forms where a program has them), every handler located, its boundaries equal to the source read back, every other `GET` ordinary and not an end; a naming that does not match spec §2.1's identity recorded and refused, not assumed | live (read-only) | — (no delivered program with a `GET` handler measured on cloud yet) |
| program event handlers | each handler a part (an event with one handler and one with two, by occurrence), equal to its lines in the source read back; the trace without a navigation; a `PLE` target refused | live | live (`RSA1H000`, read-only) |
| local class definition by navigation with the source | the program's and the function group's local classes: the `definition` part starts at `CLASS … DEFINITION` (the measured answer of design §2 on the program, measured on the function group by this run) | live | live (function group; `SEWORKINGAREA`, read-only) |
| program interfaces in `parts` | every form's and module's statement equal to its lines in the source read back; every local class's and local interface's definition equal to its definition part; every local method and local interface method naming its container's `definition` entry, also under a filter that keeps the method alone, and a local method's canonical address carrying the include SAP named; events none | live | live (delivered, read-only) |
| function group interfaces in `parts` | as for a program, on the shared function group (a local class defined in its own include among them) | live | live (records which statement a local class navigates to on cloud, into design §2) |
| program include | size, part | live | live (`/AIF/CONTACT_LIST_TOP`, read-only) |
| function group include | outline (by include), part (form, module, local method) | live | live |
| function module | size, part | live | live |
| local method links | identity decides the side | live | live |
| legacy | everything new | unit (zero requests) | — |

Hard mode: one targeted run of the new tools through the MCP server per system.

## 7. Release gates

For each package, before its tag:

- interfaces-adt: its types-and-constants check is green; the new contracts are exported (the
  surface test).
- Every `package.json` in the release declares semver ranges only: no `file:`, `link:` or
  `workspace:` specifier. A dependency of another repository is installed from the registry; the
  lockfile has no `"link": true` but the repository's own workspace siblings, and every
  third-party entry resolves from the registry.
- The clients release publishes in dependency order, the root's `publishOrder`: adt-strategies,
  adt-clients (it depends on adt-strategies), adt-clients-legacy, adt-code-analyzer. Each range
  of a package resolves on the registry once the packages before it are published.
- After publishing: a clean install of the package from the registry in an empty directory outside
  the repository succeeds and its entry loads (for the clients release, adt-code-analyzer 0.1.0,
  which pulls adt-clients 49.0.0 and adt-strategies from the registry); for mcp-abap-adt, `test:install` before and
  `release:verify` after, as the release guide states.

## 8. Next minor: the partial update

24.3.0 is reads only (goal, out of scope). Everything below is the next minor's, kept here so
that release starts from it; nothing of it is built, published or tested in 24.3.0. With it go:
`UpdateSourcePart`, `HandlerUpdate`'s `edits`, the analyzer's `member` and `insertion` and
`part`'s locked form (`source` and `outline` given), design §4.5's partial-update sequence and
revalidation, design §7, and spec §1.5's rows raised only by them (`include_not_member`,
`spans_includes`, `section_missing`, `already_exists`, `edits_empty`, `edits_with_source`,
`source_changed`, `edits_span_includes`, `edits_overlap`, `relative_to_required`,
`diff_malformed`, `hunk_mismatch`, `hunk_outside`, `hunks_overlap`, `hunks_order`,
`shares_lines`, `not_writable`, `insert_shape_mismatch`). The contracts of §1.4 keep their
entries, each marked there.

### 8.1 `UpdateSourcePart` (write sets)

Arguments: `UpdateSourcePartArgs` (spec §1.4). The sequence:

1. **Before the lock (not authoritative)**: the include of every edit: an include-relative
   diff's or an include container's `include`; a canonical address's or a decoded `ref`'s
   `address.include`, the part's one include (spec §4.1, "One include"; callers pass no
   provisional address); a short form's from one
   `outline` call before the lock (a local method's short form also navigated, as the `parts`
   view does; its only use: the include, so the lock target is known). All must be one, else `edits_span_includes`. The lock
   target from spec §2.2.
2. **Under the lock** (`withLock`): that include's reader `GET`s it once, at `inactive`: T and its
   `etag`. `sourceHash(T)` must equal `source_hash`, else `source_changed` `hash`. A passed `etag`
   must equal SAP's when SAP served one, else `source_changed` `etag`.
3. **One outline, membership and location in T**, all from reads made under the lock:
   - `analyzer.outline(object, { version: 'inactive' })` once: O (a function group: its two
     outline requests; a function module: none, O is the module alone). O is the only outline
     under the lock; a short form's pre-lock outline (step 1) only names the include;
   - `analyzer.member(object, include, { outline: O })` for every call, whatever its edits: the
     include must be a source of the object by O, else `include_not_member`. This is the only
     authority for an include-relative diff and an include container;
   - **one** `analyzer.part(object, targets, { version: 'inactive', source: { include, text: T }, outline: O })`
     whose targets are every replace and element-relative diff target and every insert's element
     container (both sides of a class): its one envelope (design §4.5), the `GetHandlers` O's,
     located in T, the end derived from T, identity and boundary checks on T. Its inner results
     are read by role: for a replace or element-diff target, `start_mismatch` `include` (the
     target now in another include) becomes `source_changed` `include_moved`; for an insert
     container's side it is passed to `insertion` unchanged, where it is `spans_includes`;
   - `analyzer.insertion(…, { source: { include, text: T }, outline: O, located })` for every
     insert, with its container's parts from that one `part` (no request), and the method shape
     checked against the resolved container (`insert_shape_mismatch`).
   Every pre-lock location is discarded.
4. The merge on T (spec §8.2); one write of the merged text with the lock target's handle; unlock.
5. The answer: each edit with its new line range, and `sent_hash`.

### 8.2 The merge and the diff grammar

- `replace`: the element's whole lines (an event handler: that one handler's); `shares_lines`
  when `shares` is not `none`.
- `insert`: lib splices the code at the anchors `analyzer.insertion` answered (after
  `afterLine`, after `definitionAfterLine` and before `implementationBeforeLine`, before
  `definitionBeforeLine`); every check is the analyzer's (spec §4.1), so lib runs no lexer of its
  own.
- Line ends and the final line end: design §7.2.
- **The diff grammar** (plain string code):
  - hunks only; any line before the first `@@` is `diff_malformed` `header`; file headers (`---`,
    `+++`) are not accepted;
  - a hunk header is exactly `@@ -a,b +c,d @@`, optionally followed by a space and any text; both
    counts are required; integers without sign or leading zeros (`0` alone allowed);
  - a hunk line starts with ` `, `-` or `+`, else `diff_malformed` `line_prefix`; context and
    removed lines number `b`, context and added lines `d`, else `diff_malformed` `counts`;
  - `\ No newline at end of file` is valid only right after the last line of the last hunk, only
    with `relative_to: "include"`, and only when that line is the include's last; on the removed
    side it states the include ends without a line end, on the added side that it will; anywhere
    else `diff_malformed` `no_newline_marker`;
  - `a` is the first old line; for `b = 0` it is the line after which lines are added (`0` = before
    line 1); `c` must equal `a` plus the net lines added by earlier hunks, plus 1 when `b = 0` and
    `d > 0` (a pure addition), minus 1 when `d = 0` and `b > 0` (a pure deletion: `@@ -5,1 +4,0 @@`
    is valid), else `diff_malformed` `new_start`; a hunk with `b = 0` and `d = 0` is
    `diff_malformed` `counts`;

  - hunks ascend by `a` (`hunks_order`); their old ranges and addition points are disjoint
    (`hunks_overlap`);
  - every old line equals the text at its position, line ends excluded (`hunk_mismatch`);
  - element-relative: every old line within `1..n` (`hunk_outside`); a pure addition at `0` or `n`
    is `hunk_outside`, at `1 ≤ k < n` accepted; the element's `shares` must be `none`
    (`shares_lines`);
  - any refusal applies nothing.

### 8.3 Tests

- **Write path through the real analyzer** (unit; recording connection; the shipped
  `AdtCodeAnalyzer` and scanner, not a fake):
  - the happy path's trace is exactly design §4.5's partial-update sequence, for each of: a full
    address, a `ref`, an include-relative diff and an include container; a short form (the
    pre-lock outline, and the pre-lock envelope when it matches a local method); a handler edit
    by address and by short form (no request for the handler beyond the row's, its `GetHandlers`
    O's; no navigation for it); a handler and a form in one include; a `replace` of a form, a
    method `insert` into a local class and an element diff of a local method in one call (one
    locked `part`, **one** envelope, `insertion` adding no request);

    `LOCK` and `UNLOCK` stateful, the rest stateless. The `PUT` body is T with the edits applied,
    byte for byte. Any request beyond its row fails the test: a second source `GET`, an outline
    under the lock beyond the one, an outline before the lock without a short form;
  - drift, each row asserting its result, and for a refusal zero `PUT` and `UNLOCK` sent:

    | Hash | Caller `etag` | SAP `etag` | Result |
    |---|---|---|---|
    | equal | equal | present | written |
    | equal | differs | present | `source_changed` `etag` |
    | equal | present | absent | written |
    | equal | absent | present | written |
    | differs | equal | present | `source_changed` `hash` |

  - safety, each asserting its refusal, zero `PUT` and `UNLOCK` sent: a matching hash with a stale
    position on a same-named method of another local class (`start_mismatch` `scope`); a stale
    `ref`; a `replace` of `a` in `METHODS: a, b.`; an element-relative diff of it; an
    element-relative hunk outside the element whose text matches; an insert whose definition and
    implementation are in two includes; a short form whose element moved to another include
    (`source_changed` `include_moved`); **a matching hash and a class position whose start is
    right and whose end lies at a later method's `ENDMETHOD`** (`end_mismatch`); an
    include-relative diff and an include-container insert into an include of another object
    (`include_not_member`); a class-shaped method insert into an interface
    (`insert_shape_mismatch`); a handler `replace` whose range in T now holds a `GET` handler
    O names (its end before that `GET`); a handler `replace` whose occurrence T no longer holds
    (`event_not_found`); a handler count in T that differs from O's (`event_count_mismatch`,
    O's count used, not the `ref`'s); a full address and a `ref` whose element O no longer holds
    (`not_found`); each with exactly the navigations design §4.5 names for its targets (none for
    the handler cases; the moved local method's and the split insert's own navigations, which
    establish their refusals);

  - handlers under the lock: the second of two `START-OF-SELECTION` handlers replaced, the `PUT`
    body T with that handler's lines replaced and the first untouched; an element-relative diff
    of the first; a handler whose statement shares its line (`… . START-OF-SELECTION.`) refused
    `shares_lines`; no navigation in any of these traces;
  - local-method addresses: a `replace` by the canonical `…P01` address (the lock on `…P01`, no
    pre-lock request, the address matched to O's provisional `…D01` element by type, name,
    scope and side, its navigation under the lock answering `…P01`, written); by short form
    (outline and the method's navigation before the lock, then the same); a caller-built address
    with the link's include `…D01` (the lock on `…D01`, the navigation under the lock answering
    `…P01`: `source_changed` `include_moved`, zero `PUT`); the outline's `parts` view never
    answering a provisional address (asserted on the recorded function group);
  - one include (the owner's rule), on a recorded function group whose local method's link
    names `…D01` and whose navigation answers `…P01`: the `parts` view gives the method
    `address.include` `…P01` (that view reads `…D01` for the class's definition entry, as
    design §4.5's interfaces sequence names: allowed); then its part read reads `…P01` only, and
    its `replace` locks the `…P01` function include and writes it: in these two no source `GET`,
    `LOCK` or `PUT` targets `…D01` (the navigation's fragment names `…D01`, as the outline's link
    does, and is allowed). Planted
    refusals, each with zero `PUT` under the lock and no source `GET`, `LOCK` or `PUT` of
    another include: the navigation under the lock answering
    `…D01` (`source_changed` `include_moved`); a part read whose navigation answers another
    include than `address.include` (`start_mismatch` `include`); a local
    class's `implementation` side whose two answers are both its definition (`start_mismatch`
    `side`); an event present only in another include than the outline's (`event_not_found`);
  - a failure after the lock (SAP refusing the `PUT`, a throw in the merge) still sends `UNLOCK`;
  - the lock and write target of every row of spec §2.2.
- **Merge and diff** (unit): every rule of spec §8.2, each refusal with its payload; pure additions
  at `0`, `n` (refused) and `1 ≤ k < n` (accepted); `new_start` for each hunk form: a change
  (`b > 0`, `d > 0`), a pure addition (`@@ -3,0 +4,2 @@`), a pure deletion (`@@ -5,1 +4,0 @@`),
  each accepted with the right `c` and refused with a wrong one, after earlier hunks that add
  and that remove lines; `b = 0`, `d = 0` refused; `\ No newline at end of file` in valid and
  invalid places; line ends kept; ABAP Doc lines untouched by a `replace`.
- **SAP's storage, measured** (live, onprem and cloud, a shared test class and include): write a
  text with CRLF lines, an LF line, trailing blanks and no final line end; record the text sent,
  `sent_hash`, the text read back, its hash and every difference. The result goes into
  `SOURCE_PARTS.md` §2 and the ERRATA. `sent_hash` is documented as the hash of the text sent,
  never as the stored one.

### 8.4 Live coverage

| Object kind | Operation | Onprem | Cloud |
|---|---|---|---|
| class `source/main` | replace, insert method, element diff, include diff | live | live |
| class local includes | replace under the class's lock, ABAP Doc kept | live | live |
| interface | replace, insert method | live | live |
| program (main) | replace (a handler's, by occurrence), insert form | live | — (no writes) |
| program include | replace under the include's lock | live | — |
| function group include | replace under the include's lock | live | live |
| function module | include diff under the module's lock | live | live |
| function group main source | write | unit (`not_writable`) | unit |
| SAP's storage of line ends | measured | live | live |

