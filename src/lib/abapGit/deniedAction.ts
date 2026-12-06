/**
 * Step 1 of the abapGit admission's raw steps (`admission.ts`): a compact
 * call's denied action, read from the abapGit tools' schemas as a host
 * registered them on its kind (narrowed by the denied actions). Shared by
 * the server (`BaseMcpServer`) and the exporter (`HandlerExporter`), so the
 * two read a denied action the same way.
 */

import { invalidArgumentsWords, type schemaOn } from '../handlers/interfaces';
import type { AbapGitCall } from './admission';

/** An abapGit tool's schema on the host's kind, as `schemaOn` reads it. */
export type AbapGitSchema = ReturnType<typeof schemaOn>;

/**
 * A compact abapGit call's denied action, read from `schemas` (each
 * registered abapGit tool's schema on the host's kind): the schema refusing
 * its `action`, in the words a narrowed call answers; `undefined` otherwise.
 */
export function deniedActionIn(
  schemas: ReadonlyMap<string, AbapGitSchema>,
): (call: AbapGitCall) => string | undefined {
  return (call) => {
    if (!('action' in call.args)) return undefined;
    const schema = schemas.get(call.tool);
    if (schema === undefined) return undefined;
    const parsed = schema.safeParse(call.args);
    if (parsed.success) return undefined;
    const issues = parsed.error.issues.filter(
      (issue) => issue.path[0] === 'action',
    );
    return issues.length === 0
      ? undefined
      : invalidArgumentsWords(call.tool, issues);
  };
}
