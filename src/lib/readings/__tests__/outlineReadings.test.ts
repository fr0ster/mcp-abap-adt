import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { objectOutline, readObjectOutline } from '../results/outline';
import { answerFor } from './corpus';
import {
  assertCompare,
  assertContains,
  assertEqual,
} from './helpers/assertions';

/**
 * The outline reading, against the outlines recorded on premise
 * (2026-11-04) — the same answers, byte for byte apart from the names, came
 * from ABAP cloud for every kind it has.
 */
describe('objectOutline', () => {
  it('reads a class: its root, components and positions', () => {
    const outline = objectOutline(answerFor('read-outline-class'));
    assert.equal(
      outline.base,
      '/sap/bc/adt/oo/classes/zmcp_d1_9e25_cl/objectstructure',
    );
    const root = outline.root;
    assert.equal(root?.type, 'CLAS/OC');
    assert.equal(root?.name, 'ZMCP_D1_9E25_CL');
    assert.equal(root?.visibility, 'public');
    assert.equal(root?.final, true);

    const names = root?.children.map((c) => c.name);
    assertEqual(names, [
      'ZMCP_D1_9E25_IF',
      'TY_ROW',
      'ATTR',
      'COUNTER',
      'C_MAX',
      'DONE',
      'PUB',
      'PROT',
      'PRIV_ATTR',
      'PRIV',
      'ZMCP_D1_9E25_IF~RUN',
      'ZMCP_D1_9E25_CL',
    ]);

    const pub = root?.children.find((c) => c.name === 'PUB');
    assert.equal(pub?.level, 'instance');
    assert.equal(pub?.clifName, 'ZMCP_D1_9E25_CL');
    assertEqual(
      pub?.links.map((l) => l.rel),
      [
        'definitionIdentifier',
        'implementationIdentifier',
        'definitionBlock',
        'implementationBlock',
      ],
    );
    const identifier = pub?.links[0];
    assert.equal(identifier?.source, './source/main');
    assertEqual(identifier?.start, { line: 12, column: 12 });
    assertEqual(identifier?.end, { line: 12, column: 15 });
    assert.equal(identifier?.type, 'CLAS/OM');

    const counter = root?.children.find((c) => c.name === 'COUNTER');
    assert.equal(counter?.level, 'static');
    assert.equal(counter?.constant, false);
    const constant = root?.children.find((c) => c.name === 'C_MAX');
    assert.equal(constant?.constant, true);
    assert.equal(constant?.readOnly, true);
    const priv = root?.children.find((c) => c.name === 'PRIV');
    assert.equal(priv?.visibility, 'private');
  });

  it('reads local components into the includes they point at', () => {
    const root = objectOutline(answerFor('read-outline-local-class')).root;
    const local = root?.children.find((c) => c.name === 'LCL_HELPER');
    assert.equal(local?.unknownType ?? local?.type, 'CLAS/OCL');
    const help = local?.children.find((c) => c.name === 'HELP');
    assert.equal(help?.clifName, 'LCL_HELPER');
    const [definition, implementation] = help?.links ?? [];
    assert.equal(definition?.source, './includes/definitions');
    assertEqual(definition?.start, { line: 5, column: 12 });
    assert.equal(implementation?.source, './includes/implementations');
    assertEqual(implementation?.end, { line: 3, column: 13 });
  });

  it('reads a program: targets by name, no positions', () => {
    const root = objectOutline(answerFor('read-outline-program')).root;
    assert.equal(root?.unknownType ?? root?.type, 'PROG/P');
    const form = root?.children.find((c) => c.name === 'INC_FORM');
    const link = form?.links[0];
    assert.equal(
      link?.source,
      '/sap/bc/adt/programs/includes/zmcp_d1_9e25_i01/source/main?context=%2fsap%2fbc%2fadt%2fprograms%2fprograms%2fzmcp_d1_9e25_pr',
    );
    assert.equal(link?.fragment, 'type=PROG%2FPU;name=INC_FORM');
    assert.equal(link?.start, undefined);
    assert.equal(link?.end, undefined);
    const include = root?.children.find((c) => c.name === 'ZMCP_D1_9E25_I01');
    assert.equal(include?.unknownType ?? include?.type, 'PROG/I');
  });

  it('reads a function group: its includes and modules', () => {
    const root = objectOutline(answerFor('read-outline-function-group')).root;
    assert.equal(root?.name, 'ZMCP_D19E25');
    const kinds = root?.children.map((c) => c.unknownType ?? c.type);
    assertContains(kinds, 'FUGR/I');
    assertContains(kinds, 'FUGR/FF');
  });

  it('reads an interface', () => {
    const root = objectOutline(answerFor('read-outline-interface')).root;
    assert.equal(root?.unknownType ?? root?.type, 'INTF/OI');
    assertCompare(root?.children.length, '>', 0);
  });

  it('reads an exception or nothing as no root', () => {
    assert.equal(readObjectOutline('').root, undefined);
    assert.equal(
      readObjectOutline(
        '<exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"/>',
      ).root,
      undefined,
    );
  });
});
