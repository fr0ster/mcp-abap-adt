/**
 * The prompt catalog's matrix: `--set rw --profile tiny` of core on stdio, on `onprem` and `legacy`.
 * What is checked: `matrix.ts`.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import { describeMatrixOf } from './matrix';

describeMatrixOf('tiny.onprem-legacy');
