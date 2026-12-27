import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import {
  ADOBE_FORM_LANGUAGE_VERSIONS,
  ADOBE_FORM_LOCKED_PARTS,
} from '../../handlers/adobe_form/adobeFormFields';
import { runAtcSchema } from '../../handlers/atc/high/handleRunATC';
import { settingsFields as settingsFieldsIn } from '../../handlers/table/tableSettingsFields';
import {
  headingsField,
  selectionsField,
  symbolsField,
  PARTS as TEXT_ELEMENTS_PARTS,
} from '../../handlers/text_elements/textElementsShared';
import { runTargetField } from '../../handlers/unit_test/shared/runTarget';
import {
  ACTIVATION_CODES,
  COMPACT_ACTIVATE,
  COMPACT_CHECK,
  COMPACT_CREATE,
  COMPACT_DELETE,
  COMPACT_DELETION_CHECK,
  COMPACT_LOCK,
  COMPACT_PROFILE,
  COMPACT_READ,
  COMPACT_UPDATE,
  COMPACT_VALIDATE,
  type ProjectionVariant,
} from '../adtProjections';
import { parentedCodesOf } from '../adtTypeCode';
import {
  atcRunInCall,
  type DescriptionParts,
  longRunning,
  pairsPurpose,
  purpose,
  searchSourceCost,
  toolDescription,
} from '../description/index';
import { DETAIL_LEVELS } from '../detail/levels';
import { HANDLER_GET_DRAFT_TYPES } from '../draft/draftTypes';
import { dumpFiltersRefusal, serviceFilterRefusal } from '../dumpFilters';
import {
  requiredText,
  stated,
  withInCallSchema,
} from '../handlers/argumentRules';
import {
  createArguments,
  declaredArguments,
  listedClosed,
} from '../handlers/createArguments';
import type { ToolArgs, ToolDefinition } from '../handlers/interfaces';
import { listedValues } from '../handlers/listedValues';
import { READ_DEFINITIONS } from '../handlers/readDefinitions';
import { LONG_TEXT_KIND_NAMES } from '../longTexts/kinds';
import { ANSWER_LEVELS } from '../search-source/answerLevel';
import { searchSourceObject } from '../search-source/objectsField';
import { SCAN_OBJECT_TYPES } from '../search-source/packageEnumerator';

import { FEED_PAGE_MAX } from '../strategies/feedPages';
import {
  compactSystemOutputSchema,
  outputSchemaField,
} from '../structuredAnswers/compact';
import { byVariant } from '../variantDefinition';
import { FACTS } from './actionFacts';
import {
  type CompactObjectType,
  isMessageClassType,
} from './compactObjectTypes';
import { contractSchema, groupContract } from './contract';
import { FIELD_TEXTS, objectTypeText } from './fieldTexts';
import { type Left, leftOf, when } from './memberTexts';
import { ownArgumentsRule } from './messageArguments';
import {
  COMPACT_DETAIL_SHAPE,
  END_LINE_FIELD,
  LONG_BACKGROUND_FIELD,
  RUN_BACKGROUND_FIELD,
  START_LINE_FIELD,
  VERSION_FIELD,
} from './ownFields';
import {
  COMPACT_ACTION_LOG_MEMBERS,
  COMPACT_CONTENTS_MEMBERS,
  COMPACT_FIELDS_MEMBERS,
  COMPACT_FORM_FILE_MEMBERS,
  COMPACT_METADATA_MEMBERS,
  COMPACT_SIZE_MEMBERS,
  COMPACT_URL_MEMBERS,
  classIncludesOf,
  isEnhancementHost,
} from './readParts';
import {
  backgroundText,
  sharedBackground,
  sharedCount,
  sharedEnum,
  sharedString,
} from './sharedFields';
import { isSourceless, isSourcelessName, SOURCELESS } from './sourceless';

/**
 * A compact tool's `object_type`: the members it routes on its variant (a
 * projection of `adtProjections.ts`).
 */
const objectTypeOf = <const M extends readonly string[]>(
  members: M,
  description: string,
) => listedValues(members).optional().describe(description);

/**
 * A code argument narrowed by the deny list: an enum of the codes left,
 * taken as written (upper case) only.
 */
const codeEnum = (codes: readonly string[]) => listedValues(codes).optional();

/**
 * `properties` with the descriptions of `texts` in place of their own: the
 * texts that name members, rendered from those the deny list left.
 */
function redescribed<P extends Record<string, z.ZodType>>(
  properties: P,
  texts: { readonly [K in keyof P]?: string },
): P {
  const out = { ...properties };
  for (const key in texts) {
    const text = texts[key];
    if (text !== undefined) out[key] = out[key].describe(text);
  }
  return out;
}

/**
 * `field` required: its type without the optional wrapper, described as the
 * optional one is — how a field a schema requires was always listed.
 */
function requiredField<T extends z.ZodType>(field: z.ZodOptional<T>): T {
  const words = field.description;
  return words === undefined ? field.unwrap() : field.unwrap().describe(words);
}

/**
 * What one compact tool's calls take: the properties every call reads
 * (`every`), and the ones each member's request reads beside them
 * (`members`; a member reading only `every` has no entry).
 */
interface CompactTakes<P extends string, M extends string> {
  readonly every: readonly P[];
  readonly members: { readonly [K in M]?: readonly P[] };
}

/** The properties `T` names, in `every` or in any member's list. */
type TakenIn<T> = T extends {
  readonly every: readonly (infer E)[];
  readonly members: infer Ms;
}
  ?
      | E
      | {
          [K in keyof Ms]-?: Ms[K] extends readonly (infer X)[] | undefined
            ? X
            : never;
        }[keyof Ms]
  : never;

/** Compiles only when `T` names every property of `P`. */
type EveryPropertyTaken<P, T> = [Exclude<P, TakenIn<T>>] extends [never]
  ? Record<never, never>
  : { readonly untaken: Exclude<P, TakenIn<T>> };

/**
 * A tool's takes over its properties `P` and members `M`:
 * `takesOf<Property, Member>()({ every, members })`. A property no list
 * names does not compile, nor a member outside `M`.
 */
function takesOf<P extends string, M extends string>() {
  return <const T extends CompactTakes<P, M>>(
    takes: T & EveryPropertyTaken<P, T>,
  ): T => takes;
}

/**
 * The properties of `properties` some call on `members` takes — in `every`,
 * or in the list of one of `members` — in their declared order, the others
 * left out. Its type names every property: each a tool may leave out is
 * optional, so a schema spreading it types a left-out one as an optional
 * argument no call gives.
 */
function offered<P extends object, M extends string>(
  properties: P,
  takes: CompactTakes<Extract<keyof P, string>, M>,
  members: readonly M[],
): P {
  const taken = new Set<keyof P>([
    ...takes.every,
    ...members.flatMap((member) => takes.members[member] ?? []),
  ]);
  const kept = { ...properties };
  for (const key in kept) {
    if (!taken.has(key)) delete kept[key];
  }
  return kept;
}

/** The arguments of a message class and of its messages, one declaration per name. */
const MESSAGE_CLASS_NAME = z
  .string()
  .optional()
  .describe(FIELD_TEXTS.common.MESSAGE_CLASS_NAME);
const MESSAGE_NUMBER = z
  .string()
  .optional()
  .describe(FIELD_TEXTS.common.MESSAGE_NUMBER);
const MESSAGE_WRITE_FIELDS = {
  msgno: MESSAGE_NUMBER,
  msgtext: z.string().optional().describe(FIELD_TEXTS.common.msgtext),
  self_explanatory: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.common.self_explanatory),
};

/**
 * `HandlerCreate`: one request, the type's create alone (spec §4.6) — a
 * message's is its core tool's write under the locks the call takes. Only
 * what some type's create sends is named; anything else a caller gives is
 * refused by `handleCreateOnly`, naming it.
 */

const CREATE_PROPERTIES = {
  message_class_name: MESSAGE_CLASS_NAME,
  ...MESSAGE_WRITE_FIELDS,
  class_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.class_name),
  behavior_definition: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.behavior_definition),
  program_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.program_name),
  domain_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.domain_name),
  function_module_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.function_module_name),
  function_group_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.function_group_name),
  package_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.package_name),
  ddl_name: z.string().optional().describe(FIELD_TEXTS.HandlerCreate.ddl_name),
  description: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.description),
  transport_request: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.transport_request),
  master_language: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.master_language),
  super_package: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.super_package),
  package_type: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.package_type),
  software_component: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.software_component),
  transport_layer: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.transport_layer),
  record_changes: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.record_changes),
  application_component: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.application_component),
  superclass: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.superclass),
  final: z.boolean().optional().describe(FIELD_TEXTS.HandlerCreate.final),
  create_protected: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.create_protected),
  application: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.application),
  table_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.table_name),
  structure_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.structure_name),
  data_element_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.data_element_name),
  interface_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.interface_name),
  include_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.include_name),
  type_group_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.type_group_name),
  adobe_form_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.adobe_form_name),
  abap_language_version: z
    .enum(ADOBE_FORM_LANGUAGE_VERSIONS)
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.abap_language_version),
  table_type_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.table_type_name),
  service_definition_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.service_definition_name),
  service_binding_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.service_binding_name),
  service_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.service_name),
  service_version: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.service_version),
  binding_variant: z
    .enum([
      'ODATA_V2_UI',
      'ODATA_V2_WEB_API',
      'ODATA_V4_UI',
      'ODATA_V4_WEB_API',
    ])
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.binding_variant),
  name: z.string().optional().describe(FIELD_TEXTS.HandlerCreate.generic_name),
  implementation_type: z
    .enum(['Managed', 'Unmanaged', 'Abstract', 'Projection'])
    .optional()
    .describe(FIELD_TEXTS.HandlerCreate.implementation_type),
  ...COMPACT_DETAIL_SHAPE,
};

/** A member of `HandlerCreate`'s `object_type`. */
type CreateMember = (typeof COMPACT_CREATE.onprem)[number];

/**
 * What `HandlerCreate` takes: `transport_request`, `package_name` and
 * `description` for every type (the controller's ruling), and per type the
 * arguments its create request carries — measured: each string argument's
 * value found in the request sent, each boolean or enum read off the
 * adt-clients create that builds it. `handleCreateOnly` refuses any other.
 */
export const COMPACT_CREATE_TAKES = takesOf<
  'object_type' | keyof typeof CREATE_PROPERTIES,
  CreateMember
>()({
  every: [
    'object_type',
    'transport_request',
    'package_name',
    'description',
    'detail',
  ],
  members: {
    PACKAGE: [
      'package_name',
      'super_package',
      'package_type',
      'software_component',
      'transport_layer',
      'record_changes',
      'application_component',
      'master_language',
    ],
    DOMAIN: ['domain_name', 'master_language'],
    DATA_ELEMENT: ['data_element_name', 'master_language'],
    TABLE: ['table_name', 'master_language'],
    STRUCTURE: ['structure_name', 'master_language'],
    TABLE_TYPE: ['table_type_name', 'master_language'],
    DDL: ['ddl_name', 'master_language'],
    SERVICE_DEFINITION: ['service_definition_name', 'master_language'],
    SERVICE_BINDING: [
      'service_binding_name',
      'service_definition_name',
      'service_name',
      'service_version',
      'binding_variant',
      'master_language',
    ],
    CLASS: [
      'class_name',
      'superclass',
      'final',
      'create_protected',
      'master_language',
    ],
    PROGRAM: ['program_name', 'application', 'master_language'],
    INCLUDE: ['include_name', 'master_language'],
    TYPE_GROUP: ['type_group_name', 'master_language'],
    // The create request alone: the data provider and the layout are
    // HandlerUpdate's writes under the caller's lock.
    ADOBE_FORM: ['adobe_form_name', 'master_language', 'abap_language_version'],
    INTERFACE: ['interface_name', 'master_language'],
    FUNCTION_GROUP: ['function_group_name', 'master_language'],
    FUNCTION_MODULE: ['function_module_name', 'function_group_name'],
    BEHAVIOR_DEFINITION: ['name', 'implementation_type', 'master_language'],
    BEHAVIOR_IMPLEMENTATION: ['class_name', 'behavior_definition'],
    METADATA_EXTENSION: ['name', 'master_language'],
    MESSAGE_CLASS: ['message_class_name', 'master_language'],
    MESSAGE_CLASS_MESSAGE: [
      'message_class_name',
      'msgno',
      'msgtext',
      'self_explanatory',
    ],
  },
});

/** HandlerCreate's texts that name more than one member. */
function createTexts(left: Left) {
  const T = FIELD_TEXTS.HandlerCreate;
  return {
    class_name: `${T.class_name}${when(left.has('BEHAVIOR_IMPLEMENTATION'), ` ${T.class_name_behavior}`)}`,
    function_group_name: `${T.function_group_name}${when(left.has('FUNCTION_MODULE'), ` ${T.function_group_of_module}`)}`,
    service_definition_name: `${T.service_definition_name}${when(left.has('SERVICE_BINDING'), ` ${T.service_definition_of_binding}`)}`,
  };
}

export function compactCreateSchemaFor<const M extends readonly CreateMember[]>(
  members: M,
  full: readonly CreateMember[] = members,
) {
  const properties = {
    object_type: objectTypeOf(
      members,
      objectTypeText('HandlerCreate', members),
    ),
    ...redescribed(CREATE_PROPERTIES, createTexts(leftOf(full, members))),
  } as const;
  return createArguments('HandlerCreate', {
    ...offered(properties, COMPACT_CREATE_TAKES, members),
    object_type: requiredField(properties.object_type),
  });
}

export const compactCreateSchema = compactCreateSchemaFor(
  COMPACT_CREATE.onprem,
);

/**
 * Which aspect of an object a read answers.
 *
 * The compact surface is one tool per OPERATION, so "source or metadata or the URLs"
 * is an argument of the read, not three tools. A part the object does not have is
 * refused by name — silently answering the source instead would be a success that
 * means something other than what was asked.
 */
const READ_PARTS = [
  'source',
  'metadata',
  'urls',
  'contents',
  'fields',
  'layout',
  'schema',
  'object_structure',
  'node_structure',
  'virtual_folders',
  'activation_status',
  'activation_results',
  'size',
] as const;

/** The parts that read an object by its ADT type code and name. */
const CODED_PART_WORDS = FIELD_TEXTS.HandlerGet.coded_part_words;

/** The part that reads the repository by a search of its own. */
const FOLDER_PART_WORDS = FIELD_TEXTS.HandlerGet.folder_part_words;

/** What a narrowed HandlerGet can still read a part of. */
interface PartsLeft {
  /** The objects named by `object_type`. */
  readonly members: readonly ReadMember[];
  /** An object named by its ADT code. */
  readonly codes: boolean;
}

