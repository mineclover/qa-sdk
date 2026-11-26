// @def.boundary spec-engine-system
// @def.doc spec-engine-system

/**
 * spec-transition — Transition Spec DSL.
 *
 * raw coordinate 위에 state semantics를 덧씌우는 해석 계층.
 * 상태는 축(axis)으로 표현한다.
 */

// ── Types ────────────────────────────────────────────────
export type {
  EffectKind,
  MatchMode,
  CoordinatePattern,
  MatchPattern,
  BindDef,
  StateCondition,
  InputCondition,
  StateAssignment,
  OutputMutation,
  EffectDef,
  TransitionSpec,
  TransitionInstance,
  ValidationIssue,
  ValidationResult,
} from './transition.types.js';

export { EFFECT_KINDS } from './transition.types.js';

// ── Schema Validation ────────────────────────────────────
export { validateTransitionSpec } from './transition.schema.js';

// ── Catalog Validation ───────────────────────────────────
export { validateWithCatalog } from './catalog-validator.js';

// ── Registry ─────────────────────────────────────────────
export { TransitionRegistry } from './transition.registry.js';

// ── Match Adapter ────────────────────────────────────────
export {
  deriveEventKey,
  coordToConstraints,
  transitionMatchToScenarioSteps,
} from './match-adapter.js';

// ── State Store ──────────────────────────────────────────
export type { StateStore } from './state-store.js';
export { InMemoryStateStore } from './state-store.js';

// ── Bind Extractor ───────────────────────────────────────
export { extractBind } from './bind-extractor.js';
export type { BindResult, BindError } from './bind-extractor.js';

// ── Input Validator ──────────────────────────────────────
export { validateInput } from './input-validator.js';
export type { InputViolation, InputValidationResult } from './input-validator.js';

// ── Output Applier ───────────────────────────────────────
export { applyOutput } from './output-applier.js';

// ── Engine ───────────────────────────────────────────────
export { TransitionEngine } from './transition-engine.js';
export type { TransitionResult, TransitionEvent } from './transition-engine.js';

// ── Decode Adapter ───────────────────────────────────────
export { decodeAddressContext } from './decode-adapter.js';

// ── Finite State Model Verification ──────────────────────
export {
  UNSET_AXIS_VALUE,
  buildTransitionStateModel,
  verifyTransitionSpecs,
  type TransitionModelAxis,
  type BuildTransitionStateModelInput,
} from './transition-state-model.js';

// ── Demo Specs ───────────────────────────────────────────
export {
  CART_CHECKOUT_SPEC,
  USER_LOGIN_SPEC,
  PAYMENT_CAPTURE_SPEC,
  DEMO_TRANSITION_SPECS,
} from './demo-transition-specs.js';
