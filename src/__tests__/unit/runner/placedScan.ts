/**
 * The fixture scan the placement guard's cases share (`unit/runner/placedFiles.test.ts`
 * and its platform part, `unit/platform/runner/placedFiles.test.ts`): a small
 * production tree written under a temporary repository and read as the
 * repository's own sources are — `productionSources`, a program over them
 * with the repository's `tsconfig.json`, then `locationReads`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after } from 'node:test';
import {
  type LocationReads,
  locationReads,
  productionSources,
  programOver,
} from './locationReads';
import { REPO, temporaryDir, writeAt } from './toolRuns';

export const FS = "import { readdirSync, readFileSync } from 'node:fs';";
export const PATH = "import * as path from 'node:path';";

/** What a fixture's scan found: the reads, and each unstated finding as `by:line: why`. */
export interface FixtureScan {
  reads: LocationReads;
  unstated: string[];
}

/**
 * A scan over fixture repositories under one temporary directory, removed
 * after the file's tests. Each call writes a fixture repository holding
 * `files` (path → lines) and `links` (a symbolic link's path → its target,
 * relative to the link), scanned under `dir`.
 */
export function fixtureScanner(
  prefix: string,
): (
  files: Readonly<Record<string, readonly string[]>>,
  dir?: string,
  links?: Readonly<Record<string, string>>,
) => FixtureScan {
  const scratch = temporaryDir(prefix);
  after(() => scratch.remove());
  let fixtures = 0;
  return (files, dir = 'pkg/src', links = {}) => {
    fixtures += 1;
    const repo = path.join(scratch.dir, `repo-${fixtures}`);
    for (const [file, lines] of Object.entries(files)) {
      writeAt(repo, file, [...lines, ''].join('\n'));
    }
    for (const [link, target] of Object.entries(links)) {
      const at = path.join(repo, ...link.split('/'));
      fs.mkdirSync(path.dirname(at), { recursive: true });
      fs.symlinkSync(target, at, 'dir');
    }
    const sources = productionSources(path.join(repo, ...dir.split('/')));
    const reads = locationReads(
      repo,
      programOver(path.join(REPO, 'tsconfig.json'), sources),
      sources,
    );
    return {
      reads,
      unstated: reads.unstated.map(
        (finding) => `${finding.by}:${finding.line}: ${finding.why}`,
      ),
    };
  };
}
