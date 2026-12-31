/**
 * The frozen Compact surface, with additions recorded explicitly.
 *
 * **Why it lives here now.** `tests/fixtures/tools/surface.json` in `lib` froze all
 * 370 tools, 22 of them compact. The facade moved into packages, so `lib`'s fixture
 * lost those rows — and a ratchet that loses its subject silently is worse than no
 * ratchet. The rows moved with the tools: `compact/tests/fixtures/surface.json`
 * holds them, and this reads the surface from the two halves' entry builders rather
 * than from a script, because the packages are the surface now.
 *
 * The rule is the one `toolSurface` applies in `lib`: a tool may gain a parameter
 * (a caller that worked still works), but not lose one, and not lose or rename a
 * tool. The count is asserted first, so a fixture that stopped being read cannot
 * make the rest vacuous. One loss is decided (`REMOVED`): `HandlerCreate`'s
 * `program_type` (24.0.0, D2), which SAP ignores on create. Two tools left
 * by decision (24.0.0, D25): `HandlerSearch` and `HandlerWhereUsed`, whose
 * calls are `HandlerSystem`'s `search_object` and `where_used`; the fixture
 * holds `HandlerSystem` in their place. Two more by decision (26.6.0):
 * `HandlerDumpList` and `HandlerDumpView`, whose calls are `HandlerFeed`'s
 * `list` and `view`; the fixture holds `HandlerFeed` in their place. Six
 * more by decision (26.6.0): `HandlerCheckRun` and the five unit-test tools,
 * whose calls are `HandlerTest`'s actions, with the ATC actions and their
 * arguments; the fixture holds `HandlerTest` in their place. Two more by
 * decision (compact regroup, 2026-12-25): `HandlerSystem` and
 * `HandlerRepository`, whose calls are `HandlerSearch`'s actions (the
 * transaction read goes to its group); the fixture holds `HandlerSearch` in
 * their place.
 * Three more by decision (26.6.0, the owner): `HandlerGet`, `HandlerGetPartial`
 * and `HandlerVersionHistory`, whose calls are `HandlerRead`'s, a part each;
 * the fixture holds `HandlerRead` in their place.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { compactBatchEntries } from '../../../lib/compact/batch/group';
import { compactDebugEntries } from '../../../lib/compact/debug/group';
import type { ToolDefinition } from '../../../lib/handlers/interfaces';
import { declaredRequired, listedJson } from '../../helpers/listedJson';
import { repositoryRoot } from '../../helpers/repoRoot';

interface Row {
  group: string;
  name: string;
  inputs: string;
  available_in: string;
}

/** `name*` for a required parameter, `name` for an optional one — the fixture's shape. */
function inputsOf(schema: ToolDefinition['inputSchema']): string {
  const properties = listedJson(schema).properties ?? {};
  const required = new Set(declaredRequired(schema));
  const names = Object.keys(properties).map((name) =>
    required.has(name) ? `${name}*` : name,
  );
  return names.length === 0 ? '(none)' : names.join(', ');
}

