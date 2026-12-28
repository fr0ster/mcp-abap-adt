/**
 * The arguments a compact tool needs for one object type beyond its name
 * (#329, S6): each is named in the tool's description for that type, a call
 * without it is refused naming it before anything is sent, and a call with
 * it reaches the client.
 *
 * Each case runs the tool's own handler over a recording connection declared
 * the variant — real adt-clients code, no SAP.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { format } from 'node:util';
import {
  TOOL_DEFINITION as HandlerTest,
  handleHandlerTest,
} from '../../../compact-readonly-entries/src/handlers/handleHandlerTest';
import {
  TOOL_DEFINITION as HandlerWriteReads,
  handleHandlerWriteReads,
} from '../../../compact-readonly-entries/src/handlers/handleHandlerWriteReads';
import {
  handleValidateServiceBinding,
  TOOL_DEFINITION as ValidateServiceBinding,
} from '../../handlers/service_binding/high/handleValidateServiceBinding';
import type { ProjectionVariant } from '../../lib/adtProjections';
import { memberTokens } from '../../lib/compact/compactDescriptions';
import { defineTool, type HandlerContext } from '../../lib/handlers/interfaces';
import { resetSystemContextCache } from '../../lib/systemContext';
import { declareSystemKind } from '../../lib/systemKind';
import { assertRejects } from '../helpers/assertions';
import { holding } from '../helpers/heldLocks';
import { listedJson } from '../helpers/listedJson';
import { setSystemContext } from '../helpers/processSystemContext';
import { recordingConnection } from '../helpers/recordingConnection';

const VARIANTS: readonly ProjectionVariant[] = ['onprem', 'cloud'];

/** One object type of one tool, and the arguments it needs. */
interface Need {
  readonly tool: 'HandlerValidate';
  readonly objectType: string;
  /** The arguments the type needs, each with a value. */
  readonly needed: Readonly<Record<string, string>>;
  /** What else the call carries. */
  readonly rest: Readonly<Record<string, string>>;
  /** The token the description names the type and its arguments by. */
  readonly token: string;
  /** The refusal of a call without `missing`, the others given. */
  readonly refusal: (missing: string) => string;
  /**
   * The refusal of an argument given empty that HandlerWrite's contract
   * types as an enum: refused there, before the handler.
   */
  readonly emptyRefused?: Readonly<Record<string, string>>;
  /** The variants that offer the type; both when absent. */
  readonly variants?: readonly ProjectionVariant[];
}

const NEEDS: readonly Need[] = [
  {
    tool: 'HandlerValidate',
    objectType: 'BEHAVIOR_DEFINITION',
    needed: {
      package_name: 'ZPKG_A',
      description: 'A description',
      root_entity: 'ZI_ROOT_A',
      implementation_type: 'Managed',
    },
    rest: { object_name: 'ZBDEF_A' },
    token:
      'BEHAVIOR_DEFINITION(object_name*, package_name*, description*, root_entity*, implementation_type*)',
    refusal: (missing) =>
      `Behavior definition validation requires package_name, description, root_entity and implementation_type; missing: ${missing}`,
    emptyRefused: {
      implementation_type:
        'Input validation error: Invalid arguments for tool HandlerWrite: Invalid option: expected one of \\"Managed\\"|\\"Unmanaged\\"|\\"Abstract\\"|\\"Projection\\" at implementation_type',
    },
  },
  {
    tool: 'HandlerValidate',
    objectType: 'BEHAVIOR_IMPLEMENTATION',
    needed: { package_name: 'ZPKG_A' },
    rest: { object_name: 'ZBP_A', behavior_definition: 'ZBDEF_A' },
    token:
      'BEHAVIOR_IMPLEMENTATION(object_name*, package_name*, behavior_definition)',
    refusal: () => 'Behavior implementation validation requires package_name',
  },
  {
    tool: 'HandlerValidate',
    objectType: 'METADATA_EXTENSION',
    needed: { description: 'A description', package_name: 'ZPKG_A' },
    rest: { object_name: 'ZDDLX_A' },
    token: 'METADATA_EXTENSION(object_name*, description*, package_name*)',
    refusal: (missing) =>
      `Metadata extension validation requires description and package_name; missing: ${missing}`,
  },
  {
    tool: 'HandlerValidate',
    objectType: 'PROGRAM',
    needed: { package_name: 'ZPKG_A' },
    rest: { object_name: 'ZPROG_A' },
    token: 'PROGRAM(object_name*, package_name*)',
    refusal: (missing) =>
      `Program validation requires package_name; missing: ${missing}`,
    variants: ['onprem'],
  },
  {
    tool: 'HandlerValidate',
    objectType: 'INCLUDE',
    needed: { package_name: 'ZPKG_A' },
    rest: { object_name: 'ZINCL_A' },
    token: 'INCLUDE(object_name*, package_name*)',
    refusal: (missing) =>
      `Include validation requires package_name; missing: ${missing}`,
    variants: ['onprem'],
  },
  {
    tool: 'HandlerValidate',
    objectType: 'SERVICE_BINDING',
    needed: { package_name: 'ZPKG_A' },
    rest: { object_name: 'ZSRVB_A', service_definition_name: 'ZSRVD_A' },
    token:
      'SERVICE_BINDING(object_name*=service_binding_name*, service_definition_name*, package_name*)',
    refusal: () => 'package_name is required',
  },
];

