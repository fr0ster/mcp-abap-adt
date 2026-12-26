/**
 * The compact abapGit tools (spec §4.2): `HandlerAbapGitGet` (the reads,
 * compact and compact `-ro`) and `HandlerAbapGit` (the writes, compact
 * only), one `action` each naming the full tool it runs. The arguments are
 * top-level and the full tool's, so the access hook and the admission see
 * `package_name`, `transport_request` and `repository_key` where the full
 * tools carry them.
 *
 * Each variant's enum holds only what that system kind serves; schema and
 * description are narrowed to the actions offered, as `HandlerSystem`'s are:
 * a property no offered action takes is left out. Every action is deniable
 * (`HandlerAbapGit.push`), its definition built by the same builder.
 */

import * as z from 'zod';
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
import type { ProjectionVariant } from '../../adtProjections';
import {
  type DescriptionParts,
  pairsPurpose,
  toolDescription,
} from '../../description/index';
import { listedValues } from '../../handlers/listedValues';
import { FIELD_TEXTS } from '../fieldTexts';
import { ABAPGIT_DETAIL_FIELD, RUN_BACKGROUND_FIELD } from '../ownFields';

/** `HandlerAbapGitGet`'s actions, each a full read. */
export const ABAPGIT_GET_ACTIONS = [
  'repos',
  'external_repo',
  'modified_objects',
  'staging',
  'checks',
  'file',
  'error_log',
] as const;
export type AbapGitGetAction = (typeof ABAPGIT_GET_ACTIONS)[number];

/** `HandlerAbapGit`'s actions, each a full write. */
export const ABAPGIT_WRITE_ACTIONS = [
  'link',
  'unlink',
  'pull',
  'push',
  'switch_branch',
  'branch_info',
] as const;
export type AbapGitWriteAction = (typeof ABAPGIT_WRITE_ACTIONS)[number];

/** The full tool each action runs. */
export const ABAPGIT_ACTION_TOOLS = {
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
  branch_info: 'GetAbapGitBranchInfo',
} as const satisfies Readonly<
  Record<AbapGitGetAction | AbapGitWriteAction, string>
>;

/** The reads each kind serves: the run log and the modified objects are cloud's. */
export const ABAPGIT_GET_ON: {
  readonly [V in ProjectionVariant]: readonly AbapGitGetAction[];
} = {
  onprem: ['repos', 'external_repo', 'staging', 'checks', 'file'],
  cloud: ABAPGIT_GET_ACTIONS,
};

/** The writes each kind serves: the branch switch is on premise's, the branch info cloud's. */
export const ABAPGIT_WRITE_ON: {
  readonly [V in ProjectionVariant]: readonly AbapGitWriteAction[];
} = {
  onprem: ['link', 'unlink', 'pull', 'push', 'switch_branch'],
  cloud: ['link', 'unlink', 'pull', 'push', 'branch_info'],
};

/** The words of a property, per action that takes it. */
type Said<A extends string> = { readonly [K in A]?: string };

/** The words of `words` for those of `actions` that take the property. */
function said<A extends string>(actions: readonly A[], words: Said<A>): string {
  return actions
    .flatMap((action) => {
      const text = words[action];
      return text === undefined ? [] : [`${action}: ${text}`];
    })
    .join(' ');
}

/**
 * `properties` with only the keys some of `actions` takes (`takes`), in
 * their declared order. Its type names every property, each optional, so
 * every narrowing types its schema the same.
 */
function offered<P extends object, A extends string>(
  properties: P,
  takes: { readonly [K in A]: readonly (keyof P)[] },
  actions: readonly A[],
): P {
  const taken = new Set<keyof P>(actions.flatMap((action) => takes[action]));
  const kept = { ...properties };
  for (const key in kept) {
    if (key !== 'action' && !taken.has(key)) delete kept[key];
  }
  return kept;
}

const ACTION_WORDS_GET: Readonly<Record<AbapGitGetAction, string>> =
  FIELD_TEXTS.HandlerAbapGitGet.action_words_get;

const ACTION_WORDS_WRITE: Readonly<Record<AbapGitWriteAction, string>> =
  FIELD_TEXTS.HandlerAbapGit.action_words_write;

/** The words of `detail`: the full tools' own. */
const ABAPGIT_DETAIL_WORDS = FIELD_TEXTS.common.detail_no_raw;

