/** The handwritten text of a tool hint: what is particular to its group. */
export const transportText = `Changes are recorded in a transport request, inside a task of the user. List the user's transports
before you create one: reuse an open request of the task at hand.

A write names its transport request; objects can be added, removed or moved between tasks later.
Sort and compress a task to merge its duplicate entries.

Read a transport's objects and its action log to see what it holds and what happened to it. A
request's header, its tasks and the objects it holds itself (a released or a gCTS request holds
them on no task) are one read at the default detail; medium and full are the whole document's
parse, many times larger. A task's objects come with the task, read by its number.

Pitfalls: a local object ($TMP) takes no transport.
`;
