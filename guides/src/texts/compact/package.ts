/** The handwritten text of a compact tool hint: what is particular to its group. */
export const packageText = `Object type: \`PACKAGE\`. A package holds objects and subpackages: read its members with
\`HandlerSearch\` \`package_tree\` (\`flat\` for one list), its metadata with \`HandlerRead\`.

A package is created with a transport request when it is transportable, and deleted last, once it
is empty; check the deletion first.

abapGit: check a repository and read its staging before a pull or a push.

Pitfalls: a pull overwrites the package's objects with the repository's state.
`;
