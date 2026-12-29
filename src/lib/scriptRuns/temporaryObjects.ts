/**
 * The workaround permission (`--allow-workaround`, the owner's decisions of
 * 2026-12-20 and 2026-12-28): off by default, on top of any set and profile.
 * It serves every library script of the group `workaround` — whatever it
 * does: SQL or RFC reads, temporary objects, temporary links — and without
 * it none is listed, found, run or offered as a prompt (the catalog's
 * gate, `script-library/src/catalog.ts`). A permanent design: script
 * signing will compensate its weak sides, not replace it.
 *
 * Under it a script run may also create temporary objects: a class in the
 * local package under the server's prefix, changed, locked, activated, run
 * and deleted only by the run that created it. The server enforces it, not
 * the script:
 *
 * - **on the set `ro`** the class writing tools are added for scripts alone
 *   (`temporaryObject` on their entries, never in the model's view), and a
 *   call of one outside the rule is refused, nothing sent;
 * - **on the set `rw`** the set already serves those tools to the model and
 *   its scripts: everything outside the rule is as the set says;
 * - **on both** a class a run created under the rule and did not delete is
 *   deleted by the run's cleanup, a stopped run's too; one that cannot be
 *   deleted is named among the cleanup's failures.
 *
 * ABAP Cloud has no local package: there no temporary class is created.
 * There a run may instead make **temporary links** of abapGit repositories
 * (the owner, 2026-12-28: SAP answers a remote branch's settings for a
 * package only for a linked repository): on the set `ro` the link and unlink
 * tools are added for scripts alone, a link is the run's once SAP answered
 * it, its repository key is learned from the run's own repository list read
 * of that package, an unlink is admitted only for a key so learned, and the
 * cleanup unlinks what the run linked and left.
 *
 * It serves script runs only: the model's own calls stay as the set gives
 * them.
 */
import type { CallAnswer } from '../../embeddable/admission/admitAndExecute';
import {
  isJsonObject,
  type JsonObject,
  type JsonValue,
  parseJson,
} from '../json';

/** The start parameter, as the words of a refusal, a gap or the start log name it. */
export const ALLOW_WORKAROUND = '--allow-workaround';

/** The package a temporary object is created in: the local one. */
export const TEMPORARY_PACKAGE = '$TMP';

/** The start of a temporary class's name, the server's rule. */
export const TEMPORARY_PREFIX = 'ZCL_TMP_';

/** The longest class name SAP takes. */
const CLASS_NAME_MOST = 30;

/**
 * Why `mcp.temporaryObjects` allows none: `abap-cloud` — the system is ABAP
 * Cloud, which has no local package, whatever the permission;
 * `no-permission` — the server was started without `--allow-workaround`.
 */
export type TemporaryObjectsRefusal = 'abap-cloud' | 'no-permission';

/** What `mcp.temporaryObjects` tells a script. */
export type TemporaryObjectsStatus =
  | {
      readonly allowed: true;
      readonly package: string;
      readonly prefix: string;
    }
  | {
      readonly allowed: false;
      readonly package: '';
      readonly prefix: '';
      readonly refused: TemporaryObjectsRefusal;
    };

/**
 * The status of a run with the permission `allowed`, or without it, on a
 * system of `systemType` (which says why none is allowed).
 */
export function temporaryObjectsStatus(
  allowed: boolean,
  systemType: string | undefined,
): TemporaryObjectsStatus {
  return allowed
    ? { allowed: true, package: TEMPORARY_PACKAGE, prefix: TEMPORARY_PREFIX }
    : {
        allowed: false,
        package: '',
        prefix: '',
        refused: systemType === 'cloud' ? 'abap-cloud' : 'no-permission',
      };
}

/**
 * Whether the permission holds on a system of `systemType`: never on ABAP
 * Cloud, which has no local package.
 */
export function temporaryObjectsServed(
  allowed: boolean | undefined,
  systemType: string | undefined,
): boolean {
  return allowed === true && systemType !== 'cloud';
}

/** What a call does to a class or a link. */
type Action = 'create' | 'change' | 'delete';

/**
 * What a compact HandlerWrite call does to a class, by its action: its
 * reads (validate, delete_check, the activation run's) change nothing.
 */
