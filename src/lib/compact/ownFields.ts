/**
 * The fields several compact tools take alike, built by compact from its own
 * texts (`fieldTexts.ts`): the same types as core's, never core's objects.
 */
import * as z from 'zod';
import { DETAIL_LEVELS } from '../detail/levels';
import { FIELD_TEXTS } from './fieldTexts';

/** A read's `detail`, `terse` when not given: every level. */
export const COMPACT_DETAIL_SHAPE = {
  detail: z
    .enum(DETAIL_LEVELS)
    .default('terse')
    .optional()
    .describe(FIELD_TEXTS.common.detail),
};

/** The `state_handle` a Streamable HTTP host declares on every compact tool. */
export const COMPACT_STATE_HANDLE_WORDS = FIELD_TEXTS.common.state_handle;
