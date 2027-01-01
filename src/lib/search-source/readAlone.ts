/**
 * The reads of a batch envelope SAP failed on, each as a request of its own
 * (owner, 2027-01-01): one source SAP dumps on fails the whole envelope, so
 * the others are found only by asking them without it.
 */
import type { PhaseResult } from '../batch/phases';

/** The status of an envelope SAP failed on while it answered its parts. */
export const ENVELOPE_DUMPED = 500;

/**
 * The settlement of `read` for each of `items`, in item order, at most
 * `inFlight` of them at once. After one whose failure `ends` the call no
 * other is begun: those have no settlement.
 */
export async function readAlone<I, R>(
  items: readonly I[],
  read: (item: I) => Promise<R>,
  inFlight: number,
  ends: (error: unknown) => boolean,
): Promise<(PhaseResult<R> | undefined)[]> {
  const results = items.map((): PhaseResult<R> | undefined => undefined);
  const waiting = items.entries();
  let ended = false;
  const lane = async (): Promise<void> => {
    for (const [at, item] of waiting) {
      try {
        results[at] = { ok: true, value: await read(item) };
      } catch (error) {
        results[at] = { ok: false, error };
        ended ||= ends(error);
      }
      if (ended) return;
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(inFlight, items.length) }, lane),
  );
  return results;
}
