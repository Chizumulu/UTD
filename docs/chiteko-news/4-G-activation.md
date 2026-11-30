# 4-G 운영 전환 준비 — 아직 비활성

기존 main 배포 workflow 변경 없음. 별도 뉴스 workflow는 main + Chizumulu/UTD + 저장소 변수 CHITEKO_NEWS_ENABLED=true 일 때만 job 실행. 10분 cron 정의는 Draft에만 존재하며 변수 미등록 상태에서는 job skipped. 운영 단계의 실제 시작은 별도 승인 후.

1. 4-G 최신 CI 모두 성공 확인 및 사용자 승인 후 Draft 해제/병합. 이 시점 변수/marker 없으므로 뉴스 비활성.
2. 전용 비공개 Git 저장소 생성(내부 ledger 보존, public/fork 금지), ID 확인. private repo metadata+contents read/write만 허용하는 별도 fine-grained PAT 또는 GitHub App 자격 증명. 공개 UTD publish용 자격 증명은 UTD contents write만. 서로 다른 credentials, 기본 GITHUB_TOKEN은 read-only. PAT/App으로 main update해야 기존 Pages push trigger가 발생한다(GITHUB_TOKEN push는 일반적으로 후속 workflow를 트리거하지 않음). Branch protection/ruleset이 update를 막으면 중단하고 승인된 경로를 별도 설계; 보호 우회 금지.
3. chiteko-news-production environment 구성, main만 허용. 자동 실행을 원하면 매회 수동 승인 요구하지 않도록 별도 결정. repository variables CHITEKO_STATE_REPO, CHITEKO_STATE_REPO_ID, environment secrets CHITEKO_STATE_TOKEN, CHITEKO_PUBLISH_TOKEN 등록. secret을 채팅/로그/URL/공개 artifact에 넣지 않는다.
4. 별도 승인 후 main에 chiteko-news-enabled.json { "version":1, "enabled":true } 추가. feed 파일 없으면 UI 비활성 유지. variable CHITEKO_NEWS_ENABLED=true 마지막에 설정. 수동 workflow_dispatch 한 번 실행, 실제 private ref/예약/공개 feed/Pages 영수증 확인. 첫 관측은 baseline이라 과거 뉴스 폭발 발행 없음. 이후 스케줄.
5. 발행기: fixed UTD Git Data API에서 main/ancestry/tree/marker/기존 feed를 확인, public schema+digest/monotonic ID, 단일 feed tree entry, non-force update-ref. concurrent main 갱신시 재조회 최대 3회. 결과 불명확 시 기존 예약 유지. 실제 remote access/Pages evidence는 아직 모의 테스트만. Pages build는 marker+feed 두 파일 있을 때만 UI flag 삽입.
6. 중단: 변수 false 먼저, 실행 중 job 종료 확인, marker 제거 커밋으로 UI 비활성화, 필요시 공개 feed 삭제(과거 Git 공개 이력은 남음), private checkpoint 보존. 재활성화 전 pending receipt 검토. 용량 경고/중단 유지, 아카이브 분할 및 시즌 변경은 추후. 실제 운영 연결/저장소 생성/secret/변수/marker/발행/병합은 이 PR에서 수행하지 않는다.

비공개 상태를 공개 Actions artifact로 업로드하지 않으며 runner는 scratch bare Git을 삭제한다. 인증 실패/권한/원격 제한은 자동 우회하지 않는다. 실제 Pages 배포 및 비공개 저장소 검증, 무료 플랜 quota는 활성화 시 확인 필요.