/** HandlerWrite's reads, as the model's call reaches them: parsed with the group's contract first. */
const WRITE_READS = defineTool(HandlerWriteReads, handleHandlerWriteReads);

/** Each member table's entry: the model's call, parsed with the tool's schema first. */
const TOOLS = {
  HandlerValidate: {
    send: (context: HandlerContext, args: Record<string, string>) =>
      WRITE_READS.call(context, { action: 'validate', ...args }),
  },
} as const;

/** What the handler answered, thrown or returned, as text. */
function textOf(answered: unknown): string {
  return JSON.stringify(answered) ?? String(answered);
}

/** The requests one call issues on `variant`, and its answer. */
async function call(
  need: Need,
  variant: ProjectionVariant,
  args: Record<string, string>,
): Promise<{ requests: number; answered: string }> {
  process.env.SAP_SYSTEM_TYPE = variant;
  const connection = recordingConnection();
  declareSystemKind(connection, variant);
  const answered = await TOOLS[need.tool]
    .send(
      { connection, heldLocks: holding() },
      { object_type: need.objectType, ...args },
    )
    .catch((thrown: unknown) => ({ thrown: String(thrown) }));
  return { requests: connection.requests.length, answered: textOf(answered) };
}

describe('the arguments a compact tool needs for one object type', () => {
  const previous = process.env.SAP_SYSTEM_TYPE;

  beforeEach(() => {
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

  const offeredOn = (variant: ProjectionVariant) =>
    NEEDS.filter((need) => (need.variants ?? VARIANTS).includes(variant));

  const cases = VARIANTS.flatMap((variant) =>
    offeredOn(variant).map(
      (need) => [need.tool, need.objectType, variant, need] as const,
    ),
  );

  for (const [_tool, _type, variant, need] of cases) {
    it(
      format(
        '%s %s on %s: the member table names the arguments',
        _tool,
        _type,
        variant,
      ),
      () => {
        assert.ok(memberTokens(need.tool, variant).includes(need.token));
      },
    );
  }

  for (const [_tool, _type, variant, need] of cases) {
    it(
      format(
        '%s %s on %s: with its arguments the call reaches the client',
        _tool,
        _type,
        variant,
      ),
      async () => {
        const { requests } = await call(need, variant, {
          ...need.rest,
          ...need.needed,
        });
        assert.ok(requests > 0);
      },
    );
  }

  const missing = VARIANTS.flatMap((variant) =>
    offeredOn(variant).flatMap((need) =>
      Object.keys(need.needed).map(
        (argument) =>
          [need.tool, need.objectType, argument, variant, need] as const,
      ),
    ),
  );

  for (const [_tool, _type, argument, variant, need] of missing) {
    it(
      format(
        '%s %s without %s on %s: refused naming it, nothing sent',
        _tool,
        _type,
        argument,
        variant,
      ),
      async () => {
        const given = Object.fromEntries(
          Object.entries(need.needed).filter(([name]) => name !== argument),
        );
        for (const absent of [given, { ...given, [argument]: '' }]) {
          const { requests, answered } = await call(need, variant, {
            ...need.rest,
            ...absent,
          });
          const contracted =
            absent[argument] === '' ? need.emptyRefused?.[argument] : undefined;
          if (contracted === undefined) {
            assert.ok(answered.includes(need.refusal(argument)));
            assert.ok(answered.includes('"isError":true'));
          } else {
            assert.ok(answered.includes(contracted), answered);
          }
          assert.equal(requests, 0);
        }
      },
    );
  }
});

/**
 * The table type's validation and check: one request each, on both variants,
 * named in the descriptions.
 */
describe('HandlerWrite validate and HandlerTest syntax take a table type', () => {
  const previous = process.env.SAP_SYSTEM_TYPE;

  afterEach(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });

  for (const variant of VARIANTS) {
    it(format('on %s: one validation request', variant), async () => {
      process.env.SAP_SYSTEM_TYPE = variant;
      const connection = recordingConnection();
      declareSystemKind(connection, variant);
      assert.ok(
        memberTokens('HandlerValidate', variant).includes(
          'TABLE_TYPE(object_name*, description)',
        ),
      );
      await WRITE_READS.call(
        { connection },
        {
          action: 'validate',
          object_type: 'TABLE_TYPE',
          object_name: 'ZTTYP_A',
        },
      );
      assert.equal(connection.requests.length, 1);
      assert.ok(
        JSON.stringify(connection.requests[0])
          .toLowerCase()
          .includes('tabletype'),
      );
    });
  }

  for (const variant of VARIANTS) {
    it(format('on %s: one check request', variant), async () => {
      process.env.SAP_SYSTEM_TYPE = variant;
      const connection = recordingConnection();
      declareSystemKind(connection, variant);
      assert.ok(
        HandlerTest.variants[variant].inputSchema.safeParse({
          action: 'syntax',
          object_type: 'TABLE_TYPE',
          object_name: 'ZTTYP_A',
        }).success,
      );
      await handleHandlerTest(
        { connection },
        { action: 'syntax', object_type: 'TABLE_TYPE', object_name: 'ZTTYP_A' },
      );
      assert.equal(connection.requests.length, 1);
      assert.ok(
        JSON.stringify(connection.requests[0])
          .toLowerCase()
          .includes('/sap/bc/adt/ddic/tabletypes/zttyp_a'),
      );
    });
  }
});

/**
 * ValidateServiceBinding, the full tool the compact SERVICE_BINDING
 * validation serves: its schema requires `package_name` (the next major), and
 * a call without it is refused naming it, nothing sent.
 */
describe('ValidateServiceBinding requires package_name', () => {
  it('the schema requires it', () => {
    assert.ok(
      listedJson(ValidateServiceBinding.inputSchema).required?.includes(
        'package_name',
      ),
    );
  });

  it('a call without it is refused at the schema, naming it, nothing sent', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    const refused = assertRejects(
      defineTool(ValidateServiceBinding, handleValidateServiceBinding).call(
        { connection },
        {
          service_binding_name: 'ZSRVB_A',
          service_definition_name: 'ZSRVD_A',
        },
      ),
      'Invalid arguments for tool ValidateServiceBinding: Invalid input: expected string, received undefined at package_name',
    );
    await refused;
    assert.deepStrictEqual(connection.requests, []);
  });

  for (const absent of [{ package_name: '' }, { package_name: '  ' }]) {
    it(
      format('a call with %j is refused naming it, nothing sent', absent),
      async () => {
        const connection = recordingConnection();
        declareSystemKind(connection, 'onprem');
        const answered = await handleValidateServiceBinding(
          { connection },
          {
            service_binding_name: 'ZSRVB_A',
            service_definition_name: 'ZSRVD_A',
            ...absent,
          },
        );
        assert.ok(textOf(answered).includes('package_name is required'));
        assert.equal(answered.isError, true);
        assert.deepStrictEqual(connection.requests, []);
      },
    );
  }

  it('a call with it reaches the client', async () => {
    const connection = recordingConnection();
    declareSystemKind(connection, 'onprem');
    await handleValidateServiceBinding(
      { connection },
      {
        service_binding_name: 'ZSRVB_A',
        service_definition_name: 'ZSRVD_A',
        package_name: 'ZPKG_A',
      },
    );
    assert.ok(connection.requests.length > 0);
  });
});

