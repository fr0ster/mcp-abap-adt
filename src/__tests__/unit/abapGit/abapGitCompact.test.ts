/**
 * The compact abapGit tool (spec §7, §12): `HandlerAbapGit` in the compact
 * set with every action, in the compact read-only set with the reads alone,
 * hinted there; `branch_info` in no set (owner, 2026-12-28); each variant's enum
 * holds only what that system kind serves; each action is deniable; each
 * action reaches its full tool's path with the same handoff — the same
 * request, the same answer.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AbapGitAdmission } from '../../../lib/abapGit/admission';
import { NARROWINGS } from '../../../lib/access/narrowing';
import {
  abapGitReadEntries,
  abapGitWriteEntries,
} from '../../../lib/handlers/groups/AbapGitHandlersGroup';
import type {
  HandlerEntry,
  ToolArgs,
  ToolDefinition,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { declareSystemKind } from '../../../lib/systemKind';
import {
  compactReadOnlyToolSetOf,
  compactToolSetOf,
} from '../../../lib/toolSet';
import {
  ADMITTED_REPO,
  answerText,
  BOUND_CREDENTIALS,
  contextOn,
  exception,
  externalRepo,
  modifiedObjects,
  noObjects,
  objectResults,
  REPO_KEY,
  REPO_URL,
  reposDocument,
  staging,
  stubSap,
} from '../../helpers/abapGitSap';
import { toolAnswer } from '../../helpers/toolAnswer';

const SERVED = { dataTools: false };
const HALVES = { readOnly: () => [], data: () => [], modify: () => [] };

function compactEntries(readOnly: boolean): HandlerEntry[] {
  const set = readOnly
    ? compactReadOnlyToolSetOf(HALVES)
    : compactToolSetOf(HALVES);
  return set
    .groups(noConnectionContext(), 'stdio', SERVED)
    .flatMap((group) => group.getHandlers());
}

function compactEntry(name: string, readOnly = false): HandlerEntry {
  const found = compactEntries(readOnly).find(
    (entry) => entry.toolDefinition.name === name,
  );
  assert.ok(found, name);
  return found;
}

/** Every candidate value, `branch_info` (removed) among them so the enums are seen to refuse it. */
const ALL_ACTIONS = [
  'repos',
  'external_repo',
  'modified_objects',
  'staging',
  'checks',
  'file',
  'error_log',
  'branch_info',
  'link',
  'unlink',
  'pull',
  'push',
  'switch_branch',
] as const;

/** The values `action` takes in `definition` on `kind`. */
function actionsOn(definition: ToolDefinition, kind: 'onprem' | 'cloud') {
  const schema =
    definition.variants?.[kind].inputSchema ?? definition.inputSchema;
  const action = schema.shape.action;
  return ALL_ACTIONS.filter(
    (candidate) => action?.safeParse(candidate).success === true,
  );
}

const ONPREM_READS = ['repos', 'external_repo', 'staging', 'checks', 'file'];
const CLOUD_READS = [
  'repos',
  'external_repo',
  'modified_objects',
  'staging',
  'checks',
  'file',
  'error_log',
];

