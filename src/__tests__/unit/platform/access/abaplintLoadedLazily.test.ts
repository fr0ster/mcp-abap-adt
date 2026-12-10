/**
 * `@abaplint/core` (about 1,650 modules) is loaded only when a free SQL
 * query is first parsed for the table lists (`sqlTablesOf`,
 * `lib/access/sqlTables.ts`): importing the library, its handlers or a tool
 * set loads none of it. Read from this file's own module cache, in its own
 * process (the runner's, one per file), with no child.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as library from '../../../../index';
import { sqlTablesOf } from '../../../../lib/access/sqlTables';
import * as handlers from '../../../../lib/handlers/index';
import * as toolSet from '../../../../lib/toolSet';

/** The modules of `@abaplint/core` this process has loaded. */
const abaplintModules = (): string[] =>
  Object.keys(require.cache).filter((file) =>
    file.split('\\').join('/').includes('/node_modules/@abaplint/core/'),
  );

describe('@abaplint/core is loaded only when a query is parsed', () => {
  it('importing the library, the handlers and the tool set loads none of it', () => {
    assert.ok(Object.keys(library).length > 0);
    assert.ok(Object.keys(handlers).length > 0);
    assert.ok(Object.keys(toolSet).length > 0);
    assert.deepEqual(abaplintModules(), []);
  });

  it('the first parse loads it, and reads the query', async () => {
    assert.deepEqual(await sqlTablesOf('SELECT * FROM mara'), {
      readable: true,
      tables: ['MARA'],
    });
    assert.ok(abaplintModules().length > 0);
  });
});