/** Every property `HandlerAbapGitGet` takes on `actions`. */
function getProperties(actions: readonly AbapGitGetAction[]) {
  return {
    action: listedValues(actions).describe(
      `The read: ${actions.map((action) => ACTION_WORDS_GET[action]).join(', ')}.`,
    ),
    repository_key: REPOSITORY_KEY_FIELD.optional().describe(
      said(actions, FIELD_TEXTS.HandlerAbapGitGet.by_action.repository_key),
    ),
    package_name: PACKAGE_NAME_FIELD.optional().describe(
      said(actions, FIELD_TEXTS.HandlerAbapGitGet.by_action.package_name),
    ),
    url: URL_FIELD.optional().describe(
      said(actions, FIELD_TEXTS.HandlerAbapGitGet.by_action.url),
    ),
    filename: FILENAME_FIELD.optional().describe(
      said(actions, FIELD_TEXTS.HandlerAbapGitGet.by_action.filename),
    ),
    version: VERSION_FIELD.optional().describe(
      said(actions, FIELD_TEXTS.HandlerAbapGitGet.by_action.version),
    ),
    app_log_key: APP_LOG_KEY_FIELD.optional().describe(
      said(actions, FIELD_TEXTS.HandlerAbapGitGet.by_action.app_log_key),
    ),
    detail: ABAPGIT_DETAIL_FIELD.describe(
      said(actions, {
        repos: ABAPGIT_DETAIL_WORDS,
        external_repo: ABAPGIT_DETAIL_WORDS,
        modified_objects: ABAPGIT_DETAIL_WORDS,
        staging: ABAPGIT_DETAIL_WORDS,
        error_log: ABAPGIT_DETAIL_WORDS,
      }),
    ),
  };
}

type GetProperty = Exclude<keyof ReturnType<typeof getProperties>, 'action'>;

const GET_TAKES: { readonly [A in AbapGitGetAction]: readonly GetProperty[] } =
  {
    repos: ['package_name', 'repository_key', 'detail'],
    external_repo: ['url', 'detail'],
    modified_objects: ['repository_key', 'detail'],
    staging: ['repository_key', 'detail'],
    checks: ['repository_key'],
    file: ['repository_key', 'filename', 'version'],
    error_log: ['repository_key', 'app_log_key', 'detail'],
  };

/** The words of `background` on premise: the compact run tool's own. */
const ON_PREMISE_BACKGROUND_WORDS = RUN_BACKGROUND_FIELD.description ?? '';

/** Every property `HandlerAbapGit` takes on `actions`. */
function writeProperties(actions: readonly AbapGitWriteAction[]) {
  return {
    action: listedValues(actions).describe(
      `The write: ${actions.map((action) => ACTION_WORDS_WRITE[action]).join(', ')}.`,
    ),
    repository_key: REPOSITORY_KEY_FIELD.optional().describe(
      said(actions, FIELD_TEXTS.HandlerAbapGit.by_action.repository_key),
    ),
    package_name: PACKAGE_NAME_FIELD.optional().describe(
      said(actions, FIELD_TEXTS.HandlerAbapGit.by_action.package_name),
    ),
    url: URL_FIELD.optional().describe(
      said(actions, FIELD_TEXTS.HandlerAbapGit.by_action.url),
    ),
    branch: BRANCH_FIELD.optional().describe(
      said(actions, FIELD_TEXTS.HandlerAbapGit.by_action.branch),
    ),
    transport_request: TRANSPORT_REQUEST_FIELD.describe(
      said(actions, FIELD_TEXTS.HandlerAbapGit.by_action.transport_request),
    ),
    folder_logic: FOLDER_LOGIC_FIELD.describe(
      said(actions, FIELD_TEXTS.HandlerAbapGit.by_action.folder_logic),
    ),
    objects: objectsField(FIELD_TEXTS.HandlerAbapGit)
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerAbapGit.by_action.objects)),
    overwrite: overwriteField(FIELD_TEXTS.HandlerAbapGit)
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerAbapGit.by_action.overwrite)),
    comment: COMMENT_FIELD.optional().describe(
      said(actions, FIELD_TEXTS.HandlerAbapGit.by_action.comment),
    ),
    author: personField(FIELD_TEXTS.HandlerAbapGit)
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerAbapGit.by_action.author)),
    committer: personField(FIELD_TEXTS.HandlerAbapGit)
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerAbapGit.by_action.committer)),
    create: CREATE_FIELD.optional().describe(
      said(actions, FIELD_TEXTS.HandlerAbapGit.by_action.create),
    ),
    detail: ABAPGIT_DETAIL_FIELD.describe(
      said(actions, { branch_info: ABAPGIT_DETAIL_WORDS }),
    ),
    background: RUN_BACKGROUND_FIELD.describe(
      said(actions, {
        link: ON_PREMISE_BACKGROUND_WORDS,
        pull: ON_PREMISE_BACKGROUND_WORDS,
        push: ON_PREMISE_BACKGROUND_WORDS,
      }),
    ),
  };
}

