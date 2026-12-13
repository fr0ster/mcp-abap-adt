/** The handwritten text of a guide: its order of steps and its pitfalls. */
export const cdsText = `A CDS view is a DDL source. Read it, and its structure for the fields and associations. A metadata
extension adds annotations to a view and is read and written as its own object.

To change: write the DDL source, check, activate. Activate a view before the views, metadata
extensions and behavior definitions built on it.

Data: the table and SQL reads return a view's rows. They are served only where the server is
started with the data tools enabled.

CDS unit tests are test classes over a view: create, run, read the result.

Pitfalls: an activation error names the first broken dependency, not always the view you changed.
`;
