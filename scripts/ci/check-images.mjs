#!/usr/bin/env node
// Builds the Docker image of each server variant from the checkout's `npm pack`
// tarballs and checks it — in CI (ci.yml, release.yml) and by hand:
//
//   npm pack --pack-destination <dir> . ./background-runs-memory ./script-runs ./responsible-rules … (every package)
//   node scripts/ci/check-images.mjs --tarballs <dir> [--tag <tag>] [--keep-images] [variant …]
//
// Every image: each package of the release in it was installed from its
// tarball, none from the registry, and @mcp-abap-adt/server-runtime (which
// every binary package depends on) is among them; its binary answers
// --version with its package's version (this checkout's). stdio images: a tools/list over stdin (`docker run -i`) answers.
// Streamable HTTP images: /mcp/health answers 200 and the image's own
// HEALTHCHECK passes; a tools/list and a tools/call with x-sap-* basic
// credentials answer, and the call reaches an ADT stand-in
// (scripts/ci/adt-stand-in.mjs) with exactly that credential.
//
// Each image is started once per set and profile (STARTS). With --set=ro it
// lists no write tool, and with --set=rw it does (the rule bites). Under the
// profile tiny — what a start that names nothing gets, with the set ro — it
// lists exactly tiny's model tools (TINY_MODEL), the profile switch and, with the guides on
// (the default), the guide tools its own @mcp-abap-adt/lib names
// (GUIDE_TOOL_NAMES, read from the image); with MCP_GUIDES=false tiny's
// model tools and FindScript, which is the script library's. On Streamable HTTP
// its call is a long session: SessionOpen, RunScripts in it with the returned
// state_handle — one script that searches through the stand-in, its item
// finished with the script's result — and SessionClose answering closed: true.
//
// Images are tagged mcp-abap-adt-test/<variant>:<tag> (tag `check` unless
// given) and removed at the end unless --keep-images; every container and the
// network the checks start are removed whatever happens. Docker is driven
// through its CLI; nothing is published.
import { execFileSync, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);

/** variant → the checkout directory of its package, its transport. */
const VARIANTS = {
  core: { dir: 'server', transport: 'stdio' },
  compact: { dir: 'compact', transport: 'stdio' },
  http: { dir: 'http', transport: 'http' },
  'compact-http': { dir: 'compact-http', transport: 'http' },
};

/**
 * What the model sees under the profile tiny, by transport: lib's model ceiling
 * (SCRIPT_MODEL_CEILING) as the core sets serve it — the script runs and the
 * resources —, on Streamable HTTP with the long session (SCRIPT_MODEL_CEILING_HTTP).
 * A literal list, since the checker does not import lib; a unit test
 * (src/__tests__/unit/toolSet/tinyModelTools.test.ts) keeps it equal to what
 * each core set serves under it.
 */
const TINY_MODEL_STDIO = [
  'DiscardResource',
  'GetScriptRun',
  'ListResources',
  'ReadResource',
  'RunScript',
  'RunScripts',
  'StopScript',
  'WriteResource',
  'WriteScript',
];
const TINY_MODEL = {
  stdio: TINY_MODEL_STDIO,
  http: [...TINY_MODEL_STDIO, 'SessionClose', 'SessionOpen'].sort(),
};

/** Served beside them, by whatever start has another profile to switch to. */
const PROFILE_SWITCH = 'UseProfile';

/**
 * The starts each image is checked with: the whole set, the read-only one,
 * and — on core's images, whose tiny model the list above is — tiny over
 * both sets, the read-only one as the default of a start that names nothing.
 *
 * @typedef {{ name: string, args: string[], tiny: boolean, writes: boolean }} Start
 */
const WHOLE = [
  { args: ['--set=rw', '--profile=full'], tiny: false, writes: true },
  { args: ['--set=ro', '--profile=full'], tiny: false, writes: false },
];
const TINY = [
  { args: [], tiny: true, writes: false },
  { args: ['--set=rw', '--profile=tiny'], tiny: true, writes: true },
];
/** @returns {Start[]} */
const startsOf = (variant) =>
  [...WHOLE, ...(variant.startsWith('compact') ? [] : TINY)].map((start) => ({
    ...start,
    name: `${variant} ${start.args.join(' ') || '(no set, no profile)'}`,
  }));

