/** The handwritten text of a compact tool hint: what is particular to its group. */
export const transportText = `Changes are recorded in a transport request, inside a task of the user. List the user's transports
before you create one: reuse an open request of the task at hand. A write names its transport
request.

Read a transport's objects with the read of object type \`TRANSPORT\`, and its part \`action_log\` to
see what happened to it; its part \`metadata\` answers a request's header, its tasks and the objects
it holds itself (a released or a gCTS request holds them on no task) in one read at the default
detail, while \`medium\` and \`full\` are the whole document's parse, many times larger. A task's
objects come with the task, read by its number. One tool
writes transports, by \`action\`: requests and tasks
created, objects added to a task, removed from it or moved to another, a task sorted and its
duplicate entries merged.

Pitfalls: a local object ($TMP) takes no transport.
`;
