/**
 * The form and event lists of an include (`ListProgramForms`,
 * `ListProgramEvents`, compact `HandlerRead` `list`) and the read of a form
 * they name. SAP answers the outline
 * asked for an include with its main program's, or its function group's: the
 * list keeps the include's own units and reads its source alone, never the
 * other includes'.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { servedEntries } from '../../helpers/servedEntries';
import {
  F01,
  fixture,
  groupEvents,
  INCLUDE,
  type Refusals,
  world,
} from '../../helpers/sourcePartsWorld';

/** The group's outline with one more include row, as SAP lists each of its includes. */
function withInclude(outline: string, name: string): string {
  const row = '<abapsource:objectStructureElement adtcore:name="LZFGTOP"';
  assert.ok(outline.includes(row));
  return outline.replace(
    row,
    `<abapsource:objectStructureElement adtcore:name="${name}" adtcore:type="FUGR/I"><atom:link rel="http://www.sap.com/adt/relations/source/definitionIdentifier" href="/sap/bc/adt/functions/groups/zfg/includes/${name.toLowerCase()}/source/main"/></abapsource:objectStructureElement>${row}`,
  );
}

const WORLD: Refusals = {
  includeOutlines: {
    zprog_i01: fixture('program-outline.xml'),
    lzfgf01: withInclude(fixture('group-include-outline.xml'), 'LZFGF01'),
    lzfge01: withInclude(groupEvents(), 'LZFGE01'),
    lzfgtop: fixture('group-include-outline.xml'),
    lzfgu01: fixture('group-include-outline.xml'),
  },
};

async function call(tool: string, args: ToolArgs) {
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined, tool);
  const connection = world(WORLD);
  return { answer: await entry.call({ connection }, args), connection };
}

async function listed(asked: ReturnType<typeof call>) {
  const { answer, connection } = await asked;
  const text = answer.content?.[0]?.text ?? '';
  assert.notEqual(answer.isError, true, text);
  return {
    includes: JSON.parse(text).includes,
    sources: connection
      .lines()
      .filter((line) => line.includes('/source/main'))
      .map((line) => line.split('?')[0]),
    requests: connection.lines().length,
  };
}

const coreList = (kind: 'Forms' | 'Events', name: string) =>
  call(`ListProgram${kind}`, { program_name: name });

const compactList = (kind: 'FORMS' | 'EVENTS', name: string) =>
  call('HandlerRead', {
    object_type: 'PROGRAM',
    object_name: name,
    part: 'elements',
    list: kind,
  });

