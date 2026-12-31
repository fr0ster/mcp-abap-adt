/**
 * The dumps feed's rows and a dump's formatted view.
 *
 * Every dumps feed entry carries its user (`atom:author`) and two categories
 * in SAP's order: the runtime error, then the terminated program
 * (`CL_RABAX_ADT_RES_DUMPS`, `lcl_feed_mapper`; measured on premise,
 * 2026-12-25: 100 of 100 entries). A row carries all three, so a list of
 * dumps can be tied to the program that failed without reading each dump.
 *
 * The formatted view ran to 764,002 characters (measured), most of it the
 * selected variables: without `sections` it answers the summary and the list
 * of its sections, the text left out and said so first.
 *
 * The documents are recorded on premise and scrubbed (`tests/fixtures/feeds`):
 * users are `SAPUSER01`…, the host and system are placeholders, summaries are
 * left out. Real adt-clients code reads them over a connection answering by URL.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import {
  formattedSections,
  handleRuntimeGetDumpById,
} from '../../handlers/system/readonly/handleRuntimeGetDumpById';
import { handleRuntimeListFeedPage } from '../../handlers/system/readonly/handleRuntimeListFeeds';
import type { HandlerContext } from '../../lib/handlers/interfaces';
import { declareSystemKind } from '../../lib/systemKind';
import { repositoryRoot } from '../helpers/repoRoot';

const FIXTURES = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'feeds',
);
const fixture = (name: string) =>
  fs.readFileSync(path.join(FIXTURES, name), 'utf-8');

/** Three dumps of 2026-12-21, as the feed served them. */
const DUMPS_FEED = fixture('dumps-onprem.atom.xml');
/** The first four frames of a formatted dump, as SAP wrote them. */
const FORMATTED = fixture('dump-formatted-head.txt');
const DUMP_ROOT =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<dump:dump xmlns:dump="http://www.sap.com/adt/categories/dump" xmlns:adtcore="http://www.sap.com/adt/core"' +
  ' title="Runtime error BEHAVIOR_CONTRACT_VIOLATION" error="BEHAVIOR_CONTRACT_VIOLATION" author="SAPUSER02"' +
  ' terminatedProgram="ZBP_MCP_I_HEADER==============CP"' +
  ' serverInstance="host_SYS_00" datetime="2026-12-21T11:21:56Z" systemDate="20261221" systemTime="112156">' +
  '<dump:links/><dump:chapters/></dump:dump>';

type Sent = { method: string; url: string };

function connectionOf(rootFails = false) {
  const sent: Sent[] = [];
  const connection = {
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId() {
      return null;
    },
    setSessionType() {},
    getSessionType() {
      return 'stateless';
    },
    async makeAdtRequest(options: { method: string; url: string }) {
      sent.push({ method: options.method, url: options.url });
      const url = String(options.url);
      let data = '';
      if (url.startsWith('/sap/bc/adt/runtime/dumps')) data = DUMPS_FEED;
      else if (url.includes('/formatted')) data = FORMATTED;
      else if (url.startsWith('/sap/bc/adt/runtime/dump/')) {
        if (rootFails) {
          throw Object.assign(new Error('Request failed with status 500'), {
            isAxiosError: true,
            response: {
              status: 500,
              statusText: 'Internal Server Error',
              headers: {},
              data: '',
            },
          });
        }
        data = DUMP_ROOT;
      }
      return { status: 200, statusText: 'OK', headers: {}, data };
    },
  };
  declareSystemKind(connection, 'onprem');
  return {
    context: { connection, logger: undefined } as unknown as HandlerContext,
    sent,
  };
}

const textOf = (result: unknown) =>
  (result as { content: { text: string }[] }).content[0]?.text ?? '';

