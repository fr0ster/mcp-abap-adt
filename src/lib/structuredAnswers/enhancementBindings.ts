import * as z from 'zod';
import { answerArm } from './schemas';

export const EnhancementBindingsArm = answerArm(
  z.object({
    object_name: z.string(),
    object_type: z.enum(['program', 'include', 'function_group', 'class']),
    context: z.string().optional(),
    implementations: z.array(
      z.object({
        name: z.string(),
        type: z.string().optional(),
        switch: z
          .object({
            name: z.string().optional(),
            state: z.string().optional(),
          })
          .optional(),
        anchors: z.array(
          z.object({
            id: z.string().optional(),
            full_name: z.string().optional(),
            mode: z.string().optional(),
            replacing: z.boolean().optional(),
            source_uri: z.string().optional(),
            position_uri: z.string().optional(),
          }),
        ),
      }),
    ),
  }),
);
