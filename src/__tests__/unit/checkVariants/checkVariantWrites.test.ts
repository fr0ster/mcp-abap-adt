/**
 * The writes of a check variant over recorded answers: whose the variant is
 * decides before a lock or a write leaves; an update keeps every check it
 * does not name; a check the system does not have is refused, not written;
 * and a name in use creates nothing. The own variant's document is a
 * recorded one (on premise, 2026-12-30), another's is the one SAP delivers.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TOOL_DEFINITION as Create,
  handleCreateCheckVariant,
} from '../../../handlers/atc/high/handleCreateCheckVariant';
import {
  TOOL_DEFINITION as Delete,
  handleDeleteCheckVariant,
} from '../../../handlers/atc/high/handleDeleteCheckVariant';
import {
  handleUpdateCheckVariant,
  TOOL_DEFINITION as Update,
} from '../../../handlers/atc/high/handleUpdateCheckVariant';
import { handleDeleteOnly } from '../../../handlers/common/low/handleDeleteOnly';
import { handleUpdateUnderLock } from '../../../handlers/common/low/handleUpdateUnderLock';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { runWithRequestContext } from '../../../lib/requestContext';
import { parseCheckVariant } from '../../../lib/strategies/checkVariantDocument';
import { declareSystemKind } from '../../../lib/systemKind';
import type { ToolResultLike } from '../../../lib/toolResult';
import { corpusBody } from '../../helpers/adtCorpus';
import { holding } from '../../helpers/heldLocks';
import { recordingConnection } from '../../helpers/recordingConnection';

const OWN = 'ZMCP_OWN_CHECKS';
const ANOTHERS = 'SAP_CP_READINESS';
const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';
const PATTERN = 'CI_SEARCH_ABAP_PATTERN';
const WHERE = 'CI_ANALYZE_WHERE';
const DB_OPS = 'CI_SEARCH_DB_OPS_IN_PC';

const ok = (data: string) => ({ status: 200, data });
const ownDocument = corpusBody(
  'atc-check-variant-own--01-checkvariants-zmcp_own_checks',
);
const own = ok(ownDocument);
const anothers = ok(
  corpusBody('atc-check-variant-repository--01-checkvariants-sap_cp_readiness'),
);
const catalogue = ok(
  corpusBody('atc-check-catalogue-pattern--01-formtemplate'),
);
const defaults = ok(corpusBody('atc-check-defaults-list--01-formtemplate'));

/** `call` on a connection answering `answers` in turn, logged on as `login`. */
async function run(
  answers: Parameters<typeof recordingConnection>[0],
  call: (context: HandlerContext) => Promise<ToolResultLike>,
  login: string | undefined = 'sapuser01',
) {
  const connection = recordingConnection(answers);
  declareSystemKind(connection, 'onprem');
  const context: HandlerContext = {
    connection,
    logger: undefined,
    heldLocks: holding(HANDLE),
  };
  const answer = await runWithRequestContext(
    login === undefined ? {} : { login },
    () => call(context),
  );
  const [first] = answer.content ?? [];
  return {
    isError: answer.isError === true,
    text: first !== undefined && 'text' in first ? first.text : '',
    methods: connection.requests.map((each) => each.method),
    urls: connection.requests.map((each) => each.url),
    /** The document written. */
    written: () => {
      const put = connection.requests.find((each) => each.method === 'PUT');
      assert.ok(put !== undefined, 'nothing was written');
      return parseCheckVariant(String(put.data));
    },
  };
}

const update = (args: Record<string, unknown>) => (context: HandlerContext) =>
  handleUpdateCheckVariant(context, Update.inputSchema.parse(args));
const remove = (name: string) => (context: HandlerContext) =>
  handleDeleteCheckVariant(
    context,
    Delete.inputSchema.parse({ check_variant_name: name }),
  );

