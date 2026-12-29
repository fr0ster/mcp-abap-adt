/**
 * Temporary abapGit links of a script run (`--allow-workaround` on ABAP
 * Cloud, the owner 2026-12-28): the server enforces the rule, not the
 * script.
 *
 * - on a tool the permission added (`temporaryObject`, the set `ro`) a link
 *   goes on, and an unlink only for a repository key the run read from its
 *   own repository list of a package it linked; anything else is refused,
 *   nothing sent;
 * - a link the run made and left is unlinked by its cleanup (`left()`), a
 *   note; one the cleanup cannot remove, or whose key the run never read, is
 *   named among the cleanup's failures (the words tested on the rule: the
 *   abapGit admission stands between the run and the tools);
 * - the run is told no temporary class is allowed: ABAP Cloud has no local
 *   package.
 *
 * Runs in the unit suite on the run harness's fake children and on the rule
 * alone; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import {
  defineTool,
  type HandlerEntry,
} from '../../../lib/handlers/interfaces';
import type { RunnerParentMessage } from '../../../lib/scriptRuns/run';
import {
  deletionWords,
  RunTemporaryObjects,
  temporaryChangeWords,
  temporaryLinkLeftWords,
  temporaryLinksServed,
  temporaryLinkUnknownWords,
  temporaryLinkWords,
  temporaryUnlinkedWords,
  workaroundStartLine,
} from '../../../lib/scriptRuns/temporaryObjects';
import {
  type FakeChild,
  type Stand,
  type StandOptions,
  stand,
  until,
} from './runHarness';

const PACKAGE = 'ZPKG_GIT';
const KEY = '000042';

/** The core abapGit tools a temporary link needs, each recording its calls, marked for the rule. */
function linkTools(calls: string[]): HandlerEntry[] {
  return ['LinkAbapGitRepo', 'ListAbapGitRepos', 'UnlinkAbapGitRepo'].map(
    (name) => {
      const entry = defineTool(
        {
          name,
          description: name,
          inputSchema: z.object({
            package_name: z.string().optional(),
            repository_key: z.string().optional(),
          }),
        },
        async (_context, args) => {
          calls.push(
            `${name} ${args.package_name ?? args.repository_key ?? ''}`,
          );
          return {
            isError: false,
            content: [{ type: 'text' as const, text: 'done' }],
          };
        },
      );
      return { ...entry, temporaryObject: true as const };
    },
  );
}

/** A stand whose snapshot serves the link tools, marked, with the temporary links on. */
function linkStand(options: StandOptions = {}): { s: Stand; calls: string[] } {
  const calls: string[] = [];
  const s = stand({ ...options, entries: linkTools(calls) });
  const input = s.input.bind(s);
  s.input = (script) => {
    const made = input(script);
    if (!('snapshot' in made)) return made;
    return { ...made, snapshot: { ...made.snapshot, temporaryLinks: true } };
  };
  return { s, calls };
}

async function running(
  s: Stand,
): Promise<{ handle: string; child: FakeChild }> {
  const before = s.runner.children.length;
  const answer = s.owner.start(s.input());
  await until(() => s.runner.children.length > before);
  const child = s.runner.children[before];
  assert.ok(child !== undefined);
  child.ready();
  const started = await answer;
  assert.ok('handle' in started && started.state === 'running');
  return { handle: started.handle, child };
}

async function answerOf(child: FakeChild, id: number) {
  await until(() =>
    child.sent.some((sent) => sent.type === 'answer' && sent.id === id),
  );
  const answer = child.sent.find(
    (sent) => sent.type === 'answer' && sent.id === id,
  );
  if (answer?.type !== 'answer') throw new Error('no answer');
  return answer.result;
}

function startOf(
  child: FakeChild,
): Extract<RunnerParentMessage, { type: 'start' }> {
  const start = child.sent.find((sent) => sent.type === 'start');
  if (start?.type !== 'start') throw new Error('no start');
  return start;
}

const textOf = (answer: { content: { text: string }[] }) =>
  answer.content.map((entry) => entry.text).join(' ');

