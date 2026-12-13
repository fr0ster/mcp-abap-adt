/** The handwritten text of a compact tool hint: what is particular to its group. */
export const cdsText = `Object types: \`DDL\` (a CDS view's source), \`METADATA_EXTENSION\`, and \`CDS_UNIT_TEST\`, a view's
test class.

Activate a view together with the views, metadata extensions and behavior definitions related to
it, in one activation: the group activation finds the order from their dependencies.

Data: the data read returns a view's rows, by its name or by an ABAP SQL SELECT. It is served only
where the server is started with the data tools enabled.

CDS unit tests: a run answers its id at once; CDS tests have status and result reads of their own.

Pitfalls: an activation error names the first broken dependency, not always the view you changed.
`;
