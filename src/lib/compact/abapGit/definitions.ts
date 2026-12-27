/**
 * `HandlerAbapGit` (compact regroup, spec §7, §12): the abapGit reads and
 * writes, one `action` each naming the full tool it runs. The arguments are
 * top-level and the full tool's, so the access hook and the admission see
 * `package_name`, `transport_request` and `repository_key` where the full
 * tools carry them.
 *
 * Each system kind serves its own actions (`ABAPGIT_ON`): the run log and
 * the modified objects are cloud's, the branch switch is on premise's, the
 * branch info cloud's. What an action takes differs by kind too —
 * `folder_logic` is cloud's link's, `overwrite` cloud's pull's,
 * `background` on premise's link, pull and push (spec §4.6) — so the
 * contract is stated per kind ({@link abapGitContract}), one declaration of
 * every field. The `ro` set serves the reads alone (SC14): `branch_info` is
 * counted as a read (spec §7).
 */

import type * as z from 'zod';
import {
  APP_LOG_KEY_FIELD,
  BRANCH_FIELD,
  COMMENT_FIELD,
  CREATE_FIELD,
  FILENAME_FIELD,
  FOLDER_LOGIC_FIELD,
  objectsField,
  overwriteField,
  PACKAGE_NAME_FIELD,
  personField,
  REPOSITORY_KEY_FIELD,
  TRANSPORT_REQUEST_FIELD,
  URL_FIELD,
  VERSION_FIELD,
} from '../../abapGit/arguments';
import { ABAPGIT_DETAIL_LEVELS } from '../../abapGit/formats';
import type { ProjectionVariant } from '../../adtProjections';
import { codedPairsPurpose, toolDescription } from '../../description/index';
import { FACTS, hintOfActions } from '../actionFacts';
import { contractSchema, groupContract } from '../contract';
import { FIELD_TEXTS } from '../fieldTexts';
import { sharedBackground, sharedDetail } from '../sharedFields';

export const HANDLER_ABAPGIT = 'HandlerAbapGit';

/** The reads: `branch_info` among them (spec §7). */
export const ABAPGIT_READS = [
  'repos',
  'external_repo',
  'modified_objects',
  'staging',
  'checks',
  'file',
  'error_log',
  'branch_info',
] as const;

/** The writes: what changes the system or the remote repository. */
export const ABAPGIT_WRITES = [
  'link',
  'unlink',
  'pull',
  'push',
  'switch_branch',
] as const;

/** `HandlerAbapGit`'s actions, in the enum's order. */
export const ABAPGIT_ACTIONS = [...ABAPGIT_READS, ...ABAPGIT_WRITES] as const;
export type AbapGitAction = (typeof ABAPGIT_ACTIONS)[number];

/** Whether `value` is one of {@link ABAPGIT_ACTIONS}. */
export function isAbapGitAction(value: string): value is AbapGitAction {
  return ABAPGIT_ACTIONS.some((action) => action === value);
}

/** Whether `action` is a read (spec §7, SC14). */
export function isAbapGitRead(action: AbapGitAction): boolean {
  return ABAPGIT_READS.some((read) => read === action);
}

/** The full tool each action runs. */
export const ABAPGIT_ACTION_TOOLS = {
  repos: 'ListAbapGitRepos',
  external_repo: 'CheckAbapGitExternalRepo',
  modified_objects: 'GetAbapGitModifiedObjects',
  staging: 'GetAbapGitStaging',
  checks: 'CheckAbapGitRepo',
  file: 'GetAbapGitFile',
  error_log: 'GetAbapGitErrorLog',
  branch_info: 'GetAbapGitBranchInfo',
  link: 'LinkAbapGitRepo',
  unlink: 'UnlinkAbapGitRepo',
  pull: 'PullAbapGitRepo',
  push: 'PushAbapGitRepo',
  switch_branch: 'SwitchAbapGitBranch',
} as const satisfies Readonly<Record<AbapGitAction, string>>;

