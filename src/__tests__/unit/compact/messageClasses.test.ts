import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { compactToolSet } from '../../../../compact/src/launcher';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { withoutDenied } from '../../../lib/access/withoutDenied';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { withStateHandle } from '../../../lib/state/stateHandleArgument';
import { resetSystemContextCache } from '../../../lib/systemContext';
import {
  type AbapSystemKind,
  declareSystemKind,
} from '../../../lib/systemKind';
import { fullToolSet, type ToolSet } from '../../../lib/toolSet';
import { listedJson } from '../../helpers/listedJson';
import { silentLogger } from '../../helpers/lowToCompact';
import { setSystemContext } from '../../helpers/processSystemContext';
import { recordingConnection } from '../../helpers/recordingConnection';

const MESSAGE_CLASS_XML =
  '<mc:messageClass adtcore:name="ZMY_MSGS" adtcore:type="MSAG/N" ' +
  'adtcore:description="Original description" xmlns:mc="http://www.sap.com/adt/MessageClass" ' +
  'xmlns:adtcore="http://www.sap.com/adt/core">' +
  '<mc:messages mc:msgno="001" mc:msgtext="Hello &amp;1" mc:selfexplainatory="true"/>' +
  '<mc:messages mc:msgno="002" mc:msgtext="Keep this message"/>' +
  '</mc:messageClass>';
const deletionCheck =
  '<del:checkResponse xmlns:del="http://www.sap.com/adt/deletion" xmlns:adtcore="http://www.sap.com/adt/core">' +
  '<del:object del:isDeletable="true" adtcore:name="ZMY_MSGS"/></del:checkResponse>';
const deletionResult =
  '<del:deletionResult xmlns:del="http://www.sap.com/adt/deletion" xmlns:adtcore="http://www.sap.com/adt/core">' +
  '<del:object del:isDeleted="true" adtcore:name="ZMY_MSGS"/></del:deletionResult>';
const parent = { message_class_name: 'zmy_msgs' };
const message = { ...parent, msgno: '001' };
const write = { ...message, msgtext: 'Replacement &1', self_explanatory: true };
const metadata = { part: 'metadata' };

/** A read's arguments as HandlerRead names them: the class, or the message in its class. */
function readArgsOf(args: Readonly<Record<string, unknown>>) {
  const { message_class_name, msgno, ...rest } = args;
  return msgno === undefined
    ? { ...rest, object_name: message_class_name }
    : { ...rest, parent_name: message_class_name, object_name: msgno };
}
/** HandlerWrite's names: a class by object_name, a message by its number under the class. */
const writeClass = { object_name: 'zmy_msgs' };
const writeMessage = { object_name: '001', parent_name: 'zmy_msgs' };
const writeText = { msgtext: 'Replacement &1', self_explanatory: true };
const writeOfClassArgs = { object_type: 'MESSAGE_CLASS', ...writeClass };

/**
 * A core call's arguments as HandlerWrite takes them: the action its core
 * tool names, the class or the message number as object_name, the class a
 * message is in as parent_name.
 */
function asWrite(
  core: string,
  args: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const { message_class_name, msgno, ...rest } = args;
  const action = core.startsWith('Create')
    ? 'create'
    : core.startsWith('Update')
      ? 'update'
      : 'delete';
  return {
    action,
    ...rest,
    ...(msgno === undefined
      ? { object_name: message_class_name }
      : { object_name: msgno, parent_name: message_class_name }),
  };
}
const methods = {
  read: ['GET'],
  create: ['POST'],
  updateClass: ['GET', 'POST', 'PUT', 'POST'],
  deleteClass: ['POST', 'POST'],
  writeMessage: ['GET', 'POST', 'POST', 'PUT', 'POST', 'POST'],
};

