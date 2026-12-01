/**
 * Configuration helpers for low-level handler integration tests
 * Loads test configuration from test-config.yaml (shared with adt-clients)
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { packageDocuments } from '@mcp-abap-adt/adt-clients';
import type { SapConfig } from '@mcp-abap-adt/connection';
import type { ISapConfigBase } from '@mcp-abap-adt/interfaces-auth-sap';
import * as dotenv from 'dotenv';
import * as yaml from 'js-yaml';
import { resolveEnvFilePath } from '../../../../server-runtime/src/stdio/config/envResolver';
import type { IServerAdtClient } from '../../../lib/adtClientContract';
import { DEFAULT_ADT_HEADERS } from '../../../lib/adtHeaders';
import { withoutTrailingSlashes } from '../../../lib/adtHeaders/systemKey';
import {
  DESTINATION_KEY_ENV,
  DESTINATION_KEYS,
  type DestinationKeyValues,
} from '../../../lib/config/messageServer';
import {
  checkDestinationStatement,
  destinationAddressWords,
  rfcConfigOf,
} from '../../../lib/config/rfcDestination';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { invalidateConnectionCache } from '../../../lib/utils';
import { repositoryRoot } from '../../helpers/repoRoot';
import { setupAuthBrokerForTests } from './authHelpers';
import {
  type ConfiguredSystemKind,
  configuredSystemKindOf,
  NO_KIND_STATED,
  testDestinationName,
} from './configuredSystemKind';
import { createTestLogger } from './loggerHelpers';
import { guardedPackage } from './packageGuard';
import { testConfigPathFromEnv } from './testConfigPath';
import {
  type CaseParams,
  handlerTestCases,
  parseTestConfig,
  type SharedDependencies,
  type SharedDependency,
  sharedDependenciesOf,
  type TestCase,
  type TestConfig,
} from './testConfigSchema';
import { thrownStatus, thrownWords } from './thrownValue';

export type { ConfiguredSystemKind };
export { testConfigPathFromEnv };

const configLogger = createTestLogger('config');

let cachedConfig: TestConfig | null = null;
let envLoaded = false;
let envLoadError: Error | null = null;
let brokerAttempted = false;
let brokerSucceeded = false;

function resolveUseAuthBrokerFlag(): boolean {
  try {
    const cfg = loadTestConfig();
    // A destination (the session environment.env names) uses auth-broker.
    const hasDestination = testDestinationName(cfg) !== undefined;

    // test-config.yaml alone decides. MCP_USE_AUTH_BROKER is not read: the
    // server refuses it since 16.0.0, so the harness neither reads nor sets it.
    return (
      cfg?.auth_broker?.use_auth_broker === true ||
      cfg?.environment?.use_auth_broker === true ||
      !!cfg?.auth_broker || // prefer auth-broker if config section exists
      hasDestination // if destination is specified, always use auth-broker
    );
  } catch {
    return false;
  }
}

/**
 * The base directory of service-keys/ and sessions/ the test destination uses:
 * `auth_broker.paths.service_keys_dir` (as the test auth-broker reads it),
 * else undefined — the platform directory.
 */
export function testAuthBrokerPath(cfg: TestConfig): string | undefined {
  const dir = cfg?.auth_broker?.paths?.service_keys_dir;
  return dir
    ? path.resolve(String(dir).replace(/^~/, require('node:os').homedir()))
    : undefined;
}

function resolveUnsafeFlag(): boolean {
  try {
    const cfg = loadTestConfig();
    return (
      process.env.MCP_UNSAFE === 'true' ||
      cfg?.auth_broker?.unsafe === true ||
      cfg?.auth_broker?.unsafe_session_store === true
    );
  } catch {
    return process.env.MCP_UNSAFE === 'true';
  }
}

/**
 * The destination's environment, as the server would read it. In order:
 * 1. `environment.env` of test-config.yaml — a name is the sessions store's
 *    `<name>.env`, exactly as `--env=<name>` (under
 *    `auth_broker.paths.service_keys_dir` when set, else the platform
 *    directory); a path is that file;
 * 2. the auth-broker destination — the session `environment.env` names
 *    (`testDestinationName`) — when that file is not there yet;
 * 3. `MCP_ENV_PATH`, a file named explicitly.
 *
 * Nothing is looked up in the working directory or the repository root: the
 * server stopped doing that in 16.0.0, and a test that found a stray `.env`
 * there tested a configuration no user can have.
 */
