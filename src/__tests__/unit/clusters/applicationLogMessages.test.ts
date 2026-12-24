/**
 * The application-log view of the cluster decoder
 * (`lib/clusters/applicationLogMessages.ts`) over real `BALDAT` rows
 * (`tests/fixtures/clusters`): every message as
 * `BAPI_APPLICATIONLOG_GETDETAIL` gave it, one block and several, short and
 * long variables, a context; the tables not measured refused, named; and the
 * short text's placeholders filled as `MESSAGE … WITH` fills them.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import {
  applicationLogMessages,
  LOG_REFUSAL_WORDS,
  messageTableMessages,
  messageText,
} from '../../../lib/clusters/applicationLogMessages';
import {
  type ClusterObject,
  type ClusterRow,
  decodedCluster,
} from '../../../lib/clusters/exportCluster';
import { repositoryRoot } from '../../helpers/repoRoot';

/** A committed `BALDAT` fixture: its rows by block and the messages the BAPI gave. */
interface LogFixture {
  readonly rows: readonly {
    readonly BLOCK: string;
    readonly SRTF2: string;
    readonly CLUSTR: string;
    readonly CLUSTD: string;
  }[];
  readonly expected: readonly Readonly<Record<string, string>>[];
  /** The MESSAGE the BAPI gave per message number, in language E. */
  readonly texts_E?: Readonly<Record<string, string>> | undefined;
}

function fixture(name: string): LogFixture {
  return JSON.parse(
    fs.readFileSync(
      path.join(
        repositoryRoot(__dirname),
        'tests',
        'fixtures',
        'clusters',
        name,
      ),
      'utf8',
    ),
  );
}

/** The fixture's rows by block, each block's rows in `order`. */
function blocksOf(
  f: LogFixture,
  order: 'as-given' | 'reversed' = 'as-given',
): Map<string, ClusterRow[]> {
  const blocks = new Map<string, ClusterRow[]>();
  const rows = order === 'reversed' ? [...f.rows].reverse() : f.rows;
  for (const row of rows) {
    const list = blocks.get(row.BLOCK) ?? [];
    list.push({ srtf2: row.SRTF2, clustr: row.CLUSTR, clustd: row.CLUSTD });
    blocks.set(row.BLOCK, list);
  }
  return blocks;
}

/** The decoded messages in the BAPI's fields. */
function asBapi(f: LogFixture, order: 'as-given' | 'reversed' = 'as-given') {
  const read = applicationLogMessages(blocksOf(f, order));
  assert.ok(read.ok, JSON.stringify(read));
  return read.value.map((m) => ({
    MSGNUMBER: m.number,
    TYPE: m.type,
    ID: m.messageClass,
    NUMBER: m.messageNumber,
    V1: m.variables[0],
    V2: m.variables[1],
    V3: m.variables[2],
    V4: m.variables[3],
  }));
}

const byNumber = (
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>,
) => ((a.MSGNUMBER ?? '') < (b.MSGNUMBER ?? '') ? -1 : 1);

describe('the application-log view reads every message the BAPI gave', () => {
  it('one block, a context table (T_1300): 3 of 3, the context named', () => {
    const f = fixture('BALDAT_00000000000013235115.json');
    assert.deepEqual(asBapi(f), [...f.expected].sort(byNumber));
    const read = applicationLogMessages(blocksOf(f));
    assert.ok(read.ok);
    const [first] = read.value;
    assert.equal(first?.context?.structure, 'SWF_APP_LOG_CONTEXT_S');
    assert.equal(typeof first?.count, 'number');
    assert.ok(first?.timeStamp.includes('.'));
  });

  it('three blocks, short and long variables (T_1000, T_2000): 405 of 405, in number order, rows in any order', () => {
    const f = fixture('BALDAT_00000000000007697093.json');
    const expected = [...f.expected].sort(byNumber);
    assert.equal(expected.length, 405);
    assert.deepEqual(asBapi(f), expected);
    assert.deepEqual(asBapi(f, 'reversed'), expected);
  });

  it('no context: none answered', () => {
    const read = applicationLogMessages(
      blocksOf(fixture('BALDAT_00000000000007697093.json')),
    );
    assert.ok(read.ok);
    assert.ok(read.value.every((m) => m.context === undefined));
  });
});

