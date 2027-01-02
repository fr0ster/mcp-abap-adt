/**
 * Moved with the readings from adt-clients (`traceParsing.test.ts`), where
 * `Profiler` and the executors applied them to every answer.
 *
 * What the trace parsers map, and what they deliberately do not do.
 *
 * An earlier version of this file had fifty-nine cases, thirty-five of them
 * asserting that a malformed document throws. That validation is gone: judging
 * SAP's own documents is not this library's job, and the guards it grew — six
 * levels of them — ended up asserting things about the wire nobody measured,
 * while inventing a failure mode of their own by refusing timestamps a
 * legitimate Atom feed may carry.
 *
 * What is left tests the two things that are actually ours: the mapping, and
 * the ordering — the latter because comparing timestamps as strings is a defect
 * in our logic regardless of what SAP sends.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  compareRecordedAt,
  profilerDbAccesses,
  profilerHitList,
  profilerStatements,
  profilerTraceEntries,
  profilerTraceFeed,
  traceSchedulingProfilerId,
  traceSchedulingRequests,
  traceSchedulingTypes,
} from '../results/traces';
import {
  assertCompare,
  assertEqual,
  assertLength,
  assertMatchObject,
  assertThrows,
} from './helpers/assertions';

const response = (data: string): IAdtWireResponse =>
  ({ data, status: 200, statusText: 'OK', headers: {} }) as IAdtWireResponse;

const FEED = (entries: string) =>
  response(
    `<?xml version="1.0"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom" xmlns:trc="x">${entries}</atom:feed>`,
  );

const TRACE_ID = 'ABCDEF0123456789ABCD';

describe('trace document mapping', () => {
  describe('the trace feed', () => {
    /** One entry exactly as the on-premise system sends it, field for field. */
    const REAL_ENTRY =
      `<atom:entry><atom:author><atom:name>SAPUSER01</atom:name></atom:author>` +
      `<atom:id>/sap/bc/adt/runtime/traces/abaptraces/${TRACE_ID}</atom:id>` +
      `<atom:published>2026-08-28T10:00:00Z</atom:published>` +
      `<atom:title>my trace</atom:title>` +
      `<trc:extendedData><trc:host>somehost</trc:host><trc:size>8</trc:size>` +
      `<trc:runtime>554</trc:runtime><trc:runtimeABAP>553</trc:runtimeABAP>` +
      `<trc:runtimeSystem>1</trc:runtimeSystem><trc:runtimeDatabase>0</trc:runtimeDatabase>` +
      `<trc:expiration>2026-09-24T06:09:50Z</trc:expiration><trc:system>ABC</trc:system>` +
      `<trc:client>100</trc:client><trc:user>SAPUSER01</trc:user>` +
      `<trc:isAggregated>false</trc:isAggregated>` +
      `<trc:objectName>ZAC_SHR_RUN01=================CP</trc:objectName>` +
      `<trc:state value="R" text="Finished"/><trc:amdpFileSize>0</trc:amdpFileSize>` +
      `</trc:extendedData></atom:entry>`;

    it('reads every field the feed carries', () => {
      // Transcribed from the raw capture rather than trimmed to what the
      // parser happened to read: the point is that nothing in the document is
      // dropped on the floor.
      assertEqual(profilerTraceEntries(FEED(REAL_ENTRY)), [
        {
          id: TRACE_ID,
          recordedAt: '2026-08-28T10:00:00Z',
          uri: `/sap/bc/adt/runtime/traces/abaptraces/${TRACE_ID}`,
          user: 'SAPUSER01',
          objectName: 'ZAC_SHR_RUN01=================CP',
          title: 'my trace',
          state: { value: 'R', text: 'Finished' },
          expiresAt: '2026-09-24T06:09:50Z',
          system: 'ABC',
          client: '100',
          host: 'somehost',
          size: 8,
          runtime: 554,
          runtimeABAP: 553,
          runtimeSystem: 1,
          runtimeDatabase: 0,
          isAggregated: false,
          amdpFileSize: 0,
        },
      ]);
    });

    it('reads the time the system wrote the list beside its traces', () => {
      const feed = profilerTraceFeed(
        FEED(`<atom:updated>2026-08-28T10:00:07Z</atom:updated>${REAL_ENTRY}`),
      );
      assert.equal(feed.readAt, '2026-08-28T10:00:07Z');
      assert.deepStrictEqual(
        feed.entries.map((entry) => entry.id),
        [TRACE_ID],
      );
      assert.equal(profilerTraceFeed(FEED('')).readAt, undefined);
    });

    it('keeps the client as a string, because `010` is not `10`', () => {
      const entries = profilerTraceEntries(
        FEED(REAL_ENTRY.replace('<trc:client>100<', '<trc:client>010<')),
      );
      assert.equal(entries[0]?.client, '010');
    });

    it('finds the trc: fields under extendedData', () => {
      // A complete entry (a reading of one that lacks a required field throws
      // since #304), with its state's attributes written with the prefix.
      const entries = profilerTraceEntries(
        FEED(
          REAL_ENTRY.replace(
            '<trc:user>SAPUSER01</trc:user>',
            '<trc:user>SOMEONE</trc:user>',
          )
            .replace(
              '<trc:objectName>ZAC_SHR_RUN01=================CP</trc:objectName>',
              '<trc:objectName>ZCL_X=====CP</trc:objectName>',
            )
            .replace(
              '<trc:state value="R" text="Finished"/>',
              '<trc:state trc:value="R" trc:text="Finished"/>',
            )
            .replace(
              '<trc:expiration>2026-09-24T06:09:50Z</trc:expiration>',
              '<trc:expiration>2026-09-25T10:00:00Z</trc:expiration>',
            ),
        ),
      );
      assertMatchObject(entries[0], {
        user: 'SOMEONE',
        objectName: 'ZCL_X=====CP',
        state: { value: 'R', text: 'Finished' },
        expiresAt: '2026-09-25T10:00:00Z',
      });
    });

    it('reads the trc: fields from extendedData and nowhere else', () => {
      // The reader used to look on the entry as well, because which nesting was
      // real had never been read end to end. It has been now: sixty entries,
      // every `trc:` field inside the container and not one outside it. A
      // second lookup would be reading for a document nobody has seen.
      // Since #304 a required field read nowhere is a throw naming it, not
      // `undefined`: one on the entry, outside the container, still is none.
      const entry = REAL_ENTRY.replace(
        '<trc:objectName>ZAC_SHR_RUN01=================CP</trc:objectName>',
        '',
      ).replace(
        '<atom:published>',
        '<trc:objectName>ON_THE_ENTRY</trc:objectName><atom:published>',
      );
      assertThrows(
        () => profilerTraceEntries(FEED(entry)),
        'traces: objectName is missing',
      );
    });

    it('falls back to atom:author for the user', () => {
      const entries = profilerTraceEntries(
        FEED(
          REAL_ENTRY.replace('<trc:user>SAPUSER01</trc:user>', '').replace(
            '<atom:name>SAPUSER01</atom:name>',
            '<atom:name>SOMEONE</atom:name>',
          ),
        ),
      );
      assert.equal(entries[0]?.user, 'SOMEONE');
    });

    it('reads a feed with no entries as no traces', () => {
      assertEqual(
        profilerTraceEntries(FEED('<atom:title>Traces</atom:title>')),
        [],
      );
    });
  });

  describe('the three views', () => {
    it('maps a hit list row, including the program it names', () => {
      const parsed = profilerHitList(
        response(
          '<?xml version="1.0"?><trc:hitlist xmlns:trc="x" xmlns:adtcore="y"><trc:entry trc:index="1" trc:hitCount="3" trc:recursionDepth="0" trc:description="do it"><trc:callingProgram adtcore:name="ZCL_X" adtcore:type="CLAS/OC" adtcore:uri="/sap/bc/adt/oo/classes/zcl_x" trc:byteCodeOffset="12"/></trc:entry></trc:hitlist>',
        ),
      );
      assertLength(parsed.entries, 1);
      assertMatchObject(parsed.entries[0], {
        index: 1,
        hitCount: 3,
        recursionDepth: 0,
        description: 'do it',
        callingProgram: {
          name: 'ZCL_X',
          type: 'CLAS/OC',
          uri: '/sap/bc/adt/oo/classes/zcl_x',
          byteCodeOffset: 12,
        },
      });
    });

    it('reads the timings as a shape, not as whatever parsed', () => {
      // `ITraceTiming` was `unknown` through two releases because the elements
      // had been seen while their attributes never had. Both carry `time` and
      // `percentage`, in the hit list and the statements alike.
      const parsed = profilerHitList(
        response(
          '<?xml version="1.0"?><trc:hitlist xmlns:trc="x"><trc:entry trc:index="1"><trc:grossTime time="243" percentage="43.8628"/></trc:entry></trc:hitlist>',
        ),
      );
      assertEqual(parsed.entries[0]?.grossTime, {
        time: 243,
        percentage: 43.8628,
      });
    });

    it('leaves a timing absent when the element is', () => {
      const parsed = profilerHitList(
        response(
          '<?xml version="1.0"?><trc:hitlist xmlns:trc="x"><trc:entry trc:index="1"/></trc:hitlist>',
        ),
      );
      assert.equal(parsed.entries[0]?.grossTime, undefined);
    });

    it('maps a statement, keeping the anchor that links it to the hit list', () => {
      const parsed = profilerStatements(
        response(
          '<?xml version="1.0"?><trc:statements xmlns:trc="x"><trc:statement trc:id="7" trc:index="2" trc:callLevel="3" trc:hitlistAnchor="A1" trc:isProcedureLike="true"/></trc:statements>',
        ),
      );
      assertMatchObject(parsed.statements[0], {
        id: '7',
        index: 2,
        callLevel: 3,
        hitlistAnchor: 'A1',
        isProcedureLike: true,
      });
    });

    it('reads traceEventNetTime the same way', () => {
      const parsed = profilerStatements(
        response(
          '<?xml version="1.0"?><trc:statements xmlns:trc="x"><trc:statement trc:id="7" trc:index="2"><trc:traceEventNetTime time="14" percentage="2.53"/></trc:statement></trc:statements>',
        ),
      );
      assertEqual(parsed.statements[0]?.traceEventNetTime, {
        time: 14,
        percentage: 2.53,
      });
    });

    it('maps a database access with its split access time', () => {
      const parsed = profilerDbAccesses(
        response(
          '<?xml version="1.0"?><trc:dbAccesses xmlns:trc="x"><trc:dbAccess trc:index="1" trc:tableName="T000" trc:totalCount="4" trc:bufferedCount="1"><trc:accessTime trc:total="120" trc:applicationServer="20" trc:database="100" trc:ratioOfTraceTotal="3"/></trc:dbAccess></trc:dbAccesses>',
        ),
      );
      assertMatchObject(parsed.accesses[0], {
        index: 1,
        tableName: 'T000',
        totalCount: 4,
        bufferedCount: 1,
        accessTime: {
          total: 120,
          applicationServer: 20,
          database: 100,
          ratioOfTraceTotal: 3,
        },
      });
    });

    it('reads an empty view as no rows', () => {
      assertEqual(
        profilerHitList(
          response('<?xml version="1.0"?><trc:hitlist xmlns:trc="x"/>'),
        ),
        { entries: [] },
      );
    });

    it('reads one row and many rows the same way', () => {
      // fast-xml-parser gives an object for one child and an array for several.
      const one = profilerHitList(
        response(
          '<?xml version="1.0"?><trc:hitlist xmlns:trc="x"><trc:entry trc:index="1"/></trc:hitlist>',
        ),
      );
      const many = profilerHitList(
        response(
          '<?xml version="1.0"?><trc:hitlist xmlns:trc="x"><trc:entry trc:index="1"/><trc:entry trc:index="2"/></trc:hitlist>',
        ),
      );
      assertLength(one.entries, 1);
      assertLength(many.entries, 2);
    });
  });

  describe('the catalogues and the schedule', () => {
    it('reads a catalogue item, whose name is a URI and not a code', () => {
      assertEqual(
        traceSchedulingTypes(
          response(
            '<?xml version="1.0"?><nameditem:namedItemList xmlns:nameditem="x"><nameditem:namedItem><nameditem:name>/sap/bc/adt/runtime/traces/abaptraces/objecttypes/any</nameditem:name><nameditem:description>Any</nameditem:description></nameditem:namedItem></nameditem:namedItemList>',
          ),
        ),
        [
          {
            name: '/sap/bc/adt/runtime/traces/abaptraces/objecttypes/any',
            description: 'Any',
          },
        ],
      );
    });

    it('reads a stored trace request, catalogue choices and all', () => {
      const [entry] = traceSchedulingRequests(
        FEED(
          '<atom:entry><atom:id>/sap/bc/adt/runtime/traces/abaptraces/requests/26</atom:id>' +
            '<atom:link href="/sap/bc/adt/runtime/traces/abaptraces/B343" rel="http://www.sap.com/adt/relations/runtime/traces/abaptraces/tracefile"/>' +
            '<trc:extendedData><trc:requestIndex>26</trc:requestIndex><trc:description>-</trc:description><trc:isAggregated>true</trc:isAggregated>' +
            '<trc:processType trc:processTypeId="/p/any"/><trc:object trc:objectTypeId="/o/any"/>' +
            '<trc:executions trc:maximal="1" trc:completed="1"/></trc:extendedData></atom:entry>',
        ),
      );
      assertMatchObject(entry, {
        id: '/sap/bc/adt/runtime/traces/abaptraces/requests/26',
        index: 26,
        description: '-',
        isAggregated: true,
        processTypeId: '/p/any',
        objectTypeId: '/o/any',
        executions: { maximal: 1, completed: 1 },
        traceUri: '/sap/bc/adt/runtime/traces/abaptraces/B343',
      });
    });

    it('reads the boolean the same way as an attribute and as an element', () => {
      // The same field arrives both ways; one mapper, so they cannot disagree.
      const asElement = traceSchedulingRequests(
        FEED(
          '<atom:entry><atom:id>/x/1</atom:id><trc:extendedData><trc:isAggregated>false</trc:isAggregated></trc:extendedData></atom:entry>',
        ),
      );
      const asAttribute = traceSchedulingRequests(
        FEED(
          '<atom:entry><atom:id>/x/1</atom:id><trc:extendedData trc:isAggregated="false"/></atom:entry>',
        ),
      );
      assert.equal(asElement[0]?.isAggregated, false);
      assert.equal(asAttribute[0]?.isAggregated, false);
    });

    it('leaves a boolean it does not recognise unread, rather than false', () => {
      // `false` would be a claim about the run. ABAP's `X` is not this
      // document's spelling — it belongs to `asx:abap` payloads — so it is not
      // silently turned into `true` here either.
      for (const raw of ['X', 'unexpected', '']) {
        const [entry] = traceSchedulingRequests(
          FEED(
            `<atom:entry><atom:id>/x/1</atom:id><trc:extendedData><trc:isAggregated>${raw}</trc:isAggregated></trc:extendedData></atom:entry>`,
          ),
        );
        assert.equal(entry?.isAggregated, undefined);
      }
    });

    it('reads an empty schedule as nothing scheduled', () => {
      // The runs that fulfil requests consume them, so empty is the normal
      // answer — not a broken endpoint.
      assertEqual(
        traceSchedulingRequests(FEED('<atom:title>Requests</atom:title>')),
        [],
      );
    });
  });

  describe('ordering, which is ours to get right', () => {
    it('orders by time, not by text, across UTC offsets', () => {
      // 09:00Z is LATER than 10:00+02:00, and the strings say the opposite.
      // This is why the comparator is exported: a caller reducing a listing to
      // its newest entry with `>` would pick the stale one.
      const earlier = { recordedAt: '2026-08-28T10:00:00+02:00' };
      const later = { recordedAt: '2026-08-28T09:00:00Z' };
      assert.equal(later.recordedAt > earlier.recordedAt, false);
      assertCompare(compareRecordedAt(later, earlier), '>', 0);
    });

    it('orders across differing fractional-second precision', () => {
      const a = { recordedAt: '2026-08-28T10:00:00.9Z' };
      const b = { recordedAt: '2026-08-28T10:00:00.100Z' };
      assert.equal(b.recordedAt > a.recordedAt, false);
      assertCompare(compareRecordedAt(a, b), '>', 0);
    });

    it('orders past the millisecond, which Date.parse cannot', () => {
      // Both are 100ms to `Date.parse`, so a comparison through it alone calls
      // them equal and a reduce keeps whichever it saw first. Removing the RFC
      // 3339 validator took this fix with it once; it is not validation.
      const earlier = { recordedAt: '2026-08-28T10:00:00.1001Z' };
      const later = { recordedAt: '2026-08-28T10:00:00.1009Z' };
      assert.equal(
        Date.parse(later.recordedAt),
        Date.parse(earlier.recordedAt),
      );
      assertCompare(compareRecordedAt(later, earlier), '>', 0);
      assertCompare(compareRecordedAt(earlier, later), '<', 0);
    });

    it('treats equal instants as equal, however written', () => {
      assert.equal(
        compareRecordedAt(
          { recordedAt: '2026-08-28T10:00:00.100Z' },
          { recordedAt: '2026-08-28T10:00:00.1000Z' },
        ),
        0,
      );
    });

    it('orders the leap second, which Date.parse calls unreadable', () => {
      // RFC 3339 permits `:60` and Atom is RFC 3339, but POSIX time has no leap
      // second, so `Date.parse` answers NaN. Left at that, the newest possible
      // instant of the minute would have been filed as the oldest.
      const leap = { recordedAt: '2016-12-31T23:59:60Z' };
      assert.equal(Number.isNaN(Date.parse(leap.recordedAt)), true);
      assertCompare(
        compareRecordedAt(leap, { recordedAt: '2016-12-31T23:59:59.999Z' }),
        '>',
        0,
      );
      assertCompare(
        compareRecordedAt(leap, { recordedAt: '2017-01-01T00:00:00.001Z' }),
        '<',
        0,
      );
    });

    it('gives an unreadable timestamp a stable place instead of throwing', () => {
      // Ordering is not judgement. NaN compares false both ways, which would
      // otherwise leave the result depending on iteration order.
      const bad = { recordedAt: 'unexpected' };
      const good = { recordedAt: '2026-08-28T10:00:00Z' };
      assertCompare(compareRecordedAt(bad, good), '<', 0);
      assertCompare(compareRecordedAt(good, bad), '>', 0);
      assert.equal(compareRecordedAt(bad, bad), 0);
    });
  });

  describe('what these parsers deliberately do not do', () => {
    it('does not judge a document it cannot read — it maps what is there', () => {
      // Validating SAP's own documents is not this library's job. A body it
      // does not recognise yields nothing rather than an exception, and the
      // caller that needs a different reading supplies its own parser through
      // `readWith`.
      assert.doesNotThrow(() =>
        profilerHitList(
          response('<?xml version="1.0"?><exc:exception xmlns:exc="x"/>'),
        ),
      );
      assert.doesNotThrow(() => profilerHitList(response('not xml at all <')));
      assert.doesNotThrow(() => profilerHitList(response('')));
    });
  });
});

describe('traceSchedulingProfilerId', () => {
  const withHeaders = (headers: Record<string, string>): IAdtWireResponse =>
    ({
      data: '',
      status: 201,
      statusText: 'Created',
      headers,
    }) as IAdtWireResponse;

  it('reads the request id out of Location, absolute or relative', () => {
    assert.equal(
      traceSchedulingProfilerId(
        withHeaders({
          location:
            'https://host/sap/bc/adt/runtime/traces/abaptraces/ABCD1234EFGH5678',
        }),
      ),
      '/sap/bc/adt/runtime/traces/abaptraces/ABCD1234EFGH5678',
    );
    assert.equal(
      traceSchedulingProfilerId(
        withHeaders({
          location: '/sap/bc/adt/runtime/traces/abaptraces/ID123',
        }),
      ),
      '/sap/bc/adt/runtime/traces/abaptraces/ID123',
    );
  });

  it('reads an answer without Location as no id, rather than throwing', () => {
    // It used to throw "Trace scheduling returned no request id" from inside
    // the member — SAP's answer lacking something, dressed as a library
    // failure. The caller's analyse judges it now.
    assert.equal(traceSchedulingProfilerId(withHeaders({})), '');
  });
});
