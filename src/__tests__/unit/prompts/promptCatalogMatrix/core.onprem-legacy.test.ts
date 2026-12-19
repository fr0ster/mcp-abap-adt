/**
 * The prompt catalog's matrix: `--set rw --profile full` of core, on `onprem` and `legacy`.
 * What is checked: `matrix.ts`.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import { describeMatrixOf } from './matrix';

describeMatrixOf('core.onprem-legacy');
