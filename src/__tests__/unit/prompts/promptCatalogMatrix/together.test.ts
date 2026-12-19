/**
 * The prompt catalog's matrix, what is checked over every start together: everything on
 * is shown, and no prompt with the guides off (`matrix.ts`).
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import { describeMatrixTogether } from './matrix';

describeMatrixTogether();
