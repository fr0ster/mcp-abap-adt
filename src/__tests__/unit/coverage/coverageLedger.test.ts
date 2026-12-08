/**
 * The coverage guard (spec §8, acceptance 2): every coverage key the
 * binaries serve has a row in `tests/fixtures/tools/coverage-ledger.json`
 * naming a unit file that pins it with `pinCases` and, per system kind that
 * requires it, a live file that calls it with `liveCall` — and nothing else
 * is in the ledger, and no pin or live call stands outside it.
 *
 * A ratchet by the owner's decision (O1): the keys still without a ledger
 * row are exactly the keys `coverage-debt.json` lists. A key missing but not
 * listed fails, and so does a listed key that is covered or no longer
 * served: the list only shrinks, to empty when the last family lands.
 *
 * The served list is read as a client reads it (`servedTools()`), and is
 * first compared with `listed-schemas.json`: an empty or partial list cannot
 * make the guard pass. The unit files `npm test` runs, and the live files
 * scanned beside them, come from the runner's own selection
 * (`tools/run-tests.mjs --list`, a child process): no pattern of ours is
 * evaluated. Files are read with the TypeScript compiler API
 * (`ledgerScan.ts`).
 *
 * Each check is load-bearing: one fixture per refusal under
 * `__fixtures__/coverage/` is refused by its own check alone, and `clean`
 * by none; under `__fixtures__/coverage-debt/` likewise for the ratchet,
 * `equal` refused by none.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, describe, it, mock } from 'node:test';
import { compactModifyEntries } from '../../../../compact-modify/src/group';
import { PART_TYPES } from '../../../handlers/common/low/handleUpdateUnderLock';
import { declareSystemKind } from '../../../lib/systemKind';
import { recordingConnection } from '../../helpers/recordingConnection';
import { repositoryRoot } from '../../helpers/repoRoot';
import { type ServedTool, servedTools } from '../../helpers/servedTools';
import { toolAnswer } from '../../helpers/toolAnswer';
import { assertEquals } from '../../integration/helpers/liveAssert';
import { runTool } from '../runner/toolRuns';
import {
  INCLUDE_PARTS,
  LISTED_SCHEMAS,
  requiredKeys,
  schemaEnums,
} from './coverageKeys';
import {
  type Check,
  type CheckInput,
  checkDebt,
  checkLedger,
  type Finding,
  reasonRows,
  repoReader,
  scanLiveText,
  scanUnitText,
} from './ledgerScan';

const REPO = repositoryRoot(__dirname);
const LEDGER = path.join(
  REPO,
  'tests',
  'fixtures',
  'tools',
  'coverage-ledger.json',
);
/** This directory in the repository: its data is read from there, never from the build. */
const HERE = path.join(REPO, 'src', '__tests__', 'unit', 'coverage');
const DEBT = path.join(HERE, 'coverage-debt.json');
const FIXTURES = path.join(HERE, '__fixtures__', 'coverage');
const DEBT_FIXTURES = path.join(HERE, '__fixtures__', 'coverage-debt');
const INTEGRATION = path.join(REPO, 'src', '__tests__', 'integration');

const readJson = (file: string): unknown =>
  JSON.parse(fs.readFileSync(file, 'utf8'));

/** A JSON value's member, read by shape. */
function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && key in value
    ? Reflect.get(value, key)
    : undefined;
}

