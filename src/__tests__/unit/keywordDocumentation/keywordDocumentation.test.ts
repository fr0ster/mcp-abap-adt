/**
 * `GetAbapKeywordDocumentation`, over the real adt-clients on a recording
 * connection, against the pages recorded on premise and on ABAP cloud
 * (`tests/fixtures/adt/read-keyword-documentation-*`, taken from
 * adt-clients-v49.0.0's corpus): the schema's refusals, the requests each
 * form sends, the discovery gate, the answer at every `detail`, and SAP's
 * failure as it is.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  handleGetAbapKeywordDocumentation,
  TOOL_DEFINITION,
} from '../../../handlers/system/readonly/handleGetAbapKeywordDocumentation';
import { defineTool } from '../../../lib/handlers/interfaces';
import { DOCU_ELIGIBILITY } from '../../../lib/supportReads/eligibility';
import { KEYWORD_DOCUMENTATION_COLLECTION } from '../../../lib/supportReads/served';
import { declareSystemKind } from '../../../lib/systemKind';
import { corpusBody } from '../../helpers/adtCorpus';
import { assertRejects } from '../../helpers/assertions';
import {
  type RecordingConnection,
  recordingConnection,
} from '../../helpers/recordingConnection';
import { repositoryRoot } from '../../helpers/repoRoot';

const previous = process.env.SAP_SYSTEM_TYPE;
beforeEach(() => {
  process.env.SAP_SYSTEM_TYPE = 'cloud';
});
afterEach(() => {
  if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
  else process.env.SAP_SYSTEM_TYPE = previous;
});

const QUERY = 'read-keyword-documentation-query-abap-cloud--01-query';
const TOPIC = 'read-keyword-documentation-topic-s4-2025--01-topic';
const NO_HIT = 'read-keyword-documentation-no-hit-abap-cloud--01-query';
const VERSION_1 =
  'refusal-keyword-documentation-version-1-abap-cloud--01-topic';

/** A recorded case's sidecar, as data. */
function sidecar(name: string): { links: unknown[] } {
  return JSON.parse(
    readFileSync(
      join(
        repositoryRoot(__dirname),
        'tests',
        'fixtures',
        'adt',
        `${name}.json`,
      ),
      'utf8',
    ),
  );
}

const ctx = (connection: RecordingConnection) => ({
  connection,
  logger: undefined,
});
const call = defineTool(
  TOOL_DEFINITION,
  handleGetAbapKeywordDocumentation,
).call;
const page = (name: string) => [{ status: 200, data: corpusBody(name) }];
const textOf = (result: { content: Array<{ text?: string }> }) =>
  result.content[0]?.text ?? '';

describe('the schema', () => {
  for (const [label, args, at] of [
    ['neither query nor topic', {}, 'query'],
    ['both query and topic', { query: 'SELECT', topic: 'X' }, 'topic'],
    [
      'topic_version without topic',
      { query: 'SELECT', topic_version: '5' },
      'topic_version',
    ],
    [
      'an undeclared property',
      { query: 'SELECT', uri: '/sap/bc/adt/x' },
      'Unrecognized key: "uri"',
    ],
    ['an empty query', { query: '' }, 'query'],
  ] as const) {
    it(`refuses ${label}, sending nothing`, async () => {
      const connection = recordingConnection();
      declareSystemKind(connection, 'cloud');
      await assertRejects(
        call(ctx(connection), { ...args, background: false }),
        at.startsWith('Unrecognized') ? at : `at ${at}`,
      );
      assert.equal(connection.requests.length, 0);
    });
  }

  it('offers no position argument', () => {
    const shape = TOOL_DEFINITION.inputSchema.shape;
    assert.equal('uri' in shape, false);
    assert.equal('position' in shape, false);
  });

  it('is listed on premise and cloud, where the query and topic forms are eligible', () => {
    assert.deepStrictEqual(
      [...TOOL_DEFINITION.available_in],
      ['onprem', 'cloud'],
    );
    for (const kind of TOOL_DEFINITION.available_in) {
      assert.notEqual(DOCU_ELIGIBILITY.query[kind], undefined);
      assert.notEqual(DOCU_ELIGIBILITY.topic[kind], undefined);
      assert.equal(DOCU_ELIGIBILITY.position[kind], undefined);
    }
  });
});

