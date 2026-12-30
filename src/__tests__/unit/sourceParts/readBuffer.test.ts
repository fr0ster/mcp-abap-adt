/**
 * The read buffer (ARCHITECTURE.md "Transport Servers"; an instance's in the
 * binaries, a long session's for an embedder): a kept answer is used only
 * when SAP answered `304` on this read — for an include its own `ETag`, for
 * a class's source and outline the class metadata's — and it is the very
 * response SAP sent at the `200`. Fake readers record each call's options
 * and answer scripted responses; the last cases run the real adt-clients
 * members through `analyzerMembersOn` on `recordingConnection`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  AnalyzerMembers,
  IncludeReaders,
} from '@mcp-abap-adt/adt-code-analyzer';
import type {
  AdtOutlineCode,
  AdtReadVersion,
  IAdtError,
  IAdtMetadataReadable,
  IAdtObjectOutlineOptions,
  IAdtResponse,
  IClassConfig,
} from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  analyzerMembersOn,
  shippedCodeAnalyzer,
} from '../../../lib/sourceParts/codeAnalyzer';
import {
  atcResultEntry,
  bufferedMembers,
  ENTRY_OVERHEAD_BYTES,
  InstanceReadBuffer,
  type ReadBufferScope,
  readBufferMaker,
} from '../../../lib/sourceParts/readBuffer';
import { declareSystemKind } from '../../../lib/systemKind';
import { recordingConnection } from '../../helpers/recordingConnection';

/**
 * One scripted answer: a `200` (with or without `ETag`, its body text or
 * not), a `304`, a failure, or a throw.
 */
type Script =
  | { readonly kind: 'ok'; readonly text: unknown; readonly etag?: string }
  | { readonly kind: 'notModified'; readonly etag: string }
  | { readonly kind: 'failure'; readonly status: number }
  | { readonly kind: 'throw'; readonly thrown: Error };

const ok = (text: unknown, etag?: string): Script =>
  etag === undefined ? { kind: 'ok', text } : { kind: 'ok', text, etag };
const notModified = (etag: string): Script => ({ kind: 'notModified', etag });
const failure = (status: number): Script => ({ kind: 'failure', status });
const throws = (thrown: Error): Script => ({ kind: 'throw', thrown });

function wireOf(
  text: unknown,
  status: number,
  etag?: string,
): IAdtWireResponse {
  return {
    data: text,
    status,
    statusText: status === 304 ? 'Not Modified' : 'OK',
    headers: etag === undefined ? {} : { etag },
  };
}

/** The response a member answers for a script, its value made by `readValue`. */
function answerOf<V>(
  script: Script,
  readValue: (wire: IAdtWireResponse) => V,
): IAdtResponse<V> {
  if (script.kind === 'throw') throw script.thrown;
  if (script.kind === 'failure') {
    const error: IAdtError = {
      origin: 'refusal',
      message: `status ${script.status}`,
    };
    return { ok: false, getError: () => error };
  }
  const wire =
    script.kind === 'ok'
      ? wireOf(script.text, 200, script.etag)
      : wireOf('', 304, script.etag);
  const result =
    script.kind === 'notModified'
      ? { value: readValue(wire), notModified: true as const }
      : { value: readValue(wire) };
  return { ok: true, getResult: () => result };
}

interface Call {
  readonly config: unknown;
  readonly version: AdtReadVersion | undefined;
  readonly ifNoneMatch: string | undefined;
}

/** A reader that records each call and answers the next script. */
function scriptedReader<C>(log: Call[], scripts: Script[], name = 'reader') {
  return {
    log,
    async read(
      config: C,
      version?: AdtReadVersion,
      options?: { ifNoneMatch?: string | undefined },
    ): Promise<IAdtResponse<IAdtWireResponse>> {
      log.push({ config, version, ifNoneMatch: options?.ifNoneMatch });
      const script = scripts.shift();
      if (script === undefined) throw new Error(`${name}: no answer scripted`);
      return answerOf(script, (wire) => wire);
    },
  };
}

interface Fakes {
  readonly members: AnalyzerMembers;
  readonly metadata: IAdtMetadataReadable<
    IClassConfig,
    IAdtWireResponse,
    'className'
  >;
  /** Every request, in order: `<reader> <ifNoneMatch or ->`. */
  readonly order: string[];
  readonly calls: Record<string, Call[]>;
  readonly scripts: Record<string, Script[]>;
}

const READERS = [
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
] as const;

