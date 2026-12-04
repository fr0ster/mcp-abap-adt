/**
 * The SQL line break (#363): how the data tools send every line break of a
 * statement — the caller's and the 255-column wrap's — to the freestyle data
 * preview. SAP_BASIS 751 ends a line only at CRLF; newer releases take CR, LF
 * and CRLF alike. adt-clients 49.1.0 takes it as `getSqlQuery`'s
 * `lineBreak` and sends CRLF when none is given.
 *
 * The consumer decides it for the destination, never the model: a start
 * parameter (`--sql-line-break`, `SAP_SQL_LINE_BREAK`, YAML
 * `sql-line-break`; stdio also reads it from the destination's `.env`), or
 * an embedder's option. Not given, nothing is passed — the server has no
 * second default. A value other than `crlf` or `lf` from outside the type
 * system is refused at the start.
 */

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, it, mock } from 'node:test';
import { handleHandlerGetData } from '../../../compact-readonly-entries/src/handlers/handleHandlerGetData';
import { readHttpConfig } from '../../../server-runtime/src/http/config/httpParameters';
import { readSseConfig } from '../../../server-runtime/src/sse/config/sseParameters';
import { readCoreConfig } from '../../../server-runtime/src/stdio/config/coreParameters';
import {
  readEnvFileContext,
  withEnvFileContext,
} from '../../../server-runtime/src/stdio/config/envFileContext';
import { effectiveSqlLineBreak } from '../../../server-runtime/src/stdio/launcher';
import { EmbeddableMcpServer } from '../../embeddable/EmbeddableMcpServer';
import { handleGetSqlQuery } from '../../handlers/system/readonly/handleGetSqlQuery';
import { handleGetTableContents } from '../../handlers/table/readonly/handleGetTableContents';
import * as clients from '../../lib/clients';
import {
  ParameterRefusal,
  readParameters,
  SQL_LINE_BREAK_ROW,
  type YamlConfig,
} from '../../lib/config';
import { HandlerExporter } from '../../lib/handlers/HandlerExporter';
import type { HandlerContext } from '../../lib/handlers/interfaces';
import { fakeClientOf, okResponse, reading } from '../helpers/fakeClient';

const asked: unknown[] = [];

mock.method(clients, 'createAdtClient', () =>
  fakeClientOf({
    getSqlQuery: async (params: never) => {
      asked.push(params);
      return okResponse(
        reading(
          { columns: [{ name: 'C1', type: 'C' }], rows: [], total_rows: 0 },
          '<raw/>',
        ),
      );
    },
  }),
);

beforeEach(() => {
  asked.length = 0;
});

const contextWith = (lineBreak?: 'crlf' | 'lf'): HandlerContext =>
  ({
    connection: { getSessionId: () => null },
    logger: undefined,
    ...(lineBreak !== undefined && { sqlLineBreak: lineBreak }),
  }) as never;

const read = (
  argv: string[],
  env: NodeJS.ProcessEnv = {},
  yaml: YamlConfig | null = null,
) =>
  readParameters(
    { program: 'sql-line-break', rows: [SQL_LINE_BREAK_ROW], removed: [] },
    argv,
    env,
    yaml,
  ).sqlLineBreak;

