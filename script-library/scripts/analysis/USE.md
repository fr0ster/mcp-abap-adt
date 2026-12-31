Scripts that analyse ABAP code without bringing it into the conversation. Each reads what it needs,
writes what it finds to resources of this session, and answers `{ summary, data }`. `summary`: `unread`
first, where something was not read, `{ what, why }` each; its counts and URIs;
`resources` — each resource it wrote with one line saying what it holds — and `next` — the steps
that read on, each a resource to read (`read`) or a script to run (`run`) with its arguments ready
(`args`), and what it is for. `data`: the result in short; where it is large the run
answers `data_stored`, its resources, in its place. The corpus also writes an overview — each object it read by its role,
with the URI of its own resource —: read the overview, then the one object's resource you need, or
find lines with `excerpt`; never read the code again from SAP. Read a
resource with `ReadResource` (compact: `HandlerResource` `read`) when you need its content, or find
one with `ListResources` (compact: `HandlerResource` `list`) and a `query` (a resource of one object is described `<TYPE> <OBJECT> / <level> <PART>: <what>`, one of
a whole analysed set `<name of the set> / <what>`).

Each script's args are in its block below; `FindScript` (compact: `HandlerScript` `find`) with its name gives each arg in words, how
it works and what its answer holds.

**Running the scripts from a script of your own.** `mcp.call` answers a tool's result, `{ content:
[{ type: 'text', text }], isError? }`: the data is the JSON in `text`. `ReadResource` (compact: `HandlerResource`
`read`) answers the resource with its metadata, `{ uri, description, kind, mime_type, bytes, text }`: a JSON resource's
content is the JSON in that `text` again. A run tool answers the run, `{ handle, state, result,
… }`: a script's answer is its `result`. Three helpers cover it (compact: `HandlerScript` `run` for
`RunScript`, which answers `{ runs: [ … ] }`, one script as a list of one, and `HandlerResource` with
`action: 'read'` for `ReadResource`):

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
// const { summary, data } = await run('<script_uri>', { … });   // a library script's answer
// const overview = await read(summary.overview_uri);   // a resource it names
```

Every script spreads its independent calls over the run's session keys, `0` to
`mcp.parallelCalls` − 1 — the server's bound of calls in flight per run — and takes no argument for
it. An error of a tool ends the run with that error.

## development

Answers: what one development is — its packages, namespace and transport requests, and its
members — written to one resource, `<name> / development`. Use it first when the analysis is of a
development: `corpus` and `where-used` take its URI as `development`.

## corpus

Answers: what code does this package, this set of objects, this development (a transport
request), or everything one report or object reaches hold — unit by unit. Use it before any analysis that reads code, so the code is read from
SAP once and kept in resources.

## dependency-graph

Answers: which object uses which, among the corpus's objects and towards the objects they name.
Use it for impact and order: what a change of an object may touch, what to read or transport
together.

## call-graph

Answers: which unit calls which — method, event block, FORM, function module. Use it to follow a
flow through the code, or to find what reaches a unit.

## code-facts

Answers: what a specification is written from — the inputs, the database tables and their fields, the
messages, the authorization checks, the calls outside, the outputs, the events, the conditions and
the screens of the code — as finished tables, each row with its include, its line and the statement,
an output with the calls that lead to it from the corpus's root and, an ALV, the structure of its
field catalog.
Use it in place of reading the code for these facts: the code it reads from the corpus's resources.

## excerpt

Answers: the evidence — the lines of code that show a point, each with its include and its line
there. Use it to quote code already read: it reads the corpus's resources alone, and SAP stays
unread.

## where-used

Answers: who uses an object, each use with its line number and its line of code — and, for a
development, what uses its objects, what uses those, and so on: the reverse dependency graph. Use it
to list every user of a class, a function module, an include, a table, …, and before a change, to
see what it may touch. The script collects all of it itself — SAP's where-used list, the sources of
the users, the lines — and builds the finished table, the last read of SAP for it.

## classes

