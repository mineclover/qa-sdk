# Pending Work — 2026-11-27

모노레포 상태 동기화 및 잔여 작업 정리. (로컬 `main` 체크포인트 진행 중, 원격 미푸시)

## 1. 완료된 작업 (Completed / Known-Good State)

### 2026-11-26 Known-Good State
- ✅ **Wave 1–3 (`#15`–`#20`) & 가이드 정렬**: 코어/브릿지/치트시트 가이드 반영 완료 (`7e68720d`, `b1be5822`).
- ✅ **`qa-sdk ↔ evidence-flow` 경계·용어·토폴로지 스펙 고정**: 상호운용 경계, 관측 브릿지, 2계층 관제 표면 용어(`evidence-flow` Portal 상위 + `qa-sdk` Sub-Console 상세), 6-클러스터 토폴로지 규칙 정립 (`docs/specs/system/evidence-flow-*.md`, `control-plane-terminology.spec.md`, `multi-cluster-topology.rule.md`).
- ✅ **Tier-4 브릿지 패키지 `@qa-sdk/evidence-flow-bridge` 분리**: `ObservationBindingSpec`, `bindRuntimeObservation`, `buildRuntimeObservationEnvelope`, `deriveControlPlaneProjection`, `gateway-client` (`POST/GET /api/v1/protocols` fail-closed 클라이언트) 구현 및 검증 완료.
- ✅ **실제 Rust `evidence-studio-cli` + 라이브 HTTP `artifact-gateway` 폐루프 실검증**: `@register` FSM(`RespectTransitions`) 5케이스 라운드트립(`scripts/evidence-flow-roundtrip.*`), `runtime.observation` + `model.conformance` 이중 봉투 HTTP 200 게시·조회 및 400 `contract_violation` 거부 검증(`scripts/evidence-flow-gateway-live.*`), 2계층 관제 UI 프로토타입(`scripts/render-control-plane-ui.*`) 완료.
- ✅ **핵심 원자 타입 SSOT 단일화**: `ExecutionMode`, `AddressContextRecord`, `MetricStatus`, `MetricValue` 및 카탈로그 타입을 `@qa-sdk/core` 단일 진실 공급원으로 통합(`demo-snapshot`, `spec-core`, `convergence`, `dkg` 반영; 무의존성 `browser-codec` 및 이질 도메인 `QualityGate`는 의도적 독립 유지).
- ✅ **핵심 개념 3축 스펙 정립**: 식별자·해시 계층([identity-hierarchy.spec.md](./docs/specs/system/identity-hierarchy.spec.md)), 7종 그래프 소유권 지도([graph-taxonomy.spec.md](./docs/specs/system/graph-taxonomy.spec.md)), 5단계 검증 생명주기·`ConstraintDef` 분리([verification-rule-lifecycle.spec.md](./docs/specs/system/verification-rule-lifecycle.spec.md)) 문서화 및 `def validate` 통과.
- ✅ **8개 핵심 스펙 `approved` 승격 & `TD-005`/`TD-006` 로드맵 확정**: 핵심 경계/용어/토폴로지/개념/통합 가이드 8종 `lifecycle: approved` 승격, `@qa-sdk/core` `DkgConstraintDef` 별칭 내보내기, 11개 `packages/*` 웹 UI → `@qa-sdk/viz-web` Sub-Console 통합 지도([control-plane-surface-consolidation.spec.md](./docs/specs/system/control-plane-surface-consolidation.spec.md)) 확정.
- ✅ **`TD-006` Phase 1–3 완료 (`@qa-sdk/viz-web` Sub-Console 통합 호스트)**: `@qa-sdk/viz-web`이 `@qa-sdk/evidence-flow-bridge`·`viz-core/ontology-graph`와 연결되어 `sub-console.html`, `drilldown.ts`, 라이브 `artifact-gateway` 동기화 및 5개 운영 웹 표면(`registry-ui`, `docs-explorer`, `operational-ontology-web`, `authorization-monitor-web`, `taxonomy-web`) 탭 도킹(`docked-views.ts`) 완료.
- ✅ **`TD-004` / `TD-005` / `TD-001` 해소**: `arch:verify`에 `meta-semantic/` 외부 import 차단 Freeze Guard 추가 (`75/75`), `@qa-sdk/engine`에 `PipeGraph → SpecGraph` 단방향 투영기(`projectPipeGraphToSpecGraph`) 구현, `simulations/enterprise-pm/services/canary-controller` `FAULT_KINDS` (`perf-warn`, `pubsub-invalidate-drop`) 7/7 테스트 실검증 완료.

