---
def:
  id: system-specs-rules-index
  type: knowledge
  knowledge_kind: convention
  lifecycle: approved
  owner_system: definition-catalog
  scope: meta
  aspect: proposal_design
  tier: layout
  depth: overview
  tags: [structural, convention, index]
  links:
    - target: aspect-naming-convention
      type: refs
    - target: cases-md-convention
      type: refs
    - target: test-md-convention
      type: refs
    - target: validator-suppression-tags
      type: refs
    - target: catalog-purity-bridge
      type: refs
    - target: change-simulation-precedence
      type: refs
    - target: link-type-usage
      type: refs
    - target: markdown-navigation-health
      type: refs
    - target: facet-test-isolation-rule
      type: refs
    - target: layer-separation
      type: refs
    - target: coordinate-storage
      type: refs
    - target: aspect-evolution-index
      type: refs
    - target: design-usefulness-audit
      type: refs
    - target: package-surface-separation-rule
      type: refs
    - target: federated-architecture-governance
      type: refs
    - target: evidence-flow-interop-boundary
      type: refs
    - target: control-plane-terminology
      type: refs
    - target: multi-cluster-topology
      type: refs
    - target: identity-hierarchy
      type: refs
    - target: graph-taxonomy
      type: refs
    - target: verification-rule-lifecycle
      type: refs
    - target: control-plane-surface-consolidation
      type: refs
sources:
  - scripts/design-usefulness-audit.mjs
  - scripts/package-surfaces.mjs
  - scripts/report-package-surfaces.mjs
  - scripts/verify-analysis-os.ts
  - docs/specs/system/design-usefulness-audit.rule.md
  - docs/specs/system/package-surface-separation.rule.md
---

# System-level Rules & Conventions Index

## 목적 ^purpose

`docs/specs/system/` 는 qa-sdk 의 system-wide rule / convention 문서를 수집한다. 본 인덱스는 대표 `*.rule.md` 규약 문서와 관련 proposal 을 한 화면으로 묶어 발견성을 제공한다. `qa-sdk def list --type=rule` 로도 동일 목록에 접근할 수 있다.

---

## Rules (`*.rule.md` 대표 문서)

