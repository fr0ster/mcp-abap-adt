/**
 * The start line names a denied entry that matches nothing the launcher
 * serves. The resource tools are attached by the server beside the set
 * (where a resource store is held), so a launcher that serves them states
 * it (`restrictedStart(…, resourceTools)`): an entry naming one of them,
 * or a prefix reaching only them, then matches; one that serves none still
 * names it.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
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

  it('an entry matching nothing either way is still named', () => {
    assert.equal(
      lineOf(true, 'WriteNothingAtAll').includes(
        'matching nothing here: WriteNothingAtAll',
      ),
      true,
    );
  });
});
