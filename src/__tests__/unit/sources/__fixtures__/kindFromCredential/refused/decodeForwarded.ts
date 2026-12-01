// Refused (decode, decode): a token handed to a function that parses its
// parameter as JSON (as `parseJson` does) is a decode at the call, and the
// parse inside it is one too.
import type { SapConfig } from '@mcp-abap-adt/connection';

function parsedText(text: string): unknown {
  return JSON.parse(text);
}

export function claimsOf(config: SapConfig): unknown {
  return parsedText(config.jwtToken ?? '');
}