export async function loadTestEnv(): Promise<void> {
  if (envLoaded) {
    return;
  }
  if (envLoadError) {
    throw envLoadError;
  }

  const useUnsafe = resolveUnsafeFlag();
  if (useUnsafe) {
    process.env.MCP_UNSAFE = 'true';
  }

  let envPath: string | null = null;

  // Priority 0: environment.env — a sessions-store name, or a path
  try {
    const cfg = loadTestConfig();
    const envFile = cfg?.environment?.env;
    if (envFile) {
      const resolved = resolveEnvFilePath({
        envDestination: String(envFile),
        authBrokerPath: testAuthBrokerPath(cfg),
      }) as string;
      if (fs.existsSync(resolved)) {
        envPath = resolved;
        configLogger?.debug(
          `[loadTestEnv] Resolved environment.env="${envFile}" → ${envPath}`,
        );
      } else {
        configLogger?.warn(
          `⚠️ environment.env="${envFile}" specified but file not found at: ${resolved}`,
        );
      }
    }
  } catch {
    // no config
  }

  // If environment.env is not set, try auth broker or fallback .env chain
  if (!envPath) {
    const useAuthBroker = resolveUseAuthBrokerFlag();
    let brokerOk = brokerSucceeded;

    if (useAuthBroker) {
      try {
        brokerAttempted = true;
        // Over RFC the destination has no URL: its set-up answers itself.
        brokerOk = await setupAuthBrokerForTests({ force: true });
        brokerSucceeded = brokerOk;
      } catch (error) {
        configLogger?.warn(
          `[loadTestEnv] Auth-broker failed: ${thrownWords(error)}`,
        );
      }

      if (brokerOk) {
        envLoaded = true;
        return;
      }

      if (useAuthBroker) {
        configLogger?.warn(
          `[loadTestEnv] Auth-broker failed but destination is configured. Not loading .env file.`,
        );
        envLoaded = true;
        return;
      }
    }
  }

  // Priority 1: Use MCP_ENV_PATH if explicitly set
  if (!envPath && process.env.MCP_ENV_PATH) {
    const resolvedPath = path.resolve(process.env.MCP_ENV_PATH);
    if (fs.existsSync(resolvedPath)) {
      envPath = resolvedPath;
    }
  }

  // Load .env file if found
  if (envPath) {
    const result = dotenv.config({
      path: envPath,
      quiet: true,
      override: true,
    });
    if (result.error) {
      configLogger?.warn(`⚠️ Failed to load .env file: ${result.error.message}`);
    } else {
      logEnvLoaded(envPath);
      try {
        invalidateConnectionCache();
      } catch {
        // ignore
      }
    }
  } else {
    configLogger?.warn(
      '⚠️ No destination: set environment.env (a sessions-store name, or a path) in test-config.yaml.',
    );
  }

  // Apply explicit overrides from test-config.yaml
  try {
    const cfg = loadTestConfig();
    if (cfg?.environment?.connection_type) {
      process.env.SAP_CONNECTION_TYPE = cfg.environment.connection_type;
    }
    if (cfg?.environment?.system_type) {
      process.env.SAP_SYSTEM_TYPE = cfg.environment.system_type;
    }
    // An RFC destination's address, client and language, as configured.
    for (const [key, name] of [
      ['ashost', 'SAP_ASHOST'],
      ['sysnr', 'SAP_SYSNR'],
      ['client', 'SAP_CLIENT'],
      ['language', 'SAP_LANGUAGE'],
      ['mshost', 'SAP_MSHOST'],
      ['msserv', 'SAP_MSSERV'],
      ['sysid', 'SAP_SYSID'],
      ['group', 'SAP_GROUP'],
      ['saprouter', 'SAP_SAPROUTER'],
    ] as const) {
      const value = cfg?.environment?.[key];
      if (value) process.env[name] = String(value);
    }
  } catch {
    // ignore
  }

  // Final guard: an HTTP destination requires SAP_URL; an RFC one states
  // its address instead, checked by getSapConfigFromEnv.
  const wire = process.env.SAP_CONNECTION_TYPE?.trim().toLowerCase();
  if (wire !== 'rfc' && !process.env.SAP_URL) {
    envLoadError = new Error(
      'SAP_URL is not set. Set environment.env (a sessions-store name, or a path) in test-config.yaml.',
    );
    throw envLoadError;
  }

  envLoaded = true;
}