/** Whether a type of `members` is among the ones a part reads. */
function anyOf(
  members: readonly ReadMember[],
  read: readonly CompactObjectType[],
): boolean {
  return members.some((member) => read.includes(member));
}

/** The parts of an object named by its type, with what each reads, where one of `members` has it. */
const NAMED_PARTS = [
  'source',
  'metadata',
  'urls',
  'contents',
  'fields',
  'layout',
  'schema',
] as const;

/** Whether one of `members` answers `part`, a part of an object named by its type. */
function hasNamedPart(
  members: readonly ReadMember[],
  part: (typeof NAMED_PARTS)[number] | 'size',
): boolean {
  switch (part) {
    case 'source':
      return members.some((member) => !isSourceless(member));
    case 'metadata':
      return anyOf(members, COMPACT_METADATA_MEMBERS);
    case 'urls':
      return anyOf(members, COMPACT_URL_MEMBERS);
    case 'contents':
      return anyOf(members, COMPACT_CONTENTS_MEMBERS);
    case 'fields':
      return anyOf(members, COMPACT_FIELDS_MEMBERS);
    case 'layout':
    case 'schema':
      return anyOf(members, COMPACT_FORM_FILE_MEMBERS);
    case 'size':
      return anyOf(members, COMPACT_SIZE_MEMBERS);
  }
}

/** The parts `part` lists, in words, where what `left` says can be read. */
function readPartWords({ members, codes }: PartsLeft): string {
  const T = FIELD_TEXTS.HandlerGet;
  const named = NAMED_PARTS.filter((part) => hasNamedPart(members, part)).map(
    (part) => T.named_parts[part],
  );
  return [
    ...(named.length > 0
      ? [`${T.part_lead} ${named.join(', ')}${T.part_each}`]
      : []),
    codes
      ? `${T.part_coded} ${CODED_PART_WORDS} and ${FOLDER_PART_WORDS}`
      : `${T.part_folder} ${FOLDER_PART_WORDS}`,
    T.part_activation,
    ...(hasNamedPart(members, 'size') ? [T.part_size] : []),
  ].join(' ');
}

/** What an absent part reads: the metadata of a type with no source, where one is offered. */
function absentPartWords(types: readonly string[]): string {
  return types.some(isSourcelessName)
    ? FIELD_TEXTS.HandlerGet.part_absent_sourceless
    : FIELD_TEXTS.HandlerGet.part_absent_source;
}

// No schema default: the part a call names none of is the type's
// (`defaultReadPart`), decided where the type is known.
const readPartSchema = z
  .enum(READ_PARTS)
  .optional()
  .describe(
    `${readPartWords({ members: COMPACT_READ.onprem, codes: true })} ${absentPartWords([...SOURCELESS])}`,
  );

/** The read types a background read applies to, as its description lists them. */
const BACKGROUND_READS = [
  'PACKAGE',
  'DOMAIN',
  'DATA_ELEMENT',
  'TABLE',
  'STRUCTURE',
  'TABLE_TYPE',
  'DDL',
  'SERVICE_DEFINITION',
  'SERVICE_BINDING',
  'CLASS',
  'LOCAL_TEST_CLASS',
  'LOCAL_TYPES',
  'LOCAL_DEFINITIONS',
  'LOCAL_MACROS',
  'PROGRAM',
  'INCLUDE',
  'TYPE_GROUP',
  'ADOBE_FORM',
  'INTERFACE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'METADATA_EXTENSION',
  'TRANSPORT',
  'TABLE_SETTINGS',
  'PROGRAM_TEXT_ELEMENTS',
  'FUNCTION_GROUP_TEXT_ELEMENTS',
  'CLASS_TEXT_ELEMENTS',
  'ENHANCEMENT_IMPLEMENTATION',
  'ENHANCEMENT_SPOT',
  'MESSAGE_CLASS',
  'MESSAGE_CLASS_MESSAGE',
  // The SAPscript text kinds, from the one mapping.
  ...LONG_TEXT_KIND_NAMES,
  'APPLICATION_LOG',
  'PROGRAM_VARIANT',
] as const;

/**
 * The most `object_type` values a text lists by name; past it, the text names
 * the class of reads, and the handler's refusal names a type it does not take.
 */
const SHORT_TYPE_LIST = 5;

/**
 * HandlerGet's `background`, naming the read types left: by name when they
 * are few, else as the object reads; a call outside them (a unit-test or an
 * activation run) is refused in words that name it
 * (`BACKGROUND_NOT_FOR_RUN_WORDS`).
 */
function getBackground(left: Left, members: readonly string[]) {
  const types = left.of(BACKGROUND_READS);
  const parts = [
    ...(types.some(isEnhancementHost) ? ['enhancements'] : []),
    'object_structure',
    'node_structure',
    'virtual_folders',
  ];
  const offered = new Set<string>(members);
  const served = types.filter((type) => offered.has(type));
  const named =
    served.length === 0
      ? ''
      : served.length <= SHORT_TYPE_LIST
        ? `object_type ${served.join(', ')}, and `
        : 'an object read by object_type, and ';
  return LONG_BACKGROUND_FIELD.describe(
    `${FIELD_TEXTS.common.long_background} Applies to the repository reads: ${named}the parts ${parts.join(', ')}.`,
  );
}

const GET_PROPERTIES = {
  message_class_name: MESSAGE_CLASS_NAME,
  msgno: MESSAGE_NUMBER,
  part: readPartSchema,
  parts: z
    .array(z.enum(TEXT_ELEMENTS_PARTS))
    .min(1)
    // Described where its members are known (`getTexts`).
    .optional(),
  // The level of a read a changed full tool answers (compact parity): a
  // package's contents, an include's main programs, a transport's entries
  // and its own document, an object's structure. Leave omissions visible
  // for enhancement reads, where detailed supplies the default.
  detail: z.enum(DETAIL_LEVELS).optional().describe(FIELD_TEXTS.common.detail),
  package_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.package_name),
  package_names: z
    .array(z.string())
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.package_names),
  max_results: z
    .number()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.max_results),
  include_descriptions: z
    .boolean()
    .default(false)
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.include_descriptions),
  class_name: z.string().optional().describe(FIELD_TEXTS.HandlerGet.class_name),
  interface_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.interface_name),
  program_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.program_name),
  program: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.program),
  include_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.include_name),
  enhancement_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.enhancement_name),
  enhancement_spot: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.enhancement_spot),
  // SAPscript texts (FORM, STYLE, STANDARD_TEXT, LONG_TEXT): GetLongText's
  // selection, the same read.
  text_object: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.text_object),
  text_name: z.string().optional().describe(FIELD_TEXTS.HandlerGet.text_name),
  text_id: z.string().optional().describe(FIELD_TEXTS.HandlerGet.text_id),
  text_language: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.text_language),
  // Application logs (APPLICATION_LOG): GetApplicationLog's selection, the same read.
  log_number: z.string().optional().describe(FIELD_TEXTS.HandlerGet.log_number),
  log_object: z.string().optional().describe(FIELD_TEXTS.HandlerGet.log_object),
  log_subobject: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.log_subobject),
  log_external_id: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.log_external_id),
  log_program: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.log_program),
  log_transaction: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.log_transaction),
  log_user: z.string().optional().describe(FIELD_TEXTS.HandlerGet.log_user),
  log_date_from: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.log_date_from),
  log_date_to: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.log_date_to),
  log_language: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.log_language),
  log_messages: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.log_messages),
  // Program variants (PROGRAM_VARIANT): GetProgramVariant's selection, the same read; the program is program_name.
  variant_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.variant_name),
  variant_language: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.variant_language),
  variant_values: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.variant_values),
  type_group_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.type_group_name),
  adobe_form_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.adobe_form_name),
  domain_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.domain_name),
  data_element_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.data_element_name),
  table_name: z.string().optional().describe(FIELD_TEXTS.HandlerGet.table_name),
  structure_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.structure_name),
  table_type_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.table_type_name),
  ddl_name: z.string().optional().describe(FIELD_TEXTS.HandlerGet.ddl_name),
  function_module_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.function_module_name),
  function_group_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.function_group_name),
  behavior_definition_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.behavior_definition_name),
  behavior_implementation_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.behavior_implementation_name),
  metadata_extension_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.metadata_extension_name),
  service_definition_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.service_definition_name),
  service_binding_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.service_binding_name),
  transport_number: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.transport_number),
  // Described where its members are known (`getTexts`).
  run_id: z.string().optional(),
  with_long_polling: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.with_long_polling),
  response_format: z
    .enum(['xml', 'json', 'plain'])
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.response_format),
  version: VERSION_FIELD,
  object_adt_type: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.object_adt_type),
  object_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.object_name),
  node_id: z.string().optional().describe(FIELD_TEXTS.HandlerGet.node_id),
  start_line: START_LINE_FIELD,
  end_line: END_LINE_FIELD,
  with_short_descriptions: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.with_short_descriptions),
  object_search_pattern: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.object_search_pattern),
  preselection: z
    .array(
      z.object({
        facet: z.string().describe(FIELD_TEXTS.HandlerGet.facet),
        values: z.array(z.string()).describe(FIELD_TEXTS.HandlerGet.values),
      }),
    )
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.preselection),
  facet_order: z
    .array(z.string())
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.facet_order),
  with_versions: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.with_versions),
  ignore_short_descriptions: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerGet.ignore_short_descriptions),
};

/** A member of `HandlerGet`'s `object_type`. */
type ReadMember = (typeof COMPACT_READ.onprem)[number];

/**
 * The read members whose `part: 'main_programs'` is served, per system type:
 * an include's main programs, on both (both tables list `mainPrograms` on
 * `PROG/I`, interfaces-adt 34.2.0).
 */
export const COMPACT_MAIN_PROGRAMS = {
  onprem: ['INCLUDE'],
  cloud: ['INCLUDE'],
} as const satisfies Record<ProjectionVariant, readonly ReadMember[]>;

/**
 * `HandlerGet`'s `part`, with `main_programs` where a member serves it and
 * `draft` for the members the draft part reads.
 */
function readPartFor(
  members: readonly ReadMember[],
  mainPrograms: readonly ReadMember[],
  draftTypes: readonly ReadMember[],
  enhancementHosts: readonly ReadMember[],
  actionLog: readonly ReadMember[],
  codes: boolean,
  allowUnnamed: boolean,
) {
  const extra = [
    ...(enhancementHosts.length > 0 ? (['enhancements'] as const) : []),
    ...(actionLog.length > 0 ? (['action_log'] as const) : []),
    ...(mainPrograms.length > 0 ? (['main_programs'] as const) : []),
    ...(draftTypes.length > 0 ? (['draft'] as const) : []),
  ];
  const choices = [...READ_PARTS, ...extra];
  const serves = (part: (typeof choices)[number]): boolean => {
    switch (part) {
      case 'object_structure':
      case 'node_structure':
        return codes;
      case 'virtual_folders':
      case 'activation_status':
      case 'activation_results':
        return allowUnnamed;
      case 'source':
      case 'metadata':
      case 'urls':
      case 'contents':
      case 'fields':
      case 'layout':
      case 'schema':
      case 'size':
        return hasNamedPart(members, part);
      // Each is among the choices where a type that has it is left.
      case 'enhancements':
      case 'action_log':
      case 'main_programs':
      case 'draft':
        return true;
    }
  };
  const served = choices.filter(serves);
  if (!allowUnnamed) {
    return z
      .enum(served)
      .optional()
      .describe(FIELD_TEXTS.HandlerGet.part_allowed);
  }
  const T = FIELD_TEXTS.HandlerGet;
  const words = [
    ...(actionLog.length > 0 ? [T.part_action_log] : []),
    ...(enhancementHosts.length > 0
      ? [
          `${T.part_enhancements}${when(enhancementHosts.includes('CLASS'), T.part_enhancements_class)}`,
        ]
      : []),
    ...(mainPrograms.length > 0 ? [T.part_main_programs] : []),
    ...(draftTypes.length > 0 ? [T.part_draft] : []),
  ];
  return z
    .enum(served)
    .optional()
    .describe(
      [
        readPartWords({ members, codes }),
        ...(members.length > 0 ? [absentPartWords(members)] : []),
        ...words,
      ].join(' '),
    );
}

/** Arguments for an enhancement host read, whichever host it reads. */
export const ENHANCEMENT_HOST_OPTIONS = [
  'objects',
  'include_nested',
  'max_includes',
  'detailed',
] as const;

/**
 * What `HandlerGet` takes: the part, and the repository-address and
 * activation-run parts' arguments, on every call; per type the name its read
 * takes, and `version` where its `Get<Type>` reads one.
 */
export const COMPACT_READ_TAKES = takesOf<
  | 'background'
  | 'object_type'
  | keyof typeof GET_PROPERTIES
  | keyof ReturnType<typeof enhancementFieldsOf>
  | keyof ReturnType<typeof classIncludeFieldOf>,
  ReadMember
>()({
  every: [
    'background',
    'object_type',
    'part',
    'run_id',
    'with_long_polling',
    'object_adt_type',
    'object_name',
    'start_line',
    'end_line',
    'node_id',
    'with_short_descriptions',
    'object_search_pattern',
    'preselection',
    'facet_order',
    'with_versions',
    'ignore_short_descriptions',
    'detail',
  ],
  members: {
    PACKAGE: [
      'package_name',
      'package_names',
      'max_results',
      'include_descriptions',
      'version',
    ],
    DOMAIN: ['domain_name', 'version'],
    DATA_ELEMENT: ['data_element_name', 'version'],
    TABLE: ['table_name', 'version'],
    STRUCTURE: ['structure_name', 'version'],
    TABLE_TYPE: ['table_type_name', 'version'],
    DDL: ['ddl_name', 'version'],
    SERVICE_DEFINITION: ['service_definition_name', 'version'],
    SERVICE_BINDING: ['service_binding_name', 'response_format'],
    CLASS: ['class_name', 'include', 'version', ...ENHANCEMENT_HOST_OPTIONS],
    LOCAL_TEST_CLASS: ['class_name', 'version'],
    LOCAL_TYPES: ['class_name', 'version'],
    LOCAL_DEFINITIONS: ['class_name', 'version'],
    LOCAL_MACROS: ['class_name', 'version'],
    PROGRAM: ['program_name', 'version', ...ENHANCEMENT_HOST_OPTIONS],
    INCLUDE: [
      'include_name',
      'program',
      'version',
      ...ENHANCEMENT_HOST_OPTIONS,
    ],
    TYPE_GROUP: ['type_group_name', 'version'],
    ADOBE_FORM: ['adobe_form_name', 'version'],
    INTERFACE: ['interface_name', 'version'],
    FUNCTION_GROUP: [
      'function_group_name',
      'version',
      ...ENHANCEMENT_HOST_OPTIONS,
    ],
    FUNCTION_MODULE: ['function_module_name', 'function_group_name', 'version'],
    BEHAVIOR_DEFINITION: ['behavior_definition_name', 'version'],
    BEHAVIOR_IMPLEMENTATION: ['behavior_implementation_name', 'version'],
    METADATA_EXTENSION: ['metadata_extension_name', 'version'],
    UNIT_TEST: ['run_id'],
    CDS_UNIT_TEST: ['run_id'],
    TRANSPORT: ['transport_number'],
    TABLE_SETTINGS: ['table_name', 'version'],
    MESSAGE_CLASS: ['message_class_name'],
    MESSAGE_CLASS_MESSAGE: ['message_class_name', 'msgno'],
    PROGRAM_TEXT_ELEMENTS: ['program_name', 'version', 'parts'],
    FUNCTION_GROUP_TEXT_ELEMENTS: ['function_group_name', 'version', 'parts'],
    CLASS_TEXT_ELEMENTS: ['class_name', 'version', 'parts'],
    ENHANCEMENT_IMPLEMENTATION: ['enhancement_name', 'version'],
    ENHANCEMENT_SPOT: ['enhancement_spot', 'version'],
    FORM: ['text_name', 'text_id', 'text_language'],
    STYLE: ['text_name', 'text_id', 'text_language'],
    STANDARD_TEXT: ['text_name', 'text_id', 'text_language'],
    LONG_TEXT: ['text_object', 'text_name', 'text_id', 'text_language'],
    APPLICATION_LOG: [
      'log_number',
      'log_object',
      'log_subobject',
      'log_external_id',
      'log_program',
      'log_transaction',
      'log_user',
      'log_date_from',
      'log_date_to',
      'log_language',
      'log_messages',
    ],
    PROGRAM_VARIANT: [
      'program_name',
      'variant_name',
      'variant_language',
      'variant_values',
    ],
  },
});