describe('the compact abapGit tool: registration', () => {
  it('both compact sets register HandlerAbapGit alone', () => {
    const names = (readOnly: boolean) =>
      compactEntries(readOnly)
        .map((entry) => entry.toolDefinition.name)
        .filter((name) => name.startsWith('HandlerAbapGit'));
    assert.deepEqual(names(false), ['HandlerAbapGit']);
    assert.deepEqual(names(true), ['HandlerAbapGit']);
  });

  it('each enum holds only what its system kind serves', () => {
    const tool = compactEntry('HandlerAbapGit').toolDefinition;
    assert.deepEqual(actionsOn(tool, 'onprem'), [
      ...ONPREM_READS,
      'link',
      'unlink',
      'pull',
      'push',
      'switch_branch',
    ]);
    assert.deepEqual(actionsOn(tool, 'cloud'), [
      ...CLOUD_READS,
      'link',
      'unlink',
      'pull',
      'push',
    ]);
    assert.equal(tool.readOnlyHint, undefined);
    assert.equal(tool.description.startsWith('[read-only]'), false);
  });

  it('no set and no kind takes branch_info: SAP answers it only through a temporary link (owner, 2026-12-28)', () => {
    for (const readOnly of [false, true]) {
      const tool = compactEntry('HandlerAbapGit', readOnly).toolDefinition;
      for (const kind of ['onprem', 'cloud'] as const)
        assert.equal(actionsOn(tool, kind).includes('branch_info'), false);
    }
  });

  it('ro serves the reads alone, tagged and hinted', () => {
    const tool = compactEntry('HandlerAbapGit', true).toolDefinition;
    assert.deepEqual(actionsOn(tool, 'onprem'), ONPREM_READS);
    assert.deepEqual(actionsOn(tool, 'cloud'), CLOUD_READS);
    assert.equal(tool.readOnlyHint, true);
    assert.equal(tool.description.startsWith('[read-only]'), true);
  });

  it('ro refuses a write before any tool runs', async () => {
    const sap = stubSap();
    declareSystemKind(sap.connection, 'onprem');
    await assert.rejects(
      compactEntry('HandlerAbapGit', true).call(contextOn(sap.connection, R1), {
        action: 'unlink',
        repository_key: REPO_KEY,
      }),
      /HandlerAbapGit/,
    );
    assert.equal(sap.sent.length, 0);
  });

  it("a property no offered action takes is left out; folder_logic is cloud's link's", () => {
    const keys = (definition: ToolDefinition, kind: 'onprem' | 'cloud') =>
      Object.keys(
        (definition.variants?.[kind].inputSchema ?? definition.inputSchema)
          .shape,
      );
    const tool = compactEntry('HandlerAbapGit').toolDefinition;
    assert.equal(keys(tool, 'onprem').includes('app_log_key'), false);
    assert.equal(keys(tool, 'cloud').includes('app_log_key'), true);
    assert.equal(keys(tool, 'onprem').includes('folder_logic'), false);
    assert.equal(keys(tool, 'cloud').includes('folder_logic'), true);
    assert.equal(keys(tool, 'onprem').includes('create'), true);
    assert.equal(keys(tool, 'cloud').includes('create'), false);
    assert.equal(keys(tool, 'onprem').includes('overwrite'), false);
    assert.equal(keys(tool, 'cloud').includes('overwrite'), true);
    assert.equal(keys(tool, 'onprem').includes('background'), true);
    assert.equal(keys(tool, 'cloud').includes('background'), false);
    const ro = compactEntry('HandlerAbapGit', true).toolDefinition;
    for (const kind of ['onprem', 'cloud'] as const) {
      for (const write of ['transport_request', 'objects', 'background']) {
        assert.equal(keys(ro, kind).includes(write), false, `${kind} ${write}`);
      }
    }
  });

  it('each action is deniable: the narrowed enum leaves the denied one out', () => {
    const narrowing = NARROWINGS.get('HandlerAbapGit');
    assert.ok(narrowing);
    assert.equal(NARROWINGS.get('HandlerAbapGitGet'), undefined);
    for (const kind of ['onprem', 'cloud'] as const) {
      const kept = narrowing.values(kind).filter((value) => value !== 'push');
      const narrowed = narrowing.definition(kind, kept, undefined);
      assert.equal(
        narrowed.inputSchema.shape.action?.safeParse('push').success,
        false,
      );
      assert.equal(
        narrowed.inputSchema.shape.action?.safeParse('pull').success,
        true,
      );
      assert.equal(narrowed.description.includes('push'), false);
    }
  });

  it("a narrowing of ro's definition never gives it a write back", () => {
    const narrowing = NARROWINGS.get('HandlerAbapGit');
    assert.ok(narrowing);
    const ro = compactEntry('HandlerAbapGit', true).toolDefinition;
    const narrowed = narrowing.definition(
      'onprem',
      ['repos', 'link', 'push'],
      undefined,
      undefined,
      undefined,
      undefined,
      ro,
    );
    assert.deepEqual(narrowed.members, ['repos']);
  });
});

