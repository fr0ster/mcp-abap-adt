/**
 * Every registered path checks a call before it takes its connection (spec
 * §3.2): a server instance (path 1), a plain registration of groups and
 * one tool of a group (paths 2 and 3), an exporter's raw entries (path 5).
 * A refused call answers the refusal, sends nothing and runs no handler; an
 * allowed one runs as without a strategy; a strategy that reads does so on
 * the call's own connection; with no strategy no `AccessCall` is built.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { CompactModifyHandlersGroup } from '../../../../compact-modify/src/group';
import { CompactDataHandlersGroup } from '../../../../compact-readonly-entries/src/group';
import type { IAccessChecks } from '../../../lib/access/accessChecks';
import {
  parsePackageEntry,
  parseRequestEntry,
  parseTableEntry,
} from '../../../lib/access/accessLists';
import * as checkedArguments from '../../../lib/access/checkedArguments';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { listedAccessChecks } from '../../../lib/access/listedAccessChecks';
import { packageTreeAccessChecks } from '../../../lib/access/packageTreeAccessChecks';
import * as sqlTables from '../../../lib/access/sqlTables';
import { withoutDenied } from '../../../lib/access/withoutDenied';
import { InstanceBatch } from '../../../lib/batch/InstanceBatch';
import { CompactBatchHandlersGroup } from '../../../lib/compact/batch/group';
import { noopLogger } from '../../../lib/handlerLogger';
import { DataHandlersGroup } from '../../../lib/handlers/groups/DataHandlersGroup';
import { HighLevelHandlersGroup } from '../../../lib/handlers/groups/HighLevelHandlersGroup';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import {
  CompositeHandlersRegistry,
  REGISTER_TOOL_UNHELD_WORDS,
} from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { readOnlyToolNames } from '../../../lib/toolSet';
import {
  type RecordingConnection,
  recordingConnection,
} from '../../helpers/recordingConnection';
import { TestMcpServer } from '../../helpers/TestMcpServer';

const NAME = 'test';

/** A package's metadata document as SAP answers it: its name, no super package. */
const topPackageDocument = (name: string) =>
  `<?xml version="1.0" encoding="utf-8"?><pak:package xmlns:pak="http://www.sap.com/adt/packages" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="${name}" adtcore:type="DEVC/K"><pak:superPackage/></pak:package>`;

afterEach(() => mock.restoreAll());

const allowedPackages = (...entries: string[]) =>
  listedAccessChecks({
    allowedPackages: entries.map((entry) => parsePackageEntry(entry, NAME)),
  });

/** The answer's text, parsed when it is JSON. */
function answerOf(result: object): {
  isError: boolean;
  body: Record<string, unknown>;
} {
  const content =
    'content' in result && Array.isArray(result.content) ? result.content : [];
  const first: unknown = content[0];
  const text =
    typeof first === 'object' &&
    first !== null &&
    'text' in first &&
    typeof first.text === 'string'
      ? first.text
      : '';
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === 'object' && parsed !== null) {
      body = Object.fromEntries(Object.entries(parsed));
    }
  } catch {
    body = { text };
  }
  return {
    isError: 'isError' in result && result.isError === true,
    body,
  };
}

/** A client of `server`, its calls answered as `answerOf` reads them. */
async function clientOf(server: TestMcpServer | McpServer) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'access', version: '1' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return {
    call: async (name: string, args: Record<string, unknown>) =>
      answerOf(await client.callTool({ name, arguments: args })),
    close: () => client.close(),
  };
}

/** A server instance on `connection`, the full high and read tools, with `checks`. */
function instance(
  connection: RecordingConnection,
  checks: IAccessChecks | undefined,
) {
  return new TestMcpServer({
    connection,
    systemType: 'onprem',
    logger: noopLogger,
    exposition: ['readonly', 'high', 'data'],
    ...(checks !== undefined ? { accessChecks: checks } : {}),
  });
}

