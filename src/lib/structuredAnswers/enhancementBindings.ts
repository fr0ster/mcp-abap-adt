import * as z from 'zod';
import { answerArm } from './schemas';

export const EnhancementTerseTextArm = answerArm(
  z.object({ text: z.string() }),
).extend({ detail: z.literal('terse') });
