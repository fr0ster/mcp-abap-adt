/**
 * The target tool of each route of HandlerRead's object parts, as HandlerRead
 * checks a call (`getIssues`): the arguments the route hands its target are checked by
 * that target's own schema on the variant (`schemaOn`), and a refusal
 * names the target and says its words, at the argument. One table per
 * route table of `compactReadRoutes` / `compactPartRoutes`, member for
 * member — `compactGetRefusals.test.ts` keeps their keys equal.
 */

import {
  COMPACT_MAIN_PROGRAMS,
  type CompactObjectType,
  HANDLER_GET_DRAFT_TYPES,
  kindObjectProblem,
  kindObjectWords,
  type LongTextKind,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  schemaOn,
  type ToolArgs,
  type ToolDefinition,
} from '@mcp-abap-adt/lib/handlers';
import { READ_DEFINITIONS } from '@mcp-abap-adt/lib/handlers/read';
import { draftArgsOf, fieldsArgsOf } from './compactPartRoutes';
import {
  applicationLogArgsOf,
  implementationArgsOf,
  implementationMetadataDefinition,
  implementationSourceDefinition,
  longTextArgsOf,
  programVariantArgsOf,
  spotArgsOf,
  textElementsArgsOf,
  textObjectOf,
} from './compactReadRoutes';

type Variant = keyof typeof COMPACT_MAIN_PROGRAMS;

/**
 * Where a route's check puts its refusals: each at its argument, `led`
 * where its words begin with that argument (§12).
 */
export interface IssueSink {
  addIssue(issue: {
    readonly code: 'custom';
    readonly message: string;
    readonly path: PropertyKey[];
    readonly led: boolean;
  }): void;
}

/** A route's check of the arguments it is handed, on `variant`: issues into `ctx`. */
export type RouteRefusal = (
  args: ToolArgs,
  variant: Variant,
  ctx: IssueSink,
) => void;

const D = READ_DEFINITIONS;

/** The target `definition`'s schema on the arguments: each issue named by the target. */
function of(definition: ToolDefinition): RouteRefusal {
  return (args, variant, ctx) => {
    const parsed = schemaOn(definition, variant).safeParse(args);
    if (parsed.success) return;
    for (const issue of parsed.error.issues) {
      // Led by the target's name.
      ctx.addIssue({
        code: 'custom',
        message: `${definition.name}: ${issue.message}`,
        path: issue.path,
        led: false,
      });
    }
  };
}

/** Compact's names of the kind and the object, in the shared rule's words. */
const COMPACT_TEXT_NAMES = {
  kind: 'object_type',
  object: 'text_object',
} as const;

/**
 * A SAPscript text type's read: the shared rule of the type and its
 * `text_object` (`kindObjectProblem`, core's too) in compact's names, then
 * GetLongText's schema on the arguments it is handed.
 */
const longTextRead =
  (type: LongTextKind): RouteRefusal =>
  (args, variant, ctx) => {
    const found = kindObjectProblem(type, textObjectOf(args));
    if (found !== undefined) {
      // Every refusal of kindObjectWords begins with the object's name.
      ctx.addIssue({
        code: 'custom',
        message: kindObjectWords(found, COMPACT_TEXT_NAMES),
        path: [COMPACT_TEXT_NAMES.object],
        led: true,
      });
      return;
    }
    of(D.GetLongText)(longTextArgsOf(type, args), variant, ctx);
  };

/** An include's read of `part`: GetInclude's, with the part fixed. */
const includePart =
  (part: 'source' | 'metadata'): RouteRefusal =>
  (args, variant, ctx) =>
    of(D.GetInclude)({ ...args, part }, variant, ctx);

/** A type group's read of `part`: GetTypeGroup's arguments, with the part fixed. */
const typeGroupPart =
  (part: 'source' | 'metadata'): RouteRefusal =>
  (args, variant, ctx) =>
    of(D.GetTypeGroup)({ ...args, part }, variant, ctx);

/** An Adobe form's read of `part`: GetAdobeForm's arguments, with the part fixed. */
const adobeFormPart =
  (part: 'source' | 'metadata' | 'layout' | 'schema'): RouteRefusal =>
  (args, variant, ctx) =>
    of(D.GetAdobeForm)({ ...args, part }, variant, ctx);

