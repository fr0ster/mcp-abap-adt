/**
 * The access restrictions (spec §3): the deny list applied at registration,
 * and the call-time checks — the strategy interface and the two shipped
 * strategies.
 */
export type {
  AccessCall,
  AccessRefusalCode,
  AccessVerdict,
  IAccessChecks,
  IPackageReader,
  NamedValue,
} from './accessChecks.js';
export type {
  AccessLists,
  AccessRestrictions,
  NameEntry,
  PackageEntry,
} from './accessLists.js';
export {
  type AllowedEntry,
  type DeniedActions,
  type DeniedEntry,
  parseAllowedEntry,
  parseDeniedEntry,
  parseScriptOnlyEntry,
  type ToolActionPolicy,
} from './deniedActions.js';
export { listedAccessChecks } from './listedAccessChecks.js';
export {
  accessChecksFor,
  packageTreeAccessChecks,
} from './packageTreeAccessChecks.js';
export { accessStartLine } from './startLine.js';
export {
  type Caller,
  SCRIPT_MODEL_CEILING,
  SCRIPT_MODEL_CEILING_HTTP,
  type ToolAccess,
  type ToolAccessOptions,
  type ToolProfile,
  toolAccess,
} from './toolAccess.js';
export { type ProfileGrants, toolProfileOf } from './toolProfile.js';
export { unmatchedEntries, withoutDenied } from './withoutDenied.js';
