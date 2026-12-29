/**
 * GetATCResult with SAP's full texts (fr0ster/mcp-abap-adt#497): the stored
 * result, loaded into a new worklist when it has findings, answered with the
 * worklist's texts only when its findings are the result's — the loaded set,
 * else the set of kind ALL with the objects the loaded set left out, else the
 * result itself with the reason first.
 *
 * SAP is the recorded corpus (`tests/fixtures/adt/atc-result-texts-*`,
 * SAP_BASIS 816, 2026-12-29, trimmed): a connection answers each request by
 * its method and path, so the real adt-clients members build and send them.
 * A case that needs a shape SAP did not answer here (a class method's
 * fragment, equal findings, an exemption) edits those recorded documents.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { handleGetATCResult } from '../../../handlers/atc/high/handleGetATCResult';
import { InstanceReadBuffer } from '../../../lib/sourceParts/readBuffer';
import { declareSystemKind } from '../../../lib/systemKind';
import { corpusBody } from '../../helpers/adtCorpus';

const EQUAL = {
  id: '0CC47A1E68C11FE280DB638BEC21D5CE',
  worklist: '0CC47A1E68C11FE280E75C734FDDB5CE',
  result: corpusBody(
    'atc-result-texts-equal--01-results-0cc47a1e68c11fe280db638bec21d5ce',
  ),
  created: corpusBody('atc-result-texts-equal--02-atc-worklists'),
  loaded: corpusBody(
    'atc-result-texts-equal--04-worklists-0cc47a1e68c11fe280e75c734fddb5ce',
  ),
};
const LEFT_OUT = {
  id: '0CC47A1E68C11FE1BDF34303C57655CB',
  worklist: '0CC47A1E68C11FE280E75EAB7A1635CE',
  result: corpusBody(
    'atc-result-texts-left-out--01-results-0cc47a1e68c11fe1bdf34303c57655cb',
  ),
  created: corpusBody('atc-result-texts-left-out--02-atc-worklists'),
  loaded: corpusBody(
    'atc-result-texts-left-out--04-worklists-0cc47a1e68c11fe280e75eab7a1635ce',
  ),
  all: corpusBody(
    'atc-result-texts-left-out--05-worklists-0cc47a1e68c11fe280e75eab7a1635ce-all',
  ),
};
const DIFFERS_ALL = corpusBody(
  'atc-result-texts-differs--05-worklists-0cc47a1e68c11fe280e75eab7a1635ce-all',
);
const EMPTY_WORKLIST = corpusBody(
  'atc-result-texts-unknown--04-worklists-0cc47a1e68c11fe280e75c734fddb5ce',
);
const ALL_SET = '00000000000000000000000000000000';

/** What SAP answers one request: a body, a refusal with its status, or nothing. */
type Answer =
  | { readonly body: string; readonly headers?: Record<string, string> }
  | { readonly refuse: number }
  | { readonly unanswered: true };

/** The steps of the read, by the request each sends. */
function stepsOf(id: string, worklist: string) {
  return {
    result: `GET /sap/bc/adt/atc/results/${id}`,
    create: 'POST /sap/bc/adt/atc/worklists',
    load: `PUT /sap/bc/adt/atc/result/worklist/${worklist}/${id}`,
    worklist: `GET /sap/bc/adt/atc/worklists/${worklist}`,
    all: `GET /sap/bc/adt/atc/worklists/${worklist}/${ALL_SET}`,
  } as const;
}

type Steps = ReturnType<typeof stepsOf>;
type Step = keyof Steps;

