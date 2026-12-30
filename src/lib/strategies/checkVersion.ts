/**
 * The version a syntax check actually checked (#498).
 *
 * If `version` is `inactive`, a program is checked in its inactive version
 * only when one exists. The metadata read at `version=inactive` states
 * `adtcore:version="inactive"` on the root `program:abapProgram` element only
 * then; without one SAP checks the active version with the caller's inactive
 * includes. A function group is always checked in its active version, which
 * takes the caller's inactive function modules and includes.
 */
import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import type { IServerAdtClient } from '../adtClientContract';
import { child } from '../xml/tree';
import { readProgramMetadata } from './metadataReads';
import { attributeOf, parseStructure } from './reading';
import { withStep } from './step';
import { failed } from './stepResponse';

/** The version a check sent to SAP. */
export type CheckedVersion = 'active' | 'inactive';

/** The step a failed program metadata read arose at. */
export const PROGRAM_METADATA_STEP = 'read program metadata';

/**
 * The version the program's metadata document names: `inactive` only when
 * the root `program:abapProgram` element carries `adtcore:version="inactive"`
 * (exact, case-sensitive), else `active`.
 */
export function programVersionIn(document: string): CheckedVersion {
  const root = child(parseStructure(document), 'program:abapProgram');
  return attributeOf(root, 'adtcore:version') === 'inactive'
    ? 'inactive'
    : 'active';
}

/**
 * `then` with the version to check: `requested` itself unless it is
 * `inactive`, when the program's metadata is read once at `version=inactive`
 * and the checked version is what it names ({@link programVersionIn}). A
 * failed metadata read is SAP's error with {@link PROGRAM_METADATA_STEP}, and
 * `then` is not called.
 */
export async function withProgramVersionOn<T>(
  client: IServerAdtClient,
  programName: string,
  requested: CheckedVersion,
  then: (version: CheckedVersion) => Promise<IAdtResponse<T, IAdtError>>,
): Promise<IAdtResponse<T, IAdtError>> {
  if (requested !== 'inactive') return then('active');
  const read = await readProgramMetadata(client, { programName }, 'inactive');
  if (!read.ok) {
    return failed(
      withStep(read.getError(), PROGRAM_METADATA_STEP),
      'checkVersion',
    );
  }
  return then(programVersionIn(read.getResult().value.raw));
}