describe("another user's check variant", () => {
  const writes = {
    'core update': update({
      check_variant_name: ANOTHERS,
      description: 'mine now',
    }),
    'core delete': remove(ANOTHERS),
    'compact update': (context: HandlerContext) =>
      handleUpdateUnderLock(context, {
        object_type: 'CHECK_VARIANT',
        check_variant_name: ANOTHERS,
        description: 'mine now',
        lock_handle: HANDLE,
      }),
    'compact delete': (context: HandlerContext) =>
      handleDeleteOnly(context, {
        object_type: 'CHECK_VARIANT',
        check_variant_name: ANOTHERS,
        lock_handle: HANDLE,
      }),
  };
  for (const [what, write] of Object.entries(writes)) {
    it(`${what}: refused after the one read, naming whose it is`, async () => {
      const answer = await run([anothers], write);
      assert.equal(answer.isError, true, answer.text);
      assert.deepEqual(answer.methods, ['GET']);
      assert.ok(answer.text.includes('NOT_YOUR_CHECK_VARIANT'), answer.text);
      assert.ok(
        answer.text.includes('belongs to SAP (responsible)'),
        answer.text,
      );
      assert.ok(answer.text.includes('create one of your own'), answer.text);
    });
  }

  it('is not told by its name: the document alone decides', async () => {
    const answer = await run([own], remove(OWN), 'SOMEBODY');
    assert.equal(answer.isError, true);
    assert.deepEqual(answer.methods, ['GET']);
    assert.ok(answer.text.includes('belongs to SAPUSER01'), answer.text);
  });
});

describe('a check variant whose owner is not known', () => {
  const without = (...names: string[]) =>
    names.reduce(
      (text, name) => text.replace(`adtcore:${name}="SAPUSER01"`, ''),
      ownDocument,
    );

  it('names nobody: refused, saying so', async () => {
    const answer = await run(
      [ok(without('responsible', 'createdBy'))],
      remove(OWN),
    );
    assert.equal(answer.isError, true);
    assert.deepEqual(answer.methods, ['GET']);
    assert.ok(answer.text.includes('CHECK_VARIANT_OWNER_UNKNOWN'), answer.text);
  });

  it('the logged-on user is not known: refused, saying so', async () => {
    const connection = recordingConnection([own]);
    declareSystemKind(connection, 'onprem');
    const answer = await remove(OWN)({ connection, logger: undefined });
    assert.equal(answer.isError, true);
    assert.equal(connection.requests.length, 1);
    assert.ok(
      JSON.stringify(answer.content).includes('LOGGED_ON_USER_UNKNOWN'),
    );
  });

  it('no responsible: the creator is the owner', async () => {
    const answer = await run([ok(without('responsible'))], remove(OWN));
    assert.equal(answer.isError, false, answer.text);
    assert.deepEqual(answer.methods, ['GET', 'POST', 'DELETE', 'POST']);
  });
});

