/**
 * The outline's short refs (granular reads, Task 4), the served entries over
 * the recorded worlds with the shipped analyzer: a `parts` or `index` view
 * ref is `<index>.<check>` — it repeats neither the element's address nor the
 * include's handler list; `GetSourcePart` reads every one of them back to
 * the part its address reads (a class, a program with handlers and forms in
 * an include, a function group); a ref whose element changed, or past the
 * outline, is `not_found` beside the others' parts; the analyzer's own refs
 * still read. A report of the size of a large one (events in includes,
 * forms): its parts view of events and forms stays under a bound per element.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { codeAnalyzerOf } from '../../../lib/sourceParts/codeAnalyzer';
import {
  GetObjectOutlineSchema,
  GetSourcePartSchema,
} from '../../../lib/structuredAnswers';
import { declareSystemKind } from '../../../lib/systemKind';
import { servedEntries } from '../../helpers/servedEntries';
import {
  type Answer,
  PartsConnection,
  type Traced,
  world,
} from '../../helpers/sourcePartsWorld';
import { checkedAnswer } from '../structuredAnswers/checkAnswer';

type Connection = PartsConnection;

async function call(
  tool: 'GetObjectOutline' | 'GetSourcePart',
  connection: Connection,
  args: ToolArgs,
) {
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined, `${tool} is served`);
  const answer = await entry.call(
    { connection },
    tool === 'GetSourcePart' ? { detail: 'full', ...args } : args,
  );
  await checkedAnswer(
    tool === 'GetObjectOutline' ? GetObjectOutlineSchema : GetSourcePartSchema,
    answer,
  );
  const text = answer.content?.[0]?.text ?? 'null';
  return { isError: answer.isError, text, payload: JSON.parse(text) };
}

interface Element {
  type: string;
  name: string;
  readable: boolean;
  address?: Record<string, unknown>;
  ref?: string;
}

function elementsOf(payload: { elements?: Element[] }): Element[] {
  return payload.elements ?? [];
}

/** Whether `ref` is `<digits>.<8 hex>`: plain code, as the server reads it. */
function shortForm(ref: string): boolean {
  const [index = '', check = '', ...rest] = ref.split('.');
  return (
    rest.length === 0 &&
    index.length > 0 &&
    [...index].every((c) => c >= '0' && c <= '9') &&
    check.length === 8 &&
    [...check].every((c) => (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))
  );
}

/** What a part entry says, without the request-dependent etag. */
function partOf(entry: Record<string, unknown>) {
  const { etag: _etag, ...rest } = entry;
  return rest;
}

const OBJECTS = [
  { object_type: 'PROG/P', object_name: 'zprog' },
  { object_type: 'CLAS/OC', object_name: 'ZMCP_D1_276D_CL' },
  { object_type: 'FUGR/F', object_name: 'zfg' },
] as const;

describe('short refs: the parts and index views', () => {
  for (const object of OBJECTS) {
    it(`${object.object_type}: every readable element's ref is short, never the analyzer's`, async () => {
      const parts = await call('GetObjectOutline', world(), {
        ...object,
        view: 'parts',
      });
      assert.equal(parts.isError, false, parts.text);
      const readable = elementsOf(parts.payload).filter((e) => e.readable);
      assert.ok(readable.length > 0);
      for (const element of readable) {
        assert.ok(
          element.ref !== undefined && shortForm(element.ref),
          `${element.type} ${element.name}: ${element.ref}`,
        );
      }
      // The analyzer's ref is base64url JSON: none of it is left.
      assert.equal(parts.text.includes('eyJ2Ijox'), false);
    });
  }

  it("the index view's refs (compact HandlerRead) are short too", async () => {
    const entry = servedEntries('onprem').get('HandlerRead');
    assert.ok(entry !== undefined);
    const answer = await entry.call(
      { connection: world() },
      {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        part: 'outline',
        outline_view: 'index',
        element_types: ['PROG/PE'],
      },
    );
    const payload = JSON.parse(answer.content?.[0]?.text ?? 'null');
    const refs: string[] = (payload.elements ?? []).flatMap(
      (e: { ref?: string }) => (e.ref === undefined ? [] : [e.ref]),
    );
    // END-OF-SELECTION twice: neither is named by its type and name alone.
    assert.ok(refs.length >= 2, JSON.stringify(payload));
    for (const ref of refs) assert.ok(shortForm(ref), ref);
  });
});

