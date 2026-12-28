import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import {
  TOOL_DEFINITION as compactRead,
  handleHandlerRead,
} from '../../../compact-readonly-entries/src/handlers/handleHandlerRead';
import { handleGetEnhancementImpl } from '../../handlers/enhancement/readonly/handleGetEnhancementImpl';
import { handleGetEnhancementSpot } from '../../handlers/enhancement/readonly/handleGetEnhancementSpot';
import {
  TOOL_DEFINITION as coreEnhancements,
  handleGetEnhancements,
} from '../../handlers/enhancement/readonly/handleGetEnhancements';
import { PROJECTION_VARIANTS } from '../../lib/adtProjections';
import {
  fullReadLeft,
  handlerReadSchemaFor,
  type ReadType,
} from '../../lib/compact/readGroup';
import { schemaOn } from '../../lib/handlers';
import { assertMatchObject } from '../helpers/assertions';
import {
  BADI_IMPLEMENTATION_METADATA,
  BADI_IMPLEMENTATION_XML,
  SOURCE_PLUGIN_METADATA,
  SOURCE_PLUGIN_XML,
} from '../helpers/enhancementDocuments';
import { jsonAt, listedJson } from '../helpers/listedJson';
import { namesField } from '../helpers/namesField';

// The process declares its system type, as every launcher requires: the ADT
// client is the declared variant's (`variantOf`), never a default.
process.env.SAP_SYSTEM_TYPE = 'onprem';

/** HandlerRead's schema on-premise, left only `types` (an access narrowing). */
function narrowedTo(types: readonly ReadType[]) {
  return handlerReadSchemaFor({ ...fullReadLeft('onprem', []), types });
}

/**
 * The enhancement readers against the answers a system gives — what they read
 * today must keep working, and what ADT does not expose must say so.
 *
 * Measured on premise (BASIS 816) and on an ABAP Cloud trial, 2026-10-02:
 * - a BAdI enhancement spot (`ENHS/XSB`) reads at `enhsxsb/{spot}` on both;
 * - a source code plugin (`ENHO/XHH`) reads at `enhoxhh/{name}/source/main`;
 * - a plain enhancement spot (`ENHS/XS`) and a class enhancement (`ENHO/XH`)
 *   answer `500 I::000` / `500`, and Eclipse ADT opens both in SAP GUI — not
 *   available through ADT.
 *
 * Both reads are adt-clients' (`getEnhancement()`): the URL and the media
 * type each sends are the library's, per subtype — `enhsxsb` its own
 * `application/vnd.sap.adt.enh.enhs.v2+xml` (the shared
 * `application/vnd.sap.adt.enhancements.v1+xml` answered 406 on reads), an
 * `enhoxhh` source `text/plain`.
 */

type Call = {
  url: string;
  method?: string;
  data?: unknown;
  headers?: Record<string, string>;
};

/** Answers by URL; anything unlisted is a 404. */
function connectionAnswering(
  answers: Array<[RegExp, { status: number; data: string }]>,
) {
  const calls: Call[] = [];
  return {
    calls,
    async makeAdtRequest(req: Call) {
      calls.push(req);
      for (const [pattern, answer] of answers) {
        if (!pattern.test(req.url)) continue;
        if (answer.status >= 400) {
          const error: any = new Error(
            `Request failed with status code ${answer.status}`,
          );
          error.response = { status: answer.status, data: answer.data };
          throw error;
        }
        return { status: answer.status, data: answer.data, headers: {} };
      }
      const error: any = new Error('Request failed with status code 404');
      error.response = { status: 404, data: '' };
      throw error;
    },
  };
}

const ctx = (connection: unknown) => ({ connection, logger: undefined }) as any;
const json = (r: any) => r.content?.[0]?.json;
const text = (r: any) => String(r.content?.[0]?.text ?? '');

/** The shape `enhsxsb/{spot}` answers — a standard BAdI spot, cut down. */
const BADI_SPOT_XML =
  '<?xml version="1.0" encoding="UTF-8"?><enhs:objectData xmlns:enhs="http://www.sap.com/adt/enhancements/enhs" ' +
  'adtcore:name="SADT_REST_RFC_APPLICATION" adtcore:type="ENHS/XSB" adtcore:description="REST application class registration" ' +
  'adtcore:version="active" xmlns:adtcore="http://www.sap.com/adt/core">' +
  '<adtcore:packageRef adtcore:uri="/sap/bc/adt/packages/sadt_rest" adtcore:type="DEVC/K" adtcore:name="SADT_REST"/>' +
  '<enhs:contentSpecific><enhs:badiTechnology><enhs:badiDefinitions>' +
  '<enhs:badiDefinition enhs:name="BADI_ADT_REST_RFC_APPLICATION" enhs:shorttext="REST application class registration">' +
  '<enhs:interface adtcore:uri="/sap/bc/adt/oo/interfaces/if_adt_rest_rfc_application" adtcore:type="INTF/OI" adtcore:name="IF_ADT_REST_RFC_APPLICATION"/>' +
  '</enhs:badiDefinition></enhs:badiDefinitions></enhs:badiTechnology></enhs:contentSpecific></enhs:objectData>';

/** `500 I::000`, what both systems answer for a spot ADT does not serve. */
const I000 =
  '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework">' +
  '<namespace id="com.sap.adt"/><type id="BAdI Enhancement Spot"/><message lang="EN">I::000</message></exc:exception>';

/** quickSearch's answer naming one object and its subtype. */
const searchHit = (name: string, type: string) =>
  `<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">` +
  `<adtcore:objectReference adtcore:uri="/sap/bc/adt/enhancements/x/${name.toLowerCase()}" adtcore:type="${type}" ` +
  `adtcore:name="${name}" adtcore:packageName="TEST_PKG"/></adtcore:objectReferences>`;

