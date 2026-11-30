# 4-E 공개 뉴스 피드 연결 (운영 비활성)

명시적인 window.UTD_CHITEKO_PUBLIC_FEED_ENABLED === true 에서만 동작한다. 현재 어떤 HTML/설정/스케줄에도 이 플래그를 등록하지 않는다. 기존 preview 주입은 보존한다. PC 리포트/뉴스 진입 및 기존 자동 팝업 큐에서 지연 로딩하며 모바일은 직접 기사 URL에서만 요청한다. 추가 모바일 메뉴 없음. 기존 팝업 키와 리포트 경로 유지. 실패 시 일반 리포트/오늘의 경기 또는 기사 미공개 안내로 돌아간다.

동일 출처 publication.json → 선언된 feed SHA-256 → 실제 bytes → manifest 재확인. HTTPS/브라우저 Web Crypto 필요(로컬 테스트는 secure context). 체크섬은 동일 출처 배포 일관성 확인이며 별도 서명이나 서버 위변조 방어는 아님. 2 MiB 제한, timeout 3.5초, 엄격한 공개 필드 및 기사 형식 검사, held/withdrawn 거부, 중복 ID 및 상충 사본 거부. 페이지 내 60초 메모리 캐시와 single-flight, 동일 세션 publication ID 역행 및 동일 ID 다른 바이트 거부. 만료 뒤 실패하면 캐시 폐기; localStorage에 기사 저장 없음. 열린 화면에 실시간 철회 반영은 아직 제공하지 않으며 다음 진입/요청에서 갱신된다. 운영 feed가 존재할 때만 build manifest에 digest를 추가한다. 실제 feed 파일은 추가하지 않았다.

소스/Pages 브라우저 테스트에 네트워크 응답 모의 4건 추가(PC, mobile permalink, checksum mismatch, disabled). 실제 운영 네트워크/발행 및 활성화는 별도 단계. 기존 UI CSS 및 알림 코드는 그대로 유지.
