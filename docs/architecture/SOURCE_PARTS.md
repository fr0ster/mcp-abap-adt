# Source Code Whole or in Parts

How a model reads an ABAP object's source whole or in parts, and how it changes one part
without holding the whole object in its context. This document is the design.

## 1. Scope: three groups, one of them changes

What MCP reads falls into three groups:

| Group | What | Design here |
|---|---|---|
| 1. Information about a set of objects | search results, dumps, package contents, transport tasks | unchanged: these already answer at `detail` levels |
| 2. Metadata as an XML document | domains, data elements and the other objects whose characteristics are XML | unchanged: such a document can hardly be made smaller |
| 3. Source code | classes, interfaces, programs, includes, function groups and modules | **read whole, as today, or in parts; and changed in parts** |

Every rule below applies to group 3 only.

The model works in four steps, each optional:

1. **Size.** It reads the object's size (lines, bytes, hash) and decides whether to read the
   object whole or to read the outline.
2. **Outline.** It reads the kinds of elements with their counts, then the elements of the kinds
   or names it wants.
3. **Part.** It reads one element, several elements, or a line range inside one element.
4. **Partial update** (26.1.0). It sends unified diffs of a part it read, or of the whole
   include, with the hash of the text it read. Under the object's lock the server applies them
   to the include as SAP holds it and writes the whole include (§7).

The object's size drops out of the model's context. What the model holds is the outline (or the
part of it that was asked for) and the elements it touches.

## 2. Measured facts this design rests on

Read-only measurements, but for the source write (its storage of line ends, 2026-12-02). Onprem
numbers come from the PR's measurements of 2026-11-27. Cloud numbers were measured on ABAP Cloud
on 2026-11-28 unless another date is given.

**Why parts at all (onprem, 2026-11-27).** Whole reads are fast: the largest class answers
2.3 million characters in 1.4 s, and the largest program 5.4 million in 0.7 s. At roughly 3 to 4
characters a token (an estimate), that is 0.6 to 1.8 million tokens, beyond a model's context.
The bound is the model's context, not ADT's response time. So nothing here makes a read faster;
it makes the answer smaller.

**The outline (`GET <object uri>/objectstructure`, adt-clients' `getObjectOutline`):**

- **Class (onprem and cloud).** Every element's links carry a position,
  `<include>#start=l,c;end=l,c`. Lines count from 1 and columns from 0, and `end` is exclusive.
  The include is `./source/main` or one of the class's local includes (`./includes/testclasses`,
  `./includes/implementations`, `./includes/macros`).
  - Cloud: 332 blocks of two classes were checked against the sources they point into, in
    `main`, `implementations` and `testclasses`. Every `implementationBlock` of a method or a
    local method starts at its `METHOD` and ends at its `ENDMETHOD`, with 0 mismatches.
  - A block's `end` column stops **before** the closing period (`…;end=205,8` ends after
    `ENDMETHOD`, not after `ENDMETHOD.`).
  - A method's `definitionBlock` is its declaration. In a chained declaration (`METHODS: a, b.`),
    it starts at the chain's keyword.
  - The class's own `definitionBlock` is the `CLASS … DEFINITION` … `ENDCLASS` block: the
    attributes, the method signatures and the types, without any method body.
  - The ABAP Doc lines above a declaration lie outside its block.
- **Interface (onprem and cloud, 2026-11-04).** Positions are given as for a class.
- **Program (onprem and cloud).** The outline names events (`PROG/PE`), forms (`PU`), modules, local
  classes (`PL`) and their methods (`PLM`), data, types and includes. It carries **no position**:
  each link is a name fragment, `…/source/main#type=PROG%2FPU;name=X`, in the include the element
  lives in. The outline of one large program is 3 MB, with 519 local classes and 2850 methods.
  - Cloud (trial, 2026-11-29, read-only; recorded in adt-clients' corpus as
    `read-outline-program-abap-cloud`, `read-outline-include-abap-cloud` and
    `navigate-local-class-*-two-includes-abap-cloud`): the repository search answers `PROG/P`
    and `PROG/I` with delivered programs; `GET …/programs/programs/<p>/objectstructure` answers
    `200`, shaped as on premise (`DEMO_ABAP_OBJECTS_EVENTS`, `/AIF/CHANGE_LOG`, `RSA1H000`); an
    include's outline (`/AIF/CONTACT_LIST_TOP`) answers its main program's, rooted at `PROG/P`.
    The analyzer ran unchanged there: all 18 parts of `DEMO_ABAP_OBJECTS_EVENTS`, both
    `END-OF-SELECTION` handlers of `RSA1H000` by occurrence, all 163 of `SEWORKINGAREA`, variant A
    (§5.2) as on premise. Programs can be read on cloud, not created: they are analysable, and
    their live tests use delivered programs, read-only.
- **Function group.**
  - On cloud, the group's own outline lists only its function modules and its includes.
  - The outline of **one of its includes** (`/programs/includes/<include>/objectstructure`)
    answers the whole group, rooted at `FUGR/F`. Measured on a delivered group: 29 modules,
    62 forms, 10 local classes with 45 methods, 3 modules and the data and types, each one a name
    fragment in its include.
  - Onprem: an include's outline names forms, data, modules and includes (469 KB for one large include).
- **A local method's fragment** names the class padded to 30 characters plus the method
  (`name=LCL_X<spaces>INVALIDATE`). The element itself carries `adtcore:name` (the method) and
  `clif_name` (the class).

**Navigation (`POST /sap/bc/adt/navigation/target?uri=<fragment>`):**

- It resolves a name fragment to `adtcore:objectReference adtcore:uri="<include>#start=l,c"`: the
  line of the element's statement, and the column of its name.
- Onprem: measured for a form and an event.
- Cloud, on a function group's elements:
  - form, module, local class and type: `200`;
  - a local method's `implementationIdentifier`: `200`, line `METHOD invalidate.`;
  - a local method's `definitionIdentifier`: **`400` `uriMappingError`, EU/061 "Object … not
    found"**.
- Every start was checked against the include's source.
- Navigation gives the start only. The end is not given.

**Through the server, cloud (trial, 2026-11-30, read-only; `coverage/sourceParts.live.test.ts`,
adt-code-analyzer 0.1.1):** every source read's `part: "size"` and every compact type's answered
the `bytes` of the same source read whole; `GetSourcePart` located all 87 parts of
`CL_ABAP_TYPEDESCR` (its `BEGIN OF … END OF` declaration blocks among them) and both of the
shared interface's, each equal to its lines read back; a function group's parts and a function
module whole; an include's outline (`PROG/I`, `/AIF/CONTACT_LIST_TOP`) answers its main program's,
and that TOP include holds declarations alone (no part), so the include read in parts was the one
of its readable elements (`/AIF/CONTACT_IF_CONSTANTS`, 1 part). The program rows (`PROG/P` parts
view on cloud) wait for the cloud's `PROG/P` outline type in the server.

**The batch envelope:**

- Cloud: three independent navigation POSTs in one `/sap/bc/adt/communication/batch` envelope
  answered `202`, with every part `200` and the same answer as when sent alone.

**The source read:**

- ADT serves no part of a source, measured onprem on 2026-11-04 (`src/lib/handlers/sourceRange.ts`).
- `HEAD` on a source answers `400` (cloud).
- A source `GET` carries `etag` and `last-modified` (cloud).

**The source write: SAP's storage of line ends (measured 2026-12-02, on premise and on the
cloud trial alike; `coverage/partialUpdate.live.test.ts`, the bodies recorded on the suite's
connection).** An interface's source was written whole with `UpdateInterface` (`activate: false`)
and read back at once at the inactive version (`GET …/source/main?version=inactive`). The `PUT`
carried the text exactly as given (`¶` = CRLF, `↵` = LF, `·` = a blank):

| | Text |
|---|---|
| Sent, with a final line end | `INTERFACE zmcp_bld_pu_if PUBLIC.¶` `  "a CRLF line¶` `  METHODS first.···¶` `  "an LF line↵` `  METHODS second.¶` `ENDINTERFACE.··↵` |
| Sent, without one | the same, ending `ENDINTERFACE.··` |
| Read back, both | `INTERFACE zmcp_bld_pu_if PUBLIC.¶` `  "a CRLF line¶` `  METHODS first.¶` `  "an LF line¶` `  METHODS second.¶` `ENDINTERFACE.` |

Every difference, sent → stored: line 3 loses its trailing blanks; line 4's LF becomes CRLF;
line 6 loses its trailing blanks; and with a final line end sent, line 6's LF is dropped. The
same on both systems. Activation changes nothing further: the active text read after
`ActivateObjects` equals the inactive one. So SAP stores a source with CRLF after every line but
the last, no trailing blank, and no final line end, whatever was sent.

The partial update on that text (`UpdateSourcePart`, an include edit adding a line after line 2
and changing line 4): the merged text it sent kept T's form — CRLF after every line but the last,
none at the end, the added line taking line 2's CRLF (§7, the line-end rule) — and SAP's read
back equalled it byte for byte; the answered `source_hash` is the hash of that read back, and the
base's hash, as `GetSourcePart` answers it, the hash of the text exactly as SAP answered it. So on
these systems the line-end rule meets one form only: a mixed T, or a final line end, does not
occur in SAP's answer, and a `\ No newline at end of file` marker that adds a final line end would
be dropped on store (inference from the whole write above, not measured through a marker).

**Onprem, measured on a large program (2026-11-28):**

- A local method's `definitionIdentifier` and `implementationIdentifier` are the same href
  (`#type=PROG%2FPLM;name=…`); navigating either answers `200` at one `#start`. So onprem the
  links do not tell a definition from an implementation (cloud refuses the definition link with
  `400`).
