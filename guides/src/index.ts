/**
 * `@mcp-abap-adt/guides` — the guides of the MCP ABAP ADT server (spec §3):
 * read-only resources under `mcp-abap://guide/`, served by
 * `guidesProvider()`, a `ResourceProvider` of `@mcp-abap-adt/lib`. A host
 * registers it with its server (`resourceProviders`); every guide is
 * computed from the server's `ProviderView` when it is read.
 */
export {
  COMPACT_EXAMPLES,
  type Example,
  type ExampleValue,
} from './compactExamples.js';
export {
  COMPACT_OPERATION_TEXTS,
  COMPACT_OPERATIONS,
  COMPACT_PARTICULARS,
  type OperationTool,
  type Particular,
} from './compactOperations.js';
export {
  CORE_CLASS_TEXTS,
  CORE_CLASSES,
  type GuideText,
} from './coreClasses.js';
export { scriptsGuide } from './hint.js';
export { GUIDE_PREFIX, guidesProvider } from './provider.js';