/** The source read of each object type (`compactReadRouterMap`'s `get`). */
export const SOURCE_REFUSALS: Partial<Record<CompactObjectType, RouteRefusal>> =
  {
    PACKAGE: of(D.GetPackage),
    DOMAIN: of(D.GetDomain),
    DATA_ELEMENT: of(D.GetDataElement),
    TRANSPORT: of(D.ReadTransportObjects),
    TABLE: of(D.GetTable),
    STRUCTURE: of(D.GetStructure),
    TABLE_TYPE: of(D.GetTableType),
    DDL: of(D.GetDdl),
    SERVICE_DEFINITION: of(D.GetServiceDefinition),
    SERVICE_BINDING: of(D.GetServiceBinding),
    CLASS: of(D.GetClass),
    UNIT_TEST: of(D.GetUnitTestResult),
    CDS_UNIT_TEST: of({
      ...D.GetCdsUnitTestResult,
      inputSchema: D.GetUnitTestResult.inputSchema,
    }),
    LOCAL_TEST_CLASS: of(D.GetLocalTestClass),
    LOCAL_TYPES: of(D.GetLocalTypes),
    LOCAL_DEFINITIONS: of(D.GetLocalDefinitions),
    LOCAL_MACROS: of(D.GetLocalMacros),
    PROGRAM: of(D.GetProgram),
    INCLUDE: includePart('source'),
    TYPE_GROUP: typeGroupPart('source'),
    ADOBE_FORM: adobeFormPart('source'),
    INTERFACE: of(D.GetInterface),
    FUNCTION_GROUP: of(D.GetFunctionGroup),
    ENHANCEMENT_IMPLEMENTATION: (args, variant, ctx) =>
      of(implementationSourceDefinition)(
        implementationArgsOf(args),
        variant,
        ctx,
      ),
    ENHANCEMENT_SPOT: (args, variant, ctx) =>
      of(D.GetEnhancementSpot)(spotArgsOf(args), variant, ctx),
    FORM: longTextRead('FORM'),
    STYLE: longTextRead('STYLE'),
    STANDARD_TEXT: longTextRead('STANDARD_TEXT'),
    LONG_TEXT: longTextRead('LONG_TEXT'),
    APPLICATION_LOG: (args, variant, ctx) =>
      of(D.GetApplicationLog)(applicationLogArgsOf(args), variant, ctx),
    PROGRAM_VARIANT: (args, variant, ctx) =>
      of(D.GetProgramVariant)(programVariantArgsOf(args), variant, ctx),
    FUNCTION_MODULE: of(D.GetFunctionModule),
    BEHAVIOR_DEFINITION: of(D.GetBehaviorDefinition),
    BEHAVIOR_IMPLEMENTATION: of(D.GetBehaviorImplementation),
    METADATA_EXTENSION: of(D.GetMetadataExtension),
    MESSAGE_CLASS: of(D.GetMessageClass),
    MESSAGE_CLASS_MESSAGE: of(D.GetMessageClassMessage),
    CHECK_VARIANT: of(D.GetCheckVariant),
    TABLE_SETTINGS: of(D.GetTableSettings),
    PROGRAM_TEXT_ELEMENTS: (args, variant, ctx) =>
      of(D.GetTextElements)(
        textElementsArgsOf('program', args.program_name, args),
        variant,
        ctx,
      ),
    FUNCTION_GROUP_TEXT_ELEMENTS: (args, variant, ctx) =>
      of(D.GetTextElements)(
        textElementsArgsOf('function_group', args.function_group_name, args),
        variant,
        ctx,
      ),
    CLASS_TEXT_ELEMENTS: (args, variant, ctx) =>
      of(D.GetTextElements)(
        textElementsArgsOf('class', args.class_name, args),
        variant,
        ctx,
      ),
  };

export const ACTION_LOG_REFUSALS: Partial<
  Record<CompactObjectType, RouteRefusal>
> = {
  TRANSPORT: of(D.ReadTransportActionLog),
};

/** `part: 'metadata'` (`compactMetadataRoutes`). */
export const METADATA_REFUSALS: Partial<
  Record<CompactObjectType, RouteRefusal>