/** What stays of them with MCP_GUIDES=false: the script library's own. */
const GUIDES_OFF = ['FindScript'];

/**
 * The guide tools the image's server adds to every set with the guides on:
 * GUIDE_TOOL_NAMES of the @mcp-abap-adt/lib installed in the image — the
 * list the server itself registers from, so the checker keeps no copy.
 */
function guideToolNames(image) {
  return JSON.parse(
    docker([
      'run',
      '--rm',
      '--entrypoint',
      'node',
      '-w',
      '/opt/mcp-abap-adt',
      image,
      '-p',
      "JSON.stringify(require('@mcp-abap-adt/lib').GUIDE_TOOL_NAMES)",
    ]),
  );
}

// ---- arguments ----
let tarballs;
let tag = 'check';
let keepImages = false;
const chosen = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === '--tarballs') tarballs = argv[++i];
  else if (arg === '--tag') tag = argv[++i];
  else if (arg === '--keep-images') keepImages = true;
  else if (Object.hasOwn(VARIANTS, arg)) chosen.push(arg);
  else {
    console.error(
      `unknown argument ${arg}; variants: ${Object.keys(VARIANTS).join(', ')}`,
    );
    process.exit(2);
  }
}
if (tarballs === undefined || !fs.existsSync(tarballs)) {
  console.error('--tarballs <directory of the npm pack tarballs> is required');
  process.exit(2);
}
tarballs = path.resolve(tarballs);
const variants = chosen.length > 0 ? chosen : Object.keys(VARIANTS);

/** The package name of each tarball supplied: the release's packages. */
const RUNTIME = '@mcp-abap-adt/server-runtime';
const released = new Set(
  fs
    .readdirSync(tarballs)
    .filter((file) => file.endsWith('.tgz'))
    .map(
      (file) =>
        JSON.parse(
          execFileSync(
            'tar',
            ['-xzOf', path.join(tarballs, file), 'package/package.json'],
            { encoding: 'utf8' },
          ),
        ).name,
    ),
);
if (!released.has(RUNTIME)) {
  console.error(
    `no tarball of ${RUNTIME} in ${tarballs}: every image needs it, and it would come from the registry`,
  );
  process.exit(2);
}

// ---- docker ----
const docker = (args, options = {}) =>
  execFileSync('docker', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  }).trim();
const containers = new Set();
const network = `mcp-abap-adt-check-${process.pid}`;
let networkMade = false;

function cleanup() {
  for (const name of containers) {
    try {
      docker(['rm', '-f', name]);
    } catch {}
  }
  containers.clear();
  if (networkMade) {
    try {
      docker(['network', 'rm', network]);
    } catch {}
    networkMade = false;
  }
}
process.on('SIGINT', () => {
  cleanup();
  process.exit(130);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(143);
});