const PACKAGE_WORDS =
  'package_name names a package outside the allowed packages: YFOO';

describe('path 1: a server instance', () => {
  it('refuses a call outside the allowed packages before its connection', async () => {
    const connection = recordingConnection();
    const connect = mock.method(connection, 'connect');
    const client = await clientOf(instance(connection, allowedPackages('Z*')));
    const answer = await client.call('CreateClass', {
      class_name: 'ZC',
      package_name: 'YFOO',
    });
    await client.close();
    assert.equal(answer.isError, true);
    assert.equal(answer.body.error, 'package_not_allowed');
    assert.equal(answer.body.message, PACKAGE_WORDS);
    assert.equal(connection.requests.length, 0);
    assert.equal(connect.mock.callCount(), 0);
  });

  it('runs an allowed call as without a strategy', async () => {
    const run = async (checks: IAccessChecks | undefined) => {
      const connection = recordingConnection();
      const client = await clientOf(instance(connection, checks));
      await client.call('GetClass', { class_name: 'ZC' });
      await client.call('CreateClass', {
        class_name: 'ZC',
        package_name: 'ZFOO',
        description: 'D',
      });
      await client.close();
      return connection.requests;
    };
    assert.deepEqual(await run(allowedPackages('Z*')), await run(undefined));
  });

  it('reads the package tree on the call’s own connection', async () => {
    const connection = recordingConnection([
      { data: topPackageDocument('ZCHILD') },
    ]);
    const client = await clientOf(
      instance(
        connection,
        packageTreeAccessChecks({
          allowedPackages: [parsePackageEntry('ZFOO/**', NAME)],
        }),
      ),
    );
    const answer = await client.call('CreateClass', {
      class_name: 'ZC',
      package_name: 'ZCHILD',
    });
    await client.close();
    // ZCHILD's document names no super package: it is top level.
    assert.equal(answer.body.error, 'package_not_allowed');
    assert.ok(connection.requests.length > 0);
    assert.ok(
      connection.requests.every((request) =>
        request.url.toLowerCase().includes('/packages/'),
      ),
      JSON.stringify(connection.requests.map((r) => r.url)),
    );
  });

  it('builds no AccessCall without a strategy', async () => {
    const built = mock.method(checkedArguments, 'accessCallOf');
    const connection = recordingConnection();
    const client = await clientOf(instance(connection, undefined));
    await client.call('CreateClass', {
      class_name: 'ZC',
      package_name: 'YFOO',
    });
    await client.close();
    assert.equal(built.mock.callCount(), 0);
  });

  it('builds an AccessCall with a strategy (the spy is load-bearing)', async () => {
    const built = mock.method(checkedArguments, 'accessCallOf');
    const connection = recordingConnection();
    const client = await clientOf(instance(connection, allowedPackages('Z*')));
    await client.call('CreateClass', {
      class_name: 'ZC',
      package_name: 'YFOO',
    });
    await client.close();
    assert.equal(built.mock.callCount(), 1);
  });

  const MATRIX: ReadonlyArray<
    readonly [
      string,
      IAccessChecks,
      string,
      Record<string, unknown>,
      string,
      string,
    ]
  > = [
    [
      'package_not_allowed',
      allowedPackages('Z*'),
      'CreateClass',
      {
        class_name: 'ZC',
        package_name: 'YFOO',
        transport_request: 'A4HK900123',
      },
      'package_not_allowed',
      PACKAGE_WORDS,
    ],
    [
      'request_not_allowed',
      listedAccessChecks({
        allowedRequests: [parseRequestEntry('B4HK*', NAME)],
      }),
      'CreateClass',
      {
        class_name: 'ZC',
        package_name: 'ZFOO',
        transport_request: 'A4HK900123',
      },
      'request_not_allowed',
      'transport_request names a request outside the allowed requests: A4HK900123',
    ],
    [
      'table_not_allowed',
      listedAccessChecks({ deniedTables: [parseTableEntry('MARA', NAME)] }),
      'GetTableContents',
      { table_name: 'MARA', max_rows: 5, background: false },
      'table_not_allowed',
      'the data of MARA is not readable through this server',
    ],
    [
      'a package create outside the subtree',
      packageTreeAccessChecks({
        allowedPackages: [parsePackageEntry('ZFOO/**', NAME)],
      }),
      'CreatePackage',
      { package_name: 'ZNEW', super_package: 'YROOT', description: 'D' },
      'package_not_allowed',
      'package_name names a package outside the allowed packages: ZNEW',
    ],
  ];
  for (const [what, checks, tool, args, code, words] of MATRIX) {
    it(`refuses ${what}: the words, no handler, nothing of the call sent`, async () => {
      // A package create outside the subtree reads its parent, YROOT: a
      // top-level package.
      const connection = recordingConnection(
        tool === 'CreatePackage' ? [{ data: topPackageDocument('YROOT') }] : [],
      );
      const client = await clientOf(instance(connection, checks));
      const answer = await client.call(tool, args);
      await client.close();
      assert.equal(answer.body.error, code);
      assert.equal(answer.body.message, words);
      assert.ok(
        connection.requests.every((request) =>
          request.url.toLowerCase().includes('/packages/'),
        ),
      );
    });
  }

  it('in batch mode, a refused call takes no batch number', async () => {
    const connection = recordingConnection();
    const batch = new InstanceBatch({ keepRawParts: false });
    const context = { connection, logger: noopLogger, systemType: 'onprem' };
    const server = new TestMcpServer({
      connection,
      systemType: 'onprem',
      logger: noopLogger,
      batch,
      accessChecks: allowedPackages('Z*'),
      handlersRegistry: new CompositeHandlersRegistry([
        new CompactModifyHandlersGroup(context),
        new CompactBatchHandlersGroup(context),
      ]),
    });
    const client = await clientOf(server);
    const begun = await client.call('HandlerBatch', { action: 'begin' });
    assert.equal(begun.isError, false);
    const numbered = mock.method(batch, 'nextNumber');
    const answer = await client.call('HandlerWrite', {
      action: 'create',
      object_type: 'CLASS',
      object_name: 'ZC',
      package_name: 'YFOO',
    });
    assert.equal(answer.body.error, 'package_not_allowed');
    assert.equal(numbered.mock.callCount(), 0);
    await client.call('HandlerWrite', {
      action: 'create',
      object_type: 'CLASS',
      object_name: 'ZC',
      package_name: 'ZFOO',
      description: 'D',
    });
    assert.equal(numbered.mock.callCount(), 1);
    await client.close();
  });

  it('refuses package_tree_unreadable when the tree cannot be read', async () => {
    const connection = recordingConnection();
    mock.method(connection, 'makeAdtRequest', async () => {
      throw new Error('the system is not reachable');
    });
    const client = await clientOf(
      instance(
        connection,
        packageTreeAccessChecks({
          allowedPackages: [parsePackageEntry('ZFOO/**', NAME)],
        }),
      ),
    );
    const answer = await client.call('CreateClass', {
      class_name: 'ZC',
      package_name: 'ZOTHER',
    });
    await client.close();
    assert.equal(answer.body.error, 'package_tree_unreadable');
    assert.equal(
      answer.body.message,
      'the package tree above ZOTHER could not be read, so package_name is not checked against the allowed packages',
    );
  });
});