describe('UpdateCheckVariant', () => {
  it('adds a check with its defaults and the values given, and keeps the rest', async () => {
    const answer = await run(
      [own, catalogue, defaults],
      update({
        check_variant_name: OWN,
        checks: [
          {
            check: PATTERN,
            parameters: [{ name: 'StatementPattern', value: ['WRITE *'] }],
          },
        ],
      }),
    );
    assert.equal(answer.isError, false, answer.text);
    assert.deepEqual(answer.methods, [
      'GET',
      'GET',
      'GET',
      'POST',
      'PUT',
      'POST',
    ]);
    const { checks } = answer.written();
    assert.deepEqual(
      checks.map((each) => each.check),
      [WHERE, DB_OPS, PATTERN],
    );
    assert.deepEqual(checks.slice(0, 2), parseCheckVariant(ownDocument).checks);
    const names = checks[2]?.parameters?.map((each) => each.name) ?? [];
    assert.ok(names.length > 1, 'the defaults of the rest are written too');
    assert.deepEqual(
      checks[2]?.parameters?.find((each) => each.name === 'StatementPattern')
        ?.value,
      ['WRITE *'],
    );
  });

  it('sets a value of a held check and removes another, without the catalogue', async () => {
    const answer = await run(
      [own],
      update({
        check_variant_name: OWN,
        description: 'A "new" <text>',
        checks: [
          {
            check: WHERE.toLowerCase(),
            parameters: [{ name: 'NoWhereCondition', value: 'false' }],
          },
        ],
        remove_checks: [DB_OPS],
      }),
    );
    assert.equal(answer.isError, false, answer.text);
    assert.deepEqual(answer.methods, ['GET', 'POST', 'PUT', 'POST']);
    const written = answer.written();
    assert.equal(written.description, 'A "new" <text>');
    assert.deepEqual(
      written.checks.map((each) => each.check),
      [WHERE],
    );
    assert.deepEqual(
      written.checks[0]?.parameters?.map((each) => each.value),
      ['false', 'true', 'true', 'false'],
    );
  });

  const refusals: Record<
    string,
    readonly [Record<string, unknown>, readonly object[], string]
  > = {
    'a check the system does not have': [
      { checks: [{ check: 'ZZ_NO_SUCH' }] },
      [own, catalogue],
      'The system has no check ZZ_NO_SUCH',
    ],
    'a parameter the check does not have': [
      {
        checks: [{ check: WHERE, parameters: [{ name: 'Nope', value: '1' }] }],
      },
      [own],
      'has no parameter Nope',
    ],
    'one value for a list': [
      {
        checks: [
          {
            check: PATTERN,
            parameters: [{ name: 'StatementPattern', value: 'WRITE *' }],
          },
        ],
      },
      [own, catalogue, defaults],
      'holds a list of values',
    ],
    'a check to remove that is not held': [
      { remove_checks: [PATTERN] },
      [own],
      `holds no check ${PATTERN} to remove`,
    ],
  };
  for (const [what, [args, answers, words]] of Object.entries(refusals)) {
    it(`${what}: refused before any lock`, async () => {
      const answer = await run(
        [...answers],
        update({ check_variant_name: OWN, ...args }),
      );
      assert.equal(answer.isError, true, answer.text);
      assert.equal(answer.methods.length, answers.length);
      assert.ok(
        answer.methods.every((method) => method === 'GET'),
        answer.methods.join(),
      );
      assert.ok(answer.text.includes(words), answer.text);
    });
  }

  it('nothing to change, or a check named twice: nothing is sent', async () => {
    for (const args of [
      {},
      { checks: [{ check: WHERE }], remove_checks: [WHERE] },
      { remove_checks: [WHERE, WHERE] },
    ]) {
      const answer = await run(
        [],
        update({ check_variant_name: OWN, ...args }),
      );
      assert.equal(answer.isError, true);
      assert.deepEqual(answer.methods, []);
    }
  });

  it('a name ADT does not serve: SAP’s failure, and that it may be a classic one', async () => {
    const connection = recordingConnection([]);
    declareSystemKind(connection, 'onprem');
    const absent = Object.assign(new Error('Not found'), {
      response: { status: 404, data: '', headers: {}, statusText: '' },
    });
    connection.makeAdtRequest = async () => {
      throw absent;
    };
    const answer = await update({
      check_variant_name: 'DEFAULT',
      description: 'x',
    })({ connection, logger: undefined });
    assert.equal(answer.isError, true);
    const text = JSON.stringify(answer.content);
    assert.ok(text.includes('classic_variant'), text);
  });
});

describe('CreateCheckVariant', () => {
  it('a name in use: refused by its validation, nothing is created', async () => {
    const connection = recordingConnection([]);
    declareSystemKind(connection, 'onprem');
    const sent: string[] = [];
    connection.makeAdtRequest = async (options) => {
      sent.push(options.url);
      throw Object.assign(new Error('Bad request'), {
        response: { status: 400, data: '', headers: {}, statusText: '' },
      });
    };
    const answer = await handleCreateCheckVariant(
      { connection, logger: undefined },
      Create.inputSchema.parse({
        check_variant_name: 'DEFAULT',
        package_name: '$TMP',
        description: 'x',
      }),
    );
    assert.equal(answer.isError, true);
    assert.equal(sent.length, 1);
    assert.ok(sent[0]?.includes('/validation?objname=DEFAULT'), sent[0]);
  });
});
