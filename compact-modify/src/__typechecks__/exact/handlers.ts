/**
 * The exact-optional pairing typecheck of compact-modify's handlers (no-assertions plan,
 * S2a): each handler takes its definition's schema output, and a definition
 * stated per variant has each variant's output accepted by its handler. Run by `test:check`, under `exactOptionalPropertyTypes` as every
 * project is; never emitted (excluded from the package build).
 */
import { defineTool, type HandlerContext } from '@mcp-abap-adt/lib/handlers';
import type * as z from 'zod';
import {
  TOOL_DEFINITION as HandlerActivate,
  handleHandlerActivate,
} from '../../handlers/handleHandlerActivate';
import {
  TOOL_DEFINITION as HandlerLock,
  handleHandlerLock,
} from '../../handlers/handleHandlerLock';
import {
  TOOL_DEFINITION as HandlerRun,
  handleHandlerRun,
} from '../../handlers/handleHandlerRun';
import {
  TOOL_DEFINITION as HandlerTransport,
  handleHandlerTransport,
} from '../../handlers/handleHandlerTransport';

/** The arguments `H` takes. */
type ArgsOf<H> = H extends (context: HandlerContext, args: infer A) => unknown
  ? A
  : never;

/** `true` when every output of `S` is an argument `H` takes. */
type Accepts<S extends z.ZodType, H> = [z.output<S>] extends [ArgsOf<H>]
  ? true
  : false;

export const pairings = [
  defineTool(HandlerActivate, handleHandlerActivate),
  defineTool(HandlerLock, handleHandlerLock),
  defineTool(HandlerRun, handleHandlerRun),
  defineTool(HandlerTransport, handleHandlerTransport),
];

export const handlerActivateOnprem: Accepts<
  (typeof HandlerActivate.variants)['onprem']['inputSchema'],
  typeof handleHandlerActivate
> = true;

export const handlerActivateCloud: Accepts<
  (typeof HandlerActivate.variants)['cloud']['inputSchema'],
  typeof handleHandlerActivate
> = true;

export const handlerLockOnprem: Accepts<
  (typeof HandlerLock.variants)['onprem']['inputSchema'],
  typeof handleHandlerLock
> = true;

export const handlerLockCloud: Accepts<
  (typeof HandlerLock.variants)['cloud']['inputSchema'],
  typeof handleHandlerLock
> = true;

export const handlerRunOnprem: Accepts<
  (typeof HandlerRun.variants)['onprem']['inputSchema'],
  typeof handleHandlerRun
> = true;

export const handlerRunCloud: Accepts<
  (typeof HandlerRun.variants)['cloud']['inputSchema'],
  typeof handleHandlerRun
> = true;
