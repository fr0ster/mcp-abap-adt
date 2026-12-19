/**
 * The prompt catalog's matrix: `--set ro --profile tiny` of core on stdio.
 * What is checked: `matrix.ts`.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import { describeMatrixOf } from './matrix';

describeMatrixOf('tiny-ro');