describe('the SQL line break is a start parameter of the consumer', () => {
  it('its forms, its values, and no default of the server', () => {
    assert.equal(SQL_LINE_BREAK_ROW.cli, '--sql-line-break');
    assert.equal(SQL_LINE_BREAK_ROW.env, 'SAP_SQL_LINE_BREAK');
    assert.equal(SQL_LINE_BREAK_ROW.yaml, 'sql-line-break');
    assert.deepEqual(SQL_LINE_BREAK_ROW.values, ['crlf', 'lf']);
    assert.equal(SQL_LINE_BREAK_ROW.default, undefined);
    assert.equal(read([]), undefined);
  });

  it('read from each form: the CLI beats the environment, which beats YAML', () => {
    const yaml = { 'sql-line-break': 'crlf' };
    const env = { SAP_SQL_LINE_BREAK: 'lf' };
    assert.equal(read(['--sql-line-break=crlf'], env, yaml), 'crlf');
    assert.equal(read([], env, yaml), 'lf');
    assert.equal(read([], {}, yaml), 'crlf');
    assert.equal(read([], {}, { 'sql-line-break': 'lf' }), 'lf');
  });

  for (const [form, argv, env, yaml] of [
    ['--sql-line-break', ['--sql-line-break=cr'], {}, null],
    ['SAP_SQL_LINE_BREAK', [], { SAP_SQL_LINE_BREAK: 'CRLF2' }, null],
    ['sql-line-break', [], {}, { 'sql-line-break': '\\r\\n' }],
  ] as const) {
    it(`a value other than crlf or lf is refused (${form})`, () => {
      assert.throws(
        () => read([...argv], { ...env }, yaml),
        (error: unknown) =>
          error instanceof ParameterRefusal &&
          error.words.includes(form) &&
          error.words.includes('crlf, lf'),
      );
    });
  }

  it('every binary reads it into its configuration; absent, none', () => {
    const argv = ['--sql-line-break=lf'];
    const http = ['--system-type=onprem', ...argv];
    assert.equal(readCoreConfig(argv, {}).sqlLineBreak, 'lf');
    assert.equal(readHttpConfig(http, {}).sqlLineBreak, 'lf');
    assert.equal(readSseConfig(http, {}).sqlLineBreak, 'lf');
    assert.equal(readCoreConfig([], {}).sqlLineBreak, undefined);
    assert.equal(
      readHttpConfig(['--system-type=onprem'], {}).sqlLineBreak,
      undefined,
    );
    assert.equal(
      readSseConfig(['--system-type=onprem'], {}).sqlLineBreak,
      undefined,
    );
  });
});

describe("stdio: the destination's .env states it too", () => {
  const envFile = (content: string) => {
    const path = join(mkdtempSync(join(tmpdir(), 'sql-lb-')), 'dest.env');
    writeFileSync(path, content);
    return path;
  };
  const stated = (file: string, env: NodeJS.ProcessEnv = {}) =>
    withEnvFileContext(env, readEnvFileContext(envFile(file)));

  it("the destination's SAP_SQL_LINE_BREAK applies when nothing else states it", () => {
    assert.equal(
      effectiveSqlLineBreak(
        readCoreConfig([], {}),
        stated('SAP_SQL_LINE_BREAK=lf\n'),
      ),
      'lf',
    );
  });

  it('the CLI beats the file; the file beats YAML', () => {
    assert.equal(
      effectiveSqlLineBreak(
        readCoreConfig(['--sql-line-break=crlf'], {}),
        stated('SAP_SQL_LINE_BREAK=lf\n'),
      ),
      'crlf',
    );
    assert.equal(
      effectiveSqlLineBreak(
        readCoreConfig([], {}, { 'sql-line-break': 'crlf' }),
        stated('SAP_SQL_LINE_BREAK=lf\n'),
      ),
      'lf',
    );
  });

  it('nothing stated anywhere: none', () => {
    assert.equal(
      effectiveSqlLineBreak(readCoreConfig([], {}), stated('SAP_URL=x\n')),
      undefined,
    );
  });

  it("an invalid value in the destination's .env is refused at the start", () => {
    assert.throws(
      () =>
        effectiveSqlLineBreak(
          readCoreConfig([], {}),
          stated('SAP_SQL_LINE_BREAK=cr\n'),
        ),
      (error: unknown) =>
        error instanceof Error &&
        error.message ===
          'SAP_SQL_LINE_BREAK (environment or env file) must be crlf or lf',
    );
  });
});

