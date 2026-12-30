/**
 * Every name a shipped script uses is declared in it or given to it: the
 * compiler's own name check over each script as it runs, the body of an
 * async function of `mcp`, `args` and `console`. A name declared nowhere
 * fails only the run that reaches it.
 *
 * Runs in the unit suite; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import ts from 'typescript';
import { SHIPPED_SCRIPTS } from '../shipped';

/** "Cannot find name", with and without a suggestion. */
const UNDECLARED = new Set([2304, 2552]);

/** Globals of a run beyond ECMAScript's that scripts use (SCRIPT_RUNS.md lists all). */
const RUNTIME_FILE = '/runtime.d.ts';
const RUNTIME_GLOBALS = [
  'declare function atob(data: string): string;',
  'declare function btoa(data: string): string;',
].join('\n');

/** The undeclared names of `sources` (file name → code), as `file: message`. */
function undeclaredIn(sources: ReadonlyMap<string, string>): string[] {
  const options: ts.CompilerOptions = {
    allowJs: true,
    checkJs: true,
    noEmit: true,
    strict: false,
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.ESNext,
    lib: ['lib.es2023.d.ts'],
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const readFile = host.getSourceFile.bind(host);
  host.getSourceFile = (file, target, ...rest) => {
    if (file === RUNTIME_FILE) {
      return ts.createSourceFile(file, RUNTIME_GLOBALS, target, true);
    }
    const code = sources.get(file);
    return code === undefined
      ? readFile(file, target, ...rest)
      : ts.createSourceFile(
          file,
          `export {};\nasync function script(mcp, args, console) {\n${code}\n}`,
          target,
          true,
        );
  };
  const program = ts.createProgram(
    [RUNTIME_FILE, ...sources.keys()],
    options,
    host,
  );
  return [...sources.keys()].flatMap((file) =>
    program
      .getSemanticDiagnostics(program.getSourceFile(file))
      .filter((each) => UNDECLARED.has(each.code))
      .map(
        (each) =>
          `${file}: ${ts.flattenDiagnosticMessageText(each.messageText, ' ')}`,
      ),
  );
}

it('a name declared nowhere is found', () => {
  assert.deepEqual(
    undeclaredIn(new Map([['/probe.js', 'return args.a ? lost(mcp) : 1;']])),
    ["/probe.js: Cannot find name 'lost'."],
  );
});

it('every name a shipped script uses is declared', () => {
  const sources = new Map(
    SHIPPED_SCRIPTS.map((script): [string, string] => [
      `/${script.group}/${script.set}/${script.name}.js`,
      script.code,
    ]),
  );
  assert.deepEqual(undeclaredIn(sources), []);
});
