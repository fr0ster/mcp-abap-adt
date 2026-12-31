/**
 * The platform part of the coverage guard (spec §8, acceptance 2; the
 * fixtures and the key tables: `unit/coverage/coverageLedger.test.ts`): the
 * guard over the repository, whose unit files and live files come from the
 * runner's own selection (`tools/run-tests.mjs --list`, a child process).
 * Every coverage key the binaries serve has a row in
 * `tests/fixtures/tools/coverage-ledger.json` naming a unit file that pins
 * it with `pinCases` and, per system kind that requires it, a live file that
 * calls it with `liveCall` — and nothing else is in the ledger, and no pin
 * or live call stands outside it; the keys still without a row are exactly
 * `coverage-debt.json`'s.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, before, describe, it, mock } from 'node:test';
import {
  listedByTool,
  registryListing,
} from '../../../helpers/registryListing';
import { repositoryRoot } from '../../../helpers/repoRoot';
import { type ServedTool, servedTools } from '../../../helpers/servedTools';
import { assertEquals } from '../../../integration/helpers/liveAssert';
import {
  type Check,
  type CheckInput,
  checkDebt,
  checkLedger,
  type Finding,
  reasonRows,
  repoReader,
} from '../../coverage/ledgerScan';
import { runTool } from '../../runner/toolRuns';

const REPO = repositoryRoot(__dirname);
const LEDGER = path.join(
  REPO,
  'tests',
  'fixtures',
  'tools',
  'coverage-ledger.json',
);
/** The coverage directory in the repository: its data is read from there, never from the build. */
const HERE = path.join(REPO, 'src', '__tests__', 'unit', 'coverage');
const DEBT = path.join(HERE, 'coverage-debt.json');
const INTEGRATION = path.join(REPO, 'src', '__tests__', 'integration');

const readJson = (file: string): unknown =>
  JSON.parse(fs.readFileSync(file, 'utf8'));

/** The source paths the runner selects with `args` (`run-tests.mjs --list`). */
function runnerSelection(args: readonly string[]): string[] {
  const run = runTool('run-tests.mjs', ['--list', ...args]);
  if (run.status !== 0) {
    throw new Error(`run-tests.mjs --list exited ${run.status}: ${run.stderr}`);
  }
  return run.stdout.split('\n').filter((line) => line !== '');
}

/** The test files `npm test` runs: the runner's unit selection. */
const unitDiscovery = (): Set<string> => new Set(runnerSelection([]));

/** The live suites' test files: the runner's selection under the integration tree. */
const integrationFiles = (): string[] =>
  runnerSelection(['--root', INTEGRATION]);

const codes = (findings: readonly Finding[]): Check[] =>
  findings.map((finding) => finding.check);

/** The findings of `checks`, as lines, for a failure that names each. */
const of = (findings: readonly Finding[], ...checks: Check[]): string[] =>
  findings
    .filter((finding) => checks.includes(finding.check))
    .map((finding) => `${finding.check}: ${finding.detail}`);

