/**
 * The notes of compact's script runs, in compact's own words
 * (`fieldTexts.ts`), never the full tools' objects or texts.
 */
import { ownNote } from '../../description/index';
import { SCRIPT_NOTE_TEXTS } from '../fieldTexts';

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
