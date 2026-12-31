/**
 * The guide tools, live, on both systems, read only: `FindGuide`,
 * `ReadGuide`, `FindTool` and `FindScript` through the server's dispatch
 * (`throughServer`), the server given the resource providers every
 * launcher registers (`launcherResourceProviders`: the guides and the
 * script library) on the run's connection to the system, so each schema
 * and each answer is built from the view of what that system serves.
 *
 * - `FindGuide` with `query: "run sequence"` finds the run-sequence workaround;
 * - `ReadGuide` reads it, its text not empty;
 * - `FindTool` with `query: "where used"` finds a where-used tool;
 * - `FindScript` lists the ready scripts, the one for the uses among them.
 *
 * - compact's `HandlerHelp`, through a compact server with the same
 *   providers: `find_guide`, `read_guide` and `find_tool` the same, and
 *   `HandlerScript` `find` as `FindScript`, the script for the uses found.
 *
 * None of them sends anything to SAP; nothing is created, changed or
 * deleted.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compactToolSet } from '../../../../compact/src/launcher';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { pinScriptRunner } from '../../helpers/pinServer';
import { liveCall, liveSuite, throughServer } from '../helpers/live';
import { member, payloadOf, succeeded } from './ownObjects';

/** The workaround a query of "run sequence" finds, and ReadGuide reads. */
const RUN_SEQUENCE = 'mcp-abap://guide/workaround/run-sequence';

/** The `matches` of a guide tool's answer. */
function matchesOf(payload: unknown): unknown[] {
  const matches = member(payload, 'matches');
  assert.ok(Array.isArray(matches), JSON.stringify(payload));
  return matches;
}

liveSuite(['onprem', 'cloud'], 'The guide tools', () => {
  describe('through a server with the launcher providers', () => {
    throughServer({
      resourceProviders: launcherResourceProviders({}),
      scriptRunner: pinScriptRunner,
    });

    it('FindGuide finds the run-sequence workaround by "run sequence"', async () => {
      const answered = await liveCall('FindGuide', { query: 'run sequence' });
      const answer = succeeded('FindGuide', answered);
      const found = matchesOf(payloadOf(answer)).find(
        (page) => member(page, 'uri') === RUN_SEQUENCE,
      );
      assert.equal(member(found, 'kind'), 'workaround', answer.text);
    });

    it('ReadGuide reads the run-sequence workaround', async () => {
      const answered = await liveCall('ReadGuide', { uri: RUN_SEQUENCE });
      const answer = succeeded('ReadGuide', answered);
      const page = payloadOf(answer);
      assert.equal(member(page, 'uri'), RUN_SEQUENCE);
      const text = member(page, 'text');
      assert.ok(typeof text === 'string' && text.length > 0, answer.text);
    });

    it('FindTool finds a where-used tool by "where used"', async () => {
      const answered = await liveCall('FindTool', { query: 'where used' });
      const answer = succeeded('FindTool', answered);
      const names = matchesOf(payloadOf(answer)).map((card) =>
        String(member(card, 'name')),
      );
      assert.ok(
        names.some((name) => name.includes('WhereUsed')),
        names.join(', '),
      );
    });

    it('FindScript lists the ready scripts', async () => {
      const answered = await liveCall('FindScript', { limit: 100 });
      const answer = succeeded('FindScript', answered);
      const scripts = member(payloadOf(answer), 'scripts');
      assert.ok(Array.isArray(scripts), answer.text);
      assert.ok(
        scripts.some(
          (script) =>
            member(script, 'uri') ===
            'mcp-abap://library/analysis/where-used.js',
        ),
        answer.text,
      );
    });
  });

  describe('through a compact server with the launcher providers', () => {
    throughServer({
      resourceProviders: launcherResourceProviders({}),
      scriptRunner: pinScriptRunner,
      toolSets: [compactToolSet],
      toolSetKind: 'compact',
    });

    it('HandlerHelp find_guide finds the run-sequence workaround', async () => {
      const answered = await liveCall('HandlerHelp', {
        action: 'find_guide',
        query: 'run sequence',
      });
      const answer = succeeded('HandlerHelp', answered);
      const found = matchesOf(payloadOf(answer)).find(
        (page) => member(page, 'uri') === RUN_SEQUENCE,
      );
      assert.equal(member(found, 'kind'), 'workaround', answer.text);
    });

    it('HandlerHelp read_guide reads the run-sequence workaround', async () => {
      const answered = await liveCall('HandlerHelp', {
        action: 'read_guide',
        uri: RUN_SEQUENCE,
      });
      const answer = succeeded('HandlerHelp', answered);
      const text = member(payloadOf(answer), 'text');
      assert.ok(typeof text === 'string' && text.length > 0, answer.text);
    });

    it('HandlerHelp find_tool finds compact search by "where used"', async () => {
      const answered = await liveCall('HandlerHelp', {
        action: 'find_tool',
        query: 'where used',
      });
      const answer = succeeded('HandlerHelp', answered);
      const names = matchesOf(payloadOf(answer)).map((card) =>
        String(member(card, 'name')),
      );
      assert.ok(names.includes('HandlerSearch'), names.join(', '));
    });

    it('HandlerScript find finds the script for the uses', async () => {
      const answered = await liveCall('HandlerScript', {
        action: 'find',
        query: 'where used',
      });
      const answer = succeeded('HandlerScript', answered);
      const scripts = member(payloadOf(answer), 'scripts');
      assert.ok(Array.isArray(scripts), answer.text);
      assert.ok(
        scripts.some(
          (script) =>
            member(script, 'uri') ===
            'mcp-abap://library/analysis/where-used.js',
        ),
        answer.text,
      );
    });
  });
});