describe('GetEnhancementSpot', () => {
  it('reads a BAdI enhancement spot, in one request', async () => {
    const connection = connectionAnswering([
      [/\/enhancements\/enhsxsb\//, { status: 200, data: BADI_SPOT_XML }],
    ]);
    const r = await handleGetEnhancementSpot(ctx(connection), {
      enhancement_spot: 'SADT_REST_RFC_APPLICATION',
    });
    assert.equal(r.isError, false);
    assert.equal(json(r).metadata.name, 'SADT_REST_RFC_APPLICATION');
    assert.equal(json(r).metadata.type, 'ENHS/XSB');
    assert.equal(connection.calls.length, 1);
    // adt-clients' request: the subtype's own media type, a header, never
    // the body of the GET.
    assert.equal(
      connection.calls[0]?.url,
      '/sap/bc/adt/enhancements/enhsxsb/sadt_rest_rfc_application?version=active',
    );
    assert.equal(
      connection.calls[0]?.headers?.Accept,
      'application/vnd.sap.adt.enh.enhs.v2+xml',
    );
    assert.equal(connection.calls[0]?.data, undefined);
  });

  it("reads the spot's document as before: name, description, type, package, interface, BAdI definitions", async () => {
    const connection = connectionAnswering([
      [/\/enhancements\/enhsxsb\//, { status: 200, data: BADI_SPOT_XML }],
    ]);
    const r = await handleGetEnhancementSpot(ctx(connection), {
      enhancement_spot: 'SADT_REST_RFC_APPLICATION',
    });
    assert.deepStrictEqual(json(r).metadata, {
      name: 'SADT_REST_RFC_APPLICATION',
      description: 'REST application class registration',
      type: 'ENHS/XSB',
      package: 'SADT_REST',
      interface: 'IF_ADT_REST_RFC_APPLICATION',
      badi_definitions: [
        {
          name: 'BADI_ADT_REST_RFC_APPLICATION',
          shorttext: 'REST application class registration',
          interface: 'IF_ADT_REST_RFC_APPLICATION',
        },
      ],
    });
  });

  // Read through the XML parser: an entity is decoded, a link that is not
  // self-closing is a link, attributes are read in any order and quoting.
  it("reads the spot's document as XML: an entity, a link closed by its own tag, apostrophes", async () => {
    const document = BADI_SPOT_XML.replace(
      'adtcore:description="REST application class registration"',
      "adtcore:description='REST &amp; RFC'",
    ).replace(
      '</enhs:objectData>',
      '<atom:link xmlns:atom="http://www.w3.org/2005/Atom" rel="self" href="/sap/bc/adt/enhancements/enhsxsb/x"></atom:link></enhs:objectData>',
    );
    const connection = connectionAnswering([
      [/\/enhancements\/enhsxsb\//, { status: 200, data: document }],
    ]);
    const r = await handleGetEnhancementSpot(ctx(connection), {
      enhancement_spot: 'SADT_REST_RFC_APPLICATION',
    });
    assert.equal(json(r).metadata.description, 'REST & RFC');
    assert.deepStrictEqual(json(r).metadata.links, [
      {
        href: '/sap/bc/adt/enhancements/enhsxsb/x',
        rel: 'self',
        type: undefined,
        title: undefined,
      },
    ]);
  });

  it('accepts the enhancementSpot root covered by the request pins', async () => {
    const connection = connectionAnswering([
      [
        /enhancements\/enhsxsb/,
        {
          status: 200,
          data: '<enhs:enhancementSpot adtcore:name="ZSPOT" adtcore:type="ENHS/XSB"/>',
        },
      ],
    ]);
    const result = await handleGetEnhancementSpot(ctx(connection), {
      enhancement_spot: 'ZSPOT',
    });
    assert.equal(result.isError, false);
    assert.equal(json(result).metadata.name, 'ZSPOT');
  });

  it('says a plain enhancement spot is not available through ADT', async () => {
    const connection = connectionAnswering([
      [/\/enhancements\/enhsxsb\//, { status: 500, data: I000 }],
      [
        /informationsystem\/search/,
        { status: 200, data: searchHit('ZSPOT_PLAIN', 'ENHS/XS') },
      ],
    ]);
    const r = await handleGetEnhancementSpot(ctx(connection), {
      enhancement_spot: 'ZSPOT_PLAIN',
    });
    assert.equal(r.isError, true);
    assert.match(text(r), /not available through ADT/);
    assert.match(text(r), /SAP GUI/);
    assert.match(text(r), /ENHS\/XS/);
  });

  it('passes any other failure through as it was', async () => {
    const connection = connectionAnswering([
      [/\/enhancements\/enhsxsb\//, { status: 500, data: I000 }],
      [
        /informationsystem\/search/,
        { status: 200, data: searchHit('ZSPOT_B', 'ENHS/XSB') },
      ],
    ]);
    const r = await handleGetEnhancementSpot(ctx(connection), {
      enhancement_spot: 'ZSPOT_B',
    });
    assert.equal(r.isError, true);
    assert.doesNotMatch(text(r), /not available through ADT/);
    // The method's error as it is, with the step.
    assertMatchObject(JSON.parse(text(r)), {
      status: 500,
      step: 'read enhancement spot',
    });
  });

  it('a 401 ends as it came, with no search', async () => {
    const connection = connectionAnswering([
      [/\/enhancements\/enhsxsb\//, { status: 401, data: '' }],
    ]);
    const r = await handleGetEnhancementSpot(ctx(connection), {
      enhancement_spot: 'ZSPOT_B',
    });
    assert.equal(r.isError, true);
    assert.equal(JSON.parse(text(r)).status, 401);
    assert.equal(connection.calls.length, 1);
  });
});

describe('GetEnhancementImpl', () => {
  it('reads a source code plugin from enhoxhh, in one request', async () => {
    const source =
      "ENHANCEMENT 1  .\r\nDATA: lv_test TYPE c LENGTH 10 VALUE '0123456789'.\r\nENDENHANCEMENT.";
    const connection = connectionAnswering([
      [
        /\/enhancements\/enhoxhh\/[^/]+\/source\/main/,
        { status: 200, data: source },
      ],
    ]);
    const r = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'enhoxhh',
      enhancement_name: 'ZPLUGIN',
    });
    assert.equal(r.isError, false);
    assert.equal(json(r).source_code, source);
    assert.equal(connection.calls.length, 1);
    // adt-clients' source read of the plugin.
    assert.equal(
      connection.calls[0]?.url,
      '/sap/bc/adt/enhancements/enhoxhh/zplugin/source/main?version=active',
    );
    assert.equal(connection.calls[0]?.headers?.Accept, 'text/plain');
  });

  /** What the tool answers as `source_code` for a plugin read answering `data`. */
  async function sourceRead(data: string): Promise<unknown> {
    const connection = connectionAnswering([
      [/\/enhancements\/enhoxhh\//, { status: 200, data }],
    ]);
    const r = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'enhoxhh',
      enhancement_name: 'ZPLUGIN',
    });
    return json(r).source_code;
  }

  const PLUGIN_SOURCE = 'ENHANCEMENT 1  .\r\nWRITE `x`.\r\nENDENHANCEMENT.';
  const b64 = (text: string) => Buffer.from(text, 'utf-8').toString('base64');

  it('reads a source element written as base64, decoded', async () => {
    assert.equal(
      await sourceRead(
        `<enh:enhancement xmlns:enh="http://www.sap.com/adt/enhancements"><enh:source>${b64(PLUGIN_SOURCE)}</enh:source></enh:enhancement>`,
      ),
      PLUGIN_SOURCE,
    );
  });

  // XML reads a line end as LF (XML 1.0 §2.11), CDATA included.
  it('reads a source element written as CDATA, as XML reads it', async () => {
    assert.equal(
      await sourceRead(
        `<enh:enhancement xmlns:enh="http://www.sap.com/adt/enhancements"><enh:source>\n<![CDATA[${PLUGIN_SOURCE}]]>\n</enh:source></enh:enhancement>`,
      ),
      PLUGIN_SOURCE.split('\r\n').join('\n'),
    );
  });

  // Read through the XML parser: a `>` inside an attribute value does not
  // end the element's start tag.
  it("reads a source element whose attribute value holds '>'", async () => {
    assert.equal(
      await sourceRead(
        `<enh:enhancement xmlns:enh="http://www.sap.com/adt/enhancements"><enh:source enh:note="a>b">${b64(PLUGIN_SOURCE)}</enh:source></enh:enhancement>`,
      ),
      PLUGIN_SOURCE,
    );
  });

  for (const [collection, label] of [
    ['enhoxh', 'class enhancement'],
    ['enhsxsb', 'BAdI enhancement spot'],
  ]) {
    it(
      format(
        'refuses %s before any request — it has no source through ADT',
        collection,
      ),
      async () => {
        const connection = connectionAnswering([]);
        const r = await handleGetEnhancementImpl(ctx(connection), {
          enhancement_spot: collection,
          enhancement_name: 'ZANY',
        });
        assert.equal(r.isError, true);
        assert.match(text(r), new RegExp(label));
        assert.equal(connection.calls.length, 0);
      },
    );
  }

  it('says a class enhancement is not available through ADT when the name says so', async () => {
    const connection = connectionAnswering([
      [
        /informationsystem\/search/,
        { status: 200, data: searchHit('ZCLASS_ENH', 'ENHO/XH') },
      ],
    ]);
    const r = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'ZSOME_SPOT',
      enhancement_name: 'ZCLASS_ENH',
    });
    assert.equal(r.isError, true);
    assert.match(text(r), /not available through ADT/);
    assert.match(text(r), /ENHO\/XH/);
  });

  it('points a source code plugin asked under a spot name at enhoxhh', async () => {
    const connection = connectionAnswering([
      [
        /informationsystem\/search/,
        { status: 200, data: searchHit('ZPLUGIN', 'ENHO/XHH') },
      ],
    ]);
    const r = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'ZSOME_SPOT',
      enhancement_name: 'ZPLUGIN',
    });
    assert.equal(r.isError, true);
    assert.match(text(r), /enhoxhh/);
    // Only the search: a spot name is no collection to read source from.
    const urls = connection.calls.map((c) => c.url);
    assert.equal(urls.length, 1);
    assert.ok(urls[0]?.includes('informationsystem/search'));
  });

  it('a collection name nothing explains is refused, naming enhoxhh', async () => {
    const connection = connectionAnswering([]);
    const r = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'ZSOME_SPOT',
      enhancement_name: 'ZUNKNOWN',
    });
    assert.equal(r.isError, true);
    assert.match(text(r), /enhancement_spot "enhoxhh"/);
  });

  it('keeps the failure of a source code plugin already asked under enhoxhh', async () => {
    const connection = connectionAnswering([
      [/\/enhancements\/enhoxhh\//, { status: 403, data: '' }],
      [
        /informationsystem\/search/,
        { status: 200, data: searchHit('ZPLUGIN', 'ENHO/XHH') },
      ],
    ]);
    const r = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'enhoxhh',
      enhancement_name: 'ZPLUGIN',
    });
    assert.equal(r.isError, true);
    assert.match(text(r), /403/);
    assert.doesNotMatch(text(r), /read it with enhancement_spot/);
    assert.equal(JSON.parse(text(r)).step, 'read enhancement source');
  });

  // The owner's decision (2026-11-29): SAP's 403 is the answer. The ABAP
  // cloud answers the plugin read 403 `SADT_RESOURCE 003` (measured on the
  // trial); a name the search would explain is not explained over it.
  it('a 403 on the plugin goes back as SAP answered it, with no search', async () => {
    const refusal =
      '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework">' +
      '<namespace id="com.sap.adt"/><type id="ExceptionResourceNoAuthorization"/>' +
      '<message lang="EN">No authorization to access the resource</message>' +
      '<properties><entry key="T100KEY-ID">SADT_RESOURCE</entry><entry key="T100KEY-NO">003</entry></properties></exc:exception>';
    const connection = connectionAnswering([
      [/\/enhancements\/enhoxhh\//, { status: 403, data: refusal }],
      [
        /informationsystem\/search/,
        { status: 200, data: searchHit('ZPLUGIN', 'ENHO/XHB') },
      ],
    ]);
    const r = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'enhoxhh',
      enhancement_name: 'ZPLUGIN',
    });
    assert.equal(r.isError, true);
    const payload = JSON.parse(text(r));
    // SAP's error whole: its status, its exception type and namespace, its
    // message with its T100 key, and the document it came in.
    assert.deepStrictEqual(
      {
        status: payload.status,
        adt_type: payload.adt_type,
        namespace: payload.namespace,
        messages: payload.messages,
        raw_body: payload.raw_body,
        step: payload.step,
      },
      {
        status: 403,
        adt_type: 'ExceptionResourceNoAuthorization',
        namespace: 'com.sap.adt',
        messages: [
          {
            type: 'E',
            text: 'No authorization to access the resource',
            code: 'ExceptionResourceNoAuthorization',
            t100: { id: 'SADT_RESOURCE', no: '003' },
          },
        ],
        raw_body: refusal,
        step: 'read enhancement source',
      },
    );
    assert.doesNotMatch(text(r), /has no source/);
    assert.equal(connection.calls.length, 1);
  });

  it('a 401 on the plugin ends as it came, with no search', async () => {
    const connection = connectionAnswering([
      [/\/enhancements\/enhoxhh\//, { status: 401, data: '' }],
    ]);
    const r = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'enhoxhh',
      enhancement_name: 'ZPLUGIN',
    });
    assert.equal(r.isError, true);
    assert.equal(JSON.parse(text(r)).status, 401);
    assert.equal(connection.calls.length, 1);
  });
});

