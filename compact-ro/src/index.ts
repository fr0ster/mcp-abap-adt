/**
 * @mcp-abap-adt/compact-ro — the read-only compact ABAP ADT server over stdio,
 * and its command `mcp-abap-adt-compact-ro`: the 16 compact tools that change
 * nothing and the leftover-session list and logoff; the debugger and the
 * runs; no tool that changes a development object, no resume tool. Those are `mcp-abap-adt-compact`'s.
 */
export { COMPACT_RO_VERSION, main, readOnlyToolSet } from './launcher';
