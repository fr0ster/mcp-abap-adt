/**
 * The deny grammar (spec §2.1): each form read into its entry, and every
 * malformed form refused with a `ParameterRefusal` naming the row's form.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type DeniedEntry,
  LEFT,
  type LeftName,
  parseAllowedEntry,
  parseDeniedEntry,
  parseDeniedEntryIn,
  parseScriptOnlyEntry,
  refusedUnderFamily,
} from '../../../lib/access/deniedActions';
import { toolProfileOf } from '../../../lib/access/toolProfile';
import { readAccessRestrictions } from '../../../lib/config/accessRestrictions';
import { ParameterRefusal } from '../../../lib/config/authParameters';

const ROW = 'deny-actions';

describe('parseDeniedEntry', () => {
  it('reads a tool', () => {
    assert.deepEqual(parseDeniedEntry('DeleteClass', ROW), {
      text: 'DeleteClass',
      tool: 'DeleteClass',
      toolIsPrefix: false,
      value: undefined,
      valueIsPrefix: false,
    });
  });

  it('reads a tool value', () => {
    const entry = parseDeniedEntry('HandlerDelete.CLASS', ROW);
    assert.equal(entry.tool, 'HandlerDelete');
    assert.equal(entry.value, 'CLASS');
    assert.equal(entry.valueIsPrefix, false);
  });

  it('reads an ADT type code as a value, its "/" included', () => {
    for (const text of [
      'HandlerActivate.CLAS/OC',
      'HandlerGet.DDLS/DF',
      'HandlerActivate.ENHO/XHH',
    ]) {
      const entry = parseDeniedEntry(text, ROW);
      assert.equal(entry.value, text.slice(text.indexOf('.') + 1));
    }
  });

  it('reads a value prefix', () => {
    const entry = parseDeniedEntry('HandlerDebugSession.get*', ROW);
    assert.equal(entry.tool, 'HandlerDebugSession');
    assert.equal(entry.value, 'get');
    assert.equal(entry.valueIsPrefix, true);
  });

  it('reads a catch-all deny rule', () => {
    const entry = parseDeniedEntry('*', ROW);
    assert.equal(entry.tool, '');
    assert.equal(entry.toolIsPrefix, true);
  });

  it('reads a tool prefix', () => {
    const entry = parseDeniedEntry('Delete*', ROW);
    assert.equal(entry.tool, 'Delete');
    assert.equal(entry.toolIsPrefix, true);
    assert.equal(entry.value, undefined);
  });

  describe('two values', () => {
    it('reads Tool.action.TYPE as a pair, nothing else on the entry', () => {
      assert.deepEqual(parseDeniedEntry('HandlerLock.unlock.CLASS', ROW), {
        text: 'HandlerLock.unlock.CLASS',
        tool: 'HandlerLock',
        toolIsPrefix: false,
        value: 'unlock',
        valueIsPrefix: false,
        second: 'CLASS',
        secondIsPrefix: false,
      });
    });

    it('reads Tool.TYPE.part as a pair', () => {
      const entry = parseDeniedEntry('HandlerGet.CLASS.source', ROW);
      assert.equal(entry.value, 'CLASS');
      assert.equal(entry.second, 'source');
      assert.equal(entry.secondIsPrefix, false);
    });

    it('reads a * on the last segment as a prefix, alone as every value', () => {
      const every = parseDeniedEntry('HandlerLock.unlock.*', ROW);
      assert.equal(every.second, '');
      assert.equal(every.secondIsPrefix, true);
      const some = parseDeniedEntry('HandlerGet.CLASS.so*', ROW);
      assert.equal(some.second, 'so');
      assert.equal(some.secondIsPrefix, true);
      assert.equal(some.valueIsPrefix, false);
    });

    it('keeps an ADT code holding "/" as one value, in either place', () => {
      assert.deepEqual(parseDeniedEntry('HandlerActivate.CLAS/OC', ROW), {
        text: 'HandlerActivate.CLAS/OC',
        tool: 'HandlerActivate',
        toolIsPrefix: false,
        value: 'CLAS/OC',
        valueIsPrefix: false,
      });
      const pair = parseDeniedEntry('HandlerGet.CLAS/OC.source', ROW);
      assert.equal(pair.value, 'CLAS/OC');
      assert.equal(pair.second, 'source');
    });

    it('a one-value entry carries no second key', () => {
      for (const text of ['HandlerGet.CLASS', 'HandlerGet.CL*', 'HandlerGet']) {
        const entry = parseDeniedEntry(text, ROW);
        assert.equal('second' in entry, false);
        assert.equal('secondIsPrefix' in entry, false);
      }
    });
  });

  describe('every core entry of today parses as before', () => {
    for (const [text, tool, toolIsPrefix, value, valueIsPrefix] of [
      ['*', '', true, undefined, false],
      ['DeleteClass', 'DeleteClass', false, undefined, false],
      ['Delete*', 'Delete', true, undefined, false],
      ['HandlerDelete.CLASS', 'HandlerDelete', false, 'CLASS', false],
      ['HandlerDebugSession.get*', 'HandlerDebugSession', false, 'get', true],
      ['HandlerActivate.CLAS/OC', 'HandlerActivate', false, 'CLAS/OC', false],
      ['HandlerGet.DDLS/DF', 'HandlerGet', false, 'DDLS/DF', false],
      ['HandlerLock.unlock', 'HandlerLock', false, 'unlock', false],
    ] as const) {
      it(text, () => {
        assert.deepEqual(parseDeniedEntry(text, ROW), {
          text,
          tool,
          toolIsPrefix,
          value,
          valueIsPrefix,
        });
      });
    }
  });

  for (const text of [
    '',
    '.CLASS',
    'Handler-Get',
    'HandlerGet.CL ASS',
    'Del*ete',
    '*.CLASS',
    'Delete*.CLASS',
    'A.B.C.D',
    'A.B.C.',
    'A.B..C',
    'A.B.',
    'A.B*.C',
    'A.*.C',
    'A*.B.C',
    'A.B.C*D',
    'A.B.C D',
    'HandlerUnlock.CLASS.x',
    'HandlerGet.',
    'HandlerGet.CL*SS',
  ]) {
    it(`refuses "${text}", naming the form`, () => {
      assert.throws(
        () => parseDeniedEntry(text, ROW),
        (error: unknown) =>
          error instanceof ParameterRefusal &&
          error.words.startsWith(`Invalid ${ROW} entry "${text}": `),
      );
    });
  }
});

describe('parseScriptOnlyEntry', () => {
  const FORM = '--script-only-actions';

  it('takes the deny grammar', () => {
    for (const text of [
      '*',
      'GetClass',
      'Get*',
      'HandlerGet.CLASS',
      'HandlerActivate.CLAS/OC',
      'HandlerDebugSession.get*',
    ]) {
      assert.deepEqual(
        parseScriptOnlyEntry(text, FORM),
        parseDeniedEntry(text, FORM),
      );
    }
  });

  it('refuses an exact script-run tool', () => {
    for (const text of ['RunScript', 'HandlerScriptGet', 'RunScript.x']) {
      assert.throws(
        () => parseScriptOnlyEntry(text, FORM),
        (error: unknown) =>
          error instanceof ParameterRefusal &&
          error.words ===
            `Invalid ${FORM} entry "${text}": the script-run tools start scripts; hide them with --deny-actions`,
      );
    }
  });

  it('a name of no form refuses with a deny entry', () => {
    assert.throws(
      () => parseScriptOnlyEntry('RunScript', 'scriptOnlyActions'),
      (error: unknown) =>
        error instanceof ParameterRefusal &&
        error.words ===
          'Invalid scriptOnlyActions entry "RunScript": the script-run tools start scripts; hide them with a deny entry',
    );
  });

  it('accepts patterns over the script-run tools', () => {
    assert.equal(parseScriptOnlyEntry('Run*', FORM).tool, 'Run');
    assert.equal(parseScriptOnlyEntry('*', FORM).toolIsPrefix, true);
  });
});

/** The entry a row's old name reads as, built by hand: a row of family all refuses at the parse. */
function entryNamed(old: string): DeniedEntry {
  const [tool = '', value] = old.split('.');
  return {
    text: old,
    tool,
    toolIsPrefix: false,
    value,
    valueIsPrefix: false,
  };
}

