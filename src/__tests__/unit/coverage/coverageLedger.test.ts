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
 * first compared with what the registry declares every binary lists
 * (`registryListing`): an empty or partial list cannot make the guard pass. The unit files `npm test` runs, and the live files
 * scanned beside them, come from the runner's own selection
 * (`tools/run-tests.mjs --list`, a child process): no pattern of ours is
 * evaluated. Files are read with the TypeScript compiler API
 * (`ledgerScan.ts`). The guard over the repository, with its child process,
 * is the platform part: `unit/platform/coverage/coverageLedger.test.ts`;
 * here, its fixtures and the key tables.
 *
 * Each check is load-bearing: one fixture per refusal under
 * `__fixtures__/coverage/` is refused by its own check alone, and `clean`
 * by none; under `__fixtures__/coverage-debt/` likewise for the ratchet,
 * `equal` refused by none.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { compactModifyEntries } from '../../../../compact-modify/src/group';
import {
  PART_TYPES,
  UPDATE_PARTS,
} from '../../../handlers/common/low/handleUpdateUnderLock';
import { isMessageClassType } from '../../../lib/compact/compactObjectTypes';
import { writeTypesOf } from '../../../lib/compact/write/definitions';
import { HeldLocks } from '../../../lib/state/heldLocks';
import { declareSystemKind } from '../../../lib/systemKind';
import { listedJson } from '../../helpers/listedJson';
import { recordingConnection } from '../../helpers/recordingConnection';
import { registryListing } from '../../helpers/registryListing';
import { repositoryRoot } from '../../helpers/repoRoot';
import { type ServedTool, startOf, toolSets } from '../../helpers/servedTools';
import { toolAnswer } from '../../helpers/toolAnswer';
import { assertEquals } from '../../integration/helpers/liveAssert';
import { requiredKeys, schemaEnums, UPDATE_PART_NAMES } from './coverageKeys';
import {
  type Check,
  type CheckInput,
  checkDebt,
  checkLedger,
  type Finding,
} from './ledgerScan';

const REPO = repositoryRoot(__dirname);
/** This directory in the repository: its data is read from there, never from the build. */
const HERE = path.join(REPO, 'src', '__tests__', 'unit', 'coverage');
const FIXTURES = path.join(HERE, '__fixtures__', 'coverage');
const DEBT_FIXTURES = path.join(HERE, '__fixtures__', 'coverage-debt');

const readJson = (file: string): unknown =>
  JSON.parse(fs.readFileSync(file, 'utf8'));

/** A JSON value's member, read by shape. */
function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && key in value
    ? Reflect.get(value, key)
    : undefined;
}

const codes = (findings: readonly Finding[]): Check[] =>
  findings.map((finding) => finding.check);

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

/** Compact's whole set, as the listing names the start. */
const COMPACT_START = startOf('stdio', toolSets.stdio.compact);

describe('the declared key tables', () => {
  /** The onprem listing of a compact tool, as the registry declares it. */
  function onpremEnums(tool: string) {
    const onprem = registryListing().find(
      (each) =>
        each.name === tool &&
        each.systemType === 'onprem' &&
        each.bin === COMPACT_START,
    );
    return schemaEnums(
      onprem === undefined ? undefined : listedJson(onprem.inputSchema),
    );
  }

  it('every HandlerWrite update combination outside the table is refused', async () => {
    const entry = compactModifyEntries().find(
      (each) => each.toolDefinition.name === 'HandlerWrite',
    );
    if (entry === undefined) throw new Error('HandlerWrite is not served');
    const enums = onpremEnums('HandlerWrite');
    // The types update takes: a type of another action alone is refused as
    // a type, whatever its part.
    const updated = writeTypesOf('update', 'onprem');
    const types = (enums.get('object_type') ?? []).filter((type) =>
      updated.some((each) => each === type),
    );
    // part edits is the partial update: it writes the edits given, of any
    // type with a source, not a part of `UPDATE_PARTS`.
    const parts = (enums.get('part') ?? []).filter((part) => part !== 'edits');
    assert.ok(types.length > 10);
    assertEquals([...parts].sort(), [...UPDATE_PART_NAMES].sort());
    // The ledger still keys the update rows `HandlerUpdate#<type>[#<part>]`.
    const keys = requiredKeys([
      {
        name: 'HandlerUpdate',
        variant: 'onprem',
        binary: COMPACT_START,
        schema: {
          type: 'object',
          properties: { object_type: { enum: types }, part: { enum: parts } },
        },
      },
    ]);
    let refused = 0;
    let defaulted = 0;
    for (const type of types) {
      for (const part of parts) {
        if (keys.has(`HandlerUpdate#${type}#${part}`)) continue;
        // part source is every type's default: a type of one content takes
        // it as given none.
        if (part === 'source' && !PART_TYPES.some((each) => each === type)) {
          defaulted += 1;
          continue;
        }
        const connection = recordingConnection();
        declareSystemKind(connection, 'onprem');
        // The handle is held here, so the refusal is the part's.
        const heldLocks = new HeldLocks();
        heldLocks.hold('LOCK_HANDLE');
        const call = async () =>
          entry.call(
            { connection, heldLocks },
            {
              action: 'update',
              object_type: type,
              object_name: 'OBJ_A',
              part,
              ...(!isMessageClassType(type) && {
                lock_handle: 'LOCK_HANDLE',
              }),
            },
          );
        // A type that writes parts answers another part an error of its
        // own words; any other type's schema refuses the argument.
        const taker = PART_TYPES.find((each) => each === type);
        if (taker === undefined) {
          // Refused by the schema or answered refused: either way it names
          // part, and nothing is sent.
          const said = await call().then(
            (answer) => {
              assert.equal(answer.isError, true, JSON.stringify(answer));
              return JSON.stringify(answer);
            },
            (error: Error) => error.message,
          );
          assert.ok(said.includes('part'), `${type}: ${said}`);
        } else {
          const answer = JSON.stringify(await call());
          assert.ok(
            answer.includes(
              `part is ${UPDATE_PARTS[taker].join(' or ')} for ${type}, not ${part}`,
            ),
            answer,
          );
        }
        assert.deepEqual(connection.requests, []);
        refused += 1;
      }
    }
    const written = PART_TYPES.reduce(
      (sum, type) => sum + UPDATE_PARTS[type].length,
      0,
    );
    assert.equal(refused, types.length * parts.length - written - defaulted);
  });
});
