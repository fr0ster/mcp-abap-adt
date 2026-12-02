# Goal: a model's script over the tools it is allowed

## Goal

A model writes a script — JavaScript — and hands it to one tool. The server runs it, and the
script can do one thing beyond computing: call the MCP tools that this user is allowed and offered
in this session. Conditions, loops and the processing of answers move out of the model's
conversation into a deterministic program, so a complex analysis (walk a package, read every
class, collect what matches, compare, summarise) is one script instead of dozens of tool calls
the model drives one by one.

## Why

Today every step of such an analysis is a round trip through the model: it calls a tool, reads
the answer, decides, calls the next one. That costs context and time, and the decisions in
between are not reproducible. A script states the steps once and runs them exactly; the model
reads only what the script returns.

## What changes

- **Three tools: start, stop, state and result.** Starting returns a handle at once; the session
  that started the script is not blocked and goes on serving its other calls. The state and the
  result are read by the handle (without one, the caller's runs are listed); the run is stopped
  by the handle. The same shape as the background runs (`IBackgroundRuns`).
- **The script runs in a process of its own** (QuickJS): its computation does not block the
  server's event loop, the session that started it, or any other session, whatever it does.
  What the server does for a run — receiving its messages (tool calls, the log lines that travel
  with them, the result), running its tool calls, keeping its answer — is ordinary server work,
  proportional to what the script sends, as a model's calls are. The host's CPU and memory are
  shared and are not bounded by the server (no time, step or memory limit — the owner's rule);
  every message crosses one at a time per run (a tool call and its answer, then the next), which
  is the run's flow control, and the number of runs kept is bounded by the per-caller limit —
  not their size.
- **The script's only way out is a tool call.** It calls a tool by name with arguments and gets
  the tool's answer; the server executes the call on the run's own connection, with the
  starting session's tool set and authority, through the same admission path as a call the
  model makes itself.

## Holds throughout

- **Nothing but tool calls.** The script has no files, network, processes, environment, timers
  of the host or modules; only the language, its own computation and the tool-call function.
- **Only what this user may do.** A tool the session does not offer, or a call the deny lists
  refuse, is refused to the script exactly as to the model. A script never reaches a tool, an
  argument or an object the model could not.
- **Runs on its own, like a background run.** A script opens its own SAP connection when it
  starts, from the starting session's settings (as a code run does), and owns every connection
  made on its behalf. An HTTP instance's eviction does not end it; the end of the session that
  started it (stdio, SSE, an embedder's transport close) does. No credential is written
  anywhere; the connections are held in memory while the run lives.
- **State behind an explicit handle**, cryptographically random, the caller's own: system,
  client and the SAP user the connection authenticates as — never a stated responsible; an
  embedder's: the injected connection's system and the principal the embedder states for the
  session. Another caller's handle reads as an unknown one. A caller whose authenticated user
  cannot be established cannot start a script. Sessions sharing one technical SAP user share its
  runs — the consumer's matter, documented. The handle names a run; it never authorizes one. A limit per caller
  keeps forgotten runs from piling up, as for background runs.
- **No timeouts, no step limits, no memory limits.** A script ends when it finishes, when it is
  stopped by its handle, or when its session or the host ends; normal and forced shutdown kill
  every script process the server owns. When the server dies unexpectedly, the script's process
  ends itself on Linux and macOS; on Windows this is best effort (a recycled parent process id
  can keep it alive) and documented. A script that loops forever costs its own process's CPU
  until it is stopped.
- **The authority is fixed at start.** The host's side — tool set, deny lists, access lists — is
  fixed when the server starts and holds for the run's life (changing it takes a restart, which
  ends the runs); SAP's side is decided by SAP on every call.
- **The tools behave as they do for the model.** A write the script makes is the same write, with
  the same lock, transport request and refusals; the backend's answer reaches the script as it
  is.

## Scope

- One language: JavaScript as QuickJS runs it.
- Every binary and transport that serves tools, read-only (`-ro`) sets included — there the
  script reaches only the read tools the set offers.

## Out of scope

- Packages, imports or any host API beyond the tool-call function.
- Scripts kept or scheduled on the server: a script is run when it is sent.

## Decided

- **The answer is a standard JSON document the tool forms.** One field holds what the script
  returns (its shape is the script's, the model's); the other fields come from the interpreter —
  the run's state, an error the script threw, what the run did — and are the tool's fixed shape.
- **A script does not start another script**: the script tool is not callable from a script.
- **The tool's description** says it runs a JavaScript program in which the session's tools are
  callable by name with arguments as each tool's schema states them, and names the tools that
  are not (the session-bound ones, the background-run and script tools).
