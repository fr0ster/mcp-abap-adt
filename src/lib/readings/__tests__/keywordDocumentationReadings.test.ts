/**
 * `docuPage` against the keyword documentation pages recorded on ABAP cloud
 * and on premise (2026-11-28, fr0ster/mcp-abap-adt#404). Each page's sidecar
 * holds its links as an independent count made them (Python's `html.parser`,
 * in the capture), and the reading must answer them element by element:
 * kind, href, object, version, language, label, order and repetitions.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  collapsed,
  type DocuLink,
  docuLink,
  docuPage,
  readDocuPage,
} from '../results/keywordDocumentation';
import { answerFor } from './corpus';
import {
  assertCompare,
  assertEqual,
  assertNotContains,
} from './helpers/assertions';
import { each } from './helpers/eachTitle';
import { CORPUS } from './paths';

const ANSWERS = join(CORPUS, 'answers');

/** The links a page's sidecar recorded. */
function recordedLinks(step: string): DocuLink[] {
  const sidecar = JSON.parse(
    readFileSync(join(ANSWERS, `${step}.json`), 'utf-8'),
  ) as { links: DocuLink[] };
  return sidecar.links;
}

const PAGES = [
  ['read-keyword-documentation-query-abap-cloud', '01-query'],
  ['read-keyword-documentation-no-hit-abap-cloud', '01-query'],
  ['read-keyword-documentation-topic-abap-cloud', '01-topic'],
  ['read-keyword-documentation-topic-link-abap-cloud', '01-topic'],
  ['read-keyword-documentation-query-s4-2025', '01-query'],
  ['read-keyword-documentation-no-hit-s4-2025', '01-query'],
  ['read-keyword-documentation-topic-s4-2025', '01-topic'],
  ['read-keyword-documentation-topic-link-s4-2025', '01-topic'],
] as const;

const wire = (data: string): IAdtWireResponse =>
  ({ status: 200, statusText: 'OK', headers: {}, data }) as IAdtWireResponse;

describe('docuPage on the recorded pages', () => {
  each(it, PAGES)('%s: every link, element by element', (page, step) => {
    const read = docuPage(answerFor(page));
    assert.notEqual(read, undefined);
    assertEqual(read?.links, recordedLinks(`${page}--${step}`));
  });

  each(it, PAGES)('%s: text holds no data: URI and no markup', (page) => {
    const read = docuPage(answerFor(page));
    assertNotContains(read?.text, 'data:');
    assertNotContains(read?.text, '<');
    assertCompare(read?.text.length, '>', 0);
  });

  it('a page with hits and a topic page are titled by their subject', () => {
    assert.equal(
      docuPage(answerFor('read-keyword-documentation-topic-abap-cloud'))?.title,
      'SELECT | ABAP Keyword Documentation',
    );
    assert.equal(
      docuPage(answerFor('read-keyword-documentation-topic-s4-2025'))?.title,
      'SELECT | ABAP Keyword Documentation',
    );
    assert.equal(
      docuPage(answerFor('read-keyword-documentation-query-s4-2025'))?.title,
      'Results | ABAP Keyword Documentation',
    );
  });

  it('a query with no hit is a page titled "Not found", on both kinds', () => {
    for (const page of [
      'read-keyword-documentation-no-hit-abap-cloud',
      'read-keyword-documentation-no-hit-s4-2025',
    ]) {
      assert.equal(
        docuPage(answerFor(page))?.title,
        'Not found | ABAP Keyword Documentation',
      );
    }
  });

  each(it, [
    ['read-keyword-documentation-topic-abap-cloud', 'ABAPSELECT'],
    ['read-keyword-documentation-topic-s4-2025', 'ABAPSELECT'],
    ['read-keyword-documentation-topic-link-abap-cloud', 'ABAPSELECT'],
    ['read-keyword-documentation-topic-link-s4-2025', 'ABAPSELECT'],
  ])("%s: the version choices name the page's own topic", (page, topic) => {
    const read = docuPage(answerFor(page));
    assertEqual(
      read?.versions.map((choice) => choice.label),
      ['Standard ABAP', 'ABAP Cloud'],
    );
    assertEqual(
      read?.versions.map((choice) => choice.version),
      ['X', '5'],
    );
    for (const choice of read?.versions ?? []) {
      assert.equal(choice.object, topic);
    }
  });
});

