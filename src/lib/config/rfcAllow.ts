/**
 * The operator's RFC allow list in the config file (`rfc.allow`): the
 * function modules a script may call with `mcp.rfcCall` on an RFC
 * destination, exact names. A key of the config file alone, read like the
 * `profiles` mapping: no CLI or environment form.
 *
 * ```yaml
 * rfc:
 *   allow:
 *     - RFC_READ_TEXT
 *     - STFC_CONNECTION
 * ```
 *
 * Not given — no `rfc`, or `allow` with nothing under it — no module is
 * called; `[]` says the same. A `rfc` that is no mapping, a key beside
 * `allow`, an `allow` that is no list, or an entry that is no function module
 * name stops the start, each fault named by its key and index. Plain code,
 * no regular expression.
 */
import { isJsonObject } from '../json.js';
import { isRfcModuleName } from '../scriptRuns/rfcModuleName.js';
import {
  ParameterRefusal,
  type RemovedParameter,
  type YamlMapping,
} from './authParameters.js';
import type { YamlConfig } from './yamlConfig.js';

/** The top-level key of the RFC settings. */
export const RFC_YAML = 'rfc';
/** The key of the allow list under {@link RFC_YAML}. */
export const RFC_ALLOW_KEY = 'allow';

/** YAML `rfc` beside a table's rows: its keys are read by {@link readRfcAllow}. */
export const RFC_MAPPING: YamlMapping = { yaml: RFC_YAML };

/** Where `rfc` is served: a binary whose connection can be an RFC destination. */
export const RFC_ELSEWHERE =
  'function modules are called over RFC only by the stdio binaries (`mcp-abap-adt`, `mcp-abap-adt-compact`) on an RFC destination; the HTTP binaries connect over HTTP from the `x-sap-*` headers, so no script of theirs reaches RFC';

/**
 * YAML `rfc`, in the Streamable HTTP binaries: their connection comes only
 * from the `x-sap-*` headers, which build HTTP settings
 * (`credentialFromHeaders`), so a script run there never has an RFC
 * destination and an allow list would allow nothing.
 */
export const RFC_OPTIONS_REMOVED: RemovedParameter = {
  yaml: [RFC_YAML],
  words: (form) => `${form}: ${RFC_ELSEWHERE}`,
};

/** What `rfc.allow` holds: the modules once each, in order; `undefined` when not given. */
export interface ReadRfcAllow {
  readonly modules: readonly string[] | undefined;
  /** Each fault in words, naming its key: none when the list is good. */
  readonly faults: readonly string[];
}

const FORM = `${RFC_YAML}.${RFC_ALLOW_KEY} (config file)`;

/** The allow list of `yaml`, with every fault of it. */
export function readRfcAllowList(
  yaml: YamlConfig | null | undefined,
): ReadRfcAllow {
  const rfc = yaml?.[RFC_YAML];
  if (rfc === undefined || rfc === null) {
    return { modules: undefined, faults: [] };
  }
  if (!isJsonObject(rfc)) {
    return {
      modules: undefined,
      faults: [
        `Invalid ${RFC_YAML} (config file): a mapping that holds ${RFC_ALLOW_KEY}, a list of function module names`,
      ],
    };
  }
  const faults = Object.keys(rfc)
    .filter((key) => key !== RFC_ALLOW_KEY)
    .map(
      (key) =>
        `Invalid ${RFC_YAML} (config file): "${key}" is no key of it, which holds ${RFC_ALLOW_KEY}`,
    );
  const allow = rfc[RFC_ALLOW_KEY];
  if (allow === undefined || allow === null) {
    return { modules: undefined, faults };
  }
  if (!Array.isArray(allow)) {
    return {
      modules: undefined,
      faults: [...faults, `Invalid ${FORM}: a list of function module names`],
    };
  }
  const modules: string[] = [];
  allow.forEach((entry, index) => {
    if (typeof entry !== 'string' || !isRfcModuleName(entry)) {
      faults.push(
        `Invalid ${RFC_YAML}.${RFC_ALLOW_KEY}[${index}] (config file): a function module name is 1 to 30 characters of A-Z, 0-9, _ and /, no pattern`,
      );
    } else if (!modules.includes(entry)) {
      modules.push(entry);
    }
  });
  return { modules, faults };
}

/**
 * The function modules `yaml` allows (`rfc.allow`), or `undefined` when it
 * gives none; any fault throws a `ParameterRefusal` naming every one.
 */
export function readRfcAllow(
  yaml: YamlConfig | null | undefined,
): readonly string[] | undefined {
  const { modules, faults } = readRfcAllowList(yaml);
  if (faults.length > 0) throw new ParameterRefusal(faults.join('; '));
  return modules;
}
