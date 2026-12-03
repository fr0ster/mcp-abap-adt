/**
 * How a check tool's answer is judged (fr0ster/mcp-abap-adt#351).
 *
 * A check tool's answer IS its findings: a check that ran and found errors
 * answers them, it is not a failed call (`terseCheck`: `ran`, `status_text`,
 * `messages`). A check that never ran — SAP answers its report
 * `notProcessed`: the object does not exist, or a metadata extension was asked
 * for a version it does not have (measured, see the corpus) — is a failure:
 * the tool did not do what it was asked.
 *
 * Both readings are adt-strategies': `analyseException` refuses an
 * `exc:exception`, a non-2xx, a broken connection, as every check tool did
 * before; `analyseCheckRun` refuses a report that did not run and nothing
 * else. The shipped `analyseCheck` is not used: it refuses the findings too.
 */

import {
  analyseCheckRun,
  analyseException,
} from '@mcp-abap-adt/adt-strategies';
import { ADT_NO_FAILURE, type IAnalyse } from '@mcp-abap-adt/interfaces-adt';

/** The exception reading first, then whether the check ran. */
export const analyseCheckTool: IAnalyse = (verdict, answer, context) => {
  const refused = analyseException(verdict, answer, context);
  return refused !== ADT_NO_FAILURE
    ? refused
    : analyseCheckRun(verdict, answer, context);
};
