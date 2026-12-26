/**
 * `HandlerDebug`'s reads and changes at a stop: at the ABAP stop the
 * stack, the variables, the memory and a variable's value; at the AMDP
 * break a table variable's data preview. The recordable ones are recorded
 * where the debugger batch is open.
 */
import type { OutOfFlowContext } from '../../debugger/access';
import {
  debugBatchRecorder,
  placeOf,
  readMemorySizes,
  readXmlDocument,
  terseFrames,
  terseMemorySizes,
  terseVariables,
} from '../../debugger/index';
import { requiredForWords } from '../sharedFields';
import type { MAINTAIN_ACTIONS } from './actions';
import type { HandlerDebugArgs } from './handleHandlerDebug';
import { needed, onceAnswer, refuseAction } from './shared';

type MaintainAction = (typeof MAINTAIN_ACTIONS)[number];

const AMDP_ACTIONS = ['get_data_preview'] as const;

/** An empty value is a value; only an absent one is refused. */
function newValueOf(value: string | undefined, action: string): string {
  if (value === undefined) throw new Error(requiredForWords('value', action));
  return value;
}

export async function maintainAction(
  context: OutOfFlowContext,
  args: HandlerDebugArgs,
  action: MaintainAction,
) {
  // Recorded in the debugger batch: each action's own request.
  const recorder = debugBatchRecorder(context);
  if (args.kind === 'amdp') {
    return onceAnswer(
      context,
      args,
      'amdp',
      false,
      async (d) => {
        if (action !== 'get_data_preview')
          refuseAction('amdp', action, AMDP_ACTIONS);
        const options = {
          debuggeeId: needed(args.debuggee_id, 'debuggee_id', action),
          variable: needed(args.variable_name, 'variable_name', action),
          ...(args.query ? { query: args.query } : {}),
          // SAP refuses a data preview without a record count (`400`, SY 530;
          // on premise and on the cloud, 2026-11-30): the consumer states it.
          rowNumber: needed(args.row_number, 'row_number', action),
        };
        return recorder !== undefined
          ? d.amdp.recordDataPreviewOnce(recorder, options)
          : d.amdp.getDataPreviewOnce(options);
      },
      (v) => v.rows,
    );
  }
  switch (action) {
    case 'get_stack':
      return onceAnswer(
        context,
        args,
        'abap',
        false,
        async (d) =>
          recorder !== undefined
            ? d.abap.recordStack(recorder)
            : d.abap.getStack(),
        (stop) => {
          const top = stop.stack.frames[0];
          const kept = terseFrames(stop.stack.frames, placeOf);
          return {
            ...(top ? { at: placeOf(top) } : {}),
            frames: kept.frames,
          };
        },
      );
    case 'get_variables':
      return onceAnswer(
        context,
        args,
        'abap',
        false,
        async (d) => {
          const names = [...(args.names ?? [])];
          if (!names.length)
            throw new Error('names: needed for get_variables, at least one');
          return recorder !== undefined
            ? d.abap.recordVariables(recorder, names)
            : d.abap.getVariables(names);
        },
        terseVariables,
      );
    case 'get_child_variables':
      return onceAnswer(
        context,
        args,
        'abap',
        false,
        async (d) => {
          const parents = args.parents?.length ? [...args.parents] : ['@ROOT'];
          return recorder !== undefined
            ? d.abap.recordChildVariables(recorder, parents)
            : d.abap.getChildVariables(parents);
        },
        (v) => {
          // Every member keeps the id a further read takes as a parent.
          const variables = new Map(terseVariables(v).map((t) => [t.id, t]));
          return v.children.map(
            (c) => variables.get(c.child) ?? { id: c.child, label: c.label },
          );
        },
      );
    case 'get_memory_sizes':
      return onceAnswer(
        context,
        args,
        'abap',
        false,
        async (d) => d.abap.getMemorySizes(),
        (xml) => terseMemorySizes(readMemorySizes(xml)),
      );
    case 'create_memory_snapshot':
      return onceAnswer(
        context,
        args,
        'abap',
        false,
        async (d) => d.abap.createMemorySnapshot(),
        readXmlDocument,
      );
    case 'set_variable_value':
      return onceAnswer(
        context,
        args,
        'abap',
        false,
        async (d) => {
          const name = needed(args.variable_name, 'variable_name', action);
          const value = newValueOf(args.value, action);
          return recorder !== undefined
            ? d.abap.recordSetVariable(recorder, name, value)
            : d.abap.setVariable(name, value);
        },
        terseVariables,
      );
    case 'get_data_preview':
      return onceAnswer(context, args, 'abap', false, async () =>
        refuseAction('abap', action, [
          'get_stack',
          'get_variables',
          'get_child_variables',
          'get_memory_sizes',
          'create_memory_snapshot',
          'set_variable_value',
        ]),
      );
  }
}