/**
 * A package's lock, unlock and update are checked by the package itself —
 * `object_name` with `object_type` `PACKAGE`, `package_name` on the update —
 * and a lock takes no `super_package`, which it would never send: a package
 * outside the allowed packages is refused, a lock naming a super_package is
 * refused before anything is sent, and an allowed one locks.
 */
describe('a package is checked by its own name', () => {
  /** A server instance serving the compact write tools, with `checks`. */
  function compactInstance(
    connection: RecordingConnection,
    checks: IAccessChecks,
  ) {
    const context = { connection, logger: noopLogger, systemType: 'onprem' };
    return new TestMcpServer({
      connection,
      systemType: 'onprem',
      logger: noopLogger,
      accessChecks: checks,
      handlersRegistry: new CompositeHandlersRegistry([
        new CompactModifyHandlersGroup(context),
      ]),
    });
  }

  /** Stands for the handle the case's own lock of an allowed package answered. */
  const HELD = '<held>';

  const OBJECT_WORDS =
    'object_name names a package outside the allowed packages: YFOO';

  const REFUSED: ReadonlyArray<
    readonly [string, string, Record<string, unknown>, string]
  > = [
    [
      'a lock without super_package',
      'HandlerWrite',
      { action: 'lock', object_type: 'PACKAGE', object_name: 'YFOO' },
      OBJECT_WORDS,
    ],
    [
      'an unlock',
      'HandlerWrite',
      {
        action: 'unlock',
        object_type: 'PACKAGE',
        object_name: 'YFOO',
        lock_handle: HELD,
      },
      OBJECT_WORDS,
    ],
    [
      'an update',
      'HandlerWrite',
      {
        action: 'update',
        object_type: 'PACKAGE',
        object_name: 'YFOO',
        source_code: '<pak:package/>',
        lock_handle: HELD,
      },
      OBJECT_WORDS,
    ],
  ];

  for (const [what, tool, args, words] of REFUSED) {
    it(`refuses ${what} of a package outside the allowed packages, sending nothing more`, async () => {
      const connection = recordingConnection();
      const client = await clientOf(
        compactInstance(connection, allowedPackages('Z*')),
      );
      // A handle this instance holds: the lock of an allowed package.
      const locked = await client.call('HandlerWrite', {
        action: 'lock',
        object_type: 'PACKAGE',
        object_name: 'ZHELD',
      });
      const handle = locked.body.lock_handle;
      assert.equal(typeof handle, 'string', JSON.stringify(locked.body));
      const before = connection.requests.length;
      const answer = await client.call(
        tool,
        Object.fromEntries(
          Object.entries(args).map(([key, value]) => [
            key,
            value === HELD ? handle : value,
          ]),
        ),
      );
      await client.close();
      assert.equal(
        answer.body.error,
        'package_not_allowed',
        JSON.stringify(answer.body),
      );
      assert.equal(answer.body.message, words);
      assert.equal(connection.requests.length, before);
    });
  }

  it('refuses super_package on a lock, which sends none, sending nothing', async () => {
    const connection = recordingConnection();
    const client = await clientOf(
      compactInstance(connection, allowedPackages('Z*')),
    );
    const before = connection.requests.length;
    const answer = await client.call('HandlerWrite', {
      action: 'lock',
      object_type: 'PACKAGE',
      object_name: 'ZFOO',
      super_package: 'ZROOT',
    });
    await client.close();
    assert.equal(answer.isError, true, JSON.stringify(answer.body));
    assert.match(
      JSON.stringify(answer.body),
      /super_package is not an argument of action lock/,
    );
    assert.equal(
      connection.requests
        .slice(before)
        .some((request) => request.url.includes('_action=LOCK')),
      false,
    );
  });

  it('locks an allowed package by its own name', async () => {
    const connection = recordingConnection();
    const client = await clientOf(
      compactInstance(connection, allowedPackages('Z*')),
    );
    const answer = await client.call('HandlerWrite', {
      action: 'lock',
      object_type: 'PACKAGE',
      object_name: 'ZFOO',
    });
    await client.close();
    assert.equal(answer.isError, false, JSON.stringify(answer.body));
    assert.ok(
      connection.requests.some((request) =>
        request.url.includes('/packages/zfoo?_action=LOCK'),
      ),
    );
  });

  it('locks an object of another type by its name, checking no package', async () => {
    const connection = recordingConnection();
    const client = await clientOf(
      compactInstance(connection, allowedPackages('Z*')),
    );
    const answer = await client.call('HandlerWrite', {
      action: 'lock',
      object_type: 'CLASS',
      object_name: 'YCL_FOO',
    });
    await client.close();
    assert.equal(answer.isError, false, JSON.stringify(answer.body));
  });

  it('leaves a package check unchecked: it is a read, served by the read-only sets', async () => {
    const connection = recordingConnection();
    const client = await clientOf(instance(connection, allowedPackages('Z*')));
    const answer = await client.call('CheckPackage', {
      package_name: 'YFOO',
      super_package: 'YROOT',
    });
    await client.close();
    assert.notEqual(answer.body.error, 'package_not_allowed');
  });
});

