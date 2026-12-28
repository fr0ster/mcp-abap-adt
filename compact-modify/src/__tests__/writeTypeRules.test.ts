/**
 * HandlerWrite's rules of an object write by its type (`writeTypeIssues`):
 * what the create, update and delete routes checked with their own schemas
 * before HandlerWrite called the targets directly (T23b step 4). Each
 * refusal is at its argument, in the §12 words or the fixed words of the
 * rule, before anything is sent. The answer's detail is terse unless the call
 * asks otherwise, as the routes' schemas defaulted it: every target reads an
 * absent detail as terse.
 *
 * Over a recording connection: real adt-clients code, no SAP.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import { callWrite } from '../../../src/__tests__/helpers/handlerWriteCalls';
import { holding } from '../../../src/__tests__/helpers/heldLocks';
import { setSystemContext } from '../../../src/__tests__/helpers/processSystemContext';
import { recordingConnection } from '../../../src/__tests__/helpers/recordingConnection';
import { handleCreateOnly } from '../../../src/handlers/common/low/handleCreateOnly';
import { resetSystemContextCache } from '../../../src/lib/systemContext';
import { declareSystemKind } from '../../../src/lib/systemKind';

const HANDLE = 'LOCK_HANDLE_PLACEHOLDER';
const REFUSED =
  'Input validation error: Invalid arguments for tool HandlerWrite: ';

const previous = process.env.SAP_SYSTEM_TYPE;

beforeEach(() => {
  process.env.SAP_SYSTEM_TYPE = 'onprem';
  setSystemContext({
    masterSystem: 'SYSTEM_PLACEHOLDER',
    responsible: 'USER_PLACEHOLDER',
  });
});

afterEach(() => {
  resetSystemContextCache();
  if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
  else process.env.SAP_SYSTEM_TYPE = previous;
});

function system() {
  const connection = recordingConnection();
  declareSystemKind(connection, 'onprem');
  const context: HandlerContext = {
    connection,
    logger: undefined,
    heldLocks: holding(HANDLE),
  };
  return { connection, context };
}

const textOf = (answer: { content?: ReadonlyArray<{ text?: string }> }) =>
  answer.content?.map((part) => part.text ?? '').join('') ?? '';

describe('HandlerWrite update: lock_handle is required but for the message types', () => {
  it('a class without lock_handle: refused at lock_handle, nothing sent', async () => {
    const { connection, context } = system();
    const answer = await callWrite('update', context, {
      object_type: 'CLASS',
      class_name: 'ZCL_A',
      source_code: 'source text',
    });
    assert.equal(answer.isError, true);
    assert.equal(
      textOf(answer),
      `${REFUSED}lock_handle is required for update at lock_handle`,
    );
    assert.deepStrictEqual(connection.requests, []);
  });

  it('a message class without lock_handle: not refused for it (its core tool locks)', async () => {
    const { context } = system();
    const answer = await callWrite('update', context, {
      object_type: 'MESSAGE_CLASS',
      message_class_name: 'ZMC_A',
      description: 'A class',
    });
    assert.ok(!textOf(answer).includes('lock_handle is required'));
  });
});

describe('HandlerWrite update: the fields part edits alone takes', () => {
  for (const [field, value] of [
    ['source_hash', 'HASH'],
    ['version', 'active'],
  ] as const) {
    it(`${field} on a whole update: refused at it, nothing sent`, async () => {
      const { connection, context } = system();
      const answer = await callWrite('update', context, {
        object_type: 'CLASS',
        class_name: 'ZCL_A',
        source_code: 'source text',
        lock_handle: HANDLE,
        [field]: value,
      });
      assert.equal(answer.isError, true);
      assert.equal(
        textOf(answer),
        `${REFUSED}${field} is taken by update with part edits alone at ${field}`,
      );
      assert.deepStrictEqual(connection.requests, []);
    });
  }

  it('refused alone: a field the type does not take, and a missing lock_handle, are not named beside it', async () => {
    const { connection, context } = system();
    const answer = await callWrite('update', context, {
      object_type: 'CLASS',
      class_name: 'ZCL_A',
      source_code: 'source text',
      data_class: 'APPL1',
      source_hash: 'HASH',
    });
    assert.equal(
      textOf(answer),
      `${REFUSED}source_hash is taken by update with part edits alone at source_hash`,
    );
    assert.deepStrictEqual(connection.requests, []);
  });
});

describe('HandlerWrite update and delete: a field another type takes', () => {
  it('update: data_class on a class, refused at it naming the type, nothing sent', async () => {
    const { connection, context } = system();
    const answer = await callWrite('update', context, {
      object_type: 'CLASS',
      class_name: 'ZCL_A',
      source_code: 'source text',
      data_class: 'APPL1',
      lock_handle: HANDLE,
    });
    assert.equal(answer.isError, true);
    assert.ok(textOf(answer).startsWith(REFUSED), textOf(answer));
    assert.ok(
      textOf(answer).includes('data_class is not an argument of object_type'),
      textOf(answer),
    );
    assert.ok(textOf(answer).endsWith(' at data_class'), textOf(answer));
    assert.deepStrictEqual(connection.requests, []);
  });

  it('delete: lock_handle on a class (deleted by the deletion request), refused at it, nothing sent', async () => {
    const { connection, context } = system();
    const answer = await callWrite('delete', context, {
      object_type: 'CLASS',
      class_name: 'ZCL_A',
      lock_handle: HANDLE,
    });
    assert.equal(answer.isError, true);
    assert.ok(
      textOf(answer).includes('lock_handle is not an argument of object_type'),
      textOf(answer),
    );
    assert.ok(textOf(answer).endsWith(' at lock_handle'), textOf(answer));
    assert.deepStrictEqual(connection.requests, []);
  });
});

describe('HandlerWrite create: the answer is terse unless detail asks otherwise', () => {
  const args = {
    object_type: 'PACKAGE',
    package_name: 'ZPKG_A',
    description: 'A package',
    transport_layer: 'ZLAYER',
  } as const;

  it('without detail: the target’s answer at detail terse, not at full', async () => {
    const through = await callWrite('create', system().context, args);
    const terse = await handleCreateOnly(system().context, {
      ...args,
      detail: 'terse',
    } as never);
    const full = await handleCreateOnly(system().context, {
      ...args,
      detail: 'full',
    } as never);
    assert.notEqual(through.isError, true, textOf(through));
    assert.notEqual(textOf(terse), textOf(full));
    assert.equal(textOf(through), textOf(terse));
  });
});
