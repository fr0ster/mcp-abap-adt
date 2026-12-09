/**
 * A tool's `listing`: what its terse answer writes when that answer is a
 * listing, as plain data — the head lines, a tree's root row and the lists,
 * each list with its columns, its marks and its items' own lists.
 *
 * The data is projected (`terseListing`) from the very schemas and head
 * shapes the tool's writer is given (`./listing`), never written a second
 * time by hand: what a tool declares is what its writer writes. It holds no
 * function, and a list that holds itself again (a tree's children) is
 * stated once and then named (`repeat`), so the data is finite and
 * survives JSON as it is.
 */

import type { HeadShape, KindShape, ListShape } from './listing';

/** A head line, `# label value`: its label, and what its value tells. */
export interface ListingHead {
  readonly label: string;
  readonly about: string;
}

/** A column of a row: its name in the header, and what its cell tells. */
export interface ListingColumn {
  readonly name: string;
  readonly about?: string;
}

/** A kind of item a list leaves out of its rows, and why. */
export interface ListingOmission {
  readonly kind: string;
  readonly reason: string;
}

/** What every list states: the member of the answer it writes, and what it holds. */
interface ListingListBase {
  /** The member of the reading the list is written from. */
  readonly list: string;
  /** What the list holds, in domain words. */
  readonly about?: string;
}

/**
 * A list written as rows, one per item (`rows`), or one object written as
 * one row, a tree's root (`node`); each item's own lists follow its row.
 */
export interface ListingRows extends ListingListBase {
  readonly kind: 'rows' | 'node';
  /** The columns, in order: the header names them where one is written. */
  readonly columns: readonly ListingColumn[];
  /** Set when each answer names its own columns: what they are. */
  readonly columnsFrom?: string;
  /** The labels of the head lines it writes: its heading's and its groups'. */
  readonly heads: readonly string[];
  /** Whether each row is indented by its depth in a tree. */
  readonly tree: boolean;
  /** The kinds of item written as no row. */
  readonly omitted: readonly ListingOmission[];
  /** Each item's own lists, after its row. */
  readonly lists: readonly ListingList[];
}

/** One line per item, `# mark cell…`: the item's words as cells. */
export interface ListingMarks extends ListingListBase {
  readonly kind: 'marks';
  readonly mark: string;
}

/** One line per item, `# mark JSON`: the item whole as one JSON cell. */
export interface ListingWholeMarks extends ListingListBase {
  readonly kind: 'whole-marks';
  readonly mark: string;
}

/** One head line per item, written as the item states it. */
export interface ListingHeadLines extends ListingListBase {
  readonly kind: 'heads';
  /** The head lines an item may be. */
  readonly heads: readonly ListingHead[];
}

/** A list the answer leaves out whole, and why. */
export interface ListingOmitted extends ListingListBase {
  readonly kind: 'omitted';
  readonly reason: string;
}

/** One `- label` line per item, indented by its depth; its own lists one level deeper. */
export interface ListingBullets extends ListingListBase {
  readonly kind: 'bullets';
  readonly lists: readonly ListingList[];
}

/** One object whose own lists are written at the depth of its holder. */
export interface ListingWithin extends ListingListBase {
  readonly kind: 'within';
  readonly lists: readonly ListingList[];
}

/** Per item, its head or mark lines, then its own lists. */
export interface ListingSections extends ListingListBase {
  readonly kind: 'sections';
  /** The head and mark lines a section may open with. */
  readonly heads: readonly ListingHead[];
  readonly lists: readonly ListingList[];
}

/** Items of several kinds, each written as its kind states. */
export interface ListingKinds extends ListingListBase {
  readonly kind: 'kinds';
  /** The member of an item that names its kind. */
  readonly discriminant: string;
  /** The header written once before the first item, where one is. */
  readonly header?: readonly string[];
  readonly kinds: readonly ListingKind[];
}

/** Per item, its listing: written by one of the lists stated, a tree's root row first. */
export interface ListingParts extends ListingListBase {
  readonly kind: 'parts';
  /** The member of an item its listing is written from, where it is not the item itself. */
  readonly member?: string;
  /** The head lines a part may open with, its listing's included. */
  readonly heads: readonly ListingHead[];
  readonly lists: readonly ListingList[];
}

