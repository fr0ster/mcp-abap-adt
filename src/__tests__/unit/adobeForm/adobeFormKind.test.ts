/**
 * A write to a classic Adobe form (transaction SFP) is refused before the
 * first lock or write: SAP answers it as it answers a new form's, and
 * damages the form (measured on premise, 2026-12-30). The kind is told by
 * one repository search; where it tells none, the write is refused as well.
 * What leaves a classic form as it is asks nothing.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  ADOBE_FORM_KIND_UNKNOWN,
  ADOBE_FORM_SCRIPT_URI,
  CLASSIC_ADOBE_FORM,
} from '../../../handlers/adobe_form/adobeFormKind';
import { handleDeleteAdobeForm } from '../../../handlers/adobe_form/high/handleDeleteAdobeForm';
import { handleUpdateAdobeForm } from '../../../handlers/adobe_form/high/handleUpdateAdobeForm';
import { writeAdobeFormPart } from '../../../handlers/adobe_form/low/adobeFormPartUnderLock';
import type { ViewTool } from '../../../lib/resources/providerView';
import { declareSystemKind } from '../../../lib/systemKind';
import {
  classicFormHit,
  formHit,
  isKindSearch,
  KIND_SEARCH,
  NO_FORM_HIT,
  newFormHit,
} from '../../helpers/adobeFormSearch';
import { resourcesListing } from '../../helpers/listedResources';
import {
  type RecordedRequest,
  type RecordingConnection,
  recordingConnection,
} from '../../helpers/recordingConnection';

const previous = process.env.SAP_SYSTEM_TYPE;

beforeEach(() => {
  process.env.SAP_SYSTEM_TYPE = 'onprem';
});

afterEach(() => {
  if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
  else process.env.SAP_SYSTEM_TYPE = previous;
});

const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';

/** A system whose search answers `answer`; any other request is answered `200`. */
function searchAnswering(answer: {
  status?: number;
  data: string;
}): RecordingConnection {
  const route = (request: RecordedRequest) =>
    isKindSearch(request.url) ? answer : {};
  const connection = recordingConnection(
    Array.from({ length: 10 }, () => route),
  );
  declareSystemKind(connection, 'onprem');
  return connection;
}

const sent = (connection: RecordingConnection): string[] =>
  connection.requests
    .filter((request) => request.url !== '/sap/bc/adt/discovery')
    .map((request) => `${request.method} ${request.url.split('?')[0]}`);

const ctx = (connection: RecordingConnection) => ({
  connection,
  logger: undefined,
});

/** The failure an error answer states. */
function failure(result: { content: { text: string }[]; isError?: boolean }): {
  code: unknown;
  message: string;
} {
  assert.equal(result.isError, true, result.content[0]?.text);
  const body: unknown = JSON.parse(result.content[0]?.text ?? '');
  return {
    code: Reflect.get(Object(body), 'code'),
    message: String(Reflect.get(Object(body), 'message')),
  };
}

