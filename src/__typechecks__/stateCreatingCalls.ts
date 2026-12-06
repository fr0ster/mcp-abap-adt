/**
 * `stateCreatingCalls` is checked by the compiler (spec §2.1): the argument
 * is an enum of the tool's schema, and every value — and the value an
 * absent argument reads as — one of its members. Checked by `test:check`;
 * never emitted. Without the checks the directives are unused and
 * `test:check` fails.
 */

import * as z from 'zod';
import { stateCreatingCalls } from '../lib/handlers/interfaces';

const tool = {
  name: 'Dispatching',
  description: 'A tool dispatching on its action.',
  inputSchema: z.object({
    action: z.enum(['begin', 'end']).optional(),
    name: z.string(),
  }),
};

export const accepted = stateCreatingCalls(tool, 'action', ['begin'], 'begin');

// @ts-expect-error a value the enum does not list
export const unknownValue = stateCreatingCalls(tool, 'action', ['start']);

// @ts-expect-error an absent argument read as a value the enum does not list
export const unknownAbsent = stateCreatingCalls(tool, 'action', [], 'start');

// @ts-expect-error a free string is no dispatching argument
export const freeString = stateCreatingCalls(tool, 'name', ['x']);

// @ts-expect-error an argument the schema does not declare
export const undeclared = stateCreatingCalls(tool, 'operation', ['begin']);
