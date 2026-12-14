/** The handwritten text of a tool hint: what is particular to its group. */
export const searchText = `Find an object by name (wildcards allowed) or by text in the source of packages. Then read its
information and its structure before you read the source.

Where-used lists the objects that use an object: read it before you change a signature or delete.

Versions: read an object's versions, then one version's source or the diff of two. A data element,
a domain, a package, a view, a message class, text elements and a class enhancement have no
history the version tools read: see the version-history workaround.

Pitfalls: a source search covers the packages it is given and, unless told not to, their
subpackages; where-used lists static uses, not a name a program holds in a variable.
`;
