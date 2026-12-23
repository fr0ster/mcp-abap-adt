/**
 * `GetLongText`, live, on premise, read only: each committed long-text
 * fixture (`tests/fixtures/long-texts`) names a text — a form's definition,
 * standard texts, one with umlauts — and holds the lines `RFC_READ_TEXT`
 * gave for it (on premise, 2026-12-23). The tool reads the text by its key
 * from `STXH` and `STXL` and decodes it here; its lines must be those, line
 * for line, and its header must carry the key asked.
 *
 * One case per text. The fixtures were recorded on the on-premise system
 * this suite runs on, so a text not returned fails its case. The fixture cut into several rows by us (`…_SPLIT.json`) is the
 * same text as `TEXT_EDI_RECHNUNG_ST_D`, so it has no live case of its own.
 *
 * Compact `HandlerGetData` with `text_object` reads one of them through the
 * same handler.
 *
 * On premise only: the SQL read of these tables is served there; on ABAP
 * Cloud the ledger names the reason.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { longTextFixture } from '../../helpers/longTextPreview';
import { liveCall, liveSuite } from '../helpers/live';
import { member, payloadOf, succeeded } from './ownObjects';

/** The answer read for `fixture` holds its one text, its lines as RFC_READ_TEXT gave them. */
function readsAsRfc(
  fixture: string,
  raw: Parameters<typeof succeeded>[1],
): void {
  const { key, expected } = longTextFixture(fixture);
  const answer = succeeded(`GetLongText ${fixture}`, raw);
  const payload = payloadOf(answer);
  assert.equal(member(payload, 'unread'), undefined, answer.text);
  const texts = member(payload, 'texts');
  assert.ok(Array.isArray(texts), answer.text.slice(0, 500));
  // The fixtures were recorded on the on-premise system the suite runs on:
  // a text not returned is a selection that went wrong, never skipped.
  assert.equal(texts.length, 1, answer.text.slice(0, 500));
  const [text] = texts;
  assert.equal(member(text, 'name'), key.TDNAME);
  assert.equal(member(text, 'id'), key.TDID);
  assert.equal(member(text, 'language'), key.TDSPRAS);
  assert.deepEqual(
    member(text, 'lines'),
    expected.map((line) => [line.TDFORMAT, line.TDLINE]),
  );
}

liveSuite(['onprem'], 'SAPscript texts read from their tables', () => {
  it("a form's definition is read as RFC_READ_TEXT gave it", async () => {
    const raw = await liveCall('GetLongText', {
      object: 'FORM',
      name: 'ZSK_INVOICE_SS',
      id: 'DEF',
      language: 'E',
    });
    readsAsRfc('FORM_ZSK_INVOICE_SS_DEF_E.json', raw);
  });

  it('a standard text is read as RFC_READ_TEXT gave it', async () => {
    const raw = await liveCall('GetLongText', {
      object: 'TEXT',
      name: 'HG-E',
      id: 'ST',
      language: 'E',
    });
    readsAsRfc('TEXT_HG-E_ST_E.json', raw);
  });

  it('a standard text with umlauts is read as RFC_READ_TEXT gave it', async () => {
    const raw = await liveCall('GetLongText', {
      object: 'TEXT',
      name: 'EDI_RECHNUNG',
      id: 'ST',
      language: 'D',
    });
    readsAsRfc('TEXT_EDI_RECHNUNG_ST_D.json', raw);
  });

  it('compact HandlerGetData with text_object reads the standard text as RFC_READ_TEXT gave it', async () => {
    const raw = await liveCall('HandlerGetData', {
      text_object: 'TEXT',
      text_name: 'HG-E',
      text_id: 'ST',
      text_language: 'E',
    });
    readsAsRfc('TEXT_HG-E_ST_E.json', raw);
  });

  it('a name pattern selects the texts it matches and no other', async () => {
    const raw = await liveCall('GetLongText', {
      object: 'TEXT',
      name: 'EDI_RECHNUN*',
      id: 'ST',
      language: 'D',
    });
    const answer = succeeded('GetLongText pattern', raw);
    const texts = member(payloadOf(answer), 'texts');
    assert.ok(Array.isArray(texts), answer.text.slice(0, 500));
    for (const text of texts) {
      const name = member(text, 'name');
      assert.ok(
        typeof name === 'string' && name.startsWith('EDI_RECHNUN'),
        answer.text.slice(0, 500),
      );
    }
  });
});
