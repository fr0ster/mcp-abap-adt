// Refused (decode): tokenUserOf called outside requestIdentityOf.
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

export function route(config: SapConfig): void {
  pool.serve({ identity: requestIdentityOf(config) });
}

export function elsewhere(config: SapConfig): string | undefined {
  return tokenUserOf(config.jwtToken ?? '');
}