describe('an entry that names what moved to another tool', () => {
  const MOVED = [
    ['HandlerTransportCreate', 'HandlerTransport.create_request'],
    ['HandlerTransportMoveObjects', 'HandlerTransport.move_objects'],
    ['HandlerTransportSortAndCompress', 'HandlerTransport.sort_and_compress'],
    ['HandlerCreate.TRANSPORT', 'HandlerTransport.create_request'],
    ['HandlerDumpList', 'HandlerFeed.list'],
    ['HandlerDumpView', 'HandlerFeed.view'],
  ] as const;
  const LISTS = [
    ['--deny-actions', parseDeniedEntry],
    ['--allow-actions', parseAllowedEntry],
    ['--script-only-actions', parseScriptOnlyEntry],
  ] as const;

  for (const [old, now] of MOVED) {
    for (const [form, parse] of LISTS) {
      it(`${form} ${old} is refused with ${now}`, () => {
        assert.throws(
          () => parse(old, form),
          (error: Error) => {
            assert.ok(
              error.message.startsWith(`Invalid ${form} entry "${old}": `),
              error.message,
            );
            assert.ok(error.message.endsWith(`write ${now}`), error.message);
            return true;
          },
        );
        // The entry it gives is one every list takes.
        assert.equal(parse(now, form).text, now);
      });
    }
  }

  // 26.6.0: removed with nothing in their place; an exact entry names what reads the facts now.
  const REMOVED = [
    ['GetIncludesList', 'GetObjectOutline'],
    ['HandlerRepository.include_tree', 'HandlerGetPartial'],
  ] as const;
  for (const [old, instead] of REMOVED) {
    for (const [form, parse] of LISTS) {
      it(`${form} ${old} is refused as removed, naming ${instead}`, () => {
        assert.throws(
          () => parse(old, form),
          (error: Error) => {
            assert.ok(
              error.message.startsWith(
                `Invalid ${form} entry "${old}": ${old} was removed in 26.6.0: ${instead} `,
              ),
              error.message,
            );
            return true;
          },
        );
      });
    }
  }

  it('stops a start, and a profile of its own, for every shipped row', () => {
    for (const row of LEFT) {
      const old = row.old;
      const now = row.now.join(row.kind === 'removed' ? '; ' : ', ');
      const stopped = (read: () => void) =>
        assert.throws(read, (error: Error) => error.message.includes(now));
      if (row.family === 'all') {
        stopped(() => readAccessRestrictions([`--deny-actions=${old}`], {}));
        stopped(() => readAccessRestrictions([`--allow-actions=${old}`], {}));
        stopped(() =>
          readAccessRestrictions([], { MCP_SCRIPT_ONLY_ACTIONS: old }),
        );
        stopped(() =>
          toolProfileOf(
            'mine',
            { allow: [old] },
            'profiles.mine.allow-actions',
          ),
        );
        for (const family of ['core', 'compact'] as const) {
          assert.equal(
            refusedUnderFamily(
              [{ form: ROW, entries: [entryNamed(old)] }],
              family,
            ),
            undefined,
          );
        }
      } else {
        const entry = parseDeniedEntry(old, ROW);
        const lists = [{ form: ROW, entries: [entry] }];
        assert.equal(refusedUnderFamily(lists, 'core'), undefined);
        const refusal = refusedUnderFamily(lists, 'compact');
        assert.ok(refusal?.words.includes(now), refusal?.words);
      }
    }
  });

  it('a prefix that still covers the new tool keeps matching', () => {
    for (const text of [
      'HandlerTransport*',
      'Handler*',
      '*',
      'HandlerCreate.T*',
    ]) {
      assert.equal(parseDeniedEntry(text, ROW).text, text);
    }
  });

  it('a prefix that covered the old names alone is refused too', () => {
    for (const [text, now] of [
      ['HandlerTransportC*', 'HandlerTransport.create_request'],
      ['HandlerTransportMove*', 'HandlerTransport.move_objects'],
      ['HandlerDumpV*', 'HandlerFeed.view'],
    ] as const) {
      assert.throws(
        () => parseDeniedEntry(text, ROW),
        (error: Error) => error.message.endsWith(`write ${now}`),
      );
    }
  });
});