describe('the temporary links of a script run', () => {
  it('the run is told no temporary class is allowed', async () => {
    const { s } = linkStand();
    const { child } = await running(s);
    assert.deepEqual(startOf(child).temporaryObjects, {
      allowed: false,
      package: '',
      prefix: '',
      refused: 'no-permission',
    });
    child.done(0);
  });

  it('an unlink of a repository the run did not link is refused, nothing sent', async () => {
    const { s, calls } = linkStand();
    const { child } = await running(s);
    child.call(1, 'UnlinkAbapGitRepo', { repository_key: '000001' });
    const answer = await answerOf(child, 1);
    assert.equal(answer.isError, true);
    assert.equal(textOf(answer), temporaryLinkWords('UnlinkAbapGitRepo'));
    assert.deepEqual(calls, []);
    child.done(0);
  });

  // A link, a list read and an unlink pass the abapGit admission (endpoint
  // binding, the repository-list pre-read) before the rule sees their
  // answers: run end to end below, and what the rule learns from them is
  // tested on the rule alone after.
});

const REPO_URL = 'https://git.example.invalid/team/r.git';
const REPOS = `key\tpackage\tbranch_name\turl\n${KEY}\t${PACKAGE}\trefs/heads/main\t${REPO_URL}`;
/** SAP's repository list (R1) the admission reads before an unlink: the run's link alone. */
const R1 =
  '<?xml version="1.0" encoding="utf-8"?><abapgitrepo:repositories xmlns:abapgitrepo="http://www.sap.com/adt/abapgit/repositories" xmlns:atom="http://www.w3.org/2005/Atom">' +
  `<abapgitrepo:repository><abapgitrepo:key>${KEY}</abapgitrepo:key><abapgitrepo:package>${PACKAGE}</abapgitrepo:package>` +
  `<abapgitrepo:url>${REPO_URL}</abapgitrepo:url><abapgitrepo:branchName>refs/heads/main</abapgitrepo:branchName>` +
  '<abapgitrepo:status>S</abapgitrepo:status><abapgitrepo:statusText>done</abapgitrepo:statusText></abapgitrepo:repository></abapgitrepo:repositories>';

/**
 * The core abapGit tools as a system serving abapGit answers them, through
 * the abapGit admission: a link, the list naming its key, an unlink that
 * answers `unlink` (`done`, or refused in those words).
 */
function servedLinkStand(unlink: { refused?: string }): {
  s: Stand;
  calls: string[];
  /** Each read of SAP's repository list, by the admission. */
  listReads: string[];
} {
  const calls: string[] = [];
  const listReads: string[] = [];
  const answers: Readonly<Record<string, string>> = {
    LinkAbapGitRepo: '{}',
    ListAbapGitRepos: REPOS,
    UnlinkAbapGitRepo: unlink.refused ?? 'done',
  };
  const entries = Object.entries(answers).map(([name, text]) => {
    const entry = defineTool(
      {
        name,
        description: name,
        inputSchema: z.object({
          package_name: z.string().optional(),
          repository_key: z.string().optional(),
          url: z.string().optional(),
        }),
      },
      async (_context, args) => {
        calls.push(`${name} ${args.package_name ?? args.repository_key ?? ''}`);
        return {
          isError: name === 'UnlinkAbapGitRepo' && unlink.refused !== undefined,
          content: [{ type: 'text' as const, text }],
        };
      },
    );
    return { ...entry, temporaryObject: true as const };
  });
  const s = stand({ entries });
  const input = s.input.bind(s);
  s.input = (script) => {
    const made = input(script);
    if (!('snapshot' in made)) return made;
    const { snapshot } = made;
    return {
      ...made,
      snapshot: {
        ...snapshot,
        temporaryLinks: true,
        abapGit: { ...snapshot.abapGit, servedOn: async () => true },
        // Each run connection answers SAP's repository list with the run's link.
        openConnection: async (born) => {
          const connection = await snapshot.openConnection(born);
          const answer = connection.makeAdtRequest.bind(connection);
          connection.makeAdtRequest = (async (request) =>
            request.url.includes('/abapgit/repos') &&
            listReads.push(request.url) > 0
              ? { data: R1, status: 200, statusText: 'OK', headers: {} }
              : answer(request)) as typeof connection.makeAdtRequest;
          return connection;
        },
      },
    };
  };
  return { s, calls, listReads };
}

