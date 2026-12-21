/**
 * `GetObjectOutline`'s parts view of a program of many includes under a read
 * buffer (the binaries make one by default): the includes the buffer holds
 * no entry for are read in one ADT batch and kept in the buffer; only those
 * it holds go alone, each sent with its `ETag` (an envelope refuses a
 * conditional part). Counted over a played program whose every include holds
 * one FORM: no buffer, an empty buffer, a partly filled one, a full one — the
 * answer the same each time.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import {
  InstanceReadBuffer,
  type ReadBufferScope,
} from '../../../lib/sourceParts/readBuffer';
import { declareSystemKind } from '../../../lib/systemKind';
import { servedEntries } from '../../helpers/servedEntries';
import {
  type Answer,
  PartsConnection,
  type Traced,
} from '../../helpers/sourcePartsWorld';

const COUNT = 40;
const PROGRAM = '/sap/bc/adt/programs/programs/zbig';
const MAIN = `${PROGRAM}/source/main`;
const CONTEXT = '?context=%2fsap%2fbc%2fadt%2fprograms%2fprograms%2fzbig';
const numbered = (at: number) => String(at).padStart(3, '0');
const includeName = (at: number) => `zbig_f${numbered(at)}`;
const includeUrl = (at: number) =>
  `/sap/bc/adt/programs/includes/${includeName(at)}/source/main`;
const indexes = Array.from({ length: COUNT }, (_, at) => at + 1);

/** The program's outline: one FORM `F<nnn>` in each include `ZBIG_F<nnn>`. */
function programOutline(): string {
  const forms = indexes.map(
    (at) =>
      `<abapsource:objectStructureElement adtcore:name="F${numbered(at)}" adtcore:type="PROG/PU"><atom:link rel="http://www.sap.com/adt/relations/source/definitionIdentifier" href="${includeUrl(at)}${CONTEXT}#type=PROG%2FPU;name=F${numbered(at)}"/></abapsource:objectStructureElement>`,
  );
  const includes = indexes.map(
    (at) =>
      `<abapsource:objectStructureElement adtcore:name="${includeName(at).toUpperCase()}" adtcore:type="PROG/I"><atom:link rel="http://www.sap.com/adt/relations/source/definitionIdentifier" href="${includeUrl(at)}${CONTEXT}"/></abapsource:objectStructureElement>`,
  );
  return `<abapsource:objectStructureElement xml:base="${MAIN}" adtcore:name="ZBIG" adtcore:type="PROG/P" xmlns:adtcore="http://www.sap.com/adt/core" xmlns:abapsource="http://www.sap.com/adt/abapsource" xmlns:atom="http://www.w3.org/2005/Atom"><atom:link rel="http://www.sap.com/adt/relations/source/definitionIdentifier" href="${PROGRAM}"/>${[...forms, ...includes].join('')}</abapsource:objectStructureElement>`;
}

const includeText = (at: number) =>
  `FORM f${numbered(at)} USING iv TYPE i.\n  WRITE iv.\nENDFORM.`;

function respond(request: Traced): Answer {
  const { method, url } = request;
  if (url === '/sap/bc/adt/communication/batch') return { status: 202 };
  if (method === 'GET' && url.startsWith(`${PROGRAM}/objectstructure`))
    return { status: 200, data: programOutline() };
  if (method === 'GET')
    for (const at of indexes)
      if (url.split('?')[0] === includeUrl(at))
        return {
          status: 200,
          data: includeText(at),
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            etag: `etag-${at}`,
          },
        };
  throw new Error(`no answer for ${method} ${url}`);
}

/**
 * The played system: a conditional read (`If-None-Match`) of an include
 * whose `ETag` it holds answers `304`, traced as `COND <path>`; every other
 * request as the parts world answers it.
 */
class ConditionalConnection extends PartsConnection {
  constructor() {
    super(respond);
  }

