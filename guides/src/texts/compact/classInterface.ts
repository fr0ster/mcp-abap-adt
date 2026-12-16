/** The handwritten text of a compact tool hint: what is particular to its group. */
export const classInterfaceText = `Object types: \`CLASS\`, \`INTERFACE\`, and a class's parts as types of their own: \`LOCAL_DEFINITIONS\`,
\`LOCAL_TYPES\`, \`LOCAL_MACROS\`, \`LOCAL_TEST_CLASS\`, its unit tests \`UNIT_TEST\` and its text
symbols \`CLASS_TEXT_ELEMENTS\`.

A class keeps its definition, its method implementations and its local parts apart. Know which part
holds what you need before you read; read whole what you must understand, one method where the
question is about one method. When you know a method's name, read it by name; when you look for a
place in the code, find its lines with a search in the object, then read around them. A method is
updated alone by the partial update.

One lock for the class: its local parts and test class are written under the class's lock handle.
Activate the class once, after its last write. An interface whose method signatures changed is
activated together with the classes that implement it.

Tests: a unit test run answers its id at once; read its status until it has ended, then its result.
ATC: read the findings of a run, or the results stored on the system.
`;
