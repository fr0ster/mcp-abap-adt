/**
 * The guide tools, pinned (spec §8, "Pinned"): `FindGuide`, `ReadGuide`
 * `FindTool` and `FindScript`, on each variant, through the server's dispatch
 * (`pinServer` given the resource providers every launcher registers,
 * `launcher-providers`: the guides and the script library). Each answers
 * from the providers through the resource port and sends nothing to SAP:
 * no SAP user is resolved for them. What each answers in detail is
 * asserted by `guides/src/__tests__/guideTools.test.ts`.
 */

import assert from 'node:assert/strict';
import { after, before, describe } from 'node:test';
import { type McpResult, pinCases } from '../../helpers/pinCases';

/** The workaround a query of "run sequence" finds, and ReadGuide reads. */
const RUN_SEQUENCE = 'mcp-abap://guide/workaround/run-sequence';

/**
 * `SAP_SYSTEM_TYPE` stated as `variant` for the enclosing describe's
 * cases, and restored after them.
 */
function statedAs(variant: 'onprem' | 'cloud'): void {
  let previous: string | undefined;
  before(() => {
    previous = process.env.SAP_SYSTEM_TYPE;
    process.env.SAP_SYSTEM_TYPE = variant;
  });
  after(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });
}

/** A guide tool's JSON answer. */
function payloadOf(answer: McpResult): Record<string, unknown> {
  return JSON.parse(answer.content[0]?.text ?? '{}');
}

/** The `matches` of an answer, each a record. */
function matchesOf(answer: McpResult): Record<string, unknown>[] {
  const matches = payloadOf(answer).matches;
  assert.ok(Array.isArray(matches), JSON.stringify(payloadOf(answer)));
  return matches;
}

/** FindGuide with "run sequence": the run-sequence workaround among its matches. */
function foundRunSequence(answer: McpResult): void {
  const found = matchesOf(answer).find((page) => page.uri === RUN_SEQUENCE);
  assert.equal(found?.kind, 'workaround');
}

/** ReadGuide of the run-sequence workaround: its text. */
function readRunSequence(answer: McpResult): void {
  const payload = payloadOf(answer);
  assert.equal(payload.uri, RUN_SEQUENCE);
  assert.equal(payload.kind, 'workaround');
  assert.ok(typeof payload.text === 'string' && payload.text.length > 0);
}

/** FindTool with "where used": a tool whose name says so. */
function foundWhereUsed(answer: McpResult): void {
  const names = matchesOf(answer).map((card) => String(card.name));
  assert.ok(
    names.some((name) => name.includes('WhereUsed')),
    names.join(', '),
  );
}

/** FindScript with "where used": the script that builds the table of uses. */
function foundImpact(answer: McpResult): void {
  const { scripts } = payloadOf(answer);
  assert.ok(Array.isArray(scripts));
  assert.ok(
    scripts.some(
      (script) => script.uri === 'mcp-abap://library/analysis/impact.js',
    ),
    JSON.stringify(scripts),
  );
}

describe('onprem', () => {
  statedAs('onprem');
  pinCases([
    {
      tool: 'FindGuide',
      variant: 'onprem',
      stand: 'server',
      setup: 'launcher-providers',
      args: { query: 'run sequence' },
      expected: 'none',
      ran: foundRunSequence,
    },
    {
      tool: 'ReadGuide',
      variant: 'onprem',
      stand: 'server',
      setup: 'launcher-providers',
      args: { uri: RUN_SEQUENCE },
      expected: 'none',
      ran: readRunSequence,
    },
    {
      tool: 'FindTool',
      variant: 'onprem',
      stand: 'server',
      setup: 'launcher-providers',
      args: { query: 'where used' },
      expected: 'none',
      ran: foundWhereUsed,
    },
    {
      tool: 'FindScript',
      variant: 'onprem',
      stand: 'server',
      setup: 'launcher-providers',
      args: { query: 'where used' },
      expected: 'none',
      ran: foundImpact,
    },
  ]);
});

describe('cloud', () => {
  statedAs('cloud');
  pinCases([
    {
      tool: 'FindGuide',
      variant: 'cloud',
      stand: 'server',
      setup: 'launcher-providers',
      args: { query: 'run sequence' },
      expected: 'none',
      ran: foundRunSequence,
    },
    {
      tool: 'ReadGuide',
      variant: 'cloud',
      stand: 'server',
      setup: 'launcher-providers',
      args: { uri: RUN_SEQUENCE },
      expected: 'none',
      ran: readRunSequence,
    },
    {
      tool: 'FindTool',
      variant: 'cloud',
      stand: 'server',
      setup: 'launcher-providers',
      args: { query: 'where used' },
      expected: 'none',
      ran: foundWhereUsed,
    },
    {
      tool: 'FindScript',
      variant: 'cloud',
      stand: 'server',
      setup: 'launcher-providers',
      args: { query: 'where used' },
      expected: 'none',
      ran: foundImpact,
    },
  ]);
});