/** {@link COMPACT_READ_TAKES} where every include of a class is denied. */
const WITHOUT_CLASS_INCLUDES = {
  ...COMPACT_READ_TAKES,
  members: {
    ...COMPACT_READ_TAKES.members,
    CLASS: ['class_name', 'version', ...ENHANCEMENT_HOST_OPTIONS],
  },
} as const;

/** HandlerGet's texts that name more than one member. */
function getTexts(left: Left) {
  const T = FIELD_TEXTS.HandlerGet;
  const runs = left.of<ReadMember>(['UNIT_TEST', 'CDS_UNIT_TEST']);
  return {
    parts: `${T.text_parts}${when(left.has('CLASS_TEXT_ELEMENTS'), T.text_parts_class)}${T.text_parts_default}${when(left.has('PROGRAM_TEXT_ELEMENTS'), T.text_parts_language)}`,
    function_group_name: `${T.function_group_name}${when(left.has('FUNCTION_MODULE'), ` ${T.function_group_of_module}`)}`,
    run_id: `${T.run_id_lead}${when(runs.length > 0, T.run_id_unit)}${T.run_id_activation}`,
  };
}

/** HandlerGet's properties on `members`, and its `object_adt_type` when `codes` are given. */
function getParts<const M extends readonly ReadMember[]>(
  members: M,
  codes: readonly string[] | undefined,
  full: readonly ReadMember[],
) {
  const left = leftOf(full, members);
  const properties = {
    background: getBackground(left, members),
    object_type: objectTypeOf(members, objectTypeText('HandlerGet', members)),
    ...redescribed(GET_PROPERTIES, getTexts(left)),
    ...enhancementFieldsOf(members),
    ...classIncludeFieldOf(members),
  } as const;
  const codeArgument =
    codes === undefined
      ? {}
      : {
          object_adt_type: codeEnum(codes).describe(
            FIELD_TEXTS.HandlerGet.object_adt_type,
          ),
        };
  return {
    properties,
    codeArgument,
    offeredProperties: offered(
      properties,
      classIncludesOf(members).length > 0
        ? COMPACT_READ_TAKES
        : WITHOUT_CLASS_INCLUDES,
      members,
    ),
  };
}

/** The include of a class to read, among the ones `members` may read. */
function classIncludeFieldOf(members: readonly ReadMember[]) {
  return {
    include: z
      .enum(classIncludesOf(members))
      .optional()
      .describe(FIELD_TEXTS.HandlerGet.include),
  };
}

/** The shared enhancement reads, with the batch hosts limited by the same
 * access decision as the single object_type. */
function enhancementFieldsOf(members: readonly ReadMember[]) {
  const hosts = members.filter(isEnhancementHost);
  return {
    objects: z
      .array(
        z.object({
          object_name: z.string().trim().min(1),
          object_type: z.enum(hosts),
        }),
      )
      .min(1)
      .optional()
      .describe(FIELD_TEXTS.HandlerGet.objects),
    include_nested: z
      .boolean()
      .optional()
      .describe(FIELD_TEXTS.HandlerGet.include_nested),
    max_includes: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe(FIELD_TEXTS.HandlerGet.max_includes),
    detailed: z.boolean().optional().describe(FIELD_TEXTS.HandlerGet.detailed),
  };
}

/**
 * HandlerGet's schema when the deny list leaves it names (`members`): it
 * takes `object_type`. The definition's own schema is this one.
 */
export function compactGetSchemaWithNamesFor<
  const M extends readonly ReadMember[],
>(
  members: M,
  mainPrograms: readonly ReadMember[] = [],
  codes?: readonly string[],
  full: readonly ReadMember[] = members,
  draftTypes: readonly ReadMember[] = [],
  allowUnnamed = true,
) {
  const { properties, codeArgument, offeredProperties } = getParts(
    members,
    codes,
    full,
  );
  return z.object({
    ...offeredProperties,
    background: properties.background,
    object_type: properties.object_type,
    part: readPartFor(
      members,
      mainPrograms,
      draftTypes,
      members.filter(isEnhancementHost),
      members.filter((member) =>
        COMPACT_ACTION_LOG_MEMBERS.some((each) => each === member),
      ),
      codes?.length !== 0,
      allowUnnamed,
    ),
    ...codeArgument,
  });
}

/**
 * HandlerGet's schema when the deny list denies every name: the parts that
 * read no object are left, and it takes no `object_type`.
 */
export function compactGetSchemaWithoutNamesFor(
  mainPrograms: readonly ReadMember[] = [],
  codes?: readonly string[],
  full: readonly ReadMember[] = [],
  draftTypes: readonly ReadMember[] = [],
  allowUnnamed = true,
) {
  const { properties, codeArgument, offeredProperties } = getParts(
    [],
    codes,
    full,
  );
  const { object_type: _none, ...rest } = offeredProperties;
  return z.object({
    ...rest,
    background: properties.background,
    part: readPartFor(
      [],
      mainPrograms,
      draftTypes,
      [],
      [],
      codes?.length !== 0,
      allowUnnamed,
    ),
    ...codeArgument,
  });
}

/** HandlerGet's schema on `members`: with names, or without when none is left. */
export function compactGetSchemaFor<const M extends readonly ReadMember[]>(
  members: M,
  mainPrograms: readonly ReadMember[] = [],
  codes?: readonly string[],
  full: readonly ReadMember[] = members,
  draftTypes: readonly ReadMember[] = [],
  allowUnnamed = true,
) {
  return members.length > 0
    ? compactGetSchemaWithNamesFor(
        members,
        mainPrograms,
        codes,
        full,
        draftTypes,
        allowUnnamed,
      )
    : compactGetSchemaWithoutNamesFor(
        mainPrograms,
        codes,
        full,
        draftTypes,
        allowUnnamed,
      );
}

export const compactGetSchema = compactGetSchemaWithNamesFor(
  COMPACT_READ.onprem,
  COMPACT_MAIN_PROGRAMS.onprem,
  undefined,
  COMPACT_READ.onprem,
  HANDLER_GET_DRAFT_TYPES.onprem,
);

/** UpdateTableSettings' settings, each written over the stored one (TABLE_SETTINGS). */
function settingsFields() {
  return settingsFieldsIn(FIELD_TEXTS.HandlerUpdate);
}

/**
 * HandlerUpdate's `part`, as the members offered take it: an INCLUDE's
 * source or metadata, an ADOBE_FORM's metadata, layout or source — `layout`
 * offered only where an ADOBE_FORM is.
 */
function updatePartField(
  include: boolean,
  form: boolean,
):
  | z.ZodOptional<
      z.ZodEnum<{ [P in (typeof ADOBE_FORM_LOCKED_PARTS)[number]]: P }>
    >
  | z.ZodOptional<z.ZodEnum<{ source: 'source'; metadata: 'metadata' }>> {
  const T = FIELD_TEXTS.HandlerUpdate;
  const words = `${T.part_lead} ${[...(include ? [T.part_include] : []), ...(form ? [T.part_form] : [])].join('; ')}.${T.part_alone}`;
  return form
    ? z.enum(ADOBE_FORM_LOCKED_PARTS).optional().describe(words)
    : z
        .enum(['source', 'metadata'])
        .optional()
        .describe(FIELD_TEXTS.HandlerUpdate.include_part);
}

const UPDATE_PROPERTIES = {
  message_class_name: MESSAGE_CLASS_NAME,
  ...MESSAGE_WRITE_FIELDS,
  description: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.description),
  ...COMPACT_DETAIL_SHAPE,
  lock_handle: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.lock_handle),
  transport_request: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.transport_request),
  class_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.class_name),
  program_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.program_name),
  domain_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.domain_name),
  function_module_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.function_module_name),
  function_group_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.function_group_name),
  package_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.package_name),
  ddl_name: z.string().optional().describe(FIELD_TEXTS.HandlerUpdate.ddl_name),
  // Described where its members are known (`updateTexts`).
  source_code: z.string().optional(),
  part: updatePartField(true, true),
  ddl_source: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.ddl_source),
  table_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.table_name),
  structure_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.structure_name),
  data_element_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.data_element_name),
  interface_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.interface_name),
  include_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.include_name),
  type_group_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.type_group_name),
  adobe_form_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.adobe_form_name),
  data_provider: z
    .string()
    .optional()
    .describe(
      `${FIELD_TEXTS.HandlerUpdate.data_provider} The content of ADOBE_FORM part source: the tool sets it in the inactive source.`,
    ),
  layout: z
    .string()
    .optional()
    .describe(
      `${FIELD_TEXTS.HandlerUpdate.layout} The content of ADOBE_FORM part layout, replacing the form's.`,
    ),
  table_type_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.table_type_name),
  service_definition_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.service_definition_name),
  service_binding_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.service_binding_name),
  service_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.service_name),
  service_version: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.service_version),
  name: z.string().optional().describe(FIELD_TEXTS.HandlerUpdate.generic_name),
  ddl_code: z.string().optional().describe(FIELD_TEXTS.HandlerUpdate.ddl_code),
  implementation_code: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.implementation_code),
  test_class_source: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.test_class_source),
  test_class_code: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.test_class_code),
  local_types_code: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.local_types_code),
  definitions_code: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.definitions_code),
  macros_code: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.macros_code),
  binding_variant: z
    .enum([
      'ODATA_V2_UI',
      'ODATA_V2_WEB_API',
      'ODATA_V4_UI',
      'ODATA_V4_WEB_API',
    ])
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.binding_variant),
  desired_publication_state: z
    .enum(['published', 'unpublished'])
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.desired_publication_state),
  ...settingsFields(),
  is_writable_by_amdp: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerUpdate.is_writable_by_amdp),
  symbols: symbolsField(FIELD_TEXTS.HandlerUpdate),
  selections: selectionsField(FIELD_TEXTS.HandlerUpdate),
  headings: headingsField(FIELD_TEXTS.HandlerUpdate),
};

/** A member of `HandlerUpdate`'s `object_type`. */
type UpdateMember = (typeof COMPACT_UPDATE.onprem)[number];

/**
 * What `HandlerUpdate` takes, per type: its name and the content it writes —
 * `source_code`, or the source argument the type names otherwise
 * (`source_code` taken beside it) — under the caller's `lock_handle`
 * (`handleUpdateUnderLock`), and the `transport_request` its write sends (a
 * service binding's publication sends none). A message class and
 * its messages take none: their writes lock and unlock themselves, as their
 * core tools do.
 */
export const COMPACT_UPDATE_TAKES = takesOf<
  'object_type' | keyof typeof UPDATE_PROPERTIES,
  UpdateMember
>()({
  every: ['object_type'],
  members: {
    PACKAGE: [
      'lock_handle',
      'transport_request',
      'package_name',
      'source_code',
    ],
    DOMAIN: ['lock_handle', 'transport_request', 'domain_name', 'source_code'],
    DATA_ELEMENT: [
      'lock_handle',
      'transport_request',
      'data_element_name',
      'source_code',
    ],
    TABLE_TYPE: [
      'lock_handle',
      'transport_request',
      'table_type_name',
      'source_code',
    ],
    FUNCTION_GROUP: [
      'lock_handle',
      'transport_request',
      'function_group_name',
      'source_code',
    ],
    TABLE: [
      'lock_handle',
      'transport_request',
      'table_name',
      'ddl_code',
      'source_code',
    ],
    STRUCTURE: [
      'lock_handle',
      'transport_request',
      'structure_name',
      'ddl_code',
      'source_code',
    ],
    DDL: [
      'lock_handle',
      'transport_request',
      'ddl_name',
      'ddl_source',
      'source_code',
    ],
    SERVICE_DEFINITION: [
      'lock_handle',
      'transport_request',
      'service_definition_name',
      'source_code',
    ],
    CLASS: ['lock_handle', 'transport_request', 'class_name', 'source_code'],
    LOCAL_TEST_CLASS: [
      'lock_handle',
      'transport_request',
      'class_name',
      'test_class_code',
      'source_code',
    ],
    LOCAL_TYPES: [
      'lock_handle',
      'transport_request',
      'class_name',
      'local_types_code',
      'source_code',
    ],
    LOCAL_DEFINITIONS: [
      'lock_handle',
      'transport_request',
      'class_name',
      'definitions_code',
      'source_code',
    ],
    LOCAL_MACROS: [
      'lock_handle',
      'transport_request',
      'class_name',
      'macros_code',
      'source_code',
    ],
    UNIT_TEST: [
      'lock_handle',
      'transport_request',
      'class_name',
      'test_class_source',
      'source_code',
    ],
    CDS_UNIT_TEST: [
      'lock_handle',
      'transport_request',
      'class_name',
      'test_class_source',
      'source_code',
    ],
    PROGRAM: [
      'lock_handle',
      'transport_request',
      'program_name',
      'source_code',
    ],
    INCLUDE: [
      'lock_handle',
      'transport_request',
      'include_name',
      'source_code',
      'part',
    ],
    TYPE_GROUP: [
      'lock_handle',
      'transport_request',
      'type_group_name',
      'source_code',
    ],
    ADOBE_FORM: [
      'lock_handle',
      'transport_request',
      'adobe_form_name',
      'part',
      'source_code',
      'layout',
      'data_provider',
    ],
    INTERFACE: [
      'lock_handle',
      'transport_request',
      'interface_name',
      'source_code',
    ],
    FUNCTION_MODULE: [
      'lock_handle',
      'transport_request',
      'function_module_name',
      'function_group_name',
      'source_code',
    ],
    BEHAVIOR_DEFINITION: [
      'lock_handle',
      'transport_request',
      'name',
      'source_code',
    ],
    BEHAVIOR_IMPLEMENTATION: [
      'lock_handle',
      'transport_request',
      'class_name',
      'implementation_code',
      'source_code',
    ],
    METADATA_EXTENSION: [
      'lock_handle',
      'transport_request',
      'name',
      'source_code',
    ],
    SERVICE_BINDING: [
      'lock_handle',
      'service_binding_name',
      'desired_publication_state',
      'binding_variant',
      'service_name',
      'service_version',
    ],
    TABLE_SETTINGS: [
      'lock_handle',
      'transport_request',
      'table_name',
      'data_class',
      'size_category',
      'buffering',
      'storage_type',
      'sharing_type',
      'load_unit',
      'translation',
      'logging_enabled',
      'is_writable_by_amdp',
    ],
    PROGRAM_TEXT_ELEMENTS: [
      'lock_handle',
      'transport_request',
      'program_name',
      'symbols',
      'selections',
      'headings',
    ],
    FUNCTION_GROUP_TEXT_ELEMENTS: [
      'lock_handle',
      'transport_request',
      'function_group_name',
      'symbols',
      'selections',
      'headings',
    ],
    CLASS_TEXT_ELEMENTS: [
      'lock_handle',
      'transport_request',
      'class_name',
      'symbols',
    ],
    MESSAGE_CLASS: [
      'message_class_name',
      'transport_request',
      'description',
      'detail',
    ],
    MESSAGE_CLASS_MESSAGE: [
      'message_class_name',
      'transport_request',
      'msgno',
      'msgtext',
      'self_explanatory',
      'description',
    ],
  },
});

