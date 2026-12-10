/**
 * A tool's `listing`: what its terse answer writes when that answer is a
 * listing, as plain data — the head lines, a tree's root row and the lists,
 * each list with its columns, its marks and its items' own lists.
 *
 * The data is projected (`terseListing`) from the very schemas and head
 * shapes the tool's writer is given (`./listing`), never written a second
 * time by hand: the writer takes the declaration the listing holds (see
 * `ListedMark` for what the type checker enforces). It holds no
 * function, and a list that holds itself again (a tree's children) is
 * stated once and then named (`repeat`), so the data is finite and
 * survives JSON as it is.
 */

import type {
  ColumnShape,
  DeclarationShape,
  HeadShape,
  KindShape,
  ListShape,
} from './listing';

/** A head line, `# label value`: its label, and what its value tells. */
export interface ListingHead {
  readonly label: string;
  readonly about: string;
  /** Every section or part opens with this head, once. */
  readonly opens?: true;
}

/** A column of a row: its name in the header, what its cell tells, and for which items it is written. */
export interface ListingColumn {
  readonly name: string;
  readonly about?: string;
  /** Set when the cell is written only for some items: for which; a row of another item has no such cell. */
  readonly when?: string;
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
/**
 * A group line (`# <label> <value>`) written before the rows sharing a
 * value. `run`: a line wherever the value differs from the row before, so a
 * value may have several lines; an inner group starts again under each
 * outer line. `gathered`: one line per value, every row of it under that
 * line, the values in the order they first appear; an inner group gathers
 * within each outer value. Where `unless` is stated, those rows have no
 * line: under a run they follow the line before; gathered, they come first.
 */
export interface ListingGroup {
  readonly label: string;
  /** What the line names, in domain words. */
  readonly about: string;
  readonly mode: 'run' | 'gathered';
  /** For which rows no line is written. */
  readonly unless?: string;
}

export interface ListingRows extends ListingListBase {
  readonly kind: 'rows' | 'node';
  /** The columns, in order: the header names them where one is written. */
  readonly columns: readonly ListingColumn[];
  /** Set when each answer names its own columns: what they are. */
  readonly columnsFrom?: string;
  /** When its header line (the columns' names) is written: always, only when it has a row, or never. */
  readonly header: 'always' | 'when-rows' | 'none';
  /** The head line written before it whenever it is written, its value where fixed. */
  readonly heading?: { readonly label: string; readonly value?: string };
  /** The group lines written before the rows sharing a value, outer first. */
  readonly groups: readonly ListingGroup[];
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
  /** The head whose value, wherever an item's lines write it, is that item's kind. */
  readonly named?: string;
  readonly kinds: readonly ListingKind[];
}

/** Per item, its head lines, then its listing. */
export interface ListingParts extends ListingListBase {
  readonly kind: 'parts';
  /** The member of an item its listing is written from, where it is not the item itself. */
  readonly member?: string;
  /** The head lines a part opens with, before its listing. */
  readonly heads: readonly ListingHead[];
  /** What each part's listing writes. */
  readonly listing: TerseListing;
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
      readonly written: 'part';
      /** The head lines a part of this kind opens with, before its listing. */
      readonly heads: readonly ListingHead[];
      /** What a part of this kind's listing writes. */
      readonly listing: TerseListing;
    }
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
  /** A fixed line after the lists (`''`: the text ends with a line feed). */
  readonly end?: string;
  /** The columns of a tree's root row, the object read itself. */
  readonly root?: readonly ListingColumn[];
  readonly lists: readonly ListingList[];
}

/**
 * An argument a mode is selected by:
 * - `equals`: its value; an argument left out holds `default`, the value the
 *   tool takes for it at the terse level (none: a call that leaves it out
 *   selects no mode by it);
 * - `given`: whether the call passes it at all, whatever its value;
 * - `stated`: whether it holds a value: a non-empty list, or a string that
 *   is not blank (`[]`, `''` and an absent argument are not stated).
 */
export type ArgumentSelector =
  | {
      readonly argument: string;
      readonly equals: string | boolean;
      readonly default?: string | boolean;
    }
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
 * The data is frozen where it is made: each object and array once, at the
 * projection, so no consumer can change what another one reads.
 */
const frozen = Object.freeze;

/** A head shape as data. */
function headOf(shape: HeadShape): ListingHead {
  return frozen(
    shape.opens === true
      ? { label: shape.label, about: shape.about, opens: true }
      : { label: shape.label, about: shape.about },
  );
}