describe('the lists of an include', () => {
  for (const [family, forms, events] of [
    [
      'core',
      (name: string) => coreList('Forms', name),
      (name: string) => coreList('Events', name),
    ],
    [
      'compact',
      (name: string) => compactList('FORMS', name),
      (name: string) => compactList('EVENTS', name),
    ],
  ] as const) {
    it(`${family}: its own forms, its own source the only one read`, async () => {
      const answer = await listed(forms('zprog_i01'));
      assert.deepEqual(answer.includes, [
        {
          include: INCLUDE,
          forms: [{ name: 'INC_FORM', first_line: 1, last_line: 2 }],
        },
      ]);
      assert.deepEqual(answer.sources, [`GET ${INCLUDE}`]);
      assert.equal(answer.requests, 2);
    });

    it(`${family}: its own events`, async () => {
      const answer = await listed(events('zprog_i01'));
      assert.deepEqual(answer.includes, [
        {
          include: INCLUDE,
          events: [{ name: 'GET PERNR', first_line: 3, last_line: 4 }],
        },
      ]);
      assert.deepEqual(answer.sources, [`GET ${INCLUDE}`]);
    });

    it(`${family}: an include of a function group, its own forms and events`, async () => {
      const form = await listed(forms('lzfgf01'));
      assert.deepEqual(
        form.includes.map((each: { include: string; forms: unknown[] }) => [
          each.include,
          each.forms.length,
        ]),
        [[F01, 1]],
      );
      assert.equal(form.includes[0].forms[0].name, 'FG_FORM');
      const event = await listed(events('lzfge01'));
      assert.deepEqual(
        event.includes[0].events.map((each: { name: string }) => each.name),
        ['START-OF-SELECTION', 'GET PERNR'],
      );
    });

    it(`${family}: an include with none answers none, no source read`, async () => {
      const answer = await listed(forms('lzfgtop'));
      assert.deepEqual(answer.includes, []);
      assert.deepEqual(answer.sources, []);
    });

    it(`${family}: an include the outline does not hold is refused after the one read, never answered with the whole group's`, async () => {
      for (const kind of ['forms', 'events'] as const) {
        const { answer, connection } = await (kind === 'forms'
          ? forms
          : events)('lzfgu01');
        assert.equal(answer.isError, true, kind);
        const refusal = JSON.parse(answer.content?.[0]?.text ?? '');
        assert.equal(refusal.code, 'include_not_listed');
        assert.equal(refusal.include, 'LZFGU01');
        assert.equal(refusal.outline_of, 'ZFG');
        assert.match(refusal.message, new RegExp(`its ${kind} cannot be told`));
        assert.match(refusal.message, /source can be read/);
        assert.deepEqual(connection.lines(), [
          'GET /sap/bc/adt/programs/programs/lzfgu01/objectstructure?version=active',
        ]);
      }
    });
  }

  it('compact: an include given as INCLUDE answers what it answers as PROGRAM', async () => {
    for (const kind of ['FORMS', 'EVENTS'] as const) {
      const asProgram = await listed(compactList(kind, 'zprog_i01'));
      const asInclude = await listed(
        call('HandlerRead', {
          object_type: 'INCLUDE',
          object_name: 'zprog_i01',
          part: 'elements',
          list: kind,
        }),
      );
      assert.equal(asInclude.includes.length, 1, kind);
      assert.deepEqual(asInclude, asProgram);
    }
  });
});

/** The form a list names, read by the include that list was asked for. */
describe("a form of a function group, by its include's name", () => {
  const line = (text: string) => text.split('\n')[0] ?? '';

  for (const [family, read] of [
    [
      'GetFormBody',
      (name: string, form: string) =>
        call('GetFormBody', { program_name: name, form_name: form }),
    ],
    ...(['INCLUDE', 'PROGRAM'] as const).map(
      (type) =>
        [
          `HandlerRead FORM_BODY of a ${type}`,
          (name: string, form: string) =>
            call('HandlerRead', {
              object_type: type,
              object_name: name,
              part: 'elements',
              read: 'FORM_BODY',
              unit_name: form,
            }),
        ] as const,
    ),
  ] as const) {
    it(`${family}: the group's form, the outline and its include read once`, async () => {
      const { answer, connection } = await read('lzfgf01', 'fg_form');
      const text = answer.content?.[0]?.text ?? '';
      assert.notEqual(answer.isError, true, text);
      assert.match(line(text), /^# FUGR\/PU FG_FORM /);
      assert.ok(line(text).includes(F01), line(text));
      assert.deepEqual(
        connection.lines().map((each) => each.split('?')[0]),
        [
          'GET /sap/bc/adt/programs/programs/lzfgf01/objectstructure',
          `GET ${F01}`,
        ],
      );
    });

    it(`${family}: a program's form as before, an unknown one not_found`, async () => {
      const own = await read('zprog_i01', 'inc_form');
      assert.match(
        line(own.answer.content?.[0]?.text ?? ''),
        /^# PROG\/PU INC_FORM /,
      );
      const none = await read('lzfgf01', 'nowhere');
      assert.equal(none.answer.isError, true);
      const refusal = JSON.parse(none.answer.content?.[0]?.text ?? '');
      assert.equal(refusal.code, 'not_found');
      assert.equal(refusal.target.address.type, 'FUGR/PU');
    });
  }
});
