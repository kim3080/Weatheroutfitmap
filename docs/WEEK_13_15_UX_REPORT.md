# 📋 13~15주차 프로젝트 UX/UI 개선 및 최종 검증 보고서 — OpenWeatherMap

- **교과목**: 프로젝트 UX/UI 개선
- **프로젝트명**: OpenWeatherMap (Weather Style)
- **작성자**: 김재호 (2024136091 · `2024136091@g.shingu.ac.kr`)
- **대상 기간**: 13~15주차 (최종 점검일: 2026-12-06)

---

## 1. 13주차: 감점 요인 점검 및 환경 복구 (`f215e9f`)

- **Android 프로젝트 및 SDK 복구**: 삭제되어 있던 `flutter_app/android/` 디렉토리와 로컬 Flutter SDK 누락 파일을 복구해 `flutter test` 실행 환경을 정상화했습니다.
- **제출용 문서 정비**: 기본 템플릿 상태였던 `flutter_app/README.md`를 프로젝트 구조·실행·테스트 중심으로 작성하고, `server/.env`의 `.gitignore` 보호를 확인했습니다.

---

## 2. 14주차: UX/UI 결함 개선 (`bd69a83`, `c837a75`)

- **공통 오류 복구 UI (`_buildErrorView`) 추출**
  - `_buildHomeScreen()`과 `_buildWeatherScreen()`에서 오류 시 빨간 텍스트만 표시되던 문제를 해결하기 위해, 에러 아이콘 + 안내 문구 + **`[다시 시도]` 버튼**을 제공하는 `_buildErrorView()`를 구현했습니다.
- **로그인 화면(`LoginScreen`) 사용성 개선**
  - `SingleChildScrollView` 적용으로 모바일 키보드 오버플로우 방지.
  - 이메일 빈 값/형식 및 비밀번호 빈 값 사전 검증, 비밀번호 보기/숨기기 토글, 에러 박스 UI, `로그인 없이 둘러보기` 경로를 추가했습니다.
- **우편번호 `[검색]` 기능 및 이미지 폴백**
  - 개발자 TODO 문구 노출을 제거하고, 클릭 시 실제 주소/우편번호를 선택해 입력하는 다이얼로그를 구현했습니다.
  - `Image.network` 로드 실패 시 `errorBuilder` 대체 아이콘이 표시되도록 확인했습니다.

---

## 3. 15주차: Gemini API 전환, 발표·포트폴리오 제작 및 최종 검증

- **Gemini API 전환 (`@google/genai` · `gemini-4-hydrogen`)**
  - `/recommend-smart`, `/closet/upload` (멀티모달), `/api/ai/outfit` (스트리밍) 엔드포인트를 최신 Gemini SDK로 전환하고 실제 API 응답을 검증했습니다.
- **발표자료 & 15쪽 포트폴리오 PDF 제작**
  - 오리지널 디자인(Warm Stone + Charcoal + Sky/Amber) 15쪽 포트폴리오 PDF(`김재호_FE_포트폴리오.pdf`) 및 8쪽 통합 발표자료 PDF(`OpenWeatherMap_UX_UI_개선_통합발표자료.pdf`) 생성 완료.
- **최종 실측 검증 결과**:
  - `flutter analyze`: **0 error**
  - `flutter test`: **`WeatherStyleApp smoke test` — All tests passed!**
  - `node --check server/server.js`: **문법 검사 통과**
  - GitHub 백업: `https://github.com/kim3080/Weatheroutfitmap` (`main` 브랜치)