/** A connection answering each request by its method and path; every request sent, in order. */
function sapOf(
  steps: Steps,
  answers: Partial<Record<Step | string, Answer>>,
): IAbapConnection & { readonly sent: string[] } {
  const sent: string[] = [];
  const stepOfRequest = (request: string): string =>
    (Object.keys(steps) as Step[]).find((s) => steps[s] === request) ?? request;
  return {
    sent,
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId: () => null,
    setSessionType() {},
    async makeAdtRequest<T = unknown, D = unknown>(
      options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<T, D>> {
      const request = `${options.method.toUpperCase()} ${options.url.split('?')[0]}`;
      sent.push(request);
      const answer = answers[stepOfRequest(request)];
      if (answer === undefined) throw new Error(`no answer for ${request}`);
      if ('unanswered' in answer) {
        throw Object.assign(new Error('socket hang up'), {
          code: 'ECONNRESET',
        });
      }
      if ('refuse' in answer) {
        throw Object.assign(new Error(`refused ${answer.refuse}`), {
          response: {
            status: answer.refuse,
            statusText: 'refused',
            headers: { 'content-type': 'application/xml' },
            data: `<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionResourceNoAccess"/><message lang="EN">No access ${answer.refuse}</message></exc:exception>`,
          },
        });
      }
      return {
        status: 200,
        statusText: 'OK',
        headers: answer.headers ?? {},
        data: answer.body as T,
      };
    },
  };
}

/** The whole read answered: the result, a worklist created and loaded, its findings. */
const equalAnswers = (loaded = EQUAL.loaded): Record<string, Answer> => ({
  result: { body: EQUAL.result },
  create: { body: EQUAL.created },
  load: { body: '' },
  worklist: { body: loaded },
});

const EQUAL_STEPS = stepsOf(EQUAL.id, EQUAL.worklist);
const LEFT_OUT_STEPS = stepsOf(LEFT_OUT.id, LEFT_OUT.worklist);

const leftOutAnswers = (all = LEFT_OUT.all): Record<string, Answer> => ({
  result: { body: LEFT_OUT.result },
  create: { body: LEFT_OUT.created },
  load: { body: '' },
  worklist: { body: LEFT_OUT.loaded },
  all: { body: all },
});

interface Call {
  readonly display_id: string;
  readonly detail?: 'terse' | 'medium' | 'full' | 'raw';
  readonly from?: number;
  readonly count?: number;
}

/** GetATCResult over `sap`: its answer, its first text. */
async function call(
  sap: IAbapConnection,
  args: Call,
  readBuffer?: ReturnType<InstanceReadBuffer['scope']>,
) {
  declareSystemKind(sap, 'onprem');
  const result = await handleGetATCResult(
    { connection: sap, ...(readBuffer === undefined ? {} : { readBuffer }) },
    { detail: 'full', ...args },
  );
  const text = result.content[0]?.text ?? '';
  return { result, text };
}

/** The JSON of a full answer. */
async function full(sap: IAbapConnection, args: Call) {
  const { result, text } = await call(sap, args);
  assert.equal(result.isError, false, text);
  return JSON.parse(text);
}

const messagesOf = (answer: { findings: Array<{ message: string }> }) =>
  answer.findings.map((finding) => finding.message);

/** The `messageTitle` of every finding of a document, in order. */
function titlesOf(document: string): string[] {
  const titles: string[] = [];
  const marker = 'atcfinding:messageTitle="';
  let at = document.indexOf(marker);
  while (at >= 0) {
    const start = at + marker.length;
    const end = document.indexOf('"', start);
    titles.push(
      document
        .slice(start, end)
        .split('&gt;')
        .join('>')
        .split('&lt;')
        .join('<')
        .split('&amp;')
        .join('&'),
    );
    at = document.indexOf(marker, end);
  }
  return titles;
}

/** `document` with every `from` replaced by `to`. */
const swapped = (document: string, from: string, to: string) =>
  document.split(from).join(to);

describe('GetATCResult: the worklist holds the result', () => {
  it("answers the worklist's full texts; the four requests, in order", async () => {
    const sap = sapOf(EQUAL_STEPS, equalAnswers());
    const answer = await full(sap, { display_id: EQUAL.id });
    assert.deepStrictEqual(sap.sent, [
      EQUAL_STEPS.result,
      EQUAL_STEPS.create,
      EQUAL_STEPS.load,
      EQUAL_STEPS.worklist,
    ]);
    assert.deepStrictEqual(messagesOf(answer), titlesOf(EQUAL.loaded));
    assert.notDeepStrictEqual(messagesOf(answer), titlesOf(EQUAL.result));
    assert.equal(answer.worklist_id, EQUAL.worklist);
    assert.equal(answer.finding_count, 4);
    assert.equal('note' in answer, false);
    assert.equal('no_longer_reported' in answer, false);
  });

  it('the header is the stored result’s, the counts the findings answered', async () => {
    const answer = await full(sapOf(EQUAL_STEPS, equalAnswers()), {
      display_id: EQUAL.id,
    });
    assert.equal(answer.display_id, EQUAL.id);
    assert.equal(answer.check_variant, 'S4HANA_READINESS_2023');
    assert.deepStrictEqual(answer.by_priority, { '3': 4 });
  });
});

describe('GetATCResult: the result has no finding', () => {
  const open = EQUAL.result.indexOf('<atcresult:objects>');
  const close =
    EQUAL.result.indexOf('</atcresult:objects>') +
    '</atcresult:objects>'.length;
  const none = `${EQUAL.result.slice(0, open)}<atcresult:objects/>${EQUAL.result.slice(close)}`;

  it('count alone: an empty page, the total 0', async () => {
    const answer = await full(sapOf(EQUAL_STEPS, { result: { body: none } }), {
      display_id: EQUAL.id,
      count: 5,
    });
    assert.deepStrictEqual(
      [answer.finding_count, answer.from, answer.count, answer.findings],
      [0, 1, 0, []],
    );
  });

  it('from 2 lies past the findings', async () => {
    const { result, text } = await call(
      sapOf(EQUAL_STEPS, { result: { body: none } }),
      { display_id: EQUAL.id, from: 2 },
    );
    assert.equal(result.isError, true);
    assert.ok(
      text.includes(
        'from 2 lies past the findings: the result has 0 finding(s).',
      ),
      text,
    );
  });

  it('answers the result and sends nothing else', async () => {
    const sap = sapOf(EQUAL_STEPS, { result: { body: none } });
    const answer = await full(sap, { display_id: EQUAL.id });
    assert.deepStrictEqual(sap.sent, [EQUAL_STEPS.result]);
    assert.equal(answer.finding_count, 0);
    assert.equal('worklist_id' in answer, false);
    assert.equal('note' in answer, false);
  });
});

describe('GetATCResult: the loaded set is short of objects', () => {
  it('answers the ALL set, read by its kind, and names each object left out with its count', async () => {
    const sap = sapOf(LEFT_OUT_STEPS, leftOutAnswers());
    const answer = await full(sap, { display_id: LEFT_OUT.id });
    assert.deepStrictEqual(sap.sent, [
      LEFT_OUT_STEPS.result,
      LEFT_OUT_STEPS.create,
      LEFT_OUT_STEPS.load,
      LEFT_OUT_STEPS.worklist,
      LEFT_OUT_STEPS.all,
    ]);
    // The ALL set's texts, in the result's order.
    assert.deepStrictEqual(
      [...messagesOf(answer)].sort(),
      [...titlesOf(LEFT_OUT.all)].sort(),
    );
    assert.deepStrictEqual(linesAnswered(answer), linesOf(LEFT_OUT.result));
    assert.deepStrictEqual(answer.no_longer_reported, [
      {
        object: 'ZLC_S4_REMEDIATION_2_8',
        object_type: 'CLAS',
        finding_count: 2,
      },
      {
        object: 'ZQM_S4_REMEDIATION_TEST_8',
        object_type: 'ENHO',
        finding_count: 1,
      },
    ]);
    assert.equal('note' in answer, false);
  });

  it('terse: a # line per object left out, before the rows', async () => {
    const { text } = await call(sapOf(LEFT_OUT_STEPS, leftOutAnswers()), {
      display_id: LEFT_OUT.id,
      detail: 'terse',
    });
    const lines = text.split('\n');
    assert.ok(
      lines.includes('# no_longer_reported CLAS ZLC_S4_REMEDIATION_2_8 2'),
      text,
    );
    assert.ok(
      lines.includes('# no_longer_reported ENHO ZQM_S4_REMEDIATION_TEST_8 1'),
      text,
    );
    assert.ok(lines.includes(`# worklist ${LEFT_OUT.worklist}`), text);
  });

  it('the set of kind ALL is found by its kind, whatever its name', async () => {
    const renamed = 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF';
    const loaded = swapped(
      LEFT_OUT.loaded,
      `atcworklist:name="${ALL_SET}"`,
      `atcworklist:name="${renamed}"`,
    );
    const sap = sapOf(LEFT_OUT_STEPS, {
      ...leftOutAnswers(),
      worklist: { body: loaded },
      [`GET /sap/bc/adt/atc/worklists/${LEFT_OUT.worklist}/${renamed}`]: {
        body: LEFT_OUT.all,
      },
    });
    const answer = await full(sap, { display_id: LEFT_OUT.id });
    assert.equal(
      sap.sent.at(-1),
      `GET /sap/bc/adt/atc/worklists/${LEFT_OUT.worklist}/${renamed}`,
    );
    assert.equal(answer.no_longer_reported.length, 2);
  });
});

describe('GetATCResult: neither the worklist nor its ALL set is the result', () => {
  it("answers the result's short texts, the note first saying why", async () => {
    const sap = sapOf(LEFT_OUT_STEPS, leftOutAnswers(DIFFERS_ALL));
    const answer = await full(sap, { display_id: LEFT_OUT.id });
    assert.deepStrictEqual(Object.keys(answer).slice(0, 2), [
      'success',
      'note',
    ]);
    assert.equal(
      answer.note,
      `The findings carry SAP's short texts from the stored result: neither the worklist ${LEFT_OUT.worklist} (2 finding(s)) nor its object set of kind ALL (4) holds the result's 5 findings.`,
    );
    assert.deepStrictEqual(messagesOf(answer), titlesOf(LEFT_OUT.result));
    assert.ok(
      answer.findings.every(
        (f: { short_text?: true }) => f.short_text === true,
      ),
      JSON.stringify(answer.findings),
    );
    assert.equal(answer.worklist_id, LEFT_OUT.worklist);
    assert.equal('no_longer_reported' in answer, false);
  });

  it('terse: the note is the first line, every row marked short', async () => {
    const { text } = await call(
      sapOf(LEFT_OUT_STEPS, leftOutAnswers(DIFFERS_ALL)),
      { display_id: LEFT_OUT.id, detail: 'terse' },
    );
    const lines = text.split('\n');
    const header = lines.findIndex((line) => line.startsWith('object\t'));
    const column = (lines[header] ?? '').split('\t').indexOf('short_text');
    const rows = lines.slice(header + 1).filter((line) => line !== '');
    assert.equal(rows.length, 5, text);
    assert.deepStrictEqual(
      rows.map((row) => row.split('\t')[column]),
      ['yes', 'yes', 'yes', 'yes', 'yes'],
      text,
    );
    assert.ok(
      text
        .split('\n')[0]
        ?.startsWith(
          "# note The findings carry SAP's short texts from the stored result: ",
        ),
      text,
    );
  });

  it('an unknown display id (the PUT answers 200, the worklist stays empty): the result, and why', async () => {
    const sap = sapOf(EQUAL_STEPS, {
      ...equalAnswers(EMPTY_WORKLIST),
      all: { body: EMPTY_WORKLIST },
    });
    const answer = await full(sap, { display_id: EQUAL.id });
    assert.equal(
      answer.note,
      `The findings carry SAP's short texts from the stored result: neither the worklist ${EQUAL.worklist} (0 finding(s)) nor its object set of kind ALL (0) holds the result's 4 findings.`,
    );
    assert.deepStrictEqual(messagesOf(answer), titlesOf(EQUAL.result));
  });

  it('a worklist that lists no set of kind ALL: no fourth request, the result, and why', async () => {
    const noAll = swapped(
      EMPTY_WORKLIST,
      'atcworklist:kind="ALL"',
      'atcworklist:kind="IMPORTED_RESULT"',
    );
    const sap = sapOf(EQUAL_STEPS, equalAnswers(noAll));
    const answer = await full(sap, { display_id: EQUAL.id });
    assert.equal(sap.sent.length, 4);
    assert.equal(
      answer.note,
      `The findings carry SAP's short texts from the stored result: the worklist ${EQUAL.worklist} holds 0 finding(s), not the result's 4, and lists no object set of kind ALL.`,
    );
  });
});

describe('GetATCResult: SAP refuses a step', () => {
  for (const [step, words, sentCount] of [
    ['create', 'creating the worklist', 2],
    ['load', 'loading the result into the worklist', 3],
    ['worklist', 'reading the worklist', 4],
    ['all', "reading the worklist's object set of kind ALL", 5],
  ] as const) {
    it(`a 403 at ${step}: the result's findings, the note naming the step and SAP's answer`, async () => {
      const sap = sapOf(LEFT_OUT_STEPS, {
        ...leftOutAnswers(),
        [step]: { refuse: 403 },
      });
      const answer = await full(sap, { display_id: LEFT_OUT.id });
      assert.equal(sap.sent.length, sentCount);
      assert.ok(
        answer.note.startsWith(
          `The findings carry SAP's short texts from the stored result: SAP refused ${words} (403)`,
        ),
        answer.note,
      );
      assert.ok(answer.note.includes('No access 403'), answer.note);
      assert.deepStrictEqual(messagesOf(answer), titlesOf(LEFT_OUT.result));
      assert.equal(
        'worklist_id' in answer,
        step !== 'create',
        JSON.stringify(answer),
      );
    });

    it(`a 401 at ${step} ends the call with the error`, async () => {
      const sap = sapOf(LEFT_OUT_STEPS, {
        ...leftOutAnswers(),
        [step]: { refuse: 401 },
      });
      const { result, text } = await call(sap, { display_id: LEFT_OUT.id });
      assert.equal(result.isError, true, text);
      assert.equal(sap.sent.length, sentCount);
    });

    it(`no answer at ${step} ends the call with the error`, async () => {
      const sap = sapOf(LEFT_OUT_STEPS, {
        ...leftOutAnswers(),
        [step]: { unanswered: true },
      });
      const { result, text } = await call(sap, { display_id: LEFT_OUT.id });
      assert.equal(result.isError, true, text);
    });
  }
});

/** The two CFGENOP findings of the equal case, at the locations given. */
function withLocations(document: string, first: string, second: string) {
  const source = '/sap/bc/adt/oo/classes/zlt_cl_cfgenop_2215424/source/main';
  return swapped(
    swapped(document, `${source}#start=14,0"`, `${source}${first}"`),
    `${source}#start=22,0"`,
    `${source}${second}"`,
  );
}

const M_ONE = '#type=CLAS%2FOM;name=M_ONE;start=3';
const M_TWO = '#type=CLAS%2FOM;name=M_TWO;start=3';

/** ZLT_CL_CFGENOP_2215424's object structure: M_ONE from line 10, M_TWO from line 20. */
const METHODS_STRUCTURE =
  '<abapsource:objectStructureElement adtcore:name="ZLT_CL_CFGENOP_2215424" adtcore:type="CLAS/OC" xmlns:adtcore="http://www.sap.com/adt/core" xmlns:abapsource="http://www.sap.com/adt/abapsource" xmlns:atom="http://www.w3.org/2005/Atom">' +
  '<abapsource:objectStructureElement adtcore:type="CLAS/OM" adtcore:name="M_ONE"><atom:link rel="http://www.sap.com/adt/relations/source/implementationBlock" href="./source/main#start=10,2;end=15,11"/></abapsource:objectStructureElement>' +
  '<abapsource:objectStructureElement adtcore:type="CLAS/OM" adtcore:name="M_TWO"><atom:link rel="http://www.sap.com/adt/relations/source/implementationBlock" href="./source/main#start=20,2;end=25,11"/></abapsource:objectStructureElement>' +
  '</abapsource:objectStructureElement>';
const STRUCTURE =
  'GET /sap/bc/adt/oo/classes/zlt_cl_cfgenop_2215424/objectstructure';

describe('GetATCResult: findings are matched on SAP’s location as sent, before their lines are placed', () => {
  it('two methods with the same relative start stay two findings, each placed in its method', async () => {
    const result = withLocations(EQUAL.result, M_ONE, M_TWO);
    const loaded = withLocations(EQUAL.loaded, M_ONE, M_TWO);
    const sap = sapOf(EQUAL_STEPS, {
      ...equalAnswers(loaded),
      result: { body: result },
      [STRUCTURE]: { body: METHODS_STRUCTURE },
    });
    const answer = await full(sap, { display_id: EQUAL.id });
    assert.equal('note' in answer, false, answer.note);
    const placed = answer.findings
      .filter((f: { method?: string }) => f.method !== undefined)
      .map((f: { method: string; method_line: number; line: number }) => [
        f.method,
        f.method_line,
        f.line,
      ]);
    assert.deepStrictEqual(placed, [
      ['M_ONE', 3, 12],
      ['M_TWO', 3, 22],
    ]);
    // Matched first: the structure is read after the worklist, once.
    assert.deepStrictEqual(sap.sent.slice(4), [STRUCTURE]);
  });

  it('M_ONE’s finding missing and M_TWO’s twice is a difference, though the starts are the same', async () => {
    const result = withLocations(EQUAL.result, M_ONE, M_TWO);
    const loaded = withLocations(EQUAL.loaded, M_TWO, M_TWO);
    const sap = sapOf(EQUAL_STEPS, {
      ...equalAnswers(loaded),
      result: { body: result },
      all: { body: loaded },
      [STRUCTURE]: { body: METHODS_STRUCTURE },
    });
    const answer = await full(sap, { display_id: EQUAL.id });
    assert.ok(
      answer.note.startsWith(
        "The findings carry SAP's short texts from the stored result: neither",
      ),
      answer.note,
    );
  });

  it('two equal findings are both kept', async () => {
    const result = withLocations(EQUAL.result, '#start=14,0', '#start=14,0');
    const loaded = withLocations(EQUAL.loaded, '#start=14,0', '#start=14,0');
    const answer = await full(
      sapOf(EQUAL_STEPS, { ...equalAnswers(loaded), result: { body: result } }),
      { display_id: EQUAL.id },
    );
    assert.equal('note' in answer, false, answer.note);
    assert.equal(answer.finding_count, 4);
    assert.equal(
      answer.findings.filter(
        (f: { object: string; line: number }) =>
          f.object === 'ZLT_CL_CFGENOP_2215424' && f.line === 14,
      ).length,
      2,
    );
  });

  it('one of two equal findings in the loaded set is a difference: the ALL set holding both answers', async () => {
    const result = withLocations(EQUAL.result, '#start=14,0', '#start=14,0');
    const both = withLocations(EQUAL.loaded, '#start=14,0', '#start=14,0');
    // The loaded set without the second: its location names another source.
    const one = withLocations(
      EQUAL.loaded,
      '#start=14,0',
      '/../../zlt_other/source/main#start=14,0',
    );
    const sap = sapOf(EQUAL_STEPS, {
      ...equalAnswers(one),
      result: { body: result },
      all: { body: both },
    });
    const answer = await full(sap, { display_id: EQUAL.id });
    assert.equal(sap.sent.at(-1), EQUAL_STEPS.all);
    assert.equal('note' in answer, false, answer.note);
    assert.equal(answer.finding_count, 4);
  });

  it('one equal finding more than the result is a difference', async () => {
    // The worklist holds every finding of the result, and one of them twice.
    const source = '/sap/bc/adt/oo/classes/zlt_cl_cfgenop_2215424/source/main';
    const once = duplicateFinding(EQUAL.loaded, `${source}#start=14,0`);
    const sap = sapOf(EQUAL_STEPS, {
      ...equalAnswers(once),
      all: { body: once },
    });
    const answer = await full(sap, { display_id: EQUAL.id });
    assert.equal(sap.sent.at(-1), EQUAL_STEPS.all);
    assert.ok(answer.note.includes('neither'), answer.note);
    assert.deepStrictEqual(messagesOf(answer), titlesOf(EQUAL.result));
  });
});

describe('GetATCResult: a finding is matched within its object', () => {
  it('without a location, a finding of another object with the same check, message and priority is a difference', async () => {
    const source = '/sap/bc/adt/oo/classes/zlt_cl_cfgenop_2215424/source/main';
    const unplaced = (document: string) =>
      swapped(
        swapped(document, ` atcfinding:location="${source}#start=14,0"`, ''),
        ` atcfinding:location="${source}#start=22,0"`,
        '',
      );
    const result = unplaced(EQUAL.result);
    // The worklist's findings the same, but of another class.
    const elsewhere = swapped(
      unplaced(EQUAL.loaded),
      'adtcore:name="ZLT_CL_CFGENOP_2215424"',
      'adtcore:name="ZLT_CL_OTHER"',
    );
    const sap = sapOf(EQUAL_STEPS, {
      ...equalAnswers(elsewhere),
      result: { body: result },
      all: { body: elsewhere },
    });
    const answer = await full(sap, { display_id: EQUAL.id });
    assert.equal(sap.sent.at(-1), EQUAL_STEPS.all);
    assert.ok(answer.note?.includes('neither'), JSON.stringify(answer));
    assert.deepStrictEqual(
      answer.findings.map((f: { object: string }) => f.object),
      [
        'ZLT_CL_CFGENOP_2215424',
        'ZLT_CL_CFGENOP_2215424',
        'ZLT_CL_CFGENPAR_2215424',
        'ZLT_CL_CFGENPAR_2215424',
      ],
    );
  });
});

/** `document` with the finding at `location` given twice. */
function duplicateFinding(document: string, location: string): string {
  const marker = `atcfinding:location="${location}"`;
  const at = document.indexOf(marker);
  const start = document.lastIndexOf('<atcfinding:finding ', at);
  const end =
    document.indexOf('</atcfinding:finding>', at) +
    '</atcfinding:finding>'.length;
  return (
    document.slice(0, end) + document.slice(start, end) + document.slice(end)
  );
}

describe('GetATCResult: an exempted finding the worklist lacks', () => {
  it('is taken from the result, short_text set, and the note says so', async () => {
    // The second CFGENOP finding exempted in the result, and not in the worklist.
    const source = '/sap/bc/adt/oo/classes/zlt_cl_cfgenop_2215424/source/main';
    const marker = `atcfinding:location="${source}#start=22,0"`;
    const at = EQUAL.result.indexOf(marker);
    const approval = EQUAL.result.indexOf('atcfinding:exemptionKind=""', at);
    const exempted = `${EQUAL.result.slice(0, approval)}atcfinding:exemptionKind="A"${EQUAL.result.slice(approval + 'atcfinding:exemptionKind=""'.length)}`;
    const loaded = withLocations(
      EQUAL.loaded,
      '#start=14,0',
      '/../../zlt_other/source/main#start=1,0',
    );
    // The ALL set as the loaded one: the exempted finding is missing there too.
    const sap = sapOf(EQUAL_STEPS, {
      ...equalAnswers(loaded),
      result: { body: exempted },
      all: { body: loaded },
    });
    // The loaded set holds a finding the result does not: not equal, nor
    // is the ALL set. Without that one, the exemption alone is no difference.
    const differing = await full(sap, { display_id: EQUAL.id });
    assert.ok(differing.note.includes('neither'), differing.note);

    const onlyLacking = removeFinding(EQUAL.loaded, `${source}#start=22,0`);
    const answer = await full(
      sapOf(EQUAL_STEPS, {
        ...equalAnswers(onlyLacking),
        result: { body: exempted },
      }),
      { display_id: EQUAL.id },
    );
    assert.equal(answer.finding_count, 4);
    const short = answer.findings.filter(
      (f: { short_text?: boolean }) => f.short_text === true,
    );
    assert.equal(short.length, 1);
    assert.equal(short[0].exemption_kind, 'A');
    assert.equal(short[0].message, 'CALL FUNCTION Generic Operand');
    assert.equal(
      answer.note,
      "1 finding(s) carry SAP's short text: the stored result marks them exempted, and the worklist, read without exempted findings, answered no finding for them. They are taken from the result, each marked short_text; the other findings carry the worklist's texts.",
    );

    // Terse: the note first, and the short row marked in its own column.
    const { text } = await call(
      sapOf(EQUAL_STEPS, {
        ...equalAnswers(onlyLacking),
        result: { body: exempted },
      }),
      { display_id: EQUAL.id, detail: 'terse' },
    );
    const lines = text.split('\n');
    assert.ok(
      lines[0]?.startsWith("# note 1 finding(s) carry SAP's short text: "),
      text,
    );
    const header = lines.find((line) => line.startsWith('object\t')) ?? '';
    const column = header.split('\t').indexOf('short_text');
    assert.ok(column >= 0, header);
    const rows = lines.filter(
      (line) => line.startsWith('ZLT_CL_') && line.includes('\t'),
    );
    assert.deepStrictEqual(
      rows.map((row) => row.split('\t')[column]),
      ['', 'yes', '', ''],
      text,
    );
  });

  it('a lacking finding that is not exempted is a difference', async () => {
    const source = '/sap/bc/adt/oo/classes/zlt_cl_cfgenop_2215424/source/main';
    const lacking = removeFinding(EQUAL.loaded, `${source}#start=22,0`);
    const sap = sapOf(EQUAL_STEPS, {
      ...equalAnswers(lacking),
      all: { body: lacking },
    });
    const answer = await full(sap, { display_id: EQUAL.id });
    assert.ok(answer.note.includes('neither'), answer.note);
  });
});

/** `document` with the `exemptionKind` of the finding at `location` set to `kind`. */
function exemptedAt(document: string, location: string, kind: string): string {
  const at = document.indexOf(`atcfinding:location="${location}"`);
  const empty = 'atcfinding:exemptionKind=""';
  const field = document.indexOf(empty, at);
  return `${document.slice(0, field)}atcfinding:exemptionKind="${kind}"${document.slice(field + empty.length)}`;
}

describe('GetATCResult: exemptions are matched per stored finding', () => {
  const source = '/sap/bc/adt/oo/classes/zlt_cl_cfgenop_2215424/source/main';
  const kindsAt14 = (answer: {
    findings: Array<{
      line: number;
      exemption_kind?: string;
      short_text?: true;
    }>;
  }) =>
    answer.findings
      .filter((f) => f.line === 14)
      .map((f) => [f.exemption_kind, f.short_text === true]);

  it('the worklist’s exempted finding pairs with the stored one of its exemption; the other is taken from the result', async () => {
    // Two equal findings, exempted A and B in the result.
    const equal = withLocations(EQUAL.result, '#start=14,0', '#start=14,0');
    const result = exemptedAt(
      exemptedAt(equal, `${source}#start=14,0`, 'A'),
      `${source}#start=14,0`,
      'B',
    );
    // The worklist holds one of them: the first, exempted A.
    const one = exemptedAt(
      removeFinding(EQUAL.loaded, `${source}#start=22,0`),
      `${source}#start=14,0`,
      'A',
    );
    const answer = await full(
      sapOf(EQUAL_STEPS, { ...equalAnswers(one), result: { body: result } }),
      { display_id: EQUAL.id },
    );
    assert.equal(answer.finding_count, 4);
    assert.deepStrictEqual(kindsAt14(answer), [
      ['A', false],
      ['B', true],
    ]);
  });

  it('a stored exemption is carried onto the worklist finding it matches', async () => {
    const result = exemptedAt(EQUAL.result, `${source}#start=14,0`, 'A');
    const answer = await full(
      sapOf(EQUAL_STEPS, { ...equalAnswers(), result: { body: result } }),
      { display_id: EQUAL.id },
    );
    assert.equal('note' in answer, false, answer.note);
    assert.deepStrictEqual(kindsAt14(answer), [['A', false]]);
  });

  it('with no exact exemption, a finding not exempted takes the candidate not exempted, an exempted one the exempted', async () => {
    // Two equal findings: the first not exempted, the second exempted A.
    const twice = swapped(
      EQUAL.result,
      `${source}#start=22,0`,
      `${source}#start=14,0`,
    );
    const at = twice.indexOf(`atcfinding:location="${source}#start=14,0"`);
    const second = twice.indexOf(
      `atcfinding:location="${source}#start=14,0"`,
      at + 1,
    );
    const result = `${twice.slice(0, second)}${exemptedAt(twice.slice(second), `${source}#start=14,0`, 'A')}`;
    // The worklist: the first marked A, the second not exempted and without
    // an exemptionApproval, so no exact match for the stored one's '-'.
    const both = swapped(
      EQUAL.loaded,
      `${source}#start=22,0`,
      `${source}#start=14,0`,
    );
    const marked = exemptedAt(both, `${source}#start=14,0`, 'A');
    const first = marked.indexOf(`atcfinding:location="${source}#start=14,0"`);
    const later = marked.indexOf(
      `atcfinding:location="${source}#start=14,0"`,
      first + 1,
    );
    const approval = 'atcfinding:exemptionApproval="-" ';
    const cut = marked.indexOf(approval, later);
    const loaded = `${marked.slice(0, cut)}${marked.slice(cut + approval.length)}`;
    const answer = await full(
      sapOf(EQUAL_STEPS, { ...equalAnswers(loaded), result: { body: result } }),
      { display_id: EQUAL.id },
    );
    assert.equal('note' in answer, false, answer.note);
    // The worklist's documentation link tells which candidate each took:
    // the A-marked one is item ...E035CE, the one not exempted ...E055CE.
    const at14 = answer.findings.filter((f: { line: number }) => f.line === 14);
    assert.deepStrictEqual(
      at14.map((f: { documentation_uri: string }) =>
        f.documentation_uri.includes('0CC47A1E68C11FE280D8824121E055CE'),
      ),
      [true, false],
    );
    assert.deepStrictEqual(
      at14.map((f: { exemption_kind?: string }) => f.exemption_kind),
      [undefined, 'A'],
    );
  });

  it('a finding not exempted in the result is served before an exempted one, whatever the exemption the worklist shows', async () => {
    // Two equal findings: the first not exempted, the second exempted A.
    const equal = withLocations(EQUAL.result, '#start=14,0', '#start=22,0');
    const twice = swapped(
      equal,
      `${source}#start=22,0`,
      `${source}#start=14,0`,
    );
    const at = twice.indexOf(`atcfinding:location="${source}#start=14,0"`);
    const second = twice.indexOf(
      `atcfinding:location="${source}#start=14,0"`,
      at + 1,
    );
    const result = `${twice.slice(0, second)}${exemptedAt(twice.slice(second), `${source}#start=14,0`, 'A')}`;
    // The worklist holds one of them, marked A.
    const one = exemptedAt(
      removeFinding(EQUAL.loaded, `${source}#start=22,0`),
      `${source}#start=14,0`,
      'A',
    );
    const answer = await full(
      sapOf(EQUAL_STEPS, { ...equalAnswers(one), result: { body: result } }),
      { display_id: EQUAL.id },
    );
    assert.ok(!answer.note?.includes('neither'), answer.note);
    assert.deepStrictEqual(kindsAt14(answer), [
      [undefined, false],
      ['A', true],
    ]);
  });

  it('an object the loaded set lacks whole goes to the ALL set, though all its findings are exempted', async () => {
    const classes = '/sap/bc/adt/oo/classes';
    const result = [
      `${classes}/zlc_s4_remediation_2_8/source/main#start=60,0`,
      `${classes}/zlc_s4_remediation_2_8/source/main#start=220,0`,
      '/sap/bc/adt/enhancements/enhoxhh/zqm_s4_remediation_test_8/source/main#start=13,0',
    ].reduce(
      (document, location) => exemptedAt(document, location, 'A'),
      LEFT_OUT.result,
    );
    const sap = sapOf(LEFT_OUT_STEPS, {
      ...leftOutAnswers(),
      result: { body: result },
    });
    const answer = await full(sap, { display_id: LEFT_OUT.id });
    assert.equal(sap.sent.at(-1), LEFT_OUT_STEPS.all);
    assert.equal('note' in answer, false, answer.note);
    assert.equal(
      answer.findings.filter((f: { short_text?: true }) => f.short_text).length,
      0,
    );
    assert.equal(answer.no_longer_reported.length, 2);
  });
});

/** `document` without the finding at `location`. */
function removeFinding(document: string, location: string): string {
  const marker = `atcfinding:location="${location}"`;
  const at = document.indexOf(marker);
  const start = document.lastIndexOf('<atcfinding:finding ', at);
  const end =
    document.indexOf('</atcfinding:finding>', at) +
    '</atcfinding:finding>'.length;
  return document.slice(0, start) + document.slice(end);
}

describe('GetATCResult: a part of the findings', () => {
  it('from and count: that range, the total first; with a scope the next range is served from the buffer, nothing sent', async () => {
    const sap = sapOf(LEFT_OUT_STEPS, leftOutAnswers());
    const scope = new InstanceReadBuffer().scope('instance');
    const first = await call(
      sap,
      { display_id: LEFT_OUT.id, from: 1, count: 2 },
      scope,
    );
    const answered = JSON.parse(first.text);
    assert.equal(answered.finding_count, 5);
    assert.equal(answered.from, 1);
    assert.equal(answered.count, 2);
    assert.equal(answered.findings.length, 2);
    const sentOnce = sap.sent.length;
    assert.equal(sentOnce, 5);

    const second = JSON.parse(
      (await call(sap, { display_id: LEFT_OUT.id, from: 3 }, scope)).text,
    );
    assert.equal(sap.sent.length, sentOnce, sap.sent.join('\n'));
    assert.deepStrictEqual(
      [second.finding_count, second.from, second.count],
      [5, 3, 3],
    );
    assert.deepStrictEqual(
      linesAnswered({ findings: [...answered.findings, ...second.findings] }),
      linesOf(LEFT_OUT.result),
    );
    assert.deepStrictEqual(
      second.no_longer_reported,
      answered.no_longer_reported,
    );
  });

  it('terse: from and count heads after the total', async () => {
    const { text } = await call(sapOf(LEFT_OUT_STEPS, leftOutAnswers()), {
      display_id: LEFT_OUT.id,
      detail: 'terse',
      from: 2,
      count: 1,
    });
    const lines = text.split('\n');
    const total = lines.indexOf('# finding_count 5');
    assert.ok(total >= 0, text);
    assert.deepStrictEqual(lines.slice(total + 1, total + 3), [
      '# from 2',
      '# count 1',
    ]);
  });

  it('without a scope every call reads from SAP', async () => {
    const sap = sapOf(LEFT_OUT_STEPS, leftOutAnswers());
    await call(sap, { display_id: LEFT_OUT.id, from: 1, count: 2 });
    await call(sap, { display_id: LEFT_OUT.id, from: 3 });
    assert.equal(sap.sent.length, 10);
  });

  it('a whole read goes to SAP again, and keeps what it read', async () => {
    const sap = sapOf(EQUAL_STEPS, equalAnswers());
    const scope = new InstanceReadBuffer().scope('instance');
    await call(sap, { display_id: EQUAL.id }, scope);
    await call(sap, { display_id: EQUAL.id }, scope);
    assert.equal(sap.sent.length, 8);
    await call(sap, { display_id: EQUAL.id, from: 4 }, scope);
    assert.equal(sap.sent.length, 8);
  });

  it('from past the last finding is refused, naming the total', async () => {
    const { result, text } = await call(sapOf(EQUAL_STEPS, equalAnswers()), {
      display_id: EQUAL.id,
      from: 5,
    });
    assert.equal(result.isError, true);
    assert.ok(
      text.includes(
        'from 5 lies past the findings: the result has 4 finding(s).',
      ),
      text,
    );
  });
});

/** The line of every finding of a document (`#start=LINE,`), in order. */
function linesOf(document: string): number[] {
  const lines: number[] = [];
  const marker = '#start=';
  let at = document.indexOf(marker);
  while (at >= 0) {
    const start = at + marker.length;
    const end = document.indexOf(',', start);
    lines.push(Number(document.slice(start, end)));
    at = document.indexOf(marker, end);
  }
  return lines;
}

const linesAnswered = (answer: { findings: Array<{ line: number }> }) =>
  answer.findings.map((finding) => finding.line);

describe('GetATCResult: the findings in the stored result’s order, whichever path answers', () => {
  it('the ALL set answers in the result’s order, not its own', async () => {
    assert.notDeepStrictEqual(linesOf(LEFT_OUT.all), linesOf(LEFT_OUT.result));
    const answer = await full(sapOf(LEFT_OUT_STEPS, leftOutAnswers()), {
      display_id: LEFT_OUT.id,
    });
    assert.equal('note' in answer, false, answer.note);
    assert.deepStrictEqual(linesAnswered(answer), linesOf(LEFT_OUT.result));
  });

  it('a page from the result itself and the next from the ALL set neither overlap nor skip', async () => {
    const first = await full(
      sapOf(LEFT_OUT_STEPS, leftOutAnswers(DIFFERS_ALL)),
      { display_id: LEFT_OUT.id, from: 1, count: 3 },
    );
    assert.ok(first.note.includes('neither'), first.note);
    const second = await full(sapOf(LEFT_OUT_STEPS, leftOutAnswers()), {
      display_id: LEFT_OUT.id,
      from: 4,
    });
    assert.equal('note' in second, false, second.note);
    assert.deepStrictEqual(
      [...linesAnswered(first), ...linesAnswered(second)],
      linesOf(LEFT_OUT.result),
    );
  });
});

describe('GetATCResult raw', () => {
  it('the array of every response, as SAP sent it', async () => {
    const { result, text } = await call(
      sapOf(LEFT_OUT_STEPS, leftOutAnswers()),
      { display_id: LEFT_OUT.id, detail: 'raw' },
    );
    assert.equal(result.isError, false, text);
    assert.deepStrictEqual(
      JSON.parse(text).map((r: { status: number }) => r.status),
      [200, 200, 200, 200, 200],
    );
    assert.equal(JSON.parse(text)[4].body, LEFT_OUT.all);
  });

  it('with from or count is refused before anything is sent', async () => {
    const sap = sapOf(EQUAL_STEPS, equalAnswers());
    const { result } = await call(sap, {
      display_id: EQUAL.id,
      detail: 'raw',
      count: 2,
    });
    assert.equal(result.isError, true);
    assert.deepStrictEqual(sap.sent, []);
  });
});
