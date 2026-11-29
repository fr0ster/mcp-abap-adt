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
  duplicateAddress: boolean;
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

/** A refusal of the analyzer's own (spec §1.5). */
type AnalyzerRefusal = { kind: 'refusal'; refusal: SourcePartRefusal };
/** SAP refused a member's request: that member's failure, unchanged. */
type SapAnswer = { kind: 'sap'; error: IAdtError };
type Located<T> = { kind: 'ok'; value: T } | AnalyzerRefusal | SapAnswer;

/** What the analyzer calls, built over a connection it chooses. */
interface AnalyzerMembers {
  outline: IAdtObjectOutlineReadable<string>;          // rawDocument
  navigation: IAdtNavigationTargetReadable<string>;    // rawDocument
  sources: IncludeReaders;                             // wireItself: text and headers
  /** Spec §2.1's logical-database context: the program's and the include's metadata reads (rawDocument). */
  metadata: { program: ProgramMetadataReader; include: IncludeMetadataReader };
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
  /** Where an insert goes in `text`, for a container already located (spec §5.6). */
  anchors(text: string, container: ContainerBlock, element: InsertElement):
    | { kind: 'ok'; anchors: InsertAnchors } | AnalyzerRefusal;
  /**
   * The opening statement of the form or module that opens at `start` (spec §4.4): the identity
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
  handler(text: string, address: FullAddress, outlineCount: number, context: GetContext):
    | { kind: 'ok'; firstLine: number; lastLine: number; shares: Shares }
    | AnalyzerRefusal;
}

/**
 * Spec §2.1: what the `GET` rule needs, acquired by the analyzer from the metadata reads (the
 * scanner reads nothing). `unknown`: a program include with no or several `contextRef`s.
 */
type GetContext =
  | { kind: 'no_logical_database' }               // also every function group include and module
  | { kind: 'logical_database'; name: string }
  | { kind: 'unknown' };

/** Spec §4.4: how an element is called, without reading it. */
type ElementInterface =
  | { kind: 'statement'; include: string;                      // form, module
      firstLine: number; lastLine: number; text: string }      // text: keyword through period
  | { kind: 'definition'; part: LocatedPart }                  // spec §4.4's table
/** Each text once: elements that share a definition (the methods of one local class) name the same entry. */
interface InterfaceAnswer {
  entries: readonly { id: number; interface: Located<ElementInterface> }[];
  /** One per element asked that has an interface (events, function modules: absent). */
  elements: readonly {
    from: FullAddress;                 // as asked (a local method's possibly provisional)
    address: Located<{ address: FullAddress; ref: string }>;  // canonical (spec §4.1 `resolve`)
    entry: number;
  }[];
}
/** Spec §4.1, `resolve`: a target made canonical. */
interface Resolved { target: Target; address: FullAddress; ref: string }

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
  readings: { outline: typeof readObjectOutline; navigation: typeof readNavigationTarget;
    /** adt-strategies: `program:logicalDatabase/program:ref/@adtcore:name`, absent when none. */
    logicalDatabase: typeof readProgramLogicalDatabase;
    /** adt-strategies: every `include:contextRef` of an include's metadata. */
    includeContexts: typeof readIncludeContexts };
  scanner: BlockEndScanner;
  logger?: ILogger | undefined;
}
```

`IncludeReaders` has one member per row of spec §2.2, each the `IAdtReadable<…, IAdtWireResponse,
…>` atom of that kind's accessor. The shipped `AdtCodeAnalyzer` satisfies lib's `CodeAnalyzer`
structurally; the package does not import lib.

### 1.4 mcp-abap-adt `lib`

```ts
interface CodeAnalyzer {
  outline(object: SourceObject, options: { version: AdtReadVersion }):
    Promise<Located<SourceOutline>>;
  part(object: SourceObject, targets: readonly Target[], options: {
    version: AdtReadVersion;
    source?: { include: string; text: string } | undefined;
    /** An outline this call already read: used as is, no outline request. */
    outline?: SourceOutline | undefined;
  }): Promise<Located<readonly LocatedPart[]>>;
  /**
   * Spec §4.4: the interface of each of `elements` (readable addresses of `outline`, and a local
   * method's `provisional` one, which this call resolves), read at
   * `version`. Every element that has an interface names its entry; events and function
   * modules none. An entry's text is in the answer itself, also when a filter kept a method but
   * not its class.
   * A refusal of one element is that element's; only SAP's refusal of the whole envelope is the
   * call's `SapAnswer`.
   */
  interfaces(object: SourceObject, elements: readonly FullAddress[], options: {
    version: AdtReadVersion; outline: SourceOutline;
  }): Promise<Located<InterfaceAnswer>>;
  /**
   * Spec §4.1, "One include": each target made a canonical address and `ref`. A full address or a
   * `ref` is canonical by contract and returned as it is, with no request. A short form is
   * matched in three steps, always against canonical includes:
   *   1. candidates: the outline's readable elements (provisional ones included) whose `type`,
   *      `name`, `scope`, `side` and `occurrence` equal the fields the short form gives;
   *   2. every provisional candidate is navigated (without a body) and takes the include SAP
   *      names; one whose navigation SAP refuses drops out with its refusal kept. No source is
   *      read and the scanner does not run here: a candidate SAP answered stays a candidate, and
   *      its text is checked once the resolved target is located (`part`'s identity check);
   *   3. when the short form gives `include`, only candidates whose canonical include equals it
   *      remain (a provisional `…D01` is never compared, only its canonical `…P01`).
   * Exactly one remaining is resolved; none is `not_found` (naming the dropped candidates'
   * refusals when there are some); more than one is `ambiguous`, listing every canonical
   * address. Nothing is chosen by order. A refusal is that target's. `part` and the write path
   * resolve short forms through this; `interfaces` resolves the provisional elements it is given.
   */
  resolve(object: SourceObject, targets: readonly Target[], options: {
    version: AdtReadVersion; outline: SourceOutline;
  }): Promise<Located<readonly Located<Resolved>[]>>;
  /** Spec §5.5: is `include` a source of `object`, by the outline given. No request. */
  member(object: SourceObject, include: string, options: { outline: SourceOutline }):
    Located<{ include: string }>;
  /**
   * Spec §5.6: the container located in `source.text` (by `part`, with the same outline), the new
   * name checked absent in its scope of `outline` (`already_exists`), the anchors from the scanner.
   */
  insertion(object: SourceObject, container: InsertContainer, element: InsertElement, options: {
    version: AdtReadVersion; source: { include: string; text: string }; outline: SourceOutline;
  }): Promise<Located<{ container: ContainerBlock; anchors: InsertAnchors }>>;
}
type CodeAnalyzerFactory =
  (client: AnalyzerMembersFactory, connection: IAbapConnection) => CodeAnalyzer;