describe('the requests', () => {
  it('the query form: the discovery, then one GET with query and nothing else', async () => {
    const connection = recordingConnection(page(QUERY));
    declareSystemKind(connection, 'cloud');
    const result = await handleGetAbapKeywordDocumentation(ctx(connection), {
      query: 'SELECT',
    });
    assert.equal(result.isError, false, textOf(result));
    assert.deepStrictEqual(
      connection.requests.map((r) => [r.method, r.url, r.params]),
      [
        ['GET', '/sap/bc/adt/discovery', undefined],
        ['GET', KEYWORD_DOCUMENTATION_COLLECTION, { query: 'SELECT' }],
      ],
    );
    assert.equal(
      connection.requests[1]?.headers?.Accept,
      'application/vnd.sap.adt.docu.v1+html',
    );
  });

  it('the topic form: object, version and language as a link carries them, empty ones too', async () => {
    const connection = recordingConnection(page(TOPIC));
    declareSystemKind(connection, 'cloud');
    const result = await handleGetAbapKeywordDocumentation(ctx(connection), {
      topic: 'ABAPSELECT',
      topic_version: '',
      language: '',
    });
    assert.equal(result.isError, false, textOf(result));
    assert.deepStrictEqual(connection.requests[1]?.params, {
      object: 'ABAPSELECT',
      language: '',
      version: '',
    });
  });

  it('a second read on the connection reads no discovery again', async () => {
    const connection = recordingConnection([...page(QUERY), ...page(QUERY)]);
    declareSystemKind(connection, 'cloud');
    await handleGetAbapKeywordDocumentation(ctx(connection), {
      query: 'SELECT',
    });
    await handleGetAbapKeywordDocumentation(ctx(connection), {
      query: 'SELECT',
    });
    assert.deepStrictEqual(
      connection.requests.map((r) => r.url),
      [
        '/sap/bc/adt/discovery',
        KEYWORD_DOCUMENTATION_COLLECTION,
        KEYWORD_DOCUMENTATION_COLLECTION,
      ],
    );
  });
});

describe('the discovery gate', () => {
  /** A connection whose discovery answers `discovery`, the rest as `answers`. */
  function discovering(discovery: string): RecordingConnection {
    const inner = recordingConnection();
    return {
      ...inner,
      async makeAdtRequest(options) {
        if (options.url === '/sap/bc/adt/discovery') {
          inner.requests.push({ method: options.method, url: options.url });
          return {
            status: 200,
            statusText: 'OK',
            headers: {},
            data: discovery,
          } as never;
        }
        return inner.makeAdtRequest(options);
      },
    };
  }

  it('refuses support_read_not_served when the discovery lists no documentation, the read not sent', async () => {
    const connection = discovering(
      '<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app"><app:workspace><app:collection href="/sap/bc/adt/activation"/></app:workspace></app:service>',
    );
    declareSystemKind(connection, 'cloud');
    const result = await handleGetAbapKeywordDocumentation(ctx(connection), {
      topic: 'ABAPSELECT',
    });
    assert.equal(result.isError, true);
    assert.ok(
      textOf(result).includes('support_read_not_served'),
      textOf(result),
    );
    assert.deepStrictEqual(
      connection.requests.map((r) => r.url),
      ['/sap/bc/adt/discovery'],
    );
  });

  it('refuses the query form where the collection has no query template (as 7.40 lists it)', async () => {
    const connection = discovering(
      corpusBody('system-description-basis-740--03-discovery'),
    );
    declareSystemKind(connection, 'cloud');
    const result = await handleGetAbapKeywordDocumentation(ctx(connection), {
      query: 'SELECT',
    });
    assert.equal(result.isError, true);
    assert.ok(
      textOf(result).includes('support_read_not_served'),
      textOf(result),
    );
  });

  it('fails closed on a discovery that cannot be read, and keeps nothing', async () => {
    const connection = discovering('not a discovery');
    declareSystemKind(connection, 'cloud');
    for (const _ of [1, 2]) {
      const result = await handleGetAbapKeywordDocumentation(ctx(connection), {
        query: 'SELECT',
      });
      assert.equal(result.isError, true);
    }
    assert.deepStrictEqual(
      connection.requests.map((r) => r.url),
      ['/sap/bc/adt/discovery', '/sap/bc/adt/discovery'],
    );
  });
});

