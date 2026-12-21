/**
 * The start line names a denied entry that matches nothing the launcher
 * serves. The resource tools are attached by the server beside the set
 * (where a resource store is held), so a launcher that serves them states
 * it (`restrictedStart(…, resourceTools)`): an entry naming one of them,
 * or a prefix reaching only them, then matches; one that serves none still
 * names it. The script-only entries are matched the same way.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../lib/access/deniedActions';
import { fullToolSet, restrictedStart } from '../../../lib/toolSet';

const deny = (...texts: string[]) => ({
  deniedActions: texts.map((text) => parseDeniedEntry(text, 'test')),
  lists: {},
});

const lineOf = (resourceTools: boolean, ...texts: string[]) =>
  restrictedStart(
    fullToolSet,
    'stdio',
    { dataTools: false },
    deny(...texts),
    resourceTools,
  ).startLine;

describe('the start line and the resource tools', () => {
  it('a launcher serving the resource tools: an entry naming one matches', () => {
    for (const text of [
      'WriteScript',
      'WriteResource',
      'ReadResource',
      'ListResources',
      'DiscardResource',
      'Write*',
    ]) {
      assert.equal(
        lineOf(true, text).includes('matching nothing here'),
        false,
        text,
      );
    }
  });

  it('a launcher serving none: the entry is named as matching nothing', () => {
    assert.equal(
      lineOf(false, 'WriteScript').includes(
        'matching nothing here: WriteScript',
      ),
      true,
    );
  });

  it("with the guides off FindScript is the script runs': an entry naming it matches where they are served", () => {
    const line = (resourceTools: boolean) =>
      restrictedStart(
        fullToolSet,
        'stdio',
        { dataTools: false },
        deny('FindScript'),
        resourceTools,
        undefined,
        false,
      ).startLine;
    // The launchers serve the resource tools where script runs have an owner.
    assert.equal(line(true).includes('matching nothing here'), false);
    assert.equal(
      line(false).includes('matching nothing here: FindScript'),
      true,
    );
  });

  it('an entry matching nothing either way is still named', () => {
    assert.equal(
      lineOf(true, 'WriteNothingAtAll').includes(
        'matching nothing here: WriteNothingAtAll',
      ),
      true,
    );
  });

  it('the start line counts script-only', () => {
    assert.equal(
      restrictedStart(
        fullToolSet,
        'stdio',
        { dataTools: false },
        {
          deniedActions: [],
          scriptOnlyActions: ['ListResources', 'GetFoo'].map((text) =>
            parseScriptOnlyEntry(text, 'test'),
          ),
          lists: {},
        },
        true,
      ).startLine,
      '[MCP] Access restrictions: script-only-actions 2 (matching nothing here: GetFoo)',
    );
  });
});
