/**
 * `GetAbapKeywordDocumentation`, over the real adt-clients on a recording
 * connection, against the pages recorded on premise and on ABAP cloud
 * (`tests/fixtures/adt/read-keyword-documentation-*`, taken from
 * adt-clients-v49.0.0's corpus): the schema's refusals, the requests each
 * form sends, the gate on the system's capability map (no discovery read
 * during the call), the answer at every `detail`, and SAP's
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
import {
  type CapabilityMap,
  capabilityMap,
  UNKNOWN_CAPABILITIES,
} from '../../../lib/capabilities/capabilityMap';
import { defineTool } from '../../../lib/handlers/interfaces';
import { stepTagged } from '../../../lib/readings/__tests__/corpus';
import { utilDiscoveryReading } from '../../../lib/readings/results/utils';
import { DOCU_ELIGIBILITY } from '../../../lib/supportReads/eligibility';
import { declareSystemKind } from '../../../lib/systemKind';
import { corpusBody } from '../../helpers/adtCorpus';
import { assertRejects } from '../../helpers/assertions';
import {
  type RecordingConnection,
  recordingConnection,
} from '../../helpers/recordingConnection';
import { repositoryRoot } from '../../helpers/repoRoot';

/** The collection of the ABAP keyword documentation. */
const KEYWORD_DOCUMENTATION_COLLECTION = '/sap/bc/adt/docu/abap/langu';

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
  it('the query form: one GET with query and nothing else, no discovery read', async () => {
    const connection = recordingConnection(page(QUERY));
    declareSystemKind(connection, 'cloud');
    const result = await handleGetAbapKeywordDocumentation(ctx(connection), {
      query: 'SELECT',
    });
    assert.equal(result.isError, false, textOf(result));
    assert.deepStrictEqual(
      connection.requests.map((r) => [r.method, r.url, r.params]),
      [['GET', KEYWORD_DOCUMENTATION_COLLECTION, { query: 'SELECT' }]],
    );
    assert.equal(
      connection.requests[0]?.headers?.Accept,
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
    assert.deepStrictEqual(connection.requests[0]?.params, {
      object: 'ABAPSELECT',
      language: '',
      version: '',
    });
  });
});

describe("the gate: the system's capability map, no discovery read", () => {
  /** The map of the recorded discovery of `caseName`. */
  function mapOf(caseName: string): CapabilityMap {
    const reading = utilDiscoveryReading(stepTagged(caseName, 'discovery'));
    assert.ok(reading !== undefined, caseName);
    return capabilityMap(reading);
  }

  const withMap = (connection: RecordingConnection, map: CapabilityMap) => ({
    ...ctx(connection),
    capabilities: map,
  });

  it('refuses support_read_not_served where the map reads the documentation not served, nothing sent', async () => {
    const connection = recordingConnection(page(TOPIC));
    declareSystemKind(connection, 'cloud');
    const map = capabilityMap({
      accepts: new Map([['/sap/bc/adt/activation', []]]),
      workspaces: new Set(['ABAP Language Help']),
      templates: new Map(),
    });
    const result = await handleGetAbapKeywordDocumentation(
      withMap(connection, map),
      { topic: 'ABAPSELECT' },
    );
    assert.equal(result.isError, true);
    assert.ok(
      textOf(result).includes('support_read_not_served'),
      textOf(result),
    );
    assert.deepStrictEqual(connection.requests, []);
  });

  it('refuses the query form where the collection has no query template (as 7.40 lists it), nothing sent', async () => {
    const connection = recordingConnection(page(QUERY));
    declareSystemKind(connection, 'cloud');
    const result = await handleGetAbapKeywordDocumentation(
      withMap(connection, mapOf('system-description-basis-740')),
      { query: 'SELECT' },
    );
    assert.equal(result.isError, true);
    assert.ok(
      textOf(result).includes('support_read_not_served'),
      textOf(result),
    );
    assert.deepStrictEqual(connection.requests, []);
  });

  it('sends the topic form there, and the query form where the map lists query', async () => {
    const topic = recordingConnection(page(TOPIC));
    declareSystemKind(topic, 'cloud');
    const onLegacy = await handleGetAbapKeywordDocumentation(
      withMap(topic, mapOf('system-description-basis-740')),
      { topic: 'ABAPSELECT' },
    );
    assert.equal(onLegacy.isError, false, textOf(onLegacy));
    const query = recordingConnection(page(QUERY));
    declareSystemKind(query, 'cloud');
    const onCloud = await handleGetAbapKeywordDocumentation(
      withMap(query, mapOf('system-description-abap-cloud')),
      { query: 'SELECT' },
    );
    assert.equal(onCloud.isError, false, textOf(onCloud));
    assert.deepStrictEqual(
      [...topic.requests, ...query.requests].map((r) => r.url),
      [KEYWORD_DOCUMENTATION_COLLECTION, KEYWORD_DOCUMENTATION_COLLECTION],
    );
  });

  it('an unknown map (no discovery adopted): the read goes on, SAP decides', async () => {
    const connection = recordingConnection(page(QUERY));
    declareSystemKind(connection, 'cloud');
    const result = await handleGetAbapKeywordDocumentation(
      withMap(connection, UNKNOWN_CAPABILITIES),
      { query: 'SELECT' },
    );
    assert.equal(result.isError, false, textOf(result));
    assert.deepStrictEqual(
      connection.requests.map((r) => r.url),
      [KEYWORD_DOCUMENTATION_COLLECTION],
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

  it("SAP's 500 of version=1 is its failure at every level: status and SAP's words, the page whole at raw", async () => {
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
      if (detail === 'raw') {
        assert.equal(payload.raw_body, corpusBody(VERSION_1));
      } else {
        // The page as its text.
        assert.match(payload.raw_body, /Invalid enumeration value/, detail);
        assert.equal(payload.raw_body.includes('<html'), false, detail);
      }
      assert.equal(connection.requests.length, 1, detail);
    }
  });
});
