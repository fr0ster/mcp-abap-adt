/** The profiles the listed `UseProfile` names: the ones fixed at the start, shipped and the config file's. */
import assert from 'node:assert/strict';

const LIST = 'Profiles: ';

export function fixedProfiles(description: string | undefined): string[] {
  assert.ok(description !== undefined);
  const from = description.indexOf(LIST);
  assert.ok(from >= 0, description);
  const rest = description.slice(from + LIST.length);
  return rest.slice(0, rest.indexOf('.')).split(', ');
}
