// Refused: the same property, but in an object another function returns —
// only the named builder's returned property may take the identity.
import type { SapConfig } from '@mcp-abap-adt/connection';

function tokenUserOf(token: string): string | undefined {
  return token.split('.')[1];
}

function requestIdentityOf(config: SapConfig): string | undefined {
  return tokenUserOf(config.jwtToken ?? '');
}

const pool = {
  serve(request: { identity?: string | undefined }): string | undefined {
    return request.identity;
  },
};

export function otherContext(config: SapConfig): {
  requestIdentity: string | undefined;
} {
  return { requestIdentity: requestIdentityOf(config) };
}

export function route(config: SapConfig): void {
  const identity = requestIdentityOf(config);
  pool.serve({ identity });
}
