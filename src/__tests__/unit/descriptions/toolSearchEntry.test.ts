/**
 * `@mcp-abap-adt/lib/tool-search`, the subpath a consumer's tool search
 * imports the search texts from: the texts it answers. Its resolution
 * through the package's own `exports` in a node process of its own is the
 * platform part: `unit/platform/descriptions/toolSearchEntry.test.ts`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TOOL_SEARCH_META_KEY,
  toolSearchText,
  toolSearchTexts,
} from '@mcp-abap-adt/lib/tool-search';

describe('the search texts', () => {
  it('answers a tool by name, and none for a name no tool has', () => {
    assert.equal(TOOL_SEARCH_META_KEY, 'mcp-abap-adt/search');
    const ddl = toolSearchText('GetDdl');
    assert.ok(ddl?.keywords.includes('CDS view'));
    assert.ok(ddl?.semantic.includes('CDS view'));
    assert.equal(toolSearchText('NoSuchTool'), undefined);
    assert.equal(toolSearchTexts().get('GetDdl'), ddl);
  });
});