/** HandlerUpdate's texts that name more than one member. */
function updateTexts(left: Left) {
  const T = FIELD_TEXTS.HandlerUpdate;
  const metadata =
    left.of<UpdateMember>([
      'PACKAGE',
      'DOMAIN',
      'DATA_ELEMENT',
      'FUNCTION_GROUP',
      'TABLE_TYPE',
    ]).length > 0;
  const ownLocks =
    left.of<UpdateMember>(['MESSAGE_CLASS', 'MESSAGE_CLASS_MESSAGE']).length >
    0;
  return {
    lock_handle: `${T.lock_handle}${when(ownLocks, T.lock_handle_own)}`,
    source_code: `${T.source_code_lead}${when(metadata, T.source_code_metadata)}${when(left.has('INCLUDE'), T.source_code_include)}.`,
    ddl_code: T.ddl_code,
    implementation_code: `${T.implementation_code}${when(left.has('CLASS'), T.implementation_code_class)}`,
    test_class_source: T.test_class_source,
  };
}

export function compactUpdateSchemaFor<const M extends readonly UpdateMember[]>(
  members: M,
  full: readonly UpdateMember[] = members,
) {
  const properties = {
    object_type: objectTypeOf(
      members,
      objectTypeText('HandlerUpdate', members),
    ),
    ...redescribed(UPDATE_PROPERTIES, updateTexts(leftOf(full, members))),
    part: updatePartField(
      members.some((member) => member === 'INCLUDE'),
      members.some((member) => member === 'ADOBE_FORM'),
    ),
  } as const;
  const allUseCallerLock = members.every(
    (member) => !isMessageClassType(member),
  );
  const schema = declaredArguments('HandlerUpdate', {
    ...offered(properties, COMPACT_UPDATE_TAKES, members),
    object_type: requiredField(properties.object_type),
    ...(allUseCallerLock && {
      lock_handle: requiredField(properties.lock_handle),
    }),
  })
    .superRefine(ownArgumentsRule(COMPACT_UPDATE_TAKES))
    .superRefine(({ object_type, lock_handle }, ctx) => {
      if (!isMessageClassType(object_type) && lock_handle === undefined) {
        ctx.addIssue({
          code: 'invalid_type',
          expected: 'string',
          input: undefined,
          path: ['lock_handle'],
        });
      }
    });
  return listedClosed(schema);
}

export const compactUpdateSchema = compactUpdateSchemaFor(
  COMPACT_UPDATE.onprem,
);

/** The types a deletion request removes, each with its deletion check. */
export const DELETION_CHECK_TYPES = COMPACT_DELETION_CHECK.onprem;

/**
 * The class includes compact's delete writes empty under the class lock (a
 * `DELETE` on an include answers `405`).
 */
export const EMPTIED_INCLUDE_TYPES = [
  'LOCAL_TEST_CLASS',
  'LOCAL_TYPES',
  'LOCAL_DEFINITIONS',
  'LOCAL_MACROS',
  'UNIT_TEST',
] as const;

/** The types `HandlerDelete` removes: by the deletion request, or by an empty include write. */
export const DELETABLE_TYPES = [
  ...DELETION_CHECK_TYPES,
  ...EMPTIED_INCLUDE_TYPES,
] as const;

/**
 * `HandlerDelete`: one request (spec §4.6) — the deletion request, or for a
 * class include and the unit tests the include written empty under
 * `lock_handle`. Only what that request sends is named.
 */
const DELETE_PROPERTIES = {
  message_class_name: MESSAGE_CLASS_NAME,
  msgno: MESSAGE_NUMBER,
  ...COMPACT_DETAIL_SHAPE,
  // Described where its members are known (`deleteTexts`).
  lock_handle: z.string().optional(),
  package_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.package_name),
  class_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.class_name),
  program_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.program_name),
  domain_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.domain_name),
  function_module_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.function_module_name),
  function_group_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.function_group_name),
  ddl_name: z.string().optional().describe(FIELD_TEXTS.HandlerDelete.ddl_name),
  transport_request: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.transport_request),
  table_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.table_name),
  structure_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.structure_name),
  data_element_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.data_element_name),
  interface_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.interface_name),
  include_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.include_name),
  type_group_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.type_group_name),
  adobe_form_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.adobe_form_name),
  table_type_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.table_type_name),
  service_definition_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.service_definition_name),
  service_binding_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.service_binding_name),
  behavior_definition_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.behavior_definition_name),
  behavior_implementation_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.behavior_implementation_name),
  metadata_extension_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerDelete.metadata_extension_name),
};

/** A type a deletion request removes. */
type DeletionMember = (typeof DELETION_CHECK_TYPES)[number];

/** The argument naming the object, per type a deletion request removes. */
export const DELETION_NAME_FIELDS = {
  PACKAGE: 'package_name',
  DOMAIN: 'domain_name',
  DATA_ELEMENT: 'data_element_name',
  TABLE: 'table_name',
  STRUCTURE: 'structure_name',
  TABLE_TYPE: 'table_type_name',
  DDL: 'ddl_name',
  SERVICE_DEFINITION: 'service_definition_name',
  SERVICE_BINDING: 'service_binding_name',
  CLASS: 'class_name',
  CDS_UNIT_TEST: 'class_name',
  PROGRAM: 'program_name',
  INCLUDE: 'include_name',
  INTERFACE: 'interface_name',
  FUNCTION_GROUP: 'function_group_name',
  FUNCTION_MODULE: 'function_module_name',
  BEHAVIOR_DEFINITION: 'behavior_definition_name',
  BEHAVIOR_IMPLEMENTATION: 'behavior_implementation_name',
  METADATA_EXTENSION: 'metadata_extension_name',
  MESSAGE_CLASS: 'message_class_name',
} as const satisfies Readonly<
  Record<DeletionMember, keyof typeof DELETE_PROPERTIES>
>;

/** A member of `HandlerDelete`'s `object_type`. */
type DeleteMember = (typeof COMPACT_DELETE.onprem)[number];

/**
 * What `HandlerDelete` takes (`handleDeleteOnly`): `transport_request` on
 * every call; a type a deletion request removes its name (and a function
 * module its group); a class include and the unit tests the class's name and
 * lock handle.
 */
export const COMPACT_DELETE_TAKES = takesOf<
  'object_type' | keyof typeof DELETE_PROPERTIES,
  DeleteMember
>()({
  every: ['object_type', 'transport_request'],
  members: {
    PACKAGE: [DELETION_NAME_FIELDS.PACKAGE],
    DOMAIN: [DELETION_NAME_FIELDS.DOMAIN],
    DATA_ELEMENT: [DELETION_NAME_FIELDS.DATA_ELEMENT],
    TABLE: [DELETION_NAME_FIELDS.TABLE],
    STRUCTURE: [DELETION_NAME_FIELDS.STRUCTURE],
    TABLE_TYPE: [DELETION_NAME_FIELDS.TABLE_TYPE],
    DDL: [DELETION_NAME_FIELDS.DDL],
    SERVICE_DEFINITION: [DELETION_NAME_FIELDS.SERVICE_DEFINITION],
    SERVICE_BINDING: [DELETION_NAME_FIELDS.SERVICE_BINDING],
    CLASS: [DELETION_NAME_FIELDS.CLASS],
    CDS_UNIT_TEST: [DELETION_NAME_FIELDS.CDS_UNIT_TEST],
    PROGRAM: [DELETION_NAME_FIELDS.PROGRAM],
    INCLUDE: [DELETION_NAME_FIELDS.INCLUDE],
    // No deletion check for a type group: its name is its own.
    TYPE_GROUP: ['type_group_name', 'lock_handle'],
    // No deletion check for an Adobe form either: deleted under its own lock.
    ADOBE_FORM: ['adobe_form_name', 'lock_handle'],
    INTERFACE: [DELETION_NAME_FIELDS.INTERFACE],
    FUNCTION_GROUP: [DELETION_NAME_FIELDS.FUNCTION_GROUP],
    FUNCTION_MODULE: [
      DELETION_NAME_FIELDS.FUNCTION_MODULE,
      'function_group_name',
    ],
    BEHAVIOR_DEFINITION: [DELETION_NAME_FIELDS.BEHAVIOR_DEFINITION],
    BEHAVIOR_IMPLEMENTATION: [DELETION_NAME_FIELDS.BEHAVIOR_IMPLEMENTATION],
    METADATA_EXTENSION: [DELETION_NAME_FIELDS.METADATA_EXTENSION],
    LOCAL_TEST_CLASS: ['class_name', 'lock_handle'],
    LOCAL_TYPES: ['class_name', 'lock_handle'],
    LOCAL_DEFINITIONS: ['class_name', 'lock_handle'],
    LOCAL_MACROS: ['class_name', 'lock_handle'],
    UNIT_TEST: ['class_name', 'lock_handle'],
    MESSAGE_CLASS: [DELETION_NAME_FIELDS.MESSAGE_CLASS, 'detail'],
    MESSAGE_CLASS_MESSAGE: ['message_class_name', 'msgno'],
  },
});

/** HandlerDelete's texts that name more than one member. */
function deleteTexts(left: Left) {
  const T = FIELD_TEXTS.HandlerDelete;
  return {
    lock_handle: `${T.lock_handle_include}${when(left.has('TYPE_GROUP'), T.lock_handle_type_group)}${when(left.has('ADOBE_FORM'), T.lock_handle_form)}`,
  };
}

export function compactDeleteSchemaFor<const M extends readonly DeleteMember[]>(
  members: M,
  full: readonly DeleteMember[] = members,
) {
  const properties = {
    object_type: listedValues(members)
      .optional()
      .describe(objectTypeText('HandlerDelete', members)),
    ...redescribed(DELETE_PROPERTIES, deleteTexts(leftOf(full, members))),
  } as const;
  return listedClosed(
    declaredArguments('HandlerDelete', {
      ...offered(properties, COMPACT_DELETE_TAKES, members),
      object_type: requiredField(properties.object_type),
    }).superRefine(ownArgumentsRule(COMPACT_DELETE_TAKES)),
  );
}

export const compactDeleteSchema = compactDeleteSchemaFor(
  COMPACT_DELETE.onprem,
);

export const compactUnitTestRunSchema = z.object({
  tests: z
    .array(
      z.object({
        container_class: z
          .string()
          .describe(FIELD_TEXTS.HandlerUnitTestRun.container_class),
        test_class: z
          .string()
          .describe(FIELD_TEXTS.HandlerUnitTestRun.test_class),
      }),
    )
    .optional()
    .describe(FIELD_TEXTS.HandlerUnitTestRun.tests),
  target: runTargetField(FIELD_TEXTS.HandlerUnitTestRun).optional(),
  runner: z
    .enum(['async', 'sync'])
    .default('async')
    .optional()
    .describe(FIELD_TEXTS.HandlerUnitTestRun.runner),
  title: z.string().optional().describe(FIELD_TEXTS.HandlerUnitTestRun.title),
  context: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerUnitTestRun.context),
  scope: z
    .object({
      own_tests: z
        .boolean()
        .optional()
        .describe(FIELD_TEXTS.HandlerUnitTestRun.own_tests),
      foreign_tests: z
        .boolean()
        .optional()
        .describe(FIELD_TEXTS.HandlerUnitTestRun.foreign_tests),
      add_foreign_tests_as_preview: z
        .boolean()
        .optional()
        .describe(FIELD_TEXTS.HandlerUnitTestRun.add_foreign_tests_as_preview),
    })
    .optional()
    .describe(FIELD_TEXTS.HandlerUnitTestRun.scope),
  risk_level: z
    .object({
      harmless: z
        .boolean()
        .optional()
        .describe(FIELD_TEXTS.HandlerUnitTestRun.harmless),
      dangerous: z
        .boolean()
        .optional()
        .describe(FIELD_TEXTS.HandlerUnitTestRun.dangerous),
      critical: z
        .boolean()
        .optional()
        .describe(FIELD_TEXTS.HandlerUnitTestRun.critical),
    })
    .optional()
    .describe(FIELD_TEXTS.HandlerUnitTestRun.risk_level),
  duration: z
    .object({
      short: z
        .boolean()
        .optional()
        .describe(FIELD_TEXTS.HandlerUnitTestRun.short),
      medium: z
        .boolean()
        .optional()
        .describe(FIELD_TEXTS.HandlerUnitTestRun.medium),
      long: z
        .boolean()
        .optional()
        .describe(FIELD_TEXTS.HandlerUnitTestRun.long),
    })
    .optional()
    .describe(FIELD_TEXTS.HandlerUnitTestRun.duration),
});