/** A list written as the enclosing list `repeats` is: one level deeper in a tree. */
export interface ListingRepeat extends ListingListBase {
  readonly kind: 'repeat';
  /** The nearest enclosing list of this name, whose shape this list repeats. */
  readonly repeats: string;
}

/** One list of a listing, as written. */
export type ListingList =
  | ListingRows
  | ListingMarks
  | ListingWholeMarks
  | ListingHeadLines
  | ListingOmitted
  | ListingBullets
  | ListingWithin
  | ListingSections
  | ListingKinds
  | ListingParts
  | ListingRepeat;

/** How one kind of item of a `kinds` list is written: its discriminant's value, and its form. */
export type ListingKind =
  | {
      readonly value: string;
      readonly written: 'row';
      readonly columns: readonly ListingColumn[];
      readonly lists: readonly ListingList[];
    }
  | {
      readonly value: string;
      readonly written: 'omitted';
      readonly reason: string;
    }
  | { readonly value: string; readonly written: 'mark'; readonly mark: string }
  | {
      readonly value: string;
      readonly written: 'section';
      /** The head lines a section of this kind may open with. */
      readonly heads: readonly ListingHead[];
      readonly lists: readonly ListingList[];
    };

/**
 * What a terse listing writes, in order: its head lines, a fixed title
 * line, a tree's root row, then its lists.
 */
export interface TerseListing {
  /** The head lines it may open with, each written when its value is there. */
  readonly heads: readonly ListingHead[];
  /** A fixed line written after the heads. */
  readonly title?: string;
  /** The one line the answer is, instead, when it holds no item. */
  readonly empty?: string;
  /** The columns of a tree's root row, the object read itself. */
  readonly root?: readonly ListingColumn[];
  readonly lists: readonly ListingList[];
}

/**
 * An argument a mode is selected by:
 * - `equals`: its value; an argument left out holds the value it defaults
 *   to at the terse level;
 * - `given`: whether the call passes it at all, whatever its value;
 * - `stated`: whether it holds a value: a non-empty list, or a string that
 *   is not blank (`[]`, `''` and an absent argument are not stated).
 */
export type ArgumentSelector =
  | { readonly argument: string; readonly equals: string | boolean }
  | { readonly argument: string; readonly given: boolean }
  | { readonly argument: string; readonly stated: boolean };

/** One listing a tool writes, and the arguments that select it: every selector holds. */
export interface ListingMode {
  readonly when: readonly ArgumentSelector[];
  readonly listing: TerseListing;
}

/**
 * The listing of a tool's terse answer: one mode with no selector, or one
 * per value of the arguments that select it.
 */
export interface ToolListing {
  readonly modes: readonly ListingMode[];
}

/**
 * What a terse listing is declared from: the head shapes, and the schemas
 * (`RowSchemas`) and root its writer is given.
 */
export interface ListingDeclaration {
  readonly heads: readonly HeadShape[];
  readonly lists: { readonly [list: string]: { readonly shape: ListShape } };
  readonly root?:
    | {
        readonly columns: readonly {
          readonly name: string;
          readonly means?: string | undefined;
        }[];
      }
    | undefined;
  readonly title?: string | undefined;
  readonly empty?: string | undefined;
}

/** A head shape as data. */
function headOf(shape: HeadShape): ListingHead {
  return { label: shape.label, about: shape.about };
}

/** A column's name and what its cell tells, as data. */
function columnOf(name: string, about: string | undefined): ListingColumn {
  return about === undefined ? { name } : { name, about };
}

/** The columns of a shape, as data. */
function columnsOf(
  names: readonly string[],
  means: readonly (string | undefined)[],
): ListingColumn[] {
  return names.map((name, index) => columnOf(name, means[index]));
}

/**
 * The lists of `shapes` as data. `enclosing` holds the shapes met on the
 * way down: one met again is a list repeating that one, stated by name.
 */
function listsOf(
  shapes: readonly ListShape[],
  enclosing: readonly ListShape[],
): ListingList[] {
  return shapes.map((shape) => listOf(shape, enclosing));
}