describe('parseAllowedEntry with two values', () => {
  it('reads a pair and keeps the second value', () => {
    const entry = parseAllowedEntry('HandlerGet.CLASS.source', ROW);
    assert.equal(entry.value, 'CLASS');
    assert.equal(entry.second, 'source');
    assert.equal(entry.toolIsPrefix, false);
    assert.equal(entry.valueIsPrefix, false);
  });

  it('takes Tool.action.* as every second value', () => {
    const entry = parseAllowedEntry('HandlerLock.lock.*', ROW);
    assert.equal(entry.second, '');
    assert.equal(entry.secondIsPrefix, true);
  });

  it('refuses a partial prefix on the second value, and any other prefix', () => {
    for (const text of ['HandlerGet.CLASS.so*', 'HandlerGet.CL*', 'Handler*']) {
      assert.throws(
        () => parseAllowedEntry(text, ROW),
        (error: unknown) =>
          error instanceof ParameterRefusal &&
          error.words.startsWith(`Invalid ${ROW} entry "${text}": `),
      );
    }
  });

  it('keeps HandlerActivate.CLAS/OC a one-value grant', () => {
    const entry = parseAllowedEntry('HandlerActivate.CLAS/OC', ROW);
    assert.equal(entry.value, 'CLAS/OC');
    assert.equal('second' in entry, false);
  });
});