describe('the compact tool surface', () => {
  const frozen: Row[] = JSON.parse(
    readFileSync(
      join(
        repositoryRoot(__dirname),
        'compact',
        'tests',
        'fixtures',
        'surface.json',
      ),
      'utf8',
    ),
  );

  const rows = [
    ...compactReadOnlyEntries(),
    // The data tool, opt-in: on the surface, served only when asked for.
    ...compactDataEntries(),
    ...compactModifyEntries(),
    ...compactDebugEntries(),
    ...compactBatchEntries(),
  ].map((entry) => ({
    group: 'compact',
    name: entry.toolDefinition.name,
    inputs: inputsOf(entry.toolDefinition.inputSchema),
    // Rendered exactly as the fixture holds it: sorted, comma and a space, and
    // "all" when a tool declares no restriction — the shape `list-tools.ts` wrote.
    available_in: [
      ...((entry.toolDefinition as { available_in?: readonly string[] })
        .available_in ?? ['all']),
    ]
      .sort()
      .join(', '),
  }));
  // A group served by two halves (HandlerWrite) is one row: its inputs
  // are the halves', each once, in the order they come.
  const current = [...new Set(rows.map((row) => row.name))].map((name) => {
    const halves = rows.filter((row) => row.name === name);
    const [first] = halves;
    assert.ok(first !== undefined);
    const inputs = [
      ...new Set(
        halves.flatMap((row) =>
          row.inputs === '(none)' ? [] : row.inputs.split(', '),
        ),
      ),
    ];
    return {
      ...first,
      inputs: inputs.length === 0 ? '(none)' : inputs.join(', '),
    };
  });

  it('enumerates the whole facade, so the assertions below are not vacuous', () => {
    // 24.2.0: HandlerUnlock is HandlerLock's `action: 'unlock'` (33).
    // 26.1.0: HandlerUpdatePartial (35).
    // 26.6.0: HandlerTransport in place of three transport tools (33),
    // and the repository and version history reads (35).
    // 26.6.0: HandlerFeed in place of HandlerDumpList and HandlerDumpView (34).
    // 26.6.0: HandlerDebug in place of the five debugger tools (30).
    // 26.6.0: HandlerProfile in place of the four profiler tools (27); since
    // 2026-12-27 its runs are HandlerRun's and its traces HandlerRead's.
    // 26.6.0: HandlerTest in place of HandlerCheckRun and the five unit-test
    // tools, one entry in each half (23).
    // Compact regroup: HandlerSearch in place of HandlerSystem and
    // HandlerRepository (22).
    // 26.6.0: HandlerRead in place of HandlerGet, HandlerGetPartial and
    // HandlerVersionHistory (20).
    // 26.6.0: HandlerWrite in place of the ten write tools (11 rows, 10
    // tools: the fixture held a row per half of HandlerTest, `current` one
    // per name).
    // Compact regroup (2026-12-27): HandlerRun in place of HandlerProfile,
    // with HandlerTest's runs; HandlerTest, every action a read, one row (10).
    assert.equal(frozen.length, 10);
    assert.equal(new Set(frozen.map((row) => row.name)).size, 10);
    assert.equal(current.length, 10);
  });

  it('has the same tools', () => {
    assert.deepStrictEqual(
      current.map((row) => row.name).sort(),
      [...new Set(frozen.map((row) => row.name))].sort(),
    );
  });

  /** The parameters a tool lost by decision, by tool. */
  const REMOVED: Readonly<Record<string, readonly string[]>> = {
    // 26.6.0, the owner: HandlerRead reads no PACKAGE contents; a package's
    // objects are HandlerSearch's package_tree (flat), which takes both.
    // 26.6.0, the owner (2027-01-01): a version is named by its object and
    // its number (`version_id…`), not by the address SAP gives it.
    HandlerRead: [
      'package_names',
      'include_descriptions',
      'content_uri',
      'content_uri_from',
      'content_uri_to',
    ],
  };

  /** The parameters that became required by decision, by tool. */
  const TIGHTENED: Readonly<Record<string, readonly string[]>> = {
    // #391, the owner: the data tools' row count is the model's to state.
    HandlerGetData: ['max_rows'],
  };

  /** The parameters no longer required of every call by decision, by tool. */
  const LOOSENED: Readonly<Record<string, readonly string[]>> = {};

  /**
   * One row per name: a tool with a half on each side (HandlerWrite) holds a
   * row per half, and its parameters are those of both.
   */
  const joined = (rows: readonly Row[]): Row[] => {
    const byName = new Map<string, Row>();
    for (const row of rows) {
      const seen = byName.get(row.name);
      byName.set(
        row.name,
        seen === undefined
          ? row
          : {
              ...seen,
              inputs: [...seen.inputs.split(', '), ...row.inputs.split(', ')]
                .filter((input) => input !== '(none)')
                .join(', '),
            },
      );
    }
    return [...byName.values()];
  };

  it('loses no parameter and changes none from optional to required', () => {
    const byName = new Map(joined(frozen).map((row) => [row.name, row]));
    for (const row of joined(current)) {
      const before = byName.get(row.name);
      if (!before) continue;
      const was = before.inputs === '(none)' ? [] : before.inputs.split(', ');
      const now = row.inputs === '(none)' ? [] : row.inputs.split(', ');
      // Every parameter that existed is still there, with the same requiredness.
      assert.deepStrictEqual(
        {
          tool: row.name,
          missing: was.filter(
            (p) =>
              !now.includes(p) &&
              !(REMOVED[row.name] ?? []).includes(p) &&
              !(
                (TIGHTENED[row.name] ?? []).includes(p) && now.includes(`${p}*`)
              ) &&
              !(LOOSENED[row.name] ?? []).some(
                (name) => p === `${name}*` && now.includes(name),
              ),
          ),
        },
        { tool: row.name, missing: [] },
      );
    }
  });

  it('changes no tool availability', () => {
    const byName = new Map(frozen.map((row) => [row.name, row.available_in]));
    for (const row of current) {
      if (!byName.has(row.name)) continue;
      assert.deepStrictEqual(
        { tool: row.name, available: row.available_in },
        {
          tool: row.name,
          available: byName.get(row.name),
        },
      );
    }
  });
});
