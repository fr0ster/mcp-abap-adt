/**
 * The script library's one regular expression (owner, 2026-12-12 and
 * 2026-12-13): a library script (`script-library/scripts/`, the body of an
 * async function a script run evaluates) holds a regular expression only in
 * a corpus script's dynamic-call detection — its `DYNAMIC` constant and its
 * `dynamicKind` function. Everywhere else in `scripts/`, a regex literal, a
 * `RegExp` reference, or a call of a string or regex method that takes or
 * is one (`match`, `matchAll`, `search`, `test`, `exec`; `replace`,
 * `replaceAll` or `split` given a regex) is a finding, with its file and
 * line.
 *
 * Read from the syntax tree the TypeScript parser builds of the script's
 * text, wrapped as the async function body it is — never by a pattern over
 * the text. Biome, which checks regexes elsewhere, cannot parse a script
 * body (its top-level `return` and `await`), so it leaves `scripts/` out.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';

export interface LibraryRegexFinding {
  /** `file:line`, the file as given, the line the script's own. */
  readonly where: string;
  /** The offending node's text, its first line only. */
  readonly text: string;
}

/** The names that hold the dynamic-call detection in a corpus script. */
const DETECTION = new Set(['DYNAMIC', 'dynamicKind']);

/** Methods that compile or run a regular expression whatever their argument. */
const REGEX_METHODS = new Set(['match', 'matchAll', 'search', 'test', 'exec']);

/** Methods that run a regular expression when given one. */
const REGEX_ARGUMENT_METHODS = new Set(['replace', 'replaceAll', 'split']);

/** The script's text as the async function body it runs as. */
const PREFIX = '(async () => {\n';
const SUFFIX = '\n});\n';

/** Whether `node` is a regex: a literal, or `RegExp` named or called. */
function isRegex(node: ts.Node): boolean {
  if (node.kind === ts.SyntaxKind.RegularExpressionLiteral) return true;
  return ts.isIdentifier(node) && node.text === 'RegExp';
}

/** Whether `node` lies inside the corpus script's dynamic-call detection. */
function inDetection(node: ts.Node): boolean {
  for (let at: ts.Node | undefined = node; at !== undefined; at = at.parent) {
    if (
      (ts.isVariableDeclaration(at) || ts.isFunctionDeclaration(at)) &&
      at.name !== undefined &&
      ts.isIdentifier(at.name) &&
      DETECTION.has(at.name.text)
    ) {
      return true;
    }
  }
  return false;
}

/** The method a call names (`x.test(…)`, `x['test'](…)`), or `undefined`. */
function methodOf(call: ts.CallExpression): string | undefined {
  const callee = call.expression;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  if (
    ts.isElementAccessExpression(callee) &&
    ts.isStringLiteralLike(callee.argumentExpression)
  ) {
    return callee.argumentExpression.text;
  }
  return undefined;
}

/** Whether a call runs a regular expression. */
function runsRegex(call: ts.CallExpression): boolean {
  const method = methodOf(call);
  if (method === undefined) return false;
  if (REGEX_METHODS.has(method)) return true;
  if (!REGEX_ARGUMENT_METHODS.has(method)) return false;
  const [first] = call.arguments;
  return (
    first !== undefined &&
    (isRegex(first) ||
      (ts.isNewExpression(first) && isRegex(first.expression)) ||
      (ts.isCallExpression(first) && isRegex(first.expression)))
  );
}

/**
 * The findings in one script's `code`, `file` naming it. A corpus script
 * (`isCorpus`) may hold a regex in its detection; any other may not.
 */
export function regexFindings(
  file: string,
  code: string,
  isCorpus: boolean,
): LibraryRegexFinding[] {
  const source = ts.createSourceFile(
    file,
    `${PREFIX}${code}${SUFFIX}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  const findings: LibraryRegexFinding[] = [];
  const report = (node: ts.Node): void => {
    const { line } = source.getLineAndCharacterOfPosition(
      node.getStart(source),
    );
    // The wrapper's first line is not the script's.
    findings.push({
      where: `${file}:${line}`,
      text: node.getText(source).split('\n')[0] ?? '',
    });
  };
  const visit = (node: ts.Node): void => {
    const allowed = isCorpus && inDetection(node);
    if (!allowed && isRegex(node)) report(node);
    else if (!allowed && ts.isCallExpression(node) && runsRegex(node)) {
      report(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return findings;
}

/** Whether the corpus script `code` holds its detection: `DYNAMIC` with a regex, and `dynamicKind`. */
export function holdsDetection(code: string): boolean {
  const source = ts.createSourceFile(
    'corpus.js',
    `${PREFIX}${code}${SUFFIX}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  const named = new Set<string>();
  let regexes = 0;
  const visit = (node: ts.Node): void => {
    if (
      (ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node)) &&
      node.name !== undefined &&
      ts.isIdentifier(node.name) &&
      DETECTION.has(node.name.text)
    ) {
      named.add(node.name.text);
    }
    if (
      node.kind === ts.SyntaxKind.RegularExpressionLiteral &&
      inDetection(node)
    ) {
      regexes += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return named.size === DETECTION.size && regexes > 0;
}

/** Every `.js` file under `dir`, relative to `root`, sorted. */
export function libraryScripts(root: string, dir: string): string[] {
  const found: string[] = [];
  const walk = (at: string): void => {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      const full = path.join(at, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) {
        found.push(path.relative(root, full).split(path.sep).join('/'));
      }
    }
  };
  walk(path.join(root, dir));
  return found.sort();
}
