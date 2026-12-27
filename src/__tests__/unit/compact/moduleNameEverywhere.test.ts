/**
 * One name for a function module in every compact tool (SC2; review 3, I3):
 * the module alone in `object_name`, its function group in `parent_name`.
 * HandlerWrite's `activate` (single form and list item) and `update` with
 * `part: edits`, and HandlerTest's `syntax`, refuse `GROUP|MODULE` before
 * anything is sent, as the routed actions and HandlerRead do. Each case runs
 * the tool's own handler over a recording connection; the module named alone
 * with its group in `parent_name` reaches the connection.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  TOOL_DEFINITION as HandlerWrite,
  handleHandlerWrite,
} from '../../../../compact-modify/src/handlers/handleHandlerWrite';
import {
  TOOL_DEFINITION as HandlerTest,
  handleHandlerTest,
} from '../../../../compact-readonly-entries/src/handlers/handleHandlerTest';
import { MODULE_ALONE_WORDS } from '../../../lib/compact/write/arguments';
import { defineTool } from '../../../lib/handlers/interfaces';
import { resetSystemContextCache } from '../../../lib/systemContext';
import { declareSystemKind } from '../../../lib/systemKind';
import { holding } from '../../helpers/heldLocks';
import { setSystemContext } from '../../helpers/processSystemContext';
import { recordingConnection } from '../../helpers/recordingConnection';

const TOOLS = {
  HandlerWrite: defineTool(HandlerWrite, handleHandlerWrite),
  HandlerTest: defineTool(HandlerTest, handleHandlerTest),
} as const;

/** The requests one call issues on onprem, and its answer as text. */
async function call(
  tool: keyof typeof TOOLS,
  args: Record<string, unknown>,
): Promise<{ requests: number; answered: string }> {
  const connection = recordingConnection();
  declareSystemKind(connection, 'onprem');
  const answered = await TOOLS[tool]
    .call({ connection, heldLocks: holding() }, args)
    .catch((thrown: unknown) => ({ thrown: String(thrown) }));
  return {
    requests: connection.requests.length,
    answered: JSON.stringify(answered),
  };
}

const JOINED = 'ZFG|Z_FM';

const REFUSED: readonly {
  readonly title: string;
  readonly tool: keyof typeof TOOLS;
  readonly args: Record<string, unknown>;
}[] = [
  {
    title: 'HandlerWrite activate, single form by object_type',
    tool: 'HandlerWrite',
    args: {
      action: 'activate',
      object_type: 'FUNCTION_MODULE',
      object_name: JOINED,
    },
  },
  {
    title: 'HandlerWrite activate, single form by object_adt_type',
    tool: 'HandlerWrite',
    args: {
      action: 'activate',
      object_adt_type: 'FUGR/FF',
      object_name: JOINED,
    },
  },
  {
    title: 'HandlerWrite activate, a list item',
    tool: 'HandlerWrite',
    args: {
      action: 'activate',
      objects: [
        { object_name: 'ZCL_A', object_adt_type: 'CLAS/OC' },
        { object_name: JOINED, object_adt_type: 'FUGR/FF' },
      ],
    },
  },
  {
    title: 'HandlerWrite update part edits',
    tool: 'HandlerWrite',
    args: {
      action: 'update',
      part: 'edits',
      object_type: 'FUNCTION_MODULE',
      object_name: JOINED,
      lock_handle: 'H',
      source_hash: 'S',
      edits: [{ relative_to: 'include', diff: '@@ -1 +1 @@\n-a\n+b\n' }],
    },
  },
  {
    title: 'HandlerTest syntax',
    tool: 'HandlerTest',
    args: {
      action: 'syntax',
      object_type: 'FUNCTION_MODULE',
      object_name: JOINED,
    },
  },
];

describe('a function module by one name in every compact tool (SC2)', () => {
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

  for (const refused of REFUSED) {
    it(`${refused.title}: GROUP|MODULE is refused, nothing sent`, async () => {
      const { requests, answered } = await call(refused.tool, refused.args);
      assert.ok(answered.includes(MODULE_ALONE_WORDS), answered);
      assert.equal(requests, 0, answered);
    });
  }

  it('HandlerWrite activate: the module with its group in parent_name is sent', async () => {
    const { requests, answered } = await call('HandlerWrite', {
      action: 'activate',
      object_type: 'FUNCTION_MODULE',
      object_name: 'Z_FM',
      parent_name: 'ZFG',
    });
    assert.ok(!answered.includes(MODULE_ALONE_WORDS), answered);
    assert.ok(requests > 0, answered);
  });

  it('HandlerTest syntax: the module with its group in parent_name is sent', async () => {
    const { requests, answered } = await call('HandlerTest', {
      action: 'syntax',
      object_type: 'FUNCTION_MODULE',
      object_name: 'Z_FM',
      parent_name: 'ZFG',
    });
    assert.ok(!answered.includes(MODULE_ALONE_WORDS), answered);
    assert.ok(requests > 0, answered);
  });
});