export const compactUnitTestStatusSchema = z.object({
  run_id: z.string().describe(FIELD_TEXTS.HandlerUnitTestStatus.run_id),
  with_long_polling: z
    .boolean()
    .default(true)
    .optional()
    .describe(FIELD_TEXTS.HandlerUnitTestStatus.with_long_polling),
});

export const compactUnitTestResultSchema = z.object({
  run_id: z.string().describe(FIELD_TEXTS.HandlerUnitTestResult.run_id),
  with_navigation_uris: z
    .boolean()
    .default(false)
    .optional()
    .describe(FIELD_TEXTS.HandlerUnitTestResult.with_navigation_uris),
  format: z
    .enum(['abapunit', 'junit'])
    .optional()
    .describe(FIELD_TEXTS.HandlerUnitTestResult.format),
  ...COMPACT_DETAIL_SHAPE,
});

export const compactCdsUnitTestStatusSchema = compactUnitTestStatusSchema;
export const compactCdsUnitTestResultSchema = compactUnitTestResultSchema;

export const compactProfileScheduleSchema = z.object({
  description: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.description),
  all_procedural_units: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.all_procedural_units),
  all_misc_abap_statements: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.all_misc_abap_statements),
  all_internal_table_events: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.all_internal_table_events),
  all_dynpro_events: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.all_dynpro_events),
  aggregate: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.aggregate),
  explicit_on_off: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.explicit_on_off),
  with_rfc_tracing: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.with_rfc_tracing),
  all_system_kernel_events: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.all_system_kernel_events),
  sql_trace: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.sql_trace),
  all_db_events: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.all_db_events),
  max_size_for_trace_file: z
    .number()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.max_size_for_trace_file),
  amdp_trace: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.amdp_trace),
  max_time_for_tracing: z
    .number()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileSchedule.max_time_for_tracing),
});

const PROFILE_RUN_PROPERTIES = {
  class_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileRun.class_name),
  program_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileRun.program_name),
  profiler_id: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileRun.profiler_id),
  background: RUN_BACKGROUND_FIELD,
};

/** A member of `HandlerProfileRun`'s `target_type`. */
type ProfileMember = (typeof COMPACT_PROFILE.onprem)[number];

/** What `HandlerProfileRun` takes: the run's name per target kind. */
export const COMPACT_PROFILE_TAKES = takesOf<
  'target_type' | keyof typeof PROFILE_RUN_PROPERTIES,
  ProfileMember
>()({
  every: ['target_type', 'profiler_id', 'background'],
  members: {
    CLASS: ['class_name'],
    PROGRAM: ['program_name'],
  },
});

export function compactProfileRunSchemaFor<
  const M extends readonly ProfileMember[],
>(members: M) {
  const properties = {
    target_type: listedValues(members)
      .optional()
      .describe(FIELD_TEXTS.HandlerProfileRun.target_type),
    ...PROFILE_RUN_PROPERTIES,
  } as const;
  return z.object({
    ...offered(properties, COMPACT_PROFILE_TAKES, members),
    target_type: requiredField(properties.target_type),
  });
}

export const compactProfileRunSchema = compactProfileRunSchemaFor(
  COMPACT_PROFILE.onprem,
);

export const compactProfileListSchema = z.object({ ...COMPACT_DETAIL_SHAPE });

export const compactProfileViewSchema = z.object({
  background: LONG_BACKGROUND_FIELD,
  trace_id_or_uri: requiredText(
    'Parameter "trace_id_or_uri" is required',
  ).describe(FIELD_TEXTS.HandlerProfileView.trace_id_or_uri),
  view: z
    .enum(['hitlist', 'statements', 'db_accesses'])
    .describe(FIELD_TEXTS.HandlerProfileView.view),
  mode: z
    .enum(['raw', 'analyze'])
    .default('raw')
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileView.mode),
  top: z.number().optional().describe(FIELD_TEXTS.HandlerProfileView.top),
  with_system_events: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileView.with_system_events),
  id: z.number().optional().describe(FIELD_TEXTS.HandlerProfileView.id),
  with_details: z
    .boolean()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileView.with_details),
  auto_drill_down_threshold: z
    .number()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileView.auto_drill_down_threshold),
  name: z.string().optional().describe(FIELD_TEXTS.HandlerProfileView.name),
  limit: z
    .number()
    .int()
    .positive()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileView.limit),
  offset: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe(FIELD_TEXTS.HandlerProfileView.offset),
});

/** `HandlerFeed`'s actions: a page of a feed, and one entry of it. */
export const FEED_ACTIONS = ['list', 'view'] as const;

/** One of {@link FEED_ACTIONS}. */
export type FeedAction = (typeof FEED_ACTIONS)[number];

const FEED_TEXTS = FIELD_TEXTS.HandlerFeed;

/** The feeds `list` reads. */
const FEED_TYPES = ['dumps', 'system_messages', 'gateway_errors'] as const;

/** `list`'s own fields: the feed and the filters of its query (each a filter, SC2). */
const FEED_LIST_OWN = {
  feed_type: { schema: z.enum(FEED_TYPES), text: FEED_TEXTS.feed_type },
  user: { schema: z.string(), text: FEED_TEXTS.user },
  runtime_error: { schema: z.string(), text: FEED_TEXTS.runtime_error },
  exception: { schema: z.string(), text: FEED_TEXTS.exception },
  object_name: { schema: z.string(), text: FEED_TEXTS.object_name },
  package: { schema: z.string(), text: FEED_TEXTS.package },
  component: { schema: z.string(), text: FEED_TEXTS.component },
  service: { schema: z.string(), text: FEED_TEXTS.service },
  from: { schema: z.string(), text: FEED_TEXTS.from },
  to: { schema: z.string(), text: FEED_TEXTS.to },
};

/** `view`'s own fields: what a feed page gives of one entry, and how a dump is read. */
const FEED_VIEW_OWN = {
  link: { schema: z.string(), text: FEED_TEXTS.link },
  opid: { schema: z.string(), text: FEED_TEXTS.opid },
  detail_kind: { schema: z.string(), text: FEED_TEXTS.detail_kind },
  dump_view: {
    schema: z.enum(['default', 'summary', 'formatted']),
    text: FEED_TEXTS.dump_view,
  },
  dump_sections: {
    schema: z.union([z.array(z.number().int().min(0)), z.literal('all')]),
    text: FEED_TEXTS.dump_sections,
  },
};

/** The fields `list` takes but `background`. */
const FEED_LIST_TAKES = [
  'feed_type',
  'user',
  'runtime_error',
  'exception',
  'object_name',
  'package',
  'component',
  'service',
  'top',
  'from',
  'to',
  'detail',
] as const;

/** The fields `view` takes but `background`. */
const FEED_VIEW_TAKES = [
  'link',
  'opid',
  'detail_kind',
  'dump_view',
  'dump_sections',
  'detail',
] as const;

/** `HandlerFeed`'s `action` words with `open` served. */
const feedActionText = (open: readonly FeedAction[]) =>
  `${FEED_TEXTS.action}: ${open.map((action) => FEED_TEXTS.feed_action_words[action]).join(', ')}.`;

/**
 * `HandlerFeed`'s contract (spec §12): two reads, each in HandlerBatch (the
 * batch table records both), `top`, `detail` and `background` the shared
 * fields; `object_name` and `package` are the listed exception (SC2: filters
 * of the feed query).
 */
export const FEED_CONTRACT = groupContract({
  tool: 'HandlerFeed',
  actions: FEED_ACTIONS,
  readGroup: true,
  facts: { list: FACTS.read, view: FACTS.read },
  batch: { list: true, view: true },
  own: { ...FEED_LIST_OWN, ...FEED_VIEW_OWN },
  shared: {
    top: sharedCount('top'),
    detail: sharedEnum('detail'),
    background: sharedBackground({ read: FEED_ACTIONS }),
  },
  fields: {
    list: { takes: [...FEED_LIST_TAKES, 'background'], needs: [] },
    view: { takes: [...FEED_VIEW_TAKES, 'background'], needs: [] },
  },
  actionText: feedActionText,
});

/** The contract as a background run calls it: the same, `background` the wrapper's. */
const FEED_IN_CALL_CONTRACT = groupContract({
  ...FEED_CONTRACT,
  shared: { top: sharedCount('top'), detail: sharedEnum('detail') },
  fields: {
    list: { takes: FEED_LIST_TAKES, needs: [] },
    view: { takes: FEED_VIEW_TAKES, needs: [] },
  },
});

/** `HandlerFeed`'s arguments, each field given or absent. */
export interface FeedArgs {
  readonly action: string;
  readonly feed_type?: (typeof FEED_TYPES)[number] | undefined;
  readonly user?: string | undefined;
  readonly runtime_error?: string | undefined;
  readonly exception?: string | undefined;
  readonly object_name?: string | undefined;
  readonly package?: string | undefined;
  readonly component?: string | undefined;
  readonly service?: string | undefined;
  readonly top?: number | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly detail?: (typeof DETAIL_LEVELS)[number] | undefined;
  readonly link?: string | undefined;
  readonly opid?: string | undefined;
  readonly detail_kind?: string | undefined;
  readonly dump_view?: 'default' | 'summary' | 'formatted' | undefined;
  readonly dump_sections?: number[] | 'all' | undefined;
}

/** The refusal of a `top` beyond one page. */
const DUMP_LIST_TOP_WORDS = `top must be a whole number from 1 to ${FEED_PAGE_MAX}, the most entries SAP answers in one request; read on with the next_to of the answer as to.`;

/** `top` one page at most; the dumps filters only on the dumps feed, each one operand. */
function dumpListRules(args: FeedArgs, ctx: z.RefinementCtx): void {
  const top = args.top;
  if (top !== undefined && top > FEED_PAGE_MAX) {
    ctx.addIssue({
      code: 'custom',
      message: DUMP_LIST_TOP_WORDS,
      path: ['top'],
    });
  }
  const refused =
    dumpFiltersRefusal(args.feed_type ?? 'dumps', args) ??
    serviceFilterRefusal(args.feed_type ?? 'dumps', args.service);
  if (refused !== undefined) {
    ctx.addIssue({
      code: 'custom',
      message: refused.words,
      path: [refused.path],
    });
  }
}

/**
 * The rules of one action beyond the contract's (which refuses an argument
 * the action does not take): `list` keeps the rules of one page, and `view`
 * needs a link, or an opid with its detail_kind.
 */
function feedRule(args: FeedArgs, ctx: z.RefinementCtx): void {
  if (args.action === 'list') {
    dumpListRules(args, ctx);
    return;
  }
  if (args.action !== 'view') return;
  const { link, opid, detail_kind } = args;
  if (stated(link) && (opid !== undefined || detail_kind !== undefined)) {
    ctx.addIssue({
      code: 'custom',
      path: ['link'],
      message: 'give link, or opid with detail_kind: one of them',
    });
  } else if (!stated(link) && !stated(opid)) {
    ctx.addIssue({
      code: 'custom',
      path: ['link'],
      message: 'link is required, or opid with detail_kind',
    });
  } else if (stated(opid) && !stated(detail_kind)) {
    ctx.addIssue({
      code: 'custom',
      path: ['detail_kind'],
      message: 'detail_kind is required with opid: the list answers both',
    });
  }
}

/** `HandlerFeed`'s schema with `actions`: built by its contract, `background` listed, the in-call one recorded beside it. */
function feedSchemaFor(actions: readonly FeedAction[]) {
  return withInCallSchema(
    contractSchema(FEED_CONTRACT, actions).superRefine(feedRule),
    contractSchema(FEED_IN_CALL_CONTRACT, actions).superRefine(feedRule),
  );
}

/** Each action as an action and object pair. */
const FEED_PAIRS: Readonly<Record<FeedAction, string>> = FEED_TEXTS.feed_pairs;

/** `HandlerFeed`'s description, schema and members with `actions`. */
export function handlerFeedDefinition(actions: readonly FeedAction[]) {
  return {
    description: toolDescription({
      tag: 'read-only',
      purpose: pairsPurpose(actions.map((action) => FEED_PAIRS[action])),
      notes: [longRunning],
    }),
    inputSchema: feedSchemaFor(actions),
    members: actions,
  };
}

/** `HandlerFeed`'s schema with every action. */
export const compactFeedSchema = feedSchemaFor(FEED_ACTIONS);

export const compactServiceBindingListTypesSchema = z.object({
  response_format: z
    .enum(['xml', 'json', 'plain'])
    .default('xml')
    .optional()
    .describe(FIELD_TEXTS.HandlerServiceBindingListTypes.response_format),
});

export const compactServiceBindingValidateSchema = z.object({
  service_binding_name: z
    .string()
    .describe(FIELD_TEXTS.HandlerServiceBindingValidate.service_binding_name),
  service_definition_name: z
    .string()
    .describe(
      FIELD_TEXTS.HandlerServiceBindingValidate.service_definition_name,
    ),
  service_binding_version: z
    .string()
    .optional()
    .describe(
      FIELD_TEXTS.HandlerServiceBindingValidate.service_binding_version,
    ),
  package_name: z
    .string()
    .describe(FIELD_TEXTS.HandlerServiceBindingValidate.package_name),
  description: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerServiceBindingValidate.description),
});

/** `HandlerTransport`'s actions, each one full tool's write. */
export const TRANSPORT_ACTIONS = [
  'create_request',
  'create_task',
  'add_object',
  'remove_object',
  'move_objects',
  'sort_and_compress',
] as const;

/** One of {@link TRANSPORT_ACTIONS}. */
export type TransportAction = (typeof TRANSPORT_ACTIONS)[number];

/**
 * One entry of `objects`, as a constant of its own: the tool docs are read
 * from the sources as text, and a nested `default` inside the `objects`
 * property would be reported as the default of `objects` itself. Strict: a
 * key it does not take is refused by name.
 */
const compactMovedTransportEntry = createArguments('an entry of objects', {
  object_name: z.string().describe(FIELD_TEXTS.HandlerTransport.object_name),
  object_type: z.string().describe(FIELD_TEXTS.HandlerTransport.object_type),
  position: z.string().describe(FIELD_TEXTS.HandlerTransport.position),
  pgmid: z
    .string()
    .default('R3TR')
    .optional()
    .describe(FIELD_TEXTS.HandlerTransport.pgmid),
});

/** Each action as `action` lists it. */
const TRANSPORT_ACTION_WORDS: Readonly<Record<TransportAction, string>> =
  FIELD_TEXTS.HandlerTransport.transport_action_words;

const TASK_TYPE_WORDS = FIELD_TEXTS.HandlerTransport.task_type_words;

