/**
 * The service definition sources of the committed template
 * (`tests/test-config.yaml.template`) are ones SAP activates.
 *
 * On premise (2026-11-30) SAP refused the activation of a service definition
 * exposing an entity `as _View`: `SDDIC_ADT_SRVD(009)` "Alias '_View' must
 * start with a letter", with "Activation was cancelled.". Every string of
 * the template holding `define service` is checked.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import * as yaml from 'js-yaml';
import { repositoryRoot } from '../helpers/repoRoot';

const TEMPLATE = path.join(
  repositoryRoot(__dirname),
  'tests/test-config.yaml.template',
);

/** Every string value in a parsed YAML document. */
function stringsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(stringsOf);
  if (typeof value === 'object' && value !== null)
    return Object.values(value).flatMap(stringsOf);
  return [];
}

function isLetter(char: string | undefined): boolean {
  return char !== undefined && char.toLowerCase() !== char.toUpperCase();
}

/** The alias of an `expose <entity> as <alias>;` line, if it names one. */
function aliasOf(line: string): string | undefined {
  const words = line.trim().replace(';', ' ').split(/\s+/);
  if (words[0]?.toLowerCase() !== 'expose') return undefined;
  const as = words.findIndex((w) => w.toLowerCase() === 'as');
  return as < 0 ? undefined : words[as + 1];
}

const sources = stringsOf(yaml.load(fs.readFileSync(TEMPLATE, 'utf8'))).filter(
  (text) => text.includes('define service'),
);

describe('the template’s service definition sources', () => {
  it('the template holds service definition sources', () => {
    assert.ok(sources.length > 0);
  });

  it('every exposed alias starts with a letter', () => {
    const aliases = sources.flatMap((text) =>
      text.split('\n').flatMap((line) => {
        const alias = aliasOf(line);
        return alias === undefined ? [] : [alias];
      }),
    );
    assert.ok(aliases.length > 0);
    assert.deepStrictEqual(
      aliases.filter((alias) => !isLetter(alias[0])),
      [],
    );
  });
});