/** Head shapes as data. */
function headsOf(shapes: readonly HeadShape[]): readonly ListingHead[] {
  return frozen(shapes.map(headOf));
}

/** A column's name, what its cell tells and for which items it is written, as data. */
function columnOf(column: {
  readonly name: string;
  readonly means?: string | undefined;
  readonly when?: string | undefined;
}): ListingColumn {
  return frozen({
    name: column.name,
    ...(column.means === undefined ? {} : { about: column.means }),
    ...(column.when === undefined ? {} : { when: column.when }),
  });
}

/** The columns of a shape, as data. */
function columnsOf(columns: readonly ColumnShape[]): readonly ListingColumn[] {
  return frozen(columns.map(columnOf));
}

/**
 * The lists of `shapes` as data. `enclosing` holds the shapes met on the
 * way down: one met again is a list repeating that one, stated by name.
 * `inTree` holds when the lists are written at a depth: below a tree's row
 * (a tree's root row, a tree row, a bullet), every row they write is
 * indented by its depth, so a rows list there is a tree.
 */
function listsOf(
  shapes: readonly ListShape[],
  enclosing: readonly ListShape[],
  inTree: boolean,
): readonly ListingList[] {
  return frozen(shapes.map((shape) => listOf(shape, enclosing, inTree)));
}

/** One list as data. */
function listOf(
  shape: ListShape,
  enclosing: readonly ListShape[],
  inTree: boolean,
): ListingList {
  const base = {
    list: shape.list,
    ...(shape.about === undefined ? {} : { about: shape.about }),
  };
  if (enclosing.includes(shape)) {
    return frozen({ ...base, kind: 'repeat', repeats: shape.list });
  }
  const inner = [...enclosing, shape];
  switch (shape.kind) {
    case 'rows':
    case 'node': {
      const tree = shape.tree || inTree;
      return frozen({
        ...base,
        kind: shape.kind,
        columns: columnsOf(shape.columns),
        ...(shape.columnsFrom === undefined
          ? {}
          : { columnsFrom: shape.columnsFrom }),
        header: shape.header,
        ...(shape.heading === undefined
          ? {}
          : {
              heading: frozen(
                shape.heading.value === undefined
                  ? { label: shape.heading.head }
                  : { label: shape.heading.head, value: shape.heading.value },
              ),
            }),
        groups: frozen(
          shape.groups.map((group) =>
            frozen({
              label: group.label,
              about: group.means,
              mode: group.mode,
              ...(group.unless === undefined ? {} : { unless: group.unless }),
            }),
          ),
        ),
        tree,
        omitted: frozen(
          Object.entries(shape.omits).map(([kind, reason]) =>
            frozen({ kind, reason }),
          ),
        ),
        // An item's own lists follow its row one level deeper in a tree.
        lists: listsOf(shape.lists(), inner, tree),
      });
    }
    case 'marks':
    case 'whole-marks':
      return frozen({ ...base, kind: shape.kind, mark: shape.mark });
    case 'heads':
      return frozen({ ...base, kind: 'heads', heads: headsOf(shape.heads) });
    case 'omitted':
      return frozen({ ...base, kind: 'omitted', reason: shape.reason });
    case 'bullets':
      // A bullet is written at its depth, its own lists one level deeper.
      return frozen({
        ...base,
        kind: 'bullets',
        lists: listsOf(shape.lists(), inner, true),
      });
    case 'within':
      return frozen({
        ...base,
        kind: 'within',
        lists: listsOf(shape.lists(), inner, inTree),
      });
    case 'sections':
      return frozen({
        ...base,
        kind: 'sections',
        heads: headsOf(shape.heads),
        lists: listsOf(shape.lists(), inner, inTree),
      });
    case 'kinds':
      return frozen({
        ...base,
        kind: 'kinds',
        discriminant: shape.discriminant,
        ...(shape.header === undefined
          ? {}
          : { header: frozen([...shape.header]) }),
        ...(shape.named === undefined ? {} : { named: shape.named }),
        kinds: frozen(shape.kinds.map((kind) => kindOf(kind, inner, inTree))),
      });
    case 'parts':
      return frozen({
        ...base,
        kind: 'parts',
        ...(shape.member === undefined ? {} : { member: shape.member }),
        heads: headsOf(shape.heads),
        listing: terseListing(shape.nested),
      });
  }
}

