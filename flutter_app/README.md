# Weather Style (Weather Map App)

날씨 기반 스마트 코디 추천 및 옷장 관리·쇼핑 기능을 제공하는 Flutter + Node.js(Express) 풀스택 애플리케이션입니다.

## 주요 기능

- **날씨 기반 코디 추천**: 현재 위치(`geolocator`) 및 날씨 정보를 바탕으로 AI/규칙 기반 코디 추천 (`/recommend-smart`, `/api/ai/outfit`)
- **나만의 옷장 관리**: 의류 이미지 업로드 및 조회/삭제 (`/closet`, `/closet/upload`)
- **즐겨찾기 & 히스토리**: 추천 결과 즐겨찾기 및 기록 관리 (`/api/favorites`, `/api/history`)
- **회원 & 마이페이지**: 회원가입, 로그인, 프로필 이미지 변경, 30일 탈퇴 유예 기간, 알림 설정 (`/auth/*`, `/notifications/settings`)
- **장바구니 & 주문/배송**: 장바구니 DB 연동 및 주문·배송 조회 (`/cart`, `/orders`)

## 프로젝트 구조

```text
Weather Map App/
├── flutter_app/   # Flutter 클라이언트 (Android / Web / Desktop)
└── server/        # Node.js Express 백엔드 (MySQL, JWT, Multer, Anthropic SDK)
```

## 실행 방법

### 1. 백엔드 서버 (`server/`)

```bash
cd server
npm install
# .env 파일에 PORT, DB_HOST, DB_PORT, JWT_SECRET, ANTHROPIC_API_KEY 등 설정
npm start
```

기본 서버 포트는 `http://localhost:3001` 입니다.

### 2. Flutter 클라이언트 (`flutter_app/`)

```bash
cd flutter_app
flutter pub get
flutter run
```

- 로컬 개발 시 `lib/main.dart`의 `_baseUrl`을 `http://localhost:3001` (Android 에뮬레이터는 `http://10.0.2.2:3001`)로 맞춰 실행합니다.
- 정적 분석 및 테스트:
  ```bash
  flutter analyze
  flutter test
  ```