/**
 * Log environment loaded status
 */
function logEnvLoaded(envPath: string): void {
  // Log refresh token availability for debugging
  const hasRefreshToken = !!process.env.SAP_REFRESH_TOKEN?.trim();
  const hasUaaUrl = !!process.env.SAP_UAA_URL;
  const hasUaaClientId = !!process.env.SAP_UAA_CLIENT_ID;
  const hasUaaClientSecret = !!process.env.SAP_UAA_CLIENT_SECRET;
  configLogger?.debug(`[DEBUG] loadTestEnv - Loaded .env from: ${envPath}`);
  configLogger?.debug(
    `[DEBUG] loadTestEnv - Refresh token config: ${JSON.stringify({
      hasRefreshToken,
      hasUaaUrl,
      hasUaaClientId,
      hasUaaClientSecret,
      canRefresh:
        hasRefreshToken && hasUaaUrl && hasUaaClientId && hasUaaClientSecret,
    })}`,
  );
}

/**
 * Load test configuration from YAML
 * Uses test-config.yaml from mcp-abap-adt/tests, or the file MCP_TEST_CONFIG names
 */
export function loadTestConfig(): TestConfig {
  if (cachedConfig) {
    return cachedConfig;
  }

  // MCP_TEST_CONFIG names another file, so one checkout can carry a config per
  // system. It is a statement, not a hint: a blank value or a file that is not
  // there is refused by testConfigPathFromEnv rather than falling back to the
  // template and quietly disabling every test.
  const chosen = testConfigPathFromEnv();
  if (chosen) {
    cachedConfig = parseTestConfig(
      yaml.load(fs.readFileSync(chosen, 'utf8')),
      chosen,
    );
    return cachedConfig;
  }

  // Load from mcp-abap-adt/tests/test-config.yaml
  const configPath = path.join(
    repositoryRoot(__dirname),
    'tests',
    'test-config.yaml',
  );
  const templatePath = path.join(
    repositoryRoot(__dirname),
    'tests',
    'test-config.yaml.template',
  );

  if (fs.existsSync(configPath)) {
    const configContent = fs.readFileSync(configPath, 'utf8');
    cachedConfig = parseTestConfig(yaml.load(configContent), configPath);
    return cachedConfig;
  }

  if (fs.existsSync(templatePath)) {
    configLogger?.warn(
      '⚠️ tests/test-config.yaml not found. Using template (all integration tests will be disabled).',
    );
    const templateContent = fs.readFileSync(templatePath, 'utf8');
    cachedConfig = parseTestConfig(yaml.load(templateContent), templatePath);
    return cachedConfig;
  }

  configLogger?.error('❌ Test configuration files not found.');
  configLogger?.error(
    'Please create tests/test-config.yaml with test parameters.',
  );
  return parseTestConfig({}, 'no test config');
}

/** The config key of a test case, as a skip names it when the case is absent. */
export function testCaseKey(
  handlerName: string,
  testCaseName?: string,
): string {
  return testCaseName === undefined
    ? `${handlerName}.test_cases`
    : `${handlerName}.test_cases[name=${testCaseName}]`;
}

/**
 * A handler's test case from the test config — the named one, or the first —
 * for its data (`params`). Its `enabled` and `available_in` are not read:
 * where a case runs is decided in code by what the system serves
 * (`servedHere.ts`). `null` when the config holds no such entry; the caller
 * skips naming `testCaseKey(...)`.
 */
export function getTestCase(
  handlerName: string,
  testCaseName?: string,
): TestCase | null {
  const handlerTests = handlerTestCases(loadTestConfig(), handlerName);
  const found =
    testCaseName === undefined
      ? handlerTests[0]
      : handlerTests.find((tc) => tc.name === testCaseName);
  return found ?? null;
}

