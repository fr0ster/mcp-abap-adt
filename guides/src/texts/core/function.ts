/** The handwritten text of a tool hint: what is particular to its group. */
export const functionText = `A function module lives in a function group, whose main program holds the group's global data and
includes; the module's source carries its signature, which can also be read alone. To understand a
module, read it whole with the global data it uses. Use the group's lists and outline to identify
its modules and forms and locate their lines. Read the unit you need by name. If you do not know
which unit holds the text, search within the group and read around the matching lines.

To create: the function group first, then the module. To change: write the module (or a function
include of the group), check, activate. A changed signature needs its callers checked: find them
with where-used.

Unit tests of a function group live in its test include; run them for the group or for one module.

Pitfalls: a function group's name is not its main program's name (SAPL plus the group); the module
name alone does not say its group.
`;