Answers: what a few classes are — each one, structured, in resources of this session, so a class is
analysed from what was stored, one read from SAP. Use it to understand or compare classes by name (a
handful that work together, say); for a whole package, a development or everything one object
reaches, use `corpus`.

## development-overview

Give one scope. For a report, class or function module, give its `root` to read the
object and what it reaches; `depth` (with `root` only) bounds the hops as `corpus` takes it, and
absent the walk reads the full closure inside the development. For package documentation, give `packages` and optionally
`transports` to include modifications recorded in those requests. The script runs
`development` and passes its inventory to `corpus`. To document one transport, give
`transport` and the script passes it directly to `corpus`.

## impact-analysis

Answers: what a change of one object can touch — its direct users inside the development and outside,
their users hop by hop, and what the code leaves open (calls whose target only a run knows). Whether
something would break stays open. Give `root` and
optionally `depth`: it runs `corpus` on the object, then `where-used` on its index. The direct users of
given objects alone are `where-used` with `targets` and `depth: 1`. Read first what the answer names first — the overview of the uses, or the uses of the one
object —, then the graph where a script needs it whole, and use `excerpt` on the index for evidence.

## collect-facts

Answers: the facts the code shows — what the object is and uses, and a table each of its inputs,
database tables, messages, authorization checks, calls, outputs, events, conditions and screens, every
row with its include and line. The conclusions are yours. Give one scope, as `development-overview`
takes it: `root` for a report, class, function group or function module, `packages` (with
`transports` optionally) for a development, or `transport` for the objects of one request. The script
runs `development-overview`, then `code-facts` on the corpus index it answered, and answers both. It
also answers one question about an object in one run, as where a report puts something out: with
`root`, give `depth: 1` or more to take in what it calls.

## read-sapscript-form

Answers: a SAPscript form whole — its header and package, settings, pages, windows with type,
default paragraph and placement, paragraphs and character formats, each window's elements with their
lines and INCLUDEs — and the texts it includes, each read, named absent or named as filled at print
time; every line outside its rules is named; in one run, `{ summary, data }`. Where the form is
used is left to the development's analysis.

## composition: collect-facts, development-overview, code-facts

`collect-facts` passes its scope to `development-overview` as given, with `root` its `depth`
(0 when not given), then the corpus index
`development-overview` answered (`index_uri`) to `code-facts`.

## composition: development-overview, development, corpus, call-graph, dependency-graph

The package branch passes the development inventory URI to the corpus. All scopes
pass the corpus index URI to both graphs.

## composition: impact-analysis, corpus, where-used

`impact-analysis` passes its `root` to `corpus`, then the corpus index to `where-used` with its `depth`.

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
`RunScripts` call (`HandlerScript` `run` on compact). The chain leaves in resources the corpus, the two graphs
and `<corpus> / excerpts`.

## composition: development, corpus, where-used

A development analysed whole: run `development` (its root or packages), then `corpus` with the
`development_uri` it answered — its own code, its modifications and enhancements —, and `where-used`
with the same `development` and the corpus's `index_uri` for what uses it. The requests its marks
name are checked once, by `development`; the corpus and `where-used` reuse that.

## composition: corpus, where-used, excerpt

The impact of a development: run `corpus` (`transport`, `root` or `objects`) on it, then `where-used`
with the `index_uri` it answered — the reverse dependency graph of its objects —, and `excerpt` on
the same index for the lines of the development that the users depend on: both take the corpus
index alone and go together in one `RunScripts` call (`HandlerScript` `run` on compact). The chain leaves in
resources the corpus, `<corpus> / reverse dependency graph` and `<corpus> / excerpts`; the uses in
the reverse graph name their own includes and lines.

## composition: classes, excerpt

Explaining a few classes: run `classes` with their names, read each class's overview, then the
resource of the one method or test class a point rests on; to find where a name or a text is used
across the classes, run `excerpt` on the index `classes` answered (`take: [{ pattern: … }]`) instead
of reading the code whole. Nothing is read from SAP again.
