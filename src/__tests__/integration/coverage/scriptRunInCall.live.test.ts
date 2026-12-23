/**
 * A script run answers in its call, live, on premise, over Streamable HTTP
 * in the 2026-07-28 era (owner, 2026-12-23: MCP tools are synchronous): the
 * HTTP binary from the build (`npm run build` first) is started as a child
 * after the parent's own guarded logon (`testConnectionLogOn`), and raw
 * 2026-07-28 POSTs — whose `_meta` lists the MCP tasks extension in the
 * client capabilities, as Claude Code's do on every request — open a long
 * session, run one library script by its URI (`analysis/classes.js` over
 * the first shared class) with `RunScript`, `wait` absent, and close the
 * session. The run's call answers `resultType: complete` with the run's
 * document (`finished`), never a task; `server/discover` names no
 * extension, and `tasks/get` is a method the server does not know.
 *
 * Read only: the script reads one shared class (`shared_dependencies.classes`)
 * and stores what it read in session resources, which end with the session;
 * nothing in SAP is created, changed or deleted. On premise only.
 *
 * **What is covered.** No coverage key: every call goes to the child
 * directly, never `liveCall`.
 *
 * **No timer.** A call is answered by its response; the child is stopped
 * and its exit awaited.
 */
import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import {
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunsSupported,
} from '../../../../script-runs/src/launch';
import {
  modernHeaders,
  modernMeta,
  type Posted,
  post,
  resultOfPosted,
} from '../../../../server-runtime/src/http/__tests__/modernClient';
import { loadTestConfig } from '../helpers/configHelpers';
import { liveSuite } from '../helpers/live';
import {
  binaryPath,
  childEnvironment,
  type GuardedHttpServer,
  getHardModeConfig,
  LISTENING_LINE,
  launchHttpScript,
  sessionHeaders,
  testConnectionLogOn,
} from '../helpers/testers/hardMode';

/** The endpoint's path on the HTTP binary. */
const ENDPOINT = '/mcp/stream/http';

/** The address the child's listening line names (its stderr, read by plain code). */
function listeningAddress(stderr: string): string {
  const at = stderr.indexOf(LISTENING_LINE);
  assert.ok(at >= 0, stderr);
  const from = at + LISTENING_LINE.length;
  const end = stderr.indexOf('\n', from);
  return stderr.slice(from, end < 0 ? undefined : end).trim();
}

/** The first shared class's name in the test config, read at run time (a file). */
function sharedClass(): string | undefined {
  const shared: unknown = Reflect.get(
    Object(loadTestConfig()),
    'shared_dependencies',
  );
  const classes: unknown = Reflect.get(Object(shared), 'classes');
  if (!Array.isArray(classes)) return undefined;
  const name: unknown = Reflect.get(Object(classes[0]), 'name');
  return typeof name === 'string' && name !== '' ? name : undefined;
}

/** The JSON document of a tool result's one text. */
function documentOf(result: Record<string, unknown>): Record<string, unknown> {
  const content = result.content;
  assert.ok(Array.isArray(content), JSON.stringify(result));
  return JSON.parse(String(content[0]?.text));
}

liveSuite(
  ['onprem'],
  'a script run answers in its call (2026-07-28, Streamable HTTP)',
  () => {
    let server: GuardedHttpServer | undefined;
    let url = '';
    let headers: Record<string, string> = {};
    let id = 1;

    before(async () => {
      if (!scriptRunsSupported()) return;
      const config = loadTestConfig();
      headers = getHardModeConfig(config).headers ?? sessionHeaders(config);
      server = await launchHttpScript({
        argv: [
          binaryPath('http', 'full'),
          '--system-type=onprem',
          '--set=ro',
          '--profile=full',
          '--script-library=on',
          '--host=127.0.0.1',
          // Port 0: the server announces the port the system chose.
          '--port=0',
        ],
        env: childEnvironment(),
        path: ENDPOINT,
        logOn: testConnectionLogOn,
      });
      url = `http://${listeningAddress(server.child.stderr())}${ENDPOINT}`;
    });

    after(async () => {
      await server?.close();
    });

    /** A 2026-07-28 request of `method`, its `_meta` listing the tasks extension. */
    function modern(
      method: string,
      params: Record<string, unknown>,
      extra: { name?: string; handle?: string } = {},
    ): Promise<Posted> {
      return post(
        url,
        {
          jsonrpc: '2.0',
          id: id++,
          method,
          params: { ...params, _meta: modernMeta(true) },
        },
        {
          ...headers,
          ...modernHeaders(method, extra.name),
          ...(extra.handle !== undefined && {
            'x-mcp-state-handle': extra.handle,
          }),
        },
      );
    }

    it('RunScript of a library script, wait absent: resultType complete with the finished run, no task', async (t) => {
      if (!scriptRunsSupported()) return t.skip(SCRIPT_RUNS_UNSUPPORTED);
      const name = sharedClass();
      if (name === undefined) {
        return t.skip('shared_dependencies.classes names no class');
      }
      const discovered = resultOfPosted(await modern('server/discover', {}));
      assert.equal('extensions' in Object(discovered.capabilities), false);

      const opened = resultOfPosted(
        await modern(
          'tools/call',
          { name: 'SessionOpen', arguments: {} },
          { name: 'SessionOpen' },
        ),
      );
      const handle = String(documentOf(opened).state_handle);
      try {
        const started = Date.now();
        const posted = await modern(
          'tools/call',
          {
            name: 'RunScript',
            arguments: {
              script_uri: 'mcp-abap://library/analysis/classes.js',
              args: { classes: [name] },
            },
          },
          { name: 'RunScript', handle },
        );
        const ms = Date.now() - started;
        assert.equal(posted.status, 200, posted.text);
        const result = resultOfPosted(posted);
        assert.equal(result.resultType, 'complete', posted.text);
        assert.equal('taskId' in result, false, posted.text);
        const document = documentOf(result);
        assert.equal(document.state, 'finished', posted.text);
        assert.equal(typeof document.handle, 'string');
        console.log(
          `[scriptRunInCall] RunScript answered in its call: ${ms} ms, ${Buffer.byteLength(posted.text)} bytes`,
        );

        const tasksGet = await modern('tasks/get', { taskId: document.handle });
        assert.equal(tasksGet.status, 404, tasksGet.text);
        assert.ok(tasksGet.text.includes('-32601'), tasksGet.text);
      } finally {
        const closed = resultOfPosted(
          await modern(
            'tools/call',
            { name: 'SessionClose', arguments: {} },
            { name: 'SessionClose', handle },
          ),
        );
        assert.notEqual(closed.isError, true, JSON.stringify(closed));
      }
    });
  },
);
