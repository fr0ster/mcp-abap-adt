import * as z from 'zod';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { purpose, toolDescription } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import {
  DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import { classMessagesOf } from '../../../lib/strategies/messageClassMessage';
import { readMessageClassMetadata } from '../../../lib/strategies/metadataReads';
import type { AdtReading } from '../../../lib/strategies/reading';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'GetMessageClass',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads an ABAP message class: its messages with their numbers and texts, and its master language.',
    ),
  }),
  inputSchema: z.object({
    message_class_name: z.string().describe('Message class name.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type GetMessageClassArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetMessageClass(
  context: HandlerContext,
  args: GetMessageClassArgs,
) {
  const { connection, logger } = context;
  const { message_class_name } = args;
  if (!message_class_name) {
    return return_error(new Error('message_class_name is required'));
  }

  const name = message_class_name.toUpperCase();
  const level = levelOf(args);

  // `IMessageClassContract` composes `IAdtMetadataReadable` and nothing
  // else — there is no `.read()` in v19. The class document is read and
  // its messages are taken out of it here (`classMessagesOf`): the parse
  // decodes the attribute values, so a text reaches the caller as SAP
  // stored it (`&1`, never the document's `&amp;1`). `detail: 'raw'`
  // answers the document itself.
  return answer(
    { tool: 'GetMessageClass', detail: detailOf(args) },
    () =>
      readMessageClassMetadata(
        createAdtClient(connection, logger),
        { name },
        'active',
      ),
    (metadata: AdtReading<string>) => {
      if (level === 'raw') return metadata.raw;
      const read = classMessagesOf(metadata.raw);
      return {
        success: true,
        message_class_name: name,
        ...(read?.fields ?? {}),
        // terse: each message's number and text; medium and full: every
        // attribute SAP gave the message.
        messages: (read?.messages ?? []).map((message) =>
          level === 'terse'
            ? {
                msgno: message.fields.msgno ?? '',
                msgtext: message.fields.msgtext ?? '',
              }
            : message.fields,
        ),
      };
    },
  );
}
