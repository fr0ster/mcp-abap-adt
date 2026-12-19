/**
 * The prompt catalog's matrix: `--set rw --profile full` of core, on `cloud` and no stated kind.
 * What is checked: `matrix.ts`.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import { describeMatrixOf } from './matrix';

describeMatrixOf('core.cloud-none');
