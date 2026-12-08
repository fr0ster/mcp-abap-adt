/**
 * The parameter machinery and the rows every binary shares. Each
 * binary's own table lives in its package: core's destination rows, http's
 * Streamable HTTP rows, sse's SSE rows.
 */

import '../instance.js';

export type { AbapGitRestrictionSignal } from '../abapGit/admission.js';
export {
  type ApprovedEndpoint,
  ApprovedEndpointError,
} from '../abapGit/approvedEndpoints.js';
export {
  abapGitEndpointsFileOf,
  readApprovedEndpointsFile,
} from '../abapGit/endpointSources.js';
export {
  type EarlierLibCopy,
  type LibCopy,
  type LibInstance,
  libInstances,
} from '../instance.js';
export {
  type PackageManifest,
  packageManifestOf,
} from '../packageManifest.js';
export {
  ACCESS_RESTRICTION_ROWS,
  ALLOW_ACTIONS_ROW,
  ALLOWED_PACKAGES_ROW,
  ALLOWED_REQUESTS_ROW,
  ALLOWED_TABLES_ROW,
  DEFAULT_ACTION_ROW,
  DENIED_TABLES_ROW,
  DENY_ACTIONS_ROW,
  readAccessRestrictions,
} from './accessRestrictions.js';
export {
  BATCH_KEEP_RAW_PARTS_CLI,
  BATCH_KEEP_RAW_PARTS_ENV,
  BATCH_KEEP_RAW_PARTS_ROW,
  BATCH_KEEP_RAW_PARTS_YAML,
  BATCH_OPEN_ENVELOPES_CLI,
  BATCH_OPEN_ENVELOPES_ENV,
  BATCH_OPEN_ENVELOPES_ROW,
  BATCH_OPEN_ENVELOPES_YAML,
  BATCH_PARTS_PER_ENVELOPE_CLI,
  BATCH_PARTS_PER_ENVELOPE_ENV,
  BATCH_PARTS_PER_ENVELOPE_ROW,
  BATCH_PARTS_PER_ENVELOPE_YAML,
  CONF_ROW,
  DESTINATION_OPTIONS_REMOVED,
  DESTINATIONS_ELSEWHERE,
  ENABLE_DATA_TOOLS_CLI,
  ENABLE_DATA_TOOLS_ENV,
  ENABLE_DATA_TOOLS_ROW,
  ENABLE_DATA_TOOLS_YAML,
  findSecretYamlKeys,
  generateHelp,
  HTTP_ELSEWHERE,
  HTTP_OPTIONS_REMOVED,
  openEnvelopesOf,
  openEnvelopesRefusal,
  type Parameter,
  type ParameterKind,
  ParameterRefusal,
  type ParameterTable,
  type ParameterValue,
  parameterSource,
  parametersHelp,
  parametersTemplate,
  parseReadBufferMb,
  parseResourceMaxMb,
  READ_BUFFER_CLI,
  READ_BUFFER_ENV,
  READ_BUFFER_MB_CLI,
  READ_BUFFER_MB_ENV,
  READ_BUFFER_MB_ROW,
  READ_BUFFER_MB_YAML,
  READ_BUFFER_ROW,
  READ_BUFFER_YAML,
  REQUESTS_IN_FLIGHT_CLI,
  REQUESTS_IN_FLIGHT_ENV,
  REQUESTS_IN_FLIGHT_ROW,
  REQUESTS_IN_FLIGHT_YAML,
  RESOURCE_MAX_MB_CLI,
  RESOURCE_MAX_MB_ENV,
  RESOURCE_MAX_MB_ROW,
  RESOURCE_MAX_MB_YAML,
  type RemovedParameter,
  readBufferMbRefusal,
  readBufferSettings,
  readParameters,
  refuseRemovedParameters,
  refuseUnreadArguments,
  requestsInFlightRefusal,
  SESSION_KEEP_ALIVE_CLI,
  SESSION_KEEP_ALIVE_ENV,
  SESSION_KEEP_ALIVE_ROW,
  SESSION_KEEP_ALIVE_YAML,
  SHUTDOWN_TIMEOUT_ROW,
  SQL_LINE_BREAK_CLI,
  SQL_LINE_BREAK_ENV,
  SQL_LINE_BREAK_ROW,
  SQL_LINE_BREAK_YAML,
  SQL_LINE_BREAKS,
  SSE_ELSEWHERE,
  SSE_OPTIONS_REMOVED,
  STATE_IDLE_CLI,
  STATE_IDLE_ENV,
  STATE_IDLE_ROW,
  STATE_IDLE_YAML,
  STRUCTURED_CONTENT_ROW,
  TLS_ELSEWHERE,
  TLS_OPTIONS_REMOVED,
  TRANSPORT_GONE,
  tlsConfigOf,
  tlsRows,
  transportRemoved,
  validateYamlParameters,
} from './authParameters.js';
export { readBatchKeepRawParts } from './batchKeepRawParts.js';
export {
  BINARIES,
  type Binary,
  decidingWord,
  expositionGoneWords,
  expositionRemoved,
  LOW_SET_GONE,
  type ServedTransport,
  type ToolSetKind,
} from './binaries.js';
export type { HandlerSet, IServerConfig, TlsConfig } from './IServerConfig.js';
export {
  DESTINATION_KEY_ENV,
  DESTINATION_KEYS,
  type DestinationKey,
  type DestinationKeyValues,
  RFC_ADDRESS_KEYS,
  type RfcAddressKey,
} from './messageServer.js';
export {
  flagValue,
  listValue,
  numberValue,
  textValue,
  wordValue,
} from './parameterValues.js';
export {
  checkDestinationStatement,
  type DestinationAddressCase,
  type DestinationAddressFault,
  type DestinationStatement,
  type DestinationUrlKey,
  destinationAddressHint,
  destinationAddressWords,
  type MessageServerService,
  MSSERV_OR_SYSID,
  rfcConfigOf,
  type StatedRfcAddress,
  type StatedRfcDestination,
  URL_KEYS,
} from './rfcDestination.js';
export {
  answerVersionOrHelp,
  type LauncherEdges,
  processEdges,
  readStartupConfig,
  type StartupEdges,
} from './startup.js';
export { readStateIdleMinutes } from './stateIdleMinutes.js';
export {
  type ConfigurationRead,
  generateConfigTemplateIfNeeded,
  generateYamlConfigTemplate,
  loadYamlConfig,
  parseConfigArg,
  readConfigFile,
  validateYamlConfig,
  type YamlConfig,
} from './yamlConfig.js';