// ---- checks ----
let failed = 0;
const results = [];
function check(variant, label, ok, detail) {
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${variant}: ${label}${detail ? ` — ${detail}` : ''}`,
  );
  if (!ok) failed++;
  results.push({ variant, label, ok });
}

/** Write tools: change an object or a transport (the set ro serves none; running and debugging code is in it). */
const WRITE_VERBS = [
  'Create',
  'Update',
  'Delete',
  'Activate',
  'Lock',
  'Unlock',
  'Add',
  'Remove',
  'Move',
  'SortAndCompress',
];
/** Named by a write verb, they change nothing in SAP: a read envelope lives in the server instance. */
const READ_ONLY_BY_NAME = new Set(['CreateReadEnvelope']);
function isWriteTool(name) {
  if (READ_ONLY_BY_NAME.has(name)) return false;
  let rest = name.startsWith('Handler') ? name.slice('Handler'.length) : name;
  if (rest.startsWith('Transport')) rest = rest.slice('Transport'.length);
  return WRITE_VERBS.some((verb) => rest.startsWith(verb));
}

/**
 * Where each package of the release in the image came from: the image's
 * lockfile records every installed package with what it was resolved from — a
 * tarball is `file:…/tarballs/<file>.tgz`, the registry an https URL. Every
 * copy of a released package must be a tarball, and the runtime must be there.
 */
function checkProvenance(variant, image) {
  const lock = JSON.parse(
    docker([
      'run',
      '--rm',
      '--entrypoint',
      'cat',
      image,
      '/opt/mcp-abap-adt/package-lock.json',
    ]),
  );
  const copies = Object.entries(lock.packages ?? {})
    .map(([at, entry]) => ({
      at,
      name: at.slice(at.lastIndexOf('node_modules/') + 'node_modules/'.length),
      entry,
    }))
    .filter(({ at, name }) => at !== '' && released.has(name));
  const foreign = copies.filter(({ entry }) => {
    const resolved = String(entry.resolved ?? '');
    return !(
      resolved.startsWith('file:') &&
      resolved.includes('/tarballs/') &&
      resolved.endsWith('.tgz')
    );
  });
  check(
    variant,
    'every package of the release came from its tarball',
    copies.length > 0 && foreign.length === 0,
    foreign.length > 0
      ? foreign
          .map(
            ({ at, entry }) => `${at} ← ${entry.resolved ?? '(no resolved)'}`,
          )
          .join(', ')
      : `${copies.length} packages`,
  );
  const runtime = copies.filter(({ name }) => name === RUNTIME);
  check(
    variant,
    `${RUNTIME} is installed, from its tarball`,
    runtime.length > 0 && runtime.every((copy) => !foreign.includes(copy)),
    runtime
      .map(({ at, entry }) => `${at} ← ${entry.resolved ?? '(no resolved)'}`)
      .join(', ') || 'absent',
  );
}

/**
 * `guides`: the guide tools a start under tiny serves on top of its model —
 * GUIDE_TOOL_NAMES with the guides on, FindScript with MCP_GUIDES=false.
 */
function checkToolList(variant, start, names, guides) {
  check(
    start.name,
    'tools/list answers',
    names.length > 0,
    `${names.length} tools`,
  );
  if (start.tiny) {
    const expected = [
      PROFILE_SWITCH,
      ...TINY_MODEL[VARIANTS[variant].transport],
      ...guides,
    ].sort();
    const listed = [...names].sort();
    check(
      start.name,
      guides.length > GUIDES_OFF.length
        ? "lists exactly the tiny model's tools and the guide tools"
        : "with MCP_GUIDES=false lists exactly the tiny model's tools and FindScript",
      listed.length === expected.length &&
        listed.every((name, at) => name === expected[at]),
      listed.join(' '),
    );
    return;
  }
  const writes = names.filter(isWriteTool);
  if (!start.writes)
    check(
      start.name,
      'lists no write tool',
      writes.length === 0,
      writes.join(' '),
    );
  else
    check(
      start.name,
      'lists write tools (the --set=ro check bites)',
      writes.length > 0,
      `${writes.length}`,
    );
}

const initialize = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'image-check', version: '0' },
  },
};
const initialized = { jsonrpc: '2.0', method: 'notifications/initialized' };
const toolsList = { jsonrpc: '2.0', id: 2, method: 'tools/list' };
const callOf = (variant) => ({
  jsonrpc: '2.0',
  id: 3,
  method: 'tools/call',
  params: variant.startsWith('compact')
    ? {
        name: 'HandlerSystem',
        arguments: {
          action: 'search_object',
          object_name: 'ZIMAGE_CHECK*',
          background: false,
        },
      }
    : {
        name: 'SearchObject',
        arguments: { object_name: 'ZIMAGE_CHECK*', background: false },
      },
});
const USER = 'IMAGE_CHECK';
const PASSWORD = 'image-check-password';
const BASIC = `Basic ${Buffer.from(`${USER}:${PASSWORD}`).toString('base64')}`;

/** stdio: initialize, then tools/list, over `docker run -i`. */
function stdioToolList(image, name, env = [], args = []) {
  return new Promise((resolve, reject) => {
    containers.add(name);
    const child = spawn(
      'docker',
      [
        'run',
        '-i',
        '--rm',
        '--name',
        name,
        '-e',
        'SAP_SYSTEM_TYPE=onprem',
        ...env.flatMap((pair) => ['-e', pair]),
        image,
        ...args,
      ],
      {
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(
        new Error(`no tools/list answer in 60 s; stderr: ${err.slice(-400)}`),
      );
    }, 60_000);
    child.stdout.on('data', (chunk) => {
      out += chunk;
      for (let at = out.indexOf('\n'); at >= 0; at = out.indexOf('\n')) {
        const line = out.slice(0, at);
        out = out.slice(at + 1);
        if (line.trim() === '') continue;
        const message = JSON.parse(line);
        if (message.id === 1) {
          child.stdin.write(
            `${JSON.stringify(initialized)}\n${JSON.stringify(toolsList)}\n`,
          );
        } else if (message.id === 2) {
          clearTimeout(timer);
          child.stdin.end();
          resolve(message.result.tools.map((tool) => tool.name));
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      err += chunk;
    });
    child.on('error', reject);
    child.stdin.write(`${JSON.stringify(initialize)}\n`);
  });
}

/** The JSON-RPC message of `id` in a response: JSON, or an SSE stream of them. */
async function rpcAnswer(res, id) {
  const text = await res.text();
  if ((res.headers.get('content-type') ?? '').includes('text/event-stream')) {
    for (const line of text.split('\n')) {
      if (!line.startsWith('data:')) continue;
      const message = JSON.parse(line.slice('data:'.length).trim());
      if (message.id === id) return message;
    }
    throw new Error(`no answer to ${id} in the stream`);
  }
  return JSON.parse(text);
}

async function untilHealthy(url) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      return res.status;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

function publishedPort(name, port) {
  const line = docker(['port', name, `${port}/tcp`]).split('\n')[0];
  return Number(line.slice(line.lastIndexOf(':') + 1));
}

/**
 * A tools/call answer of the server under check: MCP's result, whose first
 * content item carries the tool's JSON document as its `text`. The server's
 * own answer, not SAP's: what it holds is read as a document by its fields.
 *
 * @typedef {{
 *   result?: { isError?: boolean, content?: Array<{ type: string, text?: string }> },
 *   error?: unknown,
 * }} ToolCallAnswer
 */

/**
 * The JSON document a tool's answer carries as its first text. A text that is
 * not JSON is a failed check of `variant` naming `tool`, not a crash of the
 * checker: the document is then `undefined`.
 *
 * @param {string} variant
 * @param {string} tool
 * @param {ToolCallAnswer | undefined} message
 */
function answerDocument(variant, tool, message) {
  const text = message?.result?.content?.[0]?.text;
  if (typeof text !== 'string') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    check(
      variant,
      `${tool} answers a JSON document`,
      false,
      text.slice(0, 200),
    );
    return undefined;
  }
}

/** The script RunScripts runs under tiny: a search through the stand-in. */
const TINY_SCRIPT = `const answer = await mcp.call('SearchObject', { object_name: 'ZIMAGE_CHECK*' });
return answer.isError ? 'refused' : 'searched';`;
const TINY_RESULT = 'searched';

/**
 * A Streamable HTTP image's call under tiny: SessionOpen, RunScripts with the
 * returned state_handle, SessionClose. Answers RunScripts' message.
 */
async function tinySessionCall(variant, post) {
  const opened = await rpcAnswer(
    await post({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'SessionOpen', arguments: {} },
    }),
    3,
  );
  const handle = answerDocument(variant, 'SessionOpen', opened)?.state_handle;
  check(
    variant,
    'SessionOpen answers a state_handle',
    opened?.result?.isError !== true && typeof handle === 'string',
    opened?.error ? JSON.stringify(opened.error) : undefined,
  );
  if (typeof handle !== 'string') return opened;
  const res = await post({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: {
      name: 'RunScripts',
      arguments: { runs: [{ script: TINY_SCRIPT }], state_handle: handle },
    },
  });
  check(
    variant,
    'RunScripts with x-sap-* answers 200',
    res.status === 200,
    `${res.status}`,
  );
  const runs = await rpcAnswer(res, 4);
  const items = answerDocument(variant, 'RunScripts', runs)?.runs;
  const item =
    Array.isArray(items) && items.length === 1 ? items[0] : undefined;
  check(
    variant,
    `RunScripts' one item finished with ${JSON.stringify(TINY_RESULT)}`,
    runs?.result?.isError !== true &&
      item?.state === 'finished' &&
      item?.result === TINY_RESULT,
    JSON.stringify(items ?? runs?.error ?? runs?.result),
  );
  const closed = await rpcAnswer(
    await post({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'SessionClose', arguments: { state_handle: handle } },
    }),
    5,
  );
  const closedDocument = answerDocument(variant, 'SessionClose', closed);
  check(
    variant,
    'SessionClose answers closed: true',
    closed?.result?.isError !== true && closedDocument?.closed === true,
    JSON.stringify(closedDocument ?? closed?.error),
  );
  return runs;
}

