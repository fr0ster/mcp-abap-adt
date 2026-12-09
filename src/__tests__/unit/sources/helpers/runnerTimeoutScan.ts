/**
 * The no-timeout scan's reading (`noRunnerTimeout.test.ts`, the fixtures;
 * `platform/sources/noRunnerTimeout.test.ts`, the repository's selected test
 * files): an npm script's words, read by `scriptWords` in plain code, and a
 * node:test file's `{ timeout }`, read with the TypeScript type checker over
 * a program of those files.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';
import { repositoryRoot } from '../../../helpers/repoRoot';

export const REPO = repositoryRoot(__dirname);

export type ScriptCheck =
  | '--test-timeout'
  | '--test-force-exit'
  | '--forceExit';
export type Check = ScriptCheck | '{ timeout }';

/** Every check, the flags of the scripts and the option of the sources. */
const SCRIPT_CHECKS: readonly ScriptCheck[] = [
  '--test-timeout',
  '--test-force-exit',
  '--forceExit',
];
export const CHECKS: readonly Check[] = [
  '--test-timeout',
  '--test-force-exit',
  '--forceExit',
  '{ timeout }',
];

/**
 * The scripts that may pass `--forceExit`: none since the live scripts moved
 * to node:test (D27 step 11). The list may only shrink: an entry whose script
 * no longer passes the flag fails, and so does an entry outside Appendix D's
 * four.
 */
export const ALLOWED_FORCE_EXIT: readonly string[] = [];

export interface Finding {
  readonly check: Check;
  /** The file, relative to the repository, written with `/`. */
  readonly file: string;
  /** The script's name, or the source line. */
  readonly at: string;
  /** The refused word or property, as written. */
  readonly text: string;
}

export function rel(file: string): string {
  return path.relative(REPO, file).split(path.sep).join('/');
}

export function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// ---------------------------------------------------------------- scripts

const BLANKS = ' \t\r\n';
const OPERATORS = ';&|()<>';

/**
 * A script's words, as `sh` (the shell npm runs a script with on Linux and
 * macOS) splits them, in plain code:
 * - a blank (space, tab, CR, LF) ends a word, and so does each of
 *   `; & | ( ) < >`, so `build&&node --test …` reads `build`, `node`,
 *   `--test`;
 * - `'…'` keeps its text as it is; `"…"` keeps its text, a `\` in it taking
 *   the next character as it is; both quotes are removed from the word;
 * - outside quotes, `\` takes the next character as it is;
 * - an unterminated quote keeps the rest of the script in the word;
 *   expansions (`$…`, backticks) stay text.
 * On Windows npm runs a script with `cmd.exe`, where `'` does not quote: a
 * flag in single quotes reaches the program with its quotes there. Read
 * unquoted here, it is refused all the same: this reading refuses more,
 * never less.
 */
function scriptWords(command: string): string[] {
  const words: string[] = [];
  let word = '';
  let inWord = false;
  let quote = '';
  let escaped = false;
  for (const character of command) {
    if (escaped) {
      word += character;
      escaped = false;
    } else if (quote === "'") {
      if (character === "'") quote = '';
      else word += character;
    } else if (character === '\\') {
      escaped = true;
      inWord = true;
    } else if (quote === '"') {
      if (character === '"') quote = '';
      else word += character;
    } else if (character === "'" || character === '"') {
      quote = character;
      inWord = true;
    } else if (BLANKS.includes(character) || OPERATORS.includes(character)) {
      if (inWord) words.push(word);
      word = '';
      inWord = false;
    } else {
      word += character;
      inWord = true;
    }
  }
  if (inWord) words.push(word);
  return words;
}

/** The flag `word` is: the flag itself, or the flag with `=value`. */
function isFlag(word: string, flag: ScriptCheck): boolean {
  return word === flag || word.startsWith(`${flag}=`);
}

