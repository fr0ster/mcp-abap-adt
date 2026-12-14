/**
 * A function module named without its group: the tools read it at the
 * group SAP's repository search names — one quick search for the exact
 * name with the function module search name (`FUNC`), the group taken from
 * the hit's URI — and send nothing else when the search names none.
 *
 * Runs on the recording stand: each case's requests and answer are the
 * served entry's, the schema parse included.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  groupOfModuleUri,
  splitModuleName,
} from '../../../lib/strategies/functionModuleGroup';
import { recordCase } from '../../helpers/pinCases';

/** The quick search's answer: one hit, the module in `group`. */
function hit(module: string, group: string): string {
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">' +
    `<adtcore:objectReference adtcore:uri="/sap/bc/adt/functions/groups/${group.toLowerCase()}/fmodules/${module.toLowerCase()}" adtcore:type="FUGR/FF" adtcore:name="${module}" adtcore:packageName="ZPIN" adtcore:description="pin"/>` +
    '</adtcore:objectReferences>'
  );
}

/** The quick search's answer naming nothing. */
const NO_HIT =
  '<?xml version="1.0" encoding="utf-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core"/>';

/** The module's metadata document, in `group`. */
function metadata(module: string, group: string): string {
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    `<fmodule:abapFunctionModule abapsource:sourceUri="source/main" adtcore:name="${module}" adtcore:type="FUGR/FF" adtcore:version="active" ` +
    'xmlns:fmodule="http://www.sap.com/adt/functions/fmodules" xmlns:abapsource="http://www.sap.com/adt/abapsource" xmlns:adtcore="http://www.sap.com/adt/core">' +
    `<adtcore:containerRef adtcore:uri="/sap/bc/adt/functions/groups/${group.toLowerCase()}" adtcore:type="FUGR/F" adtcore:name="${group}" adtcore:packageName="ZPIN"/>` +
    '</fmodule:abapFunctionModule>'
  );
}

/** The first request: the quick search for `module` as a function module. */
function assertSearched(url: string | undefined, module: string): void {
  assert.ok(url !== undefined);
  assert.ok(
    url.startsWith('/sap/bc/adt/repository/informationsystem/search?'),
    url,
  );
  const query = new URLSearchParams(url.slice(url.indexOf('?') + 1));
  assert.equal(query.get('operation'), 'quickSearch');
  assert.equal(query.get('query'), module);
  assert.equal(query.get('objectType'), 'FUNC');
}

describe('a function module named without its group', () => {
  it('GetFunctionModule reads it at the group the search names', async () => {
    const recorded = await recordCase({
      tool: 'GetFunctionModule',
      variant: 'onprem',
      stand: 'recording',
      args: { function_module_name: 'z_pin_fm', part: 'metadata' },
      answers: [
        { status: 200, data: hit('Z_PIN_FM', 'ZPIN_FG') },
        { status: 200, data: metadata('Z_PIN_FM', 'ZPIN_FG') },
      ],
      expected: 'none',
    });
    assert.equal(
      recorded.answer?.isError,
      false,
      recorded.answer?.content[0]?.text,
    );
    assertSearched(recorded.requests[0]?.url, 'Z_PIN_FM');
    assert.ok(
      recorded.requests[1]?.url.startsWith(
        '/sap/bc/adt/functions/groups/zpin_fg/fmodules/z_pin_fm',
      ),
      recorded.requests[1]?.url,
    );
    assert.equal(recorded.requests.length, 2);
    const payload = JSON.parse(recorded.answer?.content[0]?.text ?? '{}');
    assert.equal(payload.function_group_name, 'ZPIN_FG');
  });

  it('a module the search does not name is refused after the search alone', async () => {
    const recorded = await recordCase({
      tool: 'GetFunctionModule',
      variant: 'onprem',
      stand: 'recording',
      args: { function_module_name: 'Z_NO_SUCH_FM' },
      answers: [{ status: 200, data: NO_HIT }],
      expected: 'none',
    });
    assert.equal(recorded.answer?.isError, true);
    assert.equal(recorded.requests.length, 1);
    assertSearched(recorded.requests[0]?.url, 'Z_NO_SUCH_FM');
    const text = recorded.answer?.content[0]?.text ?? '';
    assert.ok(text.includes('FUNCTION_MODULE_NOT_FOUND'), text);
    assert.ok(text.includes('Z_NO_SUCH_FM'), text);
  });

  it('a group given is used as before: no search is sent', async () => {
    const recorded = await recordCase({
      tool: 'GetFunctionModule',
      variant: 'onprem',
      stand: 'recording',
      args: {
        function_module_name: 'Z_PIN_FM',
        function_group_name: 'ZPIN_FG',
        part: 'metadata',
      },
      answers: [{ status: 200, data: metadata('Z_PIN_FM', 'ZPIN_FG') }],
      expected: 'none',
    });
    assert.equal(recorded.answer?.isError, false);
    assert.equal(recorded.requests.length, 1);
    assert.ok(
      recorded.requests[0]?.url.startsWith(
        '/sap/bc/adt/functions/groups/zpin_fg/fmodules/z_pin_fm',
      ),
    );
  });

  it('GetWhereUsed lists the users of a module named alone, at its searched group', async () => {
    const recorded = await recordCase({
      tool: 'GetWhereUsed',
      variant: 'onprem',
      stand: 'recording',
      args: { object_name: 'Z_PIN_FM', object_type: 'function_module' },
      answers: [{ status: 200, data: hit('Z_PIN_FM', 'ZPIN_FG') }],
      expected: 'none',
    });
    assertSearched(recorded.requests[0]?.url, 'Z_PIN_FM');
    // One where-used request, the module addressed under the searched
    // group; the group SAP named is not read again.
    assert.deepEqual(
      recorded.requests.slice(1).map((request) => request.url),
      [
        '/sap/bc/adt/repository/informationsystem/usageReferences?uri=%2Fsap%2Fbc%2Fadt%2Ffunctions%2Fgroups%2Fzpin_fg%2Ffmodules%2Fz_pin_fm',
      ],
    );
  });
});

describe('the group of a module hit and the parts of a module name', () => {
  it('reads the group from a function module URI, decoded and upper-cased', () => {
    assert.equal(
      groupOfModuleUri('/sap/bc/adt/functions/groups/zpin_fg/fmodules/z_fm'),
      'ZPIN_FG',
    );
    assert.equal(
      groupOfModuleUri(
        '/sap/bc/adt/functions/groups/%2fns%2fgrp/fmodules/%2fns%2ffm',
      ),
      '/NS/GRP',
    );
    assert.equal(
      groupOfModuleUri('/sap/bc/adt/programs/programs/z'),
      undefined,
    );
    assert.equal(
      groupOfModuleUri('/sap/bc/adt/functions/groups/zpin_fg/includes/l'),
      undefined,
    );
  });

  it('splits GROUP|MODULE, takes the module alone, refuses an empty part', () => {
    assert.deepEqual(splitModuleName('G|M'), { group: 'G', module: 'M' });
    assert.deepEqual(splitModuleName('M'), { group: undefined, module: 'M' });
    assert.equal(splitModuleName('|M'), undefined);
    assert.equal(splitModuleName('G|'), undefined);
    assert.equal(splitModuleName('A|B|C'), undefined);
  });
});