/** Every argument an action of `HandlerTransport` takes, its words naming those of `actions` that take it. */
function transportProperties(actions: readonly TransportAction[]) {
  const ofObject = (words: string) =>
    said(actions, { add_object: words, remove_object: words });
  return {
    action: listedValues(actions).describe(
      `The write, required: ${actions.map((action) => TRANSPORT_ACTION_WORDS[action]).join(', ')}.`,
    ),
    description: z
      .string()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerTransport.by_action.description),
      ),
    transport_type: z
      .enum(['workbench', 'customizing'])
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerTransport.by_action.transport_type),
      ),
    target_system: z
      .string()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerTransport.by_action.target_system),
      ),
    owner: z
      .string()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerTransport.by_action.owner)),
    transport_number: z
      .string()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerTransport.by_action.transport_number),
      ),
    target_user: z
      .string()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerTransport.by_action.target_user),
      ),
    task_type: z
      .enum(['S', 'R', 'X'])
      .optional()
      .describe(
        said(actions, {
          create_request: TASK_TYPE_WORDS,
          create_task: TASK_TYPE_WORDS,
        }),
      ),
    object_name: z
      .string()
      .optional()
      .describe(ofObject(FIELD_TEXTS.HandlerTransport.object_name_words)),
    object_type: z
      .string()
      .optional()
      .describe(ofObject(FIELD_TEXTS.HandlerTransport.object_type_words)),
    position: z
      .string()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerTransport.by_action.position)),
    pgmid: z
      .string()
      .optional()
      .describe(ofObject(FIELD_TEXTS.HandlerTransport.pgmid_words)),
    target_number: z
      .string()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerTransport.by_action.target_number),
      ),
    objects: z
      .array(compactMovedTransportEntry)
      .min(1)
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerTransport.by_action.objects)),
    ...COMPACT_DETAIL_SHAPE,
  } as const;
}

/** An argument of `HandlerTransport` that belongs to some of its actions. */
type TransportArgument = Exclude<
  keyof ReturnType<typeof transportProperties>,
  'action' | 'detail'
>;

/** What each action takes beside `detail`: the arguments it needs, and those it may be given. */
const TRANSPORT_TAKES: {
  readonly [A in TransportAction]: {
    readonly needs: readonly TransportArgument[];
    readonly may: readonly TransportArgument[];
  };
} = {
  create_request: {
    needs: ['description'],
    may: ['transport_type', 'target_system', 'owner', 'task_type'],
  },
  create_task: {
    needs: ['transport_number', 'target_user'],
    may: ['task_type'],
  },
  add_object: {
    needs: ['transport_number', 'object_name', 'object_type'],
    may: ['pgmid'],
  },
  remove_object: {
    needs: ['transport_number', 'object_name', 'object_type', 'position'],
    may: ['pgmid'],
  },
  move_objects: {
    needs: ['transport_number', 'target_number', 'objects'],
    may: [],
  },
  sort_and_compress: { needs: ['transport_number'], may: [] },
};

/** What to give instead of an argument an action does not take, where that is no guess. */
const TRANSPORT_INSTEAD: {
  readonly [A in TransportAction]?: {
    readonly [P in TransportArgument]?: string;
  };
} = {
  create_task: { owner: "a task's owner is target_user" },
  add_object: { position: 'an object not yet on the task has none' },
  move_objects: { object_name: 'its entries are given as objects' },
};

/**
 * Each action takes its own arguments: one it needs is required, any other
 * action's is refused by name, before anything is sent.
 */
function transportRule(
  args: ToolArgs & { readonly action: TransportAction },
  ctx: z.RefinementCtx,
): void {
  const { action } = args;
  const { needs, may } = TRANSPORT_TAKES[action];
  const taken: readonly string[] = ['action', 'detail', ...needs, ...may];
  const instead: Readonly<Record<string, string | undefined>> =
    TRANSPORT_INSTEAD[action] ?? {};
  for (const [name, value] of Object.entries(args)) {
    if (value === undefined || taken.includes(name)) continue;
    const hint = instead[name];
    ctx.addIssue({
      code: 'custom',
      path: [name],
      message: `${name} is not an argument of action ${action}${hint === undefined ? '' : `: ${hint}`}`,
    });
  }
  for (const name of needs) {
    const value = args[name];
    if (typeof value === 'string' ? stated(value) : value !== undefined) {
      continue;
    }
    ctx.addIssue({
      code: 'custom',
      path: [name],
      message: `${name} is required`,
    });
  }
}

/** Each action as an action and object pair (owner). */
const TRANSPORT_PAIRS: Readonly<Record<TransportAction, string>> =
  FIELD_TEXTS.HandlerTransport.transport_pairs;

/** `HandlerTransport`'s schema with every action. */
export const compactTransportSchema = createArguments(
  'HandlerTransport',
  transportProperties(TRANSPORT_ACTIONS),
).superRefine(transportRule);

/** The schema with `actions` left: only their arguments, one every action left needs required. */
function transportSchemaFor(actions: readonly TransportAction[]): z.ZodObject {
  const properties = transportProperties(actions);
  const takes = actions.map((action) => TRANSPORT_TAKES[action]);
  const shape: Record<string, z.ZodType> = { action: properties.action };
  for (const [name, field] of Object.entries(properties)) {
    const taking = takes.filter(({ needs, may }) =>
      [...needs, ...may].some((taken) => taken === name),
    );
    if (taking.length === 0) continue;
    const needed = takes.every(({ needs }) =>
      needs.some((needs) => needs === name),
    );
    shape[name] = needed
      ? z
          .nonoptional(field, `${name} is required`)
          .describe(field.description ?? '')
      : field;
  }
  return createArguments('HandlerTransport', {
    ...shape,
    action: properties.action,
    detail: properties.detail,
  }).superRefine(transportRule);
}

/** `HandlerTransport`'s description, schema and members with `actions`. */
export function handlerTransportDefinition(
  actions: readonly TransportAction[],
) {
  return {
    description: toolDescription({
      purpose: pairsPurpose(actions.map((action) => TRANSPORT_PAIRS[action])),
    }),
    inputSchema: transportSchemaFor(actions),
    members: actions,
  };
}

const lifecycleObjectSchema = <const M extends readonly string[]>(
  types: M,
  tool: 'HandlerDeletionCheck' | 'HandlerLock' | 'HandlerCheckRun',
) => ({
  object_type: listedValues(types)
    .optional()
    .describe(objectTypeText(tool, types)),
  object_name: z.string().optional().describe(FIELD_TEXTS.common.object_name),
});

const VALIDATE_PROPERTIES = {
  object_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerValidate.object_name),
  package_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerValidate.package_name),
  super_package: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerValidate.super_package),
  superclass: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerValidate.superclass),
  description: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerValidate.description),
  behavior_definition: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerValidate.behavior_definition),
  root_entity: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerValidate.root_entity),
  implementation_type: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerValidate.implementation_type),
  service_definition_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerValidate.service_definition_name),
  service_binding_version: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerValidate.service_binding_version),
};

/** A member of `HandlerValidate`'s `object_type`. */
type ValidateMember = (typeof COMPACT_VALIDATE.onprem)[number];

/**
 * What `HandlerValidate` takes: the name, package and description on every
 * call (sent with every validation), and per type the arguments of its own
 * validation.
 */
export const COMPACT_VALIDATE_TAKES = takesOf<
  'object_type' | keyof typeof VALIDATE_PROPERTIES,
  ValidateMember
>()({
  every: ['object_type', 'object_name', 'package_name', 'description'],
  members: {
    PACKAGE: ['super_package'],
    CLASS: ['superclass'],
    BEHAVIOR_DEFINITION: ['root_entity', 'implementation_type'],
    BEHAVIOR_IMPLEMENTATION: ['behavior_definition'],
    SERVICE_BINDING: ['service_definition_name', 'service_binding_version'],
  },
});

/** HandlerValidate's texts that name more than one member. */
function validateTexts(left: Left) {
  const T = FIELD_TEXTS.HandlerValidate;
  return {
    object_name: `${T.object_name}${when(left.has('SERVICE_BINDING'), T.object_name_service_binding)}`,
    package_name: T.package_name,
    description: T.description,
  };
}

export function compactValidateSchemaFor<
  const M extends readonly ValidateMember[],
>(members: M, full: readonly ValidateMember[] = members) {
  const properties = {
    object_type: listedValues(members)
      .optional()
      .describe(objectTypeText('HandlerValidate', members)),
    ...redescribed(VALIDATE_PROPERTIES, validateTexts(leftOf(full, members))),
  } as const;
  return z.object({
    ...offered(properties, COMPACT_VALIDATE_TAKES, members),
    object_type: requiredField(properties.object_type),
    object_name: requiredField(properties.object_name),
  });
}

export const compactValidateSchema = compactValidateSchemaFor(
  COMPACT_VALIDATE.onprem,
);

/** A member of `HandlerDeletionCheck`'s `object_type`. */
type DeletionCheckMember = (typeof COMPACT_DELETION_CHECK.onprem)[number];

/** What `HandlerDeletionCheck` takes: the object's type and name, on every call. */
export const COMPACT_DELETION_CHECK_TAKES = takesOf<
  keyof ReturnType<typeof lifecycleObjectSchema>,
  DeletionCheckMember
>()({ every: ['object_type', 'object_name'], members: {} });

/** `HandlerDeletionCheck`: the one deletion-check request. */
export function compactDeletionCheckSchemaFor<
  const M extends readonly DeletionCheckMember[],
>(members: M) {
  const properties = {
    ...lifecycleObjectSchema(members, 'HandlerDeletionCheck'),
  } as const;
  return z.object({
    ...offered(properties, COMPACT_DELETION_CHECK_TAKES, members),
    object_type: requiredField(properties.object_type),
    object_name: requiredField(properties.object_name),
  });
}

export const compactDeletionCheckSchema = compactDeletionCheckSchemaFor(
  COMPACT_DELETION_CHECK.onprem,
);

/** HandlerLock's actions: a deny entry may close either (`HandlerLock.unlock`). */
export const LOCK_ACTIONS = ['lock', 'unlock'] as const;
type LockAction = (typeof LOCK_ACTIONS)[number];

/** The words of an unlock asked with no lock handle. */
export const UNLOCK_NEEDS_HANDLE_WORDS =
  'lock_handle is required for action unlock: the handle the lock gave; nothing was sent';

const LOCK_PROPERTIES = {
  action: z
    .enum(LOCK_ACTIONS)
    .default('lock')
    .optional()
    .describe(FIELD_TEXTS.HandlerLock.action),
  lock_handle: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerLock.lock_handle),
  super_package: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerLock.super_package),
  function_group_name: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerLock.function_group_name),
};

/** A member of `HandlerLock`'s `object_type`. */
type LockMember = (typeof COMPACT_LOCK.onprem)[number];

/**
 * What `HandlerLock` takes: the action, the object's type and name, the lock
 * handle an unlock releases; a package also its super package.
 */
export const COMPACT_LOCK_TAKES = takesOf<
  keyof ReturnType<typeof lifecycleObjectSchema> | keyof typeof LOCK_PROPERTIES,
  LockMember
>()({
  every: ['action', 'object_type', 'object_name', 'lock_handle'],
  members: {
    PACKAGE: ['super_package'],
    FUNCTION_INCLUDE: ['function_group_name'],
  },
});

/** HandlerLock's fields for `members`, before its rule. */
function lockObject<const M extends readonly LockMember[]>(members: M) {
  const lifecycle = lifecycleObjectSchema(members, 'HandlerLock');
  // Both members lock the one class: said where both are left.
  const pool =
    members.some((member) => member === 'BEHAVIOR_IMPLEMENTATION') &&
    members.some((member) => member === 'CLASS');
  const typeWords = objectTypeText('HandlerLock', members);
  const properties = {
    ...lifecycle,
    object_type: lifecycle.object_type.describe(
      pool ? `${typeWords} ${FIELD_TEXTS.HandlerLock.pool}` : typeWords,
    ),
    // A function include is named alone, its group beside it.
    object_name: members.some((member) => member === 'FUNCTION_INCLUDE')
      ? lifecycle.object_name.describe(FIELD_TEXTS.HandlerLock.object_name)
      : lifecycle.object_name,
    ...LOCK_PROPERTIES,
  } as const;
  return z.object({
    ...offered(properties, COMPACT_LOCK_TAKES, members),
    object_type: requiredField(properties.object_type),
    object_name: requiredField(properties.object_name),
  });
}

/** An unlock names the lock it releases: without lock_handle it is refused. */
function unlockNamesItsLock(
  value: {
    readonly action?: LockAction | undefined;
    readonly lock_handle?: string | undefined;
  },
  ctx: z.RefinementCtx,
): void {
  if (
    value.action === 'unlock' &&
    (value.lock_handle === undefined || value.lock_handle.trim() === '')
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['lock_handle'],
      message: UNLOCK_NEEDS_HANDLE_WORDS,
    });
  }
}

/**
 * What `HandlerLock` takes for `members`: lock (the default) the object, or
 * unlock it under the lock_handle the lock gave — required for an unlock,
 * refused without it before anything is sent.
 */
export function compactLockSchemaFor<const M extends readonly LockMember[]>(
  members: M,
) {
  return lockObject(members).superRefine(unlockNamesItsLock);
}

/**
 * HandlerLock's schema with `actions` left by a deny list: the lock alone
 * takes no lock_handle; the unlock alone states its action and requires its
 * lock_handle.
 */
export function compactLockSchemaOf(
  members: readonly LockMember[],
  actions: readonly LockAction[],
): z.ZodObject {
  if (actions.includes('lock') && actions.includes('unlock')) {
    return compactLockSchemaFor(members);
  }
  if (actions.includes('lock')) {
    return lockObject(members)
      .omit({ lock_handle: true })
      .extend({
        action: z
          .enum(['lock'])
          .default('lock')
          .optional()
          .describe(FIELD_TEXTS.HandlerLock.lock_action),
      });
  }
  return lockObject(members).extend({
    action: z.enum(['unlock']).describe(FIELD_TEXTS.HandlerLock.unlock_action),
    lock_handle: requiredText(UNLOCK_NEEDS_HANDLE_WORDS).describe(
      FIELD_TEXTS.HandlerLock.lock_handle,
    ),
  });
}

export const compactLockSchema = compactLockSchemaFor(COMPACT_LOCK.onprem);

const CHECK_RUN_PROPERTIES = {
  version: z
    .enum(['active', 'inactive'])
    .default('active')
    .optional()
    .describe(FIELD_TEXTS.HandlerCheckRun.version),
  source_code: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerCheckRun.source_code),
};

/** A member of `HandlerCheckRun`'s `object_type`. */
type CheckMember = (typeof COMPACT_CHECK.onprem)[number];

/**
 * What `HandlerCheckRun` takes: the object's type, name and version; the
 * types whose check takes unsaved source, `source_code`.
 */
export const COMPACT_CHECK_TAKES = takesOf<
  | keyof ReturnType<typeof lifecycleObjectSchema>
  | keyof typeof CHECK_RUN_PROPERTIES,
  CheckMember