type InsertContainer =
  | { include: string }                                         // an include container
  | { address: FullAddress | ShortAddress } | { ref: string };  // class, local class, interface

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

### 1.5 Refusals

Every refusal is `{ code, message, …payload }`, a discriminated union on `code`. The message is
fixed words plus the payload's values, never SAP's text. It is answered as the tool's error answer
with the payload as fields.

| Code | Raised by | Payload |
|---|---|---|
| `not_found` | analyzer | `target` |
| `ambiguous` | analyzer | `target`, `matches: FullAddress[]` |
| `not_readable` | analyzer | `address` or `type`, `reason` (`informational` \| `abbreviated_name`) |
| `get_unclassified` | analyzer | `address`, `include`, `line`, `reason` (`neither` \| `both` \| `no_context`): a `GET` statement the scanner cannot classify (spec §2.1) |
| `event_count_mismatch` | analyzer | `address`, `include`, `outline_count`, `found_count` |
| `duplicate_address` | analyzer | `address` |
| `ref_invalid` | analyzer | `reason` (`undecodable` \| `foreign_include`) |
| `start_mismatch` | analyzer | `address`, `field` (`include` \| `type` \| `side` \| `name` \| `scope`), `line` |
| `end_mismatch` | analyzer | `address`, `sap_end_line`, `derived_end_line` |
| `include_not_member` | analyzer | `include`, `object` |
| `bad_nesting` | analyzer | `address`, `line`, `statement` (its first keyword) |
| `unbalanced` | analyzer | `address`, `line`, `terminator` |
| `crosses_include` | analyzer | `address`, `line` |
| `no_end` | analyzer | `address` |
| `inside_macro` | analyzer | `address`, `line` |
| `unlexable` | analyzer | `include`, `line` |
| `include_unknown` | analyzer | `include` (a link of no shape of spec §2.2) |
| `event_not_found` | analyzer | `address`, `include` (no statement opening that event in the include the outline names) |
| `range_outside` | lib | `address`, `line_count` |
| `range_needs_one_target` | lib | `targets` (the count) |
| `range_with_size` | lib | — |
| `filter_without_parts` | lib | `filters` (their names) |
| `targets_empty`, `edits_empty` | lib | — |
| `edits_with_source` | lib (compact) | — |
| `source_changed` | lib | `source_hash` (current), `etag?` (current), `reason` (`hash` \| `etag` \| `include_moved`) |
| `edits_span_includes` | lib | `includes: [string, string]` |
| `edits_overlap` | lib | `edits: [number, number]` (indexes) |
| `relative_to_required` | lib (schema) | — |
| `diff_malformed` | lib | `edit`, `hunk?`, `line`, `reason` (`header` \| `counts` \| `no_newline_marker` \| `new_start` \| `line_prefix`) |
| `hunk_mismatch` | lib | `edit`, `hunk`, `line` |
| `hunk_outside` | lib | `edit`, `hunk`, `element_lines` |
| `hunks_overlap`, `hunks_order` | lib | `edit`, `hunks: [number, number]` |
| `shares_lines` | lib | `address`, `shares` |
| `spans_includes` | lib | `includes: [string, string]` |
| `section_missing` | lib | `address`, `section` |
| `already_exists` | lib | `address` |
| `not_writable` | lib | `include` |
| `insert_shape_mismatch` | lib | `container` (`class` \| `interface`), `edit` |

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
| `GET <node> [LATE] [FIELDS f1 f2 …]` (`ABAPGET-`: a logical database event) | yes, when the `GET` rule below classifies it so |
| `AT` with anything else (`AT FIRST`, `AT NEW`, `AT END OF`, `AT LAST`) | no: a control level in a loop |

**The `GET` rule.** A `GET <node>` handler exists only in an executable program with a logical
database attached (keyword documentation, `ABAPGET-`). SAP states the attachment in the
program's metadata (measured onprem 2026-11-29, design §2): `GET /sap/bc/adt/programs/programs/<p>`
answers `<program:logicalDatabase><program:ref adtcore:name="…"/></program:logicalDatabase>` for
a program with one and no such element for a program without; an include's metadata
(`/programs/includes/<i>`) names its main program in `include:contextRef`. So, before
classifying, the analyzer reads the context of the include holding the handler:

- a program's main source: that program's metadata;
- a program include: the include's metadata, then the metadata of its one `contextRef`
  program; no `contextRef`, or more than one, is `no_context` for every `GET` of the include;
- a function group's include or module: none (a function pool has no logical database), no read.

**Without a logical database no `GET` is a handler**: every `GET` statement is ordinary and ends
nothing. **With one**, every statement whose first token is `GET` is classified from the keyword
documentation:

- **ordinary**: its second token is one of `BADI`, `BIT`, `CURSOR`, `DATASET`, `LOCALE`,
  `PARAMETER`, `PERMISSIONS`, `PF-STATUS`, `PROPERTY`, `REFERENCE`, `RUN` (`GET RUN TIME`) or
  `TIME` (`GET TIME`, `GET TIME STAMP`). These are the `GET` entries of the alphabetical
  statement list (`ABENABAP_SHORTREF`) plus the EML `GET PERMISSIONS` (`ABAPGET_PERMISSIONS_SHORT`,
  `…_LONG`, `…_DYN`). That list states it is out of maintenance and not guaranteed complete, and
  it lacks `GET PERMISSIONS`; so the list is a closed table of this package, changed only with a
  documentation reference;
- **a logical database handler**: exactly `GET <node>`, then optionally `LATE`, then optionally
  `FIELDS` with one or more names, then the period; `<node>` one name token;
- **refused**, `get_unclassified`, naming its line: a `GET` that is neither (`neither`), or that
  is both (`both`: a node named like an ordinary form's second token, `GET TIME.` read as a node
  `TIME` or as `GET TIME`). The scanner never guesses.

**The cost**: a handler's part read (by address, short form or `ref`) and a locked write of one
read one program metadata `GET` for a program's main source, two (the include's, then its
program's) for a program include, none in a function group, beside the include's source `GET`.
Other parts read none.

A refusal applies to every handler whose end is decided by a scan over that line: every handler
of the include whose start precedes it and whose end would follow it. Blocks with their own
terminator (`FORM`, `METHOD`, …) are not affected. This rule replaces the outline-based
`GET`-event rule: it reads the include and its context metadata, never the outline, so a `ref`
read needs no outline.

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
each ordinary form (`GET TIME FIELD t.`, `GET TIME STAMP FIELD ts.`, `GET RUN TIME FIELD r.`,
`GET BIT …`, `GET BADI …`, `GET CURSOR …`, `GET DATASET …`, `GET LOCALE …`, `GET PARAMETER …`,
`GET PF-STATUS …`, `GET PROPERTY …`, `GET REFERENCE …`, `GET PERMISSIONS …`) inside a handler, not
an end; `GET spfli.`, `GET spfli LATE.`, `GET spfli FIELDS carrid connid.`, `GET spfli LATE FIELDS
carrid.` as handler starts ending the handler before; `GET TIME.` (`get_unclassified` `both`);
`GET spfli INTO x.` and `GET.` (`neither`); a `GET` line refusing the handler whose range spans it
and not a `FORM` that contains it; a `ref` read of a handler with no outline request; the
context: a program without a logical database whose include holds `GET spfli.` and `GET TIME.`
(both ordinary, no end, no refusal); the same text with a logical database (`GET spfli.` a
handler start, `GET TIME.` `both`); a program include with one `contextRef` (two metadata reads),
with none and with two (`no_context` on its `GET`s, its handlers without a `GET` read as usual);
a function group include (no metadata read, every `GET` ordinary); the recorded metadata of a
program with a logical database and of one without. Each rule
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

Each path makes exactly these requests in this order; any other request fails its unit test.
"Navigation" is one request per element, all in one `/communication/batch` envelope on onprem and
cloud (both measured), one by one on any other variant.

