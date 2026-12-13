Scripts that analyse ABAP code without bringing it into the conversation. Each reads what it needs,
writes what it finds to resources of this session, and answers only URIs and counts: read a
resource with `ReadResource` when you need its content, or find one with `ListResources` and a
`query` (a resource of one object is described `<TYPE> <OBJECT> / <level> <PART>: <what>`, one of
a whole analysed set `<name of the set> / <what>`).

Every script takes `parallel`: how many session keys it uses (keys 0 to `parallel` − 1). Give it
the server's session keys per run, as the example does, to read in parallel; 1, the default, reads
one call at a time. An error of a tool ends the run with that error.

## corpus

Answers: what code does this package, this set of objects, this development (a transport
request), or everything one report or object reaches hold — unit by unit. Use it before any analysis that reads code, so the code is read from
SAP once and kept in resources.

- **Scope**, one of four:
  - `root` — **the way to start from a single report or object** (`{ type, name }`, `type` one of
    `CLAS`, `INTF`, `PROG`, `FUGR`, or `FUNC` for a function module): the corpus reads the root,
    then every object its code names statically — a function module's function group, the
    program of `PERFORM … IN PROGRAM`, the program of `SUBMIT`, the classes and interfaces it calls
    or uses, the program of a report's logical database — and so on, **inside the development to
    the full closure, and exactly one step outside it**: an object outside the development is read
    as its outline alone (its elements and the signatures its outline answers — what an edge to it
    needs), marked a boundary, and nothing it uses is followed. `depth` (optional) stops it earlier.
  - **`development`** (with `root`, optional): `{ packages, transports, namespace }`, each
    optional. An object is inside the development when its package is in the package hierarchy,
    or when it is in one of the development's transport requests **and** in its namespace (an
    object merely locked in a request with the development's is not). By default the hierarchy is
    the root's main package (the top package above the root's package, below its structure
    package) with all its subpackages; the namespace is the root's (`/NS/`, `Z`, `Y`; standard SAP
    has none, so there only the packages count); the requests are those of the root's version
    history (core; compact reads no version history — give them as `transports`). Each object is read once; one that cannot be read is a gap and the walk goes on. A
    call whose target is held in a variable is not followed: it stays a candidate. An `INCLUDE` is
    read with its main program. The names of one hop are resolved together (core: one
    `DescribeByList`; compact: one search per name, in parallel);
  - `transport` — **one development**: the objects of a transport request (or task). An entry for
    a part of a class (a method, a section) reads the class; one for a function module, its
    function group; an entry of another kind is named among the objects not read;
  - `package` — a package's classes, interfaces, programs and function groups; with
    `subpackages: true`, its subpackages' too;
  - `objects` — a list of `{ type, name }`, `type` one of `CLAS`, `INTF`, `PROG`, `FUGR`.
- **What a development changes in standard SAP** (with `root`): a standard object is never part
  of the development, but the change it made is.
  - A **modification**: each standard include or program in the development's requests is read
    once, and each block the Modification Assistant marked for one of the development's requests
    (`*{ INSERT|REPLACE|DELETE <request> <n>` … `*}`, read by plain code) is a development unit,
    `<TYPE> <OBJECT> / modification <line>: <KIND> <request>`; another development's blocks are left
    out, and the rest of the object stays one step outside. A change not marked (a direct update
    under a modification key) is a gap, as is a modified function module or method (its marks are
    not read).
  - An **enhancement implementation** (core): the enhancements hooking the standard objects the
    walk reached one step outside, kept when they are in the development's requests or package
    hierarchy, each a development unit `ENHO <NAME> / enhancement <NAME>: full code`, linked to the
    object it hooks. An enhancement implementation of the development's packages (one read of
    their contents) or requests that no such read answered — a class enhancement among them,
    which the enhancement read does not answer — is listed as the development's, its source
    unread, a gap; compact reads no enhancement and lists each one so.
  - The index marks them `kind: modification | enhancement`, with `changes`, the standard object
    they change.
- **`name`** (optional) names the corpus; by default `<TYPE> <root> and what it reaches`,
  `TRANSPORT <request>`, `DEVC <package>`, or the first object.
- Example: `{ root: { type: 'PROG', name: 'ZMY_REPORT' }, parallel: 4 }`, or
  `{ transport: 'DEVK900123', parallel: 4 }`, or
  `{ package: 'ZMY_PACKAGE', parallel: 4 }`, or
  `{ objects: [{ type: 'CLAS', name: 'ZCL_MY_CLASS' }, { type: 'PROG', name: 'ZMY_REPORT' }] }`.