/** The actions each kind serves. */
export const ABAPGIT_ON: {
  readonly [V in ProjectionVariant]: readonly AbapGitAction[];
} = {
  onprem: [
    'repos',
    'external_repo',
    'staging',
    'checks',
    'file',
    'link',
    'unlink',
    'pull',
    'push',
    'switch_branch',
  ],
  cloud: [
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
  ],
};

/** What a set serves: every action of the kind, or its reads alone (`ro`). */
export type AbapGitScope = 'all' | 'reads';

/** The actions `scope` serves on `variant`. */
export function abapGitActionsOn(
  variant: ProjectionVariant,
  scope: AbapGitScope,
): readonly AbapGitAction[] {
  return scope === 'reads'
    ? ABAPGIT_ON[variant].filter(isAbapGitRead)
    : ABAPGIT_ON[variant];
}

const TEXTS = FIELD_TEXTS.HandlerAbapGit;

/** One kind's fields, or every kind's (`both`: the union, what the group takes somewhere). */
export type AbapGitKind = ProjectionVariant | 'both';

/** Whether `kind` covers `variant`. */
const covers = (kind: AbapGitKind, variant: ProjectionVariant) =>
  kind === 'both' || kind === variant;

/**
 * `HandlerAbapGit`'s contract (spec §12) on `kind`: its actions, what each
 * takes and requires there, and its fields — `detail` and `background` the
 * shared ones (SC6, SC8), `objects` and `version` the listed exceptions
 * (SC5, SC9: the staging answer copied as given, the file side).
 */
export function abapGitContract(kind: AbapGitKind) {
  const cloud = covers(kind, 'cloud');
  const background = covers(kind, 'onprem')
    ? (['background'] as const)
    : ([] as const);
  return groupContract({
    tool: HANDLER_ABAPGIT,
    actions: ABAPGIT_ACTIONS,
    facts: {
      repos: FACTS.read,
      external_repo: FACTS.read,
      modified_objects: FACTS.read,
      staging: FACTS.read,
      checks: FACTS.read,
      file: FACTS.read,
      error_log: FACTS.read,
      branch_info: FACTS.read,
      link: FACTS.write,
      unlink: FACTS.write,
      pull: FACTS.write,
      push: FACTS.write,
      switch_branch: FACTS.write,
    },
    batch: {
      repos: false,
      external_repo: false,
      modified_objects: false,
      staging: false,
      checks: false,
      file: false,
      error_log: false,
      branch_info: false,
      link: false,
      unlink: false,
      pull: false,
      push: false,
      switch_branch: false,
    },
    own: {
      repository_key: {
        schema: REPOSITORY_KEY_FIELD,
        text: TEXTS.repository_key,
      },
      package_name: { schema: PACKAGE_NAME_FIELD, text: TEXTS.package_name },
      url: { schema: URL_FIELD, text: TEXTS.url },
      branch: { schema: BRANCH_FIELD, text: TEXTS.branch },
      filename: { schema: FILENAME_FIELD, text: TEXTS.filename },
      version: { schema: VERSION_FIELD, text: TEXTS.version },
      app_log_key: { schema: APP_LOG_KEY_FIELD, text: TEXTS.app_log_key },
      transport_request: {
        schema: TRANSPORT_REQUEST_FIELD.unwrap(),
        text: TEXTS.transport_request,
      },
      folder_logic: {
        schema: FOLDER_LOGIC_FIELD.unwrap(),
        text: TEXTS.folder_logic,
      },
      overwrite: { schema: overwriteField(TEXTS), text: TEXTS.overwrite },
      objects: { schema: objectsField(TEXTS), text: TEXTS.objects },
      comment: { schema: COMMENT_FIELD, text: TEXTS.comment },
      author: { schema: personField(TEXTS), text: TEXTS.author },
      committer: { schema: personField(TEXTS), text: TEXTS.committer },
      create: { schema: CREATE_FIELD, text: TEXTS.create },
    },
    shared: {
      detail: sharedDetail(
        ABAPGIT_DETAIL_LEVELS,
        FIELD_TEXTS.common.detail_no_raw,
      ),
      background: sharedBackground({ run: ['link', 'pull', 'push'] }),
    },
    fields: {
      repos: {
        takes: ['package_name', 'repository_key', 'detail'],
        needs: [],
      },
      external_repo: { takes: ['url', 'detail'], needs: ['url'] },
      modified_objects: {
        takes: ['repository_key', 'detail'],
        needs: ['repository_key'],
      },
      staging: {
        takes: ['repository_key', 'detail'],
        needs: ['repository_key'],
      },
      checks: { takes: ['repository_key'], needs: ['repository_key'] },
      file: {
        takes: ['repository_key', 'filename', 'version'],
        needs: ['repository_key', 'filename', 'version'],
      },
      error_log: {
        takes: ['repository_key', 'app_log_key', 'detail'],
        needs: ['repository_key', 'app_log_key'],
      },
      branch_info: {
        takes: ['url', 'branch', 'package_name', 'detail'],
        needs: ['url', 'branch', 'package_name'],
      },
      link: {
        takes: [
          'package_name',
          'url',
          'branch',
          'transport_request',
          ...(cloud ? (['folder_logic'] as const) : []),
          ...background,
        ],
        needs: ['package_name', 'url', 'branch'],
      },
      unlink: { takes: ['repository_key'], needs: ['repository_key'] },
      pull: {
        takes: [
          'repository_key',
          'transport_request',
          ...(cloud ? (['overwrite'] as const) : []),
          ...background,
        ],
        needs: ['repository_key'],
      },
      push: {
        takes: [
          'repository_key',
          'objects',
          'comment',
          'author',
          'committer',
          ...background,
        ],
        needs: ['repository_key', 'objects', 'comment', 'author', 'committer'],
      },
      switch_branch: {
        takes: ['repository_key', 'branch', 'create'],
        needs: ['repository_key', 'branch', 'create'],
      },
    },
    actionText: (open) =>
      `${TEXTS.action}: ${open.map((action) => TEXTS.action_words[action]).join(', ')}.`,
  });
}

