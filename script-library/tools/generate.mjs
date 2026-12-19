// Generates `script-library/src/shipped.ts` from `script-library/scripts/`:
//
//   npm run library:generate
//
// Every `scripts/<group>/<set>/<name>.js` becomes a shipped script and every
// `scripts/<group>/USE.md` a group's use text, each a string constant. The
// generated file is committed with the sources it mirrors; `npm run build`
// generates it before it compiles (`npm run pieces:generate`), and `shipped.test.ts` fails
// when it differs from them.
// Plain code, no pattern.
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE = dirname(dirname(fileURLToPath(import.meta.url)));
let SOURCES = join(PACKAGE, 'scripts');
let TARGET = join(PACKAGE, 'src', 'shipped.ts');
// `--sources <dir>` and `--out <file>`: another tree, for the generator's
// own test; the defaults are the package's.
let explicitSources = false;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === '--sources' && i + 1 < argv.length) {
    SOURCES = argv[i + 1];
    explicitSources = true;
    i += 1;
  } else if (argv[i] === '--out' && i + 1 < argv.length) {
    TARGET = argv[i + 1];
    i += 1;
  } else {
    console.error(`library:generate: unknown argument: ${argv[i]}`);
    process.exit(1);
  }
}
const SETS = ['core', 'compact'];

function fail(words) {
  console.error(`library:generate: ${words}`);
  process.exit(1);
}

/** Whether `name` is a plain name: ASCII letters, digits, `-` and `_`. */
function plainName(name) {
  if (name.length === 0) return false;
  for (let i = 0; i < name.length; i += 1) {
    const code = name.charCodeAt(i);
    const letterOrDigit =
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122);
    if (!letterOrDigit && code !== 45 && code !== 95) return false;
  }
  return true;
}

/** `text` as the body of a template literal: `\`, the backtick and `${` escaped. */
function templateBody(text) {
  return text
    .split('\\')
    .join('\\\\')
    .split('`')
    .join('\\`')
    .split('${')
    .join('\\${');
}

/**
 * The text of the first non-empty `@<tag>` line of the leading `/** … *\/`
 * block of `code`, as `parseHeader` (`src/header.ts`) reads it; `''` for
 * none.
 */
function headerTag(code, tag) {
  const start = code.trimStart();
  if (!start.startsWith('/**')) return '';
  const end = start.indexOf('*/', 3);
  if (end === -1) return '';
  for (const raw of start.slice(3, end).split('\n')) {
    const trimmed = raw.trim();
    const line = (trimmed.startsWith('*') ? trimmed.slice(1) : trimmed).trim();
    if (!line.startsWith(`@${tag}`)) continue;
    const rest = line.slice(tag.length + 1);
    // The tag is the whole first word: `@settings` is not `@set`.
    if (rest !== '' && rest.trim() === rest) continue;
    if (rest.trim() !== '') return rest.trim();
  }
  return '';
}

/** The names under `dir`, sorted. */
function sortedEntries(dir) {
  return readdirSync(dir).sort();
}

const scripts = [];
const useTexts = [];
// The package's own scripts/ may be absent (no script yet); a tree named
// with --sources must be there.
if (
  explicitSources &&
  (!existsSync(SOURCES) || !statSync(SOURCES).isDirectory())
) {
  fail(`--sources ${SOURCES}: not a directory`);
}
if (existsSync(SOURCES)) {
  for (const group of sortedEntries(SOURCES)) {
    const groupDir = join(SOURCES, group);
    if (!statSync(groupDir).isDirectory()) {
      fail(`${group}: only group directories belong in scripts/`);
    }
    if (!plainName(group)) fail(`${group}: a group is a plain name`);
    for (const entry of sortedEntries(groupDir)) {
      const path = join(groupDir, entry);
      if (entry === 'USE.md') {
        useTexts.push({ group, text: readFileSync(path, 'utf8') });
        continue;
      }
      if (!SETS.includes(entry) || !statSync(path).isDirectory()) {
        fail(
          `${group}/${entry}: a group holds USE.md, core/ and compact/ only`,
        );
      }
    }
    for (const set of SETS) {
      const setDir = join(groupDir, set);
      if (!existsSync(setDir)) continue;
      for (const file of sortedEntries(setDir)) {
        const name = file.endsWith('.js') ? file.slice(0, -3) : '';
        if (!plainName(name)) {
          fail(`${group}/${set}/${file}: a script is <plain name>.js`);
        }
        const code = readFileSync(join(setDir, file), 'utf8');
        // The provider serves a script by its path: its header must say
        // the same name, group and set.
        const source = `scripts/${group}/${set}/${file}`;
        const headerScript = headerTag(code, 'script');
        if (headerScript !== name) {
          fail(
            `${source}: its @script is "${headerScript}", its file name says "${name}"`,
          );
        }
        const headerSet = headerTag(code, 'set');
        const headerGroup = headerTag(code, 'group');
        if (headerSet !== set) {
          fail(
            `${source}: its @set is "${headerSet}", its directory says "${set}"`,
          );
        }
        if (headerGroup !== group) {
          fail(
            `${source}: its @group is "${headerGroup}", its directory says "${group}"`,
          );
        }
        scripts.push({ group, set, name, code });
      }
    }
  }
}

const lines = [
  '/**',
  ' * The shipped library: every `script-library/scripts/<group>/<set>/<name>.js`',
  ' * and every `scripts/<group>/USE.md`, as string constants. GENERATED by',
  ' * `npm run library:generate` (`tools/generate.mjs`): do not edit; change the',
  ' * sources and generate it again. `shipped.test.ts` fails when it differs.',
  ' */',
  '',
  '/** One shipped script: the source `scripts/<group>/<set>/<name>.js`. */',
  'export interface ShippedScript {',
  '  readonly group: string;',
  "  readonly set: 'core' | 'compact';",
  '  readonly name: string;',
  '  readonly code: string;',
  '}',
  '',
  "/** One group's use text: the source `scripts/<group>/USE.md`. */",
  'export interface ShippedUseText {',
  '  readonly group: string;',
  '  readonly text: string;',
  '}',
  '',
];
if (scripts.length === 0) {
  lines.push('export const SHIPPED_SCRIPTS: readonly ShippedScript[] = [];');
} else {
  lines.push('export const SHIPPED_SCRIPTS: readonly ShippedScript[] = [');
  for (const script of scripts) {
    lines.push(
      '  {',
      `    group: '${script.group}',`,
      `    set: '${script.set}',`,
      `    name: '${script.name}',`,
      `    code: \`${templateBody(script.code)}\`,`,
      '  },',
    );
  }
  lines.push('];');
}
lines.push('');
if (useTexts.length === 0) {
  lines.push('export const SHIPPED_USE_TEXTS: readonly ShippedUseText[] = [];');
} else {
  lines.push('export const SHIPPED_USE_TEXTS: readonly ShippedUseText[] = [');
  for (const use of useTexts) {
    lines.push(
      '  {',
      `    group: '${use.group}',`,
      `    text: \`${templateBody(use.text)}\`,`,
      '  },',
    );
  }
  lines.push('];');
}
lines.push('');
writeFileSync(TARGET, lines.join('\n'));
console.error(
  `library:generate: ${scripts.length} script(s), ${useTexts.length} use text(s) -> src/shipped.ts`,
);
