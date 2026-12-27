/**
 * The deny grammar (spec §2.1): each form read into its entry, and every
 * malformed form refused with a `ParameterRefusal` naming the row's form.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type DeniedEntry,
  parseAllowedEntry,
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../lib/access/deniedActions';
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
      'HandlerRead.DDLS/DF',
      'HandlerActivate.ENHO/XHH',
    ]) {
      const entry = parseDeniedEntry(text, ROW);
      assert.equal(entry.value, text.slice(text.indexOf('.') + 1));
    }
  });

  it('reads a value prefix', () => {
    const entry = parseDeniedEntry('HandlerDebug.get_*', ROW);
    assert.equal(entry.tool, 'HandlerDebug');
    assert.equal(entry.value, 'get_');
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
      const entry = parseDeniedEntry('HandlerRead.CLASS.source', ROW);
      assert.equal(entry.value, 'CLASS');
      assert.equal(entry.second, 'source');
      assert.equal(entry.secondIsPrefix, false);
    });

    it('reads a * on the last segment as a prefix, alone as every value', () => {
      const every = parseDeniedEntry('HandlerLock.unlock.*', ROW);
      assert.equal(every.second, '');
      assert.equal(every.secondIsPrefix, true);
      const some = parseDeniedEntry('HandlerRead.CLASS.so*', ROW);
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
      const pair = parseDeniedEntry('HandlerRead.CLAS/OC.source', ROW);
      assert.equal(pair.value, 'CLAS/OC');
      assert.equal(pair.second, 'source');
    });

    it('a one-value entry carries no second key', () => {
      for (const text of [
        'HandlerRead.CLASS',
        'HandlerRead.CL*',
        'HandlerRead',
      ]) {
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
      ['HandlerDebug.get_*', 'HandlerDebug', false, 'get_', true],
      ['HandlerActivate.CLAS/OC', 'HandlerActivate', false, 'CLAS/OC', false],
      ['HandlerRead.DDLS/DF', 'HandlerRead', false, 'DDLS/DF', false],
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
    'HandlerRead.CL ASS',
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
    'HandlerRead.',
    'HandlerRead.CL*SS',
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
      'HandlerRead.CLASS',
      'HandlerActivate.CLAS/OC',
      'HandlerDebug.get_*',
    ]) {
      assert.deepEqual(
        parseScriptOnlyEntry(text, FORM),
        parseDeniedEntry(text, FORM),
      );
    }
  });

  it('refuses an exact script-run tool', () => {
    for (const text of ['RunScript', 'HandlerScript', 'RunScript.x']) {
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

describe('parseAllowedEntry with two values', () => {
  it('reads a pair and keeps the second value', () => {
    const entry = parseAllowedEntry('HandlerRead.CLASS.source', ROW);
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
    for (const text of [
      'HandlerRead.CLASS.so*',
      'HandlerRead.CL*',
      'Handler*',
    ]) {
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
