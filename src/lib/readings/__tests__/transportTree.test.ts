/**
 * The tree is parsed from two real payloads, not from a shape we imagined.
 *
 * Both come from the ABAP Cloud system on 2026-08-12 and differ only because the
 * request differed: `?targets=true` inserts a `tm:target` container. A parser
 * that walks a fixed path passes one of these and silently returns zero
 * requests on the other — which is the failure mode this whole design exists
 * to remove.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { parseTransportTree } from '../results/transport';
import {
  assertContains,
  assertEqual,
  assertLength,
  assertNotContains,
  assertThrows,
} from './helpers/assertions';
import { FIXTURES } from './paths';

const fixture = (name: string): string =>
  readFileSync(join(FIXTURES, 'transport', name), 'utf8');

describe('parseTransportTree reads both captured shapes', () => {
  it('reads the two-level chain (no targets)', () => {
    const tree = parseTransportTree(fixture('transportTree.noTargets.xml'));

    assertLength(tree.requests, 7);
    assertEqual(
      tree.requests[0].containers.map((c) => c.element),
      ['workbench', 'modifiable'],
    );
  });

  it('reads the three-level chain (targets=true)', () => {
    const tree = parseTransportTree(fixture('transportTree.withTargets.xml'));

    assertLength(tree.requests, 1);
    assertEqual(
      tree.requests[0].containers.map((c) => c.element),
      ['workbench', 'target', 'modifiable'],
    );
  });

  it('keeps what the containers carry and the request does not', () => {
    const tree = parseTransportTree(fixture('transportTree.withTargets.xml'));
    const target = tree.requests[0].containers.find(
      (c) => c.element === 'target',
    );

    // The request says tm:target="" — the name exists only on the container.
    assert.equal(tree.requests[0].attributes['tm:target'], '');
    assert.equal(target?.attributes['tm:name'], 'Local Change Requests');
  });

  it('nests each task under its own request', () => {
    const tree = parseTransportTree(fixture('transportTree.noTargets.xml'));

    assertLength(tree.requests, 7);
    for (const request of tree.requests) {
      assertLength(request.tasks, 1);
      assert.equal(
        request.tasks[0].attributes['tm:parent'],
        request.attributes['tm:number'],
      );
    }
  });

  it('keeps the root attributes — the only record of whose list this is', () => {
    const tree = parseTransportTree(fixture('transportTree.noTargets.xml'));

    assert.equal(tree.attributes['adtcore:name'], 'SAPUSER01');
    assert.notEqual(tree.attributes['adtcore:changedAt'], undefined);
    assert.equal(
      Object.keys(tree.attributes).some((k) => k.startsWith('xmlns')),
      false,
    );
  });

  it('keeps every link and long_desc, because they are not ours to drop', () => {
    const tree = parseTransportTree(fixture('transportTree.noTargets.xml'));
    const links = tree.requests.flatMap((r) => [
      ...r.links,
      ...r.tasks.flatMap((t) => t.links),
    ]);

    // 231 in the fixture; an earlier draft skipped atom:link as noise.
    assertLength(links, 231);
    assert.equal(
      links.some((l) => String(l.attributes.rel).endsWith('/releasejobs')),
      true,
    );

    // Present and empty on the ABAP Cloud system — captured as '', not dropped, and not
    // flattened into undefined, which would mean "no element at all".
    assert.equal(tree.requests[0].longDesc, '');
  });

  it('hands attributes back verbatim, prefix and all', () => {
    const tree = parseTransportTree(fixture('transportTree.noTargets.xml'));
    const keys = Object.keys(tree.requests[0].attributes);

    assertContains(keys, 'tm:number');
    assertNotContains(keys, 'number');
    assertNotContains(keys, 'description');
  });

  // Since 0.28.0: a root carrying nothing but its namespace is no list. A
  // list names the search it ran even when it lists no request (the next case).
  it('refuses a root that carries nothing', () => {
    assertThrows(
      () =>
        parseTransportTree(
          '<?xml version="1.0"?><tm:root xmlns:tm="http://www.sap.com/cts/adt/tm"/>',
        ),
      'parseTransportTree: the answer is no transport list',
    );
  });

  it('still says whose list it is when the list is empty', () => {
    const tree = parseTransportTree(
      '<?xml version="1.0"?><tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" ' +
        'xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="SAPUSER01"/>',
    );

    assertEqual(tree.requests, []);
    assert.equal(tree.attributes['adtcore:name'], 'SAPUSER01');
  });

  // Since 0.28.0 in fixed words: the payload is no longer quoted.
  it('throws on a body it does not recognise, in fixed words', () => {
    assertThrows(
      () => parseTransportTree('<html><body>Gateway timeout</body></html>'),
      'parseTransportTree: the answer is no transport list',
    );
    assertThrows(() => parseTransportTree(''));
    assertThrows(() => parseTransportTree(undefined));
  });
});
