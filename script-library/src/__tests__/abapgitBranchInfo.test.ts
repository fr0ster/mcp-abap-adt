/**
 * `abapgit-branch-info` (workaround, ABAP Cloud), run in real QuickJS
 * against a fake of the abapGit tools it calls, core and compact: it checks
 * the remote without a link, links the package, finds the link's key in the
 * repository list, reads the remote's `.abapgit.xml` and unlinks only the
 * link it made — also when a read failed. Its live run waits for the cloud
 * trial (January 2027); nothing here reaches a system.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import { shippedLibrary } from '../index';
import { FixtureServer } from './fixtures/analysisCorpus';
import { NO_TEMPORARY, runScript } from './quickjsRun';

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];

const URL = 'https://git.example.invalid/team/repo.git';
const BRANCH = 'refs/heads/main';
const PACKAGE = 'ZPKG_GIT';
const KEY = '000042';
const SHA = '0123456789abcdef0123456789abcdef01234567';
const SETTINGS =
  '<?xml version="1.0" encoding="utf-8"?>\n<asx:abap><asx:values><DATA><MASTER_LANGUAGE>E</MASTER_LANGUAGE><STARTING_FOLDER>/src/</STARTING_FOLDER><FOLDER_LOGIC>PREFIX</FOLDER_LOGIC></DATA></asx:values></asx:abap>';

function codeOf(set: SetName): string {
  const script = shippedLibrary().scripts.find(
    (each) =>
      each.group === 'workaround' &&
      each.set === set &&
      each.name === 'abapgit-branch-info',
  );
  assert.ok(script !== undefined, `workaround/${set}/abapgit-branch-info.js`);
  return script.code;
}

/** A field of a call's args, as text. */
function field(args: JsonValue, name: string): string | undefined {
  if (args === null || typeof args !== 'object' || Array.isArray(args))
    return undefined;
  const value = args[name];
  return typeof value === 'string' ? value : undefined;
}

const text = (words: string): McpResult => ({
  content: [{ type: 'text', text: words }],
});
const json = (data: JsonObject): McpResult => text(JSON.stringify(data));
const refused = (words: string): McpResult => ({
  content: [{ type: 'text', text: words }],
  isError: true,
});

/** Each call by its step: core's tool, compact's HandlerAbapGit by its action, in core's name. */
const STEP: Readonly<Record<string, string>> = {
  external_repo: 'CheckAbapGitExternalRepo',
  link: 'LinkAbapGitRepo',
  repos: 'ListAbapGitRepos',
  file: 'GetAbapGitFile',
  unlink: 'UnlinkAbapGitRepo',
};

function stepOf(name: string, args: JsonValue): string {
  if (name !== 'HandlerAbapGit') return name;
  const action = field(args, 'action') ?? '';
  return STEP[action] ?? `HandlerAbapGit.${action}`;
}

/** The abapGit tools: each step answers, or fails where told to. */
class AbapGitServer extends FixtureServer {
  readonly steps: string[] = [];
  readonly unlinked: string[] = [];

  constructor(
    private readonly failAt?: 'file' | 'unlink' | 'repos-empty' | undefined,
  ) {
    super();
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const step = stepOf(name, args);
    this.steps.push(step);
    switch (step) {
      case 'CheckAbapGitExternalRepo':
        return json({
          accessMode: 'PUBLIC',
          branches: [
            { sha1: SHA, name: BRANCH, type: 'HD', isHead: true },
            { sha1: SHA, name: 'refs/heads/dev', type: 'HD', isHead: false },
          ],
        });
      case 'LinkAbapGitRepo':
        return json({ status: 200, result: 'done', objects: [] });
      case 'ListAbapGitRepos':
        return json({
          repos:
            this.failAt === 'repos-empty'
              ? []
              : [
                  { key: '000001', package: 'ZOTHER', url: 'other' },
                  { key: KEY, package: PACKAGE, url: URL },
                ],
        });
      case 'GetAbapGitFile':
        return this.failAt === 'file'
          ? refused('the remote file is not readable')
          : text(SETTINGS);
      case 'UnlinkAbapGitRepo':
        if (this.failAt === 'unlink') return refused('repository locked');
        this.unlinked.push(field(args, 'repository_key') ?? '');
        return json({ status: 200, result: 'done' });
      default:
        return refused(`no such step: ${step}`);
    }
  }
}

const ARGS = { url: URL, branch: BRANCH, package_name: PACKAGE.toLowerCase() };

for (const set of SETS) {
  describe(`abapgit-branch-info, ${set}`, () => {
    it('checks, links, reads and unlinks the link it made: the branch, the access mode and the folder logic', async () => {
      const server = new AbapGitServer();
      const answer = await runScript(codeOf(set), ARGS, server, undefined, {
        temporary: NO_TEMPORARY,
      });
      assert.deepEqual(server.steps, [
        'CheckAbapGitExternalRepo',
        'LinkAbapGitRepo',
        'ListAbapGitRepos',
        'GetAbapGitFile',
        'UnlinkAbapGitRepo',
      ]);
      assert.deepEqual(server.unlinked, [KEY]);
      assert.deepEqual(answer, {
        summary: {
          routes: ['adt'],
          url: URL,
          branch: BRANCH,
          package_name: PACKAGE,
          access_mode: 'PUBLIC',
          head: { name: BRANCH, sha1: SHA, type: 'HD', is_head: true },
          folder_logic: 'PREFIX',
          starting_folder: '/src/',
          repository_key: KEY,
          unlinked: true,
        },
        data: { settings: SETTINGS },
      });
    });

    it('a branch the remote does not list links nothing', async () => {
      const server = new AbapGitServer();
      await assert.rejects(
        runScript(
          codeOf(set),
          { ...ARGS, branch: 'refs/heads/none' },
          server,
          undefined,
          { temporary: NO_TEMPORARY },
        ),
        /does not list the branch refs\/heads\/none: nothing was linked/,
      );
      assert.deepEqual(server.steps, ['CheckAbapGitExternalRepo']);
    });

    it('a failed read still unlinks the link it made, then fails with the read', async () => {
      const server = new AbapGitServer('file');
      await assert.rejects(
        runScript(codeOf(set), ARGS, server, undefined, {
          temporary: NO_TEMPORARY,
        }),
        /the remote file is not readable/,
      );
      assert.equal(server.steps.at(-1), 'UnlinkAbapGitRepo');
      assert.deepEqual(server.unlinked, [KEY]);
    });

    it('an unlink that fails is answered, unlinked false with its words: the run cleanup takes it', async () => {
      const server = new AbapGitServer('unlink');
      const answer = await runScript(codeOf(set), ARGS, server, undefined, {
        temporary: NO_TEMPORARY,
      });
      assert.ok(answer !== null && typeof answer === 'object');
      assert.ok(!Array.isArray(answer));
      const summary = answer.summary;
      assert.ok(
        summary !== null &&
          typeof summary === 'object' &&
          !Array.isArray(summary),
      );
      assert.equal(summary.unlinked, false);
      assert.ok(String(summary.unlink_failed).includes('repository locked'));
    });

    it('a list that holds no link of the package unlinks nothing and says so', async () => {
      const server = new AbapGitServer('repos-empty');
      await assert.rejects(
        runScript(codeOf(set), ARGS, server, undefined, {
          temporary: NO_TEMPORARY,
        }),
        /holds no link of ZPKG_GIT/,
      );
      assert.equal(server.steps.includes('UnlinkAbapGitRepo'), false);
      assert.equal(server.steps.includes('GetAbapGitFile'), false);
    });
  });
}