function writeActionOf(action: string | undefined): Action | 'read' {
  switch (action) {
    case 'create':
      return 'create';
    case 'delete':
      return 'delete';
    case 'delete_check':
    case 'validate':
    case 'binding_types':
    case 'activation_status':
    case 'activation_results':
      return 'read';
    default:
      // update, lock, unlock, activate, and anything not known to be a read.
      return 'change';
  }
}

/** A tool that works on a class, as the rule reads its call. */
interface ClassTool {
  /**
   * What the call does: one action for every call, or, on a tool of several
   * actions (compact HandlerWrite), what each `action` does — `read` for
   * one that changes nothing, which the rule lets go on.
   */
  readonly action: Action | ((action: string | undefined) => Action | 'read');
  /** The dispatch field naming the object type, on a compact tool. */
  readonly typeField?: 'object_type' | 'target_type';
}

/**
 * The tools that create, change, lock, activate, run and delete a class, by
 * family: the core ones name the class in `class_name`, the compact ones in
 * `class_name` or `object_name`, beside their object type.
 */
const CLASS_TOOLS: ReadonlyMap<string, ClassTool> = new Map<string, ClassTool>([
  ['CreateClass', { action: 'create' }],
  ['UpdateClass', { action: 'change' }],
  ['LockClass', { action: 'change' }],
  ['UnlockClass', { action: 'change' }],
  ['ActivateClass', { action: 'change' }],
  ['RuntimeRunClass', { action: 'change' }],
  ['DeleteClass', { action: 'delete' }],
  ['HandlerWrite', { action: writeActionOf, typeField: 'object_type' }],
  ['HandlerRun', { action: 'change', typeField: 'object_type' }],
]);

/**
 * The tools the permission adds to a set `ro` for scripts, by family: what
 * a temporary class needs and `ro` does not serve. The run tools are `ro`'s
 * already.
 */
export const TEMPORARY_OBJECT_TOOLS = {
  core: ['CreateClass', 'UpdateClass', 'ActivateClass', 'DeleteClass'],
  compact: ['HandlerWrite'],
} as const;

/**
 * The tools the permission adds to a set `ro` for scripts on ABAP Cloud, by
 * family: what a temporary link needs and `ro` does not serve.
 */
export const TEMPORARY_LINK_TOOLS = {
  core: ['LinkAbapGitRepo', 'UnlinkAbapGitRepo'],
  compact: ['HandlerAbapGit'],
} as const;

/**
 * Whether the permission's temporary links hold on a system of
 * `systemType`: on ABAP Cloud alone, where no temporary class can be made.
 */
export function temporaryLinksServed(
  allowed: boolean | undefined,
  systemType: string | undefined,
): boolean {
  return allowed === true && systemType === 'cloud';
}

/** What a call of an abapGit tool does to a link, by tool and compact action; `undefined` for any other tool. */
function linkActionOf(
  name: string,
  args: JsonObject,
): Action | 'read' | 'list' | undefined {
  if (name === 'LinkAbapGitRepo') return 'create';
  if (name === 'ListAbapGitRepos') return 'list';
  if (name === 'UnlinkAbapGitRepo') return 'delete';
  if (name !== 'HandlerAbapGit') return undefined;
  switch (args.action) {
    case 'link':
      return 'create';
    case 'unlink':
      return 'delete';
    case 'repos':
      return 'list';
    case 'external_repo':
    case 'modified_objects':
    case 'staging':
    case 'checks':
    case 'file':
    case 'error_log':
      return 'read';
    default:
      // pull, push, switch_branch, and anything not known to be a read.
      return 'change';
  }
}

/** A text argument of a call, trimmed and upper case; absent where it is no text. */
function textOf(args: JsonObject, field: string): string | undefined {
  const value = args[field];
  return typeof value === 'string' ? value.trim().toUpperCase() : undefined;
}

/** Whether `name` is one the server's rule accepts for a temporary class. */
export function temporaryName(name: string): boolean {
  if (!name.startsWith(TEMPORARY_PREFIX)) return false;
  if (name.length <= TEMPORARY_PREFIX.length) return false;
  if (name.length > CLASS_NAME_MOST) return false;
  for (const character of name) {
    const letter = character >= 'A' && character <= 'Z';
    const digit = character >= '0' && character <= '9';
    if (!letter && !digit && character !== '_') return false;
  }
  return true;
}

