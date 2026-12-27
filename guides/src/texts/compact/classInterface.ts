/** The handwritten text of a compact tool hint: what is particular to its group. */
export const classInterfaceText = `Object types: \`CLASS\`, \`INTERFACE\` and a class's text symbols \`CLASS_TEXT_ELEMENTS\`. A class's
local parts are \`CLASS\` with \`include\`: \`definitions\`, \`implementations\`, \`macros\` and
\`testclasses\`, its local test classes, which hold its unit tests. A read of \`CLASS\` by lines
takes the include its lines count in as \`include\`.

A class keeps its definition, its method implementations and its local parts apart. Know which part
holds what you need before you read; read whole what you must understand, one method where the
question is about one method. The method list and outline name the units and their lines. Read
the method you need by name. If you do not know which unit holds the text, search within the
class and read around the matching lines. A method is updated alone by an update with \`part\`
\`edits\`: unified diffs of the include you read.

One lock for the class: its local parts and test class are written under the class's lock handle.
Activate the class once, after its last write. An interface whose method signatures changed is
activated together with the classes that implement it.

Tests: a unit test run answers its id at once; read its status until it has ended, then its result.
ATC: read the findings of a run, or the results stored on the system.
`;
