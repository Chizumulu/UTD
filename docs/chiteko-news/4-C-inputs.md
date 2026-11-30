# 4-C 실제 입력 수집 연결 준비 (운영 비활성)

신뢰한 UTD main의 data.js만 기사 입력으로 사용한다. 외부 경기 API의 원시/미확정 결과는 기존 자동화가 검증해 main에 반영할 때까지 별도 기사로 만들지 않는다. 고정 GitHub API 경로에서 main ref→commit→root tree→data.js blob을 읽고 파일 종류, 길이, SHA-1 Git blob ID, SHA-256 내용 증거를 확인한다. 이전 checkpoint가 있으면 main ancestry 및 기존 경기 ID 누락도 검사한다. 수집 전후 main이 이동하면 전체 수집을 한 번 재시도하며 다시 이동하면 실패 처리한다. 15팀, 리그 210경기, 두 컵, 충돌 없는 ID를 요구한다. 실제 data.js는 신뢰된 main 코드이므로 기존 제한적 vm 파서를 사용하며 임의 외부 코드를 받아 실행하지 않는다.

GitHub 요청당 5초 기본 제한, 최대 두 번(일시적 네트워크/429/5xx만); 403 등은 즉시 중단. 데이터 4 MiB, JSON 8 MiB 한도. 토큰은 GitHub API에만 전달하며 URL에 포함하지 않는다. RSS는 기존 고정 YouTube 채널의 제한된 읽기 수집을 사용한다. 영상 장애/미래 업로드 배치는 실패로 표기, 경기 입력은 유지한다. 기존 RSS ledger의 공백 추적·중복 및 최초 업로드 보존을 다음 단계의 prepare에 전달한다. 새 영상의 누락 가능성은 RSS만으로 완전 해소할 수 없다.

수집 모듈은 state를 변경하지 않고 소스와 검증 증거를 반환한다. 수동 read-only CLI: node automation/chiteko-news/probe-inputs.mjs --read-only (운영에서는 신뢰된 main에서만). 자동 스케줄, 원격 체크포인트, 발행, Worker/KV 연결은 추가하지 않았다. 무료 공개 GitHub API는 요청 한도에 유의하며 운영 시 인증된 읽기 토큰과 호출 빈도를 제한한다. 1회 안정 수집 시 GitHub 5회(이전 SHA가 달라지면 6회) 및 RSS 1~2회 요청. 실제 운영 네트워크 검사는 추후 진행한다. 테스트는 실제 repo data.js 바이트와 모의 HTTP/RSS를 사용한다.
