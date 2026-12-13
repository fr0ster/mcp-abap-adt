/** The handwritten text of a compact tool hint: what is particular to its group. */
export const debuggerText = `Order: set the breakpoints, listen, run the code that should stop (from another session), attach to
the debuggee, then read the stack and variables and step. End the debug state at the end.

The debugger belongs to the SAP user: breakpoints and the listener are shared with that user's other
debuggers. AMDP methods (SQLScript) use the same tools with kind \`amdp\`.

Pitfalls: a listen waits until the code stops or the hold ends; run the code without waiting for it
first.
`;
