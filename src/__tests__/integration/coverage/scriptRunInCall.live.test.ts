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
 * Two more cases stop a waiting run, each in a long session of its own,
 * after one short run there logged its SAP connection on: an inline script
 * of 300 reads of the shared class (`GetClass`, read only; bounded if it is
 * never stopped), stopped once about three seconds of `server/discover`
 * round trips have passed (the server marks no start the test could see;
 * no timer). A `notifications/cancelled` POST carrying the session's
 * `x-mcp-state-handle` (sent again, each after the previous one answered,
 * until the call answers) makes the call answer the run `stopped`; the
 * close of the call's own POST leaves the run listed `stopped` by
 * `GetScriptRun` (a run not stopped would end `finished`). After each, a
 * run in the same session finishes: the session survives.
 *
 * A last case sends the session's handle with an invented user and a dummy
 * password on the same system (never a real SAP user): it is answered byte
 * for byte as an unknown handle is, and the server writes nothing for it
 * but its own request lines — the pool refuses it before any instance,
 * connection or logon.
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

    /** SessionOpen: the long session's handle. */
    async function openSession(): Promise<string> {
      const opened = resultOfPosted(
        await modern(
          'tools/call',
          { name: 'SessionOpen', arguments: {} },
          { name: 'SessionOpen' },
        ),
      );
      return String(documentOf(opened).state_handle);
    }

    async function closeSession(handle: string): Promise<void> {
      const closed = resultOfPosted(
        await modern(
          'tools/call',
          { name: 'SessionClose', arguments: {} },
          { name: 'SessionClose', handle },
        ),
      );
      assert.notEqual(closed.isError, true, JSON.stringify(closed));
    }

    /** A waiting RunScript of `script` in `handle`: its request id, its answer, and a way to drop its POST. */
    function waitingRun(
      handle: string,
      script: string,
    ): {
      requestId: number;
      posted: Promise<Posted | 'dropped'>;
      drop: () => void;
    } {
      const requestId = id++;
      const controller = new AbortController();
      const posted = fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...headers,
          ...modernHeaders('tools/call', 'RunScript'),
          'x-mcp-state-handle': handle,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: requestId,
          method: 'tools/call',
          params: {
            name: 'RunScript',
            arguments: { script },
            _meta: modernMeta(true),
          },
        }),
        signal: controller.signal,
      }).then(
        async (response): Promise<Posted> => ({
          status: response.status,
          text: await response.text(),
        }),
        (): 'dropped' => 'dropped',
      );
      return { requestId, posted, drop: () => controller.abort() };
    }

    /** A notification of `method` with `params`, carrying `handle`. */
    function notify(
      method: string,
      params: Record<string, unknown>,
      handle: string,
    ): Promise<Posted> {
      return post(
        url,
        {
          jsonrpc: '2.0',
          method,
          params: { ...params, _meta: modernMeta(true) },
        },
        {
          ...headers,
          ...modernHeaders(method),
          'x-mcp-state-handle': handle,
        },
      );
    }

    /** A run in `handle` that returns 9 answers finished: the session lives on. */
    async function sessionLivesOn(handle: string): Promise<void> {
      const next = await waitingRun(handle, 'return 9').posted;
      assert.notEqual(next, 'dropped');
      if (next === 'dropped') return;
      const document = documentOf(resultOfPosted(next));
      assert.equal(document.state, 'finished', next.text);
      assert.equal(document.result, 9);
    }

    /** A run of `reads` reads of the shared class `name` (read only): long enough to be stopped, bounded if it is not. */
    const readLoop = (name: string, reads: number) =>
      `for (let i = 0; i < ${reads}; i += 1) await mcp.call('GetClass', { class_name: ${JSON.stringify(name)} }); return ${reads};`;

    /** Round trips of server/discover until `ms` passed (a run starts meanwhile; no timer). */
    async function paced(ms: number): Promise<void> {
      const until = Date.now() + ms;
      while (Date.now() < until) await modern('server/discover', {});
    }

    /** One short run first, so the session's SAP connection is logged on before the run under test. */
    async function warm(handle: string, name: string): Promise<void> {
      const first = await waitingRun(handle, readLoop(name, 1)).posted;
      assert.notEqual(first, 'dropped');
      if (first === 'dropped') return;
      assert.equal(
        documentOf(resultOfPosted(first)).state,
        'finished',
        first.text,
      );
    }

    it('notifications/cancelled with the session handle stops the waiting run: the call answers it stopped; the session survives', async (t) => {
      if (!scriptRunsSupported()) return t.skip(SCRIPT_RUNS_UNSUPPORTED);
      const name = sharedClass();
      if (name === undefined) {
        return t.skip('shared_dependencies.classes names no class');
      }
      const handle = await openSession();
      try {
        await warm(handle, name);
        const run = waitingRun(handle, readLoop(name, 300));
        let answered = false;
        void run.posted.then(() => {
          answered = true;
        });
        await paced(3000);
        let sent = 0;
        while (!answered && sent < 5000) {
          const cancelled = await notify(
            'notifications/cancelled',
            { requestId: run.requestId, reason: 'live cancel case' },
            handle,
          );
          assert.equal(cancelled.status, 202, cancelled.text);
          sent += 1;
        }
        const posted = await run.posted;
        assert.notEqual(posted, 'dropped');
        if (posted === 'dropped') return;
        const document = documentOf(resultOfPosted(posted));
        assert.equal(document.state, 'stopped', posted.text);
        console.log(
          `[scriptRunInCall] cancel: stopped after ${sent} cancel POST(s)`,
        );
        await sessionLivesOn(handle);
      } finally {
        await closeSession(handle);
      }
    });

    it("the close of the call's own POST stops its run: listed stopped; the session survives", async (t) => {
      if (!scriptRunsSupported()) return t.skip(SCRIPT_RUNS_UNSUPPORTED);
      const name = sharedClass();
      if (name === undefined) {
        return t.skip('shared_dependencies.classes names no class');
      }
      const handle = await openSession();
      try {
        await warm(handle, name);
        const run = waitingRun(handle, readLoop(name, 300));
        await paced(3000);
        run.drop();
        assert.equal(await run.posted, 'dropped');
        // The listed states, read from the answer (a network document).
        let states: unknown[] = [];
        let reads = 0;
        do {
          const listed = await modern(
            'tools/call',
            { name: 'GetScriptRun', arguments: {} },
            { name: 'GetScriptRun', handle },
          );
          const runs: unknown = documentOf(resultOfPosted(listed)).runs;
          states = Array.isArray(runs)
            ? runs.map((each: unknown) => Reflect.get(Object(each), 'state'))
            : [];
          reads += 1;
        } while (states.includes('running') && reads < 5000);
        // The warm-up run finished; the dropped one stopped (one left to run would end finished).
        assert.deepEqual([...states].sort(), ['finished', 'stopped']);
        console.log(
          `[scriptRunInCall] drop: listed stopped after ${reads} read(s)`,
        );
        await sessionLivesOn(handle);
      } finally {
        await closeSession(handle);
      }
    });

    it("the session's handle with an invented user and a dummy password: answered as an unknown handle, nothing sent to SAP", async (t) => {
      if (!scriptRunsSupported()) return t.skip(SCRIPT_RUNS_UNSUPPORTED);
      const handle = await openSession();
      try {
        // An invented user on the same system: never a real SAP user, and
        // refused by the server before anything is built or sent.
        const foreign: Record<string, string> = {};
        for (const [name, value] of Object.entries(headers)) {
          if (name === 'x-sap-url' || name === 'x-sap-client') {
            foreign[name] = value;
          }
        }
        foreign['x-sap-login'] = 'MCP_NO_SUCH_USER';
        foreign['x-sap-password'] = 'dummy-password';
        const as = (sap: Record<string, string>, named: string) =>
          post(
            url,
            {
              jsonrpc: '2.0',
              id: 9001,
              method: 'tools/call',
              params: {
                name: 'RunScript',
                arguments: { script: 'return 1' },
                _meta: modernMeta(true),
              },
            },
            {
              ...sap,
              ...modernHeaders('tools/call', 'RunScript'),
              'x-mcp-state-handle': named,
            },
          );
        const before = server?.child.stderr().length ?? 0;
        const refused = await as(foreign, handle);
        const written = (server?.child.stderr() ?? '').slice(before);
        const unknown = await as(foreign, `${handle}x`);
        assert.equal(refused.status, unknown.status);
        assert.equal(refused.text, unknown.text);
        assert.ok(
          refused.text.includes('state is not available'),
          refused.text,
        );
        // What the server wrote for it: its own request lines alone — no
        // logon, no connection, no SAP answer.
        for (const line of written.split('\n')) {
          if (line.trim() === '') continue;
          assert.ok(line.startsWith('[StreamableHttpServer] '), line);
        }
        console.log(
          `[scriptRunInCall] foreign pair: ${refused.status}, byte-identical to an unknown handle`,
        );
        await sessionLivesOn(handle);
      } finally {
        await closeSession(handle);
      }
    });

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