describe('Enhancement implementation metadata', () => {
  const schema = schemaOn(compactRead, 'onprem');
  const search = /informationsystem\/search/;
  const badiDocument = /enhancements\/enhoxhb\/zdemo_badi_impl\?/;
  const pluginDocument = /enhancements\/enhoxhh\/zdemo_plugin\?/;
  const badi = [badiDocument, { status: 200, data: BADI_IMPLEMENTATION_XML }];
  const plugin = [pluginDocument, { status: 200, data: SOURCE_PLUGIN_XML }];
  const found = (name: string, type: string) => [
    search,
    { status: 200, data: searchHit(name, type) },
  ];
  const answering = (...answers: unknown[]) =>
    connectionAnswering(
      answers as Array<[RegExp, { status: number; data: string }]>,
    );
  const badiAnswer = {
    enhancement_name: 'ZDEMO_BADI_IMPL',
    part: 'metadata',
    metadata: BADI_IMPLEMENTATION_METADATA,
  };
  const pluginAnswer = {
    enhancement_name: 'ZDEMO_PLUGIN',
    part: 'metadata',
    metadata: SOURCE_PLUGIN_METADATA,
  };

  it('Core reads a BAdI implementation from enhoxhb, in one request', async () => {
    const connection = answering(badi);
    const result = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'ENHOXHB',
      enhancement_name: 'ZDEMO_BADI_IMPL',
    });
    assert.equal(result.isError, false, text(result));
    assert.deepEqual(json(result), badiAnswer);
    assert.deepEqual(
      connection.calls.map(({ url, headers }) => [url, headers?.Accept]),
      [
        [
          '/sap/bc/adt/enhancements/enhoxhb/zdemo_badi_impl?version=active',
          'application/vnd.sap.adt.enh.enhoxhb.v4+xml',
        ],
      ],
    );
  });

  for (const given of [
    {},
    { part: 'metadata' },
    { enhancement_spot: 'ZDEMO_SPOT' },
  ] as const) {
    it(`Core answers a BAdI implementation by its name: ${JSON.stringify(given)}`, async () => {
      const connection = answering(badi, found('ZDEMO_BADI_IMPL', 'ENHO/XHB'));
      const result = await handleGetEnhancementImpl(ctx(connection), {
        enhancement_name: 'ZDEMO_BADI_IMPL',
        ...given,
      });
      assert.equal(result.isError, false, text(result));
      assert.deepEqual(json(result), badiAnswer);
      assert.equal(connection.calls.length, 2);
    });
  }

  it('Core reads a plug-in by its collection: its source, or with part metadata its metadata', async () => {
    const source = 'ENHANCEMENT 1 ZDEMO_PLUGIN.';
    const connection = answering(plugin, [
      /enhoxhh\/zdemo_plugin\/source\/main/,
      { status: 200, data: source },
    ]);
    const args = {
      enhancement_spot: 'enhoxhh',
      enhancement_name: 'ZDEMO_PLUGIN',
    };
    assert.deepEqual(
      json(await handleGetEnhancementImpl(ctx(connection), args)),
      { ...args, source_code: source },
    );
    assert.deepEqual(
      json(
        await handleGetEnhancementImpl(ctx(connection), {
          ...args,
          part: 'metadata',
        }),
      ),
      pluginAnswer,
    );
    assert.equal(connection.calls.length, 2);
  });

  it('Core reads a plug-in by its name alone, its source unless metadata is asked', async () => {
    const source = 'ENHANCEMENT 1 ZDEMO_PLUGIN.';
    const connection = answering(plugin, found('ZDEMO_PLUGIN', 'ENHO/XHH'), [
      /zdemo_plugin\/source\/main/,
      { status: 200, data: source },
    ]);
    const read = async (part?: 'source' | 'metadata') =>
      json(
        await handleGetEnhancementImpl(ctx(connection), {
          enhancement_name: 'ZDEMO_PLUGIN',
          part,
        }),
      );
    const answer = { enhancement_name: 'ZDEMO_PLUGIN', source_code: source };
    assert.deepEqual(await read(), answer);
    assert.deepEqual(await read('metadata'), pluginAnswer);
    assert.deepEqual(await read('source'), answer);
    // The source stated is the plug-in's: no search first.
    assert.equal(connection.calls.length, 5);
  });

  it('Core refuses the source of a BAdI implementation, naming its metadata', async () => {
    const connection = answering();
    const result = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'enhoxhb',
      enhancement_name: 'ZDEMO_BADI_IMPL',
      part: 'source',
    });
    assert.equal(result.isError, true);
    assert.match(text(result), /has no source.*part metadata/);
    assert.equal(connection.calls.length, 0);
  });

  it('a class enhancement stays refused by its name and by its collection, in every part', async () => {
    for (const part of [undefined, 'metadata'] as const) {
      const connection = answering(found('ZCLASS_ENH', 'ENHO/XH'));
      const byName = await handleGetEnhancementImpl(ctx(connection), {
        enhancement_name: 'ZCLASS_ENH',
        part,
      });
      assert.equal(byName.isError, true);
      assert.match(text(byName), /not available through ADT/);
      assert.equal(connection.calls.length, 1);
      const byCollection = await handleGetEnhancementImpl(ctx(connection), {
        enhancement_spot: 'enhoxh',
        enhancement_name: 'ZCLASS_ENH',
        part,
      });
      assert.match(text(byCollection), /not available through ADT/);
      assert.equal(connection.calls.length, 1);
    }
  });

  it('a name the repository search has not is said to be not found', async () => {
    const connection = answering([
      search,
      {
        status: 200,
        data: '<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"/>',
      },
    ]);
    const result = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_name: 'ZABSENT',
    });
    assert.equal(result.isError, true);
    assert.match(text(result), /ZABSENT.*not found/i);
  });

  it('a search SAP refuses is the answer, with its step', async () => {
    const connection = answering([search, { status: 500, data: '' }]);
    const result = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_name: 'ZDEMO_PLUGIN',
    });
    assert.equal(result.isError, true);
    assertMatchObject(JSON.parse(text(result)), {
      status: 500,
      step: 'find the type of the enhancement',
    });
  });

  it('a plug-in asked for at enhoxhb is named with its own collection', async () => {
    const connection = answering(
      [/enhoxhb/, { status: 404, data: '' }],
      found('ZDEMO_PLUGIN', 'ENHO/XHH'),
    );
    const result = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'enhoxhb',
      enhancement_name: 'ZDEMO_PLUGIN',
    });
    assert.equal(result.isError, true);
    assert.match(text(result), /enhancement_spot "enhoxhh"/);
  });

  it('a 403 on the metadata goes back as SAP answered it, with no search', async () => {
    const connection = answering([/enhoxhb/, { status: 403, data: '' }]);
    const result = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'enhoxhb',
      enhancement_name: 'ZDEMO_BADI_IMPL',
    });
    assertMatchObject(JSON.parse(text(result)), {
      status: 403,
      step: 'read enhancement metadata',
    });
    assert.equal(connection.calls.length, 1);
  });

  for (const data of ['', '<html/>', '<enho:objectData>']) {
    it(`an answer of another shape is refused: ${JSON.stringify(data)}`, async () => {
      const connection = answering([/enhoxhb/, { status: 200, data }]);
      const result = await handleGetEnhancementImpl(ctx(connection), {
        enhancement_spot: 'enhoxhb',
        enhancement_name: 'ZDEMO_BADI_IMPL',
      });
      assert.equal(result.isError, true);
      assert.match(
        text(result),
        /Expected an ADT enhancement implementation document/,
      );
    });
  }

  it('what the document leaves out is left out of the answer', async () => {
    const bare =
      '<enho:objectData xmlns:enho="http://www.sap.com/adt/enhancements/enho" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="ZDEMO_BADI_IMPL"><enho:badiImplementation enho:name="ZDEMO_IMPL_01"/></enho:objectData>';
    const connection = answering([/enhoxhb/, { status: 200, data: bare }]);
    const result = await handleGetEnhancementImpl(ctx(connection), {
      enhancement_spot: 'enhoxhb',
      enhancement_name: 'ZDEMO_BADI_IMPL',
    });
    assert.deepEqual(json(result).metadata, {
      name: 'ZDEMO_BADI_IMPL',
      objects: [],
      badi_implementations: [{ name: 'ZDEMO_IMPL_01' }],
    });
  });

  for (const [name, type, document, answer] of [
    ['ZDEMO_BADI_IMPL', 'ENHO/XHB', badi, badiAnswer],
    ['ZDEMO_PLUGIN', 'ENHO/XHH', plugin, pluginAnswer],
  ] as const) {
    it(`Compact answers the same metadata of ${type} by object_name, and refuses the per-type name`, async () => {
      const connection = answering(document, found(name, type));
      const result = await handleHandlerRead(
        ctx(connection),
        schema.parse({
          object_type: 'ENHANCEMENT_IMPLEMENTATION',
          part: 'metadata',
          object_name: name,
        }),
      );
      assert.equal(result.isError, false, text(result));
      assert.deepEqual(json(result), answer);
      assert.equal(connection.calls.length, 2);
      const named = schema.safeParse({
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        part: 'metadata',
        enhancement_name: name,
      });
      assert.equal(named.success, false);
      assert.ok(namesField(named.error?.issues[0], 'enhancement_name'));
    });
  }
});

