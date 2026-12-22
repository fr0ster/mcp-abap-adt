import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { readActivationRefusal, stillInactiveAmong } from '../refusals/read';
import { utilInactiveObjects } from '../results/utils';
import { stepTagged } from './corpus';
import {
  assertContains,
  assertEqual,
  assertNotContains,
  assertThrows,
} from './helpers/assertions';

/**
 * Both readings of the inactive list — `utilInactiveObjects` and the
 * activation verdict (`stillInactiveAmong`) — read through one reader
 * (`inactiveList.ts`), and neither answers a list it cannot read as empty.
 * Pinned on the recorded S/4HANA 2025 list and three changes to it (written
 * from it, the review's cases): its entry tags renamed, its prefix rebound,
 * a character reference in a URI.
 */
const recorded = stepTagged(
  'activation-group-alone-s4-2025',
  'inactiveobjects',
);
const body = String(recorded.data);
const GROUP = '/sap/bc/adt/functions/groups/zact751p9325';
const REFUSAL = 'utilInactiveObjects: the answer is no inactive-objects list';

const withBody = (data: string): IAdtWireResponse => ({ ...recorded, data });
const names = (data: string) =>
  utilInactiveObjects(withBody(data)).objects.map((o) => o.name);
const stillNamed = (data: string) =>
  stillInactiveAmong([GROUP], withBody(data))?.map((o) => o.name) ?? null;

describe('the inactive list, read once for both readings', () => {
  it('reads the recorded list alike in both', () => {
    assertEqual(names(body), ['ZACT751P9325', 'SAPLZACT751P9325']);
    assertEqual(stillNamed(body), ['ZACT751P9325', 'SAPLZACT751P9325']);
  });

  it('refuses the list with its entry tags renamed, in both', () => {
    const renamed = body
      .split('<ioc:entry>')
      .join('<ioc:item>')
      .split('</ioc:entry>')
      .join('</ioc:item>');
    assertThrows(() => names(renamed), REFUSAL);
    assert.equal(stillNamed(renamed), null);
  });

  it('reads the list with its prefix rebound to the same namespace, in both', () => {
    const rebound = body
      .split('ioc:')
      .join('i:')
      .split('xmlns:ioc=')
      .join('xmlns:i=');
    assertEqual(names(rebound), ['ZACT751P9325', 'SAPLZACT751P9325']);
    assertEqual(stillNamed(rebound), ['ZACT751P9325', 'SAPLZACT751P9325']);
  });

  it('refuses the same names in another namespace, in both', () => {
    const foreign = body
      .split('http://www.sap.com/abapxml/inactiveCtsObjects')
      .join('urn:another');
    assertThrows(() => names(foreign), REFUSAL);
    assert.equal(stillNamed(foreign), null);
  });

  it('decodes a character reference in a URI alike in both', () => {
    const referenced = body
      .split(`adtcore:uri="${GROUP}"`)
      .join('adtcore:uri="/sap/bc/adt/functions/groups/zact75&#x31;p9325"');
    assert.equal(
      utilInactiveObjects(withBody(referenced)).objects.find(
        (o) => o.name === 'ZACT751P9325',
      )?.uri,
      GROUP,
    );
    assertEqual(stillNamed(referenced), ['ZACT751P9325', 'SAPLZACT751P9325']);
  });

  it('refuses the list with a reference stripped of its name, in both', () => {
    const stripped = body.split('adtcore:name="SAPLZACT751P9325" ').join('');
    assert.notEqual(stripped, body);
    assertThrows(() => names(stripped), REFUSAL);
    assert.equal(stillNamed(stripped), null);
  });

  /** The recorded list with every reference's `adtcore:uri` and `adtcore:parentUri` removed, names kept. */
  const withoutAddresses = (): string => {
    let out = '';
    let from = 0;
    for (;;) {
      const at = [' adtcore:uri="', ' adtcore:parentUri="']
        .map((attribute) => body.indexOf(attribute, from))
        .filter((index) => index >= 0)
        .sort((a, b) => a - b)[0];
      if (at === undefined) break;
      const close = body.indexOf('"', body.indexOf('="', at) + 2);
      out += body.slice(from, at);
      from = close + 1;
    }
    return out + body.slice(from);
  };

  it('refuses the list with its references stripped of their addresses, in both (the review’s replay)', () => {
    const stripped = withoutAddresses();
    assertContains(stripped, 'adtcore:name="ZACT751P9325"');
    assertNotContains(stripped, 'adtcore:uri=');
    assertThrows(() => names(stripped), REFUSAL);
    assert.equal(stillNamed(stripped), null);
    const verdict = readActivationRefusal(
      '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties activationExecuted="false"/></chkl:messages>',
      { named: [GROUP], inactiveObjects: withBody(stripped) },
    );
    assert.notEqual(verdict, null);
  });

  it('refuses a namespaced list holding only text, in both', () => {
    const textOnly =
      '<?xml version="1.0" encoding="utf-8"?><ioc:inactiveObjects xmlns:ioc="http://www.sap.com/abapxml/inactiveCtsObjects">nothing here</ioc:inactiveObjects>';
    assertThrows(() => names(textOnly), REFUSAL);
    assert.equal(stillNamed(textOnly), null);
  });

  it('the activation verdict does not read an unreadable list as nothing inactive', () => {
    const stripped = body.split('adtcore:name="SAPLZACT751P9325" ').join('');
    const verdict = readActivationRefusal(
      '<?xml version="1.0" encoding="utf-8"?><chkl:messages xmlns:chkl="http://www.sap.com/abapxml/checklist"><chkl:properties activationExecuted="false"/></chkl:messages>',
      { named: [GROUP], inactiveObjects: withBody(stripped) },
    );
    assert.notEqual(verdict, null);
  });

  it('a renamed list in an activation answer is not activated, with nothing named', () => {
    const renamed = body.split('ioc:entry').join('ioc:item');
    const refusal = readActivationRefusal(renamed);
    assert.notEqual(refusal, null);
  });
});
