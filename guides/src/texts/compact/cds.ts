/** The handwritten text of a compact tool hint: what is particular to its group. */
export const cdsText = `Object types: \`DDL\` (a CDS view's source), \`METADATA_EXTENSION\`, and \`CDS_UNIT_TEST\`, a view's
test class.

Activate a view together with the views, metadata extensions and behavior definitions related to
it, in one activation: the group activation finds the order from their dependencies.

CDS unit tests: \`HandlerWrite\` \`create\` of a \`CDS_UNIT_TEST\` checks the view (\`cds_view_name\`), creates the
test class with its tests (\`test_class_source\`) and activates it, in one call; \`update\` rewrites the tests under
the class's lock. A run answers its id at once; CDS tests have status and result reads of their own.

Pitfalls: an activation error names the first broken dependency, not always the view you changed.
`;
