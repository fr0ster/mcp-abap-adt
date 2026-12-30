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
  MediumTextArm,
  Parent,
  RawDocumentArm,
  RawResponsesArm,
  RecordFields,
  TerseTextArm,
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
/**
 * The typed level: `terse` and `medium` answer their text (`TerseTextArm`,
 * `MediumTextArm`); `full` the whole reading.
 */
const Level = z.literal('full');
const PackageData = z.object({
  packages: z.array(PackagePart),
  errors: z.array(ItemError),
  include_subpackages: z.boolean().optional(),
  max_depth: z.number().optional(),
  include_descriptions: z.boolean().optional(),
});
const AssembledRaw = RawResponsesArm.extend({ detail: z.literal('raw') });
export const PackageContentsSchema = answerEnvelope(
  z.union([
    answerArm(PackageData).extend({ detail: Level }),
    AssembledRaw,
    ErrorArm,
    TerseTextArm,
    MediumTextArm,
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
  snippets: z
    .array(Snippet)
    .optional()
    .describe('Empty when SAP answered the reference with no line.'),
  snippets_absent: z
    .literal(true)
    .optional()
    .describe('SAP omitted the requested reference from its snippet response.'),
  snippets_refused: z
    .string()
    .optional()
    .describe("SAP's error for this reference's own snippet read."),
});
export const WhereUsedQuery = z.object({
  not_answered: z
    .string()
    .optional()
    .describe(
      'Where SAP keeps no where-used list for the object: the count is then no answer about its users.',
    ),
  target: Parent,
  container: z.enum(['program', 'function_group']).optional(),
  in_object: Parent.optional(),
  items: z.array(WhereUsedRecord),
  ...ListingFields,
  result_description: z.string().optional(),
  next: z
    .string()
    .optional()
    .describe(
      'Where a function module has no usage listed: what reads its callers, with its args.',
    ),
  enable_all_types: z.boolean().optional(),
  enable_only_types: z.array(z.string()).optional(),
  disable_types: z.array(z.string()).optional(),
});
export const WhereUsedSchema = answerEnvelope(
  z.union([
    answerArm(
      z.object({
        queries: z.array(WhereUsedQuery),
        errors: z.array(ItemError),
      }),
    ).extend({ detail: Level }),
    AssembledRaw,
    ErrorArm,
    TerseTextArm,
    MediumTextArm,
  ]),
);
const SearchData = z.object({
  query: z.object({
    object_name: z.string(),
    object_type: z.string().optional(),
    object_types: z.array(z.string()).optional(),
    maxResults: z.number().optional(),
  }),
  items: z.array(z.object({ ...DescribedFields, description: z.string() })),
  ...ListingFields,
});
export const SearchObjectSchema = answerEnvelope(
  z.union([
    TerseTextArm,
    MediumTextArm,
    answerArm(SearchData).extend({ detail: Level }),
    RawDocumentArm.extend({ detail: z.literal('raw') }),
    // Several types at raw: each type's document as SAP sent it.
    z.object({
      kind: z.literal('raw'),
      detail: z.literal('raw'),
      data: z.object({
        documents: z.array(
          z.object({ object_type: z.string(), document: z.string() }),
        ),
      }),
    }),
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
/** GetObjectsByType answers its terse list alone: its text (`TerseTextArm`). */
export const ObjectsByTypeSchema = answerEnvelope(
  z.union([TerseTextArm, ErrorArm]),
);
export const NodeStructureSchema = answerEnvelope(
  z.union([
    answerArm(NodeListingData.extend({ blank: z.string().optional() })).extend({
      detail: Level,
    }),
    AssembledRaw,
    ErrorArm,
    TerseTextArm,
    MediumTextArm,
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
    detail?: 'medium' | 'full';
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

/** A record as its totals read it: its role alone. */
interface RoleRecord {
  readonly role: 'result' | 'container';
}

/** A record whose object is counted: its role, its type and its uri where it has one. */
interface IdentifiedRecord extends RoleRecord {
  readonly object_type: string | null;
  readonly uri?: string | undefined;
}

/**
 * `recordTotals`' option to count the distinct objects of the result
 * records, stated by the listing that asks for it (where-used, search,
 * package contents) — never inferred from the records.
 */
export interface CountObjects {
  readonly objects: true;
}

/** The totals of a listing that counts objects: every count present. */
export type ObjectTotals = Totals & {
  readonly [K in
    | 'usage_rows'
    | 'objects'
    | 'unidentified'
    | 'by_type']-?: NonNullable<Totals[K]>;
};

/** The record and container counts of `items`. */
export function recordTotals(items: readonly RoleRecord[]): Totals;
/**
 * The same, with the distinct objects of the result records counted (see
 * {@link objectCounts}): its records must declare a `uri` field.
 */
export function recordTotals<T extends IdentifiedRecord>(
  items: readonly T[],
  count: 'uri' extends keyof T ? CountObjects : never,
): ObjectTotals;
export function recordTotals(
  ...[items, count]:
    | [items: readonly RoleRecord[], count?: undefined]
    | [items: readonly IdentifiedRecord[], count: CountObjects]
): Totals {
  const results = items.filter((item) => item.role === 'result').length;
  const totals = { items: results, containers: items.length - results };
  return count === undefined ? totals : { ...totals, ...objectCounts(items) };
}

/** The counts of one group of result records, while they are counted. */
type Tally = { objects: number; usage_rows: number; unidentified: number };

/**
 * The distinct objects of the result records: an object is told apart by
 * its `uri` alone (never by its name or package), and counted under the
 * type of its first record; a record without a uri is `unidentified`,
 * never an object. `by_type` by real ADT type code, sorted; `untyped` for
 * records whose `object_type` is null, present only when there is one.
 * Every record counts once in `usage_rows`, so the groups add up to the
 * top-level counts.
 */
function objectCounts(
  items: readonly IdentifiedRecord[],
): Pick<ObjectTotals, 'usage_rows' | 'objects' | 'unidentified' | 'by_type'> &
  Pick<Totals, 'untyped'> {
  const seen = new Set<string>();
  const typed = new Map<string, Tally>();
  let untyped: Tally | undefined;
  const all: Tally = { objects: 0, usage_rows: 0, unidentified: 0 };
  for (const item of items) {
    if (item.role !== 'result') continue;
    let tally: Tally;
    if (item.object_type === null) {
      untyped ??= { objects: 0, usage_rows: 0, unidentified: 0 };
      tally = untyped;
    } else {
      const known = typed.get(item.object_type);
      tally = known ?? { objects: 0, usage_rows: 0, unidentified: 0 };
      if (known === undefined) typed.set(item.object_type, tally);
    }
    tally.usage_rows += 1;
    all.usage_rows += 1;
    if (item.uri === undefined || item.uri === '') {
      tally.unidentified += 1;
      all.unidentified += 1;
    } else if (!seen.has(item.uri)) {
      seen.add(item.uri);
      tally.objects += 1;
      all.objects += 1;
    }
  }
  const types = [...typed.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return {
    usage_rows: all.usage_rows,
    objects: all.objects,
    unidentified: all.unidentified,
    by_type: Object.fromEntries(
      types.flatMap((type) => {
        const tally = typed.get(type);
        return tally === undefined ? [] : [[type, { ...tally }]];
      }),
    ),
    untyped: untyped === undefined ? undefined : { ...untyped },
  };
}

function listingValue(value: AnswerValue): JsonValue {
  if (isAnswerList(value)) return value.map(listingValue);
  if (isAnswerObject(value)) return listingStructure(value);
  if (value === undefined) throw new Error('Absent listing array entry');
  return value;
}