describe('docuPage edges', () => {
  it('keeps an empty href, an in-page anchor and a relative href', () => {
    const read = readDocuPage(
      '<html><body><a href="">e</a><a href="#x">a</a><a href="../r?p=1">r</a><a name="n">no href</a></body></html>',
    );
    assertEqual(read?.links, [
      { kind: 'other', href: '', label: 'e' },
      { kind: 'other', href: '#x', label: 'a' },
      { kind: 'other', href: '../r?p=1', label: 'r' },
    ]);
  });

  it('reads a topic link: object, version absent or empty, language', () => {
    assertEqual(
      docuLink(
        'adtcom:/sap/bc/adt/docu/abap/langu?sap-language=EN&version=&style=&object=ABAPX',
        'x',
      ),
      {
        kind: 'topic',
        href: 'adtcom:/sap/bc/adt/docu/abap/langu?sap-language=EN&version=&style=&object=ABAPX',
        object: 'ABAPX',
        version: '',
        language: 'EN',
        label: 'x',
      },
    );
    assertEqual(docuLink('/sap/bc/adt/docu/abap/langu?object=A%2FB', ''), {
      kind: 'topic',
      href: '/sap/bc/adt/docu/abap/langu?object=A%2FB',
      object: 'A/B',
      version: null,
      language: null,
      label: '',
    });
    // Without `object` it is another link.
    assertEqual(docuLink('adtcom:/sap/bc/adt/docu/abap/langu?query=q', 'q'), {
      kind: 'other',
      href: 'adtcom:/sap/bc/adt/docu/abap/langu?query=q',
      label: 'q',
    });
  });

  it('reads a page cut mid-tag up to its last complete token', () => {
    const read = readDocuPage(
      '<html><head><title>T</title></head><body><a href="#a">one</a> text <a hre',
    );
    assert.equal(read?.title, 'T');
    assert.equal(read?.text, 'one text');
    assertEqual(read?.links, [{ kind: 'other', href: '#a', label: 'one' }]);
    assertEqual(read?.versions, []);
  });

  it('reads version choices from option values that are topic links only', () => {
    const read = readDocuPage(
      '<html><body><select><option value="">Select Version</option><option value="adtcom:/sap/bc/adt/docu/abap/langu?object=T&version=X">Standard ABAP</option><option value="x">other</option></select></body></html>',
    );
    assertEqual(read?.versions, [
      {
        kind: 'topic',
        href: 'adtcom:/sap/bc/adt/docu/abap/langu?object=T&version=X',
        object: 'T',
        version: 'X',
        language: null,
        label: 'Standard ABAP',
      },
    ]);
  });

  it('answers undefined for a body with no html element', () => {
    assert.equal(
      docuPage(wire('<?xml version="1.0"?><exc:exception/>')),
      undefined,
    );
    assert.equal(docuPage(wire('')), undefined);
  });

  it("answers '' for a page with no title, and skips style, script and svg text", () => {
    const read = readDocuPage(
      '<html><head><style>a<b{}</style><script>if (a<b) x()</script></head><body>x<svg><text>s</text></svg>y &rarr; &copy; &unknown;</body></html>',
    );
    assert.equal(read?.title, '');
    assert.equal(read?.text, 'xy → © &unknown;');
  });

  it('collapses whitespace runs, U+00A0 included', () => {
    assert.equal(collapsed('  a  \n b  '), 'a b');
  });
});
