/** The handwritten text of a guide: its order of steps and its pitfalls. */
export const ddicText = `Dictionary objects build on each other: domains, data elements, structures, tables and table types.
Create the ones an object uses before it; a table's technical settings are their own object.

To change: write the object, check, then activate it together with the related objects, in one
activation: the group activation finds the order from their dependencies. Message classes and their
messages are written one message at a time.

Data: the table and SQL reads return rows. They are served only where the server is started with
the data tools enabled.

Pitfalls: expect a refusal when you change a table, above all one holding data: changing tables is
often not permitted. Deleting a domain or data element still in use fails.
`;
