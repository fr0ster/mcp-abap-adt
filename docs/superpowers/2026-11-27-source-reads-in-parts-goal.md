# Goal: read source code whole or in parts

## Goal

A model can read an ABAP object's source either whole or in the parts it needs. The parts are
the object's structure first, then any one piece of it on request. A class or a report too large
for the model's context can still be analysed: the model reads its outline, then the methods,
events or routines it needs, and keeps them in context together with the other entities it works
with. It can also change one part without holding the whole object: it sends the new code of an
element, or a diff relative to the element it read, and the server writes the whole source.

## What MCP reads, in three groups

1. **Information about a set of objects**: search results, dumps, package contents, transport
   tasks and the like. These already answer at `detail` levels (`terse`, `medium`, `full`, `raw`),
   and they stay as they are.
2. **Metadata as an XML document**: domains, data elements, and other objects whose
   characteristics are XML. These can hardly be made smaller, and they stay as they are.
3. **Source code**: classes, interfaces, programs, includes, function modules and the like. These
   are answered whole, as today, **or in parts**:
   - **A class**: its definitions first, meaning attributes, methods with their signatures, and
     types, without the method bodies. Then one method on request.
   - **A report or program**: its global objects by scope first (variables, type definitions,
     local class definitions), plus the list of its events and subroutines. Then one event, local
     class or subroutine on request.
   - **The interface of each piece is in the outline**, so the model sees which methods, events
     and routines exist and how each is called without reading any of them: a method's
     signature, a form's or a module's opening statement (`FORM x USING … CHANGING ….`), a local
     class's definition (its methods' signatures, no bodies). An event has none. A function
     module's interface is its own read; a function group's outline names each module.
   - **A local class's definition is located from what SAP states, not guessed.** A local class
     lives only in a program's global context: a program or its include, a function group's
     include, or a global class's local includes (`CLASS` cannot stand in a procedure). For a
     global class's local includes, SAP's class outline gives every block's position. For a
     program or a function group, SAP's navigation gives the definition's start: first with the
     include's source sent with the request, then without it; the answer used is the one whose
     line is `CLASS <name> DEFINITION`, read from the include SAP names (measured: in a one-include
     program the body leads to the definition, in a program with separate definition and
     implementation includes the request without the body does); the block runs to the first
     `ENDCLASS` after it. Neither answering the definition is refused. A local method's
     interface is its class's definition block. A local class's event is not a part of its own;
     it is declared in that definition block.
   - **An event's start is found by the scanner, never by navigation**, which on events dumps or
     refuses (measured). The code holds an event's handler, not the event: the event belongs to
     the runtime or to the logical database attached to the program, so a program may hold any
     number of handlers of one event. Each handler is a part of its own, addressed by its
     occurrence. SAP's outline names each handler and the include it lives in; the scanner finds
     that handler in that include. A `GET <node>` is a handler only where SAP's outline names that
     handler (`GET <node>` among the program's events); every other `GET` is an ordinary statement
     and ends nothing (measured: the logical-database attribute of a program's metadata is set on
     programs with no logical database, so it decides nothing). None is refused; no other include is searched.
   - **One include holds a part.** The part, the navigation body, the lock and the write are the
     include that holds the code; navigation that answers another include is refused, except
     that a local method is read from the include SAP names for it.
   - **The pieces** are located by SAP where it states them: a class's and an interface's
     outline gives each block's position. A program's, an include's and a function group's
     outline names each element, SAP's navigation gives its start (an event's start excepted, found
     by the scanner), and our own scanner, plain string code with no regular expression, finds
     its end. No abaplint, and no method include
     (`CMxxx`).

## Invariants

- The whole read stays, unchanged. Reads in parts are added beside it and do not replace it.
- A part is exactly the source SAP holds for it, character for character; nothing is rewritten.
- An outline names every piece it lists in the way the part read takes it, so the model can ask
  for any of them.
- The model can tell an object's size before reading it whole, so it can decide between the whole
  read and the outline: the existing source reads answer it as a part of their own, from the same
  one read.
- A part read can take the outline's own link for an element, so the outline need not be read
  again.
- A part of a declaration leaves out the documentation comment lines above it, as SAP's own
  blocks do.
- A partial update is resolved at the MCP level only: the server merges it into the whole
  source, and adt-clients' CRUD writes that whole source (lock, update, unlock). adt-clients gets
  no partial-update member.
- Replacing an element by its name and kind is the main path; a diff relative to the element is
  the fallback. A diff applies only where its context matches the current source exactly,
  otherwise it is refused, naming the hunk; nothing fuzzy and nothing partial. An element name
  that is not found is refused, never guessed.
- The source the model edited must be the source now in SAP: the hash of the source it read is
  checked under the lock, before the write. SAP's own entity tag is checked beside it where SAP
  serves one; the hash is the primary check.
- One write per call. Activation stays a separate call.
- No limit of the server's own: what a read answers is what the model asked for (the owner's rule
  on limits).
- The architecture document describes this before any code is written.

## Why

Measured on the on-premise test system (2026-11-27), whole reads are fast. The largest class there
answers 2.3 million characters in 1.4 s, and the largest program 5.4 million in 0.7 s. At roughly
3 to 4 characters a token (an estimate), that is 0.6 to 1.8 million tokens, which is beyond a
model's context. A consumer timed out on one whole-class read. The bound is the model's context,
not the server's time.

## Out of scope

- Groups 1 and 2: their answers stay as they are.
- CDS (DDL, DCL, DDLX), behavior definitions and the other non-ABAP sources: read whole only.
- abaplint comes with the full analysis and the partial update of the next minor; until then the
  analyzer's own scanner finds block ends, `BEGIN OF … END OF` declaration blocks included.
- In 24.3.0 the reads only: the outline with its interfaces and the part reads. The partial update
  (replacing an element or a diff, merged and written under the lock) is the next minor's.
- A partial update inside adt-clients: it always takes the whole source.
- SAP_BASIS 7.40: the reads in parts, the size and the partial update stay off there until they
  are measured on 7.40.