/**
 * An owner-set switch: a test case that runs only with `enabled: true`.
 * Only the batch cases whose `enabled` has a purpose of its own read it —
 * `refusal_follow_ups` (logons with a wrong password), `debugger` (it would
 * clash with the owner's IDE debugger) and `amdp_http_handle` — and
 * `read_buffer`'s `conditional_reads` (it creates, changes and deletes
 * objects); every other case is read with `getTestCase`.
 * @param handlerName - Handler name (e.g., 'batch')
 * @param testCaseName - Optional: specific test case name
 */
export function getEnabledTestCase(
  handlerName: string,
  testCaseName?: string,
): TestCase | null {
  const config = loadTestConfig();
  const handlerTests = handlerTestCases(config, handlerName);

  if (handlerTests.length === 0) {
    configLogger?.debug(
      `[DEBUG] No test cases found for handler: ${handlerName}`,
    );
    return null;
  }

  let enabledTest: TestCase | undefined;
  if (testCaseName) {
    const testCase = handlerTests.find((tc) => tc.name === testCaseName);
    if (!testCase) {
      configLogger?.debug(
        `[DEBUG] Test case "${testCaseName}" not found for handler: ${handlerName}`,
      );
      return null;
    }
    if (testCase.enabled !== true) {
      configLogger?.info(
        `Test case "${testCaseName}" for handler "${handlerName}" is disabled (enabled: ${testCase.enabled})`,
      );
      return null;
    }
    enabledTest = testCase;
  } else {
    enabledTest = handlerTests.find((tc) => tc.enabled === true);
    if (!enabledTest) {
      const disabledTests = handlerTests.filter((tc) => tc.enabled === false);
      if (disabledTests.length > 0) {
        configLogger?.info(
          `All test cases for handler "${handlerName}" are disabled (${disabledTests.length} test case(s) found, all disabled)`,
        );
      } else {
        configLogger?.debug(
          `[DEBUG] No enabled test cases found for handler: ${handlerName}`,
        );
      }
      return null;
    }
  }

  return enabledTest;
}

/**
 * Get shared object configuration from shared_objects section.
 * Shared objects are prerequisites used by multiple tests (e.g., BDEF for BehaviorImplementation).
 */
export function getSharedObject(key: string): CaseParams | null {
  const config = loadTestConfig();
  return config?.shared_objects?.[key] ?? null;
}

/**
 * Get shared_dependencies configuration section.
 * Shared dependencies are persistent prerequisite objects (tables, views, BDEFs)
 * created once and reused across all tests.
 */
export function getSharedDependenciesConfig(): SharedDependencies | null {
  const config = loadTestConfig();
  return config?.shared_dependencies ?? null;
}

/**
 * Where `name` is a shared dependency — `shared_dependencies.<kind>`, or
 * `package` for the shared package — or undefined. Case-insensitive: ADT
 * names are.
 */
export function sharedDependencyKind(name: string): string | undefined {
  const shared = getSharedDependenciesConfig();
  if (!shared || !name) return undefined;
  const wanted = String(name).toUpperCase();
  if (String(shared.package ?? '').toUpperCase() === wanted) return 'package';
  for (const kind of Object.keys(shared)) {
    if (
      sharedDependenciesOf(shared, kind).some(
        (item) => item.name.toUpperCase() === wanted,
      )
    ) {
      return kind;
    }
  }
  return undefined;
}

/**
 * A test that creates and deletes an object of its own must never be pointed
 * at a shared one: it would delete what other suites depend on. Thrown before
 * any request, naming the config entry to change.
 */
export function assertNotSharedDependency(what: string, name: string): void {
  const kind = sharedDependencyKind(name);
  if (kind) {
    throw new Error(
      `${what} ${name} is a shared dependency (shared_dependencies.${kind}) — this test creates and deletes its own object, so it must have a name of its own in tests/test-config.yaml (see the template)`,
    );
  }
}

/**
 * Resolve a shared dependency by type and name.
 * @param type - 'tables' | 'views' | 'behavior_definitions'
 * @param name - Object name (e.g., "ZMCP_SHR_TABLE01")
 */
export function resolveSharedDependency(
  type: string,
  name: string,
): SharedDependency | null {
  const sharedConfig = getSharedDependenciesConfig();
  if (!sharedConfig) return null;
  return (
    sharedDependenciesOf(sharedConfig, type).find(
      (item) => item.name.toUpperCase() === name.toUpperCase(),
    ) ?? null
  );
}