It reads each object's outline, then all its units of code in one read: every method
implementation (a local class's too), event block, FORM and function module, whole. An event block
that holds an `INCLUDE` is read across it, piece by piece. A function group's `L<group>TOP` include,
and a program's include named `…TOP`, is read too, as the object's `declarations` unit: its types,
constants and data. A program's logical database is read from its metadata.

It returns `{ index_uri, candidates_uri, objects, units, resources, candidates, gaps, not_read }`:
the URI of the corpus index, the URI of the dynamic-call candidates, and counts; with `root` also
`by_depth`, the objects and units read at each hop.

It writes:

- `<TYPE> <OBJECT> / <level> <PART>: full code` for each unit, `level` one of `method`, `event`,
  `form`, `function`, `declarations` (a method of a local class is `<CLASS>=><METHOD>`; a repeated event block is
  `<EVENT> (<n>)`), the unit's text as SAP holds it; `…: incomplete code` instead for an event
  block read across an `INCLUDE` SAP did not answer, the gap in the index;
- `<TYPE> <OBJECT> / object <OBJECT>: outline and units` for each object, as JSON: its elements,
  the declarations the outline answers, and its units — each with its URI and description, its
  level, part, whether it is complete and its segments (each piece's include and lines);
- `<corpus> / dynamic call candidates`: JSON `{ corpus, candidates }`, each candidate the unit,
  the line in the unit (and in its include), the statement and its kind — `CALL FUNCTION <var>`,
  `CALL METHOD (…)`, `PERFORM (…) IN PROGRAM`, `SUBMIT (…)`, `CREATE OBJECT … TYPE (…)`: a call
  whose target is known only at run time;
- `<TYPE> <OBJECT> / object <OBJECT>: outline, outside the development` for each boundary object
  (with `root`): its elements and declarations, no unit;
- `<corpus> / corpus index`: JSON listing each object's resource with its URI and description, its
  count of units, its **package**, its **hop** from the root (0 outside `root`), and
  **`in_development`** and **`boundary`** — so the scope and the edge of the development can be
  seen without reading a unit —, with `root` the `development` (its packages, namespace, requests
  and the objects they carry), a program's `logical_database` (with
  `logical_database_program`) (with `root` also the reference that reached it; the names no search
  found, in `not_followed`; `by_depth`), the candidates' URI, the objects not read (a table, an
  include, …) and the gaps (a unit, or an `INCLUDE` of one, SAP did not answer, with SAP's error;
  with `root`, an object of the walk that could not be read). Every resource the corpus wrote is
  reached from it: the objects' resources name their units.

## dependency-graph

Answers: which object uses which, among the corpus's objects and towards the objects they name.
Use it for impact and order: what a change of an object may touch, what to read or transport
together.

- **`index`**: the URI of a corpus index.
- Example: `{ index: '<index_uri>', parallel: 4 }`.

The edges come from the code of the units and the outline's declarations: static method calls and
attributes (`ZCL_X=>`), `NEW`, `CAST`, `CREATE OBJECT … TYPE`, `TYPE REF TO`, `CALL FUNCTION` with a
literal name, `SUBMIT`, `PERFORM … IN PROGRAM`, `INCLUDE`, `INHERITING FROM`, `INTERFACES` — each
member of a chain (`CALL FUNCTION: a, b.`) and each expression inside a string template. A name
reaches only an object of a type its statement allows (`SUBMIT` a program, `INTERFACES` an
interface, `ZCL_X=>` a class or an interface). A local class's name is no class edge, and hides no
program or function of that name. The dynamic part of a call — a name held in a variable,
`(lv_name)` — is no edge; the statement's other names are.

It returns `{ graph_uri, nodes, edges }`: the URI of the graph and its counts.

It writes `<corpus> / dependency graph`: JSON `{ corpus, index_uri, nodes, edges,
incomplete_units }` — `incomplete_units` the units the corpus could not read whole, read as far as
they go. A node is
`{ id, type, name, in_corpus }` (`id` `<TYPE> <NAME>`, or the name alone where the code does not
tell a class from an interface); an edge is `{ from, to, kinds, sites }`, each site a unit and its
line.

## call-graph

Answers: which unit calls which — method, event block, FORM, function module. Use it to follow a
flow through the code, or to find what reaches a unit.

- **`index`**: the URI of a corpus index.
- Example: `{ index: '<index_uri>', parallel: 4 }`.

The calls come from the code of the units: `PERFORM` (in the same program, or `IN PROGRAM`),
`CALL FUNCTION` with a literal name, static method calls (`ZCL_X=>M( )`, `CALL METHOD`), and calls of
the class's own methods (`M( )`, `me->M( )`) — in each member of a chain and each expression inside
a string template. A report's `GET <node>` event has an edge to its logical database's
`PUT_<node>` form (kind `logical-database`), the program the corpus read from the report's metadata. A call through an instance reference (`lo_x->M( )`) is listed as unresolved,
since its class is known at run time. The dynamic part of a call — a name held in a variable,
`(lv_name)` — is no edge; the statement's other calls are. A chain member's call is at the member's
own line.

It returns `{ graph_uri, nodes, edges, unresolved }`: the URI of the graph and its counts.

It writes `<corpus> / call graph`: JSON `{ corpus, index_uri, nodes, edges, unresolved,
incomplete_units }`. A node is a unit, `{ id, object_type, object_name, level, part, uri, in_corpus,
complete }`, its `id` the unit's
description up to the colon (`CLAS ZCL_X / method RUN`); a target outside the corpus is a node with
`in_corpus: false` and no URI. An edge is `{ from, to, kind, lines }`.

## excerpt

