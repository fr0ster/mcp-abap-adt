/** Own guides, tool profiles and prompts a write takes, for the tests that store some. */
import type { ResourceKind } from '../../lib/resources/index';

export const OWN_GUIDE = `---
name: order-change
description: What a change of an order class affects
---
Say who is affected.
`;

/** An own profile's document: the keys given, else a good core one. */
export function ownProfile(
  stated: {
    readonly name?: string;
    readonly tools?: string;
    readonly allow?: readonly string[];
  } = {},
): string {
  return [
    `name: ${stated.name ?? 'my-reads'}`,
    `tools: ${stated.tools ?? 'core'}`,
    `allow-actions: [${(stated.allow ?? ['GetClass']).join(', ')}]`,
    '',
  ].join('\n');
}

/** An own prompt's document: its frontmatter's lines and the text below. */
export function ownPrompt(
  lines: readonly string[] = ['name: check-order-change'],
  body = 'Say who is affected by the change and what to test.\n',
): string {
  return ['---', ...lines, '---', body].join('\n');
}

/** A document of `kind` a write takes on a server of the core tools. */
export function documentOf(kind: ResourceKind): string {
  if (kind === 'guide') return OWN_GUIDE;
  return kind === 'profile' ? ownProfile() : 'any text';
}