>()({
  every: ['object_type', 'object_name', 'version'],
  members: {
    CLASS: ['source_code'],
    STRUCTURE: ['source_code'],
    DDL: ['source_code'],
  },
});

/** HandlerCheckRun's texts that name more than one member. */
function checkRunTexts(_left: Left) {
  return { source_code: FIELD_TEXTS.HandlerCheckRun.source_code };
}

export function compactCheckRunSchemaFor<
  const M extends readonly CheckMember[],
>(members: M, full: readonly CheckMember[] = members) {
  const properties = {
    ...lifecycleObjectSchema(members, 'HandlerCheckRun'),
    ...redescribed(CHECK_RUN_PROPERTIES, checkRunTexts(leftOf(full, members))),
  } as const;
  return z.object({
    ...offered(properties, COMPACT_CHECK_TAKES, members),
    object_type: requiredField(properties.object_type),
    object_name: requiredField(properties.object_name),
    version: properties.version,
  });
}

export const compactCheckRunSchema = compactCheckRunSchemaFor(
  COMPACT_CHECK.onprem,
);

/** A function group's text elements: the one code whose parent words differ. */
const FUNCTION_GROUP_TEXTS = 'PROG/PX' satisfies AdtTypeCode;

/** A member of `HandlerActivate`'s `object_type`. */
type ActivateMember = (typeof COMPACT_ACTIVATE.onprem)[number];

/**
 * What `parentName` says beside an activation's object type: the parts of a
 * function group that need it, where `codes` (or the variant) offers them.
 */
function activationParent(
  variant: ProjectionVariant,
  codes?: readonly string[],
): string {
  const T = FIELD_TEXTS.HandlerActivate.parent;
  const parented = parentedCodesOf(ACTIVATION_CODES[variant]).filter(
    (code) => codes === undefined || codes.includes(code),
  );
  const required = [
    ...(parented.some((code) => code === 'FUGR/I') ? [T.include] : []),
    ...(parented.some((code) => code === 'FUGR/FF') ? [T.function_module] : []),
  ];
  const texts =
    codes === undefined || codes.includes(FUNCTION_GROUP_TEXTS)
      ? ` ${T.texts}`
      : '';
  return `${T.lead}${when(required.length > 0, ` ${T.required} ${required.join(T.and)}.`)}${when(
    parented.some((code) => code === 'FUGR/FF'),
    ` ${T.module}`,
  )}${texts}`;
}

function activateProperties<const M extends readonly ActivateMember[]>(
  members: M,
  variant: ProjectionVariant,
  codes?: readonly string[],
) {
  const parent = activationParent(variant, codes);
  const codeType =
    codes === undefined
      ? z.string().describe(FIELD_TEXTS.HandlerActivate.codeType)
      : listedValues(codes).describe(FIELD_TEXTS.HandlerActivate.codeType);
  return {
    object_type: objectTypeOf(members, FIELD_TEXTS.HandlerActivate.object_type),
    object_name: z
      .string()
      .optional()
      .describe(FIELD_TEXTS.HandlerActivate.object_name),
    function_group_name: z
      .string()
      .optional()
      .describe(FIELD_TEXTS.HandlerActivate.function_group_name),
    object_adt_type: (codes === undefined
      ? z.string().optional()
      : codeEnum(codes)
    ).describe(FIELD_TEXTS.HandlerActivate.object_adt_type),
    parentName: z
      .string()
      .optional()
      .describe(`With object_adt_type (single form): ${parent}`),
    objects: z
      .array(
        z.object({
          name: z.string().describe(FIELD_TEXTS.HandlerActivate.name),
          type: codeType,
          uri: z.string().optional().describe(FIELD_TEXTS.HandlerActivate.uri),
          parentName: z.string().optional().describe(parent),
        }),
      )
      .optional()
      .describe(FIELD_TEXTS.HandlerActivate.objects),
    preaudit: z
      .boolean()
      .optional()
      .describe(FIELD_TEXTS.HandlerActivate.preaudit),
  } as const;
}

/**
 * What `HandlerActivate` takes: the single form's name and ADT type, the
 * list form's objects and the pre-audit flag on every call; a function
 * module named alone, its function group.
 */
export const COMPACT_ACTIVATE_TAKES = takesOf<
  keyof ReturnType<typeof activateProperties<readonly ActivateMember[]>>,
  ActivateMember
>()({
  every: [
    'object_type',
    'object_name',
    'object_adt_type',
    'parentName',
    'objects',
    'preaudit',
  ],
  members: { FUNCTION_MODULE: ['function_group_name'] },
});

/**
 * HandlerActivate's schema when the deny list leaves it names (`members`):
 * it takes `object_type`. The definition's own schema is this one.
 */
export function compactActivateSchemaWithNamesFor<
  const M extends readonly ActivateMember[],
>(members: M, variant: ProjectionVariant, codes?: readonly string[]) {
  const properties = activateProperties(members, variant, codes);
  return z.object({
    ...offered(properties, COMPACT_ACTIVATE_TAKES, members),
    object_type: properties.object_type,
    object_name: properties.object_name,
    object_adt_type: properties.object_adt_type,
    parentName: properties.parentName,
    objects: properties.objects,
    preaudit: properties.preaudit,
  });
}

/**
 * HandlerActivate's schema when the deny list denies every name: the objects
 * are named by their codes, and it takes no `object_type`.
 */
export function compactActivateSchemaWithoutNamesFor(
  variant: ProjectionVariant,
  codes?: readonly string[],
) {
  const properties = activateProperties([], variant, codes);
  const { object_type: _none, ...rest } = offered(
    properties,
    COMPACT_ACTIVATE_TAKES,
    [],
  );
  return z.object({
    ...rest,
    object_name: properties.object_name,
    object_adt_type: properties.object_adt_type,
    parentName: properties.parentName,
    objects: properties.objects,
    preaudit: properties.preaudit,
  });
}

/** HandlerActivate's schema on `members`: with names, or without when none is left. */
export function compactActivateSchemaFor<
  const M extends readonly ActivateMember[],
>(members: M, variant: ProjectionVariant, codes?: readonly string[]) {
  return members.length > 0
    ? compactActivateSchemaWithNamesFor(members, variant, codes)
    : compactActivateSchemaWithoutNamesFor(variant, codes);
}

export const compactActivateSchema = compactActivateSchemaWithNamesFor(
  COMPACT_ACTIVATE.onprem,
  'onprem',
);

/**
 * `HandlerSystem`'s actions, each one full tool's read (DO21): the action
 * alone picks the tool.
 */
export const SYSTEM_ACTIONS = [
  'search_source',
  'search_object',
  'where_used',
  'package_tree',
  'transports',
  'atc_run',
  'atc_status',
  'atc_findings',
  'atc_results',
  'atc_result',
  'keyword_documentation',
] as const;

/** One of {@link SYSTEM_ACTIONS}. */
export type SystemAction = (typeof SYSTEM_ACTIONS)[number];

/** Whether `action` starts or follows an ATC run in SAP: an ordinary call, no long read. */
const isAtcRun = (action: SystemAction): boolean =>
  action === 'atc_run' || action === 'atc_status';

/** The full tool each action calls, by its entry. */
export const SYSTEM_ACTION_TOOLS = {
  search_source: 'SearchSource',
  search_object: 'SearchObject',
  where_used: 'GetWhereUsed',
  package_tree: 'GetPackageTree',
  transports: 'ListTransports',
  atc_run: 'RunATC',
  atc_status: 'GetATCRunStatus',
  atc_findings: 'GetATCFindings',
  atc_results: 'ListATCResults',
  atc_result: 'GetATCResult',
  keyword_documentation: 'GetAbapKeywordDocumentation',
} as const satisfies Readonly<Record<SystemAction, string>>;

/**
 * The words of `words` for the actions of `actions` that take the property,
 * each prefixed by the actions that say the same: `a, b: words`; words every
 * action says alike come alone. A narrowed definition names only the actions
 * left.
 */
function said<A extends string>(
  actions: readonly A[],
  words: { readonly [K in A]?: string },
): string {
  const groups: Array<{ readonly names: A[]; readonly text: string }> = [];
  for (const action of actions) {
    const text = words[action];
    if (text === undefined) continue;
    const same = groups.find((group) => group.text === text);
    if (same === undefined) groups.push({ names: [action], text });
    else same.names.push(action);
  }
  // Said alike for every action: the words alone, no action named.
  const only = groups.length === 1 ? groups[0] : undefined;
  if (only !== undefined && only.names.length === actions.length) {
    return only.text;
  }
  return groups
    .map((group) => `${group.names.join(', ')}: ${group.text}`)
    .join(' ');
}

/** Each action as `action` lists it. */
const ACTION_WORDS: Readonly<Record<SystemAction, string>> =
  FIELD_TEXTS.HandlerSystem.action_words;

/**
 * Every property an action of `HandlerSystem` takes on `variant`, each typed
 * as its full tool types it, optional, with no default (the full tool's own
 * parse applies its defaults), its words naming those of `actions` that take
 * it.
 */
function systemProperties(
  variant: ProjectionVariant,
  actions: readonly SystemAction[],
) {
  const atc = runAtcSchema(variant, FIELD_TEXTS.HandlerSystem).shape;
  return {
    background: actions.some(isAtcRun)
      ? LONG_BACKGROUND_FIELD.describe(
          `${FIELD_TEXTS.common.long_background} ${actions.filter(isAtcRun).join(' and ')} answer in the call, and true is refused there.`,
        )
      : LONG_BACKGROUND_FIELD,
    action: listedValues(actions).describe(
      `The read or ATC run: ${actions.map((action) => ACTION_WORDS[action]).join(', ')}.`,
    ),
    query: z
      .string()
      .min(1)
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.query)),
    topic: z
      .string()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.topic)),
    topic_version: z
      .string()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.topic_version),
      ),
    language: z
      .string()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.language)),
    query2: z
      .string()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.query2)),
    exclude: z
      .array(z.string())
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.exclude)),
    packages: z
      .array(z.string().min(1))
      .min(1)
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.packages)),
    include_subpackages: z
      .boolean()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.include_subpackages),
      ),
    object_filter: z
      .string()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.object_filter),
      ),
    object_types: z
      .array(z.enum(SCAN_OBJECT_TYPES))
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.object_types),
      ),
    // SearchObject's several types have values of their own beside
    // SearchSource's scan types, so they are given as search_object_types and
    // handed on as the object_types that tool reads.
    search_object_types: z
      .array(z.string().trim().min(1))
      .min(1)
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.search_object_types),
      ),
    // SearchSource's objects have a shape of their own beside where_used's,
    // so they are given as source_objects and handed on as the objects that
    // tool reads.
    source_objects: z
      .array(
        searchSourceObject({
          object_type: FIELD_TEXTS.HandlerSystem.source_object_type,
          object_name: FIELD_TEXTS.HandlerSystem.source_object_name,
        }),
      )
      .min(1)
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.source_objects),
      ),
    exclude_comments: z
      .boolean()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.exclude_comments),
      ),
    max_hits_per_object: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.max_hits_per_object),
      ),
    max_hits: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.max_hits)),
    answer: z
      .enum(ANSWER_LEVELS)
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.answer)),
    version: z
      .enum(['active', 'inactive', 'workingArea'])
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.version)),
    object_name: z
      .string()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.object_name)),
    object_type: z
      .string()
      .optional()
      .describe(
        said(actions, {
          search_object: FIELD_TEXTS.HandlerSystem.search_object_type,
          where_used: `${FIELD_TEXTS.HandlerSystem.where_used_type.lead} ${FIELD_TEXTS.HandlerSystem.where_used_type.rest}`,
        }),
      ),
    container: z
      .enum(['program', 'function_group'])
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.container)),
    maxResults: z
      .number()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.maxResults)),
    detail: z
      .enum(DETAIL_LEVELS)
      .optional()
      .describe(
        said(actions, {
          search_source: FIELD_TEXTS.common.detail,
          search_object: FIELD_TEXTS.common.detail,
          where_used: FIELD_TEXTS.common.detail,
          package_tree: FIELD_TEXTS.common.detail,
          transports: FIELD_TEXTS.common.detail,
          atc_findings: FIELD_TEXTS.common.detail,
          atc_results: FIELD_TEXTS.common.detail,
          atc_result: FIELD_TEXTS.common.detail,
          keyword_documentation: FIELD_TEXTS.common.detail,
        }),
      ),
    objects: z
      .array(
        z.object({
          object_name: z
            .string()
            .describe(FIELD_TEXTS.HandlerSystem.object_name),
          object_type: z
            .string()
            .describe(FIELD_TEXTS.HandlerSystem.object_type),
          container: z
            .enum(['program', 'function_group'])
            .optional()
            .describe(FIELD_TEXTS.HandlerSystem.container),
        }),
      )
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.objects)),
    enable_all_types: z
      .boolean()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.enable_all_types),
      ),
    enable_only_types: z
      .array(z.string())
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.enable_only_types),
      ),
    disable_types: z
      .array(z.string())
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.disable_types),
      ),
    in_object: z
      .object({
        object_type: z
          .string()
          .trim()
          .min(1)
          .describe(FIELD_TEXTS.HandlerSystem.in_object_type),
        object_name: z
          .string()
          .trim()
          .min(1)
          .describe(FIELD_TEXTS.HandlerSystem.in_object_name),
      })
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.in_object)),
    object_identifiers: z
      .array(z.string().min(1))
      .min(1)
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.object_identifiers),
      ),
    package_name: z
      .string()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.package_name),
      ),
    package_names: z
      .array(z.string())
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.package_names),
      ),
    max_depth: z
      .number()
      .int()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.max_depth)),
    include_descriptions: z
      .boolean()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.include_descriptions),
      ),
    debug: z
      .boolean()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.debug)),
    user: z
      .string()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.user)),
    modifiable_only: z
      .boolean()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.modifiable_only),
      ),
    atc_objects: atc.objects
      .optional()
      .describe(
        said(actions, { atc_run: FIELD_TEXTS.HandlerSystem.atc_objects }),
      ),
    check_variant: atc.check_variant.describe(
      said(actions, { atc_run: FIELD_TEXTS.HandlerSystem.check_variant }),
    ),
    max_findings: atc.max_findings.describe(
      said(actions, { atc_run: FIELD_TEXTS.HandlerSystem.max_findings }),
    ),
    wait: z
      .boolean()
      .optional()
      .describe(said(actions, { atc_run: FIELD_TEXTS.HandlerSystem.wait })),
    run_id: READ_DEFINITIONS.GetATCRunStatus.inputSchema.shape.run_id
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.run_id)),
    worklist_id: z
      .string()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.worklist_id)),
    created_by: z
      .string()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.created_by)),
    central_only: z
      .boolean()
      .optional()
      .describe(
        said(actions, FIELD_TEXTS.HandlerSystem.by_action.central_only),
      ),
    age_min: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.age_min)),
    age_max: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.age_max)),
    display_id: z
      .string()
      .optional()
      .describe(said(actions, FIELD_TEXTS.HandlerSystem.by_action.display_id)),
  } as const;
}

