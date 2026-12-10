/**
 * `@mcp-abap-adt/http` keeps every name it exported before its code moved to
 * `@mcp-abap-adt/server-runtime` (19.2.0), checked by the compiler:
 * `npm --prefix http run test:check` compiles this file. The lists are
 * 19.1.0's published `dist`, values and types apart: each value is read as
 * a value, so one that is gone or only a type stops the check; each type
 * as a type.
 *
 * Nothing runs here: it is not a test file, and the runner never loads it.
 */

import * as http from '../index';
import * as launcher from '../launcher';

/** 19.1.0's `@mcp-abap-adt/http`: its values. */
export const httpValues = [
  http.HTTP_PARAMETERS,
  http.HTTP_ROWS,
  http.StreamableHttpServer,
  http.httpParameters,
  http.readHttpConfig,
];

/** 19.1.0's `@mcp-abap-adt/http`: its types. */
export type HttpTypes = [http.HttpConfig, http.StreamableHttpServerOptions];

/** 19.1.0's `@mcp-abap-adt/http/launcher`: its values. */
export const launcherValues = [
  launcher.httpHelp,
  launcher.launch,
  launcher.main,
];

/** 19.1.0's `@mcp-abap-adt/http/launcher`: its types. */
export type LauncherTypes = [
  launcher.HttpLauncherDeps,
  launcher.HttpLauncherOptions,
];
