/** The handwritten text of a tool hint: what is particular to its group. */
export const cdsText = `A CDS view is a DDL source. Read it, and its structure for the fields and associations. A metadata
extension adds annotations to a view and is read and written as its own object.

To change: write the DDL source, check, then activate it together with the views, metadata
extensions and behavior definitions related to it, in one activation: the group activation finds
the order from their dependencies.

Data: the table and SQL reads return a view's rows. They are served only where the server is
started with the data tools enabled.

CDS unit tests are test classes over a view: create, run, read the result.

Pitfalls: an activation error names the first broken dependency, not always the view you changed.
`;