- In a function group (a delivered one, its include's outline) the two links name different
  includes. The definition link is refused, `400` EU/061, as on the cloud; the implementation
  link answers `200`, its start in the implementation include, not the class-definition include
  its link names. So the include of a start is taken from SAP's answer, never from the link.
  Under the one-include rule (§5.2) this local method's unit is the implementation include SAP
  names (`…P01`): its address carries that include, and it is read, locked and written there.
- So a local method's definition link answers `200` in a one-include program and `400` in a
  function group, on premise; the design does not depend on it (the start is navigated from
  the implementation link, and the scanner decides the side).
- A form navigated answers `200` at its `FORM` statement.
- Three navigations in one batch envelope answered `202`, each part equal to its answer alone.
- `HEAD` on a source answers `400`.

**Onprem, measured 2026-11-29** (a delivered demo program whose local classes, local interface
and their implementations share its one include; two delivered function groups):

- A local class (`PL`) has one link, its `definitionIdentifier` (`#type=PROG%2FPL;name=<class>`).
  In the program it navigates to the class's `CLASS … IMPLEMENTATION` statement (the column of
  the name). In a function group whose class definition has an include of its own (`…D01`, named
  by the element's `include` attribute and its link), it navigates to `CLASS … DEFINITION` in that
  include. So navigation does not give a local class's definition start in every case.
- A local interface (`PN`) navigates to its `INTERFACE` statement, and a local interface's
  method (`PNM`) to its declaration inside it.
- A local class's attribute (`PLA`) and type (`PLY`) navigate to their declarations inside the
  class's definition; a local method (`PLM`) to its `METHOD` statement.
- An event (`PE`, `START-OF-SELECTION`) and a local class's event (`PLE`) answered `500` in that
  program (the delivered `DEMO_ABAP_OBJECTS_EVENTS`); `AT USER-COMMAND` there answered `200`
  (`#start=180,3`). The cause is in SAP's handler (below).
- A function group's own outline names its function modules (`FUGR/FF`), forms (`PU`), dialog
  modules (`PM`), local classes (`PL`, each with its `include`) and includes, measured on both
  groups. A form can sit in a function module's source: its link names
  `…/fmodules/<module>/source/main`, and navigation answers its `FORM` statement there.
- A dialog module navigates to its `MODULE <name> INPUT.` statement.
- **A local class's definition, with and without the body** (2026-11-29, `SEWORKINGAREA`,
  whose local class definitions are in `…FCL` and implementations in `…FC1`): navigated with the
  include's source as the body, the local class's link answers its `CLASS … IMPLEMENTATION` in
  `…FC1`; without the body, its `CLASS … DEFINITION` in `…FCL`. In a one-include program it is the
  reverse (above). So neither request alone gives the definition everywhere; one of the two does.
- **A repeated event** (two delivered executable programs, one with `START-OF-SELECTION` twice,
  one with `END-OF-SELECTION` twice): the outline lists one `PROG/PE` entry per block, each with
  the same name and the same link (`#type=PROG%2FPE;name=…`); nothing tells the entries apart.
- **A program's logical-database attribute decides nothing** (2026-11-29). The metadata
  (`GET /sap/bc/adt/programs/programs/<p>`) answers `<program:logicalDatabase><program:ref
  adtcore:name="…"/>`: `D$S` on `ZAC_SHR_PROG`, our own test program, which has no logical
  database, and `D$S` on `RSA1H000`; `PNP` on `RPLMIT00`; `SDF` on `RFBILA00`, `KDF` on
  `RFITEMAP`; absent on `DEMO_ABAP_OBJECTS_EVENTS`, `DEMO_LOGICAL_DATABASE` and
  `DEMO_PROGRAM_GET_EVENTS`. So the attribute is set on a program with no logical database, and
  the earlier reading of `RSA1H000`'s `D$S` as a logical database was wrong. SAP's **outline**
  names the handlers: `RPLMIT00`'s lists `GET PERNR` as a `PROG/PE` event; `ZAC_SHR_PROG`'s lists
  no `GET`. Names, measured on further reports: `get pernr late.` is listed `GET PERNR LATE`,
  `get payroll.` `GET PAYROLL`, `GET lfa1 FIELDS lifnr name1 kunnr.` `GET LFA1` (the `FIELDS`
  list is not in the name). (An include's metadata names its main program in
  `include:contextRef`; nothing here uses it.)
