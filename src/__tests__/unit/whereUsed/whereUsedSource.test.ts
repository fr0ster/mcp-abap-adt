/**
 * `whereUsedSourceOf` (`src/lib/strategies/whereUsedMembers.ts`), driven
 * through the real adt-clients on a recording connection: each request
 * reaches the client of the connection's variant. On premise every code goes
 * as asked, an Adobe form's (`SFPF/5F`) among them; on the cloud a code the
 * cloud's where-used list does not name is refused `variant_not_served`
 * before anything is sent, a text pool (`PROG/PX`) goes with its container,
 * and the search keeps its scope document. The scope edit is local, and an
 * option given as `undefined` edits the scope as one not given.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { adtClientOf } from '../../../lib/clients';
import { analyseException } from '../../../lib/readings';
import { ourUtils } from '../../../lib/strategies/resultSets';
import { whereUsedSourceOf } from '../../../lib/strategies/whereUsedMembers';
import { declareSystemKind } from '../../../lib/systemKind';
import { recordingConnection } from '../../helpers/recordingConnection';

const SCOPE =
  '<?xml version="1.0" encoding="utf-8"?><usagereferences:usageScopeResult xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:objectTypes><usagereferences:type name="CLAS/OC" isSelected="false" isDefault="true"/><usagereferences:type name="PROG/P" isSelected="true" isDefault="true"/></usagereferences:objectTypes></usagereferences:usageScopeResult>';
const LIST =
  '<?xml version="1.0" encoding="utf-8"?><usagereferences:usageReferenceResult numberOfResults="0" xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:referencedObjects/></usagereferences:usageReferenceResult>';

function sourceOn(kind: 'onprem' | 'cloud', answers: string[]) {
  const connection = recordingConnection(answers.map((data) => ({ data })));
  declareSystemKind(connection, kind);
  return { connection, source: whereUsedSourceOf({}, adtClientOf(connection)) };
}

const sent = (connection: ReturnType<typeof recordingConnection>) =>
  connection.requests.map((r) => `${r.method} ${r.url}`);

const SCOPE_URL =
  '/sap/bc/adt/repository/informationsystem/usageReferences/scope';
const LIST_URL = '/sap/bc/adt/repository/informationsystem/usageReferences';
const FORM_URI = 'uri=%2Fsap%2Fbc%2Fadt%2Fformobjects%2Fsfpf5f%2Fzf1';

/** The `serverRefusal` code a rejection carries, read structurally. */
const refusalCode = (thrown: unknown): unknown =>
  typeof thrown === 'object' && thrown !== null
    ? Reflect.get(thrown, 'serverRefusal')
    : undefined;

describe('whereUsedSourceOf on premise', () => {
  it('sends an Adobe form (SFPF/5F) as asked: the scope, then the search with its scope document', async () => {
    const { connection, source } = sourceOn('onprem', [SCOPE, LIST]);
    const scope = await source.getWhereUsedScope({
      object_type: 'SFPF/5F',
      object_name: 'ZF1',
    });
    assert.equal(scope.ok, true);
    const list = await source.getWhereUsed({
      object_type: 'SFPF/5F',
      object_name: 'ZF1',
      scopeXml: SCOPE,
    });
    assert.equal(list.ok, true);
    assert.deepStrictEqual(sent(connection), [
      `POST ${SCOPE_URL}?${FORM_URI}`,
      `POST ${LIST_URL}?${FORM_URI}`,
    ]);
    assert.ok(String(connection.requests[1]?.data).includes('name="PROG/P"'));
  });

  it('the analysed scope read sends the same request', async () => {
    const { connection, source } = sourceOn('onprem', [SCOPE]);
    const scope = await source.getAnalysedWhereUsedScope(
      { object_type: 'SFPF/5F', object_name: 'ZF1' },
      { analyse: analyseException },
    );
    assert.equal(scope.ok, true);
    assert.deepStrictEqual(sent(connection), [`POST ${SCOPE_URL}?${FORM_URI}`]);
  });
});

