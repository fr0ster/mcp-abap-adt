# Goal: change a part of the source without the whole object

## Goal

A model that read a part of an ABAP object's source — a method, a form, an event handler, a
line range — can change it by sending a diff of that part. It does not read the whole object
and does not send the whole object back. The server holds the object's lock, reads the whole
include, checks that it is still the text the model read, applies the diff, writes the whole
include and releases the lock.

The model analyses a method, decides to replace a line, and sends that change; everything else
is the server's.

## Why

`GetSourcePart` and `GetObjectOutline` let a model read a large object in parts, so it can
analyse a class or a report that does not fit its context. Writing is still whole: every
`Update<Type>` takes the complete source. To change one line of a large class the model must
read the whole class and send it back, which is exactly what reading in parts avoids — and on a
large object it does not fit the context at all.

## What changes

- **A new write tool, `UpdateSourcePart`**, in the write sets (never in `-ro`). It takes the
  object, the include the part lives in, that include's `source_hash` (and `etag`, when the model
  has one) as `GetSourcePart` answered them, and one or more diffs. A diff is relative to a part
  — its lines numbered from 1 within the part, the part named by the first and last line
  `GetSourcePart` answered — or relative to the whole include.
- **Compact `HandlerUpdate`** takes the same edits for source objects, as an alternative to the
  whole `source_code`.
- **The answer** says what was written: each edit's new first and last line in the include, and
  the include's new `source_hash` and `etag` as SAP holds them after the write, so the model can
  send its next diff without reading again.

## Holds throughout

- **The server writes the whole include, and only the include the model named.** "Partial"
  exists only in MCP: the ADT libraries (adt-clients, adt-strategies, adt-code-analyzer) take
  and write whole sources and do not change for this. Applying a diff to a part is MCP lib's
  work.
- **Nothing is guessed.** Under the lock the server reads the version a write overwrites (the
  inactive one, which is the active one when there is none). Its hash must equal the
  `source_hash` the model sent, and a sent `etag` must equal SAP's when SAP gives one; otherwise
  the answer is `source_changed` and nothing is written. Equal text means the part's lines are
  where the model read them, so the server does not locate anything again.
- **Every removed and context line of a diff must equal the text at its place**, line ends
  excluded; a part-relative diff must stay within the part's lines. Any refusal writes nothing.
- **The lock is held from the read to the write and released on every path out**, as every
  `Update<Type>` does today (`withLock`).
- **One include per call.** All edits of one call are in one include and are written with one
  `PUT`.
- **The same rights as the whole update.** The tool is in the write sets only, and the
  allowed-packages and allowed-requests checks, the transport request and activation behave as
  in the `Update<Type>` tool of that object.
- **Line ends are kept** as the include has them; added lines take the include's line end.

## Scope

- The includes `GetSourcePart` reads and SAP lets us write: a class's main source and its local
  includes (under the class's lock), an interface, a program, a program include, a function
  group's include, a function module. A function group's main source is not writable.
- Onprem and cloud, as the `Update<Type>` tools are; a stated legacy system is refused, as
  `GetSourcePart` refuses it.

## Out of scope

- Replacing a part by its new code without a diff, and inserting a new element at an anchor the
  analyzer computes. A diff relative to the include can add anything.
- Finding the part again under the lock by its name. With equal text it is where it was; with
  different text the model reads again.
- Writes across several includes in one call.