Answers: the evidence — the lines of code that show a point, each with its include and its line
there. Use it to quote code already read: it reads only the corpus's resources, never SAP again.

- **`index`**: the URI of a corpus index.
- **`take`**: a list, each `{ unit | include, from?, to?, pattern? }`:
  - `unit` — a unit's id as the corpus names it (`CLAS ZCL_X / method RUN`); `from` and `to` are
    lines of the unit;
  - `include` — an include's name or URI; `from` and `to` are lines of the include;
  - `pattern` — a text a line must hold, case ignored (plain text, never a pattern language). With
    `pattern` and neither `unit` nor `include`, every unit of the corpus is searched: the search of
    code already read.
- Example: `{ index: '<index_uri>', take: [{ unit: 'PROG ZMY_REPORT / event START-OF-SELECTION',
  from: 1, to: 20 }, { pattern: 'BAPI_' }], parallel: 4 }`.

A unit's lines are mapped to their include and line through the unit's segments, so a line of an
event block read across an `INCLUDE` names the include it is in.

It returns `{ excerpts_uri, excerpts, lines }`: the URI of the excerpts and their counts.

It writes `<corpus> / excerpts`: JSON `{ corpus, index_uri, excerpts }`, each excerpt
`{ take, unit, lines }` and each line `{ unit_line, include, include_line, text }`.

## impact

Answers: the impact of a development — what uses its objects, what uses those, and so on: the
reverse dependency graph. Use it before a change, to see what it may touch. It reports the uses;
the judgement of the impact stays with the reader.

- **Targets**, one of two:
  - `index` — a corpus index: its classes, interfaces and programs, and its function groups'
    function modules, are the targets;
  - `targets` — a list of `{ type, name }`, `type` one of `CLAS`, `INTF`, `PROG`, or `FUNC` for a
    function module (named `GROUP|FM`, or with `group`, or its group found by a search).
- **`development`** (optional): as the corpus takes it; by default the index's (a corpus from a
  root), else the first target's. A user inside the development is followed to the closure; a
  user outside it is shown with its call site, marked a boundary, and its own users are not
  searched.
- **`depth`** (optional) stops after that many hops of users.
- Example: `{ targets: [{ type: 'CLAS', name: 'ZCL_MY_CLASS' }], parallel: 4 }`, or
  `{ index: '<index_uri>', depth: 1, parallel: 4 }`.

Each hop asks where-used once for all its targets — a function module in its `GROUP|FM` form,
never by its plain name first —, then, for each target and user, where-used inside that one user:
the lines it uses the target on, each with its include and line, read by SAP's own snippet read
(no whole source is read). The users that can themselves be used — classes, interfaces, programs,
includes, function modules, structures, tables, table types, data elements, CDS views — are the
next hop's targets; each is asked once.

It returns `{ graph_uri, targets, users, edges, gaps, by_depth }`: the URI of the graph and its
counts, the targets and users of each hop.

It writes `<targets> / reverse dependency graph`, `<targets>` the corpus's name or the first target:
JSON `{ targets, development, nodes, edges, gaps }`. A node is `{ id, type, name, package, depth,
in_development, boundary }`; an edge is
`{ target, user, package, include, line, statement }`, one per line a user uses a target on (a use
not in code has no include, line or statement); a gap is a where-used SAP refused.

## composition: corpus, dependency-graph

Run `corpus` on the scope first — `root` to start from one report or object and take in what it
reaches —, then `dependency-graph` with the `index_uri` it answered. The corpus index is all that
passes between them: the graph reads the objects' resources it lists and their units, so it covers
the whole walk.
The chain leaves in resources the corpus (each unit's full code, each object's outline and units, the
dynamic-call candidates, the index) and `<corpus> / dependency graph`. The candidates are the
dependencies the graph cannot see.

## composition: corpus, call-graph

Run `corpus` on the scope first — `root` to start from one report or object and take in what it
reaches —, then `call-graph` with the `index_uri` it answered. The corpus index is all that passes
between them: the graph reads the units its objects' resources list, so it covers the whole walk. The chain leaves in
resources the corpus (each unit's full code, each object's outline and units, the dynamic-call candidates,
the index) and `<corpus> / call graph`. The candidates are the calls the graph cannot follow.

## composition: corpus, dependency-graph, call-graph, excerpt

Documenting a development: run `corpus` with `root` (from its report or main object) or with
`transport` (its request), then `dependency-graph` and `call-graph` on the `index_uri` it answered,
then `excerpt` on the same index for the evidence — the lines each point of the documentation rests
on, with their includes and lines. The index is all that passes between them; the graphs and the
excerpts read only the corpus's resources. The chain leaves in resources the corpus, the two graphs
and `<corpus> / excerpts`.

## composition: corpus, impact, excerpt

The impact of a development: run `corpus` (`transport`, `root` or `objects`) on it, then `impact`
with the `index_uri` it answered — the reverse dependency graph of its objects —, then `excerpt` on
the same index for the lines of the development that the users depend on. The chain leaves in
resources the corpus, `<corpus> / reverse dependency graph` and `<corpus> / excerpts`; the uses in
the reverse graph name their own includes and lines.
