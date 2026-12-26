/**
 * Marks every text of compact's own table (`src/lib/compact/fieldTexts.ts`)
 * with a token of its own, before any module reads it: imported first by
 * `compactOwnTexts.test.ts`, whose process then builds every tool with the
 * marked texts. Each token is `⟦n⟧`, n the text's place in the walk.
 */
import {
  FIELD_TEXTS,
  OBJECT_TYPE_TEXTS,
  PURPOSE_TEXTS,
  ROUTED_PURPOSE_TEXTS,
  SCRIPT_NOTE_TEXTS,
} from '../../lib/compact/fieldTexts';

/** Each marked text's token, by its path in the table. */
export const MARKS = new Map<string, string>();

/** Every string leaf of `table` marked in place, its token recorded under `at`. */
function mark(table: object, at: string): void {
  for (const key of Object.keys(table)) {
    const value: unknown = Reflect.get(table, key);
    const path = `${at}.${key}`;
    if (typeof value === 'string') {
      const token = `⟦${MARKS.size}⟧`;
      MARKS.set(path, token);
      Reflect.set(table, key, `${token}${value}`);
    } else if (typeof value === 'object' && value !== null) {
      mark(value, path);
    }
  }
}

mark(FIELD_TEXTS, 'FIELD_TEXTS');
mark(PURPOSE_TEXTS, 'PURPOSE_TEXTS');
mark(ROUTED_PURPOSE_TEXTS, 'ROUTED_PURPOSE_TEXTS');
mark(OBJECT_TYPE_TEXTS, 'OBJECT_TYPE_TEXTS');
mark(SCRIPT_NOTE_TEXTS, 'SCRIPT_NOTE_TEXTS');