/** Members over fakes; `scripts[<reader>]`, `scripts.metadata`, `scripts.outline`. */
function fakes(): Fakes {
  const order: string[] = [];
  const calls: Record<string, Call[]> = {};
  const scripts: Record<string, Script[]> = {};
  const reader = (name: string) => {
    calls[name] = [];
    scripts[name] = [];
    const inner = scriptedReader<unknown>(
      calls[name] ?? [],
      scripts[name] ?? [],
      name,
    );
    return {
      read: (
        config: never,
        version?: AdtReadVersion,
        options?: { ifNoneMatch?: string | undefined },
      ) => {
        order.push(`${name} ${options?.ifNoneMatch ?? '-'}`);
        return inner.read(config, version, options);
      },
    };
  };
  const sources = Object.fromEntries(
    READERS.map((name) => [name, reader(name)]),
  ) as unknown as IncludeReaders;
  calls.metadata = [];
  scripts.metadata = [];
  calls.outline = [];
  scripts.outline = [];
  const metadata = {
    async readMetadata(
      config: { className: string },
      options?: {
        version?: AdtReadVersion;
        ifNoneMatch?: string | undefined;
      },
    ): Promise<IAdtResponse<IAdtWireResponse>> {
      order.push(`metadata ${options?.ifNoneMatch ?? '-'}`);
      calls.metadata?.push({
        config,
        version: options?.version,
        ifNoneMatch: options?.ifNoneMatch,
      });
      const script = scripts.metadata?.shift();
      if (script === undefined) throw new Error('metadata: no answer scripted');
      return answerOf(script, (wire) => wire);
    },
  } as IAdtMetadataReadable<IClassConfig, IAdtWireResponse, 'className'>;
  const navigation = {
    getNavigationTarget: async () => {
      throw new Error('navigation is not buffered');
    },
  } as unknown as AnalyzerMembers['navigation'];
  const outline = {
    async getObjectOutline(
      type: AdtOutlineCode,
      name: string,
      options?: IAdtObjectOutlineOptions,
    ): Promise<IAdtResponse<string>> {
      order.push(`outline ${type} ${name}`);
      calls.outline?.push({
        config: { type, name, options },
        version: options?.version,
        ifNoneMatch: undefined,
      });
      const script = scripts.outline?.shift();
      if (script === undefined) throw new Error('outline: no answer scripted');
      return answerOf(script, (wire) => String(wire.data));
    },
  } as AnalyzerMembers['outline'];
  return {
    members: { outline, navigation, sources },
    metadata,
    order,
    calls,
    scripts,
  };
}

function script(fake: Fakes, reader: string, ...answers: Script[]): void {
  fake.scripts[reader]?.push(...answers);
}

function textOf(answer: IAdtResponse<IAdtWireResponse>): string {
  assert.ok(answer.ok);
  return String(answer.getResult().value.data);
}

/** A buffer as one scope (ARCHITECTURE.md "Transport Servers"), as a call reads it. */
const buffer = (maxMegabytes = 64) =>
  new InstanceReadBuffer({ maxMegabytes }).scope('test-scope');

