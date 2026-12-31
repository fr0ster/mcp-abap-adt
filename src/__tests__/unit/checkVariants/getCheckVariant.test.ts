/**
 * `GetCheckVariant` over recorded answers: a repository variant from ADT; a
 * classic one from its tables when ADT answers `404`, the kind and the route
 * said; and where the tables are not read, ADT's failure with the reason
 * beside it. The table lists decide on the tables; ADT's part goes on
 * without them.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classicVariantQuery } from '../../../handlers/atc/high/classicCheckVariant';
import {
  handleGetCheckVariant,
  TOOL_DEFINITION,
} from '../../../handlers/atc/high/handleGetCheckVariant';
import {
  CLASSIC_CHECK_VARIANT_TABLES,
  OPTIONAL_TABLES,
} from '../../../lib/access/checkedArguments';
import { UNKNOWN_CAPABILITIES } from '../../../lib/capabilities/capabilityMap';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { declareSystemKind } from '../../../lib/systemKind';
import { corpusBody } from '../../helpers/adtCorpus';
import { corpusConnection } from '../../helpers/corpusConnection';
import { recordingConnection } from '../../helpers/recordingConnection';

const VARIANT = '/sap/bc/adt/atc/checkvariants';
const FREESTYLE = 'POST /sap/bc/adt/datapreview/freestyle?rowNumber=2147483646';
const REPOSITORY = {
  [`GET ${VARIANT}/sap_cp_readiness?version=active`]:
    'atc-check-variant-repository--01-checkvariants-sap_cp_readiness',
};
const OWN = {
  [`GET ${VARIANT}/zmcp_own_checks?version=active`]:
    'atc-check-variant-own--01-checkvariants-zmcp_own_checks',
};
const CLASSIC = {
  [`GET ${VARIANT}/sap_cp_readiness_internal?version=active`]:
    'atc-check-variant-classic--01-checkvariants-sap_cp_readiness_internal',
  [FREESTYLE]: 'atc-check-variant-classic--02-freestyle',
};
const NOWHERE = {
  [`GET ${VARIANT}/not_there_x?version=active`]:
    'atc-check-variant-nowhere--01-checkvariants-not_there_x',
  [FREESTYLE]: 'atc-check-variant-nowhere--02-freestyle',
};

const allTables = async () => CLASSIC_CHECK_VARIANT_TABLES;

async function read(
  exchanges: Readonly<Record<string, string>>,
  args: Record<string, unknown>,
  context: Partial<HandlerContext> = { readableTables: allTables },
) {
  const { connection, sent } = corpusConnection(exchanges);
  const answer = await handleGetCheckVariant(
    { connection, logger: undefined, ...context },
    TOOL_DEFINITION.inputSchema.parse(args),
  );
  const [first] = answer.content ?? [];
  const text = first !== undefined && 'text' in first ? first.text : '';
  return { answer, sent, text, json: () => JSON.parse(text) };
}

/** The answer over a variant's `document`. */
async function readDocument(document: string) {
  const connection = recordingConnection([{ status: 200, data: document }]);
  declareSystemKind(connection, 'onprem');
  const answer = await handleGetCheckVariant(
    { connection, logger: undefined },
    TOOL_DEFINITION.inputSchema.parse({
      check_variant_name: 'zmcp_own_checks',
    }),
  );
  const [first] = answer.content ?? [];
  return JSON.parse(first !== undefined && 'text' in first ? first.text : '');
}

describe('GetCheckVariant: a repository variant', () => {
  const args = { check_variant_name: 'sap_cp_readiness' };

  it('terse: the kind, the route and the names of its checks, by one read', async () => {
    const { answer, sent, json } = await read(REPOSITORY, args);
    assert.notEqual(answer.isError, true);
    assert.equal(sent.length, 1);
    const variant = json();
    assert.equal(variant.kind, 'repository');
    assert.equal(variant.route, 'adt');
    assert.equal(variant.package, 'S_CODE_INSPECTOR_TESTS_CR');
    assert.equal(variant.check_count, 8);
    assert.equal(variant.checks[2], 'CI_NO_ORDER_BY');
  });

  it('says whose it is; its creator only where that is somebody else', async () => {
    const own = (
      await read(OWN, { check_variant_name: 'zmcp_own_checks' })
    ).json();
    assert.equal(own.responsible, 'SAPUSER01');
    assert.equal('created_by' in own, false);
    const document = corpusBody(
      'atc-check-variant-own--01-checkvariants-zmcp_own_checks',
    );
    const handed = await readDocument(
      document.replace('responsible="SAPUSER01"', 'responsible="SAPUSER02"'),
    );
    assert.equal(handed.responsible, 'SAPUSER02');
    assert.equal(handed.created_by, 'SAPUSER01');
    const unnamed = await readDocument(
      document.replace(' adtcore:responsible="SAPUSER01"', ''),
    );
    assert.equal('responsible' in unnamed, false);
    assert.equal(unnamed.created_by, 'SAPUSER01');
  });

  it('medium: every check with its parameter values', async () => {
    const variant = (
      await read(REPOSITORY, { ...args, detail: 'medium' })
    ).json();
    assert.equal(variant.parameters_unread, undefined);
    assert.deepEqual(variant.checks[1], {
      check: 'SYCM_CLOUD_RELEASED_OBJECTS',
      parameters: [{ name: 'ABAPLanguageVersion', value: '1' }],
    });
    assert.deepEqual(variant.checks[6].parameters[0], {
      name: 'StatementPattern',
      value: [
        "CALL FUNCTION 'DB_EXISTS_INDEX' *",
        "CALL FUNCTION 'DD_INDEX_NAME' *",
      ],
    });
  });
});

