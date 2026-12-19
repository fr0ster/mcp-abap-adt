/** The `ro` sets of the two families, as their binaries serve them with `--set ro`. */
import { compactToolSets } from '../../../compact/src/launcher';
import { coreToolSets } from '../../lib/toolSet';

export const coreReadOnlyToolSet = coreToolSets.ro;
export const compactReadOnlyToolSet = compactToolSets.ro;
