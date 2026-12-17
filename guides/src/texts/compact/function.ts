/** The handwritten text of a compact tool hint: what is particular to its group. */
export const functionText = `Object types: \`FUNCTION_GROUP\`, \`FUNCTION_MODULE\`, \`FUNCTION_INCLUDE\`, and the group's text
elements \`FUNCTION_GROUP_TEXT_ELEMENTS\`.

A function module lives in a function group, whose main program holds the group's global data and
includes; the module's source carries its signature, which can also be read alone. To understand a
module, read it whole with the global data it uses. When you know the name of a module or form, read
it by name; when you look for a place in the code, find its lines with a search in the object, then
read around them. Create the group before its modules.

Lock and activate a module by \`object_name\` \`GROUP|MODULE\`; the update names it by
\`function_module_name\` and \`function_group_name\`. A changed signature needs its callers checked:
find them with where-used.

Pitfalls: a function group's main program is SAPL plus the group's name; the module name alone does
not say its group.
`;