describe('a temporary link through the run, its abapGit admission included', () => {
  /** A run that links the package, reads its list, and ends leaving the link. */
  async function leftLink(s: Stand) {
    const { handle, child } = await running(s);
    child.call(1, 'LinkAbapGitRepo', {
      package_name: PACKAGE,
      url: REPO_URL,
    });
    const linked = await answerOf(child, 1);
    assert.notEqual(linked.isError, true, textOf(linked));
    child.call(2, 'ListAbapGitRepos', { package_name: PACKAGE });
    const listed = await answerOf(child, 2);
    assert.notEqual(listed.isError, true, textOf(listed));
    child.done(0);
    await until(() => s.store.finished.length === 1);
    return s.owner.get(handle, s.runs);
  }

  it('the link the run left is unlinked by its cleanup, a note', async () => {
    const { s, calls, listReads } = servedLinkStand({});
    const ended = await leftLink(s);
    // The cleanup's unlink passed the admission's list read, like the run's own calls.
    assert.ok(listReads.length > 0);
    assert.deepEqual(calls, [
      `LinkAbapGitRepo ${PACKAGE}`,
      `ListAbapGitRepos ${PACKAGE}`,
      `UnlinkAbapGitRepo ${KEY}`,
    ]);
    assert.deepEqual(ended?.cleanup_notes, [
      temporaryUnlinkedWords(KEY, PACKAGE),
    ]);
    assert.equal(ended?.cleanup_failures, undefined);
  });

  it('an unlink SAP refuses is named in cleanup_failures, with its words', async () => {
    const { s, calls } = servedLinkStand({ refused: 'repository locked' });
    const ended = await leftLink(s);
    assert.equal(calls.at(-1), `UnlinkAbapGitRepo ${KEY}`);
    assert.deepEqual(ended?.cleanup_failures, [
      temporaryLinkLeftWords(KEY, PACKAGE, 'repository locked'),
    ]);
    assert.equal(ended?.cleanup_notes, undefined);
  });
});

describe('the rule of a temporary link, core', () => {
  const served = { classes: false, links: true } as const;
  const ok = (text: string) => ({
    content: [{ type: 'text' as const, text }],
  });
  const LIST = `key\tpackage\tbranch_name\turl\n000001\tZOTHER\trefs/heads/main\thttps://git.example.invalid/o.git\n${KEY}\t${PACKAGE}\trefs/heads/main\thttps://git.example.invalid/r.git`;

  it("a listed key of another package stays refused after the run's link; its own goes on", () => {
    const links = new RunTemporaryObjects(() => true, served);
    links.answered('LinkAbapGitRepo', { package_name: PACKAGE }, ok('{}'));
    links.answered('ListAbapGitRepos', { package_name: PACKAGE }, ok(LIST));
    assert.equal(
      links.refusal('UnlinkAbapGitRepo', { repository_key: '000001' }),
      temporaryLinkWords('UnlinkAbapGitRepo'),
    );
    assert.equal(
      links.refusal('UnlinkAbapGitRepo', { repository_key: KEY }),
      undefined,
    );
  });

  it('a link the run unlinked is no longer its own, and nothing is left', () => {
    const links = new RunTemporaryObjects(() => true, served);
    links.answered(
      'LinkAbapGitRepo',
      { package_name: PACKAGE.toLowerCase() },
      ok('{}'),
    );
    links.answered('ListAbapGitRepos', { package_name: PACKAGE }, ok(LIST));
    links.answered('UnlinkAbapGitRepo', { repository_key: KEY }, ok('done'));
    assert.equal(
      links.refusal('UnlinkAbapGitRepo', { repository_key: KEY }),
      temporaryLinkWords('UnlinkAbapGitRepo'),
    );
    assert.deepEqual(links.left(), []);
    assert.deepEqual(links.unknownLinks(), []);
  });

  it('a link the run left is unlinked by the cleanup, in its words', () => {
    const links = new RunTemporaryObjects(() => true, served);
    links.answered('LinkAbapGitRepo', { package_name: PACKAGE }, ok('{}'));
    links.answered('ListAbapGitRepos', { package_name: PACKAGE }, ok(LIST));
    const left = links.left();
    assert.deepEqual(left, [
      {
        repositoryKey: KEY,
        packageName: PACKAGE,
        tool: 'UnlinkAbapGitRepo',
        args: { repository_key: KEY },
      },
    ]);
    const [deletion] = left;
    assert.ok(deletion !== undefined);
    const words = deletionWords(deletion);
    assert.equal(words.done, temporaryUnlinkedWords(KEY, PACKAGE));
    assert.ok(words.left('repository locked').includes(KEY));
    assert.ok(words.left('repository locked').includes('repository locked'));
  });

  it('a link whose key the run never read is named, and nothing is sent for it', () => {
    const links = new RunTemporaryObjects(() => true, served);
    links.answered('LinkAbapGitRepo', { package_name: PACKAGE }, ok('{}'));
    assert.deepEqual(links.left(), []);
    assert.deepEqual(links.unknownLinks(), [
      temporaryLinkUnknownWords(PACKAGE),
    ]);
  });

  it("a list read without the run's link teaches it nothing", () => {
    const links = new RunTemporaryObjects(() => true, served);
    links.answered('ListAbapGitRepos', {}, ok(LIST));
    assert.equal(
      links.refusal('UnlinkAbapGitRepo', { repository_key: KEY }),
      temporaryLinkWords('UnlinkAbapGitRepo'),
    );
  });
});