const cases = [
  [
    'HandlerRead',
    'GetMessageClass',
    'MESSAGE_CLASS',
    parent,
    metadata,
    [MESSAGE_CLASS_XML],
    methods.read,
  ],
  [
    'HandlerRead',
    'GetMessageClassMessage',
    'MESSAGE_CLASS_MESSAGE',
    { ...message, detail: 'full' },
    metadata,
    [MESSAGE_CLASS_XML],
    methods.read,
  ],
  [
    'HandlerWrite',
    'CreateMessageClass',
    'MESSAGE_CLASS',
    { ...parent, package_name: '$TMP', master_language: 'EN' },
    {},
    [],
    methods.create,
  ],
  [
    'HandlerWrite',
    'CreateMessageClassMessage',
    'MESSAGE_CLASS_MESSAGE',
    { ...write, msgno: '003' },
    {},
    [MESSAGE_CLASS_XML],
    methods.writeMessage,
  ],
  [
    'HandlerWrite',
    'UpdateMessageClass',
    'MESSAGE_CLASS',
    { ...parent, description: 'Revised class description', detail: 'full' },
    {},
    [MESSAGE_CLASS_XML],
    methods.updateClass,
  ],
  [
    'HandlerWrite',
    'UpdateMessageClassMessage',
    'MESSAGE_CLASS_MESSAGE',
    write,
    {},
    [MESSAGE_CLASS_XML],
    methods.writeMessage,
  ],
  [
    'HandlerWrite',
    'DeleteMessageClass',
    'MESSAGE_CLASS',
    parent,
    {},
    [deletionCheck, deletionResult],
    methods.deleteClass,
  ],
  [
    'HandlerWrite',
    'DeleteMessageClassMessage',
    'MESSAGE_CLASS_MESSAGE',
    message,
    {},
    [MESSAGE_CLASS_XML],
    methods.writeMessage,
  ],
] as const;

function groupsOf(set: ToolSet) {
  return set.groups(noConnectionContext(), 'stdio', { dataTools: false });
}

function entriesOf(set: ToolSet) {
  return groupsOf(set).flatMap((group) => group.getHandlers());
}

function toolOf(set: ToolSet, name: string) {
  const entry = entriesOf(set).find(
    ({ toolDefinition }) => toolDefinition.name === name,
  );
  assert.ok(entry, name);
  return entry;
}

function record(variant: AbapSystemKind, bodies: readonly string[] = []) {
  const connection = recordingConnection(bodies.map((data) => ({ data })));
  declareSystemKind(connection, variant);
  return { connection, logger: silentLogger, systemType: variant };
}

