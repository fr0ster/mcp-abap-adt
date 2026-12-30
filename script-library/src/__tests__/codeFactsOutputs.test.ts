/**
 * The table `outputs` of `analysis/code-facts.js`, in both families: an ALV
 * found by the declared type of its variable, the structure its field
 * catalog is made from, the calls that lead to an output from the corpus's
 * root, and what was not followed said first.
 *
 * Runs in the unit suite: the script in a real QuickJS, the store a fake in
 * this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type Entry,
  factsOf,
  inBoth,
  pick,
  program,
  type Row,
} from './fixtures/factsCorpus';
import {
  cyclic,
  keptInAClass,
  printing,
  STOCK,
  stockCorpus,
  twoGrids,
} from './fixtures/outputsCorpus';

/** The output rows whose target is `target`. */
const targets = (rows: readonly Row[], target: string): readonly Row[] =>
  rows.filter((row) => row.target === target);

/** The outputs of a corpus read from the root `STOCK`. */
const fromRoot = async (
  set: Parameters<typeof factsOf>[0],
  corpus: readonly Entry[],
) => {
  const facts = await factsOf(set, corpus, [], undefined, { root: STOCK });
  return { ...facts, outputs: facts.rows('outputs') };
};

describe('code-facts.js: an ALV by its object', () => {
  inBoth(
    'created without a type, by the type its variable is declared with',
    async (set) => {
      const { rows } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'CLASS lcl_grid DEFINITION INHERITING FROM cl_gui_alv_grid.',
          'ENDCLASS.',
          'DATA: go_tree TYPE REF TO cl_gui_alv_tree,',
          '      go_own TYPE REF TO lcl_grid,',
          '      go_box TYPE REF TO cl_gui_custom_container.',
          'CREATE OBJECT go_tree EXPORTING parent = go_box.',
          'CREATE OBJECT go_box.',
          'CREATE OBJECT go_own.',
          'go_tree = NEW #( parent = go_box ).',
          'CALL METHOD go_tree->set_table_for_first_display CHANGING it_outtab = gt.',
          'go_own->set_table_for_first_display( CHANGING it_outtab = gt ).',
          'get_grid( )->set_table_for_first_display( CHANGING it_outtab = gt ).',
        ),
      );
      assert.deepEqual(pick(rows('outputs'), 'line', 'kind', 'target'), [
        { line: 7, kind: 'alv', target: 'CL_GUI_ALV_TREE' },
        { line: 9, kind: 'alv', target: 'CL_GUI_ALV_GRID' },
        { line: 10, kind: 'alv', target: 'CL_GUI_ALV_TREE' },
        {
          line: 11,
          kind: 'alv',
          target: 'CL_GUI_ALV_TREE->SET_TABLE_FOR_FIRST_DISPLAY',
        },
        {
          line: 12,
          kind: 'alv',
          target: 'CL_GUI_ALV_GRID->SET_TABLE_FOR_FIRST_DISPLAY',
        },
        { line: 13, kind: 'alv', target: '->SET_TABLE_FOR_FIRST_DISPLAY' },
      ]);
    },
  );

  inBoth('shown or sent by a method of its class', async (set) => {
    const { rows } = await factsOf(
      set,
      program(
        'REPORT zcf_main.',
        'DATA: go_salv TYPE REF TO cl_salv_table, go_bcs TYPE REF TO cl_bcs, go_x TYPE REF TO lcl_x.',
        'go_salv->display( ).',
        'go_bcs->send( ).',
        'go_x->display( ).',
        'go_x->send( ).',
      ),
    );
    assert.deepEqual(pick(rows('outputs'), 'line', 'kind', 'target'), [
      { line: 3, kind: 'alv', target: 'CL_SALV_TABLE->DISPLAY' },
      { line: 4, kind: 'mail', target: 'CL_BCS->SEND' },
    ]);
  });

  inBoth('a class only asked something puts out nothing', async (set) => {
    const { rows } = await factsOf(
      set,
      program(
        'REPORT zcf_main.',
        'IF cl_salv_table=>is_offline( ) = abap_true.',
        'ENDIF.',
        'x = cl_gui_alv_grid=>offline( ).',
      ),
    );
    assert.deepEqual(rows('outputs'), []);
  });
});

