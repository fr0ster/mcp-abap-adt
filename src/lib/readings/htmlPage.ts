/**
 * An HTML page SAP answers an error with — the application server's own page
 * for an uncaught exception, a proxy's, a logon page — as the text a reader
 * sees. The page is markup, styles and an image written into it: 9,700
 * characters measured on premise (2026-12-31) around two sentences.
 *
 * Plain linear string code, as `gatewayHtml.ts`.
 */

import { htmlText } from './results/gatewayHtml';

/** The elements whose content is no text of the page. */
const NOT_SHOWN = ['style', 'script'] as const;

/** `html` without its `<name …>…</name>` elements; one never closed ends the page. */
function without(html: string, name: string): string {
  const lower = html.toLowerCase();
  let kept = '';
  let from = 0;
  for (;;) {
    const open = lower.indexOf(`<${name}`, from);
    if (open < 0) return kept + html.slice(from);
    kept += html.slice(from, open);
    const close = lower.indexOf(`</${name}`, open);
    if (close < 0) return kept;
    from = close;
  }
}

/** Whether `body` is an HTML page: it begins with its doctype or its root. */
function isHtmlPage(body: string): boolean {
  const start = body.trimStart().slice(0, 14).toLowerCase();
  return start.startsWith('<!doctype html') || start.startsWith('<html');
}

/**
 * The text of an HTML page, a line per line that holds any; `body` as it is
 * where it is no HTML page, or a page with no text.
 */
export function readableBody(body: string): string {
  if (!isHtmlPage(body)) return body;
  const shown = NOT_SHOWN.reduce(without, body);
  const text = htmlText(shown)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n');
  return text === '' ? body : text;
}
