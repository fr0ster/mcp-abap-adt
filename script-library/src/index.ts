/**
 * `@mcp-abap-adt/script-library` — the script library of the MCP ABAP ADT
 * server (spec §4): ready scripts under `mcp-abap://library/<group>/<name>.js`
 * and one catalog per group (`mcp-abap://library/<group>`), served by
 * `scriptLibraryProvider()`, a `ResourceProvider` of `@mcp-abap-adt/lib`. A
 * host registers it with its server (`resourceProviders`); what it shows is
 * decided from the server's `ProviderView` when it is asked.
 */
export {
  LIBRARY_PREFIX,
  type LibraryScript,
  parseUse,
  type UseText,
} from './catalog.js';
export {
  type LibraryCall,
  type LibraryHeader,
  type LibraryRoute,
  PURPOSE_MOST,
  parseHeader,
  type RouteMeans,
} from './header.js';
export {
  type LibraryOptions,
  scriptLibraryProvider,
} from './provider.js';
export { isLibraryCatalog, shippedLibrary } from './shippedLibrary.js';
