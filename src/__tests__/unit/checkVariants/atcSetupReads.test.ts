/**
 * `GetATCCustomizing`, `ListCheckVariants` and `GetATCChecks` over recorded
 * answers (`tests/fixtures/adt/atc-*`): the requests sent and what each
 * `detail` answers. What may be missing comes first: a list as long as its
 * limit, a check the catalogue does not hold.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TOOL_DEFINITION as CHECKS,
  handleGetATCChecks,
} from '../../../handlers/atc/high/handleGetATCChecks';
import { handleGetATCCustomizing } from '../../../handlers/atc/high/handleGetATCCustomizing';
import {
  handleListCheckVariants,
  TOOL_DEFINITION as VARIANTS,
} from '../../../handlers/atc/high/handleListCheckVariants';
import { checkParametersOf } from '../../../lib/strategies/atcCheckParameters';
import { corpusConnection } from '../../helpers/corpusConnection';

const ATC = '/sap/bc/adt/atc';
const TEMPLATE = `GET ${ATC}/checkvariants/formtemplate`;
const DEFAULTS = `${TEMPLATE}?test=CI_ANALYZE_WHERE`;

interface Answered {
  readonly isError?: boolean | undefined;
  readonly content?: ReadonlyArray<{ readonly text?: string }>;
}

const textOf = (answer: Answered): string => answer.content?.[0]?.text ?? '';

function linesOf(answer: Answered): string[] {
  assert.notEqual(answer.isError, true, textOf(answer));
  return textOf(answer).split('\n');
}

function jsonOf(answer: Answered) {
  assert.notEqual(answer.isError, true, textOf(answer));
  return JSON.parse(textOf(answer));
}

describe('GetATCCustomizing', () => {
  it('one read: the system variant, what an exemption may name', async () => {
    const { connection, sent } = corpusConnection({
      [`GET ${ATC}/customizing`]: 'atc-customizing--01-customizing',
    });
    const read = jsonOf(
      await handleGetATCCustomizing({ connection, logger: undefined }),
    );
    assert.equal(sent.length, 1);
    assert.equal(read.system_variant, 'DEFAULT');
    assert.deepEqual(
      read.reasons.map((each: { id: string }) => each.id),
      ['FPOS', 'OTHR'],
    );
    assert.deepEqual(
      read.validities.map((each: { id: string }) => each.id),
      ['U', 'D'],
    );
  });
});

describe('ListCheckVariants', () => {
  const parse = (args: Record<string, unknown>) =>
    VARIANTS.inputSchema.parse(args);
  const listed = (args: Record<string, unknown>) => {
    const { connection, sent } = corpusConnection({
      [`GET ${ATC}/variants?name=SAP_CP*`]:
        'atc-check-variants-list--01-variants',
      [`GET ${ATC}/variants?name=SAP_CP*&maxItemCount=2`]:
        'atc-check-variants-limit--01-variants',
      [`GET ${ATC}/variants?name=NOT_THERE_X`]:
        'atc-check-variants-none--01-variants',
    });
    return handleListCheckVariants(
      { connection, logger: undefined },
      parse(args),
    ).then((answer) => ({ answer, sent }));
  };

  it('terse: the count, a row per variant', async () => {
    const { answer, sent } = await listed({ name: ' SAP_CP* ' });
    assert.equal(sent.length, 1);
    const lines = linesOf(answer);
    assert.ok(lines.includes('# count 4'), textOf(answer));
    assert.equal(textOf(answer).includes('partial'), false);
    assert.ok(
      lines.some(
        (line) =>
          line.startsWith('SAP_CP_READINESS\t') &&
          line.includes('Checks for SAP Cloud Platform Readiness'),
      ),
      textOf(answer),
    );
  });

  it('a list as long as its limit says first that there may be more', async () => {
    const args = { name: 'SAP_CP*', max_results: 2 };
    const terse = linesOf((await listed(args)).answer);
    assert.ok(terse[0]?.startsWith('# partial max_results 2 was reached'));
    const full = jsonOf((await listed({ ...args, detail: 'full' })).answer);
    assert.deepEqual(Object.keys(full).slice(0, 3), [
      'success',
      'partial',
      'count',
    ]);
    assert.equal(full.variants.length, 2);
  });

  it('one variant asked for: two are asked of SAP, which answers a limit of one by nothing; one is answered', async () => {
    const { answer, sent } = await listed({
      name: 'SAP_CP*',
      max_results: 1,
      detail: 'full',
    });
    assert.ok(sent[0]?.url.endsWith('&maxItemCount=2'), sent[0]?.url);
    const read = jsonOf(answer);
    assert.equal(read.count, 1);
    assert.equal(typeof read.partial, 'string');
    assert.equal(read.variants[0].name, 'SAP_CP_READINESS');
  });

  it('no variant of the name: an empty list', async () => {
    const read = jsonOf(
      (await listed({ name: 'NOT_THERE_X', detail: 'full' })).answer,
    );
    assert.equal(read.count, 0);
    assert.deepEqual(read.variants, []);
  });

  it('a call without a name is refused', () => {
    assert.equal(VARIANTS.inputSchema.safeParse({}).success, false);
    assert.equal(VARIANTS.inputSchema.safeParse({ name: ' ' }).success, false);
  });
});

describe('GetATCChecks', () => {
  const read = (args: Record<string, unknown>) => {
    const { connection, sent } = corpusConnection({
      [TEMPLATE]: 'atc-check-catalogue--01-formtemplate',
      [DEFAULTS]: 'atc-check-defaults--01-formtemplate',
    });
    return handleGetATCChecks(
      { connection, logger: undefined },
      CHECKS.inputSchema.parse(args),
    ).then((answer) => ({ answer, sent }));
  };

  it('without names: every check of the catalogue in one read', async () => {
    const { answer, sent } = await read({});
    assert.equal(sent.length, 1);
    const lines = linesOf(answer);
    assert.ok(lines.includes('# count 3'), textOf(answer));
    assert.ok(
      lines.includes(
        'SYCM_3TIER\tSYCM_ALLOWED_ENH_TECHNOLOGY\tAllowed Enhancement Technologies',
      ),
      textOf(answer),
    );
    const full = jsonOf((await read({ detail: 'full' })).answer);
    assert.equal(full.checks[1].class, 'CL_YCM_CC_CHECK_API_USAGE');
    assert.equal('parameters' in full.checks[1], false);
  });

  it('a named check: its class, its parameters with their defaults, by a read more', async () => {
    const { answer, sent } = await read({
      check_names: ['ci_analyze_where', 'CI_ANALYZE_WHERE'],
      detail: 'medium',
    });
    assert.deepEqual(
      sent.map((each) => `${each.method} ${each.url}`),
      [TEMPLATE, DEFAULTS],
    );
    const { checks, unknown } = jsonOf(answer);
    assert.equal(unknown, undefined);
    assert.equal(checks.length, 1);
    assert.equal(checks[0].class, 'CL_CI_TEST_SELECT_TAW_A');
    assert.deepEqual(
      checks[0].parameters.map((each: { name: string; default: string }) => [
        each.name,
        each.default,
      ]),
      [
        ['NoWhereCondition', 'true'],
        ['NoIndexInWhereCondition', 'true'],
        ['NoFirstIndexFieldInWhereCondition', 'true'],
        ['ClientSpecifiedWithoutMandt', 'false'],
      ],
    );
  });

  it('a check named by its class, as a check variant names it: the same check, once', async () => {
    const { answer, sent } = await read({
      check_names: ['CL_CI_TEST_SELECT_TAW_A', 'CI_ANALYZE_WHERE'],
      detail: 'medium',
    });
    assert.deepEqual(
      sent.map((each) => `${each.method} ${each.url}`),
      [TEMPLATE, DEFAULTS],
    );
    const { checks, unknown } = jsonOf(answer);
    assert.equal(unknown, undefined);
    assert.deepEqual(
      checks.map((each: { check: string }) => each.check),
      ['CI_ANALYZE_WHERE'],
    );
  });

  it('a name the catalogue does not hold comes first; a check without parameters costs no read more', async () => {
    const { answer, sent } = await read({
      check_names: ['NOT_THERE_X', 'SYCM_ALLOWED_ENH_TECHNOLOGY'],
    });
    assert.equal(sent.length, 1);
    const lines = linesOf(answer);
    assert.equal(lines[0], '# unknown NOT_THERE_X');
    assert.ok(lines.includes('# count 1'), textOf(answer));
    assert.ok(
      lines.includes('# class CL_CI_TEST_ADMISSIBLE_ENHANCM'),
      textOf(answer),
    );
  });
});

describe('the values a check parameter holds', () => {
  const values = (parameters: unknown) =>
    checkParametersOf(JSON.stringify({ checkName: 'C', parameters }))?.map(
      (each) => each.value,
    );

  it('one value, a list of values, a list of ranges', () => {
    assert.deepEqual(
      values([
        { name: 'A', value: 'true' },
        { name: 'B', valueList: ['x', 'y'] },
        { name: 'C', valueRangeList: [] },
      ]),
      ['true', ['x', 'y'], []],
    );
  });

  it('a parameter with none of them is not read; no parameters are none', () => {
    assert.equal(values([{ name: 'A', other: 'x' }]), undefined);
    assert.equal(checkParametersOf('not JSON'), undefined);
    assert.deepEqual(checkParametersOf(''), []);
    assert.deepEqual(values(undefined), []);
  });
});
