/** The handwritten text of a tool hint: what is particular to its group. */
export const ddicText = `Dictionary objects build on each other: domains, data elements, structures, tables and table types.
Create the ones an object uses before it; a table's technical settings are their own object.

To read the fields of a table or structure, \`GetDdicFields\` answers all of them in one call: the fields
of every include, append and nested structure resolved, each with its data element, type, length and short
text. The source (\`GetTable\`, \`GetStructure\`) shows an include as one line and no append structure.

To change: write the object, check, then activate it together with the related objects, in one
activation: the group activation finds the order from their dependencies. Message classes and their
messages are written one message at a time.

Pitfalls: expect a refusal when you change a table, above all one holding data: changing tables is
often not permitted. Deleting a domain or data element still in use fails.
`;
