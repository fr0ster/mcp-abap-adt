/**
 * What SAP's `404` to a program's text elements says. SAP finds them through
 * the program's own repository entry (`R3TR PROG`) and answers
 * `ExceptionResourceNotFound` without a T100 message where there is none
 * (read in its handler and measured on premise, 2026-12-30): for a program
 * that does not exist, and for the program of a logical database, which
 * exists, is entered under its logical database, and has texts. A program
 * without texts answers empty lists. So the `404` is no answer about the
 * texts, and the error says so; SAP's answer stays beside the words.
 */

import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import { readExceptionRefusal } from '../../../lib/readings';

/** The code of the error. */
export const PROGRAM_TEXTS_NOT_FOUND = 'ADT_PROGRAM_TEXTS_NOT_FOUND';

const RESOURCE_NOT_FOUND = 'ExceptionResourceNotFound';

/** Whether `error` is the `404` without a T100 message: one with it says its own reason. */
function withoutReason(error: IAdtError): boolean {
  if (error.response?.status !== 404) return false;
  const refusal = readExceptionRefusal(error.response.data);
  return (
    refusal?.messages.some(
      (message) =>
        message.code === RESOURCE_NOT_FOUND && message.t100 === undefined,
    ) ?? false
  );
}

/** The failed read of `programName`'s text elements, its `404` in words; any other failure as it came. */
export function programTextsFailure<T>(
  failed: IAdtResponse<T, IAdtError> & { ok: false },
  programName: string,
): IAdtResponse<never, IAdtError> {
  const error = failed.getError();
  if (!withoutReason(error)) return { ok: false, getError: () => error };
  const refused: IAdtError = {
    ...error,
    code: PROGRAM_TEXTS_NOT_FOUND,
    message:
      `SAP does not serve the text elements of ${programName}: HTTP 404 ${RESOURCE_NOT_FOUND}, without a reason. ` +
      'It answers the same for a program that does not exist and for one without a repository entry of its own, as the program of a logical database, whose texts exist. ' +
      'This does not say that it has no text elements: for a program without any, SAP answers empty lists.',
  };
  return { ok: false, getError: () => refused };
}