/** A manifest's scripts, name and command; data from outside the type system. */
function manifestScripts(file: string): Array<readonly [string, string]> {
  const manifest = readJson(file);
  if (typeof manifest !== 'object' || manifest === null) {
    throw new Error(`${file}: not an object`);
  }
  if (!('scripts' in manifest)) return [];
  const scripts: unknown = manifest.scripts;
  if (typeof scripts !== 'object' || scripts === null) {
    throw new Error(`${file}: scripts is not an object`);
  }
  return Object.keys(scripts).map((name) => {
    const command: unknown = Reflect.get(scripts, name);
    if (typeof command !== 'string') {
      throw new Error(`${file}: script ${name} is not a string`);
    }
    return [name, command];
  });
}

/** Every refused flag in a manifest's scripts, the allowed pairs included. */
export function scriptFindings(file: string): Finding[] {
  const found: Finding[] = [];
  for (const [name, command] of manifestScripts(file)) {
    for (const word of scriptWords(command)) {
      for (const check of SCRIPT_CHECKS) {
        if (isFlag(word, check)) {
          found.push({ check, file: rel(file), at: name, text: word });
        }
      }
    }
  }
  return found;
}

/** The findings of the root manifest outside the allowed pairs. */
export function outsideAllowed(found: readonly Finding[]): Finding[] {
  return found.filter(
    (one) =>
      !(one.check === '--forceExit' && ALLOWED_FORCE_EXIT.includes(one.at)),
  );
}

/** The root manifest and that of each package directory at the root. */
export function manifests(): string[] {
  const packages = fs
    .readdirSync(REPO, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        entry.name !== 'node_modules' &&
        fs.existsSync(path.join(REPO, entry.name, 'package.json')),
    )
    .map((entry) => path.join(REPO, entry.name, 'package.json'))
    .sort();
  return [path.join(REPO, 'package.json'), ...packages];
}

// ---------------------------------------------------------------- sources

/**
 * The names node:test declares its tests, suites and hooks under, and their
 * modifiers: `test` (also exported as `it`, the default export and the test
 * context's `t.test`), `suite` (also `describe`), the four hooks (also the
 * test context's `t.before` …), and `skip` / `todo` / `only` (`test.skip`,
 * `describe.only`, the top-level shorthands). A test context's `t.skip()` and
 * `t.todo()` share the names and take no options. Other node:test calls
 * (`run`, `t.waitFor`, `t.plan`, `mock`) are not tests and are not read.
 */
const TEST_DECLARATIONS = new Set([
  'test',
  'suite',
  'before',
  'after',
  'beforeEach',
  'afterEach',
  'skip',
  'todo',
  'only',
]);

/** `declare module "node:test"`: where `@types/node` declares node:test. */
function isNodeTestModule(node: ts.Node): boolean {
  return (
    ts.isModuleDeclaration(node) &&
    ts.isStringLiteral(node.name) &&
    node.name.text === 'node:test'
  );
}

/**
 * A call of a node:test test, suite or hook: the signature the type checker
 * resolves the call to is declared in node:test's module under one of
 * `TEST_DECLARATIONS`. However the function is reached — a named or default
 * import, an alias, a variable holding it, a test context — the declaration
 * is the same; a method of that name on any other object is not node:test's.
 */
function isNodeTestCall(
  checker: ts.TypeChecker,
  call: ts.CallExpression,
): boolean {
  const declaration = checker.getResolvedSignature(call)?.declaration;
  if (declaration === undefined || ts.isJSDocSignature(declaration)) {
    return false;
  }
  const name = declaration.name;
  return (
    name !== undefined &&
    ts.isIdentifier(name) &&
    TEST_DECLARATIONS.has(name.text) &&
    ts.findAncestor(declaration, isNodeTestModule) !== undefined
  );
}

