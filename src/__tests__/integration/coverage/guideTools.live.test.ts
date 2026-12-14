/**
 * The guide tools, live, on both systems, read only: `FindGuide`,
 * `ReadGuide` and `FindTool` through the server's dispatch
 * (`throughServer`), the server given the resource providers every
 * launcher registers (`launcherResourceProviders`: the guides and the
 * script library) on the run's connection to the system, so each schema
 * and each answer is built from the view of what that system serves.
 *
 * - `FindGuide` with `query: "impact"` finds the change-impact use case;
 * - `ReadGuide` reads it, its text not empty;
 * - `FindTool` with `query: "where used"` finds a where-used tool.
 *
 * None of them sends anything to SAP; nothing is created, changed or
 * deleted.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { liveCall, liveSuite, throughServer } from '../helpers/live';
import { member, payloadOf, succeeded } from './ownObjects';

/** The use case a query of "impact" finds, and ReadGuide reads. */
const CHANGE_IMPACT = 'mcp-abap://guide/usecase/analytics/change-impact';

/** The `matches` of a guide tool's answer. */
function matchesOf(payload: unknown): unknown[] {
  const matches = member(payload, 'matches');
  assert.ok(Array.isArray(matches), JSON.stringify(payload));
  return matches;
}

liveSuite(['onprem', 'cloud'], 'The guide tools', () => {
  describe('through a server with the launcher providers', () => {
    throughServer({ resourceProviders: launcherResourceProviders({}) });

    it('FindGuide finds the change-impact use case by "impact"', async () => {
      const answered = await liveCall('FindGuide', { query: 'impact' });
      const answer = succeeded('FindGuide', answered);
      const found = matchesOf(payloadOf(answer)).find(
        (page) => member(page, 'uri') === CHANGE_IMPACT,
      );
      assert.equal(member(found, 'kind'), 'usecase', answer.text);
    });

    it('ReadGuide reads the change-impact use case', async () => {
      const answered = await liveCall('ReadGuide', { uri: CHANGE_IMPACT });
      const answer = succeeded('ReadGuide', answered);
      const page = payloadOf(answer);
      assert.equal(member(page, 'uri'), CHANGE_IMPACT);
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
  });
});