| Path | Trace |
|---|---|
| outline: class, interface, program, include | `GET <object>/objectstructure` |
| outline: function group | `GET <group>/objectstructure`, `GET <its first listed include>/objectstructure` |
| part: class or interface, by address | the outline; one source `GET` per distinct include |
| part: class or interface, by `ref` | one source `GET` per distinct include (no outline, no navigation) |
| part: program, include or function group, by address | the outline (a group: both); the source `GET` of the link include of every local class whose `definition` side is a target; one envelope: every target but handlers navigated (a local class's definition with that source as the body); one source `GET` per distinct `address.include` not yet read (spec §4.1, "One include") |
| part: program, include or function group, by short form | the outline (a group: both); the source `GET` of the link include of every local class whose `definition` side is a target; **one envelope** holding every navigation of the call: each provisional candidate of a short form (without a body; its answer resolves it and is its start, spec §1.4) and every other target but handlers (a local class's definition with its link include's source as the body); one source `GET` per distinct `address.include` not yet read; then each resolved target located and checked in its text |
| part: program, include or function group, by `ref` | the source `GET` of a local class definition's link include where one is a target; one envelope: every target but handlers navigated; one source `GET` per distinct include not yet read; no outline |
| part: an event handler, by address or short form | the outline; the context metadata (spec §2.1's cost: one program read, or an include's and its program's, none in a function group); the source `GET` of `address.include`; **never a navigation** |
| part: an event handler, by `ref` | the context metadata as above; the source `GET` of `address.include` (the outline count is the `ref`'s, spec §4.1); no outline; **never a navigation** |
| part: several targets in one include | as above, the source `GET` once |
| part: targets in two includes | as above, one source `GET` per include |
| part: function module (`FUGR/FF`, as the object or by address or `ref`) | the module's source `GET` (no outline, no navigation) |
| part with `source` and `outline` given (the locked write) | navigation where the path above has it (a local class's definition with `source.text` as the body; never an event); for an event handler target the context metadata `GET`s of spec §2.1; **no outline request, no source `GET`** |
| part: a local class's `definition` side, program, include or function group | the outline (by address); the source `GET` of the include the element's link names; its navigation with that source as the body (in the envelope); an answer in another include is `start_mismatch` `include`, and **no further request** follows (no `GET` of that include). Its `implementation` side: navigation without a body, as any element |
| `interfaces`: class or interface | one source `GET` per distinct include holding a kept method's definition block (SAP's position: no navigation); no outline request |
| `interfaces`: program, include or function group | the source `GET` of every distinct include a local class's link names; then one envelope: every form, module and local interface asked navigated without a body, every local method asked navigated without a body (its answer gives its `address.include`), every local class with its link include's source as the body; then one source `GET` per distinct include not yet read; an answer outside its unit is that element's refusal (spec §4.1); no outline request (it is given), no navigation of an event |
| `interfaces`: a local method asked (alone or with others) | its local class's definition as that row prescribes (the class's link include's `GET`, the class navigated with that source as the body), also when the filter excluded the class; and the method's own navigation without a body for its canonical address, in the same envelope |
| `interfaces`: a local interface method asked (alone or with others) | its local interface's definition: the interface navigated **without a body** (measured: `PN` answers its `INTERFACE` statement, design §2), also when the filter excluded the interface; then the source `GET` of its include; no navigation of the method (it has no implementation: its address keeps its link's include) |
| `interfaces`: only events, function modules and informational elements asked | none |
| `member` | none (it reads the outline given) |
| `insertion` | navigation where its container's `part` has it; no outline request, no source `GET` |
| update | spec §5.8, the write-path trace table |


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

- **Added**: `readNavigationTarget` (spec §1.2). **Follow-up in PR B** (spec §2.1's context):
  `readProgramLogicalDatabase` (a program's metadata → the logical database's name, or
  `undefined` without `program:logicalDatabase`) and `readIncludeContexts` (an include's metadata
  → every `include:contextRef` with its `adtcore:uri` and `adtcore:name`), plain parsing, no
  regular expression; tests over the recorded metadata of a program with a logical database, one
  without, and an include with one `contextRef`. `readObjectOutline` is unchanged: its links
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

- `new AdtCodeAnalyzer(options: AdtCodeAnalyzerOptions)` implements `outline` and `part` by the
  traces of spec §2.3. It builds members only through `options.client`: over `options.connection`,
  and over `new AdtBatchConnection(options.connection, { endpoint: 'communication' })` for the
  envelope. It never calls `makeAdtRequest` and writes no ADT path beyond the shape constants of
  spec §2.2.
- **Readable and addresses** per design §5.0: `scope` from the outline's nesting;
  `duplicateAddress` marking (a handler's `occurrence` keeps its address unique, spec §2.1); a
  short form resolved only to exactly one match.
- **One include** (the owner's rule). A local class and an event are part of the code unit
  that holds them, one include. For a local class's definition, a local method and an event,
  the part is read from that include, a definition's navigation body is that include's source,
  and the lock target and the write are that include's. Navigation stays inside it: an answer in
  another include is refused, never followed, and no other include is searched. The unit, which
  is `address.include`:
  - an event: the include the outline names; found there by the scanner (spec §2.1);
  - a local class's definition: the include its outline link names; navigated with that
    include's source as the body; an answer in another include is `start_mismatch` `include`;
  - a local method: the include SAP names for its implementation, the answer of its
    navigation without a body. The outline link may name another include (measured: a function
    group's local method's link names the class-definition include `…D01`, its navigation
    answers `…P01`, design §2). So `outline()` keeps a local method's address `provisional`
    and internal (no `address`, no `ref`), and one navigation makes it canonical: the `parts`
    view through `interfaces` (whose `elements` carry each canonical address and `ref`), a short
    form in `part` and in the write path through `resolve`. Callers pass canonical addresses only.
    **Matching a canonical address to an outline**: a local method's canonical address matches
    the outline element of the same `type`, `name`, `scope` and `side` whose provisional include
    is the link's; its `include` is then checked by navigation, not by the outline: an answer in
    another include than `address.include` is refused, `start_mismatch` `include` on a read,
    `source_changed` `include_moved` under the lock (the lock was taken on `address.include`, so
    nothing is written). A caller that builds a local method's address with the link's include
    gets that refusal, never a write to another include;
  - a class's or an interface's element: the include of SAP's position; any other program
    element (form, module, local interface): the include its link names, its navigation's
    answer required there (`start_mismatch` `include`).
  - A local class's `implementation` side whose navigation answers its definition (measured in a
    function group whose definition has its own include, design §2) is `start_mismatch` `side`:
    SAP states no implementation start there; its methods stay readable as local methods.
  No path crosses includes: what is read, navigated, locked and written is `address.include`.
- **`ref`**: base64url of the UTF-8 JSON
  `{ "v": 1, "address": FullAddress, "link": string, "position"?: { "start": [l, c], "end": [l, c] }, "handlers"?: number }`
  (`handlers`: an event handler's outline count, spec §2.1).
  Anything that does not parse to exactly this shape is `ref_invalid` `undecodable`. Its
  `address.include` must have a shape of spec §2.2 the object can hold, by plain string
  comparison, else `foreign_include`: a class's own `source/main` or its local includes; an
  interface's or a program include's own source; for a program, its own `source/main` or any
  program include (`/programs/includes/<i>/source/main`); for a function group, any include or
  module under `/functions/groups/<g>/`. That an include of the program shape is the program's
  own is not read without the outline: a read takes it as it is, and a write checks membership on
  O under the lock (`include_not_member`).
  A class or interface `ref` takes its `position`'s start; a program `ref` navigates its `link`.
  Either way `scanner.locate` runs on the text read: identity, the end derived from the text, and
  (class, interface) the comparison with SAP's end. Stale is `start_mismatch` or `end_mismatch`. A
  write never takes the position or link as its location (spec §5.5).
- **The end is derived, always**: for every kind and every path, `firstLine`/`lastLine` come from
  `scanner.locate` over the text; SAP's `end` only feeds the `end_mismatch` comparison.
- **`member`**: an include is a source of the object when, in the outline given, it is the root's
  own source, the include of any element, or a listed include element (`PROG/I`, `FUGR/I`) or
  module (`FUGR/FF`); a class's local include (`…/oo/classes/<the class>/includes/<x>`) is the
  class's by its address, whether or not an element sits in it; a function module's one source is
  itself. Otherwise `include_not_member`.
- **`insertion`**: locates the container in `source.text` (an element container through `part`,
  both sides of a class); checks the new name against the given outline's elements in the
  container's scope (`already_exists`); asks `scanner.anchors`, which finds the section statement
  and its last statement (`section_missing`), the `ENDCLASS` / `ENDINTERFACE` line, or the
  include's last statement, each checked not to share its line (`shares_lines`); a class whose
  definition and implementation are in two includes is `spans_includes`.
- **Function modules**: a `FUGR/FF` element of a group's outline is readable, its address
  `{ include: <module source>, type: 'FUGR/FF', name, scope: [group], side: 'implementation' }`
  and a `ref` without position; its part is the whole module source. An object `FUGR/FF` is
  located the same way with no outline request; `getObjectOutline` is never called for it.
- **`source` given**: every target is located in `source.text`; a target whose include differs
  from `source.include` is `start_mismatch` `include`; no source `GET`. With `outline` given too
  (the locked write) no outline is requested; only the navigation and, for an event handler
  target, the context metadata `GET`s are; without it the outline is requested once, as for any
  part read.
- **The lexer and `BlockEndScanner`**: design §5.2 and §5.4 and spec §2.1; identity over the whole
  address, scope from the lexer's own block stack. Plain string code.
- **A local class's definition start** (goal; design §5.2; measured onprem 2026-11-29): the
  `definition` side is navigated with the source of the include the element's link names sent as
  the body (`source`), so SAP answers its `CLASS <name> DEFINITION` statement; the block runs to
  the first `ENDCLASS` after it. The `implementation` side is navigated without a body. Each start
  then passes `locate` (identity, nesting, boundary): a start that reads as the other side is
  `start_mismatch` `side`, and no statement is searched for instead. In a global class's local
  includes the class outline gives the positions (spec §4.1's class path), so no navigation.
- **Event handlers** are never navigated: `scanner.handler` on the include the outline names
  (spec §2.1), each handler its own part. A handler's `ref` carries the outline's count of that
  event's handlers in its include, so a `ref` read checks `event_count_mismatch` without an
  outline; the locked write checks it on O.
- **A local class's event (`PLE`)** is informational.
- `LocatedPart.etag` is the `etag` header of the source read's wire answer.
- No hashing, no cache, no regular expression, no timer.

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
  `ENDMETHOD` is `end_mismatch`; a declaration whose SAP end spans `TYPES BEGIN OF` … `END OF` as
  separate statements is `end_mismatch` (fail-closed).
- **`member` and `insertion`** (unit): a listed include, an element's include, a class local
  include with no element, a module; an include of another program (`include_not_member`); each
  anchor kind; `section_missing`; a shared `ENDCLASS` line; `already_exists`; `spans_includes`.
- **`GET` rule** (unit): spec §2.1's `GET` cases by address, short form and `ref`, the `ref`
  read's trace holding the context metadata `GET`s and the source `GET`, no outline; the
  `GetContext` passed to the scanner asserted per case (a typecheck refuses a `handler` call
  without it).
- **Boundary** (unit): `ENDMETHOD. METHOD b.`; a chained declaration; a trailing comment and pragma
  after the end (accepted); ABAP Doc above a declaration (outside the part).
- **Addresses and `ref`** (unit): duplicates; the short form with zero, one, two matches; a
  local method's short form with `include` `…P01` matched against its canonical include (its
  provisional is `…D01`: resolved), with `include` `…D01` (`not_found`), without `include` and
  two same-named methods of one class's scope in two includes after resolution (`ambiguous`, both
  canonical addresses); lib passing a kept provisional element to `interfaces` (`address ??
  provisional`) and the `parts` answer carrying its canonical address; `ref`
  round trip, a program include's `ref` issued in its program's outline among them; each
  `ref_invalid` reason (`foreign_include`: another class's include, another group's include); a
  stale `ref` of each kind; `resolve`: a short form of a local method made canonical by one
  navigation, a short form of a form matched with no request, a full address and a `ref`
  returned as they are with no request, a refusal per target; `outline()` answering no
  `address` or `ref` for a provisional element.
- **Traces** (unit, recording connection): every row of spec §2.3 exactly, per variant; a function
  module never requests an outline; `source` given makes no source `GET`.
- **No limits** (unit): 500 navigation targets go in one envelope, uncapped; SAP's refusal of the
  envelope is the `SapAnswer`, never a partial success.
- **Interfaces** (unit, recording connection, the trace of spec §2.3 exactly):
  - a form whose opening statement runs over several lines with `USING`, `CHANGING`, `TABLES`,
    `RAISING`, a `"` comment, a `*` comment line and a literal holding a `.` inside it: `text`
    is the exact source through the closing period, its lines right; a module `MODULE x INPUT.`
    and `MODULE x OUTPUT.`; a form in a function module's source (its include the module's);
  - a navigated start that is not the element's statement (another form's, a `PERFORM`) is that
    element's `start_mismatch`, the other elements answer; a statement with no period before the
    include's end is `no_end`; an unlexable include refuses each element in it, naming the line;
  - a local class's definition: the trace has the link include's `GET` before the envelope and
    the navigation carries exactly that source as its body; the answered start read as
    `CLASS x DEFINITION`, the block to the first `ENDCLASS`; planted: an answer that lands on
    `CLASS x IMPLEMENTATION` (`start_mismatch` `side`, no further request, no search); one that
    lands on another class's definition (`start_mismatch` `name`); a definition whose
    `ENDCLASS` is missing (`no_end`); the implementation side navigated with no body;
  - no event is navigated: a recording connection that fails the test on any navigation of a
    `PE` or `PLE` fragment, run over every path (part by address, short form and `ref`,
    `interfaces`, the locked write);
  - a local interface; a local method (`PLM`) answers its local class's `definition` entry, with
    the class's reads and the method's own navigation without a body (spec §2.3's local-method
    row); a local interface method (`PNM`) answers its local interface's `definition` entry,
    the interface navigated without a body and **the method not navigated** (spec §2.3's
    local-interface-method row); events, function modules and informational elements answer
    nothing and cause no request; only such elements asked: zero requests; a class's and an interface's methods: their
    declarations, one source `GET` per include, no navigation;
  - SAP refusing one navigation inside the envelope, and one include's `GET`: only those
    elements carry the `SapAnswer`; SAP refusing the envelope: the call's `SapAnswer`;
  - 500 forms asked go in one envelope, uncapped.
  The recordings are the navigation answers measured onprem on 2026-11-29 (design §2): a local
  class navigated without a body (its implementation, in a one-include program) and with the
  include's source as the body (its definition); recorded, sanitised, by the live run into the package's
  fixtures.
- **Sources** (unit): a scan of the package refuses `makeAdtRequest`, an ADT path literal outside
  the shape constants, a regular expression literal or `RegExp`, a timer, and any import or
  `require` of an `@abaplint/` module or `abaplint`; its `package.json` declares no such
  dependency in any section (the goal: no abaplint). An embedder's own analyzer is not checked.
- **Live**: spec §6's rows.

### 4.3 Docs

The package README (what it answers, the interfaces of spec §4.4, the seams, the closed tables, the refusals, a custom
`BlockEndScanner` example), its CHANGELOG — at least these. The repository's CLAUDE.md package list
is the owner's to change.

### 4.4 Interfaces

`interfaces(object, elements, { version, outline })` answers, per element, the interface of
design §6.1, by the trace of spec §2.3:

| Element | `ElementInterface` | How |
|---|---|---|
| form (`PU`), dialog module (`PM`) | `statement` | navigation gives the start; `scanner.statement` checks identity (the statement is `FORM <name>` / `MODULE <name>`, scope as the address) and finds the closing period by the lexer; `text` is the exact source from the statement's first keyword through that period, comments, blanks and line ends inside it kept; `firstLine` / `lastLine` its lines |
| local class (`PL`), local interface (`PN`) | `definition` | the `definition` part of the element (spec §4.1: a local class navigated with its link include's source as the body): `LocatedPart`, whole lines, `shares` as for any part |
| local method (`PLM`), local interface method (`PNM`) | `definition` | its local class's (interface's) definition, as that row; the same entry as its container's, read also when a filter kept the method and not its container |
| a global class's or interface's method (`CLAS/OC`, `INTF/OI`) | `definition` | its `definitionBlock` (SAP's position, design §5.1): the declaration, the end derived, `shares` as for any part (a chained `METHODS: a, b.` is `statement`) |
| a method of a local class in a global class's local include | `definition` | its local class's `definitionBlock` (SAP's position), one entry per local class |
| event (`PE`), function module (`FUGR/FF`), any informational element | — | no entry, no request |

- `elements` are addresses of `outline`; an address not in it is `not_found` for that element.
- Each element's `interface` is its own `Located`: SAP refusing its navigation (inside the
  envelope) or its include's source `GET` is that element's `SapAnswer`; a scanner refusal
  (`start_mismatch`, `no_end`, `unlexable`, `inside_macro`) is that element's `AnalyzerRefusal`. The other elements answer. SAP's
  refusal of the envelope itself is the call's `SapAnswer`, never a partial success.
- No limit: every element asked is navigated, in one envelope; every entry's text is answered.
- Event handlers have no interface; nothing here reads or classifies them.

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
the outline it already read, where `elements` is, for every kept readable element, its
`address ?? provisional`: a local method has no `address` before resolution, so its
`provisional` one is passed and never dropped. A local method's provisional element is
`readable: true`. The `parts` answer gains
`interfaces: [{ id, …entry }]`, each text once, and each kept element with an interface carries
`interface: <id>`:

| Entry | Shape |
|---|---|
| a form's or module's statement | `{ kind: "statement", include, first_line, last_line, text }` |
| a definition: a local class's or local interface's (its methods name it too), a global class's or interface's method's declaration | `{ kind: "definition", include, first_line, last_line, text, shares }` |
| refused | `{ kind: "refusal", code, …payload }` (spec §1.5) or `{ kind: "sap", … }` as `answer()` gives a member's failure |

An event, a function module and an informational element carry no `interface`. A filter that
keeps a method and not its class still answers the class's definition entry. A local method's
`address` (and `ref`) in the `parts` view is the one `interfaces` answers, its include the one
SAP's navigation named (spec §4.1, "One include"); a local method whose navigation SAP refuses
carries no address and answers its refusal.

- `kinds` and the answer without `view` call no `interfaces` and stay as they are.
- **The extra reads**, per call with `parts` (spec §2.3): for a class or an interface one source
  `GET` per distinct include holding a kept method's declaration, no navigation; for a program,
  an include or a function group the link includes of the kept local classes and of the local
  classes of kept local methods (their definitions are navigated with that source), one envelope of
  navigations (one per kept form, module, local class, local interface and local method, per
  local class of a kept local method, and per local interface of a kept local interface method)
  and one source `GET` per distinct include not yet read. A filter that
  keeps only events, function modules and informational elements adds none.
- **Cloud**: programs have no outline there. `PROG/P` is not in the cloud's `object_type`
  (`OUTLINE_TYPES` in `handleGetObjectOutline.ts`), so the schema refuses it before any request
  and no interface arises; the model reads a cloud program by size, then whole or by line range.
  A function group's interfaces, and those of its includes through `PROG/I`, are served as on
  premise.
- The `version` of the interface reads is the outline's.

### 5.4 `GetSourcePart` (read-only and full sets)

`object_type`, `object_name`, `function_group` (with `FUGR/FF`), `version` (default `active`),
`targets` (each `{ address }` or `{ ref }`, at least one, else `targets_empty`), `start_line` /
`end_line` (relative to the element; only with one target, else `range_needs_one_target`).
Answers per element: `address`, `include`, `text` (its lines, or the range), `first_line`,
`last_line`, `line_count`, `shares`, and the include's `source_hash` and `etag?`. A range outside
the element is `range_outside`.

### 5.5 `UpdateSourcePart` (write sets)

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
   - `analyzer.part(object, targets, { version: 'inactive', source: { include, text: T }, outline: O })`
     for every replace and element-relative diff target: navigation where needed, located in T,
     the end derived from T, identity and boundary checks on T. A target now in another include
     is `source_changed` `include_moved`;
   - `analyzer.insertion(…, { version: 'inactive', source: { include, text: T }, outline: O })` for
     every insert, and the method shape checked against the resolved container
     (`insert_shape_mismatch`).
   Every pre-lock location is discarded.
4. The merge on T (spec §5.6); one write of the merged text with the lock target's handle; unlock.
5. The answer: each edit with its new line range, and `sent_hash`.

### 5.6 The merge and the diff grammar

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

### 5.7 Sets, compact, batch, legacy

- `GetSourcePart` in the read-only and full sets; `UpdateSourcePart` in the write sets;
  `available_in` per object kind (spec §6).
- **Compact**:
  - `HandlerGet` `part: "size"` with the object arguments of that kind's source read;
    `part: "source_part"` with `object_type`, `object_name`, `function_group`, `version`,
    `targets`, `start_line`, `end_line`; `part: "object_structure"` gains `view`,
    `element_types`, `element_name`, `parent`. Validation and answers as the full tools.
  - `HandlerUpdate` gains `edits`, `source_hash`, `etag` for the source kinds; `edits` with
    `source` is `edits_with_source` before any request. One call.
- **Batch mode**: `GetSourcePart`, `UpdateSourcePart`, `source_part` and the outline `view`s are
  "Runs outside batch mode" in `tools/batch-handlers.json`; `part: "size"` is recordable as its
  read is.
- **Legacy**: the legacy sets list neither new tool; on legacy the schemas of the source reads, of
  `GetObjectOutline` where listed, and of `HandlerGet` / `HandlerUpdate` omit `size`,
  `source_part`, `view`, the filters and `edits`. A call that passes them is refused by the
  schema, and the dispatch sends no request.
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
- **Handlers in the outline** (unit): SAP's one entry per handler (the recorded
  `END-OF-SELECTION` twice) gives two readable elements, occurrence 1 and 2, each its own
  address and `ref`; a single entry for two handlers is `event_count_mismatch` for both; an
  abbreviated name (`AT ... VALUE ... CHABASNM`) informational `abbreviated_name`.
- **Outline** (unit): without `view` byte-identical to today's answers on the recorded documents;
  the views and filters; no view chosen by size (a 3 MB recorded outline answers whole when
  asked, `kinds` only when asked).
- **Interfaces in `parts`** (unit, recording connection, the shipped analyzer): every
  `interface` shape of spec §5.3 on the recorded program and function group; the trace exactly:
  the outline, then the envelope and the include `GET`s of spec §2.3; for a class and an
  interface every kept method's declaration text in the answer (its `definitionBlock`), with one
  source `GET` per distinct include and no navigation; a filter keeping one local method and not
  its class answers the class's definition entry; two methods of one class name one entry;
  nothing for `kinds` or without `view`; a filter keeping only events and function
  modules makes the outline request alone; a filter keeping two of thirty forms navigates two;
  one refused element answers its refusal and the others their interfaces; compact
  `object_structure` with `view: "parts"` answers the same.
- **Write path through the real analyzer** (unit; recording connection; the shipped
  `AdtCodeAnalyzer` and scanner, not a fake):
  - the happy path's trace is exactly, per case ("outline" is one `GET …/objectstructure`, a
    function group's two, a function module's none):

    | Case | Trace |
    |---|---|
    | full address, `ref`, include-relative diff, include container | `LOCK`; source `GET`; outline; navigation (program elements but events, which are never navigated); `PUT`; `UNLOCK` |
    | at least one short form | outline (before the lock, for the include); for a local method's short form its navigation (`resolve`, before the lock); `LOCK`; source `GET`; outline; navigation (program elements but events, which are never navigated); `PUT`; `UNLOCK` |
    | an event handler edit | `LOCK`; source `GET`; the context metadata `GET`s (spec §2.1: the program's, or the include's then its program's; none in a function group); outline; `PUT`; `UNLOCK` (no navigation) |
    | a handler edit and a form edit in one include | `LOCK`; source `GET`; the context metadata `GET`s; outline; navigation (the form's); `PUT`; `UNLOCK` |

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
    (`insert_shape_mismatch`); a handler `replace` whose range spans an unclassifiable `GET`
    (`get_unclassified`); a handler `replace` whose occurrence T no longer holds
    (`event_not_found`); a handler count in T that differs from O's (`event_count_mismatch`);
    each with no navigation in the trace;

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
    `address.include` `…P01`; its part read reads `…P01` only; its `replace` locks the `…P01`
    function include and writes it, no request names `…D01`. Planted refusals, each with zero
    `PUT` under the lock and no request to another include: the navigation under the lock answering
    `…D01` (`source_changed` `include_moved`); a part read whose navigation answers another
    include than `address.include` (`start_mismatch` `include`); a local class's definition
    navigated with the body answering another include (`start_mismatch` `include`); a local
    class's `implementation` side whose navigation answers its definition (`start_mismatch`
    `side`); an event present only in another include than the outline's (`event_not_found`);
  - a failure after the lock (SAP refusing the `PUT`, a throw in the merge) still sends `UNLOCK`;
  - the lock and write target of every row of spec §2.2.
- **Merge and diff** (unit): every rule of spec §5.6, each refusal with its payload; pure additions
  at `0`, `n` (refused) and `1 ≤ k < n` (accepted); `new_start` for each hunk form: a change
  (`b > 0`, `d > 0`), a pure addition (`@@ -3,0 +4,2 @@`), a pure deletion (`@@ -5,1 +4,0 @@`),
  each accepted with the right `c` and refused with a wrong one, after earlier hunks that add
  and that remove lines; `b = 0`, `d = 0` refused; `\ No newline at end of file` in valid and
  invalid places; line ends kept; ABAP Doc lines untouched by a `replace`.
- **Seam** (unit): an embedder's `codeAnalyzer` is called and the shipped one is not.
- **Compact parity** (unit): each compact part and the update answer exactly what the full tool
  answers on the same recording.
- **Legacy** (unit): the legacy tool lists, the schemas without the new fields, and a direct
  dispatch with them: zero requests.
- **Prompts and listed-tool snapshots** updated.
- **Live**: spec §6.
- **SAP's storage, measured** (live, onprem and cloud, a shared test class and include): write a
  text with CRLF lines, an LF line, trailing blanks and no final line end; record the text sent,
  `sent_hash`, the text read back, its hash and every difference. The result goes into
  `SOURCE_PARTS.md` §2 and the ERRATA. `sent_hash` is documented as the hash of the text sent,
  never as the stored one.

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
include. "—" is not
available there; "unit" is covered by unit tests only.

| Object kind | Operation | Onprem | Cloud |
|---|---|---|---|
| class `source/main` | size, outline views, part (method implementation and definition, class definition), replace, insert method, element diff, include diff | live | live |
| class local includes | part, replace under the class's lock, ABAP Doc kept | live | live |
| interface | size, outline views, part, replace, insert method | live | live |
| program (main) | size, outline views, part (event, form, module, local class definition and implementation, local method), replace, insert form | live | — (no outline, no writes) |
| logical database handlers | an existing executable program with a logical database attached (`program:logicalDatabase` in its metadata) and `GET <node>` handlers, found among delivered programs in plan task 4.12: its outline's handler entries recorded (their names for `GET`, `GET … LATE`, `GET … FIELDS …` as SAP writes them, into design §2); every handler located, its boundaries equal to the source read back, the ordinary `GET`s inside them not ends; any naming that does not match spec §2.1's identity recorded and refused, not assumed | live (read-only) | — |
| program event handlers | each handler a part (an event with one handler and one with two, by occurrence), equal to its lines in the source read back; the trace without a navigation; a replace of the second handler; a `PLE` target refused | live | — |
| local class definition by navigation with the source | the program's and the function group's local classes: the `definition` part starts at `CLASS … DEFINITION` (the measured answer of design §2 on the program, measured on the function group by this run) | live | live (function group) |
| program interfaces in `parts` | every form's and module's statement equal to its lines in the source read back; every local class's and local interface's definition equal to its definition part; every local method and local interface method naming its container's `definition` entry, also under a filter that keeps the method alone, and a local method's canonical address carrying the include SAP named; events none | live | — (no outline) |
| function group interfaces in `parts` | as for a program, on the shared function group (a local class defined in its own include among them) | live | live (records which statement a local class navigates to on cloud, into design §2) |
| program include | size, part, replace under the include's lock | live | — |
| function group include | outline (by include), part (form, module, local method), replace under the include's lock | live | live |
| function module | size, part, include diff under the module's lock | live | live |
| function group main source | write | unit (`not_writable`) | unit |
| local method links | identity decides the side | live | live |
| SAP's storage of line ends | measured | live | live |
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
