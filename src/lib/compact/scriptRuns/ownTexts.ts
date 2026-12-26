/**
 * The compact script tools' schemas and notes, in compact's own words
 * (`fieldTexts.ts`): the same types and rules as the full tools', never
 * their objects or their texts.
 */
import * as z from 'zod';
import {
  EXACTLY_ONE_SOURCE,
  exactlyOneSource,
  runScriptSourceFields,
} from '../../../handlers/script_run/handleRunScript';
import { ownNote } from '../../description/index';
import { FIELD_TEXTS, SCRIPT_NOTE_TEXTS } from '../fieldTexts';

/** HandlerScriptRun's arguments. */
export const RUN_SCRIPT_SCHEMA = z
  .object({
    ...runScriptSourceFields(FIELD_TEXTS.HandlerScriptRun),
    wait: z.boolean().describe(FIELD_TEXTS.HandlerScriptRun.wait).optional(),
  })
  .refine(exactlyOneSource, EXACTLY_ONE_SOURCE);

/** HandlerScriptRuns' arguments: each run a script's source and args, no `wait`. */
export const RUN_SCRIPTS_SCHEMA = z.object({
  runs: z
    .array(
      z
        .object(runScriptSourceFields(FIELD_TEXTS.HandlerScriptRuns))
        .refine(exactlyOneSource, EXACTLY_ONE_SOURCE),
    )
    .min(1)
    .describe(FIELD_TEXTS.HandlerScriptRuns.runs),
});

/** HandlerScriptStop's arguments. */
export const STOP_SCRIPT_SCHEMA = z.object({
  handle: z.string().describe(FIELD_TEXTS.HandlerScriptStop.handle),
});

/** HandlerScriptGet's arguments. */
export const GET_SCRIPT_RUN_SCHEMA = z.object({
  handle: z.string().optional().describe(FIELD_TEXTS.HandlerScriptGet.handle),
});

/** What a program may call. */
export const SCRIPT_CALLABLE = ownNote(SCRIPT_NOTE_TEXTS.callable);
/** A program that may run again is saved once. */
export const SCRIPT_SAVED_RUN = ownNote(SCRIPT_NOTE_TEXTS.savedRun);
/** A waiting call ends with the run. */
export const SCRIPT_LONG_RUN = ownNote(SCRIPT_NOTE_TEXTS.longRun);
/** A large result comes as session resources. */
export const SCRIPT_LARGE_ANSWER = ownNote(SCRIPT_NOTE_TEXTS.largeAnswer);
/** The run tools' notes, in their order. */
export const SCRIPT_RUN_NOTES = [
  SCRIPT_CALLABLE,
  SCRIPT_SAVED_RUN,
  SCRIPT_LONG_RUN,
  SCRIPT_LARGE_ANSWER,
];