/** Groups on `connection`, their context carrying `checks`. */
function groupsOn(connection: RecordingConnection, checks: IAccessChecks) {
  const context = {
    connection,
    logger: noopLogger,
    systemType: 'onprem',
    accessChecks: { checks, readOnly: readOnlyToolNames() },
  };
  return [new HighLevelHandlersGroup(context), new DataHandlersGroup(context)];
}

describe('paths 2 and 3: a plain registration', () => {
  it('path 2: refuses before the call’s context', async () => {
    const connection = recordingConnection();
    const server = new McpServer({ name: 'plain', version: '1' });
    new CompositeHandlersRegistry(
      groupsOn(connection, allowedPackages('Z*')),
    ).registerAllTools(server);
    const client = await clientOf(server);
    const answer = await client.call('CreateClass', {
      class_name: 'ZC',
      package_name: 'YFOO',
    });
    await client.close();
    assert.equal(answer.isError, true);
    assert.equal(answer.body.error, 'package_not_allowed');
    assert.equal(connection.requests.length, 0);
  });

  it('path 3: one tool of a group, refused the same way', async () => {
    const connection = recordingConnection();
    const server = new McpServer({ name: 'one', version: '1' });
    const groups = groupsOn(connection, allowedPackages('Z*'));
    const registry = new CompositeHandlersRegistry(groups);
    const entry = groups
      .flatMap((group) => group.getHandlers())
      .find((each) => each.toolDefinition.name === 'CreateClass');
    assert.ok(entry !== undefined);
    registry.registerTool(server, entry);
    const client = await clientOf(server);
    const answer = await client.call('CreateClass', {
      class_name: 'ZC',
      package_name: 'YFOO',
    });
    await client.close();
    assert.equal(answer.body.error, 'package_not_allowed');
    assert.equal(connection.requests.length, 0);
  });

  it('path 3: a denied tool is held by no group', () => {
    const groups = groupsOn(recordingConnection(), allowedPackages('Z*'));
    const entry = groups
      .flatMap((group) => group.getHandlers())
      .find((each) => each.toolDefinition.name === 'DeleteClass');
    assert.ok(entry !== undefined);
    const registry = new CompositeHandlersRegistry(
      withoutDenied(groups, [parseDeniedEntry('DeleteClass', NAME)]),
    );
    assert.throws(
      () =>
        registry.registerTool(
          new McpServer({ name: 'x', version: '1' }),
          entry,
        ),
      (error: unknown) =>
        error instanceof Error &&
        error.message === REGISTER_TOOL_UNHELD_WORDS('DeleteClass'),
    );
  });
});

