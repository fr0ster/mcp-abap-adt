# Source Code Whole or in Parts

How a model reads an ABAP object's source whole or in parts, and how it changes one part
without holding the whole object in its context. This document is the design. The spec and
the plan follow from it.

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
4. **Partial update** (the next minor; 25.0.0 is reads only). It replaces an element by name and kind, adds one, or sends a diff
   relative to the element it read. The server merges that into the whole source and writes the
   whole source.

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
  listed in full. The other abbreviated forms are not measured.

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
@mcp-abap-adt/adt-strategies  readings: readObjectOutline, readNavigationTarget (new)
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
| Navigation reading | `@mcp-abap-adt/adt-strategies` | `readNavigationTarget`: the reference's include and its `start` |
| Analyzer | `@mcp-abap-adt/adt-code-analyzer` (new, `packages/adt-code-analyzer` in the mcp-abap-adt-clients repository) | `AdtCodeAnalyzer`, the lexer, the block-end scanner |
| Tools, merge, write | mcp-abap-adt `lib` | §8 |

adt-clients gets **no partial-update member** and no reading. It always takes the whole source.

## 4. `AdtCodeAnalyzer`

### 4.1 What it is

A composer above the one-endpoint members. Its calls are `outline` (SAP's document, its tree
as `readObjectOutline` reads it, and the flat list of every element with its status, §4.5),
`resolve` (a short form to one canonical address), `part` (each target located in its one
include: the include's whole text as read, the element's first and last line, and whether it
shares a line or a statement, §5.4), `interfaces` (each kept element's interface, §6.1),
`member` and `insertion` (a write's membership and insert anchors). What each takes, answers and
refuses is the spec's contract per call; which requests each makes is §4.5. The tools cut a
part's lines from `part`'s answer and the write merges into it (§7): one read path serves both.
A locked write passes the one text and the one outline it read under the lock, so what is
hashed, located and merged is one text, and what is checked is one outline. The analyzer computes
no hash: lib hashes the text it is given (§7.2). The members it calls may be lib's buffered ones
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
   (`CodeAnalyzer`: `outline`, `resolve`, `part`, `interfaces`, `member`, `insertion`; each
   call's requests are §4.5's, its inputs, answers and refusals the spec's contract).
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

This is the one definition of which requests a call makes and in what order. The spec's trace
tests assert it exactly, and every other section and document points here. A step happens only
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
| function module (`FUGR/FF`) | yes, its whole source: `replace` (the whole source), element-relative and include-relative diffs | no (its interface is its own read) |
| data, types, constants, parameters, includes, the text pool, an abbreviated handler name | no, informational | no |

**Which part targets need what** (a part read and the locked write):

| Target | Outline | Link-include source before the envelope | In the navigation envelope | Source `GET` after it |
|---|---|---|---|---|
| a class's or an interface's element (position) | by address or short form | — | no | its include |
| form (`PU`), dialog module (`PM`), local interface (`PN`) | by address or short form | — | yes, without a body | the include SAP answered (it must be the address's) |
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
| `member` *(next minor)* | none (it reads the outline given) |
| `resolve` (standalone: the write path's pre-lock step) | one envelope with the provisional candidates of its short forms and their siblings, without a body; nothing else. Two elements that resolve to one canonical address are both `duplicate_address`, whether or not a filter or the short form kept both |
| `part` | (1) the outline, once, when any target needs it; (3) the link-include sources the target table names; (4) **one** envelope with every navigation the target table names, a short form's provisional candidates among them (each answer kept as its start); (5) one source `GET` per distinct include not yet read; (4b) only when a local class side's first answer is not that side (`DEFINITION` or `IMPLEMENTATION`): a second envelope with those navigated without a body, then (5b) the source `GET` of each include those answers name not yet read; (6) locating and checking, no request. An answer in another include than the target's is that target's refusal and adds no request. With `source` and `outline` given (the locked write): (1) and (5) are absent, (3) reads nothing (`source.text` is the body), (4) as above |
| `interfaces` (the outline given) | (3) the link-include sources of every local class whose definition is needed (a kept local class, or the class of a kept local method, also when the filter excluded it); (4) one envelope: kept forms and modules; kept local interfaces and the interface of each kept local interface method; kept local classes and the class of each kept local method, with their sources as the body (and the second envelope without the body, (4b) and (5b) of `part`, for those whose first answer is not the definition); each kept local method and its provisional siblings (same `type`, `name`, `scope`, `side`, also when filtered out); (5) one source `GET` per distinct include not yet read, a class's and an interface's definition-block includes among them. Events, function modules and other informational elements add nothing; a call that keeps only those makes no request |
| `insertion` *(next minor)* | none: it takes the container parts the call's one `part` located |

**Revalidation under the lock** *(next minor)*. The locked `part` matches every target, a full address and a
decoded `ref` included, against O, never against the outline the model read: a target with no
part of that address in O is `not_found`; a handler's count and `GetHandlers` are O's, never the `ref`'s; a local
method's include is checked by its navigation under the lock. Only a read by `ref` with no
outline in use takes the `ref`'s count and `get_handlers`.

**A partial update** (`UpdateSourcePart`, *next minor*), the only sequence that chains calls: before the lock,
only when an edit is a short form, `outline`, then, when a short form matches provisional local
methods, `resolve`; then `LOCK`; the source `GET` (T); `outline` (O); `member` (no request); **one**
locked `part` for every replace and element-diff target and every insert's container (its one
envelope); `insertion` per insert (no request); `PUT`; `UNLOCK`.
So one navigation envelope under the lock, whatever the mix of edits. A refusal at any step
after `LOCK` sends `UNLOCK` and no `PUT`.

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

The outline's `parts` view answers each readable element's address whole. `GetSourcePart` and
`UpdateSourcePart` take it as it was answered. They also take a short form, `{ type, name }` with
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
(`...`, §2) is informational until SAP's abbreviations are measured.

**An address is unique, or there is none.** When two outline entries would have the same full
address, all of them are marked informational with `duplicate_address`, listed without an
address, and refused as parts naming the address; the short form never resolves to them. Their
lines are still reachable as a line range of the include, read by the include's own tool.

**The outline's link (`ref`).** In the `parts` view each readable element also carries `ref`: an
opaque string that holds its address and the SAP link it was located by (the block position of a
class or an interface, the navigation fragment of a program element). `GetSourcePart` and
`UpdateSourcePart` take `ref` in place of an address, and then read no outline for a part read:
the analyzer navigates the link (programs) or takes the position (classes), and reads the
include; an event handler's `ref` is read by the scanner alone, and carries the outline's count
of that event's handlers in its include, so a changed count is refused without an outline read
(§5.2). The model reads nothing inside a `ref`. A `ref` is
checked before it is used:

- it must decode, and its include must have a shape the object can hold (the class's own
  includes; a program's own source or any program include; a function group's includes and
  modules), by plain string comparison, else `ref_invalid`; that a program include is the
  program's own is checked on the outline under the lock for a write, not on a read;
- the located block must pass the identity check (§5.2) against the address the `ref` carries; a
  stale `ref` is refused `start_mismatch` and the model reads the outline again.

Under the lock a write reads its one outline in any case (§7.2); a `ref` there only names the
element.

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
  starts at the right method and ends at a later one is never taken. Under the lock this runs on
  the locked text (§7.2).
- A method has two sides, `implementation` and `definition`; an interface's method has only
  `definition`. For the class itself, `definition` is the "definitions first" read.
- **ABAP Doc stays outside.** The `"!` lines above a declaration are not part of its part, as
  SAP's blocks leave them out (§2). A `replace` of the element leaves them as they are; a change
  to them goes as a `relative_to: "include"` diff.

### 5.2 A program, an include, a function group: navigation plus the scanner

1. **Find the element.** The outline names it, with its include and its name fragment. For a
   function group, the analyzer reads the group's outline for its includes, then the outline of
   one include, which answers the whole group (§2).
2. **Find the start.** Navigation on the element's link gives its start line, **except for an
   event**, which is never navigated (§2, 2026-11-29: SAP's handler dumps or refuses on events).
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
  (§5.0), checked from the lexer's own reading of the text the call works on (under the lock,
  T of §7.2), never from the outline or the navigation answer:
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
  statement before its end is a cross-include construct (`crosses_include`).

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

The spec gives the full list of event statements and the test inputs of each rule.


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
- changed by a `replace` of the whole source, an element-relative diff (the element is the whole
  source, so its lines are the source's) or a `relative_to: "include"` diff (§7.3).

### 5.4 Whole lines, and a part that shares a line

- **A part is whole lines**, from the block's first line to its last, exactly as SAP holds them
  (the goal's invariant). Because `end` stops before the period (§2), whole lines are what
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
- Replacing such a part by element, or an element-relative diff of it, is **refused**, since
  whole lines would carry the other statement. A `relative_to: "include"` diff (§7.3) stays open
  for it.
- The check runs again under the lock before a `replace` (§7.2). A part read's answer is never
  trusted for a write.

### 5.5 A line range inside an element

`start_line` / `end_line` on a part read count from the element's first line (line 1). The
answer gives those lines, the element's line count, and the range's absolute lines in the
include. A diff relative to the element (§7.3) uses the same numbering. A model that read lines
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

The filters without `view: "parts"` are refused before any request. `view: "parts"` lists every
element with `readable`; a readable element carries its whole address (§5.0), exactly what
`GetSourcePart` takes (the goal's invariant: an outline names every piece the way the part read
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
| form (`PU`), dialog module (`PM`) | its opening statement, `FORM x USING … CHANGING ….` or `MODULE x INPUT.` | navigation gives the start; the scanner finds the statement's closing period |
| local class (`PL`), local interface (`PN`) | its definition block: its methods' signatures and events, no bodies | navigation gives the start: a local class's with the include's source as the body (§5.2) |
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
  a program, an include or a function group adds one envelope; events and function modules add
  nothing. A local method's first navigation sets its include (the include SAP names becomes its
  canonical address); for every other element, and for a local method already canonical, an
  answer in another include than the element's is that element's refusal.
- **Cloud.** Served as on premise for programs, includes and function groups (§2).

## 7. Partial update (next minor)

25.0.0 is reads only (the goal); this section is the next minor's design, kept so it starts from it.

### 7.1 The layer

Partial update lives in **mcp-abap-adt only**. It is a composition over CRUD, not CRUD:

- the analyzer gives the ranges;
- lib resolves the edits into the whole source of one include;
- lib writes that whole source through adt-clients' CRUD: lock, update, unlock.

adt-clients takes the whole source, always. **Activation stays a separate call.**

### 7.2 One call

`UpdateSourcePart` takes:

- the object;
- `source_hash`: the hash of the include source the model's reads answered;
- a list of edits, all in **one include**. Edits in two includes are refused, naming both. One
  call is one write.

The sequence, one snapshot under one lock. Before it, the include of the edits must be known, to
know the lock target: a full address, a `ref`, an include-relative diff and an insert into an
include name it, and the call reads nothing before the lock; a **short form** names none, so the
call reads the outline once before the lock, only to find that include, and for a local method's
short form also navigates it (its include is the one SAP names, §5.2). That outline is not
trusted for anything else: everything is checked again on the one outline under the lock. The
requests and their order, with and without a short form and with a handler,
are §4.5's partial-update sequence.

1. **Lock** the lock target of the include (table below).
 From here on, whatever ends the call
   unlocks first: the sequence runs inside lib's `withLock` (`src/lib/strategies/withLock.ts`),
   which releases on every path after a successful lock and reports a lock it could not release.
2. **Read the include once**, under the lock, at `version: "inactive"`: the working version, the
   one the write replaces. Call that text **T**.
3. **Drift check.** `hash(T)` must equal `source_hash`. Otherwise the call is refused,
   `source_changed`, with the current hash, and nothing is written. A model that read the active
   version while an inactive one differs gets this refusal too, and reads again. The hash is the
   primary check. SAP's `etag` sits beside it: every size and part answer carries the `etag` SAP
   served with the read, where it served one, and a call that passes `etag` is refused
   `source_changed` too when SAP serves one under the lock and it differs. Where SAP serves none,
   the hash alone decides.
4. **One outline, membership, then locate in T.** The outline is read once under the lock (O).
   The include must be a source of the object by O, for every call (an include-relative diff and
   an insert into an include included); else the call is refused. Then
   `part(object, elements, { version: "inactive", source: T, outline: O })`: the navigation is
   read under the lock, and every element is located in T and O, never in another read.
 The identity rule (§5.2) and the boundary check (§5.4) run on T: an outline or
   a navigation answer that does not describe T is refused (`start_mismatch`), not trusted.
5. **Merge into T**: the edits must not overlap, else a refusal naming both; they are applied
   bottom-up, so earlier ranges stay valid.
6. **Write** the merged text once, through the include's update with the lock target's handle,
   then unlock.
7. **The answer** names each edit with its new line range in the include, plus `sent_hash`: the
   hash of the text this call sent. It does not activate.

Only `LOCK` and `UNLOCK` are stateful; the reads and the write between them go stateless, as
every update handler of lib sends them today. While the lock is held nobody else can write the
include, so T is what SAP holds until the write.

**The source hash** is part of lib's contract, not of an analyzer: SHA-256, lowercase hex, over the
UTF-8 bytes of the source text exactly as received, nothing normalised. lib computes it, with
`node:crypto`, from the text the analyzer hands over: in size answers, in part answers and in the
drift check. A replaced analyzer therefore changes no hash, and lib imports no hashing from the
analyzer package.

**`sent_hash` is not a stored hash.** It describes the text sent. Whether SAP stores that text
unchanged (line ends, trailing blanks, a final line feed) is unmeasured; the spec measures it. Only
a later read proves what SAP holds: its hash is the one the next edit must carry.

**Character for character.** Every character outside the replaced lines is kept as read, line
ends included:

- Each untouched line keeps its own line end, so mixed line ends stay mixed.
- The include's final state is kept: with or without a closing line end.
- The new code's lines are joined with the line end of the first line they replace. An `insert`
  uses the line end of the line it is placed after. A line end inside the model's code (LF or
  CRLF) is replaced by that one; nothing else in the model's code is changed.

**The lock target and the write target, per kind**, from adt-clients' own CRUD (paths under
`packages/adt-clients/src/core/` of mcp-abap-adt-clients at the tag `adt-clients-v48.0.0`, the
version lib depends on; the published package ships `dist/` only, so the lines are the tag's
sources):


| The include | Lock target (`?_action=LOCK&accessMode=MODIFY`) | Write (`PUT … ?lockHandle=`) | lib's handler today, the same pairing |
|---|---|---|---|
| a class's `source/main` | the class, `class/lock.ts:26` | `source/main` of the class, `class/update.ts:38` | `handleUpdateClass.ts:101`, `:105`, `:151` |
| a class's `implementations` | the class: "ADT locks `/oo/classes/{name}`, never the include, and the PUT that writes the include carries the class's handle", `class/AdtClassMemberBase.ts:126-128` | `class/update.ts:63` | `handleUpdateLocalTypes.ts:97`, `:100`, `:112` |
| a class's `definitions`, `macros` | the class, as above | `class/includes.ts:141` (`updateClassInclude`) | `handleUpdateLocalDefinitions.ts:97`, `:100`, `:112`; `handleUpdateLocalMacros.ts:95`, `:98`, `:110` |
| a class's `testclasses` | the class, as above | `class/testclasses.ts:32` | `handleUpdateLocalTestClass.ts:113`, `:116`, `:128` |
| an interface's source | the interface, `interface/lock.ts:25` | `interface/update.ts:27` | `handleUpdateInterface.ts:101`, `:105`, `:134` |
| a program's main source | the program, `program/lock.ts:24` | `program/update.ts:25` | `handleUpdateProgram.ts:97`, `:101`, `:130` |
| a program include (`PROG/I`) | **the include itself**, `include/lock.ts:33` | `include/update.ts:24` | `handleUpdateInclude.ts:91`, `:95`, `:107` |
| a function group include (`FUGR/I`) | **the include itself**, `functionInclude/lock.ts:27` | `functionInclude/updateSource.ts:33` | `handleUpdateFunctionInclude.ts:118`, `:124`, `:140` |
| a function module | **the module itself**, `functionModule/lock.ts:25` | `functionModule/update.ts:29` | `function/high/handleUpdateFunctionModule.ts:133`, `:141`, `:167` |
| a function group's main source | — | — | not written: refused |

So an include of a program or a function group is locked as itself, never through its program
or group; a class's local includes are the one case where the parent's lock is the include's. The
handler paths are under lib's `src/handlers/`.


### 7.3 The edits

| Edit | What it names | Rule |
|---|---|---|
| `replace` (main path) | an element address (§5.0) and the new code | The element must exist in the outline, else a refusal naming it (never a guess). Its whole lines are replaced. A part that shares a line is refused (§5.4). |
| `insert` | a container (below), the new element's type and name, and its code | The container must exist; the new name must **not** exist in that scope, else a refusal. It is placed where its kind belongs in the container (below). |
| `diff` (fallback) | a unified diff, with `relative_to: "element"` and the element, or `relative_to: "include"` | Each hunk applies only where its context and removed lines equal the source **exactly**, at the position it states. A hunk that does not match is refused, naming the hunk; nothing is applied. No fuzz, no offset search, nothing partial. |

**`insert` is one include and one write.** What it locates is the **container**, which exists;
the new element has no address until it is written. A container is one of two things:

- **an include container**, `{ include }`: an include the object's outline names (the root's
  source, a listed program or function group include, a class's local include). This is not an
  element address: an include listed as an element is informational for reading (§5.0), but its
  address names the source an insert goes into;
- **an element container**: the full address (§5.0) of a readable class, local class or interface.

Every place it writes is in the container's include, so the call stays one include, one write,
and activation stays separate:

| New element | Container | Placed | Refused when |
|---|---|---|---|
| form, module, event, local class, local interface | an include container | after the include's last statement, before any trailing comment lines | the include is not a source of the object by the outline (`include_not_member`) |
| method of a class (global, or local in one include) | the class, side `implementation`, and `section`: `public`, `protected` or `private` | its declaration at the end of that section of the class's definition; its implementation before the `ENDCLASS` of the class's implementation | the definition and the implementation are in two includes (`spans_includes`, naming both); the section is missing (`section_missing`); the section's last statement or the `ENDCLASS` shares its line with another statement (§5.4) |
| method of an interface | the interface | its declaration before `ENDINTERFACE` | the `ENDINTERFACE` shares its line |

The code of an `insert` is given per place: `definition` and `implementation` for a class method,
one text otherwise. A global class's definition and implementation are both in `source/main`, so
a new method is one write. A local class whose definition and implementation sit in two includes
gets its method by two calls: a `diff` into each include, each its own write; between them the
inactive class is inconsistent, as between any two updates before an activation.


**Confinement of an element-relative diff.** It is taken only for an element that passes the
boundary check (§5.4): one whose lines hold that element alone. For an element that shares a line
or a statement (`a` of `METHODS: a, b.`) an element-relative diff is refused, `shares_lines`,
since its lines also hold another element; the change goes as a `relative_to: "include"` diff.
Its hunks are numbered from the element's first line (line 1) to its last (line n). They are
checked against the element **before** they are placed in the include:

- every context and removed line of a hunk lies within lines 1 to n, else the hunk is refused,
  naming it, even when the text there would match;
- a pure addition (`-k,0`) goes after element line k, with 1 ≤ k < n: strictly inside the
  element. Lines before the element's first line or after its last are outside it; such a change
  is a `relative_to: "include"` diff;
- hunks come in ascending order and do not overlap; two hunks touching the same line are refused,
  naming both.

A whole-include diff is never inferred from a missing element: `relative_to` is required. Lines
are compared without their line ends. The spec settles the diff grammar: the unified diff subset
accepted, and `\ No newline at end of file`.


## 8. Tools

The existing whole reads stay as they are: same tools, same default answers.

| Tool | Set | What |
|---|---|---|
| every source read (`GetClass`, `GetProgram`, `GetInclude`, …) | read-only | `part: "size"` added (below); no text |
| `GetObjectOutline` | read-only | §6 |
| `GetSourcePart` (new) | read-only | one or several element addresses (§5.0), or a line range inside one (§5.5); answers each element's lines, its absolute range, the include and its `source_hash`, and whether it shares a line |
| `UpdateSourcePart` (new, next minor) | write | §7 |

**What `part: "size"` measures.** The size of exactly the source that tool's whole read answers,
from the same one GET, with the same `version`. For `GetClass` that is the class's
`source/main`; a local include is sized by its own tool (`GetLocalTypes`, …), and a function group
by each of its includes and modules. The answer names that source (its ADT address and the
`version` read), and gives:

- `bytes`: the UTF-8 bytes of the text as received;
- `lines`: counted as the existing line ranges count them (`src/lib/handlers/sourceRange.ts`): a
  line ends at a line feed, a final line feed closes the last line and opens none, and an empty
  source has 0 lines;
- `source_hash`: §7.2.

- **Compact sets:**
 `HandlerGet` gains the part `size`, `HandlerGetPartial` reads the outline and the
  parts, and the compact update gains the edits. The spec names the arguments.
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

`HandlerGetPartial` shares the Core analyzer and source-part response.
Its default outline reports counts by type and source file. Its Compact index
filters the existing outline and returns the client's requested page without
fetching interfaces. The explicit parts view uses the Core outline and
includes interfaces. Existing Compact routes remain available to callers.
