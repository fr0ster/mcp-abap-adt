import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  handleCallRfc,
  TOOL_DEFINITION,
} from '../../handlers/system/high/handleCallRfc';
import { noConnectionContext } from '../../lib/handlers/registry/expositionRegistry';

describe('CallRfc admission', () => {
  const saved = process.env.MCP_RFC_ALLOWED_FUNCTIONS;
  const input = { function_module: 'RFC_READ_TEXT', parameters: {} };

  afterEach(() => {
    if (saved === undefined) delete process.env.MCP_RFC_ALLOWED_FUNCTIONS;
    else process.env.MCP_RFC_ALLOWED_FUNCTIONS = saved;
  });

  it('rejects wildcard names and non-object parameters', () => {
    const { inputSchema } = TOOL_DEFINITION;
    assert.equal(
      inputSchema.safeParse({ ...input, function_module: 'RFC_*' }).success,
      false,
    );
    assert.equal(
      inputSchema.safeParse({ ...input, parameters: [] }).success,
      false,
    );
  });

  it('denies a module when the allowlist is absent or names only a pattern', async () => {
    delete process.env.MCP_RFC_ALLOWED_FUNCTIONS;
    const empty = await handleCallRfc(noConnectionContext(), input);
    process.env.MCP_RFC_ALLOWED_FUNCTIONS = 'RFC_*';
    const wildcard = await handleCallRfc(noConnectionContext(), input);

    assert.deepEqual(wildcard, empty);
    assert.deepEqual(empty.content?.[0]?.json, {
      error: 'native_rfc_function_denied',
      message: 'The function module is outside MCP_RFC_ALLOWED_FUNCTIONS.',
    });
  });

  it('requires a managed RFC destination even for an explicitly allowed module', async () => {
    process.env.MCP_RFC_ALLOWED_FUNCTIONS = 'STFC_CONNECTION, rfc_read_text';
    const reply = await handleCallRfc(noConnectionContext(), input);
    assert.deepEqual(reply.content?.[0]?.json, {
      error: 'native_rfc_required',
      message: 'Select an RFC destination for this MCP connection.',
    });
  });
});
