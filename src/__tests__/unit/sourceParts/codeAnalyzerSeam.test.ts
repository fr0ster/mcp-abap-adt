/**
 * The analyzer seam (spec §5.1): a call's analyzer is the context's factory
 * (the embedder's `codeAnalyzer`) when one is given — the shipped one is not
 * built — and the shipped `AdtCodeAnalyzer` otherwise; nothing is sent by
 * taking it. The factory gets the members' builder and the call's
 * connection. A connection with no declared variant is refused before
 * anything is sent. Through a tool: `getSourcePart.test.ts`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AdtCodeAnalyzer } from '@mcp-abap-adt/adt-code-analyzer';
import { codeAnalyzerOf } from '../../../lib/sourceParts/codeAnalyzer';
import type {
  CodeAnalyzer,
  CodeAnalyzerFactory,
} from '../../../lib/sourceParts/types';
import { declareSystemKind } from '../../../lib/systemKind';
import { recordingConnection } from '../../helpers/recordingConnection';

const unused = async (): Promise<never> => {
  throw new Error('not called here');
};
const embedders: CodeAnalyzer = {
  outline: unused,
  resolve: unused,
  part: unused,
  interfaces: unused,
};

describe('the codeAnalyzer seam', () => {
  it("an embedder's factory is called with the members' builder and the call's connection", () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    const calls: unknown[][] = [];
    const factory: CodeAnalyzerFactory = (client, given) => {
      calls.push([client, given]);
      return embedders;
    };
    const analyzer = codeAnalyzerOf({ connection, codeAnalyzer: factory });
    assert.equal(analyzer, embedders);
    assert.equal(calls.length, 1);
    assert.equal(typeof calls[0]?.[0], 'function');
    assert.equal(calls[0]?.[1], connection);
    assert.deepStrictEqual(connection.requests, []);
  });

  it('without one, the shipped AdtCodeAnalyzer, nothing sent', () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'cloud');
    const analyzer = codeAnalyzerOf({ connection });
    assert.ok(analyzer instanceof AdtCodeAnalyzer);
    assert.deepStrictEqual(connection.requests, []);
  });

  it("the members' builder builds the readers over any connection it is given", () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    let members: unknown;
    codeAnalyzerOf({
      connection,
      codeAnalyzer: (client) => {
        // An envelope over the call's connection has no declared kind.
        members = client(recordingConnection());
        return embedders;
      },
    });
    for (const reader of [
      'class',
      'localTypes',
      'localDefinitions',
      'localMacros',
      'localTestClass',
      'interface',
      'program',
      'include',
      'functionInclude',
      'functionModule',
      'functionGroup',
    ]) {
      const sources = Reflect.get(members as object, 'sources');
      assert.equal(typeof Reflect.get(sources, reader).read, 'function');
    }
  });

  it('no declared variant: refused before anything is sent', () => {
    delete process.env.SAP_SYSTEM_TYPE;
    const connection = recordingConnection();
    assert.throws(() => codeAnalyzerOf({ connection }));
    assert.deepStrictEqual(connection.requests, []);
  });
});
