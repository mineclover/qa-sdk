// @def.boundary qa-sdk-core-system
// @def.doc qa-sdk-core-system

/**
 * Shared Observation Atomic Types (Cluster C/D SSOT).
 *
 * `convergence`, `spec-core`, `dkg` 등에서 중복 선언하던
 * `ExecutionMode`와 `AddressContextRecord`의 단일 진실 공급원.
 */

export type ExecutionMode = 'live' | 'test' | 'synthetic' | 'replay';

export type MetricStatus = 'ok' | 'warning' | 'critical';

export interface MetricValue {
  readonly id: string;
  readonly name: string;
  readonly value: number;
  readonly status: MetricStatus;
  readonly detail?: string;
  readonly target?: string;
  readonly measuredAt?: string;
}

export interface AddressContextRecord {
  readonly address_context: Record<string, string>;
  readonly timestamp: string;
  readonly log_id?: string;
  readonly trace_id?: string;
  readonly session_id?: string;
  readonly event_key?: string;
  readonly actor_id?: string;
  readonly user_id?: string;
  readonly execution_mode?: ExecutionMode;
  readonly execution_id?: string;
}
