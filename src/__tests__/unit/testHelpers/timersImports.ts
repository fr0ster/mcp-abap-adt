/**
 * The imports of a timers module in a source (`noTimersImport.test.ts`; its
 * platform part, `unit/platform/testHelpers/noTimersImport.test.ts`), read
 * with the TypeScript parser: a comment or a string naming the module does
 * not count, and an `import`, `export … from`, `import … = require`,
 * `require(…)` and `import(…)` all do.
 */
import * as ts from 'typescript';

const TIMERS = new Set([
  'timers',
  'node:timers',
  'timers/promises',
  'node:timers/promises',
]);

/** `file:line module` of each import of a timers module in `text`. */
export function timersImports(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const note = (node: ts.Node, specifier: ts.Node | undefined) => {
    if (
      specifier !== undefined &&
      ts.isStringLiteralLike(specifier) &&
      TIMERS.has(specifier.text)
    ) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart());
      found.push(`${file}:${line + 1} ${specifier.text}`);
    }
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      note(node, node.moduleSpecifier);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      note(node, node.moduleReference.expression);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) &&
          node.expression.text === 'require'))
    ) {
      note(node, node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}