describe('the instance read buffer', () => {
  it('keeps a 200 with an ETag and answers the next read from it on 304', async () => {
    const fake = fakes();
    const kept = buffer();
    script(fake, 'program', ok('REPORT z.', 'e1'), notModified('e1'));
    const first = await bufferedMembers(
      fake.members,
      kept,
      fake.metadata,
    ).sources.program.read({ programName: 'zprog' }, undefined);
    const second = await bufferedMembers(
      fake.members,
      kept,
      fake.metadata,
    ).sources.program.read({ programName: 'ZPROG' }, undefined);
    assert.deepStrictEqual(
      fake.calls.program?.map((call) => call.ifNoneMatch),
      [undefined, 'e1'],
    );
    assert.equal(second, first);
  });

  it('keeps nothing for a 200 without an ETag', async () => {
    const fake = fakes();
    const kept = buffer();
    script(fake, 'include', ok('* one'), ok('* one'));
    const members = bufferedMembers(fake.members, kept, fake.metadata);
    await members.sources.include.read({ includeName: 'ZI' }, undefined);
    await members.sources.include.read({ includeName: 'ZI' }, undefined);
    assert.deepStrictEqual(
      fake.calls.include?.map((call) => call.ifNoneMatch),
      [undefined, undefined],
    );
  });

  it('replaces the entry on a 200 to a conditional read', async () => {
    const fake = fakes();
    const kept = buffer();
    script(
      fake,
      'interface',
      ok('old', 'e1'),
      ok('new', 'e2'),
      notModified('e2'),
    );
    const members = bufferedMembers(fake.members, kept, fake.metadata);
    const config = { interfaceName: 'ZIF' };
    await members.sources.interface.read(config, undefined);
    const changed = await members.sources.interface.read(config, undefined);
    const again = await members.sources.interface.read(config, undefined);
    assert.equal(textOf(changed), 'new');
    assert.equal(again, changed);
    assert.deepStrictEqual(
      fake.calls.interface?.map((call) => call.ifNoneMatch),
      [undefined, 'e1', 'e2'],
    );
  });

  it('drops the entry and returns a failure as it is', async () => {
    const fake = fakes();
    const kept = buffer();
    script(
      fake,
      'functionModule',
      ok('FUNCTION z.', 'e1'),
      failure(404),
      ok('FUNCTION z.', 'e1'),
    );
    const members = bufferedMembers(fake.members, kept, fake.metadata);
    const config = { functionGroupName: 'ZFG', functionModuleName: 'ZFM' };
    await members.sources.functionModule.read(config, undefined);
    const failed = await members.sources.functionModule.read(config, undefined);
    assert.equal(failed.ok, false);
    assert.ok(!failed.ok);
    assert.equal(failed.getError().message, 'status 404');
    await members.sources.functionModule.read(config, undefined);
    assert.deepStrictEqual(
      fake.calls.functionModule?.map((call) => call.ifNoneMatch),
      [undefined, 'e1', undefined],
    );
  });

  it('keys by read version: active, inactive, workingArea and absent are four entries', async () => {
    const fake = fakes();
    const kept = buffer();
    script(
      fake,
      'localTypes',
      ok('inactive text', 'e-inactive'),
      ok('active text', 'e-active'),
      ok('absent text', 'e-absent'),
      ok('working text', 'e-working'),
      notModified('e-active'),
      notModified('e-absent'),
      notModified('e-inactive'),
      notModified('e-working'),
    );
    const members = bufferedMembers(fake.members, kept, fake.metadata);
    const config = { className: 'ZCL' };
    await members.sources.localTypes.read(config, 'inactive');
    await members.sources.localTypes.read(config, 'active');
    await members.sources.localTypes.read(config, undefined);
    await members.sources.localTypes.read(config, 'workingArea');
    await members.sources.localTypes.read(config, 'active');
    await members.sources.localTypes.read(config, undefined);
    await members.sources.localTypes.read(config, 'inactive');
    await members.sources.localTypes.read(config, 'workingArea');
    assert.deepStrictEqual(
      fake.calls.localTypes?.map((call) => [call.version, call.ifNoneMatch]),
      [
        ['inactive', undefined],
        ['active', undefined],
        [undefined, undefined],
        ['workingArea', undefined],
        ['active', 'e-active'],
        [undefined, 'e-absent'],
        ['inactive', 'e-inactive'],
        ['workingArea', 'e-working'],
      ],
    );
  });

  it('a 200 without an ETag drops the entry held', async () => {
    const fake = fakes();
    const kept = buffer();
    script(fake, 'include', ok('* one', 'e1'), ok('* two'), ok('* two'));
    const members = bufferedMembers(fake.members, kept, fake.metadata);
    for (let read = 0; read < 3; read += 1)
      await members.sources.include.read({ includeName: 'ZI' }, undefined);
    assert.deepStrictEqual(
      fake.calls.include?.map((call) => call.ifNoneMatch),
      [undefined, 'e1', undefined],
    );
  });

  it('a body that is not text is not kept', async () => {
    const fake = fakes();
    const kept = buffer();
    script(
      fake,
      'program',
      ok({ not: 'text' }, 'e1'),
      ok({ not: 'text' }, 'e1'),
    );
    const members = bufferedMembers(fake.members, kept, fake.metadata);
    await members.sources.program.read({ programName: 'ZP' }, undefined);
    await members.sources.program.read({ programName: 'ZP' }, undefined);
    assert.deepStrictEqual(
      fake.calls.program?.map((call) => call.ifNoneMatch),
      [undefined, undefined],
    );
  });

  it('function include and function module keys keep the group apart', async () => {
    const fake = fakes();
    const kept = buffer();
    script(
      fake,
      'functionInclude',
      ok('* a', 'ia'),
      ok('* b', 'ib'),
      notModified('ia'),
      notModified('ib'),
    );
    script(
      fake,
      'functionModule',
      ok('FUNCTION a.', 'ma'),
      ok('FUNCTION b.', 'mb'),
      notModified('ma'),
      notModified('mb'),
    );
    const members = bufferedMembers(fake.members, kept, fake.metadata);
    for (let round = 0; round < 2; round += 1)
      for (const functionGroupName of ['ZFG_A', 'ZFG_B']) {
        await members.sources.functionInclude.read(
          { functionGroupName, includeName: 'LZSHAREDF01' },
          undefined,
        );
        await members.sources.functionModule.read(
          { functionGroupName, functionModuleName: 'Z_SHARED' },
          undefined,
        );
      }
    assert.deepStrictEqual(
      fake.calls.functionInclude?.map((call) => call.ifNoneMatch),
      [undefined, undefined, 'ia', 'ib'],
    );
    assert.deepStrictEqual(
      fake.calls.functionModule?.map((call) => call.ifNoneMatch),
      [undefined, undefined, 'ma', 'mb'],
    );
  });

  describe("a class's source stands on its metadata ETag", () => {
    it('the metadata is read before the source', async () => {
      const fake = fakes();
      script(fake, 'metadata', ok('<class/>', 'm1'));
      script(fake, 'class', ok('CLASS zcl.', 's1'));
      await bufferedMembers(
        fake.members,
        buffer(),
        fake.metadata,
      ).sources.class.read({ className: 'ZCL' }, 'active');
      assert.deepStrictEqual(fake.order, ['metadata -', 'class -']);
      assert.deepStrictEqual(fake.calls.metadata?.[0]?.version, 'active');
    });

    it('a 304 with a kept source sends no source request', async () => {
      const fake = fakes();
      const kept = buffer();
      script(fake, 'metadata', ok('<class/>', 'm1'), notModified('m1'));
      script(fake, 'class', ok('CLASS zcl.', 's1'));
      const first = await bufferedMembers(
        fake.members,
        kept,
        fake.metadata,
      ).sources.class.read({ className: 'ZCL' }, undefined);
      const second = await bufferedMembers(
        fake.members,
        kept,
        fake.metadata,
      ).sources.class.read({ className: 'zcl' }, undefined);
      assert.equal(second, first);
      assert.deepStrictEqual(fake.order, [
        'metadata -',
        'class -',
        'metadata m1',
      ]);
    });

    it('a metadata 200 re-reads the source and keeps it on the new ETag', async () => {
      const fake = fakes();
      const kept = buffer();
      script(
        fake,
        'metadata',
        ok('<class/>', 'm1'),
        ok('<class/>', 'm2'),
        notModified('m2'),
      );
      script(fake, 'class', ok('one', 's1'), ok('two', 's2'));
      const read = () =>
        bufferedMembers(fake.members, kept, fake.metadata).sources.class.read(
          { className: 'ZCL' },
          undefined,
        );
      await read();
      const second = await read();
      const third = await read();
      assert.equal(textOf(second), 'two');
      assert.equal(third, second);
      assert.deepStrictEqual(fake.order, [
        'metadata -',
        'class -',
        'metadata m1',
        'class -',
        'metadata m2',
      ]);
    });

    it('nothing is kept when the metadata answers no ETag', async () => {
      const fake = fakes();
      const kept = buffer();
      script(fake, 'metadata', ok('<class/>'), ok('<class/>'));
      script(fake, 'class', ok('one', 's1'), ok('one', 's1'));
      const read = () =>
        bufferedMembers(fake.members, kept, fake.metadata).sources.class.read(
          { className: 'ZCL' },
          undefined,
        );
      await read();
      await read();
      assert.deepStrictEqual(fake.order, [
        'metadata -',
        'class -',
        'metadata -',
        'class -',
      ]);
    });

    it("a metadata failure: the source is read whole and answers, the class's entries dropped", async () => {
      const fake = fakes();
      const kept = buffer();
      script(
        fake,
        'metadata',
        ok('<class/>', 'm1'),
        failure(401),
        ok('<class/>', 'm1'),
      );
      script(fake, 'class', ok('one', 's1'), ok('one', 's1'), ok('one', 's1'));
      const read = () =>
        bufferedMembers(fake.members, kept, fake.metadata).sources.class.read(
          { className: 'ZCL' },
          undefined,
        );
      await read();
      const answered = await read();
      assert.equal(textOf(answered), 'one');
      await read();
      assert.deepStrictEqual(fake.order, [
        'metadata -',
        'class -',
        'metadata m1',
        'class -',
        'metadata -',
        'class -',
      ]);
    });

    it("a metadata failure and a source failure: the source's is returned, as without a buffer", async () => {
      const fake = fakes();
      script(fake, 'metadata', failure(401));
      script(fake, 'class', failure(404));
      const failed = await bufferedMembers(
        fake.members,
        buffer(),
        fake.metadata,
      ).sources.class.read({ className: 'ZCL' }, undefined);
      assert.ok(!failed.ok);
      assert.equal(failed.getError().message, 'status 404');
    });

    it("a source failure is returned as it is and drops the class's entries", async () => {
      const fake = fakes();
      const kept = buffer();
      script(
        fake,
        'metadata',
        ok('<class/>', 'm1'),
        ok('<class/>', 'm2'),
        ok('<class/>', 'm2'),
      );
      script(fake, 'class', ok('one', 's1'), failure(500), ok('two', 's2'));
      const read = () =>
        bufferedMembers(fake.members, kept, fake.metadata).sources.class.read(
          { className: 'ZCL' },
          undefined,
        );
      await read();
      const failed = await read();
      assert.ok(!failed.ok);
      assert.equal(failed.getError().message, 'status 500');
      await read();
      assert.deepStrictEqual(fake.order, [
        'metadata -',
        'class -',
        'metadata m1',
        'class -',
        'metadata -',
        'class -',
      ]);
    });
  });

  describe("a class's failure drops both its source and its outline", () => {
    /** Call 1 keeps the outline and the source on m1. */
    async function populated() {
      const fake = fakes();
      const kept = buffer();
      script(fake, 'metadata', ok('<class/>', 'm1'));
      script(fake, 'outline', ok('<outline/>'));
      script(fake, 'class', ok('one', 's1'));
      const first = bufferedMembers(fake.members, kept, fake.metadata);
      await first.outline.getObjectOutline('CLAS/OC', 'ZCL', {});
      await first.sources.class.read({ className: 'ZCL' }, undefined);
      return { fake, kept };
    }

    /**
     * After the failure, a source read sends its metadata unconditionally:
     * neither the source nor the outline (its fallback) is held; an outline
     * read in the same next call is read whole.
     */
    async function assertBothGone(fake: Fakes, kept: ReadBufferScope) {
      fake.order.splice(0);
      script(fake, 'metadata', ok('<class/>', 'm1'));
      script(fake, 'class', ok('one', 's1'));
      script(fake, 'outline', ok('<outline/>'));
      const next = bufferedMembers(fake.members, kept, fake.metadata);
      await next.sources.class.read({ className: 'ZCL' }, undefined);
      await next.outline.getObjectOutline('CLAS/OC', 'ZCL', {});
      assert.deepStrictEqual(fake.order, [
        'metadata -',
        'class -',
        'outline CLAS/OC ZCL',
      ]);
    }

    it('a metadata failure answered: the source read whole answers', async () => {
      const { fake, kept } = await populated();
      script(fake, 'metadata', failure(401));
      script(fake, 'class', ok('one', 's1'));
      const answered = await bufferedMembers(
        fake.members,
        kept,
        fake.metadata,
      ).sources.class.read({ className: 'ZCL' }, undefined);
      assert.equal(textOf(answered), 'one');
      await assertBothGone(fake, kept);
    });

    it('a source failure answered', async () => {
      const { fake, kept } = await populated();
      script(fake, 'metadata', ok('<class/>', 'm2'));
      script(fake, 'class', failure(500));
      const failed = await bufferedMembers(
        fake.members,
        kept,
        fake.metadata,
      ).sources.class.read({ className: 'ZCL' }, undefined);
      assert.ok(!failed.ok);
      await assertBothGone(fake, kept);
    });

    it('a metadata read that throws: the source read whole answers', async () => {
      const { fake, kept } = await populated();
      script(fake, 'metadata', throws(new Error('metadata socket')));
      script(fake, 'class', ok('one', 's1'));
      const answered = await bufferedMembers(
        fake.members,
        kept,
        fake.metadata,
      ).sources.class.read({ className: 'ZCL' }, undefined);
      assert.equal(textOf(answered), 'one');
      await assertBothGone(fake, kept);
    });

    it("a metadata read and a source read that throw: the source's throw, as it is", async () => {
      const { fake, kept } = await populated();
      const thrown = new Error('source socket');
      script(fake, 'metadata', throws(new Error('metadata socket')));
      script(fake, 'class', throws(thrown));
      await assert.rejects(
        bufferedMembers(fake.members, kept, fake.metadata).sources.class.read(
          { className: 'ZCL' },
          undefined,
        ),
        (error) => error === thrown,
      );
      await assertBothGone(fake, kept);
    });

    it('a source read that throws: rethrown as it is', async () => {
      const { fake, kept } = await populated();
      const thrown = new Error('source socket');
      script(fake, 'metadata', ok('<class/>', 'm2'));
      script(fake, 'class', throws(thrown));
      await assert.rejects(
        bufferedMembers(fake.members, kept, fake.metadata).sources.class.read(
          { className: 'ZCL' },
          undefined,
        ),
        (error) => error === thrown,
      );
      await assertBothGone(fake, kept);
    });

    it('a class 200 without a metadata ETag drops the source held', async () => {
      const { fake, kept } = await populated();
      script(fake, 'metadata', ok('<class/>'));
      script(fake, 'class', ok('two', 's2'));
      await bufferedMembers(
        fake.members,
        kept,
        fake.metadata,
      ).sources.class.read({ className: 'ZCL' }, undefined);
      fake.order.splice(0);
      // The outline still stands on m1, so the metadata is sent with it;
      // the source has nothing held and is read whole.
      script(fake, 'metadata', notModified('m1'));
      script(fake, 'class', ok('two', 's2'));
      await bufferedMembers(
        fake.members,
        kept,
        fake.metadata,
      ).sources.class.read({ className: 'ZCL' }, undefined);
      assert.deepStrictEqual(fake.order, ['metadata m1', 'class -']);
    });
  });

  it('a class read in two versions keeps two entries', async () => {
    const fake = fakes();
    const kept = buffer();
    script(
      fake,
      'metadata',
      ok('<class/>', 'm-active'),
      ok('<class/>', 'm-inactive'),
      notModified('m-active'),
      notModified('m-inactive'),
    );
    script(fake, 'class', ok('active', 's1'), ok('inactive', 's2'));
    const read = (version: AdtReadVersion) =>
      bufferedMembers(fake.members, kept, fake.metadata).sources.class.read(
        { className: 'ZCL' },
        version,
      );
    const active = await read('active');
    const inactive = await read('inactive');
    assert.equal(await read('active'), active);
    assert.equal(await read('inactive'), inactive);
    assert.deepStrictEqual(
      fake.calls.metadata?.map((call) => [call.version, call.ifNoneMatch]),
      [
        ['active', undefined],
        ['inactive', undefined],
        ['active', 'm-active'],
        ['inactive', 'm-inactive'],
      ],
    );
    assert.equal(fake.calls.class?.length, 2);
  });

  it('a change between metadata and source is caught next read', async () => {
    const fake = fakes();
    const kept = buffer();
    // The class changes after its metadata answered m1 and before its
    // source was read: the source is the new text, kept on m1.
    script(fake, 'metadata', ok('<class/>', 'm1'), ok('<class/>', 'm2'));
    script(fake, 'class', ok('changed', 's2'), ok('changed', 's2'));
    const read = () =>
      bufferedMembers(fake.members, kept, fake.metadata).sources.class.read(
        { className: 'ZCL' },
        undefined,
      );
    await read();
    const next = await read();
    assert.equal(textOf(next), 'changed');
    assert.deepStrictEqual(fake.order, [
      'metadata -',
      'class -',
      'metadata m1',
      'class -',
    ]);
  });

  it('one metadata request per class per call', async () => {
    const fake = fakes();
    const kept = buffer();
    script(fake, 'metadata', ok('<class/>', 'm1'), notModified('m1'));
    script(fake, 'class', ok('CLASS zcl.', 's1'));
    script(fake, 'outline', ok('<outline/>'));
    const call = async () => {
      const members = bufferedMembers(fake.members, kept, fake.metadata);
      const outline = await members.outline.getObjectOutline(
        'CLAS/OC',
        'ZCL',
        {},
      );
      const source = await members.sources.class.read(
        { className: 'ZCL' },
        undefined,
      );
      return { outline, source };
    };
    const first = await call();
    const second = await call();
    assert.equal(second.outline, first.outline);
    assert.equal(second.source, first.source);
    assert.deepStrictEqual(fake.order, [
      'metadata -',
      'outline CLAS/OC ZCL',
      'class -',
      'metadata m1',
    ]);
  });

  it('an outline standing on an older metadata ETag is read again', async () => {
    const fake = fakes();
    const kept = buffer();
    script(
      fake,
      'metadata',
      ok('<class/>', 'm1'),
      ok('<class/>', 'm2'),
      notModified('m2'),
    );
    script(fake, 'outline', ok('<old/>'), ok('<new/>'));
    script(fake, 'class', ok('one', 's1'), ok('two', 's2'));
    const members = () => bufferedMembers(fake.members, kept, fake.metadata);
    const first = members();
    await first.outline.getObjectOutline('CLAS/OC', 'ZCL', {});
    await first.sources.class.read({ className: 'ZCL' }, undefined);
    // The class changed: only the source is read in this call (kept on m2).
    await members().sources.class.read({ className: 'ZCL' }, undefined);
    // m2 is confirmed, but the outline stands on m1.
    const third = members();
    const outline = await third.outline.getObjectOutline('CLAS/OC', 'ZCL', {});
    await third.sources.class.read({ className: 'ZCL' }, undefined);
    assert.ok(outline.ok);
    assert.equal(outline.getResult().value, '<new/>');
    assert.deepStrictEqual(fake.order, [
      'metadata -',
      'outline CLAS/OC ZCL',
      'class -',
      'metadata m1',
      'class -',
      'metadata m2',
      'outline CLAS/OC ZCL',
    ]);
  });

  it("only a class's outline is kept", async () => {
    const fake = fakes();
    const kept = buffer();
    const types: AdtOutlineCode[] = ['PROG/P', 'PROG/I', 'FUGR/F', 'INTF/OI'];
    for (const _ of types) script(fake, 'outline', ok('<o/>'), ok('<o/>'));
    const members = bufferedMembers(fake.members, kept, fake.metadata);
    for (const type of types) {
      const first = await members.outline.getObjectOutline(type, 'ZOBJ', {});
      const second = await members.outline.getObjectOutline(type, 'ZOBJ', {});
      assert.notEqual(second, first);
    }
    assert.equal(fake.calls.metadata?.length, 0);
    assert.deepStrictEqual(
      fake.calls.outline?.map((call) => call.config),
      types.flatMap((type) => [
        { type, name: 'ZOBJ', options: {} },
        { type, name: 'ZOBJ', options: {} },
      ]),
    );
  });

  it('the bound drops the entry used longest ago', async () => {
    const fake = fakes();
    // 1 MB holds two texts of 200 000 characters (400 000 bytes each), not three.
    const kept = buffer(1);
    const text = 'x'.repeat(200_000);
    script(
      fake,
      'include',
      ok(text, 'a1'),
      ok(text, 'b1'),
      notModified('a1'),
      ok(text, 'c1'),
      notModified('a1'),
      ok(text, 'b2'),
    );
    const members = bufferedMembers(fake.members, kept, fake.metadata);
    const read = (includeName: string) =>
      members.sources.include.read({ includeName }, undefined);
    await read('A');
    await read('B');
    await read('A'); // A used last: B is now the one used longest ago
    await read('C'); // drops B
    await read('A');
    await read('B');
    assert.deepStrictEqual(
      fake.calls.include?.map((call) => call.ifNoneMatch),
      [undefined, undefined, 'a1', undefined, 'a1', undefined],
    );
  });

  it('a stored ATC result read from the buffer is the one used last', () => {
    // 1 MB holds two results with a note of 200 000 characters, not three.
    const kept = buffer(1);
    const result = (display_id: string) =>
      atcResultEntry({
        reading: {
          display_id,
          objects_with_findings: 0,
          by_priority: {},
          findings: [],
        },
        worklist_id: undefined,
        no_longer_reported: [],
        note: 'x'.repeat(200_000),
      });
    kept.keep('A', result('A'));
    kept.keep('B', result('B'));
    assert.notEqual(kept.atcResult('A'), undefined); // A used last
    kept.keep('C', result('C')); // drops B
    assert.notEqual(kept.atcResult('A'), undefined);
    assert.equal(kept.atcResult('B'), undefined);
  });

  it('an entry over the bound is not kept', async () => {
    const fake = fakes();
    const kept = buffer(1);
    // 524 289 characters are 1 048 578 bytes, two over the bound.
    const text = 'x'.repeat(524_289);
    script(
      fake,
      'program',
      ok('REPORT zsmall.', 's1'),
      ok(text, 'e1'),
      ok(text, 'e1'),
      notModified('s1'),
    );
    const members = bufferedMembers(fake.members, kept, fake.metadata);
    await members.sources.program.read({ programName: 'ZSMALL' }, undefined);
    await members.sources.program.read({ programName: 'ZBIG' }, undefined);
    await members.sources.program.read({ programName: 'ZBIG' }, undefined);
    // Nothing kept was dropped to make room for it.
    await members.sources.program.read({ programName: 'ZSMALL' }, undefined);
    assert.deepStrictEqual(
      fake.calls.program?.map((call) => call.ifNoneMatch),
      [undefined, undefined, undefined, 's1'],
    );
  });

  it('an entry within the bound is kept', async () => {
    const fake = fakes();
    const kept = buffer(1);
    // Its text, key, ETag and overhead together stay under 1 MB.
    const text = 'x'.repeat(524_288 - ENTRY_OVERHEAD_BYTES);
    script(fake, 'program', ok(text, 'e1'), notModified('e1'));
    const members = bufferedMembers(fake.members, kept, fake.metadata);
    await members.sources.program.read({ programName: 'ZBIG' }, undefined);
    await members.sources.program.read({ programName: 'ZBIG' }, undefined);
    assert.deepStrictEqual(
      fake.calls.program?.map((call) => call.ifNoneMatch),
      [undefined, 'e1'],
    );
  });

  it("the scope's prefix is weighed with the key", async () => {
    // Under the bound by some 600 bytes with a short scope key; a 1 000
    // character scope key adds 2 000 bytes of key and puts it over.
    const text = 'x'.repeat(524_288 - ENTRY_OVERHEAD_BYTES - 200);
    const sentWith = async (scopeKey: string) => {
      const fake = fakes();
      script(fake, 'program', ok(text, 'e1'), ok(text, 'e1'));
      const members = bufferedMembers(
        fake.members,
        new InstanceReadBuffer({ maxMegabytes: 1 }).scope(scopeKey),
        fake.metadata,
      );
      await members.sources.program.read({ programName: 'ZBIG' }, undefined);
      await members.sources.program.read({ programName: 'ZBIG' }, undefined);
      return fake.calls.program?.map((call) => call.ifNoneMatch);
    };
    assert.deepStrictEqual(await sentWith('a'), [undefined, 'e1']);
    assert.deepStrictEqual(await sentWith('i'.repeat(1_000)), [
      undefined,
      undefined,
    ]);
  });

  it('no entry weighs nothing: empty texts still reach the bound', async () => {
    const fake = fakes();
    const kept = buffer(1);
    // 1 MB / 256 bytes of overhead: fewer than 4 096 empty entries fit.
    const count = 4_096;
    for (let index = 0; index < count; index += 1)
      script(fake, 'include', ok('', `e${index}`));
    script(fake, 'include', ok('', 'e0'), notModified(`e${count - 1}`));
    const members = bufferedMembers(fake.members, kept, fake.metadata);
    const read = (index: number) =>
      members.sources.include.read({ includeName: `ZI${index}` }, undefined);
    for (let index = 0; index < count; index += 1) await read(index);
    await read(0);
    await read(count - 1);
    assert.deepStrictEqual(
      fake.calls.include?.slice(count).map((call) => call.ifNoneMatch),
      [undefined, `e${count - 1}`],
    );
  });

  it('without a bound the buffer keeps everything: nothing is evicted', async () => {
    const fake = fakes();
    const unbounded = new InstanceReadBuffer().scope('test-scope');
    // The same entries a 1 MB bound evicts (see the empty-texts case).
    const count = 4_096;
    for (let index = 0; index < count; index += 1)
      script(fake, 'include', ok('', `e${index}`));
    script(fake, 'include', notModified('e0'));
    const members = bufferedMembers(fake.members, unbounded, fake.metadata);
    const read = (index: number) =>
      members.sources.include.read({ includeName: `ZI${index}` }, undefined);
    for (let index = 0; index < count; index += 1) await read(index);
    await read(0);
    assert.equal(fake.calls.include?.at(-1)?.ifNoneMatch, 'e0');
  });

  it('an entry heavier than the former 64 MB default is kept without a bound', async () => {
    const fake = fakes();
    const unbounded = new InstanceReadBuffer().scope('test-scope');
    script(
      fake,
      'program', // 33.6 million characters weigh 67.2 MB: over 64 MB.
      ok('x'.repeat(33_600_000), 'e1'),
      notModified('e1'),
    );
    const members = bufferedMembers(fake.members, unbounded, fake.metadata);
    await members.sources.program.read({ programName: 'ZBIG' }, undefined);
    await members.sources.program.read({ programName: 'ZBIG' }, undefined);
    assert.deepStrictEqual(
      fake.calls.program?.map((call) => call.ifNoneMatch),
      [undefined, 'e1'],
    );
  });

  it('the maker: no settings and {} make unbounded buffers, a bound is checked, false makes none', () => {
    assert.ok(readBufferMaker(undefined)() instanceof InstanceReadBuffer);
    assert.ok(readBufferMaker({})() instanceof InstanceReadBuffer);
    assert.ok(
      readBufferMaker({ maxMegabytes: 8 })() instanceof InstanceReadBuffer,
    );
    assert.equal(readBufferMaker(false)(), false);
    assert.throws(() => readBufferMaker({ maxMegabytes: 0 }));
  });

  it('the constructor refuses 0, -1 and 1.5', () => {
    for (const maxMegabytes of [0, -1, 1.5, Number.NaN])
      assert.throws(() => new InstanceReadBuffer({ maxMegabytes }));
    assert.doesNotThrow(() => new InstanceReadBuffer({ maxMegabytes: 1 }));
  });
});

