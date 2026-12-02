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

- **Running a script returns a handle at once.** The script runs on; the session that started
  it is not blocked and goes on serving its other calls. Its state and result are read by the
  handle, it is stopped by the handle, and the session's runs can be listed — the same shape as
  the background runs (`background-runs-memory`, `IBackgroundRuns`).
- **The script runs in a process of its own** (QuickJS): it cannot block the server, the session
  that started it, or any other session, whatever it does.
- **The script's only way out is a tool call.** It calls a tool by name with arguments and gets
  the tool's answer; the server executes the call in the starting session, through the same
  access checks, tool set and SAP connection as a call the model makes itself.

## Holds throughout

- **Nothing but tool calls.** The script has no files, network, processes, environment, timers
  of the host or modules; only the language, its own computation and the tool-call function.
- **Only what this user may do.** A tool the session does not offer, or a call the deny lists
  refuse, is refused to the script exactly as to the model. A script never reaches a tool, an
  argument or an object the model could not.
- **Runs in the long session.** A script lives in the session that started it and uses that
  session's SAP connection; every transport has a long session (stdio and SSE: the instance;
  Streamable HTTP: the instance reached by its handle; an embedder: the session it keeps). A
  running script keeps its session alive until it ends. No credential is stored for it.
- **State behind an explicit handle**, cryptographically random, the caller's own: another
  caller's handle reads as an unknown one. A limit per caller keeps forgotten runs from piling
  up, as for background runs.
- **No timeouts and no step limits on the server's clock.** A script ends when it finishes, when
  it is stopped by its handle, when its session or the host ends, or with the process. A script
  that loops forever costs only its own process.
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
- **The tool's description** says it runs a JavaScript program in which every other tool of the
  session is callable by name with arguments as that tool's schema states them.