  override async makeAdtRequest(
    options: IAbapRequestOptions,
  ): Promise<IAdtWireResponse> {
    const sent = Object.entries(options.headers ?? {}).find(
      ([name]) => name.toLowerCase() === 'if-none-match',
    )?.[1];
    if (sent === undefined) return super.makeAdtRequest(options);
    this.trace.push({ method: 'COND', url: options.url, stateful: false });
    return {
      status: 304,
      statusText: 'Not Modified',
      headers: { etag: String(sent) },
      data: '',
    };
  }
}

async function outline(
  connection: ConditionalConnection,
  args: ToolArgs,
  readBuffer: ReadBufferScope | undefined,
) {
  const entry = servedEntries('onprem').get('GetObjectOutline');
  assert.ok(entry !== undefined);
  const answer = await entry.call(
    { connection, ...(readBuffer === undefined ? {} : { readBuffer }) },
    args,
  );
  assert.equal(answer.isError, false, answer.content?.[0]?.text);
  return answer.content?.[0]?.text;
}

const PARTS = {
  object_type: 'PROG/P',
  object_name: 'zbig',
  view: 'parts',
  source_of: ['PROG/PU'],
};

/** The trace in counts: alone, in envelopes (parts), conditional. */
function counted(connection: ConditionalConnection) {
  const envelopes = new Set(
    connection.trace.flatMap((each) =>
      each.envelope === undefined ? [] : [each.envelope],
    ),
  );
  return {
    alone: connection.trace.filter(
      (each) => each.envelope === undefined && each.method === 'GET',
    ).length,
    envelopes: envelopes.size,
    parts: connection.trace.filter((each) => each.envelope !== undefined)
      .length,
    conditional: connection.trace.filter((each) => each.method === 'COND')
      .length,
    navigations: connection.trace.filter((each) =>
      each.url.includes('/navigation/target'),
    ).length,
  };
}

function connected(): ConditionalConnection {
  const connection = new ConditionalConnection();
  declareSystemKind(connection, 'onprem');
  return connection;
}

describe('GetObjectOutline parts of a program of many includes: the read buffer', () => {
  it('no buffer: the outline alone, every include in one envelope, no navigation', async () => {
    const connection = connected();
    await outline(connection, PARTS, undefined);
    assert.deepStrictEqual(counted(connection), {
      alone: 1,
      envelopes: 1,
      parts: COUNT,
      conditional: 0,
      navigations: 0,
    });
  });

  it('an empty buffer: every include in one envelope, kept; the next call sends each alone with its ETag, the same answer', async () => {
    const buffer = new InstanceReadBuffer().scope('instance');
    const first = connected();
    const answer = await outline(first, PARTS, buffer);
    assert.deepStrictEqual(counted(first), {
      alone: 1,
      envelopes: 1,
      parts: COUNT,
      conditional: 0,
      navigations: 0,
    });
    assert.equal(JSON.parse(answer ?? 'null').parts.length, COUNT);
    const second = connected();
    assert.equal(await outline(second, PARTS, buffer), answer);
    assert.deepStrictEqual(counted(second), {
      alone: 1,
      envelopes: 0,
      parts: 0,
      conditional: COUNT,
      navigations: 0,
    });
    assert.equal(await outline(connected(), PARTS, undefined), answer);
  });

  it('a partly filled buffer: the kept includes alone with their ETag, the others in one envelope', async () => {
    const buffer = new InstanceReadBuffer().scope('instance');
    // F001..F009: nine includes read and kept.
    const filling = connected();
    await outline(filling, { ...PARTS, element_name: 'F00*' }, buffer);
    assert.deepStrictEqual(counted(filling), {
      alone: 1,
      envelopes: 1,
      parts: 9,
      conditional: 0,
      navigations: 0,
    });
    const connection = connected();
    const answer = await outline(connection, PARTS, buffer);
    assert.deepStrictEqual(counted(connection), {
      alone: 1,
      envelopes: 1,
      parts: COUNT - 9,
      conditional: 9,
      navigations: 0,
    });
    assert.equal(await outline(connected(), PARTS, undefined), answer);
  });
});