describe('short refs: GetSourcePart reads each back', () => {
  for (const object of OBJECTS) {
    it(`${object.object_type}: by ref, each readable element answers the part its address answers`, async () => {
      const parts = await call('GetObjectOutline', world(), {
        ...object,
        view: 'parts',
      });
      const readable = elementsOf(parts.payload).filter(
        (e) => e.readable && e.ref !== undefined && e.address !== undefined,
      );
      assert.ok(readable.length > 0);
      const byRef = await call('GetSourcePart', world(), {
        ...object,
        targets: readable.map((e) => ({ ref: e.ref })),
      });
      const byAddress = await call('GetSourcePart', world(), {
        ...object,
        targets: readable.map((e) => ({ address: e.address })),
      });
      assert.equal(byRef.isError, false, byRef.text);
      const refParts: Record<string, unknown>[] = byRef.payload.parts;
      const addressParts: Record<string, unknown>[] = byAddress.payload.parts;
      assert.equal(refParts.length, readable.length);
      for (const [at, element] of readable.entries()) {
        const got = refParts[at];
        assert.ok(got !== undefined);
        assert.notEqual(
          got.kind,
          'refusal',
          `${element.name}: ${JSON.stringify(got)}`,
        );
        assert.deepEqual(
          partOf(got),
          partOf(addressParts[at] ?? {}),
          `${element.type} ${element.name}`,
        );
      }
    });
  }

  it('a ref whose element changed, and one past the outline: not_found beside the other part', async () => {
    const parts = await call('GetObjectOutline', world(), {
      object_type: 'PROG/P',
      object_name: 'zprog',
      view: 'parts',
    });
    const calc = elementsOf(parts.payload).find((e) => e.name === 'CALC');
    assert.ok(calc?.ref !== undefined);
    const [index = ''] = calc.ref.split('.');
    const answer = await call('GetSourcePart', world(), {
      object_type: 'PROG/P',
      object_name: 'zprog',
      targets: [
        { ref: `${index}.00000000` },
        { ref: '999.12345678' },
        { ref: calc.ref },
      ],
    });
    assert.equal(answer.isError, false, answer.text);
    const [changed, past, read] = answer.payload.parts;
    assert.equal(changed.kind, 'refusal');
    assert.equal(changed.code, 'not_found');
    assert.equal(past.code, 'not_found');
    assert.equal(read.kind, 'part');
    assert.equal(read.address.name, 'CALC');
  });
});

/**
 * A large report as the bench measured one (2026-12-17): `EVENTS` handlers
 * in each of two includes, `FORMS` forms in a third; each include's handler
 * list is what the analyzer's ref of each of its handlers carried.
 */
const EVENTS = 20;
const FORMS = 30;
const BIG = '/sap/bc/adt/programs/programs/zbig';
const includeOf = (name: string) =>
  `/sap/bc/adt/programs/includes/${name}/source/main`;
const eventName = (at: number) => `AT SELECTION-SCREEN ON P_FIELD_${at}`;

function bigOutline(): string {
  const context = '?context=%2fsap%2fbc%2fadt%2fprograms%2fprograms%2fzbig';
  const element = (name: string, type: string, include: string) =>
    `<abapsource:objectStructureElement adtcore:name="${name}" adtcore:type="${type}"><atom:link rel="http://www.sap.com/adt/relations/source/definitionIdentifier" href="${includeOf(include)}${context}#type=${type.replace('/', '%2F')};name=${encodeURIComponent(name)}"/></abapsource:objectStructureElement>`;
  const events = ['zbig_e1', 'zbig_e2'].flatMap((include) =>
    Array.from({ length: EVENTS }, (_, at) =>
      element(eventName(at), 'PROG/PE', include),
    ),
  );
  const forms = Array.from({ length: FORMS }, (_, at) =>
    element(`F_FORM_${at}`, 'PROG/PU', 'zbig_f1'),
  );
  return `<abapsource:objectStructureElement xml:base="${BIG}/source/main" adtcore:name="ZBIG" adtcore:type="PROG/P" xmlns:adtcore="http://www.sap.com/adt/core" xmlns:abapsource="http://www.sap.com/adt/abapsource" xmlns:atom="http://www.w3.org/2005/Atom"><atom:link rel="http://www.sap.com/adt/relations/source/definitionIdentifier" href="${BIG}"/>${[...events, ...forms].join('')}</abapsource:objectStructureElement>`;
}

