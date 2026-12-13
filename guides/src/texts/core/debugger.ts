/** The handwritten text of a tool hint: what is particular to its group. */
export const debuggerText = `Order: set the breakpoints, start listening, run the code that should stop (from another session),
wait for the debuggee, then read the stack and variables and step. Stop the debugger at the end.

The debugger belongs to the SAP user: breakpoints and the listener are shared with that user's other
debuggers (an IDE, another script). Taking over a listener ends another one's.

AMDP methods (SQLScript) have a debugger of their own, with its own breakpoints and steps.

Pitfalls: a listen waits until the code stops or the hold ends; run the code without waiting for
it first.
`;
