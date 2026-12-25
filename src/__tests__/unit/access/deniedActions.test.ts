/**
 * The deny grammar (spec §2.1): each form read into its entry, and every
 * malformed form refused with a `ParameterRefusal` naming the row's form.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseAllowedEntry,
  parseDeniedEntry,
  parseScriptOnlyEntry,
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

  for (const text of [
    '',
    '.CLASS',
    'Handler-Get',
    'HandlerGet.CL ASS',
    'Del*ete',
    '*.CLASS',
    'Delete*.CLASS',
    'A.B.C',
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

  it('stops a start, and a profile of its own', () => {
    for (const [old, now] of [...MOVED, ...REMOVED]) {
      const stopped = (read: () => void) =>
        assert.throws(read, (error: Error) => error.message.includes(now));
      stopped(() => readAccessRestrictions([`--deny-actions=${old}`], {}));
      stopped(() => readAccessRestrictions([`--allow-actions=${old}`], {}));
      stopped(() =>
        readAccessRestrictions([], { MCP_SCRIPT_ONLY_ACTIONS: old }),
      );
      stopped(() =>
        toolProfileOf('mine', { allow: [old] }, 'profiles.mine.allow-actions'),
      );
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