/**
 * HandlerWrite validate's SERVICE_BINDING branch hands its arguments to
 * ValidateServiceBinding's handler, which refuses a missing one in a fixed
 * order: the binding's name, the service definition, the package. Through the
 * tool's entry, as the model's call: each refusal names its argument, in that
 * order, and nothing is sent.
 */
describe('HandlerWrite validate SERVICE_BINDING: the callee’s refusals, in its order', () => {
  const cases: ReadonlyArray<
    readonly [string, Readonly<Record<string, string>>, string]
  > = [
    [
      'object_name empty',
      { object_name: '' },
      'service_binding_name is required',
    ],
    [
      'object_name empty, the definition given',
      { object_name: '', service_definition_name: 'ZSRVD_A' },
      'service_binding_name is required',
    ],
    [
      'service_definition_name absent',
      { object_name: 'ZSRVB_A', package_name: 'ZPKG_A' },
      'service_definition_name is required',
    ],
    [
      'service_definition_name empty',
      {
        object_name: 'ZSRVB_A',
        service_definition_name: '',
        package_name: 'ZPKG_A',
      },
      'service_definition_name is required',
    ],
    [
      'package_name absent',
      { object_name: 'ZSRVB_A', service_definition_name: 'ZSRVD_A' },
      'package_name is required',
    ],
    [
      'package_name empty',
      {
        object_name: 'ZSRVB_A',
        service_definition_name: 'ZSRVD_A',
        package_name: '',
      },
      'package_name is required',
    ],
    [
      'package_name blank',
      {
        object_name: 'ZSRVB_A',
        service_definition_name: 'ZSRVD_A',
        package_name: '  ',
      },
      'package_name is required',
    ],
    [
      'the definition and the package both absent',
      { object_name: 'ZSRVB_A' },
      'service_definition_name is required',
    ],
  ];

  for (const [_case, given, words] of cases) {
    it(format('%s: refused, nothing sent', _case), async () => {
      process.env.SAP_SYSTEM_TYPE = 'onprem';
      const connection = recordingConnection();
      declareSystemKind(connection, 'onprem');
      const answered = await WRITE_READS.call(
        { connection },
        { action: 'validate', object_type: 'SERVICE_BINDING', ...given },
      );
      assert.ok(textOf(answered).includes(words));
      assert.ok(textOf(answered).includes('"isError":true'));
      assert.deepStrictEqual(connection.requests, []);
    });
  }
});