describe('code-facts.js: the field catalog of an ALV', () => {
  inBoth(
    'its structure and the place it is made at, across forms and their parameters',
    async (set) => {
      const { outputs } = await fromRoot(set, stockCorpus);
      const catalogs = outputs
        .filter((row) => row.field_catalog !== undefined)
        .map((row) => ({
          line: row.line,
          include: row.include,
          field_catalog: row.field_catalog,
        }));
      const merged = (
        structure: string,
        include: string,
        line: number,
        by: string,
      ) => ({ structure, by, include, line });
      assert.deepEqual(catalogs, [
        // The display's own parameter names the structure.
        {
          include: 'ZSTOCK',
          line: 13,
          field_catalog: [
            merged('ZSTOCK_S_DIRECT', 'ZSTOCK', 13, 'REUSE_ALV_LIST_DISPLAY'),
          ],
        },
        // Same unit, same variable.
        {
          include: 'Z_STOCK_GRID',
          line: 6,
          field_catalog: [
            merged(
              'ZSTOCK_S_GRID',
              'Z_STOCK_GRID',
              3,
              'REUSE_ALV_FIELDCATALOG_MERGE',
            ),
          ],
        },
        // A global one, filled by the parameter of a form.
        {
          include: 'Z_STOCK_TREE',
          line: 7,
          field_catalog: [
            merged(
              'ZSTOCK_S_TREE',
              'Z_STOCK_TREE',
              12,
              'LVC_FIELDCATALOG_MERGE',
            ),
          ],
        },
        // One it was handed over by its caller, columns added by hand.
        {
          include: 'LZSTOCKF01',
          line: 6,
          field_catalog: [
            { structure: null, by: 'APPEND', include: 'LZSTOCKF01', line: 2 },
          ],
        },
        // Of nobody known: said, not left out.
        { include: 'LZSTOCKF01', line: 9, field_catalog: [] },
      ]);
    },
  );

  inBoth('is its own, not that of another ALV on the same way', async (set) => {
    const { outputs } = await fromRoot(set, twoGrids);
    assert.deepEqual(
      outputs.map((row) => ({
        line: row.line,
        field_catalog: row.field_catalog,
      })),
      ['ZONE', 'ZTWO'].map((structure, at) => ({
        line: 5 + 2 * at,
        field_catalog: [
          {
            structure,
            by: 'REUSE_ALV_FIELDCATALOG_MERGE',
            include: 'ZSTOCK',
            line: 3 + at,
          },
        ],
      })),
    );
  });

  inBoth('kept in an attribute, or handed to a method', async (set) => {
    const { outputs } = await fromRoot(set, keptInAClass);
    assert.deepEqual(
      pick(outputs, 'line', 'target', 'through', 'field_catalog'),
      [
        {
          line: 14,
          target: 'CL_GUI_ALV_GRID->SET_TABLE_FOR_FIRST_DISPLAY',
          through: ['ZSTOCK 9: method LCL_VIEW=>SHOW'],
          field_catalog: [
            {
              structure: 'ZVIEW',
              by: 'LVC_FIELDCATALOG_MERGE',
              include: 'ZSTOCK',
              line: 17,
            },
          ],
        },
        {
          line: 20,
          target: 'REUSE_ALV_LIST_DISPLAY',
          through: ['ZSTOCK 11: method LCL_VIEW=>LIST'],
          field_catalog: [
            {
              structure: 'ZLIST',
              by: 'REUSE_ALV_FIELDCATALOG_MERGE',
              include: 'ZSTOCK',
              line: 10,
            },
          ],
        },
      ],
    );
  });

  inBoth('forms that hand a catalog round end', async (set) => {
    const { outputs } = await fromRoot(set, cyclic);
    assert.deepEqual(
      outputs.map((row) => row.field_catalog),
      [[]],
    );
  });
});