- **An abbreviated event name**: `AT SELECTION-SCREEN ON VALUE-REQUEST FOR CHABASNM.` is listed as
  `AT ... VALUE ... CHABASNM` (its link carries the same name); `AT SELECTION-SCREEN OUTPUT` is
  listed in full. The other abbreviated forms were measured on premise on 2026-12-11; their
  table and the matching rule are in the "Abbreviated handler names" of
  [`@mcp-abap-adt/adt-code-analyzer`'s README](https://www.npmjs.com/package/@mcp-abap-adt/adt-code-analyzer),
  not repeated here. A name the rules match to no statement is refused `event_not_found`; one
  that also fits another outline name of the include, `abbreviation_ambiguous`.

**The navigation handler, read on premise (2026-11-29).** The request runs in
`CL_SEDI_ADT_RES_NAVIGATION=>POST` (found through the dump's call stack: `CL_REST_ROUTER` →
`CL_ADT_REST_RESOURCE` → `POST`; the resource registration was not read):

- `POST` reads the request body as plain text into `source_code` (`get_body_data` with the
  plain-text handler). With no body, `source_code` is one empty line.
- `extract_source_code_postion` maps the fragment to a workbench context, a line and an offset
  (`map_objref_to_wb_context`). When the offset is `0` it reads that line of `source_code`
  (`READ TABLE source_code INDEX line ASSIGNING <source_code>`, no `sy-subrc` check) and then
  touches the field symbol.
- `calculate_navigation_target` hands the line, the offset and `source_code` to
  `CL_WB_SOURCE_NAVIGATOR->get_navigation_object_no_editr`, the workbench's navigation from a
  cursor; with no result it builds a local request at the line it got
  (`create_local_wb_request`). A target that cannot be mapped back raises `MESSAGE s053(ed)`.

Measured against it on the same program, read-only:

| Element | No body (what adt-clients sends) | The include's source as the body |
|---|---|---|
| `START-OF-SELECTION` (column 0) | `500`: runtime error `GETWA_NOT_ASSIGNED` "Field symbol has not been assigned yet" in `EXTRACT_SOURCE_CODE_POSTION` (`CL_SEDI_ADT_RES_NAVIGATION====CM006`, line 24), `LINE` 174, `LINE_OFFSET` 0, `SOURCE_CODE` one empty line. No T100 key: a runtime error, `SY-MSGID` empty | `400` `NavigationFailure`, T100 `ED` `053` "Incorrect cursor position or object is not included in navigation" |
| `AT USER-COMMAND` | `200`, `#start=180,3` (offset 3, so the line is not read) | `400`, `ED` `053` |
| local class event `BUTTON_CLICKED` (`PLE`) | `500`, T100 `EU` `117` "Internal error: OBECT_TYPE  not permitted" (SAP's spelling, the type empty); not raised in this class, no dump written | `500`, the same |
| local class `LIST` (`PL`) | `200`, `#start=130,6`: `CLASS list IMPLEMENTATION` | `200`, `#start=55,6`: `CLASS list DEFINITION` |

- An event whose fragment maps to offset `0`, an event statement at column 0 such as
  `START-OF-SELECTION`, is a short dump in SAP's handler when no source is sent: the one-line
  table has no such line. An `AT …` event maps past `AT` and answers its own start. That the
  2026-11-28 event was of this second kind is an inference.
- With the source sent, the handler navigates from the cursor as the editor does: an event
  keyword has no target (`ED` `053`), and a local class's name in its `IMPLEMENTATION` statement
  leads to its `DEFINITION` (inference from the code; both answers measured).
- A local class's event (`PLE`) is refused either way.
- So navigation gives no start for an event at column 0 (`START-OF-SELECTION`,
  `INITIALIZATION`, …): without a body SAP dumps, with one it refuses; only `AT …` events answer,
  and only without a body. This is why an event is never navigated (§5.2).

**Navigation never decides the side.** Where a start comes from navigation, which side it is
(definition or implementation) is decided by the lexer and the identity check (§5.2) on the text,
never by which link was navigated.

## 3. Where each piece sits

```text
mcp-abap-adt (lib)         tools, the outline views, size and the hash, the merge, the drift check,
  |                        the write sequence
  |  calls the analyzer through the contract lib declares (CodeAnalyzer)
  v
@mcp-abap-adt/adt-code-analyzer   AdtCodeAnalyzer: outline + parts; the lexer and the block-end scanner
  |  calls members only, one request each
  v
@mcp-abap-adt/adt-clients   members: getObjectOutline, getNavigationTarget (new), the source reads,
  |                         the CRUD
  |                         AdtBatchConnection: an IAbapConnection that packs the members' requests
  |                         into one /communication/batch envelope (exists today)
mcp-abap-adt lib's readings (src/lib/readings/): readObjectOutline, readNavigationTarget
  v
@mcp-abap-adt/connection    the IAbapConnection the envelope, or each request alone, is sent on;
                            unchanged
```

Two words are kept apart below. A **request** is one member's one ADT request. An **envelope** is
one HTTP exchange of `AdtBatchConnection` that carries several requests.

| Piece | Package | What changes |
|---|---|---|
| Connection | `@mcp-abap-adt/connection` | nothing |
| Navigation member | `@mcp-abap-adt/adt-clients` | `AdtUtils.getNavigationTarget(uri, options)`: one `POST /sap/bc/adt/navigation/target`; its address in `endpoints/objects.ts` |
| Navigation and outline atoms | `@mcp-abap-adt/interfaces-adt` | the atoms that declare `getNavigationTarget` and `getObjectOutline` (`factoryReturnsCoverClass` refuses an `AdtUtils` member that no atom declares; `getObjectOutline` waits there for its atom today) |
| Navigation reading | mcp-abap-adt `lib` (`src/lib/readings/`, formerly `@mcp-abap-adt/adt-strategies`) | `readNavigationTarget`: the reference's include and its `start` |
| Analyzer | `@mcp-abap-adt/adt-code-analyzer` (new, `packages/adt-code-analyzer` in the mcp-abap-adt-clients repository) | `AdtCodeAnalyzer`, the lexer, the block-end scanner |
| Tools, merge, write | mcp-abap-adt `lib` | §8 |

adt-clients gets **no partial-update member** and no reading. It always takes the whole source.

## 4. `AdtCodeAnalyzer`

### 4.1 What it is

A composer above the one-endpoint members. Its calls are `outline` (SAP's document, its tree
as `readObjectOutline` reads it, and the flat list of every element with its status, §4.5),
`resolve` (a short form to one canonical address), `part` (each target located in its one
include: the include's whole text as read, the element's first and last line, and whether it
shares a line or a statement, §5.4) and `interfaces` (each kept element's interface, §6.1).
What each takes, answers and refuses is lib's `CodeAnalyzer` contract
(`src/lib/sourceParts/types.ts`); which requests each makes is §4.5. The tools cut a part's lines
from `part`'s answer. The partial update calls no analyzer: it applies the model's diffs at the
lines the read answered, the text proved unchanged by its hash (§7). The analyzer computes no
hash: lib hashes the text it is given (§7.3). The members it calls may be lib's buffered ones
(the read buffer — the instance's, or an embedder's long session's — [ARCHITECTURE.md §2.9, "Transport Servers"](ARCHITECTURE.md#transport-servers)): a kept text is returned
only when SAP answered `304 Not Modified` to the conditional read on that call, so every text is
SAP's at the time of the read.

It is **not a member** of any object client and builds **no request**: it never calls
`makeAdtRequest` and writes no ADT address. Every request it causes is a member's, one request
each:

- `getObjectOutline` (the outline);
- `getNavigationTarget` (an element's start, programs and function groups only, never an event;
  for a local class's definition first with the include's source as the body, then without, §5.2);
- the include's source read;

The one-member-one-endpoint rule therefore holds for every member it calls, while the analyzer
chains them. This is the same line adt-clients' decision 15 draws for a consumer's sequence:
the sequence belongs to the consumer, and here the analyzer is that consumer. A test in its
package refuses a `makeAdtRequest` call and an ADT path literal in its source.

### 4.2 Why a package of its own

It lives next to adt-strategies in the mcp-abap-adt-clients repository, as its own package
`@mcp-abap-adt/adt-code-analyzer`. It is in neither adt-clients nor adt-strategies.

- **Not in adt-clients.** adt-clients interprets nothing (decision 15): it ships only the
  document, and every member makes one request. The analyzer reads outlines, reads navigation
  answers, scans source and chains requests. That is exactly what adt-clients' regression checks
  refuse: a member that makes two requests, a reading under `src/`.
- **Not in adt-strategies.** A strategy is a reading or a verdict of one answer. It makes no
  request. The analyzer makes several.
- **Its own package** is a consumer of both, depending on them by semver range. It is published
  after them, in `publishOrder`.

### 4.3 How a consumer replaces it

There are two seams, each a contract declared where it is accepted (adt-clients' decision 17):

1. **The whole analyzer.** lib accepts an analyzer, so lib declares the contract its tools call
   (`CodeAnalyzer`: `outline`, `resolve`, `part`, `interfaces`; each call's requests are §4.5's,
   its inputs, answers and refusals the contract's types in `src/lib/sourceParts/types.ts`).
   - The server and the exporter take an optional factory, `codeAnalyzer(client, connection)`.
     `client` builds the members the analyzer calls over a connection it is given (so the
     analyzer can build them over an envelope too); lib builds it from its own adt-clients client
     and result sets. `connection` is the call's connection.
   - The composition roots pass the shipped `AdtCodeAnalyzer`.
   - An embedder passes its own: abaplint-based, cached, or anything else that satisfies the
     contract.
2. **Its collaborators.** `AdtCodeAnalyzer` takes them by constructor:
   - the members it calls, typed by the interfaces-adt atoms;
   - the outline reading and the navigation reading;
   - the block-end scanner (`BlockEndScanner`, declared in the analyzer package, which accepts
     it).

   A consumer can replace the scanner alone and keep the rest.

### 4.4 Batching

When one call names several elements whose starts come from navigation, the analyzer sends all
of that call's navigation requests in one envelope, through adt-clients' `AdtBatchConnection`
(the order of every request is §4.5's). Measured on cloud, that is one round trip with each request answered as if sent alone. Each
navigation is still its own member call with one request; the envelope belongs to
`AdtBatchConnection`, not to the member.

The envelope is used per declared variant where it is measured to answer (cloud and onprem).
Anywhere else (legacy) each navigation request is sent alone, on the plain connection. Both give
the same starts.


A part read or a partial update cannot itself be recorded into the server's batch mode
(`HandlerBatch`). Each needs the answer of one request before it can build the next. So the new
tools are marked "Runs outside batch mode" in `tools/batch-handlers.json`.

### 4.5 Request sequences

This is the one definition of which requests a call makes and in what order. The trace tests
assert it exactly, and every other section and document points here. A step happens only
when a target of the call needs it; nothing else is requested.

**Element kinds** (the closed set; §5.0 and §5.2 give the reasons):

| Element | A part? | An interface in the outline? |
|---|---|---|
| a class's or an interface's element with a block position (methods, the class, local classes and methods of a class's local includes) | yes, on the sides SAP positions | a method: its declaration; a local class's method: its class's definition |
| class or interface element without a position (alias, friend, text pool) | no, informational | no |
| form (`PU`), dialog module (`PM`) | yes, `implementation` | its opening statement |
| local class (`PL`) | yes, `definition` and `implementation` | its definition |
| local method (`PLM`) | yes, `implementation` | its class's definition |
| local interface (`PN`) | yes, `definition` | its definition |
| local interface method (`PNM`) | **no**, informational: declared in its interface's definition, read with it | its interface's definition |
| a local class's event (`PLE`) | no, informational: declared in its class's definition | no |
| event handler (`PE`) | yes, `implementation`, by occurrence | no |
| function module (`FUGR/FF`) | yes, its whole source | no (its interface is its own read) |
| data, types, constants, parameters, includes, the text pool | no, informational | no |

**Which part targets need what** (a part read):

| Target | Outline | Link-include source before the envelope | In the navigation envelope | Source `GET` after it |
|---|---|---|---|---|
| a class's or an interface's element (position) | by address or short form | — | no | its include |
| form (`PU`), dialog module (`PM`), local interface (`PN`) definition | by address or short form | yes, its link include: the element is located by its statement there (`FORM`, `MODULE`, `INTERFACE … DEFINITION`) — adt-code-analyzer 0.3.0 | only when that include holds no such statement of its name, or more than one: then without a body | the include SAP answered (it must be the address's); none when located by its statement |
| local class (`PL`), `definition` side | by address or short form | yes, its link include | yes, with that source as the body; when that answer's line is not `CLASS <name> DEFINITION`, once more **without** the body, in a second envelope after the source `GET`s that show it | the include SAP named in the answer used (the link include already read) |
| local class (`PL`), `implementation` side | by address or short form | yes, its link include | yes, with that source as the body; when that answer's line is not `CLASS <name> IMPLEMENTATION`, once more **without** the body, in the second envelope | the include SAP named in the answer used |
| local method (`PLM`), canonical address or `ref` | by address | — | yes, without a body; and, when an outline is in use, every other provisional element of its `type`, `name`, `scope` and `side` (its siblings), also when a filter excluded them, so a shared canonical address is seen (a read by `ref` alone has no outline and no siblings) | `address.include` |
| local method (`PLM`), short form | yes | — | each provisional candidate and its siblings, without a body: a candidate's answer resolves it **and is its start**, it is not navigated again | the resolved `address.include` |
| event handler (`PE`) | by address or short form (a `ref` carries the count and `get_handlers`) | — | **never** | `address.include` |
| function module (`FUGR/FF`) | never | — | **never** | the module's source |
| informational element (`PNM`, `PLE`, …) | — | — | — | — (refused `not_readable`) |

**Every analyzer call:**

| Call | Requests, in order |
|---|---|
| `outline` | `GET <object>/objectstructure`; a function group: its own, then its first listed include's; a function module: none (its outline is the module alone) |
| `resolve` | one envelope with the provisional candidates of its short forms and their siblings, without a body; nothing else. Two elements that resolve to one canonical address are both `duplicate_address`, whether or not a filter or the short form kept both |
| `part` | (1) the outline, once, when any target needs it; (3) the link-include sources the target table names; (4) **one** envelope with every navigation the target table names, a short form's provisional candidates among them (each answer kept as its start); (5) one source `GET` per distinct include not yet read; (4b) only when a local class side's first answer is not that side (`DEFINITION` or `IMPLEMENTATION`): a second envelope with those navigated without a body, then (5b) the source `GET` of each include those answers name not yet read; (6) locating and checking, no request. An answer in another include than the target's is that target's refusal and adds no request |
| `expand` | the analyzer's, after `part` refused a target `crosses_include` (§4.6) |
| `interfaces` (the outline given) | (3) the link-include sources of every local class whose definition is needed (a kept local class, or the class of a kept local method, also when the filter excluded it), and of every kept form, module and local interface (each located by its statement there, adt-code-analyzer 0.3.0); (4) one envelope, sent only when something is left to navigate: a kept form, module or local interface whose link include holds no statement of its name or more than one; kept local classes and the class of each kept local method, with their sources as the body (and the second envelope without the body, (4b) and (5b) of `part`, for those whose first answer is not the definition); each kept local method and its provisional siblings (same `type`, `name`, `scope`, `side`, also when filtered out); (5) one source `GET` per distinct include not yet read, a class's and an interface's definition-block includes among them. Events, function modules and other informational elements add nothing; a call that keeps only those makes no request |

### 4.6 The expanded read of a handler

`part` refuses a handler that holds an `INCLUDE` (`crosses_include`): a part is one range of one
include, and a write needs exactly that. `GetSourcePart` (and compact `HandlerRead`'s part read) reads
such a target through the analyzer's `expand` instead, when all of these hold: the version is
active, no `start_line` / `end_line` is given, and the analyzer has `expand` (a replacement
analyzer may lack it). Its entry is `kind: 'expanded'`: the target's `address`, its `header`
(the handler's identity name), `complete`, and `segments` in reading order. A segment is a
source (`include`, `first_line`, `last_line`, `text`, `etag?`: lines of one include) or a gap
(`include`, `line`, `name` of the `INCLUDE` statement not followed, with `reason` `sap`, carrying
SAP's error as every SAP failure is rendered, or `not_resolvable`); any gap makes `complete`
`false`. The requests are the analyzer's (its README, table of calls): the outline when a target
needs it, then one source `GET` per include not yet read, and no navigation.

A call-level refusal of `expand` goes to each crossing target; the other targets keep their
parts. An exception from `expand` is a defect, not a SAP answer: it ends the whole call, as any
analyzer exception does (a throw from `part` too). A target stays `crosses_include` when the
version is other than active, a range is given, or the analyzer has no `expand`.
`UpdateSourcePart` calls no analyzer: it takes an include, a hash and edits. An expanded handler is
not one range to write; to change it, write each include's own lines through `UpdateSourcePart`
on that include.

The limitations of `expand`, and its note on cycles beside them, are in the analyzer's README,
"Limitations of `expand`", and hold here unchanged.

**Cost.** A crossing target costs `part`'s requests and then `expand`'s, since `expand` repeats the
outline and source reads for an address target. An analyzer `ref` target reads no outline; a
short ref reads the outline (§ the server's short ref).

**A partial update** (`UpdateSourcePart`, compact `HandlerWrite` `update` with `part: "edits"`) calls no analyzer: its
requests are the lock, the base read(s), the write, the read back and the unlock of §7.3.

## 5. Parts

### 5.0 Which elements are parts, and how one is named

**Readable or informational.** The outline lists every element SAP names. Only some of them can
be read as a part, and the outline marks which (`readable`):

| Object | Readable, on these sides | Informational only |
|---|---|---|
| class, interface | every element whose links carry a block position, on each side SAP gives one: `definition` (a `definitionBlock`), `implementation` (an `implementationBlock`). The class itself has both. | elements with no block position (an alias, a friend, the text pool link) |
| program, include, function group | the kinds of the scanner's table (§5.2), on the sides that table gives | every other kind: data, types, constants, parameters and the other declarations; a local class's event (`PLE`) and a local interface's method (`PNM`), each declared in its
class's or interface's definition block and read with it (a `PNM` still has an interface in the
outline, §4.5); includes (`PROG/I`, `FUGR/I`: read them as their own objects); the text pool |
| function group's function module (`FUGR/FF`) | its whole source, as the function module itself (§5.3) | — |

An informational element is listed with its kind, name, scope and include, so the model knows it
is there and which include to read. It has no address, and `GetSourcePart` refuses it, naming its
kind. A kind is never offered as a part when the analyzer cannot locate it.

**The address** names exactly one element:

```text
{ include, type, name, scope, side }
```

- `include`: the ADT address of the source the element lives in, as the outline's link names it
  (`./source/main` resolved, `…/includes/testclasses`, `…/includes/lzx_f01/source/main`),
  **except for a local method**: its include is the one SAP's navigation names for its
  implementation, which may differ from its link's (§2, §5.2). Until that navigation the
  analyzer holds the link's include only as an internal provisional address; the outline view
  answers the canonical one, and a caller passes only canonical addresses;
- `type` and `name`: SAP's `adtcore:type` and `adtcore:name`;
- `scope`: the names of the enclosing elements, outermost first (`[]` for a top-level element; a
  local method's local class; a method's class);
- `side`: `definition` or `implementation`, one of the sides the element is readable on.

The outline's `parts` view answers each readable element's address whole. `GetSourcePart` takes
it as it was answered. They also take a short form, `{ type, name }` with
any of the other fields: it is resolved only when **exactly one** readable element matches.
Matching is against canonical addresses: a local method's candidates are first navigated to the
include SAP names (§5.2), and a given `include` is compared with that, never with its link's. A
candidate SAP answered stays a candidate; its text is checked only when the resolved element is
located, so two answered candidates are `ambiguous` even if one would later fail its check.
None is `not_found`. More than one is refused `ambiguous`, listing every matching address. No
match is ever chosen by order. `side` may be left out only where the element is readable on one
side.

**Each event handler is its own element.** The code holds an event's handler, not the event:
the event belongs to the runtime or to the logical database attached to the report (the owner).
SAP lists each handler as its own entry, the same name and link each time (§2, 2026-11-29). A
handler's address adds its `occurrence`, its place among that event's handlers in the include,
so two handlers never share an address; the scanner's count must equal the outline's, else every
handler of that event in that include is refused. A handler whose outline name is abbreviated
(`...`, §2) is a part like any other: the scanner matches the name to the statement by the
analyzer's rules, and the part's `header` is the handler's identity name (upper case, blanks
collapsed), while the address and the `ref` keep SAP's name.

**An address is unique, or there is none.** When two outline entries would have the same full
address, all of them are marked informational with `duplicate_address`, listed without an
address, and refused as parts naming the address; the short form never resolves to them. Their
lines are still reachable as a line range of the include, read by the include's own tool.

**The server's short ref (26.6.0).** What the `parts` and index views answer as an element's
`ref` is the server's, not the analyzer's: `<index>.<check>` — the element's place in the
outline the server read and the first 8 hex digits of a SHA-256 of its identity (type, name,
scope, include, side, occurrence; `src/lib/sourceParts/shortRefs.ts`). It repeats neither the
address the answer states beside it nor an event's handler list, which made up 55 % of a large
report's parts view (measured 2026-12-17). `GetSourcePart` reads a short ref against the outline
at the call's version — one outline read, handed to `part`, kept by the read buffer — and hands
the analyzer the element's full address (a local method before its resolution: its type, name,
scope and side); an element whose identity changed, or an index past the outline, is `not_found`.
Any other `ref` is the analyzer's (an earlier answer's) and goes to the analyzer as described
next.

**The outline's link (the analyzer's `ref`).** The analyzer's outline gives each readable element
a `ref`: an opaque string that holds its address and the SAP link it was located by (the block position of a
class or an interface, the navigation fragment of a program element). `GetSourcePart` takes
`ref` in place of an address, and then read no outline for a part read:
the analyzer navigates the link (programs) or takes the position (classes), and reads the
include; an event handler's `ref` is read by the scanner alone, and carries the outline's count
of that event's handlers in its include, so a changed count is refused without an outline read
(§5.2). The model reads nothing inside a `ref`. A `ref` is
checked before it is used:

- it must decode, and its include must have a shape the object can hold (the class's own
  includes; a program's own source or any program include; a function group's includes and
  modules), by plain string comparison, else `ref_invalid`; that a program include is the
  program's own is not checked on a read;
- the located block must pass the identity check (§5.2) against the address the `ref` carries; a
  stale `ref` is refused `start_mismatch` and the model reads the outline again.

### 5.1 A class or an interface: SAP's positions

- A part is the block the outline names:
  - a method's implementation: its `implementationBlock`;
  - a declaration: its `definitionBlock`;
  - a local class's definition or implementation;
  - the class's own definition: the attributes, signatures and types, without any method body.
- The analyzer takes the include from the link and the start from the position. It calls no
  navigation. **The end is always derived from the text**, never taken from SAP's position: the
  scanner finds it from the start, by the same rules as for a program element (the block's
  terminator; for a declaration, the `.` that ends its statement, and for a declaration block,
  §5.2's "Declaration blocks"). SAP's `end` is only compared:
  a derived end on another line than SAP's is refused (`end_mismatch`), so a stale position that
  starts at the right method and ends at a later one is never taken.
- A method has two sides, `implementation` and `definition`; an interface's method has only
  `definition`. For the class itself, `definition` is the "definitions first" read.
- **ABAP Doc stays outside.** The `"!` lines above a declaration are not part of its part, as
  SAP's blocks leave them out (§2). A part edit leaves them as they are (its hunks stay inside
  the part, §7.4); a change to them goes as an include edit.

### 5.2 A program, an include, a function group: navigation plus the scanner

1. **Find the element.** The outline names it, with its include and its name fragment. For a
   function group, the analyzer reads the group's outline for its includes, then the outline of
   one include, which answers the whole group (§2).
2. **Find the start.** Navigation on the element's link gives its start line, **except for an
   event**, which is never navigated (§2, 2026-11-29: SAP's handler dumps or refuses on events),
   **and except for a form (`PU`), a dialog module (`PM`) and a local interface's definition
   (`PN`)** (adt-code-analyzer 0.3.0): each is located by its statement (`FORM <name>`,
   `MODULE <name>`, `INTERFACE <name>` opening the definition) in the include its link names,
   which is read anyway for its text. Only where that include holds no such statement of its
   name, or more than one, is the element navigated, as before. A local class (`PL`, both sides)
   and a local method (`PLM`) are always navigated.
   For a local method, the link is the `implementationIdentifier` (a function group's definition
   link is refused on both systems; onprem a program's two links are one href). The include is
   the answer's, which may be another include of the object than the link's. The start is then
   checked, not trusted: the identity check must find `METHOD <name>` inside
   `CLASS <scope> IMPLEMENTATION`, else `start_mismatch`. The method's declaration is read as part
   of its local class's definition.
   - **A local class's definition** (the owner's variant A): navigated first with the source of
     the include its link names sent as the request's body; when the line SAP answers is not
     `CLASS <name> DEFINITION`, navigated once more without the body. The answer whose line is
     `CLASS <name> DEFINITION` is used, and the part is read from the include SAP names in it
     (measured, §2: in a one-include program the body leads to the definition; in a program with
     separate definition and implementation includes the request without the body does). At
     most two navigations; neither answering the definition is refused (`start_mismatch`
     `side`). The block runs to the first `ENDCLASS` after that statement. Its **implementation**
     follows the same rule by side: with the body first, then without, the answer whose line is
     `CLASS <name> IMPLEMENTATION` used and read from the include SAP names in it; neither is
     refused (`start_mismatch` `side`). Either start is checked by the identity rule; a start that reads as the other
     side is `start_mismatch` `side`, and the scanner never searches for one. A local class lives
     only in a program's global context (`CLASS` cannot stand in a procedure); in a global class's
     local includes the class outline gives the positions (§5.1).
   - **One include** (the owner's rule). A local class and an event are part of the code unit
     that holds them, one include. For a local class's definition, a local method and an event,
     the part is read from that include, a definition's navigation body is that include's
     source, and the lock target and the write are that include's. Navigation stays inside it: an
     answer in another include is refused, never followed, and no other include is searched.
     The unit is the address's include: for an event the include the outline names; for a local
     class's definition the include SAP names in the answer used (above); for a local method the include SAP's
     navigation names for its implementation, which the outline's `parts` view navigates to put
     in the address (a function group's local method's link names the definition include, its
     implementation is in another, §2: refusing it would leave every such method unreadable); for
     a local class's implementation the include SAP names in the answer used (above).
   - **A handler's start is the scanner's.** The outline names the event and its include; the
     scanner finds, in that include alone, the `occurrence`-th statement that opens a handler of
     that event (§5.2's table, the name compared as the identity rule does). The ABAP keyword
     documentation (*Event blocks*, `ABENEVENT_BLOCKS`) states that, except for
     `AT SELECTION-SCREEN …` and `GET …`, an event block can be specified several times; each is
     a handler and its own part. None at that occurrence is refused; no other include is
     searched. The same documentation states that `START-OF-SELECTION` can also exist
     implicitly (statements outside any processing block); those statements are no handler and
     no part.

3. **Find the end.** The block-end scanner finds it from the include's text and the start.

**The lexer and the scanner** are plain string code: character loops, with **no regular
expression** (the owner's rule). The lexer splits an include into statements. The scanner uses
it to find a block's end, and the boundary check of §5.4 uses it for every kind.

- The lexer reads the include from its first line, so it knows the lexical state at any start.
- It splits the text into statements. It knows:
  - full-line `*` comments and `"` comments;
  - `'…'` and `` `…` `` literals with their doubled-quote escapes;
  - `|…|` templates with their escapes and `{ … }` embedded expressions;
  - `##` pragmas;
  - chained statements (`:` and `,`);
  - the `.` that ends a statement.
- A keyword inside a literal or a comment counts for nothing. Keywords are compared
  case-insensitively.
- A literal or template still open at the end of its line, or a statement still open at the end
  of the include, makes the include **unlexable**: every part of it is refused, naming the line.

**The scanner's table is closed.** A kind it lists is readable on the sides it lists. Every other
kind is informational (§5.0) and refused as a part, naming the kind:

| Kind | Side | The opening statement (must be the one at the start) | The end |
|---|---|---|---|
| form (`PU`) | implementation | `FORM <name>` | the first `ENDFORM` statement after it |
| module (`PM`) | implementation | `MODULE <name>` | the first `ENDMODULE` |
| local class (`PL`) | definition | `CLASS <name> DEFINITION`, with none of the additions `DEFERRED`, `LOAD`, `LOCAL FRIENDS` | the first `ENDCLASS` |
| local class (`PL`) | implementation | `CLASS <name> IMPLEMENTATION` | the first `ENDCLASS` |
| local method (`PLM`) | implementation | `METHOD <name>` | the first `ENDMETHOD` |
| local interface (`PN`) | definition | `INTERFACE <name>`, with neither `DEFERRED` nor `LOAD` | the first `ENDINTERFACE` |
| event handler (`PE`) | implementation | the handler statement the outline names (`START-OF-SELECTION`, `AT SELECTION-SCREEN …`, `GET <node>` of a logical database, …), the `occurrence`-th in the include, found by the scanner | the last statement before the next statement that opens a handler (a `GET <node>` included) or one of `FORM`, `MODULE`, `FUNCTION`, `CLASS … IMPLEMENTATION`, or before the include's end; the blank and comment lines between are not part of it |

A local method's `definition` side is not in the table: it is read as part of its local class's
`definition` (§2: SAP's navigation refuses its declaration link).

**Fail-closed rules**, each a refusal naming the element and the include; the scanner never picks
another candidate:

- **Identity.** The located block must be the addressed element in every field of its address
  (§5.0), checked from the lexer's own reading of the text the call works on, never from the
  outline or the navigation answer:
  - `include`: the text is the address's include, the part's one include (below); a
    navigation that answers another include is refused, never followed;
  - `type` and `side`: the statement at the start is the row's opening statement for that kind
    and side;
  - `name`: its name token equals the element's name, compared case-insensitively;
  - `scope`: the lexer's stack of enclosing blocks at the start, outermost first, has the names of
    `scope` (a local method's start lies inside `CLASS <scope> IMPLEMENTATION`, and a top-level
    block inside none).

  Any field that differs is `start_mismatch`, and nothing is read or written: a stale position
  that lands on a method of the same name in another local class is refused, never taken. The
  same check runs for a class or an interface on SAP's positions.
- **Nesting.** The scanner keeps a stack of open blocks; each opener is closed by its own
  terminator only. What each kind permits inside it:

  | Block | May contain, each closed by its own terminator | Its end |
  |---|---|---|
  | `FORM`, `MODULE`, `METHOD` | no block of the table | its terminator |
  | `CLASS … DEFINITION`, `INTERFACE` | no block of the table (sections and declarations are statements) | its terminator |
  | `CLASS … IMPLEMENTATION` | `METHOD` … `ENDMETHOD`, any number, none nested | the first `ENDCLASS` with no `METHOD` open |
  | event | no block of the table | as in the table above |

  Anything else is refused: an opener not permitted where it stands (a `FORM` inside a `METHOD`,
  a `CLASS` inside a `CLASS`) is `bad_nesting`; a terminator that closes no open block, or the
  wrong one (`ENDFORM` while a `METHOD` is open) is `unbalanced`. For an event, an `INCLUDE`
  statement before its end is a cross-include construct (`crosses_include`) for `part`; the
  read tool may expand it (§4.6).

- **End.** No end before the include's end is `no_end`. A form, module, class, method or interface
  never ends at the include's end.
- **Declaration blocks.** A declaration whose part opens `BEGIN OF <name>` (`TYPES`, `DATA`,
  `CONSTANTS`, `STATICS`, `CLASS-DATA`; `TYPES BEGIN OF ENUM <name>` and `TYPES BEGIN OF MESH
  <name>`, declared the same way by the ABAP keyword documentation's `ABAPTYPES_ENUM` and
  `ABAPTYPES_MESH`) runs from its statement's start to the `.` of the statement holding the
  matching `END OF <name>` (`END OF ENUM <name>`, `END OF MESH <name>`). Blocks nest; the block
  may be one chain (`TYPES: BEGIN OF a, … END OF a.`) or separate statements, with `INCLUDE TYPE`
  and `INCLUDE STRUCTURE` statements between. When other chain items follow its `END OF` in that
  statement, the block ends at that item and shares its statement (§5.4), as one item of a chain
  does. The words count only as the lexer's words: a `BEGIN OF` or `END OF` inside a comment, a
  literal or a template is nothing, and blanks, tabs and line breaks between them are alike. `BEGIN OF`
  and `END OF` count only under those five keywords. An `END OF` whose name is not the innermost
  open block's, an `END OF` at the start with no `BEGIN OF`, or one left over in the block's
  closing statement after its `END OF` (closing neither a block opened there nor one opened before
  the block in its opening chain), is `unbalanced`; any statement but the opener's keyword and `INCLUDE TYPE |
  STRUCTURE` before the matching `END OF`, or the include's end, is `no_end`.
- **Macros.** A `DEFINE` … `END-OF-DEFINITION` body is skipped as text up to its end statement,
  and its contents count for nothing: a block opener or an end keyword inside a macro is not a
  statement. A part whose start lies inside a macro body is refused (`inside_macro`).
- **Statements.** A `.` ends a statement only outside a comment, a literal, a template and its
  embedded expressions. Chained statements (`:`, `,`) are one statement.

The analyzer (`@mcp-abap-adt/adt-code-analyzer`) holds the full list of event statements, and
its tests the inputs of each rule.


**`GET` statements.** `GET <node>` opens a logical database handler, and `GET` also begins
ordinary statements (`GET TIME`, …). A `GET <node>` is a handler only where SAP's outline names
that handler (§2): the scanner gets the outline's `PE` names that begin with `GET`
(`GetHandlers`, from O, the outline the call reads, or a handler's `ref`), and a statement of
the shape `GET <node> [LATE] [FIELDS …].` opens a handler when its name, `GET <node>` plus
` LATE` when present and without the `FIELDS` list (as SAP names them, §2), is one of those;
every other `GET` is an ordinary statement and ends nothing. Nothing is refused for a `GET`, and nothing is read for it but the include: the
metadata's logical-database attribute is not read, since it decides nothing (§2).

### 5.3 A function module


A function module has no outline (`404`, measured 2026-11-04). It is one element, its whole
source:

- read whole, or by line range with today's `start_line` / `end_line`;
- changed by a part edit (the part is the whole source, so its lines are the source's) or an
  include edit (§7.4).

### 5.4 Whole lines, and a part that shares a line

- **A part is whole lines**, from the block's first line to its last, exactly as SAP holds them
  (an invariant of this design). Because `end` stops before the period (§2), whole lines are what
  carries the period.
- **Locating and checking are two steps.** Locating gives the block's start (SAP's position for a
  class or an interface, navigation elsewhere) and derives its end with the scanner from the text,
  for every kind. Checking runs the same lexer and decides whether the block's whole lines hold
  only that element.
- The check reads the text around the block with the lexer, never by column arithmetic alone:
  - before the start on the first line: only blanks are allowed;
  - after the end on the last line: only the closing period, blanks, a `"` comment and a pragma;
  - the block's statement: it must not be a chain carrying another element. A chained declaration
    (`METHODS: a, b.`) is one statement for two elements, and SAP's block for `a` starts at the
    chain's keyword (§2).
- A part that fails the check **shares a line** (or a statement). Examples: `ENDMETHOD. METHOD b.`
  on one line, or one name of a chained declaration.
- Such a part is still read, and the answer says what it shares.
- A partial update does not refuse it: a diff changes exactly the lines it names, checked line
  by line against the text under the lock (§7.4). A change to a shared line changes what the
  diff sends there, and nothing else.

### 5.5 A line range inside an element

`start_line` / `end_line` on a part read count from the element's first line (line 1). The
answer gives those lines, the element's line count, and the range's absolute lines in the
include. A part edit (§7.4) numbers its hunks the same way, from the part's first line. A model that read lines
400–460 of a 3000-line method can therefore write a hunk for them.

## 6. The outline answer

`GetObjectOutline` stays the outline tool, and it reads through the analyzer's `outline`.

- **Without `view`, its answer is today's, unchanged**, at every `detail` level: the
  hierarchical rows at `terse`, the tree at `medium` and `full`, SAP's document at `raw`. They are
  built from the document and the tree the analyzer keeps (§4.1), exactly as today. No address is
  added to them.
- It gains `PROG/I`: an include's outline (a function group's include answers the group, a
  program include its main program, on premise and on cloud, §2).
- It gains two views, the new answers, given only when `view` is passed:

| Argument | Answer |
|---|---|
| `view: "kinds"` | each kind present: its code, its words and its count; and each include with its element count. No names. |
| `view: "parts"` | the flat list of addressable elements, each with its address |
| `element_types` | with `view: "parts"`: only elements of these kinds |
| `element_name` | with `view: "parts"`: only elements of this name, exact or a mask with `*` (plain string matching) |
| `parent` | with `view: "parts"`: only the children of this element (one local class's methods, say) |
| `source_of` | with `view: "parts"` (26.6.0): the whole source of each readable element of these kinds beside the view, as `GetSourcePart` records it at `detail: full` |

The filters without `view: "parts"` are refused before any request. `view: "parts"` lists every
element with `readable`; a readable element carries its whole address (§5.0), exactly what
`GetSourcePart` takes (an invariant of this design: an outline names every piece the way the part read
takes it), and an informational one carries none. Elements of a class or an interface also carry
their lines. Program elements carry their include and their interface (§6.1), but no lines.
`parent` matches the innermost name of `scope`.


So the model's path through a 3 MB outline is: `kinds`, then a filter, then the details. Which
view to ask is the model's choice; nothing switches views by size.

### 6.1 Each piece's interface

In the `parts` view the model sees which methods, events and routines exist and how each is
called, without reading any of them:

| Element | Its interface | Where it comes from |
|---|---|---|
| a class's or an interface's method | its signature: its declaration (`definitionBlock`) | SAP's position (§5.1); the include's source read for the text |
| form (`PU`), dialog module (`PM`) | its opening statement, `FORM x USING … CHANGING ….` or `MODULE x INPUT.` | the statement located in the include its link names (navigation only when that include holds none or several, §5.2); the scanner finds the statement's closing period |
| local interface (`PN`) | its definition block: its methods' signatures and events, no bodies | located by its `INTERFACE` statement in the include its link names, as a form (§5.2) |
| local class (`PL`) | its definition block: its methods' signatures and events, no bodies | navigation gives the start, with the include's source as the body (§5.2) |
| local method (`PLM`), local interface method (`PNM`); a method of a local class in a global class's local include | its local class's (interface's) definition block, in the answer even when a filter kept the method alone | the container's, as the row above (in a global class's include: SAP's position) |
| event (`PE`) | none | no read |
| function module (`FUGR/FF`) | named in the group's outline; its interface is its own read | no read |

- **Text as SAP holds it.** A form's or a module's interface is the exact source from the
  statement's first keyword to its closing period: comments, line ends and blanks inside it kept.
  A definition block is the `definition` part of §5.2, whole lines.
- **A local class's definition start** is SAP's navigation, with the include's source as the
  body and, when that does not answer the definition, without it (§5.2); the block runs to the
  first `ENDCLASS` after it. No scanner search for a definition.
- **An event** has no interface and is never navigated.
- **Per element, never all or nothing.** An element whose navigation SAP refuses, or whose
  statement the scanner refuses, carries that refusal in place of its interface; the outline still
  answers. SAP's refusal of the whole envelope is the outline call's answer.
- **Each text once.** The answer lists every interface text once; elements that share one (the
  methods of a local class, and the class) name the same entry.
- **The cost** is the view's: §4.5's interfaces sequence, nothing restated here. It reads for
  the elements the filters keep, plus what they need: a kept method's class or interface, and a
  kept local method's same-named provisional siblings (so a shared canonical address is seen),
  even when the filters left those out. A class or an interface adds source reads and no navigation;
  a program, an include or a function group adds the link includes' source reads and one envelope
  only when a local class, a local method, or a form, module or local interface not located by its
  statement is left to navigate; events and function modules add nothing. A local method's first navigation sets its include (the include SAP names becomes its
  canonical address); for every other element, and for a local method already canonical, an
  answer in another include than the element's is that element's refusal.
- **Each read once, the includes together (26.6.0).** The analyzer reads the includes a call of it
  needs one after another, and each call of it keeps its reads to itself. The parts view runs
  several: the interfaces and, with `source_of`, the units' parts and the handlers that cross an
  `INCLUDE`. So the server gives the analyzer members that answer a source or a navigation already
  read in this tool call (`heldReads.ts`), and reads the includes the outline names for the kept
  elements in one ADT batch first (`onceAnalyzerOf`, `codeAnalyzer.ts`). What the batch did not
  answer — a single include, a batch refused as a whole, a system without one — the analyzer reads
  itself. Under a read buffer over HTTP (the binaries make one by default) the includes the buffer
  holds no entry for go in that batch and their answers are kept in the buffer, as a read alone
  keeps them; an include the buffer holds goes alone, sent with its `ETag` (a batch refuses a
  conditional part), and so does a class's own source, which stands on the class metadata.
- **The includes it read, handed back (26.6.0).** With `source_of`, the parts view answers each
  include its parts were read from once, whole, in `include_texts` (`{ include, etag?, text }`,
  the text with LF line ends as a whole source read answers it) — and each include an expanded
  event handler reached through `INCLUDE`, from the read its segment was cut from (the call reads
  each include once) —, so a caller that wants the code
  outside the units need not read the include again. It is part of the answer, not a resource:
  no answer is cut or switched by size (§9), and a resource has a bound and needs a store. An include known
  only during the analysis is read then: the one a local class's methods turn out to be in (those
  found with the interfaces go together), the one an `INCLUDE` inside an event handler names. The
  answers are held for the one tool call; the next reads the system again.
- **Cloud.** Served as on premise for programs, includes and function groups (§2).

## 7. Partial update

Served since 26.1.0: `UpdateSourcePart` in core, `HandlerWrite` `update` with `part: "edits"` in compact (§7.7), both under
`--set rw` alone. On a stated legacy system both are
refused before any request (`not_served_on_legacy`, §11).

### 7.1 The approach: the hash and the lines the read answered

The model sends unified diffs of what it read, each of a part (by the lines `GetSourcePart`
answered for it) or of the whole include, with the `source_hash` of the text it read. Under the
object's lock the server reads the include as SAP holds it, compares its hash with
`source_hash`, translates every diff to include lines, merges, writes the whole include once and
reads it back. Equal hashes prove equal text, so the part is where the model read it: nothing is
located again and no analyzer is called.

| Approach | Why |
|---|---|
| Locate the part again through the analyzer, under the lock | Not taken: it needs analyzer calls the reads do not, and the hash already proves the text is the one read |
| **The hash plus the lines the read answered** | Taken: lib only, no request beyond lock, read, write, read back, unlock |
| Apply by context, as `patch` does | Not taken: a hunk found by searching for its context is a guess |

Partial update lives in mcp-abap-adt lib only — `src/lib/sourceParts/diff.ts` parses a diff,
`merge.ts` applies it, `partialUpdate.ts` runs the sequence, `writableIncludes.ts` maps an
include to its object's lock and write. It is a composition over each object's existing CRUD:
adt-clients takes the whole source, always.

### 7.2 The include: membership, lock and write

The `include` the call names is checked against the object by plain string code before any
request: it must be one of the object's include links below, with the object's name (and, for a
function group, its group), compared in lower case as SAP writes them. Anything else is
`include_not_member`, nothing sent; the function group's main source is `not_writable`, nothing
sent.

| `object_type` | Include link | Locked as, and written through | The `Update<Type>` tool with the same calls |
|---|---|---|---|
| `CLAS/OC` | `/sap/bc/adt/oo/classes/<c>/source/main` | the class | `UpdateClass` |
| `CLAS/OC` | `…/oo/classes/<c>/includes/implementations` | the class's lock, the local types write | `UpdateLocalTypes` |
| `CLAS/OC` | `…/includes/definitions` | the class's lock, the local definitions write | `UpdateLocalDefinitions` |
| `CLAS/OC` | `…/includes/macros` | the class's lock, the local macros write | `UpdateLocalMacros` |
| `CLAS/OC` | `…/includes/testclasses` | the class's lock, the local test class write | `UpdateLocalTestClass` |
| `INTF/OI` | `/sap/bc/adt/oo/interfaces/<i>/source/main` | the interface | `UpdateInterface` |
| `PROG/P` | `/sap/bc/adt/programs/programs/<p>/source/main` | the program | `UpdateProgram` |
| `PROG/P` | `/sap/bc/adt/programs/includes/<i>/source/main` (an include of the program, as its outline names it) | the include itself | `UpdateInclude` |
| `PROG/I` | `/sap/bc/adt/programs/includes/<i>/source/main` | the include itself | `UpdateInclude` |
| `FUGR/F` | `/sap/bc/adt/functions/groups/<g>/includes/<i>/source/main` | the function include itself | `UpdateFunctionInclude` |
| `FUGR/F`, `FUGR/FF` | `/sap/bc/adt/functions/groups/<g>/fmodules/<f>/source/main` | the function module itself | `UpdateFunctionModule` |
| `FUGR/F` | `/sap/bc/adt/functions/groups/<g>/source/main` | — | refused `not_writable` |

Each row reuses the calls of the tool in its last column — the same accessor, the same lock and
exception readings, the same ADT header operations, the same activation judgement — not a new
client path. An include of a program or a function group is locked as itself, never through its
program or group; a class's local includes are the one case where the parent's lock is the
include's. The string check proves a link's shape and its object, not that the outline lists it:
a program include named under another program is still a program include, locked and written as
`UpdateInclude` would.

**ABAP Cloud** has no program of the customer's to write (`UpdateProgram` and `UpdateInclude` are
on premise only), so there `object_type` offers `CLAS/OC`, `INTF/OI`, `FUGR/F` and `FUGR/FF`
only, and compact offers no `PROGRAM` or `INCLUDE`.

### 7.3 The sequence

All of it runs inside lib's `withLock` (`src/lib/strategies/withLock.ts`): the lock is released
on every path out, and a release that fails is reported (`left_locked`). The lock is held only
inside one call; nothing is held between calls.

1. **Before the lock**, with no request: the schema (a part edit needs its lines, an include edit
   takes none), `edits_empty`, the include check (§7.2) and the grammar of every diff (§7.4). For
   a function module, the check that it belongs to the named group, as `UpdateFunctionModule`
   runs it (SAP ignores the group in the address). A refusal here sends nothing.
2. **Lock** the row's lock target (`LOCK`, stateful).
3. **Read the base**, never through the read buffer: under the lock the include is the
   authority, not a kept text.
   - `version: "active"` (the default): read the active text **T**, then the inactive text
     **I**. SAP answers the active text for `inactive` when there is no inactive version, so then
     `I = T`. When `I ≠ T` the call is refused `inactive_version`: an inactive change exists —
     another user's, or the model's own not yet activated — and the diff does not rest on it.
   - `version: "inactive"`: read the inactive text **T**. This is how a model chains a second
     change on its own unactivated one: it sends the `source_hash` the previous call answered.
4. **Compare the hash**: `source_hash` must equal the hash of T, else `source_changed`, with the
   current hash and the version compared. No `etag` is compared: equal hashes prove equal text.
5. **Apply** every edit to T (§7.4) into the merged text M.
6. **Check**, only with `activate: true` and only where the row's `Update<Type>` checks before
   writing when it activates: that check on M. A refusal ends the call before the write.
7. **Write** M once with the lock handle (`PUT`). For the function module, the check
   `UpdateFunctionModule` runs after its write runs here too.
8. **Read back** the include at `inactive`: its hash is the answer's `source_hash`. For the
   function module this is the long-polling read `UpdateFunctionModule` makes to wait until the
   write is visible.
9. **Unlock** (`UNLOCK`, stateful), then, with `activate: true`, activate as the row's
   `Update<Type>` does.

A refusal after the lock writes nothing and sends `UNLOCK`. Only `LOCK` and `UNLOCK` are
stateful; the reads and the write between them go stateless, as in every `Update<Type>`. The
requests of a call are its row's `Update<Type>` sequence with the base read(s) of step 3 added
after the lock and the read back of step 8 before the unlock.

**Once the `PUT` succeeded the call reports the write.** What follows the write does not turn it
into a failure:

- a failed read back answers the write's success with the edits' ranges and no `source_hash`,
  plus `read_back: "failed"` and SAP's answer (`read_back_error`): read the part again before the
  next change;
- the function module's failed check after the write answers the write's success with
  `check: "failed"` and SAP's answer (`check_error`) beside it;
- a failed activation answers as the row's `Update<Type>` answers it, with the edits' ranges and
  `source_hash` beside it, since the write happened.

The one exception is a credential failure (`401`) after the `PUT`: it ends the call as a
failure, as in every write, and the outcome is unknown: the write may have happened. The caller
reads the part again before the next change. The hash is a guard against drift, not a proof
that nothing was written: a change SAP normalises away (only a final line end or trailing
blanks, §2) leaves the stored text, and its hash, unchanged, so a resent call could pass it.

**The source hash** is part of lib's contract, not of an analyzer: SHA-256, lowercase hex, over
the UTF-8 bytes of the source text exactly as received, nothing normalised
(`src/lib/sourceParts/sourceHash.ts`). Size answers, part answers and the partial update hash
with the same function, so a hash `GetSourcePart` answered is compared as it is.

**The answer's `source_hash` is of the text SAP holds.** It is the hash of the inactive include
read back after the write, not of the text sent: SAP normalises what it stores (§2: CRLF after
every line but the last, no trailing blank, no final line end), so only a read proves what it
holds. The next change chains on it with `version: "inactive"`, with no read between.

### 7.4 The diff and the merge

Plain string code, no regular expression. Every refusal names its edit (its index in `edits`)
and, where it has one, its hunk (its index in the edit).

**The grammar** (checked before the lock):

- Hunks only. Any line before the first `@@` is `diff_malformed` `header`; file headers (`---`,
  `+++`) are refused the same way.
- A hunk header is exactly `@@ -a,b +c,d @@`, optionally followed by a space and any text; both
  counts required; integers without a sign or leading zeros (`0` alone allowed); else
  `diff_malformed` `hunk_header`.
- A hunk line starts with ` `, `-` or `+`, else `diff_malformed` `line_prefix`. Context and
  removed lines number `b`, context and added lines number `d`, else `diff_malformed` `counts`;
  `b = 0` with `d = 0` is `diff_malformed` `counts`.
- `a` is the first old line; for `b = 0` it is the line after which lines are added (`0`: before
  line 1). `c` must equal `a` plus the net lines added by the earlier hunks of the same diff, plus
  1 when `b = 0` and `d > 0`, minus 1 when `d = 0` and `b > 0`; else `diff_malformed`
  `new_start`.
- Hunks ascend by `a` (`hunks_order`); their old ranges and addition points are disjoint
  (`hunks_overlap`).
- `\ No newline at end of file` is accepted only in the last hunk of an include edit, where
  `git diff` puts it: right after the hunk's last old line (a `-` line followed only by `+` lines
  and their own marker, or the hunk's last line when it is `-`) — the include ends without a line
  end; right after the hunk's last line when it is `+` — the result ends without one; right
  after the hunk's last line when it is a context line — both do. At most one marker per side.
  Anywhere else `diff_malformed` `no_newline_marker`. A marker is never required: SAP stores
  every include without a final line end (§2), so a hunk that reaches T's last line without one
  is read against T as it stands. Only a stated marker is checked, under the lock: an old-side
  marker on a T that ends with a line end, or a new-side marker on a hunk that does not end the
  include, is `hunk_mismatch`.
- An empty `diff` is `diff_malformed` `empty`. A line end inside the diff may be LF or CRLF.

**Applying** (under the lock, on T):

- Lines of T are compared **without their line ends**.
- A **part edit** (`relative_to: "part"`) carries the part's `first_line` and `last_line` in the
  include, as the read answered them: `1 ≤ first_line ≤ last_line ≤` the lines of T, else
  `part_outside`. Its hunks are numbered within the part: line 1 is `first_line`, line n is
  `last_line - first_line + 1`. Every context and removed line must lie within 1..n, and a pure
  addition must come after line k with `1 ≤ k < n`, else `hunk_outside`, even when the text there
  would match: a part edit changes only the part. Lines before or after the part are changed by
  an include edit.
- An **include edit** (`relative_to: "include"`): its hunks are numbered within the whole
  include (line 1 is the include's first line); every old line within the include, a pure
  addition after line 0 to the last, else `hunk_outside`.
- Every context and removed line must equal T at its place, else `hunk_mismatch`, naming the
  line in T and the text the diff expected (T's own text is not echoed).
- **Edits do not overlap** (`edits_overlap`, naming both): no two edits touch the same line of T
  or add at the same point, and an addition point strictly inside another edit's range (its
  removed or context lines) overlaps it. The end of the include belongs to the hunk that touches
  T's last line: it also owns the point after it, so another edit adding there overlaps, another
  hunk of the same edit adding there is `hunks_overlap` (edit, both hunks), and the result's
  final line end comes from that hunk alone. In an empty T the addition at 0 reaches its end: its
  new-side marker decides the final line end. A hunk of another edit that crosses a part
  edit's edge (lines inside and outside the part) overlaps too.
- The edits are applied bottom-up on T, so every edit's numbers refer to T as read.
- No line-sharing check: the model edits the lines it read. A diff that changes a line holding
  two statements (§5.4) changes exactly what it sends, checked line by line.

**Line ends.** Every untouched line keeps its own line end, so mixed line ends stay mixed; the
include's final state (with or without a closing line end) is kept unless the hunk that touches
T's last line states a `\ No newline at end of file` marker, whose new side then says it (a hunk
without one keeps the final state; T's unterminated last line followed by added lines takes a
line end, and the new last line ends without one); added lines take the line end of the first line
they replace, else of the line they follow, else of T's first line, else LF. What SAP stores is
its own (§2): CRLF after every line but the last, no trailing blank, no final line end. So a
change that only adds a final line end or trailing blanks is written, and SAP does not keep it:
the read back, and the answer's `source_hash`, are of the text without them.

### 7.5 The answer

On success, beside the write's projection at the call's `detail` (as every `Update<Type>`):

- `include`: the include written;
- `edits`: per edit, in call order, `first_line` and `last_line` — the lines the edit's result
  occupies in the written include. A part edit answers the whole part as written; an include
  edit spans its first changed place to its last, deletions included. An edit whose result is empty answers the empty range
  where the removed lines stood: `first_line` the line that now stands there (the include's
  line count + 1 when they were its last lines), `last_line = first_line - 1` (deleting lines 3–4
  answers `first_line: 3, last_line: 2`);
- `source_hash`: the hash of the include read back (§7.3), or, when the read back failed,
  `read_back: "failed"` and `read_back_error` instead;
- for a function module whose check after the write failed, `check: "failed"` and
  `check_error`.

### 7.6 Refusals

Each refusal is answered as `GetSourcePart`'s are: a code, its fields, fixed words. A refusal
before the lock sends nothing; after it, nothing is written and `UNLOCK` is sent.

| Code | When | Fields |
|---|---|---|
| `edits_empty` | `edits` is empty | — |
| `include_not_member` | the include is not one of the object's links (§7.2); in compact also an include its type does not write (§7.7) | `include`; in compact `write_as` when another type writes it |
| `not_writable` | the function group's main source | `include` |
| `include_denied` | full set: the deny list closes the `Update<Type>` tool that writes the include (§7.8) | `include`, `tool` |
| `not_served_on_legacy` | a stated legacy system | — |
| `diff_malformed` | the grammar (§7.4) | `edit`, `hunk`, `reason` |
| `hunks_order`, `hunks_overlap` | the grammar, before any request; `hunks_overlap` also under the lock when it needs the include's length (a hunk touching T's last line and another hunk of the same edit adding after it) | `edit`, `hunks` |
| `inactive_version` | `version: "active"` and an inactive version that differs (§7.3) | — |
| `source_changed` | the hash of the base is not `source_hash` (§7.3) | `version` (compared), `source_hash` (current) |
| `part_outside` | the part's lines lie outside the include | `edit`, `lines` (T's count) |
| `hunk_outside` | a hunk lies outside its part or the include | `edit`, `hunk` |
| `hunk_mismatch` | a context or removed line differs from T | `edit`, `hunk`, `line` (in T), `expected` |
| `edits_overlap` | two edits overlap | `edits` (both indexes) |

SAP's own refusals (the lock, the check, the write, the activation) are answered as the row's
`Update<Type>` answers them.

### 7.7 Compact: `HandlerWrite` `update` with `part: "edits"`

Compact writes a part under the lock the model holds, as compact `HandlerWrite` `update` does:
`HandlerWrite` `lock` on the include's lock target, `HandlerWrite` `update` with `part: "edits"` with the `lock_handle` it
answered, `HandlerWrite` `action: unlock`, then `HandlerWrite` `activate` when the model wants the change
active. The handler never locks, unlocks, checks or activates by itself: it runs steps 1, 3, 4,
5, 7 and 8 of §7.3 with the given handle — `GET` (T, and I on the active base), `PUT`, `GET`
(the read back); for a function module, the group check before them. Its answer is §7.5's, its
refusals §7.6's.

Each object is written under its own compact type, so a compact denial of a type (§7.8) closes
its partial write too:

| `object_type` | The includes it writes | Lock with `HandlerWrite` `lock` |
|---|---|---|
| `CLASS` | the class's `source/main` and its local includes (`implementations`, `definitions`, `macros`, `testclasses`) | `CLASS` |
| `INTERFACE` | the interface's source | `INTERFACE` |
| `PROGRAM` | the program's main source only (on premise) | `PROGRAM` |
| `INCLUDE` | the program include (on premise) | `INCLUDE` |
| `FUNCTION_GROUP` | the group's function includes only (never its main source, never a module) | `FUNCTION_INCLUDE`, `object_name` the include, `function_group_name` its group |
| `FUNCTION_MODULE` (`function_group_name` required) | the function module | `FUNCTION_MODULE`, `object_name` `GROUP|MODULE` |

A program's include sent as `PROGRAM`, or a function module's link sent as `FUNCTION_GROUP`, is
`include_not_member`, its `write_as` naming the type to write it as (`INCLUDE` or
`FUNCTION_MODULE`). `HandlerWrite` `lock` gained
`FUNCTION_INCLUDE` (lock and unlock, on premise and cloud) for this: the function include's own
lock, the one `UpdateFunctionInclude` takes. It is locked and unlocked only; no other compact
tool takes it.

### 7.8 Rights and sets

- **Access checks** as every `Update<Type>`: only `transport_request` is checked against the
  allowed requests. The server makes no call to SAP to find an object's package, so no package
  is checked, as for `UpdateClass` or `UpdateInclude`
  ([ACCESS_RESTRICTIONS.md](../user-guide/ACCESS_RESTRICTIONS.md)).
- **Compact denials carry over.** A `HandlerWrite` `update` denial — the whole tool, or one type — closes
  `HandlerWrite` `update` with `part: "edits"` for the same type; a denial of `LOCAL_TYPES`, `LOCAL_DEFINITIONS`,
  `LOCAL_MACROS`, `LOCAL_TEST_CLASS`, `BEHAVIOR_IMPLEMENTATION`, `UNIT_TEST` or `CDS_UNIT_TEST`
  (each written as a class include) closes its `CLASS`.
- **Full-set denials carry over, include by include** (`src/lib/access/partialUpdateRows.ts`).
  `UpdateSourcePart` is removed by its own name; a denial of the `Update<Type>` tool that writes
  a row closes that row alone: `UpdateClass` the class main source, `UpdateLocalTypes` /
  `UpdateLocalDefinitions` / `UpdateLocalMacros` / `UpdateLocalTestClass` the implementations /
  definitions / macros / testclasses include, `UpdateInterface`, `UpdateProgram` the program's
  main source, `UpdateInclude` a program include, `UpdateFunctionInclude` a function include,
  `UpdateFunctionModule` a function module. Where the link cannot tell the object's kind the close
  is coarse: `UpdateBehaviorImplementation` closes the implementations include of any class,
  `UpdateUnitTest` and `UpdateCdsUnitTest` the testclasses include of any class,
  `UpdateProgramUnitTest` any program include, `UpdateFunctionGroupUnitTest` any function
  include. The row is known only from the `include` link, so a
  closed row is refused per call before any request (`include_denied`, `include`, `tool`); a
  variant with every row closed drops out of `available_in`, and the tool is left out when that
  holds on both.
- **Batch:** neither tool is recorded into batch mode or a read envelope: each call is a write
  under a lock that needs one answer before the next request.

## 8. Tools

The existing whole reads stay as they are: same tools, same default answers.

| Tool | Set | What |
|---|---|---|
| every source read (`GetClass`, `GetProgram`, `GetInclude`, …) | read-only | `part: "size"` added (below); no text |
| `GetObjectOutline` | read-only | §6 |
| `GetSourcePart` (new) | read-only | one or several element addresses (§5.0), or a line range inside one (§5.5); answers a `part` entry (the element's lines, `line_count` of the element, its absolute range, the include, its `source_hash`, whether it shares a line) or, for a handler crossing `INCLUDE`, an `expanded` entry (`address`, `header`, `complete`, `segments`) |
| `UpdateSourcePart` (new in 26.1.0) | write | unified diffs of a part or of its include, applied under the object's lock; answers each edit's new lines and the `source_hash` of the include read back (§7) |

**What `part: "size"` measures.** The size of exactly the source that tool's whole read answers,
from the same one GET, with the same `version`. For `GetClass` that is the class's
`source/main`; a local include is sized by its own tool (`GetLocalTypes`, …), and a function group
by each of its includes and modules. The answer names that source (its ADT address and the
`version` read), and gives:

- `bytes`: the UTF-8 bytes of the text as received;
- `lines`: counted as the existing line ranges count them (`src/lib/handlers/sourceRange.ts`): a
  line ends at a line feed, a final line feed closes the last line and opens none, and an empty
  source has 0 lines;
- `source_hash`: §7.3.

- **Compact sets:** `HandlerRead` reads the part `size`, the outline and the parts (`HandlerGet`
  and `HandlerGetPartial` before 26.6.0); `HandlerWrite` `update` with `part: "edits"` writes a part under the lock the model holds (§7.7).
- **`available_in`:** as for the object kind's whole read and update today. Program and include
  writes are onprem only (nothing is created on cloud). The outline, the part and the interface
  reads of programs (`PROG/P`), includes (`PROG/I`) and function groups work on both.
- **Batch mode:** the new tools run outside it (§4.4).
- **Legacy (SAP_BASIS 7.40):** the new tools, `part: "size"` and the outline views are not served
  on the legacy sets until 7.40 is measured (§11). The legacy sets keep their whole reads
  unchanged.

## 9. No server-chosen limits

- No answer is cut, paged or switched to another view by size.
- No navigation count is capped, and no envelope size is chosen by the server.
- What a call answers is what the model asked: a view, a filter, an element, a range.
- What SAP refuses (an envelope too large, an element not found) reaches the model as SAP
  answered it.

## 10. Release order


A package of another repository is consumed from the registry, published first. Inside
mcp-abap-adt-clients the packages are workspace siblings and go out in one release, in
dependency order. So:

1. `@mcp-abap-adt/interfaces-adt`: the navigation and outline atoms.
2. The clients release, in its `publishOrder`: `@mcp-abap-adt/adt-strategies`
   (`readNavigationTarget`), `@mcp-abap-adt/adt-clients` 49.0.0 (`getNavigationTarget`; it
   depends on adt-strategies), `@mcp-abap-adt/adt-clients-legacy` (its peer is adt-clients),
   `@mcp-abap-adt/adt-code-analyzer` 0.1.0 (first release).
3. mcp-abap-adt 25.0.0.

## 11. SAP_BASIS 7.40

Nothing of this design is measured on 7.40. What is known:

- Its discovery (the recorded fixture `tests/fixtures/adt/system-description-basis-740--03-discovery.body.xml`)
  lists `/sap/bc/adt/navigation/target` with no template link, and `/sap/bc/adt/repository/objectstructure`
  as a repository-level collection. It lists no per-object `objectstructure`.
- adt-clients-legacy states `getObjectOutline` as "not measured on 7.40 — inherited", and the
  communication batch as not served on 7.40 (`packages/adt-clients-legacy/docs/LEGACY.md`, lines
  302 and 348, in mcp-abap-adt-clients).
- The legacy system is reachable only at times.

**Decided: on 7.40 the new tools, `part: "size"` and the outline views are off** until a 7.40
measurement run. The legacy sets do not list them, and nothing is sent. Navigations would go one
by one there in any case (§4.4: the envelope only where measured). Turning them on is that run
(the outline per object, navigation and the positions on 7.40), then a change of `available_in`.


## Compact partial-source tool

`HandlerRead`'s outline, element and part reads share the Core analyzer and source-part response.
Its default outline reports counts by type and source file. Its Compact index
filters the existing outline and returns the client's requested page without
fetching interfaces. The explicit parts view uses the Core outline and
includes interfaces. Existing Compact routes remain available to callers.

`HandlerWrite` `update` with `part: "edits"` writes a part with the edits of `UpdateSourcePart` under the lock the
model holds (`HandlerWrite` `lock`, `FUNCTION_INCLUDE` for a function group's include), each object
under its own compact type (§7.7).