describe('the rule of a temporary link, compact', () => {
  const served = { classes: false, links: true } as const;

  it('HandlerAbapGit: reads and a link go on, a pull or a push is refused', () => {
    const links = new RunTemporaryObjects(() => true, served);
    for (const action of ['repos', 'external_repo', 'file', 'link']) {
      assert.equal(
        links.refusal('HandlerAbapGit', { action }),
        undefined,
        action,
      );
    }
    for (const action of ['pull', 'push', 'switch_branch', 'unlink']) {
      assert.equal(
        links.refusal('HandlerAbapGit', { action, repository_key: KEY }),
        temporaryLinkWords('HandlerAbapGit'),
        action,
      );
    }
  });

  it('the key comes from the list read at detail full; the cleanup unlinks it with HandlerAbapGit', () => {
    const links = new RunTemporaryObjects(() => true, served);
    const ok = (text: string) => ({
      content: [{ type: 'text' as const, text }],
    });
    links.answered(
      'HandlerAbapGit',
      { action: 'link', package_name: PACKAGE },
      ok('{"status":200}'),
    );
    links.answered(
      'HandlerAbapGit',
      { action: 'repos', package_name: PACKAGE, detail: 'full' },
      ok(`{"repos":[{"key":"${KEY}","package":"${PACKAGE}","url":"u"}]}`),
    );
    assert.equal(
      links.refusal('HandlerAbapGit', {
        action: 'unlink',
        repository_key: KEY,
      }),
      undefined,
    );
    assert.deepEqual(links.left(), [
      {
        repositoryKey: KEY,
        packageName: PACKAGE,
        tool: 'HandlerAbapGit',
        args: { action: 'unlink', repository_key: KEY },
      },
    ]);
  });

  it("a failed link is not the run's", () => {
    const links = new RunTemporaryObjects(() => true, served);
    links.answered(
      'LinkAbapGitRepo',
      { package_name: PACKAGE },
      { content: [{ type: 'text', text: 'refused' }], isError: true },
    );
    assert.deepEqual(links.unknownLinks(), []);
    assert.deepEqual(links.left(), []);
  });

  it('a class tool the permission added is refused where only links are served', () => {
    const links = new RunTemporaryObjects(() => true, served);
    assert.equal(
      links.refusal('CreateClass', {
        class_name: 'ZCL_TMP_X',
        package_name: '$TMP',
      }),
      temporaryChangeWords('CreateClass'),
    );
  });

  it('served on ABAP Cloud alone, and the start line says so', () => {
    assert.equal(temporaryLinksServed(true, 'cloud'), true);
    assert.equal(temporaryLinksServed(true, 'onprem'), false);
    assert.equal(temporaryLinksServed(false, 'cloud'), false);
    assert.equal(temporaryLinksServed(undefined, undefined), false);
    assert.ok(workaroundStartLine(true, 'cloud')?.includes('abapGit'));
  });
});
