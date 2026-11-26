// @def.boundary evidence-flow-observation-bridge
// @def.doc evidence-flow-observation-bridge

export type {
  ObservationDimensionWire,
  ExecutionStatusWire,
  EvidenceAssuranceLevelWire,
  ConformanceVerdictWire,
  EgressRoleWire,
  TransformStateWire,
  ImplementationRefWire,
  ObservedInputWire,
  ObservedOutputWire,
  ObservedStorageEffectWire,
  ObservedEventWire,
  ObservedTransitionWire,
  RuntimeObservationPayloadWire,
  ProtocolEnvelopeWire,
  BridgeBlockReasonStatus,
  RuntimeObservationBridgeInput,
  RuntimeObservationBridgeResult,
  ControlPlaneProjectionInput,
  ControlPlaneProjection,
} from './runtime-observation-bridge.js';

export {
  EVIDENCE_FLOW_SCHEMA_VERSION,
  EVIDENCE_FLOW_SEMANTICS_VERSION,
  mapVerdictToExecutionStatus,
  buildRuntimeObservationEnvelope,
  deriveControlPlaneProjection,
} from './runtime-observation-bridge.js';

export type {
  ObservationInputBinding,
  ObservationOutputBinding,
  ObservationTransitionBinding,
  ObservationBindingSpec,
  TransitionSnapshotRecord,
  BoundRuntimeObservation,
} from './observation-binder.js';

export { bindRuntimeObservation } from './observation-binder.js';

export type {
  ProtocolKindWire,
  AnyProtocolEnvelopeWire,
  GatewayPublishResult,
  GatewayListResult,
} from './gateway-client.js';

export {
  publishProtocolEnvelopeToGateway,
  listProtocolEnvelopesFromGateway,
} from './gateway-client.js';