/** The contract of each kind, and of both (the union). */
export const ABAPGIT_CONTRACTS: {
  readonly [K in AbapGitKind]: ReturnType<typeof abapGitContract>;
} = {
  onprem: abapGitContract('onprem'),
  cloud: abapGitContract('cloud'),
  both: abapGitContract('both'),
};

/**
 * `HandlerAbapGit`'s description and schema on `variant` with `actions`:
 * tagged `[read-only]` where every action is a read (the `ro` set, or a
 * profile that opens the reads alone).
 */
export function handlerAbapGitDefinitionFor(
  variant: ProjectionVariant,
  actions: readonly AbapGitAction[],
) {
  const reads = hintOfActions(HANDLER_ABAPGIT, [actions]) === true;
  return {
    description: toolDescription({
      ...(reads ? { tag: 'read-only' as const } : {}),
      purpose: codedPairsPurpose(actions.map((action) => TEXTS.pairs[action])),
    }),
    inputSchema: contractSchema(ABAPGIT_CONTRACTS[variant], actions),
    members: actions,
  };
}

/** `HandlerAbapGit`'s definition on `scope`, per variant; hinted where every action served is a read. */
export function handlerAbapGitDefinition(scope: AbapGitScope) {
  const onprem = handlerAbapGitDefinitionFor(
    'onprem',
    abapGitActionsOn('onprem', scope),
  );
  const cloud = handlerAbapGitDefinitionFor(
    'cloud',
    abapGitActionsOn('cloud', scope),
  );
  const hinted =
    hintOfActions(HANDLER_ABAPGIT, [onprem.members, cloud.members]) === true;
  return {
    description: onprem.description,
    inputSchema: onprem.inputSchema,
    variants: { onprem, cloud },
    ...(hinted ? { readOnlyHint: true as const } : {}),
  };
}

/** The parsed arguments, as the handler reads them. */
export type HandlerAbapGitArgs = z.output<
  ReturnType<typeof handlerAbapGitDefinitionFor>['inputSchema']
>;
