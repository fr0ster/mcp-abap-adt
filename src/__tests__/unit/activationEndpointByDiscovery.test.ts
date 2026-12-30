/**
 * A group activation goes where the system's capability map says
 * (fr0ster/mcp-abap-adt#351; owner 2026-12-24: the discovery is the
 * system's configuration, read at logon): `/sap/bc/adt/activation/runs`
 * when the map reads it served, the synchronous `/sap/bc/adt/activation`
 * (`activateObjects`) when it reads it not served or knows nothing. No
 * activation reads the discovery, and no other route is tried: a `404` from
 * `/runs` is that call's answer, not a reason to post elsewhere.
 *
 * Each case replays recorded answers over a connection that answers by
 * request — real adt-clients code, no SAP —, the map built from the
 * recorded discovery of S/4HANA 2025, of SAP_BASIS 7.40 and the 751 partial
 * one (`tests/fixtures/adt/`), as a logon builds it.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { format } from 'node:util';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { handleActivateObjects } from '../../handlers/common/high/handleActivateObjects';
import { handleActivateObject } from '../../handlers/common/low/handleActivateObject';
import type { CapabilityMap } from '../../lib/capabilities/capabilityMap';
import type { HandlerContext } from '../../lib/handlers/interfaces';
import { resetSystemContextCache } from '../../lib/systemContext';
import { declareSystemKind } from '../../lib/systemKind';
import { corpusBody } from '../helpers/adtCorpus';
import { assertMatchObject } from '../helpers/assertions';
import { mapOfDiscovery } from '../helpers/capabilities';
import { INACTIVE_LIST_URL, NOTHING_INACTIVE } from '../helpers/inactiveList';
import { setSystemContext } from '../helpers/processSystemContext';

const RUN_ID = 'RUN0001';
const ACTIVATED =
  '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties checkExecuted="true" activationExecuted="true" generationExecuted="true"/></chkl:messages>';

interface Answer {
  status: number;
  data?: string;
  headers?: Record<string, string>;
}

/** A refusal the way a transport throws a non-2xx: an error carrying it. */
function refusal(answer: Answer) {
  return Object.assign(
    new Error(`Request failed with status code ${answer.status}`),
    {
      response: {
        status: answer.status,
        statusText: '',
        headers: answer.headers ?? {},
        data: answer.data ?? '',
      },
    },
  );
}

