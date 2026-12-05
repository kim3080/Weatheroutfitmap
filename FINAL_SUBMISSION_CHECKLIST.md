# 📋 OpenWeatherMap (프로젝트 UX/UI 개선) 최종 제출 체크리스트

> **작성자**: 김재호 (2024136091 · `2024136091@g.shingu.ac.kr`)  
> **최종 점검일**: 2026-12-05

1. **포트폴리오 웹사이트 링크**: `https://weather-outfit.apps.grok.bot/` (`HTTP 200 OK` 확인)
2. **GitHub 저장소**: `https://github.com/2024136091-collab/Weatheroutfitmap` (`2024136091-collab` 계정 로그인 후 `git push origin main` 필요)
3. **PDF 자료**:
   - 15쪽 포트폴리오 PDF: `김재호_FE_포트폴리오.pdf`
   - 6쪽 발표자료 PDF: `OpenWeatherMap_발표자료.pdf`
   - UX 스토리보드 PDF: `storyboard.pdf`
4. **로컬 다운로드 허브**: `http://127.0.0.1:4101/` (`index.html`)
5. **메인화면 캡처 & 시연 영상 (직접 확보 필요)**:
   - `https://weather-outfit.apps.grok.bot/` 로그인 후 웹 가로(`1440×900`) & 모바일 S24+(`412×915`) 캡처
   - **Figma 프로토타입 시연 영상**: `https://www.figma.com/proto/zlUuQF7yUDfR312CdYy8RV/board?page-id=49%3A8&node-id=145-6&scaling=contain&content-scaling=fixed&starting-point-node-id=145-2&hide-ui=1&hotspot-hints=0` 실행 화면을 ShareX 등으로 녹화 (`Downloads/OpenWeatherMap_Figma_시연영상.mp4`)
   - **Android 시연 영상**: USB 연결 시 `adb reverse tcp:3001 tcp:3001` 후 녹화
6. **실측 검증 결과**:
   - `flutter analyze`: **0 error**
   - `flutter test`: **`WeatherStyleApp smoke test` — All tests passed!**
   - `node --check server/server.js`: **통과**
