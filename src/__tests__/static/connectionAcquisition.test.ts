/**
 * Every path that hands a connection to work, enumerated (the owner's one
 * kind, 2026-11-17): the main connection (`getConnection`), a fresh one
 * (`openFreshConnection`, the host's factory inside it), a connection the
 * factory builds (`createAbapConnection`) and the configured one
 * (`getManagedConnection`). Each acquisition is pinned by file and count,
 * so a new path fails here until it is reviewed for the kind check — and
 * the points a connection passes check the kind before it is handed on:
 * `getConnection` and a stdio start's `bornAtStart` (`kindRefusal`), and
 * `openFreshConnection` (`admitOnKind`, before the host's connection is
 * connected). Pinned beside them: a source resolved, a birth, a build.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../helpers/repoRoot';
import { filesUnder } from '../unit/sources/helpers/repoFiles';

const ROOT = repositoryRoot(__dirname);

/** The production sources: every package's `src`, tests and builds left out. */
function productionSources(): string[] {
  const roots = fs
    .readdirSync(ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(ROOT, entry.name, 'src'))
    .filter((dir) => fs.existsSync(dir));
  roots.push(path.join(ROOT, 'src'));
  // The shared listing (`helpers/repoFiles.ts`), its skipped directories
  // left out; no tests or typechecks.
  return [...new Set(roots)].flatMap((root) =>
    filesUnder(root).filter((file) => {
      const segments = path.relative(root, file).split(path.sep);
      return (
        !segments.includes('__tests__') &&
        !segments.includes('__typechecks__') &&
        file.endsWith('.ts') &&
        !file.endsWith('.d.ts')
      );
    }),
  );
}

/** How often `needle` occurs in `text`, plain string search. */
function count(text: string, needle: string): number {
  let at = text.indexOf(needle);
  let n = 0;
  while (at >= 0) {
    n += 1;
    at = text.indexOf(needle, at + needle.length);
  }
  return n;
}

const PRIMITIVES = [
  '.getConnection(',
  'openFreshConnection(',
  'hostFactories.get(',
  'createAbapConnection(',
  'getManagedConnection(',
  // The builders and connectors beside them: a source resolved, a birth
  // (a logon or a leftover session taken up), a connection built.
  '.source.resolve(',
  'bornAtStart(',
  'birthEntry(',
  'buildConnection(',
  'connectedLogon(',
  // A call site's connection source (spec §6.1): `admitAndExecute` takes a
  // call's connection through it, and every site that is built declares
  // one. A new site (a script run's) is pinned here, and reviewed for the
  // kind check, before it passes.
  'connections.get(',
  'connections: {',
] as const;

/** The reviewed acquisitions: file → primitive → count (declarations and comments included). */
const PINNED: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'server-runtime/src/stdio/StdioServer.ts': {
    '.getConnection(': 2,
    'bornAtStart(': 1,
  },
  'src/embeddable/BaseMcpServer.ts': {
    // A tool call's two takes (the first, and the stale one taken again)
    // are `admitAndExecute`'s, through its call site's `connections.get`;
    // the instance's site (`callSite`) answers it with `getConnection`.
    '.getConnection(': 4,
    'connections: {': 1,
    // A script run's main connection (`scriptRunSource`), opened from the
    // starting call's connection: `openFreshConnection` checks its kind.
    'openFreshConnection(': 1,
    '.source.resolve(': 3,
    'birthEntry(': 3,
    'bornAtStart(': 1,
    'buildConnection(': 4,
    'connectedLogon(': 3,
    'createAbapConnection(': 3,
  },
  'src/embeddable/admission/admitAndExecute.ts': {
    'connections.get(': 2,
    'connections: {': 1,
  },
  'src/handlers/package/high/handleDeletePackage.ts': {
    'openFreshConnection(': 1,
  },
  'src/lib/backgroundRuns/run.ts': { 'openFreshConnection(': 1 },
  'src/lib/clients.ts': { 'getManagedConnection(': 1 },
  'src/lib/connectionFactory.ts': { 'createAbapConnection(': 2 },
  'src/lib/debugger/ports.ts': { 'openFreshConnection(': 1 },
  'src/lib/longCall.ts': { 'openFreshConnection(': 1 },
  // A script run's call site (spec §5.3): its `get` checks the kind on every
  // take, as `getConnection` does (pinned below).
  'src/lib/scriptRuns/dispatcher.ts': { 'connections: {': 1 },
  // A script run's own connections on the exporter paths (spec §6.3):
  // without the exporter's factory, `openFreshConnection` from the starting
  // connection; with it, `acquireFreshConnection` — the kind of the starting
  // connection checked there (pinned below).
  'src/lib/scriptRuns/runConnections.ts': { 'openFreshConnection(': 3 },
  'src/lib/packageSessions.ts': {
    'openFreshConnection(': 3,
    // The open, and `inheritFreshConnectionFactory`: a script run's main
    // connection opens fresh ones as the instance's does.
    'hostFactories.get(': 2,
    'createAbapConnection(': 1,
  },
  'src/lib/utils.ts': {
    'getManagedConnection(': 4,
    'createAbapConnection(': 2,
  },
};

