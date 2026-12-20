/** Every use case, the source the profiles are made from. */
import { ANALYSIS_USE_CASES } from './analysis.js';
import { DEVELOPMENT_USE_CASES } from './development.js';
import { OWN_USE_CASES } from './own.js';
import { SUPPORT_USE_CASES } from './support.js';
import type { UseCase } from './types.js';

export const SHIPPED_USE_CASES: readonly UseCase[] = [
  ...ANALYSIS_USE_CASES,
  ...DEVELOPMENT_USE_CASES,
  ...SUPPORT_USE_CASES,
  ...OWN_USE_CASES,
];