describe('UpdateAdobeForm asks the kind before the lock', () => {
  it('a classic form is refused after the search alone, naming the kind and SFP, no address', async () => {
    const connection = searchAnswering({ data: classicFormHit('ZF1') });
    const refused = failure(
      await handleUpdateAdobeForm(ctx(connection), {
        adobe_form_name: 'zf1',
        layout: '<xdp/>',
      }),
    );
    assert.deepStrictEqual(sent(connection), [KIND_SEARCH]);
    assert.equal(refused.code, CLASSIC_ADOBE_FORM);
    assert.ok(
      refused.message.startsWith(
        'Nothing was written: ZF1 is a classic Adobe form (transaction SFP).',
      ),
      refused.message,
    );
    assert.ok(refused.message.includes('Change it in transaction SFP'));
    assert.ok(!refused.message.includes('/sap/bc/'));
    const query = connection.requests.find((request) =>
      isKindSearch(request.url),
    )?.url;
    assert.ok(query?.includes('query=ZF1'), query);
    assert.ok(query?.includes('objectType=SFPF'), query);
  });

  it('the refusal names the script only where it is listed to the caller and they can run one', async () => {
    const message = async (
      uris: readonly string[],
      served?: ReadonlyMap<string, ViewTool>,
    ) =>
      failure(
        await handleUpdateAdobeForm(
          {
            ...ctx(searchAnswering({ data: classicFormHit('ZF1') })),
            resources: resourcesListing(uris),
            ...(served === undefined ? {} : { servedTools: () => served }),
          },
          { adobe_form_name: 'zf1', layout: '<xdp/>' },
        ),
      ).message;
    const named = await message([ADOBE_FORM_SCRIPT_URI]);
    assert.ok(named.includes(ADOBE_FORM_SCRIPT_URI), named);
    assert.ok(named.includes("name: 'ZF1'"), named);
    assert.ok(named.includes('transaction SFP'), named);
    for (const other of [
      await message(['mcp-abap://library/workaround/screens.js']),
      await message([ADOBE_FORM_SCRIPT_URI], new Map()),
    ]) {
      assert.ok(other.endsWith('Change it in transaction SFP.'), other);
    }
  });

  for (const [what, data] of [
    ['no hit', NO_FORM_HIT],
    ['a hit of another name', newFormHit('ZF1_B')],
    ['a hit without an address', formHit('ZF1', undefined)],
    ['a hit at an address of neither kind', formHit('ZF1', '/sap/bc/adt/x')],
  ] as const) {
    it(`${what}: the kind is not known, refused after the search alone`, async () => {
      const connection = searchAnswering({ data });
      const refused = failure(
        await handleUpdateAdobeForm(ctx(connection), {
          adobe_form_name: 'ZF1',
          data_provider: 'ZF1_SD',
        }),
      );
      assert.deepStrictEqual(sent(connection), [KIND_SEARCH]);
      assert.equal(refused.code, ADOBE_FORM_KIND_UNKNOWN);
      assert.ok(refused.message.startsWith('Nothing was written: '));
    });
  }

  it("SAP's refusal of the search is the call's answer, nothing more is sent", async () => {
    const connection = searchAnswering({ status: 403, data: 'no search' });
    const result = await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'ZF1',
      layout: '<xdp/>',
    });
    assert.equal(result.isError, true);
    assert.deepStrictEqual(sent(connection), [KIND_SEARCH]);
    const body: unknown = JSON.parse(result.content[0]?.text ?? '');
    assert.equal(Reflect.get(Object(body), 'status'), 403);
    assert.equal(Reflect.get(Object(body), 'step'), 'find the form kind');
  });

  it('a new form goes on to the lock', async () => {
    const connection = searchAnswering({ data: newFormHit('ZF1') });
    await handleUpdateAdobeForm(ctx(connection), {
      adobe_form_name: 'ZF1',
      layout: '<xdp/>',
    });
    assert.equal(sent(connection)[0], KIND_SEARCH);
    assert.ok(connection.requests.some((r) => r.url.includes('_action=LOCK')));
  });
});

describe("a part under the caller's lock asks the kind before its write", () => {
  const target = { adobeFormName: 'zf1', lockHandle: HANDLE };
  for (const write of [
    { ...target, part: 'metadata', content: '<doc/>' },
    { ...target, part: 'layout', content: '<xdp/>' },
    { ...target, part: 'source', dataProvider: 'ZF1_SD' },
  ] as const) {
    it(`${write.part}: a classic form is refused after the search alone`, async () => {
      const connection = searchAnswering({ data: classicFormHit('ZF1') });
      const written = await writeAdobeFormPart(ctx(connection), write);
      assert.equal(written.ok, false);
      assert.equal(
        written.ok ? undefined : written.getError().code,
        CLASSIC_ADOBE_FORM,
      );
      assert.deepStrictEqual(sent(connection), [KIND_SEARCH]);
    });
  }
});

describe('what leaves a classic form as it is', () => {
  it('DeleteAdobeForm asks no kind', async () => {
    const connection = searchAnswering({ data: classicFormHit('ZF1') });
    const result = await handleDeleteAdobeForm(ctx(connection), {
      adobe_form_name: 'ZF1',
    });
    assert.notEqual(result.isError, true, result.content[0]?.text);
    assert.ok(!sent(connection).includes(KIND_SEARCH));
  });
});
