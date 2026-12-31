/**
 * `lib`'s two public handler halves stay two halves.
 *
 * (The union's coverage of the compact facade is asserted where the facade lives,
 * in `compact/src/__tests__/compactCapabilitySplit.test.ts` — from here the
 * packages' graphs are not visible and their needs are not lib's business.)
 *
 * **What they are for.** The compact facade is moving into packages of its own, and
 * `@mcp-abap-adt/compact-readonly-entries` must not be able to reach a write handler —
 * capability is what a package imports, not what its tool list enumerates. It
 * therefore imports `@mcp-abap-adt/lib/handlers/read` and nothing wider. One barrel
 * of all 104 handlers the facade needs would relink every write route into that
 * package the moment it imported it, so the two barrels are the condition for the
 * split to survive packaging rather than a stylistic choice.
 *
 * **What this holds.** That the halves are disjoint, that together they still cover
 * what the facade needs, and that the read barrel's module graph does not reach a
 * write handler: the graph of what it links, its value imports — a type-only import
 * is erased by the compiler and loads nothing. The membership was measured from the groups' import graphs — 35
 * read, 69 write, no overlap — so the assertions below are the measurement, kept.
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import * as ts from 'typescript';
import * as readBarrel from '../../lib/handlers/read';
import * as writeBarrel from '../../lib/handlers/write';
import { repositoryRoot } from '../helpers/repoRoot';

const SRC = resolve(repositoryRoot(__dirname), 'src');

/** Whether a declaration brings in types alone: erased by the compiler, it links nothing. */
function typeOnly(statement: ts.ImportDeclaration | ts.ExportDeclaration) {
  if (ts.isImportDeclaration(statement)) {
    const clause = statement.importClause;
    if (clause === undefined) return false;
    if (clause.isTypeOnly) return true;
    const bindings = clause.namedBindings;
    return (
      clause.name === undefined &&
      bindings !== undefined &&
      ts.isNamedImports(bindings) &&
      bindings.elements.length > 0 &&
      bindings.elements.every((element) => element.isTypeOnly)
    );
  }
  if (statement.isTypeOnly) return true;
  const clause = statement.exportClause;
  return (
    clause !== undefined &&
    ts.isNamedExports(clause) &&
    clause.elements.length > 0 &&
    clause.elements.every((element) => element.isTypeOnly)
  );
}

/**
 * The modules `file` links: its relative imports and re-exports that bring
 * in a value. A type-only one is erased from the build, so what the read
 * barrel loads — the capability a package importing it gets — is the value
 * graph alone.
 */
function importsOf(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const out: string[] = [];
  for (const statement of source.statements) {
    if (
      !(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement))
    ) {
      continue;
    }
    const specifier = statement.moduleSpecifier;
    if (specifier === undefined || !ts.isStringLiteral(specifier)) continue;
    if (!specifier.text.startsWith('.') || typeOnly(statement)) continue;
    const text = specifier.text.endsWith('.js')
      ? specifier.text.slice(0, -'.js'.length)
      : specifier.text;
    const candidate = join(dirname(file), text);
    const found = ['.ts', '/index.ts']
      .map((suffix) => candidate + suffix)
      .find((path) => existsSync(path));
    if (found !== undefined) out.push(found);
  }
  return out;
}

function moduleGraph(entry: string): Set<string> {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length > 0) {
    const file = stack.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const next of importsOf(file)) stack.push(next);
  }
  return seen;
}

