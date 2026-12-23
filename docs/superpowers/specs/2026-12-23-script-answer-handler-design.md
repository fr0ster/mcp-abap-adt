# Script answer handler — design

Status: draft for the owner's approval (2026-12-23).

## Intent

A script's answer reaches the model whole today: whatever the script returns becomes the run's
`result` (`src/lib/scriptRuns/run.ts`, the `done` message, then the run answer). Library scripts
work around it by writing their own resources (`stored()` copied into each script) and answering
URIs, so the model fetches the data back turn by turn; scripts a model writes return raw data of
17–22k characters. Both cost tokens and turns without adding information (bench runs-measure3,
alv-field-catalog: core 4× ARC-1's input tokens).

The owner decided: a script does not decide where its answer goes. One place on the server does,
by the answer's size against a threshold from the configuration: a small answer goes to the model
whole; a large one gives the model its summary and puts its data into session resources named in
the summary. The same for library scripts and for scripts a model writes. The default threshold is
set later, from measuring the reworked scripts' answers on a real system.

## Goals

- One decision point for every script's answer: the run's end, where the server receives the
  `done` message's `result`.
- A script may split its answer into `summary` (what the task needs) and `data` (the bulk); the
  server keeps the summary in the model's context and moves only the data when the answer is large.
- A script that does not split (any model-written script) still cannot flood the context.
- The threshold is the operator's configuration.

- Every library script reworked in one edit per script (part 2), on top of the handler.

## Non-goals

- The background (task) mode of `RunScript`: a separate topic.
- Choosing the default threshold: it comes from measurement.

## Anti-goals

- A script that can bypass the handler.
- Cutting an answer silently: whatever does not go to the model is named in what does.
- An answer that loses what makes it correct (the summary always says what it covers).

## Approaches

1. **Handler on the script's return** (chosen by the owner). The server measures the `result` of
   `done` and decides. No new function in the script's world; model-written scripts need to know
   nothing.
2. An explicit `mcp.answer(...)` the script calls, like `mcp.call`. Needs a new runner message and
   rules for calling it twice or never; a model's script must remember it. Rejected.

## Design

- **Where:** at the run's end, where `done`'s `result` becomes the run answer's `result`, before
  the answer is sent, for `RunScript` and every run of `RunScripts` (and the compact
  `HandlerScriptRun` / `HandlerScriptRuns`), waiting or as a task's result.
- **The split:** a result that is a JSON object with exactly the keys `summary` and `data`
  (`summary` any JSON, `data` any JSON) is split. Any other result is unsplit.
- **Measure:** the size of the result's JSON text in UTF-8 bytes (my call: exact, cheap, the same
  on every client; tokens can only be estimated).
- **Small** (size ≤ threshold): the result goes to the model as today, split or not (a split
  result keeps its two keys).
- **Large, split:** the model gets `summary` and, beside it, the resources the data went to:
  `{ summary, data_stored: { resources: [{ uri, holds }], bytes } }`.
- **Large, unsplit:** the model gets a description of what was moved and where:
  `{ data_stored: { resources: [{ uri, holds }], bytes, shape } }`, `shape` the JSON type and, for an
  object its top-level keys, for an array its length.
- **Storing:** the data is written as session resources of kind `transfer`, through the same store
  as `WriteResource`, so its per-resource bound (`--resource-max-mb`) and scope hold. Data larger
  than one resource is split by its top-level items (array elements, object members) into several
  resources listed in order; an item larger than one resource is refused alone, named with the
  store's words, the rest stored (as the library does today).
- **Configuration:** `--script-answer-max-kb`, `MCP_SCRIPT_ANSWER_MAX_KB`, YAML
  `scripts.answer-max-kb` (my call, following `--resource-max-mb`): a positive whole number of KiB.
  Unset: the default, a named constant whose value is set from the measurement before release;
  until then the change carries no released default.
- **A summary larger than the threshold** goes to the model as it is, with a warning in the answer
  that the summary alone exceeds the threshold (my call: a summary is the script's statement of
  what the task needs; moving it would hide the answer).
- **What the model is told:** the run tools' descriptions and the scripts guide say that a large
  answer arrives as a summary plus resources, and how to ask for them (`ReadResource`).

## Part 2: the scripts, one edit each

Each of the 23 library scripts (core and its compact twin together) is reworked in one edit that
brings it to every rule of `script-library/README.md` "Accepting a script" at once; the owner: the
routes, the answer and the rest are one edit of a script, not separate passes. Script by script,
each its own commit, after part 1. Per script:

- **Keep or remove.** A script whose work is one or two tool calls is removed (from the static
  review: `read-modifications`; `read-transport-keys` and `read-documentation` on their main route),
  with its `USE.md` section, its catalog entries and its tests; the tools, guides and prompts that
  point at it are pointed elsewhere.
- **Routes** in the order ADT → tables by SQL → a function module over RFC → a temporary class
  (only where the configuration enables temporary objects), chosen per case of the request: what
  an earlier route gives is read by it, only the rest goes on. A route that is refused for one case
  leaves the other cases read. `@route` declares them in that order.
- **Correctness first:** the defects the static review found are fixed (its notes, by script);
  what a script could not read it says first, with why and how to get it.
- **The answer:** `return { summary, data }` — the summary what the task needs, the data the bulk;
  the script's own `stored()` and `WriteResource` for its answer go. A script writes a resource
  itself only for what another script reads next (a corpus index), and says so in `@stores`.
- **Core and compact** differ only in the tools they call.
- **A live test** on the on-premise test system through the server, for every route that system
  serves, asserting the answer's facts and recording the answer's size (summary and data) on a
  typical and a large object. These sizes are the measurement the default threshold is set from.

The order of the scripts: `read-field-catalog` first, as the pattern, then the rest one at a time.

## Left to the builder

- Where exactly the decision sits between `run.ts` and `answers.ts`, so a task's stored result and
  a waiting answer go through the same code.
- The words of `holds` and of the warning, by the description rules.
- Tests: unit tests for small/large × split/unsplit, a data split across resources, a refused
  item; a live test running a script that returns a large answer through the server.