/** A connection answering by request, recording `METHOD path` of each. */
function answering(route: (options: IAbapRequestOptions) => Answer) {
  const requests: string[] = [];
  const connection: IAbapConnection = {
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId() {
      return null;
    },
    setSessionType() {},
    async makeAdtRequest<T = unknown, D = unknown>(
      options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<T, D>> {
      requests.push(`${options.method} ${options.url.split('?')[0]}`);
      const answer = route(options);
      if (answer.status >= 400) throw refusal(answer);
      // A recorded body is text; `T` is the caller's view of it, which a
      // replay does not narrow — the assertion every fake connection makes.
      return {
        data: (answer.data ?? '') as T,
        status: answer.status,
        statusText: 'OK',
        headers: answer.headers ?? {},
      };
    },
  };
  return { connection, requests };
}

/** What the system answers, the discovery given (and, optionally, what `/activation` answers). */
function system(
  discovery: Answer,
  runs: Answer = { status: 202 },
  activation: Answer = { status: 200, data: ACTIVATED },
) {
  return (options: IAbapRequestOptions): Answer => {
    const url = options.url;
    if (url.startsWith('/sap/bc/adt/discovery')) return discovery;
    if (url.startsWith('/sap/bc/adt/activation/runs?'))
      return runs.status === 202
        ? {
            status: 202,
            headers: { location: `/sap/bc/adt/activation/runs/${RUN_ID}` },
          }
        : runs;
    if (url.startsWith(`/sap/bc/adt/activation/runs/${RUN_ID}`))
      return {
        status: 200,
        data: `<?xml version="1.0" encoding="utf-8"?><runs:run xmlns:runs="http://www.sap.com/adt/activation/runs" runs:status="finished"/>`,
      };
    if (url.startsWith(`/sap/bc/adt/activation/results/${RUN_ID}`))
      return { status: 200, data: ACTIVATED };
    if (url === INACTIVE_LIST_URL)
      return { status: 200, data: NOTHING_INACTIVE };
    if (url.startsWith('/sap/bc/adt/activation?')) return activation;
    return { status: 200 };
  };
}

/** The map a logon builds from the recorded discovery `name`. */
const mapOf = (name: string): CapabilityMap => mapOfDiscovery(corpusBody(name));

/** Answered if anything read the discovery: no activation may. */
const NO_DISCOVERY: Answer = { status: 500, data: 'the discovery was read' };

const OBJECTS = [
  { name: 'ZA', type: 'TABL/DS' },
  { name: 'ZB', type: 'TABL/DS' },
];

async function activateGroup(
  route: (o: IAbapRequestOptions) => Answer,
  capabilities?: CapabilityMap,
) {
  const { connection, requests } = answering(route);
  declareSystemKind(connection, 'onprem');
  const context: HandlerContext = {
    connection,
    logger: undefined,
    ...(capabilities === undefined ? {} : { capabilities }),
  };
  const result = await handleActivateObjects(context, { objects: OBJECTS });
  return { result, requests };
}

/** The JSON payload a tool answered, and whether it is an error. */
function read(result: object): {
  isError: boolean;
  payload: Record<string, unknown>;
} {
  const isError = 'isError' in result && result.isError === true;
  const content = 'content' in result ? result.content : undefined;
  const first = Array.isArray(content) ? content[0] : undefined;
  const text =
    typeof first === 'object' &&
    first !== null &&
    'text' in first &&
    typeof first.text === 'string'
      ? first.text
      : '{}';
  return { isError, payload: JSON.parse(text) };
}

before(() => {
  setSystemContext({ masterSystem: 'SID', responsible: 'SAPUSER01' });
});
after(() => resetSystemContextCache());

describe("the group endpoint, from the system's capability map", () => {
  it('S/4HANA 2025 serves /activation/runs: the run sequence, no discovery read', async () => {
    const { result, requests } = await activateGroup(
      system(NO_DISCOVERY),
      mapOf('system-description-s4-2025--03-discovery'),
    );
    assert.equal(read(result).isError, false);
    assert.deepStrictEqual(requests, [
      'POST /sap/bc/adt/activation/runs',
      `GET /sap/bc/adt/activation/runs/${RUN_ID}`,
      `GET /sap/bc/adt/activation/results/${RUN_ID}`,
      `GET ${INACTIVE_LIST_URL}`,
    ]);
  });

  for (const [_what, name] of [
    [
      'SAP_BASIS 7.40 (not served)',
      'system-description-basis-740--03-discovery',
    ],
    ['751 (partial: unknown)', 'system-description-751-partial--01-discovery'],
  ]) {
    it(
      format('%s: one POST /activation, no discovery read', _what),
      async () => {
        const { result, requests } = await activateGroup(
          system(NO_DISCOVERY),
          mapOf(name),
        );
        assert.equal(read(result).isError, false);
        assertMatchObject(read(result).payload, { activated: true });
        assert.deepStrictEqual(requests, [
          'POST /sap/bc/adt/activation',
          `GET ${INACTIVE_LIST_URL}`,
        ]);
      },
    );
  }

  it('no map (no discovery adopted): unknown, one POST /activation, no discovery read', async () => {
    const { result, requests } = await activateGroup(system(NO_DISCOVERY));
    assert.equal(read(result).isError, false);
    assert.deepStrictEqual(requests, [
      'POST /sap/bc/adt/activation',
      `GET ${INACTIVE_LIST_URL}`,
    ]);
  });

  it('a 404 from /activation/runs is the answer: nothing is posted elsewhere', async () => {
    const { result, requests } = await activateGroup(
      system(NO_DISCOVERY, {
        status: 404,
        data: corpusBody('activation-runs-absent-751--01-activation'),
      }),
      mapOf('system-description-s4-2025--03-discovery'),
    );
    assert.equal(read(result).isError, true);
    assert.deepStrictEqual(requests, ['POST /sap/bc/adt/activation/runs']);
  });
});

/**
 * An empty `200` from `/activation` is an activation (fr0ster/mcp-abap-adt#351,
 * the owner's Q1 (a)), and it is answered as one at every detail and on both
 * paths — measured on the legacy system (SAP_BASIS 7.40, RFC): `ActivateObjects` on two
 * programs answered `projection_failed` though both had activated. The
 * answer replayed is the recorded `activation-sync-activated-751` (an empty
 * `200`, activated).
 */
describe('an empty 200 from /activation: activated, at every detail', () => {
  const EMPTY_200: Answer = {
    status: 200,
    data: corpusBody('activation-sync-activated-751--01-activation'),
  };
  const SEVEN_40 = mapOf('system-description-basis-740--03-discovery');

  async function activate(
    objects: ReadonlyArray<{ name: string; type: string }>,
    detail: 'terse' | 'full' | 'raw',
  ) {
    const { connection, requests } = answering(
      system(NO_DISCOVERY, { status: 202 }, EMPTY_200),
    );
    declareSystemKind(connection, 'onprem');
    const context: HandlerContext = {
      connection,
      logger: undefined,
      capabilities: SEVEN_40,
    };
    const result = await handleActivateObject(context, {
      objects: [...objects],
      detail,
    });
    return { result, requests };
  }

  it('ActivateObjects, two programs (the group path, as on legacy): activated', async () => {
    const { connection, requests } = answering(
      system(NO_DISCOVERY, { status: 202 }, EMPTY_200),
    );
    declareSystemKind(connection, 'onprem');
    const result = await handleActivateObjects(
      { connection, logger: undefined, capabilities: SEVEN_40 },
      {
        objects: [
          { name: 'ZA', type: 'PROG/P' },
          { name: 'ZB', type: 'PROG/P' },
        ],
      },
    );
    assert.deepStrictEqual(read(result), {
      isError: false,
      payload: { activated: true },
    });
    assert.deepStrictEqual(requests, [
      'POST /sap/bc/adt/activation',
      `GET ${INACTIVE_LIST_URL}`,
    ]);
  });

  for (const detail of ['terse', 'full', 'raw'] as const) {
    it(format('the group path at detail %s: a success', detail), async () => {
      const { result } = await activate(OBJECTS, detail);
      assert.equal('isError' in result && result.isError === true, false);
      if (detail !== 'raw') {
        assert.deepStrictEqual(read(result).payload, { activated: true });
      }
    });
  }

  for (const detail of ['terse', 'full', 'raw'] as const) {
    it(
      format('the single-object path at detail %s: a success', detail),
      async () => {
        const { result, requests } = await activate(
          [{ name: 'ZP', type: 'PROG/P' }],
          detail,
        );
        assert.deepStrictEqual(requests.slice(-2), [
          'POST /sap/bc/adt/activation',
          `GET ${INACTIVE_LIST_URL}`,
        ]);
        assert.equal('isError' in result && result.isError === true, false);
        if (detail !== 'raw') {
          assert.deepStrictEqual(read(result).payload, { activated: true });
        }
      },
    );
  }
});
