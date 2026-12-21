/**
 * `GetObjectOutline`'s parts view with `source_of`, the served entry over a
 * recording connection with the shipped analyzer: the sources it carries are
 * what `GetSourcePart` answers for the same elements by their addresses, no
 * outline, source or position is asked twice in the call, and the includes
 * go in one envelope. A refused include, a refused envelope, a system with no
 * batch, a credential refusal and sources refused as a whole each answer as
 * the reads one after another do.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AuthProviderFailure, authError } from '@mcp-abap-adt/auth-errors';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import {
  GetObjectOutlineSchema,
  GetSourcePartSchema,
} from '../../../lib/structuredAnswers';
import { servedEntries } from '../../helpers/servedEntries';
import {
  CLASS_DEFINITIONS,
  CLASS_IMPLEMENTATIONS,
  CLASS_MAIN,
  F01,
  fixture,
  INCLUDE,
  type PartsConnection,
  PROGRAM,
  type Refusals,
  world,
} from '../../helpers/sourcePartsWorld';
import { checkedAnswer } from '../structuredAnswers/checkAnswer';

const BATCH = '/sap/bc/adt/communication/batch';

async function run(
  tool: 'GetObjectOutline' | 'GetSourcePart',
  connection: PartsConnection,
  args: ToolArgs,
) {
  const entry = servedEntries('onprem').get(tool);
  assert.ok(entry !== undefined);
  const answer = await entry.call({ connection }, args);
  await checkedAnswer(
    tool === 'GetSourcePart' ? GetSourcePartSchema : GetObjectOutlineSchema,
    answer,
  );
  const structured = JSON.parse(JSON.stringify(answer.structuredContent ?? {}));
  return {
    isError: answer.isError,
    payload: JSON.parse(answer.content?.[0]?.text ?? 'null'),
    data: structured.answer?.data,
  };
}

/** What a connection throws for a request SAP answered with `status`. */
const answeredWith = (status: number): Error =>
  Object.assign(new Error(`status ${status}`), {
    response: { status, statusText: 'refused', headers: {}, data: '' },
  });

/** `connection`, its envelopes from the `from`-th on refused with `error`. */
function envelopesRefused(
  connection: PartsConnection,
  error: Error,
  from = 1,
): { connection: PartsConnection; sent: () => number } {
  const send = connection.makeAdtRequest.bind(connection);
  let sent = 0;
  connection.makeAdtRequest = async (options) => {
    if (!options.url.endsWith(BATCH)) return send(options);
    sent += 1;
    if (sent < from) return send(options);
    throw error;
  };
  return { connection, sent: () => sent };
}

type Element = {
  type: string;
  readable: boolean;
  ref?: string;
  address?: { side: string };
};

const PROG = { object_type: 'PROG/P', object_name: 'zprog' };
const GROUP = { object_type: 'FUGR/F', object_name: 'zfg' };
const CLAS = { object_type: 'CLAS/OC', object_name: 'zmcp_d1_276d_cl' };
const PROG_UNITS = ['PROG/PU', 'PROG/PM', 'PROG/PE', 'PROG/PLM'];
const GROUP_UNITS = ['FUGR/PU', 'FUGR/PM', 'FUGR/PLM', 'FUGR/FF'];
const CLASS_UNITS = ['CLAS/OM', 'CLAS/OLD', 'CLAS/OCL'];

/** The parts of `types`' elements as `GetSourcePart` reads them after the view alone, under the elements' indexes. */
async function afterTheView(
  args: ToolArgs,
  types: readonly string[],
  refusals: Refusals,
) {
  const view = await run('GetObjectOutline', world(refusals), {
    ...args,
    view: 'parts',
  });
  const elements: Element[] = view.data.elements;
  const asked = elements.flatMap((element, index) =>
    types.includes(element.type) &&
    element.readable &&
    element.ref !== undefined &&
    element.address?.side !== 'definition'
      ? [{ element, index }]
      : [],
  );
  const connection = world(refusals);
  const read = await run('GetSourcePart', connection, {
    ...args,
    detail: 'full',
    targets: asked.map(({ element }) =>
      element.address === undefined
        ? { ref: element.ref }
        : { address: element.address },
    ),
  });
  const placed = <T extends { target_index: number }>(each: T): T => ({
    ...each,
    target_index: asked[each.target_index]?.index ?? -1,
  });
  return {
    view: view.data,
    parts: read.data.parts.map(placed),
    errors: read.data.errors.map(placed),
  };
}

