# 4-D 발행 연결 엔진 (운영 비활성)

기본 모드는 disabled이며 저장소/API 호출을 하지 않는다. 명시적 rehearsal 모드와 저장소/수집/발행/영수증 adapter를 모두 전달해야 작동한다. production 모드는 거부한다. 실제 연결 시 collectNewsInputs, 비공개 비동기 저장소 및 Pages 영수증 검증을 사용하도록 인터페이스를 맞췄으며 Pages 영수증은 async read/commit을 지원한다. 이 단계에서 실제 운영 publisher, 스케줄, 자격증명, 원격 저장소는 구성하지 않는다.

수집→prepare(CAS 저장, rehearsal 소유 표시)→reservePublication(CAS 저장)→기존 배포 영수증 확인→정확한 예약 bytes를 발행 adapter에 전달→영수증 재확인. 예약이 남아 있으면 새 스캔보다 먼저 회복한다. prepare 이후 중단도 동일 stage로 재개한다. 기존 임의 offline preview 및 타 엔진 예약은 자동 승격하지 않는다. CAS 충돌은 최대 3회 재조회한다. 발행 응답 유실/검증 실패는 동일 digest를 보존하여 다음 명시적 실행에서 복구한다. 실제 publisher는 publicationId 단조 증가와 바이트 단위 멱등성을 보장해야 한다. 장기 미확인 예약은 차단 상태로 유지하고 운영자 검토 필요. 영수증이 아직 보이지 않는 것을 발행 실패로 단정하지 않는다.

실제 Git rehearsal adapter는 remote 없는 로컬 bare 저장소의 전용 refs/heads/chiteko-news-rehearsal만 변경한다. source ancestor 확인, 예약 SHA-256, publication ID 비교, 기존 tree 보존, update-ref CAS를 사용한다. main 및 원격은 절대 갱신하지 않는다. 테스트에서 별도 임시 Git 저장소에 실제 feed commit을 만들고 모의 Pages receipt로 확인한다. 실제 운영 공개 GitHub main 발행 adapter와 자격증명, 이벤트/Pages 배포 트리거 검증은 운영 활성화 이전 후속 단계에서 필요하다. 현재 소스/Pages 브라우저 동작은 변경하지 않는다.

무료 운영은 기존 공개 Linux Actions 및 비공개 저장 전용 구조를 유지한다. 10분 간격을 가정하면 하루 144회 수집(정상 GitHub 720~864 read 요청/일); 실제 주기는 미설정이며 한도와 Git 저장소 성장량을 확인하여 결정한다. 준비/예약/영수증 각각 별도 CAS commit이므로 빈번한 스캔의 누적 저장량도 4-F에서 실측한다. 비공개 artifact/비밀 노출 금지. 운영 자동화는 비활성.
