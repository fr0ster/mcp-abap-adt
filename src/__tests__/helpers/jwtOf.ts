/**
 * A real-shaped JWT for a test: `header.payload.signature`, the header and
 * the payload base64url JSON, the signature an arbitrary string (nothing
 * here verifies one; SAP does).
 */
export function jwtOf(
  claims: Record<string, unknown>,
  signature = 'test-signature',
): string {
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
  return `${part({ alg: 'RS256', typ: 'JWT' })}.${part(claims)}.${signature}`;
}