/** A property of `HandlerSystem`. */
type SystemProperty = keyof ReturnType<typeof systemProperties>;

/**
 * What each action of `HandlerSystem` takes: exactly its full tool's
 * arguments, `background` the tool's own.
 */
export const COMPACT_SYSTEM_TAKES = takesOf<SystemProperty, SystemAction>()({
  every: ['background', 'action'],
  members: {
    search_source: [
      'query',
      'query2',
      'exclude',
      'packages',
      'source_objects',
      'include_subpackages',
      'object_filter',
      'object_types',
      'exclude_comments',
      'max_hits_per_object',
      'max_hits',
      'answer',
      'version',
      'detail',
    ],
    search_object: [
      'object_name',
      'object_type',
      'search_object_types',
      'maxResults',
      'detail',
    ],
    where_used: [
      'object_name',
      'object_type',
      'container',
      'objects',
      'enable_all_types',
      'enable_only_types',
      'disable_types',
      'in_object',
      'object_identifiers',
      'detail',
    ],
    package_tree: [
      'package_name',
      'package_names',
      'include_subpackages',
      'max_depth',
      'include_descriptions',
      'debug',
      'detail',
    ],
    transports: ['user', 'modifiable_only', 'detail'],
    atc_run: ['atc_objects', 'check_variant', 'max_findings', 'wait'],
    atc_status: ['run_id'],
    atc_findings: ['worklist_id', 'detail'],
    atc_results: ['created_by', 'central_only', 'age_min', 'age_max', 'detail'],
    atc_result: ['display_id', 'detail'],
    keyword_documentation: [
      'query',
      'topic',
      'topic_version',
      'language',
      'detail',
    ],
  },
});

/**
 * `HandlerSystem`'s input on `variant` with `actions`: one flat object,
 * `action` required, the properties no action of `actions` takes left out.
 */
export function compactSystemSchemaFor(
  variant: ProjectionVariant,
  actions: readonly SystemAction[],
  // Stated by every caller, `undefined` included: a default here would
  // turn the no-variant schema into the on-premise one.
  rules: ProjectionVariant | undefined,
) {
  const properties = systemProperties(variant, actions);
  const { background, ...taken } = offered(
    properties,
    COMPACT_SYSTEM_TAKES,
    actions,
  );
  const rule = actionTargetRule(rules);
  const inCall = z
    .object({ ...taken, action: properties.action })
    .superRefine(rule);
  // With the ATC run's actions alone left there is no read to run in the
  // background: the argument goes.
  if (actions.every(isAtcRun)) return withInCallSchema(inCall, inCall);
  return withInCallSchema(
    z
      .object({ background, ...taken, action: properties.action })
      .superRefine(rule),
    inCall,
  );
}

/**
 * Each action's arguments are its full tool's, checked by that tool's own
 * schema on `variant` (`SYSTEM_ACTION_TOOLS`; none: its own, the variant's
 * type lists unread): a refusal names the tool and says its words, at the
 * argument.
 */
function actionTargetRule(variant: ProjectionVariant | undefined) {
  return (
    args: ToolArgs & { readonly action: SystemAction },
    ctx: z.RefinementCtx,
  ): void => {
    const { action } = args;
    const misplaced = misplacedAtcArguments(args);
    for (const [name, message] of misplaced) {
      ctx.addIssue({ code: 'custom', message, path: [name] });
    }
    if (misplaced.length > 0) return;
    if (
      action === 'atc_status' &&
      (args.run_id === undefined ||
        (typeof args.run_id === 'string' && !stated(args.run_id)))
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'run_id is required: an atc_run without wait answers one',
        path: ['run_id'],
      });
      return;
    }
    if (action === 'atc_run' && args.atc_objects === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'atc_objects is required: the objects to check',
        path: ['atc_objects'],
      });
      return;
    }
    const given = systemTargetArgs(args);
    const definition: ToolDefinition =
      READ_DEFINITIONS[SYSTEM_ACTION_TOOLS[action]];
    const schema =
      variant === undefined
        ? definition.inputSchema
        : (definition.variants?.[variant].inputSchema ??
          definition.inputSchema);
    const parsed = schema.safeParse(given);
    if (parsed.success) return;
    for (const issue of parsed.error.issues) {
      ctx.addIssue({
        code: 'custom',
        message: `${definition.name}: ${issue.message}`,
        path:
          action === 'atc_run' && issue.path[0] === 'objects'
            ? ['atc_objects', ...issue.path.slice(1)]
            : action === 'search_object' && issue.path[0] === 'object_types'
              ? ['search_object_types', ...issue.path.slice(1)]
              : action === 'search_source' && issue.path[0] === 'objects'
                ? ['source_objects', ...issue.path.slice(1)]
                : issue.path,
      });
    }
  };
}

/** The arguments only an ATC run or its status read takes. */
const ATC_RUN_ARGUMENTS: readonly string[] = [
  ...COMPACT_SYSTEM_TAKES.members.atc_run,
  ...COMPACT_SYSTEM_TAKES.members.atc_status,
];

/**
 * The arguments an ATC run or its status read cannot use, those of theirs
 * given to another action, and a source search's or where-used's objects
 * given to the other action, each with the words refusing it. A
 * `false` asks for nothing, and neither answers at more than one level, so
 * `detail` terse passes.
 */
function misplacedAtcArguments(
  args: ToolArgs & { readonly action: SystemAction },
): ReadonlyArray<readonly [string, string]> {
  const { action } = args;
  const runs = isAtcRun(action);
  const taken: readonly string[] = [
    ...COMPACT_SYSTEM_TAKES.every,
    ...COMPACT_SYSTEM_TAKES.members[action],
  ];
  const misplaced: Array<readonly [string, string]> = [];
  for (const [name, value] of Object.entries(args)) {
    if (value === undefined || value === false || taken.includes(name)) {
      continue;
    }
    // A source search's objects and where-used's have shapes of their own:
    // each is refused where the other is meant, never handed on silently.
    const crossedObjects =
      (action === 'search_source' && name === 'objects') ||
      (action !== 'search_source' && name === 'source_objects');
    if (!runs && !crossedObjects && !ATC_RUN_ARGUMENTS.includes(name)) {
      continue;
    }
    if (name === 'detail') {
      if (value === 'terse') continue;
      misplaced.push([name, `action ${action} answers at detail terse alone`]);
      continue;
    }
    const instead =
      action === 'atc_run' && name === 'objects'
        ? ': its objects are given as atc_objects'
        : action === 'search_source' && name === 'objects'
          ? ': its objects are given as source_objects'
          : '';
    misplaced.push([
      name,
      `${name} is not an argument of action ${action}${instead}`,
    ]);
  }
  return misplaced;
}

/**
 * The arguments `args.action`'s full tool takes: the ATC run's objects have
 * a shape of their own, so they are given as `atc_objects` and handed on as
 * the `objects` that tool reads; a search's several types are given as
 * `search_object_types` and handed on as the `object_types` SearchObject
 * reads; a source search's objects are given as `source_objects` and handed
 * on as the `objects` SearchSource reads.
 */
export function systemTargetArgs(
  args: ToolArgs & { readonly action: SystemAction },
): ToolArgs {
  const {
    action,
    background: _background,
    atc_objects,
    search_object_types,
    source_objects,
    ...given
  } = args;
  if (action === 'atc_run') return { ...given, objects: atc_objects };
  if (action === 'search_source' && source_objects !== undefined) {
    return { ...given, objects: source_objects };
  }
  if (action === 'search_object' && search_object_types !== undefined) {
    return { ...given, object_types: search_object_types };
  }
  return given;
}

/** What each read gives, in the purpose's words. */
const SYSTEM_PAIRS: Readonly<Record<SystemAction, string>> =
  FIELD_TEXTS.HandlerSystem.system_pairs;

/**
 * `HandlerSystem`'s parts with `actions`: what its actions find and read,
 * in action words.
 */
export function handlerSystemParts(
  actions: readonly SystemAction[] = SYSTEM_ACTIONS,
): DescriptionParts {
  return {
    tag: 'read-only',
    purpose: pairsPurpose(actions.map((action) => SYSTEM_PAIRS[action])),
    notes: [
      ...(actions.every(isAtcRun) ? [] : [longRunning]),
      ...(actions.some(isAtcRun) ? [atcRunInCall] : []),
      ...(actions.includes('search_source') ? [searchSourceCost] : []),
    ],
  };
}

/** `HandlerSystem`'s description with `actions`, naming only those actions. */
export function handlerSystemDescription(
  actions: readonly SystemAction[] = SYSTEM_ACTIONS,
): string {
  return toolDescription(handlerSystemParts(actions));
}

/** `HandlerSystem`'s description with every action. */
export const HANDLER_SYSTEM_DESCRIPTION = handlerSystemDescription();

/**
 * `HandlerSystem`'s description, schema and members on `variant` with
 * `actions`: its members are the actions it offers.
 */
export function handlerSystemDefinitionFor(
  variant: ProjectionVariant,
  actions: readonly SystemAction[],
) {
  return {
    description: handlerSystemDescription(actions),
    ...outputSchemaField(compactSystemOutputSchema(actions)),
    inputSchema: compactSystemSchemaFor(variant, actions, variant),
    members: actions,
  };
}

/** `HandlerSystem`'s description and schema, per variant, every action. */
export function handlerSystemDefinition() {
  return {
    ...byVariant((variant) =>
      handlerSystemDefinitionFor(variant, SYSTEM_ACTIONS),
    ),
    // No variant stated: the targets' own schemas, their type lists unread.
    inputSchema: compactSystemSchemaFor('onprem', SYSTEM_ACTIONS, undefined),
  };
}

/** `HandlerGetData`'s `object_name`: the shared name (SC2), scoped where `sql_query` is offered beside it. */
const DATA_OBJECT_NAME = sharedString('object_name');

/**
 * `HandlerGetData`'s `background` (SC8): the shared lead and the read's tail.
 * The tool has no actions (spec §7), so the read is the tool itself.
 */
const DATA_BACKGROUND_FIELD = z
  .boolean()
  .optional()
  .describe(backgroundText({ read: ['HandlerGetData'] }, ['HandlerGetData']));

/** The properties of `HandlerGetData` beside its `sql_query`. */
function getDataProperties(sql: boolean) {
  return {
    object_name: DATA_OBJECT_NAME.schema
      .optional()
      .describe(
        `${sql ? FIELD_TEXTS.HandlerGetData.object_name_beside_sql : FIELD_TEXTS.HandlerGetData.object_name} ${DATA_OBJECT_NAME.textFor([])}`,
      ),
  };
}

/**
 * The row count: required, the consumer's, sent as given (#391). Measured on
 * the BTP ABAP environment (2026-11-27): SAP refuses 0, and 2147483646 is the
 * largest it accepts.
 */
const MAX_ROWS = {
  max_rows: z.number().describe(FIELD_TEXTS.HandlerGetData.max_rows),
};

/** `detail`, the data tools' own: how much of the rows' answer to return. */
const DATA_DETAIL = { detail: COMPACT_DETAIL_SHAPE.detail };

/** Rows of a table or CDS view, or of an SQL SELECT. */
/** What `HandlerGetData` reads: `sql_query` when stated, else `object_name`; one of them. */
function oneDataRead(
  args: { object_name?: string | undefined; sql_query?: string | undefined },
  ctx: z.RefinementCtx,
): void {
  if (!stated(args.sql_query) && !stated(args.object_name)) {
    ctx.addIssue({
      code: 'custom',
      message: 'object_name or sql_query is required',
      path: ['object_name'],
    });
  }
}

/** Rows of a table or CDS view, or of an SQL SELECT: the fields but `background`. */
const GET_DATA_FIELDS = {
  ...getDataProperties(true),
  sql_query: z
    .string()
    .optional()
    .describe(FIELD_TEXTS.HandlerGetData.sql_query),
  ...MAX_ROWS,
  ...DATA_DETAIL,
};

export const compactGetDataSchema = withInCallSchema(
  z
    .object({ background: DATA_BACKGROUND_FIELD, ...GET_DATA_FIELDS })
    .superRefine(oneDataRead),
  z.object(GET_DATA_FIELDS).superRefine(oneDataRead),
);

/** The table read alone: the fields but `background`. */
const GET_TABLE_DATA_FIELDS = {
  ...getDataProperties(false),
  ...MAX_ROWS,
  ...DATA_DETAIL,
};

/**
 * `HandlerGetData`'s description and schema: with `sql`, the table read and
 * `sql_query`; without, the table read alone, `sql_query` named nowhere.
 */
export function handlerGetDataDefinition(sql: boolean) {
  return sql
    ? handlerGetDataWithSqlDefinition()
    : handlerGetDataWithoutSqlDefinition();
}

/** `HandlerGetData` with `sql_query`: the definition's own statement. */
export function handlerGetDataWithSqlDefinition() {
  return {
    description: toolDescription({
      tag: 'read-only',
      purpose: purpose(
        'Reads the data of an ABAP database table or CDS view, or the data an ABAP SQL SELECT selects, up to the number of records asked.',
      ),
      notes: [longRunning],
    }),
    inputSchema: compactGetDataSchema,
  };
}

/** Only the explicit `HandlerGetData.sql` action was granted. */
export function handlerGetDataSqlOnlyDefinition() {
  const schema = z.object({
    sql_query: requiredText('sql_query is required').describe(
      FIELD_TEXTS.HandlerGetData.sql_only_query,
    ),
    ...MAX_ROWS,
    ...DATA_DETAIL,
  });
  return {
    description: toolDescription({
      tag: 'read-only',
      purpose: purpose('Reads rows selected by an ABAP SQL SELECT.'),
      notes: [longRunning],
    }),
    inputSchema: withInCallSchema(
      schema.extend({ background: DATA_BACKGROUND_FIELD }),
      schema,
    ),
  };
}

/** `HandlerGetData` without `sql_query`: the table read alone. */
export function handlerGetDataWithoutSqlDefinition() {
  return {
    description: toolDescription({
      tag: 'read-only',
      purpose: purpose(
        'Reads the data of an ABAP database table or CDS view, up to the number of records asked.',
      ),
      notes: [longRunning],
    }),
    inputSchema: withInCallSchema(
      z
        .object({
          background: DATA_BACKGROUND_FIELD,
          ...GET_TABLE_DATA_FIELDS,
        })
        .superRefine(oneDataRead),
      z.object(GET_TABLE_DATA_FIELDS).superRefine(oneDataRead),
    ),
  };
}
