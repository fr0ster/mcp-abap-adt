/** The handwritten text of a tool hint: what is particular to its group. */
export const searchText = `Find objects by name (wildcards allowed). Use an object's lists and outline to see the names
and lines of its units, then read the unit you need by name. Search the ABAP source of packages
when you do not know which object, include or unit holds the text.

Where-used lists the objects that use an object: read it before you change a signature or delete.

Versions: read an object's versions, then one version's source or the diff of two. A data element,
a domain, a package, a view, a message class, text elements and a class enhancement have no
history the version tools read: see the version-history workaround.

Pitfalls: a source search covers the packages it is given and, unless told not to, their
subpackages; where-used lists static uses, not a name a program holds in a variable.
`;