describe('GetCheckVariant: a classic variant', () => {
  const args = { check_variant_name: 'SAP_CP_READINESS_INTERNAL' };

  it('read from its tables after ADT found nothing; terse names the classes', async () => {
    const { answer, sent, json } = await read(CLASSIC, args);
    assert.notEqual(answer.isError, true);
    assert.equal(sent.length, 2);
    assert.equal(
      sent[1]?.body.split('\r\n').join('\n'),
      classicVariantQuery('SAP_CP_READINESS_INTERNAL'),
    );
    const variant = json();
    assert.equal(variant.kind, 'classic');
    assert.deepEqual(variant.checks, [
      'CL_CI_TEST_EXTENDED_CHECK_VERS',
      'CL_CLS_CI_CHECK_ENVIRONM_IMPR',
    ]);
  });

  it('medium: what of the parameters is not read comes first', async () => {
    const variant = (await read(CLASSIC, { ...args, detail: 'medium' })).json();
    assert.deepEqual(Object.keys(variant).slice(0, 2), [
      'success',
      'parameters_unread',
    ]);
    assert.equal(
      variant.parameters_unread[0].class,
      'CL_CLS_CI_CHECK_ENVIRONM_IMPR',
    );
    assert.deepEqual(variant.checks[0].parameters[3], {
      name: 'VRS_5',
      value: 'X',
    });
  });

  it('raw: both answers as SAP sent them', async () => {
    const { text } = await read(CLASSIC, { ...args, detail: 'raw' });
    assert.ok(text.includes('ExceptionResourceNotFound'), text.slice(0, 300));
    assert.ok(text.includes('dataPreview:tableData'), text.slice(0, 300));
  });

  it('a quote in the name is doubled in the query', () => {
    assert.ok(classicVariantQuery("A'B").endsWith("CHECKVNAME = 'A''B'"));
  });
});

describe('GetCheckVariant: the tables are not read, or hold nothing', () => {
  const args = { check_variant_name: 'NOT_THERE_X' };
  const refused = async (context?: Partial<HandlerContext>) => {
    const { answer, sent, text } = await read(NOWHERE, args, context);
    assert.equal(answer.isError, true, text);
    return { sent: sent.length, text };
  };

  it('no variant of the name in either place: ADT’s failure, the classic answer beside it', async () => {
    const { sent, text } = await refused();
    assert.equal(sent, 2);
    assert.ok(text.includes('404'), text);
    assert.ok(text.includes('is no classic check variant either'), text);
  });

  it('a table the lists do not allow: nothing more is sent, the reason said', async () => {
    const { sent, text } = await refused({
      readableTables: async () => ['SCICHKV_HD', 'SCICHKV_TX'],
    });
    assert.equal(sent, 1);
    assert.ok(text.includes('the table lists do not allow them'), text);
  });

  it('a call that checked no table list reads no table', async () => {
    const { sent, text } = await refused({});
    assert.equal(sent, 1);
    assert.ok(text.includes('does not check the table lists'), text);
  });

  it('a system without the free-style preview: the reason said', async () => {
    const { sent, text } = await refused({
      readableTables: allTables,
      capabilities: {
        ...UNKNOWN_CAPABILITIES,
        'datapreview/freestyle': { state: 'not-served' },
      },
    });
    assert.equal(sent, 1);
    assert.ok(text.includes('does not serve the free-style data preview'));
  });
});

describe('the tables of a classic variant are optional reads', () => {
  it('for the core tool and for compact HandlerRead alike', () => {
    for (const tool of ['GetCheckVariant', 'HandlerRead']) {
      const tables = OPTIONAL_TABLES.get(tool) ?? [];
      for (const table of CLASSIC_CHECK_VARIANT_TABLES) {
        assert.ok(tables.includes(table), `${tool}: ${table}`);
      }
    }
  });
});
