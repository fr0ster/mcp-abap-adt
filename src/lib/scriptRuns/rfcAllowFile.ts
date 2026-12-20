/**
 * The operator's RFC allow list as a file (`--rfc-allow-file`,
 * `MCP_RFC_ALLOW_FILE`, YAML `script-runs.rfc-allow-file`): a YAML mapping
 * with one key, `modules`, a list of exact function module names.
 *
 * ```yaml
 * modules:
 *   - RFC_READ_TEXT
 *   - STFC_CONNECTION
 * ```
 *
 * Read once, at the start; what it holds becomes `ScriptRunOwner`'s
 * `rfcModules`. A file that cannot be read, that is not such a mapping, or
 * that names a pattern or anything else that is no function module name
 * stops the start, in fixed words naming the parameter and, for a name, its
 * index. An empty list is allowed: then nothing is called.
 */
import { readFileSync } from 'node:fs';
import { readYamlMapping } from '../yamlText.js';

/**
 * Whether `name` is a function module name as the allow list states one:
 * 1 to 30 characters of `A`–`Z`, `0`–`9`, `_` and `/`. Plain code, no
 * pattern; a wildcard is no name.
 */
export function isRfcModuleName(name: string): boolean {
  if (name.length === 0 || name.length > 30) return false;
  for (let i = 0; i < name.length; i += 1) {
    const code = name.charCodeAt(i);
    const allowed =
      (code >= 65 && code <= 90) ||
      (code >= 48 && code <= 57) ||
      code === 95 ||
      code === 47;
    if (!allowed) return false;
  }
  return true;
}

/** The CLI form of the allow file, as its faults name it. */
export const RFC_ALLOW_FILE_CLI = '--rfc-allow-file';

/** The refusal of an allow file, in fixed words. */
export class RfcAllowFileRefusal extends Error {
  /** The fixed words, as the start's fault tells them. */
  readonly words: string;

  constructor(words: string) {
    super(words);
    this.words = words;
    this.name = 'RfcAllowFileRefusal';
  }
}

/**
 * The function modules `text` (an allow file's content) lists, or the fault
 * of the file in words, `name` the parameter the operator used.
 */
export function rfcAllowListOf(
  text: string,
  name: string = RFC_ALLOW_FILE_CLI,
): { readonly modules: readonly string[] } | { readonly fault: string } {
  const read = readYamlMapping(text);
  if ('fault' in read) return { fault: `${name}: the file ${read.fault}` };
  const { mapping } = read;
  const keys = Object.keys(mapping);
  if (keys.length !== 1 || keys[0] !== 'modules') {
    return {
      fault: `${name}: the file must hold one key, modules, a list of function module names`,
    };
  }
  const modules = mapping.modules;
  if (!Array.isArray(modules)) {
    return {
      fault: `${name}: modules must be a list of function module names`,
    };
  }
  const names: string[] = [];
  for (let index = 0; index < modules.length; index += 1) {
    const entry = modules[index];
    if (typeof entry !== 'string' || !isRfcModuleName(entry)) {
      return {
        fault: `${name}: modules[${index}] is not a function module name: 1 to 30 characters of A-Z, 0-9, _ and /, no pattern`,
      };
    }
    if (!names.includes(entry)) names.push(entry);
  }
  return { modules: names };
}

/**
 * The function modules the allow file at `path` lists; throws
 * `RfcAllowFileRefusal` in fixed words — no path, no error's message — when
 * it cannot be read or is malformed.
 */
export function readRfcAllowFile(
  path: string,
  name: string = RFC_ALLOW_FILE_CLI,
): readonly string[] {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    throw new RfcAllowFileRefusal(`${name}: the file cannot be read`);
  }
  const read = rfcAllowListOf(text, name);
  if ('fault' in read) throw new RfcAllowFileRefusal(read.fault);
  return read.modules;
}
