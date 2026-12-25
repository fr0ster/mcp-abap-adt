/**
 * How an abapGit tool answers (spec §5.3, §6): the facts its reading kept,
 * nothing else, written once and minified.
 *
 * - A success is the answer the tool's formatter wrote from the typed facts
 *   (`formats.ts`): text, TSV or minified JSON — nothing is cut.
 * - A failure is the `IAbapGitStructuredError` adt-clients built: its fixed
 *   `message` and its `facts` (`status`, `messageClass`, `messageNumber`,
 *   `gitHttpStatus`), copied field by field, as minified JSON — and, when
 *   SAP refused the request with that status and the request carried no
 *   git credential, SAP's text beside them (`sap_text`; abapGit may write
 *   the git host's answer, credential included, into a refusal of one that
 *   did), read by structure on the call's connection
 *   (`SapAnswerKeepingConnection`: a body declared `text/plain`, as it
 *   came; an `exc:exception`, HTML or JSON body is not kept, the T100 key
 *   is among the facts). No header, cookie or request reaches it.
 * - A throw is the server's refusal when it is one (a `ServerRefusal`, a
 *   chain refusal), else fixed words naming the tool — never the thrown
 *   value's message.
 *
 * `unlink` is not answered here: it keeps the existing member and the
 * ordinary ADT error path (`answer` of `../answer`).
 */

import {
  ABAPGIT_ERROR_MESSAGES,
  type IAbapGitCredentials,
  type IAbapGitErrorFacts,
  type IAbapGitStructuredError,
  type IAdtResponse,
} from '@mcp-abap-adt/interfaces-adt';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { McpResult } from '../answer';
import { answerRead } from '../auth/answerFailure';
import { failureOf } from '../auth/failures';
import type { AnswerObject } from '../json';
import type { AnswerDetail } from '../strategies/projections';
import { SapAnswerKeepingConnection, type SapRefusal } from './sapAnswer';

/** The context an abapGit answer names: the tool, and the level asked for. */
export interface AbapGitAnswerContext {
  readonly tool: string;
  /**
   * The level the call asked for. The answer's shape is chosen before the
   * call by the formatter (`answerAt`); it is named here for the wiring.
   */
  readonly detail: AnswerDetail;
}

/** The fixed words of a throw that is no refusal: nothing of the thrown value. */
export const ABAPGIT_THREW_WORDS =
  'the abapGit call failed in this server before SAP answered; nothing of the failure is shown, since it could carry what SAP was sent';

function text(value: string, isError: boolean): McpResult {
  return { isError, content: [{ type: 'text', text: value }] };
}

/** An error's facts, field by field: only the kept ones. */
function factsOf(facts: IAbapGitErrorFacts): IAbapGitErrorFacts {
  return {
    status: facts.status,
    ...(facts.messageClass !== undefined
      ? { messageClass: facts.messageClass }
      : {}),
    ...(facts.messageNumber !== undefined
      ? { messageNumber: facts.messageNumber }
      : {}),
    ...(facts.gitHttpStatus !== undefined
      ? { gitHttpStatus: facts.gitHttpStatus }
      : {}),
  };
}

/** The payload of a failure: its fixed message and facts, SAP's text beside them when it refused with that status. */
function payloadOf(
  message: string,
  facts: IAbapGitErrorFacts,
  refused: SapRefusal | undefined,
): AnswerObject {
  const said =
    refused !== undefined &&
    refused.status === facts.status &&
    refused.text !== undefined
      ? { sap_text: refused.text }
      : {};
  return { message, facts: { ...facts }, ...said };
}

/**
 * SAP's refusal as a failure's payload: the structured error's fixed
 * message and facts when the reading built one, else (the request threw)
 * the fixed sentence of a refusal and SAP's status; SAP's text beside them.
 */
export function abapGitRefusalPayload(
  error: IAbapGitStructuredError | undefined,
  refused: SapRefusal,
): AnswerObject {
  return error === undefined
    ? payloadOf(
        ABAPGIT_ERROR_MESSAGES.refused,
        { status: refused.status },
        refused,
      )
    : payloadOf(error.message, factsOf(error.facts), refused);
}

/**
 * A structured error as its answer: the fixed message and the facts, and
 * SAP's text when the call's connection kept SAP's refusal, minified.
 */
export function abapGitFailure(
  error: IAbapGitStructuredError,
  refused?: SapRefusal | undefined,
): McpResult {
  return text(
    JSON.stringify(payloadOf(error.message, factsOf(error.facts), refused)),
    true,
  );
}

/**
 * What a call is handed to send through: `keep(connection)` is the
 * connection that keeps SAP's refusal for the answer
 * (`SapAnswerKeepingConnection`); the last one kept is answered.
 */
export interface SapAnswerKeeper {
  /**
   * `sends`: the git credential the request carries (`null` or `undefined`:
   * none). SAP's text is kept only for a request that carries none — a
   * refusal of one that does may repeat it.
   */
  keep(
    connection: IAbapConnection,
    sends: IAbapGitCredentials | null | undefined,
  ): IAbapConnection;
  readonly refused: SapRefusal | undefined;
}

/** A keeper for one call. */
export function sapAnswerKeeper(): SapAnswerKeeper {
  let kept: SapAnswerKeepingConnection | undefined;
  return {
    keep(connection, sends) {
      kept = new SapAnswerKeepingConnection(
        connection,
        sends === undefined || sends === null,
      );
      return kept;
    },
    get refused() {
      return kept?.refused;
    },
  };
}

/** A throw as its answer: the refusal it is, else fixed words. */
export function abapGitThrown(
  thrown: unknown,
  ctx: AbapGitAnswerContext,
): McpResult {
  const read = failureOf(thrown);
  if (read !== undefined) return answerRead(read);
  return text(
    JSON.stringify({
      error: 'abapgit_failed',
      tool: ctx.tool,
      message: ABAPGIT_THREW_WORDS,
    }),
    true,
  );
}

/**
 * One abapGit call, answered: `call` sends it through a new form of
 * `AdtAbapGitClient` on the connection its keeper keeps (`keeper.keep`),
 * `project` writes the answer from the facts the reading kept.
 */
export async function answer<V>(
  ctx: AbapGitAnswerContext,
  call: (
    keeper: SapAnswerKeeper,
  ) => Promise<IAdtResponse<V, IAbapGitStructuredError>>,
  project: (value: V) => string,
): Promise<McpResult> {
  const keeper = sapAnswerKeeper();
  try {
    const response = await call(keeper);
    if (!response.ok) {
      return abapGitFailure(response.getError(), keeper.refused);
    }
    return text(project(response.getResult().value), false);
  } catch (thrown) {
    return abapGitThrown(thrown, ctx);
  }
}