describe('every data read passes it to getSqlQuery as lineBreak', () => {
  for (const lineBreak of ['crlf', 'lf'] as const) {
    it(`GetSqlQuery: ${lineBreak}`, async () => {
      await handleGetSqlQuery(contextWith(lineBreak), {
        sql_query: 'SELECT * FROM T',
        row_number: 5,
      });
      assert.deepStrictEqual(asked, [
        { sql_query: 'SELECT * FROM T', row_number: 5, lineBreak },
      ]);
    });

    it(`GetTableContents: ${lineBreak}`, async () => {
      await handleGetTableContents(contextWith(lineBreak), {
        table_name: 'T',
        max_rows: 5,
        detail: 'terse',
      });
      assert.deepStrictEqual(asked, [
        { sql_query: 'SELECT * FROM T', row_number: 5, lineBreak },
      ]);
    });

    it(`compact HandlerGetData, statement and table: ${lineBreak}`, async () => {
      await handleHandlerGetData(contextWith(lineBreak), {
        sql_query: 'SELECT * FROM T',
        max_rows: 5,
      } as never);
      await handleHandlerGetData(contextWith(lineBreak), {
        object_name: 'T',
        max_rows: 5,
      } as never);
      assert.deepStrictEqual(asked, [
        { sql_query: 'SELECT * FROM T', row_number: 5, lineBreak },
        { sql_query: 'SELECT * FROM T', row_number: 5, lineBreak },
      ]);
    });
  }

  it('not set: no lineBreak key at all (adt-clients sends CRLF)', async () => {
    await handleGetSqlQuery(contextWith(), {
      sql_query: 'SELECT * FROM T',
      row_number: 5,
    });
    await handleGetTableContents(contextWith(), {
      table_name: 'T',
      max_rows: 5,
      detail: 'terse',
    });
    assert.deepStrictEqual(asked, [
      { sql_query: 'SELECT * FROM T', row_number: 5 },
      { sql_query: 'SELECT * FROM T', row_number: 5 },
    ]);
    for (const params of asked) {
      assert.equal(Object.hasOwn(params as object, 'lineBreak'), false);
    }
  });
});

describe("HandlerExporter: the embedder's option, not the context, decides", () => {
  const entryOf = (exporter: HandlerExporter) => {
    const entry = exporter
      .getHandlerEntries()
      .find((each) => each.toolDefinition.name === 'GetSqlQuery');
    assert.ok(entry);
    return entry;
  };
  const args = { sql_query: 'SELECT * FROM T', row_number: 5 };

  it('the option reaches getSqlQuery', async () => {
    await entryOf(
      new HandlerExporter({
        systemType: 'onprem',
        includeData: true,
        sqlLineBreak: 'lf',
      }),
    ).call(contextWith(), args);
    assert.deepStrictEqual(asked, [{ ...args, lineBreak: 'lf' }]);
  });

  it("without the option, a context's own value is not read", async () => {
    await entryOf(
      new HandlerExporter({ systemType: 'onprem', includeData: true }),
    ).call(contextWith('lf'), args);
    assert.deepStrictEqual(asked, [args]);
  });
});

describe("EmbeddableMcpServer: the embedder's option reaches every call's context", () => {
  /**
   * The fresh connection a long read opens, sending nothing anywhere:
   * every member it does not state is a no-op (getSqlQuery itself is the
   * mocked client's).
   */
  const fake = () =>
    new Proxy(
      {
        getBaseUrl: async () => 'https://system.example.invalid',
        makeAdtRequest: async () => ({ status: 200, data: '' }),
        getSessionId: () => null,
      } as Record<PropertyKey, unknown>,
      {
        get: (target, key) =>
          key in target
            ? target[key]
            : key === 'then'
              ? undefined
              : () => undefined,
      },
    );
  const hostOptions = () => ({
    connection: {
      getBaseUrl: async () => 'https://system.example.invalid',
      makeAdtRequest: async () => ({ status: 200, data: '' }),
      getSessionId: () => null,
    } as never,
    freshConnection: async () => fake() as never,
    systemType: 'onprem' as const,
    exposition: ['readonly' as const, 'data' as const],
  });
  type Registered = Record<
    string,
    { handler: (args: unknown) => Promise<unknown> }
  >;
  const callGetSqlQuery = (server: EmbeddableMcpServer) =>
    (
      server as unknown as { _registeredTools: Registered }
    )._registeredTools.GetSqlQuery.handler({
      sql_query: 'SELECT * FROM T',
      row_number: 5,
    });

  it('stated: passed as lineBreak', async () => {
    await callGetSqlQuery(
      new EmbeddableMcpServer({ ...hostOptions(), sqlLineBreak: 'lf' }),
    );
    assert.deepStrictEqual(asked, [
      { sql_query: 'SELECT * FROM T', row_number: 5, lineBreak: 'lf' },
    ]);
  });

  it('not stated: none passed', async () => {
    await callGetSqlQuery(new EmbeddableMcpServer(hostOptions()));
    assert.deepStrictEqual(asked, [
      { sql_query: 'SELECT * FROM T', row_number: 5 },
    ]);
  });
});