/** A class's metadata, outline and source over the real adt-clients members. */
const CLASS_SOURCE = 'CLASS zcl_buffered DEFINITION PUBLIC.\nENDCLASS.';
const CLASS_OUTLINE = '<abapsource:objectStructureElement/>';

describe('the buffer over the real members (analyzerMembersOn)', () => {
  it('two calls, two targets, one kept text', async () => {
    const kept = buffer();
    // Call 1 fills; calls 2 and 3 (other targets of the same class) each
    // send exactly one conditional request and use the kept answers.
    const connection = recordingConnection([
      { status: 200, data: '<class:abapClass/>', headers: { etag: 'm1' } },
      { status: 200, data: CLASS_OUTLINE },
      { status: 200, data: CLASS_SOURCE, headers: { etag: 's1' } },
      { status: 304, data: '', headers: { etag: 'm1' } },
      { status: 304, data: '', headers: { etag: 'm1' } },
    ]);
    const call = async () => {
      // As the analyzer does: the outline over one member set, the source
      // over another, both from the call's one factory.
      const factory = analyzerMembersOn('onprem', undefined, kept);
      const outline = await factory(connection).outline.getObjectOutline(
        'CLAS/OC',
        'ZCL_BUFFERED',
        {},
      );
      const source = await factory(connection).sources.class.read(
        { className: 'ZCL_BUFFERED' },
        undefined,
      );
      assert.ok(outline.ok && source.ok);
      return {
        outline: outline.getResult().value,
        source: source.getResult().value,
      };
    };
    const first = await call();
    const second = await call();
    const third = await call();
    assert.equal(first.outline, CLASS_OUTLINE);
    assert.equal(first.source.data, CLASS_SOURCE);
    assert.equal(second.source, first.source);
    assert.equal(third.source, first.source);
    assert.equal(third.outline, CLASS_OUTLINE);
    const sent = connection.requests.map((request) => [
      request.url,
      request.headers?.['If-None-Match'] ??
        request.headers?.['if-none-match'] ??
        '-',
    ]);
    assert.deepStrictEqual(sent, [
      ['/sap/bc/adt/oo/classes/zcl_buffered', '-'],
      ['/sap/bc/adt/oo/classes/zcl_buffered/objectstructure', '-'],
      ['/sap/bc/adt/oo/classes/zcl_buffered/source/main', '-'],
      ['/sap/bc/adt/oo/classes/zcl_buffered', 'm1'],
      ['/sap/bc/adt/oo/classes/zcl_buffered', 'm1'],
    ]);
  });

  it('without a buffer the members read whole, as today', async () => {
    const connection = recordingConnection([
      { status: 200, data: CLASS_SOURCE, headers: { etag: 's1' } },
      { status: 200, data: CLASS_SOURCE, headers: { etag: 's1' } },
    ]);
    const factory = analyzerMembersOn('cloud');
    await factory(connection).sources.class.read(
      { className: 'ZCL_BUFFERED' },
      undefined,
    );
    await factory(connection).sources.class.read(
      { className: 'ZCL_BUFFERED' },
      undefined,
    );
    assert.deepStrictEqual(
      connection.requests.map((request) => request.url),
      [
        '/sap/bc/adt/oo/classes/zcl_buffered/source/main',
        '/sap/bc/adt/oo/classes/zcl_buffered/source/main',
      ],
    );
    for (const request of connection.requests)
      assert.equal(request.headers?.['If-None-Match'], undefined);
  });
});

