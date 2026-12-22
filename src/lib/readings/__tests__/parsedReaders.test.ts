import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { at, field, isElement, leafText, listOf } from '../parsed';
import { feedEntries, feedGatewayErrorDetail } from '../results/feeds';
import { assertEqual, assertThrows } from './helpers/assertions';

/**
 * The readers every reading of a parsed document goes through. A parsed
 * document is `unknown`; each reader answers nothing for a value that is not
 * what it reads, so a document of another shape reads as one without the
 * field, never as a throw.
 */
describe('the parsed-document readers', () => {
  it('isElement: objects and arrays are elements, null and leaves are not', () => {
    assert.equal(isElement({}), true);
    assert.equal(isElement([]), true);
    assert.equal(isElement(null), false);
    assert.equal(isElement(undefined), false);
    assert.equal(isElement('text'), false);
    assert.equal(isElement(1), false);
  });

  it('field: a field of an element, undefined for anything else', () => {
    assert.equal(field({ a: 'x' }, 'a'), 'x');
    assert.equal(field({ a: 'x' }, 'b'), undefined);
    assert.equal(field('text', 'length'), undefined);
    assert.equal(field(null, 'a'), undefined);
    assert.equal(field(undefined, 'a'), undefined);
  });

  it('at: a field several levels down, undefined where a level is missing', () => {
    assert.equal(at({ a: { b: { c: 'x' } } }, 'a', 'b', 'c'), 'x');
    assert.equal(at({ a: 'leaf' }, 'a', 'b'), undefined);
    assertEqual(at({ a: { b: 1 } }), { a: { b: 1 } });
  });

  it('listOf: nothing is none, an array is itself, anything else is one', () => {
    assertEqual(listOf(undefined), []);
    assertEqual(listOf(null), []);
    const list = [1, 2];
    assert.equal(listOf(list), list);
    assertEqual(listOf({ a: 1 }), [{ a: 1 }]);
    assertEqual(listOf(''), ['']);
  });

  it('leafText: text as it is, a coerced number or boolean as its text, else undefined', () => {
    assert.equal(leafText('x'), 'x');
    assert.equal(leafText(12), '12');
    assert.equal(leafText(false), 'false');
    assert.equal(leafText({ '#text': 'x' }), undefined);
    assert.equal(leafText(undefined), undefined);
  });
});

describe('the feed readings answer their declared types', () => {
  const answer = (data: string): IAdtWireResponse => ({
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
  });

  it('an entry id the parser reads as a number is read back as its text', () => {
    const [entry] = feedEntries(
      answer(
        '<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>123</id><title>T</title></entry></feed>',
      ),
    );
    assert.equal(entry?.id, '123');
  });

  // Since 0.28.0 an error's document is read as the HTML SAP answers; the
  // call stack's numbers are pinned on the recorded one in
  // gatewayErrorReadings.test.ts. An XML `errorEntry` is no such document.
  it('an XML errorEntry is not an error document: it is refused', () => {
    assertThrows(
      () =>
        feedGatewayErrorDetail(
          answer(
            '<errorEntry type="X"><callStack><entry number="3" line="42" event="E"/></callStack></errorEntry>',
          ),
        ),
      'feedGatewayErrorDetail: the answer names no gateway error',
    );
  });
});