describe('path 5: an exporter’s raw entries', () => {
  it('refuses before the handler, on the connection given', async () => {
    const exporter = new HandlerExporter({
      accessChecks: allowedPackages('Z*'),
      systemType: 'onprem',
    });
    const entry = exporter
      .getHandlerEntries()
      .find((each) => each.toolDefinition.name === 'CreateClass');
    assert.ok(entry !== undefined);
    const connection = recordingConnection();
    const answer = answerOf(
      Object(
        await entry.call(
          { connection, logger: noopLogger },
          { class_name: 'ZC', package_name: 'YFOO' },
        ),
      ),
    );
    assert.equal(answer.body.error, 'package_not_allowed');
    assert.equal(connection.requests.length, 0);
  });

  it('a non-string package is the schema’s refusal, as without a strategy', async () => {
    const exporter = new HandlerExporter({
      accessChecks: allowedPackages('Z*'),
      systemType: 'onprem',
    });
    const entry = exporter
      .getHandlerEntries()
      .find((each) => each.toolDefinition.name === 'CreateClass');
    assert.ok(entry !== undefined);
    const connection = recordingConnection();
    await assert.rejects(
      entry.call(
        { connection, logger: noopLogger },
        { class_name: 'ZC', package_name: 42 },
      ),
      (error: unknown) =>
        error instanceof Error &&
        error.message.startsWith('Input validation error'),
    );
    assert.equal(connection.requests.length, 0);
  });
});