/**
 * Get test case definition
 */
export function getTestCaseDefinition(
  handlerName: string,
  testCaseName: string,
): TestCase | null {
  const handlerTests = handlerTestCases(loadTestConfig(), handlerName);
  return handlerTests.find((tc) => tc.name === testCaseName) || null;
}

/** The authentications this helper builds a config for. */
const TEST_AUTH_TYPES = ['basic', 'jwt'] as const;

/** `name` in the environment, trimmed; a blank one is absent. */
function envValue(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

/**
 * Build SAP config for tests from environment variables (auth-broker or .env).
 *
 * Nothing is guessed (#320): `SAP_AUTH_TYPE` must be stated and be one this
 * helper builds (`basic`, `jwt`); `basic` needs `SAP_USERNAME` and
 * `SAP_PASSWORD`, `jwt` needs `SAP_JWT_TOKEN`. The wire is read first
 * (`SAP_CONNECTION_TYPE`, `http` or `rfc`), then per wire: HTTP requires
 * `SAP_URL`; RFC states its address (`SAP_ASHOST` + `SAP_SYSNR`, or
 * `SAP_MSHOST` with `SAP_MSSERV` or `SAP_SYSID` and `SAP_GROUP`), its
 * `SAP_CLIENT` and `SAP_LANGUAGE`, and no `SAP_URL` — each refusal of the
 * server's (`checkDestinationStatement`) in its words, keys only. Anything
 * else is refused, naming what is wrong.
 */
export function getSapConfigFromEnv(): SapConfig {
  const stated = envValue('SAP_AUTH_TYPE');
  if (!stated) {
    throw new Error(
      `SAP_AUTH_TYPE is not set. State one of: ${TEST_AUTH_TYPES.join(', ')}.`,
    );
  }
  const authType = TEST_AUTH_TYPES.find((type) => type === stated);
  if (authType === undefined) {
    throw new Error(
      `SAP_AUTH_TYPE "${stated}" is not one this test helper builds: ${TEST_AUTH_TYPES.join(', ')}.`,
    );
  }

  // Stated, and one of the two, in any case as the launcher reads an enum: an
  // absent value or a typo is refused rather than run over HTTP.
  const statedWire = envValue('SAP_CONNECTION_TYPE')?.toLowerCase();
  if (!statedWire) {
    throw new Error('SAP_CONNECTION_TYPE is not set. State one of: http, rfc.');
  }
  if (statedWire !== 'http' && statedWire !== 'rfc') {
    throw new Error(
      `SAP_CONNECTION_TYPE "${envValue('SAP_CONNECTION_TYPE')}" is not one of: http, rfc.`,
    );
  }

  const base: ISapConfigBase = { authType };
  if (authType === 'jwt') {
    const token = envValue('SAP_JWT_TOKEN');
    if (!token) {
      throw new Error('SAP_AUTH_TYPE is jwt, but SAP_JWT_TOKEN is not set.');
    }
    base.jwtToken = token;
    if (process.env.SAP_REFRESH_TOKEN) {
      base.refreshToken = process.env.SAP_REFRESH_TOKEN;
    }
    if (process.env.SAP_UAA_URL) base.uaaUrl = process.env.SAP_UAA_URL;
    if (process.env.SAP_UAA_CLIENT_ID) {
      base.uaaClientId = process.env.SAP_UAA_CLIENT_ID;
    }
    if (process.env.SAP_UAA_CLIENT_SECRET) {
      base.uaaClientSecret = process.env.SAP_UAA_CLIENT_SECRET;
    }
  } else {
    const username = envValue('SAP_USERNAME');
    const password = process.env.SAP_PASSWORD;
    if (!username || !password) {
      throw new Error(
        'SAP_AUTH_TYPE is basic, but SAP_USERNAME or SAP_PASSWORD is not set.',
      );
    }
    base.username = username;
    base.password = password;
  }

  const keys: DestinationKeyValues = {};
  for (const key of DESTINATION_KEYS) {
    const value = envValue(DESTINATION_KEY_ENV[key]);
    if (value !== undefined) keys[key] = value;
  }
  const systemType = envValue('SAP_SYSTEM_TYPE');
  const checked = checkDestinationStatement({
    connectionType: statedWire,
    systemType:
      systemType === 'onprem' ||
      systemType === 'cloud' ||
      systemType === 'legacy'
        ? systemType
        : undefined,
    authType,
    urlKey: 'SAP_URL',
    url: envValue('SAP_URL'),
    keys,
  });
  if ('fault' in checked) {
    throw new Error(destinationAddressWords('test', checked.fault));
  }
  if ('rfc' in checked) return rfcConfigOf(base, checked.rfc);

  let url: string;
  try {
    const normalized = new URL(checked.http.url);
    url = withoutTrailingSlashes(normalized.href);
  } catch {
    throw new Error('SAP_URL is not a URL.');
  }
  return {
    ...base,
    url,
    connectionType: 'http',
    ...(keys.client !== undefined && { client: keys.client }),
  };
}

/**
 * Resolve system context (masterSystem + responsible) from YAML config and env vars.
 * Used by test infrastructure to populate system context before creating AdtClient.
 */
export function resolveTestSystemContext(): {
  masterSystem?: string | undefined;
  responsible?: string | undefined;
} {
  const config = loadTestConfig();
  return {
    masterSystem:
      config.environment?.default_master_system ||
      process.env.SAP_MASTER_SYSTEM,
    responsible:
      config.environment?.default_responsible ||
      process.env.SAP_RESPONSIBLE ||
      process.env.SAP_USERNAME,
  };
}

/**
 * Resolve package name (from test case or default), checked by the package
 * guard (`packageGuard.ts`) before anything is created in it: a package the
 * configured system kind does not allow fails the case, naming the config
 * key and the package.
 */
export function resolvePackageName(testCase?: TestCase | null): string {
  let packageName: string;
  let key: string;

  if (testCase?.params?.package_name) {
    packageName = String(testCase.params.package_name).trim();
    key = `test_cases[name=${testCase.name}].params.package_name`;
  } else {
    const config = loadTestConfig();
    packageName = (config.environment?.default_package || 'ZOK_LOCAL').trim();
    key = 'environment.default_package';
  }

  // Validate for placeholders
  const placeholderPattern = /<[A-Z_]+>/i;
  if (placeholderPattern.test(packageName)) {
    throw new Error(
      `❌ Package name contains placeholder value: "${packageName}"\n` +
        `Please update tests/test-config.yaml and replace with actual package name.`,
    );
  }

  return guardedPackage(configuredSystemKind(), key, packageName);
}

/**
 * Resolve transport request (from test case or default)
 */
export function resolveTransportRequest(
  testCase?: TestCase | null,
): string | undefined {
  let transportRequest: string | undefined;

  // Check if transport_request key explicitly exists in test case params
  // This allows overriding to "no transport" by setting transport_request: "" or null in YAML
  // (e.g., for $TMP package which does not require a transport request)
  const params = testCase?.params;
  if (params != null && 'transport_request' in params) {
    const raw = params.transport_request;
    transportRequest = raw ? String(raw).trim() : undefined;
  } else {
    const config = loadTestConfig();
    const defaultTransport = config.environment?.default_transport;
    transportRequest = defaultTransport
      ? String(defaultTransport).trim()
      : undefined;
  }

  // Validate for placeholders (only if value is provided)
  if (transportRequest) {
    const placeholderPattern = /<[A-Z_]+>/i;
    if (placeholderPattern.test(transportRequest)) {
      throw new Error(
        `❌ Transport request contains placeholder value: "${transportRequest}"\n` +
          `Please update tests/test-config.yaml and replace with actual transport request or leave empty.`,
      );
    }
  }

  return transportRequest || undefined;
}

/**
 * Get cleanup_after setting from configuration
 * Checks test case specific setting first, then falls back to global environment.cleanup_after
 * Priority:
 * 1. Global skip_cleanup flag (environment.skip_cleanup)
 * 2. Test case skip_cleanup flag (testCase.params.skip_cleanup)
 * 3. Test case cleanup_after flag (testCase.params.cleanup_after)
 * 4. Global cleanup_after flag (environment.cleanup_after)
 * 5. Default: true (cleanup enabled by default)
 * @param testCase - Optional test case object (may have params.cleanup_after or params.skip_cleanup)
 * @returns true if cleanup should be performed, false otherwise
 */
export function getCleanupAfter(testCase?: TestCase | null): boolean {
  const config = loadTestConfig();

  // Global skip flag has highest priority
  if (config.environment?.skip_cleanup === true) {
    return false;
  }

  // Test case specific skip flag (overrides global cleanup_after)
  if (testCase?.params?.skip_cleanup === true) {
    return false;
  }

  // Check test case specific setting (overrides global)
  if (testCase?.params?.cleanup_after !== undefined) {
    return testCase.params.cleanup_after === true;
  }

  // Fallback to global environment.cleanup_after
  const globalCleanupAfter = config.environment?.cleanup_after;

  // Default to true if not specified (backward compatibility)
  return globalCleanupAfter !== false;
}

/**
 * Whether to delete what a test created, now that it has run.
 *
 * **A failed test keeps its objects.** Deleting them takes away the one thing
 * that says why it failed — the object's own state, source and activation log
 * — and leaves only the message. So after a failure nothing is deleted unless
 * `test_settings.cleanup_on_failure: true` asks for it. Nothing deletes it
 * before the next run either: that run's name validation reports the name as
 * taken, and the object stays until someone has looked at it. Locks are another matter: a test releases
 * every lock it took whether it passed or failed, and that release never
 * depends on this answer.
 *
 * @param testCase - Test case object, as for {@link getCleanupAfter}
 * @param failed - Whether the test that just ran failed
 */
export function getCleanupAfterRun(
  testCase: TestCase | null | undefined,
  failed: boolean,
): boolean {
  if (failed && loadTestConfig().test_settings?.cleanup_on_failure !== true) {
    return false;
  }
  return getCleanupAfter(testCase);
}

/**
 * The database system the test config states for its system
 * (`environment.database_system`, e.g. "HDB"), upper case, or undefined when
 * it states none: the AMDP gates then read it from SAP's system information.
 */
export function getStatedDatabaseSystem(): string | undefined {
  try {
    const stated = loadTestConfig()?.environment?.database_system;
    return typeof stated === 'string' && stated.trim() !== ''
      ? stated.trim().toUpperCase()
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The system kind this run is configured for (`configuredSystemKindOf` over
 * the test config): stated only — `environment.system_type`, then
 * `SAP_SYSTEM_TYPE` in the environment or the session file — `undefined`
 * when nothing states one. A credential type is not a statement of the kind.
 */
export function configuredSystemKind(): ConfiguredSystemKind | undefined {
  return configuredSystemKindOf(loadTestConfig());
}

/**
 * The configured system kind, or a refusal naming what to set — never a
 * default: a run whose kind nothing states does not run as on-premise.
 */
export function getSystemType(): ConfiguredSystemKind {
  const kind = configuredSystemKind();
  if (kind === undefined) throw new Error(NO_KIND_STATED);
  return kind;
}

/**
 * Check if a test case is available for the current system type.
 * Compares test case `available_in` array against `getSystemType()`.
 *
 * @returns true if test should run, false if it should be skipped
 */
export function isTestAvailableForSystem(availableIn?: string[]): boolean {
  if (!availableIn || availableIn.length === 0) return true;
  // No stated kind: the case skips (its caller names the reason), never
  // runs as on-premise by default.
  const kind = configuredSystemKind();
  return kind !== undefined && availableIn.includes(kind);
}

/** A skip message's words for the configured kind: it, or that none is stated. */
export function statedKindWords(): string {
  return configuredSystemKind() ?? `no stated system kind (${NO_KIND_STATED})`;
}

/**
 * Pre-check test parameters before running test
 * Verifies package existence and logs transport request if specified
 * @param client - AdtClient instance (optional, if not provided, checks are skipped)
 * @param packageName - Package name to verify (optional)
 * @param transportRequest - Transport request (optional, only logged)
 * @param superPackage - Super package (parent package) to verify (optional, for package tests)
 * @param testLabel - Label for test (for error messages)
 * @returns Object with success flag and optional reason for skipping
 */
export async function preCheckTestParameters(
  client: IServerAdtClient | null,
  packageName?: string,
  transportRequest?: string,
  superPackage?: string,
  testLabel: string = 'test',
): Promise<{ success: boolean; reason?: string }> {
  // The check as the server sends it (CheckPackageLow): its status and its
  // headers. 200 when it passed, else the HTTP status SAP answered, if any.
  const checkStatus = async (name: string): Promise<number | undefined> => {
    if (!client) return undefined;
    const checked = await client
      .getPackage(resultsFor(packageDocuments))
      .check({ packageName: name }, 'active', {
        headers: DEFAULT_ADT_HEADERS['package.check'],
      });
    return checked.ok ? 200 : checked.getError().response?.status;
  };

  // Pre-check: Verify super package exists (if specified - for package tests)
  if (superPackage && client) {
    try {
      configLogger?.debug(
        `[PRE_CHECK] Checking super package (parent) existence: ${superPackage}`,
      );
      const superPackageStatus = await checkStatus(superPackage);
      if (
        superPackageStatus !== undefined &&
        superPackageStatus !== null &&
        superPackageStatus !== 200
      ) {
        const reason = `Super package (parent) ${superPackage} check returned status ${superPackageStatus}. Parent package must exist before creating child package.`;
        configLogger?.error(`❌ ${reason}`);
        return { success: false, reason };
      } else {
        configLogger?.debug(
          `[PRE_CHECK] ✓ Super package (parent) ${superPackage} exists and is accessible`,
        );
      }
    } catch (superPackageError) {
      const status = thrownStatus(superPackageError);
      if (status === 404) {
        const reason = `Super package (parent) ${superPackage} does not exist! Please create it before running the ${testLabel}.`;
        configLogger?.error(`❌ ${reason}`);
        return { success: false, reason };
      } else {
        const reason = `Cannot verify super package (parent) ${superPackage} (HTTP ${status}): ${thrownWords(superPackageError)}`;
        configLogger?.warn(`⚠️  ${reason}`);
        configLogger?.warn(
          `⚠️  Continuing ${testLabel}, but it may fail if parent package is not accessible.`,
        );
        // Don't fail test, just warn
      }
    }
  }

  // Pre-check: Verify package exists (if specified)
  // Note: For package creation tests, if superPackage is provided, we skip checking packageName
  // because it's expected that the package doesn't exist yet (we're creating it)
  if (packageName && client && !superPackage) {
    // Only check package if we're not creating a child package (no superPackage)
    try {
      configLogger?.debug(
        `[PRE_CHECK] Checking package existence: ${packageName}`,
      );
      const packageStatus = await checkStatus(packageName);
      if (
        packageStatus !== undefined &&
        packageStatus !== null &&
        packageStatus !== 200
      ) {
        const reason = `Package ${packageName} check returned status ${packageStatus}. Test may fail.`;
        configLogger?.warn(`⚠️  ${reason}`);
        return { success: false, reason };
      } else {
        configLogger?.debug(
          `[PRE_CHECK] ✓ Package ${packageName} exists and is accessible`,
        );
      }
    } catch (packageError) {
      const status = thrownStatus(packageError);
      if (status === 404) {
        // For package creation tests, 404 is expected (package doesn't exist yet)
        configLogger?.debug(
          `[PRE_CHECK] ✓ Package ${packageName} does not exist (expected for creation test)`,
        );
      } else {
        const reason = `Cannot verify package ${packageName} (HTTP ${status}): ${thrownWords(packageError)}`;
        configLogger?.warn(`⚠️  ${reason}`);
        configLogger?.warn(
          `⚠️  Continuing ${testLabel}, but it may fail if package is not accessible.`,
        );
        // Don't fail test, just warn
      }
    }
  } else if (packageName && superPackage) {
    // For package creation tests with superPackage, we skip checking packageName
    configLogger?.debug(
      `[PRE_CHECK] Not checking package ${packageName} (will be created as child of ${superPackage})`,
    );
  }

  // Pre-check: Log transport request if specified
  if (transportRequest?.trim()) {
    configLogger?.debug(
      `[PRE_CHECK] Transport request specified: ${transportRequest}`,
    );
    // Note: Transport request validation would require additional API call
    // For now, we just log that it's specified
    configLogger?.info(
      `ℹ️  Transport request specified: ${transportRequest} (not validated - ensure it exists)`,
    );
  }

  return { success: true };
}