describe("lib's read and write handler barrels", () => {
  const read = Object.keys(readBarrel).sort();
  const write = Object.keys(writeBarrel).sort();

  it('export the halves that were measured', () => {
    // 35 were what the compact facade's read half routed to. The metadata readers
    // and the preview-URL tool joined them when `HandlerGet` gained `part`, which
    // is why this number moves deliberately and in a commit that says so.
    // 15.1: search, where-used, table/SQL data and package contents joined, for
    // the compact facade's read half. 19.0.0: ReadTransportObjects joined, for
    // `HandlerGet` with object_type TRANSPORT. 19.0.0: the node-structure,
    // virtual-folder and object-structure reads joined, for `HandlerGet`'s
    // address parts, when the low set left the full binaries. 19.0.0: the 18
    // Read<Type> handlers left, folded into Get<Type> with `part`. 19.0.0: the
    // deletion check alone, for compact's `HandlerDeletionCheck` (46); the node
    // structure read once, for `HandlerGet` part `node_structure` (47); an
    // activation run's status and results, for `HandlerGet` parts
    // `activation_status` / `activation_results` (49); a unit-test run's
    // result read once, ABAP and CDS, for compact `HandlerUnitTestResult`,
    // `HandlerCdsUnitTestResult` and `HandlerGet` UNIT_TEST /
    // CDS_UNIT_TEST (51); one page of a runtime feed, for compact
    // `HandlerDumpList` (52). 21.0.0: the check and the validation of a kind
    // checked at the boundary, for compact `HandlerCheckRun` and
    // `HandlerValidate` (54). The table type's read, for `HandlerGet`
    // TABLE_TYPE (55). An include's read of either part, for `HandlerGet`
    // INCLUDE (56). An include's main programs, for `HandlerGet` INCLUDE
    // part `main_programs` (57). 24.0.0: the read tools' definitions, so a
    // compact read route is the target tool's entry (58); the draft read,
    // for `HandlerGet` part `draft` (59). ValidateServiceBinding's three
    // refusals of a missing name, so compact `HandlerValidate` refuses an
    // absent one in the callee's words before the call (62). The six reads
    // compact `HandlerSystem` calls beside SearchObject and GetWhereUsed:
    // SearchSource, GetPackageTree, ListTransports and the three ATC reads
    // (68). A table's technical settings and the text elements: their reads
    // (70). GetTransport, for `HandlerGet` TRANSPORT part `metadata` (71).
    // The parts compact reads state from their full tools' descriptions:
    // one page of a feed and a run's result read once (73). 24.3.0: the
    // outline's and the part read's, for `HandlerGet` parts `outline` and
    // `source_part` (75). A type group's read with its part, for
    // `HandlerGet` TYPE_GROUP (76). The keyword documentation, for
    // `HandlerSystem` `keyword_documentation` (77). 26.5.12: a feed's
    // listing, for `HandlerDumpList` (78). 26.6.0: the field list, for
    // `HandlerGet` TABLE and STRUCTURE part `fields` (79). 26.6.0: the
    // eleven granular reads, for `HandlerGetPartial` `read` and `list` (90). The
    // enhancement reads, for `HandlerGet` part `enhancements`,
    // ENHANCEMENT_IMPLEMENTATION and ENHANCEMENT_SPOT (95). The action log,
    // for `HandlerGet` TRANSPORT part `action_log`, and the ATC run and its
    // status, for `HandlerSystem` `atc_run` / `atc_status` (98).
    // The compact repository and version history reads: eleven more (109).
    // The message class's and one message's, for `HandlerGet` (111).
    // An enhancement implementation's metadata, for `HandlerGet` (112).
    // The Gateway error log's read, for `HandlerFeed` `view` of a Gateway
    // error (113). 26.6.0: the long-text read, for `HandlerGet` `FORM`,
    // `STYLE`, `STANDARD_TEXT` and `LONG_TEXT` (114). The application-log
    // read, for `HandlerGet` `APPLICATION_LOG` (115). The program-variant
    // read, for `HandlerGet` `PROGRAM_VARIANT` (116). The Adobe form's
    // read, for `HandlerGet` `ADOBE_FORM` (117). GetIncludesList removed
    // (2026-12-25, 116). The ATC customizing's, the check variant list's and
    // the check catalogue's reads, for `HandlerTest`, and the check variant's,
    // for `HandlerRead` `CHECK_VARIANT` (2026-12-30, 120).
    assert.equal(read.length, 120);
    // 78 handlers plus TYPE_TO_FAMILY, the activation family map. 15.0.0
    // added the eight unit-test tools per carrier (report, function group,
    // module, CDS run) and the compact facade's run start. 19.0.0 deleted the
    // two deprecated `…WithProfiling` runs (76 handlers). 19.0.0 added the
    // transport organizer's sort-and-compress and move-objects, for compact's
    // transport tools of 19.0.0 (78).
    // 19.0.0: the write under the caller's lock and the package delete,
    // for compact's `HandlerUpdate` with lock_handle and `HandlerDelete` PACKAGE.
    // 19.0.0: the high UpdatePackage, for `HandlerUpdate`
    // PACKAGE without lock_handle (82).
    // 19.0.0: the create request alone, compact's `HandlerCreate` (83).
    // 19.0.0: the deletion request alone, compact's `HandlerDelete` (84).
    // 19.0.0: the activation in one request, compact's `HandlerActivate` (85).
    // 19.0.0: the trace schedule and the class and program runs under a
    // profiler id, one request each, compact's `HandlerProfile` `schedule` and
    // `run` (88).
    // 21.0.0: what HandlerActivate activates from object_type alone on the
    // declared variant, the list its refusal names (89).
    // 21.0.0: TYPE_TO_FAMILY left (the projections route activation); an
    // activation decided at its boundary, the lock and unlock of a kind
    // checked at the boundary, and the chain-create refusal, for compact's
    // `HandlerActivate`, `HandlerLock`, `HandlerUnlock` and `HandlerCreate`
    // (92).
    // 22.0.0: the boundary of an activation's objects, whose group is typed
    // by the declared variant, for compact's `HandlerActivate` (93).
    // the server writes program includes: `CreateInclude` (94),
    // `UpdateInclude` and `UpdateIncludeMetadata` (96),
    // `DeleteInclude` (97); and table types: `CreateTableType` (98),
    // `UpdateTableType` (99), `DeleteTableType` (100). A table's technical
    // settings and the text elements: their writes (102).
    // 24.2.0: a lock answered from its typed handle, for compact's
    // `HandlerLock` (`lockObjectAnswering`, 103).
    // The parts compact writes state from their full tools' descriptions:
    // the write tools' definitions and the started unit-test run (105).
    // 24.3.0: the type group writes, `CreateTypeGroup`, `UpdateTypeGroup`
    // and `DeleteTypeGroup` (108).
    // 26.1.0: the partial update, `UpdateSourcePart` (109); its sequence
    // under the caller's lock, `parsedEditsOf` and `updateUnderHandle`, for
    // compact `HandlerUpdatePartial` (111).
    // 26.6.0: where a package lock lives, `packageLockSession`, for compact's
    // `HandlerLock` PACKAGE (112). 26.6.0: the activation's objects with a
    // function module's group from the repository search, for compact
    // `HandlerActivate` (113).
    // 26.6.0: the task create, the object added and the object removed, for
    // compact's `HandlerTransport`, and the critical section it holds (117).
    // The message class's and one message's create, update and delete, for
    // compact's CRUD tools, which hold the same critical section (123).
    // 26.6.0: the Adobe form writes, `CreateAdobeForm`, `UpdateAdobeForm`
    // and `DeleteAdobeForm` (126). The check variant's three (129).
    assert.equal(write.length, 129);
  });

  it('share not one symbol', () => {
    assert.deepStrictEqual(
      read.filter((name) => write.includes(name)),
      [],
    );
  });

  it('name what they are: the read half writes nothing', () => {
    // A create/update/delete/activate/lock export in the read barrel is the
    // mistake this file exists to catch, whatever the symbol is called.
    assert.deepStrictEqual(
      read.filter(
        (name) =>
          // An ATC run reads and checks: the owner keeps it in the read sets.
          name !== 'handleRunATC' &&
          // `(?![a-z])` so `handleRuntimeListFeeds` is not read as a "Run": the
          // verb has to end where the rule says it does.
          /^handle(Create|Update|Delete|Activate|Lock|Unlock|Release|Publish|Run)(?![a-z])/.test(
            name,
          ),
      ),
      [],
    );
  });

  it('the read barrel links no write handler module', () => {
    const graph = moduleGraph(join(SRC, 'lib', 'handlers', 'read.ts'));
    const offenders = [...graph]
      .filter((file) =>
        /\/handle(Create|Update|Delete|Activate|Lock|Unlock)[A-Z]\w*\.ts$/.test(
          file,
        ),
      )
      .map((file) => file.slice(SRC.length + 1))
      .sort();
    assert.deepStrictEqual(offenders, []);
  });
});
