/**
 * The 2026-07-28 shim: the `Transport` decorator a host puts between an
 * instance and its transport, and the answers it builds. Internal to
 * server-runtime: not exported from the package.
 */
export {
  ModernEraShim,
  type ModernEraShimOptions,
  type ShimTarget,
} from './ModernEraShim.js';
export {
  CACHEABLE_METHODS,
  discoverResult,
  markerOf,
  methodNotFoundError,
  stampedResult,
  TASK_NOT_FOUND,
  TASK_UNREADABLE,
  taskCreatedResult,
  taskGetResult,
  UNSUPPORTED_PROTOCOL_VERSION,
  unsupportedVersionError,
  withoutMarker,
} from './wire.js';