/** The call of a class tool, read: its action and the class; `undefined` for any other call. */
interface ClassCall {
  readonly tool: string;
  readonly action: Action;
  /** The class named, upper case; absent where the call names none or another type. */
  readonly className: string | undefined;
  /** The package of a create. */
  readonly packageName: string | undefined;
  /** Whether a create names a transport request. */
  readonly transport: boolean;
}

/** `name` with `args` read as a class tool's call; `undefined` for any other tool, and `read` for a call that changes nothing. */
function classCallOf(
  name: string,
  args: JsonValue,
): ClassCall | 'read' | undefined {
  const tool = CLASS_TOOLS.get(name);
  if (tool === undefined) return undefined;
  const fields = isJsonObject(args) ? args : {};
  const given = fields.action;
  const action =
    typeof tool.action === 'string'
      ? tool.action
      : tool.action(typeof given === 'string' ? given : undefined);
  if (action === 'read') return 'read';
  const typed =
    tool.typeField === undefined || textOf(fields, tool.typeField) === 'CLASS';
  const className = typed
    ? (textOf(fields, 'class_name') ?? textOf(fields, 'object_name'))
    : undefined;
  const transport = textOf(fields, 'transport_request');
  return {
    tool: name,
    action,
    className: className === '' ? undefined : className,
    packageName: textOf(fields, 'package_name'),
    transport: transport !== undefined && transport !== '',
  };
}

/** The words of a create the rule refuses. */
export function temporaryCreateWords(tool: string): string {
  return `${tool} creates only a temporary class here: in ${TEMPORARY_PACKAGE}, no transport request, its name starting with ${TEMPORARY_PREFIX}, up to ${CLASS_NAME_MOST} characters of letters, digits and underscores (${ALLOW_WORKAROUND}); nothing was sent`;
}

/** The words of a change, a lock, an activation, a run or a delete the rule refuses. */
export function temporaryChangeWords(tool: string): string {
  return `${tool} works here only on a temporary class this run created (${ALLOW_WORKAROUND}); nothing was sent`;
}

/** The words of a temporary class the cleanup deleted. */
export function temporaryDeletedWords(className: string): string {
  return `the temporary class ${className} the run created was deleted by its cleanup`;
}

/** The words of a temporary class the cleanup could not delete. */
export function temporaryLeftWords(className: string, why: string): string {
  return `the temporary class ${className} the run created could not be deleted and is still in ${TEMPORARY_PACKAGE}: ${why}`;
}

/** The words of a link or an unlink the rule refuses. */
export function temporaryLinkWords(tool: string): string {
  return `${tool} works here only on a temporary link: a link the run makes, and the unlink of a repository this run linked, its key read from this run's repository list of that package (${ALLOW_WORKAROUND}); nothing was sent`;
}

/** The words of a temporary link the cleanup removed. */
export function temporaryUnlinkedWords(
  key: string,
  packageName: string,
): string {
  return `the temporary link of package ${packageName} (repository ${key}) the run made was removed by its cleanup`;
}

/** The words of a temporary link the cleanup could not remove. */
export function temporaryLinkLeftWords(
  key: string,
  packageName: string,
  why: string,
): string {
  return `the temporary link of package ${packageName} (repository ${key}) the run made could not be removed and is still there: ${why}`;
}

/** The words of a temporary link whose repository key the run never read. */
export function temporaryLinkUnknownWords(packageName: string): string {
  return `the temporary link of package ${packageName} the run made could not be removed: the run never read its repository key (ListAbapGitRepos for the package names it; UnlinkAbapGitRepo removes it)`;
}

/** The fixed words of a cleanup the host's shutdown cut. */
export const TEMPORARY_SHUTDOWN_WORDS = "the host's shutdown sent nothing";

/** A call the cleanup makes to delete a temporary class, or to remove a temporary link. */
export type TemporaryDeletion =
  | {
      readonly className: string;
      readonly tool: string;
      readonly args: JsonObject;
    }
  | {
      readonly repositoryKey: string;
      readonly packageName: string;
      readonly tool: string;
      readonly args: JsonObject;
    };

