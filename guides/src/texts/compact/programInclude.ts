/** The handwritten text of a compact tool hint: what is particular to its group. */
export const programIncludeText = `Object types: \`PROGRAM\`, \`INCLUDE\`, and a program's text elements \`PROGRAM_TEXT_ELEMENTS\` (text
symbols, selection texts, headings), kept in the program's original language. \`PROGRAM_VARIANT\` reads a
program's variants (the selection-screen values a run or a job starts with): each header and its
parameter and select-option values; a variant it cannot decode is named first.

A program is often split into includes, and an include can belong to several programs. Know a
program's structure before you read it. The lists and outline show its includes and the names and
lines of its events, forms and dialog modules. Read a single unit by name when that answers the
question. Read the whole program or include when you need all of it. If you do not know which
unit holds the text, search the program and its includes, then read around the matching lines.
Each include is an object of its own.

An include is locked, written and activated as \`INCLUDE\`; activate it together with its program, in one
activation. An include is checked in the context of a main program: the same include can be fine in
one report and show errors in another, so check it in the context of the report that matters.

On a cloud system classic ABAP is not released: programs and includes can be read there, but not
created.

Pitfalls: an include can be included in several reports; a change to it affects all of them.
`;
