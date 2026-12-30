/**
 * The form and event lists of an include (`ListProgramForms`,
 * `ListProgramEvents`, compact `HandlerRead` `list`). SAP answers the outline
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

async function list(tool: string, args: ToolArgs) {
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined, tool);
  const connection = world(WORLD);
  const answer = await entry.call({ connection }, args);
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
  list(`ListProgram${kind}`, { program_name: name });

const compactList = (kind: 'FORMS' | 'EVENTS', name: string) =>
  list('HandlerRead', {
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
      const answer = await forms('zprog_i01');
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
      const answer = await events('zprog_i01');
      assert.deepEqual(answer.includes, [
        {
          include: INCLUDE,
          events: [{ name: 'GET PERNR', first_line: 3, last_line: 4 }],
        },
      ]);
      assert.deepEqual(answer.sources, [`GET ${INCLUDE}`]);
    });

    it(`${family}: an include of a function group, its own forms and events`, async () => {
      const form = await forms('lzfgf01');
      assert.deepEqual(
        form.includes.map((each: { include: string; forms: unknown[] }) => [
          each.include,
          each.forms.length,
        ]),
        [[F01, 1]],
      );
      assert.equal(form.includes[0].forms[0].name, 'FG_FORM');
      const event = await events('lzfge01');
      assert.deepEqual(
        event.includes[0].events.map((each: { name: string }) => each.name),
        ['START-OF-SELECTION', 'GET PERNR'],
      );
    });

    it(`${family}: an include with none answers none, no source read`, async () => {
      const answer = await forms('lzfgtop');
      assert.deepEqual(answer.includes, []);
      assert.deepEqual(answer.sources, []);
    });

    it(`${family}: an include the outline does not list keeps every form, each under its include`, async () => {
      const answer = await forms('lzfgu01');
      assert.deepEqual(
        answer.includes.map((each: { include: string }) => each.include),
        [F01],
      );
    });
  }
});
