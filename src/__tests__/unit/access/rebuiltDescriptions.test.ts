/**
 * The nine fixed-enum compact tools whose definitions the deny list
 * rebuilds from a member set (`HandlerBatch`, `HandlerDebugBatch`,
 * `HandlerSession`, `HandlerDebugSession`, `HandlerDebugStep`,
 * `HandlerDebugBreakpoints`, `HandlerDebugMaintain`, `HandlerGetData`,
 * `HandlerSystem` — its on-premise rebuild): rebuilt with every value
 * present (`NARROWINGS`), each tool's description, every property's
 * description and every enum are the base definition's.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TOOL_DEFINITION as getData } from '../../../../compact-readonly-entries/src/handlers/handleHandlerGetData';
import { TOOL_DEFINITION as system } from '../../../../compact-readonly-entries/src/handlers/handleHandlerSystem';
import { NARROWINGS } from '../../../lib/access/narrowing';
import { TOOL_DEFINITION as batch } from '../../../lib/compact/batch/handleHandlerBatch';
import { TOOL_DEFINITION as debugBatch } from '../../../lib/compact/debug/handleHandlerDebugBatch';
import { TOOL_DEFINITION as debugBreakpoints } from '../../../lib/compact/debug/handleHandlerDebugBreakpoints';
import { TOOL_DEFINITION as debugMaintain } from '../../../lib/compact/debug/handleHandlerDebugMaintain';
import { TOOL_DEFINITION as debugSession } from '../../../lib/compact/debug/handleHandlerDebugSession';
import { TOOL_DEFINITION as debugStep } from '../../../lib/compact/debug/handleHandlerDebugStep';
import {
  handlerSessionTool,
  SESSION_ACTIONS,
} from '../../../lib/compact/session/handleHandlerSession';
import type { ToolDefinition } from '../../../lib/handlers/interfaces';
import { type JsonSchema, listedJson } from '../../helpers/listedJson';

const DEFINITIONS: readonly ToolDefinition[] = [
  batch,
  debugBatch,
  handlerSessionTool(SESSION_ACTIONS),
  debugSession,
  debugStep,
  debugBreakpoints,
  debugMaintain,
  getData,
  system,
];

/** Every description and enum under `node`, by its dotted path. */
function texts(
  node: JsonSchema,
  at: string,
  into: Record<string, unknown>,
): Record<string, unknown> {
  if (node.description !== undefined)
    into[`${at}.description`] = node.description;
  if (node.enum !== undefined) into[`${at}.enum`] = node.enum;
  for (const [key, child] of Object.entries(node.properties ?? {})) {
    if (typeof child !== 'boolean') texts(child, `${at}.${key}`, into);
  }
  const items = node.items;
  if (
    items !== undefined &&
    typeof items !== 'boolean' &&
    !Array.isArray(items)
  ) {
    texts(items, `${at}[]`, into);
  }
  return into;
}

/** What a definition states, as the comparison reads it. */
function stated(
  definition: Pick<ToolDefinition, 'description' | 'inputSchema'>,
): Record<string, unknown> {
  return texts(listedJson(definition.inputSchema), 'inputSchema', {
    description: definition.description,
  });
}

/** `definition` rebuilt by its narrowing with every value present, on premise. */
function rebuilt(definition: ToolDefinition) {
  const narrowing = NARROWINGS.get(definition.name);
  assert.ok(narrowing !== undefined, `${definition.name} has no narrowing`);
  return narrowing.definition('onprem', narrowing.values('onprem'), undefined);
}

describe('the nine rebuilt definitions with every value present', () => {
  for (const definition of DEFINITIONS) {
    it(`${definition.name} states what the base states`, () => {
      assert.deepEqual(stated(rebuilt(definition)), stated(definition));
    });
  }
});