describe('a pair on a name that left is refused like the one-value form', () => {
  it('a removed value with a second value is refused as removed', () => {
    assert.throws(
      () => parseDeniedEntry('HandlerRepository.include_tree.PROG', ROW),
      (error: unknown) =>
        error instanceof ParameterRefusal &&
        error.words.includes('HandlerRepository.include_tree was removed') &&
        error.words.includes('HandlerGetPartial'),
    );
  });

  it('a moved value with a second value is refused as moved', () => {
    assert.throws(
      () => parseDeniedEntry('HandlerCreate.TRANSPORT.x', ROW),
      (error: unknown) =>
        error instanceof ParameterRefusal &&
        error.words.includes('write HandlerTransport.create_request'),
    );
  });
});

// No shipped row is compact-scoped or many-way yet, so these tests build the
// table they run over, through the module's own row type.
describe('a name that left, scoped to the family and to several actions', () => {
  const TABLE: readonly LeftName[] = [
    {
      old: 'HandlerOldRead',
      now: ['HandlerNew.read', 'HandlerNew.list'],
      family: 'all',
      kind: 'moved',
    },
    {
      old: 'ReadThing',
      now: ['HandlerThing.read'],
      family: 'compact',
      kind: 'moved',
    },
    {
      old: 'GoneThing',
      now: ['HandlerThing.list tells it'],
      family: 'compact',
      kind: 'removed',
    },
  ];

  const listed = (entries: readonly DeniedEntry[]) => [
    { form: 'allow-actions', entries },
  ];

  it('the refusal names the list the entry stands in', () => {
    const refusal = refusedUnderFamily(
      listed([parseDeniedEntryIn('ReadThing', ROW, TABLE)]),
      'compact',
      TABLE,
    );
    assert.ok(
      refusal?.words.startsWith('Invalid allow-actions entry "ReadThing": '),
      refusal?.words,
    );
  });

  it('a row of family all is refused at the parse and is no business of the start check', () => {
    const all: readonly LeftName[] = [
      { old: 'OldAll', now: ['HandlerX.go'], family: 'all', kind: 'moved' },
    ];
    for (const family of ['core', 'compact'] as const) {
      assert.throws(() => parseDeniedEntryIn('OldAll', ROW, all));
      assert.equal(
        refusedUnderFamily(listed([entryNamed('OldAll')]), family, all),
        undefined,
      );
    }
  });

  it('one name refuses with every replacement', () => {
    assert.throws(
      () => parseDeniedEntryIn('HandlerOldRead', ROW, TABLE),
      (error: unknown) =>
        error instanceof ParameterRefusal &&
        error.words.includes('write one of HandlerNew.read, HandlerNew.list'),
    );
  });

  it('a compact-scoped row is no refusal of the parse', () => {
    assert.equal(parseDeniedEntryIn('ReadThing', ROW, TABLE).text, 'ReadThing');
    assert.equal(parseDeniedEntryIn('GoneThing', ROW, TABLE).text, 'GoneThing');
  });

  it('a compact-scoped row refuses under compact, naming the replacement', () => {
    const entries = [parseDeniedEntryIn('ReadThing', ROW, TABLE)];
    const refusal = refusedUnderFamily(listed(entries), 'compact', TABLE);
    assert.ok(refusal instanceof ParameterRefusal);
    assert.ok(refusal.words.includes('write HandlerThing.read'), refusal.words);
    const gone = refusedUnderFamily(
      listed([parseDeniedEntryIn('GoneThing', ROW, TABLE)]),
      'compact',
      TABLE,
    );
    assert.ok(gone?.words.includes('GoneThing was removed in 26.6.0'));
  });

  it('the same name is a valid core tool under core', () => {
    const entries = [
      parseDeniedEntryIn('ReadThing', ROW, TABLE),
      parseDeniedEntryIn('GoneThing', ROW, TABLE),
    ];
    assert.equal(refusedUnderFamily(listed(entries), 'core', TABLE), undefined);
  });
});