/** One kind of a `kinds` list as data. */
function kindOf(
  shape: KindShape,
  enclosing: readonly ListShape[],
  inTree: boolean,
): ListingKind {
  if ('row' in shape) {
    return frozen({
      value: shape.kind,
      written: 'row',
      columns: columnsOf(shape.row),
      lists: listsOf(shape.lists(), enclosing, inTree),
    });
  }
  if ('omit' in shape) {
    return frozen({
      value: shape.kind,
      written: 'omitted',
      reason: shape.omit,
    });
  }
  if ('mark' in shape) {
    return frozen({ value: shape.kind, written: 'mark', mark: shape.mark });
  }
  if ('part' in shape) {
    return frozen({
      value: shape.kind,
      written: 'part',
      heads: headsOf(shape.part),
      listing: terseListing(shape.nested),
    });
  }
  return frozen({
    value: shape.kind,
    written: 'section',
    heads: headsOf(shape.heads),
    lists: listsOf(shape.lists(), enclosing, inTree),
  });
}

/**
 * Each declaration's listing, projected once: a declaration projected
 * again — the same feed's listing in two tools — is the same data, the
 * very object. Weak: it holds no declaration alive.
 */
const projections = new WeakMap<DeclarationShape, TerseListing>();

/** A terse listing as data, from the head shapes and schemas its writer is given. */
export function terseListing(declared: DeclarationShape): TerseListing {
  const known = projections.get(declared);
  if (known !== undefined) return known;
  const listing = projection(declared);
  projections.set(declared, listing);
  return listing;
}

/** {@link terseListing}, projected. */
function projection(declared: DeclarationShape): TerseListing {
  return frozen({
    heads: headsOf(declared.heads),
    ...(declared.title === undefined ? {} : { title: declared.title }),
    ...(declared.empty === undefined ? {} : { empty: declared.empty }),
    ...(declared.end === undefined ? {} : { end: declared.end }),
    ...(declared.root === undefined
      ? {}
      : {
          root: frozen(
            declared.root.columns.map((column) =>
              columnOf({
                name: column.name,
                means: column.means,
                when: column.when?.means,
              }),
            ),
          ),
        }),
    // Below a tree's root row, every list is written one level deeper.
    lists: listsOf(
      Object.values(declared.lists).map((schema) => schema.shape),
      [],
      declared.root !== undefined,
    ),
  });
}

/** A mode as data, frozen with its selectors. */
function modeOf(
  when: readonly ArgumentSelector[],
  listing: TerseListing,
): ListingMode {
  return frozen({
    when: frozen(when.map((selector) => frozen({ ...selector }))),
    listing,
  });
}

/** Only this module brands a declaration: only a tool's listing mints one. */
const listedMark: unique symbol = Symbol('listed declaration');

/**
 * A declaration a writer takes (`writeListing`, `writeEmpty`): one a tool's
 * listing was projected from (`toolListing`, `listingModes`). An unbranded
 * declaration or a hand-built object is refused by the type checker; a
 * deliberate bypass — a branded declaration spread with parts replaced, a
 * writer given explicit type arguments — is not guarded.
 */
export interface ListedMark {
  readonly [listedMark]: true;
}

/** A declaration as its tool's listing holds it, for its writer. */
export type Listed<D> = D & ListedMark;

/** `declaration` as a tool's listing holds it: a copy, branded. */
function listed<D extends DeclarationShape>(declaration: D): Listed<D> {
  return { ...declaration, [listedMark]: true };
}

/** Only this module makes a family. */
const familyMark: unique symbol = Symbol('declaration family');

/**
 * A declaration that depends on a value of the call (a selection's
 * columns, the include an outline is in): the tool's listing is projected
 * from its declaration for `shown`, and the writer is handed the family,
 * a declaration for its value each call. Only its lists vary: the heads and
 * fixed lines are the family's own, given once, and the lists' keys and
 * reading are one type for every value; what varies is what the builder
 * makes of a list (a selection's columns, a cell's comparison). Nothing is
 * recorded per call.
 */
export interface Family<P, D extends DeclarationShape> {
  readonly [familyMark]: true;
  readonly of: (value: P) => D;
  readonly shown: D;
}

/**
 * The declarations of `fixed` — its heads and fixed lines, every value's —
 * with the lists `lists` builds for a value; the tool's listing projected
 * from the one for `shown`.
 */
export function family<
  P,
  const F extends Omit<DeclarationShape, 'lists'>,
  L extends DeclarationShape['lists'],
