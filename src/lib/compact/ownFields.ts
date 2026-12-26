/**
 * The fields several compact tools take alike, built by compact from its own
 * texts (`fieldTexts.ts`): the same types as core's, never core's objects.
 */
import * as z from 'zod';
import { ABAPGIT_DETAIL_LEVELS } from '../abapGit/formats';
import { DETAIL_LEVELS } from '../detail/levels';
import { READ_VERSIONS } from '../handlers/readVersion';
import { FIELD_TEXTS } from './fieldTexts';

/** A long read's `background`. */
export const LONG_BACKGROUND_FIELD = z
  .boolean()
  .optional()
  .describe(FIELD_TEXTS.common.long_background);

/** A run's `background`. */
export const RUN_BACKGROUND_FIELD = z
  .boolean()
  .optional()
  .describe(FIELD_TEXTS.common.run_background);

/** A read's `version`, `active` when not given. */
export const VERSION_FIELD = z
  .enum(READ_VERSIONS)
  .default('active')
  .optional()
  .describe(FIELD_TEXTS.common.version);

/** The first line of a source read. */
export const START_LINE_FIELD = z
  .number()
  .int()
  .min(1)
  .optional()
  .describe(FIELD_TEXTS.common.start_line);

/** The last line of a source read. */
export const END_LINE_FIELD = z
  .number()
  .int()
  .min(1)
  .optional()
  .describe(FIELD_TEXTS.common.end_line);

/** A read's `detail`, `terse` when not given: every level. */
export const COMPACT_DETAIL_SHAPE = {
  detail: z
    .enum(DETAIL_LEVELS)
    .default('terse')
    .optional()
    .describe(FIELD_TEXTS.common.detail),
};

/** A part read's `detail`: terse or full. */
export const PART_DETAIL_FIELD = z
  .enum(['terse', 'full'])
  .default('terse')
  .optional()
  .describe(FIELD_TEXTS.common.detail_terse_full);

/** An abapGit read's `detail`: every level but raw. */
export const ABAPGIT_DETAIL_FIELD = z
  .enum(ABAPGIT_DETAIL_LEVELS)
  .optional()
  .describe(FIELD_TEXTS.common.detail_no_raw);

/** The `state_handle` a Streamable HTTP host declares on every compact tool. */
export const COMPACT_STATE_HANDLE_WORDS = FIELD_TEXTS.common.state_handle;
