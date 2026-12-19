/**
 * The YAML config file (`--conf`), read against a binary's own table: the
 * file is loaded and validated by the table, and its template is written from
 * the table — so a binary's file holds only that binary's parameters, and a
 * key of another binary is refused naming the binary that serves it.
 */

import fs from 'node:fs';
import path from 'node:path';
import { load as parseYaml } from 'js-yaml';
import { isJsonObject, type JsonObject, jsonValueOf } from '../json';
import { childAt } from '../thrownValue';
import {
  CONF_ROW,
  ParameterRefusal,
  type ParameterTable,
  parametersTemplate,
  validateYamlParameters,
  type YamlCheck,
} from './authParameters.js';

/**
 * A loaded config file: its top-level mapping, typed at the parse as JSON
 * ({@link jsonValueOf}: a YAML timestamp is its ISO text).
 */
export type YamlConfig = JsonObject;

/**
 * `--conf` / `--config` as given on the command line, or undefined. Plain
 * code over the arguments; by default the program's own (`process.argv`
 * after the executable and the script path, which are never read).
 */
export function parseConfigArg(
  argv: readonly string[] = process.argv.slice(2),
): string | undefined {
  for (const name of [CONF_ROW.cli, ...(CONF_ROW.cliAliases ?? [])]) {
    for (let i = 0; i < argv.length; i++) {
      const arg = argv[i];
      if (arg.startsWith(`${name}=`)) return arg.slice(name.length + 1);
      if (arg === name) {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('-')) {
          throw new ParameterRefusal(`${name} needs a value: ${name}=<path>`);
        }
        return next;
      }
    }
  }
  return undefined;
}

/** Every refusal of a config file against the table; empty when it is valid. */
export function validateYamlConfig(
  table: ParameterTable,
  config: YamlConfig,
  check?: YamlCheck,
): { valid: boolean; errors: string[] } {
  const errors = validateYamlParameters(table, config, check);
  return { valid: errors.length === 0, errors };
}

function resolved(configPath: string): string {
  return path.isAbsolute(configPath)
    ? configPath
    : path.resolve(process.cwd(), configPath);
}

/**
 * The config file, validated by the table; null when it does not exist. A
 * file that cannot be read, one that is not YAML, or one the table refuses
 * stops the start: the words name the file and the kind of failure, the line
 * of a parse failure (never its text), or each refused key — never an error's
 * message.
 */
export function loadYamlConfig(
  table: ParameterTable,
  configPath: string,
  check?: YamlCheck,
): YamlConfig | null {
  const file = resolved(configPath);
  if (!fs.existsSync(file)) return null;

  let text: string;
  try {
    text = fs.readFileSync(file, 'utf-8');
  } catch {
    // A directory, a file without read permission: fixed words, no message.
    throw new ParameterRefusal(`The config file ${configPath} cannot be read`);
  }
  let parsed: unknown;
  try {
    parsed = parseYaml(text);
  } catch (error) {
    // js-yaml's message quotes the file; only the position is passed on.
    const line = childAt(error, 'mark', 'line');
    const column = childAt(error, 'mark', 'column');
    const at =
      typeof line === 'number' && typeof column === 'number'
        ? ` (line ${line + 1}, column ${column + 1})`
        : '';
    throw new ParameterRefusal(
      `The config file ${configPath} is not valid YAML${at}`,
    );
  }
  if (parsed === undefined || parsed === null) return {};
  // The parsed document, checked once as JSON writes it: typed from here on.
  const config = jsonValueOf(parsed);
  if (config === undefined || !isJsonObject(config)) {
    throw new ParameterRefusal(
      `The config file ${configPath} must be a mapping of parameter keys`,
    );
  }
  const { errors } = validateYamlConfig(table, config, check);
  if (errors.length > 0) {
    throw new ParameterRefusal(
      `The config file ${configPath} is refused:\n${errors.map((e) => `  - ${e}`).join('\n')}`,
    );
  }
  return config;
}

/** The template of the table's config file. */
export function generateYamlConfigTemplate(table: ParameterTable): string {
  return parametersTemplate(table);
}

/**
 * Writes the table's template where `--conf` points when nothing is there.
 * @returns true if the template was written (the start then ends), false if a file is there
 */
export function generateConfigTemplateIfNeeded(
  table: ParameterTable,
  configPath: string,
): boolean {
  const file = resolved(configPath);
  if (fs.existsSync(file)) return false;
  try {
    fs.writeFileSync(file, generateYamlConfigTemplate(table), 'utf-8');
  } catch {
    // A missing directory, no write permission: fixed words, no message.
    throw new ParameterRefusal(
      `The config file ${configPath} cannot be written`,
    );
  }
  process.stderr.write(
    `[MCP-CONFIG] Generated YAML config template: ${file}\n`,
  );
  process.stderr.write(
    '[MCP-CONFIG] Please edit the file and fill in your configuration.\n',
  );
  return true;
}

/**
 * What a binary's launcher reads first: the config file named by `--conf`
 * (its template written when it is missing — `template: true`, the start
 * ends), then the table's values.
 */
export type ConfigurationRead =
  | { readonly template: true }
  | {
      readonly template: false;
      readonly configFile: string | undefined;
      readonly yaml: YamlConfig | null;
    };

/** `--conf`: the template written, or the file loaded (null without one). */
export function readConfigFile(
  table: ParameterTable,
  argv: readonly string[],
  check?: YamlCheck,
): ConfigurationRead {
  const configFile = parseConfigArg(argv);
  if (configFile === undefined) {
    return { template: false, configFile, yaml: null };
  }
  if (generateConfigTemplateIfNeeded(table, configFile)) {
    return { template: true };
  }
  return {
    template: false,
    configFile,
    yaml: loadYamlConfig(table, configFile, check),
  };
}
