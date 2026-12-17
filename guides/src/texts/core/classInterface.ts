/** The handwritten text of a tool hint: what is particular to its group. */
export const classInterfaceText = `Read before you change. A class keeps its definition, its method implementations and its local
parts apart: its local definitions, local types, local macros and local test class are read and
written as parts of their own. Know which part holds what you need before you read; read whole what
you must understand, one method where the question is about one method. The method list and
outline name the units and their lines. Read the method you need by name. If you do not know
which unit holds the text, search within the class and read around the matching lines.

To change a class: write the new source (whole, or one part), check it, then activate. A write of a
class takes its lock and releases it itself. Activate the class once, after its last write; an
interface whose method signatures changed is activated together with the classes that implement
it.

Tests: the class's ABAP Unit tests live in its local test class; run them after the activation and
read the result. ATC checks run on the activated version.

Pitfalls: a write replaces the whole source it is given; an inactive version is what you just wrote,
not what runs; read the inactive objects list when an activation fails on a dependency.
`;
