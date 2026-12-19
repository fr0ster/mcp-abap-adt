/**
 * The prompt catalog's matrix: `--set ro --profile full` of core.
 * What is checked: `matrix.ts`.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import { describeMatrixOf } from './matrix';

describeMatrixOf('core-ro');