### 기존 완료 이력 (2026-06-04 ~ 06-17)
- ✅ **PRD US-006~012 완료**: `tasks/prd-rlsc-screen-analysis-perspective-packages.json` 상의 당시 acceptance가 통과(`passes: true`)되었다. 이후 구현 소유권은 `pnpm-mcp`로 이동했으며, 현재 qa-sdk에는 `rlsc-analysis` public submodule과 `visbug-bridge` 통합만 유지한다. 현행 사용법은 `docs/guides/rlsc-usage-demo.md`를 따른다.
- ✅ **Lint debt sweep 완료**: `fix/ci-lint-error-sweep` 브랜치의 핵심 변경 사항(oxlint, unicorn, vi.mocked 등)이 이미 main에 머지 또는 체리픽됨. 현재 `pnpm run lint` 통과.
- ✅ **시나리오 9~17 sim-handles drift 해결**: `catalog-store` 핸들이 특정 버전(`v3`, `v4`)을 하드코딩하지 않고 토폴로지 내 모든 버전을 동적으로 반환하도록 수정됨.
- ✅ **시나리오 1~8 HTTP mode 구현 완료**: `wireSimHandles` 및 `createSimGatewayFetch`를 통한 HTTP shim 구현 완료. `SimHandle` 인터페이스 호환성 확보 및 유닛 테스트로 인증 전파/타임아웃 검증 완료.

## 2. 잔여 작업 (Pending)

### 2.1 Docker 컨테이너 Health 상태 복구 [Task #85]
- **상태**: 2026-11-27 확인 시점 로컬 기동 컨테이너 0건(`docker ps` 비어 있음). Docker Compose 스택 기동 시 replica/ingest health 재확인 필요.
- **참고 대상**: `infra-engine-qa-sdk-db-replica-1`, `enterprise-pm-qa-sdk-ingest-1`.

### 2.3 로컬 브랜치 및 워크트리 정리 [Task #84]
- **상태**: 구 병합 브랜치/워크트리(`temp/pnpm-fix-clean`, `.worktrees/*`)는 정리됨. 현재 `.claude/worktrees/*` 활성 워크트리 5건은 의도적 보존 중(별도 요청 시에만 정리).

## 3. 기술적 부채 (Technical Debt)

- **[TD-001] scenario 16/17 fault KIND 확장** ✅ (2026-11-27 검증): `canary-controller/src/fault/types.ts`에 `perf-warn`, `pubsub-invalidate-drop` 구현 및 `fault-injector.test.ts` 7/7 통과 확인.
- **[TD-002] evidence 멀티라인 처리**: commit 메시지 내 `evidence` 데이터의 줄바꿈 보존 로직 보강 필요.
- **[TD-003] 아키텍처 계층 정합성 개선** ✅ (2026-06-17): `arch:check` 9건 → 0건. `demo-dkg-config` / `dkg-enrichment` 분리, classifier 정정, spec-core convergence barrel 제거.
- **[TD-004] `packages/core/src/meta-semantic/` 동결 및 차단** ✅ (2026-11-27): `scripts/verify-analysis-os.ts`에 외부 패키지 import 0건 Freeze Guard(`75/75`) 강제 완료.
- **[TD-005] `PipeGraph` → `SpecGraph` 단방향 투영** ✅ (2026-11-27): `packages/engine/src/adapters/pipe-to-spec.ts` (`projectPipeGraphToSpecGraph`, `deriveScenarioSpecFromPipeGraph`) 구현 및 `matchViaPathMatcher` 라운드트립 검증 완료.
- **[TD-006] 11개 웹·UI 패키지(`packages/*`) 2계층 통합 (Phase 1–3 도킹 완료)** ✅ (2026-11-27): `@qa-sdk/viz-web` `sub-console.html` + `docked-views.ts`로 5개 운영 표면 도킹 완료(`SUB_CONSOLE_DOCK_SLOTS` 5/5 `docked`; 데모 4종·`weighted-ui` 독립 유지). 향후 배포 시 단독 정적 서버 엔트리포인트만 점진 비활성화.
