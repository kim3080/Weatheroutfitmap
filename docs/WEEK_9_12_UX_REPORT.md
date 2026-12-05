# 📋 9~12주차 프로젝트 UX/UI 개선 보고서 — OpenWeatherMap (Weather Style)

- **교과목**: 프로젝트 UX/UI 개선
- **프로젝트명**: OpenWeatherMap (Weather Style) — 날씨 기반 스마트 코디 추천 & 옷장·쇼핑 앱
- **작성자**: 김재호 (2024136091 · `2024136091@g.shingu.ac.kr`)
- **대상 기간**: 9~12주차

---

## 1. 9~10주차: 핵심 기능 통합 및 UX 여정 설계

- **전체 프로젝트 구조 통합 (`6021cdb`)**
  - Flutter 클라이언트(`flutter_app/`)와 Node.js Express + MySQL 백엔드(`server/`) 구조로 통합하고, GPS 기반 날씨 조회(`/recommend-smart`), 옷장 업로드(`/closet/upload`), 즐겨찾기(`/api/favorites`), 히스토리(`/api/history`) 흐름을 연결했습니다.
- **사용자 여정 스토리보드 설계 (`storyboard-01.pdf`)**
  - `01 앱 실행 → 02 도시 검색 → 03 날씨 정보 확인 → 04 코디 추천 → 05 5일 예보 → 06 즐겨찾기 저장`의 6단계 여정을 설계하고, 각 화면에 **Nielsen 10대 휴리스틱(H01~H09)** 근거를 매핑했습니다.

---

## 2. 11~12주차: 무중단 폴백 및 커머스·회원 UX 확장

- **AI API 장애 대비 규칙 기반 폴백 (`84b8b51`)**
  - 외부 AI API 크레딧 부족 또는 응답 오류 시에도 기온·날씨 상태에 맞춘 규칙 기반 코디 추천(`fallbackRecommendation`)이 자동 동작하도록 구현해 사용자 흐름 단절을 방지했습니다.
- **회원·커머스 UX 확장 (`14889e2`, `c0dbfb2`)**
  - 프로필 이미지 변경, **30일 탈퇴 유예 기간 및 탈퇴 취소**, 장바구니 DB 영속 저장(`/cart`), 주문/배송 조회(`/orders`), 알림 설정(`/notifications/settings`) 화면을 구현했습니다.
- **Flutter Web 로컬 포트 CORS 해결 (`713f860`)**
  - Flutter Web 실행 시 매번 달라지는 로컬 포트(`http://localhost:<port>`)를 정규식으로 허용해 웹 환경 연결 오류를 해결했습니다.
