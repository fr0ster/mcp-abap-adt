/**
 * The ABAP keyword documentation, live, on both systems, read only (the
 * eligibility conditions of the query and the topic form, the goal's
 * "Availability"):
 *
 * - a query with the configured keyword (`keyword_documentation`, case
 *   `query`) answers a page that is neither the start page nor "Not found",
 *   whose text holds the keyword, with at least one topic link;
 * - the first topic link of that page, followed exactly as it carries it
 *   (`topic`, `topic_version`, `language`), answers a page with text whose
 *   version choices name the topic asked for;
 * - a query nothing matches answers the "Not found" page as a success;
 * - compact `HandlerSystem` `keyword_documentation` answers the same topic.
 *
 * Each read runs in the call (`background: false`); the background run of a
 * long read is the unit long-tool tests'.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { getTestCase } from '../helpers/configHelpers';
import { type LiveAnswer, liveCall, liveSuite } from '../helpers/live';
import { member, payloadOf, succeeded } from './ownObjects';

/** The keyword the configuration names, `SELECT` without one. */
function keyword(): string {
  const named = member(
    getTestCase('keyword_documentation', 'query')?.params,
    'keyword',
  );
  return typeof named === 'string' && named !== '' ? named : 'SELECT';
}

/** A topic link as the page read answers it. */
interface TopicLink {
  object: string;
  version: string | null;
  language: string | null;
}

/** The first topic link of a page read; the case fails without one. */
function firstTopic(answer: LiveAnswer): TopicLink {
  const links = member(payloadOf(answer), 'links');
  const found = Array.isArray(links)
    ? links.find((link) => member(link, 'kind') === 'topic')
    : undefined;
  const object = member(found, 'object');
  if (typeof object !== 'string') {
    throw new Error(
      `the page carries no topic link: ${answer.text.slice(0, 500)}`,
    );
  }
  const text = (value: unknown) => (typeof value === 'string' ? value : null);
  return {
    object,
    version: text(member(found, 'version')),
    language: text(member(found, 'language')),
  };
}

/** A link's value as an argument: absent (`undefined`) where the link has none. */
const given = (value: string | null): string | undefined => value ?? undefined;

/** What the topic answers were asked with: read by the query case. */
const followed: { link?: TopicLink } = {};

liveSuite(['onprem', 'cloud'], 'The ABAP keyword documentation', () => {
  it('a query with the configured keyword answers its page with topic links', async () => {
    const word = keyword();
    const answered = await liveCall('GetAbapKeywordDocumentation', {
      query: word,
      detail: 'medium',
      background: false,
    });
    const page = payloadOf(
      succeeded('GetAbapKeywordDocumentation query', answered),
    );
    const title = String(member(page, 'title'));
    assert.ok(title !== '' && !/not found/i.test(title), title);
    assert.ok(
      String(member(page, 'text')).toUpperCase().includes(word.toUpperCase()),
      title,
    );
    followed.link = firstTopic(answered);
  });

  it('the first topic link, followed as it carries it, answers that topic', async () => {
    const link = followed.link;
    if (link === undefined)
      throw new Error('the query case found no topic link');
    const answered = await liveCall('GetAbapKeywordDocumentation', {
      topic: link.object,
      topic_version: given(link.version),
      language: given(link.language),
      detail: 'medium',
      background: false,
    });
    const page = payloadOf(
      succeeded('GetAbapKeywordDocumentation topic', answered),
    );
    assert.ok(String(member(page, 'text')).length > 0);
    const versions = member(page, 'versions');
    assert.ok(
      Array.isArray(versions) && versions.length > 0,
      answered.text.slice(0, 500),
    );
    for (const choice of versions) {
      assert.equal(
        String(member(choice, 'object')).toUpperCase(),
        link.object.toUpperCase(),
      );
    }
  });

  it('a query nothing matches answers the "Not found" page as a success', async () => {
    const answered = await liveCall('GetAbapKeywordDocumentation', {
      query: 'QQXQZQNOHITQQXQ',
      detail: 'medium',
      background: false,
    });
    const page = payloadOf(
      succeeded('GetAbapKeywordDocumentation no hit', answered),
    );
    assert.ok(
      /not found/i.test(String(member(page, 'title'))),
      String(member(page, 'title')),
    );
  });

  it('HandlerSystem keyword_documentation answers the same topic', async () => {
    const link = followed.link;
    if (link === undefined)
      throw new Error('the query case found no topic link');
    const answered = await liveCall('HandlerSystem', {
      action: 'keyword_documentation',
      topic: link.object,
      topic_version: given(link.version),
      language: given(link.language),
      detail: 'medium',
      background: false,
    });
    const page = payloadOf(
      succeeded('HandlerSystem keyword_documentation', answered),
    );
    assert.ok(String(member(page, 'text')).length > 0);
  });
});
