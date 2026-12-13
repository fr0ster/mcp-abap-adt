/** The handwritten text of a guide: its order of steps and its pitfalls. */
export const ddicText = `Dictionary objects build on each other: domains, then data elements, then structures, tables and
table types. Create and activate them in that order; a table's technical settings are their own
object.

To change: write the object, check, activate; activate the objects that use it after it. Message
classes and their messages are written one message at a time.

Data: the table and SQL reads return rows. They are served only where the server is started with
the data tools enabled.

Pitfalls: a table with data refuses some changes until it is adjusted on the system; deleting a
domain or data element still in use fails.
`;