/** One list as data. */
function listOf(
  shape: ListShape,
  enclosing: readonly ListShape[],
): ListingList {
  const base = {
    list: shape.list,
    ...(shape.about === undefined ? {} : { about: shape.about }),
  };
  if (enclosing.includes(shape)) {
    return { ...base, kind: 'repeat', repeats: shape.list };
  }
  const inner = [...enclosing, shape];
  switch (shape.kind) {
    case 'rows':
    case 'node':
      return {
        ...base,
        kind: shape.kind,
        columns: columnsOf(shape.columns, shape.means),
        ...(shape.columnsFrom === undefined
          ? {}
          : { columnsFrom: shape.columnsFrom }),
        heads: [...shape.heads],
        tree: shape.tree,
        omitted: Object.entries(shape.omits).map(([kind, reason]) => ({
          kind,
          reason,
        })),
        lists: listsOf(shape.lists(), inner),
      };
    case 'marks':
    case 'whole-marks':
      return { ...base, kind: shape.kind, mark: shape.mark };
    case 'heads':
      return { ...base, kind: 'heads', heads: shape.heads.map(headOf) };
    case 'omitted':
      return { ...base, kind: 'omitted', reason: shape.reason };
    case 'bullets':
    case 'within':
      return {
        ...base,
        kind: shape.kind,
        lists: listsOf(shape.lists(), inner),
      };
    case 'sections':
      return {
        ...base,
        kind: 'sections',
        heads: shape.heads.map(headOf),
        lists: listsOf(shape.lists(), inner),
      };
    case 'kinds':
      return {
        ...base,
        kind: 'kinds',
        discriminant: shape.discriminant,
        ...(shape.header === undefined ? {} : { header: [...shape.header] }),
        kinds: shape.kinds.map((kind) => kindOf(kind, inner)),
      };
    case 'parts':
      return {
        ...base,
        kind: 'parts',
        ...(shape.member === undefined ? {} : { member: shape.member }),
        heads: shape.heads.map(headOf),
        lists: listsOf(shape.nested(), inner),
      };
  }
}

/** One kind of a `kinds` list as data. */
function kindOf(
  shape: KindShape,
  enclosing: readonly ListShape[],
): ListingKind {
  if ('row' in shape) {
    return {
      value: shape.kind,
      written: 'row',
      columns: columnsOf(shape.row, shape.means),
      lists: listsOf(shape.lists(), enclosing),
    };
  }
  if ('omit' in shape) {
    return { value: shape.kind, written: 'omitted', reason: shape.omit };
  }
  if ('mark' in shape) {
    return { value: shape.kind, written: 'mark', mark: shape.mark };
  }
  return {
    value: shape.kind,
    written: 'section',
    heads: shape.heads.map(headOf),
    lists: listsOf(shape.lists(), enclosing),
  };
}

/** A terse listing as data, from the head shapes and schemas its writer is given. */
export function terseListing(declared: ListingDeclaration): TerseListing {
  return {
    heads: declared.heads.map(headOf),
    ...(declared.title === undefined ? {} : { title: declared.title }),
    ...(declared.empty === undefined ? {} : { empty: declared.empty }),
    ...(declared.root === undefined
      ? {}
      : {
          root: declared.root.columns.map((column) =>
            columnOf(column.name, column.means),
          ),
        }),
    lists: listsOf(
      Object.values(declared.lists).map((schema) => schema.shape),
      [],
    ),
  };
}

/** A tool's listing of one mode, for every call. */
export function toolListing(declared: ListingDeclaration): ToolListing {
  return { modes: [{ when: [], listing: terseListing(declared) }] };
}

/** A tool's listing of several modes, each with the arguments that select it. */
export function listingModes(modes: readonly ListingMode[]): ToolListing {
  return { modes };
}

/**
 * The listing of a tool that routes a call by the value of `argument` to
 * another tool: each target's modes, selected by that value too. A value
 * routed to a tool that writes no listing has none.
 */
export function routedListing(
  argument: string,
  targets: Readonly<Record<string, ToolListing | undefined>>,
): ToolListing {
  return {
    modes: Object.entries(targets).flatMap(([value, target]) =>
      target === undefined
        ? []
        : target.modes.map(
            (mode): ListingMode => ({
              when: [{ argument, equals: value }, ...mode.when],
              listing: mode.listing,
            }),
          ),
    ),
  };
}
