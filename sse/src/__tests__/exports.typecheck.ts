/**
 * `@mcp-abap-adt/sse` keeps every name it exported before its code moved to
 * `@mcp-abap-adt/server-runtime` (19.2.0), checked by the compiler:
 * `npm --prefix sse run test:check` compiles this file. The lists are
 * 19.1.0's published `dist`, values and types apart: each value is read as
 * a value, so one that is gone or only a type stops the check; each type
 * as a type.
 *
 * Nothing runs here: it is not a test file, and the runner never loads it.
 */

import * as sse from '../index';
import * as launcher from '../launcher';

/** 19.1.0's `@mcp-abap-adt/sse`: its values. */
export const sseValues = [
  sse.SSE_PARAMETERS,
  sse.SSE_ROWS,
  sse.SseServer,
  sse.readSseConfig,
  sse.sseParameters,
];

/** 19.1.0's `@mcp-abap-adt/sse`: its types. */
export type SseTypes = [sse.SseConfig, sse.SseServerOptions];

/** 19.1.0's `@mcp-abap-adt/sse/launcher`: its values. */
export const launcherValues = [
  launcher.launch,
  launcher.main,
  launcher.sseHelp,
];

/** 19.1.0's `@mcp-abap-adt/sse/launcher`: its types. */
export type LauncherTypes = [
  launcher.SseLauncherDeps,
  launcher.SseLauncherOptions,
];
