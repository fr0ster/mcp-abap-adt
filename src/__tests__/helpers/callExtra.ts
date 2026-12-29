/**
 * What the MCP SDK hands every tool callback beside its arguments, as far as
 * a test that calls a registered callback directly needs it: the call's
 * JSON-RPC id (which names its wire lines, `wireTrace.ts`) and its signal.
 */
export interface CallExtra {
  readonly requestId: number;
  readonly signal: AbortSignal;
}

/** A call's extra for a test calling a registered callback itself. */
export const CALL_EXTRA: CallExtra = {
  requestId: 1,
  signal: new AbortController().signal,
};
