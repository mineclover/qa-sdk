# Pending Work — 2026-11-26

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
- ✅ **`TD-006` Phase 1 완료 (`@qa-sdk/viz-web` Sub-Console 호스트)**: `@qa-sdk/viz-web`이 `@qa-sdk/evidence-flow-bridge`와 연결되어 `sub-console.html`, `drilldown.ts`(`drillDownRefs` 쿼리 라우팅·지문 불일치 fail-closed), 라이브 `artifact-gateway` 봉투 동기화 뷰 제공.

### 기존 완료 이력 (2026-06-04 ~ 06-17)
- ✅ **PRD US-006~012 완료**: `tasks/prd-rlsc-screen-analysis-perspective-packages.json` 상의 당시 acceptance가 통과(`passes: true`)되었다. 이후 구현 소유권은 `pnpm-mcp`로 이동했으며, 현재 qa-sdk에는 `rlsc-analysis` public submodule과 `visbug-bridge` 통합만 유지한다. 현행 사용법은 `docs/guides/rlsc-usage-demo.md`를 따른다.
- ✅ **Lint debt sweep 완료**: `fix/ci-lint-error-sweep` 브랜치의 핵심 변경 사항(oxlint, unicorn, vi.mocked 등)이 이미 main에 머지 또는 체리픽됨. 현재 `pnpm run lint` 통과.
- ✅ **시나리오 9~17 sim-handles drift 해결**: `catalog-store` 핸들이 특정 버전(`v3`, `v4`)을 하드코딩하지 않고 토폴로지 내 모든 버전을 동적으로 반환하도록 수정됨.
- ✅ **시나리오 1~8 HTTP mode 구현 완료**: `wireSimHandles` 및 `createSimGatewayFetch`를 통한 HTTP shim 구현 완료. `SimHandle` 인터페이스 호환성 확보 및 유닛 테스트로 인증 전파/타임아웃 검증 완료.

## 2. 잔여 작업 (Pending)

### 2.1 Docker 컨테이너 Health 상태 복구 [Task #85]
- **상태**: 로컬 환경에 따라 Unhealthy 가능성 존재.
- **Unhealthy 케이스 (리포트 기준)**:
    - `infra-engine-qa-sdk-db-replica-1`: replication 검증 차단
    - `enterprise-pm-qa-sdk-ingest-1`: ingest 흐름 차단
- **조치**: Docker 데몬 접근 가능한 환경에서 로그 분석 및 재시작 필요.

### 2.3 로컬 브랜치 및 워크트리 정리 [Task #84]
- **정리 대상**:
    - 머지된 로컬 브랜치: `temp/pnpm-fix-clean`, `feat/rlsc-perspective-package`, `fix/sim-e2e-audit-recorder` 등 9건.
    - 작업 완료 워크트리: `.worktrees/sim-admin-endpoints`, `.worktrees/lint-sweep`.

## 3. 기술적 부채 (Technical Debt)

- **[TD-001] scenario 16/17 fault KIND 확장**: 현재 `perfWarn`, `pubsubInvalidate` fault가 controller `FaultKind` 정의에 부재하여 시뮬레이션 제약 존재.
- **[TD-002] evidence 멀티라인 처리**: commit 메시지 내 `evidence` 데이터의 줄바꿈 보존 로직 보강 필요.
- **[TD-003] 아키텍처 계층 정합성 개선** ✅ (2026-06-17): `arch:check` 9건 → 0건. `demo-dkg-config` / `dkg-enrichment` 분리, classifier 정정, spec-core convergence barrel 제거.
- **[TD-004] `packages/core/src/meta-semantic/` 동결 및 분리**: 0-consumer 실험 모듈(`meta-semantic/`)의 Cluster E 또는 별도 패키지 분리 여부 결정 및 신규 의존 금지 유지.
- **[TD-005] `PipeGraph`(`@qa-sdk/core` `pipe-spec.ts`) vs `SpecGraph`(`@qa-sdk/core` `graph.ts`) vs `GraphDocument`(`evidence-flow`) 장기 역할 수렴**: 정적 정책·`@register` 흐름은 `GraphDocument`(Cluster A)로 일원화하고 `PipeGraph`와 `SpecGraph` 간 역할/브릿지 정리.
- **[TD-006] 11개 웹·UI 패키지(`packages/*`) 관제 표면 통합 (Phase 1 완료, Phase 2–3 잔여)**: Phase 1(`@qa-sdk/viz-web` `sub-console.html` 호스트) 완료. Phase 2(`registry-ui`, `docs-explorer`) 및 Phase 3(`operational-ontology-web`, `authorization-monitor-web`, `taxonomy-web`) 탭 도킹 잔여 ([control-plane-surface-consolidation.spec.md](./docs/specs/system/control-plane-surface-consolidation.spec.md)).
