/**
 * The script library's one regular expression, over the repository (a
 * source check, `npm run check:sources`): in `script-library/scripts/`, a
 * regex only inside a corpus script's dynamic-call detection (`DYNAMIC`,
 * `dynamicKind`), and each corpus script holds that detection. The scan and
 * its cases: `unit/sources/helpers/libraryRegexScan.ts`,
 * `unit/sources/libraryRegexScan.test.ts`.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import {
  holdsDetection,
  type LibraryRegexFinding,
  libraryScripts,
  regexFindings,
} from '../unit/sources/helpers/libraryRegexScan';
import { REPO } from '../unit/sources/helpers/repoFiles';

const SCRIPTS = 'script-library/scripts';

describe('the script library holds a regex only in its dynamic-call detection', () => {
  const files = libraryScripts(REPO, SCRIPTS);
  const isCorpus = (file: string) => path.basename(file) === 'corpus.js';

  it('reads the library scripts, the corpus scripts among them', () => {
    assert.ok(files.length > 0);
    assert.ok(files.some(isCorpus));
  });

  it('finds no regex outside the detection', () => {
    const findings: LibraryRegexFinding[] = files.flatMap((file) =>
      regexFindings(
        file,
        fs.readFileSync(path.join(REPO, file), 'utf8'),
        isCorpus(file),
      ),
    );
    assert.deepEqual(findings, []);
  });

  it('each corpus script holds its detection', () => {
    for (const file of files.filter(isCorpus)) {
      assert.equal(
        holdsDetection(fs.readFileSync(path.join(REPO, file), 'utf8')),
        true,
        file,
      );
    }
  });
});