describe('the paths that hand a connection to work', () => {
  it('are exactly the reviewed ones — a new one is reviewed for the kind check here', () => {
    const found: Record<string, Record<string, number>> = {};
    for (const file of productionSources()) {
      const text = fs.readFileSync(file, 'utf8');
      for (const primitive of PRIMITIVES) {
        const n = count(text, primitive);
        if (n === 0) continue;
        const key = path.relative(ROOT, file).split(path.sep).join('/');
        found[key] = { ...(found[key] ?? {}), [primitive]: n };
      }
    }
    assert.deepStrictEqual(found, PINNED);
  });

  it("the instance's call site takes a call's connection with getConnection", () => {
    const text = fs.readFileSync(
      path.join(ROOT, 'src/embeddable/BaseMcpServer.ts'),
      'utf8',
    );
    const start = text.indexOf('protected callSite(): CallSite {');
    assert.ok(start > 0);
    const site = text.slice(start, text.indexOf('\n  }\n', start));
    const block = site.slice(site.indexOf('connections: {'));
    const get = block.indexOf('get: (signal) => this.getConnection(signal),');
    assert.ok(get > 0);
    assert.ok(get < block.indexOf('\n      },'));
  });

  it("a script run's call site takes a call's connection through the kind check", () => {
    const text = fs.readFileSync(
      path.join(ROOT, 'src/lib/scriptRuns/dispatcher.ts'),
      'utf8',
    );
    const block = text.slice(text.indexOf('connections: {'));
    assert.ok(block.includes('get: (signal) => take(signal),'));
    // The take is the call's session's, of the sessions every run context
    // shares (`runSessions`); the server's run requires a kind.
    const detached = text.slice(
      text.indexOf('export function detachedContext('),
    );
    assert.ok(
      detached.includes(
        'const own = (signal: AbortSignal) => session.take(signal);',
      ),
    );
    // A call recorded into an envelope sends nothing: it reads the run's main
    // connection, taken through the check at the run's start, else its own.
    assert.ok(
      detached.includes(
        '(recorded ? sessions.main() : undefined) ?? (await own(signal));',
      ),
    );
    assert.ok(detached.includes('kindRequired: true,'));
    const sessions = text.slice(
      text.indexOf('export function runSessions('),
      text.indexOf('export function trackRunCall<'),
    );
    const take = sessions.slice(sessions.indexOf('const take = async ('));
    // No kind (where one is required): refused before anything is opened;
    // another kind: refused before the connection is handed on.
    const refusedFirst = take.indexOf(
      "new ServerRefusal('system_type_required')",
    );
    assert.ok(refusedFirst > 0);
    assert.ok(refusedFirst < take.indexOf('entry.opening ??= open('));
    assert.ok(
      take.indexOf('admitOnKind(current, kind)') >
        take.indexOf('current = await entry.opening'),
    );
    assert.ok(
      take.indexOf('admitOnKind(current, kind)') <
        take.indexOf('return current'),
    );
  });

  it("an exporter run's take is the shared one, checking the stated kind on every take", () => {
    // Its connections come from the run's source (`runConnections.ts`,
    // pinned above); the exporter's kind, when stated, is checked on each
    // one taken (`runSessions`, pinned in the case above).
    const text = fs.readFileSync(
      path.join(ROOT, 'src/lib/scriptRuns/exporterContext.ts'),
      'utf8',
    );
    const built = text.slice(text.indexOf('runSessions({'));
    assert.ok(built.includes('systemType: exporter.systemType,'));
    assert.ok(built.includes('kindRequired: false,'));
    assert.ok(!text.includes('admitOnKind('));
  });

  it('getConnection checks the one kind before it resolves, builds or hands on', () => {
    const text = fs.readFileSync(
      path.join(ROOT, 'src/embeddable/BaseMcpServer.ts'),
      'utf8',
    );
    const start = text.indexOf('protected async getConnection(');
    const body = text.slice(start, text.indexOf('\n  }\n', start));
    const check = body.indexOf('this.kindRefusal()');
    assert.ok(check > 0);
    assert.ok(check < body.indexOf('return context.connection'));
    assert.ok(check < body.indexOf('context.source.resolve('));
  });

  it('bornAtStart checks the one kind before it resolves or builds', () => {
    const text = fs.readFileSync(
      path.join(ROOT, 'src/embeddable/BaseMcpServer.ts'),
      'utf8',
    );
    const start = text.indexOf('protected async bornAtStart(');
    const body = text.slice(start, text.indexOf('\n  }\n', start));
    const check = body.indexOf('this.kindRefusal()');
    assert.ok(check > 0);
    assert.ok(check < body.indexOf('context.source.resolve('));
    assert.ok(check < body.indexOf('this.birthEntry('));
  });

  it('openFreshConnection checks the host’s connection before it connects it', () => {
    const text = fs.readFileSync(
      path.join(ROOT, 'src/lib/packageSessions.ts'),
      'utf8',
    );
    const bodyOf = (declaration: string) => {
      const start = text.indexOf(declaration);
      assert.ok(start > 0);
      return text.slice(start, text.indexOf('\n}\n', start));
    };
    // The host's factory goes to the one acquisition…
    const open = bodyOf('export async function openFreshConnection(');
    const factory = open.indexOf('hostFactories.get(');
    assert.ok(factory > 0);
    assert.ok(
      open.indexOf(
        'acquireFreshConnection(connection, logger, factory',
        factory,
      ) > factory,
    );
    // …which checks the kind of what it returned before its connect.
    const acquire = bodyOf('export async function acquireFreshConnection(');
    const returned = acquire.indexOf('await factory()');
    const check = acquire.indexOf('admitOnKind(', returned);
    assert.ok(returned > 0);
    assert.ok(check > returned);
    assert.ok(check < acquire.indexOf('connectedOrClosed(given'));
  });
});
