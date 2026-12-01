# Goal: partial reads do not download what SAP has not changed, and the model finds them

## Goal

A model reads a large object in parts: the outline, then one method, then another. Today each
outline view and each part read downloads the whole outline or the whole include again, though
nothing changed between the reads; an outline is often larger than the source itself (a class's
38 KB against its 23 KB source, a function group's 294 KB), and an index read page by page
downloads it for every page. Within one server instance's life — a stdio or SSE instance, an HTTP
long session — a partial read takes an include's text or an object's outline it already read, as
long as SAP confirms, on that read, that it is still what SAP holds. SAP's "not modified" answer
carries no body, so a repeated read costs short requests instead of the whole document.

And a model that asks for an object's structure finds the partial read. Today the word
"structure" leads it to `HandlerGet`'s `object_structure`, which reads the repository tree, not
the code's outline, and which SAP refuses for classes and interfaces (`500`
`ExceptionRepositoryTreeServiceFailure`, "Object type OU is not defined"), while
`HandlerGetPartial` calls the code's structure an outline and never says "structure".

## What SAP offers

- An include's source read answers an `ETag`. Asked again with `If-None-Match: <that ETag>`, SAP
  answers `304 Not Modified` with no body for a program, a program include, an interface, a
  function group and a class's local includes (definitions, implementations, macros, test
  classes), on premise and in the cloud.
- A class's own source (`source/main`) answers `200` with the whole body to the same request — in
  the cloud always, on premise for some classes. The class's metadata (`/oo/classes/<name>`)
  answers `304` on both, and its `ETag` ends with the `ETag` of the class's source.
- The outline (`<object>/objectstructure`, `objectstructure.v2+xml`) has no `ETag`, and `HEAD` is
  refused (`400`).
- What changes with what, measured by changing objects on both systems:
  - **A class**: its metadata's `ETag` changes with every change of any of its includes — its own
    source, local types, local definitions, test classes, macros — and every change of its
    outline came with it. A method body changed in place leaves the outline as it was.
  - **A program**: its metadata does not change when one of its includes does. Its outline
    changes with its own source and with an include that gains a form; each of those changes
    the `ETag` of the include that changed.
  - **A function group**: its metadata changes with none of these. Its outline changes with its
    TOP include and with a new module (the `UXX` include); each changes that include's `ETag`. A
    module's body changed in place changes the module's `ETag` and leaves the outline as it was.

## Invariants

- **Every answer is SAP's at the time of the read.** A kept text or outline is used only when SAP
  answered `304` on this read to every conditional request that stands for it. Nothing is used on
  trust, by age, or because this instance wrote nothing since.
- **A kept include text stands on its own `ETag`; a `200` replaces it**, and a read SAP answers
  without an `ETag` keeps nothing.
- **What stands for what, as measured**: a class's own source and its outline stand on the
  class's metadata `ETag`; a program's, an include's and a function group's outline on the
  `ETag` of its own source and of every include and module the outline names. A type for which
  nothing was measured (an interface's outline among them, until measured) is read whole, as
  today.
- **Only what the partial reads use is kept**: include sources and outlines. The whole reads
  (`HandlerGet` and the per-type reads) are unchanged, and no answer changes its shape or words.
- **What is kept belongs to the instance**, never shared with another instance or another SAP
  user, keyed by object, include and read version. It ends with the instance. No timer and no
  expiry; a bound on what one instance keeps drops the oldest first. Keeping it does not by
  itself keep an instance alive.
- **The buffer can be switched off**: a server option stated like the other server options (the
  command line, the environment, the configuration file, and the embedder's option), on unless
  stated off. Off, every partial read reads whole, as today.
- **The conditional read is adt-clients'**, declared in interfaces-adt: a read option carrying the
  `ETag` and an answer that says "not modified". The server sends no request of its own.
- **A transport that cannot ask conditionally reads whole**, as today (RFC until measured).
- **The descriptions say what each read gives**: the partial read names the code's structure it
  reads (for a class its sections, methods, attributes and types; each type its own elements),
  and `object_structure` names the repository tree it reads. Function only, no negations.
- **A stdio start that fails names its cause.** When SAP accepts the logon but opens no session
  (no session cookie, the connection's `ADT_NOT_CONNECTED`), the start says so in fixed words
  for that code, as a tool call's answer does; today it says only the error's class, `Error`.
- For mcp-abap-adt this is one patch: the buffer, the descriptions and the start's words. No
  tool, parameter or answer changes.
