/**
 * The definitions of the write tools a compact write tool does the work of,
 * by tool name: the compact tool states that tool's function in its
 * assembled parts. Write tools only: this module is part of the write barrel.
 */
import { TOOL_DEFINITION as CreateMessageClass } from '../../handlers/message_class/high/handleCreateMessageClass.js';
import { TOOL_DEFINITION as CreateMessageClassMessage } from '../../handlers/message_class/high/handleCreateMessageClassMessage.js';
import { TOOL_DEFINITION as DeleteMessageClass } from '../../handlers/message_class/high/handleDeleteMessageClass.js';
import { TOOL_DEFINITION as DeleteMessageClassMessage } from '../../handlers/message_class/high/handleDeleteMessageClassMessage.js';
import { TOOL_DEFINITION as UpdateMessageClass } from '../../handlers/message_class/high/handleUpdateMessageClass.js';
import { TOOL_DEFINITION as UpdateMessageClassMessage } from '../../handlers/message_class/high/handleUpdateMessageClassMessage.js';
import { TOOL_DEFINITION as RuntimeCreateProfilerTraceParameters } from '../../handlers/system/high/handleRuntimeCreateProfilerTraceParameters.js';
import { TOOL_DEFINITION as CreateTransport } from '../../handlers/transport/high/handleCreateTransport.js';
import { TOOL_DEFINITION as MoveTransportObjects } from '../../handlers/transport/high/handleMoveTransportObjects.js';
import { TOOL_DEFINITION as SortAndCompressTransportTask } from '../../handlers/transport/high/handleSortAndCompressTransportTask.js';

export const WRITE_DEFINITIONS = {
  CreateMessageClass,
  CreateMessageClassMessage,
  DeleteMessageClass,
  DeleteMessageClassMessage,
  UpdateMessageClass,
  UpdateMessageClassMessage,
  CreateTransport,
  MoveTransportObjects,
  SortAndCompressTransportTask,
  RuntimeCreateProfilerTraceParameters,
} as const;
