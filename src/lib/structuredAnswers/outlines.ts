import * as z from 'zod';
import { cutSource } from '../handlers/sourceRange';
import type { AnswerObject } from '../json';
import { SOURCE_PART_TYPES } from '../sourceParts/schema';
import { shortRefsOf } from '../sourceParts/shortRefs';
import { sourceHash } from '../sourceParts/sourceHash';
import type {
  InterfaceAnswer,
  OutlineElement,
  SourceObject,
  SourceOutline,
} from '../sourceParts/types';
import { identity, listingStructure, recordTotals } from './listings';
import {
  answerArm,
  answerEnvelope,
  Count,
  ErrorArm,
  ItemError,
  Line,
  MediumTextArm,
  ObjectRecord,
  RawDocumentArm,
  RecordFields,
  SourcePart,
  TerseTextArm,
  Totals,
} from './schemas';
import {
  ExpandedSourcePart,
  FullAddressSchema,
  LocatedSourcePart,
  locatedError,
  SharesSchema,
  Version,
} from './sources';

const Point = z.object({ line: Line, column: Count });
const Link = z.object({
  rel: z.string(),
  source: z.string(),
  start: Point.optional(),
  end: Point.optional().describe('Exclusive end position.'),
  fragment: z.string().optional(),
  type: z.string().optional(),
});
const ElementFields = {
  ...RecordFields,
  type: z.string(),
  name: z.string(),
  scope: z.array(z.string()).describe('Enclosing names, outermost first.'),
  include: z.string().optional(),
};
export const StandardElement = z.object({
  ...ElementFields,
  definition: Link.optional(),
  links: z.array(Link).optional(),
  visibility: z.string().optional(),
  level: z.string().optional(),
  clif_name: z.string().optional(),
  description: z.string().optional(),
  constant: z.literal(true).optional(),
  read_only: z.literal(true).optional(),
  final: z.literal(true).optional(),
});
/**
 * An element of the `parts` view: what its text carries — its type, name and
 * scope name it; no record identity beside them (the identity would repeat
 * its type and name, and its parent its scope).
 */
export const OutlinePartElement = z.object({
  type: z.string(),
  name: z.string(),
  scope: ElementFields.scope,
  include: z.string(),
  readable: z.boolean(),
  first_line: Line.optional(),
  last_line: Line.optional(),
  informational: z.string().optional(),
  address: FullAddressSchema.optional(),
  ref: z.string().optional(),
  interface: Count.optional(),
});
/**
 * An element of the `index` view, as its text carries it: its include as the
 * index into `includes`; its scope only when it has one; `readable: false`
 * only when it cannot be read; its `ref` (else its address) only when its
 * type and name do not name it alone.
 */
const IndexElement = z.object({
  type: z.string(),
  name: z.string(),
  scope: z.array(z.string()).optional(),
  include: Count.describe('Index into includes.'),
  first_line: Line.optional(),
  last_line: Line.optional(),
  readable: z.literal(false).optional(),
  informational: z.string().optional(),
  ref: z.string().optional(),
  address: FullAddressSchema.optional(),
});
/** An element with its record identity, which its totals count. */
const OutlinePartRecord = OutlinePartElement.extend(RecordFields);
const Interface = SourcePart.extend({
  id: Count,
  kind: z.enum(['statement', 'definition']),
  shares: SharesSchema.optional(),
});
/**
 * An include a `parts` view read for its `source_of` parts, once: its
 * address, the `etag` SAP sent with it where it sent one, and its whole text
 * with LF line ends, as a whole source read answers it.
 */
export const IncludeText = z.object({
  include: z.string(),
  etag: z.string().optional(),
  text: z.string(),
});
const Header = {
  object: ObjectRecord.extend({
    object_type: z.enum(SOURCE_PART_TYPES).exclude(['FUGR/FF']),
  }),
  version: Version,
  totals: Totals,
  errors: z.array(ItemError),
};
const StandardData = z.object({
  ...Header,
  view: z.literal('standard'),
  items: z.array(StandardElement),
});
export const GetObjectOutlineSchema = answerEnvelope(
  z.union([
    MediumTextArm,
    answerArm(StandardData).extend({ detail: z.literal('full') }),
    RawDocumentArm.extend({ detail: z.literal('raw') }),
    answerArm(
      z.object({
        ...Header,
        view: z.literal('kinds'),
        kinds: z.array(z.object({ type: z.string(), count: Count })),
        includes: z.array(z.object({ include: z.string(), count: Count })),
      }),
    ),
    answerArm(
      z.object({
        ...Header,
        view: z.literal('parts'),
        elements: z.array(OutlinePartElement),
        interfaces: z.array(Interface),
        parts: z
          .array(
            z.discriminatedUnion('kind', [
              LocatedSourcePart,
              ExpandedSourcePart,
            ]),
          )
          .optional()
          .describe('With source_of: target_index is the index in elements.'),
        part_errors: z.array(ItemError).optional(),
        include_texts: z
          .array(IncludeText)
          .optional()
          .describe(
            'With source_of: each include the parts were read from, once, its whole text.',
          ),
        source_refused: ItemError.optional().describe(
          'With source_of, in place of parts: why no source was read.',
        ),
      }),
    ),
    answerArm(
      z.object({
        ...Header,
        view: z.literal('index'),
        offset: Count,
        next_offset: Count.optional(),
        read_with: z.string().describe('How an element is read.'),
        includes: z
          .array(z.string())
          .describe('The includes of the window, each once.'),
        elements: z.array(IndexElement),
      }),
    ),
    ErrorArm,
    TerseTextArm,
  ]),
);

