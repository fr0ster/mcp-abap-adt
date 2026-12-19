/**
 * The write of one message of a message class, composed from adt-clients 48's
 * one-request members as `docs/usage/MIGRATION-48.md` ("A message class
 * message is four members") gives it — the chain the library's `create`,
 * `update` and `delete` ran before 48:
 *
 * 1. the class document, read at the working area — and judged there by the
 *    caller, where the write has a condition on it (a message to create is
 *    not held yet, one to delete is): refused, nothing is locked;
 * 2. `lockMessage` — a `403` means the message cannot be locked on its own,
 *    and the class's handle stands in for its own;
 * 3. `lockClassForMessage` — on a `403`, the class's plain `lock`;
 * 4. the PUT of the class document under both handles (`update`; a removal
 *    with `removeMessage: true`), the one answer `analyse` judges;
 * 5. the class's `unlock`, then `unlockMessages` — the class first, as
 *    Eclipse does.
 *
 * The locks and unlocks run on the stateful session and the PUT stateless:
 * each member switches the session itself (adt-clients 48). Each lock is a
 * `withLock`: given up on every way out, and a PUT that landed stays a
 * success when an unlock is refused after it, with the note of the lock it
 * may have left.
 */
import {
  messageClassDocuments,
  messageDocuments,
} from '@mcp-abap-adt/adt-clients';
import {
  AdtObjectErrorCodes,
  type IAdtError,
  type IAdtResponse,
} from '@mcp-abap-adt/interfaces-adt';
import type { IServerAdtClient } from './adtClientContract';
import { classMessageOf } from './strategies/messageClassMessage';
import type { Cleanup } from './strategies/safeFields';
import type { LeftBehind } from './strategies/step';
import {
  cleanupOf,
  failed,
  type StepError,
  type StepResponse,
  succeeded,
} from './strategies/stepResponse';
import { withLock } from './strategies/withLock';

/** Forbidden: the message lock refused, its handle replaced by the class's. */
const FORBIDDEN = 403;

/** The handles and the document the PUT is sent with. */
export interface MessageWindow {
  readonly classDocument: string;
  readonly classLockHandle: string;
  readonly messageLockHandle: string;
}

/** The message's members, as the server's client answers them. */
export type MessageApi = ReturnType<IServerAdtClient['getMessageClassMessage']>;

/** How many digits SAP numbers a message with. */
const NUMBER_LENGTH = 3;

/**
 * The refusal of a message number that is not SAP's three digits, or
 * `undefined`. None is padded: what SAP makes of a shorter one is not known,
 * and a guessed number would write another message.
 */
export function messageNumberRefusal(msgno: string): Error | undefined {
  const digits =
    msgno.length === NUMBER_LENGTH &&
    [...msgno].every((c) => c >= '0' && c <= '9');
  return digits
    ? undefined
    : new Error(
        `msgno is the three digits of the message number, such as "001", not "${msgno}"; nothing was sent`,
      );
}

/** What a write asks of the message before it: held by the class, or not yet. */
export type MessageCondition = 'held' | 'free' | 'any';

/** The refusal of a write whose condition the class document read does not meet. */
function conditionRefusal(
  condition: MessageCondition,
  document: string,
  { className, msgno }: { className: string; msgno: string },
): IAdtError | undefined {
  if (condition === 'any') return undefined;
  const held = classMessageOf(document, msgno) !== undefined;
  if (held === (condition === 'held')) return undefined;
  return {
    origin: 'refusal',
    code: held
      ? AdtObjectErrorCodes.CREATE_FAILED
      : AdtObjectErrorCodes.OBJECT_NOT_FOUND,
    message: held
      ? `Message ${msgno} already exists in message class ${className}; nothing was written. Update it to change it`
      : `Message ${msgno} does not exist in message class ${className}; nothing was written`,
  };
}

/**
 * Run `put` inside the message's lock window: read, judge, lock, put, unlock.
 * `put` is the caller's `update` — an upsert, or a removal with
 * `removeMessage: true` — sent with the window's document and handles and the
 * pair `withAdtHeaders` hands it. `condition` is what the class must hold
 * before it.
 */
