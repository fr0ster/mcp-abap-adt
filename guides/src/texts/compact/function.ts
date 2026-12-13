/** The handwritten text of a compact tool hint: what is particular to its group. */
export const functionText = `Object types: \`FUNCTION_GROUP\`, \`FUNCTION_MODULE\`, \`FUNCTION_INCLUDE\`, and the group's text
elements \`FUNCTION_GROUP_TEXT_ELEMENTS\`.

A function module lives in a function group: read the group first, then the module you need; the
module's source carries its signature. Create the group before its modules.

Lock and activate a module by \`object_name\` \`GROUP|MODULE\`; the update names it by
\`function_module_name\` and \`function_group_name\`. A changed signature needs its callers checked:
find them with where-used.

Pitfalls: a function group's main program is SAPL plus the group's name; the module name alone does
not say its group.
`;
