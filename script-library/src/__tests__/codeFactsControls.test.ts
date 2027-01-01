/**
 * The table `outputs` of `analysis/code-facts.js`, in both families: an
 * object is one of the screen by its superclasses, read from SAP where the
 * corpus does not hold them; a function module by its code; the outputs
 * nearest to the root first.
 *
 * Runs in the unit suite: the script in a real QuickJS, the store and the
 * class reads a fake in this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FixtureServer } from './fixtures/analysisCorpus';
import { factsOf, inBoth, pick, program } from './fixtures/factsCorpus';
import {
  nearAndFar,
  STOCK,
  selfMade,
  withIdleCode,
  withOwnGrid,
} from './fixtures/outputsCorpus';

const REPORT = 'REPORT zcf_main.';

describe('code-facts.js: an object of the screen, by its superclasses', () => {
  inBoth(
    'an ALV, a tree, a control of no other kind; a container and a timer show nothing',
    async (set) => {
      const { rows, gaps } = await factsOf(
        set,
        program(
          REPORT,
          'DATA go_gauge TYPE REF TO zcl_gauge.',
          'CREATE OBJECT go_a TYPE zcl_stock_grid.',
          'CREATE OBJECT go_gauge.',
          'go_b = NEW cl_gui_simple_tree( ).',
          'CREATE OBJECT go_c TYPE cl_gui_custom_container.',
          'CREATE OBJECT go_d TYPE cl_gui_timer.',
          'go_e = NEW zcl_reader( ).',
          'CREATE OBJECT go_f TYPE cl_gui_control.',
        ),
      );
      assert.deepEqual(
        pick(rows('outputs'), 'line', 'kind', 'target', 'inherits'),
        [
          {
            line: 3,
            kind: 'alv',
            target: 'ZCL_STOCK_GRID',
            inherits: ['ZCL_BASE_GRID', 'CL_GUI_ALV_GRID'],
          },
          {
            line: 4,
            kind: 'control',
            target: 'ZCL_GAUGE',
            inherits: ['CL_GUI_CONTROL'],
          },
          {
            line: 5,
            kind: 'control',
            target: 'CL_GUI_SIMPLE_TREE',
            inherits: ['CL_TREE_CONTROL_BASE', 'CL_GUI_CONTROL'],
          },
          { line: 9, kind: 'control', target: 'CL_GUI_CONTROL' },
        ],
      );
      assert.deepEqual(
        gaps.filter((gap) => gap.code === 'superclass_unknown'),
        [],
      );
    },
  );

  inBoth('a variable called new makes no object', async (set) => {
    const { rows, gaps } = await factsOf(
      set,
      program(
        REPORT,
        'LOOP AT new ASSIGNING <one>.',
        'ENDLOOP.',
        'APPEND LINES OF new TO old.',
        'MOVE new TO zcl_gauge.',
      ),
    );
    assert.deepEqual(rows('outputs'), []);
    assert.deepEqual(gaps, []);
  });

  inBoth(
    'a class whose definition stands behind many comments',
    async (set) => {
      const { rows } = await factsOf(
        set,
        program(REPORT, 'CREATE OBJECT go_a TYPE zcl_documented.'),
      );
      assert.deepEqual(pick(rows('outputs'), 'kind', 'target'), [
        { kind: 'alv', target: 'ZCL_DOCUMENTED' },
      ]);
    },
  );

  inBoth('one SAP does not give is named, not left out', async (set) => {
    const { rows, gaps, answer } = await factsOf(
      set,
      program(
        REPORT,
        'CLASS lcl_far DEFINITION INHERITING FROM zcl_gone.',
        'ENDCLASS.',
        'CREATE OBJECT go_a TYPE lcl_far.',
        'CREATE OBJECT go_b TYPE lcl_far.',
      ),
    );
    assert.deepEqual(rows('outputs'), []);
    const [gap, ...more] = gaps.filter(
      (each) => each.code === 'superclass_unknown',
    );
    assert.deepEqual(more, []);
    assert.equal(gap?.target, 'class LCL_FAR');
    assert.match(
      String(gap?.message),
      /ZCL_GONE is not read: .*does not exist/u,
    );
    const places = (gap?.named_at ?? []) as { line: number }[];
    assert.deepEqual(
      places.map((each) => each.line),
      [4, 5],
    );
    assert.match(
      String(answer.evidence),
      /^Partial: .*whether the objects of 1 class are shown on the screen is not known/u,
    );
  });

  it('is asked once for each level, all classes of it together', async () => {
    const server = new FixtureServer();
    await factsOf(
      'core',
      program(
        REPORT,
        'CREATE OBJECT go_a TYPE zcl_stock_grid.',
        'CREATE OBJECT go_b TYPE cl_gui_simple_tree.',
        'CREATE OBJECT go_c TYPE zcl_stock_grid.',
        'CREATE OBJECT go_d TYPE cl_gui_alv_grid.',
      ),
      [],
      server,
    );
    const read = server.calls
      .filter((call) => call.name === 'GetClass')
      .map((call) => (call.args as { class_name: string }).class_name);
    assert.deepEqual(read, [
      'ZCL_STOCK_GRID',
      'CL_GUI_SIMPLE_TREE',
      'ZCL_BASE_GRID',
      'CL_TREE_CONTROL_BASE',
      // Shorter than the lines asked for: read whole.
      'ZCL_BASE_GRID',
    ]);
  });
});

describe('code-facts.js: a function module, by its code', () => {
  inBoth('one not read is named among the calls not followed', async (set) => {
    const { rows, gaps, answer } = await factsOf(
      set,
      program(REPORT, "CALL FUNCTION 'Z_SHOW_LIST'."),
    );
    assert.deepEqual(rows('outputs'), []);
    const [gap] = gaps.filter((each) => each.code === 'outputs_not_followed');
    assert.deepEqual(gap?.not_in_the_corpus, [
      { calls: 'function Z_SHOW_LIST', at: ['ZCF_MAIN 2'] },
    ]);
    assert.match(
      String(answer.evidence),
      /^Partial: outputs behind 1 call are not known/u,
    );
  });
});

describe('code-facts.js: the outputs by their distance from the root', () => {
  inBoth(
    'the nearest first, each with its steps, counted in the evidence',
    async (set) => {
      const { rows, answer } = await factsOf(set, nearAndFar, [], undefined, {
        root: STOCK,
      });
      assert.deepEqual(pick(rows('outputs'), 'include', 'steps', 'kind'), [
        { include: 'ZSTOCK', steps: 0, kind: 'file' },
        { include: 'ZSTOCK', steps: 1, kind: 'list' },
        { include: 'Z_STOCK_NEAR', steps: 1, kind: 'list' },
        { include: 'ZSTOCK', steps: 2, kind: 'print' },
        { include: 'Z_STOCK_NEAR', steps: null, kind: 'print' },
      ]);
      assert.match(
        String(answer.evidence),
        /by the steps from the root: 1 at 0, 2 at 1, 1 at 2;/u,
      );
    },
  );

  inBoth(
    'what the class of a control puts out is part of it, and what it calls is still named',
    async (set) => {
      const { rows, gaps } = await factsOf(set, withOwnGrid, [], undefined, {
        root: STOCK,
      });
      assert.deepEqual(pick(rows('outputs'), 'kind', 'target', 'part_of'), [
        { kind: 'alv', target: 'ZCL_OWN_GRID' },
        { kind: 'file', target: 'GUI_DOWNLOAD', part_of: 'ZCL_OWN_GRID' },
      ]);
      const [gap] = gaps.filter((each) => each.code === 'outputs_not_followed');
      assert.deepEqual(gap?.not_in_the_corpus, [
        { calls: 'function Z_PRINT_STOCK', at: ['ZCL_OWN_GRID 3'] },
      ]);
    },
  );

  inBoth(
    'a control made by a method of its own class is no part of itself',
    async (set) => {
      const { rows } = await factsOf(set, selfMade, [], undefined, {
        root: STOCK,
      });
      assert.deepEqual(pick(rows('outputs'), 'target', 'steps', 'part_of'), [
        { target: 'ZCL_SELF_MADE', steps: 1 },
      ]);
    },
  );
});

describe('code-facts.js: unread modules called from code the root does not reach', () => {
  const ofIdle = async (
    set: 'core' | 'compact',
    used: readonly string[],
    idle: readonly string[],
    scope: { root?: typeof STOCK } = { root: STOCK },
  ) => {
    const { answer, gaps, text } = await factsOf(
      set,
      withIdleCode(used, idle),
      [],
      undefined,
      scope,
    );
    return {
      evidence: String(answer.evidence),
      head: text('outputs')
        .split('\n')
        .filter((line) => line.startsWith('# not followed: '))
        .map((line) => line.slice('# not followed: '.length))
        .join('; '),
      named: gaps
        .filter((each) => each.code === 'outputs_not_followed')
        .flatMap((each) => each.not_in_the_corpus),
    };
  };
  const IDLE = /further function modules?, unread/u;

  inBoth('are counted, each once, and not named', async (set) => {
    const { evidence, head, named } = await ofIdle(
      set,
      ['GUI_DOWNLOAD', 'Z_BOTH'],
      [
        'Z_BOTH',
        'Z_IDLE',
        'Z_IDLE',
        'Z_OTHER',
        'OPEN_FORM',
        'LVC_FIELDCATALOG_MERGE',
      ],
    );
    const words =
      '2 further function modules, unread, are called only from code no call read from the root leads to';
    assert.ok(evidence.includes(words), evidence);
    assert.ok(head.includes(words), head);
    assert.deepEqual(named, [{ calls: 'function Z_BOTH', at: ['ZSTOCK 22'] }]);
  });

  inBoth('are said where nothing else is unread', async (set) => {
    const { evidence, head, named } = await ofIdle(
      set,
      ['GUI_DOWNLOAD'],
      ['Z_IDLE'],
    );
    const words =
      '1 further function module, unread, is called only from code no call read from the root leads to';
    assert.ok(evidence.startsWith(`Partial: ${words}`), evidence);
    assert.equal(head, words);
    assert.deepEqual(named, []);
  });

  inBoth('none gives no words', async (set) => {
    const reached = await ofIdle(set, ['GUI_DOWNLOAD', 'Z_BOTH'], ['Z_BOTH']);
    assert.doesNotMatch(reached.evidence, IDLE);
    assert.doesNotMatch(reached.head, IDLE);
    // Without a root, all code is followed.
    const rootless = await ofIdle(set, ['GUI_DOWNLOAD'], ['Z_IDLE'], {});
    assert.doesNotMatch(rootless.evidence, IDLE);
    assert.deepEqual(rootless.named, [
      { calls: 'function Z_IDLE', at: ['ZSTOCK 3'] },
    ]);
  });
});
