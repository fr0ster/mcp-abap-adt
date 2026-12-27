/**
 * The start line (spec §2.3): `none` with nothing configured; else one
 * clause per configured row with its count, the unmatched deny entries named,
 * the strategy named only for the tree strategy. The script-only clause and
 * the model ceiling (script-only spec §5.7).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parsePackageEntry,
  parseRequestEntry,
  parseTableEntry,
} from '../../../lib/access/accessLists';
import {
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../lib/access/deniedActions';
import { accessStartLine } from '../../../lib/access/startLine';

const NAME = 'test';
const denied = (...entries: string[]) =>
  entries.map((entry) => parseDeniedEntry(entry, NAME));
const packages = (...entries: string[]) =>
  entries.map((entry) => parsePackageEntry(entry, NAME));
const scriptOnly = (...entries: string[]) =>
  entries.map((entry) => parseScriptOnlyEntry(entry, NAME));
const none = { denied: [], scriptOnly: [] };

describe('accessStartLine', () => {
  it('nothing configured', () => {
    assert.equal(
      accessStartLine({ deniedActions: [], lists: {} }, none, false),
      '[MCP] Access restrictions: none',
    );
  });

  it('the spec’s line, the tree named', () => {
    assert.equal(
      accessStartLine(
        {
          deniedActions: denied(
            'DeleteClass',
            'Delete*',
            'HandlerBatch.end',
            'DebugStep',
          ),
          lists: {
            allowedPackages: packages('ZFOO', 'Z*', 'ZBAR/**'),
            allowedRequests: [
              parseRequestEntry('A4HK*', NAME),
              parseRequestEntry('B4HK1', NAME),
            ],
          },
        },
        { denied: ['DebugStep'], scriptOnly: [] },
        true,
      ),
      '[MCP] Access restrictions: deny-actions 4 (matching nothing here: DebugStep), allowed-packages 3 (package tree read), allowed-requests 2',
    );
  });

  it('the call of 26.5: the unmatched deny entries as a list', () => {
    const restrictions = {
      deniedActions: denied('DeleteClass', 'DebugStep'),
      lists: { allowedPackages: packages('ZFOO') },
    };
    assert.equal(
      accessStartLine(restrictions, ['DebugStep'], true),
      '[MCP] Access restrictions: deny-actions 2 (matching nothing here: DebugStep), allowed-packages 1 (package tree read)',
    );
    assert.equal(
      accessStartLine(restrictions, ['DebugStep'], true),
      accessStartLine(
        restrictions,
        { denied: ['DebugStep'], scriptOnly: [] },
        true,
      ),
    );
  });

  it('the simple strategy carries no strategy words', () => {
    assert.equal(
      accessStartLine(
        {
          deniedActions: [],
          lists: { allowedPackages: packages('ZFOO', 'Z*') },
        },
        none,
        false,
      ),
      '[MCP] Access restrictions: allowed-packages 2',
    );
  });

  it('the table lists', () => {
    const tables = [
      parseTableEntry('MARA', NAME),
      parseTableEntry('ZT*', NAME),
    ];
    assert.equal(
      accessStartLine(
        { deniedActions: [], lists: { deniedTables: tables } },
        none,
        false,
      ),
      '[MCP] Access restrictions: denied-tables 2',
    );
    assert.equal(
      accessStartLine(
        { deniedActions: [], lists: { allowedTables: tables } },
        none,
        false,
      ),
      '[MCP] Access restrictions: allowed-tables 2',
    );
  });

  it('script-only clause', () => {
    assert.equal(
      accessStartLine(
        {
          deniedActions: denied('DeleteClass'),
          scriptOnlyActions: scriptOnly('GetFoo', 'SessionTool', 'Debug*'),
          lists: { allowedRequests: [parseRequestEntry('A4HK*', NAME)] },
        },
        { denied: [], scriptOnly: ['GetFoo'] },
        false,
        { closedForEveryone: 2, ceiling: undefined },
      ),
      '[MCP] Access restrictions: deny-actions 1, script-only-actions 3 (matching nothing here: GetFoo; closed for everyone: 2), allowed-requests 1',
    );
  });

  it('script-only clause: the actions closed for everyone are named', () => {
    assert.equal(
      accessStartLine(
        {
          deniedActions: [],
          scriptOnlyActions: scriptOnly('HandlerDebug', 'SessionTool'),
          lists: {},
        },
        none,
        false,
        {
          closedForEveryone: 1,
          closedActions: ['HandlerDebug.batch_begin', 'HandlerDebug.batch_end'],
          ceiling: undefined,
        },
      ),
      '[MCP] Access restrictions: script-only-actions 2 (closed for everyone: 1, HandlerDebug.batch_begin, HandlerDebug.batch_end)',
    );
    assert.equal(
      accessStartLine(
        {
          deniedActions: [],
          scriptOnlyActions: scriptOnly('HandlerDebug.batch_end'),
          lists: {},
        },
        none,
        false,
        {
          closedForEveryone: 0,
          closedActions: ['HandlerDebug.batch_end'],
          ceiling: undefined,
        },
      ),
      '[MCP] Access restrictions: script-only-actions 1 (closed for everyone: HandlerDebug.batch_end)',
    );
  });

  it('script-only clause, nothing to name', () => {
    assert.equal(
      accessStartLine(
        {
          deniedActions: [],
          scriptOnlyActions: scriptOnly('GetClass', 'UpdateClass'),
          lists: {},
        },
        none,
        false,
        { closedForEveryone: 0, ceiling: undefined },
      ),
      '[MCP] Access restrictions: script-only-actions 2',
    );
  });

  it('ceiling clause', () => {
    assert.equal(
      accessStartLine({ deniedActions: [], lists: {} }, none, false, {
        closedForEveryone: 0,
        ceiling: 9,
      }),
      '[MCP] Access restrictions: model ceiling 9',
    );
  });
});