const repoPath = (full: string): string =>
  path.relative(REPO, full).split(path.sep).join('/');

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
      listed: member(readJson(LISTED_SCHEMAS), 'schemas'),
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

  it('the served list is the listed-schema fixture', () => {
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
    assert.equal(new Set(served.map((tool) => tool.name)).size, 357);
    assertEquals(of(findings, 'served-mismatch'), []);
  });

  it("the unit run's files: the runner's selection, no integration or admin file", () => {
    assert.equal(
      discovered.has('src/__tests__/unit/coverage/coverageLedger.test.ts'),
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
        key: 'HandlerAbapGitGet#checks',
        kind: 'onprem',
        reason:
          'on the onprem system named by abapgit.check_repo_fault_system, whose abapGit cannot answer it: ZCL_ABAPGIT_RES_REPO_CHECKS ends in SYNTAX_ERROR (no value for the mandatory IV_SERVICE at L53, measured 2026-11-22); there the live case asserts that refusal whole, 500 with no T100 key, and on any other system it must answer — the ledger cannot name a system, so this row stands for every onprem run',
      },
      {
        key: 'HandlerActivate#PROGRAM_TEXT_ELEMENTS',
        kind: 'cloud',
        reason:
          "ABAP Cloud holds no program of the customer's: its text elements are never written there, so none is left inactive to activate",
      },
      {
        key: 'HandlerTransportMoveObjects',
        kind: 'cloud',
        reason:
          "the cloud trial has only ZLOCAL packages; SAP records no local object on a request (TRINT_APPEND_TO_COMM_ARRAYS: 'Local object is edited without a request')",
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

/** A fixture case under `dir`: the base inputs with the case's own overrides. */
function fixtureInput(
  name: string,
  dir: string = FIXTURES,
): { input: CheckInput; expect: Check[]; spec: unknown } {
  const base = readJson(path.join(FIXTURES, 'base', 'base.json'));
  const spec = readJson(path.join(dir, name, 'case.json'));
  const pick = (key: string): unknown => member(spec, key) ?? member(base, key);
  const files = new Map<string, string>();
  for (const [from, source] of [
    [path.join(FIXTURES, 'base'), member(base, 'files')],
    [path.join(dir, name), member(spec, 'files')],
  ] as const) {
    if (typeof source !== 'object' || source === null) continue;
    for (const [repo, file] of Object.entries(source)) {
      if (typeof file === 'string') {
        files.set(repo, path.join(from, file));
      }
    }
  }
  const strings = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((each): each is string => typeof each === 'string')
      : [];
  const expected = member(spec, 'expect');
  const servedValue = pick('served');
  return {
    input: {
      served: Array.isArray(servedValue)
        ? servedValue.flatMap((tool): ServedTool[] => {
            const toolName = member(tool, 'name');
            const variant = member(tool, 'variant');
            const binary = member(tool, 'binary');
            const schema = member(tool, 'schema');
            return typeof toolName === 'string' &&
              (variant === 'onprem' || variant === 'cloud') &&
              typeof binary === 'string' &&
              typeof schema === 'object' &&
              schema !== null
              ? [
                  {
                    name: toolName,
                    variant,
                    binary,
                    schema: { type: 'object', ...schema },
                  },
                ]
              : [];
          })
        : [],
      listed: pick('listed'),
      ledger: pick('ledger'),
      discovered: new Set(strings(pick('discovered'))),
      scanned: [...files.keys()],
      read: (repo) => {
        const file = files.get(repo);
        return file === undefined ? undefined : fs.readFileSync(file, 'utf8');
      },
    },
    expect: typeof expected === 'string' ? [checkNamed(expected)] : [],
    spec,
  };
}

/** A fixture's expected check, as the case names it. */
function checkNamed(name: string): Check {
  const known: readonly Check[] = [
    'served-mismatch',
    'missing-row',
    'extra-row',
    'missing-system',
    'extra-system',
    'reason-empty',
    'reason-not-served',
    'unit-not-discovered',
    'unit-no-pin',
    'live-not-integration',
    'live-missing',
    'orphan',
    'not-executable',
    'skipped',
    'only',
    'skip-option',
    'todo-option',
    'only-option',
    'concurrency-option',
    'context-skip',
    'context-todo',
    'runner-renamed',
    'bind-key-field',
    'typeless-part-typed',
    'expected-empty',
    'request-not-literal',
    'request-keys',
    'url-not-literal',
    'none-not-allowed',
    'live-not-awaited',
    'live-in-hook',
    'live-nested-function',
    'live-outside-suite',
    'delete-no-check',
    'delete-wrong-check',
    'delete-check-other-object',
    'delete-check-wrong-tool',
    'debt-shape',
    'debt-new',
    'debt-covered',
    'debt-removed',
  ];
  const found = known.find((check) => check === name);
  if (found === undefined) throw new Error(`no check is named ${name}`);
  return found;
}

const CASES = fs
  .readdirSync(FIXTURES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== 'base')
  .map((entry) => entry.name)
  .sort();

describe('each refusal fixture is refused by its own check alone', () => {
  it('there is a clean fixture and a refused one per check named in the spec', () => {
    assert.ok(CASES.includes('clean'));
    assert.ok(CASES.length > 40);
  });

  for (const name of CASES) {
    it(name, () => {
      const { input, expect: expected } = fixtureInput(name);
      const found = checkLedger(input);
      assertEquals(
        { name, checks: [...new Set(codes(found))] },
        {
          name,
          checks: expected,
        },
      );
      if (expected.length > 0) assert.ok(found.length > 0);
    });
  }
});

const DEBT_CASES = fs
  .readdirSync(DEBT_FIXTURES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

describe('each ratchet fixture is refused by its own check alone', () => {
  it('there is an equal fixture and one per way the debt can drift', () => {
    assertEquals(DEBT_CASES, [
      'covered-listed',
      'equal',
      'new-missing',
      'removed',
      'repeated',
    ]);
  });

  for (const name of DEBT_CASES) {
    it(name, () => {
      const {
        input,
        expect: expected,
        spec,
      } = fixtureInput(name, DEBT_FIXTURES);
      // The ledger checks find nothing but the keys without a row.
      assertEquals(
        codes(checkLedger(input)).filter((check) => check !== 'missing-row'),
        [],
      );
      const found = checkDebt(input, member(spec, 'debt'));
      assertEquals(
        { name, checks: [...new Set(codes(found))] },
        {
          name,
          checks: expected,
        },
      );
    });
  }
});

describe('the declared key tables', () => {
  /** The onprem listing of a compact tool in the listed-schema fixture. */
  function onpremEnums(tool: string) {
    const listed = member(member(readJson(LISTED_SCHEMAS), 'schemas'), tool);
    const onprem = Array.isArray(listed)
      ? listed.find((each) => {
          const by = member(each, 'listedBy');
          return (
            Array.isArray(by) && by.includes('onprem mcp-abap-adt-compact')
          );
        })
      : undefined;
    return schemaEnums(member(onprem, 'value'));
  }

  it('every HandlerUpdate combination outside the table is refused', async () => {
    const entry = compactModifyEntries().find(
      (each) => each.toolDefinition.name === 'HandlerUpdate',
    );
    if (entry === undefined) throw new Error('HandlerUpdate is not served');
    const enums = onpremEnums('HandlerUpdate');
    const types = enums.get('object_type') ?? [];
    const parts = enums.get('part') ?? [];
    assert.ok(types.length > 10);
    assertEquals(parts, [...INCLUDE_PARTS]);
    const keys = requiredKeys([
      {
        name: 'HandlerUpdate',
        variant: 'onprem',
        binary: 'mcp-abap-adt-compact',
        schema: {
          type: 'object',
          properties: { object_type: { enum: types }, part: { enum: parts } },
        },
      },
    ]);
    let refused = 0;
    for (const type of types) {
      for (const part of parts) {
        if (keys.has(`HandlerUpdate#${type}#${part}`)) continue;
        const connection = recordingConnection();
        declareSystemKind(connection, 'onprem');
        const answer = toolAnswer(
          await entry.call(
            { connection },
            { object_type: type, part, lock_handle: 'LOCK_HANDLE' },
          ),
        );
        assertEquals(
          {
            type,
            part,
            isError: answer.isError,
            requests: connection.requests,
          },
          {
            type,
            part,
            isError: true,
            requests: [],
          },
        );
        assert.ok(
          answer.content[0]?.text.includes(
            `part is taken only by ${PART_TYPES.join(', ')} (${INCLUDE_PARTS.join(' or ')}); leave it out for ${type}`,
          ),
        );
        refused += 1;
      }
    }
    assert.equal(refused, (types.length - PART_TYPES.length) * parts.length);
  });
});