describe('GetObjectOutline: source_of', () => {
  for (const [name, args, types, refusals] of [
    ['a program', PROG, PROG_UNITS, {}],
    ['a function group', GROUP, GROUP_UNITS, {}],
    ['a class', CLAS, CLASS_UNITS, {}],
    [
      'a program with an event handler that crosses an INCLUDE',
      PROG,
      PROG_UNITS,
      {
        texts: {
          [PROGRAM]: fixture('zprog.abap.txt').replace(
            "  WRITE 'one'.",
            '  INCLUDE zprog_i01.',
          ),
        },
      },
    ],
    [
      'a program with an event handler that crosses an INCLUDE holding no unit',
      PROG,
      PROG_UNITS,
      {
        texts: {
          [PROGRAM]: fixture('zprog.abap.txt').replace(
            "  WRITE 'one'.",
            '  INCLUDE zprog_i02.',
          ),
          '/sap/bc/adt/programs/includes/zprog_i02/source/main':
            "  WRITE 'two'.\n",
        },
      },
    ],
    [
      'a program one include of which is refused',
      PROG,
      PROG_UNITS,
      { source: [INCLUDE] },
    ],
    [
      'a group one include of which is refused',
      GROUP,
      GROUP_UNITS,
      { source: [F01] },
    ],
    [
      'a program whose local class and form cannot be placed',
      PROG,
      PROG_UNITS,
      // A form whose include holds no FORM statement of its name is
      // navigated (adt-code-analyzer 0.3.0), and SAP refuses it.
      {
        navigation: ['LCL', 'CALC'],
        texts: {
          [PROGRAM]: fixture('zprog.abap.txt')
            .split('FORM calc USING')
            .join('FORM calc_moved USING'),
        },
      },
    ],
  ] as const) {
    it(`${name}: the parts GetSourcePart answers for the same elements, nothing asked twice`, async () => {
      const connection = world(refusals);
      const answer = await run('GetObjectOutline', connection, {
        ...args,
        view: 'parts',
        source_of: types.map((type) => type.toLowerCase()),
      });
      const expected = await afterTheView(args, types, refusals);
      assert.equal(answer.isError, false);
      const { parts, part_errors, include_texts, ...view } = answer.data;
      assert.ok(parts.length > 0);
      assert.deepStrictEqual(parts, expected.parts);
      assert.deepStrictEqual(part_errors, expected.errors);
      assert.deepStrictEqual(view, expected.view);
      // Each include a part was read from, once, whole — an expanded part's
      // included sources too: every part and every segment is its lines,
      // with its etag.
      const texts: { include: string; etag?: string; text: string }[] =
        include_texts;
      type Lines = {
        kind: string;
        include: string;
        etag?: string;
        first_line: number;
        last_line: number;
        text: string;
      };
      const located: Lines[] = [
        ...parts.filter((each: { kind: string }) => each.kind === 'part'),
        ...parts.flatMap((each: { kind: string; segments?: Lines[] }) =>
          each.kind === 'expanded'
            ? (each.segments ?? []).filter(
                (segment) => segment.kind === 'source',
              )
            : [],
        ),
      ];
      assert.deepStrictEqual(
        [...texts.map((each) => each.include)].sort(),
        [...new Set(located.map((each) => each.include))].sort(),
      );
      for (const part of located) {
        const whole = texts.find((each) => each.include === part.include);
        assert.equal(whole?.etag, part.etag);
        assert.equal(
          whole?.text
            .split('\n')
            .slice(part.first_line - 1, part.last_line)
            .join('\n'),
          part.text,
        );
      }
      assert.deepStrictEqual(answer.payload.include_texts, include_texts);
      assert.equal(
        parts.some((each: { kind: string }) => each.kind === 'expanded'),
        name.includes('crosses an INCLUDE'),
      );
      assert.deepStrictEqual(answer.payload.parts, parts);
      assert.deepStrictEqual(answer.payload.part_errors, part_errors);
      const asked = connection.trace.map(
        (each) => `${each.method} ${each.url} ${each.body ?? ''}`,
      );
      assert.deepStrictEqual(asked, [...new Set(asked)]);
    });
  }

  it('a program: the outline, its includes in one envelope, the positions in the next', async () => {
    const connection = world();
    await run('GetObjectOutline', connection, {
      ...PROG,
      view: 'parts',
      source_of: PROG_UNITS,
    });
    const sent = connection.lines();
    assert.deepStrictEqual(sent.slice(0, 3), [
      'GET /sap/bc/adt/programs/programs/zprog/objectstructure?version=active',
      `[1] GET ${PROGRAM}?version=active`,
      `[1] GET ${INCLUDE}?version=active`,
    ]);
    assert.ok(sent.length > 3);
    assert.ok(
      sent.slice(3).every((each) => each.startsWith('[2] POST ')),
      sent.join('\n'),
    );
  });

  for (const status of [500, 404]) {
    it(`an envelope answered ${status}: the includes are read one by one, the answer the same`, async () => {
      const asked = { ...CLAS, view: 'parts', source_of: CLASS_UNITS };
      const whole = await run('GetObjectOutline', world(), asked);
      const refused = envelopesRefused(world(), answeredWith(status));
      const answer = await run('GetObjectOutline', refused.connection, asked);
      assert.equal(refused.sent(), 1);
      assert.deepStrictEqual(answer, whole);
      assert.deepStrictEqual(refused.connection.lines().slice(1).sort(), [
        `GET ${CLASS_DEFINITIONS}?version=active`,
        `GET ${CLASS_IMPLEMENTATIONS}?version=active`,
        `GET ${CLASS_MAIN}?version=active`,
      ]);
    });
  }

  it('an envelope refused the credential ends the call: no include is read after it', async () => {
    const refused = envelopesRefused(
      world(),
      new AuthProviderFailure(
        authError['credential-refused']({ credential: 'user-password' }),
      ),
    );
    const answer = await run('GetObjectOutline', refused.connection, {
      ...CLAS,
      view: 'parts',
      source_of: CLASS_UNITS,
    });
    assert.equal(answer.isError, true);
    assert.equal(refused.sent(), 1);
    assert.equal(refused.connection.lines().length, 1);
  });

  it('sources refused as a whole: source_refused beside the view, which is kept', async () => {
    const view = await run('GetObjectOutline', world(), {
      ...PROG,
      view: 'parts',
    });
    // The third envelope asks where the implementation of the local class is.
    const refused = envelopesRefused(world(), answeredWith(500), 3);
    const answer = await run('GetObjectOutline', refused.connection, {
      ...PROG,
      view: 'parts',
      source_of: ['PROG/PL'],
    });
    assert.equal(answer.isError, false);
    assert.equal(refused.sent(), 3);
    const { source_refused, ...kept } = answer.data;
    assert.deepStrictEqual(kept, view.data);
    assert.equal(source_refused.object_name, 'ZPROG');
    assert.equal(source_refused.details.status, 500);
  });

  it('no element of the types: no part, and no request more than the view', async () => {
    const connection = world();
    const answer = await run('GetObjectOutline', connection, {
      ...PROG,
      view: 'parts',
      element_types: ['PROG/PE'],
      source_of: ['PROG/PU'],
    });
    assert.deepStrictEqual(answer.data.parts, []);
    assert.equal(connection.lines().length, 1);
  });

  for (const view of [undefined, 'kinds'] as const) {
    it(`with ${view === undefined ? 'no view' : `view ${view}`}: filter_without_parts, nothing sent`, async () => {
      const connection = world();
      const answer = await run('GetObjectOutline', connection, {
        ...PROG,
        ...(view === undefined ? {} : { view }),
        source_of: ['PROG/PU'],
      });
      assert.equal(answer.isError, true);
      assert.equal(answer.payload.code, 'filter_without_parts');
      assert.deepStrictEqual(answer.payload.filters, ['source_of']);
      assert.deepStrictEqual(connection.lines(), []);
    });
  }
});
