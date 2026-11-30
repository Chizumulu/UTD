# 4-F 장기 운영·장애 복구 검증 (운영 비활성)

4-D의 실제 격리 Git 발행/예약/재시작/동시성 테스트 및 4-B 복구 테스트 유지. 4-F는 임시 bare Git에 실제 36회 스캔과 합성 RSS 영상(6회당 1개)을 입력, 2~3개 CAS checkpoint commit/scan, 실제 git gc 이후 pack/index bytes와 checkpoint.json 크기를 측정한다. 결과 로그 CHITEKO_STORAGE_REHEARSAL. 실제 운영 데이터 증가나 압축률을 보장하지 않는다. 1/3/5년은 10분 주기, 하루 2기사, 측정 증가량의 2배 여유로 외삽한다. 영상 중심 표본은 경기/정정/검토의 크기를 대표하지 않을 수 있다. 8/24 MiB record 및 700/900 MiB packed warning/stop, 원격 GitHub size 측정과 로컬 pack은 다를 수 있다. 실제 상태와 season 변경(15팀 210경기 고정 가드) 및 아카이브 분할/보존 정책은 운영 전 별도 결정. 임계치 넘으면 자동 삭제나 강제 푸시 대신 운영자 검토.

API: 10분 주기는 하루 144회, 연간 52,560회. 정상 GitHub 수집 5~6회/scan, 최대 24회/scan(2 attempts × 2 rounds × 6); RSS 최대 4회/scan. 이 수치는 수집만 포함, 비공개 저장소 권한 확인/영수증/기타 UTD 작업 제외. 최대 144 GitHub read/hour는 unauthenticated 60/hour를 넘길 수 있으므로 인증된 제한 권한이 필요. GitHub GITHUB_TOKEN 1000/hour/repo 공유 기준, 별도 비공개 저장소 자격 증명 및 실제 quota/Retry-After는 운영 전 확인. 공개 표준 Actions 무료, Pages 한도(사이트 1 GB/월 대역폭 100 GB soft 등) 별도. https://docs.github.com/en/actions/concepts/billing-and-usage https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits . 비공개 데이터나 backup artifact 공개 금지. 4-F에서 실제 비용이 발생하지 않도록 네트워크 없는 테스트만 수행.

100개 동시 피드 요청 single-flight, 캐시 만료 후 장애/복구, ID 역행/상충 바이트/배포 중 매니페스트 교체, held/withdrawn/중복/oversize/timeout 검증 추가. 롤백은 오래된 공개 feed 바이트 재게시 대신 최신 sequence에서 정정/철회, 독립 백업 복원은 새 빈 저장소에만. 실제 운영 발행 adapter/자격증명/정기 스케줄/플래그/원격 저장소/실제 Pages 발행 미구성. #181/#182, Worker/KV, 운영 배포 변경 없음.

4-E eed75b0 소스 브라우저에서 자동 팝업이 직접 뉴스 허브를 가리는 경쟁 상태 발견(실제 Pages 60건 통과). 운영 opt-in 뉴스 경로/화면에서는 팝업 준비 전후 및 fallback/canOpen 단계에서 재검사하여 차단한다. 비활성 기존 경로는 기존 동작 유지. 직접 허브 클릭 후 팝업이 나타나지 않는지도 검사한다.
