/** The handwritten text of a compact tool hint: what is particular to its group. */
export const ddicText = `Object types: \`DOMAIN\`, \`DATA_ELEMENT\`, \`STRUCTURE\`, \`TABLE\` and its technical settings
\`TABLE_SETTINGS\`, \`TABLE_TYPE\`, \`TYPE_GROUP\`.

To read the fields of a table or structure, \`HandlerRead\` with part \`fields\` answers all of them in one
call: the fields of every include and append structure resolved. Its source shows an include as one
line and no append structure.

Dictionary objects build on each other: create the ones an object uses before it. Activate related
objects together, in one activation: the group activation finds the order from their dependencies.

Pitfalls: expect a refusal when you change a table, above all one holding data: changing tables is
often not permitted. Deleting a domain or data element still in use fails.
`;