export function outlineStructure(data: AnswerObject) {
  return listingStructure({ answer: { kind: 'answer', data } });
}

export function outlineElements(
  object: SourceObject,
  outline: SourceOutline,
  kept: readonly OutlineElement[],
  interfaces?: InterfaceAnswer,
) {
  const target = identity(object.type, object.name);
  const byIndex = new Map(
    interfaces?.elements.map((each) => [each.index, each]),
  );
  const errors: ItemError[] = [];
  const refOf = shortRefsOf(outline);
  // Scope names alone may not uniquely resolve an enclosing element.
  const typesByScope = new Map<string, Set<string>>();
  for (const element of outline.elements) {
    const key = JSON.stringify([...element.scope, element.name]);
    const types = typesByScope.get(key) ?? new Set<string>();
    types.add(element.type);
    typesByScope.set(key, types);
  }
  const records = kept.map(
    (element, index): z.infer<typeof OutlinePartRecord> => {
      const isRoot =
        element.scope.length === 0 &&
        element.type === object.type &&
        element.name === object.name;
      const parentName = element.scope.at(-1);
      const parentTypes = typesByScope.get(JSON.stringify(element.scope));
      const parent = isRoot
        ? null
        : parentName === undefined ||
            (element.scope.length === 1 && parentName === object.name)
          ? identity(object.type, object.name)
          : identity(
              parentTypes?.size === 1 ? [...parentTypes][0] : undefined,
              parentName,
            );
      const entry = byIndex.get(index);
      const resolved = entry?.address;
      if (resolved !== undefined && resolved.kind !== 'ok') {
        errors.push(
          locatedError(
            resolved,
            { ...target, target_index: index },
            {
              element_index: index,
              interface: entry?.entry,
              address:
                element.address === undefined
                  ? undefined
                  : { ...element.address },
              ref: refOf(element),
            },
          ),
        );
      }
      const address =
        resolved?.kind === 'ok' ? resolved.value.address : element.address;
      return {
        ...identity(element.type, element.name),
        parent,
        role: isRoot || element.name === '' ? 'container' : 'result',
        type: element.type,
        name: element.name,
        scope: [...element.scope],
        include: element.include,
        readable: element.readable,
        first_line: element.lines?.first,
        last_line: element.lines?.last,
        informational: element.informational?.reason,
        address:
          address === undefined
            ? undefined
            : { ...address, scope: [...address.scope] },
        ref: refOf(element),
        interface: entry?.entry,
      };
    },
  );
  const definitions: z.infer<typeof Interface>[] = [];
  for (const entry of interfaces?.entries ?? []) {
    const value = entry.interface;
    if (value.kind !== 'ok') {
      errors.push(
        locatedError(value, target, {
          interface: entry.id,
          element_indices: (interfaces?.elements ?? [])
            .filter((e) => e.entry === entry.id)
            .map((e) => e.index),
        }),
      );
      continue;
    }
    const read = value.value;
    if (read.kind === 'statement') {
      definitions.push({
        id: entry.id,
        kind: 'statement',
        include: read.include,
        first_line: read.firstLine,
        last_line: read.lastLine,
        text: read.text,
        source_hash: null,
      });
    } else {
      const part = read.part;
      const cut = cutSource(part.text, {
        start: part.firstLine,
        end: part.lastLine,
      });
      definitions.push({
        id: entry.id,
        kind: 'definition',
        include: part.include,
        first_line: part.firstLine,
        last_line: part.lastLine,
        text: cut instanceof Error ? '' : cut.text,
        source_hash: sourceHash(part.text),
        shares: part.shares,
      });
    }
  }
  return {
    elements: records.map(
      ({
        object_type: _type,
        object_name: _name,
        package: _package,
        parent: _parent,
        role: _role,
        ...element
      }): z.infer<typeof OutlinePartElement> => element,
    ),
    errors,
    interfaces: definitions,
    totals: recordTotals(records),
  };
}