describe('the coverage ledger guard', () => {
  let served: readonly ServedTool[] = [];
  let discovered = new Set<string>();
  let findings: Finding[] = [];
  let debtFindings: Finding[] = [];

  before(async () => {
    mock.method(console, 'error', () => {});
    served = await servedTools();
    discovered = unitDiscovery();
    const input: CheckInput = {
      served,
      listed: listedByTool(registryListing()),
      ledger: readJson(LEDGER),
      discovered,
      scanned: [...discovered, ...integrationFiles()],
      read: repoReader(REPO),
    };
    findings = checkLedger(input);
    debtFindings = checkDebt(input, readJson(DEBT));
  });

  after(() => {
    mock.restoreAll();
  });

  it('the served list is what the registry declares every binary lists', () => {
    // 24.0.0: GetObjectDraft, one more; BatchBegin, BatchEnd and
    // BatchAnswers left the full sets, three fewer; DebugBatchAnswers, one
    // more; compact HandlerSearch and HandlerWhereUsed left for
    // HandlerSystem (D25), one fewer. A table's technical settings and the
    // text elements: their reads and writes, four more. abapGit, always
    // listed: thirteen full tools and two compact ones, fifteen more.
    // HandlerUnlock is HandlerLock's action unlock: one fewer.
    // The read envelopes' four tools (#392): four more.
    // GetSourcePart (#401): one more.
    // Type groups (24.3.0): eight full tools, eight more. The ABAP keyword
    // documentation (24.3.0): one more.
    // HandlerGetPartial: one more.
    // UpdateSourcePart: one more. HandlerUpdatePartial: one more.
    // The script runs: three full tools and three compact ones, six more.
    // Both resource tools are shared by all sets, two more.
    // ListResources and DiscardResource (26.5.1), shared too: two more.
    // WriteScript (26.5.8), shared too: one more.
    // RunScripts and HandlerScriptRuns (26.6.0): two more.
    // GetDdicFields (26.6.0): one more.
    // FindGuide, ReadGuide, FindTool and FindScript (26.6.0), the launcher's
    // guide tools, every binary lists them: four more.
    // The eleven granular reads (26.6.0): eleven more.
    // HandlerTransport in place of compact's three transport tools
    // (26.6.0): two fewer.
    // HandlerRepository and HandlerVersionHistory (26.6.0): two more.
    // HandlerFeed in place of HandlerDumpList and HandlerDumpView (26.6.0):
    // one fewer.
    // GetLongText (26.6.0): one more.
    // GetApplicationLog (26.6.0): one more.
    // GetProgramVariant (26.6.0): one more.
    // GetAdobeForm (26.6.0): one more.
    // Create/Update/Delete/ActivateAdobeForm (26.6.0): four more.
    // GetIncludesList removed (26.6.0): one fewer.
    // HandlerScript in place of compact's four script-run and three
    // background-run tools (2026-12-26): six fewer.
    // HandlerAbapGit takes HandlerAbapGitGet's reads (2026-12-26): one fewer.
    // HandlerDebug in place of compact's five debugger tools (2026-12-25):
    // four fewer.
    // HandlerSession in place of compact's two leftover-session tools
    // (2026-12-25): two fewer.
    // HandlerTest in place of HandlerCheckRun and compact's five unit-test
    // tools (2026-12-25): five fewer.
    // HandlerSearch in place of HandlerSystem and HandlerRepository
    // (2026-12-25): one fewer.
    // HandlerRead in place of HandlerGet, HandlerGetPartial and
    // HandlerVersionHistory (two fewer), HandlerRun in place of four
    // profile tools (three fewer; their trace reads are HandlerRead's),
    // HandlerWrite in place of ten write tools (nine fewer) (2026-12-27):
    // fourteen fewer.
    // HandlerHelp, compact's guide tools and switch (2026-12-25; core keeps
    // FindGuide, ReadGuide and FindTool): one more.
    // HandlerResource, compact's resource tools (2026-12-27; core keeps its
    // five): one more.
    // GetCdsUnitTest, GetCdsUnitTestStatus and GetCdsUnitTestResult (owner,
    // 2026-12-26): three more.
    // GetAbapGitBranchInfo removed (owner, 2026-12-28): one fewer.
    // GetATCCustomizing, ListCheckVariants, GetATCChecks and
    // GetCheckVariant (2026-12-30): four more.
    // Create/Update/DeleteCheckVariant (2026-12-30): three more.
    assert.equal(new Set(served.map((tool) => tool.name)).size, 359);
    assertEquals(of(findings, 'served-mismatch'), []);
  });

  it("the unit run's files: the runner's selection, no integration or admin file", () => {
    assert.equal(
      discovered.has(
        'src/__tests__/unit/platform/coverage/coverageLedger.test.ts',
      ),
      true,
    );
    assertEquals(
      [...discovered].filter(
        (file) =>
          file.startsWith('src/__tests__/integration/') ||
          file.startsWith('src/__tests__/admin/'),
      ),
      [],
    );
  });

  it('the ledger is a map of key to { unit, live }', () => {
    assertEquals(of(findings, 'ledger-shape'), []);
  });

  it('the required keys without a ledger row are exactly coverage-debt.json: add the tests, or delete the listed keys from it', () => {
    assertEquals(
      of(
        debtFindings,
        'debt-shape',
        'debt-new',
        'debt-covered',
        'debt-removed',
      ),
      [],
    );
  });

  it('every ledger row is a required key', () => {
    assertEquals(of(findings, 'extra-row'), []);
  });

  it('each row names exactly the systems its key requires', () => {
    assertEquals(
      of(
        findings,
        'missing-system',
        'extra-system',
        'reason-empty',
        'reason-not-served',
      ),
      [],
    );
  });

  it('the kinds covered by a reason instead of a live case are exactly these', () => {
    // Adding one is a deliberate change: it is a key served on a system
    // where no live case runs, for the reason stated.
    assertEquals(reasonRows(readJson(LEDGER)), [
      {
        key: 'CheckAbapGitRepo',
        kind: 'onprem',
        reason:
          'on the onprem system named by abapgit.check_repo_fault_system, whose abapGit cannot answer it: ZCL_ABAPGIT_RES_REPO_CHECKS ends in SYNTAX_ERROR (no value for the mandatory IV_SERVICE at L53, measured 2026-11-22); there the live case asserts that refusal whole, 500 with no T100 key, and on any other system it must answer — the ledger cannot name a system, so this row stands for every onprem run',
      },
      {
        key: 'GetATCChecks',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether it serves the ATC setup reads is measured there first',
      },
      {
        key: 'GetATCCustomizing',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether it serves the ATC setup reads is measured there first',
      },
      {
        key: 'GetApplicationLog',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether its SQL read serves BALHDR, BALDAT and T100 is measured there first',
      },
      {
        key: 'GetLongText',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether its SQL read serves STXH and STXL is measured there first',
      },
      {
        key: 'GetProgramVariant',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether its SQL read serves VARID, VARIT and VARI is measured there first',
      },
      {
        key: 'HandlerAbapGit#checks',
        kind: 'onprem',
        reason:
          'on the onprem system named by abapgit.check_repo_fault_system, whose abapGit cannot answer it: ZCL_ABAPGIT_RES_REPO_CHECKS ends in SYNTAX_ERROR (no value for the mandatory IV_SERVICE at L53, measured 2026-11-22); there the live case asserts that refusal whole, 500 with no T100 key, and on any other system it must answer — the ledger cannot name a system, so this row stands for every onprem run',
      },
      {
        key: 'HandlerRead#APPLICATION_LOG#source',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether its SQL read serves BALHDR, BALDAT and T100 is measured there first',
      },
      {
        key: 'HandlerRead#FORM#source',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether its SQL read serves STXH and STXL is measured there first',
      },
      {
        key: 'HandlerRead#LONG_TEXT#source',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether its SQL read serves STXH and STXL is measured there first',
      },
      {
        key: 'HandlerRead#PROGRAM_VARIANT#source',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether its SQL read serves VARID, VARIT and VARI is measured there first',
      },
      {
        key: 'HandlerRead#STANDARD_TEXT#source',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether its SQL read serves STXH and STXL is measured there first',
      },
      {
        key: 'HandlerRead#STYLE#source',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether its SQL read serves STXH and STXL is measured there first',
      },
      {
        key: 'HandlerTest#atc_checks',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether it serves the ATC setup reads is measured there first',
      },
      {
        key: 'HandlerTest#atc_customizing',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether it serves the ATC setup reads is measured there first',
      },
      {
        key: 'HandlerTest#atc_variants',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether it serves the ATC setup reads is measured there first',
      },
      {
        key: 'HandlerTransport#add_object',
        kind: 'cloud',
        reason:
          "the cloud trial has only ZLOCAL packages; SAP records no local object on a request (TRINT_APPEND_TO_COMM_ARRAYS: 'Local object is edited without a request')",
      },
      {
        key: 'HandlerTransport#move_objects',
        kind: 'cloud',
        reason:
          "the cloud trial has only ZLOCAL packages; SAP records no local object on a request (TRINT_APPEND_TO_COMM_ARRAYS: 'Local object is edited without a request')",
      },
      {
        key: 'HandlerTransport#remove_object',
        kind: 'cloud',
        reason:
          "the cloud trial has only ZLOCAL packages; SAP records no local object on a request (TRINT_APPEND_TO_COMM_ARRAYS: 'Local object is edited without a request')",
      },
      {
        key: 'ListCheckVariants',
        kind: 'cloud',
        reason:
          'not measured on ABAP Cloud: the cloud system is not available until January 2027; whether it serves the ATC setup reads is measured there first',
      },
      {
        key: 'RunScripts',
        kind: 'cloud',
        reason:
          'parallel script runs open a SAP connection per session key: covered on premise only',
      },
    ]);
  });

  it('each unit reference is a pinCases row of that key', () => {
    assertEquals(
      of(
        findings,
        'unit-no-pin',
        'rows-not-array',
        'row-not-literal',
        'tool-not-literal',
        'variant-not-literal',
        'args-not-literal',
        'dimension-not-literal',
        'bind-key-field',
        'typeless-part-typed',
        'expected-empty',
        'expected-not-literal',
        'request-not-literal',
        'request-keys',
        'url-not-literal',
        'nothing-sent-without-refusal',
      ),
      [],
    );
  });

  it('each unit reference is a test file the default unit command runs', () => {
    assertEquals(of(findings, 'unit-not-discovered'), []);
  });

  it('each live reference is an awaited liveCall of that key in an it, inside a liveSuite naming the system', () => {
    assertEquals(
      of(
        findings,
        'live-not-integration',
        'live-missing',
        'live-not-awaited',
        'live-not-statement',
        'live-in-hook',
        'live-nested-function',
        'live-outside-suite',
        'suite-systems-not-literal',
      ),
      [],
    );
  });

  it("a delete key's live case awaits expectAbsent or expectCleared on the deleted object", () => {
    assertEquals(
      of(
        findings,
        'delete-no-check',
        'delete-wrong-check',
        'delete-check-other-object',
        'delete-check-wrong-tool',
        'delete-check-wrong-tool',
      ),
      [],
    );
  });

  it('a none row is a tool the spec names as sending nothing', () => {
    assertEquals(of(findings, 'none-not-allowed'), []);
  });

  it('no pinCases row or liveCall in a scanned file lacks a ledger row', () => {
    assertEquals(of(findings, 'orphan'), []);
  });

  it('no registration is skipped', () => {
    assertEquals(of(findings, 'not-executable', 'skipped', 'only'), []);
  });

  it('every finding is one of the checks above', () => {
    const named = new Set<Check>([
      'served-mismatch',
      'ledger-shape',
      'missing-row',
      'extra-row',
      'missing-system',
      'extra-system',
      'unit-no-pin',
      'rows-not-array',
      'row-not-literal',
      'tool-not-literal',
      'variant-not-literal',
      'args-not-literal',
      'dimension-not-literal',
      'bind-key-field',
      'typeless-part-typed',
      'expected-empty',
      'expected-not-literal',
      'request-not-literal',
      'request-keys',
      'url-not-literal',
      'nothing-sent-without-refusal',
      'unit-not-discovered',
      'live-not-integration',
      'live-missing',
      'live-not-awaited',
      'live-not-statement',
      'live-in-hook',
      'live-nested-function',
      'live-outside-suite',
      'suite-systems-not-literal',
      'delete-no-check',
      'delete-wrong-check',
      'delete-check-other-object',
      'none-not-allowed',
      'orphan',
      'not-executable',
      'skipped',
      'only',
    ]);
    assertEquals(
      codes(findings).filter((check) => !named.has(check)),
      [],
    );
  });
});
