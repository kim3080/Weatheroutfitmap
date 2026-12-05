# 🎨 프로젝트 UX/UI 개선 — Weather Style (OpenWeatherApp) 발표 자료

> **과목명**: 프로젝트 UX/UI 개선  
> **프로젝트명**: Weather Style (`OpenWeatherApp`) — 날씨 기반 스마트 코디 추천 & 옷장·쇼핑 앱  
> **작성자 / 연락처**: `2024136091@g.shingu.ac.kr` (GitHub: `2024136091-collab`)

---

## Slide 1. 표지
- **발표 주제**: Weather Style (`OpenWeatherApp`) UX/UI 개선 및 안드로이드 시연
- **과목명**: 프로젝트 UX/UI 개선
- **한 줄 요약**: 날씨·옷장·커머스 기능을 갖춘 Flutter 앱의 **오류 복구, 피드백 명확성, 무중단 추천 UX**를 개선하고 Android/Web 환경에서 검증한 프로젝트

---

## Slide 2. 기존 앱의 UX/UI 문제점 진단
1. **오류 발생 시 막다른 화면 (회복 불가)**:
   - 네트워크/서버 오류 시 빨간 오류 텍스트만 표시되고 재시도 버튼이 없어 사용자가 화면에서 복구할 수 없음
2. **개발자용 문구 노출 (시스템-현실 불일치)**:
   - 배송지 우편번호 `[검색]` 클릭 시 `'우편번호 검색 API를 연동해주세요'`라는 내부 TODO 문구가 그대로 노출됨
3. **외부 API 의존성으로 인한 UX 단절 위험**:
   - AI API 크레딧 부족 시 추천 화면이 멈추거나, 이미지 URL 로드 실패 시 빈 화면/깨진 UI 노출 위험

---

## Slide 3. UX/UI 개선 사항 (Before → After)
| 개선 영역 | 개선 전 (Before) | 개선 후 (After) |
| :--- | :--- | :--- |
| **오류 복구 UX** | 에러 텍스트만 중앙 표시, 이탈 외 방법 없음 | 공통 `_buildErrorView`에 아이콘 + **`[다시 시도]`** 버튼 제공 |
| **사용자 안내 문구** | 개발자용 TODO 문구 SnackBar 노출 | `"우편번호 검색 기능은 준비 중입니다. 주소를 직접 입력해 주세요."` |
| **이미지·로딩 피드백** | 네트워크 이미지 실패 시 UI 깨짐 우려 | `errorBuilder` 대체 아이콘 + `CircularProgressIndicator` 제공 |
| **AI 추천 무중단성** | API 오류 시 추천 실패 | 서버 내 **규칙 기반 코디 추천 폴백**으로 중단 없는 결과 제공 |
| **Flutter Web 연결** | 포트 불일치 시 CORS 차단 | `localhost` 전 포트 CORS 허용으로 웹·모바일 동시 대응 |

---

## Slide 4. 모바일 주요 화면 구성 (Figma 390×844 기준)
- **홈 (OOTD)**: 현재 위치 기온(`geolocator`) + 오늘의 추천 코디 이미지(`errorBuilder` 적용) + 추천 아이템
- **날씨 상세**: 실시간 기온·습도·풍속 + Pull-to-Refresh + 오류 시 `[다시 시도]` 복구 UI
- **나만의 옷장**: `image_picker` 의류 사진 업로드(`/closet/upload`) 및 목록 관리
- **장바구니 · 주문/배송 · 마이페이지**: 장바구니 DB 저장, 주문 조회, 30일 탈퇴 유예 및 알림 설정

---

## Slide 5. 시스템 아키텍처 & 실측 검증 결과
- **Client**: Flutter (`http`, `geolocator`, `image_picker`, `shared_preferences`, `intl`)
- **Backend & DB**: Node.js + Express (`server/server.js`), MySQL, JWT, Multer, Anthropic SDK + 규칙 기반 폴백
- **실측 검증 로그**:
  - `flutter analyze`: **0 error**
  - `flutter test`: **`WeatherStyleApp smoke test` — All tests passed!**
  - `node --check server/server.js`: **문법 검사 통과**

---

## Slide 6. 안드로이드 시연 영상 & Q&A
> **[안드로이드 시연 영상 삽입 영역 — 실기기/에뮬레이터 녹화본]**
- **시연 동선 (60~90초)**:
  1. 홈(OOTD) & 실시간 날씨 조회
  2. 나만의 옷장 이미지 업로드 & AI 코디 추천
  3. 장바구니 담기 → 주문 내역 및 마이페이지(우편번호 안내·알림 설정)
- **Android 연결**:
  - 실기기(USB): `adb reverse tcp:3001 tcp:3001`
  - 에뮬레이터: `lib/main.dart` `_baseUrl = 'http://10.0.2.2:3001'`