const FORM_SOURCE = Array.from(
  { length: FORMS },
  (_, at) => `FORM f_form_${at}.\n  WRITE 'x'.\nENDFORM.`,
).join('\n');

function bigWorld(): Connection {
  const connection = new PartsConnection((request: Traced): Answer => {
    const { method, url } = request;
    if (url === '/sap/bc/adt/communication/batch') return { status: 202 };
    if (method === 'GET' && url.startsWith(`${BIG}/objectstructure`))
      return { status: 200, data: bigOutline() };
    if (method === 'GET' && url.startsWith(includeOf('zbig_f1')))
      return {
        status: 200,
        data: FORM_SOURCE,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      };
    if (method === 'POST' && url.includes('name=F_FORM_')) {
      const at = Number(url.slice(url.indexOf('name=F_FORM_') + 12));
      return {
        status: 200,
        data: `<?xml version="1.0" encoding="utf-8"?><adtcore:objectReference adtcore:uri="${includeOf('zbig_f1')}#start=${at * 3 + 1},5" xmlns:adtcore="http://www.sap.com/adt/core"/>`,
      };
    }
    throw new Error(`no answer for ${method} ${url}`);
  });
  declareSystemKind(connection, 'onprem');
  return connection;
}

describe('short refs: a large report', () => {
  it('its parts view of events and forms: refs a few bytes each, the whole under a bound per element', async () => {
    const parts = await call('GetObjectOutline', bigWorld(), {
      object_type: 'PROG/P',
      object_name: 'zbig',
      view: 'parts',
      element_types: ['PROG/PE', 'PROG/PU'],
    });
    assert.equal(parts.isError, false, parts.text);
    const elements = elementsOf(parts.payload);
    assert.equal(elements.length, 2 * EVENTS + FORMS);
    const refBytes = elements.reduce(
      (sum, e) => sum + Buffer.byteLength(e.ref ?? '', 'utf8'),
      0,
    );
    // Short refs: at most 12 bytes each (an index and 8 hex digits).
    assert.ok(refBytes <= 12 * elements.length, `refs ${refBytes} bytes`);
    // No handler list in the answer: an event's name appears in its own
    // element and its address only.
    const name = eventName(3);
    const times = parts.text.split(name).length - 1;
    assert.equal(times, 2 * 2, `${name} named ${times} times`);
    // The bound per element: its fields, its address and a short ref, the
    // forms' statements (interfaces) beside them.
    const bytes = Buffer.byteLength(parts.text, 'utf8');
    assert.ok(
      bytes <= 420 * elements.length,
      `parts view ${bytes} bytes for ${elements.length} elements`,
    );
    // Against the analyzer's refs the same answer carried before: each
    // event's ref held its address and its include's whole handler list.
    const outline = await codeAnalyzerOf({ connection: bigWorld() }).outline(
      { type: 'PROG/P', name: 'ZBIG' },
      { version: 'active' },
    );
    assert.ok(outline.kind === 'ok');
    const analyzerRefs = outline.value.elements.reduce(
      (sum, e) => sum + Buffer.byteLength(e.ref ?? '', 'utf8'),
      0,
    );
    const before = bytes - refBytes + analyzerRefs;
    assert.ok(
      bytes * 3 <= before,
      `parts view ${bytes} bytes, ${before} with the analyzer's refs`,
    );
    process.stderr.write(
      `parts view of ${elements.length} events and forms: ${bytes} bytes, ${before} with the analyzer's refs\n`,
    );
  });
});