describe('the answer at each detail', () => {
  async function at(name: string, detail: 'terse' | 'medium' | 'full' | 'raw') {
    const connection = recordingConnection(page(name));
    declareSystemKind(connection, 'cloud');
    return handleGetAbapKeywordDocumentation(ctx(connection), {
      query: 'SELECT',
      detail,
    });
  }

  it('terse: the title, the text, and one row per link of the page', async () => {
    const result = await at(QUERY, 'terse');
    assert.equal(result.isError, false);
    const lines = textOf(result).split('\n');
    assert.ok(lines[0]?.startsWith('# title '), lines[0]);
    assert.ok(lines[1]?.startsWith('# text '), lines[1]);
    const count = Number(lines[2]?.slice('# links '.length));
    assert.equal(count, sidecar(QUERY).links.length);
    assert.equal(lines[3], 'kind\tobject\tversion\tlanguage\tlabel\thref');
    assert.equal(lines.slice(4).filter((line) => line !== '').length, count);
  });

  it('medium and full: the whole page read, every link', async () => {
    for (const detail of ['medium', 'full'] as const) {
      const result = await at(QUERY, detail);
      const read = JSON.parse(textOf(result));
      assert.equal(typeof read.title, 'string');
      assert.equal(typeof read.text, 'string');
      assert.equal(read.links.length, sidecar(QUERY).links.length);
      assert.ok(Array.isArray(read.versions));
    }
  });

  it('raw: the page as sent', async () => {
    const result = await at(QUERY, 'raw');
    assert.equal(textOf(result), corpusBody(QUERY));
  });

  it('a "Not found" page is a success at every level', async () => {
    for (const detail of ['terse', 'medium', 'full', 'raw'] as const) {
      const result = await at(NO_HIT, detail);
      assert.equal(result.isError, false, detail);
    }
  });

  it('a body that is no page is answered as sent at every level', async () => {
    for (const detail of ['terse', 'medium', 'full', 'raw'] as const) {
      const connection = recordingConnection([
        { status: 200, data: 'no page here' },
      ]);
      declareSystemKind(connection, 'cloud');
      const result = await handleGetAbapKeywordDocumentation(ctx(connection), {
        query: 'SELECT',
        detail,
      });
      assert.equal(result.isError, false, detail);
      assert.equal(textOf(result), 'no page here', detail);
    }
  });

  it("SAP's 500 of version=1 is its failure at every level: status, message and the page whole", async () => {
    for (const detail of ['terse', 'medium', 'full', 'raw'] as const) {
      const connection = recordingConnection([
        {
          status: 500,
          statusText: 'Internal Server Error',
          data: corpusBody(VERSION_1),
        },
      ]);
      declareSystemKind(connection, 'cloud');
      const result = await handleGetAbapKeywordDocumentation(ctx(connection), {
        topic: 'ABAPSELECT',
        topic_version: '1',
        detail,
      });
      assert.equal(result.isError, true, detail);
      const payload = JSON.parse(textOf(result));
      assert.equal(payload.status, 500, detail);
      assert.equal(payload.raw_body, corpusBody(VERSION_1), detail);
      assert.equal(connection.requests.length, 2, detail);
    }
  });
});
