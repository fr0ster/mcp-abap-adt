/**
 * The repository search's type filter (#329, spec 3.6): the names of the
 * release's object types list (`ADT_SEARCH_TYPES_ONPREM`,
 * `ADT_SEARCH_TYPES_CLOUD`), not the type codes. A name selects what the
 * list says of it — a main type (`DEVC`), an alias of one subtype (`STRU`:
 * `TABL/DS` only) or a group (`ABAP_TEST_COCKPIT`); a code is no filter
 * value (one that is no list item's `type` widens or empties the search
 * silently, measured).
 *
 * **How a code stands for a name.** The search reads a code equal to an
 * item's `type` as that item, and any other code as the text before its `/`
 * (measured on S/4HANA 2025 and ABAP cloud, 2026-10-29). So a code given to
 * the filter is read, from the tables, as the name the search would read it
 * as: the item whose `type` it is (`TABL/DS` → `STRU`, `FUGR/FF` → `FUNC`,
 * `DEVC/K` → `DEVC`) — where two items list it (`PROG/P`: `PROG` and
 * `REPO`), the one that is its main type —, else the main type its entry in
 * the type tables states (`main`; `ENHO/XHH` → `ENHO`) when that is a name of
 * the list. A friendly name of `TYPE_NAMES` the variant serves (`class`,
 * `structure`, `view`, …) is read as its code first, once, and that code as
 * above (`class` → `CLAS/OC` → `CLAS`, `table` → `TABL/DT` → `DTAB`, `view` →
 * `DDLS/DF` → `DDLS`, `dbview` → `VIEW/DV` → `VIEW`), so every name the tools
 * took is still taken — by the case rule: a value in upper case that is a
 * search name, a code or a main type (`VIEW`, `STRU`) is that, never a
 * friendly name; `VIEW` is the dictionary views. Any other text is refused,
 * and nothing is sent.
 */
import {
  ADT_SEARCH_TYPES_CLOUD,
  ADT_SEARCH_TYPES_ONPREM,
  type AdtListedSearchType,
  type AdtSearchTypeOf,
} from '@mcp-abap-adt/interfaces-adt';
import {
  ALL_TYPE_NAMES,
  type ProjectionVariant,
  TYPE_NAMES,
} from './adtProjections';
import { friendlyNameOf, mainOfCode } from './adtTypeCode';

/** A search type table of a release with a list: its names and what each selects. */
type ListedSearchTypes<N extends string> = {
  readonly [K in N]: AdtListedSearchType<string>;
};

/**
 * The reader of `table`'s filter values: a text, already upper-cased, as the
 * name of `table` it is or stands for ({@link searchNameOf}).
 */
function searchNamesOf<N extends string>(table: ListedSearchTypes<N>) {
  const names = Object.keys(table).filter((key): key is N =>
    Object.hasOwn(table, key),
  );
  const byType = new Map<string, N[]>();
  for (const name of names) {
    const { type } = table[name];
    if (type !== undefined)
      byType.set(type, [...(byType.get(type) ?? []), name]);
  }
  return (upper: string): N | undefined => {
    const name = names.find((listed) => listed === upper);
    if (name !== undefined) return name;
    const main = mainOfCode(upper);
    const [only, ...more] = byType.get(upper) ?? [];
    if (only !== undefined) {
      return more.length === 0
        ? only
        : [only, ...more].find((listed) => listed === main);
    }
    return names.find((listed) => listed === main);
  };
}

/** Each variant's reader of the search filter ({@link searchNameOf}). */
const SEARCH_NAMES = {
  onprem: searchNamesOf(ADT_SEARCH_TYPES_ONPREM),
  cloud: searchNamesOf(ADT_SEARCH_TYPES_CLOUD),
} as const satisfies Readonly<
  Record<ProjectionVariant, (upper: string) => string | undefined>
>;

/**
 * The search name of the variant's object types list `text` names,
 * upper-cased once: the code of the friendly name it is (`TYPE_NAMES`;
 * `friendlyNameOf` — in upper case a word of the tables, `VIEW`, is no
 * name), read as that code; else the name itself, or the name a code stands
 * for (see the module comment); `undefined` for any other text.
 */
export function searchNameOf(
  variant: 'onprem',
  text: string,
): AdtSearchTypeOf<'onprem'> | undefined;
export function searchNameOf(
  variant: 'cloud',
  text: string,
): AdtSearchTypeOf<'cloud'> | undefined;
export function searchNameOf(variant: ProjectionVariant, text: string) {
  const friendly = friendlyNameOf(text, ALL_TYPE_NAMES[variant]);
  return SEARCH_NAMES[variant](
    friendly === undefined ? text.toUpperCase() : TYPE_NAMES[friendly],
  );
}

/** What a search type argument takes, for its description. */
export const SEARCH_TYPE_DESCRIPTION =
  "Optional: restrict the search to one type: a name of the system's object types list — a main type (e.g. CLAS, DEVC, TABL), an alias of one subtype (e.g. STRU for structures, DTAB for database tables, FUNC for function modules) or a group — or an ADT type code, which stands for the name that selects it (e.g. TABL/DS for STRU, FUGR/FF for FUNC, ENHO/XHH for ENHO), either case; or a name standing for a code, written in lower case (e.g. class, structure, table, function), read as its code: view is a CDS view (DDLS), dbview a dictionary view (VIEW). A value in upper case is a search name or a code first, so VIEW is the dictionary views; it is a name only when it is neither (CLASS is class). A logical database's program (SAPDB<ldb>) is filed as LDBA, not PROG: search it with LDBA or untyped.";

/** The refusal of a search type argument {@link searchNameOf} does not read. */
export function notASearchType(argument: string, text: string): string {
  return `${argument} "${text}" is neither a name of this system's object types list nor an ADT type code or a name standing for one: it takes the search names (e.g. CLAS, DEVC, STRU), an ADT type code (e.g. TABL/DS) or a name standing for a code (e.g. class, structure); nothing was sent`;
}