/**
 * Whether a value of `type` may carry a `timeout` property, read from the
 * type, not the syntax, so an options object held in a variable is seen.
 * When the type cannot rule it out, the answer is yes (the scan refuses
 * more, never less): `any` and `unknown`; a union or an intersection when
 * any member may (a union's property is not one of the union's own unless
 * every member has it); a type parameter by its constraint, and one without
 * a constraint. Otherwise the apparent type (a primitive's wrapper) has the
 * property, or an index signature the key `timeout` fits, or neither: a
 * declared `TestOptions`, whose `timeout` is optional, may; so may
 * `{ [key: string]: number }`.
 */
function mayHoldTimeout(checker: ts.TypeChecker, type: ts.Type): boolean {
  if ((type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0) {
    return true;
  }
  if (type.isUnionOrIntersection()) {
    return type.types.some((member) => mayHoldTimeout(checker, member));
  }
  if (type.isTypeParameter()) {
    const constraint = checker.getBaseConstraintOfType(type);
    return constraint === undefined || mayHoldTimeout(checker, constraint);
  }
  const apparent = checker.getApparentType(type);
  if (apparent.getProperty('timeout') !== undefined) return true;
  // An index signature the key `timeout` fits (`[key: string]`, a
  // template such as `[key: \`time${string}\`]`) types a `timeout`
  // without naming one; a number or symbol key does not fit it.
  const key = checker.getStringLiteralType('timeout');
  return checker
    .getIndexInfosOfType(apparent)
    .some((index) => checker.isTypeAssignableTo(key, index.keyType));
}

/**
 * Whether an argument may carry a `timeout`: its type, or for a spread
 * (`test(...args)`) the type of the elements it spreads; a spread of a type
 * with no element type may.
 */
function argumentMayHoldTimeout(
  checker: ts.TypeChecker,
  argument: ts.Expression,
): boolean {
  if (!ts.isSpreadElement(argument)) {
    return mayHoldTimeout(checker, checker.getTypeAtLocation(argument));
  }
  const spread = checker.getApparentType(
    checker.getTypeAtLocation(argument.expression),
  );
  const elements = checker.getIndexInfoOfType(spread, ts.IndexKind.Number);
  return elements === undefined || mayHoldTimeout(checker, elements.type);
}

/**
 * A type-checked program over `files`, with the node:test build's options
 * (`tsconfig.node-test.json`: its `types`, the name table's `paths`), so a
 * call resolves as it does in the build.
 */
export function scanProgram(files: readonly string[]): ts.Program {
  const configFile = path.join(REPO, 'tsconfig.node-test.json');
  const parsed = ts.getParsedCommandLineOfConfigFile(
    configFile,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(
          ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
        );
      },
    },
  );
  if (parsed === undefined) throw new Error(`${configFile}: not read`);
  assert.deepEqual(parsed.errors, []);
  return ts.createProgram({
    rootNames: files,
    options: { ...parsed.options, noEmit: true },
  });
}

/**
 * Every argument that may carry a `timeout` on a node:test test, suite or
 * hook in a file of `program`. The file must type-check: a call the checker
 * cannot resolve would be read as no test.
 */
export function sourceFindings(program: ts.Program, file: string): Finding[] {
  const source = program.getSourceFile(file);
  if (source === undefined) throw new Error(`${file}: not in the program`);
  const problems = [
    ...program.getSyntacticDiagnostics(source),
    ...program.getSemanticDiagnostics(source),
  ].map((diagnostic) =>
    ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
  );
  assert.deepEqual(problems, [], `${rel(file)} does not type-check`);
  const checker = program.getTypeChecker();
  const found: Finding[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && isNodeTestCall(checker, node)) {
      for (const argument of node.arguments) {
        if (!argumentMayHoldTimeout(checker, argument)) continue;
        const line =
          source.getLineAndCharacterOfPosition(argument.getStart(source)).line +
          1;
        found.push({
          check: '{ timeout }',
          file: rel(file),
          at: String(line),
          text: argument.getText(source),
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}