describe('a dumps feed row', () => {
  it('carries the runtime error, the terminated program and the user (terse)', async () => {
    const { context } = connectionOf();
    const result = await handleRuntimeListFeedPage(
      context,
      { feed_type: 'dumps', top: 3 },
      'HandlerFeed',
    );
    const lines = textOf(result).split('\n');
    const header = lines.find((line) => line.startsWith('dump_id\t'));
    assert.equal(
      header,
      'dump_id\tupdated\truntime_error\tprogram\tuser\ttitle',
    );
    const rows = lines.slice(lines.indexOf(header ?? '') + 1);
    const [, , runtimeError, program, user] = rows[0]?.split('\t') ?? [];
    assert.deepStrictEqual(
      [runtimeError, program, user],
      [
        'BEHAVIOR_CONTRACT_VIOLATION',
        'ZBP_MCP_I_HEADER==============CP',
        'SAPUSER02',
      ],
    );
  });

  it('carries them at full, beside the entry, in HandlerFeed list too', async () => {
    const { context } = connectionOf();
    const result = await handleRuntimeListFeedPage(
      context,
      { feed_type: 'dumps', top: 3, detail: 'full' },
      'HandlerFeed',
    );
    const body = JSON.parse(textOf(result));
    assert.deepStrictEqual(
      body.entries.map(
        (entry: { runtime_error: string; program: string; user: string }) => [
          entry.runtime_error,
          entry.program,
          entry.user,
        ],
      ),
      [
        [
          'BEHAVIOR_CONTRACT_VIOLATION',
          'ZBP_MCP_I_HEADER==============CP',
          'SAPUSER02',
        ],
        [
          'OBJECTS_OBJREF_NOT_ASSIGNED_NO',
          'CL_ENH_ADT_ENHO_OBJ_PERSIST===CP',
          'SAPUSER03',
        ],
        [
          'OBJECTS_OBJREF_NOT_ASSIGNED_NO',
          'CL_ENH_ADT_ENHO_OBJ_PERSIST===CP',
          'SAPUSER03',
        ],
      ],
    );
    // Its id once: neither the entry's `id` nor its `link`, the id again.
    assert.deepStrictEqual(Object.keys(body.entries[0]), [
      'dump_id',
      'runtime_error',
      'program',
      'user',
      'title',
      'updated',
    ]);
  });

  it('is one line at medium too, as at terse', async () => {
    const listed = async (detail: 'terse' | 'medium') =>
      textOf(
        await handleRuntimeListFeedPage(
          connectionOf().context,
          { feed_type: 'dumps', top: 3, detail },
          'HandlerFeed',
        ),
      );
    assert.equal(await listed('medium'), await listed('terse'));
  });
});

describe("a dump's formatted view", () => {
  it('is sectioned by its frames: a heading each as written, blank blocks none', () => {
    assert.deepStrictEqual(
      formattedSections(FORMATTED).map(({ section }) => section.heading),
      [
        'Category               ABAP programming error',
        'Short Text',
        'What happened?',
        'What can you do?',
      ],
    );
  });

  it('without sections: the summary and the list of sections, the text left out and said so first', async () => {
    const { context, sent } = connectionOf();
    const result = await handleRuntimeGetDumpById(context, {
      dump_id: 'ID1',
      view: 'formatted',
    });
    const body = JSON.parse(textOf(result));
    assert.deepStrictEqual(Object.keys(body).slice(0, 4), [
      'success',
      'dump_id',
      'view',
      'partial',
    ]);
    assert.match(
      body.partial,
      /^the formatted text \(\d+ characters in 4 sections\) is not in this answer: give sections/,
    );
    assert.equal(body.summary.runtime_error, 'BEHAVIOR_CONTRACT_VIOLATION');
    assert.equal(body.sections.length, 4);
    assert.equal(body.text, undefined);
    assert.equal(sent.length, 2);
  });

  it('without sections, the summary read failing: the sections still answered, and the partial says the summary was not read', async () => {
    const { context, sent } = connectionOf(true);
    const result = await handleRuntimeGetDumpById(context, {
      dump_id: 'ID1',
      view: 'formatted',
    });
    const body = JSON.parse(textOf(result));
    assert.equal(body.success, true);
    assert.equal(body.summary, undefined);
    assert.equal(body.sections.length, 4);
    assert.match(
      body.partial,
      /; the summary could not be read \(view "default"\): \{.*500/,
    );
    assert.equal(sent.length, 2);
  });

  it('with sections: their text in the dump order; an index it does not have is said first', async () => {
    const { context } = connectionOf();
    const result = await handleRuntimeGetDumpById(context, {
      dump_id: 'ID1',
      view: 'formatted',
      sections: [2, 9],
    });
    const body = JSON.parse(textOf(result));
    assert.equal(body.partial, 'the dump has no section 9: it has 4, from 0');
    assert.deepStrictEqual(
      body.sections.map((section: { heading: string }) => section.heading),
      ['What happened?'],
    );
    assert.ok(body.text.includes('An RAP contract has been violated'));
  });

  it('sections "all": the whole text as before', async () => {
    const { context } = connectionOf();
    const result = await handleRuntimeGetDumpById(context, {
      dump_id: 'ID1',
      view: 'formatted',
      sections: 'all',
    });
    assert.ok(textOf(result).includes('What can you do?'));
    assert.ok(textOf(result).length >= FORMATTED.length);
  });

  it('refuses sections with another view, before any request', async () => {
    const { context, sent } = connectionOf();
    const result = await handleRuntimeGetDumpById(context, {
      dump_id: 'ID1',
      view: 'default',
      sections: [0],
    });
    assert.match(textOf(result), /sections is refused with view "default"/);
    assert.equal(sent.length, 0);
  });
});
