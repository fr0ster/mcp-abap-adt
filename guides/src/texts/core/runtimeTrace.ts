/** The handwritten text of a tool hint: what is particular to its group. */
export const runtimeTraceText = `Run a class (its console output) or a program. A run with \`profile: true\` schedules its trace
itself; trace parameters of your own are created apart. A trace is read in ranked views (hit list,
statements, database accesses), small next to its raw data, which grows with the run.

When something failed: the feeds list the short dumps, the system messages and the SAP Gateway error
log for OData calls; a short dump is read by its id. \`GetApplicationLog\` reads the application logs (SLG1)
a run wrote: each header and its messages, with their texts in a language asked for; a log it cannot decode
is named first. Where a selection may hold many logs, list the headers first.

Pitfalls: a run executes code on the system.
`;