| 문서 | 요지 |
|---|---|
| [aspect-naming-convention](./aspect-naming-convention.rule.md) | `DEF_ASPECT` 에 신규 aspect 값을 추가할 때의 `{role}_{parent-stem}` 네이밍 + 매핑 규율 |
| [cases-md-convention](./cases-md-convention.rule.md) | `.cases.md` — consumer-driven 기대 시나리오 문서 작성 규칙 |
| [test-md-convention](./test-md-convention.rule.md) | `.test.md` — provider-side 테스트 문서 작성 규칙 |
| [validator-suppression-tags](./validator-suppression-tags.rule.md) | `@def.ignore`/`suppress` 태그로 validator 경고를 억제할 때의 규율 |
| [catalog-purity-bridge](./catalog-purity-bridge.rule.md) | `definition-catalog` 는 DB 의존 없는 순수 라이브러리 — 브릿지는 `definition-service` 가 담당 |
| [change-simulation-precedence](./change-simulation-precedence.rule.md) | 구조적 변경은 코드 커밋 전 시뮬레이션 선행 |
| [link-type-usage](./link-type-usage.rule.md) | LinkType 6종 사용 규칙 (contains / depends_on / implements / refines / constrains / traces_to) |
| [markdown-navigation-health](./markdown-navigation-health.rule.md) | Hyalo를 Markdown navigation link health에만 사용하는 책임 경계 |
| [facet-test-isolation](./facet-test-isolation.rule.md) | 격리 테스트 패키지 운영 규칙 + 서비스 온보딩 절차 |
| [layer-separation](./layer-separation.rule.md) | data / validator / workflow / tooling 4 계층 책임 모델 + workflow smoke 원칙 |
| [coordinate-storage](./coordinate-storage.rule.md) | weighted-index 좌표를 저장할 때 `(prefix_id, version, address)` VersionedIndex 패턴 필수 |
| [design-usefulness-audit](./design-usefulness-audit.rule.md) | 실행 증거 없는 설계 문서/패키지를 keep/prove/quarantine/remove로 판정하는 감사 규칙 |
| [package-surface-separation](./package-surface-separation.rule.md) | package surface를 coordinate kernel, observability runtime, definition catalog, decision evidence, spec analysis, governance tooling, taxonomy, profile, operational ontology, authorization, motion, simulation, visual analysis, verification, demo, quarantine으로 분리하는 승격/격리 규칙 |
| [federated-architecture-governance](./federated-architecture-governance.rule.md) | 원본 업무 시스템을 재구현하지 않고 식별자·mapping·관계·변경 증거를 관리하는 중간 연결 시스템의 책임 분리 |
| [evidence-flow-interop-boundary](./evidence-flow-interop-boundary.rule.md) | `evidence-flow` 정적 선언·의무 검증과 `qa-sdk` 런타임 관측·좌표/Exact-Pin 사이의 책임 경계 및 4대 중복 해소 규칙 |
| [control-plane-terminology](./control-plane-terminology.spec.md) | `qa-sdk ↔ evidence-flow` 통합 관제 표준 용어 규약(8대 충돌 용어 분리, 6종 식별·증거 어휘, 프로토타입 네이밍 규칙) |
| [multi-cluster-topology](./multi-cluster-topology.rule.md) | 6대 다중 클러스터(A–F) 소유권, 공통 원자 타입 SSOT, 동결·격리 경계 규칙 |
| [identity-hierarchy](./identity-hierarchy.spec.md) | 6종 핵심 식별자·해시(`SourceRef`~`VerdictDigest`)의 발급 주체, 카디널리티, 권위 한계 규약 |
| [graph-taxonomy](./graph-taxonomy.spec.md) | 생태계 7종 그래프(`GraphDocument`, `PipeGraph`, `SpecGraph`, `RuntimeGraph`, `Definition`, `DKG`, `Federation`) 소유권 및 수렴 규칙 |
| [verification-rule-lifecycle](./verification-rule-lifecycle.spec.md) | 5단계 규칙·검증 생명주기(설계→정적→스펙→런타임→게이트) 및 `ConstraintDef` 3층 분리 규약 |
| [control-plane-surface-consolidation](./control-plane-surface-consolidation.spec.md) | TD-005 그래프 수렴(`PipeGraph`·`SpecGraph`·`GraphDocument`) 및 TD-006 11개 웹·UI 패키지 2계층 통합 지도 |

---

## 관련 Proposal / Index

- [aspect-evolution-index](../../proposals/aspect-evolution-index.md) — 3-RFC 통합 허브 (aspect-vocab-split / aspect-schema-hierarchy / domain-hierarchy)
- [domain-hierarchy](../../proposals/domain-hierarchy/README.md) — domain 계층 RFC + 실측 리뷰

---

## CLI 진입점

```bash
# rule 확장자 문서만 필터
qa-sdk def list --type=rule

# 소스 파일 확장자 일반 필터 (cases / test / todo 등도 동일)
qa-sdk def list --ext=rule
qa-sdk def list --ext=cases
qa-sdk def list --ext=test

# 개별 규칙 본문 조회
qa-sdk def body aspect-naming-convention
qa-sdk def context aspect-naming-convention

# package surface / usefulness audit 검증
corepack pnpm arch:surfaces
corepack pnpm arch:verify
corepack pnpm docs:usefulness-audit -- --format json --all
```

---

## 비고

- `doc_type` frontmatter 는 대부분 `spec` 으로 통일되어 있어 `--type=rule` CLI 플래그는 **소스 파일 확장자** (`source_path LIKE '%.rule.md'`) 기준으로 필터링한다. 내부적으로 `DefListFilter.ext` 를 사용한다.
- 추가 규율이 필요할 때는 `docs/specs/system/<topic>.rule.md` 를 생성하고 본 인덱스에 `refs` 링크를 추가한다.

## 검증 ^validation

```bash
node packages/cli/dist/index.js def validate
corepack pnpm arch:verify
node scripts/design-usefulness-audit.mjs --format json --all
```