describe('Compact message class parity', () => {
  beforeEach(() => {
    setSystemContext({
      masterSystem: 'SYSTEM_PLACEHOLDER',
      responsible: 'USER_PLACEHOLDER',
    });
  });
  afterEach(() => resetSystemContextCache());

  for (const variant of ['onprem', 'cloud'] as const) {
    for (const [
      compact,
      core,
      object_type,
      args,
      extra,
      bodies,
      expected,
    ] of cases) {
      it(`${variant} ${compact} ${object_type} sends the Core requests and returns the Core answer`, async () => {
        const compactContext = record(variant, bodies);
        const coreContext = record(variant, bodies);
        const compactTool = toolOf(compactToolSet, compact);
        const coreTool = toolOf(fullToolSet, core);

        assert.ok(
          compactTool.toolDefinition.variants?.[variant].members?.includes(
            object_type,
          ),
        );
        const compactResult = await compactTool.call(compactContext, {
          ...(compact === 'HandlerRead'
            ? readArgsOf(args)
            : compact === 'HandlerWrite'
              ? asWrite(core, args)
              : args),
          ...extra,
          object_type,
        });
        const coreResult = await coreTool.call(coreContext, args);

        assert.equal(
          coreResult.isError,
          false,
          JSON.stringify(coreResult.content),
        );
        assert.equal(
          compactResult.isError,
          false,
          JSON.stringify(compactResult.content),
        );
        assert.deepEqual(compactResult.content, coreResult.content);
        assert.deepEqual(
          compactContext.connection.requests,
          coreContext.connection.requests,
        );
        assert.deepEqual(
          compactContext.connection.requests.map(({ method }) => method),
          expected,
        );
      });
    }
  }

  it('refuses a denied message update before sending any requests', async () => {
    const denied = withoutDenied(groupsOf(compactToolSet), [
      parseDeniedEntry('HandlerWrite.update.MESSAGE_CLASS_MESSAGE', 'test'),
    ]);
    const update = denied
      .flatMap((group) => group.getHandlers())
      .find(({ toolDefinition }) => toolDefinition.name === 'HandlerWrite');
    assert.ok(update);
    for (const variant of ['onprem', 'cloud'] as const) {
      const context = record(variant);
      await assert.rejects(
        update.call(context, {
          action: 'update',
          ...writeMessage,
          ...writeText,
          object_type: 'MESSAGE_CLASS_MESSAGE',
        }),
        /Input validation error/,
      );
      assert.deepEqual(context.connection.requests, []);
    }
  });

  it('requires a message number for a message update', async () => {
    const context = record('cloud');
    await assert.rejects(
      toolOf(compactToolSet, 'HandlerWrite').call(context, {
        action: 'update',
        parent_name: 'zmy_msgs',
        object_type: 'MESSAGE_CLASS_MESSAGE',
        msgtext: 'Changed',
      }),
      /object_name/,
    );
    assert.deepEqual(context.connection.requests, []);
  });

  for (const [tool, args, name] of [
    [
      'HandlerRead',
      { object_type: 'MESSAGE_CLASS', ...readArgsOf(message) },
      'parent_name',
    ],
    [
      'HandlerRead',
      {
        object_type: 'MESSAGE_CLASS',
        ...readArgsOf(parent),
        version: 'inactive',
      },
      'version',
    ],
    [
      'HandlerRead',
      {
        object_type: 'MESSAGE_CLASS_MESSAGE',
        ...readArgsOf(message),
        start_line: 2,
      },
      'start_line',
    ],
    [
      'HandlerRead',
      { object_type: 'CLASS', object_name: 'ZCL_A', parent_name: 'ZMC' },
      'parent_name',
    ],
    [
      'HandlerWrite',
      {
        action: 'create',
        object_type: 'MESSAGE_CLASS_MESSAGE',
        ...writeMessage,
        ...writeText,
        package_name: '$TMP',
      },
      'package_name',
    ],
    [
      'HandlerWrite',
      {
        action: 'create',
        object_type: 'MESSAGE_CLASS',
        ...writeClass,
        package_name: '$TMP',
        msgtext: 'Hello',
      },
      'msgtext',
    ],
    [
      'HandlerWrite',
      {
        action: 'update',
        object_type: 'MESSAGE_CLASS_MESSAGE',
        ...writeMessage,
        ...writeText,
        lock_handle: 'LH',
      },
      'lock_handle',
    ],
    [
      'HandlerWrite',
      {
        action: 'update',
        object_type: 'MESSAGE_CLASS',
        ...writeClass,
        description: 'New',
        source_code: 'x',
      },
      'source_code',
    ],
    [
      'HandlerWrite',
      {
        action: 'update',
        object_type: 'CLASS',
        object_name: 'ZCL_A',
        source_code: 'x',
        lock_handle: 'LH',
        description: 'New',
      },
      'description',
    ],
    [
      'HandlerWrite',
      {
        action: 'delete',
        object_type: 'MESSAGE_CLASS',
        ...writeClass,
        parent_name: 'ZOTHER',
      },
      'parent_name',
    ],
    [
      'HandlerWrite',
      {
        action: 'delete',
        object_type: 'CLASS',
        object_name: 'ZCL_A',
        msgtext: 'T',
      },
      'msgtext',
    ],
  ] as const) {
    it(`${tool} ${args.object_type} refuses ${name}, sending nothing`, async () => {
      const context = record('onprem');
      // HandlerRead names the holder in parent_name, and refuses a field the
      // part does not take in its own words; HandlerWrite names the action
      // or the placement that does not take it.
      const words =
        tool === 'HandlerWrite'
          ? `${name} is not`
          : name === 'parent_name'
            ? args.object_type === 'MESSAGE_CLASS'
              ? 'parent_name is not an argument of object_type MESSAGE_CLASS, which reads the whole class named by object_name: one message is object_type MESSAGE_CLASS_MESSAGE, object_name its number, parent_name its message class'
              : 'parent_name names the holder of a FUNCTION_MODULE'
            : name === 'start_line'
              ? `start_line is not an argument of part metadata of a ${args.object_type}`
              : `${name} is not an argument of object_type ${args.object_type}`;
      const said = await toolOf(compactToolSet, tool)
        .call(context, args)
        .then(
          (result) => {
            assert.equal(result.isError, true);
            return JSON.stringify(result.content);
          },
          (error: unknown) => String(error),
        );
      assert.ok(said.includes(words), said);
      assert.deepEqual(context.connection.requests, []);
    });
  }

  it('passes an explicit false and the default levels, which ask for nothing', async () => {
    for (const [tool, args, bodies] of [
      [
        'HandlerRead',
        {
          object_type: 'MESSAGE_CLASS',
          ...readArgsOf(parent),
          version: 'active',
          detail: 'terse',
        },
        [MESSAGE_CLASS_XML],
      ],
      [
        'HandlerWrite',
        {
          action: 'create',
          object_type: 'MESSAGE_CLASS',
          ...writeClass,
          package_name: '$TMP',
          self_explanatory: false,
        },
        [],
      ],
      [
        'HandlerWrite',
        {
          action: 'create',
          object_type: 'INTERFACE',
          object_name: 'ZIF_A',
          package_name: '$TMP',
          self_explanatory: false,
        },
        [],
      ],
    ] as const) {
      const result = await toolOf(compactToolSet, tool).call(
        record('onprem', bodies),
        args,
      );
      assert.equal(result.isError, false, JSON.stringify(result.content));
    }
  });

  it('reads a class and a message by object_name, and refuses the retired name fields', async () => {
    const get = toolOf(compactToolSet, 'HandlerRead');
    for (const args of [
      { object_type: 'MESSAGE_CLASS', object_name: 'ZMY_MSGS' },
      {
        object_type: 'MESSAGE_CLASS_MESSAGE',
        object_name: '001',
        parent_name: 'ZMY_MSGS',
      },
    ]) {
      const context = record('cloud', [MESSAGE_CLASS_XML]);
      const result = await get.call(context, args);
      assert.equal(result.isError, false, JSON.stringify(result.content));
      assert.equal(context.connection.requests.length, 1);
      const twice = record('cloud');
      await assert.rejects(
        get.call(twice, { ...args, message_class_name: 'ZOTHER' }),
        /message_class_name is not an argument of HandlerRead/,
      );
      assert.deepEqual(twice.connection.requests, []);
    }
  });

  for (const variant of ['onprem', 'cloud'] as const) {
    it(`${variant} HandlerWrite's delete_check asks about the class the delete removes, with the delete's own check request`, async () => {
      const checked = record(variant, [deletionCheck]);
      const result = await toolOf(compactToolSet, 'HandlerWrite').call(
        checked,
        {
          action: 'delete_check',
          object_type: 'MESSAGE_CLASS',
          object_name: 'zmy_msgs',
        },
      );
      assert.equal(result.isError, false, JSON.stringify(result.content));
      const deleted = record(variant, [deletionCheck, deletionResult]);
      await toolOf(fullToolSet, 'DeleteMessageClass').call(deleted, parent);
      assert.deepEqual(checked.connection.requests, [
        deleted.connection.requests[0],
      ]);
    });
  }

  it('answers a message that is not in the class as the core read does', async () => {
    const args = { ...parent, msgno: '999' };
    const compactResult = await toolOf(compactToolSet, 'HandlerRead').call(
      record('onprem', [MESSAGE_CLASS_XML]),
      { object_type: 'MESSAGE_CLASS_MESSAGE', ...readArgsOf(args) },
    );
    const coreResult = await toolOf(fullToolSet, 'GetMessageClassMessage').call(
      record('onprem', [MESSAGE_CLASS_XML]),
      args,
    );
    assert.equal(compactResult.isError, true);
    assert.deepEqual(compactResult.content, coreResult.content);
  });

  it('a refused deletion check ends the class delete before the deletion', async () => {
    const context = record('onprem', [
      deletionCheck.replace('isDeletable="true"', 'isDeletable="false"'),
    ]);
    const result = await toolOf(compactToolSet, 'HandlerWrite').call(context, {
      action: 'delete',
      object_type: 'MESSAGE_CLASS',
      ...writeClass,
    });
    assert.equal(result.isError, true);
    assert.equal(context.connection.requests.length, 1);
  });

  /** Compact's tools with `entries` denied, or with them alone allowed. */
  function leftWith(name: string, denied: readonly string[]) {
    const entry = withoutDenied(
      groupsOf(compactToolSet),
      denied.map((value) => parseDeniedEntry(`${name}.${value}`, 'test')),
    )
      .flatMap((group) => group.getHandlers())
      .find(({ toolDefinition }) => toolDefinition.name === name);
    assert.ok(entry);
    return entry;
  }

  /** What a call that must not pass said; nothing may have been sent. */
  async function refusedWords(
    entry: ReturnType<typeof toolOf>,
    variant: AbapSystemKind,
    args: Record<string, unknown>,
  ): Promise<string> {
    const context = record(variant, [MESSAGE_CLASS_XML, deletionResult]);
    const said = await entry.call(context, args).then(
      (result) => {
        assert.equal(result.isError, true, JSON.stringify(result.content));
        return JSON.stringify(result.content);
      },
      (error: unknown) => String(error),
    );
    assert.deepEqual(context.connection.requests, []);
    return said;
  }

  const ofClass = { object_type: 'MESSAGE_CLASS', ...parent };
  const writeOfClass = writeOfClassArgs;
  for (const variant of ['onprem', 'cloud'] as const) {
    for (const [tool, args, name] of [
      [
        'HandlerWrite',
        { action: 'delete', ...writeOfClass, parent_name: 'ZOTHER' },
        'parent_name',
      ],
      [
        'HandlerWrite',
        {
          action: 'update',
          ...writeOfClass,
          description: 'D',
          parent_name: 'ZOTHER',
        },
        'parent_name',
      ],
      [
        'HandlerWrite',
        { action: 'update', ...writeOfClass, description: 'D', msgtext: 'T' },
        'msgtext',
      ],
      [
        'HandlerRead',
        {
          object_type: 'MESSAGE_CLASS',
          ...readArgsOf(parent),
          parent_name: 'ZMC',
        },
        'parent_name',
      ],
      [
        'HandlerWrite',
        {
          action: 'create',
          ...writeOfClass,
          package_name: '$TMP',
          msgtext: 'T',
        },
        'msgtext',
      ],
    ] as const) {
      it(`${variant} ${tool} of a class refuses ${name} with the single message denied, sending nothing`, async () => {
        const entry = leftWith(tool, ['MESSAGE_CLASS_MESSAGE']);
        const said = await refusedWords(entry, variant, args);
        // HandlerRead says what parent_name names instead.
        assert.ok(
          said.includes(`${name} is not`) ||
            said.includes(`${name} names the holder`),
          said,
        );
      });

      it(`${variant} ${tool} of a class alone refuses ${name}, sending nothing`, async () => {
        const members =
          toolOf(compactToolSet, tool).toolDefinition.variants?.[variant]
            .members ?? [];
        // Its types alone: the actions stay.
        const entry = leftWith(
          tool,
          members.filter(
            (member) =>
              member !== 'MESSAGE_CLASS' && member === member.toUpperCase(),
          ),
        );
        const said = await refusedWords(entry, variant, args);
        // HandlerRead says what parent_name names instead.
        assert.ok(
          said.includes(`${name} is not`) ||
            said.includes(`${name} names the holder`),
          said,
        );
      });
    }
  }

  it('with every type but the class denied, its update refuses a lock_handle', async () => {
    const members =
      toolOf(compactToolSet, 'HandlerWrite').toolDefinition.variants?.onprem
        .members ?? [];
    const said = await refusedWords(
      leftWith(
        'HandlerWrite',
        members.filter(
          (member) =>
            member !== 'MESSAGE_CLASS' && member === member.toUpperCase(),
        ),
      ),
      'onprem',
      {
        action: 'update',
        ...writeOfClass,
        description: 'D',
        lock_handle: 'LH',
      },
    );
    assert.ok(said.includes('lock_handle is not'), said);
  });

  for (const [tool, args] of [
    ['HandlerWrite', { action: 'delete', ...writeOfClass }],
    [
      'HandlerWrite',
      { action: 'delete', object_type: 'CLASS', object_name: 'ZCL_A' },
    ],
    ['HandlerWrite', { action: 'update', ...writeOfClass, description: 'D' }],
    [
      'HandlerWrite',
      {
        action: 'update',
        object_type: 'CLASS',
        object_name: 'ZCL_A',
        source_code: 'X',
        lock_handle: 'LH',
      },
    ],
    ['HandlerRead', { object_type: 'MESSAGE_CLASS', ...readArgsOf(parent) }],
    [
      'HandlerRead',
      { object_type: 'MESSAGE_CLASS_MESSAGE', ...readArgsOf(message) },
    ],
  ] as const) {
    it(`${tool} ${args.object_type} refuses arguments it does not declare, sending nothing`, async () => {
      const entry = toolOf(compactToolSet, tool);
      for (const undeclared of ['message_no', 'object_nam']) {
        const said = await refusedWords(entry, 'onprem', {
          ...args,
          [undeclared]: '001',
        });
        assert.ok(
          said.includes(
            tool === 'HandlerRead'
              ? `${undeclared} is not an argument of HandlerRead`
              : `${undeclared} is not an argument of`,
          ),
          said,
        );
      }
      // HandlerWrite names its object by object_name alone: a core name
      // beside it is not its argument.
      if (tool !== 'HandlerRead') {
        const said = await refusedWords(entry, 'onprem', {
          ...args,
          class_name: 'ZOTHER',
        });
        assert.ok(said.includes('class_name is not an argument of'), said);
      }
    });
  }

  it("refuses another type's argument on every type, sending nothing", async () => {
    for (const [tool, args, name] of [
      [
        'HandlerWrite',
        {
          action: 'delete',
          object_type: 'DOMAIN',
          object_name: 'ZD',
          class_name: 'ZCL_A',
        },
        'class_name',
      ],
      [
        'HandlerWrite',
        {
          action: 'delete',
          object_type: 'DOMAIN',
          object_name: 'ZD',
          lock_handle: 'LH',
        },
        'lock_handle',
      ],
      [
        'HandlerWrite',
        {
          action: 'update',
          object_type: 'CLASS',
          object_name: 'ZCL_A',
          source_code: 'X',
          lock_handle: 'LH',
          program_name: 'ZP',
        },
        'program_name',
      ],
      [
        'HandlerWrite',
        {
          action: 'update',
          object_type: 'SERVICE_BINDING',
          object_name: 'ZSB',
          desired_publication_state: 'published',
          binding_variant: 'ODATA_V4_UI',
          lock_handle: 'LH',
          transport_request: 'XXXK900001',
        },
        'transport_request',
      ],
    ] as const) {
      const said = await refusedWords(
        toolOf(compactToolSet, tool),
        'onprem',
        args,
      );
      assert.ok(said.includes(`${name} is not`), said);
    }
  });

  it('an omitted value passes, declared, misplaced or narrowed away', async () => {
    for (const entry of [
      toolOf(compactToolSet, 'HandlerWrite'),
      leftWith('HandlerWrite', ['MESSAGE_CLASS_MESSAGE']),
    ]) {
      const result = await entry.call(
        record('onprem', [deletionCheck, deletionResult]),
        {
          action: 'delete',
          ...writeOfClass,
          parent_name: undefined,
          msgtext: undefined,
        },
      );
      assert.equal(result.isError, false, JSON.stringify(result.content));
    }
    const updated = await leftWith('HandlerWrite', [
      'MESSAGE_CLASS_MESSAGE',
    ]).call(record('onprem', [MESSAGE_CLASS_XML]), {
      action: 'update',
      ...writeOfClass,
      description: 'D',
      msgtext: undefined,
    });
    assert.equal(updated.isError, false, JSON.stringify(updated.content));
  });

  it('lists HandlerWrite as taking no further argument, a state_handle added or not', () => {
    const { inputSchema } = toolOf(
      compactToolSet,
      'HandlerWrite',
    ).toolDefinition;
    // Listed as a catch-all that takes nothing: no further property.
    for (const schema of [inputSchema, withStateHandle(inputSchema)]) {
      const further = listedJson(schema).additionalProperties;
      assert.ok(
        further === false ||
          JSON.stringify(further) === JSON.stringify({ not: {} }),
        JSON.stringify(further),
      );
    }
  });

  for (const [tool, core, object_type, args, , bodies] of cases) {
    if (tool === 'HandlerRead') continue;
    for (const ending of ['answered', 'thrown'] as const) {
      it(`${tool} ${object_type} runs in one critical section, ended when ${ending}`, async () => {
        const context = record('onprem', bodies);
        const { connection } = context;
        let open = 0;
        let begun = 0;
        connection.beginCriticalSection = () => {
          open += 1;
          begun += 1;
        };
        connection.endCriticalSection = () => {
          open -= 1;
        };
        const send = connection.makeAdtRequest.bind(connection);
        connection.makeAdtRequest = async (request) => {
          assert.equal(open, 1, `${request.method} outside the section`);
          if (ending === 'thrown') throw new Error('connection lost');
          return send(request);
        };
        await toolOf(compactToolSet, tool)
          .call(context, { ...asWrite(core, args), object_type })
          .catch(() => undefined);
        assert.equal(begun, 1);
        assert.equal(open, 0);
      });
    }
  }

  it("HandlerWrite's update of a message class refuses a lock_handle, sending nothing: it takes its own locks", async () => {
    const said = await refusedWords(
      toolOf(compactToolSet, 'HandlerWrite'),
      'onprem',
      {
        action: 'update',
        ...writeOfClassArgs,
        description: 'D',
        lock_handle: 'LH',
      },
    );
    assert.ok(said.includes('lock_handle is not'), said);
  });

  it('releases both locks when a message PUT fails', async () => {
    const connection = recordingConnection([
      { data: MESSAGE_CLASS_XML },
      undefined,
      undefined,
      { status: 400 },
    ]);
    declareSystemKind(connection, 'onprem');
    const result = await toolOf(compactToolSet, 'HandlerWrite').call(
      { connection, logger: silentLogger },
      {
        action: 'update',
        ...writeMessage,
        ...writeText,
        object_type: 'MESSAGE_CLASS_MESSAGE',
      },
    );
    assert.equal(result.isError, true);
    assert.deepEqual(
      connection.requests.map(({ method }) => method),
      methods.writeMessage,
    );
    assert.ok(
      connection.requests
        .slice(-2)
        .every(({ url }) => url.includes('_action=UNLOCK')),
    );
  });
});
