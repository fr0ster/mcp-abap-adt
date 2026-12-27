/**
 * The settings a technical settings write names: UpdateTableSettings' and
 * compact HandlerWrite update's TABLE_SETTINGS fields, apart from either handler so
 * a schema can take them without linking a write.
 */
import * as z from 'zod';
import { requiredText } from '../../lib/handlers/argumentRules';

/** The settings an update may name, on every system kind. */
/**
 * The one buffering constraint of both boundaries (UpdateTableSettings and
 * compact HandlerWrite update): `area_key_fields` goes beside type `G` or with no
 * type given (the library's `ITableBufferingChange`; SAP reads the count
 * only for a generic area, Code: `move_adt_to_ddv`, `schfeldanz` only `IF
 * … pufferung = 'G'`).
 */
function bufferingRule(
  buffering: {
    type?: string | undefined;
    area_key_fields?: number | undefined;
  },
  ctx: z.RefinementCtx,
): void {
  if (
    buffering.area_key_fields !== undefined &&
    buffering.type !== undefined &&
    buffering.type !== 'G'
  ) {
    ctx.addIssue({
      code: 'custom',
      message:
        'buffering.area_key_fields goes with buffering type G, or with no type given',
      path: ['area_key_fields'],
    });
  }
}

/** The words of the technical-settings fields: each tool family passes its own. */
export interface SettingsWords {
  readonly data_class: string;
  readonly size_category: string;
  readonly buffering: string;
  readonly buffering_allowed: string;
  readonly buffering_type: string;
  readonly buffering_area_key_fields: string;
  readonly storage_type: string;
  readonly sharing_type: string;
  readonly load_unit: string;
  readonly translation: string;
  readonly logging_enabled: string;
}

/** Core's words of the technical-settings fields. */
export const SETTINGS_WORDS: SettingsWords = {
  data_class:
    'Data class. The value help lists APPL0 (master data), APPL1 (transaction data), APPL2 (organization and customizing) and DDIM, DFACT, DODS; SAP checks the value when the table is activated.',
  size_category: 'Size category, a digit from 0 to 9.',
  buffering: 'Buffering; each field given replaces the stored one.',
  buffering_allowed:
    'Whether buffering is allowed: N (not allowed), X (allowed), A (allowed but switched off).',
  buffering_type:
    'Buffering type: P (single records), G (generic area), X (fully buffered).',
  buffering_area_key_fields:
    'Number of key fields of a generic area; goes with type G, given here or stored.',
  storage_type: 'Storage type.',
  sharing_type: 'Sharing type.',
  load_unit: 'Load unit.',
  translation:
    'Translation value; the translation flags keep their stored values.',
  logging_enabled: 'Whether changes to the table data are logged.',
};

/** The technical-settings fields but the table's name, in `words`. */
export function settingsFields(words: SettingsWords) {
  return {
    data_class: z.string().optional().describe(words.data_class),
    size_category: z.string().optional().describe(words.size_category),
    buffering: z
      .object({
        allowed: z.string().optional().describe(words.buffering_allowed),
        type: z.string().optional().describe(words.buffering_type),
        area_key_fields: z
          .number()
          .int()
          .optional()
          .describe(words.buffering_area_key_fields),
      })
      .superRefine(bufferingRule)
      .optional()
      .describe(words.buffering),
    storage_type: z.string().optional().describe(words.storage_type),
    sharing_type: z.string().optional().describe(words.sharing_type),
    load_unit: z.string().optional().describe(words.load_unit),
    translation: z.string().optional().describe(words.translation),
    logging_enabled: z.boolean().optional().describe(words.logging_enabled),
  };
}

export const SETTINGS_SHAPE = {
  table_name: requiredText('table_name is required').describe(
    'Table name. The table must already exist.',
  ),
  ...settingsFields(SETTINGS_WORDS),
};

/**
 * What `is_writable_by_amdp` says on the cloud: DT 771, the activation's
 * refusal of a table writable by AMDP with buffering, logging or a
 * replacement object (Code, cloud: `CL_DDACT_TABL_CHECK_TCHSET_CL` →
 * `chk_writable_amdp_usage`; measured on the cloud, an `E` message and the
 * table left inactive). The owner's wording.
 */
export const AMDP_FLAG = z
  .boolean()
  .optional()
  .describe(
    'true allows AMDP writes; activation then needs buffering N, logging off and no replacement object.',
  );
