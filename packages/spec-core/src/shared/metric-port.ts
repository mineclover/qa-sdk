/** convergence MetricValue/MetricStatus와 구조 호환 — kernel tier 격리용 */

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

import type { AddressContextRecord } from '@qa-sdk/core';

export type { AddressContextRecord };
