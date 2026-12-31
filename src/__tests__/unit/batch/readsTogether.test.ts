/**
 * The reads that send two versions together — `both()` in place of
 * `pair()` — so a batch can record both requests: the
 * answer each tool gives is the one `pair()` gave, answered with a document
 * and with a `404`; held open, both requests are out, where `pair()` sent one.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { AuthProviderFailure, authError } from '@mcp-abap-adt/auth-errors';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { failureOf } from '../../../lib/auth/failures';
import * as sequenceModule from '../../../lib/strategies/sequence';
import { both, pair } from '../../../lib/strategies/sequence';
import { resetSystemContextCache } from '../../../lib/systemContext';
import { declareSystemKind } from '../../../lib/systemKind';
import { rejectionOf } from '../../helpers/assertions';
import { setSystemContext } from '../../helpers/processSystemContext';
import { servedEntries } from '../../helpers/servedEntries';
import { toolAnswer } from '../../helpers/toolAnswer';
import { versionedSystem } from '../../helpers/versionFeed';

// The process declares its system type, as every launcher requires: the ADT
// client is the declared variant's (`variantOf`), never a default.
process.env.SAP_SYSTEM_TYPE = 'onprem';

/** How SAP answers a version's content: a document, a `404`, or never. */
type Contents = 'document' | 'not-found' | 'pending';

describe('reads whose two requests go out together', () => {
  beforeEach(() =>
    setSystemContext({
      masterSystem: 'SYSTEM_PLACEHOLDER',
      responsible: 'USER_PLACEHOLDER',
    }),
  );
  afterEach(() => {
    mock.restoreAll();
    resetSystemContextCache();
  });

  /** `both` as `pair` was: the second request only after the first answer. */
  const asPair = () =>
    mock.method(
      sequenceModule,
      'both',
      (...[first, second]: Parameters<typeof sequenceModule.both>) =>
        pair(first, () => second()),
    );

  /** A class's two versions compared, its list answered, their contents as `contents` says: what was sent, and the answer once there is one. */
  async function diffOf(contents: Contents) {
    const recording = versionedSystem('onprem');
    const connection: IAbapConnection = {
      ...recording,
      async makeAdtRequest(
        options: IAbapRequestOptions,
      ): Promise<IAdtWireResponse> {
        const answered = recording.makeAdtRequest(options);
        if (!options.url.endsWith('/content') || contents === 'document') {
          return answered;
        }
        if (contents === 'pending') return new Promise<never>(() => {});
        throw Object.assign(new Error('Request failed with status code 404'), {
          response: { status: 404, statusText: 'Not Found', data: '' },
        });
      },
    };
    declareSystemKind(connection, 'onprem');
    const entry = servedEntries('onprem').get('GetObjectVersionDiff');
    assert.ok(entry !== undefined);
    const call = entry
      .call(
        { connection },
        {
          object_type: 'class',
          object_name: 'ZCL_A',
          version_id_from: '3',
          version_id_to: '17',
        },
      )
      .then(toolAnswer);
    const sent = () => recording.requests.map(({ url }) => url);
    if (contents === 'pending') {
      call.catch(() => undefined);
      for (let i = 0; i < 20; i += 1) {
        await new Promise<void>((r) => setImmediate(r));
      }
      return { sent: sent() };
    }
    const answer = await call;
    return { sent: sent(), answer };
  }

  it('GetObjectVersionDiff: answers as with pair(), and sends both contents before either answers', async () => {
    const held = await diffOf('pending');
    const documented = await diffOf('document');
    const refused = await diffOf('not-found');
    asPair();
    const heldBefore = await diffOf('pending');
    const documentedBefore = await diffOf('document');
    const refusedBefore = await diffOf('not-found');

    // The version list, then the contents.
    assert.equal(held.sent.length, 3);
    assert.equal(heldBefore.sent.length, 2);
    assert.equal(documented.answer?.isError, false);
    assert.equal(refused.answer?.isError, true);
    assert.deepStrictEqual(documented.answer, documentedBefore.answer);
    assert.deepStrictEqual(documented.sent, documentedBefore.sent);
    assert.deepStrictEqual(refused.answer, refusedBefore.answer);
  });
});

