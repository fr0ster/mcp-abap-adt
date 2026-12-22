/**
 * Where a readings test finds its files: from the source tree, by the
 * repository root `repositoryRoot` finds, so a test compiled into
 * `.test-build/tree/` reads them there too — never by the depth of
 * `__dirname`.
 */
import { join } from 'node:path';
import { repositoryRoot } from '../../../__tests__/helpers/repoRoot';

/** The repository root. */
export const REPO_ROOT = repositoryRoot(__dirname);
/** The readings' sources: `src/lib/readings`. */
export const SRC = join(REPO_ROOT, 'src', 'lib', 'readings');
/** Their tests. */
export const TESTS = join(SRC, '__tests__');
/** The recorded files the tests read. */
export const FIXTURES = join(TESTS, 'fixtures');
/** The recorded ADT answers the tests read (`answers/`, `debugger/`, `discovery/`). */
export const CORPUS = join(FIXTURES, 'corpus');
