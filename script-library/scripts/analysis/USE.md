Scripts that analyse ABAP code without bringing it into the conversation. Each reads what it needs,
writes what it finds to resources of this session, and answers only what to read next: its counts,
`resources` — each resource it wrote with one line saying what it holds — and `next` — the steps
that read on, each a resource to read (`read`) or a script to run (`run`) with its arguments ready
(`args`), and what it is for. The corpus also writes an overview — each object it read by its role,
with the URI of its own resource —: read the overview, then the one object's resource you need, or
find lines with `excerpt`; never read the code again from SAP. Read a
resource with `ReadResource` when you need its content, or find one with `ListResources` and a
`query` (a resource of one object is described `<TYPE> <OBJECT> / <level> <PART>: <what>`, one of
a whole analysed set `<name of the set> / <what>`).

Each script's args, with their types, and what it returns are in its block below and in its
`ListResources` description, one line from its header.

**Running the scripts from a script of your own.** `mcp.call` answers a tool's result, `{ content:
[{ type: 'text', text }], isError? }`: the data is the JSON in `text`. `ReadResource` answers the
resource with its metadata, `{ uri, description, kind, mime_type, bytes, text }`: a JSON resource's
content is the JSON in that `text` again. A run tool answers the run, `{ handle, state, result,
… }`: a script's answer is its `result`. Three helpers cover it (compact: `HandlerScriptRun` for
`RunScript`):

```js
const data = (answer) => {
  if (answer.isError) throw new Error(answer.content[0].text);
  return JSON.parse(answer.content[0].text);
};
const read = async (uri) => {
  const resource = data(await mcp.call('ReadResource', { uri }));
  return resource.mime_type === 'application/json' ? JSON.parse(resource.text) : resource.text;
};
const run = async (script_uri, args) => {
  const ran = data(await mcp.call('RunScript', { script_uri, args }));
  if (ran.state !== 'finished') throw new Error(JSON.stringify(ran));
  return ran.result;
};
// const answer = await run('<script_uri>', { … });   // a library script's answer
// const overview = await read(answer.overview_uri);   // a resource it names
```

Every script spreads its independent calls over the run's session keys, `0` to
`mcp.parallelCalls` − 1 — the server's bound of calls in flight per run — and takes no argument for
it. An error of a tool ends the run with that error.

## development

Answers: what one development is — its packages, namespace and transport requests, and its
members — written to one resource, `<name> / development`. Use it first when the analysis is of a
development: `corpus` and `impact` take its URI as `development`.

- **Around**, one or both: `root` (`{ type, name }`, as the corpus takes it) and `packages`; with
  `transports` and `namespace` (each optional). By default the packages are the root's main package
  (the top package above the root's package, below its structure package) with all subpackages,
  the requests those of the root's version history, the namespace the root's (`/NS/`, `Z`, `Y`; standard SAP has none). A standard
  root (no namespace) has no package by default either: SAP's packages are no development, so
  without `packages` its development has no member.
- **Members**, each with its kind and the requests that list it:
  - `own` — an object of the package hierarchy (one read of the packages' contents), or one of the
    requests in the namespace (an object merely locked with the development's is not);
  - `enhancement` — an enhancement implementation among them, with its tool by its ADT type:
    `HOOK_IMPL` for `ENHO/XHH`, a source code plugin, `BADI_IMPL` for `ENHO/XHB`, a BAdI
    implementation, else `null`. One of another type — a class enhancement, or another kind ADT
    has no read for — is a gap `enhancement_unread`. Each of the others also carries, from its
    metadata, the objects it names with SAP's usage code, its BAdIs with their implementing classes
    and what it changes (`changes`: the object it hooks, else its enhancement spot); one whose
    metadata SAP refused is a gap `enhancement_objects_unread` that names it;
  - `modification` — a standard include or program of its requests, with each block the
    Modification Assistant marked (`*{ INSERT|REPLACE|DELETE <request> <n>` … `*}`, read by plain
    code): its kind, lines and request.
- A function module a request lists is its function group, a member with that request.
- **A mark counts only when its request is in the system and is the development's** (one of its
  requests, or a task of one). A mark of a request not in the system is a trace of a patch and is
  dropped; a mark of another development's request is dropped from the members and listed at the
  boundary as `foreign-modification`; a mark of a request SAP refused to answer is dropped as
  unread, and the request is a gap: it may well be in the system. Each request a mark names
  is read once, and a task is known by the request it is on; where one is of another development,
  the development's requests are read once too, as one given may itself be a task. `markers` counts the marks found, counted, and dropped by each rule.
- **A patch is not the development.** A standard object of its requests (outside the namespace)
  with no counted modification — a note's correction, say — is neither a member nor a gap. Each
  request with such objects is one entry of `dropped_requests`: the request, how many of its
  standard objects there are and were dropped, whether all were, and why (`no_marks`,
  `patch_marks`, `foreign_marks`, `unread_marks`, `marks_not_read` for any entry but an include or a program,
  `read_failed`: its source was refused, a gap that names it; `corpus` reads it again).
- **`name`** (optional) names the development; by default the root, else `DEVC <first package>`.
- Example: `{ root: { type: 'PROG', name: 'ZMY_REPORT' } }`, or
  `{ packages: ['ZMY_PACKAGE'], transports: ['DEVK900123'] }`.

The resource is JSON `{ name, development, members, boundary, markers, dropped_requests,
requests_checked, request_entries, modified_sources, source_outcomes, gaps }` (`modified_sources`:
each modified source with the code of its blocks; `source_outcomes`: what each source read came
to); the answer is its URI and its counts. Give the URI as `development` to any script below that
takes one; `corpus` and `impact` carry its gaps on as their own. It is the development as it was
when the script ran: after a change in the system, run `development` again.

`gaps` names what could not be read, by its `code`: `package_unread`, `contents_unread` (a package
SAP refused to list), `not_loaded` (a node of a package SAP listed without loading it),
`transport_unread`, `incomplete_object` (an entry of a request without its name or type),
`function_group_unread` (a function module of a request whose group was not found),
`versions_unread`, `package_lookup_failed` (the root's package could not be looked up), `read_failed`
(a modified source), `enhancement_unread`, `enhancement_objects_unread` and `modifications_unknown`: a
development given by packages or a namespace with no transport request known. Modifications are found
through the entries of its requests alone, so none is looked for; give `transports`.

## corpus

Answers: what code does this package, this set of objects, this development (a transport
request), or everything one report or object reaches hold — unit by unit. Use it before any analysis that reads code, so the code is read from
SAP once and kept in resources.

- **Scope**, one of five:
  - `root` — **the way to start from a single report or object** (`{ type, name }`, `type` one of
    `CLAS`, `INTF`, `PROG`, `FUGR`, or `FUNC` for a function module): the corpus reads the root,
    then every object its code names statically — a function module's function group, the
    program of `PERFORM … IN PROGRAM`, the program of `SUBMIT`, the classes and interfaces it calls
    or uses, the program of a report's logical database — and so on, **inside the development to
    the full closure, and exactly one step outside it**: an object outside the development is read
    as its outline alone (its elements and the signatures its outline answers — what an edge to it
    needs), marked a boundary, and nothing it uses is followed. `depth` (optional) stops it earlier.
    The root's logical database belongs to the root: it is read whole with it (its units are
    resources) and its own calls are followed one step, though it stays outside the development
    (`in_development: false`).
  - **A standard root** (no namespace: an SAP report or class) has no development of its own
    unless `packages`, `namespace` or `development` give one: SAP's packages are no development
    (a standard package such as a report's can hold hundreds of objects that call each other). So
    the walk reads the root and its logical database whole, and what the root calls — function
    groups, classes, programs, its own package's included — whole too (`called`, outside the
    development), each not followed: what a called object calls is not read. What the logical
    database calls is one step outside, as outlines. A report and its includes, its logical
    database, and the code of what it calls: what explaining the report needs.
  - **The development the walk stays in** (with `root`): `development`, the URI `development`
    answered, or else `packages`, `transports` and `namespace` (each optional), computed here as
    `development` computes them. An object is inside the development when its package is in the
    package hierarchy, or when it is in one of the development's transport requests **and** in its
    namespace (an object merely locked in a request with the development's is not). Each object is
    read once; one that cannot be read is a gap and the walk goes on. A
    call whose target is held in a variable is not followed: it stays a candidate. An `INCLUDE` is
    read with its main program. The names of one hop are resolved together (core: one
    `DescribeByList`; compact: one search per name, sent together in batches);
  - `development` alone — **a development's own code**: the URI `development` answered; its own
    objects of code are read, with its modifications and enhancements as below. A corpus index is
    no development and is refused;
  - `transport` — the objects of a transport request (or task). An entry for
    a part of a class (a method, a section) reads the class; one for a function module, its
    function group; an entry of another kind is named among the objects not read;
  - `package` — a package's classes, interfaces, programs and function groups; with
    `subpackages: true`, its subpackages' too;
  - `objects` — a list of `{ type, name }`, `type` one of `CLAS`, `INTF`, `PROG`, `FUGR`; one given
    twice is one.
- **What a development changes in standard SAP** (with `root`, or `development` alone): a
  standard object is never part of the development, but the change it made is: `in_development` is
  `false` for the object, `true` for the modification. With `transport`, `package` or `objects` no
  development is computed, and no modification is looked for.
  - A **modification**: each standard include or program in the development's requests is read
    once, and each block the Modification Assistant marked with a request that counts — in the
    system, and the development's, as `development` checks it (a development URI's blocks
    and checks are reused, no source read again but one `development` could not read) — is a development unit, `<TYPE> <OBJECT> / modification <line>: <KIND> <request>`; the
    rest of the object stays one step outside. In a source the corpus reads whole its lines stay in
    the units that hold them and make no second unit. A function module's own include
    (`L<group>Unn`) is read as the module: a block marked there stays in the unit of the one
    module of that group whose code has its lines at its line numbers, with no read more; where
    none or several have them, the block is a unit of its own. `modifications`, in the index and in the
    resource, lists every block either way: `{ kind, request, first_line, last_line, held_by }`,
    `held_by` the units that hold it with their URIs and lines. A source marked only by another development's
    requests is listed outside as `foreign-modification`, no code read; a mark of a request not in
    the system is dropped. A standard object with no counted block — a change not marked, a
    note's correction, a function module or method (their marks are not read) — is not the
    development: it is counted in `dropped_requests`, one entry per request, not a gap.
  - An **enhancement implementation** of the development's requests or package hierarchy:
    - a source code plugin (`HOOK_IMPL`): read through the objects it hooks — those read whole, as
      below, and those one step outside —, else by its name (`GetEnhancementImpl`; on compact `HandlerGet`
      `ENHANCEMENT_IMPLEMENTATION`), each a development unit
      `ENHO <NAME> / enhancement <NAME>: full code`, linked to the object it hooks where that is
      known (the hooked object, or the one its metadata names; one that hooks several places is listed
      once for each, equal code kept once, with the first, and each different code as a part of its
      own, `enhancement <NAME> (2)`); one the hooked object's read gives
      no source of is read by its name, and one no read answers is listed unread, a gap;
    - a BAdI implementation (`BADI_IMPL`): listed, linked to its enhancement spot, with
      `implementation`, its implementing classes, each read whole as an object of the development; its
      metadata names them, and where SAP refused it that is a gap;
    - SAP's package list files every kind as a class enhancement, so the search names the kind of each;
    - one the search names neither — a class enhancement, or another kind ADT has no read for: listed
      unread, a gap `enhancement_unread`.
- **What hooks into the code read whole**, in every mode: the source code plug-ins of each object
  read whole, whoever owns them, listed by its main source (or class) for all objects in one call.
  Those hooked into its includes are not read — SAP parses the whole program for the list of each
  include —: one gap `include_enhancements_unread` of the object, `includes` how many it has. One of
  the development's own is read by its name all the same.
  Each is a unit of its own (level `enhancement`), never part of its host's code, with
  `enhancement`, its name; `in_development`, `true`, `false`, or `null` where nothing read tells;
  and `hooks`, the places it stands in: `{ object, include, line, option, mode, replacing }`.
  A place SAP did not tell has `null` in the last four, one told without its position `null` in
  `line`; both are a gap `enhancement_places_unread`.
  A host whose list SAP refused is a gap `enhancements_unread`.
- The index marks modifications and enhancements `kind: modification | foreign-modification | enhancement`, with
  `changes`, the object they change (or the spot), and keeps `markers`, the marks' counts, and
  `dropped_requests`.
- **`name`** (optional) names the corpus; by default `<TYPE> <root> and what it reaches`,
  `TRANSPORT <request>`, `DEVC <package>`, or the first object.
- Example: `{ root: { type: 'PROG', name: 'ZMY_REPORT' } }`, or
  `{ development: '<development_uri>' }`, or
  `{ transport: 'DEVK900123' }`, or
  `{ package: 'ZMY_PACKAGE' }`, or
  `{ objects: [{ type: 'CLAS', name: 'ZCL_MY_CLASS' }, { type: 'PROG', name: 'ZMY_REPORT' }] }`.

It reads each object's outline and all its units of code in one call — an include, the outline and
the place of a unit are asked once, an object's includes together: every method
implementation (a local class's too), event block, FORM, dialog module and function module, whole.
Readable elements of other kinds (a class's definition and sections, a macro) are no units of their
own: `not_units` counts them by kind. An event block
that holds an `INCLUDE` is read across it, piece by piece.

The code outside those units is kept too, so every line of a source read is in one unit. The sources
of an object are its own (a program's main source, a function group's main program, a class, an
interface), every include a program or a function group names — whoever owns it, a logical
database's and a standard one among them —, and the four local includes of a class. What no method,
event, FORM, module or function holds of a source is one unit of level `declarations`, its
`segments` the lines in that source: the `REPORT` statement, global declarations, a selection
screen, macros, code before the first event, the definition of a class with its sections, the whole
text of an interface. The include `…TOP` comes first, the others after the units. An include several
programs share is read once. An include of a function module (`L<group>Unn`) is the module's own
unit and is not read again (`module_includes`). An object one step outside stays an outline.

A program's logical database is read from its metadata. Where one of these reads
fails — the one of its units too — or the outline names a part SAP refused, that is a gap of the
object and the rest of it is kept, its outline and declarations above all; an object whose outline fails is a gap, and the other objects are read.

What one request can carry goes to SAP together (a read envelope; on compact a batch), divided
evenly over the run's parallel calls: the modified sources and, where there are more
objects than parallel calls, their sources and metadata; on compact also the requests
and the searches. With fewer objects each is read on a parallel call of its own, its sources in one
request; an object of many sources — at least twice as many as the run has parallel calls — is read
after the others, its sources then divided over as many parallel calls as get that many reads each,
the sources of all such objects together; such an object writes the code of its units over the
parallel calls too, each of them its share when there are several, in the same order. Where such a request is refused whole, its reads go one by one; a read SAP
refused by itself is not asked again. The
enhancements of all the hooked objects are one call; on compact their places are one read for each
host that has some.

It returns `{ index_uri, overview_uri, candidates_uri, objects, units, written, candidates, gaps,
unread, resources, next }`: the URIs of the corpus index, of its overview and of the dynamic-call
candidates, counts, `resources` (the three, each with a line saying what it holds) and `next` (the
overview and the root's own resource to read, `excerpt`, the graphs and `impact` with their
arguments ready). What it read, object by object and hop by hop, is not in the answer: it is in
the overview and the index.

It writes:

- `<TYPE> <OBJECT> / <level> <PART>: full code` for each unit, `level` one of `method`, `event`,
  `form`, `module`, `function`, `declarations` (a method of a local class is `<CLASS>=><METHOD>`; a repeated event block is
  `<EVENT> (<n>)`), the unit's lines as SAP holds them, each behind its number in its include
  (`196: code`, as the tools answer a part), a line `## <INCLUDE>` before the first line of each
  include (a class's local part as `<CLASS> (testclasses)`): the number and the include are what a
  tool reads that line by; `…: incomplete code` instead for an event
  block read across an `INCLUDE` SAP did not answer, the gap in the index;
- `<TYPE> <OBJECT> / object <OBJECT>: outline and units` for each object, as JSON: its elements,
  the declarations the outline answers, and its units — each with its URI and description, its
  level, part, whether it is complete and its segments (each piece's include and lines) —,
  `sources` (each source read with its count of lines), `module_includes` and `not_units`;
- `<corpus> / dynamic call candidates`: JSON `{ corpus, candidates }`, each candidate the unit,
  the line in the unit (and in its include), the statement and its kind — `CALL FUNCTION <var>`,
  `CALL METHOD (…)`, `PERFORM (…) IN PROGRAM`, `SUBMIT (…)`, `CREATE OBJECT … TYPE (…)`: a call
  whose target is known only at run time;
- `<TYPE> <OBJECT> / object <OBJECT>: outline, outside the development` for each boundary object
  (with `root`): its elements and declarations, no unit;
- `<corpus> / corpus overview: the objects by role, each with the URI of its resource`, small, to
  read first: JSON `{ corpus, index_uri, candidates_uri, roles, objects }`, each object `{ role,
  object, uri, holds, includes? }` — `role` one of `root`, `logical database`, `own` (the
  development's), `function group called`, `class called`, `interface called`, `program called`
  (read whole with a standard root), `function group outside`, `class outside`, `interface
  outside`, `program outside` (outlines), `object` (without `root`), `modification`, `foreign-modification`,
  `enhancement`, `foreign-enhancement` (a plug-in of others in code read whole);
  `uri` its own resource (its outline and units, each unit with the URI of its full code); `holds`
  one line (its units, or outline only, and the reference that reached it); `includes` the
  includes its units are read from (a function group's main program as `SAPL<group>`) — so one object's
  code is one read of a known URI;
- `<corpus> / corpus index`: JSON listing each object's resource with its URI and description, its
  count of units, its **package**, its **hop** from the root (0 outside `root`), and
  **`in_development`** and **`boundary`** — so the scope and the edge of the development can be
  seen without reading a unit —, with `root` the `development` (its packages, namespace, requests
  and the objects they carry), a program's `logical_database` (with
  `logical_database_program`) (with `root` also the reference that reached it; the names no search
  found, in `not_followed`; `by_depth`), the candidates' URI, the objects not read (a table, an
  include, …) and the gaps (a unit, or an `INCLUDE` of one, SAP did not answer, with SAP's error;
  a part of an outline, an object, a package, a node of a package or an entry of a request that was
  not read; an object whose package could not be looked up, `package_lookup_failed`: whether the
  development holds it is not known; the gaps of the development it was given). Every resource the corpus wrote is
  reached from it: the objects' resources name their units.

## dependency-graph

Answers: which object uses which, among the corpus's objects and towards the objects they name.
Use it for impact and order: what a change of an object may touch, what to read or transport
together.

- **`index`**: the URI of a corpus index.
- **`development`** (optional): a development URI; each node is then marked `in_development` by
  that development rather than by the index (a modification or an enhancement keeps the corpus's
  mark), and the graph keeps it.
- Example: `{ index: '<index_uri>' }`, or `{ index: '<index_uri>', development: '<development_uri>' }`.

The edges come from the code of the units and the outline's declarations: static method calls and
attributes (`ZCL_X=>`), `NEW`, `CAST`, `CREATE OBJECT … TYPE`, `TYPE REF TO`, `CALL FUNCTION` with a
literal name, `SUBMIT`, `PERFORM … IN PROGRAM`, `INCLUDE` (not of the includes SAP writes for a group's function modules), `INHERITING FROM`, `INTERFACES` — each
member of a chain (`CALL FUNCTION: a, b.`) and each expression inside a string template. A reference
to a built-in type (`TYPE REF TO i`) is no edge. A name
reaches only an object of a type its statement allows (`SUBMIT` a program, `INTERFACES` an
interface, `ZCL_X=>` a class or an interface). A local class's name is no class edge, and hides no
program or function of that name. The dynamic part of a call — a name held in a variable,
`(lv_name)` — is no edge; the statement's other names are. An enhancement implementation has an edge
`enhancement` to what it changes, and a BAdI implementation an edge `implementation` to each of
its classes; where it also uses that object by name, the one edge has both kinds and the sites. A
function group's main program (`SAPL…`, `/NS/SAPL…` in a namespace) stands for its group, and a
function module for the group whose outline names it, read whole or not.

It returns `{ graph_uri, overview_uri, nodes, edges, gaps }`: the URIs of the graph and of its
overview, and counts. Read the overview first, `<corpus> / dependency graph overview`: every node with
`slice` — the URI of its slice and its uses and users counted, `null` for a node with neither — and
`incomplete_units`. A slice, `<corpus> / dependency graph of <TYPE> <NAME>`, holds the node, `uses`
(the edges from it), `used_by` (the edges to it) and its `gaps`; each edge has `at`, its place among
the graph's edges. The overview and the slices hold the whole graph, so no reader needs it whole.
A slice the store refuses whole is stored in pieces (see "A record in pieces" under `impact`).

It writes `<corpus> / dependency graph`: JSON `{ corpus, index_uri, nodes, edges,
incomplete_units, gaps }` — a node read whole has its `units` by kind, counted, and a class or an
interface its `definition`: `{ superclass, interfaces, public_methods }`; `incomplete_units` the units the corpus could not read whole, read as far
as they go; `gaps` what it could not read, as its index lists it: an object named there is missing
from the corpus, not outside it. A node is
`{ id, type, name, in_corpus, unread? }` (`unread: true` an object the corpus could not read; `id` `<TYPE> <NAME>`, or the name alone where the code does not
tell a class from an interface); an edge is `{ from, to, kinds, sites }`, each site a unit and its
line. A line the development modified in a standard object is the development's: its site and the edge have
`in_development: true`, while the object's node stays outside.

Where the store refuses the whole graph for its bound of one resource, the run goes on: `graph_uri`
is absent, `not_stored` holds the gap `graph_not_stored` with the store's words, and the overview
says the same.

## call-graph

Answers: which unit calls which — method, event block, FORM, function module. Use it to follow a
flow through the code, or to find what reaches a unit.

- **`index`**: the URI of a corpus index.
- **`development`** (optional): a development URI; each node is then marked `in_development` by
  that development rather than by the index (a modification or an enhancement keeps the corpus's
  mark), and the graph keeps it.
- Example: `{ index: '<index_uri>' }`, or `{ index: '<index_uri>', development: '<development_uri>' }`.

The calls come from the code of the units: `PERFORM` (in the same program, or `IN PROGRAM`),
`CALL FUNCTION` with a literal name, static method calls (`ZCL_X=>M( )`, `CALL METHOD`), and calls of
the class's own methods (`M( )`, `me->M( )`) — in each member of a chain and each expression inside
a string template. A report's `GET <node>` event has an edge to its logical database's
`PUT_<node>` form (kind `logical-database`), the program the corpus read from the report's metadata. A call through an instance reference (`lo_x->M( )`) is listed as unresolved,
since its class is known at run time. The dynamic part of a call — a name held in a variable,
`(lv_name)` — is no edge; the statement's other calls are. A chain member's call is at the member's
own line.

It returns `{ graph_uri, overview_uri, nodes, edges, unresolved, gaps }`: the URIs of the graph and of
its overview, and counts. Where the store refuses the whole graph for its bound of one resource,
`graph_uri` is absent and `not_stored` holds the gap `graph_not_stored`; the overview and the slices
are written as always. Read the overview first: each object of the corpus with its units, its
calls and its callers counted, the number of its parts not read (`gaps`) and the URI of its slice;
`unread`, the objects it calls that the corpus could not read, each with its slice and its gaps; and
`outside_uri`, the objects it calls outside the corpus, each with its slice. A slice is
`<corpus> / call graph of <TYPE> <OBJECT>: its units, its calls and its callers` — JSON
`{ object, units, nodes, calls, called_by, unread?, gaps? }`: `nodes` its units as the graph records
them (`implementation`, `searched_to` and the other members of a node), every object with a unit
having its slice, one whose units call nothing and are called by none too; the edges from its units
and to them (unresolved calls and calls of an unread target marked), `gaps` what was not read of it
and of what it calls. "Who calls X" is one read of X's slice, not of the whole graph. A slice the
store refuses whole is stored in pieces (see "A record in pieces" under `impact`).

It writes `<corpus> / call graph`: JSON `{ corpus, index_uri, nodes, edges, unresolved,
incomplete_units, gaps }`, `gaps` what the corpus could not read, as its index lists it. A node is a unit, `{ id, object_type, object_name, level, part, uri, in_corpus,
complete }`, its `id` the unit's
description up to the colon (`CLAS ZCL_X / method RUN`); a target outside the corpus is a node with
`in_corpus: false` and no URI; one the corpus could not read, an object or a unit its `gaps` name,
has `unread: true` too. An edge is `{ from, to, kind, sites }`, each site a call: `{ line, include, include_line }`, the line
of the unit, the include it is in and the line there; an unresolved call carries the same.
A line the development modified in a standard object is the development's: its site and the edge have
`in_development: true`, while the node of the unit that holds it stays outside.

A static method a class inherits is the one of the nearest superclass in the corpus that has it.
Where the superclasses lead out of the corpus before that, the node has `implementation: null` and
`searched_to`, the class the search ended at: who implements it is not known.

## code-facts

Answers: what a specification is written from — the inputs, the database tables and their fields, the
messages, the authorization checks, the calls outside, the outputs, the events, the conditions and
the screens of the code — as finished tables, each row with its include, its line and the statement.
Use it in place of reading the code for these facts: the code it reads from the corpus's resources.

From SAP it reads the texts and the dictionary, each object once and only what the rows need: the
text elements of the objects with a selection field or a text symbol, in one call each with the
parts the rows need, the message classes their messages name, and the fields of the tables a field
is named of.

- **`index`**: the URI of a corpus index.
- Example: `{ index: '<index_uri>' }`.

A statement in a source code plug-in gives rows like any other, `enhancement` naming the plug-in,
`include` and `line` those of its own source.

Each table is a resource of its own, `<corpus> / facts: <table>`: JSON `{ corpus, index_uri, table,
columns, macros?, rows }`, one row a line. Every row has `object`, `unit`, `include`, `line` and
`code`, the statement as written; a chained statement gives a row per part, on the part's own line.
`<object> / <unit>` is the unit's id `excerpt` takes; `unit` is `null` for a declaration of the
outline no unit holds. A row of a line the development modified in a standard object has
`in_development: true`. The tables and their own columns:

- `inputs` — `PARAMETERS` and `SELECT-OPTIONS`; the parameters of function modules and public methods
  (`of` the method or module, `direction`); the files opened to be read (`OPEN DATASET … FOR INPUT`,
  kind `file`): `kind`, `name`, `type`, `obligatory`, `default`; `text`, the selection text of a field,
  with `text_from: dictionary` where it is the dictionary's; a frame title or a comment of the selection
  screen out of a text symbol is a row of kind `screen text`;
- `data` — each table or view with its `access`: `read` (after `FROM` and every `JOIN`, subqueries
  too), `insert`, `update`, `modify`, `delete`; `cluster` for a data cluster. A statement on an
  internal table is none. `unproven` marks a write whose words serve both (`MODIFY x FROM wa`)
  and whose name the code read does not declare. Each such name is asked of the dictionary once,
  with the fields, and the mark stays: the statement may write an internal table of that name. Its
  gap says what the dictionary has: a table of the database of that name (`TABL/DT`) is evidence,
  not proof, and the fields the code names of it are listed; anything else is no table of the
  database; no answer is told in SAP's words, and no field is listed for it;
- `fields` — a row is a field the code names of those tables, not a statement: `table`, `field`,
  `description`, `data_element`, `type`, `length`, `decimals`, `key` as the dictionary has them, and
  `places`, each with its object, unit, include, line and `clause` (`SELECT`, `ON`, `WHERE`, `SET`,
  `GROUP BY`, `HAVING`, `ORDER BY`, or `by name` for `TABLE-FIELD`). `SELECT *` is a row with
  `all_fields: true`, a list or a condition in a variable one with `dynamic: true`; neither lists the
  fields of the table. A name without its table that two tables of a join have is a row of each, `or`
  naming the other. A component of a variable that has the type of a table is not followed;
- `messages` — `class`, `type`, `number`, `text` as the message class has it; a message with no class takes the one of the program's
  `MESSAGE-ID` (`class_from`); `free_text` for a text in place of a message;
- `authorizations` — `authorization_object` and its `fields`, each `{ id, field }` or
  `{ id, dummy: true }`;
- `external_calls` — RFC with its `destination`, background and new tasks, update task, `SUBMIT`,
  transactions;
- `function_calls` — every `CALL FUNCTION`, from any unit: `name`, `destination` where given, `mode`
  (`in update task`, `starting new task`, `in background`); one with either is in `external_calls` too;
- `enhancement_calls` — where code of others can change what the program does: `GET BADI`, `CALL BADI`,
  `CL_EXITHANDLER=>GET_INSTANCE` and the methods called through its instance, `CALL CUSTOMER-FUNCTION`:
  `badi` where the code proves the name (the declaration of the handle, a literal `EXIT_NAME`), else null
  and a gap; `handle`, `method`, `filters`, `interface` of a classic BAdI, `number` of a customer function;
- `outputs` — lists, ALV, files, forms, mail, IDocs, logs, print, by their statement or by a known
  function module or class of SAP; a list is one row per unit, `lines` naming each `WRITE`;
- `flow` — the events in the order a report runs through them, `calls` what each calls by itself;
- `conditions` — each `IF`, `ELSEIF`, `CASE` and `CHECK`: where a business rule may be;
- `screens` — each `CALL SCREEN`, `SET SCREEN` and `LEAVE TO SCREEN`, and the PBO and PAI modules.

A row whose statement names a text symbol (`TEXT-001`, `'a text'(001)`, one in a string template too) has its text in `text_symbols`; a list row of several lines has them of all its lines, and `text_symbol_lines` the lines that name each.

A name held in a variable is `dynamic: true`, the name null. A fact in a macro's definition is one
row with the `macro`'s name, and `macros` lists the places that call it. Method calls are
`call-graph`'s.

The corpus holds every line of the sources it read, the code outside events, FORMs, modules,
function modules and methods as units of level `declarations`. Where a source was not read, its
selection screen, macros or `REPORT` statement with its `MESSAGE-ID` give no row: the gap
`code_outside_units` names the lines and the includes that are not held. The other gaps: a write that
is `unproven`, a message without a known class, native SQL, a class whose definition is not
held (the parameters of its methods have `visibility: null`, those of a public method `public`), and the corpus's own. Where SAP refuses a read, does not serve it
or has no such text, message or field, the row stays, its text or description null, and the gap
(`texts_unread`, `text_missing`, `fields_unread`, `field_unknown`) has SAP's message and the places
`named_at`; a CDS view's fields are among what is not served.

It returns `{ evidence, overview_uri, facts_uri, gaps_uri?, counts, gaps }`. Read the overview first:
each table with its URI and its rows by kind, and each object with its counts, its database tables by
access and its authorization objects. `facts_uri` is the list of the tables, their columns and all
macros, for a script.

## excerpt

Answers: the evidence — the lines of code that show a point, each with its include and its line
there. Use it to quote code already read: it reads only the corpus's resources, never SAP again.

- **`index`**: the URI of a corpus index.
- **`take`**: a list, each `{ unit | include, from?, to?, pattern? }`:
  - `unit` — a unit's id as the corpus names it (`CLAS ZCL_X / method RUN`); `from` and `to` are
    lines of the unit, counted from 1; to take lines by the numbers its resource shows, give `include`;
  - `include` — an include's name, with its namespace where it has one (`/NS/INC`), a class's local
    include by its kind (`definitions`, `implementations`, `macros`, `testclasses`), or its URI; `from`
    and `to` are lines of the include;
  - `pattern` — a text a line must hold, case ignored (plain text, never a pattern language). With
    `pattern` and neither `unit` nor `include`, every unit of the corpus is searched: the search of
    code already read.
- **`format`** (optional): `json` (the default) or `lines` — plain text, the shortest to read or
  quote: each excerpt a line `# <unit>`, then one line per line taken, `<INCLUDE>:<line> <text>`.
- Example: `{ index: '<index_uri>', take: [{ unit: 'PROG ZMY_REPORT / event START-OF-SELECTION',
  from: 1, to: 20 }, { pattern: 'BAPI_' }] }`, or with `format: 'lines'`.

A unit's lines are mapped to their include and line through the unit's segments, so a line of an
event block read across an `INCLUDE` names the include it is in.

It returns `{ excerpts_uri, excerpts, lines }`: the URI of the excerpts and their counts.

It writes `<corpus> / excerpts`: JSON `{ corpus, index_uri, excerpts }`, each excerpt
`{ take, unit, lines }` and each line `{ unit_line, include, include_line, text }`; with
`format: 'lines'` the plain text instead.

## impact

Answers: who uses an object, each use with its line number and its line of code — and, for a
development, what uses its objects, what uses those, and so on: the reverse dependency graph. Use it
to list every user of a class, a function module, an include, a table, …, and before a change, to
see what it may touch. The script collects all of it itself — SAP's where-used list, the sources of
the users, the lines — and builds the finished table: nothing is to be collected before it or read
from SAP again after it. The judgement of the impact stays with the reader.

- **Targets**, one of two:
  - `index` — a corpus index: the classes, interfaces and programs of its development, and the
    function modules of its development's function groups, are the targets (with what its
    development changes) — a standard object it read only to explain them, called or an outline
    one step outside, is not (its users are not the corpus's), nor is one that only another
    development modified. A group's modules are its outline's, one whose source was not read too;
  - `targets` — a list of `{ type, name }`, `type` one of `CLAS`, `INTF`, `PROG`, `INCL` (an
    include), `FUNC` for a function module (named `GROUP|FM`, or with `group`, or its group found
    by a search), `FUGR`, `TABL/DT` (a table), `TABL/DS` (a structure), `TTYP`, `DTEL`, `DOMA`,
    `DDLS` (a CDS view), `VIEW/DV` (a dictionary view), `PROG/PX` (text elements, with `container`:
    `program` or `function_group`, whose they are; without it that target is a gap), or the ADT code
    of any other type the where-used list takes. A target
    given twice is one; a function module that is not found, or is in another group, is a gap and
    the other targets are searched.
- **The development** (optional): `development`, the URI `development` answered, or else
  `packages`, `transports` and `namespace`, as the corpus takes them; by default the index's (a
  corpus with a development), else the one around the first target. A user inside the development
  is followed to the closure; a
  user outside it is shown with its lines, marked a boundary, and its own users are not
  searched. A use in lines the development modified there has `in_development: true`.
- **`depth`** (optional) stops after that many hops of users.
- Example: `{ targets: [{ type: 'CLAS', name: 'ZCL_MY_CLASS' }] }`, or
  `{ index: '<index_uri>', depth: 1 }`.

Each hop asks where-used for all its targets — a function module in its `GROUP|FM` form,
never by its plain name first — in balanced groups, one call per group, the groups side by side:
as many groups as the run's parallel calls (`--script-parallel-calls`, 16 by default), never more
than targets. One call for many objects is one ADT batch, which SAP answers object after object, so
the groups are what runs in parallel; a group whose call fails is a gap `where_used_failed` for
each of its targets, the other groups' answers kept. A function module goes in a call of its own.
Each target's list is read once. Then the sources the usages are in are read, each once for the
hop whatever number of usages and targets it has, divided evenly over the run's parallel calls; each
sends its sources' reads in one request (a read envelope, in compact a batch). An include of a
function group is read alone, not its whole group. Read by themselves, since no such request takes
them: function modules, and in core type groups. No tool reads the source of a Web Dynpro component, an
enhancement and other types without a source tool: their lines are SAP's, below. Every line
that names the target — the whole word, in either case, outside a comment, a literal too — is a
use, `found_by: 'name'`. So the users are SAP's, the line is found by name: a use through a
variable of the target's type is not listed beside it. For a usage whose source does not name the
target, or could not be read, the lines are asked from SAP by the usages' own identifiers, four to
a call: `found_by: 'sap'`, with the `element` (a method) where SAP names one, whose own lines the
number counts. Where the source was read, the line is found from the element's first line and proved
by SAP's text: `line` is the include's own number. Where it cannot be proved, `line` is `null` and
`line_in_element` is SAP's number. Of the sources only the lines of the uses' statements are stored. The users that can themselves be used — classes, interfaces, programs,
includes, function modules, structures, tables, table types, data elements, CDS views — are the
next hop's targets; each is asked once.

It returns `evidence`, counts (`targets`, `users`, `edges`, `gaps`, `boundary`) and URIs.
`evidence` says in sentences made from the run's counts what was established: what is missing, by
name, first; the list the users come from and whether it holds as many usages as SAP counts; how
many active sources were read of how many; how many lines were found and in which statements; and
where the knowledge ends — a use SAP's list does not hold is not looked for. `cautions` is there only
where one applies, with its number of lines: names that stand in a literal alone, lines of SAP's whose
statement is not known. A standard first target has no development of its own unless `packages`, `namespace` or
`development` give one: its direct users are shown and not followed.

**The uses, as rows.** `uses_uri`, where one target has users, is all its uses,
`<TYPE> <NAME> / uses: …`: JSON `{ target, rows, uses }`, one row per use in the order of SAP's list,
ready for a table — `{ type, name, package, include, line, code }`, a function module with its
`function_group`. `code` is the source's own line at that number, as written. The other lines of
the ABAP statement it stands in are beside it, each `{ line, text }`: `before` and `after`; a row with
neither holds the whole statement in `code`. The bounds are the statement's own, from its periods, its
chain colon and commas, its literals and comments. Of a chain (`INCLUDE: a, b.`) the row has the lines
of the keyword up to the colon and those of the part the use is in; `left_out` names the lines between
that belong to other parts, `{ first_line, last_line }`. `note` says what is not known: a line of SAP's
whose source was not read, a use not in code, a CDS source, native SQL.

`overview_uri`, where several targets have users or the users are in several packages, is small: each
target with its counts and the URI of its uses, whole and by the users' package, each with its size in
characters. Where it is there, `stored_in` and `next` send to it first, then to the package or object
needed; the whole list is the source for a script, or for a table a script makes. `gaps_uri`, where
something is missing, lists what and why. Read the uses or the overview; the graph is for a script.

A record in pieces: a list of uses, the gaps or the overview the store refuses whole for its bound
of one resource is stored in pieces — at its URI, `{ description, parts, not_stored? }`, the URIs
of its pieces in order, each the record's other members with `first`, `last` and its list's items
from `first` to `last`, halved until the store takes each (a list with no item has no piece); an
item the store refuses alone is left out, with the gap `piece_not_stored` naming it in
`not_stored` of the answer and of that list of parts. A slice of `call-graph` and of
`dependency-graph` is stored so too.

It also writes the whole record, `<targets> / reverse dependency graph` (`graph_uri`), `<targets>` the
corpus's name or the first target — where the store refuses it whole for its bound of one resource,
in parts instead (`graph_parts`, in order: the record without its `edges` — where the store refuses
that too, without its `nodes`, `gaps` and `edges`, then `{ first, last, nodes }` and `{ first, last,
gaps }` parts —, then `{ first, last, edges }` parts, halved until the store takes each; an item it
refuses alone is left out, with the gap `piece_not_stored`), with the gap `graph_not_stored` in `not_stored`: JSON `{ targets, development, lines, nodes, edges, gaps, by_depth }` (`lines`: how the lines were
found, in words; `by_depth`: the targets and users of each hop). A node is `{ id, type, name, package, depth,
in_development, boundary }`, a part of a Web Dynpro component named `<COMPONENT>|<NAME>`; an edge is
`{ target, user, package, include, line, line_in_element?, statement, element, found_by }`, one per line a user uses
a target on (a use not in code, in a table or a data element, has none of the last five and is no
gap). A gap is what the graph lacks, by its `code`:
`where_used_unserved` (the corpus's enhancements SAP serves no where-used list for, a class
enhancement: none is asked for; one gap names them),
`target_not_found`, `where_used_failed` (SAP refused the list), `usages_missing` (SAP counts more
usages than its list holds), `user_unresolved` (a usage SAP names no object for),
`package_lookup_failed` (a user's or the first target's package could not be looked up),
`lines_failed` (the line read was refused, for the usages it was refused for) and `line_absent` (a usage without a line, or a statement SAP gave
without one), the last two with the
`user` and the addresses of its `usages`; and the gaps of the corpus index or the development it was
given, as they state them.

## classes

Answers: what a few classes are — each one, structured, in resources of this session, so a class is
analysed from what was stored instead of read again from SAP. Use it to understand or compare
classes by name (a handful that work together, say); for a whole package, a development or
everything one object reaches, use `corpus`.

- **`classes`**: the class names, e.g. `["ZCL_ORDER", "ZCL_STORE"]`.
- **`name`** (optional) names the set in its index's description; by default `CLAS <first class>
  and N more`.
- Example: `{ classes: ['ZCL_MY_ORDER', 'ZCL_MY_STORE', 'ZCL_MY_FACTORY'] }`.

For each class it reads its metadata, its outline (each element with its include and lines, no
declaration text) and its includes — the main source, the local definitions and implementations, the local
macros and the test classes —, once each; then each interface the classes implement, once. It writes:

- `CLAS <class> / overview: …` — plain text, the class at a glance: its description, package,
  dates, statement, superclass, friends; then its interfaces, aliases (with what each names in its
  interface), attributes, constants, types and events, each with its visibility, level, declaration
  and its line in the class's source; its methods, each with its declaration (an interface method's
  from its interface) and the URI of its implementation; its local classes, local interfaces and
  test classes, each with its statement, its components and the URI of its code; and which of the
  other given classes it uses and is used by — the units that name a class, or an interface of the
  class's namespace that only it implements (comments left out) —, and its gaps;
- `CLAS <class> / definition <class>: full code` — the class definition, all its sections; this and
  every code below has each line behind its number in its include (`196: code`), and a line
  `## <INCLUDE>` before the first line of each include, as the corpus's units;
- `CLAS <class> / method <METHOD>: full code` — each method implementation (`<INTF>~<METHOD>` for
  an interface method not aliased);
- `CLAS <class> / local class <NAME>`, `/ local interface <NAME>`, `/ test class <NAME>: full code`
  — each local class with its definition and implementation joined (they may sit in two includes),
  a class of the test classes include being a test class;
- `CLAS <class> / other code of the <include>: full code` — what no local class covers in a local
  include (a deferred definition, local friends, local types), when it holds more than comments;
- `CLAS <class> / object <class>: units` — the units as JSON, each with its include lines;
- `INTF <interface> / definition: full code` — each interface the classes implement;
- `<name> / corpus index` — the classes, each with the URI of its overview and of its units, for
  `excerpt`.

Its declarations are cut by plain code from the statement SAP's outline places each element on: a
chain's member, a structure from its `BEGIN OF` to its `END OF`. A class whose metadata, outline or
main source SAP does not answer is named in `unread` with SAP's words. A local include a class lacks
(SAP's 404, and its outline names nothing there) is no gap; any other that was not read is one, and so
are the lines of a unit the source read does not hold: such a unit holds the lines that came, at their
places, and is described as `incomplete code` (`complete: false`), or is not written where none came. The overview and the index list the
gaps.

It returns `{ resources, next, unread? }`: every resource it wrote with a line saying what it
holds — each class's overview first, then its other resources —, then the interfaces and the index;
`next` reads each overview and runs `excerpt` on the index.

## explain-development

Give one scope. For a report, class or function module, give its `root` to read the
object and what it reaches; `depth` (with `root` only) bounds the hops as `corpus` takes it, and
absent the walk reads the full closure inside the development. For package documentation, give `packages` and optionally
`transports` to include modifications recorded in those requests. The script runs
`development` and passes its inventory to `corpus`. To document one transport, give
`transport` and the script passes it directly to `corpus`.

The script runs `call-graph` and `dependency-graph` on the corpus index. It returns the
URIs and counts from each run, including `development_uri` for a package scope, and
`runs_uri` for the record of inputs and answers: `call_overview_uri` and `dependency_overview_uri`
always, `call_graph_uri` and `dependency_graph_uri` where the store took the graph whole. Read the
corpus overview and the graphs' overviews; the facts are the same either way.
Use the `excerpt` run in `next` to collect evidence lines.

It returns `facts`, what a reader needs first, taken from what the runs stored, with no read of SAP
more:

- for a `root`: `object` (type, name, package, description), `consists_of` (its units by kind, named,
  and its sources with their lines; `modifications`, below), the `superclass` and `interfaces` of a class, `entry_points`,
  `uses` (the objects its code names outside itself, by type, those in the development apart;
  `by_what_it_reaches` counts those of the other objects) and `enhanced_by` (the enhancements that hook
  into it);
- `consists_of.modifications`: each standard object the development modifies, with its `blocks`
  counted, their `requests` and the `uri` that says which units hold them;
- for a `root` that was not read: `object`, `{ asked_for, unread }`, what was asked for and why it
  was not read;
- for `packages` or a `transport`: `of`, `consists_of` (its own enhancements too), `entry_points`,
  `uses_outside` and `enhanced_by`, counted by type and package. A transport has no description there: no run reads it;
- `other_enhancements`, those of the other objects, counted;
- `not_known`: the gaps in words — each of the root, the others by their code with the first of them —,
  the names no search found, and how many calls have a target only a run knows.

What is counted names in `all` the URI that holds each one.

A run that fails does not take the others' results with it: the answer has the URIs of those
that finished, `failed` names each that did not with its arguments and its error, and `next` has
the step that runs it again. Where the first run fails there is nothing to answer, and the script
ends with its error. `gaps` says how many gaps each run states; they are in its resource.

## examine-change

Give `root` and optionally `depth` to run `corpus` on an object, then run `impact` on
its index. Read first what the answer names first — the overview of the uses, or the uses of the one
object —, not the whole graph, and use `excerpt` on the index for evidence.

It returns `facts`, what a reader needs first: `change`, the object to change — with `modifications`, the
blocks the development has in it, their requests and where to read them; `{ asked_for, unread }` where it
was not read —; `direct_users`, those in the development each by name with its package and number of uses,
in `in_modifications` the standard objects that use it in lines the development modified, those outside by type and package,
one alone by its name; `users_further`, counted by hop; `users_of_the_rest_of_the_corpus`, those of the
other objects the corpus holds; `evidence`, what the list rests on; and `not_known`, in words. What is
counted names in `all` the URI that holds each one.

For a list of direct users, give `targets`. The script runs `impact` directly with
`depth: 1`. Each use is a row with its include, line and line of code where its place is
known; one without a place (a use not in code, a line SAP did not give) has the user alone, and the
gaps say which lines are missing.

Every answer has its counts and `runs_uri`, and the reverse graph URI (`graph_uri`) where `impact`
finished — its parts (`graph_parts`) where the store refused it whole; the facts are the same. The root branch also returns the corpus URIs; where `impact` fails, they stand without a
`graph_uri`, with `failed` and `gaps` as `explain-development` has them.

## write-specification

Use it to write a specification of an existing development. Give one scope, as `explain-development`
takes it: `root` for a report, class, function group or function module, `packages` (with
`transports` optionally) for a development, or `transport` for the objects of one request. The script
runs `explain-development`, then `code-facts` on the corpus index it answered, and answers both.

With `root`, `depth` defaults to 0: the object with its includes, not the development around it. Give
`depth: 1` to read what the root calls as well, more for further hops; `depth` applies with `root`
only. `packages` and `transport` read as `explain-development` reads them.

It answers:

- `facts`, the overview `explain-development` answers — what it is, what it consists of, its entry
  points, what it uses, its enhancements and what is not known;
- `tables`, the code facts — `overview_uri` to read first, `facts_uri`, `gaps_uri` where something
  is missing, `rows` by table and `evidence`, how far they go;
- the URIs of the corpus and both graphs, `counts` and `gaps` by stage, and `runs_uri`, the record of
  its two runs.

The answer holds facts only. The purpose, the business rules and the wording of the specification
are yours: conclude them from the tables, and take the lines each claim rests on with `excerpt`.
The script creates nothing in SAP.

A stage that fails does not take the other's results with it: `failed` names it with its error, and
`next` has the step that runs it again. Where `explain-development` reads no corpus index,
`code-facts` is named in `failed` with the state `not run`. Where `explain-development` fails, the
script ends with its error.

## composition: write-specification, explain-development, code-facts

`write-specification` passes its scope to `explain-development` as given, with `root` its `depth`
(0 when not given), then the corpus index
`explain-development` answered (`index_uri`) to `code-facts`.

## composition: explain-development, development, corpus, call-graph, dependency-graph

The package branch passes the development inventory URI to the corpus. All scopes
pass the corpus index URI to both graphs.

## composition: examine-change, corpus, impact

The root branch passes the corpus index to the impact script. The list-only branch
passes the targets directly to the impact script.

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
and `excerpt` on the same index for the evidence — the lines each point of the documentation rests
on, with their includes and lines. The index is all that passes between them; the graphs and the
excerpts read only the corpus's resources, so the three take the corpus index alone and go together in one
`RunScripts` call (`HandlerScriptRuns` on compact). The chain leaves in resources the corpus, the two graphs
and `<corpus> / excerpts`.

## composition: development, corpus, impact

A development analysed whole: run `development` (its root or packages), then `corpus` with the
`development_uri` it answered — its own code, its modifications and enhancements —, and `impact`
with the same `development` and the corpus's `index_uri` for what uses it. The requests its marks
name are checked once, by `development`; the corpus and the impact reuse that.

## composition: corpus, impact, excerpt

The impact of a development: run `corpus` (`transport`, `root` or `objects`) on it, then `impact`
with the `index_uri` it answered — the reverse dependency graph of its objects —, and `excerpt` on
the same index for the lines of the development that the users depend on: both take the corpus
index alone and go together in one `RunScripts` call (`HandlerScriptRuns` on compact). The chain leaves in
resources the corpus, `<corpus> / reverse dependency graph` and `<corpus> / excerpts`; the uses in
the reverse graph name their own includes and lines.

## composition: classes, excerpt

Explaining a few classes: run `classes` with their names, read each class's overview, then the
resource of the one method or test class a point rests on; to find where a name or a text is used
across the classes, run `excerpt` on the index `classes` answered (`take: [{ pattern: … }]`) instead
of reading the code whole. Nothing is read from SAP again.
