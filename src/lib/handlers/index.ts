/**
 * Handlers module exports
 *
 * This module provides:
 * - Interfaces for handler groups and registries
 * - Base classes for creating handler groups
 * - Composite registry that supports Dependency Injection of handler groups
 * - Concrete handler group implementations
 * - HandlerExporter for easy integration with external servers
 */

import '../instance.js';

export type { ToolProfile } from '../access/toolAccess.js';
// A named tool profile for HandlerExporter's `profile` option.
export type { ProfileGrants } from '../access/toolProfile.js';
export { toolProfileOf } from '../access/toolProfile.js';
export { answerFailure } from '../answer.js';
/** The variant declared for a connection: what a type argument is checked against. */
export { variantOf } from '../clients.js';
export type {
  ArgumentSelector,
  ListingBullets,
  ListingColumn,
  ListingHead,
  ListingHeadLines,
  ListingKind,
  ListingKinds,
  ListingList,
  ListingMarks,
  ListingMode,
  ListingOmission,
  ListingOmitted,
  ListingParts,
  ListingRepeat,
  ListingRows,
  ListingSections,
  ListingWholeMarks,
  ListingWithin,
  TerseListing,
  ToolListing,
} from '../detail/toolListing.js';
export {
  type ListedTool,
  listedTool,
  type SearchMeta,
  statedEnvironment,
} from '../listedTool.js';
export { scriptEligible } from '../scriptRuns/eligibility.js';
export {
  groupedModuleName,
  moduleGroupOf,
  splitModuleName,
} from '../strategies/functionModuleGroup.js';
export type {
  StepError,
  StepResponse,
  StepSuccess,
} from '../strategies/stepResponse.js';
export * from '../structuredAnswers/index.js';
export type { ToolContentItem, ToolResultLike } from '../toolResult.js';
export {
  nonBlankText,
  onEveryVariant,
  type RuleVariant,
  requiredText,
  ruledOnAllGiven,
  stated,
  withInCallSchema,
} from './argumentRules.js';
// Base classes
export { BaseHandlerGroup } from './base/BaseHandlerGroup.js';
// Handler groups
export * from './groups/index.js';
export type {
  ConnectionProvider,
  HandlerExporterOptions,
} from './HandlerExporter.js';
// Handler exporter for external server integration
export {
  createDefaultHandlerExporter,
  HandlerExporter,
} from './HandlerExporter.js';
// Interfaces
export * from './interfaces.js';
// Registry implementations
export {
  CompositeHandlersRegistry,
  modelRunServed,
  toolSetKindOf,
} from './registry/CompositeHandlersRegistry.js';
export {
  expositionGroups,
  noConnectionContext,
  registryForExposition,
} from './registry/expositionRegistry.js';
// The context one call of a registered tool runs in
export type { CallContext } from './utils/handlerCall.js';
