/**
 * A class run's console output, live, as the class wrote it: the probe — a
 * class run as a console application — writes `&`, `&&`, `<`, `>`, `"`, `'`,
 * a literal `&amp;` and all of them on one line; the compact
 * `HandlerProfile` `run` (no profiler id) answers each line exactly as written.
 * SAP sends every `&` as `&amp;` and escapes nothing else (measured on
 * premise, 2026-12-14); the server's reading of the run decodes it
 * (`classRunOutput`, `src/lib/strategies/resultSets.ts`), the one reading
 * `RuntimeRunClass` shares (`unit/classRunAmpersands.test.ts`).
 * `RuntimeRunClass` itself is not called here: it is a key of
 * `coverage-debt.json`, and a live call of a key without its ledger row is
 * refused by the coverage guard; its pins and live cases are that debt.
 *
 * The probe is created in the package the coverage suites create in
 * (`ownPackage`), its name read free first and recorded for cleanup before
 * its create; it is deleted after and read absent.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it } from 'node:test';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  liveCall,
  livePrepare,
  liveSuite,
  recordCreated,
} from '../helpers/live';
import {
  member,
  onRequest,
  ownPackage,
  payloadOf,
  succeeded,
} from './ownObjects';

const SUFFIX = randomBytes(2).toString('hex').toUpperCase();
const PROBE = `ZCL_MCP_AMP_${SUFFIX}`;

/** What the probe writes, one `out->write` per line. */
const WRITTEN = [
  'amp=[&]',
  'amp2=[&&]',
  'lt=[<]',
  'gt=[>]',
  'quot=["]',
  "apos=[']",
  'pre=[&amp;]',
  `all=[a & b && c < d > e " f ' g]`,
];

function probeSource(name: string): string {
  const n = name.toLowerCase();
  return [
    `CLASS ${n} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    'ENDCLASS.',
    '',
    `CLASS ${n} IMPLEMENTATION.`,
    '  METHOD if_oo_adt_classrun~main.',
    ...WRITTEN.map((line) => `    out->write( |${line}| ).`),
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/** The output's lines, the empty ones (SAP's trailing line breaks) left out. */
function linesOf(output: unknown): string[] {
  assert.equal(typeof output, 'string', 'the run answers its output as text');
  return String(output)
    .split('\n')
    .filter((line) => line !== '');
}

liveSuite(
  ['onprem', 'cloud'],
  'A class run answers its output as written',
  () => {
    after(async () => {
      await deleteRecorded();
      await expectAbsent({ tool: 'GetClass', args: { class_name: PROBE } });
    });

    it('HandlerProfile run answers &, <, >, " and \' as the class wrote them', async () => {
      await expectNameFree({ tool: 'GetClass', args: { class_name: PROBE } });
      recordCreated('DeleteClass', { class_name: PROBE, ...onRequest() });
      succeeded(
        'CreateClass',
        await livePrepare('CreateClass', {
          class_name: PROBE,
          package_name: ownPackage(),
          description: 'MCP class run output live case',
          ...onRequest(),
        }),
      );
      succeeded(
        'UpdateClass',
        await livePrepare('UpdateClass', {
          class_name: PROBE,
          source_code: probeSource(PROBE),
          activate: true,
          ...onRequest(),
        }),
      );

      const profiled = await liveCall('HandlerProfile', {
        action: 'run',
        target_type: 'CLASS',
        class_name: PROBE,
      });
      const compact = payloadOf(succeeded('HandlerProfile run', profiled));
      assert.deepEqual(linesOf(member(compact, 'output')), WRITTEN);
    });
  },
);