/**
 * A free SQL query (#443) is checked on every path while a table list is
 * configured: refused when any table it reads is denied — the second one
 * here — before anything is sent; allowed when the list admits every table,
 * and then sent as given.
 */
describe('a free SQL query on every path', () => {
  const denied = () =>
    listedAccessChecks({ deniedTables: [parseTableEntry('MARC', NAME)] });
  const REFUSED_QUERY =
    'SELECT a~matnr FROM mara AS a INNER JOIN marc AS b ON a~matnr = b~matnr';
  const ALLOWED_QUERY = 'SELECT * FROM mara';
  const WORDS = 'the data of MARC is not readable through this server';
  const previewed = (connection: RecordingConnection) =>
    connection.requests.filter((request) =>
      request.url.includes('/datapreview/'),
    );

  /**
   * A server instance with the denied list, serving `registry` (default: the
   * full read and data tools); a long read runs in the call on a session of
   * its own, here the same recording connection.
   */
  function sqlInstance(
    connection: RecordingConnection,
    registry?: CompositeHandlersRegistry,
  ) {
    return new TestMcpServer({
      connection,
      freshConnection: async () => connection,
      systemType: 'onprem',
      logger: noopLogger,
      accessChecks: denied(),
      ...(registry !== undefined
        ? { handlersRegistry: registry }
        : { exposition: ['readonly', 'data'] }),
    });
  }

  const SERVED: ReadonlyArray<
    readonly [
      string,
      (connection: RecordingConnection) => TestMcpServer,
      string,
      (query: string) => Record<string, unknown>,
    ]
  > = [
    [
      'the MCP path, GetSqlQuery',
      (connection) => sqlInstance(connection),
      'GetSqlQuery',
      (query) => ({ sql_query: query, row_number: 5, background: false }),
    ],
    [
      'the compact path, HandlerGetData',
      (connection) =>
        sqlInstance(
          connection,
          new CompositeHandlersRegistry([
            new CompactDataHandlersGroup({
              connection,
              logger: noopLogger,
              systemType: 'onprem',
            }),
          ]),
        ),
      'HandlerGetData',
      // No background runs on this start: `background` is not listed, and HandlerGetData refuses a name it does not list.
      (query) => ({ sql_query: query, max_rows: 5 }),
    ],
  ];
  for (const [path, build, tool, args] of SERVED) {
    it(`${path}: refuses a query with a denied table, sending nothing`, async () => {
      const connection = recordingConnection();
      const client = await clientOf(build(connection));
      const answer = await client.call(tool, args(REFUSED_QUERY));
      await client.close();
      assert.equal(answer.body.error, 'table_not_allowed');
      assert.equal(answer.body.message, WORDS);
      assert.equal(connection.requests.length, 0);
    });

    it(`${path}: sends a query whose every table is admitted`, async () => {
      const connection = recordingConnection();
      const client = await clientOf(build(connection));
      const answer = await client.call(tool, args(ALLOWED_QUERY));
      await client.close();
      assert.notEqual(answer.body.error, 'table_not_allowed');
      assert.equal(previewed(connection).length, 1, JSON.stringify(answer));
    });
  }

  // HandlerGetData with both: the handler runs sql_query, so its tables are
  // checked and the unread object_name is not.
  const compactOf = (connection: RecordingConnection) =>
    sqlInstance(
      connection,
      new CompositeHandlersRegistry([
        new CompactDataHandlersGroup({
          connection,
          logger: noopLogger,
          systemType: 'onprem',
        }),
      ]),
    );

  it('HandlerGetData with both: refuses the query by its tables, whatever object_name says', async () => {
    const connection = recordingConnection();
    const client = await clientOf(compactOf(connection));
    const answer = await client.call('HandlerGetData', {
      object_name: 'MARA',
      sql_query: REFUSED_QUERY,
      max_rows: 5,
    });
    await client.close();
    assert.equal(answer.body.error, 'table_not_allowed');
    assert.equal(answer.body.message, WORDS);
    assert.equal(connection.requests.length, 0);
  });

  it('HandlerGetData with both: sends an admitted query, the unread object_name unchecked', async () => {
    const connection = recordingConnection();
    const client = await clientOf(compactOf(connection));
    const answer = await client.call('HandlerGetData', {
      object_name: 'MARC',
      sql_query: ALLOWED_QUERY,
      max_rows: 5,
    });
    await client.close();
    assert.notEqual(answer.body.error, 'table_not_allowed');
    const sent = previewed(connection);
    assert.equal(sent.length, 1, JSON.stringify(answer));
    assert.ok(
      String(sent[0]?.data).includes(ALLOWED_QUERY),
      String(sent[0]?.data),
    );
  });

  it('with no table list, sends a query it could not parse as given', async () => {
    const connection = recordingConnection();
    const client = await clientOf(
      new TestMcpServer({
        connection,
        freshConnection: async () => connection,
        systemType: 'onprem',
        logger: noopLogger,
        accessChecks: allowedPackages('Z*'),
        exposition: ['readonly', 'data'],
      }),
    );
    const parsed = mock.method(sqlTables, 'sqlTablesOf');
    const query = 'SELEC * FROM mara';
    const answer = await client.call('GetSqlQuery', {
      sql_query: query,
      row_number: 5,
      background: false,
    });
    await client.close();
    assert.notEqual(answer.body.error, 'table_not_allowed');
    assert.equal(parsed.mock.callCount(), 0);
    const sent = previewed(connection);
    assert.equal(sent.length, 1, JSON.stringify(answer));
    assert.ok(String(sent[0]?.data).includes(query), String(sent[0]?.data));
  });

  it('the exporter path: refuses before the handler, sends an admitted query', async () => {
    const exporter = new HandlerExporter({
      accessChecks: denied(),
      systemType: 'onprem',
      includeData: true,
    });
    const entry = exporter
      .getHandlerEntries()
      .find((each) => each.toolDefinition.name === 'GetSqlQuery');
    assert.ok(entry !== undefined);
    const refusedOn = recordingConnection();
    const refused = answerOf(
      Object(
        await entry.call(
          { connection: refusedOn, logger: noopLogger },
          { sql_query: REFUSED_QUERY, row_number: 5 },
        ),
      ),
    );
    assert.equal(refused.body.error, 'table_not_allowed');
    assert.equal(refused.body.message, WORDS);
    assert.equal(refusedOn.requests.length, 0);
    const allowedOn = recordingConnection();
    await entry.call(
      { connection: allowedOn, logger: noopLogger },
      { sql_query: ALLOWED_QUERY, row_number: 5 },
    );
    assert.equal(previewed(allowedOn).length, 1);
  });
});