export async function inMessageClassMessageWindow<T>(
  client: IServerAdtClient,
  address: { readonly className: string; readonly msgno: string },
  put: (
    message: MessageApi,
    window: MessageWindow,
  ) => Promise<IAdtResponse<T, IAdtError>>,
  condition: MessageCondition = 'any',
): Promise<StepResponse<T>> {
  const messageClass = client.getMessageClass(messageClassDocuments);
  const message = client.getMessageClassMessage(messageDocuments);
  const classAddress = { name: address.className };

  const read = await messageClass.readMetadata(classAddress, {
    version: 'workingArea',
  });
  if (!read.ok) return read;
  const classDocument = read.getResult().value;
  const refused = conditionRefusal(condition, classDocument, address);
  if (refused !== undefined) return failed(refused);

  // What the class's own release left, kept beside the message's: the outer
  // `withLock` hands back one note, its own.
  let inner: StepResponse<T> | undefined;
  const written = await withLock<string | undefined, T, unknown>(
    async () => {
      const locked = await message.lockMessage(address);
      // Not lockable on its own: the class's handle stands in.
      return !locked.ok && locked.getError().response?.status === FORBIDDEN
        ? succeeded(undefined)
        : locked;
    },
    async (messageHandle) => {
      inner = await withLock(
        async () => {
          const locked = await message.lockClassForMessage(address);
          return !locked.ok && locked.getError().response?.status === FORBIDDEN
            ? messageClass.lock(classAddress)
            : locked;
        },
        (classLockHandle) =>
          put(message, {
            classDocument,
            classLockHandle,
            messageLockHandle: messageHandle ?? classLockHandle,
          }),
        (classLockHandle) => messageClass.unlock(classAddress, classLockHandle),
        { type: 'MESSAGE_CLASS', name: address.className },
      );
      return inner;
    },
    () => message.unlockMessages(address),
    {
      type: 'MESSAGE_CLASS_MESSAGE',
      name: `${address.className} ${address.msgno}`,
    },
  );
  return withBothNotes(inner, written);
}

/** A note's warning, after the object whose lock it speaks of. */
function namedWarning(note: Cleanup | LeftBehind): string {
  const warning = 'warning' in note ? note.warning : undefined;
  const object = 'object' in note ? note.object : undefined;
  return [
    ...(object === undefined ? [] : [`${object.type} ${object.name}`]),
    warning ?? note.message ?? '',
  ].join(': ');
}

/** The class's note with the message's beside it: the warning names both locks. */
function bothNotes<C extends Cleanup | LeftBehind>(
  ofClass: C,
  ofMessage: Cleanup | LeftBehind,
) {
  return {
    ...ofClass,
    warning: `${namedWarning(ofClass)}; ${namedWarning(ofMessage)}`,
    failures: [...(ofClass.failures ?? []), ...(ofMessage.failures ?? [])],
  };
}

/** `written` with both notes when both releases left one, the write landed or refused. */
function withBothNotes<T>(
  inner: StepResponse<T> | undefined,
  written: StepResponse<T>,
): StepResponse<T> {
  if (inner === undefined) return written;
  if (inner.ok && written.ok) {
    const ofClass = cleanupOf(inner);
    const ofMessage = cleanupOf(written);
    return ofClass === undefined ||
      ofMessage === undefined ||
      ofClass === ofMessage
      ? written
      : succeeded(
          written.getResult().value,
          'message window',
          bothNotes(ofClass, ofMessage),
        );
  }
  if (inner.ok || written.ok) return written;
  const error: StepError = inner.getError();
  const refused: StepError = written.getError();
  return error.cleanup === undefined ||
    refused.cleanup === undefined ||
    error.cleanup === refused.cleanup
    ? written
    : failed({
        ...refused,
        cleanup: bothNotes(error.cleanup, refused.cleanup),
      });
}