describe('both()', () => {
  type R<T> =
    sequenceModule.Step<unknown, T> extends (p: unknown) => Promise<infer X>
      ? X
      : never;
  const ok = <T>(value: T) =>
    sequenceModule.succeededWith(value) as unknown as R<T>;
  const no = (message: string) =>
    sequenceModule.failedWith({ message } as never) as unknown as R<never>;

  it('sends the second request before the first is answered', async () => {
    const order: string[] = [];
    let answerFirst: (v: R<string>) => void = () => {};
    const result = both(
      () => {
        order.push('first sent');
        return new Promise<R<string>>((r) => {
          answerFirst = r;
        });
      },
      async () => {
        order.push('second sent');
        return ok('b');
      },
    );
    await Promise.resolve();
    assert.deepStrictEqual(order, ['first sent', 'second sent']);
    answerFirst(ok('a'));
    const answered = await result;
    assert.deepStrictEqual(answered.ok && answered.getResult().value, [
      'a',
      'b',
    ]);
  });

  it("answers the first failure as it came, the first's before the second's", async () => {
    const firstFails = no('first');
    assert.equal(
      await both(
        async () => firstFails,
        async () => no('second'),
      ),
      firstFails,
    );
    const secondFails = no('second');
    assert.equal(
      await both(
        async () => ok('a'),
        async () => secondFails,
      ),
      secondFails,
    );
  });

  it('rejects as pair() does, and leaves no rejection unhandled', async () => {
    const thrown = new Error('first threw');
    assert.equal(
      await rejectionOf(
        both(
          async () => {
            throw thrown;
          },
          async () => {
            throw new Error('second threw');
          },
        ),
      ),
      thrown,
    );
    const failed = no('first');
    assert.equal(
      await both(
        async () => failed,
        async () => {
          throw new Error('second threw');
        },
      ),
      failed,
    );
  });

  /** A second request held open until `release()`, and whether `both()` has settled. */
  function heldSecond() {
    let release: () => void = () => {};
    const second = () =>
      new Promise<R<string>>((resolve) => {
        release = () => resolve(ok('b'));
      });
    return { second, release: () => release() };
  }
  const flush = async () => {
    for (let i = 0; i < 20; i += 1) {
      await new Promise<void>((r) => setImmediate(r));
    }
  };

  it('does not settle on a failed first answer while the second request is in flight', async () => {
    const held = heldSecond();
    const failed = no('first');
    let settled = false;
    const result = both(async () => failed, held.second).then((v) => {
      settled = true;
      return v;
    });
    await flush();
    assert.equal(settled, false);
    held.release();
    assert.equal(await result, failed);
    assert.equal(settled, true);
  });

  it('does not settle on a rejected first call while the second request is in flight', async () => {
    const held = heldSecond();
    const thrown = new Error('first threw');
    let settled = false;
    const result = both(async () => {
      throw thrown;
    }, held.second).then(
      () => {
        settled = true;
      },
      (error) => {
        settled = true;
        throw error;
      },
    );
    const rejected = rejectionOf(result).then((reason) =>
      assert.equal(reason, thrown),
    );
    await flush();
    assert.equal(settled, false);
    held.release();
    await rejected;
    assert.equal(settled, true);
  });

  it('a credential refusal ends the call as it came, in either position', async () => {
    const refusal = () =>
      new AuthProviderFailure(
        authError['credential-refused']({ credential: 'token' }),
      );
    // The first rejects with it: the call rejects with that very value.
    const first = refusal();
    const asFirst = both(
      async () => {
        throw first;
      },
      async () => ok('b'),
    );
    assert.equal(await rejectionOf(asFirst), first);
    await asFirst.catch((thrown) =>
      assert.deepStrictEqual(failureOf(thrown), failureOf(refusal())),
    );
    // The first answers, the second rejects with it: the same.
    const second = refusal();
    const asSecond = both(
      async () => ok('a'),
      async () => {
        throw second;
      },
    );
    assert.equal(await rejectionOf(asSecond), second);
    await asSecond.catch((thrown) =>
      assert.deepStrictEqual(failureOf(thrown), failureOf(refusal())),
    );
    assert.notEqual(failureOf(second), undefined);
  });
});
