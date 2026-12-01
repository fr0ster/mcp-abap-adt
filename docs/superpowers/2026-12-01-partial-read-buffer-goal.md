# Goal: partial reads do not download a source SAP has not changed

## Goal

A model reads a large object in parts: the outline, then one method, then another. Each part
read today downloads the whole include that holds the part, again and again, though the text has
not changed between the reads. Within one server instance's life — a stdio or SSE instance, an
HTTP long session — a partial read takes an include's text it already read, as long as SAP
confirms, on that read, that the text is still the one it holds. SAP's "not modified" answer
carries no body, so a repeated part read costs one short request instead of the whole source.

## What SAP offers

- An include's source read answers an `ETag`. Asked again with `If-None-Match: <that ETag>`, SAP
  answers `304 Not Modified` with no body for a program, a program include, an interface, a
  function group and a class's local includes (definitions, implementations, macros, test
  classes), on premise and in the cloud.
- A class's own source (`source/main`) answers `200` with the whole body to the same request — in
  the cloud always, on premise for some classes. The class's metadata (`/oo/classes/<name>`)
  answers `304` on both, and its `ETag` ends with the `ETag` of the class's source.
- The outline (`objectstructure`) has no `ETag`, and `HEAD` is refused (`400`).

## Invariants

- **Every answer is SAP's text at the time of the read.** A kept text is used only when SAP
  answered `304` to this read's conditional request with that text's `ETag`. Nothing is used on
  trust, by age, or because this instance wrote nothing since.
- **A `200` replaces what is kept**, with its own `ETag`; a read SAP answers without an `ETag`
  keeps nothing.
- **A class's source is confirmed by its metadata** only once it is proven that the metadata's
  `ETag` changes whenever the source's does (measured by changing a class on both systems); until
  then a class's source is read whole, as today.
- **Only the include sources the analyzer reads are kept.** The outline is read every time, the
  whole reads (`HandlerGet` and the per-type reads) are unchanged, and no answer of any tool
  changes its shape or its words.
- **The kept texts belong to the instance**, never shared with another instance or another SAP
  user, keyed by include and read version. They end with the instance. No timer and no expiry; a
  bound on what one instance keeps drops the oldest first. Keeping texts does not by itself keep
  an instance alive.
- **The conditional read is adt-clients'**, declared in interfaces-adt: a read option carrying the
  `ETag` and an answer that says "not modified". The server sends no request of its own.
- **A transport that cannot ask conditionally reads whole**, as today (RFC until measured).
- For mcp-abap-adt this is a patch: no tool, parameter, description or answer changes.
