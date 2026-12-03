import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { ADT_NO_FAILURE } from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { handleCheckMetadataExtension as high } from '../../handlers/ddlx/high/handleCheckMetadataExtension';
import { handleCheckMetadataExtension as low } from '../../handlers/ddlx/low/handleCheckMetadataExtension';
import * as clients from '../../lib/clients';
import { analyseCheckTool } from '../../lib/strategies/checkRun';
import { parseStructure } from '../../lib/strategies/reading';
import { corpusBody } from '../helpers/adtCorpus';
import { assertMatchObject } from '../helpers/assertions';
import { fakeClientOf, okResponse, reading } from '../helpers/fakeClient';

mock.method(clients, 'createAdtClient', () => fakeClient);

/**
 * Which version a DDLX check asks for, and why the tool has to say.
 *
 * The DDLX checkruns endpoint does not fall back to the version that exists,
 * unlike the DDLS one. Both documents below are captures from the same
 * extension, in the same state, differing only in the version asked for —
 * which is the whole point: an activated extension answers `processed` for
 * `active` and `notProcessed` for `inactive`, so the shipped default (which
 * is `inactive`) answered nothing useful for every activated extension. That
 * is eseuve's report in #178; the branch there could not be merged, because
 * it dropped the `analyse` this repository injects, so the fix is rebuilt
 * here on the migrated code.
 */

const PROCESSED = corpusBody('check-ddlx-active-version--01-checkrun');
const NOT_PROCESSED = corpusBody('check-ddlx-inactive-version--01-checkrun');

let fakeClient: any;

const context = { connection: {} as any, logger: undefined };
const payload = (result: any) => JSON.parse(result.content[0].text);

/** A client that records the version asked for and answers the capture. */
function clientAnswering(document: string, asked: string[]) {
  return fakeClientOf({
    check: async (_config: unknown, version: unknown) => {
      asked.push(String(version));
      return okResponse(reading(parseStructure(document), document, 200));
    },
  });
}

describe('CheckMetadataExtensionLow names the version it checks', () => {
  it('asks for the active version by default', async () => {
    const asked: string[] = [];
    fakeClient = clientAnswering(PROCESSED, asked);

    const result: any = await low(context as any, {
      name: 'zmcp_bld_ddlx_chk',
    });

    assert.deepStrictEqual(asked, ['active']);
    assert.equal(result.isError, false);
    // The capture: an activated extension, asked for the version it has.
    assertMatchObject(payload(result), {
      ran: true,
      status_text: 'Object ZMCP_BLD_DDLX_CHK has been checked',
    });
  });

  it('asks for the inactive version when told to', async () => {
    const asked: string[] = [];
    fakeClient = clientAnswering(NOT_PROCESSED, asked);

    const result: any = await low(context as any, {
      name: 'ZMCP_BLD_DDLX_CHK',
      version: 'inactive',
    });

    assert.deepStrictEqual(asked, ['inactive']);
    // The handler carries `analyseCheckTool`, which refuses this capture: a
    // `notProcessed` is a check that did not run (#351). This fake answers
    // without applying the analyse, so the projection is what it pins; the
    // verdict on the same capture is asserted below and in strategyAnalyse.
    assertMatchObject(payload(result), {
      ran: false,
      status_text:
        'Error while reading the object ZMCP_BLD_DDLX_CHK from the database',
    });
    assert.notEqual(
      analyseCheckTool(ADT_NO_FAILURE, {
        status: 200,
        headers: {},
        data: NOT_PROCESSED,
      } as unknown as IAdtWireResponse),
      ADT_NO_FAILURE,
    );
  });

  it('treats anything else as active rather than passing it on', async () => {
    const asked: string[] = [];
    fakeClient = clientAnswering(PROCESSED, asked);
    await low(context as any, { name: 'ZX', version: 'ACTIVE' as never });
    await low(context as any, { name: 'ZX', version: 'nonsense' as never });
    assert.deepStrictEqual(asked, ['active', 'active']);
  });
});

describe('CheckMetadataExtension forwards the version through the wrapper', () => {
  it('passes it to the low-tier sibling', async () => {
    const asked: string[] = [];
    fakeClient = clientAnswering(NOT_PROCESSED, asked);

    const result: any = await high(context as any, {
      name: 'ZMCP_BLD_DDLX_CHK',
      version: 'inactive',
    });

    assert.deepStrictEqual(asked, ['inactive']);
    assert.equal(result.isError, false);
  });

  it('defaults to active like the tier below it', async () => {
    const asked: string[] = [];
    fakeClient = clientAnswering(PROCESSED, asked);
    await high(context as any, { name: 'ZMCP_BLD_DDLX_CHK' });
    assert.deepStrictEqual(asked, ['active']);
  });
});
