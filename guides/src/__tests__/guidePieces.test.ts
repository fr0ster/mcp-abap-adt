/**
 * The guides' finished words (`src/guidePieces.ts`) equal what their sources
 * make (`src/makePieces.ts`: the pages, hints, advice, examples and prompt
 * rows), for the core names and for the compact ones. They are generated
 * (`npm run pieces:generate`, run by `npm run build`) and committed, so a
 * source changed without them fails here.
 *
 * Runs in the unit suite; it reads nothing outside the package.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toolFamily } from '../../../scripts/lib/toolFamilies';
import { CLIENT_PIECES, GUIDE_PIECES } from '../guidePieces';
import {
  checkPages,
  makeClientPieces,
  makeGuidePieces,
  useCasePiece,
} from '../makePieces';
import type { Link, Page } from '../pages';
import { SHIPPED_USE_CASES } from '../useCases';

const REGENERATE =
  'guides/src/guidePieces.ts differs from its sources: run `npm run pieces:generate` and commit the result';

/** `value` as the generated file holds it: its JSON, read back. */
function asWritten(value: object): unknown {
  return JSON.parse(JSON.stringify(value));
}

describe('the guides’ generated pieces', () => {
  for (const set of ['core', 'compact'] as const) {
    it(`are what the sources make with the ${set} names`, () => {
      assert.deepEqual(
        asWritten(GUIDE_PIECES[set]),
        asWritten(makeGuidePieces(toolFamily(set))),
        REGENERATE,
      );
    });
  }

  it('are not made where a guide names a tool its family does not have: the error names page, step and tool', () => {
    const page: Page = {
      name: 'a-guide',
      title: 'A guide',
      summary: 'Do it.',
      requires: [],
      steps: [
        {
          text: 'Read.',
          needs: [{ tool: { core: 'GetClass', compact: 'HandlerGet' } }],
        },
        {
          text: 'Look.',
          see: [
            {
              anyOf: [
                { tool: { core: 'GetClas', compact: 'HandlerGot' } },
                { tool: { core: 'GetClass', compact: 'HandlerGet' } },
              ],
            },
          ],
        },
        {
          text: 'On compact.',
          only: 'compact',
          needs: [{ tool: { core: 'GetSet', compact: 'HandlerSet' } }],
        },
      ],
    };
    assert.throws(() => checkPages(toolFamily('core'), [page]), {
      message: 'the guide a-guide, step 2, names GetClas, which core has not',
    });
    assert.throws(() => checkPages(toolFamily('compact'), [page]), {
      message: [
        'the guide a-guide, step 2, names HandlerGot, which compact has not',
        'the guide a-guide, step 3, names HandlerSet, which compact has not',
      ].join('\n'),
    });
    assert.throws(
      () =>
        checkPages(toolFamily('core'), [
          { ...page, requires: [{ tool: { core: 'GetNothing' } }], steps: [] },
        ]),
      {
        message:
          'the guide a-guide, its requirements, names GetNothing, which core has not',
      },
    );
    checkPages(toolFamily('core'), [
      { ...page, steps: page.steps.slice(0, 1) },
    ]);
  });

  it('a wrong tool is seen wherever it stands: beside a link that is always served, and under any link that holds another', () => {
    const wrong = { tool: { core: 'GetNothing', compact: 'HandlerNothing' } };
    const always: Link = {
      on: 'compact',
      link: { tool: { compact: 'HandlerGet' } },
    };
    const links: readonly Link[] = [
      { anyOf: [always, wrong] },
      { anyOf: [wrong, always] },
      { anyOf: [{ hint: 'class-interface' }, { anyOf: [always, wrong] }] },
      { caller: 'model', link: { anyOf: [always, wrong] } },
      { on: 'core', link: { anyOf: [always, wrong] } },
    ];
    for (const link of links) {
      assert.throws(
        () =>
          checkPages(toolFamily('core'), [
            {
              name: 'a-guide',
              title: 'A guide',
              summary: 'Do it.',
              requires: [],
              steps: [{ text: 'Read.', needs: [link] }],
            },
          ]),
        {
          message:
            'the guide a-guide, step 1, names GetNothing, which core has not',
        },
        JSON.stringify(link),
      );
    }
    // What another family's alone names is not this one's to have.
    checkPages(toolFamily('core'), [
      {
        name: 'a-guide',
        title: 'A guide',
        summary: 'Do it.',
        requires: [{ on: 'compact', link: wrong }],
        steps: [],
      },
    ]);
  });

  it('are not made where a use case is offered only with what is none of its calls', () => {
    const [useCase] = SHIPPED_USE_CASES;
    assert.ok(useCase !== undefined);
    assert.throws(
      () =>
        useCasePiece(toolFamily('core'), {
          ...useCase,
          onlyWith: { core: ['GetNothing'], compact: [] },
        }),
      {
        message: `the use case ${useCase.name} is offered only with GetNothing, which is none of its calls`,
      },
    );
  });

  it('hold every client’s lines', () => {
    assert.deepEqual(
      asWritten(CLIENT_PIECES),
      asWritten(makeClientPieces()),
      REGENERATE,
    );
  });
});
