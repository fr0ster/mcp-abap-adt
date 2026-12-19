/**
 * The arguments of the message-class members (`MESSAGE_CLASS`,
 * `MESSAGE_CLASS_MESSAGE`) on compact's CRUD tools: what is given and not
 * taken is refused by name, never dropped.
 *
 * A member takes exactly what its core tool takes, read off that tool's own
 * schema. An argument only these members take is refused for any other type.
 * One that asks for nothing — an explicit `false`, the `detail` or the
 * `version` every read answers at anyway — is no misplaced argument: it is
 * left out.
 */
import type { ToolArgs, ToolArgValue } from '../handlers/interfaces';
import { isMessageClassType } from './compactObjectTypes';

/** The arguments a CRUD tool declares for the message-class members alone. */
const MESSAGE_ONLY = {
  get: ['message_class_name', 'msgno'],
  update: [
    'message_class_name',
    'msgno',
    'msgtext',
    'self_explanatory',
    'description',
    'detail',
  ],
  delete: ['message_class_name', 'msgno', 'detail'],
} as const;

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
      const other = isMessageClassType(type) ? OTHER_WAY[name] : undefined;
      return {
        ok: false,
        name,
        refusal: `${name} is not taken by ${type === undefined ? 'a call without object_type' : `object_type ${type}`}${other === undefined ? '' : `: ${other}`}`,
      };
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

/** The arguments of a call on any other type: none of the message members' own. */
export function withoutMessageArguments(
  operation: keyof typeof MESSAGE_ONLY,
  type: string | undefined,
  args: ToolArgs,
): MessageArguments {
  const own: readonly string[] = MESSAGE_ONLY[operation];
  return keeping(type, args, (name) => !own.includes(name));
}
