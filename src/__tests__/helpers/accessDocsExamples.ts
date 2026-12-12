/**
 * The examples of `docs/user-guide/ACCESS_RESTRICTIONS.md`, "Script-only
 * actions", read verbatim: each fenced `yaml` block of the section
 * "Examples", with the two lines the docs state under it —
 * `- Model sees: …` and `- Scripts reach: …` — and the `bash` block of the
 * command-line and environment forms. A test computes the views from the
 * YAML and compares them with what the docs say.
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { load as parseYaml } from 'js-yaml';
import { isJsonObject, type JsonObject, jsonValueOf } from '../../lib/json';
import { repositoryRoot } from './repoRoot';

export const ACCESS_DOC = path.join(
  repositoryRoot(__dirname),
  'docs',
  'user-guide',
  'ACCESS_RESTRICTIONS.md',
);

/** The tools the docs say the example server serves. */
export const EXAMPLE_TOOLS: readonly string[] = [
  'GetClass',
  'UpdateClass',
  'GetProgram',
  'GetTable',
  'RunScript',
  'RunScripts',
  'StopScript',
  'GetScriptRun',
];

export interface DocExample {
  /** The YAML text as the docs print it. */
  readonly yaml: string;
  /** The document it holds. */
  readonly config: JsonObject;
  readonly model: readonly string[];
  readonly scripts: readonly string[];
}

export interface DocExamples {
  readonly examples: readonly DocExample[];
  /** The lines of the command-line and environment block. */
  readonly commandLine: readonly string[];
  /** The text of the `ts` block. */
  readonly code: string;
  /** The sentence naming the served tools. */
  readonly served: string;
}

const FENCE = '```';

/** The names in backticks on `line`, after its first colon. */
function namesOn(line: string): string[] {
  const names: string[] = [];
  const text = line.slice(line.indexOf(':') + 1);
  const parts = text.split('`');
  for (let i = 1; i < parts.length; i += 2) names.push(parts[i] ?? '');
  return names;
}

/** The fenced block of `lines` that opens at `at`: its body and the line after it. */
function blockAt(
  lines: readonly string[],
  at: number,
): { body: string; next: number } {
  const body: string[] = [];
  let i = at + 1;
  while (i < lines.length && lines[i] !== FENCE) {
    body.push(lines[i] ?? '');
    i += 1;
  }
  return { body: body.join('\n'), next: i + 1 };
}

export function readAccessDocExamples(): DocExamples {
  const text = readFileSync(ACCESS_DOC, 'utf8');
  const lines = text.split('\n');
  const start = lines.indexOf('### Examples');
  const end = lines.indexOf('## Denied actions');
  if (start < 0 || end < start) throw new Error('no "Examples" section');
  const examples: DocExample[] = [];
  let commandLine: string[] = [];
  let code = '';
  let served = '';
  let i = start + 1;
  while (i < end) {
    const line = lines[i] ?? '';
    if (line.startsWith('In every example the server serves')) {
      const paragraph: string[] = [];
      for (let j = i; j < end && lines[j] !== ''; j++) {
        paragraph.push(lines[j] ?? '');
      }
      served = paragraph.join(' ');
    }
    if (line === `${FENCE}yaml`) {
      const { body, next } = blockAt(lines, i);
      const parsed = jsonValueOf(parseYaml(body));
      if (parsed === undefined || !isJsonObject(parsed)) {
        throw new Error(`a docs example is not a mapping:\n${body}`);
      }
      let model: string[] | undefined;
      let scripts: string[] | undefined;
      for (let j = next; j < end; j++) {
        const stated = lines[j] ?? '';
        if (stated.startsWith(FENCE)) break;
        if (stated.startsWith('- Model sees:')) model = namesOn(stated);
        if (stated.startsWith('- Scripts reach:')) scripts = namesOn(stated);
      }
      if (model === undefined || scripts === undefined) {
        throw new Error(`a docs example states no views:\n${body}`);
      }
      examples.push({ yaml: body, config: parsed, model, scripts });
      i = next;
      continue;
    }
    if (line === `${FENCE}bash`) {
      const { body, next } = blockAt(lines, i);
      commandLine = body.split('\n');
      i = next;
      continue;
    }
    if (line === `${FENCE}ts`) {
      const { body, next } = blockAt(lines, i);
      code = body;
      i = next;
      continue;
    }
    i += 1;
  }
  return { examples, commandLine, code, served };
}
