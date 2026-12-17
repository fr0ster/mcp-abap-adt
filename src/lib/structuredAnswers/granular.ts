/**
 * The structured answers of the granular reads' lists and of
 * `GetProgramMain`: each is its text's own object under the answer envelope
 * — one answer for both channels, never a second, larger copy. The unit
 * reads (`GetMethodBody`, `GetEventBody`, …) answer as `GetSourcePart`
 * answers one part (`GetSourcePartSchema`).
 */

import * as z from 'zod';
import {
  answerArm,
  answerEnvelope,
  Count,
  ErrorArm,
  Line,
  Sha256,
  TerseTextArm,
} from './schemas';
import { Version } from './sources';

/**
 * A unit's span in its include, `[first, last]`: an array of two lines, not
 * a tuple — a tuple publishes `items` as an array (draft-07), which Claude
 * Code refuses for the whole tool ("items value must be [object, boolean]",
 * measured 2026-12-17). The answer is the same two numbers.
 */
const Span = z.array(Line).length(2);

/** A list's head: the object and the version read. */
const ListHead = {
  object_type: z.string(),
  object_name: z.string(),
  version: Version,
};

/** A method: its name, its definition's span and its implementation's, where each exists. */
export const ListedMethod = z.object({
  name: z.string(),
  definition: Span.optional(),
  implementation: Span.optional(),
});

/** An event handler or a form: its name, its span when located, an event's occurrence when its name repeats in the include. */
export const ListedUnit = z.object({
  name: z.string(),
  occurrence: Count.optional(),
  first_line: Line.optional(),
  last_line: Line.optional(),
  header: z
    .string()
    .optional()
    .describe('The event statement an abbreviated name stands for.'),
});

function listSchema<K extends 'events' | 'forms'>(key: K, unit: z.ZodObject) {
  return answerEnvelope(
    z.discriminatedUnion('kind', [
      answerArm(
        z.object({
          ...ListHead,
          includes: z.array(
            z.object({ include: z.string(), [key]: z.array(unit) }),
          ),
        }),
      ),
      ErrorArm,
    ]),
  );
}

/** A class's methods by the class that holds them: the class itself, each local and test class. */
export const ListClassMethodsSchema = answerEnvelope(
  z.discriminatedUnion('kind', [
    answerArm(
      z.object({
        ...ListHead,
        classes: z.array(
          z.object({
            class: z.string(),
            include: z.string(),
            implementation_include: z.string().optional(),
            methods: z.array(ListedMethod),
          }),
        ),
      }),
    ),
    ErrorArm,
  ]),
);
export const ListProgramEventsSchema = listSchema('events', ListedUnit);
export const ListProgramFormsSchema = listSchema('forms', ListedUnit);

export const GetProgramMainSchema = answerEnvelope(
  z.union([
    answerArm(
      z.object({
        object_type: z.literal('PROG/P'),
        object_name: z.string(),
        version: Version,
        include: z.string(),
        text: z.string(),
        first_line: Line.nullable(),
        last_line: Line.nullable(),
        line_count: Count,
        source_hash: Sha256,
        etag: z.string().optional(),
      }),
    ),
    ErrorArm,
    TerseTextArm,
  ]),
);
