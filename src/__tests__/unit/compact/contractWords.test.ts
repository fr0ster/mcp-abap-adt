/**
 * The words the compact contract (spec §12.3) refuses arguments in, read
 * from a contract tool's parse (`contractSchema`): a name no open action
 * declares, a field foreign to the called action, a field it needs —
 * whether only it needs it or every open action does — and the host's
 * `state_handle` on top (`withStateHandle`), which the contract leaves to
 * the host.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handlerSessionDefinition } from '../../../lib/compact/session/handleHandlerSession';
import {
  compactTransportSchema,
  handlerTransportDefinition,
} from '../../../lib/compact/transportGroup';
import { withStateHandle } from '../../../lib/state/stateHandleArgument';

const refusals = (
  schema: {
    safeParse(value: unknown): { error?: { issues: { message: string }[] } };
  },
  args: Record<string, unknown>,
): string[] => schema.safeParse(args).error?.issues.map((i) => i.message) ?? [];

describe('the compact contract refuses in §12.3 words', () => {
  it('a name no action declares: `<field> is not an argument of <tool>`, never dropped', () => {
    assert.deepStrictEqual(
      refusals(compactTransportSchema, {
        action: 'sort_and_compress',
        transport_number: 'E19K900001',
        no_such_field: 1,
      }),
      ['no_such_field is not an argument of HandlerTransport'],
    );
  });

  it('a field another action takes: `<field> is not an argument of action <action>`', () => {
    assert.deepStrictEqual(
      refusals(compactTransportSchema, {
        action: 'sort_and_compress',
        transport_number: 'E19K900001',
        description: 'x',
      }),
      ['description is not an argument of action sort_and_compress'],
    );
  });

  it('a field only the called action needs: `<field> is required for <action>`', () => {
    assert.deepStrictEqual(
      refusals(compactTransportSchema, { action: 'sort_and_compress' }),
      ['transport_number is required for sort_and_compress'],
    );
  });

  it('a field every open action needs is refused in the same words, not zod’s', () => {
    const narrowed = handlerTransportDefinition(['create_request']).inputSchema;
    assert.deepStrictEqual(refusals(narrowed, { action: 'create_request' }), [
      'description is required for create_request',
    ]);
  });

  it('the host’s state_handle on a tool that declares none is taken, the contract still judges the rest', () => {
    const transport = withStateHandle(compactTransportSchema);
    assert.deepStrictEqual(
      refusals(transport, {
        action: 'sort_and_compress',
        transport_number: 'E19K900001',
        state_handle: 'h',
      }),
      [],
    );
    assert.deepStrictEqual(
      refusals(transport, { action: 'sort_and_compress', state_handle: 'h' }),
      ['transport_number is required for sort_and_compress'],
    );
    const session = withStateHandle(
      handlerSessionDefinition(['open', 'close']).inputSchema,
    );
    assert.deepStrictEqual(
      refusals(session, { action: 'close', state_handle: 'h' }),
      [],
    );
  });
});
