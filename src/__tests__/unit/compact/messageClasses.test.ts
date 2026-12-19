import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { compactToolSet } from '../../../../compact/src/launcher';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { withoutDenied } from '../../../lib/access/withoutDenied';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { resetSystemContextCache } from '../../../lib/systemContext';
import {
  type AbapSystemKind,
  declareSystemKind,
} from '../../../lib/systemKind';
import { fullToolSet, type ToolSet } from '../../../lib/toolSet';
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
const methods = {
  read: ['GET'],
  create: ['POST'],
  updateClass: ['GET', 'POST', 'PUT', 'POST'],
  deleteClass: ['POST', 'POST'],
  writeMessage: ['GET', 'POST', 'POST', 'PUT', 'POST', 'POST'],
};

const cases = [
  [
    'HandlerGet',
    'GetMessageClass',
    'MESSAGE_CLASS',
    parent,
    metadata,
    [MESSAGE_CLASS_XML],
    methods.read,
  ],
  [
    'HandlerGet',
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
    write,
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
          ...args,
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
    ['HandlerGet', { object_type: 'MESSAGE_CLASS', ...message }, 'msgno'],
    [
      'HandlerGet',
      { object_type: 'MESSAGE_CLASS', ...parent, detail: 'full' },
      'detail',
    ],
    [
      'HandlerGet',
      { object_type: 'MESSAGE_CLASS', ...parent, version: 'inactive' },
      'version',
    ],
    [
      'HandlerGet',
      { object_type: 'MESSAGE_CLASS_MESSAGE', ...message, start_line: 2 },
      'start_line',
    ],
    [
      'HandlerGet',
      { object_type: 'CLASS', class_name: 'ZCL_A', msgno: '001' },
      'msgno',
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
      const words = `${name} is not taken by object_type ${args.object_type}`;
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
        'HandlerGet',
        {
          object_type: 'MESSAGE_CLASS',
          ...parent,
          version: 'active',
          detail: 'terse',
          with_versions: false,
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

  it('reads a class and a message by object_name, and refuses two names that differ', async () => {
    const get = toolOf(compactToolSet, 'HandlerGet');
    for (const args of [
      { object_type: 'MESSAGE_CLASS', object_name: 'ZMY_MSGS' },
      {
        object_type: 'MESSAGE_CLASS_MESSAGE',
        object_name: 'ZMY_MSGS',
        msgno: '001',
      },
    ]) {
      const context = record('cloud', [MESSAGE_CLASS_XML]);
      const result = await get.call(context, args);
      assert.equal(result.isError, false, JSON.stringify(result.content));
      assert.equal(context.connection.requests.length, 1);
      const twice = record('cloud');
      await assert.rejects(
        get.call(twice, { ...args, message_class_name: 'ZOTHER' }),
        /give the name once/,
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
    const compactResult = await toolOf(compactToolSet, 'HandlerGet').call(
      record('onprem', [MESSAGE_CLASS_XML]),
      { object_type: 'MESSAGE_CLASS_MESSAGE', ...args },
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
