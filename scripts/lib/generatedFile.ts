/**
 * Writing a generated file that is committed (`scripts/generate-pieces.ts`):
 * on a developer's machine it is brought up to date; under CI a file that
 * differs from its sources was not committed, and the run ends there with
 * its name instead of building from a file nobody has.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Brings `file` (from `root`) to `text` and says what was done. With `ci`,
 * the value of the variable `CI`, set and not empty, it writes nothing and
 * throws for a file that is not current.
 */
export function writeGenerated(
  root: string,
  file: string,
  text: string,
  ci: string | undefined,
): 'is current' | 'written' {
  const target = join(root, file);
  if (existsSync(target) && readFileSync(target, 'utf8') === text) {
    return 'is current';
  }
  if (ci !== undefined && ci !== '') {
    throw new Error(
      `${file} differs from its sources: run \`npm run pieces:generate\` and commit the result`,
    );
  }
  writeFileSync(target, text);
  return 'written';
}