const bindingsXml = `<enh:enhancements xmlns:enh="http://www.sap.com/adt/abapsource/enhancements" xmlns:adtcore="http://www.sap.com/adt/core">
  <enh:enhancementImplementations adtcore:name="ZIMPL" adtcore:type="ENHO/XHH">
    <enh:elements><enh:sourceCodePlugin enh:id="24 " enh:full_name="SAVE_29" enh:uri="/source/impl#start=349,0" enh:mode="dynamic" enh:replacing="false">
      <enh:source>RU5IQU5DRU1FTlQ=</enh:source>
      <enh:option><enh:sourceCodePluginOption><enh:position adtcore:uri="/source/include#start=1918,0"/></enh:sourceCodePluginOption></enh:option>
    </enh:sourceCodePlugin></enh:elements>
    <enh:switch enh:state="off"><enh:ref adtcore:name="ZSWITCH"/></enh:switch>
  </enh:enhancementImplementations>
</enh:enhancements>`;

describe('Compact enhancement bindings', () => {
  it('uses the same ADT requests as Core and returns exact anchors', async () => {
    const answerInclude = () =>
      connectionAnswering([
        [/enhancements\/elements/, { status: 200, data: bindingsXml }],
        [
          /programs\/includes\/zinc/,
          {
            status: 200,
            data: '<include:abapInclude><include:contextRef adtcore:uri="/sap/bc/adt/programs/programs/zmain"/></include:abapInclude>',
          },
        ],
      ]);
    const connection = answerInclude();
    const coreConnection = answerInclude();
    const core = await handleGetEnhancements(ctx(coreConnection), {
      object_type: 'include',
      object_name: 'ZINC',
      detail: 'full',
    });
    assert.equal(core.isError, false);
    assertMatchObject(JSON.parse(text(core)), {
      object_name: 'ZINC',
      object_type: 'include',
      enhancements: [{ name: 'ZIMPL', type: 'ENHO/XHH' }],
    });
    const args = schemaOn(compactRead, 'onprem').parse({
      part: 'enhancements',
      object_type: 'INCLUDE',
      object_name: 'zinc',
    });
    const result = await handleHandlerRead(ctx(connection), args);
    assert.equal(result.isError, false);
    assert.equal(connection.calls.length, 2);
    assert.deepEqual(connection.calls, coreConnection.calls);
    const request = new URL(
      connection.calls[1]?.url ?? '',
      'https://example.test',
    );
    assert.match(request.searchParams.get('context') ?? '', /zmain/i);
    assert.deepEqual(result.structuredContent, {
      answer: {
        operation: 'INCLUDE.enhancements',
        kind: 'answer',
        detail: 'terse',
        data: { text: text(result) },
      },
    });
    assert.deepEqual(JSON.parse(text(result)), {
      object_name: 'ZINC',
      object_type: 'include',
      context: '/sap/bc/adt/programs/programs/zmain',
      implementations: [
        {
          name: 'ZIMPL',
          type: 'ENHO/XHH',
          switch: { name: 'ZSWITCH', state: 'off' },
          anchors: [
            {
              id: '24',
              full_name: 'SAVE_29',
              source_uri: '/source/impl#start=349,0',
              position_uri: '/source/include#start=1918,0',
              mode: 'dynamic',
              replacing: false,
            },
          ],
        },
      ],
    });
  });

  it('accepts explicit context and reports missing context without an enhancement read', async () => {
    const connection = connectionAnswering([
      [/enhancements\/elements/, { status: 200, data: '<enh:enhancements/>' }],
      [
        /programs\/includes\/zinc/,
        { status: 200, data: '<include:abapInclude/>' },
      ],
    ]);
    const schema = schemaOn(compactRead, 'onprem');
    const input = {
      part: 'enhancements',
      object_type: 'INCLUDE',
      object_name: 'ZINC',
    };
    const missing = await handleHandlerRead(
      ctx(connection),
      schema.parse(input),
    );
    assert.equal(missing.isError, true);
    assert.equal(connection.calls.length, 1);
    const result = await handleHandlerRead(
      ctx(connection),
      schema.parse({ ...input, parent_name: 'ZMAIN' }),
    );
    assert.equal(result.isError, false);
    assert.equal(connection.calls.length, 3);
    assert.equal(
      schema.safeParse({ ...input, object_type: 'TABLE' }).success,
      false,
    );
  });

  it('reads a program in one request and preserves SAP errors', async () => {
    const schema = schemaOn(compactRead, 'onprem');
    const args = schema.parse({
      part: 'enhancements',
      object_type: 'PROGRAM',
      object_name: 'ZMAIN',
    });
    const connection = connectionAnswering([
      [
        /programs\/programs\/zmain\/source\/main\/enhancements\/elements/,
        { status: 403, data: '' },
      ],
    ]);
    const result = await handleHandlerRead(ctx(connection), args);
    assert.equal(result.isError, true);
    assert.equal(connection.calls.length, 1);
    assert.equal(JSON.parse(text(result)).status, 403);
  });

  it('reads bindings for class and function group hosts', async () => {
    const schema = schemaOn(compactRead, 'onprem');
    for (const object_type of ['CLASS', 'FUNCTION_GROUP'] as const) {
      const connection = connectionAnswering([
        [/enhancements\/elements/, { status: 200, data: bindingsXml }],
      ]);
      const result = await handleHandlerRead(
        ctx(connection),
        schema.parse({
          part: 'enhancements',
          object_type,
          object_name: 'ZHOST',
        }),
      );
      assert.equal(result.isError, false, text(result));
      assert.equal(connection.calls.length, 1);
      assertMatchObject(result.structuredContent, {
        answer: { operation: `${object_type}.enhancements`, kind: 'answer' },
      });
    }
  });

  it('lists hosts through the Core read and limits typed lists under access narrowing', async () => {
    const schema = schemaOn(compactRead, 'onprem');
    const args = {
      part: 'enhancements',
      objects: [{ object_type: 'CLASS', object_name: 'ZHOST' }],
      detail: 'full',
    };
    const connection = connectionAnswering([
      [/enhancements\/elements/, { status: 200, data: bindingsXml }],
    ]);
    const result = await handleHandlerRead(ctx(connection), schema.parse(args));
    assert.equal(result.isError, false, text(result));
    assert.match(text(result), /ZIMPL/);
    // At full the text is the answer: no structured form, never a stub.
    assert.equal(Object.hasOwn(result, 'structuredContent'), false);
    const classOnly = narrowedTo(['CLASS']);
    assert.equal(classOnly.safeParse(args).success, true);
    assert.equal(
      classOnly.safeParse({
        ...args,
        objects: [{ object_type: 'PROGRAM', object_name: 'ZPROG' }],
      }).success,
      false,
    );
  });

  it('uses the same terse text for a list of hosts even with detailed enabled', async () => {
    const connection = connectionAnswering([
      [/enhancements\/elements/, { status: 200, data: bindingsXml }],
    ]);
    const args = schemaOn(compactRead, PROJECTION_VARIANTS[0]).parse({
      part: 'enhancements',
      objects: [{ object_type: 'CLASS', object_name: 'ZHOST' }],
      detailed: true,
      detail: 'terse',
    });
    const result = await handleHandlerRead(ctx(connection), args);
    assert.equal(result.isError, false, text(result));
    assert.match(text(result), /ZIMPL/);
    assert.doesNotMatch(text(result), /RU5IQU5DRU1FTlQ=/);
    assert.deepEqual(result.structuredContent, {
      answer: {
        operation: 'enhancements',
        kind: 'answer',
        detail: 'terse',
        data: { text: text(result) },
      },
    });
  });

  it('reads named source and spot metadata through the Core endpoints', async () => {
    const schema = schemaOn(compactRead, 'onprem');
    const connection = connectionAnswering([
      [
        /enhancements\/enhoxhh\/zimpl\/source\/main/,
        { status: 200, data: 'ENHANCEMENT 1 ZIMPL.' },
      ],
      [/enhancements\/enhsxsb\//, { status: 200, data: BADI_SPOT_XML }],
    ]);
    const impl = await handleHandlerRead(
      ctx(connection),
      schema.parse({
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        object_name: 'ZIMPL',
      }),
    );
    assert.equal(impl.isError, false);
    assert.deepEqual(json(impl), {
      enhancement_name: 'ZIMPL',
      source_code: 'ENHANCEMENT 1 ZIMPL.',
    });
    const spot = await handleHandlerRead(
      ctx(connection),
      schema.parse({
        object_type: 'ENHANCEMENT_SPOT',
        part: 'metadata',
        object_name: 'SADT_REST_RFC_APPLICATION',
      }),
    );
    assert.equal(spot.isError, false);
    assert.equal(json(spot).metadata.type, 'ENHS/XSB');
    assert.equal(connection.calls.length, 2);
  });
});

describe('Enhancement response validation', () => {
  const html = '<html>Service unavailable</html>';
  const schema = schemaOn(compactRead, 'onprem');
  const program = { object_type: 'PROGRAM', object_name: 'ZMAIN' };

  for (const detail of ['terse', 'medium', 'full', 'raw'] as const) {
    it(`rejects a non-ADT host response in Core and Compact at ${detail}`, async () => {
      const connection = connectionAnswering([
        [/enhancements\/elements/, { status: 200, data: html }],
      ]);
      const core = await handleGetEnhancements(ctx(connection), {
        ...program,
        detail,
      });
      const compact = await handleHandlerRead(
        ctx(connection),
        schema.parse({ ...program, part: 'enhancements', detail }),
      );
      for (const result of [core, compact]) {
        assert.equal(result.isError, true, text(result));
        assert.match(text(result), /Expected an ADT enhancements document/);
      }
    });

    it(`reports a failed list entry at ${detail} in Core and Compact`, async () => {
      const connection = connectionAnswering([
        [/enhancements\/elements/, { status: 200, data: html }],
      ]);
      const args = { objects: [program], detail };
      const core = await handleGetEnhancements(ctx(connection), args);
      const compact = await handleHandlerRead(
        ctx(connection),
        schema.parse({ ...args, part: 'enhancements' }),
      );
      for (const result of [core, compact]) {
        assert.match(text(result), /Expected an ADT enhancements document/);
        if (detail === 'raw') assert.equal(result.isError, true);
      }
    });
  }

  for (const data of [
    '',
    '<enh:enhancements>',
    '<enh:enhancements/> <html/>',
    '<enh:enhancements/><enh:enhancements/>',
    '<enh:enhancements>Service unavailable</enh:enhancements>',
  ]) {
    it(`rejects an invalid enhancements document ${JSON.stringify(data)}`, async () => {
      const connection = connectionAnswering([
        [/enhancements\/elements/, { status: 200, data }],
      ]);
      const result = await handleGetEnhancements(ctx(connection), program);
      assert.equal(result.isError, true, text(result));
      assert.match(text(result), /Expected an ADT enhancements document/);
    });
  }

  for (const data of [html, '', '<enhs:objectData>']) {
    it(`rejects invalid spot metadata ${JSON.stringify(data)} in Core and Compact`, async () => {
      const connection = connectionAnswering([
        [/enhancements\/enhsxsb/, { status: 200, data }],
      ]);
      const core = await handleGetEnhancementSpot(ctx(connection), {
        enhancement_spot: 'ZSPOT',
      });
      const compact = await handleHandlerRead(
        ctx(connection),
        schema.parse({
          object_type: 'ENHANCEMENT_SPOT',
          part: 'metadata',
          object_name: 'ZSPOT',
        }),
      );
      for (const result of [core, compact]) {
        assert.equal(result.isError, true, text(result));
        assert.match(text(result), /Expected an ADT enhancement spot document/);
      }
      assert.equal(connection.calls.length, 2);
    });
  }

  for (const data of [
    html,
    '',
    '  ',
    '<enh:enhancement/>',
    '<enh:enhancement><enh:source>',
    '<unknown><truncated>',
    '<html><source>WA==</source></html>',
    '<html>-server = unavailable.</html>',
    '{"error":"unavailable"}',
  ]) {
    it(`rejects invalid plugin source ${JSON.stringify(data)} in Core and Compact`, async () => {
      const connection = connectionAnswering([
        [/enhancements\/enhoxhh/, { status: 200, data }],
      ]);
      const core = await handleGetEnhancementImpl(ctx(connection), {
        enhancement_name: 'ZPLUGIN',
        enhancement_spot: 'enhoxhh',
      });
      const compact = await handleHandlerRead(
        ctx(connection),
        schema.parse({
          object_type: 'ENHANCEMENT_IMPLEMENTATION',
          object_name: 'ZPLUGIN',
        }),
      );
      for (const result of [core, compact]) {
        assert.equal(result.isError, true, text(result));
        assert.equal(
          text(result),
          data.trim() === ''
            ? 'SAP returned no source for ZPLUGIN; the name may not exist.'
            : 'Expected ADT enhancement source',
        );
      }
      assert.equal(connection.calls.length, 2);
    });
  }

  for (const data of ['<fs>-a = 1.', "lv = '<html><body>x</body></html>'."]) {
    it(`keeps ABAP source verbatim in Core and Compact: ${data}`, async () => {
      const connection = connectionAnswering([
        [/enhancements\/enhoxhh/, { status: 200, data }],
      ]);
      const core = await handleGetEnhancementImpl(ctx(connection), {
        enhancement_name: 'ZPLUGIN',
        enhancement_spot: 'enhoxhh',
      });
      const compact = await handleHandlerRead(
        ctx(connection),
        schema.parse({
          object_type: 'ENHANCEMENT_IMPLEMENTATION',
          object_name: 'ZPLUGIN',
        }),
      );
      for (const result of [core, compact]) {
        assert.equal(result.isError, false, text(result));
        assert.equal(json(result).source_code, data);
      }
    });
  }

  it('keeps the same implementations in Core and Compact, including a root plugin', async () => {
    for (const [data, names] of [
      ['<enh:enhancements/>', []],
      [
        bindingsXml.replace(
          '</enh:enhancements>',
          '<enh:sourceCodePlugin adtcore:name="Z_PLUGIN" adtcore:type="ENHO/XHH"><enh:source>WA==</enh:source></enh:sourceCodePlugin></enh:enhancements>',
        ),
        ['ZIMPL', 'Z_PLUGIN'],
      ],
    ] as const) {
      const connection = connectionAnswering([
        [/enhancements\/elements/, { status: 200, data }],
      ]);
      const core = await handleGetEnhancements(ctx(connection), {
        ...program,
        detail: 'full',
      });
      const compact = await handleHandlerRead(
        ctx(connection),
        schema.parse({ ...program, part: 'enhancements' }),
      );
      assert.equal(core.isError, false, text(core));
      assert.equal(compact.isError, false, text(compact));
      assert.deepEqual(
        JSON.parse(text(core)).enhancements.map(
          ({ name }: { name: string }) => name,
        ),
        names,
      );
      assert.deepEqual(
        JSON.parse(text(compact)).implementations.map(
          ({ name }: { name: string }) => name,
        ),
        names,
      );
    }
  });
});

describe('Enhancement read arguments', () => {
  const schema = schemaOn(compactRead, 'onprem');
  const host = {
    part: 'enhancements',
    object_type: 'PROGRAM',
    object_name: 'ZMAIN',
  };

  it('uses full for detailed alone and honours explicit terse', async () => {
    const connection = connectionAnswering([
      [/enhancements\/elements/, { status: 200, data: bindingsXml }],
    ]);
    const full = await handleHandlerRead(
      ctx(connection),
      schema.parse({ ...host, detailed: true }),
    );
    assert.equal(full.isError, false, text(full));
    assertMatchObject(JSON.parse(text(full)), {
      detailed: true,
      enhancements: [{ name: 'ZIMPL', sourceCode: 'ENHANCEMENT' }],
    });
    const terse = await handleHandlerRead(
      ctx(connection),
      schema.parse({ ...host, detailed: true, detail: 'terse' }),
    );
    assert.equal(terse.isError, false, text(terse));
    assertMatchObject(JSON.parse(text(terse)), {
      implementations: [{ name: 'ZIMPL' }],
    });
    assert.doesNotMatch(text(terse), /sourceCode/);
  });

  for (const args of [
    {
      object_type: 'ENHANCEMENT_IMPLEMENTATION',
      part: 'source',
      object_name: 'ZA',
    },
    {
      object_type: 'ENHANCEMENT_IMPLEMENTATION',
      part: 'metadata',
      object_name: 'ZA',
    },
    {
      object_type: 'ENHANCEMENT_SPOT',
      part: 'metadata',
      object_name: 'ZA',
    },
  ]) {
    for (const [extra, field] of [
      // HandlerRead names every object by object_name: a second name in
      // the per-type field is no argument of it.
      args.object_type === 'ENHANCEMENT_SPOT'
        ? ([{ enhancement_spot: 'ZB' }, 'enhancement_spot'] as const)
        : ([{ enhancement_name: 'ZB' }, 'enhancement_name'] as const),
      [{ version: 'inactive' }, 'version'],
      [{ detail: 'raw' }, 'detail'],
      [{ detail: 'full' }, 'detail'],
      [{ detail: 'medium' }, 'detail'],
      [{ include_nested: true }, 'include_nested'],
    ] as const) {
      it(`refuses ${JSON.stringify(extra)} for ${args.object_type} ${args.part}`, () => {
        const result = schema.safeParse({ ...args, ...extra });
        assert.equal(result.success, false);
        assert.ok(
          result.error?.issues.some((issue) => namesField(issue, field)),
        );
      });
    }

    it(`accepts the same name and active version for ${args.object_type} ${args.part}`, async () => {
      const connection = connectionAnswering([
        [
          /enhoxhh\/za\/source\/main/,
          { status: 200, data: 'ENHANCEMENT 1 ZA.' },
        ],
        [/enhancements\/enhoxhh/, { status: 200, data: SOURCE_PLUGIN_XML }],
        [/enhancements\/enhsxsb/, { status: 200, data: BADI_SPOT_XML }],
        [
          /informationsystem\/search/,
          { status: 200, data: searchHit('ZA', 'ENHO/XHH') },
        ],
      ]);
      const result = await handleHandlerRead(
        ctx(connection),
        schema.parse({
          ...args,
          object_name: 'za',
          version: 'active',
          detail: 'terse',
        }),
      );
      assert.equal(result.isError, false, text(result));
      assert.match(connection.calls.at(-1)?.url ?? '', /version=active/);
    });
  }

  it('asks Compact callers to name only the implementation', () => {
    const narrow = listedJson(narrowedTo(['ENHANCEMENT_IMPLEMENTATION']));
    assert.equal(narrow.properties?.enhancement_spot, undefined);
    assert.doesNotMatch(JSON.stringify(listedJson(schema)), /enhoxhh/i);
    const attempted = schema.safeParse({
      object_type: 'ENHANCEMENT_IMPLEMENTATION',
      object_name: 'ZA',
      enhancement_spot: 'ZSPOT',
    });
    assert.equal(attempted.success, false);
    const message = attempted.error?.issues[0]?.message ?? '';
    assert.equal(
      message,
      'enhancement_spot is not an argument of HandlerRead: name the object by object_name.',
    );
    assert.doesNotMatch(message, /enhoxhh/i);
  });

  it('explains a BAdI implementation without Core collection instructions', async () => {
    const connection = connectionAnswering([
      [/enhancements\/enhoxhh/, { status: 404, data: '' }],
      [
        /informationsystem\/search/,
        { status: 200, data: searchHit('ZBADI', 'ENHO/XHB') },
      ],
    ]);
    const result = await handleHandlerRead(
      ctx(connection),
      schema.parse({
        object_type: 'ENHANCEMENT_IMPLEMENTATION',
        object_name: 'ZBADI',
      }),
    );
    assert.equal(result.isError, true);
    assert.match(
      text(result),
      /BAdI implementation .*has no source.*part metadata/,
    );
    assert.doesNotMatch(text(result), /enhoxhh|enhancement_spot/i);
  });

  const enhancementOptions = {
    detailed: true,
    include_nested: true,
    max_includes: 0,
    objects: [{ object_type: 'PROGRAM', object_name: 'ZOTHER' }],
  };

  it('publishes enhancement options only with the permitted hosts', () => {
    const noHosts = listedJson(narrowedTo(['DOMAIN']));
    const oneHost = listedJson(narrowedTo(['CLASS', 'DOMAIN']));
    const full = listedJson(schema);
    for (const option of [
      'detailed',
      'include_nested',
      'max_includes',
      'objects',
    ]) {
      assert.equal(noHosts.properties?.[option], undefined, option);
      assert.ok(oneHost.properties?.[option], option);
      assert.ok(full.properties?.[option], option);
    }
    const only = jsonAt(oneHost, 'objects', '[]', 'object_type');
    assert.deepEqual(
      only.const ?? only.enum,
      only.const === undefined ? ['CLASS'] : 'CLASS',
    );
    assert.deepEqual(jsonAt(full, 'objects', '[]', 'object_type').enum, [
      'CLASS',
      'PROGRAM',
      'INCLUDE',
      'FUNCTION_GROUP',
    ]);
  });

  for (const input of [
    { object_type: 'PROGRAM', object_name: 'ZMAIN', part: 'source' },
    { object_type: 'INCLUDE', object_name: 'ZINC', part: 'main_programs' },
    {
      object_type: 'ENHANCEMENT_IMPLEMENTATION',
      object_name: 'ZA',
      part: 'source',
    },
    {
      object_type: 'ENHANCEMENT_SPOT',
      object_name: 'ZA',
      part: 'metadata',
    },
  ]) {
    for (const [option, value] of Object.entries(enhancementOptions)) {
      it(`refuses ${option} on ${input.object_type} ${input.part}`, () => {
        const attempted = schema.safeParse({ ...input, [option]: value });
        assert.equal(attempted.success, false);
        const issue = attempted.error?.issues.find((each) =>
          namesField(each, option),
        );
        assert.equal(
          issue?.message,
          `${option} is not an argument of part ${input.part} of a ${input.object_type}`,
        );
      });
    }
    // HandlerRead takes an option only where a part reads it: false, which
    // asks for nothing, is refused off part enhancements as any value is.
    for (const option of ['detailed', 'include_nested']) {
      it(`refuses ${option}: false on ${input.object_type} ${input.part}: no argument of that part`, () => {
        const attempted = schema.safeParse({ ...input, [option]: false });
        assert.equal(attempted.success, false);
        assert.equal(
          attempted.error?.issues[0]?.message,
          `${option} is not an argument of part ${input.part} of a ${input.object_type}`,
        );
      });
    }
  }

  for (const [args, field] of [
    [
      {
        part: 'enhancements',
        objects: [{ object_type: 'PROGRAM', object_name: 'ZMAIN' }],
        parent_name: 'ZOTHER',
      },
      'parent_name',
    ],
    [{ ...host, enhancement_name: 'ZIMPL' }, 'enhancement_name'],
    [{ ...host, class_name: 'ZCLASS' }, 'class_name'],
    [{ ...host, domain_name: 'ZDOMAIN' }, 'domain_name'],
  ] as const) {
    it(`refuses ${field} on a program enhancement read`, () => {
      const result = schema.safeParse(args);
      assert.equal(result.success, false);
      assert.ok(namesField(result.error?.issues[0], field));
    });
  }

  for (const [surface, input] of [
    ['Core', coreEnhancements.inputSchema],
    ['Compact', schema],
  ] as const) {
    for (const [max_includes, include_nested, accepted] of [
      [0, true, true],
      [2, true, true],
      [-1, true, false],
      [0.5, true, false],
      [0, false, surface === 'Core'],
      [0, undefined, surface === 'Core'],
    ] as const) {
      it(`${surface} ${accepted ? 'accepts' : 'refuses'} max_includes=${max_includes} with include_nested=${include_nested}`, () => {
        const result = input.safeParse({
          ...host,
          max_includes,
          include_nested,
        });
        assert.equal(result.success, accepted);
        if (!result.success)
          assert.ok(namesField(result.error.issues[0], 'max_includes'));
      });
    }
  }
});
