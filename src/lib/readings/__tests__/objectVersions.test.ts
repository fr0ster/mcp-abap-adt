import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { objectVersions } from '../results/versions';
import { assertEqual, assertLength } from './helpers/assertions';

/**
 * The version-history reading, moved with its tests from adt-clients
 * (`versionsParse.test.ts`), where `getVersions` applied it for every caller.
 * The feeds are real ones — a table's, and a program's carrying a transport.
 */
const answer = (data: string): IAdtWireResponse => ({
  data,
  status: 200,
  statusText: 'OK',
  headers: {},
});

const FEED = `<?xml version="1.0" encoding="utf-8"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom" xmlns:adtcore="http://www.sap.com/adt/core"><atom:title>Version List of ZAC_SHR_BTABL (TABL)</atom:title><atom:entry><atom:author><atom:name>DEVELOPER</atom:name></atom:author><atom:content type="text/plain" src="/sap/bc/adt/ddic/tables/zac_shr_btabl/source/main/versions/19700101101123/00000/content"/><atom:id>00000</atom:id><atom:updated>2026-06-14T16:25:57Z</atom:updated></atom:entry></atom:feed>`;

const EMPTY = `<?xml version="1.0"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom"><atom:title>Version List of X</atom:title></atom:feed>`;

// Real program (REPS) feed: one version carries a transport (two links), two do not.
const FEED_WITH_TRANSPORT = `<?xml version="1.0" encoding="UTF-8"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom" xmlns:adtcore="http://www.sap.com/adt/core"><atom:title>Version List of ZAC_SHR_PROG (REPS)</atom:title><atom:entry><atom:author><atom:name>DEVELOPER</atom:name></atom:author><atom:content type="text/plain" src="/sap/bc/adt/programs/programs/zac_shr_prog/source/main/versions/20260528180205/00002/content"/><atom:id>00002</atom:id><atom:link adtcore:name="A4HK900001" href="/sap/bc/adt/vit/wb/object_type/%20%20%20%20rq/object_name/A4HK900001" rel="http://www.sap.com/adt/relations/transport/request" type="application/vnd.sap.sapgui" title="Report adjustments"/><atom:link adtcore:name="A4HK900001" href="/sap/bc/adt/cts/transportrequests/A4HK900001" rel="http://www.sap.com/adt/relations/transport/request" type="application/vnd.sap.adt.transportrequests.v1+xml" title="Report adjustments"/><atom:title>Report adjustments</atom:title><atom:updated>2026-05-28T18:02:05Z</atom:updated></atom:entry><atom:entry><atom:author><atom:name>DEVELOPER</atom:name></atom:author><atom:content type="text/plain" src="/sap/bc/adt/programs/programs/zac_shr_prog/source/main/versions/20260528180205/00000/content"/><atom:id>00000</atom:id><atom:updated>2026-05-22T14:41:24Z</atom:updated></atom:entry><atom:entry><atom:author><atom:name>DEVELOPER</atom:name></atom:author><atom:content type="text/plain" src="/sap/bc/adt/programs/programs/zac_shr_prog/source/main/versions/20260528180205/00001/content"/><atom:id>00001</atom:id><atom:updated>2026-05-21T15:25:24Z</atom:updated></atom:entry></atom:feed>`;

describe('objectVersions', () => {
  it('parses a single-entry feed', () => {
    const v = objectVersions(answer(FEED));
    assertLength(v, 1);
    assertEqual(v[0], {
      transportRequest: undefined,
      transportDescription: undefined,
      versionId: '00000',
      author: 'DEVELOPER',
      updatedAt: '2026-06-14T16:25:57Z',
      title: 'Version List of ZAC_SHR_BTABL (TABL)',
      contentUri:
        '/sap/bc/adt/ddic/tables/zac_shr_btabl/source/main/versions/19700101101123/00000/content',
    });
  });

  it('returns [] for a feed with no entries', () => {
    assertEqual(objectVersions(answer(EMPTY)), []);
  });

  it('extracts transportRequest/transportDescription from the per-entry link (only where present)', () => {
    const v = objectVersions(answer(FEED_WITH_TRANSPORT));
    assertLength(v, 3);

    // 00002 carries a transport (two links, sapgui + adt, same name → first wins)
    const e2 = v.find((x) => x.versionId === '00002');
    assert.ok(e2);
    assert.equal(e2.transportRequest, 'A4HK900001');
    assert.equal(e2.transportDescription, 'Report adjustments');

    // 00000 / 00001 have no transport link → both fields undefined
    for (const id of ['00000', '00001']) {
      const e = v.find((x) => x.versionId === id);
      assert.ok(e);
      assert.equal(e.transportRequest, undefined);
      assert.equal(e.transportDescription, undefined);
    }
  });
});

it('an empty answer is an empty history, not an error', () => {
  assertEqual(objectVersions(answer('')), []);
});
