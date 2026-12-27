/** The handwritten text of a compact tool hint: what is particular to its group. */
export const searchText = `Find objects by name (wildcards allowed), list where an object is used, or read the ABAP keyword
documentation. Use the lists and outline to see the names and lines of an object's units, then read
the unit you need by name. Search the ABAP source of packages when you do not know which object,
include or unit holds the text. Who uses one object, with the line of each use: \`HandlerSearch\`
\`where_used\` at \`detail: 'full'\` gives each usage an \`object_identifier\`; then \`where_used\`
with \`object_identifiers\` alone answers the users' lines — two calls, no script.

Pitfalls: a source search covers the packages it is given and, unless told not to, their
subpackages; where-used lists static uses, not a name a program holds in a variable.
`;