describe('code-facts.js: the calls that lead to an output', () => {
  inBoth(
    'from the root through function modules, forms and screens',
    async (set) => {
      const { outputs } = await fromRoot(set, stockCorpus);
      const [list] = targets(outputs, 'REUSE_ALV_LIST_DISPLAY');
      assert.deepEqual(list?.through, ['ZSTOCK 5: form SHOW_TREE']);
      const [grid] = targets(outputs, 'REUSE_ALV_GRID_DISPLAY');
      assert.deepEqual(grid?.through, ['ZSTOCK 4: function Z_STOCK_GRID']);
      const [tree] = targets(outputs, 'CL_GUI_ALV_TREE');
      assert.deepEqual(tree?.through, [
        'ZSTOCK 5: form SHOW_TREE',
        'ZSTOCK 9: function Z_STOCK_TREE',
        'Z_STOCK_TREE 2: module STATUS_0200, by a screen',
      ]);
    },
  );

  inBoth(
    'a form named in a text, a method, an event handler and a plug-in',
    async (set) => {
      const { outputs } = await fromRoot(set, stockCorpus);
      assert.deepEqual(targets(outputs, 'GUI_DOWNLOAD')[0]?.through, [
        'ZSTOCK 6: form ON_DOUBLE_CLICK, by its name in a text',
      ]);
      assert.deepEqual(
        targets(outputs, 'SO_NEW_DOCUMENT_SEND_API1')[0]?.through,
        [
          'ZSTOCK 7: method ZCL_STOCK=>NOTIFY',
          'ZCL_STOCK 2: method ZCL_STOCK_BASE=>MAIL',
        ],
      );
      assert.deepEqual(targets(outputs, 'BAL_DSP_LOG_DISPLAY')[0]?.through, [
        'ZSTOCK 5: form SHOW_TREE',
        'ZSTOCK 10: enhancement ZSTOCK_ENH',
      ]);
    },
  );

  inBoth('one no call leads to stays, last, and says so', async (set) => {
    const { outputs, answer } = await fromRoot(set, stockCorpus);
    const alone = outputs.filter((row) => row.through === null);
    assert.deepEqual(pick(alone, 'include', 'line'), [
      { include: 'LZSTOCKF01', line: 6 },
      { include: 'LZSTOCKF01', line: 9 },
    ]);
    assert.deepEqual(outputs.slice(-alone.length), alone);
    assert.match(
      String(answer.evidence),
      /no call read from the root leads to 2 of the 9 outputs/u,
    );
  });

  inBoth('what is put out inside a known output is part of it', async (set) => {
    const { outputs } = await fromRoot(set, printing);
    assert.deepEqual(pick(outputs, 'target', 'part_of'), [
      { target: 'REUSE_ALV_GRID_DISPLAY' },
      { target: 'REUSE_ALV_LIST_DISPLAY', part_of: 'REUSE_ALV_GRID_DISPLAY' },
    ]);
  });

  inBoth('without a root no path is claimed', async (set) => {
    const { rows, answer } = await factsOf(set, stockCorpus);
    assert.ok(rows('outputs').every((row) => !('through' in row)));
    assert.doesNotMatch(String(answer.evidence), /from the root/u);
  });
});

describe('code-facts.js: what the outputs may lack', () => {
  inBoth(
    'calls held in a variable and calls the corpus does not hold are said first',
    async (set) => {
      const { answer, gaps, table } = await fromRoot(set, stockCorpus);
      assert.match(
        String(table('outputs').not_followed),
        /^outputs behind 3 calls are not known: /u,
      );
      assert.ok(
        String(answer.evidence).startsWith(
          'Partial: outputs behind 3 calls are not known: 1 with its target held in a variable, 2 of code the corpus does not hold (a greater depth may read it)',
        ),
        String(answer.evidence),
      );
      const [gap] = gaps.filter((each) => each.code === 'outputs_not_followed');
      assert.deepEqual(gap?.held_in_a_variable, [
        'ZSTOCK 11: CALL FUNCTION gv_name',
      ]);
      assert.deepEqual(gap?.not_in_the_corpus, [
        { calls: 'function Z_ELSEWHERE', at: ['Z_STOCK_GRID 7', 'ZSTOCK 12'] },
      ]);
    },
  );

  inBoth('how a known output is made is not among them', async (set) => {
    const { gaps, answer } = await fromRoot(set, twoGrids);
    assert.ok(!gaps.some((gap) => gap.code === 'outputs_not_followed'));
    assert.doesNotMatch(String(answer.evidence), /outputs behind/u);
  });

  it('is of the calls the root reaches alone', async () => {
    const { gaps } = await fromRoot('core', stockCorpus);
    assert.ok(!JSON.stringify(gaps).includes('Z_NEVER_REACHED'));
  });
});
