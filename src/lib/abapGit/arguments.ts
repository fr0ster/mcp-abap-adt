/**
 * The arguments of the abapGit tools (spec §4.1), snake_case, one field
 * each, shared by the full tools and the compact actions (whose arguments
 * are top-level and the full tool's, spec §4.2). No argument carries a
 * credential: it comes from the approved endpoints (spec §5).
 */

import * as z from 'zod';

export const REPOSITORY_KEY_FIELD = z
  .string()
  .describe('The key of a linked repository, as ListAbapGitRepos answers it.');

export const URL_FIELD = z
  .string()
  .describe(
    'The remote repository URL over HTTPS, without a user, a password, a query or a fragment.',
  );

export const PACKAGE_NAME_FIELD = z
  .string()
  .describe('The ABAP package the repository is linked to.');

export const BRANCH_FIELD = z
  .string()
  .describe(
    'The branch, as CheckAbapGitExternalRepo lists it (for example refs/heads/main).',
  );

export const TRANSPORT_REQUEST_FIELD = z
  .string()
  .optional()
  .describe('The transport request that records the objects written.');

export const FOLDER_LOGIC_FIELD = z
  .enum(['FULL', 'PREFIX'])
  .optional()
  .describe(
    "How the repository's folders map to subpackages: FULL or PREFIX (SAP's default FULL).",
  );

export const FILENAME_FIELD = z
  .string()
  .describe(
    'The file name, as GetAbapGitStaging lists it (for example zcl_demo.clas.abap).',
  );

export const VERSION_FIELD = z
  .enum(['local', 'remote'])
  .describe(
    "Which version of the file: local (the system's) or remote (the remote branch's).",
  );

export const APP_LOG_KEY_FIELD = z
  .string()
  .describe(
    "The run log key ListAbapGitRepos answers for the repository's last run.",
  );

export const CREATE_FIELD = z
  .boolean()
  .describe(
    'true creates the branch in the remote when it does not exist; false switches to an existing branch only.',
  );

/** The words of the abapGit fields that hold objects: each tool family passes its own. */
export interface AbapGitWords {
  readonly object_wbkey: string;
  readonly object_version: string;
  readonly object_uri: string;
  readonly object_type: string;
  readonly object_name: string;
  readonly object_package_name: string;
  readonly object_files: string;
  readonly file_name: string;
  readonly file_path: string;
  readonly file_local_state: string;
  readonly file_remote_state: string;
  readonly person_name: string;
  readonly person_email: string;
  readonly overwrite_type: string;
  readonly overwrite_name: string;
}

/** The full tools' own words. */
const ABAPGIT_WORDS: AbapGitWords = {
  object_wbkey: "The object's workbench key.",
  object_version: "The object's version.",
  object_uri: "The object's ADT URI.",
  object_type: "The object's ADT type.",
  object_name: "The object's name.",
  object_package_name: "The object's package.",
  object_files: 'The files of the object to commit.',
  file_name: 'The file name.',
  file_path: 'The file path.',
  file_local_state: "The file's local state.",
  file_remote_state: "The file's remote state.",
  person_name: 'The name.',
  person_email: 'The e-mail address.',
  overwrite_type: "The object's type, as GetAbapGitModifiedObjects answers it.",
  overwrite_name: "The object's name, as GetAbapGitModifiedObjects answers it.",
};

/** A commit's author or committer, in `words`. */
export function personField(words: AbapGitWords) {
  return z.object({
    name: z.string().describe(words.person_name),
    email: z.string().describe(words.person_email),
  });
}

const PERSON = personField(ABAPGIT_WORDS);

export const AUTHOR_FIELD = PERSON.describe(
  'The commit author: name and email (GetAbapGitStaging answers the proposal of this system).',
);

export const COMMITTER_FIELD = PERSON.describe(
  'The committer: name and email (GetAbapGitStaging answers the proposal of this system).',
);

export const COMMENT_FIELD = z.string().describe('The commit message.');

/** One staged object, in `words`. */
function stagedObject(words: AbapGitWords) {
  return z.object({
    wbkey: z.string().describe(words.object_wbkey),
    version: z.string().describe(words.object_version),
    uri: z.string().describe(words.object_uri),
    type: z.string().describe(words.object_type),
    name: z.string().describe(words.object_name),
    package_name: z.string().describe(words.object_package_name),
    files: z
      .array(
        z.object({
          name: z.string().describe(words.file_name),
          path: z.string().describe(words.file_path),
          local_state: z.string().describe(words.file_local_state),
          remote_state: z.string().describe(words.file_remote_state),
        }),
      )
      .describe(words.object_files),
  });
}

const STAGED_OBJECT = stagedObject(ABAPGIT_WORDS);

/** The objects of a push, in `words`; without words of its own. */
export function objectsField(words: AbapGitWords) {
  return z.array(stagedObject(words));
}

export const OBJECTS_FIELD = z
  .array(STAGED_OBJECT)
  .describe(
    'The objects and files to commit, each as GetAbapGitStaging with detail "medium" answers it.',
  );

/** One object a pull overwrites, in `words`. */
function overwriteObject(words: AbapGitWords) {
  return z.object({
    type: z.string().min(1).describe(words.overwrite_type),
    name: z.string().min(1).describe(words.overwrite_name),
  });
}

const OVERWRITE_OBJECT = overwriteObject(ABAPGIT_WORDS);

/** The objects a pull overwrites, in `words`; without words of its own. */
export function overwriteField(words: AbapGitWords) {
  return z.array(overwriteObject(words)).min(1);
}

export const OVERWRITE_FIELD = z
  .array(OVERWRITE_OBJECT)
  .min(1)
  .describe(
    'The objects listed by GetAbapGitModifiedObjects to overwrite with their remote version, each once, by type and name; a name the list holds under two types is refused, within one list or across both: SAP matches by name within each list, so a collision inside one list could take an object not named. SAP selects by name when its job runs, against the list as it stands then: of the objects outside the selection, the remote-only adds and updates are imported, and every other one (changes in the system, remote deletions, objects of other packages) keeps its system state; SAP leaves a package warning with action 5 (delete and re-create) out of every pull. Without it the job takes every other listed object.',
  );

/** An object a pull overwrites, as the tool takes it. */
export type OverwriteArgument = z.output<typeof OVERWRITE_OBJECT>;

/** A staged object as the tool takes it. */
export type StagedObjectArgument = z.output<typeof STAGED_OBJECT>;
