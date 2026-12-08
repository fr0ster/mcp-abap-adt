import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import {
  type AnswerObject,
  type AnswerValue,
  isAnswerList,
  isAnswerObject,
  type JsonObject,
  type JsonValue,
} from '../json';
import { type NodeLevel, nodeItemsOf } from '../strategies/packageWalk';
import {
  answerArm,
  answerEnvelope,
  ErrorArm,
  ItemError,
  Parent,
  RawDocumentArm,
  RawResponsesArm,
  RecordFields,
  Totals,
} from './schemas';

const ListingFields = {
  totals: Totals,
  errors: z.array(ItemError),
};
const DescribedFields = {
  ...RecordFields,
  description: z.string().optional(),
};
const NodeFields = {
  ...DescribedFields,
  not_loaded: z
    .literal(true)
    .optional()
    .describe('A node SAP could not load, not a repository object.'),
};
export const PackageRecord = z.object({
  ...NodeFields,
  kind: z.string().optional(),
  is_package: z.boolean(),
});
export const PackagePart = z.object({
  package_name: z.string().describe('Requested root package.'),
  items: z.array(PackageRecord),
  ...ListingFields,
});
const Level = z.enum(['terse', 'medium', 'full']);
const PackageData = z.object({
  packages: z.array(PackagePart),
  errors: z.array(ItemError),
  include_subpackages: z.boolean().optional(),
  max_depth: z.number().optional(),
  include_descriptions: z.boolean().optional(),
});
const AssembledRaw = RawResponsesArm.extend({ detail: z.literal('raw') });
export const PackageContentsSchema = answerEnvelope(
  z.discriminatedUnion('kind', [
    answerArm(PackageData).extend({ detail: Level }),
    AssembledRaw,
    ErrorArm,
  ]),
);
const Snippet = z.object({
  uri: z
    .string()
    .describe('Snippet address including its position as received.'),
  content: z.string().describe('Original snippet text.'),
  matches: z
    .string()
    .optional()
    .describe('Match positions and grades as received.'),
});
export const WhereUsedRecord = z.object({
  ...RecordFields,
  reference_uri: z
    .string()
    .optional()
    .describe('Original reference address, including any element fragment.'),
  reference_name: z
    .string()
    .optional()
    .describe(
      'Name on the original reference when different from the resolved using object.',
    ),
  reference_type: z
    .string()
    .optional()
    .describe(
      'Type on the original reference when different from the resolved using object.',
    ),
  parent_uri: z
    .string()
    .optional()
    .describe('Immediate parent address on the original reference.'),
  parent_type: z.string().optional(),
  parent_name: z.string().optional(),
  parent_package: z.string().optional(),
  element: z.string().optional(),
  responsible: z.string().optional(),
  usage_information: z
    .string()
    .optional()
    .describe(
      'Usage attribute as received; presence, including an empty value, marks a usage.',
    ),
  object_identifier: z
    .string()
    .optional()
    .describe('Reference identifier used for the snippet read.'),
  code: z.string().optional(),
  snippet: Snippet.optional(),
  snippets: z.array(Snippet).optional(),
  snippets_absent: z
    .literal(true)
    .optional()
    .describe('SAP omitted the requested reference from its snippet response.'),
});
export const WhereUsedQuery = z.object({
  target: Parent,
  container: z.enum(['program', 'function_group']).optional(),
  in_object: Parent.optional(),
  items: z.array(WhereUsedRecord),
  ...ListingFields,
  result_description: z.string().optional(),
  enable_all_types: z.boolean().optional(),
  enable_only_types: z.array(z.string()).optional(),
  disable_types: z.array(z.string()).optional(),
});
export const WhereUsedSchema = answerEnvelope(
  z.discriminatedUnion('kind', [
    answerArm(
      z.object({
        queries: z.array(WhereUsedQuery),
        errors: z.array(ItemError),
      }),
    ).extend({ detail: Level }),
    AssembledRaw,
    ErrorArm,
  ]),
);
const SearchData = z.object({
  query: z.object({
    object_name: z.string(),
    object_type: z.string().optional(),
    maxResults: z.number().optional(),
  }),
  items: z.array(z.object({ ...DescribedFields, description: z.string() })),
  ...ListingFields,
});
export const SearchObjectSchema = answerEnvelope(
  z.union([
    answerArm(SearchData).extend({ detail: z.literal('terse') }),
    answerArm(
      SearchData.extend({
        document: z
          .json()
          .describe(
            'Whole parsed document, or the original text when not parsed.',
          ),
      }),
    ).extend({
      detail: z.enum(['medium', 'full']),
    }),
    RawDocumentArm.extend({ detail: z.literal('raw') }),
    ErrorArm,
  ]),
);
const NodeListingData = z.object({
  parent: Parent,
  node_id: z
    .string()
    .describe('Requested repository node ID, not an object name.'),
  note: z.string().optional(),
  items: z.array(
    z.object({
      ...NodeFields,
      node_id: z
        .string()
        .optional()
        .describe('Child repository node ID, where supplied.'),
    }),
  ),
  ...ListingFields,
});
export const ObjectsByTypeSchema = answerEnvelope(
  z.discriminatedUnion('kind', [answerArm(NodeListingData), ErrorArm]),
);
export const NodeStructureSchema = answerEnvelope(
  z.discriminatedUnion('kind', [
    answerArm(NodeListingData.extend({ blank: z.string().optional() })).extend({
      detail: Level,
    }),
    AssembledRaw,
    ErrorArm,
  ]),
);

