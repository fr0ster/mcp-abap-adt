/**
 * @mcp-abap-adt/compact-http — the compact ABAP ADT server over Streamable HTTP, and its
 * command.
 *
 * A few dozen tools instead of hundreds: one per operation, with the object in `object_type`,
 * composed of `@mcp-abap-adt/compact-readonly-entries` and `@mcp-abap-adt/compact-modify`
 * by `compactToolSetOf` of `@mcp-abap-adt/lib/tool-set`, served by
 * the Streamable HTTP launcher of `@mcp-abap-adt/server-runtime` (the one
 * `mcp-abap-adt-http` runs). stdio is `@mcp-abap-adt/compact`.
 */
export {
  COMPACT_HTTP_VERSION,
  compactToolSet,
  compactToolSets,
  main,
} from './launcher';