const R1: AbapGitAdmission = {
  repo: ADMITTED_REPO,
  credentials: BOUND_CREDENTIALS,
};
const URL_ROUTE: AbapGitAdmission = {
  sendUrl: REPO_URL,
  credentials: BOUND_CREDENTIALS,
};

/** Each action, its arguments, its admission and what SAP answers. */
const CASES: ReadonlyArray<{
  readonly action: string;
  readonly kind: 'onprem' | 'cloud';
  readonly args: ToolArgs;
  readonly admission: AbapGitAdmission;
  readonly data: string;
  readonly status?: number;
}> = [
  {
    action: 'repos',
    kind: 'onprem',
    args: { repository_key: REPO_KEY, detail: 'medium' },
    admission: {},
    data: reposDocument,
  },
  {
    action: 'external_repo',
    kind: 'onprem',
    args: { url: REPO_URL },
    admission: URL_ROUTE,
    data: externalRepo(),
  },
  {
    action: 'modified_objects',
    kind: 'cloud',
    args: { repository_key: REPO_KEY, detail: 'full' },
    admission: R1,
    data: modifiedObjects,
  },
  {
    action: 'staging',
    kind: 'onprem',
    args: { repository_key: REPO_KEY, detail: 'medium' },
    admission: R1,
    data: staging,
  },
  {
    action: 'checks',
    kind: 'cloud',
    args: { repository_key: REPO_KEY },
    admission: R1,
    data: exception({ httpStatus: '403' }),
    status: 500,
  },
  {
    action: 'file',
    kind: 'onprem',
    args: { repository_key: REPO_KEY, filename: 'f.abap', version: 'remote' },
    admission: R1,
    data: 'REPORT z.',
  },
  {
    action: 'error_log',
    kind: 'cloud',
    args: { repository_key: REPO_KEY, app_log_key: ADMITTED_REPO.appLogKey },
    admission: R1,
    data: objectResults,
  },
  {
    action: 'link',
    kind: 'cloud',
    args: {
      package_name: 'ZPKG',
      url: REPO_URL,
      branch: 'refs/heads/main',
      folder_logic: 'PREFIX',
    },
    admission: URL_ROUTE,
    data: noObjects,
  },
  {
    action: 'unlink',
    kind: 'onprem',
    args: { repository_key: REPO_KEY },
    admission: R1,
    data: '',
  },
  {
    action: 'pull',
    kind: 'cloud',
    args: { repository_key: REPO_KEY, transport_request: 'DEVK900001' },
    admission: R1,
    data: '',
    status: 202,
  },
  {
    action: 'push',
    kind: 'onprem',
    args: {
      repository_key: REPO_KEY,
      objects: [],
      comment: 'c',
      author: { name: 'a', email: 'a@example.invalid' },
      committer: { name: 'c', email: 'c@example.invalid' },
    },
    admission: R1,
    data: '',
  },
  {
    action: 'switch_branch',
    kind: 'onprem',
    args: { repository_key: REPO_KEY, branch: 'refs/heads/x', create: true },
    admission: R1,
    data: '',
  },
];

const FULL_TOOL: Readonly<Record<string, string>> = {
  repos: 'ListAbapGitRepos',
  external_repo: 'CheckAbapGitExternalRepo',
  modified_objects: 'GetAbapGitModifiedObjects',
  staging: 'GetAbapGitStaging',
  checks: 'CheckAbapGitRepo',
  file: 'GetAbapGitFile',
  error_log: 'GetAbapGitErrorLog',
  link: 'LinkAbapGitRepo',
  unlink: 'UnlinkAbapGitRepo',
  pull: 'PullAbapGitRepo',
  push: 'PushAbapGitRepo',
  switch_branch: 'SwitchAbapGitBranch',
};