describe('a class SAP does not answer: the same answer with the buffer as without it', () => {
  /** An ADT exception document, as SAP answers a refused read. */
  const exception = (status: number) =>
    `<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionResourceNotFound"/><message lang="EN">status ${status}</message></exc:exception>`;

  /** A connection on premise that answers every request `status`. */
  const refusing = (status: number) => {
    const connection = recordingConnection(
      Array.from({ length: 8 }, () => ({
        status,
        statusText: 'refused',
        data: exception(status),
      })),
    );
    declareSystemKind(connection, 'onprem');
    return connection;
  };

  /**
   * What the shipped analyzer answers for the class, its outline and its
   * main part: over the members read whole, or through a fresh buffer.
   */
  async function answers(status: number, buffered: boolean) {
    const read = async () => {
      // Each analyzer call over a connection of its own: one refusal each.
      const connection = refusing(status);
      const members = buffered
        ? analyzerMembersOn('onprem', undefined, buffer())
        : analyzerMembersOn('onprem');
      const analyzer = shippedCodeAnalyzer(members, connection);
      const object = { type: 'CLAS/OC', name: 'ZCL_GONE' } as const;
      const source = await members(connection).sources.class.read(
        { className: 'ZCL_GONE' },
        'active',
      );
      return {
        source: source.ok ? 'ok' : source.getError(),
        outline: await analyzer.outline(object, { version: 'active' }),
        part: await analyzer.part(
          object,
          [{ address: { type: 'CLAS/OM', name: 'RUN' } }],
          { version: 'active' },
        ),
      };
    };
    return read();
  }

  for (const status of [404, 500])
    it(`${status}: the outline, the part and the source read answer as without a buffer`, async () => {
      const whole = await answers(status, false);
      const viaBuffer = await answers(status, true);
      assert.notEqual(whole.source, 'ok');
      assert.deepStrictEqual(viaBuffer, whole);
    });
});
