/**
 * A function group's main program (`SAPL<group>`) asked for as a program: ADT
 * says it does not exist, so the failure names the group to read instead.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { functionPoolHint } from '../../lib/readings/refusals/functionPool';

const at = (name: string, rest = '/source/main?version=active') =>
  functionPoolHint(`/sap/bc/adt/programs/programs/${name}${rest}`);

describe('functionPoolHint', () => {
  it('names the function group of its main program, whatever was read of it', () => {
    for (const rest of [
      '/source/main',
      '/objectstructure?version=active',
      '',
    ]) {
      assert.match(at('saplzgrp', rest) ?? '', /read function group ZGRP$/);
    }
  });

  it('keeps the namespace of a group', () => {
    assert.match(at('%2fns%2fsaplgrp') ?? '', /read function group \/NS\/GRP$/);
  });

  it('says nothing of another program, another address or none', () => {
    assert.equal(at('zreport'), undefined);
    assert.equal(at('sapl'), undefined);
    assert.equal(at('%zz'), undefined);
    assert.equal(
      functionPoolHint('/sap/bc/adt/programs/includes/saplzgrp'),
      undefined,
    );
    assert.equal(functionPoolHint(undefined), undefined);
  });
});