async function runEntry(
  entry: HandlerEntry,
  each: (typeof CASES)[number],
  args: ToolArgs,
) {
  const sap = stubSap(() => ({ status: each.status ?? 200, data: each.data }));
  declareSystemKind(sap.connection, each.kind);
  const result = await entry.call(
    contextOn(sap.connection, each.admission),
    args,
  );
  return {
    sent: sap.sent.map((request) => ({
      method: request.method,
      url: request.url,
      data: request.data,
      headers: request.headers,
      stateless: request.stateless,
    })),
    text: answerText(toolAnswer(result)),
  };
}

describe('the compact abapGit tool: each action is its full tool', () => {
  for (const each of CASES) {
    it(`HandlerAbapGit ${each.action} sends and answers as ${FULL_TOOL[each.action]}`, async () => {
      const fullName = FULL_TOOL[each.action];
      const full = [...abapGitReadEntries(), ...abapGitWriteEntries()].find(
        (entry) => entry.toolDefinition.name === fullName,
      );
      assert.ok(full, fullName);
      const viaFull = await runEntry(full, each, each.args);
      const viaCompact = await runEntry(compactEntry('HandlerAbapGit'), each, {
        action: each.action,
        ...each.args,
      });
      assert.equal(viaFull.sent.length, 1);
      assert.deepEqual(viaCompact, viaFull);
    });
  }

  it('HandlerAbapGit pull with overwrite sends and answers as PullAbapGitRepo: R6, then the selected entries', async () => {
    const full = abapGitWriteEntries().find(
      (entry) => entry.toolDefinition.name === 'PullAbapGitRepo',
    );
    assert.ok(full);
    const args = {
      repository_key: REPO_KEY,
      overwrite: [{ type: 'CLAS/OC', name: 'ZCL_DEMO' }],
    };
    const through = async (entry: HandlerEntry, callArgs: ToolArgs) => {
      const sap = stubSap((request) =>
        request.method === 'GET'
          ? { status: 200, data: modifiedObjects }
          : { status: 202, data: '' },
      );
      declareSystemKind(sap.connection, 'cloud');
      const result = await entry.call(contextOn(sap.connection, R1), callArgs);
      return {
        sent: sap.sent.map((request) => ({
          method: request.method,
          url: request.url,
          data: request.data,
          headers: request.headers,
        })),
        text: answerText(toolAnswer(result)),
      };
    };
    const viaFull = await through(full, args);
    const viaCompact = await through(compactEntry('HandlerAbapGit'), {
      action: 'pull',
      ...args,
    });
    assert.equal(viaFull.sent.length, 2);
    assert.equal(String(viaFull.sent[1]?.data).includes('ZCL_DEMO'), true);
    assert.deepEqual(viaCompact, viaFull);
  });

  it("an action's missing argument is refused in SC12's words, nothing sent", async () => {
    const sap = stubSap();
    declareSystemKind(sap.connection, 'onprem');
    await assert.rejects(
      compactEntry('HandlerAbapGit').call(contextOn(sap.connection, R1), {
        action: 'file',
        repository_key: REPO_KEY,
      }),
      /filename is required for file/,
    );
    assert.equal(sap.sent.length, 0);
  });

  it('an argument the action does not take is refused, nothing sent', async () => {
    const sap = stubSap();
    declareSystemKind(sap.connection, 'onprem');
    await assert.rejects(
      compactEntry('HandlerAbapGit').call(contextOn(sap.connection, R1), {
        action: 'checks',
        repository_key: REPO_KEY,
        detail: 'full',
      }),
      /detail is not an argument of action checks/,
    );
    assert.equal(sap.sent.length, 0);
  });
});