type WriteProperty = Exclude<
  keyof ReturnType<typeof writeProperties>,
  'action'
>;

/**
 * What each write takes on `variant`: `folder_logic` is cloud's link's;
 * `background` on premise's link, pull and push (spec §4.6).
 */
function writeTakes(variant: ProjectionVariant): {
  readonly [A in AbapGitWriteAction]: readonly WriteProperty[];
} {
  const background =
    variant === 'onprem' ? (['background'] as const) : ([] as const);
  return {
    link: [
      'package_name',
      'url',
      'branch',
      'transport_request',
      ...(variant === 'cloud' ? (['folder_logic'] as const) : []),
      ...background,
    ],
    unlink: ['repository_key'],
    pull: [
      'repository_key',
      'transport_request',
      ...(variant === 'cloud' ? (['overwrite'] as const) : []),
      ...background,
    ],
    push: [
      'repository_key',
      'objects',
      'comment',
      'author',
      'committer',
      ...background,
    ],
    switch_branch: ['repository_key', 'branch', 'create'],
    branch_info: ['url', 'branch', 'package_name', 'detail'],
  };
}

/** Each read as an action and object pair (owner). */
const GET_PAIRS: Readonly<Record<AbapGitGetAction, string>> =
  FIELD_TEXTS.HandlerAbapGitGet.get_pairs;

/** Each write as an action and object pair (owner). */
const WRITE_PAIRS: Readonly<Record<AbapGitWriteAction, string>> =
  FIELD_TEXTS.HandlerAbapGit.write_pairs;

/** `HandlerAbapGitGet`'s parts on `actions`: each read by its full tool's parts. */
export function handlerAbapGitGetParts(
  actions: readonly AbapGitGetAction[],
): DescriptionParts {
  return {
    tag: 'read-only',
    purpose: pairsPurpose(actions.map((action) => GET_PAIRS[action])),
  };
}

/** `HandlerAbapGit`'s parts on `actions`: each write by its full tool's parts. */
export function handlerAbapGitParts(
  actions: readonly AbapGitWriteAction[],
): DescriptionParts {
  return {
    purpose: pairsPurpose(actions.map((action) => WRITE_PAIRS[action])),
  };
}

/** `HandlerAbapGitGet`'s description and schema on `actions`. */
export function handlerAbapGitGetDefinitionFor(
  actions: readonly AbapGitGetAction[],
) {
  return {
    description: toolDescription(handlerAbapGitGetParts(actions)),
    inputSchema: z.object(offered(getProperties(actions), GET_TAKES, actions)),
    members: actions,
  };
}

/** `HandlerAbapGit`'s description and schema on `variant` with `actions`. */
export function handlerAbapGitDefinitionFor(
  variant: ProjectionVariant,
  actions: readonly AbapGitWriteAction[],
) {
  return {
    description: toolDescription(handlerAbapGitParts(actions)),
    inputSchema: z.object(
      offered(writeProperties(actions), writeTakes(variant), actions),
    ),
    members: actions,
  };
}

/** `HandlerAbapGitGet`'s definition, per variant. */
export function handlerAbapGitGetDefinition() {
  const onprem = handlerAbapGitGetDefinitionFor(ABAPGIT_GET_ON.onprem);
  return {
    description: onprem.description,
    inputSchema: onprem.inputSchema,
    variants: {
      onprem,
      cloud: handlerAbapGitGetDefinitionFor(ABAPGIT_GET_ON.cloud),
    },
  };
}

/** `HandlerAbapGit`'s definition, per variant. */
export function handlerAbapGitDefinition() {
  const onprem = handlerAbapGitDefinitionFor('onprem', ABAPGIT_WRITE_ON.onprem);
  return {
    description: onprem.description,
    inputSchema: onprem.inputSchema,
    variants: {
      onprem,
      cloud: handlerAbapGitDefinitionFor('cloud', ABAPGIT_WRITE_ON.cloud),
    },
  };
}
