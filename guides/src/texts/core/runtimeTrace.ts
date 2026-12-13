/** The handwritten text of a tool hint: what is particular to its group. */
export const runtimeTraceText = `Run a class (its console output) or a program. To profile: create the trace parameters, run under
the profiler, list the trace files, then read or analyze the trace (hit list, statements, database
accesses).

When something failed: list the feeds, read the short dump by its id, the system messages, and the
SAP Gateway error log for OData calls.

Pitfalls: a run executes code on the system; a trace can be large, so analyze it before reading it
raw.
`;
