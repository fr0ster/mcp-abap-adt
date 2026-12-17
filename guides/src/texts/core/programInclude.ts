/** The handwritten text of a tool hint: what is particular to its group. */
export const programIncludeText = `A program is often split into includes, and an include can belong to several programs. Know a
program's structure before you read it: which includes it has and which of them hold its events and
routines, so that each piece is read once. Read whole what you must understand; read a single unit
where the question is about that unit. When you know the name of a form, module or event, read it by
name; when you look for a place in the code, find its lines with a search over the program and its
includes — each include is an object of its own —, then read around them.

To change: write the program or the include, check, then activate the related objects together, in
one activation. An include is checked and activated in the context of a main program: the same
include can be fine in one report and show errors in another, so check it in the context of the
report that matters. Text elements (text symbols, selection texts, headings) are read and written
on their own, in the program's original language.

On a cloud system classic ABAP is not released: programs and includes can be read there, but not
created.

Pitfalls: an include can be included in several reports; a change to it affects all of them.
`;
