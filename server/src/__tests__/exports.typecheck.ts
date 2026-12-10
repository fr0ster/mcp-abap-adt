/**
 * `@mcp-abap-adt/core` keeps every name it exported before its code moved to
 * `@mcp-abap-adt/server-runtime` (19.2.0), checked by the compiler:
 * `npm --prefix server run test:check` compiles this file. The lists are
 * 19.1.0's published `dist`, values and types apart: each value is read as
 * a value, so one that is gone or only a type stops the check; each type
 * as a type. A name removed on purpose is refused
 * (`@ts-expect-error`), so the check stops the moment it is exported again.
 *
 * Nothing runs here: it is not a test file, and the runner never loads it.
 */

import * as auth from '../auth/index';
import * as core from '../index';
import * as launcher from '../launcher';

/** 19.1.0's `@mcp-abap-adt/core`: its values. */
export const coreValues = [
  core.AUTH_DEBUG_ROW,
  core.CORE_PARAMETERS,
  core.CORE_ROWS,
  core.ENV_FILE_CONTEXT_KEYS,
  core.LOGIN_TIMEOUT_ROW,
  core.MAX_LOGIN_TIMEOUT_SECONDS,
  core.MESSAGE_SERVER_ROWS,
  core.StdioServer,
  core.coreParameters,
  core.destinationSource,
  core.getPlatformPaths,
  core.parseLoginTimeout,
  core.readCoreConfig,
  core.resolveEnvFilePath,
  core.statedLoginTimeout,
];

/** 19.1.0's `@mcp-abap-adt/core`: its types. */
export type CoreTypes = [core.CoreConfig, core.StdioServerOptions];

/** 19.1.0's `@mcp-abap-adt/core/launcher`: its values. */
export const launcherValues = [
  launcher.AUTH_DEBUG_WARNING,
  launcher.coreHelp,
  launcher.effectiveConnectionType,
  launcher.effectiveMessageServer,
  launcher.effectiveSystemType,
  launcher.factoryConfigFrom,
  launcher.launch,
  launcher.launcherFailedLine,
  launcher.main,
  launcher.startCloudWithoutSystemInformationWords,
  launcher.startConnectionWords,
  launcher.startLookupFailedWords,
  launcher.startSystemTypeRequiredWords,
  launcher.startSystemUserUnknownWords,
  launcher.stateLoggerForTransport,
];

/** 19.1.0's `@mcp-abap-adt/core/launcher`: its types. */
export type LauncherTypes = [
  launcher.LauncherDeps,
  launcher.LauncherOptions,
  launcher.StdioLauncherEdges,
];

/** 19.1.0's `@mcp-abap-adt/core/auth`: its values. */
export const authValues = [
  auth.AUTH_TYPES,
  auth.AuthBrokerFactory,
  auth.BROWSER_NAMES,
  auth.BrowserChoiceError,
  auth.DestinationRefusal,
  auth.GRANTS,
  auth.HINTS,
  auth.JWT_NONE_HINT,
  auth.RECORD_FORMAT_HINT,
  auth.REFRESH_ONLY_SENTENCE,
  auth.RENEWAL_MODES,
  auth.SHUTDOWN_SENTENCE,
  auth.UnsupportedAuthenticationError,
  auth.browserFor,
  auth.browserOf,
  auth.destinationFailureOf,
  auth.destinationFailureWords,
  auth.destinationSource,
  auth.promptLogger,
  auth.serverLogin,
  auth.serverSentence,
  auth.vetMeans,
];

/** 19.1.0's `@mcp-abap-adt/core/auth`: its types. */
export type AuthTypes = [
  auth.AuthType,
  auth.BrowserChoice,
  auth.BrowserMapping,
  auth.BrowserName,
  auth.DestinationFailureOptions,
  auth.IAuthBrokerFactory,
  auth.IAuthBrokerFactoryConfig,
  auth.IDestinations,
  auth.LoginStrategyOptions,
  auth.RenewalMode,
  auth.ServerLoginContext,
  auth.ServerState,
  auth.SettleReport,
  auth.VettedAuthentication,
];

/**
 * Removed in 24.0.0 on purpose (MIGRATION-24.0): it wrote the env file into
 * `process.env` (D26 B4); `readEnvFileContext` and `withEnvFileContext` read
 * it instead. Absent from all three entries, as a value (`typeof`) and as a
 * type.
 */
// @ts-expect-error
export type CoreValue = typeof core.hydrateSystemContextFromEnvFile;
// @ts-expect-error
export type CoreType = core.hydrateSystemContextFromEnvFile;
// @ts-expect-error
export type LauncherValue = typeof launcher.hydrateSystemContextFromEnvFile;
// @ts-expect-error
export type LauncherType = launcher.hydrateSystemContextFromEnvFile;
// @ts-expect-error
export type AuthModuleValue = typeof auth.hydrateSystemContextFromEnvFile;
// @ts-expect-error
export type AuthModuleType = auth.hydrateSystemContextFromEnvFile;