>(
  fixed: F,
  lists: (value: P) => L,
  shown: NoInfer<P>,
): Family<P, F & { readonly lists: L }> {
  const of = (value: P): F & { readonly lists: L } => ({
    ...fixed,
    lists: lists(value),
  });
  return { [familyMark]: true, of, shown: of(shown) };
}

/** What a tool's listing is projected from: a declaration, or a family of them. */
export type Declaring = DeclarationShape | Family<never, DeclarationShape>;

/** What a writer is handed of a declaring: the declaration branded, or a family's builder of branded ones. */
export type ListedOf<D> =
  D extends Family<infer P, infer X> ? (value: P) => Listed<X> : Listed<D>;

/** The declaration a tool's listing is projected from. */
function projected(declaring: Declaring): DeclarationShape {
  return familyMark in declaring ? declaring.shown : declaring;
}

/** The writer's view of a declaring: branded, a family's each call. */
function listedOf<D extends Declaring>(declaring: D): ListedOf<D>;
function listedOf(
  declaring: Declaring,
): Listed<DeclarationShape> | ((value: never) => Listed<DeclarationShape>) {
  if (familyMark in declaring) {
    return (value) => listed(declaring.of(value));
  }
  return listed(declaring);
}

/**
 * The key a tool's listing holds its declarations under, for its writer:
 * what the listing was projected from, branded — the only declarations a
 * writer takes. Not enumerable: the listing's data stays plain.
 */
export const declared: unique symbol = Symbol('declared');

/** A tool's listing with the declarations it was projected from, under `declared`. */
export interface ListedListing<B> extends ToolListing {
  readonly [declared]: B;
}

/** `listing` holding `declarations`, frozen; the declarations not enumerable. */
function holding<B>(listing: ToolListing, declarations: B): ListedListing<B> {
  const whole: ListedListing<B> = {
    modes: listing.modes,
    [declared]: declarations,
  };
  // The data a consumer reads stays plain: the declarations are the
  // writer's, under a key no copy or comparison of the data sees.
  Object.defineProperty(whole, declared, { enumerable: false });
  return frozen(whole);
}

/** A tool's listing of one mode, for every call; its writer reads `[declared]`. */
export function toolListing<const D extends Declaring>(
  declaring: D,
): ListedListing<ListedOf<D>> {
  return holding(
    { modes: frozen([modeOf([], terseListing(projected(declaring)))]) },
    listedOf(declaring),
  );
}

/** One mode of a tool's listing: the arguments that select it, and what it is projected from. */
export interface ModeDeclaring {
  readonly when: readonly ArgumentSelector[];
  readonly declaration: Declaring;
}

/**
 * A tool's listing of several modes, each with the arguments that select
 * it, in the order given; its writer reads each mode's declaration by its
 * key under `[declared]`.
 */
export function listingModes<
  const M extends Readonly<Record<string, ModeDeclaring>>,
>(
  modes: M,
): ListedListing<{ readonly [K in keyof M]: ListedOf<M[K]['declaration']> }>;
export function listingModes(
  modes: Readonly<Record<string, ModeDeclaring>>,
): ListedListing<Readonly<Record<string, unknown>>> {
  return holding(
    {
      modes: frozen(
        Object.values(modes).map((mode) =>
          modeOf(mode.when, terseListing(projected(mode.declaration))),
        ),
      ),
    },
    Object.fromEntries(
      Object.entries(modes).map(([key, mode]) => [
        key,
        listedOf(mode.declaration),
      ]),
    ),
  );
}

/**
 * The listing of a tool that writes nothing of its own — a compact tool
 * whose call another tool's writer answers —, of modes that tool's listing
 * holds: data only, no declaration for a writer.
 */
export function routedModes(modes: readonly ListingMode[]): ToolListing {
  return frozen({
    modes: frozen(modes.map((mode) => modeOf(mode.when, mode.listing))),
  });
}

/**
 * The listing of a tool that routes a call by the value of `argument` to
 * another tool: each target's modes, selected by that value too. A value
 * routed to a tool that writes no listing has none.
 */
export function routedListing(
  argument: string,
  targets: Readonly<Record<string, ToolListing | undefined>>,
  defaultValue?: string,
): ToolListing {
  return frozen({
    modes: frozen(
      Object.entries(targets).flatMap(([value, target]) =>
        target === undefined
          ? []
          : target.modes.map((mode) =>
              modeOf(
                [
                  defaultValue === undefined
                    ? { argument, equals: value }
                    : { argument, equals: value, default: defaultValue },
                  ...mode.when,
                ],
                mode.listing,
              ),
            ),
      ),
    ),
  });
}