/** Streamable HTTP: health, the image's HEALTHCHECK, tools/list and a call against the stand-in. */
async function checkListener(variant, start, at, image) {
  const name = start.name;
  if (!networkMade) {
    docker(['network', 'create', network]);
    networkMade = true;
  }
  const adt = `${network}-adt-${variant}-${at}`;
  const server = `${network}-${variant}-${at}`;
  containers.add(adt);
  docker([
    'run',
    '-d',
    '--rm',
    '--name',
    adt,
    '--network',
    network,
    '-p',
    '127.0.0.1::8080',
    '-v',
    `${path.join(repo, 'scripts/ci/adt-stand-in.mjs')}:/stand-in.mjs:ro`,
    '--entrypoint',
    'node',
    image,
    '/stand-in.mjs',
    '8080',
  ]);
  const inner = 3000;
  containers.add(server);
  docker([
    'run',
    '-d',
    '--rm',
    '--name',
    server,
    '--network',
    network,
    '-e',
    'SAP_SYSTEM_TYPE=onprem',
    '-p',
    `127.0.0.1::${inner}`,
    image,
    ...start.args,
  ]);
  const base = `http://127.0.0.1:${publishedPort(server, inner)}`;
  const adtBase = `http://127.0.0.1:${publishedPort(adt, 8080)}`;

  check(
    name,
    `/mcp/health on ${inner} answers 200`,
    (await untilHealthy(`${base}/mcp/health`)) === 200,
  );
  const test = JSON.parse(
    docker([
      'image',
      'inspect',
      '--format',
      '{{json .Config.Healthcheck.Test}}',
      image,
    ]),
  );
  let healthy = false;
  try {
    if (test?.[0] === 'CMD') {
      docker(['exec', server, ...test.slice(1)]);
      healthy = true;
    }
  } catch {}
  check(
    name,
    "the image's HEALTHCHECK passes",
    healthy,
    JSON.stringify(test?.[0]),
  );

  await untilHealthy(`${adtBase}/__requests`);
  const headers = {
    'x-sap-url': `http://${adt}:8080`,
    'x-sap-client': '100',
    'x-sap-login': USER,
    'x-sap-password': PASSWORD,
  };
  let call;
  const post = (body) =>
    fetch(`${base}/mcp/stream/http`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...headers,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
  const list = await rpcAnswer(await post(toolsList), 2);
  if (start.tiny) {
    call = await tinySessionCall(name, post);
  } else {
    const res = await post(callOf(variant));
    check(
      name,
      'tools/call with x-sap-* answers 200',
      res.status === 200,
      `${res.status}`,
    );
    call = await rpcAnswer(res, 3);
  }
  checkToolList(
    variant,
    start,
    (list?.result?.tools ?? []).map((tool) => tool.name),
    start.tiny ? guideToolNames(image) : [],
  );
  if (start.tiny) {
    const off = `${server}-guides-off`;
    containers.add(off);
    docker([
      'run',
      '-d',
      '--rm',
      '--name',
      off,
      '--network',
      network,
      '-e',
      'SAP_SYSTEM_TYPE=onprem',
      '-e',
      'MCP_GUIDES=false',
      '-p',
      `127.0.0.1::${inner}`,
      image,
      ...start.args,
    ]);
    const offBase = `http://127.0.0.1:${publishedPort(off, inner)}`;
    await untilHealthy(`${offBase}/mcp/health`);
    const offList = await rpcAnswer(
      await fetch(`${offBase}/mcp/stream/http`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...headers,
        },
        body: JSON.stringify(toolsList),
        signal: AbortSignal.timeout(60_000),
      }),
      2,
    );
    checkToolList(
      variant,
      start,
      (offList?.result?.tools ?? []).map((tool) => tool.name),
      GUIDES_OFF,
    );
    docker(['rm', '-f', off]);
    containers.delete(off);
  }
  check(
    name,
    `tools/call ${start.tiny ? 'RunScripts' : callOf(variant).params.name} answers`,
    call?.result !== undefined,
    call?.error ? JSON.stringify(call.error) : undefined,
  );
  const seen = await (await fetch(`${adtBase}/__requests`)).json();
  // Every ADT request carries the headers' credential, the search among them;
  // the logoff goes with the session cookie alone. No other credential at all.
  const adtRequests = seen.filter((request) =>
    request.url.startsWith('/sap/bc/adt/'),
  );
  check(
    name,
    'the call reached the ADT stand-in with the x-sap-* credential',
    adtRequests.some((request) =>
      request.url.startsWith('/sap/bc/adt/repository/informationsystem/search'),
    ) &&
      adtRequests.every((request) => request.authorization === BASIC) &&
      seen.every(
        (request) =>
          request.authorization === null || request.authorization === BASIC,
      ),
    seen
      .map(
        (r) =>
          `${r.method} ${r.url.split('?')[0]} ${r.authorization === BASIC ? 'basic' : r.authorization === null ? 'none' : 'OTHER'}`,
      )
      .join(', '),
  );
  for (const container of [server, adt]) {
    docker(['rm', '-f', container]);
    containers.delete(container);
  }
}

