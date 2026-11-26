# AI Development Mandates — qa-sdk

이 문서는 AI 에이전트가 본 프로젝트에서 개발 및 변경을 수행할 때 반드시 준수해야 하는 기술적 가이드라인을 정의합니다.

## 🔄 AI Feedback Loop (실시간 영향도 피드백)

모든 AI 에이전트는 유의미한 코드 변경(논리 수정, 패키지 추가, API 변경 등)을 수행한 후, 반드시 다음 명령을 실행하여 시스템 영향을 자가 진단해야 합니다.

```bash
pnpm arch:feedback
```

### 피드백 루프의 구성
1.  **API Impact Regression Tests**: `scripts/api-impact-analyzer.test.ts` 및 `scripts/ai-feedback-loop.test.ts` 검증 (`QA_FEEDBACK_FULL_TEST=1`일 때 전체 workspace `pnpm test` 실행).
2.  **Lint Check**: `oxlint --deny-warnings packages/`로 문법 오류 및 lint 위반 탐지.
3.  **Architectural Boundaries**: 5계층(Foundation → ... → Consumer) 의존성 원칙 위반 여부 검사 (`check-dependency-boundaries.ts`).
4.  **API Impact Gate**: `--strict` 모드로 OpenAPI/소비자 영향도 변경 검증 (`api-impact-analyzer.ts --strict`).
5.  **Analysis Accuracy**: `pnpm run arch:verify`로 분석 시스템 정합성 및 툴체인 규칙 검증.
6.  **API Impact Baseline**: `pnpm run arch:impact:baseline`으로 API 영향도 베이스라인 정합성 확인.

## 🛡️ 아키텍처 원칙

1.  **단방향 의존성**: 하위 계층은 상위 계층을 절대 참조할 수 없습니다. (Violation 발견 시 즉시 리팩토링)
2.  **임팩트 기반 개발**: `index-meta`, `weighted-index` 등 Fan-In이 높은 핵심 패키지 수정 시에는 `pnpm arch:usage`로 영향 범위를 먼저 파악해야 합니다.
3.  **스펙 우선 (Spec-First)**: 모든 API 변경은 `oa-sdk`의 OpenAPI 스펙과 동기화되어야 합니다.
4.  **경계 명시**: 신규 패키지나 모듈 생성 시 `index.ts` 상단에 `@def.boundary` 및 `@def.doc` 태그를 반드시 명시합니다.

## 📝 메모리 및 상태 관리

- 작업 완료 후에는 `PENDING_WORK.md`를 최신화하여 현재 시스템의 'Known-Good State'와 잔여 부채(TD)를 명확히 기록합니다.
- 아키텍처 결정 사항은 `archi new session`을 통해 공식 거버넌스 이력으로 남깁니다.