/** The words of a deletion done, and of one left with `why`. */
export function deletionWords(deletion: TemporaryDeletion): {
  readonly done: string;
  left(why: string): string;
} {
  if ('className' in deletion) {
    const { className } = deletion;
    return {
      done: temporaryDeletedWords(className),
      left: (why) => temporaryLeftWords(className, why),
    };
  }
  const { repositoryKey, packageName } = deletion;
  return {
    done: temporaryUnlinkedWords(repositoryKey, packageName),
    left: (why) => temporaryLinkLeftWords(repositoryKey, packageName, why),
  };
}

/** The repositories a list read answered, `{ key, package }` each: its JSON (detail full) or its table (a header naming key and package). */
function listedRepos(
  text: string,
): readonly { readonly key: string; readonly packageName: string }[] {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    const parsed = parseJson(trimmed);
    const repos =
      parsed !== undefined && isJsonObject(parsed) ? parsed.repos : undefined;
    if (!Array.isArray(repos)) return [];
    return repos.flatMap((repo) => {
      if (!isJsonObject(repo)) return [];
      const key = repo.key;
      const packageName = repo.package;
      return typeof key === 'string' && typeof packageName === 'string'
        ? [{ key: key.trim(), packageName: packageName.trim().toUpperCase() }]
        : [];
    });
  }
  const [head, ...rows] = trimmed.split('\n');
  const columns = (head ?? '').split('\t');
  const keyAt = columns.indexOf('key');
  const packageAt = columns.indexOf('package');
  if (keyAt < 0 || packageAt < 0) return [];
  return rows.flatMap((row) => {
    const cells = row.split('\t');
    const key = cells[keyAt]?.trim() ?? '';
    const packageName = cells[packageAt]?.trim().toUpperCase() ?? '';
    return key === '' || packageName === '' ? [] : [{ key, packageName }];
  });
}

/** What the permission holds for a run: temporary classes (on premise), temporary links (ABAP Cloud). */
export interface TemporaryServed {
  readonly classes: boolean;
  readonly links: boolean;
}

/** The text of an answer, its entries joined. */
export function answerText(answer: CallAnswer): string {
  return answer.content
    .map((entry) => entry.text)
    .join(' ')
    .trim();
}

/**
 * One run's temporary objects: the rule its calls are judged by, and the
 * classes it created and the links it made and has not removed.
 */
export class RunTemporaryObjects {
  /** The classes created and not deleted, each with the tool its family deletes it with. */
  private readonly created = new Map<string, string>();

  /** The packages the run linked and has not unlinked, each with the family's unlink tool. */
  private readonly linked = new Map<string, string>();

  /** The repository keys of the run's links, learned from its list reads: key → package. */
  private readonly linkKeys = new Map<string, string>();

  /**
   * @param permissionOnly whether a tool is one the permission added for
   *   scripts (`temporaryObject`): a call of it outside the rule is refused.
   * @param served what the permission holds for the run.
   */
  constructor(
    private readonly permissionOnly: (tool: string) => boolean,
    readonly served: TemporaryServed,
  ) {}

  /**
   * Why the call is refused, nothing sent; `undefined` when it goes on: a
   * tool the permission added, called outside the rule. Any other call is
   * as the set says.
   */
  refusal(name: string, args: JsonValue): string | undefined {
    if (!this.permissionOnly(name)) return undefined;
    const fields = isJsonObject(args) ? args : {};
    const link = this.served.links ? linkActionOf(name, fields) : undefined;
    if (link !== undefined) {
      if (link === 'read' || link === 'list' || link === 'create') {
        return undefined;
      }
      const key =
        typeof fields.repository_key === 'string'
          ? fields.repository_key.trim()
          : '';
      return link === 'delete' && this.linkKeys.has(key)
        ? undefined
        : temporaryLinkWords(name);
    }
    if (!this.served.classes) return temporaryChangeWords(name);
    const call = classCallOf(name, args);
    if (call === 'read') return undefined;
    if (call === undefined) return temporaryChangeWords(name);
    if (call.action === 'create') {
      return this.underRule(call) ? undefined : temporaryCreateWords(name);
    }
    return call.className !== undefined && this.created.has(call.className)
      ? undefined
      : temporaryChangeWords(name);
  }

