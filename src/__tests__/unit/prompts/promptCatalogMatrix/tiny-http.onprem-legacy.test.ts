/**
 * The prompt catalog's matrix: `--set rw --profile tiny` of core on Streamable HTTP, on `onprem` and `legacy`.
 * What is checked: `matrix.ts`.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import { describeMatrixOf } from './matrix';

describeMatrixOf('tiny-http.onprem-legacy');
