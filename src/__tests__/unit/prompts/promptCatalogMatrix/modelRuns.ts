/** Whether the matrix expects a script run of the model's own. */
import {
  offersValue,
  type ProviderView,
} from '../../../../lib/resources/providerView';

/** Whether the model can start a script on `view`: core's run tool served, compact's with its `run`. */
export function modelRuns(view: ProviderView): boolean {
  if (view.setKind !== 'compact') return view.modelTools.has('RunScript');
  const tool = view.modelTools.get('HandlerScript');
  return tool !== undefined && offersValue(tool, 'run');
}
