# 4-B 비공개 영구 저장소 준비 (운영 비활성)

현재 공개 UTD 저장소는 소스 및 향후 공개용 allowlist 피드만 유지한다. 내부 체크포인트에는 기사 정정·보류·검토 이력이 있으므로 별도의 비공개 저장소가 필요하다. 실제 저장소 이름/ID/자격증명은 아직 정하지 않았으며 생성하지 않는다. `verifyPrivateRepository`는 GitHub API에서 저장소 ID·정확한 이름·private visibility·비포크·활성·읽기/쓰기 권한·용량을 확인한다. 공개 UTD는 거부한다. `openPrivateCheckpoint`는 명시적 인증과 저장소 검증 없이는 연결하지 않으며 매 쓰기 전에 재확인한다. 토큰은 URL/파일/로그에 넣지 않는다. Git 인증은 별도 최소 권한 credential helper로 제공해야 한다; 실제 credential 일치, GitHub App 설치 및 권한 변경 제한은 운영 연결 전 확인한다. 기존 범용 Git 체크포인트는 테스트용으로 유지한다. 운영 스케줄/비밀/remote/Worker/KV는 추가하지 않는다.

저장 용량: 체크포인트 JSON 전체 바이트 8 MiB 경고, 24 MiB 쓰기 중단(기존 Git 읽기 버퍼 32 MiB 대비 여유), 전용 원격 GitHub size 값 700 MiB 경고, 900 MiB 신규 연결/쓰기 중단. 이는 자체 보수적 한도이며 GitHub 강제 한도/과금 기준이 아니다. 경고와 차단을 반환하고 기존 저장 상태는 삭제하지 않는다. Git 압축 비율·누적 변경률에 따라 장기 용량은 달라지므로 실제 운영에서 상태 크기와 원격 size를 추적하고 임계치 전에 분할/별도 아카이브를 설계한다. 현재 공개 피드의 100건 조회 범위와 내부 장기 이력은 별개다. 자동 삭제나 자동 강제 푸시는 하지 않는다(기존 CAS lease 사용).

로컬 백업: 명시적인 remote 없는 전용 bare Git 저장소의 state ref 전체 Git bundle과 SHA-256 manifest를 별도 owner-only 디렉터리에 생성한다. 새 빈 bare 저장소만 복구 가능, 기존 저장소나 ref 덮어쓰기 금지. bundle 해시/크기/헤드/시퀀스/상태 해시/전체 커밋 수/fsck 검증 후 원자적 ref 생성. 백업 중 동시 갱신은 감지해 재시도한다. 백업은 내부 데이터를 포함하며 암호화되지 않으므로 운영에서는 사용자 관리 암호화 디스크 또는 제한된 별도 저장소로 복제하고, 공개 Actions artifact에는 올리지 않는다. 백업 checksum은 우발적 손상 검사용이며 공격자에 의한 manifest 동시 교체에 대한 서명은 아니다. 원격 Git 전체 이력 가져오기 및 실제 독립 사본 보존 주기/권한은 추후 운영 연결 전에 구성한다. 권장 주간 백업/월간 복원 검사, 실제 스케줄 비활성. 저장소가 삭제되거나 접근이 끊기면 별도 사본 없이는 영구 보존을 보장할 수 없다.

무료 구조: 공개 UTD의 표준 GitHub-hosted Linux Actions에서 신뢰된 main 코드만 실행하고 비공개 Git 저장소는 저장 전용으로 사용한다. 비공개 Actions·유료 러너·LFS·유료 AI API 사용 없음. 공개 PR에 비밀/내부 checkpoint/backup artifact 노출 금지. 실제 무료 플랜과 비용 제한은 활성화 직전 다시 확인한다. 공식 정책 https://docs.github.com/en/billing/concepts/product-billing/github-actions 및 https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits 참고.

테스트는 모의 GitHub API와 임시 로컬 bare Git 저장소만 사용하며 백업/복원/손상/동시성/용량 경계/미확인 발행 예약 보존을 검사한다. 실제 운영 검증은 아님.
