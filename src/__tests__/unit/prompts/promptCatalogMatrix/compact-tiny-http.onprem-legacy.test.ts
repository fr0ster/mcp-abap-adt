/**
 * The prompt catalog's matrix: `--set rw --profile tiny` of compact on Streamable HTTP, on `onprem` and `legacy`.
 * What is checked: `matrix.ts`.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import { describeMatrixOf } from './matrix';

describeMatrixOf('compact-tiny-http.onprem-legacy');
