/**
 * No compact listing names a tool compact no longer serves (compact regroup,
 * spec §7, G4): every word of every tool's description and input schema, as
 * the compact starts list them (every profile, set and system kind, the data
 * tools on), is read by plain code and compared whole with the former
 * compact names. A text that sends the model to a former name sends it to a
 * tool that does not exist (the HandlerTransport position texts once named
 * HandlerGet).
 */

import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { compactToolSetsOf } from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { listed } from '../../helpers/listedTools';

const PROFILES = [
  'full',
  'tiny',
  'read-code',
  'model',
  'changes',
  'quality',
  'support',
  'debug',
  'development',
];
const SETS = ['ro', 'rw'] as const;
const KINDS = ['onprem', 'cloud'] as const;

const compactSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});

let standIn: AdtStandIn;
const savedEnv = { ...process.env };

before(async () => {
  standIn = await adtStandIn();
});
after(async () => {
  await standIn.close();
});
beforeEach(() => {
  resetProcessLatchForTests();
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('SAP_') || name.startsWith('MCP_')) {
      delete process.env[name];
    }
  }
});
afterEach(() => {
  process.env = { ...savedEnv };
});

/** The compact tools gone in the regroup, and the core names compact serves as group actions. */
const FORMER = new Set([
  'HandlerGet',
  'HandlerGetPartial',
  'HandlerVersionHistory',
  'HandlerTransportCreate',
  'HandlerTransportMoveObjects',
  'HandlerTransportSortAndCompress',
  'HandlerDumpList',
  'HandlerDumpView',
  'HandlerScriptRun',
  'HandlerScriptRuns',
  'HandlerScriptGet',
  'HandlerScriptStop',
  'HandlerBackgroundRunGet',
  'HandlerBackgroundRunList',
  'HandlerBackgroundRunDiscard',
  'HandlerAbapGitGet',
  'HandlerProfileList',
  'HandlerProfileView',
  'HandlerProfileRun',
  'HandlerProfileSchedule',
  'HandlerDebugSession',
  'HandlerDebugStep',
  'HandlerDebugBreakpoints',
  'HandlerDebugMaintain',
  'HandlerDebugBatch',
  'HandlerLeftoverSessionList',
  'HandlerLeftoverSessionLogoff',
  'HandlerCheckRun',
  'HandlerUnitTestRun',
  'HandlerUnitTestStatus',
  'HandlerUnitTestResult',
  'HandlerCdsUnitTestStatus',
  'HandlerCdsUnitTestResult',
  'HandlerSystem',
  'HandlerRepository',
  'HandlerActivate',
  'HandlerCreate',
  'HandlerDelete',
  'HandlerDeletionCheck',
  'HandlerLock',
  'HandlerServiceBindingListTypes',
  'HandlerServiceBindingValidate',
  'HandlerUpdate',
  'HandlerUpdatePartial',
  'HandlerValidate',
  'FindScript',
  'ReadResource',
  'ListResources',
  'WriteResource',
  'DiscardResource',
  'WriteScript',
  'FindTool',
  'FindGuide',
  'ReadGuide',
  'UseProfile',
]);

/** Whether `character` may be part of a tool name. */
function inName(character: string): boolean {
  return (
    (character >= 'a' && character <= 'z') ||
    (character >= 'A' && character <= 'Z') ||
    (character >= '0' && character <= '9') ||
    character === '_'
  );
}

/** The words of `text`: its runs of name characters. */
function wordsOf(text: string): string[] {
  const words: string[] = [];
  let word = '';
  for (const character of text) {
    if (inName(character)) {
      word += character;
    } else {
      if (word !== '') words.push(word);
      word = '';
    }
  }
  if (word !== '') words.push(word);
  return words;
}

describe('the compact listings name no former tool', () => {
  it('no word of a listed description or schema is a former name', async () => {
    const found = new Set<string>();
    let tools = 0;
    for (const profile of PROFILES) {
      for (const set of SETS) {
        for (const kind of KINDS) {
          const now = await listed(
            compactSets,
            'stdio',
            kind,
            set,
            profile,
            standIn.url,
            ['--enable-data-tools'],
          );
          for (const tool of now) {
            tools += 1;
            const text = JSON.stringify([tool.description, tool.inputSchema]);
            for (const word of wordsOf(text)) {
              if (FORMER.has(word)) {
                found.add(`${profile} ${set} ${kind} ${tool.name}: ${word}`);
              }
            }
          }
        }
      }
    }
    assert.ok(tools > 0);
    assert.deepEqual([...found], []);
  });

  it('a former name in a text is seen', () => {
    assert.deepEqual(
      wordsOf('as HandlerGet with object_type TRANSPORT lists it').filter(
        (word) => FORMER.has(word),
      ),
      ['HandlerGet'],
    );
    assert.deepEqual(
      wordsOf('HandlerGetData, HandlerRead').filter((word) => FORMER.has(word)),
      [],
    );
  });
});