describe('the application-log view refuses what it does not read', () => {
  it('no rows: no-rows', () => {
    const read = applicationLogMessages(new Map());
    assert.equal(read.ok, false);
    assert.equal(!read.ok && read.reason, 'no-rows');
  });

  it("a block's cluster refused: the decoder's reason", () => {
    const f = fixture('BALDAT_00000000000007697093.json');
    const blocks = blocksOf(f);
    const first = blocks.get('000001') ?? [];
    blocks.set(
      '000001',
      first.filter((row) => row.srtf2 !== '1'),
    );
    const read = applicationLogMessages(blocks);
    assert.equal(!read.ok && read.reason, 'row-number-gap');
  });

  it('the same block given twice: message-number-repeated', () => {
    const f = fixture('BALDAT_00000000000013235115.json');
    const [rows] = blocksOf(f).values();
    const read = applicationLogMessages(
      new Map([
        ['000001', rows ?? []],
        ['000002', rows ?? []],
      ]),
    );
    assert.equal(!read.ok && read.reason, 'message-number-repeated');
  });

  describe('a table of a shape not measured, made from a measured one', () => {
    // The measured T_1300 of the one-block log, decoded; each case changes
    // the one thing its refusal is about.
    const measured = (() => {
      const [rows] = blocksOf(
        fixture('BALDAT_00000000000013235115.json'),
      ).values();
      const cluster = decodedCluster(rows ?? []);
      assert.ok(cluster.ok);
      const table = cluster.value.objects.find(
        (object) => object.name.startsWith('T_') && object.rows.length > 0,
      );
      assert.ok(table !== undefined);
      return { table, version: cluster.value.version };
    })();
    const refusalOf = (table: ClusterObject) => {
      const read = messageTableMessages(table, measured.version);
      return read.ok ? 'read' : `${read.reason} ${read.object}`;
    };

    it('the measured table itself is read', () => {
      assert.equal(refusalOf(measured.table), 'read');
      assert.equal(measured.table.name, 'T_1300');
    });

    it('parameters holding rows: parameters-not-measured', () => {
      assert.equal(
        refusalOf({ ...measured.table, name: 'T_PAR1' }),
        'parameters-not-measured T_PAR1',
      );
      assert.equal(
        refusalOf({ ...measured.table, name: 'T_PAR2' }),
        'parameters-not-measured T_PAR2',
      );
    });

    it('a source or parameters segment holding rows: message-segment-not-measured', () => {
      assert.equal(
        refusalOf({ ...measured.table, name: 'T_1310' }),
        'message-segment-not-measured T_1310',
      );
      assert.equal(
        refusalOf({ ...measured.table, name: 'T_1301' }),
        'message-segment-not-measured T_1301',
      );
    });

    it('a name no message table has, or an object that is no table: message-table-not-measured', () => {
      assert.equal(
        refusalOf({ ...measured.table, name: 'T_9300' }),
        'message-table-not-measured T_9300',
      );
      assert.equal(
        refusalOf({ ...measured.table, name: 'T_MSGS' }),
        'message-table-not-measured T_MSGS',
      );
      assert.equal(
        refusalOf({ ...measured.table, kind: 'deep-table' }),
        'message-table-not-measured T_1300',
      );
    });

    it('fields other than the layout of its name: message-layout-not-measured', () => {
      assert.equal(
        refusalOf({
          ...measured.table,
          fields: measured.table.fields.slice(0, -1),
        }),
        'message-layout-not-measured T_1300',
      );
      // The layout of another context length under this name.
      assert.equal(
        refusalOf({ ...measured.table, name: 'T_1100' }),
        'message-layout-not-measured T_1100',
      );
    });

    it('an empty table of any of these is not read and refuses nothing', () => {
      for (const name of ['T_PAR1', 'T_1310', 'T_9300']) {
        assert.equal(refusalOf({ ...measured.table, name, rows: [] }), 'read');
      }
    });
  });

  it('every own refusal has its words', () => {
    for (const reason of [
      'message-table-not-measured',
      'message-segment-not-measured',
      'message-layout-not-measured',
      'parameters-not-measured',
      'message-number-repeated',
      'no-rows',
    ] as const) {
      assert.ok(LOG_REFUSAL_WORDS[reason].length > 0, reason);
    }
  });
});

describe('a short text is filled as MESSAGE … WITH fills it', () => {
  const v = ['1', '/WF/JOBS  ', 'WIM_ACTION', ''] as const;
  it('& in turn, &n by number, && one &, trailing blanks dropped', () => {
    assert.equal(messageText('& of & (&)', v), '1 of /WF/JOBS (WIM_ACTION)');
    assert.equal(messageText('&3 before &1', v), 'WIM_ACTION before 1');
    assert.equal(messageText('A && B', v), 'A & B');
    assert.equal(messageText('no placeholder', v), 'no placeholder');
    // The text's own trailing blanks are dropped too.
    assert.equal(messageText('& & & & &', v), '1 /WF/JOBS WIM_ACTION');
  });

  /** The short texts of the fixtures' messages, as T100 holds them in E (on premise, 2026-12-24). */
  const T100_E: Readonly<Record<string, string>> = {
    'BL 001': '& & & &',
    'SD 140': 'Object &1&2 of class &3 does not exist in language &4.',
    'SWF_RUN_SERVICES 038':
      "'&1' entries processed (Application log '&2' with sub object '&3')",
    'SWF_RUN_SERVICES 054':
      "Start footprint calculation for final workflows ( '&1' workflows )",
    'SWF_RUN_SERVICES 055': 'Footprint calculation completed',
  };

  for (const name of [
    'BALDAT_00000000000013235115.json',
    'BALDAT_00000000000007697093.json',
  ]) {
    it(`${name}: every text as the BAPI's MESSAGE in E`, () => {
      const f = fixture(name);
      const read = applicationLogMessages(blocksOf(f));
      assert.ok(read.ok);
      assert.ok(f.texts_E !== undefined);
      const filled = Object.fromEntries(
        read.value.map((m) => [
          m.number,
          messageText(
            T100_E[`${m.messageClass} ${m.messageNumber}`] ?? '',
            m.variables,
          ),
        ]),
      );
      assert.deepEqual(filled, f.texts_E);
    });
  }
});
