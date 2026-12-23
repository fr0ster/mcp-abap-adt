/**
 * The YAML config file (`--conf`), read against a binary's own table: the
 * file is loaded and validated by the table, and its template is written from
 * the table — so a binary's file holds only that binary's parameters, and a
 * key of another binary is refused naming the binary that serves it.
 */

import fs from 'node:fs';
import path from 'node:path';
import { loadAll } from 'js-yaml';
import { isJsonObject, type JsonObject, jsonValueOf } from '../json';
import { yamlPosition } from '../yamlText';
import {
  CONF_ROW,
  ParameterRefusal,
  type ParameterTable,
  validateYamlParameters,
  type YamlCheck,
} from './authParameters.js';
import {
  confFileOf,
  confNameRefusal,
  isConfName,
  parametersTemplate,
} from './initConf.js';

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
  let documents: readonly unknown[];
  try {
    documents = loadAll(text);
  } catch (error) {
    // js-yaml's message quotes the file; only the position is passed on.
    throw new ParameterRefusal(
      `The config file ${configPath} is not valid YAML${yamlPosition(error)}`,
    );
  }
  // A file of comments alone — what --init-conf writes — states nothing.
  if (documents.length === 0) return {};
  if (documents.length > 1) {
    throw new ParameterRefusal(
      `The config file ${configPath} is not valid YAML: it holds more than one document`,
    );
  }
  const parsed = documents[0];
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

/** The template of the table's config file (`parametersTemplate`). */
export function generateYamlConfigTemplate(
  table: ParameterTable,
  configPath?: string,
): string {
  return parametersTemplate(table, configPath);
}

/**
 * The text `--conf <path>` writes where no file is, for that path: a
 * binary's own `--init-conf` text (`initConfText`), which knows its
 * catalogue and the script library. Absent: `parametersTemplate`.
 */
export type ConfTemplate = (configPath: string) => string;

/**
 * Writes the table's template — `template`'s text where given — where
 * `--conf` points when nothing is there.
 * @returns true if the template was written (the start then ends), false if a file is there
 */
export function generateConfigTemplateIfNeeded(
  table: ParameterTable,
  configPath: string,
  template?: ConfTemplate | undefined,
): boolean {
  const file = resolved(configPath);
  if (fs.existsSync(file)) return false;
  const text =
    template === undefined
      ? generateYamlConfigTemplate(table, configPath)
      : template(configPath);
  try {
    fs.writeFileSync(file, text, 'utf-8');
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

/** The prefix of a config named instead of a path: `--conf @<name>`. */
export const CONF_NAME_PREFIX = '@';

/**
 * The file `--conf @<name>` names: `<folder>/conf/<name>.yaml`, which must
 * be there (`--init-conf <name>` writes it). A name that is none, a start
 * with no folder of configs, or no such config stops the start.
 */
function namedConfig(
  given: string,
  folder: (() => string) | undefined,
): string {
  const name = given.slice(CONF_NAME_PREFIX.length);
  if (!isConfName(name)) {
    throw new ParameterRefusal(confNameRefusal('--conf', given));
  }
  if (folder === undefined) {
    throw new ParameterRefusal(
      `--conf ${given}: this start has no folder of configs; give the config file's path`,
    );
  }
  const directory = folder();
  const file = confFileOf(directory, name);
  if (!fs.existsSync(file)) {
    throw new ParameterRefusal(
      `--conf ${given}: there is no config ${name} in ${path.join(directory, 'conf')}: write it with --init-conf ${name}`,
    );
  }
  return file;
}

/**
 * `--conf`: the template written, or the file loaded (null without one).
 * `@<name>` reads the config `name` of `folder` (the folder of the
 * binary's stores); anything else is a path.
 */
export function readConfigFile(
  table: ParameterTable,
  argv: readonly string[],
  check?: YamlCheck,
  folder?: (() => string) | undefined,
  template?: ConfTemplate | undefined,
): ConfigurationRead {
  const given = parseConfigArg(argv);
  if (given === undefined) {
    return { template: false, configFile: given, yaml: null };
  }
  if (given.startsWith(CONF_NAME_PREFIX)) {
    const named = namedConfig(given, folder);
    return {
      template: false,
      configFile: named,
      yaml: loadYamlConfig(table, named, check),
    };
  }
  const configFile = given;
  if (generateConfigTemplateIfNeeded(table, configFile, template)) {
    return { template: true };
  }
  return {
    template: false,
    configFile,
    yaml: loadYamlConfig(table, configFile, check),
  };
}
