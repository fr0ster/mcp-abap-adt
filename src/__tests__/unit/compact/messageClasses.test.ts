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
    'HandlerCreate',
    'CreateMessageClass',
    'MESSAGE_CLASS',
    { ...parent, package_name: '$TMP', master_language: 'EN' },
    {},
    [],
    methods.create,
  ],
  [
    'HandlerCreate',
    'CreateMessageClassMessage',
    'MESSAGE_CLASS_MESSAGE',
    { ...write, msgno: '003' },
    {},
    [MESSAGE_CLASS_XML],
    methods.writeMessage,
  ],
  [
    'HandlerUpdate',
    'UpdateMessageClass',
    'MESSAGE_CLASS',
    { ...parent, description: 'Revised class description', detail: 'full' },
    {},
    [MESSAGE_CLASS_XML],
    methods.updateClass,
  ],
  [
    'HandlerUpdate',
    'UpdateMessageClassMessage',
    'MESSAGE_CLASS_MESSAGE',
    write,
    {},
    [MESSAGE_CLASS_XML],
    methods.writeMessage,
  ],
  [
    'HandlerDelete',
    'DeleteMessageClass',
    'MESSAGE_CLASS',
    parent,
    {},
    [deletionCheck, deletionResult],
    methods.deleteClass,
  ],
  [
    'HandlerDelete',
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
          ...(compact === 'HandlerRead' ? readArgsOf(args) : args),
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
      parseDeniedEntry('HandlerUpdate.MESSAGE_CLASS_MESSAGE', 'test'),
    ]);
    const update = denied
      .flatMap((group) => group.getHandlers())
      .find(({ toolDefinition }) => toolDefinition.name === 'HandlerUpdate');
    assert.ok(update);
    for (const variant of ['onprem', 'cloud'] as const) {
      assert.equal(
        update.toolDefinition.variants?.[variant].members?.includes(
          'MESSAGE_CLASS_MESSAGE',
        ),
        false,
      );
      const context = record(variant);
      await assert.rejects(
        update.call(context, {
          ...write,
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
      toolOf(compactToolSet, 'HandlerUpdate').call(context, {
        ...parent,
        object_type: 'MESSAGE_CLASS_MESSAGE',
        msgtext: 'Changed',
      }),
      /msgno/,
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
      'HandlerCreate',
      {
        object_type: 'MESSAGE_CLASS_MESSAGE',
        ...write,
        package_name: '$TMP',
      },
      'package_name',
    ],
    [
      'HandlerCreate',
      {
        object_type: 'MESSAGE_CLASS',
        ...parent,
        package_name: '$TMP',
        msgtext: 'Hello',
      },
      'msgtext',
    ],
    [
      'HandlerUpdate',
      { object_type: 'MESSAGE_CLASS_MESSAGE', ...write, lock_handle: 'LH' },
      'lock_handle',
    ],
    [
      'HandlerUpdate',
      {
        object_type: 'MESSAGE_CLASS',
        ...parent,
        description: 'New',
        source_code: 'x',
      },
      'source_code',
    ],
    [
      'HandlerUpdate',
      {
        object_type: 'CLASS',
        class_name: 'ZCL_A',
        source_code: 'x',
        lock_handle: 'LH',
        description: 'New',
      },
      'description',
    ],
    ['HandlerDelete', { object_type: 'MESSAGE_CLASS', ...message }, 'msgno'],
    [
      'HandlerDelete',
      { object_type: 'CLASS', class_name: 'ZCL_A', msgno: '001' },
      'msgno',
    ],
  ] as const) {
    it(`${tool} ${args.object_type} refuses ${name}, sending nothing`, async () => {
      const context = record('onprem');
      // HandlerRead names the holder in parent_name, and refuses a field the
      // part does not take in its own words.
      const words =
        tool !== 'HandlerRead'
          ? `${name} is not an argument of object_type ${args.object_type}`
          : name === 'parent_name'
            ? 'parent_name names the holder of a FUNCTION_MODULE'
            : name === 'start_line'
              ? `start_line does not apply to part metadata of a ${args.object_type}`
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
        'HandlerCreate',
        {
          object_type: 'MESSAGE_CLASS',
          ...parent,
          package_name: '$TMP',
          self_explanatory: false,
        },
        [],
      ],
      [
        'HandlerCreate',
        {
          object_type: 'INTERFACE',
          interface_name: 'ZIF_A',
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
        /message_class_name does not apply to HandlerRead/,
      );
      assert.deepEqual(twice.connection.requests, []);
    }
  });

  for (const variant of ['onprem', 'cloud'] as const) {
    it(`${variant} HandlerDeletionCheck asks about the class the delete removes, with the delete's own check request`, async () => {
      const checked = record(variant, [deletionCheck]);
      const result = await toolOf(compactToolSet, 'HandlerDeletionCheck').call(
        checked,
        { object_type: 'MESSAGE_CLASS', object_name: 'zmy_msgs' },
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
    const result = await toolOf(compactToolSet, 'HandlerDelete').call(context, {
      object_type: 'MESSAGE_CLASS',
      ...parent,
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
  for (const variant of ['onprem', 'cloud'] as const) {
    for (const [tool, args, name] of [
      ['HandlerDelete', { ...ofClass, msgno: '001' }, 'msgno'],
      [
        'HandlerUpdate',
        { ...ofClass, description: 'D', msgno: '001' },
        'msgno',
      ],
      [
        'HandlerUpdate',
        { ...ofClass, description: 'D', msgtext: 'T' },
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
        'HandlerCreate',
        { ...ofClass, package_name: '$TMP', msgno: '001' },
        'msgno',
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
        const entry = leftWith(
          tool,
          members.filter((member) => member !== 'MESSAGE_CLASS'),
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
      toolOf(compactToolSet, 'HandlerUpdate').toolDefinition.variants?.onprem
        .members ?? [];
    const said = await refusedWords(
      leftWith(
        'HandlerUpdate',
        members.filter((member) => member !== 'MESSAGE_CLASS'),
      ),
      'onprem',
      { ...ofClass, description: 'D', lock_handle: 'LH' },
    );
    assert.ok(said.includes('lock_handle is not'), said);
  });

  for (const [tool, args] of [
    ['HandlerDelete', ofClass],
    ['HandlerDelete', { object_type: 'CLASS', class_name: 'ZCL_A' }],
    ['HandlerUpdate', { ...ofClass, description: 'D' }],
    [
      'HandlerUpdate',
      {
        object_type: 'CLASS',
        class_name: 'ZCL_A',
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
              ? `Argument ${undeclared} does not apply to HandlerRead`
              : `${undeclared} is not an argument of`,
          ),
          said,
        );
      }
      if (tool !== 'HandlerRead') {
        const said = await refusedWords(entry, 'onprem', {
          ...args,
          object_name: 'ZOTHER',
        });
        assert.ok(said.includes('object_name is not an argument of'), said);
      }
    });
  }

  it("refuses another type's argument on every type, sending nothing", async () => {
    for (const [tool, args, name] of [
      [
        'HandlerDelete',
        { object_type: 'DOMAIN', domain_name: 'ZD', class_name: 'ZCL_A' },
        'class_name',
      ],
      [
        'HandlerDelete',
        { object_type: 'DOMAIN', domain_name: 'ZD', lock_handle: 'LH' },
        'lock_handle',
      ],
      [
        'HandlerUpdate',
        {
          object_type: 'CLASS',
          class_name: 'ZCL_A',
          source_code: 'X',
          lock_handle: 'LH',
          program_name: 'ZP',
        },
        'program_name',
      ],
      [
        'HandlerUpdate',
        {
          object_type: 'SERVICE_BINDING',
          service_binding_name: 'ZSB',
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
      assert.ok(
        said.includes(
          `${name} is not an argument of object_type ${args.object_type}`,
        ),
        said,
      );
    }
  });

  it('an explicit false and an omitted value pass, declared, misplaced or narrowed away', async () => {
    for (const entry of [
      toolOf(compactToolSet, 'HandlerDelete'),
      leftWith('HandlerDelete', ['MESSAGE_CLASS_MESSAGE']),
    ]) {
      const result = await entry.call(
        record('onprem', [deletionCheck, deletionResult]),
        { ...ofClass, msgno: undefined, self_explanatory: false },
      );
      assert.equal(result.isError, false, JSON.stringify(result.content));
    }
    const updated = await leftWith('HandlerUpdate', [
      'MESSAGE_CLASS_MESSAGE',
    ]).call(record('onprem', [MESSAGE_CLASS_XML]), {
      ...ofClass,
      description: 'D',
      self_explanatory: false,
      msgtext: undefined,
    });
    assert.equal(updated.isError, false, JSON.stringify(updated.content));
  });

  it('lists HandlerUpdate and HandlerDelete as taking no further argument, a state_handle added or not', () => {
    for (const tool of ['HandlerUpdate', 'HandlerDelete']) {
      const { inputSchema } = toolOf(compactToolSet, tool).toolDefinition;
      for (const schema of [inputSchema, withStateHandle(inputSchema)]) {
        assert.equal(listedJson(schema).additionalProperties, false);
      }
    }
  });

  for (const [tool, , object_type, args, , bodies] of cases) {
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
          .call(context, { ...args, object_type })
          .catch(() => undefined);
        assert.equal(begun, 1);
        assert.equal(open, 0);
      });
    }
  }

  it('HandlerUpdate lists lock_handle by what is left: required, optional or absent', () => {
    const shapeLeft = (denied: readonly string[]) => {
      const update = withoutDenied(
        groupsOf(compactToolSet),
        denied.map((type) => parseDeniedEntry(`HandlerUpdate.${type}`, 'test')),
      )
        .flatMap((group) => group.getHandlers())
        .find(({ toolDefinition }) => toolDefinition.name === 'HandlerUpdate');
      const left = update?.toolDefinition.variants?.onprem;
      assert.ok(left);
      return { fields: left.inputSchema.shape, members: left.members ?? [] };
    };
    const messages = ['MESSAGE_CLASS', 'MESSAGE_CLASS_MESSAGE'];
    const all = shapeLeft([]);
    assert.equal(all.fields.lock_handle?.safeParse(undefined).success, true);
    const sources = shapeLeft(messages).fields;
    assert.equal(sources.lock_handle?.safeParse(undefined).success, false);
    for (const name of ['message_class_name', 'msgno', 'msgtext', 'detail']) {
      assert.equal(sources[name], undefined, name);
    }
    const own = shapeLeft(
      all.members.filter((member) => !messages.includes(member)),
    ).fields;
    assert.equal(own.lock_handle, undefined);
    assert.ok(own.message_class_name);
  });

  it('releases both locks when a message PUT fails', async () => {
    const connection = recordingConnection([
      { data: MESSAGE_CLASS_XML },
      undefined,
      undefined,
      { status: 400 },
    ]);
    declareSystemKind(connection, 'onprem');
    const result = await toolOf(compactToolSet, 'HandlerUpdate').call(
      { connection, logger: silentLogger },
      { ...write, object_type: 'MESSAGE_CLASS_MESSAGE' },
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