const images = [];
try {
  for (const variant of variants) {
    const { dir, transport } = VARIANTS[variant];
    const version = JSON.parse(
      fs.readFileSync(path.join(repo, dir, 'package.json'), 'utf8'),
    ).version;
    const image = `mcp-abap-adt-test/${variant}:${tag}`;
    console.log(`\n== ${variant} (${transport}) → ${image}`);
    try {
      execFileSync(
        'docker',
        [
          'build',
          '--quiet',
          '--build-arg',
          `VARIANT=${variant}`,
          '--build-arg',
          'PACKAGE_SOURCE=tarballs',
          '--build-context',
          `tarballs=${tarballs}`,
          '-t',
          image,
          path.join(repo, 'docker'),
        ],
        { stdio: ['ignore', 'ignore', 'inherit'] },
      );
      images.push(image);
      check(variant, 'image builds from the tarballs', true);
    } catch {
      check(variant, 'image builds from the tarballs', false);
      continue;
    }
    try {
      checkProvenance(variant, image);
      const answered = docker(['run', '--rm', image, '--version']);
      check(
        variant,
        `--version answers ${version}`,
        answered === version,
        answered,
      );
      for (const [at, start] of startsOf(variant).entries()) {
        if (transport === 'http') {
          await checkListener(variant, start, at, image);
          continue;
        }
        const container = `${network}-${variant}-${at}`;
        checkToolList(
          variant,
          start,
          await stdioToolList(image, container, [], start.args),
          start.tiny ? guideToolNames(image) : [],
        );
        if (start.tiny)
          checkToolList(
            variant,
            start,
            await stdioToolList(
              image,
              `${container}-guides-off`,
              ['MCP_GUIDES=false'],
              start.args,
            ),
            GUIDES_OFF,
          );
      }
    } catch (error) {
      check(
        variant,
        'the checks ran to their end',
        false,
        String(error?.message ?? error),
      );
    }
    cleanup();
  }
} finally {
  cleanup();
  if (!keepImages) {
    for (const image of images) {
      try {
        docker(['image', 'rm', image]);
      } catch {}
    }
  }
}

console.log('\n== summary');
for (const variant of variants) {
  const own = results.filter(
    (result) =>
      result.variant === variant || result.variant.startsWith(`${variant} `),
  );
  const bad = own.filter((result) => !result.ok);
  console.log(
    `${bad.length === 0 ? 'ok  ' : 'FAIL'} ${variant}: ${own.length - bad.length}/${own.length} checks${bad.length ? ` — failed: ${bad.map((r) => `${r.variant}: ${r.label}`).join('; ')}` : ''}`,
  );
}
process.exit(failed === 0 ? 0 : 1);