describe('whereUsedSourceOf on the cloud', () => {
  for (const [name, call] of [
    [
      'the scope read',
      (source: ReturnType<typeof sourceOn>['source']) =>
        source.getWhereUsedScope({
          object_type: 'SFPF/5F',
          object_name: 'ZF1',
        }),
    ],
    [
      'the analysed scope read',
      (source: ReturnType<typeof sourceOn>['source']) =>
        source.getAnalysedWhereUsedScope(
          { object_type: 'SFPF/5F', object_name: 'ZF1' },
          { analyse: analyseException },
        ),
    ],
    [
      'the search',
      (source: ReturnType<typeof sourceOn>['source']) =>
        source.getWhereUsed({
          object_type: 'SFPF/5F',
          object_name: 'ZF1',
          scopeXml: SCOPE,
        }),
    ],
  ] as const) {
    it(`${name}: a code the cloud does not list (SFPF/5F) is refused variant_not_served, nothing sent`, async () => {
      const { connection, source } = sourceOn('cloud', [SCOPE, LIST]);
      await assert.rejects(call(source), (thrown: unknown) => {
        assert.equal(refusalCode(thrown), 'variant_not_served');
        return true;
      });
      assert.deepStrictEqual(connection.requests, []);
    });
  }

  it('a text pool (PROG/PX) goes with its container', async () => {
    const { connection, source } = sourceOn('cloud', [SCOPE]);
    const scope = await source.getWhereUsedScope({
      object_type: 'PROG/PX',
      object_name: 'ZP',
      container: 'program',
    });
    assert.equal(scope.ok, true);
    assert.deepStrictEqual(sent(connection), [
      `POST ${SCOPE_URL}?uri=%2Fsap%2Fbc%2Fadt%2Ftextelements%2Fprograms%2Fzp`,
    ]);
  });

  it('the search keeps its scope document', async () => {
    const { connection, source } = sourceOn('cloud', [LIST]);
    const list = await source.getWhereUsed({
      object_type: 'CLAS/OC',
      object_name: 'ZCL',
      scopeXml: SCOPE,
    });
    assert.equal(list.ok, true);
    assert.deepStrictEqual(sent(connection), [
      `POST ${LIST_URL}?uri=%2Fsap%2Fbc%2Fadt%2Foo%2Fclasses%2Fzcl`,
    ]);
    const body = String(connection.requests[0]?.data);
    assert.ok(body.includes('<usagereferences:scope'), body);
    assert.ok(body.includes('name="PROG/P" isSelected="true"'), body);
  });

  it('the search without a scope document sends none', async () => {
    const { connection, source } = sourceOn('cloud', [LIST]);
    await source.getWhereUsed({ object_type: 'CLAS/OC', object_name: 'ZCL' });
    assert.ok(
      !String(connection.requests[0]?.data).includes('<usagereferences:scope'),
    );
  });
});

describe('the scope edit', () => {
  for (const kind of ['onprem', 'cloud'] as const) {
    it(`${kind}: an option given as undefined edits as one not given, as the client's own edit does; nothing sent`, () => {
      const { connection, source } = sourceOn(kind, []);
      const withUndefined = source.modifyWhereUsedScope(SCOPE, {
        enableAll: undefined,
        enableOnly: ['CLAS/OC'],
        enable: undefined,
        disable: undefined,
      });
      const without = source.modifyWhereUsedScope(SCOPE, {
        enableOnly: ['CLAS/OC'],
      });
      const served = adtClientOf(connection);
      const direct =
        served.variant === 'onprem'
          ? served.client.getUtils(ourUtils).modifyWhereUsedScope(SCOPE, {
              enableOnly: ['CLAS/OC'],
            })
          : served.client.getUtils(ourUtils).modifyWhereUsedScope(SCOPE, {
              enableOnly: ['CLAS/OC'],
            });
      assert.equal(withUndefined, without);
      assert.equal(withUndefined, direct);
      assert.ok(withUndefined.includes('name="CLAS/OC" isSelected="true"'));
      assert.ok(withUndefined.includes('name="PROG/P" isSelected="false"'));
      assert.deepStrictEqual(connection.requests, []);
    });
  }
});
