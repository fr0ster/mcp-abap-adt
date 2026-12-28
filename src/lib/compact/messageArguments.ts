/**
 * The arguments that belong to the object type a call names, on compact's
 * CRUD tools: what is given and not taken is refused by name, never dropped.
 *
 * `HandlerWrite` update and `HandlerWrite` delete refuse it for every type, by the table
 * their schema is projected from (`ownArgumentsRule`). A message-class member
 * (`MESSAGE_CLASS`, `MESSAGE_CLASS_MESSAGE`) takes exactly what its core tool
 * takes, read off that tool's own schema; on `HandlerRead` an argument only
 * these members take is refused for any other type.
 * One that asks for nothing — an explicit `false`, the `detail` or the
 * `version` every read answers at anyway — is no misplaced argument: it is
 * left out.
 */
import type * as z from 'zod';
import type { ToolArgs, ToolArgValue } from '../handlers/interfaces';
import { isMessageClassType } from './compactObjectTypes';

/** The arguments `HandlerRead` declares for the message-class members alone. */
const READ_ONLY_OF_MESSAGES: readonly string[] = [
  'message_class_name',
  'msgno',
];

/** What else a refusal of `name` says, where the call has another way. */
const OTHER_WAY: Readonly<Record<string, string | undefined>> = {
  lock_handle: 'the call takes and releases its own locks',
  msgno: 'one message is object_type MESSAGE_CLASS_MESSAGE',
};

/** The call's arguments without the idle ones, or the first one misplaced. */
export type MessageArguments =
  | { readonly ok: true; readonly args: ToolArgs }
  | { readonly ok: false; readonly name: string; readonly refusal: string };

const asksNothing = (name: string, value: ToolArgValue): boolean =>
  value === undefined ||
  value === false ||
  (name === 'detail' && value === 'terse') ||
  (name === 'version' && value === 'active');

/** The refusal of `name`, which a call on `type` does not take. */
function misplacedWords(name: string, type: string | undefined): string {
  const other = isMessageClassType(type) ? OTHER_WAY[name] : undefined;
  return `${name} is not an argument of ${type === undefined ? 'a call without object_type' : `object_type ${type}`}${other === undefined ? '' : `: ${other}`}`;
}

/** What a tool takes: on every call, and per object type. */
interface Takes {
  readonly every: readonly string[];
  readonly members: Readonly<Record<string, readonly string[] | undefined>>;
}

/** Whether a call on `type` takes `name`. */
export function takesArgument(
  { every, members }: Takes,
  type: string,
  name: string,
): boolean {
  return every.includes(name) || (members[type] ?? []).includes(name);
}

/**
 * The rule of a tool whose arguments belong to its object types: each one
 * `takes` names, given for a type that does not take it, is refused by name
 * before anything is sent. An undeclared one is the schema's own to refuse
 * (`declaredArguments`).
 */
export function ownArgumentsRule(takes: Takes) {
  return (args: ToolArgs, ctx: z.RefinementCtx): void => {
    for (const { path, message } of misplacedArguments(takes, args)) {
      ctx.addIssue({ code: 'custom', path, message });
    }
  };
}

/** A refusal of one argument, at its name. */
export interface ArgumentIssue {
  readonly code: 'custom';
  readonly path: [string];
  readonly message: string;
  readonly input: ToolArgValue;
}

/**
 * The arguments of `args` that `takes` names and the type `args` names
 * does not take, each refused at its name, in the order given; one that
 * asks for nothing is not refused, nor one `takes` does not name.
 */
export function misplacedArguments(
  takes: Takes,
  args: ToolArgs,
): ArgumentIssue[] {
  const declared = new Set([
    ...takes.every,
    ...Object.values(takes.members).flatMap((names) => names ?? []),
  ]);
  const type = String(args.object_type);
  const issues: ArgumentIssue[] = [];
  for (const [name, value] of Object.entries(args)) {
    if (
      !declared.has(name) ||
      takesArgument(takes, type, name) ||
      asksNothing(name, value)
    ) {
      continue;
    }
    issues.push({
      code: 'custom',
      path: [name],
      message: misplacedWords(name, type),
      input: value,
    });
  }
  return issues;
}

function keeping(
  type: string | undefined,
  args: ToolArgs,
  takes: (name: string) => boolean,
): MessageArguments {
  const kept: [string, ToolArgValue][] = [];
  for (const [name, value] of Object.entries(args)) {
    if (takes(name)) {
      kept.push([name, value]);
    } else if (!asksNothing(name, value)) {
      return { ok: false, name, refusal: misplacedWords(name, type) };
    }
  }
  return { ok: true, args: Object.fromEntries(kept) };
}

/** The arguments of a call on the message-class member `type`, of those `taken` names. */
export function messageMemberArguments(
  type: string,
  args: ToolArgs,
  taken: readonly string[],
): MessageArguments {
  return keeping(type, args, (name) => taken.includes(name));
}

/** The arguments of a read of any other type: none of the message members' own. */
export function withoutMessageArguments(
  type: string | undefined,
  args: ToolArgs,
): MessageArguments {
  return keeping(type, args, (name) => !READ_ONLY_OF_MESSAGES.includes(name));
}
