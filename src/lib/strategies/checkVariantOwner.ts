/**
 * Whose a repository check variant is, for the writes: a variant is changed
 * and deleted only by the user it belongs to — the one its document states
 * as `responsible`, else as `createdBy`. Another user's is read, run and
 * copied, never written. Where the document names nobody, or the server does
 * not know its own user, nothing is written either: it is not guessed.
 */
import type { CheckVariantReading } from './checkVariantDocument';
import { withStep } from './step';
import { failed, type StepResponse, succeeded } from './stepResponse';

/** The step a refused owner names. */
export const OWNER_STEP = 'owner';

/** The codes of the refusals: another user's variant, a variant naming nobody, a server that does not know its user. */
export const NOT_YOUR_CHECK_VARIANT = 'NOT_YOUR_CHECK_VARIANT';
export const CHECK_VARIANT_OWNER_UNKNOWN = 'CHECK_VARIANT_OWNER_UNKNOWN';
export const LOGGED_ON_USER_UNKNOWN = 'LOGGED_ON_USER_UNKNOWN';

const refused = (code: string, message: string) =>
  failed(
    withStep({ origin: 'refusal', code, message }, OWNER_STEP),
    OWNER_STEP,
  );

/** `variant` when it belongs to `user`, the logged-on user as the server knows him; else the refusal. */
export function ownCheckVariant(
  variant: CheckVariantReading,
  user: string | undefined,
): StepResponse<CheckVariantReading> {
  const owner = variant.responsible ?? variant.createdBy;
  if (owner === undefined) {
    return refused(
      CHECK_VARIANT_OWNER_UNKNOWN,
      `The check variant ${variant.name} names neither a responsible user nor its creator, so whose it is is unknown; nothing was changed.`,
    );
  }
  const loggedOn = user?.trim().toUpperCase();
  if (!loggedOn) {
    return refused(
      LOGGED_ON_USER_UNKNOWN,
      `The check variant ${variant.name} belongs to ${owner} (${variant.responsible === undefined ? 'created_by' : 'responsible'}), and this server does not know the user it is logged on as: neither the system nor the logon names him; nothing was changed.`,
    );
  }
  if (owner.toUpperCase() !== loggedOn) {
    return refused(
      NOT_YOUR_CHECK_VARIANT,
      `The check variant ${variant.name} belongs to ${owner} (${variant.responsible === undefined ? 'created_by' : 'responsible'}), not to ${loggedOn}; nothing was changed. Another user's variant is only read and run: create one of your own with its checks and change that.`,
    );
  }
  return succeeded(variant, OWNER_STEP);
}
