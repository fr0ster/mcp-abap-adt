/** The handwritten text of a tool hint: what is particular to its group. */
export const packageText = `A package holds objects and subpackages. Read its contents for one level, the package tree for the
whole hierarchy.

To create a package: name a transport request when it is transportable. A package is deleted last,
once it is empty.

abapGit: link a package to a remote repository, check it, read the staging and the modified objects,
then pull or push. Read the error log after a failed pull.

Pitfalls: a pull overwrites the package's objects with the repository's state.
`;
