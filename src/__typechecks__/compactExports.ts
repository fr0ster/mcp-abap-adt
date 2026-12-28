/**
 * The per-tool compact schemas `@mcp-abap-adt/lib/compact-shared` no longer
 * exports (spec §8, T23): the tools they described are gone from compact,
 * their calls actions of the 14 groups. Each line is a `@ts-expect-error`:
 * the check stops the moment one is exported again. The entry builders
 * stay (`compactReadOnlyEntries`, `compactDataEntries`,
 * `compactModifyEntries`, `compactRunEntries`).
 */
import type * as compactShared from '@mcp-abap-adt/lib/compact-shared';

// @ts-expect-error HandlerDeletionCheck's schema is no export: HandlerWrite delete_check
export type DeletionCheck = typeof compactShared.compactDeletionCheckSchema;
// @ts-expect-error HandlerUnitTestRun's schema is no export: HandlerRun unit_run
export type UnitTestRun = typeof compactShared.compactUnitTestRunSchema;
// @ts-expect-error HandlerProfileSchedule's schema is no export: HandlerRun schedule
export type ProfileSchedule = typeof compactShared.compactProfileScheduleSchema;
