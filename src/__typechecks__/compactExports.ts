/**
 * The per-tool compact schemas, definitions and words
 * `@mcp-abap-adt/lib/compact-shared` (and HandlerGet's answer schema,
 * `@mcp-abap-adt/lib/handlers`; compact-modify's `./routes`) no longer
 * exports (spec §8, T23): the tools they described are gone from compact,
 * their calls actions of the 14 groups. Each line is a `@ts-expect-error`:
 * the check stops the moment one is exported again. The entry builders
 * stay (`compactReadOnlyEntries`, `compactDataEntries`,
 * `compactModifyEntries`, `compactRunEntries`).
 */
import type * as compactShared from '@mcp-abap-adt/lib/compact-shared';
import type * as handlers from '@mcp-abap-adt/lib/handlers';

// @ts-expect-error HandlerVersionHistory's definition is no export: HandlerRead parts versions, version_source, version_diff
export type VersionHistory = typeof compactShared.versionHistoryDefinition;
// @ts-expect-error HandlerVersionHistory's action is no export: HandlerRead's history parts
export type VersionActionType = compactShared.VersionAction;
export type ReadArgumentsForAction =
  // @ts-expect-error HandlerVersionHistory's arguments are no export: HandlerRead's history parts
  typeof compactShared.readArgumentsForAction;
export type GetPartialDefinitionFor =
  // @ts-expect-error HandlerGetPartial's definition is no export: HandlerRead parts outline and elements
  typeof compactShared.handlerGetPartialDefinitionFor;
// @ts-expect-error HandlerDeletionCheck's schema is no export: HandlerWrite delete_check
export type DeletionCheck = typeof compactShared.compactDeletionCheckSchema;
// @ts-expect-error HandlerUnitTestRun's schema is no export: HandlerRun unit_run
export type UnitTestRun = typeof compactShared.compactUnitTestRunSchema;
// @ts-expect-error HandlerProfileSchedule's schema is no export: HandlerRun schedule
export type ProfileSchedule = typeof compactShared.compactProfileScheduleSchema;
export type DeletionCheckFor =
  // @ts-expect-error HandlerDeletionCheck's schema builder is no export: HandlerWrite delete_check
  typeof compactShared.compactDeletionCheckSchemaFor;
// @ts-expect-error HandlerDeletionCheck's description is no export: HandlerWrite delete_check
export type DeletionCheckParts = typeof compactShared.compactDeletionCheckParts;
export type DeletionCheckDescription =
  // @ts-expect-error HandlerDeletionCheck's description is no export: HandlerWrite delete_check
  typeof compactShared.compactDeletionCheckDescription;
// @ts-expect-error HandlerValidate's schema is no export: HandlerWrite validate
export type Validate = typeof compactShared.compactValidateSchema;
// @ts-expect-error HandlerValidate's schema builder is no export: HandlerWrite validate
export type ValidateFor = typeof compactShared.compactValidateSchemaFor;
// @ts-expect-error HandlerValidate's description is no export: HandlerWrite validate
export type ValidateParts = typeof compactShared.compactValidateParts;
export type ValidateDescription =
  // @ts-expect-error HandlerValidate's description is no export: HandlerWrite validate
  typeof compactShared.compactValidateDescription;
// @ts-expect-error HandlerGet's schema is no export: HandlerRead
export type Get = typeof compactShared.compactGetSchema;
// @ts-expect-error HandlerGet's schema builder is no export: HandlerRead
export type GetFor = typeof compactShared.compactGetSchemaFor;
export type GetWithNamesFor =
  // @ts-expect-error HandlerGet's schema builder is no export: HandlerRead
  typeof compactShared.compactGetSchemaWithNamesFor;
export type GetWithoutNamesFor =
  // @ts-expect-error HandlerGet's schema builder is no export: HandlerRead
  typeof compactShared.compactGetSchemaWithoutNamesFor;
// @ts-expect-error HandlerGet's description is no export: HandlerRead
export type GetParts = typeof compactShared.compactGetParts;
// @ts-expect-error HandlerGet's description is no export: HandlerRead
export type GetDescription = typeof compactShared.compactGetDescription;
// @ts-expect-error HandlerGet's answer schema is no export: HandlerRead's own
export type GetOutput = typeof handlers.compactGetOutputSchema;
// @ts-expect-error HandlerCreate's schema is no export: HandlerWrite create
export type Create = typeof compactShared.compactCreateSchema;
// @ts-expect-error HandlerCreate's schema builder is no export: HandlerWrite create
export type CreateFor = typeof compactShared.compactCreateSchemaFor;
// @ts-expect-error HandlerUpdate's schema is no export: HandlerWrite update
export type Update = typeof compactShared.compactUpdateSchema;
// @ts-expect-error HandlerUpdate's schema builder is no export: HandlerWrite update
export type UpdateFor = typeof compactShared.compactUpdateSchemaFor;
// @ts-expect-error HandlerDelete's schema is no export: HandlerWrite delete
export type Delete = typeof compactShared.compactDeleteSchema;
// @ts-expect-error HandlerDelete's schema builder is no export: HandlerWrite delete
export type DeleteFor = typeof compactShared.compactDeleteSchemaFor;
// @ts-expect-error compact-modify's write routes are no export: HandlerWrite create, update and delete
export type WriteRoutes = typeof import('@mcp-abap-adt/compact-modify/routes');
// @ts-expect-error HandlerLock's schema is no export: HandlerWrite lock and unlock
export type Lock = typeof compactShared.compactLockSchema;
// @ts-expect-error HandlerLock's schema builder is no export: HandlerWrite lock and unlock
export type LockFor = typeof compactShared.compactLockSchemaFor;
// @ts-expect-error HandlerLock's actions are no export: HandlerWrite lock and unlock
export type LockActions = typeof compactShared.LOCK_ACTIONS;
// @ts-expect-error HandlerLock's unlock words are no export: HandlerWrite unlock (WRITE_FILLED_NEEDS)
export type UnlockWords = typeof compactShared.UNLOCK_NEEDS_HANDLE_WORDS;
// @ts-expect-error HandlerActivate's schema is no export: HandlerWrite activate
export type Activate = typeof compactShared.compactActivateSchema;
// @ts-expect-error HandlerActivate's schema builder is no export: HandlerWrite activate
export type ActivateFor = typeof compactShared.compactActivateSchemaFor;
export type ActivateWithNamesFor =
  // @ts-expect-error HandlerActivate's schema builder is no export: HandlerWrite activate
  typeof compactShared.compactActivateSchemaWithNamesFor;
export type ActivateWithoutNamesFor =
  // @ts-expect-error HandlerActivate's schema builder is no export: HandlerWrite activate
  typeof compactShared.compactActivateSchemaWithoutNamesFor;
export type UpdatePartialDefinitionFor =
  // @ts-expect-error HandlerUpdatePartial's definition is no export: HandlerWrite update with part edits
  typeof compactShared.handlerUpdatePartialDefinitionFor;
