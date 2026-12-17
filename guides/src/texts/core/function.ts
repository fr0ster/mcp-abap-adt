/** The handwritten text of a tool hint: what is particular to its group. */
export const functionText = `A function module lives in a function group, whose main program holds the group's global data and
includes; the module's source carries its signature, which can also be read alone. To understand a
module, read it whole with the global data it uses. When you know the name of a module or form, read
it by name; when you look for a place in the code, find its lines with a search in the object, then
read around them.

To create: the function group first, then the module. To change: write the module (or a function
include of the group), check, activate. A changed signature needs its callers checked: find them
with where-used.

Unit tests of a function group live in its test include; run them for the group or for one module.

Pitfalls: a function group's name is not its main program's name (SAPL plus the group); the module
name alone does not say its group.
`;
