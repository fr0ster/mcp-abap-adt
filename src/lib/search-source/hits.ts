/** The hits of a scan, at each answer level. */
import type { AdtCodes } from '../adtProjections';
import type { AnswerLevel } from './answerLevel';
import type { ScanCode, ScanObjectType } from './packageEnumerator';

/**
 * The type a hit of a scanned object is answered under: its main type, or
 * its ADT code where the main type is read by two tools (DO27): a program
 * `PROG`, a program include `PROG/I`.
 */
export type ObjectHitType = ScanObjectType | AdtCodes<'PROG/I'>;

/** A hit's type by the code its object was listed under. */
export const HIT_TYPE_OF: Readonly<Record<ScanCode, ObjectHitType>> = {
  'PROG/P': 'PROG',
  'PROG/I': 'PROG/I',
  'CLAS/OC': 'CLAS',
  'INTF/OI': 'INTF',
  'FUGR/F': 'FUGR',
  'DDLS/DF': 'DDLS',
  'BDEF/BDO': 'BDEF',
  'DDLX/EX': 'DDLX',
  'SRVD/SRV': 'SRVD',
};

/** A hit in a source of a scanned object: its include names the source. */
export interface ObjectHit {
  devclass: string;
  object_type: ObjectHitType;
  object_name: string;
  include: string;
  line: number;
  snippet: string;
  /** A line shown beside a hit, none itself (`linesBeside.ts`). */
  beside?: true;
}

/**
 * A hit in a module or an include addressed under a function group, its own
 * object (DO18, DO27), answered under its ADT code (`FUGR/FF`, `FUGR/I`, as
 * the group's node structure names them): its name and its group — what
 * `GetFunctionModule` and `GetFunctionInclude` take —, no include.
 */
export interface GroupMemberHit {
  devclass: string;
  object_type: AdtCodes<'FUGR/FF' | 'FUGR/I'>;
  object_name: string;
  function_group_name: string;
  line: number;
  snippet: string;
  beside?: true;
}

export type SearchHit = ObjectHit | GroupMemberHit;

/** A hit answered at the `lines` level: no snippet. */
export type LineHit =
  | Omit<ObjectHit, 'snippet'>
  | Omit<GroupMemberHit, 'snippet'>;

/** One object and include with hits, at the `objects` level: the hits answered for it. */
export type ObjectEntry =
  | (Omit<ObjectHit, 'line' | 'snippet'> & { hits: number })
  | (Omit<GroupMemberHit, 'line' | 'snippet'> & { hits: number });

/** The hits as the level asks them, each among the lines `beside` it at `snippets`. */
export function answeredAs(
  level: AnswerLevel,
  hits: readonly SearchHit[],
  beside: ReadonlyMap<SearchHit, readonly SearchHit[]>,
): SearchHit[] | LineHit[] | ObjectEntry[] {
  switch (level) {
    case 'snippets':
      return hits.flatMap((hit) =>
        [...(beside.get(hit) ?? []), hit].sort((a, b) => a.line - b.line),
      );
    case 'lines':
      return hits.map((hit): LineHit => {
        const { snippet: _snippet, ...line } = hit;
        return line;
      });
    case 'objects': {
      const entries = new Map<string, ObjectEntry>();
      for (const hit of hits) {
        const { line: _line, snippet: _snippet, ...object } = hit;
        const key = JSON.stringify(object);
        const found = entries.get(key);
        if (found !== undefined) found.hits += 1;
        else entries.set(key, { ...object, hits: 1 });
      }
      return [...entries.values()];
    }
    default: {
      const unreachable: never = level;
      return unreachable;
    }
  }
}
