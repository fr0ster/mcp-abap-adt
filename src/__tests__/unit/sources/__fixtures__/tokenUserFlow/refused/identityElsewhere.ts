// Refused (decode): requestIdentityOf's result goes beyond the pool's identity.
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

export function route(config: SapConfig): string | undefined {
  const identity = requestIdentityOf(config);
  pool.serve({ identity });
  return identity;
}