  /** The call answered: a class created under the rule is the run's, one deleted is no longer; so for a link. */
  answered(name: string, args: JsonValue, answer: CallAnswer): void {
    if (answer.isError === true) return;
    if (this.served.links) {
      const fields = isJsonObject(args) ? args : {};
      const link = linkActionOf(name, fields);
      if (link !== undefined) {
        this.linkAnswered(name, link, fields, answer);
        return;
      }
    }
    if (!this.served.classes) return;
    const call = classCallOf(name, args);
    if (call === undefined || call === 'read' || call.className === undefined)
      return;
    if (call.action === 'create' && this.underRule(call)) {
      this.created.set(call.className, deleteToolOf(name));
    } else if (call.action === 'delete') {
      this.created.delete(call.className);
    }
  }

  /** The deletions of the classes the run created and left, in the order created; then the unlinks of its links whose key it read. */
  left(): TemporaryDeletion[] {
    const classes: TemporaryDeletion[] = [...this.created].map(
      ([className, tool]) => ({
        className,
        tool,
        args:
          tool === 'HandlerWrite'
            ? { action: 'delete', object_type: 'CLASS', object_name: className }
            : { class_name: className },
      }),
    );
    const links: TemporaryDeletion[] = [...this.linkKeys].flatMap(
      ([repositoryKey, packageName]) => {
        const tool = this.linked.get(packageName);
        if (tool === undefined) return [];
        return [
          {
            repositoryKey,
            packageName,
            tool,
            args:
              tool === 'HandlerAbapGit'
                ? { action: 'unlink', repository_key: repositoryKey }
                : { repository_key: repositoryKey },
          },
        ];
      },
    );
    return [...classes, ...links];
  }

  /** The words of the links the run made and left whose repository key it never read: the cleanup cannot remove them. */
  unknownLinks(): string[] {
    const known = new Set(this.linkKeys.values());
    return [...this.linked.keys()]
      .filter((packageName) => !known.has(packageName))
      .map(temporaryLinkUnknownWords);
  }

  /** A link answered: made, its key learned from a list read of its package, or removed. */
  private linkAnswered(
    name: string,
    link: Action | 'read' | 'list',
    fields: JsonObject,
    answer: CallAnswer,
  ): void {
    if (link === 'create') {
      const packageName = textOf(fields, 'package_name');
      if (packageName !== undefined && packageName !== '') {
        this.linked.set(
          packageName,
          name === 'HandlerAbapGit' ? 'HandlerAbapGit' : 'UnlinkAbapGitRepo',
        );
      }
    } else if (link === 'list') {
      for (const repo of listedRepos(answerText(answer))) {
        if (this.linked.has(repo.packageName)) {
          this.linkKeys.set(repo.key, repo.packageName);
        }
      }
    } else if (link === 'delete') {
      const key =
        typeof fields.repository_key === 'string'
          ? fields.repository_key.trim()
          : '';
      const packageName = this.linkKeys.get(key);
      if (packageName !== undefined) {
        this.linkKeys.delete(key);
        this.linked.delete(packageName);
      }
    }
  }

  /** A create under the rule: the local package, no request, the prefix. */
  private underRule(call: ClassCall): boolean {
    return (
      call.className !== undefined &&
      temporaryName(call.className) &&
      call.packageName === TEMPORARY_PACKAGE &&
      !call.transport
    );
  }
}

/** The tool of the family of `createTool` that deletes a class. */
function deleteToolOf(createTool: string): string {
  return createTool === 'HandlerWrite' ? 'HandlerWrite' : 'DeleteClass';
}

/**
 * The start's line of the permission: that a launch with
 * `--allow-workaround` serves the workaround scripts, and what its script
 * runs may create; `undefined` without the permission.
 */
export function workaroundStartLine(
  allowed: boolean | undefined,
  systemType: string | undefined,
): string | undefined {
  if (allowed !== true) return undefined;
  if (systemType === 'cloud') {
    return `[MCP] ${ALLOW_WORKAROUND}: the library's workaround scripts are served; ABAP Cloud has no ${TEMPORARY_PACKAGE}, so no script run creates a temporary class; a script run may link an abapGit repository to a package, unlink only the links it made, and its cleanup removes what it leaves`;
  }
  return `[MCP] ${ALLOW_WORKAROUND}: the library's workaround scripts are served; a script run may create temporary classes in ${TEMPORARY_PACKAGE} named ${TEMPORARY_PREFIX}…, change, run and delete only those it created, and its cleanup deletes what it leaves`;
}