/** Both node readers project the actual level; only their empty-body policies differ. */
export function nodeListing(
  level: NodeLevel,
  options: {
    parent: z.infer<typeof Parent> & { object_type: AdtTypeCode | null };
    nodeId: string;
    descriptions: boolean;
    inconclusiveEmpty?: boolean;
    blank?: string | undefined;
    detail?: 'terse' | 'medium' | 'full';
  },
): JsonObject {
  const { parent, nodeId, descriptions, inconclusiveEmpty, blank, detail } =
    options;
  const owner =
    parent.object_type === 'DEVC/K'
      ? (parent.object_name ?? undefined)
      : undefined;
  const items = [
    ...nodeItemsOf(level).map((o) => ({
      ...identity(o.type, o.name, owner),
      parent,
      role: 'result' as const,
      uri: o.uri,
      tech_name: o.techName,
      description: descriptions ? o.description : undefined,
    })),
    ...(level.notLoaded ?? []).map(() => ({
      ...identity(undefined, undefined, owner),
      parent,
      role: 'container' as const,
      not_loaded: true as const,
    })),
    ...level.childNodes.map((n) => ({
      ...identity(n.type ?? n.unknownType, undefined, owner),
      parent,
      role: 'container' as const,
      node_id: n.nodeId,
    })),
  ];
  return listingStructure({
    answer: {
      kind: 'answer',
      detail,
      data: {
        parent,
        node_id: nodeId,
        items,
        totals: {
          ...recordTotals(items),
          not_loaded: level.notLoaded?.length ?? 0,
        },
        errors: [],
        blank,
        note:
          inconclusiveEmpty && items.length === 0
            ? 'SAP returned no entries; cannot tell whether this node_id exists or is empty.'
            : undefined,
      },
    },
  });
}
/** Remove absent fields from the typed projection, not from a rendered answer. */
export function listingStructure(value: AnswerObject): JsonObject {
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, member]) =>
      member === undefined ? [] : [[key, listingValue(member)]],
    ),
  );
}

export function identity<T extends string = string>(
  type?: T,
  name?: string,
  owner?: string,
): z.infer<typeof Parent> & { object_type: T | null } {
  return {
    object_type: type || null,
    object_name: name || null,
    package: owner || null,
  };
}

export function recordTotals(
  items: readonly { role: 'result' | 'container' }[],
): z.infer<typeof Totals> {
  const results = items.filter((item) => item.role === 'result').length;
  return { items: results, containers: items.length - results };
}

function listingValue(value: AnswerValue): JsonValue {
  if (isAnswerList(value)) return value.map(listingValue);
  if (isAnswerObject(value)) return listingStructure(value);
  if (value === undefined) throw new Error('Absent listing array entry');
  return value;
}
