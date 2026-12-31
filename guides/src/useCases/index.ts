/** Every use case, in the order of the profiles: the source the profiles are made from and checked against. */
import { CHANGES_USE_CASES } from './changes.js';
import { CODE_USE_CASES } from './code.js';
import { DEBUG_USE_CASES } from './debug.js';
import { DEVELOPMENT_USE_CASES } from './development.js';
import { MODEL_USE_CASES } from './model.js';
import { OWN_USE_CASES } from './own.js';
import { QUALITY_USE_CASES } from './quality.js';
import { SUPPORT_USE_CASES } from './support.js';
import type { UseCase } from './types.js';

export const SHIPPED_USE_CASES: readonly UseCase[] = [
  ...CODE_USE_CASES,
  ...MODEL_USE_CASES,
  ...CHANGES_USE_CASES,
  ...QUALITY_USE_CASES,
  ...SUPPORT_USE_CASES,
  ...DEBUG_USE_CASES,
  ...DEVELOPMENT_USE_CASES,
  ...OWN_USE_CASES,
];