> = {
  PACKAGE: of(D.GetPackage),
  DOMAIN: of(D.GetDomain),
  DATA_ELEMENT: of(D.GetDataElement),
  TABLE: of(D.GetTable),
  STRUCTURE: of(D.GetStructure),
  TABLE_TYPE: of(D.GetTableType),
  DDL: of(D.GetDdl),
  SERVICE_DEFINITION: of(D.GetServiceDefinition),
  SERVICE_BINDING: of(D.GetServiceBinding),
  CLASS: of(D.GetClass),
  PROGRAM: of(D.GetProgram),
  INCLUDE: includePart('metadata'),
  TYPE_GROUP: typeGroupPart('metadata'),
  ADOBE_FORM: adobeFormPart('metadata'),
  INTERFACE: of(D.GetInterface),
  FUNCTION_GROUP: of(D.GetFunctionGroup),
  ENHANCEMENT_IMPLEMENTATION: (args, variant, ctx) =>
    of(implementationMetadataDefinition)(
      implementationArgsOf(args),
      variant,
      ctx,
    ),
  ENHANCEMENT_SPOT: (args, variant, ctx) =>
    of(D.GetEnhancementSpot)(spotArgsOf(args), variant, ctx),
  FUNCTION_MODULE: of(D.GetFunctionModule),
  BEHAVIOR_DEFINITION: of(D.GetBehaviorDefinition),
  BEHAVIOR_IMPLEMENTATION: of(D.GetBehaviorImplementation),
  METADATA_EXTENSION: of(D.GetMetadataExtension),
  MESSAGE_CLASS: of(D.GetMessageClass),
  MESSAGE_CLASS_MESSAGE: of(D.GetMessageClassMessage),
  CHECK_VARIANT: of(D.GetCheckVariant),
  TRANSPORT: of(D.GetTransport),
};

/** `part: 'urls'` (`compactUrlRoutes`). */
export const URL_REFUSALS: Partial<Record<CompactObjectType, RouteRefusal>> = {
  SERVICE_BINDING: of(D.GetServiceBindingPreviewUrl),
};

/** `part: 'fields'` (`compactFieldsRoutes`): GetDdicFields', on the arguments the fields read hands it. */
export const FIELDS_REFUSALS: Partial<Record<CompactObjectType, RouteRefusal>> =
  {
    TABLE: (args, variant, ctx) =>
      of(D.GetDdicFields)(fieldsArgsOf('TABLE', args), variant, ctx),
    STRUCTURE: (args, variant, ctx) =>
      of(D.GetDdicFields)(fieldsArgsOf('STRUCTURE', args), variant, ctx),
  };

/** `part: 'layout'` (`compactLayoutRoutes`): GetAdobeForm's. */
export const LAYOUT_REFUSALS: Partial<Record<CompactObjectType, RouteRefusal>> =
  { ADOBE_FORM: adobeFormPart('layout') };

/** `part: 'schema'` (`compactSchemaRoutes`): GetAdobeForm's. */
export const SCHEMA_REFUSALS: Partial<Record<CompactObjectType, RouteRefusal>> =
  { ADOBE_FORM: adobeFormPart('schema') };

/** `part: 'main_programs'` on `variant` (`compactMainProgramsRoutes`). */
export function mainProgramsRefusals(
  variant: Variant,
): Partial<Record<CompactObjectType, RouteRefusal>> {
  const refusals: Partial<Record<CompactObjectType, RouteRefusal>> = {};
  for (const member of COMPACT_MAIN_PROGRAMS[variant]) {
    refusals[member] = of(D.GetMainPrograms);
  }
  return refusals;
}

/** `part: 'draft'` on `variant` (`compactDraftRoutes`): GetObjectDraft's, on the arguments the draft read hands it. */
export function draftRefusals(
  variant: Variant,
): Partial<Record<CompactObjectType, RouteRefusal>> {
  const refusals: Partial<Record<CompactObjectType, RouteRefusal>> = {};
  for (const member of HANDLER_GET_DRAFT_TYPES[variant]) {
    refusals[member] = (args, variant, ctx) =>
      of(D.GetObjectDraft)(draftArgsOf(args), variant, ctx);
  }
  return refusals;
}
