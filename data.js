// 치웨미 인베스트먼트 NRFA 리그 원 - 26/27 시즌 데이터베이스

// ===== 시즌/라운드 날짜 정보 =====
// SEASON_START: 시즌 개막일 (참고용, 화면 로직에는 쓰이지 않음)
// "N주차" 표기와 다음 라운드 시작일은 이제 이 파일을 직접 수정할 필요가 없습니다.
// - 화면 상단의 "N주차" 는 roundsData(완료된 라운드 수)와 scheduledRounds(다음 라운드의 kickoffDate)를 보고
//   app.js에서 자동으로 계산합니다.
// - 라운드가 끝나면 지금처럼 해당 라운드를 scheduledRounds에서 roundsData로 옮기고 스코어만 채워주면,
//   주차 표기와 다음 라운드 시작일은 알아서 갱신됩니다.
const SEASON_START = '2026-07-12';

// ===== 리그 운영 방식 =====
// 15개 팀이 홈·원정으로 한 번씩 만나는 시즌이라 총 30라운드(팀당 28경기)입니다.
// 매직넘버는 이 값을 기준으로 남은 경기와 각 팀의 이론상 최대 승점을 계산합니다.
const SEASON_TOTAL_ROUNDS = 30;

// ===== 연기경기주차(보충 주차) =====
// 정규 라운드 번호를 차지하지 않는 "연기된 경기만 모아 치르는 주차"입니다.
// scheduledRounds/roundsData에는 다른 주차와 똑같이 roundN 키로 순서대로 들어가지만(순서/집계용),
// 화면에는 "N주차" 대신 "연기경기주차"로 표시되고 정규 주차 번호 계산에서는 빠집니다.
//   예) round15 → 15주차, round16(연기경기주차) → "연기경기주차", round17 → 16주차(정규)
// 새 연기경기주차가 생기면 해당 키만 아래 배열에 추가하고, 그 뒤 정규 라운드는 한 키씩 밀어서 입력해주세요.
const MAKEUP_ROUND_KEYS = ['round16'];
const MAKEUP_WEEK_POSITIONS = new Set(MAKEUP_ROUND_KEYS.map(k => parseInt(k.replace('round', ''), 10)));
function isMakeupWeek(pos) { return MAKEUP_WEEK_POSITIONS.has(Number(pos)); }
// 순서(roundN의 N) → 정규 주차 번호. 연기경기주차는 직전 정규 번호를 그대로 돌려줍니다.
function regularWeekNumber(pos) {
  pos = Number(pos);
  let n = pos;
  MAKEUP_WEEK_POSITIONS.forEach(p => { if (p <= pos) n -= 1; });
  return n;
}
function weekLabelKo(pos) { return isMakeupWeek(pos) ? '연기경기주차' : `${regularWeekNumber(pos)}주차`; }
function weekLabelEn(pos, prefix, sep) {
  if (isMakeupWeek(pos)) return 'Makeup Week';
  return `${prefix || 'Week'}${sep === undefined ? ' ' : sep}${regularWeekNumber(pos)}`;
}

// ===== 라운드별 경기 하이라이트 영상 링크 =====
// roundKey(round1, round2 ...)를 키로, 해당 라운드의 치주물루 경기 하이라이트 유튜브 링크를 담습니다.
const matchHighlights = {
  round1: 'https://www.youtube.com/watch?v=A5dGnTMTpw0',
  round2: 'https://www.youtube.com/watch?v=p5z6sYwoxJc&t=359s',
  round3: 'https://youtu.be/goM_m99MrDQ?si=coMD5rW48IhFYh0q',
  round10: 'https://www.youtube.com/watch?v=JEBuNaWeewo',
  round12: 'https://www.youtube.com/watch?v=gXAbTbQmExE', // 치바비 2 : 1 치주물루 (9/27)
  round13: 'https://www.youtube.com/watch?v=PL1cSweH95Y', // 치주물루 4 : 0 칠룸바 (10/2)
  round16: 'https://www.youtube.com/watch?v=zA_9akefq5M' // 치주물루 4 : 0 루비리 (10/20, 9주차 연기경기)
};

// ===== 구단 유튜브 코너 - 채널 최신 영상 자동 연동 설정 =====
// "구단 유튜브 코너"는 더 이상 matchHighlights(라운드별 하이라이트)를 쓰지 않고,
// 아래 channelId 채널의 "최신 업로드 영상"을 YouTube Data API v3로 직접 가져와 보여줍니다.
//
// apiKey를 발급받는 방법 (무료):
// 1) https://console.cloud.google.com/ 접속 → 새 프로젝트 생성(또는 기존 프로젝트 선택)
// 2) 왼쪽 메뉴에서 "API 및 서비스" → "라이브러리" → "YouTube Data API v3" 검색 후 "사용 설정"
// 3) "API 및 서비스" → "사용자 인증 정보" → "+ 사용자 인증 정보 만들기" → "API 키" 선택
// 4) 생성된 키를 아래 apiKey 자리에 붙여넣기
//    (선택) 키를 만든 뒤 "키 제한사항"에서 "API 제한"을 YouTube Data API v3로만 제한해두면 더 안전합니다.
//
// uploadsPlaylistId는 채널ID의 "UC"를 "UU"로 바꾼 값입니다(유튜브의 일반적인 규칙).
// 이미 계산해서 넣어뒀으니 따로 수정할 필요 없습니다.
const teamYoutubeChannel = {
  channelId: 'UC5JtIP2gExbPDMbNMFr3aHA', // 창박골 Changbakgol (@changbakgol)
  uploadsPlaylistId: 'UU5JtIP2gExbPDMbNMFr3aHA',
  apiKey: 'AIzaSyCKU3vHbw4uw3cCdhreXi4AnJU5htEauMQ', // 여기에 위에서 발급받은 YouTube Data API v3 키를 넣어주세요
  maxResults: 15
};

// ===== 치주물루 라운드별 상세 (포메이션/득점/교체/최근 상대전적) =====
// starters: 포지션별 선발. goals: 득점 시간(분) 배열. outMin: 교체 아웃 시간('HT'=하프타임)
// subsIn: 교체 투입 선수. pos로 어느 포지션에 들어왔는지 표시하며, 같은 pos를 가진 항목을
//   배열에 나온 순서대로 이어 붙여 이중/삼중 교체 체인을 구성합니다. 자신도 이후 교체되어
//   나갔다면 outMin을 추가로 적어주세요(다음 pos 일치 항목이 그 자리를 이어받습니다).
// subsUnused: 미출전 명단(등번호)
// assists: (선택) goals와 같은 순서의 배열. i번째 골을 도운 선수의 등번호, 어시스트가 없거나 모르면 null.
//   예) goals: ["8'", "78'"], assists: [null, 22]  → 78' 골은 22번이 도움
// recentHistory / historySummary: "최근 상대 전적" 표. 이제는 안 채워도 됩니다!
//   비워두면(필드 자체를 안 써도) 상세보기가 자동으로 다음을 합쳐서 채워줍니다:
//   [이번 경기 결과(roundsData/scheduledRounds에 채운 스코어에서 자동 계산)]
//   + [upcomingMatchHistory[해당 roundKey].recentHistory에 미리 적어둔 과거 시즌 상대전적(있다면)]
//   즉, 8주차부터는 그냥 아래처럼 formation/opponentKo/result/starters/subs만 채우면 끝입니다.
//   (과거처럼 특정 라운드에서 문구를 직접 다르게 쓰고 싶을 때만 recentHistory를 수동으로 적으면
//   그 값이 우선 사용됩니다.)
const matchLineups = {
  round1: {
    formation: "4-2-3-1",
    opponentKo: "치하메 올스타즈 FC",
    result: "3 : 1 승",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파" },
      { pos: "LW", number: 49, nameKo: "쿰부카니 바냐", outMin: "후반" },
      { pos: "CAM", number: 7, nameKo: "디킨스", goals: ["8'", "78'"], assists: [null, 22], outMin: "후반" },
      { pos: "RW", number: 6, nameKo: "벤자민" },
      { pos: "LCM", number: 77, nameKo: "군도", captain: true },
      { pos: "RCM", number: 98, nameKo: "스티브", outMin: "후반" },
      { pos: "LB", number: 5, nameKo: "라반" },
      { pos: "LCB", number: 13, nameKo: "조셉" },
      { pos: "RCB", number: 25, nameKo: "모버트", outMin: "후반" },
      { pos: "RB", number: 2, nameKo: "로날드", outMin: "후반" },
      { pos: "GK", number: 88, nameKo: "티나시" }
    ],
    subsIn: [
      { number: 11, nameKo: "해리", pos: "LW", inMin: "후반", goals: ["76'"], assists: [7] },
      { number: 80, nameKo: "스쿠카", pos: "CAM", inMin: "후반" },
      { number: 10, nameKo: "찰스", pos: "RCM", inMin: "후반" },
      { number: 15, nameKo: "만토", pos: "RCB", inMin: "후반" },
      { number: 3, nameKo: "음롱골라", pos: "RB", inMin: "후반" }
    ],
    subsUnused: ["F9", 20, 66, 90],
    recentHistory: [
      { comp: "26/27 시즌 NRFA 리그 원 1주차", score: "치주물루 3 : 1 치하메", result: "치주물루 승" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 23주차", score: "치하메 2 : 1 치주물루", result: "치하메 승" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 8주차", score: "치주물루 2 : 0 치하메", result: "치주물루 승" },
      { comp: "2024 NRFA 심소 프리미어 리그(8월 8일)", score: "치주물루 1 : 1 치하메", result: "무승부" },
      { comp: "2024 NRFA 심소 프리미어 리그(7월 1일)", score: "치하메 2 : 0 치주물루", result: "치하메 승" },
      { comp: "2024 카스텔컵 예선 플레이오프", score: "치주물루 0 : 3 치하메", result: "치하메 승" }
    ],
    historySummary: "최근 6경기 전적 2승 1무 3패"
  },
  round2: {
    formation: "4-2-3-1",
    opponentKo: "마푸 스타즈 FC",
    result: "0 : 1 패",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파" },
      { pos: "LW", number: 11, nameKo: "해리" },
      { pos: "CAM", number: 7, nameKo: "디킨스" },
      { pos: "RW", number: 6, nameKo: "벤자민", outMin: "후반" },
      { pos: "LCM", number: 77, nameKo: "군도", outMin: "전반" },
      { pos: "RCM", number: 10, nameKo: "찰스", outMin: "후반" },
      { pos: "LB", number: 5, nameKo: "라반" },
      { pos: "LCB", number: 13, nameKo: "조셉" },
      { pos: "RCB", number: 3, nameKo: "음롱골라", captain: true },
      { pos: "RB", number: 25, nameKo: "모버트" },
      { pos: "GK", number: 88, nameKo: "티나시", outMin: "전반", injury: true }
    ],
    subsIn: [
      { number: 49, nameKo: "바냐", pos: "RW", inMin: "후반" },
      { number: 98, nameKo: "스티브", pos: "LCM", inMin: "전반" },
      { number: 80, nameKo: "스쿠카", pos: "RCM", inMin: "후반" },
      { number: 90, nameKo: "마야미코", pos: "GK", inMin: "전반" }
    ],
    subsUnused: [15, 20, 66],
    recentHistory: [
      { comp: "26/27 시즌 NRFA 리그 원 2주차", score: "마푸 1 : 0 치주물루", result: "마푸 승" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 27주차", score: "심보웨 4 : 2 치주물루", result: "심보웨 승" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 13주차", score: "치주물루 2 : 1 심보웨", result: "치주물루 승" }
    ],
    historySummary: "최근 3경기 전적 1승 0무 2패로 열세"
  },
  round3: {
    formation: "4-2-3-1",
    opponentKo: "라이플리 FC",
    result: "1 : 0 승",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파", goals: ["-"], assists: [25] },
      { pos: "LW", number: 11, nameKo: "해리" },
      { pos: "CAM", number: 7, nameKo: "디킨스" },
      { pos: "RW", number: 6, nameKo: "벤자민" },
      { pos: "LCM", number: 99, nameKo: "패트릭" },
      { pos: "RCM", number: 98, nameKo: "스티브" },
      { pos: "LB", number: 5, nameKo: "라반" },
      { pos: "LCB", number: 13, nameKo: "조셉" },
      { pos: "RCB", number: 3, nameKo: "음롱골라", captain: true },
      { pos: "RB", number: 2, nameKo: "로날드" },
      { pos: "GK", number: 90, nameKo: "마야미코" }
    ],
    // 모버트(25)는 교체 출전(TK 골 도움). 교체 시각/아웃 선수는 미확인이라 inMin "-", 아웃 선수에는 outMin을 달지 않았습니다.
    subsIn: [
      { number: 25, nameKo: "모버트", pos: "RB", inMin: "-" }
    ],
    subsUnused: ["F9", 10, 20, 66, 77, 88],
    recentHistory: [
      { comp: "26/27 시즌 NRFA 리그 원 3주차", score: "치주물루 1 : 0 라이플리", result: "치주물루 승" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 28주차", score: "치주물루 2 : 0 라이플리", result: "치주물루 승" },
      { comp: "2025-26 시즌 MNRF 심소 프리미어 리그 1주차", score: "라이플리 5 : 1 치주물루", result: "라이플리 승" }
    ],
    historySummary: "최근 3경기 전적 2승 0무 1패로 우세"
  },
  round4: {
    formation: "4-2-3-1",
    opponentKo: "루베 마스터즈 FC",
    result: "0 : 0 무",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파" },
      { pos: "LW", number: 11, nameKo: "해리", outMin: "후반" },
      { pos: "CAM", number: 7, nameKo: "디킨스" },
      { pos: "RW", number: 6, nameKo: "벤자민" },
      { pos: "LCM", number: 98, nameKo: "스티브" },
      { pos: "RCM", number: 3, nameKo: "음롱골라", captain: true },
      { pos: "LB", number: 5, nameKo: "라반" },
      { pos: "LCB", number: 13, nameKo: "조셉" },
      { pos: "RCB", number: 25, nameKo: "모버트" },
      { pos: "RB", number: 2, nameKo: "로날드", outMin: "후반" },
      { pos: "GK", number: 90, nameKo: "마야미코" }
    ],
    subsIn: [
      { number: 10, nameKo: "찰스", pos: "LW", inMin: "후반" },
      { number: 77, nameKo: "군도", pos: "RB", inMin: "후반" }
    ],
    subsUnused: ["F9", 20, 49, 66, 88],
    recentHistory: [
      { comp: "26/27 시즌 NRFA 리그 원 4주차", score: "루베 0 : 0 치주물루", result: "무승부" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 27주차", score: "치주물루 4 : 1 루베", result: "치주물루 승" },
      { comp: "2025-26 시즌 카스텔컵 지역 단계 3라운드", score: "치주물루 1 : 1 루베 (PSO 4:2)", result: "무승부" },
      { comp: "2025-26 시즌 MNRF 심소 프리미어 리그 2주차", score: "루베 3 : 2 치주물루", result: "루베 승" }
    ],
    historySummary: "최근 4경기 전적 1승 2무 1패로 백중세"
  },
  round5: {
    formation: "4-2-3-1",
    opponentKo: "에크웬데니 FC",
    result: "2 : 0 승",
    starters: [
      { pos: "ST", number: 9, statKey: "F9", nameKo: "음칸다위레", outMin: "전반" },
      { pos: "LW", number: 49, nameKo: "쿰부카니", goals: ["-"], assists: [25] },
      { pos: "CAM", number: 7, nameKo: "디킨스" },
      { pos: "RW", number: 6, nameKo: "벤자민", outMin: "후반" },
      { pos: "LCM", number: 98, nameKo: "스티브", goals: ["-"], assists: [25] },
      { pos: "RCM", number: 3, nameKo: "음롱골라", captain: true },
      { pos: "LB", number: 20, nameKo: "프란시스", outMin: "전반" },
      { pos: "LCB", number: 13, nameKo: "조셉" },
      { pos: "RCB", number: 25, nameKo: "모버트" },
      { pos: "RB", number: 77, nameKo: "군도", outMin: "후반" },
      { pos: "GK", number: 90, nameKo: "마야미코" }
    ],
    subsIn: [
      { number: 22, nameKo: "티모시 카타파", pos: "ST", inMin: "전반" },
      { number: 10, nameKo: "찰스", pos: "RW", inMin: "후반" },
      { number: 5, nameKo: "라반", pos: "LB", inMin: "전반" },
      { number: 8, nameKo: "엑스퍼트", pos: "RB", inMin: "후반" }
    ],
    subsUnused: [11, 66, 80, 88],
    recentHistory: [
      { comp: "26/27 시즌 NRFA 리그 원 5주차", score: "치주물루 2 : 0 에크웬데니", result: "치주물루 승" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 28주차", score: "치주물루 5 : 1 에크웬데니", result: "치주물루 승" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 11주차", score: "에크웬데니 2 : 2 치주물루", result: "무승부" }
    ],
    historySummary: "최근 3경기 전적 2승 1무 0패로 우세"
  },
  round6: {
    formation: "4-2-3-1",
    opponentKo: "에우티니 베테랑스 FC",
    result: "0 : 1 패",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파" },
      { pos: "LW", number: 49, nameKo: "쿰부카니", outMin: "후반" },
      { pos: "CAM", number: 10, nameKo: "찰스", outMin: "전반" },
      { pos: "RW", number: 6, nameKo: "벤자민" },
      { pos: "LCM", number: 98, nameKo: "스티브", outMin: "후반" },
      { pos: "RCM", number: 3, nameKo: "음롱골라", captain: true },
      { pos: "LB", number: 5, nameKo: "라반" },
      { pos: "LCB", number: 13, nameKo: "조셉" },
      { pos: "RCB", number: 25, nameKo: "모버트" },
      { pos: "RB", number: 2, nameKo: "로날드" },
      { pos: "GK", number: 90, nameKo: "마야미코" }
    ],
    subsIn: [
      { number: 11, nameKo: "해리", pos: "LW", inMin: "후반", outMin: "후반" },
      { number: 7, nameKo: "디킨스", pos: "CAM", inMin: "전반" },
      { number: 8, nameKo: "엑스퍼트", pos: "LCM", inMin: "후반" },
      { number: 9, statKey: "F9", nameKo: "임마누엘", pos: "LW", inMin: "후반" }
    ],
    subsUnused: [66, 80, 88],
    recentHistory: [
      { comp: "26/27 시즌 NRFA 리그 원 6주차", score: "에우티니 1 : 0 치주물루", result: "에우티니 승" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 24주차", score: "치주물루 2 : 0 에우티니", result: "치주물루 승(몰수승)" },
      { comp: "2025-26 시즌 MNRF 심소 프리미어 리그 6주차", score: "에우티니 1 : 0 치주물루", result: "에우티니 승" }
    ],
    historySummary: "최근 3경기 전적 1승 0무 2패로 열세"
  },
  round7: {
    formation: "4-2-3-1",
    opponentKo: "젠다 유나이티드 FC",
    result: "4 : 0 승",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파", goals: ["-"], assists: [7], outMin: "후반" },
      { pos: "LW", number: 49, nameKo: "쿰부카니", outMin: "후반" },
      { pos: "CAM", number: 7, nameKo: "디킨스", goals: ["-"], assists: [null] },
      { pos: "RW", number: 6, nameKo: "벤자민", goals: ["-"], assists: [22], outMin: "전반" },
      { pos: "LCM", number: 98, nameKo: "스티브", goals: ["-"], assists: [25], outMin: "후반" },
      { pos: "RCM", number: 99, nameKo: "패트릭" },
      { pos: "LB", number: 5, nameKo: "라반", outMin: "후반" },
      { pos: "LCB", number: 13, nameKo: "조셉" },
      { pos: "RCB", number: 3, nameKo: "음롱골라", captain: true },
      { pos: "RB", number: 25, nameKo: "모버트" },
      { pos: "GK", number: 90, nameKo: "마야미코" }
    ],
    subsIn: [
      { number: 10, nameKo: "찰스", pos: "RW", inMin: "전반" },
      { number: 11, nameKo: "해리", pos: "LW", inMin: "후반" },
      { number: 66, nameKo: "조던", pos: "LB", inMin: "후반" },
      { number: 8, nameKo: "엑스퍼트", pos: "LCM", inMin: "후반" },
      { number: 80, nameKo: "스쿠카", pos: "ST", inMin: "후반" }
    ],
    subsUnused: ["F9", 20, 88],
    recentHistory: [
      { comp: "26/27 시즌 NRFA 리그 원 7주차", score: "치주물루 4 : 0 젠다", result: "치주물루 승" }
    ],
    historySummary: "최근 1경기 전적 1승 0무 0패로 우세"
  },
  round8: {
    formation: "4-2-3-1",
    opponentKo: "치폴로폴로 보이즈 FC",
    result: "0 : 0 무",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파" },
      { pos: "LW", number: 49, nameKo: "쿰부카니 바냐" },
      { pos: "CAM", number: 7, nameKo: "디킨스 니렌다" },
      { pos: "RW", number: 6, nameKo: "벤자민 니렌다" },
      { pos: "LCM", number: 98, nameKo: "스티브 피리" },
      { pos: "RCM", number: 99, nameKo: "패트릭 지야" },
      { pos: "LB", number: 5, nameKo: "라반 롱웨" },
      { pos: "LCB", number: 13, nameKo: "조셉 반다" },
      { pos: "RCB", number: 3, nameKo: "알란 음롱골라", captain: true },
      { pos: "RB", number: 25, nameKo: "모버트 카타파" },
      { pos: "GK", number: 90, nameKo: "마야미코 치우시와" }
    ],
    subsIn: [],
    subsUnused: [8, "F9", 10, 11, 66, 80, 88],
    recentHistory: [
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 29주차", score: "치주물루 2 : 0 치폴로폴로", result: "치주물루 승(몰수승)" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 12주차", score: "치폴로폴로 4 : 4 치주물루", result: "무승부" }
    ],
    historySummary: "최근 2경기 전적 2전 1승 1무 0패로 우세"
  },
  round10: {
    formation: "4-2-3-1",
    opponentKo: "음벨와 워리어스 FC",
    result: "2 : 1 승",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파", goals: ["50'"], assists: [88], captain: true },
      { pos: "LW", number: 49, nameKo: "쿰부카니" },
      { pos: "CAM", number: 10, nameKo: "찰스", outMin: "전반" },
      { pos: "RW", number: 6, nameKo: "벤자민" },
      { pos: "LCM", number: 98, nameKo: "스티브" },
      { pos: "RCM", number: 7, nameKo: "디킨스", goals: ["64'"], assists: [13] },
      { pos: "LB", number: 5, nameKo: "라반" },
      { pos: "LCB", number: 13, nameKo: "조셉" },
      { pos: "RCB", number: 99, nameKo: "패트릭" },
      { pos: "RB", number: 25, nameKo: "모버트" },
      { pos: "GK", number: 88, nameKo: "티나시" }
    ],
    subsIn: [
      { number: 8, nameKo: "엑스퍼트", pos: "CAM", inMin: "전반" }
    ],
    subsUnused: [1, 11, 20, 66, 77, 80],
    recentHistory: [
      { comp: "26/27 시즌 NRFA 리그 원 10주차", score: "치주물루 2 : 1 음벨와", result: "치주물루 승" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 19주차", score: "음벨와 4 : 1 치주물루", result: "음벨와 승" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 16주차", score: "치주물루 2 : 3 음벨와", result: "음벨와 승" }
    ],
    historySummary: "최근 3경기 전적 1승 0무 2패로 열세"
  },
  round12: {
    formation: "4-2-3-1",
    opponentKo: "치바비 리얼 스타즈 FC",
    result: "1 : 2 패",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파" },
      { pos: "LW", number: 49, nameKo: "쿰부카니 바냐" },
      { pos: "CAM", number: 9, nameKo: "제임스 헤르메스", goals: ["8'"], assists: [6] },
      { pos: "RW", number: 6, nameKo: "벤자민 니렌다" },
      { pos: "LCM", number: 99, nameKo: "패트릭 지야" },
      { pos: "RCM", number: 7, nameKo: "디킨스 니렌다" },
      { pos: "LB", number: 5, nameKo: "라반 롱웨" },
      { pos: "LCB", number: 13, nameKo: "조셉 반다" },
      { pos: "RCB", number: 3, nameKo: "알란 음롱골라", captain: true },
      { pos: "RB", number: 25, nameKo: "모버트 카타파" },
      { pos: "GK", number: 90, nameKo: "마야미코 치우시와" }
    ],
    subsIn: [],
    subsUnused: [4, 8, 10, 11, 15, 66, 80, 88],
    recentHistory: [
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 25주차", score: "치바비 2 : 0 치주물루", result: "치바비 승" },
      { comp: "2025-26 시즌 음벨와 노던 리전 풋볼 리그 14주차", score: "치주물루 2 : 2 치바비", result: "무승부" },
      { comp: "24시즌 MNRF 심소 프리미어 리그(8월 25일)", score: "치바비 5 : 0 치주물루", result: "치바비 승" },
      { comp: "24시즌 MNRF 심소 프리미어 리그(5월 22일)", score: "치주물루 4 : 1 치바비", result: "치주물루 승" }
    ]
  }
  // ===== 13주차 vs 칠룸바 배럭스 FC (2026-10-02 홈, 4 : 0 승) 선발 라인업 =====
  // 모버트 카타파 등번호는 라인업 이미지에는 2번으로 잘못 적혀 있으나 실제는 25번입니다.
  // 득점 시각은 모두 확인됐습니다(디킨스 35'·49', 카타파 51', 쿰부카니 70'). 쿰부카니(49)는
  // 대기 명단에 있었지만 득점했으므로 교체 투입(subsIn)으로 처리했고, 교체 시각/아웃 선수는 미확인입니다.
  , round13: {
    formation: "4-2-3-1",
    opponentKo: "칠룸바 배럭스 FC",
    result: "4 : 0 승",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파", goals: ["51'"], assists: [6] },
      { pos: "LW", number: 9, nameKo: "제임스 헤르메스" },
      { pos: "CAM", number: 7, nameKo: "디킨스 니렌다", goals: ["35'", "49'"], assists: [6, 22] },
      { pos: "RW", number: 6, nameKo: "벤자민 니렌다" },
      { pos: "LCM", number: 99, nameKo: "패트릭 지야" },
      { pos: "RCM", number: 98, nameKo: "스티브 피리" },
      { pos: "LB", number: 5, nameKo: "라반 롱웨" },
      { pos: "LCB", number: 13, nameKo: "조셉 반다" },
      { pos: "RCB", number: 3, nameKo: "알란 음롱골라", captain: true },
      { pos: "RB", number: 66, nameKo: "조던 칠와" },
      { pos: "GK", number: 90, nameKo: "마야미코 치우시와" }
    ],
    subsIn: [
      { number: 49, nameKo: "쿰부카니 바냐", pos: "LW", inMin: "-", goals: ["70'"], assists: [66] }
    ],
    subsUnused: [4, 8, 10, 11, 25, 77, 80, 88]
  }
  // ===== 14주차 @ 친테체 유나이티드 FC (2026-10-11 원정, 0 : 0 무) 선발 라인업 =====
  // 라인업 이미지 기준입니다. 주장(마지막 주장 만토 카망가가 벤치)은 부주장 알란 음롱골라로 두었으니 다르면 고쳐주세요.
  // 교체 출전 정보는 이미지에 없어서 적지 않았습니다.
  // 대기 명단은 4, 8, 9, 10, 15, 25, 88번이며, 교체 투입 여부는 확인되면 subsIn으로 옮겨주세요.
  , round14: {
    formation: "4-2-3-1",
    opponentKo: "친테체 유나이티드 FC",
    result: "0 : 0 무",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파" },
      { pos: "LW", number: 49, nameKo: "쿰부카니 바냐" },
      { pos: "CAM", number: 7, nameKo: "디킨스 니렌다" },
      { pos: "RW", number: 6, nameKo: "벤자민 니렌다" },
      { pos: "LCM", number: 99, nameKo: "패트릭 지야" },
      { pos: "RCM", number: 98, nameKo: "스티브 피리" },
      { pos: "LB", number: 5, nameKo: "라반 롱웨" },
      { pos: "LCB", number: 13, nameKo: "조셉 반다" },
      { pos: "RCB", number: 3, nameKo: "알란 음롱골라", captain: true },
      { pos: "RB", number: 66, nameKo: "조던 칠와" },
      { pos: "GK", number: 90, nameKo: "마야미코 치우시와" }
    ],
    subsIn: [],
    subsUnused: [4, 8, 9, 10, 15, 25, 88]
  }
  // ===== 연기경기주차 vs 루비리 FC (2026-10-20 홈, 9주차에서 연기) 선발 라인업 =====
  // 라인업 이미지 기준입니다. 이미지 제목은 "15라운드"로 적혀 있지만 일정 데이터상 연기경기주차(round16)입니다.
  // 경기 전이라 result는 "예정"으로 두었습니다. 경기가 끝나면 "N : N 승/무/패"로 바꾸고,
  // 득점·도움(goals/assists)과 교체 투입(subsIn)을 채워주세요. 대기 명단은 3, 5, 8, 9, 66, 77, 88, 98번입니다.
  // 만토 카망가(15)가 선발로 복귀해 주장 완장은 그에게 두었습니다. 다르면 고쳐주세요.
  , round16: {
    formation: "4-2-3-1",
    opponentKo: "루비리 FC",
    result: "4 : 0 승",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파", goals: ["35'", "45+3'", "53'"], assists: [11, 11, 7] },
      { pos: "LW", number: 11, nameKo: "해리 바튼", goals: ["3'"], assists: [22], outMin: "후반" },
      { pos: "CAM", number: 7, nameKo: "디킨스 니렌다", outMin: "후반" },
      { pos: "RW", number: 6, nameKo: "벤자민 니렌다", outMin: "후반" },
      { pos: "LCM", number: 99, nameKo: "패트릭 지야" },
      { pos: "RCM", number: 10, nameKo: "찰스 데야" },
      { pos: "LB", number: 25, nameKo: "모버트 카타파" },
      { pos: "LCB", number: 13, nameKo: "조셉 반다" },
      { pos: "RCB", number: 4, nameKo: "켈빈 반다", outMin: "후반" },
      { pos: "RB", number: 15, nameKo: "만토 카망가", captain: true, outMin: "후반" },
      { pos: "GK", number: 90, nameKo: "마야미코 치우시와" }
    ],
    subsIn: [
      { number: 8, nameKo: "엑스퍼트 카망가", pos: "RW", inMin: "후반" },
      { number: 3, nameKo: "알란 음롱골라", pos: "RCB", inMin: "후반" },
      { number: 66, nameKo: "조던 칠와", pos: "RB", inMin: "후반" },
      { number: 98, nameKo: "스티브 피리", pos: "CAM", inMin: "후반" },
      { number: 9, nameKo: "제임스 헤르메스", pos: "LW", inMin: "후반" }
    ],
    subsUnused: [5, 77, 88]
  }
  // ===== 정규 16주차(round17) @ 치하메 올스타즈 FC (2026-11-08 원정, 0 : 0 무) 선발 라인업 =====
  // 라인업 이미지 기준입니다(이미지 제목은 "16라운드" = 연기경기주차를 뺀 정규 16주차, 데이터 키는 round17).
  // 경기 종료(0 : 0 무)로 result를 채웠습니다. 득점이 없어서 goals/assists는 비어 있고,
  // 교체 아웃(outMin)·교체 투입(subsIn) 정보는 아직 없어서 적지 않았습니다. 알려주시면 채워주세요.
  // 대기 명단은 3, 8, 9, 11, 77, 80, 88번입니다. 이 경기 주장은 티모시 카타파(TK, 22번)입니다.
  // (평소 주장 만토 카망가(15)는 이번 명단에 없고, 부주장 알란 음롱골라(3)는 벤치였습니다.)
  , round17: {
    formation: "4-2-3-1",
    opponentKo: "치하메 올스타즈 FC",
    result: "0 : 0 무",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파", captain: true },
      { pos: "LW", number: 49, nameKo: "쿰부카니 바냐" },
      { pos: "CAM", number: 7, nameKo: "디킨스 니렌다" },
      { pos: "RW", number: 6, nameKo: "벤자민 니렌다" },
      { pos: "LCM", number: 99, nameKo: "패트릭 지야" },
      { pos: "RCM", number: 10, nameKo: "찰스 데야" },
      { pos: "LB", number: 25, nameKo: "모버트 카타파" },
      { pos: "LCB", number: 13, nameKo: "조셉 반다" },
      { pos: "RCB", number: 4, nameKo: "켈빈 반다" },
      { pos: "RB", number: 66, nameKo: "조던 칠와" },
      { pos: "GK", number: 90, nameKo: "마야미코 치우시와" }
    ],
    subsIn: [],
    subsUnused: [3, 8, 9, 11, 77, 80, 88]
  }
  // ===== 정규 18주차(round19) @ 라이플리 FC (2026-11-22 원정) 선발 라인업 =====
  // 라인업 이미지 기준입니다(이미지 제목은 "18라운드" = 연기경기주차를 뺀 정규 18주차, 데이터 키는 round19).
  // 대기 명단은 4, 8, 9, 15, 25, 80, 88번입니다.
  // 이미지에 주장 완장 표시가 없어서, 평소 주장 만토 카망가(15)가 벤치인 점을 고려해 부주장 알란 음롱골라(3)에게 두었습니다. 다르면 고쳐주세요.
  // 이미지에서 벤자민 니렌다(6)가 공격형 미드필더 중앙에 있어 CAM으로, 해리(11)/쿰부카니(49)를 좌/우 윙으로 두었습니다.
  , round19: {
    formation: "4-2-3-1",
    opponentKo: "라이플리 FC",
    result: "0 : 2 패",
    starters: [
      { pos: "ST", number: 22, nameKo: "티모시 카타파" },
      { pos: "LW", number: 11, nameKo: "해리 바튼" },
      { pos: "CAM", number: 6, nameKo: "벤자민 니렌다" },
      { pos: "RW", number: 49, nameKo: "쿰부카니 바냐" },
      { pos: "LCM", number: 99, nameKo: "패트릭 지야" },
      { pos: "RCM", number: 7, nameKo: "디킨스 니렌다" },
      { pos: "LB", number: 5, nameKo: "라반 롱웨" },
      { pos: "LCB", number: 13, nameKo: "조셉 반다" },
      { pos: "RCB", number: 3, nameKo: "알란 음롱골라", captain: true },
      { pos: "RB", number: 66, nameKo: "조던 칠와" },
      { pos: "GK", number: 90, nameKo: "마야미코 치우시와" }
    ],
    subsIn: [],
    subsUnused: [4, 8, 9, 15, 25, 80, 88]
  }
  // 정규 20주차: 에크웬데니 원정. 발표 선발 명단 및 구단주 제공 최종 결과·득점 시간.
  , round21: {
    formation: "4-4-2",
    opponentKo: "에크웬데니 FC",
    result: "1 : 2 패",
    isAway: true,
    substitutionsUnconfirmed: true,
    starters: [
      {"number":22,"nameKo":"티모시 카타파","pos":"LS"},
      {"number":21,"nameKo":"디자이어 에노시","pos":"RS","goals":["35'"],"assists":[22]},
      {"number":7,"nameKo":"디킨스 니렌다","pos":"LM"},
      {"number":98,"nameKo":"스티브 피리","pos":"LCM"},
      {"number":99,"nameKo":"패트릭 지야","pos":"RCM"},
      {"number":6,"nameKo":"벤자민 니렌다","pos":"RM"},
      {"number":25,"nameKo":"모버트 카타파","pos":"LB"},
      {"number":13,"nameKo":"조셉 반다","pos":"LCB"},
      {"number":4,"nameKo":"켈빈 반다","pos":"RCB"},
      {"number":15,"nameKo":"만토 카망가","pos":"RB","captain":true},
      {"number":90,"nameKo":"마야미코 치우시와","pos":"GK"}
    ],
    subsIn: [],
    subsUnused: [],
    announcedBench: [{"number":8,"nameKo":"엑스퍼트 카망가"},{"number":9,"nameKo":"제임스 헤르메스"},{"number":66,"nameKo":"조던 칠와"},{"number":77,"nameKo":"제임스 귄도안"},{"number":88,"nameKo":"티나시 카삼발라"}]
  }
};

const squadData = [
  // 임대 영입 선수는 기존 항목에 아래 필드를 추가하면 카드에 "임대" 배지가 붙습니다.
  //   isLoan: true, loanClubKo: "원소속 구단명", loanClubEn: "Parent Club Name", loanClubLogo: "로고파일명.webp"(선택)
  // 등번호가 아직 정해지지 않은 선수는 number 필드를 아예 생략하면 카드에 "-"로 표시됩니다.
  // 별칭(선택): 애칭/약칭을 같은 선수로 인정시킵니다.
  //   aliasesKo: 한글 별칭. 예) ["군도"]   — 라인업 이름 검증에서 같은 선수로 인정
  //   aliasesEn: 영문 별칭. 예) ["TK", "TEEKAY"] — 득점자 표기(대소문자 무관)와 라인업 검증에서 같은 선수로 인정
  //              득점 순위·득점자 번역에는 아래 nameAliases 에 자동으로 합쳐집니다.
  { number: 1, position: "GK", nameKo: "기프트 길버트", nameEn: "Gift Gilbert", nationalityKo: "말라위", nationalityEn: "Malawi", photoSrc: "no1.png" },
  { number: 2, position: "DF", nameKo: "로날드 은달라마", nameEn: "Ronald Ndalama", nationalityKo: "말라위", nationalityEn: "Malawi", photoSrc: "no2.png" },
  { number: 3, position: "DF", nameKo: "알란 음롱골라", nameEn: "Allan Mlongola", nationalityKo: "말라위", nationalityEn: "Malawi", isViceCaptain: true, photoSrc: "no3.png" },
  { number: 5, position: "DF", nameKo: "라반 롱웨", nameEn: "Laban Longwe", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["Raban Longwe"], photoSrc: "no5.png" },
  { number: 6, position: "MF", nameKo: "벤자민 니렌다", nameEn: "Benjamin Nyirenda", nationalityKo: "말라위", nationalityEn: "Malawi", photoSrc: "no6.png" },
  { number: 7, position: "MF", nameKo: "디킨스 니렌다", nameEn: "Dickies Nyirenda", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["Dickens Nyirenda"], photoSrc: "no7.png" },
  { number: 8, position: "MF", nameKo: "엑스퍼트 카망가", nameEn: "Expert Kamanga", nationalityKo: "말라위", nationalityEn: "Malawi", photoSrc: "no8.png" },
  { number: 9, position: "FW", nameKo: "제임스 헤르메스", nameEn: "James Hermes", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["James Herms"], isLoan: true, loanClubKo: "칠롭웨 유나이티드 FC", loanClubEn: "Chilobwe United FC", loanClubLogo: "칠롭웨.webp", photoSrc: "헤르메스.png" },
  { number: 4, position: "DF", nameKo: "켈빈 반다", nameEn: "Kelvin Banda", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["Kelvin William Banda"], isLoan: true, loanClubKo: "칠롭웨 유나이티드 FC", loanClubEn: "Chilobwe United FC", loanClubLogo: "칠롭웨.webp", photoSrc: "켈빈.png" },
  { number: 10, position: "MF", nameKo: "찰스 데야", nameEn: "Charles Deya", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["Charles KapandaPanda"], photoSrc: "no10.png" },
  { number: 11, position: "FW", nameKo: "해리 바튼", nameEn: "Harry Barton", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["Harrison Phiri", "Harley Phiri"], photoSrc: "no11.png" },
  { number: 13, position: "DF", nameKo: "조셉 반다", nameEn: "Joseph Banda", nationalityKo: "말라위", nationalityEn: "Malawi", photoSrc: "no13.png" },
  { number: 15, position: "DF", nameKo: "만토 카망가", nameEn: "Mantoh Kamanga", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["Matins Chilala"], isCaptain: true, photoSrc: "no15.png" },
  { number: 20, position: "DF", nameKo: "프란시스 피리", nameEn: "Francis Phiri", nationalityKo: "말라위", nationalityEn: "Malawi", photoSrc: "no20.png" },
  { number: 21, position: "FW", nameKo: "디자이어 에노시", nameEn: "Desire Enosi", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["Desire E Ngozo", "Desire Enosi Ngozo", "Desire Ngozo"], photoSrc: "desire-enosi.svg" },
  { number: 22, position: "FW", nameKo: "티모시 카타파", nameEn: "Timothy Katapa", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["TK", "TEEKAY"], photoSrc: "no22.png" },
  { number: 25, position: "DF", nameKo: "모버트 카타파", nameEn: "Movert Katapa", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["Willington Katapah"], photoSrc: "no25.png" },
  { number: 49, position: "FW", nameKo: "쿰부카니 바냐", nameEn: "Kumbukani Banya", nationalityKo: "말라위", nationalityEn: "Malawi", isInjured: true, photoSrc: "no49.png" },
  { number: 66, position: "DF", nameKo: "조던 칠와", nameEn: "Jordon Chirwa", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["Jordan Chirwa"], photoSrc: "no66.png" },
  { number: 77, position: "DF", nameKo: "제임스 귄도안", nameEn: "James Gundogan", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesKo: ["군도"], aliasesEn: ["James Phiri"], photoSrc: "no77.png" },
  { number: 80, position: "FW", nameKo: "다니엘 스쿠카", nameEn: "Daniel Scuka", nationalityKo: "말라위", nationalityEn: "Malawi", photoSrc: "no80.png" },
  { number: 88, position: "GK", nameKo: "티나시 카삼발라", nameEn: "Tinashe Kasambala", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["Reagan Tinashe Kasambala"], photoSrc: "no88.png" },
  { number: 90, position: "GK", nameKo: "마야미코 치우시와", nameEn: "Mayamiko Chiusiwa", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["Mayamiko Chisiwa"], photoSrc: "no90.png", nationalBadge: { flag: "MW", labelKo: "U-23 국가대표", labelEn: "U-23 International" } },
  { number: 98, position: "MF", nameKo: "스티브 피리", nameEn: "Steve Phiri", nationalityKo: "말라위", nationalityEn: "Malawi", aliasesEn: ["Steven Phiri"], photoSrc: "no98.png" },
  { number: 99, position: "MF", nameKo: "패트릭 지야", nameEn: "Patrick Jiya", nationalityKo: "말라위", nationalityEn: "Malawi", photoSrc: "no99.png" }
];

// ===== 방출 · 계약종료 선수단 =====
// status: "released"(방출) 또는 "terminated"(계약종료)
// number, photoSrc는 선택 항목이며 없으면 자동으로 대체 표시됩니다.
const formerSquadData = [
  { number: 9, position: "FW", nameKo: "임마누엘 음칸다위레", nameEn: "Emmanuel Mkandawire", nationalityKo: "말라위", nationalityEn: "Malawi", status: "released", photoSrc: "no9.png" }
];

// 공식 날짜가 확인된 선수단 변동은 nameEn, type, date(YYYY-MM-DD)로 추가합니다.
// type: signed, loan, returned, released, terminated. 상대 구단을 알면 clubKo/clubEn도 입력합니다.
const squadMoveHistory = [
  // 계약은 2026/27 시즌 종료까지. 정확한 영입 날짜와 선수 사진은 미확인.
  { nameEn: "Desire Enosi", type: "signed", clubKo: "치하메 올스타스", clubEn: "Chihame All Stars", contractEndSeason: "2026/27", newsId: "desire-enosi-2026-signing", newsBackfill: true, newsNotBefore: "2026-12-06", announcementVideoId: "26xvyJHYvLE" }
];

// ===== 스태프 명단 =====
// Optional staff portraits: key by exact English name, value is an image filename.
// A shared entry automatically covers all roles held by the same person.
const staffPortraits = {
  'Mcfallen Mafuta': './감독.png',
  'Robert Phiri': './staff-robert.webp',
  'Mackson Mac Sams Thundu': './staff-mackson.webp',
  'Lee Dong-hoon': './staff-changbakgol.webp',
};
const staffData = [
  { roleKo: "구단주", roleEn: "Chairman", people: [
    { nameKo: "이동훈", nameEn: "Lee Dong-hoon" }
  ]},
  { roleKo: "감독", roleEn: "Head Coach", people: [
    { nameKo: "맥팔른 마푸타", nameEn: "Mcfallen Mafuta" }
  ]},
  { roleKo: "어시스턴트 코치", roleEn: "Assistant Coach", people: [
    { nameKo: "맥슨 툰두", nameEn: "Mackson Mac Sams Thundu" }
  ]},
  { roleKo: "골키퍼 코치", roleEn: "Goalkeeper Coach", people: [
    { nameKo: "로버트 피리", nameEn: "Robert Phiri" }
  ]},
  { roleKo: "팀 닥터", roleEn: "Team Doctor", people: [
    { nameKo: "로버트 피리", nameEn: "Robert Phiri" },
    { nameKo: "베네딕토 칠와", nameEn: "Benedicto Chirwa" }
  ]},
  { roleKo: "키트마스터", roleEn: "Kit Master", people: [
    { nameKo: "해피 칠와", nameEn: "Happy Chirwa" },
    { nameKo: "레오나드 롱웨", nameEn: "Leonard Longwe" }
  ]},
  { roleKo: "미디어", roleEn: "Media", people: [
    { nameKo: "모스터 은코마", nameEn: "Moster Nkhoma" }
  ]},
  { roleKo: "전력분석관", roleEn: "Performance Analyst", people: [
    { nameKo: "김재하", nameEn: "Kim Jae-ha" }
  ]},
  { roleKo: "운전기사", roleEn: "Driver", people: [
    { nameKo: "던킨", nameEn: "Duncan" }
  ]}
];

// ===== 팀 스폰서 (구단 정보 → 팀 스폰서 탭) =====
// 이 배열에 적은 순서대로 "팀 스폰서" 탭에 카드로 나옵니다.
//  - nameKo / url 은 필수, nameEn / descKo / descEn / logo 는 선택입니다.
//  - roleKo / roleEn (예: "메인 스폰서")을 적은 항목은 위쪽에 큰 카드로 따로 나오고, 나머지는 "후원사" 목록에 나옵니다.
//  - logoBg 를 적으면 로고 뒤에 배경색이 깔립니다 (흰색 로고처럼 밝은 카드에서 안 보일 때 사용, 예: "#111").
//  - logoW 를 적으면 로고 가로 폭(px)이 그 값으로 늘어납니다 (가로로 긴 로고가 작게 보일 때 사용, 기본 48, 예: 120).
//  - tier: "main" 을 적으면 금색 강조(가장 눈에 띄는 카드), 안 적으면 네이비 강조가 됩니다.
//  - logo 는 이미지 주소(https://…) 또는 index.html과 같은 폴더에 둔 파일명 (예: "logo_kimboknam.png"). 비우거나 불러오지 못하면 이름 첫 글자가 표시됩니다.
//  - descKo / descEn 을 적으면 카드에 한 줄 소개가 같이 나옵니다.
const teamSponsors = [
  { nameKo: "김복남맥주", nameEn: "Kimboknam Beer", roleKo: "메인 스폰서", roleEn: "Main Sponsor", tier: "main", logo: "https://kimboknam.com/file/pds/186_2/%EA%B9%80%EB%B3%B5%EB%82%A8%EB%A7%A5%EC%A3%BC%20%EB%A1%9C%EA%B3%A0.png", url: "https://kimboknam.com/layout/res/home.php?go=main" },
  { nameKo: "디에포", nameEn: "DeÉpo", roleKo: "용품 스폰서", roleEn: "Kit Sponsor", logo: "https://ecimg.cafe24img.com/pg1227b32037641073/deepo/web/upload/category/logo/v2_a13f0ec1c5ac0d75a65a02eba64aea54_9pE1PFzwEl_top.jpg", url: "https://deepo.co.kr/" },
  { nameKo: "엘초이스", nameEn: "El Choice", logoBg: "#111", logo: "https://ecimg.cafe24img.com/pg545b96614970059/elchoice20192/web/upload/appfiles/ZaReJam3QiELznoZeGGkMG/fab57a96045fbed8735a16154a0f64a6.png", url: "https://elchoice.co.kr/" },
  { nameKo: "옥산", nameEn: "Oksan", logoBg: "#111", logo: "https://oksanchair.com/web/upload/category/logo/v2_07be1fe127ba1764ec1805e52bc34277_YdvRFSKQg7_top.jpg", url: "https://oksanchair.com/" },
  { nameKo: "마이프로틴", nameEn: "Myprotein", logo: "https://upload.wikimedia.org/wikipedia/en/f/fd/Myprotein_logo_2023.png", url: "https://www.myprotein.co.kr/" },
  { nameKo: "비우고 맑은물 약콩두유", nameEn: "Viugo Soy Milk", logo: "https://shop-phinf.pstatic.net/20250131_142/1738314449992M9Ur8_PNG/%C1%A6%B8%F1%C0%BB-%C0%D4%B7%C2%C7%D8%C1%D6%BC%BC%BF%E4_-001_%2827%29.png?type=m10000_10000", url: "https://smartstore.naver.com/viugo/products/9866143888" },
  { nameKo: "비기캐리어", nameEn: "Biggie Carrier", logo: "https://shop-phinf.pstatic.net/20260617_165/1781657224098TpEVa_PNG/KakaoTalk_20260612_135921440_01.png?type=m10000_10000", url: "https://smartstore.naver.com/biggiemall/category/710344ba803d4984bf0fd1824385081b?cp=1" },
  { nameKo: "KT스카이라이프 (포착/POCHAK)", nameEn: "KT Skylife (POCHAK)", logo: "https://www.skylife.co.kr/_next/image?url=%2FimagesPC%2Fcommon%2Fheader%2Flogo-2.png&w=256&q=75", url: "https://www.skylife.co.kr/product/pochak" },
  { nameKo: "PIRO", nameEn: "PIRO", logo: "https://shop-phinf.pstatic.net/20250909_125/1757384892131WF5pQ_PNG/91517687079739014_1496624710.png?type=m120", url: "https://smartstore.naver.com/piro_sports" },
  { nameKo: "컬렉스", nameEn: "Collex", logoBg: "#111", logo: "https://image.collexx.io/592d271f-eb8c-4735-b532-955b036a6a58.png", url: "https://collexx.io/" },
  { nameKo: "축구체크", nameEn: "Chuk9 Check", url: "https://www.instagram.com/chuk9__check/" },
  { nameKo: "위프", nameEn: "Whiff", logo: "https://whiff.co.kr/web/upload/NNEditor/20260316/c3a90ea7ecc99c03b2cc2e3d8e954732.png", url: "https://whiff.co.kr/" }
];

// ===== 26/27 시즌 유니폼 이미지 =====
const kitData = {
  home:   "./2627홈.webp",
  away:   "./2627어웨이.webp",
  gkHome: "./2627GK홈.webp",
  gkAway: "./2627GK어웨이.jpg"
};

// ===== 팀 수상 정보 (맨 오브 더 매치 / 이달의 선수 / 이달의 골) =====
// motm: 라운드별 맨 오브 더 매치 수상자. 값은 squadData의 등번호(number) 배열 (공동 수상 가능)
// playerOfTheMonth: 'YYYY-MM' 형식의 월별 이달의 선수 수상자. 값은 squadData의 등번호(number)
// goalOfTheMonth: 'YYYY-MM' 형식의 월별 이달의 골 수상자. 값은 squadData의 등번호(number)
//   (두 달 통합 수상은 'YYYY-MM~MM' 형식, 예: '2026-09~10' → 화면에는 "9-10월"로 표시)
const teamAwards = {
  motm: {
    round1: [13, 7],
    round3: [22, 6],
    round5: [49],
    round7: [98],
    round10: [88],
    round13: [7],
    round16: [22]
  },
  playerOfTheMonth: {
    '2026-07': 90,
    '2026-08': 13,
    '2026-10': 90
  },
  goalOfTheMonth: {
    '2026-07': 7,
    '2026-08': 7,
    '2026-09~10': 7  // 9-10월 통합 수상 (디킨스)
  }
};

// ============================================================
// 스쿼드 선수별 통산 기록 (squadPlayerStats) 자동 계산
// ------------------------------------------------------------
// matchLineups(라운드별 선발/교체/득점 기록)와 teamAwards.motm을 훑어서
// 치주물루 선수 개개인의 출전수/선발/교체/득점/주장/MOTM 횟수를 계산합니다.
// 새 라운드가 matchLineups에 추가되면 이 함수가 자동으로 반영하므로
// 이 파일을 따로 수정할 필요가 없습니다.
// 반환값: { [등번호]: { appearances, starts, subApps, goals, captainCount,
//           motmCount, unusedCount, history: [ {roundKey, weekNum, opponentKo,
//           result, wasStarter, goals, isCaptain, wasMotm}, ... ] } }
// ============================================================
// Club captain rule for recorded / announced starting XIs. Explicit C wins.
// Without an explicit marker: Mantoh (15), vice-captain Allan (3), then TK (22).
// Never assign a captain from the bench or infer one for a former squad player.
function withResolvedStartingCaptain(lineup) {
  if (!lineup || !Array.isArray(lineup.starters)) return lineup;
  if (lineup.starters.some(p => p.captain === true)) return lineup;
  const chosen = [15, 3, 22].map(number => lineup.starters.find(p =>
    Number(p.number) === number && !/^F\d+$/.test(String(p.statKey || '')))).find(Boolean);
  if (!chosen) return lineup;
  return {...lineup, starters: lineup.starters.map(p => p === chosen ? {...p, captain: true} : p)};
}

function computeSquadPlayerStats(lineupsSrc, awardsSrc) {
  // 인자를 생략하면 리그(matchLineups/teamAwards) 기준, 컵대회는 cupMatchLineups/cupTeamAwards를 넘깁니다.
  const lineups = lineupsSrc || matchLineups;
  const awards = awardsSrc || teamAwards;
  const stats = {};

  function ensure(number) {
    if (!stats[number]) {
      stats[number] = {
        number,
        appearances: 0,
        starts: 0,
        subApps: 0,
        goals: 0,
        assists: 0,
        captainCount: 0,
        motmCount: 0,
        unusedCount: 0,
        history: []
      };
    }
    return stats[number];
  }

  const keyNum = (k) => parseInt(String(k).replace(/\D+/g, ''), 10); // 'round17' / 'cup2' → 17 / 2
  const roundKeysSorted = Object.keys(lineups).sort((a, b) => keyNum(a) - keyNum(b));

  roundKeysSorted.forEach((roundKey) => {
    const weekNum = keyNum(roundKey);
    const lineup = withResolvedStartingCaptain(lineups[roundKey]);
    if (!lineup) return;

    const motmList = (awards.motm && awards.motm[roundKey]) || [];

    (lineup.starters || []).forEach(p => {
      const s = ensure(p.statKey || p.number);
      s.appearances++;
      s.starts++;
      const goalCount = (p.goals || []).length;
      s.goals += goalCount;
      if (p.captain) s.captainCount++;
      const wasMotm = motmList.includes(p.statKey || p.number);
      if (wasMotm) s.motmCount++;
      s.history.push({
        roundKey, weekNum,
        opponentKo: lineup.opponentKo, result: lineup.result,
        roundLabelKo: lineup.roundLabelKo, roundLabelEn: lineup.roundLabelEn,
        wasStarter: true, goals: goalCount, assists: 0,
        isCaptain: !!p.captain, wasMotm
      });
    });

    (lineup.subsIn || []).forEach(p => {
      const s = ensure(p.statKey || p.number);
      s.appearances++;
      s.subApps++;
      const goalCount = (p.goals || []).length;
      s.goals += goalCount;
      const wasMotm = motmList.includes(p.statKey || p.number);
      if (wasMotm) s.motmCount++;
      s.history.push({
        roundKey, weekNum,
        opponentKo: lineup.opponentKo, result: lineup.result,
        roundLabelKo: lineup.roundLabelKo, roundLabelEn: lineup.roundLabelEn,
        wasStarter: false, goals: goalCount, assists: 0,
        isCaptain: false, wasMotm
      });
    });

    (lineup.subsUnused || []).forEach(number => {
      const s = ensure(number);
      s.unusedCount++;
    });

    // 어시스트 집계: 득점 선수의 assists[i] = i번째 골을 도운 선수의 등번호(없으면 null)
    const assistsThisRound = {};
    (lineup.starters || []).concat(lineup.subsIn || []).forEach(p => {
      (p.assists || []).forEach(a => {
        if (a === null || a === undefined || a === '-') return;
        assistsThisRound[a] = (assistsThisRound[a] || 0) + 1;
      });
    });
    Object.keys(assistsThisRound).forEach(k => {
      const st = ensure(/^\d+$/.test(k) ? Number(k) : k);
      st.assists += assistsThisRound[k];
      const h = st.history.find(x => x.roundKey === roundKey);
      if (h) h.assists = assistsThisRound[k]; // 그 경기 명단에 없는 선수면 합계에만 반영됨
    });
  });

  // 이달의 선수 / 이달의 골 수상 횟수를 집계합니다.
  Object.values(awards.playerOfTheMonth || {}).forEach(number => {
    ensure(number).potmCount = (ensure(number).potmCount || 0) + 1;
  });
  Object.values(awards.goalOfTheMonth || {}).forEach(number => {
    ensure(number).gotmCount = (ensure(number).gotmCount || 0) + 1;
  });

  return stats;
}

// 스쿼드 선수별 통산 기록 데이터 (matchLineups/teamAwards 로부터 자동 계산됨)
const squadPlayerStats = computeSquadPlayerStats();

// ----- 컵대회(NRFA 음벨와컵 2026) 선수 기록 -----
// cupMatchLineups는 matchLineups와 똑같은 모양입니다. 키는 'cup1', 'cup2' …처럼 쓰고,
// 라운드 이름을 화면에 띄우려면 항목마다 roundLabelKo: '16강', roundLabelEn: 'Round of 16' 을 넣어 주세요.
// 입력하면 선수 상세 창의 "컵" 탭 기록(출전/득점/도움/MOTM/출전 기록)이 자동으로 계산됩니다.
const cupMatchLineups = {
  "mmbelwaCup:mmbelwa-r1-14": {
    "cupId": "mmbelwaCup",
    "fixtureId": "mmbelwa-r1-14",
    "date": "2026-12-06",
    "formation": "4-4-2",
    "opponentKo": "친테체 유나이티드 FC",
    "opponentEn": "Chintheche United FC",
    "result": "4-1 승",
    "roundLabelKo": "1라운드",
    "roundLabelEn": "Round 1",
    "starters": [
      {
        "number": 22,
        "nameKo": "티모시 카타파",
        "pos": "LS",
        "goals": [
          "35'"
        ],
        "assists": [
          7
        ]
      },
      {
        "number": 21,
        "nameKo": "디자이어 에노시",
        "pos": "RS",
        "goals": [
          "5'",
          "85'"
        ],
        "assists": [
          "-",
          22
        ]
      },
      {
        "number": 80,
        "nameKo": "다니엘 스쿠카",
        "pos": "LM",
        "outMin": "후반",
        "replacedBy": 11
      },
      {
        "number": 98,
        "nameKo": "스티브 피리",
        "pos": "LCM"
      },
      {
        "number": 99,
        "nameKo": "패트릭 지야",
        "pos": "RCM",
        "goals": [
          "7'"
        ],
        "assists": [
          21
        ]
      },
      {
        "number": 7,
        "nameKo": "디킨스 니렌다",
        "pos": "RM"
      },
      {
        "number": 77,
        "nameKo": "제임스 귄도안",
        "pos": "LB"
      },
      {
        "number": 13,
        "nameKo": "조셉 반다",
        "pos": "LCB"
      },
      {
        "number": 4,
        "nameKo": "켈빈 반다",
        "pos": "RCB"
      },
      {
        "number": 15,
        "nameKo": "만토 카망가",
        "pos": "RB",
        "captain": true
      },
      {
        "number": 88,
        "nameKo": "티나시 카삼발라",
        "pos": "GK"
      }
    ],
    "subsIn": [
      {
        "number": 11,
        "nameKo": "해리 바튼",
        "pos": "LM",
        "inMin": "후반"
      }
    ]
  }
};
const cupTeamAwards = { motm: { 'mmbelwaCup:mmbelwa-r1-14': [21], 'faCup2627:north-r2-4': [98] } };

function cupMotmNumbers(cupId, fixtureId, lineupKey) {
  return cupTeamAwards.motm[lineupKey] ?? cupTeamAwards.motm[`${cupId}:${fixtureId}`] ?? [];
}
const squadPlayerStatsCup = {};
// Same confirmed cup data, separated by competition for the full player page.
const squadPlayerStatsByCup = {};

// ============================================================
// 어시스트 콤비 / 어시스트 기록 현황 (computeAssistCombos)
// ------------------------------------------------------------
// matchLineups의 goals[i] ↔ assists[i]를 짝지어 "누가 → 누구" 조합별 횟수를 셉니다.
// 반환값: { combos: [{ from, to, count }], totalGoals, assistedGoals, solo }
//   solo = { [득점 선수 키]: 도움 없음(null)으로 확정된 골 수 } — 시간처럼 "-"(미확인)는 포함하지 않음
//   from = 어시스트한 선수 등번호, to = 득점한 선수 등번호
//   totalGoals = 라인업에 기록된 치주물루 골 수, assistedGoals = 그중 어시스트가 기록된 골 수
// 어시스트를 안 적은 골(assists 필드 없음)은 totalGoals에만 잡히고, 명시적으로 null이면
// "어시스트 없음"으로 확정된 골로 보고 assistedGoals에는 포함하지 않습니다.
// ============================================================
function computeAssistCombos() {
  const map = {};
  const solo = {};
  let totalGoals = 0, assistedGoals = 0;
  Object.keys(matchLineups).forEach(roundKey => {
    const lu = matchLineups[roundKey];
    if (!lu) return;
    (lu.starters || []).concat(lu.subsIn || []).forEach(p => {
      const goals = p.goals || [];
      totalGoals += goals.length;
      (p.assists || []).forEach(a => {
        const to = p.statKey || p.number;
        if (a === null || a === undefined) { solo[to] = (solo[to] || 0) + 1; return; }
        if (a === '-') return;
        assistedGoals++;
        const key = a + '>' + to;
        if (!map[key]) map[key] = { from: a, to, count: 0 };
        map[key].count++;
      });
    });
  });
  const combos = Object.values(map).sort((x, y) => (y.count - x.count) || (Number(x.from) - Number(y.from)));
  return { combos, totalGoals, assistedGoals, solo };
}

// ============================================================
// 콤비 합작률 (computeAssistComboRates)
// ------------------------------------------------------------
// computeAssistCombos()는 "도움 → 골" 조합의 "횟수"만 셉니다. 그런데 횟수는 두 선수가
// 같이 뛴 경기가 많을수록 자연히 커져서, 출전 기회가 적었던 콤비가 불리해 보입니다.
// 여기서는 두 선수가 같은 경기에 함께 출전(선발 또는 교체 투입)한 경기 수를 세어
// 합작률 = 합작 횟수 ÷ 함께 출전한 경기 수 ("함께 뛴 경기당 합작 골")를 붙여줍니다.
// - 반환: { combos: [{ from, to, count, together, rate }], minTogether, ... }
//   combos 순서는 computeAssistCombos()와 같고(횟수 순), 필드만 늘어납니다.
// - 같이 뛴 경기가 너무 적거나(minTogether) 합작이 1회뿐이면(minCount) 비율이 우연에 크게
//   좌우되므로, 합작률 순위에는 두 기준을 모두 넘긴 콤비만 씁니다.
// - 같은 경기에서 두 번 합작하면 rate가 1을 넘을 수 있습니다(정상).
// - 출전 판정은 starters + subsIn 기준(subsUnused는 제외)이며, 교체 투입 시점이
//   "후반"처럼 거친 단위라 실제로 같이 그라운드에 있던 시간까지는 따지지 않습니다.
// ============================================================
const ASSIST_COMBO_RATE_MIN_TOGETHER = 3;
const ASSIST_COMBO_RATE_MIN_COUNT = 2; // 합작 1회짜리(1골/3경기 = 0.33 등)가 표본 착시로 상위에 오르는 걸 막습니다
function computeAssistComboRates() {
  const base = computeAssistCombos();
  const appeared = [];
  Object.keys(matchLineups).forEach(roundKey => {
    const lu = matchLineups[roundKey];
    if (!lu) return;
    const set = new Set();
    (lu.starters || []).concat(lu.subsIn || []).forEach(p => {
      const k = p.statKey || p.number;
      if (k !== undefined && k !== null && k !== '') set.add(String(k));
    });
    appeared.push(set);
  });
  const combos = base.combos.map(c => {
    const a = String(c.from), b = String(c.to);
    let together = 0;
    appeared.forEach(set => { if (set.has(a) && set.has(b)) together++; });
    return Object.assign({}, c, { together, rate: together ? c.count / together : 0 });
  });
  return { combos, minTogether: ASSIST_COMBO_RATE_MIN_TOGETHER, minCount: ASSIST_COMBO_RATE_MIN_COUNT, totalGoals: base.totalGoals, assistedGoals: base.assistedGoals, solo: base.solo };
}

// ============================================================
// 선수 한 명의 도움 관계 (computeAssistRelationsForPlayer)
// ------------------------------------------------------------
// matchLineups의 goals[i] ↔ assists[i]를 훑어서, playerKey 선수 한 명의 도움 관계를 계산합니다.
// playerKey = 등번호(숫자) 또는 방출/계약종료 선수의 'F9' 같은 키 (squadPlayerStats 키와 동일).
// 선수 모달의 "도움 관계" 섹션이 사용합니다.
// 반환값:
//   assistedTo       : 이 선수가 도운 선수(= 그 골을 넣은 선수)별 횟수 [{ key, count }] — 많은 순
//   assistedBy       : 이 선수의 골을 도운 선수별 횟수 [{ key, count }] — 많은 순
//   goals            : 이 선수의 총 골 수 (squadPlayerStats[playerKey].goals 와 같음)
//   assistedGoals    : 그중 도움 선수가 기록된 골
//   unassistedGoals  : 도움 없음(null)으로 확정된 골
//   unconfirmedGoals : assists 를 안 적었거나 '-'(미확인)인 골 — "도움받은 비율"에서는 제외합니다
//   assistsMade      : 이 선수가 기록한 총 도움 (squadPlayerStats[playerKey].assists 와 같음)
// key 는 라인업에 적힌 그대로의 값(숫자 또는 'F9')이며, 타입이 섞여도 구분되도록 Map 으로 모읍니다.
// 동률은 그대로 모두 돌려주므로(count 가 같은 항목이 여럿) 화면에서 "공동 1위"로 보여줄 수 있습니다.
// ============================================================
function computeAssistRelationsForPlayer(playerKey) {
  const result = { assistedTo: [], assistedBy: [], goals: 0, assistedGoals: 0, unassistedGoals: 0, unconfirmedGoals: 0, assistsMade: 0 };
  if (playerKey === undefined || playerKey === null) return result; // 등번호가 없는 선수는 라인업과 연결할 수 없음

  const givenMap = new Map();    // 이 선수가 도운 선수 → 횟수
  const receivedMap = new Map(); // 이 선수의 골을 도운 선수 → 횟수

  Object.keys(matchLineups).forEach(roundKey => {
    const lu = matchLineups[roundKey];
    if (!lu) return;
    (lu.starters || []).concat(lu.subsIn || []).forEach(p => {
      const scorerKey = p.statKey || p.number;
      const assistList = Array.isArray(p.assists) ? p.assists : [];

      // 이 선수가 득점한 골: i번째 골 ↔ assists[i]
      if (scorerKey === playerKey) {
        (p.goals || []).forEach((_, i) => {
          result.goals++;
          const a = assistList[i];
          if (a === null) result.unassistedGoals++;
          else if (a === undefined || a === '-') result.unconfirmedGoals++;
          else { result.assistedGoals++; receivedMap.set(a, (receivedMap.get(a) || 0) + 1); }
        });
      }

      // 이 선수가 도운 골: 다른 선수의 assists 배열에서 playerKey 를 찾습니다.
      assistList.forEach(a => {
        if (a !== playerKey) return;
        result.assistsMade++;
        givenMap.set(scorerKey, (givenMap.get(scorerKey) || 0) + 1);
      });
    });
  });

  // 숫자 등번호는 번호순, 'F9' 같은 방출 선수 키는 그 뒤로 — 동률일 때 항상 같은 순서가 되도록 합니다.
  const keyOrder = (k) => typeof k === 'number' ? k : 1000 + (parseInt(String(k).replace(/\D/g, ''), 10) || 0);
  const toSortedList = (map) => Array.from(map, ([key, count]) => ({ key, count }))
    .sort((x, y) => (y.count - x.count) || (keyOrder(x.key) - keyOrder(y.key)));

  result.assistedTo = toSortedList(givenMap);
  result.assistedBy = toSortedList(receivedMap);
  return result;
}

// ============================================================
// 핵심 선수 출전/결장 영향도 (With & Without Stats)
// ------------------------------------------------------------
// matchLineups[].result("3 : 1 승" 형식, 항상 치주물루 스코어가 앞에 옴)를
// 라운드별로 파싱하고, 해당 라운드에 특정 선수가 "선발로 뛰었는지"
// "아예 결장(교체 출전조차 없이 미출전)했는지"를 나눠서 팀 성적을 비교합니다.
// - "선발 출전": starters 배열에 포함된 라운드
// - "결장(미출전)": starters에도 subsIn에도 없는 라운드 (subsUnused 포함,
//   즉 그 경기에서 단 1분도 뛰지 않은 라운드)
// - 교체로만 출전한 라운드는 두 그룹 어디에도 넣지 않고 비교에서 제외합니다
//   (선발 vs 완전 결장을 비교하는 게 목적이므로).
// ============================================================
function parseLineupResult(resultText) {
  const m = String(resultText || '').trim().match(/^(\d+)\s*:\s*(\d+)\s*(승|무|패)$/);
  if (!m) return null;
  const outcome = m[3] === '승' ? 'W' : (m[3] === '무' ? 'D' : 'L');
  return { ownGoals: parseInt(m[1], 10), oppGoals: parseInt(m[2], 10), outcome };
}

function emptyImpactGroup() {
  return { matches: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 };
}

function finalizeImpactGroup(g) {
  const pts = g.wins * 3 + g.draws;
  return Object.assign({}, g, {
    winRate: g.matches ? Math.round((g.wins / g.matches) * 100) : 0,
    ptsPerGame: g.matches ? +(pts / g.matches).toFixed(2) : 0,
    goalsForAvg: g.matches ? +(g.goalsFor / g.matches).toFixed(1) : 0,
    goalsAgainstAvg: g.matches ? +(g.goalsAgainst / g.matches).toFixed(1) : 0
  });
}

function computeKeyPlayerImpact(number) {
  const withG = emptyImpactGroup();
  const withoutG = emptyImpactGroup();

  const roundKeysSorted = Object.keys(matchLineups).sort((a, b) => {
    return parseInt(a.replace('round', ''), 10) - parseInt(b.replace('round', ''), 10);
  });

  roundKeysSorted.forEach(roundKey => {
    const lineup = matchLineups[roundKey];
    if (!lineup) return;
    const parsed = parseLineupResult(lineup.result);
    if (!parsed) return;

    const isStarter = (lineup.starters || []).some(p => (p.statKey || p.number) === number);
    const isSubIn = (lineup.subsIn || []).some(p => (p.statKey || p.number) === number);

    let target = null;
    if (isStarter) target = withG;
    else if (!isSubIn && !(lineup.substitutionsUnconfirmed && (lineup.announcedBench || []).some(p => (p.statKey || p.number) === number))) target = withoutG; // 교체 출전 미확인 벤치는 결장으로 계산하지 않음

    if (!target) return; // 교체로만 출전한 라운드는 비교에서 제외

    target.matches++;
    target.goalsFor += parsed.ownGoals;
    target.goalsAgainst += parsed.oppGoals;
    if (parsed.outcome === 'W') target.wins++;
    else if (parsed.outcome === 'D') target.draws++;
    else target.losses++;
  });

  return { with: finalizeImpactGroup(withG), without: finalizeImpactGroup(withoutG) };
}

// 선발/결장 표본이 둘 다 최소 2경기 이상 쌓여 비교가 의미 있는 선수만 후보로 추립니다.
// (표본이 너무 적으면 제외; 그런 선수가 하나도 없으면 기준을 1경기로 완화합니다.)
function computeKeyPlayerImpactCandidates() {
  function buildList(minEach) {
    return squadData
      .map(p => ({ player: p, impact: computeKeyPlayerImpact(p.number) }))
      .filter(function(o) { return o.impact.with.matches >= minEach && o.impact.without.matches >= minEach; })
      .map(function(o) {
        return {
          number: o.player.number, nameKo: o.player.nameKo, nameEn: o.player.nameEn,
          position: o.player.position, photoSrc: o.player.photoSrc, impact: o.impact,
          // "영향력" = 선발 출전 시와 결장 시의 경기당 승점 차이. 클수록 이 선수가
          // 뛸 때 팀 성적이 더 크게 좋아진다는 뜻이라, 영향력이 큰 선수부터 정렬합니다.
          impactScore: +(o.impact.with.ptsPerGame - o.impact.without.ptsPerGame).toFixed(2)
        };
      })
      .sort(function(a, b) {
        return b.impactScore - a.impactScore ||
          (Math.min(b.impact.with.matches, b.impact.without.matches) -
           Math.min(a.impact.with.matches, a.impact.without.matches));
      });
  }
  const list = buildList(2);
  return list.length ? list : buildList(1);
}

// ============================================================
// 선발 조합 효과 (computePairImpact)
// ------------------------------------------------------------
// computeKeyPlayerImpact()가 "선수 1명"의 선발/결장 승점 차이를 본다면, 이건 "두 선수가
// 같은 경기에 함께 선발"로 나온 경기와 그렇지 않은 경기의 경기당 승점을 비교합니다.
// - 함께 선발 = 두 선수 모두 starters에 있는 라운드 / 그 외 = 그 밖의 모든 라운드
//   (한 명만 선발이거나 둘 다 선발이 아닌 경기 포함 — 교체 출전 여부는 따지지 않습니다)
// - 표본이 작아 승점 평균이 크게 출렁이므로, 양쪽 평균 모두 "팀 평균 승점을 PRIOR_GAMES경기
//   분량으로 섞어서" 평균 쪽으로 당긴 뒤(shrinkage) 차이를 냅니다. 표본이 적을수록 0에 가까워집니다.
// - 반환: { pairs: [{ a, b, together, apart, ppgTogether, ppgApart, diff, soloDiffA, soloDiffB,
//                    dominant, lowSample }], games, basePpg, minTogether, minApart, priorGames }
//   diff = 보정된 경기당 승점 차이(함께 선발 − 그 외), 큰 순으로 정렬됩니다.
//   dominant = 한 선수의 개인 효과가 조합 효과의 80% 이상을 설명하면 그 선수 키(아니면 null)
//   lowSample = 함께/그 외 중 적은 쪽이 SAMPLE_OK 경기 미만
// - 인과가 아니라 "같이 선발이었을 때 성적이 어땠나"의 기록입니다. 표본이 12경기 안팎이라
//   화면에서도 참고용으로만 표시합니다.
// ============================================================
const PAIR_IMPACT_MIN_TOGETHER = 4;   // 함께 선발이 이보다 적으면 후보에서 제외
const PAIR_IMPACT_MIN_APART = 3;      // 그 외 경기가 이보다 적으면 비교 불가라 제외
const PAIR_IMPACT_PRIOR_GAMES = 3;    // 팀 평균을 섞어주는 가상 경기 수 (클수록 보수적)
const PAIR_IMPACT_SAMPLE_OK = 5;      // 양쪽 표본이 모두 이 이상이어야 "표본 적음" 배지가 안 붙음
function computePairImpact(opts) {
  opts = opts || {};
  const minTogether = opts.minTogether || PAIR_IMPACT_MIN_TOGETHER;
  const minApart = opts.minApart || PAIR_IMPACT_MIN_APART;
  const K = PAIR_IMPACT_PRIOR_GAMES;
  const rounds = [];
  Object.keys(matchLineups).forEach(roundKey => {
    const lu = matchLineups[roundKey];
    if (!lu) return;
    const parsed = parseLineupResult(lu.result);
    if (!parsed) return;
    const starters = new Set();
    (lu.starters || []).forEach(p => {
      const k = p.statKey || p.number;
      if (k !== undefined && k !== null && k !== '') starters.add(String(k));
    });
    rounds.push({
      pts: parsed.outcome === 'W' ? 3 : (parsed.outcome === 'D' ? 1 : 0),
      gd: parsed.ownGoals - parsed.oppGoals,
      starters
    });
  });
  const total = rounds.length;
  if (!total) return { pairs: [], games: 0, basePpg: 0, minTogether, minApart, priorGames: K };
  const basePpg = rounds.reduce((s, r) => s + r.pts, 0) / total;
  const shrink = (sum, n) => (sum + K * basePpg) / (n + K);
  const split = (pred) => {
    let nW = 0, pW = 0, nO = 0, pO = 0;
    rounds.forEach(r => { if (pred(r)) { nW++; pW += r.pts; } else { nO++; pO += r.pts; } });
    return { nW, nO, ppgW: nW ? pW / nW : 0, ppgO: nO ? pO / nO : 0, adjDiff: shrink(pW, nW) - shrink(pO, nO) };
  };
  const solo = {};
  const keys = [];
  rounds.forEach(r => r.starters.forEach(k => { if (!solo[k]) { solo[k] = split(x => x.starters.has(k)); keys.push(k); } }));
  const pairs = [];
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const a = keys[i], b = keys[j];
      const s = split(r => r.starters.has(a) && r.starters.has(b));
      if (s.nW < minTogether || s.nO < minApart) continue;
      // 한 선수의 개인 효과가 조합 효과의 대부분을 설명하면(같은 부호, 80% 이상) 그 선수를 표시합니다.
      // (조합 효과 = 두 선수가 같이 선발일 때 vs 아닐 때, 개인 효과 = 한 명 기준 같은 비교)
      const pd = s.adjDiff;
      const cand = Math.abs(solo[a].adjDiff) >= Math.abs(solo[b].adjDiff) ? a : b;
      const sc = solo[cand].adjDiff;
      const dominant = (Math.abs(pd) >= 0.1 && sc * pd > 0 && Math.abs(sc) >= 0.8 * Math.abs(pd)) ? cand : null;
      pairs.push({
        a: /^\d+$/.test(a) ? Number(a) : a, b: /^\d+$/.test(b) ? Number(b) : b,
        together: s.nW, apart: s.nO,
        ppgTogether: s.ppgW, ppgApart: s.ppgO,
        diff: pd, soloDiffA: solo[a].adjDiff, soloDiffB: solo[b].adjDiff,
        dominant: dominant === null ? null : (/^\d+$/.test(dominant) ? Number(dominant) : dominant),
        lowSample: Math.min(s.nW, s.nO) < PAIR_IMPACT_SAMPLE_OK
      });
    }
  }
  pairs.sort((x, y) => (y.diff - x.diff) || (y.together - x.together));
  return { pairs, games: total, basePpg, minTogether, minApart, priorGames: K };
}

const matchDetails = {
  round1: [
    {
      match: "치바비 3 : 루베 0",
      scorersHome: "CLIFFORD CHISALE, ADJOY SHABANI, HENDERSON KANJIKA (PK)",
      scorersAway: "없음"
    },
    {
      match: "비전 4 : 라이플리 3",
      scorersHome: "JOMOLE PHIRI (2골), JOMOLE PHIRI (PK), NATHAN MSISKA",
      scorersAway: "PEARSON NYIRENDA, KONDWANI CHIRWA, ZACHARIAH MPHAMBA"
    },
    {
      match: "친테체 2 : 마푸 2",
      scorersHome: "TEMWA NDHLOVU (2골)",
      scorersAway: "GUMBIKANI BANDA (2골)"
    },
    {
      match: "칠룸바 2 : 에크웬데니 1",
      scorersHome: "BENJAMIN MAPUNDA, WANANGWA GONDWE",
      scorersAway: "MPHATSO KUMWENDA (PK)"
    },
    {
      match: "음벨와 2 : 에우티니 1",
      scorersHome: "SHAIBU JAHALI, MASSA PEREKANI",
      scorersAway: "SOLOMON NKOSI"
    },
    {
      match: "루비리 0 : 젠다 1",
      scorersHome: "없음",
      scorersAway: "WYSON NYIRENDA"
    },
    {
      match: "치주물루 3 : 치하메 1",
      scorersHome: "DICKIES NYIRENDA (2골), HARRY BARTON",
      scorersAway: "KENNEDY SEME"
    }
  ],
  round2: [
    {
      match: "에크웬데니 1 : 치바비 2",
      scorersHome: "EMMANUEL MIOTHA",
      scorersAway: "HENDERSON KANYIKA, THOMPSON MKANDAWIRE"
    },
    {
      match: "젠다 0 : 음벨와 0",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "치폴로폴로 3 : 루비리 1",
      scorersHome: "CLEMENT MTHALI (2골), MIKE LUHANGA",
      scorersAway: "JONATHAN PHIRI"
    },
    {
      match: "에우티니 1 : 칠룸바 1",
      scorersHome: "DANIEL CHISOKWE",
      scorersAway: "BENJAMIN MAPUNDA"
    },
    {
      match: "루베 4 : 비전 3",
      scorersHome: "MAPALO GUMBO, TAIMON GOMEKA, DUMISAN CHIRAMBO (2골)",
      scorersAway: "NATHAN MSISKA, GOMEZGANI SIBALE, JOMOLLY PHIRI"
    },
    {
      match: "라이플리 3 : 친테체 3",
      scorersHome: "ZAKARIA MPHAMBA (2골), LUMABANI KAMANGA",
      scorersAway: "JIMMY KALANJE, ANDREW KAMANGA (자책골), TEMWA NDHLOVU"
    },
    {
      match: "마푸 1 : 치주물루 0",
      scorersHome: "HERAND PHIRI",
      scorersAway: "없음"
    }
  ],
  round3: [
    {
      match: "비전 0 : 에크웬데니 3",
      scorersHome: "없음",
      scorersAway: "JOLLY MFUNE, MPHATSO KUMWENDA (2골)"
    },
    {
      match: "치하메 0 : 마푸 0",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "친테체 3 : 루베 0",
      scorersHome: "STUART LONGWE, ESSAU DOBIE (2골)",
      scorersAway: "없음"
    },
    {
      match: "치바비 6 : 에우티니 0",
      scorersHome: "SAM SALE, HENDERSON KANYIKA (4골), KINGLEY MVULA",
      scorersAway: "없음"
    },
    {
      match: "칠룸바 0 : 젠다 0",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "음벨와 1 : 치폴로폴로 1",
      scorersHome: "LUKE JERE",
      scorersAway: "TYSON KAUNDA"
    },
    {
      match: "치주물루 1 : 라이플리 0",
      scorersHome: "TIMOTHY KATAPA",
      scorersAway: "없음"
    }
  ],
  round4: [
    {
      match: "루베 0 : 치주물루 0",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "라이플리 7 : 치하메 0",
      scorersHome: "KONDWANI CHIRWA (2골), ZAKARIA MPHAMBA (2골), GRACIOUS YASIN, LIMBANI KAMANGA (PK), PEARSON NYIRENDA",
      scorersAway: "없음"
    },
    {
      match: "젠다 1 : 치바비 0",
      scorersHome: "CHISOMO MYGHA",
      scorersAway: "없음"
    },
    {
      match: "에크웬데니 1 : 친테체 0",
      scorersHome: "DAVIE MWANZA (PK)",
      scorersAway: "없음"
    },
    {
      match: "루비리 0 : 음벨와 0",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "치폴로폴로 2 : 칠룸바 1",
      scorersHome: "CLEMENT KASEKA, JERPHASON KANYENDA",
      scorersAway: "RAPHAEL PHIRI"
    },
    {
      match: "에우티니 4 : 비전 2",
      scorersHome: "DANIEL CHISOKWE (2골), SOLOMON INKOSI, JASTON MOYO",
      scorersAway: "NATHAN MSISKA (2골)"
    }
  ],
  round5: [
    {
      match: "마푸 1 : 라이플리 1",
      scorersHome: "WONGANI KAMANGA (PK)",
      scorersAway: "ZAKARIA MPHAMBA"
    },
    {
      match: "칠룸바 1 : 루비리 0",
      scorersHome: "BENJAMIN MAPUNDA",
      scorersAway: "없음"
    },
    {
      match: "친테체 2 : 에우티니 0",
      scorersHome: "ESSAU NGWIRA, ESSAU DOBIE",
      scorersAway: "없음"
    },
    {
      match: "치바비 4 : 치폴로폴로 1",
      scorersHome: "HENDERSON KANYIKA, SYDNEY MHONE, ISSA HASSAN, AUSTINE NGOMA",
      scorersAway: "CLEMENT MTHALI"
    },
    {
      match: "비전 2 : 젠다 4",
      scorersHome: "CHIKONDI SAKA (2골)",
      scorersAway: "CHIKONDI NYIRENDA, EDWIN NYIRENDA (2골), DUNCAN MPOHA"
    },
    {
      match: "치하메 4 : 루베 2",
      scorersHome: "KENNEDY SEME (2골), BABA NKHOMA, SAMANI NYIRENDA",
      scorersAway: "FRANK MWALE, MAPALO GUMBO"
    },
    {
      match: "치주물루 2 : 에크웬데니 0",
      scorersHome: "STEVEN PHIRI, KUMBUKANI BANYA",
      scorersAway: "없음"
    }
  ],
  // 6주차는 전체 라운드가 종료되어 roundsData.round6로 옮겨졌습니다.
  // (이 매치 요약 텍스트는 결과 페이지 표시용으로 그대로 유지합니다.)
  round6: [
    {
      match: "음벨와 0 : 칠룸바 0",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "루비리 3 : 치바비 0",
      scorersHome: "TYSON SOKO, KINGSLEY MKANDAWIRE, ABRAHAM MVULA",
      scorersAway: "없음"
    },
    {
      match: "치폴로폴로 2 : 비전 1",
      scorersHome: "CLEMENT MUNTHALI, RODRICK KASUDZA",
      scorersAway: "GEORGE MASEWO"
    },
    {
      match: "젠다 1 : 친테체 1",
      scorersHome: "CHISOMO MYEGHA",
      scorersAway: "TEMWA NDHLOVU"
    },
    {
      match: "에우티니 1 : 치주물루 0",
      scorersHome: "JOSEPH BANDA",
      scorersAway: "없음"
    },
    {
      match: "에크웬데니 1 : 치하메 1",
      scorersHome: "MPHATSO KUMWENDA",
      scorersAway: "JAMES ZONGA"
    },
    {
      match: "루베 2 : 마푸 1",
      scorersHome: "CHARLES KAMANGA, MAPALO GUMBO",
      scorersAway: "WANANGWA GAMA"
    }
  ],
  // 7주차는 전체 라운드가 종료되어 roundsData.round7로 옮겨졌으므로 matchDetails.round7을
  // 아래에 새로 추가했습니다. 마푸 vs 에크웬데니는 연기(postponed)라 스코어가 없어
  // matchDetails에는 넣지 않습니다 — 나중에 결과가 나오면 이 목록 맨 뒤에 추가해주세요.
  round7: [
    {
      match: "치주물루 4 : 젠다 0",
      scorersHome: "STEVEN PHIRI, DICKIES NYIRENDA, BENJAMIN NYIRENDA, TIMOTHY KATAPA",
      scorersAway: "없음"
    },
    {
      match: "라이플리 3 : 루베 0",
      scorersHome: "LIMBANI KAMANGA (2골), DAVIE NGOMA",
      scorersAway: "없음"
    },
    {
      match: "치하메 3 : 에우티니 1",
      scorersHome: "ROBIN CHIOKO, ACKIM GOMIRE, BABA NKHOMA",
      scorersAway: "DANIEL CHISOKWE"
    },
    {
      match: "친테체 1 : 치폴로폴로 2",
      scorersHome: "TEMWA NDHLOVU",
      scorersAway: "KING NYASULU, MIKE LUHANGA"
    },
    {
      match: "비전 2 : 루비리 0",
      scorersHome: "GIVEN MWANDIRA, JOMO PHIRI",
      scorersAway: "없음"
    },
    {
      match: "치바비 2 : 음벨와 1",
      scorersHome: "KINGSLEY MVULA, DANIEL SIWALE",
      scorersAway: "SHAIBU JALAH"
    }
  ],
  round8: [
    {
      match: "칠룸바 1 : 치바비 0",
      scorersHome: "BENJAMIN MAPUNDA",
      scorersAway: "없음"
    },
    {
      match: "음벨와 2 : 비전 0 (몰수승)",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "루비리 3 : 친테체 0",
      scorersHome: "PHILIMON PHIRI (2골), SOLOMON MANDA",
      scorersAway: "없음"
    },
    {
      match: "치폴로폴로 0 : 치주물루 0",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "젠다 2 : 치하메 1",
      scorersHome: "ALICK CHAVULA (2골)",
      scorersAway: "OFFICIAL PHIRI"
    },
    {
      match: "에우티니 0 : 마푸 2",
      scorersHome: "없음",
      scorersAway: "MWAYI SIMKONDA, HEBERT CHIRAMBO"
    },
    {
      match: "에크웬데니 0 : 라이플리 2",
      scorersHome: "없음",
      scorersAway: "LIMBANI KAMANGA, PEARSON NYIRENDA"
    }
  ],
  // 9주차는 전체 라운드가 종료되어 roundsData.round9로 옮겨졌으므로 matchDetails.round9를
  // 아래에 새로 추가했습니다. 치주물루 vs 루비리는 연기(postponed)라 스코어가 없어
  // matchDetails에는 넣지 않습니다 — 나중에 결과가 나오면 이 목록 맨 뒤에 추가해주세요.
  round9: [
    {
      match: "라이플리 6 : 에우티니 0",
      scorersHome: "YAMIKANI NYIRENDA, ZAKARIA MPHAMBA, MOFFAT MVULA, LIMBANI KAMANGA (2골), PEARSON NYIRENDA",
      scorersAway: "없음"
    },
    {
      match: "마푸 1 : 젠다 0",
      scorersHome: "HERBERT CHIRAMBO",
      scorersAway: "없음"
    },
    {
      match: "치하메 2 : 치폴로폴로 2",
      scorersHome: "ROBIN CHIOKO, SAMAN NYIRENDA",
      scorersAway: "ZIKANI KASAMBALA, KING NYASULU"
    },
    {
      match: "루베 2 : 에크웬데니 3",
      scorersHome: "FORTUNE CHIRAMBO, AUSTIN MPAWEMI",
      scorersAway: "DAVIE MWANZA, BEYADI CHIRAMBO, MUWEMI MWALE"
    },
    {
      match: "친테체 0 : 음벨와 1",
      scorersHome: "없음",
      scorersAway: "MLEZA NYIRONGO"
    },
    {
      match: "비전 0 : 칠룸바 1",
      scorersHome: "없음",
      scorersAway: "AZIZI PINDANI"
    }
  ],
  // 10주차는 전체 라운드가 종료되어 roundsData.round10으로 옮겨졌으므로 matchDetails.round10을
  // 아래에 새로 추가했습니다. 칠룸바 vs 친테체(12주차로 이동)와 에우티니 vs 루베(연기)는
  // 스코어가 없어 matchDetails에는 넣지 않습니다 — 나중에 결과가 나오면 이 목록 맨 뒤에 추가해주세요.
  round10: [
    {
      match: "치바비 2 : 비전 0",
      scorersHome: "HENDERSON KANYIKA (2골)",
      scorersAway: "없음"
    },
    {
      match: "루비리 3 : 치하메 1",
      scorersHome: "THURASON SHABA (3골)",
      scorersAway: "BLESSINGS NYASULU"
    },
    {
      match: "치폴로폴로 1 : 마푸 1",
      scorersHome: "ZIKANI KASAMBALA",
      scorersAway: "NORMAN NDLOVU"
    },
    {
      match: "젠다 2 : 라이플리 1",
      scorersHome: "ALICK CHAVULA (2골)",
      scorersAway: "YAMIKANI NYIRENDA"
    },
    {
      match: "음벨와 1 : 치주물루 2",
      scorersHome: "MASSA YOLLAM",
      scorersAway: "TIMOTHY KATAPA, DICKIES NYIRENDA"
    },
    {
      match: "마푸 2 : 에크웬데니 2",
      scorersHome: "WANANGWA GAMA, NORMAN NDLOVU",
      scorersAway: "WATIPA NYIRENDA (2골)"
    }
  ],
  // 11주차는 전체 라운드가 종료되어 roundsData.round11로 옮겨졌으므로 matchDetails.round11을
  // 아래에 새로 추가했습니다. 치주물루 vs 칠룸바, 루베 vs 젠다는 연기(postponed)라
  // 스코어가 없어 matchDetails에는 넣지 않습니다 — 나중에 결과가 나오면 이 목록 맨 뒤에 추가해주세요.
  // (순서는 roundsData.round11의 스코어가 있는 경기 순서와 같아야 합니다.)
  round11: [
    {
      match: "에크웬데니 1 : 에우티니 0",
      scorersHome: "ALBERT KAUNDA",
      scorersAway: "없음"
    },
    {
      match: "라이플리 5 : 치폴로폴로 0",
      scorersHome: "YAMIKANI NYIRENDA, JASON ZIMBA, JONATHAN MGUNTHA, KONDWANI CHIRWA, MOFFAT MVULA",
      scorersAway: "없음"
    },
    {
      match: "마푸 3 : 루비리 1",
      scorersHome: "NORMAN NDLOVU (2골), PRECIOUS MWANZA",
      scorersAway: "MISHECK SILVESTER"
    },
    {
      match: "치하메 3 : 음벨와 5",
      scorersHome: "FRANK KAUNDA (3골)",
      scorersAway: "LUKE JERE (3골), LEVISON SILUNGWE, BENSON KACHALI"
    },
    {
      match: "친테체 1 : 치바비 2",
      scorersHome: "JIMMY KALANJE",
      scorersAway: "ISSA HASSAN, MARKO PHIRI (자책골)"
    },
    {
      match: "에우티니 5 : 루베 2",
      scorersHome: "ELIAS BOTTOMAN, JACK GAMA (3골), MUSA PHIRI",
      scorersAway: "RHEMA MAKAMO, FORTUNE CHILAMBO"
    }
  ],
  // 12주차는 전체 라운드가 종료되어 roundsData.round12로 옮겨졌으므로 matchDetails.round12를
  // 아래에 새로 추가했습니다. 칠룸바 vs 치하메, 치폴로폴로 vs 루베는 연기(postponed)라
  // 스코어가 없어 matchDetails에는 넣지 않습니다 — 나중에 결과가 나오면 이 목록 맨 뒤에 추가해주세요.
  // (순서는 roundsData.round12의 스코어가 있는 경기 순서와 같아야 합니다.)
  round12: [
    {
      match: "비전 2 : 친테체 3",
      scorersHome: "BORNFACE MWANDIRA, JOMO PHIRI",
      scorersAway: "TEMWA NDHLOVU, SIMEONE PHIRI, MATHEWS NUNDWE"
    },
    {
      match: "음벨와 1 : 마푸 0",
      scorersHome: "GREEN MWALE",
      scorersAway: "없음"
    },
    {
      match: "루비리 2 : 라이플리 0",
      scorersHome: "SOLOMON MANDA, JONATHAN PHIRI",
      scorersAway: "없음"
    },
    {
      match: "젠다 3 : 에크웬데니 2",
      scorersHome: "KONDE NYIRENDA, RICHARD SAKALA, WYSON NYIRENDA",
      scorersAway: "WATIPA NYIRENDA, ALBERT KAUNDA"
    },
    {
      match: "치바비 2 : 치주물루 1",
      scorersHome: "OVERTON NGULUBE, HENDERSON KANYIKA",
      scorersAway: "JAMES HERMES"
    },
    {
      match: "칠룸바 4 : 친테체 0",
      scorersHome: "WANANGWA GONDWE, DEUS NKUTU, BENJAMIN MAPUNDA (2골)",
      scorersAway: "없음"
    }
  ],
  // 13주차는 전체 라운드가 종료되어 roundsData.round13으로 옮겨졌으므로 matchDetails.round13을
  // 아래에 새로 추가했습니다. 치주물루 vs 비전, 마푸 vs 칠룸바는 연기(postponed)라
  // 스코어가 없어 matchDetails에는 넣지 않습니다 — 나중에 결과가 나오면 이 목록 맨 뒤에 추가해주세요.
  // (순서는 roundsData.round13의 스코어가 있는 경기 순서와 같아야 합니다.)
  round13: [
    {
      match: "에크웬데니 0 : 치폴로폴로 2",
      scorersHome: "없음",
      scorersAway: "ZIKANI KASAMBALA, MIKE LUHANGA"
    },
    {
      match: "루베 2 : 루비리 2",
      scorersHome: "TYGO GOMEKA, ALLAN NKHONJERA",
      scorersAway: "TYSON NYIRONGO, ABRAHAM MVULA"
    },
    {
      match: "라이플리 2 : 음벨와 0",
      scorersHome: "PEARSON NYIRENDA, ZAKALIA MPHAMBA",
      scorersAway: "없음"
    },
    {
      match: "치하메 2 : 치바비 3",
      scorersHome: "FRANK KAUNDA, ROBIN CHIOKO",
      scorersAway: "HENDERSON KANYIKA (2골), PETER LUNGU"
    },
    {
      match: "에우티니 1 : 젠다 3",
      scorersHome: "EDSON NYIRENDA",
      scorersAway: "WYSON NYIRENDA, CHISOMO MYEGHA (2골)"
    },
    {
      match: "치주물루 4 : 칠룸바 0",
      scorersHome: "DICKIES NYIRENDA (2골), TIMOTHY KATAPA, KUMBUKANI BANYA",
      scorersAway: "없음"
    },
    {
      match: "치폴로폴로 0 : 루베 3",
      scorersHome: "없음",
      scorersAway: "없음"
    }
  ],
  // 14주차는 전체 라운드가 종료되어 roundsData.round14로 옮겨졌으므로 matchDetails.round14를 추가했습니다.
  // (비전 vs 치하메는 비전의 3:0 몰수승이라 득점자는 "없음"입니다.)
  round14: [
    {
      match: "비전 3 : 치하메 0",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "치바비 2 : 마푸 1",
      scorersHome: "AUSTINE NGOMA, HENDERSON KANYIKA",
      scorersAway: "NORMAN NDLOVU"
    },
    {
      match: "칠룸바 2 : 라이플리 0",
      scorersHome: "GLYN MSOWOYA, FOSTER SICHALI",
      scorersAway: "없음"
    },
    {
      match: "음벨와 4 : 루베 1",
      scorersHome: "LOTTIE BANDA, MLEZA NYIRONGO, TAWONGA CHIHANA (2골)",
      scorersAway: "LEMA MAKATO"
    },
    {
      match: "루비리 2 : 에크웬데니 1",
      scorersHome: "THURASON SHABA, JONATHAN PHIRI",
      scorersAway: "WATIPA NYIRENDA"
    },
    {
      match: "치폴로폴로 3 : 에우티니 0",
      scorersHome: "ZIKANI KASAMBALA (2골), MIKE LUHANGA",
      scorersAway: "없음"
    },
    {
      match: "친테체 0 : 치주물루 0",
      scorersHome: "없음",
      scorersAway: "없음"
    }
  ],
  // 15주차는 전체 라운드가 종료되어 roundsData.round15로 옮겨졌으므로 matchDetails.round15를 추가했습니다.
  // (치하메 vs 친테체는 연기경기주차로 이동해 스코어가 없어 넣지 않았습니다. 순서는 roundsData.round15와 같습니다.)
  round15: [
    { match: "루베 2 : 젠다 3", scorersHome: "KELVIN GONDWE (2골)", scorersAway: "CHISOMO MYEGHA (2골), WYSON NYIRENDA" },
    { match: "에크웬데니 0 : 음벨와 0", scorersHome: "없음", scorersAway: "없음" },
    { match: "라이플리 2 : 치바비 1", scorersHome: "BLESSINGS CHINYAMA, PEARSON NYIRENDA", scorersAway: "CLIFFORD CHISALE" },
    { match: "에우티니 2 : 루비리 3", scorersHome: "MAVUTO SHABA, JACK GAMA", scorersAway: "THURASON SHABA, SILVESTER SMART, KING MKANDAWIRE" },
    { match: "젠다 3 : 치폴로폴로 2", scorersHome: "WYSON NYIRENDA (3골)", scorersAway: "TYSON KAUNDA, ZIKANI KASAMBALA" },
    { match: "마푸 5 : 비전 1", scorersHome: "NORMAN NDLOVU (4골), PRECIOUS MWANZA", scorersAway: "BENJAMIN KALINGA (자책골)" },
    { match: "루베 0 : 칠룸바 0", scorersHome: "없음", scorersAway: "없음" }
  ],
  // 연기경기주차(round16)도 전체 경기가 종료되어 roundsData.round16으로 옮겨졌으므로 matchDetails.round16을 추가했습니다.
  // (칠룸바 vs 치하메, 치주물루 vs 비전, 마푸 vs 칠룸바는 몰수승이라 득점자는 "없음"입니다. 순서는 roundsData.round16과 같습니다.)
  round16: [
    {
      match: "치주물루 4 : 루비리 0",
      scorersHome: "HARRY BARTON, TIMOTHY KATAPA (3골)",
      scorersAway: "없음"
    },
    {
      match: "칠룸바 3 : 치하메 0",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "치주물루 3 : 비전 0",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "마푸 3 : 칠룸바 0",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "치하메 1 : 친테체 0",
      scorersHome: "ACKIM KAMANGA",
      scorersAway: "없음"
    }
  ],
  // 정규 16주차 (에크웬데니 vs 칠룸바는 연기되어 새 일정 미정이라 여기엔 없음)
  round17: [
    {
      match: "마푸 1 : 친테체 2",
      scorersHome: "BENJAMIN KALINGA",
      scorersAway: "ESAU DOBBIE, TEMWA NDHLOVU"
    },
    {
      match: "루베 1 : 치바비 4",
      scorersHome: "FORTUNE CHIRAMBO",
      scorersAway: "HENDERSON KANYIKA, AUSTINE NGOMA, PETER LUNGU, CHARLES MANDA"
    },
    {
      match: "치하메 0 : 치주물루 0",
      scorersHome: "없음",
      scorersAway: "없음"
    },
    {
      match: "라이플리 2 : 비전 1",
      scorersHome: "PEARSON NYIRENDA (2골)",
      scorersAway: "JOMOLE PHIRI"
    },
    {
      match: "에우티니 1 : 음벨와 2",
      scorersHome: "DANIEL CHISOKWE",
      scorersAway: "JOLLEN KANYINJI, TAWONGA CHIHANA"
    },
    {
      match: "젠다 1 : 루비리 0",
      scorersHome: "WYSON NYIRENDA",
      scorersAway: "없음"
    }
  ],
  // 정규 17주차(round18) — 순서는 roundsData.round18과 같습니다. (칠룸바 vs 에우티니, 친테체 vs 라이플리는 몰수승이라 득점자 "없음", 치주물루 vs 마푸는 연기라 제외)
  round18: [
    { match: "루비리 3 : 치폴로폴로 1", scorersHome: "JONATHAN PHIRI (2골), SILVESTER SMART", scorersAway: "PATRICK KANYENDA" },
    { match: "음벨와 3 : 젠다 2", scorersHome: "RODERICK MALUZI, BLESSINGS NYASULU, MASSA YOLLAM", scorersAway: "ROBARCO KANDIADO, WYSON NYIRENDA" },
    { match: "칠룸바 3 : 에우티니 0", scorersHome: "없음", scorersAway: "없음" },
    { match: "치바비 6 : 에크웬데니 0", scorersHome: "HENDERSON KANYIKA (4골), CLIFFORD CHISALE (2골)", scorersAway: "없음" },
    { match: "비전 2 : 루베 0", scorersHome: "JOMOLE PHIRI, AUSTIN HARAWA", scorersAway: "없음" },
    { match: "친테체 3 : 라이플리 0", scorersHome: "없음", scorersAway: "없음" }
  ]
};

// ===== 아직 안 치른(예정된) 경기의 사전 상대전적 메모 =====
// matchLineups[].recentHistory는 라운드가 끝난 뒤(포메이션/득점 등과 함께) 채우는 값이라
// 예정된 라운드에는 아직 없습니다. 다음 경기 프리뷰에서 H2H를 보여주려면 이렇게
// roundKey(scheduledRounds 기준)를 키로 미리 적어두면 됩니다. 라운드가 실제로 끝나면
// 이 항목은 지우고 matchLineups[roundKey].recentHistory로 옮겨주세요.
const upcomingMatchHistory = {
  round14: {
    recentHistory: [
      { comp: "2025 FDH 뱅크컵 1라운드", score: "치주물루 2 : 1 친테체", result: "치주물루 승" },
      { comp: "2024 NRFA 심소 프리미어 리그(8월 11일)", score: "친테체 1 : 0 치주물루", result: "친테체 승" },
      { comp: "2024 NRFA 심소 프리미어 리그(5월 17일)", score: "치주물루 3 : 2 친테체", result: "치주물루 승" }
    ],
    historySummary: "최근 3경기 전적 2승 1패로 우세"
  },
  round11: {
    recentHistory: [
      { comp: "2025 카스텔 챌린지컵 4라운드", score: "치주물루 1 : 2 칠룸바", result: "칠룸바 승" },
      { comp: "2025 FDH 뱅크컵 2라운드", score: "칠룸바 3 : 1 치주물루", result: "칠룸바 승" },
      { comp: "24시즌 카스텔컵 북부 지역 예선", score: "치주물루 3 : 3 칠룸바 (PSO 4:1)", result: "무승부" }
    ]
  }
};

// ===== 예정된(아직 안 치른) 라운드 일정 =====
// 결과가 확정되면 이 라운드를 roundsData로 옮기고 스코어를 채워주세요.
// ★ 임시 안내: 후반기 리그 개막 D-day (최상단 "다음경기" 카드에 다음 경기 일정이 없을 때만 표시됩니다).
//   - date: 개막일(한국 달력 기준, YYYY-MM-DD). 이 날이 지나면 기본 안내 문구로 자동 복귀합니다.
//   - 후반기 일정이 scheduledRounds에 들어오면 자동으로 평소 다음경기 카드로 바뀝니다.
//   - 더 이상 필요 없으면 아래 const 한 덩어리를 통째로 지우셔도 됩니다.
const seasonOpeningNotice = {
  date: '2026-11-07',
  labelKo: '후반기 리그 개막',
  labelEn: 'Second-half league kickoff'
};

// fixtureId는 최초 등록 후 유지합니다. 재편성할 때는 원본과 새 주차 항목에 같은 ID를 둡니다.
// ===== 다음 경기 공식 선발 라인업(선택 입력) =====
// 실제 선발 명단이 확인되면 해당 라운드 키에 입력합니다.
// 11명이 모두 등록되고 라운드 + 상대팀이 다음 경기와 일치할 때만
// 메인 미리보기의 "예상 라인업"이 "선발 라인업 · 업데이트"로 자동 전환됩니다.
// 포지션 키는 PITCH_COORDS에서 사용하는 ST/LW/CAM/RW/LCM/RCM/LB/LCB/RCB/RB/GK를 사용합니다.
// 예시 형식:
// const upcomingMatchLineups = {
//   round19: {
//     opponentKo: '마푸 스타즈 FC',
//     formation: '4-2-3-1',
//     updatedAt: '21:35 KST',
//     starters: [
//       { pos: 'ST', number: 22, nameKo: '선수 이름' },
//       ... 나머지 선발 10명
//     ]
//   }
// };
const upcomingMatchLineups = {};

const scheduledRounds = {
  // 15주차는 전체 라운드가 종료되어 roundsData.round15로 옮겨졌습니다.
  // 정규 16주차(round17)도 전체 라운드가 종료되어 roundsData.round17로 옮겨졌습니다. (에크웬데니 vs 칠룸바는 연기되어 roundsData.round17에 postponed로 남아 있음, 새 일정 미정)
  // 정규 17주차(round18)도 전 경기가 종료되어 roundsData.round18로 옮겨졌습니다. (치주물루 vs 마푸는 19주차(round20)로 연기되어 roundsData.round18에 postponed로 남아 있음)
  // (치하메 vs 친테체는 연기경기주차로 이동 — roundsData.round16 참고)
  // 연기경기주차(round16)는 모든 경기가 끝나 roundsData.round16으로 옮겨졌습니다.
  // ★ 후반기(2차전) 일정: 엑셀 Week 16~29 → round17~round30 (연기경기주차가 round16이라 키가 한 칸씩 밀립니다).
  //   30주차(round31)는 날짜 미정이라 대진만 있습니다(1차전 홈/원정 반전). 킥오프 시간은 치주물루 홈 15:00, 그 외 14:30으로 입력한 임시값이니, 확정되면 경기별로 수정해주세요.
  // ── 정규 18주차 (엑셀 "Week 18") — 킥오프 15:00은 임시 일괄값(일정표에 시간 없음) ──
  
  // ── 정규 19주차 (엑셀 "Week 19") — 킥오프 15:00은 임시 일괄값(일정표에 시간 없음) ──
  
  // 20주차는 12월 30일까지 진행. 완료 경기와 잔여 일정을 함께 관리합니다.
  
  // NRFA Week 21 공지. 1/3·1/5는 요일에 따라 2027년 적용. 시간은 기존 임시값.
  round22: [
    { fixtureId: "utd-2026.ekwendeni-fc.mafu-stars-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2027-01-02", kickoffTime: "14:30", movedFromWeek: 23, changed: true ,
      "scorersAway": "없음"
    ,
      "scorersHome": "VINCENT JERE, WATIPA NYIRENDA"
    ,
      "awayScore": 0
    ,
      "homeScore": 2
    },
    { fixtureId: "utd-2026.lube-masters-fc.chihame-all-stars-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2027-01-02", kickoffTime: "14:30", movedFromWeek: 21, changed: true, postponed: true },
    { fixtureId: "utd-2026.luviri-fc.chilumba-barracks-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2027-01-02", kickoffTime: "14:30", movedFromWeek: 21, changed: true ,
      "scorersAway": "BENJAMIN MAPUNDA"
    ,
      "scorersHome": "ABRAHAM MVULA, KUMBUKANI CHIRWA, MAKWINI PHIRI"
    ,
      "awayScore": 1
    ,
      "homeScore": 3
    },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.chibavi-real-stars-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2027-01-03", kickoffTime: "14:30", movedFromWeek: 23, changed: true },
    { fixtureId: "utd-2026.jenda-united-fc.vision-s-academy", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2027-01-06", kickoffTime: "14:30", movedFromWeek: 21, changed: true },
    { fixtureId: "utd-2026.raiply-fc.mafu-stars-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2027-01-03", kickoffTime: "14:30", movedFromWeek: 21, changed: true },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.chintheche-united-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2027-01-03", kickoffTime: "14:30", movedFromWeek: 23, changed: true },
    { fixtureId: "utd-2026.chizumulu-united-fc.euthini-veterans-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2027-01-05", kickoffTime: "15:00" },
    { fixtureId: "utd-2026.chilumba-barracks-fc.m-mbelwa-warriors-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2026-12-12", kickoffTime: "15:00", postponed: true, movedToWeek: 19, changed: true },
    { fixtureId: "utd-2026.chibavi-real-stars-fc.luviri-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-12-12", kickoffTime: "14:30", postponed: true },
    { fixtureId: "utd-2026.chintheche-united-fc.jenda-united-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2026-12-12", kickoffTime: "14:30", postponed: true }
  ],
  // ── 정규 22주차 (엑셀 "Week 22") — 킥오프는 치주물루 홈 15:00, 그 외 14:30 임시값(일정표에 시간 없음) ──
  round23: [
    { fixtureId: "utd-2026.lube-masters-fc.raiply-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2026-12-19", kickoffTime: "14:30", postponed: true },
    { fixtureId: "utd-2026.ekwendeni-fc.mafu-stars-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2026-12-19", kickoffTime: "14:30", postponed: true, movedToWeek: 22, changed: true },
    { fixtureId: "utd-2026.euthini-veterans-fc.chihame-all-stars-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2026-12-19", kickoffTime: "14:30", postponed: true },
    { fixtureId: "utd-2026.jenda-united-fc.chizumulu-united-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2026-12-20", kickoffTime: "14:30", postponed: true },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.chintheche-united-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2026-12-20", kickoffTime: "14:30", postponed: true, movedToWeek: 22, changed: true },
    { fixtureId: "utd-2026.luviri-fc.vision-s-academy", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2026-12-20", kickoffTime: "14:30", postponed: true },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.chibavi-real-stars-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2026-12-20", kickoffTime: "14:30", postponed: true, movedToWeek: 22, changed: true },
    { byeKo: "칠룸바 배럭스 FC", byeEn: "Chilumba Barracks FC" }
  ],
  // ── 정규 23주차 (엑셀 "Week 23") — 킥오프는 치주물루 홈 15:00, 그 외 14:30 임시값(일정표에 시간 없음) ──
  round24: [
    { fixtureId: "utd-2026.chibavi-real-stars-fc.chilumba-barracks-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2026-12-26", kickoffTime: "14:30", postponed: true },
    { fixtureId: "utd-2026.vision-s-academy.m-mbelwa-warriors-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2026-12-26", kickoffTime: "14:30", postponed: true },
    { fixtureId: "utd-2026.chintheche-united-fc.luviri-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-12-26", kickoffTime: "14:30", postponed: true, movedToWeek: 21, changed: true },
    { fixtureId: "utd-2026.chihame-all-stars-fc.jenda-united-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2026-12-27", kickoffTime: "14:30", postponed: true },
    { fixtureId: "utd-2026.mafu-stars-fc.euthini-veterans-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2026-12-27", kickoffTime: "14:30", postponed: true },
    { fixtureId: "utd-2026.raiply-fc.ekwendeni-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2026-12-27", kickoffTime: "14:30", postponed: true },
    { fixtureId: "utd-2026.chizumulu-united-fc.chipolopolo-boys-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2026-12-29", kickoffTime: "15:00", postponed: true },
    { byeKo: "루베 마스터즈 FC", byeEn: "Lube Masters FC" }
  ],
  // ── 정규 24주차 (엑셀 "Week 24") — 킥오프는 치주물루 홈 15:00, 그 외 14:30 임시값(일정표에 시간 없음) ──
  // 기존 1/2~3 일정은 NRFA 21주차 공지와 중복. 24주차 대진은 날짜 재공지 대기.
  round25: [
    { fixtureId: "utd-2026.euthini-veterans-fc.raiply-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.jenda-united-fc.mafu-stars-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.luviri-fc.chizumulu-united-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.chihame-all-stars-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.ekwendeni-fc.lube-masters-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.chintheche-united-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chilumba-barracks-fc.vision-s-academy", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffTime: "14:30" },
    { byeKo: "치바비 리얼 스타즈 FC", byeEn: "Chibavi Real Stars FC" }
  ],
  // ── 정규 25주차 (엑셀 "Week 25") — 킥오프는 치주물루 홈 15:00, 그 외 14:30 임시값(일정표에 시간 없음) ──
  round26: [
    { fixtureId: "utd-2026.vision-s-academy.chibavi-real-stars-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2027-01-09", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chintheche-united-fc.chilumba-barracks-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2027-01-09", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chihame-all-stars-fc.luviri-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2027-01-09", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.mafu-stars-fc.chipolopolo-boys-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2027-01-10", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.raiply-fc.jenda-united-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2027-01-10", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.lube-masters-fc.euthini-veterans-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2027-01-10", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chizumulu-united-fc.m-mbelwa-warriors-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2027-01-12", kickoffTime: "15:00" },
    { byeKo: "에크웬데니 FC", byeEn: "Ekwendeni FC" }
  ],
  // ── 정규 26주차 (엑셀 "Week 26") — 킥오프는 치주물루 홈 15:00, 그 외 14:30 임시값(일정표에 시간 없음) ──
  round27: [
    { fixtureId: "utd-2026.euthini-veterans-fc.ekwendeni-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2027-01-16", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.jenda-united-fc.lube-masters-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2027-01-16", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.raiply-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2027-01-16", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chilumba-barracks-fc.chizumulu-united-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2027-01-17", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.luviri-fc.mafu-stars-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2027-01-17", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.chihame-all-stars-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2027-01-17", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chibavi-real-stars-fc.chintheche-united-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2027-01-17", kickoffTime: "14:30" },
    { byeKo: "비전 S 아카데미", byeEn: "Vision S Academy" }
  ],
  // ── 정규 27주차 (엑셀 "Week 27") — 킥오프는 치주물루 홈 15:00, 그 외 14:30 임시값(일정표에 시간 없음) ──
  round28: [
    { fixtureId: "utd-2026.chintheche-united-fc.vision-s-academy", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2027-01-23", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chihame-all-stars-fc.chilumba-barracks-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2027-01-23", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.mafu-stars-fc.m-mbelwa-warriors-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2027-01-23", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.raiply-fc.luviri-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2027-01-24", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.lube-masters-fc.chipolopolo-boys-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2027-01-24", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.ekwendeni-fc.jenda-united-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2027-01-24", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chizumulu-united-fc.chibavi-real-stars-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2027-01-26", kickoffTime: "15:00" },
    { byeKo: "에우티니 베테랑스 FC", byeEn: "Euthini Veterans FC" }
  ],
  // ── 정규 28주차 (엑셀 "Week 28") — 킥오프는 치주물루 홈 15:00, 그 외 14:30 임시값(일정표에 시간 없음) ──
  round29: [
    { fixtureId: "utd-2026.chipolopolo-boys-fc.ekwendeni-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2027-01-30", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.luviri-fc.lube-masters-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2027-01-30", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.raiply-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2027-01-30", kickoffTime: "14:30", postponed: true, movedToWeek: 21, changed: true },
    { fixtureId: "utd-2026.vision-s-academy.chizumulu-united-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2027-01-31", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chilumba-barracks-fc.mafu-stars-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2027-01-31", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chibavi-real-stars-fc.chihame-all-stars-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2027-01-31", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.jenda-united-fc.euthini-veterans-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2027-01-31", kickoffTime: "14:30" },
    { byeKo: "친테체 유나이티드 FC", byeEn: "Chintheche United FC" }
  ],
  // ── 정규 29주차 (엑셀 "Week 29") — 킥오프는 치주물루 홈 15:00, 그 외 14:30 임시값(일정표에 시간 없음) ──
  round30: [
    { fixtureId: "utd-2026.chihame-all-stars-fc.vision-s-academy", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2027-02-06", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.mafu-stars-fc.chibavi-real-stars-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2027-02-06", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.raiply-fc.chilumba-barracks-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2027-02-06", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.lube-masters-fc.m-mbelwa-warriors-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2027-02-07", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.ekwendeni-fc.luviri-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2027-02-07", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.euthini-veterans-fc.chipolopolo-boys-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2027-02-07", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chizumulu-united-fc.chintheche-united-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2027-02-09", kickoffTime: "15:00" },
    { byeKo: "젠다 유나이티드 FC", byeEn: "Jenda United FC" }
  ],
  // ── 정규 30주차 (엑셀 "Week 30") — 일정 미정: 대진은 1차전 홈/원정을 뒤집어 입력, 킥오프 14:30 임시, 날짜(kickoffDate)는 확정되면 추가 ──
  round31: [
    { fixtureId: "utd-2026.chibavi-real-stars-fc.raiply-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.jenda-united-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chintheche-united-fc.chihame-all-stars-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.chilumba-barracks-fc.lube-masters-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.vision-s-academy.mafu-stars-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.ekwendeni-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffTime: "14:30" },
    { fixtureId: "utd-2026.luviri-fc.euthini-veterans-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffTime: "14:30" },
    { byeKo: "치주물루 유나이티드 FC", byeEn: "Chizumulu United FC" }
  ]
};


const roundsData = {
  round1: [
    { fixtureId: "utd-2026.chibavi-real-stars-fc.lube-masters-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2026-07-11", kickoffTime: "14:30", homeScore: 3, awayScore: 0 },
    { fixtureId: "utd-2026.vision-s-academy.raiply-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2026-07-11", kickoffTime: "14:30", homeScore: 4, awayScore: 3 },
    { fixtureId: "utd-2026.chintheche-united-fc.mafu-stars-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2026-07-04", kickoffTime: "14:30", homeScore: 2, awayScore: 2 },
    { fixtureId: "utd-2026.chilumba-barracks-fc.ekwendeni-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2026-07-12", kickoffTime: "14:30", homeScore: 2, awayScore: 1 },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.euthini-veterans-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2026-07-12", kickoffTime: "14:30", homeScore: 2, awayScore: 1 },
    { fixtureId: "utd-2026.luviri-fc.jenda-united-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2026-07-12", kickoffTime: "14:30", homeScore: 0, awayScore: 1 },
    { fixtureId: "utd-2026.chizumulu-united-fc.chihame-all-stars-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2026-07-14", kickoffTime: "14:30", homeScore: 3, awayScore: 1 },
    { byeKo: "치폴로폴로 보이즈 FC", byeEn: "Chipolopolo Boys FC" }
  ],
  round2: [
    { fixtureId: "utd-2026.ekwendeni-fc.chibavi-real-stars-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2026-07-18", kickoffTime: "14:30", homeScore: 1, awayScore: 2 },
    { fixtureId: "utd-2026.jenda-united-fc.m-mbelwa-warriors-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2026-07-18", kickoffTime: "14:30", homeScore: 0, awayScore: 0 },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.luviri-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-07-18", kickoffTime: "14:30", homeScore: 3, awayScore: 1 },
    { fixtureId: "utd-2026.euthini-veterans-fc.chilumba-barracks-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2026-07-18", kickoffTime: "14:30", homeScore: 1, awayScore: 1 },
    { fixtureId: "utd-2026.lube-masters-fc.vision-s-academy", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2026-07-19", kickoffTime: "14:30", homeScore: 4, awayScore: 3 },
    { fixtureId: "utd-2026.raiply-fc.chintheche-united-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2026-07-19", kickoffTime: "14:30", homeScore: 3, awayScore: 3 },
    { fixtureId: "utd-2026.mafu-stars-fc.chizumulu-united-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2026-07-19", kickoffTime: "14:30", homeScore: 1, awayScore: 0 },
    { byeKo: "치하메 올스타즈 FC", byeEn: "Chihame All Stars FC" }
  ],
  round3: [
    { fixtureId: "utd-2026.vision-s-academy.ekwendeni-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2026-07-25", kickoffTime: "14:30", homeScore: 0, awayScore: 3 },
    { fixtureId: "utd-2026.chihame-all-stars-fc.mafu-stars-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2026-07-25", kickoffTime: "14:30", homeScore: 0, awayScore: 0 },
    { fixtureId: "utd-2026.chintheche-united-fc.lube-masters-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2026-07-25", kickoffTime: "14:30", homeScore: 3, awayScore: 0 },
    { fixtureId: "utd-2026.chibavi-real-stars-fc.euthini-veterans-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2026-07-26", kickoffTime: "14:30", homeScore: 6, awayScore: 0 },
    { fixtureId: "utd-2026.chilumba-barracks-fc.jenda-united-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2026-07-26", kickoffTime: "14:30", homeScore: 0, awayScore: 0 },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.chipolopolo-boys-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2026-07-26", kickoffTime: "14:30", homeScore: 1, awayScore: 1 },
    { fixtureId: "utd-2026.chizumulu-united-fc.raiply-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2026-07-28", kickoffTime: "14:30", homeScore: 1, awayScore: 0 },
    { byeKo: "루비리 FC", byeEn: "Luviri FC" }
  ],
  round4: [
    { fixtureId: "utd-2026.lube-masters-fc.chizumulu-united-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2026-08-02", kickoffTime: "14:30", homeScore: 0, awayScore: 0 },
    { fixtureId: "utd-2026.raiply-fc.chihame-all-stars-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2026-08-02", kickoffTime: "14:30", homeScore: 7, awayScore: 0 },
    { fixtureId: "utd-2026.jenda-united-fc.chibavi-real-stars-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2026-08-02", kickoffTime: "14:30", homeScore: 1, awayScore: 0 },
    { fixtureId: "utd-2026.ekwendeni-fc.chintheche-united-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2026-08-02", kickoffTime: "14:30", homeScore: 1, awayScore: 0 },
    { fixtureId: "utd-2026.luviri-fc.m-mbelwa-warriors-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2026-08-01", kickoffTime: "14:30", homeScore: 0, awayScore: 0 },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.chilumba-barracks-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2026-08-01", kickoffTime: "14:30", homeScore: 2, awayScore: 1 },
    { fixtureId: "utd-2026.euthini-veterans-fc.vision-s-academy", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2026-08-01", kickoffTime: "14:30", homeScore: 4, awayScore: 2 },
    { byeKo: "마푸 스타즈 FC", byeEn: "Mafu Stars FC" }
  ],
  round5: [
    { fixtureId: "utd-2026.mafu-stars-fc.raiply-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2026-08-08", kickoffTime: "14:30", homeScore: 1, awayScore: 1 },
    { fixtureId: "utd-2026.chilumba-barracks-fc.luviri-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-08-09", kickoffTime: "14:30", homeScore: 1, awayScore: 0 },
    { fixtureId: "utd-2026.chintheche-united-fc.euthini-veterans-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2026-08-09", kickoffTime: "14:30", homeScore: 2, awayScore: 0 },
    { fixtureId: "utd-2026.chibavi-real-stars-fc.chipolopolo-boys-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2026-08-09", kickoffTime: "14:30", homeScore: 4, awayScore: 1 },
    { fixtureId: "utd-2026.vision-s-academy.jenda-united-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2026-08-09", kickoffTime: "14:30", homeScore: 2, awayScore: 4 },
    { fixtureId: "utd-2026.chihame-all-stars-fc.lube-masters-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2026-08-09", kickoffTime: "14:30", homeScore: 4, awayScore: 2 },
    { fixtureId: "utd-2026.chizumulu-united-fc.ekwendeni-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2026-08-11", kickoffTime: "14:30", homeScore: 2, awayScore: 0 },
    { byeKo: "음벨와 워리어스 FC", byeEn: "M'mbelwa Warriors FC" }
  ],
  round6: [
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.chilumba-barracks-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2026-08-15", kickoffTime: "14:30", homeScore: 0, awayScore: 0 },
    { fixtureId: "utd-2026.luviri-fc.chibavi-real-stars-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2026-08-16", kickoffTime: "14:30", homeScore: 3, awayScore: 0 },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.vision-s-academy", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2026-08-15", kickoffTime: "14:30", homeScore: 2, awayScore: 1 },
    { fixtureId: "utd-2026.jenda-united-fc.chintheche-united-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2026-08-16", kickoffTime: "14:30", homeScore: 1, awayScore: 1 },
    { fixtureId: "utd-2026.euthini-veterans-fc.chizumulu-united-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2026-08-16", kickoffTime: "14:30", homeScore: 1, awayScore: 0 },
    { fixtureId: "utd-2026.ekwendeni-fc.chihame-all-stars-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2026-08-16", kickoffTime: "14:30", homeScore: 1, awayScore: 1 },
    { fixtureId: "utd-2026.lube-masters-fc.mafu-stars-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2026-08-16", kickoffTime: "14:30", homeScore: 2, awayScore: 1 },
    { byeKo: "라이플리 FC", byeEn: "Raiply FC" }
  ],
  // 7주차는 전체 라운드가 종료되어 roundsData.round7로 옮겨졌습니다.
  // 단, 마푸 vs 에크웬데니 경기는 연기(postponed)되어 스코어가 아직 없습니다.
  // 이렇게 라운드는 끝났지만 그 안에 연기된 경기가 남아있는 경우, 그 경기는
  // homeScore/awayScore 없이 postponed: true만 넣어두면 됩니다 — 라운드 결과 화면에는
  // "예정 경기(연기)" 카드로, 연기된 경기 모아보기에는 계속 표시되고, 스코어가
  // 채워지기 전까지는 순위/기록 집계에서 자동으로 제외됩니다.
  //
  // ── 연기된 경기의 새 일정이 다른 주차로 확정된 경우 (movedToWeek / movedFromWeek) ──
  // 위 방식은 "같은 주차 안에서" 날짜만 나중에 확정되는 경우입니다. 하지만 연기된 경기가
  // 아예 다른 주차(예: 20주차)에 껴서 열리는 것으로 확정되면, 그 경기를 실제로 열리는
  // 주차(roundsData.round20 등)로 옮겨 적어야 순서/집계가 맞습니다. 이때 두 군데를 같이 고쳐주세요.
  //   1) 원래 있던 주차(postponed: true였던 자리)는 지우지 말고 그대로 두되,
  //      postponed: true 옆에 movedToWeek: 20 처럼 "실제로 열리는 주차 번호"를 추가해주세요.
  //      → 원래 주차 카드에는 "경기 연기" 대신 "20주차 경기로 이동" 배지가 뜨고,
  //        "연기된 경기 모아보기" 목록에서는 자동으로 빠집니다(이미 옮겨갔으니까요).
  //   2) 실제로 열리는 주차(roundsData.round20 등) 쪽에는 그 경기를 새 항목으로 추가하고,
  //      postponed는 넣지 않은 채(스코어가 나왔다면 homeScore/awayScore/kickoffDate 등을
  //      평소처럼 채우고) movedFromWeek: 7 처럼 "원래 열렸어야 했던 주차 번호"를 추가해주세요.
  //      → 그 주차 카드 위에 "7주차에서 연기된 경기" 안내 배지가 함께 표시됩니다.
  //      matchDetails에 득점자를 넣을 때도 이 항목 순서에 맞춰 추가하면 됩니다.
  //   예시)
  //     round7: [ ..., { homeKo: "마푸 스타즈 FC", ..., postponed: true, movedToWeek: 20 }, ... ]
  //     round20: [ ..., { homeKo: "마푸 스타즈 FC", ..., kickoffDate: "2027-01-10", kickoffTime: "15:00",
  //                        homeScore: 1, awayScore: 1, scorersHome: "...", scorersAway: "...",
  //                        movedFromWeek: 7 }, ... ]
  round7: [
    { fixtureId: "utd-2026.chizumulu-united-fc.jenda-united-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2026-08-21", kickoffTime: "15:00", homeScore: 4, awayScore: 0, scorersHome: "STEVEN PHIRI, DICKIES NYIRENDA, BENJAMIN NYIRENDA, TIMOTHY KATAPA", scorersAway: "없음" },
    { fixtureId: "utd-2026.raiply-fc.lube-masters-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2026-08-27", kickoffTime: "14:30", homeScore: 3, awayScore: 0, scorersHome: "LIMBANI KAMANGA (2골), DAVIE NGOMA", scorersAway: "없음" },
    { fixtureId: "utd-2026.mafu-stars-fc.ekwendeni-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", postponed: true, movedToWeek: 10 },
    { fixtureId: "utd-2026.chihame-all-stars-fc.euthini-veterans-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2026-08-22", kickoffTime: "14:30", homeScore: 3, awayScore: 1, scorersHome: "ROBIN CHIOKO, ACKIM GOMIRE, BABA NKHOMA", scorersAway: "DANIEL CHISOKWE" },
    { fixtureId: "utd-2026.chintheche-united-fc.chipolopolo-boys-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2026-08-23", kickoffTime: "14:30", homeScore: 1, awayScore: 2, scorersHome: "TEMWA NDHLOVU", scorersAway: "KING NYASULU, MIKE LUHANGA" },
    { fixtureId: "utd-2026.vision-s-academy.luviri-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-08-23", kickoffTime: "14:30", homeScore: 2, awayScore: 0, scorersHome: "GIVEN MWANDIRA, JOMO PHIRI", scorersAway: "없음" },
    { fixtureId: "utd-2026.chibavi-real-stars-fc.m-mbelwa-warriors-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2026-08-23", kickoffTime: "14:30", homeScore: 2, awayScore: 1, scorersHome: "KINGSLEY MVULA, DANIEL SIWALE", scorersAway: "SHAIBU JALAH" },
    { byeKo: "칠룸바 배럭스 FC", byeEn: "Chilumba Barracks FC" }
  ],
  round8: [
    { fixtureId: "utd-2026.chilumba-barracks-fc.chibavi-real-stars-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2026-08-29", kickoffTime: "14:30", homeScore: 1, awayScore: 0, scorersHome: "BENJAMIN MAPUNDA", scorersAway: "없음" },
    // 비전 S 아카데미 측 사유로 인한 실격 처리 — 음벨와 워리어스 FC에 2:0 몰수승 부여(경기 자체는 열리지 않음).
    // 승점/골득실/폼가이드는 applyComputedLeagueStats()·computeFormGuide()가 이 스코어를 그대로
    // 정식 경기 결과처럼 반영합니다(국제 축구 관행과 동일). matchDetails.round8에 대응하는
    // 득점자 항목("없음"/"없음")도 함께 추가했습니다.
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.vision-s-academy", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2026-08-29", kickoffTime: "14:30", homeScore: 2, awayScore: 0, forfeit: true },
    { fixtureId: "utd-2026.luviri-fc.chintheche-united-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2026-08-29", kickoffTime: "14:30", homeScore: 3, awayScore: 0, scorersHome: "PHILIMON PHIRI (2골), SOLOMON MANDA", scorersAway: "없음" },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.chizumulu-united-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2026-08-30", kickoffTime: "14:30", homeScore: 0, awayScore: 0, scorersHome: "없음", scorersAway: "없음" },
    { fixtureId: "utd-2026.jenda-united-fc.chihame-all-stars-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2026-08-30", kickoffTime: "14:30", homeScore: 2, awayScore: 1, scorersHome: "ALICK CHAVULA (2골)", scorersAway: "OFFICIAL PHIRI" },
    { fixtureId: "utd-2026.euthini-veterans-fc.mafu-stars-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2026-08-30", kickoffTime: "14:30", homeScore: 0, awayScore: 2, scorersHome: "없음", scorersAway: "MWAYI SIMKONDA, HEBERT CHIRAMBO" },
    { fixtureId: "utd-2026.ekwendeni-fc.raiply-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2026-08-30", kickoffTime: "14:30", homeScore: 0, awayScore: 2, scorersHome: "없음", scorersAway: "LIMBANI KAMANGA, PEARSON NYIRENDA" },
    { byeKo: "루베 마스터즈 FC", byeEn: "Lube Masters FC" }
  ],
  // 9주차는 전체 라운드가 종료되어 roundsData.round9로 옮겨졌습니다.
  // 단, 치주물루 vs 루비리 경기는 연기(postponed)되어 스코어가 아직 없습니다.
  // (round7의 마푸 vs 에크웬데니와 동일한 패턴 — 새 날짜가 확정되고 스코어가
  // 채워지면 postponed를 지우고 matchDetails.round9 목록 맨 뒤에 추가해주세요.)
  round9: [
    { fixtureId: "utd-2026.chizumulu-united-fc.luviri-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-09-04", kickoffTime: "15:00", postponed: true, movedToWeek: 16 },
    { fixtureId: "utd-2026.raiply-fc.euthini-veterans-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2026-09-05", kickoffTime: "14:30", homeScore: 6, awayScore: 0, scorersHome: "YAMIKANI NYIRENDA, ZAKARIA MPHAMBA, MOFFAT MVULA, LIMBANI KAMANGA (2골), PEARSON NYIRENDA", scorersAway: "없음" },
    { fixtureId: "utd-2026.mafu-stars-fc.jenda-united-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2026-09-05", kickoffTime: "14:30", homeScore: 1, awayScore: 0, scorersHome: "HERBERT CHIRAMBO", scorersAway: "없음" },
    { fixtureId: "utd-2026.chihame-all-stars-fc.chipolopolo-boys-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2026-09-06", kickoffTime: "14:30", homeScore: 2, awayScore: 2, scorersHome: "ROBIN CHIOKO, SAMAN NYIRENDA", scorersAway: "ZIKANI KASAMBALA, KING NYASULU" },
    { fixtureId: "utd-2026.lube-masters-fc.ekwendeni-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2026-09-06", kickoffTime: "14:30", homeScore: 2, awayScore: 3, scorersHome: "FORTUNE CHIRAMBO, AUSTIN MPAWEMI", scorersAway: "DAVIE MWANZA, BEYADI CHIRAMBO, MUWEMI MWALE" },
    { fixtureId: "utd-2026.chintheche-united-fc.m-mbelwa-warriors-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2026-09-06", kickoffTime: "14:30", homeScore: 0, awayScore: 1, scorersHome: "없음", scorersAway: "MLEZA NYIRONGO" },
    { fixtureId: "utd-2026.vision-s-academy.chilumba-barracks-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2026-09-06", kickoffTime: "14:30", homeScore: 0, awayScore: 1, scorersHome: "없음", scorersAway: "AZIZI PINDANI" },
    { byeKo: "치바비 리얼 스타즈 FC", byeEn: "Chibavi Real Stars FC" }
  ],
  // 10주차는 전체 라운드가 종료되어 roundsData.round10으로 옮겨졌습니다.
  // 단, 에우티니 베테랑스 FC vs 루베 마스터즈 FC 경기는 연기(postponed)되어 스코어가 아직 없습니다.
  // (round7의 마푸 vs 에크웬데니와 동일한 패턴 — 새 날짜가 확정되고 스코어가
  // 채워지면 postponed를 지우고 matchDetails.round10 목록 맨 뒤에 추가해주세요.)
  round10: [
    { fixtureId: "utd-2026.chibavi-real-stars-fc.vision-s-academy", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2026-09-12", kickoffTime: "14:30", homeScore: 2, awayScore: 0, scorersHome: "HENDERSON KANYIKA (2골)", scorersAway: "없음" },
    { fixtureId: "utd-2026.chilumba-barracks-fc.chintheche-united-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2026-09-12", kickoffTime: "14:30", postponed: true, movedToWeek: 12 },
    { fixtureId: "utd-2026.luviri-fc.chihame-all-stars-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2026-09-12", kickoffTime: "14:30", homeScore: 3, awayScore: 1, scorersHome: "THURASON SHABA (3골)", scorersAway: "BLESSINGS NYASULU" },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.mafu-stars-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2026-09-13", kickoffTime: "14:30", homeScore: 1, awayScore: 1, scorersHome: "ZIKANI KASAMBALA", scorersAway: "NORMAN NDLOVU" },
    { fixtureId: "utd-2026.jenda-united-fc.raiply-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2026-09-13", kickoffTime: "14:30", homeScore: 2, awayScore: 1, scorersHome: "ALICK CHAVULA (2골)", scorersAway: "YAMIKANI NYIRENDA" },
    { fixtureId: "utd-2026.euthini-veterans-fc.lube-masters-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2026-09-13", kickoffTime: "14:30", postponed: true, movedToWeek: 11 },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.chizumulu-united-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2026-09-13", kickoffTime: "14:30", homeScore: 1, awayScore: 2, scorersHome: "MASSA YOLLAM", scorersAway: "TIMOTHY KATAPA, DICKIES NYIRENDA" },
    // 7주차 마푸전이 10주차에 열려 에크웬데니는 이 주차에 쉬지 않았습니다.
    // 이 경기는 마푸의 새 홈구장인 Fukamalaza Ground에서 열렸습니다(leagueData.venue 기준).
    { fixtureId: "utd-2026.mafu-stars-fc.ekwendeni-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2026-09-10", kickoffTime: "14:30", movedFromWeek: 7, homeScore: 2, awayScore: 2, scorersHome: "WANANGWA GAMA, NORMAN NDLOVU", scorersAway: "WATIPA NYIRENDA (2골)" }
  ],
  // 11주차는 전체 라운드가 종료되어 roundsData.round11로 옮겨졌습니다.
  // 단, 치주물루 vs 칠룸바 / 루베 vs 젠다 경기는 연기(postponed)되어 스코어가 아직 없습니다.
  // (round7의 마푸 vs 에크웬데니와 동일한 패턴 — 새 날짜가 확정되고 스코어가
  // 채워지면 postponed를 지우고 matchDetails.round11 목록 맨 뒤에 추가해주세요.)
  round11: [
    { fixtureId: "utd-2026.chizumulu-united-fc.chilumba-barracks-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", postponed: true, movedToWeek: 13 },
    { fixtureId: "utd-2026.ekwendeni-fc.euthini-veterans-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2026-09-20", kickoffTime: "14:30", homeScore: 1, awayScore: 0, scorersHome: "ALBERT KAUNDA", scorersAway: "없음" },
    { fixtureId: "utd-2026.lube-masters-fc.jenda-united-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", postponed: true, movedToWeek: 15 },
    { fixtureId: "utd-2026.raiply-fc.chipolopolo-boys-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2026-09-20", kickoffTime: "14:30", homeScore: 5, awayScore: 0, scorersHome: "YAMIKANI NYIRENDA, JASON ZIMBA, JONATHAN MGUNTHA, KONDWANI CHIRWA, MOFFAT MVULA", scorersAway: "없음" },
    { fixtureId: "utd-2026.mafu-stars-fc.luviri-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-09-19", kickoffTime: "14:30", homeScore: 3, awayScore: 1, scorersHome: "NORMAN NDLOVU (2골), PRECIOUS MWANZA", scorersAway: "MISHECK SILVESTER" },
    { fixtureId: "utd-2026.chihame-all-stars-fc.m-mbelwa-warriors-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2026-09-19", kickoffTime: "14:30", homeScore: 3, awayScore: 5, scorersHome: "FRANK KAUNDA (3골)", scorersAway: "LUKE JERE (3골), LEVISON SILUNGWE, BENSON KACHALI" },
    { fixtureId: "utd-2026.chintheche-united-fc.chibavi-real-stars-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2026-09-20", kickoffTime: "14:30", homeScore: 1, awayScore: 2, scorersHome: "JIMMY KALANJE", scorersAway: "ISSA HASSAN, MARKO PHIRI (자책골)" },
    { byeKo: "비전 S 아카데미", byeEn: "Vision S Academy" },
    // 10주차에서 연기됐던 에우티니 vs 루베 마스터즈 경기가 11주차 경기로 확정되었습니다.
    { fixtureId: "utd-2026.euthini-veterans-fc.lube-masters-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2026-09-16", kickoffTime: "14:30", movedFromWeek: 10, homeScore: 5, awayScore: 2, scorersHome: "ELIAS BOTTOMAN, JACK GAMA (3골), MUSA PHIRI", scorersAway: "RHEMA MAKAMO, FORTUNE CHILAMBO" }
  ],
  // 12주차는 전체 라운드가 종료되어 roundsData.round12로 옮겨졌습니다.
  // 단, 칠룸바 vs 치하메 / 치폴로폴로 vs 루베 경기는 연기(postponed)되어 스코어가 아직 없습니다.
  // (round7의 마푸 vs 에크웬데니와 동일한 패턴 — 새 날짜가 확정되고 스코어가
  // 채워지면 postponed를 지우고 matchDetails.round12 목록 맨 뒤에 추가해주세요.)
  round12: [
    { fixtureId: "utd-2026.vision-s-academy.chintheche-united-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2026-09-27", kickoffTime: "14:30", homeScore: 2, awayScore: 3, scorersHome: "BORNFACE MWANDIRA, JOMO PHIRI", scorersAway: "TEMWA NDHLOVU, SIMEONE PHIRI, MATHEWS NUNDWE" },
    { fixtureId: "utd-2026.chilumba-barracks-fc.chihame-all-stars-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", postponed: true, movedToWeek: 16 },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.mafu-stars-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2026-09-26", kickoffTime: "14:30", homeScore: 1, awayScore: 0, scorersHome: "GREEN MWALE", scorersAway: "없음" },
    { fixtureId: "utd-2026.luviri-fc.raiply-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2026-09-27", kickoffTime: "14:30", homeScore: 2, awayScore: 0, scorersHome: "SOLOMON MANDA, JONATHAN PHIRI", scorersAway: "없음" },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.lube-masters-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", postponed: true, movedToWeek: 13 },
    { fixtureId: "utd-2026.jenda-united-fc.ekwendeni-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2026-09-27", kickoffTime: "14:30", homeScore: 3, awayScore: 2, scorersHome: "KONDE NYIRENDA, RICHARD SAKALA, WYSON NYIRENDA", scorersAway: "WATIPA NYIRENDA, ALBERT KAUNDA" },
    { fixtureId: "utd-2026.chibavi-real-stars-fc.chizumulu-united-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2026-09-27", kickoffTime: "14:30", homeScore: 2, awayScore: 1, scorersHome: "OVERTON NGULUBE, HENDERSON KANYIKA", scorersAway: "JAMES HERMES" },
    { byeKo: "에우티니 베테랑스 FC", byeEn: "Euthini Veterans FC" },
    // 10주차에서 연기됐던 칠룸바 vs 친테체 경기가 12주차 경기로 확정되었습니다.
    { fixtureId: "utd-2026.chilumba-barracks-fc.chintheche-united-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2026-09-23", kickoffTime: "14:30", movedFromWeek: 10, homeScore: 4, awayScore: 0, scorersHome: "WANANGWA GONDWE, DEUS NKUTU, BENJAMIN MAPUNDA (2골)", scorersAway: "없음" }
  ],
  // 13주차는 전체 라운드가 종료되어 roundsData.round13으로 옮겨졌습니다.
  // 단, 치주물루 vs 비전(연기경기주차로 이동)과 마푸 vs 칠룸바는 연기(postponed)되어 스코어가 아직 없습니다.
  // (새 날짜가 확정되고 스코어가 채워지면 postponed를 지우고 matchDetails.round13 목록 맨 뒤에 추가해주세요.)
  round13: [
    // 13주차 치주물루 vs 비전 S 아카데미 경기는 연기경기주차(10월 24일)로 옮겨졌습니다.
    // (연기경기주차 쪽 항목에 movedFromWeek: 13이 있고, 이쪽에는 changed + movedToWeek로 "변경됨" 배지가 표시됩니다.)
    { fixtureId: "utd-2026.chizumulu-united-fc.vision-s-academy", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", postponed: true, movedToWeek: 16, changed: true },
    { fixtureId: "utd-2026.ekwendeni-fc.chipolopolo-boys-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2026-10-03", kickoffTime: "14:30", homeScore: 0, awayScore: 2, scorersHome: "없음", scorersAway: "ZIKANI KASAMBALA, MIKE LUHANGA" },
    { fixtureId: "utd-2026.lube-masters-fc.luviri-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-10-03", kickoffTime: "14:30", homeScore: 2, awayScore: 2, scorersHome: "TYGO GOMEKA, ALLAN NKHONJERA", scorersAway: "TYSON NYIRONGO, ABRAHAM MVULA" },
    { fixtureId: "utd-2026.raiply-fc.m-mbelwa-warriors-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2026-10-04", kickoffTime: "14:30", homeScore: 2, awayScore: 0, scorersHome: "PEARSON NYIRENDA, ZAKALIA MPHAMBA", scorersAway: "없음" },
    { fixtureId: "utd-2026.mafu-stars-fc.chilumba-barracks-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", postponed: true, movedToWeek: 16 },
    { fixtureId: "utd-2026.chihame-all-stars-fc.chibavi-real-stars-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2026-10-03", kickoffTime: "14:30", homeScore: 2, awayScore: 3, scorersHome: "FRANK KAUNDA, ROBIN CHIOKO", scorersAway: "HENDERSON KANYIKA (2골), PETER LUNGU" },
    { fixtureId: "utd-2026.euthini-veterans-fc.jenda-united-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2026-10-04", kickoffTime: "14:30", homeScore: 1, awayScore: 3, scorersHome: "EDSON NYIRENDA", scorersAway: "WYSON NYIRENDA, CHISOMO MYEGHA (2골)" },
    { byeKo: "친테체 유나이티드 FC", byeEn: "Chintheche United FC" },
    // 11주차에서 연기됐던 치주물루 vs 칠룸바 경기가 13주차(10월 2일) 홈 경기로 확정되었습니다.
    { fixtureId: "utd-2026.chizumulu-united-fc.chilumba-barracks-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2026-10-02", kickoffTime: "15:00", movedFromWeek: 11, homeScore: 4, awayScore: 0, scorersHome: "DICKIES NYIRENDA (2골), TIMOTHY KATAPA, KUMBUKANI BANYA", scorersAway: "없음" },
    // 12주차에서 연기됐던 치폴로폴로 vs 루베 마스터즈 경기가 13주차 경기로 확정되었으며, 루베의 3:0 몰수승(치폴로폴로 몰수패)으로 처리되었습니다.
    { fixtureId: "utd-2026.chipolopolo-boys-fc.lube-masters-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2026-09-30", kickoffTime: "14:30", movedFromWeek: 12, homeScore: 0, awayScore: 3, forfeit: true }
  ],
  // 14주차는 전체 라운드가 종료되어 scheduledRounds에서 roundsData.round14로 옮겨졌습니다.
  // 비전 S 아카데미 vs 치하메 올스타즈는 치하메의 사유로 비전의 3:0 몰수승으로 처리되었습니다.
  round14: [
    { fixtureId: "utd-2026.vision-s-academy.chihame-all-stars-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2026-10-11", kickoffTime: "14:30", homeScore: 3, awayScore: 0, forfeit: true },
    { fixtureId: "utd-2026.chibavi-real-stars-fc.mafu-stars-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2026-10-10", kickoffTime: "14:30", homeScore: 2, awayScore: 1, scorersHome: "AUSTINE NGOMA, HENDERSON KANYIKA", scorersAway: "NORMAN NDLOVU" },
    { fixtureId: "utd-2026.chilumba-barracks-fc.raiply-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2026-10-10", kickoffTime: "14:30", homeScore: 2, awayScore: 0, scorersHome: "GLYN MSOWOYA, FOSTER SICHALI", scorersAway: "없음" },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.lube-masters-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2026-10-11", kickoffTime: "14:30", homeScore: 4, awayScore: 1, scorersHome: "LOTTIE BANDA, MLEZA NYIRONGO, TAWONGA CHIHANA (2골)", scorersAway: "LEMA MAKATO" },
    { fixtureId: "utd-2026.luviri-fc.ekwendeni-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2026-10-11", kickoffTime: "14:30", homeScore: 2, awayScore: 1, scorersHome: "THURASON SHABA, JONATHAN PHIRI", scorersAway: "WATIPA NYIRENDA" },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.euthini-veterans-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2026-10-11", kickoffTime: "14:30", homeScore: 3, awayScore: 0, scorersHome: "ZIKANI KASAMBALA (2골), MIKE LUHANGA", scorersAway: "없음" },
    { fixtureId: "utd-2026.chintheche-united-fc.chizumulu-united-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2026-10-11", kickoffTime: "14:30", homeScore: 0, awayScore: 0, scorersHome: "없음", scorersAway: "없음" },
    { byeKo: "젠다 유나이티드 FC", byeEn: "Jenda United FC" }
  ],
  // 15주차는 전체 라운드가 종료되어 scheduledRounds에서 roundsData.round15로 옮겨졌습니다.
  // 치하메 vs 친테체는 연기경기주차(round16, 10월 24일)로 이동했고, 치주물루는 15주차 휴식(bye)입니다.
  round15: [
    { fixtureId: "utd-2026.lube-masters-fc.jenda-united-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2026-10-15", kickoffTime: "15:00", movedFromWeek: 11, homeScore: 2, awayScore: 3, scorersHome: "KELVIN GONDWE (2골)", scorersAway: "CHISOMO MYEGHA (2골), WYSON NYIRENDA" },
    { fixtureId: "utd-2026.ekwendeni-fc.m-mbelwa-warriors-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2026-10-18", kickoffTime: "15:00", homeScore: 0, awayScore: 0, scorersHome: "없음", scorersAway: "없음" },
    { fixtureId: "utd-2026.raiply-fc.chibavi-real-stars-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2026-10-18", kickoffTime: "15:00", homeScore: 2, awayScore: 1, scorersHome: "BLESSINGS CHINYAMA, PEARSON NYIRENDA", scorersAway: "CLIFFORD CHISALE" },
    { fixtureId: "utd-2026.euthini-veterans-fc.luviri-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-10-17", kickoffTime: "15:00", homeScore: 2, awayScore: 3, scorersHome: "MAVUTO SHABA, JACK GAMA", scorersAway: "THURASON SHABA, SILVESTER SMART, KING MKANDAWIRE" },
    { fixtureId: "utd-2026.jenda-united-fc.chipolopolo-boys-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2026-10-18", kickoffTime: "15:00", homeScore: 3, awayScore: 2, scorersHome: "WYSON NYIRENDA (3골)", scorersAway: "TYSON KAUNDA, ZIKANI KASAMBALA" },
    { fixtureId: "utd-2026.mafu-stars-fc.vision-s-academy", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2026-10-18", kickoffTime: "15:00", homeScore: 5, awayScore: 1, scorersHome: "NORMAN NDLOVU (4골), PRECIOUS MWANZA", scorersAway: "BENJAMIN KALINGA (자책골)" },
    { fixtureId: "utd-2026.lube-masters-fc.chilumba-barracks-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2026-10-18", kickoffTime: "15:00", homeScore: 0, awayScore: 0, scorersHome: "없음", scorersAway: "없음" },
    { fixtureId: "utd-2026.chihame-all-stars-fc.chintheche-united-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", postponed: true, movedToWeek: 16, changed: true },
    // 치주물루 유나이티드 FC는 15주차 휴식(bye)입니다.
    { byeKo: "치주물루 유나이티드 FC", byeEn: "Chizumulu United FC" }
  ],
  // ── 연기경기주차 (정규 15주차와 정규 16주차 사이, 10월 20일~25일) — 전 경기 종료, scheduledRounds에서 옮겨옴 ──
  // 화면에는 "연기경기주차"로 표시되고(MAKEUP_ROUND_KEYS 참고), 정규 16주차 일정은 round17 키에 입력해주세요.
  //  - 치주물루 vs 루비리: 9주차에서 연기
  //  - 칠룸바 vs 치하메: 12주차에서 연기 (치하메 사유로 칠룸바의 3:0 몰수승 처리)
  //  - 치주물루 vs 비전 S: 13주차에서 일정 변경 (비전 사유로 치주물루의 3:0 몰수승 처리)
  //  - 마푸 vs 칠룸바: 13주차에서 연기
  //  - 치하메 vs 친테체: 15주차에서 일정 변경
  round16: [
    { fixtureId: "utd-2026.chizumulu-united-fc.luviri-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-10-20", kickoffTime: "15:00", movedFromWeek: 9, homeScore: 4, awayScore: 0, scorersHome: "HARRY BARTON, TIMOTHY KATAPA (3골)", scorersAway: "없음" },
    { fixtureId: "utd-2026.chilumba-barracks-fc.chihame-all-stars-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2026-10-21", kickoffTime: "15:00", movedFromWeek: 12, homeScore: 3, awayScore: 0, forfeit: true },
    { fixtureId: "utd-2026.chizumulu-united-fc.vision-s-academy", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2026-10-24", kickoffTime: "15:00", movedFromWeek: 13, changed: true, homeScore: 3, awayScore: 0, forfeit: true },
    { fixtureId: "utd-2026.mafu-stars-fc.chilumba-barracks-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2026-10-25", kickoffTime: "15:00", movedFromWeek: 13, homeScore: 3, awayScore: 0, forfeit: true },
    { fixtureId: "utd-2026.chihame-all-stars-fc.chintheche-united-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2026-10-24", kickoffTime: "15:00", movedFromWeek: 15, changed: true, homeScore: 1, awayScore: 0, scorersHome: "ACKIM KAMANGA", scorersAway: "없음" }
  ],
  // ── 정규 16주차 (round17) — 전 경기 종료, scheduledRounds에서 옮겨옴 (11월 7~8일) ──
  //  - 에크웬데니 vs 칠룸바: 연기 (새 일정 미정) — 일정이 정해지면 해당 주차에 새 항목을 추가하고 이 항목에 movedToWeek를 달아주세요.
  round17: [
    { fixtureId: "utd-2026.mafu-stars-fc.chintheche-united-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2026-11-07", kickoffTime: "15:00", homeScore: 1, awayScore: 2, scorersHome: "BENJAMIN KALINGA", scorersAway: "ESAU DOBBIE, TEMWA NDHLOVU" },
    { fixtureId: "utd-2026.lube-masters-fc.chibavi-real-stars-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2026-11-07", kickoffTime: "15:00", homeScore: 1, awayScore: 4, scorersHome: "FORTUNE CHIRAMBO", scorersAway: "HENDERSON KANYIKA, AUSTINE NGOMA, PETER LUNGU, CHARLES MANDA" },
    { fixtureId: "utd-2026.chihame-all-stars-fc.chizumulu-united-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2026-11-08", kickoffTime: "15:00", homeScore: 0, awayScore: 0, scorersHome: "없음", scorersAway: "없음" },
    { fixtureId: "utd-2026.raiply-fc.vision-s-academy", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2026-11-08", kickoffTime: "15:00", homeScore: 2, awayScore: 1, scorersHome: "PEARSON NYIRENDA (2골)", scorersAway: "JOMOLE PHIRI" },
    { fixtureId: "utd-2026.ekwendeni-fc.chilumba-barracks-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2026-11-08", kickoffTime: "14:30", postponed: true },
    { fixtureId: "utd-2026.euthini-veterans-fc.m-mbelwa-warriors-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2026-11-08", kickoffTime: "15:00", homeScore: 1, awayScore: 2, scorersHome: "DANIEL CHISOKWE", scorersAway: "JOLLEN KANYINJI, TAWONGA CHIHANA" },
    { fixtureId: "utd-2026.jenda-united-fc.luviri-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-11-08", kickoffTime: "15:00", homeScore: 1, awayScore: 0, scorersHome: "WYSON NYIRENDA", scorersAway: "없음" },
    { byeKo: "치폴로폴로 보이즈 FC", byeEn: "Chipolopolo Boys FC" }
  ],
  // ── 정규 17주차 (round18) — 전 경기 종료, scheduledRounds에서 옮겨옴 (11월 14~18일) ──
  //  - 칠룸바 vs 에우티니, 친테체 vs 라이플리: 에우티니·라이플리의 몰수패 → 상대팀 3:0 몰수승 (득점자 없음)
  //  - 치주물루 vs 마푸: 19주차(round20)로 연기 (11/27) — 이 항목은 movedToWeek만 남깁니다.
  round18: [
    { fixtureId: "utd-2026.luviri-fc.chipolopolo-boys-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2026-11-14", kickoffTime: "15:00", homeScore: 3, awayScore: 1, scorersHome: "JONATHAN PHIRI (2골), SILVESTER SMART", scorersAway: "PATRICK KANYENDA" },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.jenda-united-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2026-11-15", kickoffTime: "15:00", homeScore: 3, awayScore: 2, scorersHome: "RODERICK MALUZI, BLESSINGS NYASULU, MASSA YOLLAM", scorersAway: "ROBARCO KANDIADO, WYSON NYIRENDA" },
    { fixtureId: "utd-2026.chilumba-barracks-fc.euthini-veterans-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2026-11-18", kickoffTime: "15:00", changed: true, homeScore: 3, awayScore: 0, forfeit: true }, // 11/14(토) → 11/18(수), 에우티니 몰수패
    { fixtureId: "utd-2026.chibavi-real-stars-fc.ekwendeni-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2026-11-14", kickoffTime: "15:00", homeScore: 6, awayScore: 0, scorersHome: "HENDERSON KANYIKA (4골), CLIFFORD CHISALE (2골)", scorersAway: "없음" },
    { fixtureId: "utd-2026.vision-s-academy.lube-masters-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2026-11-15", kickoffTime: "15:00", homeScore: 2, awayScore: 0, scorersHome: "JOMOLE PHIRI, AUSTIN HARAWA", scorersAway: "없음" },
    { fixtureId: "utd-2026.chintheche-united-fc.raiply-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2026-11-18", kickoffTime: "15:00", changed: true, homeScore: 3, awayScore: 0, forfeit: true }, // 11/15(일) → 11/18(수), 라이플리 몰수패
    { fixtureId: "utd-2026.chizumulu-united-fc.mafu-stars-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2026-11-17", kickoffTime: "15:00", postponed: true, movedToWeek: 20 }, // 17주차 → 19주차(round20)로 연기, 11/27(금)에 진행
    { byeKo: "치하메 올스타즈 FC", byeEn: "Chihame All Stars FC" },
    { byeKo: "마푸 스타즈 FC", byeEn: "Mafu Stars FC" }, // 마푸 vs 치주물루가 19주차로 연기되어 17주차는 휴식
    { byeKo: "치주물루 유나이티드 FC", byeEn: "Chizumulu United FC" } // 〃
  ]

,
  round19: [
    { fixtureId: "utd-2026.mafu-stars-fc.chihame-all-stars-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2026-11-21", kickoffTime: "15:00", homeScore: 2, awayScore: 1, scorersHome: "NORMAN NDLOVU (2골)", scorersAway: "ELIA MUNTHALI" },
    { fixtureId: "utd-2026.lube-masters-fc.chintheche-united-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2026-11-22", kickoffTime: "15:00" ,
      "scorersAway": "TEMWA NDHLOVU"
    ,
      "scorersHome": "AMOS KAUNDA, SAMUEL NKHOMA"
    ,
      "awayScore": 1
    ,
      "homeScore": 2
    },
    { fixtureId: "utd-2026.ekwendeni-fc.vision-s-academy", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2026-11-21", kickoffTime: "15:00", homeScore: 1, awayScore: 0, scorersHome: "JOLLY KANYINJI", scorersAway: "없음" },
    { fixtureId: "utd-2026.chilumba-barracks-fc.m-mbelwa-warriors-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2026-11-21", kickoffTime: "15:00", homeScore: 1, awayScore: 0, scorersHome: "BENJAMIN MAPUNDA", scorersAway: "없음", movedFromWeek: 22, changed: true }, // 21주차(round22) 경기가 18주차로 변경됨. 오늘 경기만 마잘리로 그라운드(칠룸바 venueHistory 19주차 참고)
    { fixtureId: "utd-2026.raiply-fc.chizumulu-united-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2026-11-22", kickoffTime: "15:00" ,
      "scorersAway": "없음"
    ,
      "scorersHome": "JASAN ZIMBA, LIMBANI KAMANGA"
    ,
      "awayScore": 0
    ,
      "homeScore": 2
    },
    { fixtureId: "utd-2026.euthini-veterans-fc.chibavi-real-stars-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2026-11-22", kickoffTime: "15:00" ,
      "scorersAway": "HENDERSON KANYIKA, CLIFFORD CHISALE (2골)"
    ,
      "scorersHome": "MUSSA PHIRI, ESAU NZIMA"
    ,
      "awayScore": 3
    ,
      "homeScore": 2
    },
    { fixtureId: "utd-2026.jenda-united-fc.chilumba-barracks-fc", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2026-11-22", kickoffTime: "14:30", postponed: true }, // 연기 (새 일정 미정) — 확정되면 해당 주차에 새 항목을 추가하고 이 항목에 movedToWeek를 달아주세요.
    { fixtureId: "utd-2026.chipolopolo-boys-fc.m-mbelwa-warriors-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "음벨와 워리어스 FC", awayEn: "M'mbelwa Warriors FC", kickoffDate: "2026-11-22", kickoffTime: "15:00" ,
      "scorersAway": "없음"
    ,
      "scorersHome": "CLEMENT KASEKA (2골)"
    ,
      "awayScore": 0
    ,
      "homeScore": 2
    },
    { byeKo: "루비리 FC", byeEn: "Luviri FC" }
  ],

  round20: [
    { fixtureId: "utd-2026.chizumulu-united-fc.mafu-stars-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2026-11-27", kickoffTime: "15:00", movedFromWeek: 18, homeScore: 3, awayScore: 0, forfeit: true, scorersHome: "없음", scorersAway: "없음" }, // 17주차(round18)에서 연기된 경기 (킥오프 시간은 기존 값 유지, 확정 시 수정)
    { fixtureId: "utd-2026.chilumba-barracks-fc.chipolopolo-boys-fc", homeKo: "칠룸바 배럭스 FC", homeEn: "Chilumba Barracks FC", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2026-11-28", kickoffTime: "15:00", homeScore: 3, awayScore: 0, scorersHome: "TONY MSUKWA (2골), WALIKO MHANGO", scorersAway: "없음" },
    { fixtureId: "utd-2026.vision-s-academy.euthini-veterans-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "에우티니 베테랑스 FC", awayEn: "Euthini Veterans FC", kickoffDate: "2026-11-28", kickoffTime: "15:00", homeScore: 3, awayScore: 0, forfeit: false, scorersHome: "CHIKONDI SAKA, JOMOLE PHIRI, SUZGO NYONDO", scorersAway: "없음" },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.luviri-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-11-29", kickoffTime: "15:00", homeScore: 6, awayScore: 1, scorersHome: "LUKE JERE (4골), KELTON MHONE (2골)", scorersAway: "MAKWINI PHIRI" },
    { fixtureId: "utd-2026.chibavi-real-stars-fc.jenda-united-fc", homeKo: "치바비 리얼 스타즈 FC", homeEn: "Chibavi Real Stars FC", awayKo: "젠다 유나이티드 FC", awayEn: "Jenda United FC", kickoffDate: "2026-11-29", kickoffTime: "15:00" ,
      "scorersAway": "없음"
    ,
      "scorersHome": "DANIEL SIBALE (2골)"
    ,
      "awayScore": 0
    ,
      "homeScore": 2
    },
    { fixtureId: "utd-2026.chintheche-united-fc.ekwendeni-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2026-11-29", kickoffTime: "15:00" ,
      "scorersAway": "없음"
    ,
      "scorersHome": "STEWARD LONGWE, SHELIF MAULANA (2골), ESSAU DABBIE"
    ,
      "awayScore": 0
    ,
      "homeScore": 4
    },
    { fixtureId: "utd-2026.chihame-all-stars-fc.raiply-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2026-11-29", kickoffTime: "15:00", homeScore: 1, awayScore: 5, scorersHome: "PILIRANI MATUPI", scorersAway: "DAVIE NGOMA (2골), GRACIOUS YASIN, JASON ZIMBA, ZAKARIA MPHAMBA" },
    { fixtureId: "utd-2026.chizumulu-united-fc.lube-masters-fc", homeKo: "치주물루 유나이티드 FC", homeEn: "Chizumulu United FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2026-12-01", kickoffTime: "15:00", homeScore: 3, awayScore: 0, forfeit: true, scorersHome: "없음", scorersAway: "없음" }
  ],


  round21: [
    { fixtureId: "utd-2026.raiply-fc.mafu-stars-fc", homeKo: "라이플리 FC", homeEn: "Raiply FC", awayKo: "마푸 스타즈 FC", awayEn: "Mafu Stars FC", kickoffDate: "2026-12-05", kickoffTime: "14:30", postponed: true, movedToWeek: 22, changed: true },
    { fixtureId: "utd-2026.lube-masters-fc.chihame-all-stars-fc", homeKo: "루베 마스터즈 FC", homeEn: "Lube Masters FC", awayKo: "치하메 올스타즈 FC", awayEn: "Chihame All Stars FC", kickoffDate: "2026-12-05", kickoffTime: "14:30", postponed: true, movedToWeek: 22, changed: true },
    { fixtureId: "utd-2026.jenda-united-fc.vision-s-academy", homeKo: "젠다 유나이티드 FC", homeEn: "Jenda United FC", awayKo: "비전 S 아카데미", awayEn: "Vision S Academy", kickoffDate: "2026-12-06", kickoffTime: "14:30", postponed: true, movedToWeek: 22, changed: true },
    { fixtureId: "utd-2026.luviri-fc.chilumba-barracks-fc", homeKo: "루비리 FC", homeEn: "Luviri FC", awayKo: "칠룸바 배럭스 FC", awayEn: "Chilumba Barracks FC", kickoffDate: "2026-12-20", kickoffTime: "14:30", postponed: true, movedToWeek: 22, changed: true },
    { fixtureId: "utd-2026.euthini-veterans-fc.chintheche-united-fc", homeKo: "에우티니 베테랑스 FC", homeEn: "Euthini Veterans FC", awayKo: "친테체 유나이티드 FC", awayEn: "Chintheche United FC", kickoffDate: "2026-12-19", kickoffTime: "14:30", homeScore: 3, awayScore: 0, forfeit: true, scorersHome: "없음", scorersAway: "없음" },
    { fixtureId: "utd-2026.ekwendeni-fc.chizumulu-united-fc", homeKo: "에크웬데니 FC", homeEn: "Ekwendeni FC", awayKo: "치주물루 유나이티드 FC", awayEn: "Chizumulu United FC", kickoffDate: "2026-12-20", kickoffTime: "15:30", homeScore: 2, awayScore: 1, opponentGoalMinutes: ["0", "13"], scorersHome: "WATIPA NYIRENDA (2골)", scorersAway: "DESIRE ENOSI" },
    { fixtureId: "utd-2026.chipolopolo-boys-fc.chibavi-real-stars-fc", homeKo: "치폴로폴로 보이즈 FC", homeEn: "Chipolopolo Boys FC", awayKo: "치바비 리얼 스타즈 FC", awayEn: "Chibavi Real Stars FC", kickoffDate: "2026-12-06", kickoffTime: "14:30", postponed: true },
    { fixtureId: "utd-2026.vision-s-academy.chipolopolo-boys-fc", homeKo: "비전 S 아카데미", homeEn: "Vision S Academy", awayKo: "치폴로폴로 보이즈 FC", awayEn: "Chipolopolo Boys FC", kickoffDate: "2026-12-28", kickoffTime: "14:30", homeScore: 2, awayScore: 1, scorersHome: "KUMBUKANI MSISKA, NATHAN MSISKA", scorersAway: "BENJAMIN NTHANGA" },
    { fixtureId: "utd-2026.chintheche-united-fc.luviri-fc", homeKo: "친테체 유나이티드 FC", homeEn: "Chintheche United FC", awayKo: "루비리 FC", awayEn: "Luviri FC", kickoffDate: "2026-12-28", kickoffTime: "14:30", movedFromWeek: 24, changed: true ,
      "scorersAway": "없음"
    ,
      "scorersHome": "SHELLIF MAULANA (2골)"
    ,
      "awayScore": 0
    ,
      "homeScore": 2
    },
    { fixtureId: "utd-2026.m-mbelwa-warriors-fc.raiply-fc", homeKo: "음벨와 워리어스 FC", homeEn: "M'mbelwa Warriors FC", awayKo: "라이플리 FC", awayEn: "Raiply FC", kickoffDate: "2026-12-28", kickoffTime: "14:30", movedFromWeek: 29, changed: true ,
      "scorersAway": "없음"
    ,
      "scorersHome": "JOLLEN KANYINJI, MUSSA YOLLAM (2골)"
    ,
      "awayScore": 0
    ,
      "homeScore": 3
    },
    { fixtureId: "utd-2026.mafu-stars-fc.lube-masters-fc", homeKo: "마푸 스타즈 FC", homeEn: "Mafu Stars FC", awayKo: "루베 마스터즈 FC", awayEn: "Lube Masters FC", kickoffDate: "2026-12-29", kickoffTime: "14:30" ,
      "scorersAway": "없음"
    ,
      "scorersHome": "BENJAMIN KALINGA, HERBAT CHIRAMBO (2골), NORMAN NDLOVU (2골)"
    ,
      "awayScore": 0
    ,
      "homeScore": 5
    },
    { fixtureId: "utd-2026.chihame-all-stars-fc.ekwendeni-fc", homeKo: "치하메 올스타즈 FC", homeEn: "Chihame All Stars FC", awayKo: "에크웬데니 FC", awayEn: "Ekwendeni FC", kickoffDate: "2026-12-30", kickoffTime: "14:30" ,
      "scorersAway": "ALBERT KAUNDA, WATIPA NYIRENDA"
    ,
      "scorersHome": "SAMANI NYIRENDA (2골)"
    ,
      "awayScore": 2
    ,
      "homeScore": 2
    }
  ],
};

// ============================================================
// 순위 동률 처리 공용 함수
// ------------------------------------------------------------
// 기준: 승점 > 골득실 > 다득점 > 승자승 (> 그래도 같으면 팀명 알파벳순)
//  - 승자승: 위 세 가지가 모두 같은 팀들끼리만 따로 '미니 리그'를 만들어
//    그 팀들 사이의 맞대결 결과(승점 > 골득실 > 다득점)로 순서를 정합니다.
//    동률 팀이 둘이면 둘의 맞대결 결과, 셋 이상이면 서로 간 경기만 모은 미니 순위표입니다.
//  - rows    : 정렬할 행 배열 (원본은 건드리지 않고 새 배열을 돌려줍니다)
//  - matches : 확정된 경기 [{ homeEn, awayEn, homeScore, awayScore }]
//  - acc     : 행에서 값을 꺼내는 함수 { id, pts, gf, ga }  (id 는 matches 의 팀명(nameEn)과 같아야 함)
// ============================================================
function rankByTiebreakers(rows, matches, acc) {
  const base = rows.map(r => ({
    r: r, id: acc.id(r), pts: acc.pts(r), gf: acc.gf(r), gd: acc.gf(r) - acc.ga(r)
  }));
  base.sort((a, b) => (b.pts - a.pts) || (b.gd - a.gd) || (b.gf - a.gf));

  const out = [];
  let i = 0;
  while (i < base.length) {
    let j = i + 1;
    while (j < base.length && base[j].pts === base[i].pts && base[j].gd === base[i].gd && base[j].gf === base[i].gf) j++;
    const group = base.slice(i, j);
    if (group.length > 1) {
      const mini = {};
      group.forEach(g => { mini[g.id] = { pts: 0, gf: 0, ga: 0 }; });
      (matches || []).forEach(m => {
        const h = mini[m.homeEn], a = mini[m.awayEn];
        if (!h || !a || m.homeEn === m.awayEn) return;
        h.gf += m.homeScore; h.ga += m.awayScore;
        a.gf += m.awayScore; a.ga += m.homeScore;
        if (m.homeScore > m.awayScore) h.pts += 3;
        else if (m.homeScore < m.awayScore) a.pts += 3;
        else { h.pts += 1; a.pts += 1; }
      });
      const compareMini = (a, b) => {
        const x = mini[a.id], y = mini[b.id];
        return (y.pts - x.pts) || ((y.gf - y.ga) - (x.gf - x.ga)) || (y.gf - x.gf);
      };
      group.sort((a, b) => compareMini(a,b) || (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)));
      // 이름은 표를 안정적으로 정렬할 때만 사용합니다. 순위 확정과 예측은 동률을 따로 처리합니다.
      if (acc.onUnresolvedTie) {
        for (let a = 0, b; a < group.length; a = b) {
          b = a + 1;
          while (b < group.length && compareMini(group[a], group[b]) === 0) b++;
          if (b > a + 1) acc.onUnresolvedTie(group.slice(a, b).map(g => g.id));
        }
      }
    }
    group.forEach(g => out.push(g.r));
    i = j;
  }
  return out;
}

// 승자승 계산에 쓰는 '스코어가 확정된 리그 경기' 목록 (roundsData + scheduledRounds 중 스코어가 채워진 경기).
// applyComputedLeagueStats()가 순위표 수치를 만들 때 쓰는 경기와 같은 범위입니다.
function getLeagueMatchesForTiebreak() {
  return collectPlayedMatches();
}

// ============================================================
// 주차별 순위 히스토리 계산
// ------------------------------------------------------------
// 확정표와 예정표에서 중복·연기·이전 대진을 제거한 결과를 주차별로 묶습니다.
// 연기경기주차도 실제 round 번호를 보존해 순위·승점·승격 추이의 축을 맞춥니다.
function leagueHistoryRounds(official = collectPlayedMatches()) {
  const rounds = new Map();
  for (const m of official) {
    const round = Number(m.roundKey.slice(5));
    if (!rounds.has(round)) rounds.set(round, []);
    rounds.get(round).push(m);
  }
  return [...rounds].sort(([a], [b]) => a - b);
}

function computeStandingsHistory() {
  const state = {};
  leagueData.forEach(t => {
    state[t.nameEn] = { pts: 0, gf: 0, ga: 0, pl: 0 };
  });

  const playedMatches = []; // 승자승 계산용: 지금까지 반영된 경기
  const history = []; // [{ week, ranks: { nameEn: rank }, points: { nameEn: pts }, played: { nameEn: 경기수 } }]

  function applyMatches(matches) {
    matches.forEach(m => {
      if (m.byeKo || m.byeEn) return;
      if (!m.homeEn || !m.awayEn) return;
      if (typeof m.homeScore !== 'number' || typeof m.awayScore !== 'number') return;
      const home = state[m.homeEn];
      const away = state[m.awayEn];
      if (!home || !away) return;

      home.pl += 1;
      away.pl += 1;
      playedMatches.push({ homeEn: m.homeEn, awayEn: m.awayEn, homeScore: m.homeScore, awayScore: m.awayScore });
      home.gf += m.homeScore;
      home.ga += m.awayScore;
      away.gf += m.awayScore;
      away.ga += m.homeScore;

      if (m.homeScore > m.awayScore) home.pts += 3;
      else if (m.homeScore < m.awayScore) away.pts += 3;
      else { home.pts += 1; away.pts += 1; }
    });
  }

  function pushSnapshot(week) {
    const standings = rankByTiebreakers(
      leagueData.map(t => ({
        nameEn: t.nameEn,
        pts: state[t.nameEn].pts,
        gf: state[t.nameEn].gf,
        ga: state[t.nameEn].ga
      })),
      playedMatches,
      { id: r => r.nameEn, pts: r => r.pts, gf: r => r.gf, ga: r => r.ga }
    );

    const ranks = {};
    standings.forEach((s, i) => { ranks[s.nameEn] = i + 1; });
    const points = {};
    standings.forEach(s => { points[s.nameEn] = s.pts; });

    const played = {};
    leagueData.forEach(t => { played[t.nameEn] = state[t.nameEn].pl; });

    history.push({ week, ranks, points, played });
  }

  for (const [round, matches] of leagueHistoryRounds()) {
    applyMatches(matches);
    pushSnapshot(round);
  }

  return history;
}

// leagueData: 팀 고유 정보(이름/로고/구장)만 담습니다.
// played/won/drawn/lost/goalsFor/goalsAgainst/cleanSheets/failedToScore/form/nextMatch는
// 더 이상 여기서 손으로 관리하지 않습니다 — 아래 applyComputedLeagueStats()가
// roundsData(확정 라운드) + scheduledRounds(예정/부분 확정 라운드)를 읽어서
// 자동으로 계산해 각 팀 객체에 채워 넣습니다.
// 즉, 경기 결과는 roundsData/scheduledRounds에만 입력하면 되고,
// 승점/득실/폼/다음 경기 정보는 이 파일을 저장하는 순간 자동으로 갱신됩니다.
const leagueData = [
  {
    nameKo: "치바비 리얼 스타즈 FC", nameEn: "Chibavi Real Stars FC", logoSrc: "치바비.webp",
    hometown: { nameKo: "음주주시", nameEn: "Mzuzu City" },
    venue: { nameKo: "치바비 그라운드", nameEn: "Chibavi Ground", lat: -11.44338, lng: 34.00202 },
    prevSeasonFinal: { season: "25/26", rank: 3, played: 30, gd: 27, pts: 57 }
  },
  {
    nameKo: "젠다 유나이티드 FC", nameEn: "Jenda United FC", logoSrc: "젠다.webp",
    hometown: { nameKo: "음짐바현", nameEn: "Mzimba District" },
    venue: { nameKo: "젠다 커뮤니티 그라운드", nameEn: "Jenda Community Ground", lat: -12.35306, lng: 33.55134 }
  },
  {
    nameKo: "치주물루 유나이티드 FC", nameEn: "Chizumulu United FC", logoSrc: "dd.svg",
    hometown: { nameKo: "리코마현", nameEn: "Likoma District" },
    venue: { nameKo: "치테코 커뮤니티 그라운드", nameEn: "Chiteko Community Ground", lat: -12.01358, lng: 34.61449 },
    prevSeasonFinal: { season: "25/26", rank: 6, played: 30, gd: 2, pts: 48 }
  },
  {
    nameKo: "친테체 유나이티드 FC", nameEn: "Chintheche United FC", logoSrc: "친테체.webp",
    hometown: { nameKo: "은카타베이현", nameEn: "Nkhata Bay District" },
    venue: { nameKo: "치와자 그라운드", nameEn: "Chiwaza Ground", lat: -11.83193, lng: 34.16494 }
  },
  {
    nameKo: "칠룸바 배럭스 FC", nameEn: "Chilumba Barracks FC", logoSrc: "칠룸바.webp",
    hometown: { nameKo: "카롱가현", nameEn: "Karonga District" },
    venue: { nameKo: "치숨부 그라운드", nameEn: "Chisumbu Ground", lat: -10.43812, lng: 34.24420 },
    // 8주차부터 새 홈구장(치숨부 그라운드)을 쓰고, 1~7주차 경기는
    // 옛 홈구장(마잘리로 그라운드)에서 열렸던 것으로 남겨둡니다.
    // getTeamVenue(nameEn, weekNum)가 weekNum이 이 범위 안에 들면 아래 venue를 대신 씁니다.
    venueHistory: [
      { fromWeek: 1, toWeek: 7, venue: { nameKo: "마잘리로 그라운드", nameEn: "Majaliro Ground", lat: -10.382983254136427, lng: 34.21591084158308 } },
      // 정규 18주차(round19) 칠룸바 vs 음벨와(11/21)만 마잘리로 그라운드에서 열립니다. 다음 홈경기(round20, 11/28)부터는 다시 치숨부입니다.
      { fromWeek: 19, toWeek: 19, venue: { nameKo: "마잘리로 그라운드", nameEn: "Majaliro Ground", lat: -10.382983254136427, lng: 34.21591084158308 } }
    ]
  },
  {
    nameKo: "마푸 스타즈 FC", nameEn: "Mafu Stars FC", logoSrc: "마푸스타즈.webp",
    hometown: { nameKo: "은카타베이현", nameEn: "Nkhata Bay District" },
    // 현재 홈구장은 Fukamalaza Ground입니다. 1~4주차 경기는 기존 홈구장(망캄비라 그라운드)에서
    // 열렸던 것으로 남겨두고(getTeamVenue가 venueHistory를 사용), 5주차부터 Fukamalaza를 씁니다.
    // '구단 위치' 화면에는 두 구장이 모두 표시됩니다(아래 extraVenues 참고).
    venue: { nameKo: "푸카말라자 그라운드", nameEn: "Fukamalaza Ground", lat: -11.77133, lng: 34.22644 },
    venueHistory: [
      { fromWeek: 1, toWeek: 4, venue: { nameKo: "망캄비라 그라운드", nameEn: "Mankhambira Ground", lat: -11.722050060500038, lng: 34.296560298979976 } }
    ],
    // 25/26 시즌 당시 팀명은 "심보웨 스타즈(Simbowe Stars)"였고, 이후 "마푸 스타즈"로 개명함
    prevSeasonFinal: { season: "25/26", rank: 4, played: 30, gd: 24, pts: 55 }
  },
  {
    nameKo: "음벨와 워리어스 FC", nameEn: "M'mbelwa Warriors FC", logoSrc: "음벨와.webp",
    hometown: { nameKo: "음짐바현", nameEn: "Mzimba District" },
    venue: { nameKo: "카비토우 초등학교 그라운드", nameEn: "Kavitowo Primary School Ground", lat: -11.90106, lng: 33.55323 },
    // 12주차부터 새 홈구장(카비토우 초교 그라운드)을 쓰고, 1~11주차 경기는
    // 옛 홈구장(치반자 그라운드)에서 열렸던 것으로 남겨둡니다.
    // getTeamVenue(nameEn, weekNum)가 weekNum이 이 범위 안에 들면 아래 venue를 대신 씁니다.
    venueHistory: [
      { fromWeek: 1, toWeek: 11, venue: { nameKo: "치반자 그라운드", nameEn: "Chibanja Ground", lat: -11.459634955492291, lng: 34.00871941636782 } }
    ],
    prevSeasonFinal: { season: "25/26", rank: 7, played: 30, gd: 5, pts: 45 }
  },
  {
    nameKo: "치폴로폴로 보이즈 FC", nameEn: "Chipolopolo Boys FC", logoSrc: "치폴로폴로.webp",
    hometown: { nameKo: "룸피현", nameEn: "Rumphi District" },
    venue: { nameKo: "루지 그라운드", nameEn: "Luzi Ground", lat: -10.99697, lng: 33.95859 },
    prevSeasonFinal: { season: "25/26", rank: 9, played: 30, gd: -11, pts: 38 }
  },
  {
    nameKo: "에크웬데니 FC", nameEn: "Ekwendeni FC", logoSrc: "에크웬데니.webp",
    hometown: { nameKo: "음짐바현", nameEn: "Mzimba District" },
    venue: { nameKo: "에크웬데니 커뮤니티 그라운드", nameEn: "Ekwendeni Community Ground", lat: -11.37485, lng: 33.88686 },
    prevSeasonFinal: { season: "25/26", rank: 14, played: 30, gd: -15, pts: 29 }
  },
  {
    nameKo: "루베 마스터즈 FC", nameEn: "Lube Masters FC", logoSrc: "루베.webp",
    hometown: { nameKo: "음주주시", nameEn: "Mzuzu City" },
    venue: { nameKo: "치바비 그라운드", nameEn: "Chibavi Ground", lat: -11.44338, lng: 34.00202 },
    prevSeasonFinal: { season: "25/26", rank: 2, played: 30, gd: 12, pts: 58 }
  },
  {
    nameKo: "치하메 올스타즈 FC", nameEn: "Chihame All Stars FC", logoSrc: "치하메.webp",
    hometown: { nameKo: "은카타베이현", nameEn: "Nkhata Bay District" },
    venue: { nameKo: "마강가 그라운드", nameEn: "Maganga Ground", lat: -11.60620, lng: 34.28362 },
    prevSeasonFinal: { season: "25/26", rank: 11, played: 30, gd: -14, pts: 37 }
  },
  {
    nameKo: "라이플리 FC", nameEn: "Raiply FC", logoSrc: "라이플리.webp",
    hometown: { nameKo: "음짐바현", nameEn: "Mzimba District" },
    venue: { nameKo: "라이플리 그라운드", nameEn: "Raiply Ground", lat: -11.92531, lng: 33.75763 },
    prevSeasonFinal: { season: "25/26", rank: 5, played: 30, gd: 20, pts: 51 }
  },
  {
    nameKo: "에우티니 베테랑스 FC", nameEn: "Euthini Veterans FC", logoSrc: "에우티니.webp",
    hometown: { nameKo: "음짐바현", nameEn: "Mzimba District" },
    venue: { nameKo: "에우티니 CDSS 그라운드", nameEn: "Euthini CDSS Ground", lat: -11.45843, lng: 33.41840 },
    prevSeasonFinal: { season: "25/26", rank: 12, played: 30, gd: -18, pts: 36 }
  },
  {
    nameKo: "비전 S 아카데미", nameEn: "Vision S Academy", logoSrc: "비전아카데미.webp",
    hometown: { nameKo: "음주주시", nameEn: "Mzuzu City" },
    venue: { nameKo: "보타닉 그라운드", nameEn: "Botanic Ground", lat: -11.42650, lng: 34.02307 }
  },
  {
    nameKo: "루비리 FC", nameEn: "Luviri FC", logoSrc: "루비리.webp",
    hometown: { nameKo: "룸피현", nameEn: "Rumphi District" },
    venue: { nameKo: "루비리 그라운드", nameEn: "Luviri Ground", lat: -10.95779, lng: 33.64981 }
  }
];

// ===== 팀 대표색 (다음 경기 카드의 팀 색상용) =====
// 로고 이미지 기준 대표색(main)과 보조색(sub)입니다. 키는 리그 또는 컵 대진의 영문 구단명과 같아야 합니다.
// 치주물루는 여기 없이 아래 MY_TEAM_KIT(홈=파랑, 원정=흰색)을 씁니다.
const TEAM_COLORS = {
  "Chibavi Real Stars FC":  { main: "#101739", sub: "#DAAC40" },
  "Jenda United FC":        { main: "#D8350B", sub: "#070503" },
  "Chintheche United FC":   { main: "#BBD21C", sub: "#1F1F1D" },
  "Chilumba Barracks FC":   { main: "#1D9B5A", sub: "#F8CA0D" },
  "Mafu Stars FC":          { main: "#FDF305", sub: "#050504" },
  "M'mbelwa Warriors FC":   { main: "#954D09", sub: "#FCFA9B" },
  "Chipolopolo Boys FC":    { main: "#D27D3D", sub: "#CBC8C6" },
  "Ekwendeni FC":           { main: "#1E1E20", sub: "#F2E0C0" },
  "Lube Masters FC":        { main: "#DC2948", sub: "#22D663" },
  "Chihame All Stars FC":   { main: "#DA7C6C", sub: "#0F2144" },
  "Raiply FC":              { main: "#D92325", sub: "#010101" },
  "Euthini Veterans FC":    { main: "#737D38", sub: "#C3D465" },
  "Vision S Academy":       { main: "#1C2755", sub: "#E5B52E" },
  "Luviri FC":              { main: "#05205C", sub: "#F00707" },
  "Karonga Pirates FC":     { main: "#174B32", sub: "#E2E8E4" }
};
// 치주물루 유니폼 색: 홈 = 파랑, 원정 = 흰색
const MY_TEAM_KIT = { home: "#03398F", away: "#FFFFFF" };
// 두 색이 이 값보다 가까우면 "비슷하다"고 보고 상대팀이 보조색으로 바꿉니다 (CIE Lab 거리, 클수록 둔감).
const KIT_SIMILAR_DISTANCE = 40;

function _kitHexToLab(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const r = lin((n >> 16) & 255), g = lin((n >> 8) & 255), b = lin(n & 255);
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
function kitColorDistance(a, b) {
  const A = _kitHexToLab(a), B = _kitHexToLab(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
}
// 다음 경기의 두 팀 색을 정합니다. homeAway: 'H'(치주물루 홈) | 'A'(원정).
// 상대 대표색이 우리 유니폼색과 비슷하면 상대가 보조색을 쓰되, 보조색이 오히려 더 가까우면 대표색을 유지합니다.
// 상대 색 정보가 없으면(컵 대회 상대 등) null을 돌려줘서 기본 모양을 그대로 씁니다.
function getMatchKitColors(oppEn, homeAway) {
  const oc = TEAM_COLORS[oppEn];
  if (!oc) return null;
  const mine = homeAway === 'H' ? MY_TEAM_KIT.home : MY_TEAM_KIT.away;
  let opp = oc.main;
  const dMain = kitColorDistance(opp, mine);
  if (dMain < KIT_SIMILAR_DISTANCE && kitColorDistance(oc.sub, mine) > dMain) opp = oc.sub;
  return { mine, opp };
}

// ===== 외부 API(Chizumulu API, api.chizumulu.net) teamId ↔ leagueData 매핑 =====
// 리그 전체 라이브 스코어 티커(app.js의 renderLeagueLiveTicker 관련 함수들)가
// api.chizumulu.net/v1/live 응답의 homeTeam.id / awayTeam.id 값을 우리 leagueData의
// 팀(로고/한글명)과 이어붙이는 데 씁니다. 키는 그 API의 llms.txt에 공개된 15개
// teamId 고정값이고, 값은 leagueData의 nameEn과 정확히 일치해야 매칭됩니다.
const CHIZUMULU_API_TEAM_ID_TO_NAME_EN = {
  chibavi_real_stars: "Chibavi Real Stars FC",
  jenda_united: "Jenda United FC",
  chizumulu_united: "Chizumulu United FC",
  chintheche_united: "Chintheche United FC",
  chilumba_barracks: "Chilumba Barracks FC",
  mafu_stars: "Mafu Stars FC",
  mmbelwa_warriors: "M'mbelwa Warriors FC",
  chipolopolo_boys: "Chipolopolo Boys FC",
  ekwendeni: "Ekwendeni FC",
  lube_masters: "Lube Masters FC",
  chihame_all_stars: "Chihame All Stars FC",
  raiply: "Raiply FC",
  euthini_veterans: "Euthini Veterans FC",
  vision_s_academy: "Vision S Academy",
  luviri: "Luviri FC"
};

// ===== 구단 위치(지도) 화면에만 추가로 표시하는 보조 구장 목록 =====
// leagueData의 팀은 팀당 하나의 항목만 있어야 순위표/폼가이드/순위변동 차트 등이
// 정상 동작하므로(팀 개수 기준으로 계산), 한 팀이 구장을 2곳 쓰는 경우에도
// leagueData에 팀을 중복으로 넣지 않습니다. 대신 '구단 위치' 지도/목록에만
// 추가로 표시할 구장을 여기에 적어두면, 해당 팀의 로고 핀이 하나 더 찍힙니다.
// refNameEn: leagueData에서 팀을 찾을 때 쓰는 nameEn (로고/팀명 표시에 사용).
const extraVenues = [
  {
    refNameEn: "Chilumba Barracks FC",
    venue: { nameKo: "마잘리로 그라운드", nameEn: "Majaliro Ground", lat: -10.382983254136427, lng: 34.21591084158308 }
  },
  {
    refNameEn: "Mafu Stars FC",
    venue: { nameKo: "망캄비라 그라운드", nameEn: "Mankhambira Ground", lat: -11.722050060500038, lng: 34.296560298979976 }
  }
];

// ===== 1부리그 26/27 구단 연고지 및 구장 참조 데이터 (화면 미사용) =====
// leagueData/extraVenues와 분리: 렌더링, 대진 및 거리 계산에 연결하지 않습니다.
// homeVenues.role은 등록/실제 사용/임시/과거 구장 구분용이며 경기별 지정 장소가 우선입니다.
const topFlightVenueData = {
  "season": "2026/27",
  "asOf": "2026-12-20",
  "purpose": "Reference metadata only; not consumed by UI, fixture venue selection or distance calculations.",
  "locationConvention": "City councils use district:null; registered locality retained where exact sublocality is not verified.",
  "administrativeSource": "https://www.unicef.org/esa/media/11171/file/UNICEF-Malawi-NLGFC-Financing-Service-Delivery-Urban-Councils-2022.pdf",
  "locations": {
    "mzuzu": {
      "region": {
        "en": "Northern Region",
        "ko": "북부주"
      },
      "district": null,
      "locality": {
        "en": "Mzuzu",
        "ko": "음주주시"
      },
      "localityType": "city"
    },
    "chitipa": {
      "region": {
        "en": "Northern Region",
        "ko": "북부주"
      },
      "district": {
        "en": "Chitipa",
        "ko": "치티파현"
      },
      "locality": {
        "en": "Chitipa",
        "ko": "치티파"
      },
      "localityType": "town_or_locality"
    },
    "karonga": {
      "region": {
        "en": "Northern Region",
        "ko": "북부주"
      },
      "district": {
        "en": "Karonga",
        "ko": "카롱가현"
      },
      "locality": {
        "en": "Karonga",
        "ko": "카롱가"
      },
      "localityType": "town_or_locality"
    },
    "rumphi": {
      "region": {
        "en": "Northern Region",
        "ko": "북부주"
      },
      "district": {
        "en": "Rumphi",
        "ko": "룸피현"
      },
      "locality": {
        "en": "Rumphi",
        "ko": "룸피"
      },
      "localityType": "town_or_locality"
    },
    "lilongwe": {
      "region": {
        "en": "Central Region",
        "ko": "중부주"
      },
      "district": null,
      "locality": {
        "en": "Lilongwe",
        "ko": "릴롱궤시"
      },
      "localityType": "city"
    },
    "dedza": {
      "region": {
        "en": "Central Region",
        "ko": "중부주"
      },
      "district": {
        "en": "Dedza",
        "ko": "데자현"
      },
      "locality": {
        "en": "Dedza",
        "ko": "데자"
      },
      "localityType": "town_or_locality"
    },
    "mchinji": {
      "region": {
        "en": "Central Region",
        "ko": "중부주"
      },
      "district": {
        "en": "Mchinji",
        "ko": "음친지현"
      },
      "locality": {
        "en": "Mchinji",
        "ko": "음친지"
      },
      "localityType": "town_or_locality",
      "localityPrecision": "official_registered_locality; exact sublocality unverified"
    },
    "dowa": {
      "region": {
        "en": "Central Region",
        "ko": "중부주"
      },
      "district": {
        "en": "Dowa",
        "ko": "도와현"
      },
      "locality": {
        "en": "Mponela",
        "ko": "음포넬라"
      },
      "localityType": "town_or_locality"
    },
    "nkhotakota": {
      "region": {
        "en": "Central Region",
        "ko": "중부주"
      },
      "district": {
        "en": "Nkhotakota",
        "ko": "은코타코타현"
      },
      "locality": {
        "en": "Dwangwa",
        "ko": "드왕와"
      },
      "localityType": "town_or_locality"
    },
    "salima": {
      "region": {
        "en": "Central Region",
        "ko": "중부주"
      },
      "district": {
        "en": "Salima",
        "ko": "살리마현"
      },
      "locality": {
        "en": "Salima",
        "ko": "살리마"
      },
      "localityType": "town_or_locality"
    },
    "blantyre": {
      "region": {
        "en": "Southern Region",
        "ko": "남부주"
      },
      "district": null,
      "locality": {
        "en": "Blantyre",
        "ko": "블랜타이어시"
      },
      "localityType": "city"
    },
    "zomba": {
      "region": {
        "en": "Southern Region",
        "ko": "남부주"
      },
      "district": null,
      "locality": {
        "en": "Zomba",
        "ko": "좀바시"
      },
      "localityType": "city"
    },
    "mwanza": {
      "region": {
        "en": "Southern Region",
        "ko": "남부주"
      },
      "district": {
        "en": "Mwanza",
        "ko": "음완자현"
      },
      "locality": {
        "en": "Mwanza",
        "ko": "음완자"
      },
      "localityType": "town_or_locality"
    }
  },
  "venues": {
    "mzuzu": {
      "nameEn": "Mzuzu Stadium",
      "nameKo": "음주주 스타디움",
      "locationId": "mzuzu",
      "sources": [
        "https://moyalebarrackssports.com/kapondera-appointed-moyale-barracks-sports-trustee/",
        "https://sulommw.com/match-officials-week-24-2/"
      ]
    },
    "rumphi": {
      "nameEn": "Rumphi Stadium",
      "nameKo": "룸피 스타디움",
      "locationId": "rumphi",
      "sources": [
        "https://sulommw.com/2026-fixtures/"
      ]
    },
    "chitipa": {
      "nameEn": "Chitipa Stadium",
      "nameKo": "치티파 스타디움",
      "locationId": "chitipa",
      "sources": [
        "https://fam.mw/fam-approves-chitipa-stadium-to-host-elite-league-matches/"
      ]
    },
    "karonga": {
      "nameEn": "Karonga Stadium",
      "nameKo": "카롱가 스타디움",
      "locationId": "karonga",
      "sources": [
        "https://sulommw.com/2026-fixtures/"
      ]
    },
    "silver": {
      "nameEn": "Silver Stadium",
      "nameKo": "실버 스타디움",
      "locationId": "lilongwe",
      "sources": [
        "https://nyasabigbullets.com/fixtures/silver-strikers-next-as-bullets-head-back-to-the-capital"
      ]
    },
    "nankhaka": {
      "nameEn": "Nankhaka Stadium",
      "nameKo": "난카카 스타디움",
      "locationId": "lilongwe",
      "sources": [
        "https://fam.mw/club/blue-eagles/"
      ]
    },
    "civo": {
      "nameEn": "Civo Stadium",
      "nameKo": "시보 스타디움",
      "locationId": "lilongwe",
      "sources": [
        "https://mightywanderersfc.com/team/civo-united/",
        "https://sulommw.com/match-officials-week-24-2/"
      ]
    },
    "bingu": {
      "nameEn": "Bingu National Stadium",
      "nameKo": "빙구 국립 스타디움",
      "locationId": "lilongwe",
      "sources": [
        "https://sulommw.com/club/masters-fc/",
        "https://nyasabigbullets.com/fixtures/silver-strikers-next-as-bullets-head-back-to-the-capital"
      ]
    },
    "dedza": {
      "nameEn": "Dedza Stadium",
      "nameKo": "데자 스타디움",
      "locationId": "dedza",
      "sources": [
        "https://sulommw.com/club/goshen-city-dedza-dynamos/"
      ]
    },
    "dimba": {
      "nameEn": "Aubrey Dimba Stadium",
      "nameKo": "오브리 딤바 스타디움",
      "locationId": "mchinji",
      "sources": [
        "https://fam.mw/stadium/aubrey-dimba-stadium/"
      ]
    },
    "champion": {
      "nameEn": "Champion Stadium",
      "nameKo": "챔피언 스타디움",
      "locationId": "dowa",
      "sources": [
        "https://fam.mw/stadium/champion-stadium/"
      ]
    },
    "chitowe": {
      "nameEn": "Chitowe Stadium",
      "nameKo": "치토웨 스타디움",
      "locationId": "nkhotakota",
      "sources": [
        "https://www.nyasatimes.com/mafco-back-at-chitowe/"
      ]
    },
    "kamuzu": {
      "nameEn": "Kamuzu Stadium",
      "nameKo": "카무주 스타디움",
      "locationId": "blantyre",
      "sources": [
        "https://sulommw.com/club/fcb-nyasa-big-bullets/",
        "https://sulommw.com/club/ekhaya-fc/"
      ]
    },
    "joyce": {
      "nameEn": "Joyce Chitsulo Stadium",
      "nameKo": "조이스 치술로 스타디움",
      "locationId": "mwanza",
      "sources": [
        "https://sulommw.com/stadium/joyce-chitsulo-stadium/"
      ]
    },
    "zomba": {
      "nameEn": "Zomba Stadium",
      "nameKo": "좀바 스타디움",
      "locationId": "zomba",
      "sources": [
        "https://sulommw.com/club/red-lions/",
        "https://mbc.mw/wanderers-move-to-zomba-stadium-excites-fans/"
      ]
    },
    "mpira": {
      "nameEn": "Mpira Stadium",
      "nameKo": "음피라 스타디움",
      "locationId": "blantyre",
      "sources": [
        "https://fam.mw/stadium/mpira-stadium/"
      ]
    }
  },
  "clubs": [
    {
      "nameEn": "Nyasa Big Bullets FC",
      "nameKo": "냐샤 빅 불리츠 FC",
      "aliases": [
        "FCB Nyasa Big Bullets"
      ],
      "baseLocationId": "blantyre",
      "homeVenues": [
        {
          "venueId": "kamuzu",
          "role": "designated"
        },
        {
          "venueId": "joyce",
          "role": "season_home"
        },
        {
          "venueId": "mpira",
          "role": "season_home"
        },
        {
          "venueId": "bingu",
          "role": "occasional_home"
        }
      ],
      "sources": [
        "https://sulommw.com/club/fcb-nyasa-big-bullets/",
        "https://times.mw/bullets-settle-for-joyce-chitsulo-stadium/",
        "https://mwnation.com/stadium-closure-affects-bullets-nomads-gate-revenue/",
        "https://sulommw.com/2026-fixtures/"
      ],
      "notesKo": "카무주 구장 사용 제한 이후 여러 홈구장 사용. 개별 경기 지정 장소 우선."
    },
    {
      "nameEn": "Mighty Wanderers FC",
      "nameKo": "마이티 원더러스 FC",
      "aliases": [
        "Mighty Wanderers",
        "Mighty Mukuru Wanderers"
      ],
      "baseLocationId": "blantyre",
      "homeVenues": [
        {
          "venueId": "kamuzu",
          "role": "designated"
        },
        {
          "venueId": "zomba",
          "role": "season_home"
        },
        {
          "venueId": "mpira",
          "role": "season_home"
        },
        {
          "venueId": "bingu",
          "role": "occasional_home"
        }
      ],
      "sources": [
        "https://mightywanderersfc.com/about-us/",
        "https://mbc.mw/wanderers-move-to-zomba-stadium-excites-fans/",
        "https://mwnation.com/stadium-closure-affects-bullets-nomads-gate-revenue/"
      ],
      "notesKo": "26/27시즌 좀바시와 사용 협약. 음피라 병행."
    },
    {
      "nameEn": "Silver Strikers FC",
      "nameKo": "실버 스트라이커스 FC",
      "aliases": [],
      "baseLocationId": "lilongwe",
      "homeVenues": [
        {
          "venueId": "silver",
          "role": "designated"
        },
        {
          "venueId": "bingu",
          "role": "temporary_home"
        }
      ],
      "sources": [
        "https://nyasabigbullets.com/fixtures/silver-strikers-next-as-bullets-head-back-to-the-capital",
        "https://sulommw.com/2026-fixtures/"
      ],
      "notesKo": "12/20 빅 불리츠전 일시적으로 빙구 국립 스타디움 사용."
    },
    {
      "nameEn": "Blue Eagles FC",
      "nameKo": "블루 이글즈 FC",
      "aliases": [],
      "baseLocationId": "lilongwe",
      "homeVenues": [
        {
          "venueId": "nankhaka",
          "role": "designated"
        }
      ],
      "sources": [
        "https://fam.mw/club/blue-eagles/",
        "https://sulommw.com/match-officials-for-matchweek-23/"
      ]
    },
    {
      "nameEn": "Moyale Barracks FC",
      "nameKo": "모얄레 배럭스 FC",
      "aliases": [],
      "baseLocationId": "mzuzu",
      "homeVenues": [
        {
          "venueId": "mzuzu",
          "role": "designated"
        },
        {
          "venueId": "rumphi",
          "role": "season_home"
        }
      ],
      "sources": [
        "https://moyalebarrackssports.com/kapondera-appointed-moyale-barracks-sports-trustee/",
        "https://sulommw.com/2026-fixtures/",
        "https://sulommw.com/match-officials-week-24-2/"
      ],
      "notesKo": "12월 경기 결과 페이지와 공식 공지 장소가 일부 불일치. 경기별 확인 필요."
    },
    {
      "nameEn": "Mitundu Baptist FC",
      "nameKo": "미툰두 뱁티스트 FC",
      "aliases": [
        "Luanar Mitundu",
        "Luanar Mitundu FC"
      ],
      "baseLocationId": "lilongwe",
      "homeVenues": [
        {
          "venueId": "dedza",
          "role": "season_home"
        },
        {
          "venueId": "dimba",
          "role": "season_home"
        }
      ],
      "sources": [
        "https://cdnc.heyzine.com/files/uploaded/c80868d0ef41203a395b83cba69717e4f49dde07.pdf#page=14",
        "https://times.mw/luanar-mitundu-unveil-partnership/",
        "https://sulommw.com/club/luanar-mitundu/",
        "https://sulommw.com/match-officials-for-matchweek-22/"
      ],
      "notesKo": "구단 기반 릴롱궤 Area 24. 10~11월 데자, 12/5 결과 페이지 오브리 딤바(사전 공지는 데자)로 해당 경기 실제 장소 미확정."
    },
    {
      "nameEn": "Chitipa United FC",
      "nameKo": "치티파 유나이티드 FC",
      "aliases": [],
      "baseLocationId": "chitipa",
      "homeVenues": [
        {
          "venueId": "chitipa",
          "role": "designated"
        },
        {
          "venueId": "karonga",
          "role": "former_home"
        }
      ],
      "sources": [
        "https://fam.mw/fam-approves-chitipa-stadium-to-host-elite-league-matches/",
        "https://sulommw.com/2026-fixtures/",
        "https://fam.mw/club/chitipa-united/"
      ]
    },
    {
      "nameEn": "Ekhaya FC",
      "nameKo": "에카야 FC",
      "aliases": [],
      "baseLocationId": "blantyre",
      "homeVenues": [
        {
          "venueId": "kamuzu",
          "role": "designated"
        },
        {
          "venueId": "mpira",
          "role": "season_home"
        }
      ],
      "sources": [
        "https://sulommw.com/club/ekhaya-fc/",
        "https://sulommw.com/match-officials-week-24-2/",
        "https://times.mw/sulom-dances-to-venue-shortage-tune/"
      ]
    },
    {
      "nameEn": "Masters FC",
      "nameKo": "마스터스 FC",
      "aliases": [],
      "baseLocationId": "lilongwe",
      "homeVenues": [
        {
          "venueId": "bingu",
          "role": "season_home"
        }
      ],
      "sources": [
        "https://sulommw.com/club/masters-fc/",
        "https://mwnation.com/masters-fc-appoint-kevin-moyo-as-ceo/"
      ],
      "notesKo": "바카 시티 참가권 인수 후 릴롱궤 기반."
    },
    {
      "nameEn": "Red Lions FC",
      "nameKo": "레드 라이언즈 FC",
      "aliases": [],
      "baseLocationId": "zomba",
      "homeVenues": [
        {
          "venueId": "zomba",
          "role": "designated"
        }
      ],
      "sources": [
        "https://sulommw.com/club/red-lions/",
        "https://sulommw.com/2026-fixtures/"
      ]
    },
    {
      "nameEn": "CIVO United FC",
      "nameKo": "시보 유나이티드 FC",
      "aliases": [
        "Civil Service United",
        "Civil Service United FC"
      ],
      "baseLocationId": "lilongwe",
      "homeVenues": [
        {
          "venueId": "civo",
          "role": "designated"
        }
      ],
      "sources": [
        "https://mightywanderersfc.com/team/civo-united/",
        "https://sulommw.com/match-officials-week-24-2/"
      ]
    },
    {
      "nameEn": "Dedza Dynamos FC",
      "nameKo": "데자 다이너모스 FC",
      "aliases": [
        "Goshen City Dedza Dynamos"
      ],
      "baseLocationId": "dedza",
      "homeVenues": [
        {
          "venueId": "dedza",
          "role": "designated"
        }
      ],
      "sources": [
        "https://sulommw.com/club/goshen-city-dedza-dynamos/",
        "https://sulommw.com/2026-fixtures/"
      ]
    },
    {
      "nameEn": "Karonga United FC",
      "nameKo": "카롱가 유나이티드 FC",
      "aliases": [],
      "baseLocationId": "karonga",
      "homeVenues": [
        {
          "venueId": "karonga",
          "role": "designated"
        }
      ],
      "sources": [
        "https://www.karongaunitedfc.online/about",
        "https://sulommw.com/2026-fixtures/"
      ]
    },
    {
      "nameEn": "Kamuzu Barracks FC",
      "nameKo": "카무주 배럭스 FC",
      "aliases": [],
      "baseLocationId": "lilongwe",
      "homeVenues": [
        {
          "venueId": "dimba",
          "role": "recent_home"
        },
        {
          "venueId": "champion",
          "role": "former_home"
        },
        {
          "venueId": "nankhaka",
          "role": "occasional_home"
        }
      ],
      "sources": [
        "https://mwnation.com/nomads-bullets-top-on-field-discipline/",
        "https://times.mw/sulom-dances-to-venue-shortage-tune/",
        "https://sulommw.com/match-officials-for-matchweek-23/",
        "https://sulommw.com/match-officials-week-24-2/",
        "https://sulommw.com/match/kamuzu-barracks-creck-sc-2026-12-12/"
      ],
      "notesKo": "6월 챔피언 구장 파손. 12/12·19 공식 공지 오브리 딤바, 일부 결과 페이지 챔피언으로 불일치. 경기별 확인 필요."
    },
    {
      "nameEn": "Creck SC",
      "nameKo": "크렉 SC",
      "aliases": [
        "Creck Sporting",
        "Creck Sporting Club"
      ],
      "baseLocationId": "lilongwe",
      "homeVenues": [
        {
          "venueId": "dimba",
          "role": "season_home"
        },
        {
          "venueId": "civo",
          "role": "season_home"
        }
      ],
      "sources": [
        "https://sulommw.com/club/creck-sc/",
        "https://fam.mw/stadium/aubrey-dimba-stadium/"
      ]
    },
    {
      "nameEn": "MAFCO FC",
      "nameKo": "마프코 FC",
      "aliases": [
        "MAFCO F.C"
      ],
      "baseLocationId": "salima",
      "homeVenues": [
        {
          "venueId": "chitowe",
          "role": "regular_home"
        },
        {
          "venueId": "champion",
          "role": "former_home"
        },
        {
          "venueId": "dedza",
          "role": "recent_home"
        }
      ],
      "sources": [
        "https://fam.mw/club/mafco/",
        "https://www.nyasatimes.com/mafco-back-at-chitowe/",
        "https://times.mw/sulom-dances-to-venue-shortage-tune/",
        "https://sulommw.com/match-officials-week-24-2/"
      ],
      "notesKo": "챔피언 구장 파손 후 변경. 12/19 공식 공지 데자. 경기별 확인 필요."
    }
  ]
};

// 주차 변경 안내는 건너뛰고, 연기 후 다시 편성된 경기까지 실제 킥오프 순으로 찾습니다.
// 같은 주차에 한 팀의 경기가 여러 개 있을 수 있고, 미정 경기는 날짜가 정해진 경기 뒤에 옵니다.
function findNextLeagueFixture(nameEn, nameKo) {
  if (typeof scheduledRounds === 'undefined') return null;
  const rounds = { ...scheduledRounds, ...(typeof roundsData !== 'undefined' ? roundsData : {}) };
  let found, roundKey, earliest;
  for (const key of Object.keys(rounds).sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)))) {
    for (const m of rounds[key] || []) {
      if (m.byeKo || m.byeEn || m.postponed || m.movedToWeek || m.cancelled || m.canceled ||
          m.forfeit || m.pendingResult || m.homeScore != null || m.awayScore != null) continue;
      if (!(nameEn && (m.homeEn === nameEn || m.awayEn === nameEn)) &&
          !(nameKo && (m.homeKo === nameKo || m.awayKo === nameKo))) continue;
      const at = (m.kickoffDate || '9999') + ' ' + (m.kickoffTime || '');
      if (!found || at < earliest) {
        found = m;
        roundKey = key;
        earliest = at;
      }
    }
  }
  return found ? { found, roundKey } : null;
}

// ============================================================
// 팀별 성적(승점표/폼/다음경기) 자동 계산 (applyComputedLeagueStats)
// ------------------------------------------------------------
// roundsData(확정된 라운드)는 전부 결과로 반영하고, scheduledRounds
// (아직 안 끝난 라운드)는 스코어가 채워진 경기만 결과로 반영합니다.
// 다음 경기는 연기·재편성을 반영한 실제 킥오프 순으로 정합니다.
// roundsData/scheduledRounds에 스코어만 입력하면 이 함수가
// played/won/drawn/lost/goalsFor/goalsAgainst/cleanSheets/failedToScore/
// form/nextMatch를 전부 자동으로 다시 계산해서 leagueData에 채워 넣습니다.
// ============================================================
function applyComputedLeagueStats() {
  const stats = {};
  leagueData.forEach(t => {
    stats[t.nameEn] = { played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, cleanSheets: 0, failedToScore: 0, form: [] };
  });

  function accumulate(m) {
    const home = stats[m.homeEn], away = stats[m.awayEn];
    if (home) {
      home.played++; home.goalsFor += m.homeScore; home.goalsAgainst += m.awayScore;
      if (m.awayScore === 0) home.cleanSheets++;
      if (m.homeScore === 0) home.failedToScore++;
      if (m.homeScore > m.awayScore) { home.won++; home.form.push('W'); }
      else if (m.homeScore < m.awayScore) { home.lost++; home.form.push('L'); }
      else { home.drawn++; home.form.push('D'); }
    }
    if (away) {
      away.played++; away.goalsFor += m.awayScore; away.goalsAgainst += m.homeScore;
      if (m.homeScore === 0) away.cleanSheets++;
      if (m.awayScore === 0) away.failedToScore++;
      if (m.awayScore > m.homeScore) { away.won++; away.form.push('W'); }
      else if (m.awayScore < m.homeScore) { away.lost++; away.form.push('L'); }
      else { away.drawn++; away.form.push('D'); }
    }
  }

  // 예측과 순위표는 같은 공식 결과로 시작합니다.
  collectPlayedMatches().sort(compareMatchKickoff).forEach(accumulate);

  leagueData.forEach(t => {
    const s = stats[t.nameEn];
    t.played = s.played; t.won = s.won; t.drawn = s.drawn; t.lost = s.lost;
    t.goalsFor = s.goalsFor; t.goalsAgainst = s.goalsAgainst;
    t.cleanSheets = s.cleanSheets; t.failedToScore = s.failedToScore;
    t.form = s.form;

    const next = findNextLeagueFixture(t.nameEn, t.nameKo);
    if (!next) {
      t.nextMatch = null;
      return;
    }
    const { found: m, roundKey } = next;
    const home = m.homeEn === t.nameEn;
    const oppEn = home ? m.awayEn : m.homeEn;
    t.nextMatch = {
      isBye: false, homeAway: home ? 'H' : 'A', roundKey,
      oppKo: home ? m.awayKo : m.homeKo, oppEn,
      oppLogo: leagueData.find(x => x.nameEn === oppEn)?.logoSrc,
      fixtureId: m.fixtureId, venueEn: m.venueEn, venueKo: m.venueKo,
      kickoffDate: m.kickoffDate, kickoffTime: m.kickoffTime
    };
  });
}

applyComputedLeagueStats();

// ============================================================
// 상대전적(H2H) 통산 기록 (h2hHistory) 계산
// ------------------------------------------------------------
// 이번 시즌 리그·컵 결과와 상대전적 메모를 합쳐 통산 승/무/패와 득실차를 계산합니다.
// - recentHistory 안의 상대팀 이름은 "치하메", "루베" 처럼 줄임말로 적혀
//   있을 수 있어서, leagueData의 정식 팀명과 접두어가 일치하면 그 팀의
//   정식 명칭/로고로 연결합니다. 지금 리그에 없는 과거 상대(예: 심보웨)는
//   이름을 그대로 사용합니다.
// - "(PSO 4:2)" 같은 승부차기 표기는 정규시간 스코어만 승/무/패 판정에
//   사용하고 무시합니다.
// 새 라운드가 roundsData/matchLineups에 추가되면 자동으로 반영되므로
// 이 파일을 따로 수정할 필요가 없습니다.
// 반환값: 상대팀별 배열(경기 수가 많은 순으로 정렬), 각 항목:
// { key, nameKo, nameEn, logoSrc, isCurrentLeagueTeam,
//   played, won, drawn, lost, goalsFor, goalsAgainst, goalDiff,
//   matches: [ { source, myGoals, oppGoals, result, ... } ] }
// ============================================================
function isOurTeamLabel(label) {
  if (!label) return false;
  const t = String(label).trim();
  return t.indexOf('치주물루') !== -1 || t.toLowerCase().indexOf('chizumulu') !== -1;
}

// recentHistory 안에서 지금은 다른 이름으로 불리는(또는 옛 명칭인) 상대팀을
// leagueData의 정식 팀명으로 동일시해주는 별칭 매핑입니다.
// 예: "심보웨"는 "마푸 스타즈 FC"의 옛 팀명이라 마푸 스타즈 FC 전적에 합산합니다.
// 새로운 별칭이 필요하면 이 목록에 한 줄만 추가하면 됩니다.
const h2hOpponentAliases = {
  "심보웨": "마푸 스타즈 FC"
};

// recentHistory에 적힌 상대팀 이름(줄임말 가능)을 leagueData의 정식 팀과 연결합니다.
function resolveH2HOpponent(rawKo, rawEn) {
  const raw = (rawKo || rawEn || '').trim();
  const aliased = h2hOpponentAliases[raw] || raw;
  const teams = (typeof leagueData !== 'undefined') ? leagueData : [];
  const found = teams.find(t => t.nameEn === rawEn || t.nameEn === raw)
    || (aliased && teams.find(t => t.nameKo && t.nameKo.startsWith(aliased)));
  if (found) {
    return {
      key: found.nameEn, nameKo: found.nameKo, nameEn: found.nameEn,
      logoSrc: found.logoSrc || null, isCurrentLeagueTeam: true
    };
  }
  // 현재 리그 소속이 아닌(과거 시즌에만 있었던) 상대팀은 이름 그대로 사용
  return { key: 'hist:' + aliased, nameKo: aliased, nameEn: rawEn || aliased, logoSrc: null, isCurrentLeagueTeam: false };
}

// Shared identity for the two-legged league: each ordered team pair is one fixture.
// Prefer scored data to a placeholder, and completed rounds to scheduled copies.
function collectUniqueH2HLeagueFixtures() {
  const fixtures = new Map(), byPair = new Map();
  const isPlayed = m => Number.isInteger(m.homeScore) && m.homeScore >= 0
    && Number.isInteger(m.awayScore) && m.awayScore >= 0 && !m.postponed;
  for (const [priority, pool] of [[0, scheduledRounds || {}], [1, roundsData || {}]]) {
    for (const [roundKey, matches] of Object.entries(pool)) {
      for (const m of matches || []) {
        if (!m || m.byeKo || m.byeEn || m.movedToWeek) continue;
        const home = m.homeEn || m.homeKo, away = m.awayEn || m.awayKo;
        if (!home || !away || home === away) continue;
        const pair = JSON.stringify([home, away]);
        const key = byPair.get(pair) || m.fixtureId || pair;
        byPair.set(pair, key);
        const prior = fixtures.get(key);
        const candidate = { ...m, roundKey, played: isPlayed(m), priority };
        if (!prior || (candidate.played && !prior.played)
          || (candidate.played === prior.played && priority > prior.priority)
          || (candidate.played === prior.played && priority === prior.priority
            && !!candidate.movedFromWeek && !prior.movedFromWeek)) fixtures.set(key, candidate);
      }
    }
  }
  return [...fixtures.values()].sort((a,b) => Number(a.roundKey.slice(5))-Number(b.roundKey.slice(5))
    || String(a.kickoffDate || '').localeCompare(String(b.kickoffDate || ''))
    || String(a.kickoffTime || '').localeCompare(String(b.kickoffTime || '')));
}

function isCurrentH2HLeagueMemo(comp) {
  return /^\s*(?:2026\s*[-/–]\s*(?:2027|27)|26\s*[-/–]\s*27)\s*(?:시즌|season)?\s*(?:(?:NRFA\s*)?(?:리그\s*(?:원|1)|league\s*(?:one|1))|\d+\s*주차|week\s*\d+|연기경기주차)/i.test(String(comp || ''));
}

function normalizeH2HCompetitionLabel(comp) {
  return String(comp || '').normalize('NFKC').toLowerCase()
    .replace(/시즌|\bseason\b/g, '').replace(/[\s·:()–—-]+/g, '');
}

function computeH2HHistory({ includeCupResults = true, includeFriendlies = false } = {}) {
  const table = {};
  const cupRecordKeys = new Set(), cupFixtureKeys = new Set(), historyKeys = new Set();
  const cupRecordKey = (oppKey, comp, gf, ga) =>
    JSON.stringify([oppKey, normalizeH2HCompetitionLabel(comp), gf, ga]);
  const isUs = (en, ko) => en === 'Chizumulu United FC' || ko === '치주물루 유나이티드 FC';

  function ensure(info) {
    if (!table[info.key]) {
      table[info.key] = {
        key: info.key, nameKo: info.nameKo, nameEn: info.nameEn,
        logoSrc: info.logoSrc, isCurrentLeagueTeam: info.isCurrentLeagueTeam,
        played: 0, won: 0, drawn: 0, lost: 0,
        goalsFor: 0, goalsAgainst: 0, matches: []
      };
    }
    return table[info.key];
  }

  function applyResult(rec, myGoals, oppGoals, extra) {
    rec.played++;
    rec.goalsFor += myGoals;
    rec.goalsAgainst += oppGoals;
    let result;
    if (myGoals > oppGoals) { rec.won++; result = 'W'; }
    else if (myGoals < oppGoals) { rec.lost++; result = 'L'; }
    else { rec.drawn++; result = 'D'; }
    rec.matches.push(Object.assign({ myGoals, oppGoals, result }, extra));
  }

  // 1) 이번 시즌 roundsData (확정된 라운드만)
  function scanMatchesForUs(matches, roundKey, weekNum, source) {
    (matches || []).forEach(m => {
      if (m.byeKo || m.byeEn || m.movedToWeek || m.postponed) return;
      const homeIsUs = isUs(m.homeEn, m.homeKo);
      const awayIsUs = isUs(m.awayEn, m.awayKo);
      if (!homeIsUs && !awayIsUs) return;
      if (typeof m.homeScore !== 'number' || typeof m.awayScore !== 'number') return;

      const oppKo = homeIsUs ? m.awayKo : m.homeKo;
      const oppEn = homeIsUs ? m.awayEn : m.homeEn;
      const myGoals = homeIsUs ? m.homeScore : m.awayScore;
      const oppGoals = homeIsUs ? m.awayScore : m.homeScore;

      const info = resolveH2HOpponent(oppKo, oppEn);
      if (!info.isCurrentLeagueTeam && oppEn) info.nameEn = oppEn;
      const rec = ensure(info);
      applyResult(rec, myGoals, oppGoals, {
        source, roundKey, weekNum, fixtureId: m.fixtureId, homeAway: homeIsUs ? 'H' : 'A', forfeit: !!m.forfeit, movedFromWeek: m.movedFromWeek || null
      });
    });
  }

  for (const m of collectUniqueH2HLeagueFixtures()) {
    if (m.played) scanMatchesForUs([m], m.roundKey, Number(m.roundKey.slice(5)), 'season');
  }

  // Index official cup results even when the current cup is excluded.
  {
    for (const cup of getCups()) {
      for (const round of (cup.rounds || []).slice().reverse()) {
        for (const m of round?.matches || []) {
          if (!m?.home || !m.away || m.postponed || m.home.includes(' / ') || m.away.includes(' / ')) continue;
          if (!Number.isInteger(m.homeScore) || !Number.isInteger(m.awayScore) || m.homeScore < 0 || m.awayScore < 0) continue;
          const homeIsUs = isUs(m.home, m.homeKo);
          const awayIsUs = isUs(m.away, m.awayKo);
          if (homeIsUs === awayIsUs) continue;

          const info = resolveH2HOpponent(homeIsUs ? m.awayKo : m.homeKo, homeIsUs ? m.away : m.home);
          const myGoals = homeIsUs ? m.homeScore : m.awayScore;
          const oppGoals = homeIsUs ? m.awayScore : m.homeScore;
          const oppKo = info.isCurrentLeagueTeam ? info.nameKo.split(' ')[0] : info.nameKo.replace(/\s+FC$/i, '');
          const oppEn = info.nameEn.replace(/\s+FC$/i, '');
          const comp = [cup.nameKo || cup.nameEn, round.labelKo || round.labelEn].filter(Boolean).join(' · ');
          const compEn = [cup.nameEn || cup.nameKo, round.labelEn || round.labelKo].filter(Boolean).join(' · ');
          const pso = /^\d+\s*:\s*\d+$/.test(m.pso || '') ? ` (PSO ${m.pso})` : '';
          const score = (mine, opponent) => {
            const [left, right] = homeIsUs ? [mine, opponent] : [opponent, mine];
            return `${left} ${m.homeScore} : ${m.awayScore} ${right}${pso}`;
          };
          const forfeit = m.forfeit ? '(몰수승)' : '';
          const resultText = myGoals === oppGoals ? '무승부' : `${myGoals > oppGoals ? '치주물루' : oppKo} 승${forfeit}`;
          cupRecordKeys.add(cupRecordKey(info.key, comp, myGoals, oppGoals));
          cupRecordKeys.add(cupRecordKey(info.key, compEn, myGoals, oppGoals));
          const fixtureKey = JSON.stringify([cup.id || cup.nameEn || cup.nameKo,
            m.id || [round.id || round.labelEn || round.labelKo, m.home, m.away, m.date || '']]);
          if (cupFixtureKeys.has(fixtureKey)) continue;
          cupFixtureKeys.add(fixtureKey);
          if (!includeCupResults) continue;
          applyResult(ensure(info), myGoals, oppGoals, {
            source: 'cup', fixtureId: fixtureKey, comp, compEn, scoreText: score('치주물루', oppKo),
            scoreEn: score('Chizumulu', oppEn), resultText
          });
        }
      }
    }
  }

  // recentHistory 배열 하나(h.score 형식: "A 2 : 1 B")를 파싱해서 H2H 테이블에 반영하는
  // 공용 헬퍼. matchLineups(치른 라운드)와 upcomingMatchHistory(예정 라운드)가 형식이
  // 같아서 이 함수 하나로 둘 다 처리합니다.
  function applyRecentHistoryList(recentHistory, roundKey, source) {
    (recentHistory || []).forEach(h => {
      const scoreText = (h.score || '').trim();
      const parsed = /^(.+?)\s+(\d+)\s*:\s*(\d+)\s+(.+)$/.exec(scoreText);
      if (!parsed) return;

      const leftRaw = parsed[1];
      const leftScore = parseInt(parsed[2], 10);
      const rightScore = parseInt(parsed[3], 10);
      const rightRaw = parsed[4].replace(/\s*\(.*\)\s*$/, '').trim();

      let myGoals, oppGoals, oppRaw;
      if (isOurTeamLabel(leftRaw)) {
        myGoals = leftScore; oppGoals = rightScore; oppRaw = rightRaw;
      } else if (isOurTeamLabel(rightRaw)) {
        myGoals = rightScore; oppGoals = leftScore; oppRaw = leftRaw;
      } else {
        return; // 치주물루가 언급되지 않은 기록은 건너뜁니다
      }

      const info = resolveH2HOpponent(oppRaw);
      // Current league results have a structured source of truth, not notes.
      if (isCurrentH2HLeagueMemo(h.comp)) return;
      if (cupRecordKeys.has(cupRecordKey(info.key, h.comp, myGoals, oppGoals))) return;
      const homeAway = isOurTeamLabel(leftRaw) ? 'H' : 'A';
      const historyKey = JSON.stringify([info.key, normalizeH2HCompetitionLabel(h.comp),
        homeAway, myGoals, oppGoals]);
      if (historyKeys.has(historyKey)) return;
      historyKeys.add(historyKey);
      const rec = ensure(info);
      applyResult(rec, myGoals, oppGoals, { source, roundKey, comp: h.comp, compEn: h.compEn,
        scoreText, scoreEn: h.scoreEn, homeAway, historyKey, resultText: h.result || '' });
    });
  }

  // 2) matchLineups[].recentHistory (치른 라운드의 상대전적 메모)
  Object.keys(matchLineups).forEach(roundKey => {
    const lineup = matchLineups[roundKey];
    if (!lineup) return;
    applyRecentHistoryList(lineup.recentHistory, roundKey, 'history');
  });

  // 3) upcomingMatchHistory[].recentHistory (아직 안 치른 라운드에 미리 적어둔 상대전적 메모)
  if (typeof upcomingMatchHistory !== 'undefined') {
    Object.keys(upcomingMatchHistory).forEach(roundKey => {
      const entry = upcomingMatchHistory[roundKey];
      if (!entry) return;
      applyRecentHistoryList(entry.recentHistory, roundKey, 'upcoming');
    });
  }

  if (includeFriendlies) for (const m of collectFriendlyH2HMatches()) {
    const home = isUs(m.home, m.homeKo);
    const info = resolveH2HOpponent(home ? m.awayKo : m.homeKo, home ? m.away : m.home);
    const gf = home ? m.homeScore : m.awayScore, ga = home ? m.awayScore : m.homeScore;
    applyResult(ensure(info), gf, ga, { source: 'friendly', fixtureId: m.id, date: m.date,
      comp: `${m.date} · 친선경기`, compEn: `${m.date} · Friendly`,
      scoreText: `${m.homeKo} ${m.homeScore} : ${m.awayScore} ${m.awayKo}`,
      scoreEn: `${m.home} ${m.homeScore} : ${m.awayScore} ${m.away}`,
      resultText: gf > ga ? '치주물루 승' : gf === ga ? '무승부' : `${info.nameKo} 승` });
  }
  const list = Object.keys(table).map(k => {
    const rec = table[k];
    rec.goalDiff = rec.goalsFor - rec.goalsAgainst;
    return rec;
  });

  list.sort((a, b) => {
    if (b.played !== a.played) return b.played - a.played;
    return (a.nameKo || '').localeCompare(b.nameKo || '', 'ko');
  });

  return list;
}

function buildCupAndHistoricalH2HList(record) {
  if (!record) return [];
  const seen = new Set();
  return record.matches.flatMap(match => {
    if (match.source === 'season') return [];
    if (match.source !== 'cup') {
      // 이번 시즌 리그 스코어는 경기 데이터에서 따로 가져옵니다.
      if (isCurrentH2HLeagueMemo(match.comp)) return [];
      const key = (match.comp || '') + '|' + (match.scoreText || '');
      if (seen.has(key)) return [];
      seen.add(key);
    }
    const result = match.resultText
      || (match.result === 'W' ? '치주물루 승' : (match.result === 'D' ? '무승부' : `${record.nameKo.split(' ')[0]} 승`));
    return [{ comp: match.comp, compEn: match.compEn, score: match.scoreText, scoreEn: match.scoreEn, result }];
  });
}

// ============================================================
// 폼 가이드 / 연승·무패 스트릭 (computeFormGuide) 계산
// ------------------------------------------------------------
// roundsData(확정된 라운드)를 주차 순서대로 훑어서 특정 팀의 W/D/L
// 결과열을 만들고, 그 결과열로부터
//  - 최근 5경기 폼(recentForm)
//  - 역대(시즌 전체) 최다 연승 기록(longestWinStreak)
//  - 역대 최다 무패(승+무) 기록(longestUnbeatenStreak)
//  - 지금 이 순간까지 이어지고 있는 연승/무패 행진(currentWinStreak/
//    currentUnbeatenStreak)
// 을 계산합니다. nameEn/nameKo만 넘기면 어떤 팀에도 재사용할 수 있습니다.
// ============================================================
function computeFormGuide(nameEn, nameKo) {
  // roundsData(완전히 끝난 라운드)뿐 아니라, 아직 라운드 전체가 끝나지 않아
  // scheduledRounds에 남아있어도 개별 경기에 스코어가 이미 채워져 있으면
  // 그 경기도 "치른 경기"로 함께 훑습니다. (roundHasAnyResult / buildRoundMatches와 동일한 패턴)
  const roundKeysSorted = Object.keys(roundsData).sort((a, b) => {
    return parseInt(a.replace('round', ''), 10) - parseInt(b.replace('round', ''), 10);
  });
  const scheduledKeysSorted = Object.keys(scheduledRounds || {})
    .filter(k => !roundsData[k])
    .sort((a, b) => parseInt(a.replace('round', ''), 10) - parseInt(b.replace('round', ''), 10));
  const allKeysSorted = [...roundKeysSorted, ...scheduledKeysSorted].sort((a, b) => {
    return parseInt(a.replace('round', ''), 10) - parseInt(b.replace('round', ''), 10);
  });

  const sequence = [];
  allKeysSorted.forEach((roundKey, idx) => {
    const weekNum = idx + 1;
    const matches = roundsData[roundKey] || (scheduledRounds && scheduledRounds[roundKey]) || [];
    matches.forEach(m => {
      if (m.byeKo || m.byeEn) return;
      if (typeof m.homeScore !== 'number' || typeof m.awayScore !== 'number') return;
      const isHome = m.homeEn === nameEn || m.homeKo === nameKo;
      const isAway = m.awayEn === nameEn || m.awayKo === nameKo;
      if (!isHome && !isAway) return;

      const myGoals = isHome ? m.homeScore : m.awayScore;
      const oppGoals = isHome ? m.awayScore : m.homeScore;
      let result;
      if (myGoals > oppGoals) result = 'W';
      else if (myGoals < oppGoals) result = 'L';
      else result = 'D';

      sequence.push({
        weekNum, roundKey, result,
        kickoffDate: m.kickoffDate, kickoffTime: m.kickoffTime,
        homeAway: isHome ? 'H' : 'A',
        oppKo: isHome ? m.awayKo : m.homeKo,
        oppEn: isHome ? m.awayEn : m.homeEn,
        myGoals, oppGoals,
        forfeit: !!m.forfeit
      });
    });
  });

  sequence.sort(compareMatchKickoff);

  // predicate를 만족하는 가장 긴 연속 구간(및 그 시작/끝 주차)을 찾습니다.
  // 동률(같은 길이)이 여러 번 나오면 가장 처음(오래된) 기록을 유지합니다.
  function longestStreak(predicate) {
    let best = { count: 0, startWeek: null, endWeek: null };
    let currentCount = 0;
    let currentStart = null;
    sequence.forEach(m => {
      if (predicate(m.result)) {
        if (currentCount === 0) currentStart = m.weekNum;
        currentCount++;
        if (currentCount > best.count) {
          best = { count: currentCount, startWeek: currentStart, endWeek: m.weekNum };
        }
      } else {
        currentCount = 0;
        currentStart = null;
      }
    });
    return best;
  }

  // 가장 최근 경기부터 거슬러 올라가며 predicate가 끊기지 않고 이어지는 길이
  function currentStreak(predicate) {
    let count = 0;
    for (let i = sequence.length - 1; i >= 0; i--) {
      if (predicate(sequence[i].result)) count++;
      else break;
    }
    return count;
  }

  const isWin = r => r === 'W';
  const isUnbeaten = r => r === 'W' || r === 'D';

  return {
    sequence,
    recentForm: sequence.slice(-5),
    longestWinStreak: longestStreak(isWin),
    longestUnbeatenStreak: longestStreak(isUnbeaten),
    currentWinStreak: currentStreak(isWin),
    currentUnbeatenStreak: currentStreak(isUnbeaten)
  };
}

// ============================================================
// 골키퍼 개인 무실점(클린시트) 기록 (computeGoalkeeperRecords) 계산
// ------------------------------------------------------------
// matchLineups(라운드별 선발 명단 + 스코어)를 훑어서, 그 라운드 선발로
// 출전한 골키퍼별로 출전 수 / 무실점(클린시트) 횟수 / 실점 / 승수를
// 집계합니다. matchLineups는 우리 팀(치주물루) 경기만 있으므로
// 이 기록도 우리 팀 골키퍼 한정입니다.
// 참고: 경기 중 골키퍼가 교체된 경우(부상 등)에도 그 경기의 실점/클린시트는
// 편의상 "선발 골키퍼" 기준으로 집계합니다.
// ============================================================
function computeGoalkeeperRecords() {
  const byRoundNum = (a, b) => parseInt(a.replace('round', ''), 10) - parseInt(b.replace('round', ''), 10);
  const roundKeysSorted = Object.keys(matchLineups || {}).sort(byRoundNum);

  const records = {}; // number -> record

  roundKeysSorted.forEach(roundKey => {
    const lineup = matchLineups[roundKey];
    if (!lineup) return;
    const gk = (lineup.starters || []).find(p => p.pos === 'GK');
    if (!gk) return;

    const parsed = /^(\d+)\s*:\s*(\d+)/.exec((lineup.result || '').trim());
    if (!parsed) return;
    const myScore = parseInt(parsed[1], 10);
    const oppScore = parseInt(parsed[2], 10);

    if (!records[gk.number]) {
      records[gk.number] = {
        number: gk.number,
        nameKo: gk.nameKo,
        appearances: 0,
        cleanSheets: 0,
        goalsConceded: 0,
        wins: 0,
        roundKeys: []
      };
    }
    const rec = records[gk.number];
    rec.appearances++;
    rec.goalsConceded += oppScore;
    if (oppScore === 0) rec.cleanSheets++;
    if (myScore > oppScore) rec.wins++;
    rec.roundKeys.push(roundKey);
  });

  return Object.values(records).sort((a, b) => {
    if (b.cleanSheets !== a.cleanSheets) return b.cleanSheets - a.cleanSheets;
    if (b.appearances !== a.appearances) return b.appearances - a.appearances;
    return a.goalsConceded - b.goalsConceded;
  });
}

// ============================================================
// 다음 경기 프리뷰 (computeNextMatchPreview) 계산
// ------------------------------------------------------------
function computeNextMatchPreview(nameEn, nameKo) {
  const next = findNextLeagueFixture(nameEn, nameKo);
  if (!next) return null;
  const { found, roundKey } = next;
  const isHome = found.homeEn === nameEn || found.homeKo === nameKo;
  const oppKo = isHome ? found.awayKo : found.homeKo;
  const oppEn = isHome ? found.awayEn : found.homeEn;
  const oppTeam = (typeof leagueData !== 'undefined') ? leagueData.find(t => t.nameEn === oppEn) : null;

  const h2hAll = (typeof computeH2HHistory === 'function') ? computeH2HHistory() : [];
  const h2h = h2hAll.find(r => r.nameEn === oppEn || r.nameKo === oppKo) || null;

  return {
    isBye: false,
    roundKey,
    homeAway: isHome ? 'H' : 'A',
    oppKo, oppEn,
    oppLogo: oppTeam ? oppTeam.logoSrc : null,
    fixtureId: found.fixtureId,
    venueEn: found.venueEn, venueKo: found.venueKo,
    kickoffDate: found.kickoffDate,
    kickoffTime: found.kickoffTime,
    h2h
  };
}

// ============================================================
// 일정 난이도 지수 (Fixture Difficulty Rating, FDR) 계산
// ------------------------------------------------------------
// FPL(판타지 프리미어리그)의 FDR과 비슷한 개념으로, 앞으로 치를 N경기
// (기본 5경기)의 "체감 난이도"를 1~5단계로 계산합니다. 승부 예측이 아니라
// 참고용 체감 지표라, 아래 요소들을 단순 가중합으로 섞어서 계산합니다.
//
//   난이도 = 상대 순위 점수 × 순위 가중치 + 상대 최근 폼 점수 × 폼 가중치
//            + 홈/원정 보정
//
// - 순위 점수(1~5): 상대가 1위면 5점(가장 어려움), 꼴찌면 1점(가장 쉬움)으로
//   선형 매핑합니다. 15팀 리그라 표본이 작아 순위 차이가 점수 차이를
//   과장할 수 있으므로, 1~5 범위로 완만하게 압축해 극단적으로 벌어지지
//   않게 합니다.
// - 폼 점수(1~5): 상대의 최근 5경기 승점(승3·무1·패0) 합계를 0~5 스케일로
//   정규화합니다. 시즌 초반이라 5경기 표본이 다 안 쌓였으면(sampleConfidence),
//   그만큼 폼 가중치를 줄이고 순위 가중치 쪽으로 옮겨서 신뢰도가 낮은
//   폼 점수가 과도하게 반영되지 않도록 폴백합니다.
// - 홈/원정 보정: 원정 경기면 조금 더 어렵게, 홈 경기면 조금 더 쉽게
//   가감합니다.
//
// 최종 합산 점수는 1~5로 반올림해 level로 반환하고, tier는
// easy(1~2, 초록) / mid(3, 노랑) / hard(4~5, 빨강)로 매핑합니다.
// 팬사이트 톤에 맞춰 "예측"이 아니라 "체감 난이도"로만 씁니다.
// ============================================================
// 순위 스냅샷(computeStandingsHistory 최신 결과)을 한 번만 계산해서 넘겨쓰는
// 내부 헬퍼. rankOf(oppEn)를 돌려줍니다. (시즌 극초반이라 아직 완료된 라운드가
// 없으면 leagueData에 나열된 순서를 잠정 순위로 폴백합니다.)
function _fdrRankLookup() {
  const totalTeams = leagueData.length;
  const history = (typeof computeStandingsHistory === 'function') ? computeStandingsHistory() : [];
  const latestRanks = history.length ? history[history.length - 1].ranks : null;
  return function rankOf(oppEn) {
    if (latestRanks && latestRanks[oppEn]) return latestRanks[oppEn];
    const idx = leagueData.findIndex(t => t.nameEn === oppEn);
    return idx !== -1 ? idx + 1 : Math.ceil(totalTeams / 2);
  };
}

// 경기 하나(상대 oppEn/oppKo, 홈/원정 isHome)에 대한 체감 난이도를 계산합니다.
// computeFixtureDifficulty(다음 N경기 목록)와 개별 경기(라운드 카드, 다음 경기 카드
// 등에서 "이 경기 하나"만 표시할 때) 양쪽에서 재사용하는 공용 로직입니다.
function computeSingleFixtureDifficulty(oppEn, oppKo, isHome, rankOfFn) {
  const totalTeams = leagueData.length;
  const rankOf = rankOfFn || _fdrRankLookup();
  const oppTeam = leagueData.find(t => t.nameEn === oppEn);

  const oppRank = rankOf(oppEn);
  const rankScore = totalTeams > 1
    ? 5 - ((oppRank - 1) / (totalTeams - 1)) * 4
    : 3;

  const oppForm = (typeof computeFormGuide === 'function') ? computeFormGuide(oppEn, oppKo) : null;
  const recentForm = oppForm ? oppForm.recentForm : [];
  const sampleSize = recentForm.length;
  const samplePts = recentForm.reduce((sum, m) => sum + (m.result === 'W' ? 3 : (m.result === 'D' ? 1 : 0)), 0);
  const formScore = sampleSize ? (samplePts / (sampleSize * 3)) * 5 : rankScore;

  // 폼 표본이 5경기보다 적을수록(시즌 초반) 신뢰도를 낮춰 폼 가중치를 줄이고
  // 그만큼을 순위 가중치로 이전합니다(폴백).
  const formConfidence = Math.min(1, sampleSize / 5);
  const rankWeight = 0.5 + 0.35 * (1 - formConfidence);
  const formWeight = 0.35 * formConfidence;

  // 홈/원정 보정: 원정이면 조금 더 어렵게(+), 홈이면 조금 더 쉽게(-)
  const haBonus = isHome ? -0.5 : 0.6;

  let composite = (rankScore * rankWeight) + (formScore * formWeight) + haBonus;
  composite = Math.max(1, Math.min(5, composite));
  const level = Math.max(1, Math.min(5, Math.round(composite)));
  const tier = level <= 2 ? 'easy' : (level === 3 ? 'mid' : 'hard');

  return {
    isHome,
    oppEn, oppKo,
    oppLogo: oppTeam ? oppTeam.logoSrc : null,
    oppRank,
    level,
    tier,
    score: Math.round(composite * 10) / 10
  };
}

function computeFixtureDifficulty(nameEn, nameKo, count) {
  const n = count || 5;
  if (typeof scheduledRounds === 'undefined') return [];
  const rankOf = _fdrRankLookup();

  const scheduledKeysSorted = Object.keys(scheduledRounds).sort((a, b) => {
    return parseInt(a.replace('round', ''), 10) - parseInt(b.replace('round', ''), 10);
  });

  const fixtures = [];
  scheduledKeysSorted.forEach(roundKey => {
    if (fixtures.length >= n) return;
    const matches = scheduledRounds[roundKey] || [];
    // 재편성(movedFromWeek)·연기경기주차로 한 라운드에 같은 팀 경기가 둘 이상일 수 있으므로
    // 첫 경기만 쓰지 않고 아직 안 치른 경기를 전부 킥오프 순으로 넣습니다.
    const mine = matches.filter(m => !(m.byeKo || m.byeEn) &&
      (m.homeEn === nameEn || m.homeKo === nameKo || m.awayEn === nameEn || m.awayKo === nameKo))
      .filter(m => !(typeof m.homeScore === 'number' && typeof m.awayScore === 'number') && !m.postponed)
      .sort((a, b) => ((a.kickoffDate || '9999') + ' ' + (a.kickoffTime || '')).localeCompare((b.kickoffDate || '9999') + ' ' + (b.kickoffTime || '')));

    mine.forEach(found => {
      if (fixtures.length >= n) return;
      const isHome = found.homeEn === nameEn || found.homeKo === nameKo;
      const oppEn = isHome ? found.awayEn : found.homeEn;
      const oppKo = isHome ? found.awayKo : found.homeKo;

      const single = computeSingleFixtureDifficulty(oppEn, oppKo, isHome, rankOf);
      fixtures.push(Object.assign({ roundKey, week: parseInt(roundKey.replace('round', ''), 10) }, single));
    });
  });

  return fixtures;
}

// ============================================================
// 리그 시즌 팩트 요약 (Season Fact Summary) 계산
// ------------------------------------------------------------
// roundsData(완료된 라운드) + scheduledRounds(진행 중이라도 스코어가 이미
// 채워진 경기)를 훑어서 리그 전체(모든 팀 합산) 기준으로
//  - 총 경기 수 / 총 득점 수 / 경기당 평균 골 수
//  - 홈 승리 / 원정 승리 / 무승부 비율
//  - 최다 득점 경기(양 팀 합산 골이 가장 많은 경기)
//  - 최다 점수차 경기(득점 차가 가장 큰 경기)
// 를 한 번에 계산합니다. "팀기록" 화면 최상단 요약 위젯에서 사용합니다.
// ============================================================
function computeSeasonFactSummary() {
  const merged = {};
  Object.keys(roundsData || {}).forEach(k => { merged[k] = roundsData[k]; });
  Object.keys(scheduledRounds || {}).forEach(k => { if (!merged[k]) merged[k] = scheduledRounds[k]; });

  let totalMatches = 0;
  let totalGoals = 0;
  let totalHomeGoals = 0, totalAwayGoals = 0;
  let homeWins = 0, awayWins = 0, draws = 0;
  let goallessDraws = 0;    // 0-0 무승부 경기 수
  let cleanSheetCount = 0;  // 리그 전체 무실점 "팀 경기" 합계 (한 경기당 최대 2까지 가능)
  let highestScoring = null;  // 합산 득점이 가장 많은 경기
  let biggestMargin = null;   // 득점 차가 가장 큰 경기
  let bestTeamPerformance = null; // 한 경기에서 한 팀이 가장 많이 넣은 골

  Object.keys(merged).forEach(roundKey => {
    (merged[roundKey] || []).forEach(m => {
      if (m.byeKo || m.byeEn) return;
      if (!m.homeEn || !m.awayEn) return;
      if (m.postponed) return;
      if (typeof m.homeScore !== 'number' || typeof m.awayScore !== 'number') return;

      totalMatches += 1;
      const combined = m.homeScore + m.awayScore;
      totalGoals += combined;
      totalHomeGoals += m.homeScore;
      totalAwayGoals += m.awayScore;

      if (m.homeScore > m.awayScore) homeWins += 1;
      else if (m.awayScore > m.homeScore) awayWins += 1;
      else draws += 1;

      if (combined === 0) goallessDraws += 1;
      if (m.awayScore === 0) cleanSheetCount += 1; // 홈팀 무실점
      if (m.homeScore === 0) cleanSheetCount += 1; // 원정팀 무실점

      const week = parseInt(roundKey.replace('round', ''), 10);
      const entry = {
        roundKey, week,
        homeEn: m.homeEn, homeKo: m.homeKo,
        awayEn: m.awayEn, awayKo: m.awayKo,
        homeScore: m.homeScore, awayScore: m.awayScore,
        totalGoals: combined,
        margin: Math.abs(m.homeScore - m.awayScore)
      };

      // 동률이면 더 이른 주차(먼저 나온 기록)를 유지합니다.
      if (!highestScoring || entry.totalGoals > highestScoring.totalGoals) {
        highestScoring = entry;
      }
      if (!biggestMargin || entry.margin > biggestMargin.margin ||
          (entry.margin === biggestMargin.margin && entry.totalGoals > biggestMargin.totalGoals)) {
        biggestMargin = entry;
      }

      [
        { side: 'home', teamEn: m.homeEn, teamKo: m.homeKo, oppEn: m.awayEn, oppKo: m.awayKo, goals: m.homeScore },
        { side: 'away', teamEn: m.awayEn, teamKo: m.awayKo, oppEn: m.homeEn, oppKo: m.homeKo, goals: m.awayScore }
      ].forEach(perf => {
        if (!bestTeamPerformance || perf.goals > bestTeamPerformance.goals) {
          bestTeamPerformance = Object.assign({ roundKey, week }, perf);
        }
      });
    });
  });

  return {
    totalMatches,
    totalGoals,
    avgGoalsPerGame: totalMatches > 0 ? totalGoals / totalMatches : 0,
    avgHomeGoals: totalMatches > 0 ? totalHomeGoals / totalMatches : 0,
    avgAwayGoals: totalMatches > 0 ? totalAwayGoals / totalMatches : 0,
    homeWins, awayWins, draws,
    homeWinPct: totalMatches > 0 ? (homeWins / totalMatches) * 100 : 0,
    awayWinPct: totalMatches > 0 ? (awayWins / totalMatches) * 100 : 0,
    drawPct: totalMatches > 0 ? (draws / totalMatches) * 100 : 0,
    goallessDraws,
    cleanSheetCount,
    highestScoring,
    biggestMargin,
    bestTeamPerformance
  };
}

// ============================================================
// 득점 순위 (topScorersData) 자동 계산
// ------------------------------------------------------------
// 더 이상 득점 순위를 직접 세어 하드코딩하지 않습니다.
// 매주 matchDetails 에 그 라운드의 경기 결과와 득점자만 추가하면
// 아래 로직이 전체 라운드를 다시 훑어서 득점 순위를 자동으로 계산합니다.
//
// - "N골" 표기가 있으면 해당 숫자만큼, 없으면 1골로 계산합니다.
// - "(PK)" 표기는 득점으로 인정하되 추가 골로 계산하지 않습니다.
// - "(자책골)" 표기는 득점자 개인 기록에서 제외합니다 (팀 실점에는 이미 반영됨).
// - matchDetails 안의 이름 표기가 라운드마다 살짝 다른 경우
//   (오타 등)를 위해 nameAliases 로 동일 선수로 묶어줍니다.
// - 선수의 한글 이름은 playerDirectory 에서 가져옵니다. 새로운 득점자가
//   matchDetails 에 등장했는데 playerDirectory 에 없으면, 일단 영문 이름을
//   그대로 사용하고, 아래 목록에 "영문이름": { nameKo: "...", nameEn: "..." }
//   한 줄만 추가해주면 됩니다.
// ============================================================

// 라운드별 원문 표기가 서로 다른 동일 선수를 하나로 묶어주는 별칭 매핑
// (예: 1주차 오타 "HENDERSON KANJIKA" -> 이후 라운드 표기 "HENDERSON KANYIKA")
const nameAliases = {
  "HENDERSON KANJIKA": "HENDERSON KANYIKA",
  "JOMOLLY PHIRI": "JOMOLE PHIRI",
  "LUMABANI KAMANGA": "LIMBANI KAMANGA",
  "SOLOMON INKOSI": "SOLOMON NKOSI",
  "ZACHARIAH MPHAMBA": "ZAKARIA MPHAMBA",
  "ZAKALIA MPHAMBA": "ZAKARIA MPHAMBA",
  "CLEMENT MUNTHALI": "CLEMENT KASEKA",
  "CLEMENT MTHALI": "CLEMENT KASEKA",
  "CHISOMO MYGHA": "CHISOMO MYEGHA", // 젠다 명단 기준 철자(Myegha)로 통일
  // 2026-09-22: 득점 순위표에서 같은 팀 내 철자 1~2자 차이로 갈려 있던 선수들을 통일
  "KINGLEY MVULA": "KINGSLEY MVULA",
  "JOMO PHIRI": "JOMOLE PHIRI",
  "HEBERT CHIRAMBO": "HERBERT CHIRAMBO",
  "HERBAT CHIRAMBO": "HERBERT CHIRAMBO", // 마푸 12월 29일 루베전 표기
  "SAMAN NYIRENDA": "SAMANI NYIRENDA",
  "FORTUNE CHILAMBO": "FORTUNE CHIRAMBO",
  // 2026-10-11: 같은 마푸 선수의 철자 차이 통일
  "NORMAN NDHLOVU": "NORMAN NDLOVU",
  // 2026-12-21: 운영자가 두 선수의 표기 차이를 확인함. 원본 경기 기록은 유지.
  "DANIEL SIWALE": "DANIEL SIBALE",
  "ESSAU DABBIE": "ESAU DOBBIE",
  // 에우티니 베테랑스의 9월 루베전과 11월 치바비전은 같은 선수로 집계하고 경기 원문은 유지합니다.
  "MUSA PHIRI": "MUSSA PHIRI",
  // 루베 마스터즈의 경기 원문은 유지하고 협회 표기와 이전 한글명도 검색할 수 있게 연결합니다.
  "TYGO GOMEKA": "TAIMON GOMEKA",
  "TAYMON GOMEKA": "TAIMON GOMEKA",
  "타이고 고메카": "TAIMON GOMEKA",
  "RHEMA MAKAMO": "LEMA MAKAMO",
  "LEMA MAKATO": "LEMA MAKAMO",
  "레마 마카토": "LEMA MAKAMO",
  // 친테체 선수단 명단 기준 철자로 통일
  "ESSAU DOBIE": "ESAU DOBBIE",
  "ESAU DOBIE": "ESAU DOBBIE", // 외부 원본(득점 순위 사이트) 표기: s 한 개 + b 한 개
  // 2026-11-07: 실시간 기록에서 "Easu Dobbie"로 들어온 표기도 같은 선수로 통일
  "EASU DOBBIE": "ESAU DOBBIE",
  // 루비리 선수단 명단 기준 철자로 통일
  "PHILIMON PHIRI": "PHILLIMON PHIRI",
  "THULASON SHABA": "THURASON SHABA", // 외부 원본 표기 (r↔l 차이)
  "TYSON SOKO": "TYSON LUSO SOKO",
  // 젠다 선수단 명단 기준 통일
  "ALICK CHAVULA": "ALEXANDER CHAVULA",
  // 치폴로폴로 명단 기준 통일
  "TYSON KAUNDA": "TRYSON KAUNDA",
  "RODRICK KASUDZA": "RHODRICK KASUDZE ZANDIGWERA",
  // 친테체 명단 기준 통일
  "SIMEONE PHIRI": "SEMEON PHIRI",
  "STUART LONGWE": "STEWARD LONGWE",
  // 치바비 명단 기준 통일
  "ISSA HASSAN": "ISSAH HASSAN",
  "AUSTINE NGOMA": "AUSTIN NGOMA",
  // 운영자 확인 25/26 구단별 이명. 지난 시즌 기록은 archive-2526.js에서 소속별로 연결한다.
  "LEVI SILUNGWE": "LEVISON SILUNGWE",
  "LEVISON SULUNGWE": "LEVISON SILUNGWE",
  "ACKIM GOMILE": "ACKIM GOMIRE",
  "SHABAN ADJOY": "ADJOY SHABAN",
  "ALLA NKHONJERA": "ALLAN NKHONJERA",
  "ELIAS BOTOMAN": "ELIAS BOTTOMAN",
  "OVERTONE NGULUWE": "OVERTON NGULUBE MHONE",
  "WATOPA NYIRENDA": "WATIPA NYIRENDA",
  "WATIPASO NYIRENDA": "WATIPA NYIRENDA",
  "SAME SALE": "SAMUEL SALE",
  "THATSON MKANDAWIRE": "THAPSON MKANDAWIRE",
  "ADJOY SHABANI": "ADJOY SHABAN",
  "THOMPSON MKANDAWIRE": "THAPSON MKANDAWIRE",
  "SAM SALE": "SAMUEL SALE",
  "OVERTON NGULUBE": "OVERTON NGULUBE MHONE",
  // 음벨와 명단 기준 통일
  "MLEZA NYIRONGO": "MLEZA LUKE NYIRONGO",
  "BENSON KACHALI": "BENSON VIN KACHALI",
  "LOTTIE BANDA": "LOTTIE BANDA JUMA",
  "TAWONGA CHIHANA": "TAONGA CHIHANA",
  "MASSA PEREKANI": "MASAUTSO PELEKANI", // 동일인 (Massa = Masautso)
  "SHAIBU JALAH": "SHAIBU JAHALI", // 동일인 (철자 차이)
  "KONDE NYIRENDA": "EDWIN NYIRENDA", // 동일인 (명단상 Edwin Konde Nyirenda)
  // 2026-11-18: Everyleague(사이트) 표기와 data.js 표기가 다른 선수 — data.js 표기를 기준으로 통일
  "BONIFACE MWANDIRA": "BORNFACE MWANDIRA",
  "EMMANUEL MLOTHA": "EMMANUEL MIOTHA",
  "JASON MOYO": "JASTON MOYO",
  "KINGSLEY MKANDAWIRE": "KING MKANDAWIRE",
  "KUMBUKANI CHIBAKA": "KUMBUKANI BANYA",
  "LUMBANI KAMANGA": "LIMBANI KAMANGA",
  "MASSA YOLAMU": "MASSA YOLLAM",
  "MOFFATT MVULA": "MOFFAT MVULA",
  "RICHARD SAKA": "RICHARD SAKALA",
  "RODRICK MLAUZI": "RODERICK MALUZI",
  "SIMONE PHIRI": "SEMEON PHIRI",
  "WAYTON NYIRENDA": "WYSON NYIRENDA",
  "TONY MSUKWA": "TONNY MSUKWA", // API spelling variant for the same fixture scorer
  "JASAN ZIMBA": "JASON ZIMBA", // API 철자 변형; 기존 선수 사전의 제이슨 짐바와 연결
  "SHELLIF MAULANA": "SHELIF MAULANA", // 친테체 12월 28일 루비리전 표기
};

// 우리 선수단(squadData)의 aliasesEn(영문 별칭)을 위 nameAliases 에 자동으로 합칩니다.
// 별칭은 명단 한 곳(squadData)에만 적으면 득점 순위/득점자 표기에도 그대로 적용됩니다.
// 이미 nameAliases 에 직접 적어둔 항목은 덮어쓰지 않습니다.
squadData.forEach(p => {
  if (!p.nameEn || !Array.isArray(p.aliasesEn)) return;
  const canonical = p.nameEn.toUpperCase();
  p.aliasesEn.forEach(alias => {
    const key = String(alias).trim().toUpperCase();
    if (key && key !== canonical && !nameAliases[key]) nameAliases[key] = canonical;
  });
});

// 영문 이름(대문자) -> 한글/영문 표기 사전. matchDetails 에 새 득점자가
// 나오면 이 사전에 한 줄만 추가하면 나머지는 자동으로 계산됩니다.
const playerDirectory = {
  "TONNY MSUKWA": { nameKo: "토니 음수콰", nameEn: "Tonny Msukwa" },
  "SUZGO NYONDO": { nameKo: "수즈고 뇬도", nameEn: "Suzgo Nyondo" },
  "WALIKO MHANGO": { nameKo: "왈리코 음항고", nameEn: "Waliko Mhango" },
  "OVERTON NGULUBE MHONE": { nameKo: "오버턴 은굴루베", nameEn: "Overton Ngulube Mhone" },
  "RICHARD SAKALA": { nameKo: "리처드 사칼라", nameEn: "Richard Sakala" },
  "BORNFACE MWANDIRA": { nameKo: "본페이스 므완디라", nameEn: "Bornface Mwandira" },
  "SEMEON PHIRI": { nameKo: "시메온 피리", nameEn: "Semeon Phiri" },
  "MATHEWS NUNDWE": { nameKo: "매튜스 눈드웨", nameEn: "Mathews Nundwe" },
  "GIVEN MWANDIRA": { nameKo: "기븐 므완디라", nameEn: "Given Mwandira" },
  "JOMO PHIRI": { nameKo: "조모 피리", nameEn: "Jomo Phiri" },
  "ROBIN CHIOKO": { nameKo: "로빈 치오코", nameEn: "Robin Chioko" },
  "ACKIM GOMIRE": { nameKo: "아킴 고미레", nameEn: "Ackim Gomire" },
  "ACKIM KAMANGA": { nameKo: "아킴 카망가", nameEn: "Ackim Kamanga" },
  "BABA NKHOMA": { nameKo: "바바 은코마", nameEn: "Baba Nkhoma" },
  "DANIEL CHISOKWE": { nameKo: "다니엘 치소크웨", nameEn: "Daniel Chisokwe" },
  "JOLLEN KANYINJI": { nameKo: "졸렌 칸인지", nameEn: "Jollen Kanyinji" },
  "KINGSLEY MVULA": { nameKo: "킹슬리 음불라", nameEn: "Kingsley Mvula" },
  "DANIEL SIWALE": { nameKo: "다니엘 시왈레", nameEn: "Daniel Siwale" },
  "HENDERSON KANYIKA": { nameKo: "헨더슨 칸이카", nameEn: "Henderson Kanyika" },
  "ZAKARIA MPHAMBA": { nameKo: "자카리아 음팜바", nameEn: "Zakaria Mphamba" },
  "NATHAN MSISKA": { nameKo: "네이단 음시스카", nameEn: "Nathan Msiska" },
  "KUMBUKANI MSISKA": { nameKo: "쿰부카니 음시스카", nameEn: "Kumbukani Msiska" },
  "BENJAMIN NTHANGA": { nameKo: "벤자민 은탕가", nameEn: "Benjamin Nthanga" },
  "JOMOLE PHIRI": { nameKo: "조몰레 피리", nameEn: "Jomole Phiri" },
  "KONDWANI CHIRWA": { nameKo: "콘드와니 치르와", nameEn: "Kondwani Chirwa" },
  "TEMWA NDHLOVU": { nameKo: "템와 은들로부", nameEn: "Temwa Ndhlovu" },
  "ESAU DOBBIE": { nameKo: "에사우 도비", nameEn: "Esau Dobbie" },
  "BENJAMIN MAPUNDA": { nameKo: "벤자민 마푼다", nameEn: "Benjamin Mapunda" },
  "MPHATSO KUMWENDA": { nameKo: "음파초 쿰웬다", nameEn: "Mphatso Kumwenda" },
  "KENNEDY SEME": { nameKo: "케네디 세메", nameEn: "Kennedy Seme" },
  "GUMBIKANI BANDA": { nameKo: "감비카니 반다", nameEn: "Gumbikani Banda" },
  "CHIKONDI SAKA": { nameKo: "치콘디 사카", nameEn: "Chikondi Saka" },
  "PEARSON NYIRENDA": { nameKo: "피어슨 니렌다", nameEn: "Pearson Nyirenda" },
  "SOLOMON NKOSI": { nameKo: "솔로몬 은코시", nameEn: "Solomon Nkosi" },
  "DICKIES NYIRENDA": { nameKo: "디킨스 니렌다", nameEn: "Dickies Nyirenda" },
  "DUMISAN CHIRAMBO": { nameKo: "듀미산 치람보", nameEn: "Dumisan Chirambo" },
  "MAPALO GUMBO": { nameKo: "마팔로 굼보", nameEn: "Mapalo Gumbo" },
  "EDWIN NYIRENDA": { nameKo: "에드윈 니렌다", nameEn: "Edwin Nyirenda" },
  "CLIFFORD CHISALE": { nameKo: "클리포드 치살레", nameEn: "Clifford Chisale" },
  "ADJOY SHABAN": { nameKo: "아조이 샤바니", nameEn: "Adjoy Shaban" },
  "THAPSON MKANDAWIRE": { nameKo: "톰슨 음칸다위레", nameEn: "Thapson Mkandawire" },
  "SAMUEL SALE": { nameKo: "샘 세일", nameEn: "Samuel Sale" },
  "KINGLEY MVULA": { nameKo: "킹슬리 음불라", nameEn: "Kingley Mvula" },
  "SYDNEY MHONE": { nameKo: "시드니 모네", nameEn: "Sydney Mhone" },
  "ISSAH HASSAN": { nameKo: "이사 하산", nameEn: "Issah Hassan" },
  "AUSTIN NGOMA": { nameKo: "오스틴 응고마", nameEn: "Austin Ngoma" },
  "GRACIOUS YASIN": { nameKo: "그레이셔스 야신", nameEn: "Gracious Yasin" },
  "LIMBANI KAMANGA": { nameKo: "림바니 카망가", nameEn: "Limbani Kamanga" },
  "JIMMY KALANJE": { nameKo: "지미 칼란제", nameEn: "Jimmy Kalanje" },
  "STEWARD LONGWE": { nameKo: "스튜어트 롱웨", nameEn: "Steward Longwe" },
  "ESSAU NGWIRA": { nameKo: "에사우 응위라", nameEn: "Essau Ngwira" },
  "HERAND PHIRI": { nameKo: "헤란드 피리", nameEn: "Herand Phiri" },
  "WONGANI KAMANGA": { nameKo: "웡가니 카망가", nameEn: "Wongani Kamanga" },
  "WANANGWA GONDWE": { nameKo: "와낭과 곤드웨", nameEn: "Wanangwa Gondwe" },
  "DEUS NKUTU": { nameKo: "데우스 은쿠투", nameEn: "Deus Nkutu" },
  "RAPHAEL PHIRI": { nameKo: "라파엘 피리", nameEn: "Raphael Phiri" },
  "EMMANUEL MIOTHA": { nameKo: "임마누엘 미오타", nameEn: "Emmanuel Miotha" },
  "JOLLY MFUNE": { nameKo: "졸리 음푸네", nameEn: "Jolly Mfune" },
  "DAVIE MWANZA": { nameKo: "데이비 므완자", nameEn: "Davie Mwanza" },
  "DAVIE NGOMA": { nameKo: "데이비 응고마", nameEn: "Davie Ngoma" },
  "SHAIBU JAHALI": { nameKo: "샤이부 자할리", nameEn: "Shaibu Jahali" },
  "MASAUTSO PELEKANI": { nameKo: "마사 페레카니", nameEn: "Masautso Pelekani" },
  "MASSA YOLLAM": { nameKo: "마사 욜람", nameEn: "Massa Yollam" },
  "LUKE JERE": { nameKo: "루크 제레", nameEn: "Luke Jere" },
  "KELTON MHONE": { nameKo: "켈턴 모네", nameEn: "Kelton Mhone" },
  "MAKWINI PHIRI": { nameKo: "마퀴니 피리", nameEn: "Makwini Phiri" },
  "PILIRANI MATUPI": { nameKo: "필리라니 마투피", nameEn: "Pilirani Matupi" },
  "JASTON MOYO": { nameKo: "재스톤 모요", nameEn: "Jaston Moyo" },
  "JONATHAN PHIRI": { nameKo: "조나단 피리", nameEn: "Jonathan Phiri" },
  "LEMA MAKAMO": { nameKo: "레마 마카모", nameEn: "Lema Makamo" },
  "LOTTIE BANDA JUMA": { nameKo: "로티 반다", nameEn: "Lottie Banda Juma" },
  "TAONGA CHIHANA": { nameKo: "타웡가 치하나", nameEn: "Taonga Chihana" },
  "WYSON NYIRENDA": { nameKo: "와이슨 니렌다", nameEn: "Wyson Nyirenda" },
  "KELVIN GONDWE": { nameKo: "켈빈 곤드웨", nameEn: "Kelvin Gondwe" },
  "CHISOMO MYEGHA": { nameKo: "치소모 미그하", nameEn: "Chisomo Myegha" },
  "CHIKONDI NYIRENDA": { nameKo: "치콘디 니렌다", nameEn: "Chikondi Nyirenda" },
  "DUNCAN MPOHA": { nameKo: "던컨 음포하", nameEn: "Duncan Mpoha" },
  "HARRY BARTON": { nameKo: "해리 바튼", nameEn: "Harry Barton" },
  "TIMOTHY KATAPA": { nameKo: "티모시 카타파", nameEn: "Timothy Katapa" },
  "STEVE PHIRI": { nameKo: "스티브 피리", nameEn: "Steve Phiri" }, // squadData 의 aliasesEn("Steven Phiri")이 nameAliases 로 합쳐지면 이 키로 조회됩니다
  "STEVEN PHIRI": { nameKo: "스티브 피리", nameEn: "Steve Phiri" },
  "BENJAMIN NYIRENDA": { nameKo: "벤자민 니렌다", nameEn: "Benjamin Nyirenda" },
  "JAMES HERMES": { nameKo: "제임스 헤르메스", nameEn: "James Hermes" },
  "KUMBUKANI BANYA": { nameKo: "쿰부카니 바냐", nameEn: "Kumbukani Banya" },
  "SAMANI NYIRENDA": { nameKo: "사마니 니렌다", nameEn: "Samani Nyirenda" },
  "TAIMON GOMEKA": { nameKo: "타이몬 고메카", nameEn: "Taimon Gomeka" },
  "FRANK MWALE": { nameKo: "프랭크 므왈레", nameEn: "Frank Mwale" },
  "MIKE LUHANGA": { nameKo: "마이크 루항가", nameEn: "Mike Luhanga" },
  "KING NYASULU": { nameKo: "킹 니야술루", nameEn: "King Nyasulu" },
  "TRYSON KAUNDA": { nameKo: "타이슨 카운다", nameEn: "Tryson Kaunda" },
  "CLEMENT KASEKA": { nameKo: "클레멘트 카세카", nameEn: "Clement Kaseka" },
  "RODERICK MALUZI": { nameKo: "로데릭 말루지", nameEn: "Roderick Maluzi" },
  "ROBARCO KANDIADO": { nameKo: "로바르코 칸디아도", nameEn: "Robarco Kandiado" },
  "AUSTIN HARAWA": { nameKo: "오스틴 하라와", nameEn: "Austin Harawa" },
  "PATRICK KANYENDA": { nameKo: "패트릭 칸옌다", nameEn: "Patrick Kanyenda" },
  "JERPHASON KANYENDA": { nameKo: "제르파손 칸옌다", nameEn: "Jerphason Kanyenda" },
  "GOMEZGANI SIBALE": { nameKo: "고메즈가니 시발레", nameEn: "Gomezgani Sibale" },
  "RHODRICK KASUDZE ZANDIGWERA": { nameKo: "로드릭 카수자", nameEn: "Rhodrick Kasudze Zandigwera" },
  "GEORGE MASEWO": { nameKo: "조지 마세워", nameEn: "George Masewo" },
  "TYSON LUSO SOKO": { nameKo: "타이슨 루소 소코", nameEn: "Tyson Luso Soko" },
  "KINGSLEY MKANDAWIRE": { nameKo: "킹슬리 음칸다위레", nameEn: "Kingsley Mkandawire" },
  "ABRAHAM MVULA": { nameKo: "아브라함 음불라", nameEn: "Abraham Mvula" },
  "JOSEPH BANDA": { nameKo: "조셉 반다", nameEn: "Joseph Banda" },
  "JAMES ZONGA": { nameKo: "제임스 존가", nameEn: "James Zonga" },
  "CHARLES KAMANGA": { nameKo: "찰스 카망가", nameEn: "Charles Kamanga" },
  "WANANGWA GAMA": { nameKo: "와낭과 가마", nameEn: "Wanangwa Gama" },
  "WATIPA NYIRENDA": { nameKo: "와티파 니렌다", nameEn: "Watipa Nyirenda" },
  "DESIRE ENOSI": { nameKo: "디자이어 에노시", nameEn: "Desire Enosi" },
  "PHILLIMON PHIRI": { nameKo: "필리몬 피리", nameEn: "Phillimon Phiri" },
  "SOLOMON MANDA": { nameKo: "솔로몬 만다", nameEn: "Solomon Manda" },
  "CHARLES MANDA": { nameKo: "찰스 만다", nameEn: "Charles Manda" },
  "THURASON SHABA": { nameKo: "투라손 샤바", nameEn: "Thurason Shaba" },
  "BLESSINGS NYASULU": { nameKo: "블레싱스 니야술루", nameEn: "Blessings Nyasulu" },
  "ALEXANDER CHAVULA": { nameKo: "앨릭 차불라", nameEn: "Alexander Chavula" },
  "OFFICIAL PHIRI": { nameKo: "오피셜 피리", nameEn: "Official Phiri" },
  "MWAYI SIMKONDA": { nameKo: "음와이 심콘다", nameEn: "Mwayi Simkonda" },
  "HEBERT CHIRAMBO": { nameKo: "헤버트 치람보", nameEn: "Hebert Chirambo" },
  "YAMIKANI NYIRENDA": { nameKo: "야미카니 니렌다", nameEn: "Yamikani Nyirenda" },
  "MOFFAT MVULA": { nameKo: "모팟 음불라", nameEn: "Moffat Mvula" },
  "FORTUNE CHIRAMBO": { nameKo: "포춘 치람보", nameEn: "Fortune Chirambo" },
  "AUSTIN MPAWEMI": { nameKo: "오스틴 음파웨미", nameEn: "Austin Mpawemi" },
  "BEYADI CHIRAMBO": { nameKo: "베야디 치람보", nameEn: "Beyadi Chirambo" },
  "MUWEMI MWALE": { nameKo: "무웨미 므왈레", nameEn: "Muwemi Mwale" },
  "HERBERT CHIRAMBO": { nameKo: "허버트 치람보", nameEn: "Herbert Chirambo" },
  "AZIZI PINDANI": { nameKo: "아지지 핀다니", nameEn: "Azizi Pindani" },
  "SAMAN NYIRENDA": { nameKo: "사만 니렌다", nameEn: "Saman Nyirenda" },
  "ZIKANI KASAMBALA": { nameKo: "지카니 카삼발라", nameEn: "Zikani Kasambala" },
  "MLEZA LUKE NYIRONGO": { nameKo: "믈레자 니롱고", nameEn: "Mleza Luke Nyirongo" },
  "ANDREW KAMANGA": { nameKo: "앤드류 카망가", nameEn: "Andrew Kamanga" },
  "NORMAN NDLOVU": { nameKo: "노먼 은들로부", nameEn: "Norman Ndlovu" },
  "JOLLY KANYINJI": { nameKo: "졸리 칸인지", nameEn: "Jolly Kanyinji" },
  "ELIA MUNTHALI": { nameKo: "엘리아 문탈리", nameEn: "Elia Munthali" },
  "GLYN MSOWOYA": { nameKo: "글린 음소워야", nameEn: "Glyn Msowoya" },
  "FOSTER SICHALI": { nameKo: "포스터 시찰리", nameEn: "Foster Sichali" },
  "ELIAS BOTTOMAN": { nameKo: "엘리아스 보토만", nameEn: "Elias Bottoman" },
  "JACK GAMA": { nameKo: "잭 가마", nameEn: "Jack Gama" },
  "FORTUNE CHILAMBO": { nameKo: "포춘 칠람보", nameEn: "Fortune Chilambo" },
  "FRANK KAUNDA": { nameKo: "프랭크 카운다", nameEn: "Frank Kaunda" },
  "LEVISON SILUNGWE": { nameKo: "레비슨 실룽웨", nameEn: "Levison Silungwe" },
  "BENSON VIN KACHALI": { nameKo: "벤슨 카찰리", nameEn: "Benson Vin Kachali" },
  "PRECIOUS MWANZA": { nameKo: "프레셔스 므완자", nameEn: "Precious Mwanza" },
  "MISHECK SILVESTER": { nameKo: "미셰크 실베스터", nameEn: "Misheck Silvester" },
  "ALBERT KAUNDA": { nameKo: "앨버트 카운다", nameEn: "Albert Kaunda" },
  "JASON ZIMBA": { nameKo: "제이슨 짐바", nameEn: "Jason Zimba" },
  "JONATHAN MGUNTHA": { nameKo: "조나단 음군타", nameEn: "Jonathan Mguntha" },
  "MARKO PHIRI": { nameKo: "마르코 피리", nameEn: "Marko Phiri" },
  "GREEN MWALE": { nameKo: "그린 므왈레", nameEn: "Green Mwale" },
  "PETER LUNGU": { nameKo: "피터 룽구", nameEn: "Peter Lungu" },
  "ALLAN NKHONJERA": { nameKo: "앨런 은콘제라", nameEn: "Allan Nkhonjera" },
  "TYSON NYIRONGO": { nameKo: "타이슨 니롱고", nameEn: "Tyson Nyirongo" },
  "EDSON NYIRENDA": { nameKo: "에드슨 니렌다", nameEn: "Edson Nyirenda" },
  "MAVUTO SHABA": { nameKo: "마부토 샤바", nameEn: "Mavuto Shaba" },
  "SILVESTER SMART": { nameKo: "실베스터 스마트", nameEn: "Silvester Smart" },
  "KING MKANDAWIRE": { nameKo: "킹 음칸다위레", nameEn: "King Mkandawire" },
  // 2026-10-18 (15주차) 신규 득점자
  "BLESSINGS CHINYAMA": { nameKo: "블레싱스 친야마", nameEn: "Blessings Chinyama" },
  "BENJAMIN KALINGA": { nameKo: "벤자민 칼링가", nameEn: "Benjamin Kalinga" }
,
      "SAMUEL NKHOMA": {"nameKo":"사무엘 은코마","nameEn":"Samuel Nkhoma"}
    ,
      "AMOS KAUNDA": {"nameKo":"아모스 카운다","nameEn":"Amos Kaunda"}
    ,
      "ESAU NZIMA": {"nameKo":"에사우 은지마","nameEn":"Esau Nzima"}
    ,
      "MUSSA PHIRI": {"nameKo":"무사 피리","nameEn":"Mussa Phiri"}
    ,
      "ESSAU DABBIE": {"nameKo":"에사우 다비","nameEn":"Essau Dabbie"}
    ,
      "SHELIF MAULANA": {"nameKo":"셸리프 마울라나","nameEn":"Shelif Maulana"}
    ,
      "DANIEL SIBALE": {"nameKo":"다니엘 시발레","nameEn":"Daniel Sibale"}
    ,
  "MUSSA YOLLAM": {"nameKo":"무사 욜람","nameEn":"Mussa Yollam","nameKoSource":"dictionary-components"}
,
  "KUMBUKANI CHIRWA": {"nameKo":"쿰부카니 치르와","nameEn":"Kumbukani Chirwa","nameKoSource":"dictionary-components"}
};

function toTitleCase(upperName) {
  return upperName
    .split(" ")
    .map(w => (w.length ? w.charAt(0) + w.slice(1).toLowerCase() : w))
    .join(" ");
}

// ============================================================
// 득점자 텍스트("STEVEN PHIRI, DICKIES NYIRENDA" 등)를 화면 언어에 맞춰
// playerDirectory 기준으로 번역해주는 공용 함수.
// - "없음" / 빈 값은 그대로 반환합니다.
// - "(2골)" 같은 괄호 메모는 그대로 유지한 채 이름만 바꿉니다.
// - playerDirectory에 없는 이름은 원문 그대로 둡니다.
// ============================================================
function formatScorerNames(scorerText, isKorean) {
  if (!scorerText || scorerText === "없음") return scorerText;

  return scorerText.split(",").map(rawSegment => {
    const segment = rawSegment.trim();
    if (!segment) return segment;

    const parenMatch = segment.match(/^(.+?)\s*(\([^)]*\))?\s*$/);
    const rawName = (parenMatch ? parenMatch[1] : segment).trim();
    const note = (parenMatch && parenMatch[2]) ? parenMatch[2] : "";

    let key = rawName.toUpperCase();
    if (typeof nameAliases !== 'undefined' && nameAliases[key]) key = nameAliases[key];

    const info = (typeof playerDirectory !== 'undefined') ? playerDirectory[key] : null;
    const displayName = info ? (isKorean ? info.nameKo : info.nameEn) : rawName;

    return note ? `${displayName} ${note}` : displayName;
  }).join(", ");
}

// nameEn 으로 leagueData 에서 팀 정보를 찾아줍니다 (로고 등 참조용)
function findTeamByNameEn(nameEn) {
  return leagueData.find(t => t.nameEn === nameEn) || null;
}

// matchDetails 의 "치바비 3 : 루베 0" 같은 짧은 팀 표기를
// leagueData 의 정식 팀 정보(로고/영문명 포함)로 연결해주는 맵
function buildShortNameToTeamMap() {
  const map = {};
  leagueData.forEach(team => {
    const shortName = team.nameKo.split(" ")[0];
    map[shortName] = team;
  });
  return map;
}

// 득점 순위·다득점·타임라인은 같은 공식 경기 목록을 사용합니다.
// 예전 주차의 별도 상세 기록과 경기 안에 저장된 득점자를 한 번만 합칩니다.
// 연기 경기나 일부 상세 기록이 빠져도 다른 경기의 득점자가 밀리지 않도록 대진으로 찾습니다.
function forEachLeagueScoringMatch(visit) {
  const teams = buildShortNameToTeamMap();
  const details = new Map();
  const key = (round, home, away) => JSON.stringify([round, home, away]);
  for (const [round, rows] of Object.entries(matchDetails)) {
    for (const row of rows) {
      const sides = row.match.split(':').map(s => teams[s.trim().replace(/\s+\d+$/, '')]);
      if (sides.length !== 2 || !sides[0] || !sides[1]) continue;
      details.set(key(round, sides[0].nameEn, sides[1].nameEn), row);
    }
  }
  for (const m of collectPlayedMatches()) {
    const d = details.get(key(m.roundKey, m.homeEn, m.awayEn));
    visit({
      ...m,
      scorersHome: d?.scorersHome || m.scorersHome,
      scorersAway: d?.scorersAway || m.scorersAway
    }, findTeamByNameEn(m.homeEn), findTeamByNameEn(m.awayEn));
  }
}

function computeTopScorers() {
  const goalsByPlayer = {}; // key: 정규화된 영문 이름 -> { goals, team }

  function addScorers(scorerText, team, roundKey) {
    if (!scorerText || scorerText === "없음" || !team) return;
    const roundNum = parseInt(String(roundKey || '').replace(/\D/g, ''), 10); // 득점 페이스(최근 N주) 계산용

    scorerText.split(",").forEach(rawSegment => {
      const segment = rawSegment.trim();
      if (!segment) return;

      const parenMatch = segment.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      const rawName = (parenMatch ? parenMatch[1] : segment).trim();
      const note = parenMatch ? parenMatch[2] : "";

      // 자책골은 득점자 개인 기록에서 제외 (이미 상대팀 실점에 반영됨)
      if (/자책골/.test(note)) return;

      let goals = 1;
      const golMatch = note.match(/(\d+)\s*골/);
      if (golMatch) goals = parseInt(golMatch[1], 10);

      let key = rawName.toUpperCase();
      if (nameAliases[key]) key = nameAliases[key];

      if (!goalsByPlayer[key]) {
        goalsByPlayer[key] = { goals: 0, team, goalsByRound: {}, pkGoals: 0, pkGoalsByRound: {} };
      }
      goalsByPlayer[key].goals += goals;
      if (!isNaN(roundNum)) goalsByPlayer[key].goalsByRound[roundNum] = (goalsByPlayer[key].goalsByRound[roundNum] || 0) + goals;
      // PK 골은 따로도 집계합니다 (득점 순위의 "PK 제외" 토글용). 표기: "(PK)" = 1골, "(PK 2골)" = PK로만 2골.
      // goals(전체 득점)는 그대로 두고, PK 제외 값은 goals - pkGoals 로 계산합니다.
      if (/PK/i.test(note)) {
        goalsByPlayer[key].pkGoals += goals;
        if (!isNaN(roundNum)) goalsByPlayer[key].pkGoalsByRound[roundNum] = (goalsByPlayer[key].pkGoalsByRound[roundNum] || 0) + goals;
      }
    });
  }

  forEachLeagueScoringMatch((m, home, away) => {
    addScorers(m.scorersHome, home, m.roundKey);
    addScorers(m.scorersAway, away, m.roundKey);
  });

  return Object.keys(goalsByPlayer)
    .map(key => {
      const { goals, team, goalsByRound, pkGoals, pkGoalsByRound } = goalsByPlayer[key];
      const info = playerDirectory[key] || { nameKo: toTitleCase(key), nameEn: toTitleCase(key) };

      // 치주물루 유나이티드 소속 선수라면 squadData 에서 선수 사진을 찾아 연결합니다
      // (팀 정보 탭의 선수단 카드와 동일한 조건: photoSrc 가 있으면 사진을 사용).
      let photoSrc = null;
      if (team.nameEn === 'Chizumulu United FC') {
        const squadMatch = squadData.find(p => p.nameEn.toUpperCase() === info.nameEn.toUpperCase());
        if (squadMatch && squadMatch.photoSrc) photoSrc = squadMatch.photoSrc;
      }

      return {
        key,
        nameKo: info.nameKo,
        nameEn: info.nameEn,
        teamKo: team.nameKo,
        teamEn: team.nameEn,
        teamLogo: team.logoSrc,
        photoSrc,
        goals,
        goalsByRound, // { 라운드번호: 그 라운드 득점 } — 득점 페이스 보기에서 씁니다
        pkGoals,      // 이 중 PK 골 수 ("PK 제외" 토글에서 씁니다)
        pkGoalsByRound
      };
    })
    .sort((a, b) => b.goals - a.goals);
}

// 득점 순위 데이터 (matchDetails 로부터 자동 계산됨. 더 이상 직접 수정할 필요 없음)
const topScorersData = computeTopScorers();

// ============================================================
// 오타 감지: 같은 팀 안에서 영문 철자가 1~2자만 다른 득점자 표기가
// 새로 들어와도 nameAliases 로 아직 묶이지 않았다면, 브라우저 콘솔에
// 경고를 띄워줍니다. 실제로 동일 선수인지는 사람이 확인해야 하므로
// (다른 팀에 진짜 비슷한 이름의 선수가 있을 수도 있음) 자동으로
// 합치지는 않고, 위 nameAliases 에 추가할 한 줄을 제안만 합니다.
// ============================================================
function levenshteinDistance(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

function detectPotentialScorerNameTypos() {
  // team -> Set(원문 그대로의 raw key, alias 적용 전)
  const rawKeysByTeam = {};

  function collectRaw(scorerText, team) {
    if (!scorerText || scorerText === "없음" || !team) return;
    scorerText.split(",").forEach(rawSegment => {
      const segment = rawSegment.trim();
      if (!segment) return;
      const parenMatch = segment.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      const rawName = (parenMatch ? parenMatch[1] : segment).trim();
      const note = parenMatch ? parenMatch[2] : "";
      if (/자책골/.test(note)) return;
      const key = rawName.toUpperCase();
      if (!rawKeysByTeam[team.nameEn]) rawKeysByTeam[team.nameEn] = new Set();
      rawKeysByTeam[team.nameEn].add(key);
    });
  }

  forEachLeagueScoringMatch((m, home, away) => {
    collectRaw(m.scorersHome, home);
    collectRaw(m.scorersAway, away);
  });

  const warnings = [];
  Object.keys(rawKeysByTeam).forEach(teamEn => {
    const keys = Array.from(rawKeysByTeam[teamEn]);
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        const a = keys[i], b = keys[j];
        if (a === b) continue;
        // nameAliases 를 거쳐 이미 같은 이름으로 묶여있다면 건너뜀
        const resolvedA = nameAliases[a] || a;
        const resolvedB = nameAliases[b] || b;
        if (resolvedA === resolvedB) continue;
        const dist = levenshteinDistance(a, b);
        if (dist >= 1 && dist <= 2) {
          warnings.push({ teamEn, a, b, dist });
        }
      }
    }
  });

  if (warnings.length && typeof console !== 'undefined') {
    warnings.forEach(w => {
      console.warn(
        `[선수 이름 확인 필요] "${w.teamEn}" 팀에 철자가 ${w.dist}자만 다른 득점자 표기가 있습니다: ` +
        `"${w.a}" / "${w.b}". 동일 선수라면 nameAliases 에 ` +
        `"${w.a}": "${w.b}" (또는 반대 방향) 한 줄을 추가해주세요.`
      );
    });
  }
  return warnings;
}

// 페이지 로드 시 자동 실행 (개발자 콘솔에 경고만 띄우고, 데이터는 건드리지 않음)
detectPotentialScorerNameTypos();

// ============================================================
// 다득점 기록 (Multi-goal Games): 한 경기에서 2골 이상 넣은 기록만 모아서
// 보여줍니다 (더블골 / 해트트릭 / 해트트릭 이상). matchDetails 의 "(N골)"
// 메모를 그대로 활용하며, topScorersData 와 달리 "선수별 합산"이 아니라
// "경기별 개별 기록"을 하나씩 담습니다 (한 선수가 여러 번 등장할 수 있음).
// ============================================================
function computeMultiGoalGames() {
  const entries = [];

  function collect(scorerText, scoringTeam, opponentTeam, isHome, homeScore, awayScore, roundNum) {
    if (!scorerText || scorerText === "없음" || !scoringTeam || !opponentTeam) return;

    scorerText.split(",").forEach(rawSegment => {
      const segment = rawSegment.trim();
      if (!segment) return;

      const parenMatch = segment.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      const rawName = (parenMatch ? parenMatch[1] : segment).trim();
      const note = parenMatch ? parenMatch[2] : "";

      // 자책골은 개인 다득점 기록에서 제외
      if (/자책골/.test(note)) return;

      const golMatch = note.match(/(\d+)\s*골/);
      const goals = golMatch ? parseInt(golMatch[1], 10) : 1;
      if (goals < 2) return; // 더블골 미만은 이 리스트에서 제외

      let key = rawName.toUpperCase();
      if (nameAliases[key]) key = nameAliases[key];

      const info = playerDirectory[key] || { nameKo: toTitleCase(key), nameEn: toTitleCase(key) };

      let photoSrc = null;
      if (scoringTeam.nameEn === 'Chizumulu United FC') {
        const squadMatch = squadData.find(p => p.nameEn.toUpperCase() === info.nameEn.toUpperCase());
        if (squadMatch && squadMatch.photoSrc) photoSrc = squadMatch.photoSrc;
      }

      entries.push({
        key,
        nameKo: info.nameKo,
        nameEn: info.nameEn,
        teamKo: scoringTeam.nameKo,
        teamEn: scoringTeam.nameEn,
        teamLogo: scoringTeam.logoSrc,
        photoSrc,
        goals,
        opponentKo: opponentTeam.nameKo,
        opponentEn: opponentTeam.nameEn,
        opponentLogo: opponentTeam.logoSrc,
        isHome,
        homeScore,
        awayScore,
        roundNum
      });
    });
  }

  forEachLeagueScoringMatch((m, home, away) => {
    const roundNum = Number(m.roundKey.slice(5));
    collect(m.scorersHome, home, away, true, m.homeScore, m.awayScore, roundNum);
    collect(m.scorersAway, away, home, false, m.homeScore, m.awayScore, roundNum);
  });

  // 골 수 많은 순, 같은 골 수면 최근 라운드 순으로 정렬
  return entries.sort((a, b) => (b.goals - a.goals) || (b.roundNum - a.roundNum));
}

// 다득점 기록 데이터 (matchDetails 로부터 자동 계산됨. 더 이상 직접 수정할 필요 없음)
const multiGoalGamesData = computeMultiGoalGames();

// ============================================================
// 포지션별 득점 기여도 (Goals by Position)
// ------------------------------------------------------------
// topScorersData(득점 순위, computeTopScorers로 이미 계산됨) 중 치주물루
// 소속 선수만 골라서, squadData의 position(FW/MF/DF/GK)과 이름으로 연결한 뒤
// 포지션별 득점을 합산합니다. topScorersData가 바뀔 때마다(=matchDetails에
// 라운드가 추가될 때마다) 자동으로 갱신되므로 따로 손댈 필요가 없습니다.
// ============================================================
const GOALS_BY_POSITION_ORDER = ['FW', 'MF', 'DF', 'GK'];
const GOALS_BY_POSITION_LABEL = {
  FW: { ko: '공격수', en: 'Forwards' },
  MF: { ko: '미드필더', en: 'Midfielders' },
  DF: { ko: '수비수', en: 'Defenders' },
  GK: { ko: '골키퍼', en: 'Goalkeepers' }
};

function computeGoalsByPositionData() {
  const byPosition = {}; // position -> { goals, players: [{nameKo, nameEn, goals, number, photoSrc}] }

  topScorersData
    .filter(p => p.teamEn === 'Chizumulu United FC')
    .forEach(scorer => {
      const squadMatch = squadData.find(p => p.nameEn.toUpperCase() === scorer.nameEn.toUpperCase());
      const position = squadMatch ? squadMatch.position : null;
      if (!position) return; // 스쿼드에서 포지션을 못 찾으면 집계 제외

      if (!byPosition[position]) byPosition[position] = { position, goals: 0, players: [] };
      byPosition[position].goals += scorer.goals;
      byPosition[position].players.push({
        number: squadMatch.number, nameKo: scorer.nameKo, nameEn: scorer.nameEn,
        goals: scorer.goals, photoSrc: squadMatch.photoSrc || null
      });
    });

  const totalGoals = Object.values(byPosition).reduce((sum, g) => sum + g.goals, 0);

  const groups = GOALS_BY_POSITION_ORDER
    .filter(pos => byPosition[pos])
    .map(pos => {
      const g = byPosition[pos];
      g.players.sort((a, b) => b.goals - a.goals);
      return Object.assign({}, g, {
        labelKo: GOALS_BY_POSITION_LABEL[pos].ko, labelEn: GOALS_BY_POSITION_LABEL[pos].en,
        pct: totalGoals ? Math.round((g.goals / totalGoals) * 100) : 0
      });
    })
    .sort((a, b) => b.goals - a.goals);

  return { totalGoals, groups };
}

const goalsByPositionData = computeGoalsByPositionData();

// ============================================================
// 포지션별 도움 기여도 (assistsByPositionData) 자동 계산
// ------------------------------------------------------------
// squadPlayerStats(matchLineups의 assists로 자동 집계)와 squadData의 position(FW/MF/DF/GK)을
// 연결해 포지션별 도움을 합산합니다. goalsByPositionData와 같은 모양이라
// 도넛 카드를 그대로 재사용합니다. (방출 선수는 squadData에 없으므로 집계에서 제외)
// 반환값: { totalAssists, groups: [{ position, assists, pct, labelKo, labelEn,
//           players: [{ number, nameKo, nameEn, assists }] }] }
// ============================================================
function computeAssistsByPositionData() {
  const byPosition = {};
  squadData.forEach(p => {
    const s = squadPlayerStats[p.number];
    if (!s || !s.assists) return;
    if (!byPosition[p.position]) byPosition[p.position] = { position: p.position, assists: 0, players: [] };
    byPosition[p.position].assists += s.assists;
    byPosition[p.position].players.push({ number: p.number, nameKo: p.nameKo, nameEn: p.nameEn, assists: s.assists });
  });

  const totalAssists = Object.values(byPosition).reduce((sum, g) => sum + g.assists, 0);

  const groups = GOALS_BY_POSITION_ORDER
    .filter(pos => byPosition[pos])
    .map(pos => {
      const g = byPosition[pos];
      g.players.sort((a, b) => (b.assists - a.assists) || (a.number - b.number));
      return Object.assign({}, g, {
        labelKo: GOALS_BY_POSITION_LABEL[pos].ko, labelEn: GOALS_BY_POSITION_LABEL[pos].en,
        pct: totalAssists ? Math.round((g.assists / totalAssists) * 100) : 0
      });
    })
    .sort((a, b) => b.assists - a.assists);

  return { totalAssists, groups };
}

const assistsByPositionData = computeAssistsByPositionData();

// ============================================================
// 선수별 득점 타임라인 (playerGoalTimelines) 자동 계산
// ------------------------------------------------------------
// 득점 순위표에서 선수 이름을 클릭했을 때 보여줄 "어느 라운드에 몇 골을
// 넣었는지" 타임라인입니다. 득점 순위와 동일한 경기별 기록을 사용합니다.
// 반환값: { "선수이름(대문자, 정규화됨)": [ {roundKey, weekNum, goals, isPk,
//           teamEn, teamKo, oppEn, oppKo, oppLogo, homeAway, homeScore, awayScore}, ... ] }
// ============================================================
function computePlayerGoalTimelines() {
  const timelines = {};

  function addEntry(scorerText, ctx) {
    if (!scorerText || scorerText === "없음") return;

    scorerText.split(",").forEach(rawSegment => {
      const segment = rawSegment.trim();
      if (!segment) return;

      const parenMatch = segment.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      const rawName = (parenMatch ? parenMatch[1] : segment).trim();
      const note = parenMatch ? parenMatch[2] : "";

      // 자책골은 득점자 개인 기록에서 제외 (이미 상대팀 실점에 반영됨)
      if (/자책골/.test(note)) return;

      let goals = 1;
      const golMatch = note.match(/(\d+)\s*골/);
      if (golMatch) goals = parseInt(golMatch[1], 10);
      const isPk = /PK/i.test(note);

      let key = rawName.toUpperCase();
      if (nameAliases[key]) key = nameAliases[key];

      if (!timelines[key]) timelines[key] = [];
      timelines[key].push({
        roundKey: ctx.roundKey,
        weekNum: ctx.weekNum,
        movedFromWeek: ctx.movedFromWeek || null,
        goals,
        isPk,
        teamEn: ctx.teamEn,
        teamKo: ctx.teamKo,
        oppEn: ctx.oppEn,
        oppKo: ctx.oppKo,
        oppLogo: ctx.oppLogo,
        homeAway: ctx.homeAway,
        homeScore: ctx.homeScore,
        awayScore: ctx.awayScore
      });
    });
  }

  forEachLeagueScoringMatch((m, home, away) => {
    const fixture = {
      roundKey: m.roundKey, weekNum: Number(m.roundKey.slice(5)), movedFromWeek: m.movedFromWeek,
      homeScore: m.homeScore, awayScore: m.awayScore
    };
    addEntry(m.scorersHome, {
      ...fixture, homeAway: 'H', teamEn: m.homeEn, teamKo: m.homeKo,
      oppEn: m.awayEn, oppKo: m.awayKo, oppLogo: away?.logoSrc || ''
    });
    addEntry(m.scorersAway, {
      ...fixture, homeAway: 'A', teamEn: m.awayEn, teamKo: m.awayKo,
      oppEn: m.homeEn, oppKo: m.homeKo, oppLogo: home?.logoSrc || ''
    });
  });

  return timelines;
}

// 선수별 득점 타임라인 데이터 (matchDetails/roundsData 로부터 자동 계산됨)
const playerGoalTimelines = computePlayerGoalTimelines();

// ============================================================
// 경기 예측 (몬테카를로 시뮬레이션)
// ------------------------------------------------------------
// 15팀이 더블 라운드로빈(각 팀과 홈/원정 한 번씩, 총 210경기)으로
// 붙는 리그 구조입니다. 1라운드(1~15주차)는 scheduledRounds에 실제
// 매치업이 이미 정해져 있으므로 그걸 그대로 사용하고, 아직 일정이
// 나오지 않은 2라운드(16~30주차, 홈/원정을 뒤집은 재대결)는 각 팀
// 쌍의 1라운드 매치업을 뒤집어 자동으로 만들어냅니다.
// ============================================================

// 팀 쌍(A,B)의 1라운드(1~15주차) 매치업에서 누가 홈이었는지 계산합니다.
// roundsData(이미 끝난 라운드)와 scheduledRounds(아직 안 끝난 라운드) 둘 다 훑습니다.
function computeLeg1Homes() {
  const homes = {}; // key: "A||B" (nameEn 알파벳순 정렬) -> 홈이었던 팀의 nameEn

  function keyFor(aEn, bEn) {
    return aEn < bEn ? `${aEn}||${bEn}` : `${bEn}||${aEn}`;
  }

  function scan(source) {
    Object.keys(source || {}).forEach(roundKey => {
      (source[roundKey] || []).forEach(m => {
        if (m.byeKo || m.byeEn) return;
        if (!m.homeEn || !m.awayEn) return;
        // 먼저 등장한 쪽(=1차전)을 유지합니다. 후반기(2차전) 일정이 scheduledRounds에 들어와도
        // 1차전 홈/원정이 뒤집히지 않도록 이미 기록된 대진은 덮어쓰지 않습니다.
        const k = keyFor(m.homeEn, m.awayEn);
        if (!(k in homes)) homes[k] = m.homeEn;
      });
    });
  }

  scan(roundsData);
  scan(scheduledRounds);

  return homes;
}

// 홈·원정을 구분한 대진마다 결과나 잔여 일정 중 하나만 반영합니다.
function generateRemainingFixtures(official = collectPlayedMatches(), sources = [scheduledRounds, roundsData]) {
  const teams = new Map(leagueData.map(t => [t.nameEn, t]));
  const completed = new Set(official.map(m => whatIfFixtureId(m.homeEn, m.awayEn)));
  const candidates = new Map();
  const priority = m => m.movedToWeek ? 0 : m.postponed ? 1 : m.movedFromWeek ? 3 : 2;
  for (const source of sources) {
    for (const [roundKey, matches] of Object.entries(source || {})) {
      for (const m of matches) {
        if (m.byeKo || m.byeEn || !teams.has(m.homeEn) || !teams.has(m.awayEn) || m.homeEn === m.awayEn) continue;
        const id = whatIfFixtureId(m.homeEn, m.awayEn);
        if (completed.has(id)) continue;
        const round = Number(roundKey.slice(5));
        const previous = candidates.get(id);
        if (!previous || priority(m) > priority(previous.match) ||
            (priority(m) === priority(previous.match) && round >= previous.round)) {
          candidates.set(id, { match: m, round });
        }
      }
    }
  }
  const fixtures = Array.from(candidates.values(), ({ match }) => {
    const datePending = match.postponed || match.movedToWeek || !match.kickoffDate;
    return {
      home: teams.get(match.homeEn), away: teams.get(match.awayEn), leg: datePending ? 2 : 1,
      islandHome: isIslandHomeMatch(match),
      kickoffDate: datePending ? undefined : match.kickoffDate,
      kickoffTime: datePending ? undefined : match.kickoffTime
    };
  }).sort((a, b) =>
    (a.kickoffDate || '9999').localeCompare(b.kickoffDate || '9999') ||
    (a.kickoffTime || '99:99').localeCompare(b.kickoffTime || '99:99'));

  // 아직 등록되지 않은 2차전만 홈·원정을 뒤집어 채웁니다.
  const pushLeg2 = (home, away) => {
    const id = whatIfFixtureId(home.nameEn, away.nameEn);
    if (!completed.has(id) && !candidates.has(id)) fixtures.push({ home, away, leg: 2 });
  };
  const leg1Homes = computeLeg1Homes();
  for (let i = 0; i < leagueData.length; i++) {
    for (let j = i + 1; j < leagueData.length; j++) {
      const teamA = leagueData[i];
      const teamB = leagueData[j];
      const key = teamA.nameEn < teamB.nameEn
        ? `${teamA.nameEn}||${teamB.nameEn}`
        : `${teamB.nameEn}||${teamA.nameEn}`;
      const leg1Home = leg1Homes[key];
      if (!leg1Home) continue; // 1라운드 매치업 정보가 없으면 스킵 (있을 수 없는 경우)
      if (leg1Home === teamA.nameEn) {
        pushLeg2(teamB, teamA);
      } else {
        pushLeg2(teamA, teamB);
      }
    }
  }

  return fixtures;
}

// 지난 라운드에도 현재 예측과 같은 모형을 적용합니다. 공식 성적의
// 스냅샷을 만든 뒤, 그때까지 끝나지 않은 대진만 다시 시뮬레이션합니다.
function generateAllSeasonFixtures(official = collectPlayedMatches(), remaining = generateRemainingFixtures()) {
  const teams = Object.fromEntries(leagueData.map(t => [t.nameEn, t]));
  const played = official.filter(m => teams[m.homeEn] && teams[m.awayEn]).map(m => ({
    home: teams[m.homeEn], away: teams[m.awayEn], leg: 1,
    islandHome: isIslandHomeMatch(m),
    kickoffDate: m.kickoffDate, kickoffTime: m.kickoffTime
  }));
  // 날짜가 없는 대진은 일정에 올라온 순서 및 정해지지 않은 2차전 가중치를 유지합니다.
  return played.concat(remaining).sort((a, b) =>
    (a.kickoffDate || '9999').localeCompare(b.kickoffDate || '9999') ||
    (a.kickoffTime || '99:99').localeCompare(b.kickoffTime || '99:99'));
}

function computeTitleProbabilityHistory(iterations = 600) {
  const official = collectPlayedMatches();
  if (!official.length) return [];
  const { calibrationByDate } = computeAiPredictionTrackRecord();
  const rounds = leagueHistoryRounds(official);
  const fullSchedule = generateAllSeasonFixtures(official);
  const dated = collectPredictionMatches(official).filter(m => m.kickoffDate);
  const played = [];
  return rounds.map(([round, matches], i) => {
    played.push(...matches);
    const isCurrent = i === rounds.length - 1;
    let result;
    if (isCurrent) {
      // 현재 표와 같은 대진 순서, 반복 횟수, 시드를 사용합니다.
      result = runMonteCarloSimulation();
    } else {
      const results = new Set(played.map(m => whatIfFixtureId(m.homeEn, m.awayEn)));
      const fixtures = fullSchedule.filter(fx => !results.has(whatIfFixtureId(fx.home.nameEn, fx.away.nameEn)));
      const training = collectPredictionMatches(played);
      const latestTrainingDate = training.at(-1)?.kickoffDate;
      // 주차가 날짜순과 엇갈리면 다른 주차의 결과로 보정하지 않습니다.
      const samePrefix = dated.filter(m => m.kickoffDate <= latestTrainingDate).length === training.length;
      const correctionTrack = samePrefix ? calibrationByDate.get(latestTrainingDate) : undefined;
      // 메인 증감에 쓰이는 직전 주차까지 현재 표와 동일한 표본 수를 사용합니다.
      const runs = i === rounds.length - 2 ? LEAGUE_SIMULATION_ITERATIONS : iterations;
      result = runMonteCarloSimulation(runs, null, undefined, { official: played, fixtures, training, correctionTrack });
    }
    return { week: round, round, championPct: Object.fromEntries(result.results.map(t => [t.nameEn, t.championPct])) };
  });
}

// 팀별 공격력/수비력 지수 (리그 평균 대비) 계산
function computeTeamStrengths() {
  let totalGoals = 0;
  let totalGames = 0;
  leagueData.forEach(t => {
    totalGoals += t.goalsFor;
    totalGames += t.played;
  });
  // 팀-경기당 평균 득점 (리그 전체 평균 공수 기준선)
  const leagueAvgGoals = totalGames > 0 ? totalGoals / totalGames : 1.3;

  const strengths = {};
  leagueData.forEach(t => {
    const gfpg = t.played > 0 ? t.goalsFor / t.played : leagueAvgGoals;
    const gapg = t.played > 0 ? t.goalsAgainst / t.played : leagueAvgGoals;
    strengths[t.nameEn] = {
      attack: Math.max(0.25, gfpg / leagueAvgGoals),
      defense: Math.max(0.25, gapg / leagueAvgGoals)
    };
  });

  return { strengths, leagueAvgGoals };
}

// Knuth 알고리즘 기반 포아송 난수 생성기
// rand(선택): 0~1 난수 함수. 생략하면 Math.random(기존과 동일).
function poissonRandom(lambda, rand) {
  const rnd = rand || Math.random;
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= rnd();
  } while (p > L);
  return k - 1;
}

// ===== 시드 난수 (공통 난수열: Common Random Numbers) =====
// 우승 확률 기준값과 '승/무/패일 때' 확률은 서로 다른 시뮬레이션이라, 난수가 다르면
// 이겨도 확률이 내려가는 것처럼 보이는 무작위 오차가 생깁니다.
// (시뮬레이션 번호, 고유 대진 ID)마다 독립된 난수열을 만들어 쓰면, 결과를 고정한 경기 말고는
// 모든 경기가 기준 시뮬레이션과 똑같이 나와서 그 오차가 사라집니다.
function mcMulberry32(a) {
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function mcMixSeed(base, sim, fixtureKey) {
  let h = (base ^ Math.imul(sim + 1, 0x9E3779B1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B) >>> 0;
  h = (h ^ Math.imul(fixtureKey + 1, 0xC2B2AE35)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0x27D4EB2F) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
// 문자열 → 32비트 정수 (FNV-1a)
function mcHashString(str) {
  let h = 0x811C9DC5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

// 일정 재편성은 대진 ID 집합을 바꾸지 않으므로 공통 난수 기준도 유지합니다.
function mcFixtureBaseSeed(baseStats, fixtureIds) {
  const stats = Object.keys(baseStats).sort().map(id => [id, baseStats[id]]);
  return mcHashString(JSON.stringify(stats) + '|' + JSON.stringify(fixtureIds.slice().sort()));
}

// ============================================================
// 홈/원정 득점 배율 (동적 계산)
// ------------------------------------------------------------
// 예전에는 특정 시점(44경기)의 실측 평균을 상수로 그대로 박아뒀었습니다.
// 문제는 시즌이 진행되면서 경기가 더 쌓여도(지금은 이미 그보다 많은 경기가
// 진행됨) 이 값이 자동으로 갱신되지 않고, 누군가 수동으로 다시 계산해서
// 코드를 고쳐줘야만 최신화된다는 점이었습니다.
//
// 이제는 collectPlayedMatches()로 "지금까지 실제로 끝난 모든 경기"의 평균
// 홈/원정 득점을 매번 다시 계산합니다. 다만 시즌 초반처럼 표본이 적을 때
// 소수 경기의 우연한 결과에 비율이 과도하게 휘둘리지 않도록, 다른 곳
// (shrinkTeamIndex 등)과 동일한 축소추정(shrinkage) 방식으로 "일반적인
// 축구 리그 평균(홈 1.3배 / 원정 0.7배)" 쪽과 섞어씁니다. 경기 수가
// 늘어날수록 이 리그 고유의 실측 비율 쪽으로 자연스럽게 수렴합니다.
// ============================================================
const HOME_AWAY_BASELINE_PRIOR_HOME = 1.3;  // "일반적인 축구 리그" 홈 득점 배율(참고 기준선)
const HOME_AWAY_BASELINE_PRIOR_AWAY = 0.7;  // 위와 대응하는 원정 배율(둘의 합은 항상 2로 유지)
const HOME_AWAY_BASELINE_PRIOR_WEIGHT = 30; // 리그 평균 쪽에 실어주는 "가상 경기 수"
const HOME_AWAY_BASELINE_MIN = 1.0; // 홈 배율 하한(홈 어드밴티지가 역전되지는 않는다고 가정)
const HOME_AWAY_BASELINE_MAX = 1.8; // 홈 배율 상한(극단적인 쏠림 방지 안전장치)

// 실제 끝난 경기들의 평균 홈/원정 득점을 리그 평균(=1.0) 대비 비율로 환산한 뒤,
// 표본 수(n)에 비례해 "일반적인 축구 리그" prior와 섞어(축소추정) 반환합니다.
// n=0(개막 전)이면 그대로 prior 비율을 반환합니다.
function computeHomeAwayBaselineRatio(playedMatches = collectPlayedMatches()) {
  // 구장 공유 경기(더비)는 홈/원정 득점 비율을 재는 표본에서 제외합니다(어느 쪽도 원정이 아님).
  const matches = playedMatches.filter(m => !isSharedVenueMatch(m.homeEn, m.awayEn));
  const n = matches.length;

  let rawHomeRatio = HOME_AWAY_BASELINE_PRIOR_HOME;
  let rawAwayRatio = HOME_AWAY_BASELINE_PRIOR_AWAY;
  if (n > 0) {
    let sumHome = 0, sumAway = 0;
    matches.forEach(m => { sumHome += m.homeScore; sumAway += m.awayScore; });
    const avgHomeGoals = sumHome / n;
    const avgAwayGoals = sumAway / n;
    const avgTotal = (avgHomeGoals + avgAwayGoals) / 2; // 팀-경기당 평균 득점(=리그 평균 득점 기준선)
    if (avgTotal > 0) {
      rawHomeRatio = avgHomeGoals / avgTotal;
      rawAwayRatio = avgAwayGoals / avgTotal;
    }
  }

  const blendedHome = (HOME_AWAY_BASELINE_PRIOR_HOME * HOME_AWAY_BASELINE_PRIOR_WEIGHT + rawHomeRatio * n)
    / (HOME_AWAY_BASELINE_PRIOR_WEIGHT + n);
  const clampedHome = Math.min(HOME_AWAY_BASELINE_MAX, Math.max(HOME_AWAY_BASELINE_MIN, blendedHome));
  // 원정 배율은 "홈+원정 배율의 합 = 2"(=리그 평균 득점 기준선 유지)가 되도록 홈 배율에서 역산합니다.
  const clampedAway = 2 - clampedHome;

  return { homeRatio: clampedHome, awayRatio: clampedAway, sampleSize: n };
}

const _homeAwayBaseline = computeHomeAwayBaselineRatio();
const HOME_ADVANTAGE = _homeAwayBaseline.homeRatio;
const AWAY_DISADVANTAGE = _homeAwayBaseline.awayRatio;

// ============================================================
// 팀별 홈/원정 특화 지수를 위한 축소추정(shrinkage) 헬퍼
// ------------------------------------------------------------
// 팀마다 "홈에서 유독 강하다/약하다", "원정에서 유독 약하다/강하다"는 성향이
// 있을 수 있지만, 지금 시즌 표본(팀당 홈/원정 각 3~4경기 수준)으로 팀별
// 지수를 곧이곧대로 계산하면 한두 경기의 우연한 대량득점/실점에 지수가
// 과도하게 흔들립니다. 그래서 관측된 지수를 "리그 평균(=1.0)"과 표본 수에
// 비례해 섞어(축소추정) 쓰고, 최종값도 한 번 더 안전 범위로 clamp합니다.
// - HOME_AWAY_STRENGTH_PRIOR_WEIGHT: 리그 평균 쪽에 실어주는 "가상 경기 수".
//   실제 표본이 이 값보다 훨씬 적으면 리그 평균에 가깝게, 이 값보다 훨씬
//   많이 쌓이면 팀 고유 성향 쪽으로 지수가 이동합니다.
// - HOME_AWAY_STRENGTH_MIN/MAX: 축소추정을 거친 뒤에도 남을 수 있는 극단값을
//   한 번 더 눌러주는 안전장치입니다(AUTO_CORRECTION_MAX_ADJUST와 같은 취지).
// ============================================================
const HOME_AWAY_STRENGTH_PRIOR_WEIGHT = 6;
const HOME_AWAY_STRENGTH_MIN = 0.4;
const HOME_AWAY_STRENGTH_MAX = 2.0;

function shrinkTeamIndex(observedIndex, sampleSize, priorWeight) {
  const n = sampleSize || 0;
  const blended = (1 * priorWeight + observedIndex * n) / (priorWeight + n);
  return Math.min(HOME_AWAY_STRENGTH_MAX, Math.max(HOME_AWAY_STRENGTH_MIN, blended));
}

// ============================================================
// AI 예측 자동 보정 (Auto-Correction) — 리그 전역 + 팀별(Local) 맞춤형
// ------------------------------------------------------------
// AI 예측 성적표(computeAiPredictionTrackRecord)가 쌓아온 "기대 득점 vs 실제 득점"
// 오차 패턴을 살펴서, 앞으로 열릴 경기 예측(predictSingleMatch, runMonteCarloSimulation)에
// 자동으로 반영합니다. 예를 들어 실제 홈 득점이 모델 기대치보다 계속 높게 나오는
// 패턴이 있으면 보정 계수가 1보다 커지면서 다음 예측의 홈 기대 득점을 그만큼
// 끌어올립니다. 반대로 실제 득점이 모델보다 낮았다면 계수는 1보다 작아집니다.
//
// 팀마다 "모델이 못 잡아내는" 결정력 편차가 있을 수 있습니다(예: 공격/수비
// 지수는 정상인데 유독 골 결정력이 좋거나 나쁜 팀). 그래서 오차 누적치를
// 리그 전역(global) 하나로만 뭉뚱그리지 않고, 팀별(홈에서 넣은 골 vs 원정에서
// 넣은 골을 각각)로 따로 추적합니다. 다만 팀별 표본은 리그 전역보다 훨씬
// 작기 때문에(한 팀이 홈에서 뛴 경기 수는 전체 경기 수의 1/(팀 수)에 불과),
// 팀별 관측치를 곧이곧대로 쓰면 몇 경기의 튀는 결과에 쉽게 휘둘립니다.
// 그래서 팀별 강도 지수(computeTeamHomeAwayStrengths)에 쓰는 것과 같은
// 축소추정(shrinkage) 방식을 그대로 재사용해서, 팀별 관측치를 "리그 전역
// 보정 계수" 쪽으로 끌어당깁니다 — 표본이 적은 팀은 전역값에 가깝게,
// 표본이 쌓인 팀은 자기 고유의 보정값 쪽으로 이동합니다.
//
// - 리그 전역 표본이 AUTO_CORRECTION_MIN_SAMPLES 경기 미만이면 보정 자체를
//   켜지 않습니다(초반 몇 경기만으로는 전역이든 팀별이든 우연한 이상치에
//   흔들리기 쉬워서요). 전역이 꺼져 있으면 팀별 보정도 함께 꺼집니다.
// - 보정 폭은 ±AUTO_CORRECTION_MAX_ADJUST 로 제한합니다(전역/팀별 모두 동일한
//   상한을 적용해서, 한두 경기의 튀는 결과로 모델이 과도하게 휘둘리지
//   않도록 하는 안전장치입니다).
// - TEAM_CORRECTION_PRIOR_WEIGHT는 "전역 보정 계수" 쪽에 실어주는 가상 경기
//   수입니다. 팀별 표본(n)이 이 값보다 한참 적으면 사실상 전역값을 쓰고,
//   많이 쌓이면 팀 고유 값 쪽으로 수렴합니다.
// - computeAiPredictionTrackRecord는 각 라운드를 예측할 때 그 라운드 '직전'까지
//   쌓인 오차만으로 전역/팀별 보정 계수를 다시 계산(walk-forward)하므로,
//   트랙레코드 표에 나오는 "보정 적용 시" 성적도 미래 결과를 미리 들여다보지
//   않은 정직한 백테스트입니다.
// ============================================================
const AUTO_CORRECTION_MIN_SAMPLES = 8;
const AUTO_CORRECTION_MAX_ADJUST = 0.2; // ±20%
const TEAM_CORRECTION_PRIOR_WEIGHT = 10; // 팀별 보정이 전역값으로 축소추정될 때 쓰는 가상 경기 수

function clampCorrectionFactor(factor) {
  return Math.min(1 + AUTO_CORRECTION_MAX_ADJUST, Math.max(1 - AUTO_CORRECTION_MAX_ADJUST, factor));
}

// totals: { expHome, actHome, expAway, actAway, n } 형태로, 지금까지 쌓인
// "모델 기대 득점 합"과 "실제 득점 합"을 담습니다. n은 집계에 포함된 경기 수입니다
// (개막 라운드처럼 양 팀 다 이전 데이터가 없던 경기는 애초에 집계에서 제외됩니다).
// 리그 "전역" 보정 계수 — 팀별 보정의 기준(prior)으로도 재사용됩니다.
function computeCorrectionFromTotals(totals) {
  const n = totals ? totals.n : 0;
  if (!totals || n < AUTO_CORRECTION_MIN_SAMPLES) {
    return { homeFactor: 1, awayFactor: 1, n, active: false };
  }
  const rawHomeFactor = totals.expHome > 0 ? totals.actHome / totals.expHome : 1;
  const rawAwayFactor = totals.expAway > 0 ? totals.actAway / totals.expAway : 1;
  return {
    homeFactor: clampCorrectionFactor(rawHomeFactor),
    awayFactor: clampCorrectionFactor(rawAwayFactor),
    n, active: true
  };
}

// sub: { exp, act, n } 형태로, 특정 팀이 "홈에서" 또는 "원정에서" 넣은 골에
// 한정된 기대 득점 합/실제 득점 합입니다. priorFactor는 이 팀의 표본이
// 부족할 때 대신 쓸 리그 전역 보정 계수입니다. shrinkTeamIndex와 동일한
// 축소추정 공식을 그대로 씁니다: 표본(n)이 TEAM_CORRECTION_PRIOR_WEIGHT보다
// 작으면 priorFactor 쪽으로, 크면 관측치(rawObs) 쪽으로 수렴합니다.
function computeTeamCorrectionFactor(sub, priorFactor) {
  const n = sub ? sub.n : 0;
  const rawObs = (sub && sub.exp > 0) ? sub.act / sub.exp : priorFactor;
  const blended = (priorFactor * TEAM_CORRECTION_PRIOR_WEIGHT + rawObs * n) / (TEAM_CORRECTION_PRIOR_WEIGHT + n);
  return { factor: clampCorrectionFactor(blended), n };
}

// ============================================================
// 자동 보정 — 방향성(절편) 보정 방식 (Additive Correction)
// ------------------------------------------------------------
// 위 비율 보정(actHome/expHome을 곱함)은 "오차가 기대득점에 비례해서
// 커진다"고 가정합니다. 하지만 모델이 매번 "몇 골씩 일정하게" 과소/과대
// 평가하는 편향(오차가 기대득점 크기와 무관하게 일정한 양)일 수도 있습니다.
// 이 블록은 그런 경우를 잡기 위해 "곱하기" 대신 "더하기"로 보정합니다.
// - 비율 보정과 똑같이 리그 전역 오차 평균을 구하고, 팀별로는 같은
//   축소추정(shrinkage) 공식을 그대로 재사용합니다(파라미터 1개짜리
//   추정이라 비율 보정과 안정성이 비슷합니다 — 기울기까지 함께 추정하는
//   전체 선형회귀는 표본이 작은 이 리그 규모엔 과적합 위험이 커서 쓰지
//   않습니다).
// - 보정 없는 기본 모델, 비율, 덧셈, 비율과 저득점 보정을 포함한 후보 중
//   실제로 쓸 모델은 walk-forward 백테스트 성적으로 선택합니다.
// ============================================================
const TEAM_CORRECTION_ADDITIVE_MAX_ADJUST = 0.4; // ±0.4골 상한(비율 보정의 ±20%가 이 리그의 일반적인 기대득점(1~2골) 구간에서 갖는 크기와 비슷한 스케일)

function clampAdditiveCorrection(offset) {
  return Math.min(TEAM_CORRECTION_ADDITIVE_MAX_ADJUST, Math.max(-TEAM_CORRECTION_ADDITIVE_MAX_ADJUST, offset));
}

// totals: computeCorrectionFromTotals와 동일한 { expHome, actHome, expAway, actAway, n } 형태.
function computeCorrectionFromTotalsAdditive(totals) {
  const n = totals ? totals.n : 0;
  if (!totals || n < AUTO_CORRECTION_MIN_SAMPLES) {
    return { homeOffset: 0, awayOffset: 0, n, active: false };
  }
  const rawHomeOffset = (totals.actHome - totals.expHome) / n;
  const rawAwayOffset = (totals.actAway - totals.expAway) / n;
  return {
    homeOffset: clampAdditiveCorrection(rawHomeOffset),
    awayOffset: clampAdditiveCorrection(rawAwayOffset),
    n, active: true
  };
}

// sub: computeTeamCorrectionFactor와 동일한 { exp, act, n } 형태. priorOffset은
// 표본이 부족한 팀이 대신 쓸 리그 전역 절편 보정값입니다.
function computeTeamCorrectionOffsetAdditive(sub, priorOffset) {
  const n = sub ? sub.n : 0;
  const rawObs = (sub && sub.n > 0) ? (sub.act - sub.exp) / sub.n : priorOffset;
  const blended = (priorOffset * TEAM_CORRECTION_PRIOR_WEIGHT + rawObs * n) / (TEAM_CORRECTION_PRIOR_WEIGHT + n);
  return { offset: clampAdditiveCorrection(blended), n };
}

// 비율/절편 보정을 한 곳에서 적용하는 헬퍼. mode가 'additive'가 아니면
// (기본값 'ratio', 혹은 명시적 off) 기존과 동일하게 곱셈으로 처리합니다.
// 절편 보정 시 기대득점이 0 이하로 내려가지 않도록 바닥(0.05)을 둡니다
// (포아송 분포는 λ>0이어야 함).
function applyGoalCorrection(expectedGoals, mode, factor, offset) {
  if (mode === 'additive') return Math.max(0.05, expectedGoals + (offset || 0));
  return expectedGoals * (factor != null ? factor : 1);
}

// 지금 시점까지 쌓인 전체 경기 결과를 기준으로, 이번 매치업(homeEn 대 awayEn)에
// 적용할 "현재" 자동 보정 계수를 반환합니다. predictSingleMatch /
// runMonteCarloSimulation처럼 앞으로 열릴 경기를 예측할 때 씁니다.
// homeEn/awayEn을 생략하면 리그 전역 보정 계수만 반환합니다(하위호환용).
// (computeAiPredictionTrackRecord가 라운드별로 walk-forward 계산을 하면서 얻은
// 최신 누적치를 그대로 재사용합니다.)
//
// precomputedTrack: computeAiPredictionTrackRecord()가 이미 비용이 큰 함수라서,
// 호출부가 같은 예측 안에서 getDCRho()와 함께 두 번 다시 돌리지 않도록 이미
// 계산해둔 track을 넘겨받을 수 있게 합니다(runMonteCarloSimulation, predictSingleMatch가
// 이렇게 씁니다). 생략하면 이 함수가 직접 한 번 계산합니다(하위호환용).
function getAutoCorrectionFactors(homeEn, awayEn, precomputedTrack, variantMode) {
  if (!precomputedTrack && typeof computeAiPredictionTrackRecord !== 'function') {
    return { mode: 'ratio', homeFactor: 1, awayFactor: 1, homeOffset: 0, awayOffset: 0, n: 0, active: false };
  }
  const track = precomputedTrack || computeAiPredictionTrackRecord();
  const mode = variantMode || track.correctionModeUsed;
  if (mode === 'off') {
    return { mode, homeFactor: 1, awayFactor: 1, homeOffset: 0, awayOffset: 0, n: track.currentCorrection.n, active: false };
  }

  if (mode === 'additive') {
    const global = track.currentAdditiveCorrection || { homeOffset: 0, awayOffset: 0, n: 0, active: false };
    if (!global.active || !homeEn || !awayEn) {
      return { mode: 'additive', homeFactor: 1, awayFactor: 1, homeOffset: global.homeOffset, awayOffset: global.awayOffset, n: global.n, active: global.active };
    }
    const teamCorrections = track.currentTeamAdditiveCorrections || {};
    const homeTeam = teamCorrections[homeEn];
    const awayTeam = teamCorrections[awayEn];
    return {
      mode: 'additive',
      homeFactor: 1, awayFactor: 1,
      homeOffset: homeTeam ? homeTeam.homeOffset : global.homeOffset,
      awayOffset: awayTeam ? awayTeam.awayOffset : global.awayOffset,
      n: global.n,
      active: true,
      homeTeamSample: homeTeam ? homeTeam.homeN : 0,
      awayTeamSample: awayTeam ? awayTeam.awayN : 0
    };
  }

  // 기본(mode === 'ratio'): 기존 비율 보정 그대로.
  const global = track.currentCorrection || { homeFactor: 1, awayFactor: 1, n: 0, active: false };
  if (!global.active || !homeEn || !awayEn) {
    return { mode: 'ratio', homeFactor: global.homeFactor, awayFactor: global.awayFactor, homeOffset: 0, awayOffset: 0, n: global.n, active: global.active };
  }

  const teamCorrections = track.currentTeamCorrections || {};
  const homeTeam = teamCorrections[homeEn];
  const awayTeam = teamCorrections[awayEn];
  return {
    mode: 'ratio',
    homeFactor: homeTeam ? homeTeam.homeFactor : global.homeFactor,
    awayFactor: awayTeam ? awayTeam.awayFactor : global.awayFactor,
    homeOffset: 0, awayOffset: 0,
    n: global.n,
    active: true,
    homeTeamSample: homeTeam ? homeTeam.homeN : 0,
    awayTeamSample: awayTeam ? awayTeam.awayN : 0
  };
}

function getFixtureCorrectionFactors(homeEn, awayEn, track, mode) {
  if (!isSharedVenueMatch(homeEn, awayEn)) return getAutoCorrectionFactors(homeEn, awayEn, track, mode);
  // 공유 구장에서는 명목상 홈·원정 순서에 따라 자동 보정이 바뀌지 않게 합니다.
  const calibration = getAutoCorrectionFactors(null, null, track, mode);
  const factor = (calibration.homeFactor + calibration.awayFactor) / 2;
  const offset = (calibration.homeOffset + calibration.awayOffset) / 2;
  return { ...calibration, homeFactor: factor, awayFactor: factor, homeOffset: offset, awayOffset: offset };
}

// ============================================================
// Dixon-Coles 저득점 보정 (ρ, rho)
// ------------------------------------------------------------
// 독립 포아송 모델은 실제 축구 데이터보다 0-0/1-0/0-1/1-1 같은 저득점
// 스코어를 과소·과대평가하는 경향이 있다고 알려져 있습니다(Dixon & Coles,
// 1997). 텍스트북에 흔히 나오는 ρ=-0.1 같은 고정값을 그대로 쓰는 대신,
// 이 리그 자체의 실제 결과로 MLE(최대우도추정)를 돌려서 ρ를 구합니다.
//
// - AUTO_CORRECTION과 동일한 안전장치를 그대로 재사용합니다:
//   표본이 DC_RHO_MIN_SAMPLES 미만이면 ρ=0(보정 없음)이고, 추정치는
//   ±DC_RHO_MAX_ABS 범위로 clamp됩니다(극단적인 과적합 방지).
// - computeAiPredictionTrackRecord가 각 라운드를 예측할 때 그 라운드
//   '직전'까지 쌓인 결과만으로 ρ를 다시 추정(walk-forward)하므로,
//   트랙레코드의 "DC 적용 시" 성적도 미래를 들여다보지 않은 백테스트입니다.
// ============================================================
const DC_RHO_MIN_SAMPLES = AUTO_CORRECTION_MIN_SAMPLES; // 재사용: 자동 보정과 같은 최소 표본 기준
const DC_RHO_MAX_ABS = 0.5; // 안전장치: 실제 축구 리그의 ρ는 보통 ±0.2 안팎이라 넉넉히 잡은 상한

// Dixon-Coles τ(tau) 조정항. (0,0)/(1,0)/(0,1)/(1,1) 네 스코어에만 영향을 주고,
// 그 외 스코어는 독립 포아송 그대로(τ=1)입니다. lambda/mu는 해당 경기의 홈/원정
// 기대 득점입니다.
function tauDC(x, y, lambda, mu, rho) {
  if (x === 0 && y === 0) return 1 - (lambda * mu * rho);
  if (x === 0 && y === 1) return 1 + (lambda * rho);
  if (x === 1 && y === 0) return 1 + (mu * rho);
  if (x === 1 && y === 1) return 1 - rho;
  return 1;
}

// matches: [{ x, y, lambda, mu }, ...] 형태의 실제 경기 결과 + 그 시점 모델의
// 기대 득점. τ가 1이 아닌 네 스코어만 ρ에 영향을 받으므로, 그 외 경기는
// log(1)=0으로 우도에 기여하지 않습니다(하지만 표본 수 판단에는 전체 경기가 쓰입니다).
function dcLogLikelihood(rho, matches) {
  let ll = 0;
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const tau = tauDC(m.x, m.y, m.lambda, m.mu, rho);
    if (tau <= 0) return -Infinity; // 확률이 음수가 되는 ρ는 애초에 불가능한 영역
    ll += Math.log(tau);
  }
  return ll;
}

// coarse-to-fine 격자 탐색으로 로그우도를 최대화하는 ρ를 찾습니다.
// ρ가 영향을 주는 항이 네 스코어뿐이라 우도함수가 매끄러워서, 격자 탐색만으로도
// (경사법 없이) 안정적으로 전역 최적해 근처를 찾을 수 있습니다.
function estimateDixonColesRho(matches) {
  if (!matches || !matches.length) return 0;
  let lo = -DC_RHO_MAX_ABS, hi = DC_RHO_MAX_ABS;
  let bestRho = 0, bestLL = dcLogLikelihood(0, matches);
  const STEPS = 40;
  for (let pass = 0; pass < 5; pass++) {
    for (let i = 0; i <= STEPS; i++) {
      const rho = lo + (hi - lo) * (i / STEPS);
      const ll = dcLogLikelihood(rho, matches);
      if (ll > bestLL) { bestLL = ll; bestRho = rho; }
    }
    const span = (hi - lo) / STEPS;
    lo = Math.max(-DC_RHO_MAX_ABS, bestRho - span);
    hi = Math.min(DC_RHO_MAX_ABS, bestRho + span);
  }
  return bestRho;
}

// 지금 시점까지 쌓인 전체 경기 결과 기준의 "현재" Dixon-Coles ρ를 반환합니다.
// getAutoCorrectionFactors()와 동일한 패턴 — computeAiPredictionTrackRecord가
// walk-forward로 계산해둔 최신 값을 그대로 재사용합니다.
//
// precomputedTrack: getAutoCorrectionFactors()와 동일한 이유로, 이미 계산된
// track을 넘겨받으면 computeAiPredictionTrackRecord()를 다시 돌리지 않습니다.
// 생략하면 이 함수가 직접 한 번 계산합니다(하위호환용).
function getDCRho(precomputedTrack) {
  if (!precomputedTrack && typeof computeAiPredictionTrackRecord !== 'function') {
    return { rho: 0, n: 0, active: false };
  }
  const track = precomputedTrack || computeAiPredictionTrackRecord();
  return {
    rho: track.currentDCRho || 0,
    n: track.currentDCSampleSize || 0,
    active: !!track.currentDCActive
  };
}

// 몬테카를로 시뮬레이션에서 ρ가 활성화된 경우 사용하는 스코어 샘플러입니다.
// poissonRandom을 홈/원정에 각각 독립적으로 돌리는 기본 방식과 달리, τ로
// 조정된 결합확률 격자에서 직접 (홈골, 원정골) 쌍을 뽑아 저득점 스코어 간
// 상관관계를 시뮬레이션에도 반영합니다. ρ=0이면 결과 분포가 독립 샘플링과
// 동일하므로, 이 함수는 ρ가 실제로 적용될 때만 사용됩니다.
function buildDixonColesSampler(expectedHomeGoals, expectedAwayGoals, rho) {
  const { grid } = computePoissonGrid(expectedHomeGoals, expectedAwayGoals, undefined, rho);
  let acc = 0;
  const cumP = grid.map(cell => acc += cell.p);
  return rand => {
    const r = rand() * acc;
    let low = 0, high = cumP.length - 1;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (cumP[middle] > r) high = middle;
      else low = middle + 1;
    }
    return grid[low];
  };
}

// ============================================================
// 팀별 홈/원정 스플릿 (computeHomeAwaySplit) 계산
// ------------------------------------------------------------
// roundsData(확정된 라운드)를 훑어서 특정 팀의 홈 성적과 원정 성적을
// 각각 승/무/패·득실·승점으로 나눠 계산합니다.
// 여기에 더해, 몬테카를로 시뮬레이션(runMonteCarloSimulation)에서 쓰는
// 것과 동일한 HOME_ADVANTAGE/AWAY_DISADVANTAGE 배율과 computeTeamStrengths
// 로직을 그대로 재사용해서, "평균적인 팀"을 상대할 때의 홈/원정 기대 득점도
// 함께 계산해 실제 득점과 비교할 수 있게 해줍니다.
// ============================================================
function computeHomeAwaySplit(nameEn, nameKo) {
  function emptySide() {
    return { played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0 };
  }
  const home = emptySide();
  const away = emptySide();

  // computeFormGuide와 동일하게, 아직 라운드가 안 끝나 scheduledRounds에 남아있어도
  // 스코어가 채워진 경기는 함께 집계합니다.
  const roundKeysSorted = Object.keys(roundsData).sort((a, b) => {
    return parseInt(a.replace('round', ''), 10) - parseInt(b.replace('round', ''), 10);
  });
  const scheduledKeysSorted = Object.keys(scheduledRounds || {})
    .filter(k => !roundsData[k])
    .sort((a, b) => parseInt(a.replace('round', ''), 10) - parseInt(b.replace('round', ''), 10));
  const allKeysSorted = [...roundKeysSorted, ...scheduledKeysSorted];

  allKeysSorted.forEach(roundKey => {
    const matches = roundsData[roundKey] || (scheduledRounds && scheduledRounds[roundKey]) || [];
    matches.forEach(m => {
      if (m.byeKo || m.byeEn) return;
      if (typeof m.homeScore !== 'number' || typeof m.awayScore !== 'number') return;
      const isHome = m.homeEn === nameEn || m.homeKo === nameKo;
      const isAway = m.awayEn === nameEn || m.awayKo === nameKo;
      if (isHome) {
        home.played++;
        home.goalsFor += m.homeScore;
        home.goalsAgainst += m.awayScore;
        if (m.homeScore > m.awayScore) home.won++;
        else if (m.homeScore < m.awayScore) home.lost++;
        else home.drawn++;
      } else if (isAway) {
        away.played++;
        away.goalsFor += m.awayScore;
        away.goalsAgainst += m.homeScore;
        if (m.awayScore > m.homeScore) away.won++;
        else if (m.awayScore < m.homeScore) away.lost++;
        else away.drawn++;
      }
    });
  });

  [home, away].forEach(side => {
    side.points = side.won * 3 + side.drawn;
    side.ppg = side.played > 0 ? side.points / side.played : 0;
    side.gpg = side.played > 0 ? side.goalsFor / side.played : 0;
    side.gapg = side.played > 0 ? side.goalsAgainst / side.played : 0;
    side.gd = side.goalsFor - side.goalsAgainst;
  });

  // 몬테카를로와 동일한 로직(리그 평균 득점 × 공격/수비 지수 × 홈/원정 배율)으로
  // '평균적인 상대(공격/수비 지수 1.0)'를 만났을 때의 기대 득점을 계산합니다.
  const { strengths, leagueAvgGoals } = computeTeamStrengths();
  const myStrength = strengths[nameEn] || { attack: 1, defense: 1 };
  const expectedHomeGoals = leagueAvgGoals * myStrength.attack * HOME_ADVANTAGE;
  const expectedAwayGoals = leagueAvgGoals * myStrength.attack * AWAY_DISADVANTAGE;

  return {
    home, away,
    expectedHomeGoals, expectedAwayGoals,
    homeAdvantageMultiplier: HOME_ADVANTAGE,
    awayDisadvantageMultiplier: AWAY_DISADVANTAGE
  };
}

// ============================================================
// 상대 전력(Strength of Schedule) 반영 — 반복 연산(Iterative Fitting)
// ------------------------------------------------------------
// 기존 방식("우리 팀 평균 득점 ÷ 리그 평균 득점")은 압도적 1위를 상대로
// 넣은 1골과 꼴찌를 상대로 넣은 1골을 똑같이 취급합니다. 이 함수는 그 대신
// 축구 통계학에서 흔히 쓰는 Maher(1982)/Dixon-Coles류 모델처럼, "득점 =
// 리그 평균 × 내 공격력 × 상대 수비력"이라는 관계식을 만족하는 공격력/
// 수비력 지수를 반복 연산(iterative fitting, 일종의 좌표하강/IPF)으로
// 동시에(joint) 추정합니다.
//
// 원리(각 반복마다 4단계를 순서대로 갱신):
//   1) homeAttack_i  = (i가 홈에서 넣은 골의 합) / Σ(homeBaseline × 그 상대의 awayDefense)
//   2) awayDefense_j = (j가 원정에서 내준 골의 합) / Σ(homeBaseline × 그 상대의 homeAttack)
//   3) awayAttack_j  = (j가 원정에서 넣은 골의 합) / Σ(awayBaseline × 그 상대의 homeDefense)
//   4) homeDefense_i = (i가 홈에서 내준 골의 합) / Σ(awayBaseline × 그 상대의 awayAttack)
// 매 단계 뒤 지수 평균이 1.0이 되도록 정규화(normalize)해서 공격력↔수비력
// 사이의 눈금(scale)이 서로를 향해 발산하지 않게 고정합니다. 이걸 여러 번
// 반복하면, 강팀을 상대로 넣은 골은 그 상대의 (아직 낮게 잡혀있던) 수비력을
// 끌어올리고, 그 결과 다음 반복에서 내 공격력 추정치도 더 높게 잡히는 식으로
// "누구를 상대했는지"가 자연스럽게 지수에 녹아듭니다.
//
// - ITERATIVE_STRENGTH_RAW_MIN/MAX: 표본이 극히 적은 팀(1~2경기)에서 반복
//   연산이 튀지 않도록 매 반복마다 걸어두는 안전 클램프입니다. 최종적으로는
//   호출부에서 shrinkTeamIndex()를 한 번 더 씌워 리그 평균 쪽으로 축소추정합니다.
// - 리그 전체 매치업 정보(누가 누구를 상대했는지)가 없으면(=경기가 아직 없으면)
//   모든 지수가 1(=리그 평균)로 유지됩니다.
// ============================================================
const ITERATIVE_STRENGTH_ITERATIONS = 20;
const ITERATIVE_STRENGTH_RAW_MIN = 0.15;
const ITERATIVE_STRENGTH_RAW_MAX = 4;

// 지금까지 끝난 모든 경기를 { homeEn, awayEn, homeScore, awayScore } 목록으로 모읍니다.
// (roundsData의 확정 라운드 + scheduledRounds에 스코어만 먼저 채워진 경기까지 포함)
// ===== 홈구장 공유 경기(더비) 판별 =====
// 두 팀의 현재 홈구장 좌표(leagueData[].venue)가 같으면 "구장 공유 경기"입니다
// (예: 치바비 리얼 스타즈 vs 루베 마스터즈 — 둘 다 치바비 그라운드 사용).
// 팀 이름을 하드코딩하지 않고 좌표로 자동 판별하므로, 나중에 다른 팀이 구장을
// 공유하게 돼도 이 함수는 고칠 필요가 없습니다.
// 이런 경기는 어느 쪽도 "원정"을 간 것이 아니므로, 홈/원정 지수 추정에서는
// 양 팀 모두 "홈 경기" 1경기로 셉니다(원정 경기 수는 1경기 줄어듭니다).
function isSharedVenueMatch(homeEn, awayEn) {
  if (typeof leagueData === 'undefined') return false;
  const a = leagueData.find(t => t.nameEn === homeEn);
  const b = leagueData.find(t => t.nameEn === awayEn);
  if (!a || !b || !a.venue || !b.venue) return false;
  return Number.isFinite(a.venue.lat) && Number.isFinite(a.venue.lng) &&
    a.venue.lat === b.venue.lat && a.venue.lng === b.venue.lng;
}

function compareMatchKickoff(a, b) {
  return (a.kickoffDate || '').localeCompare(b.kickoffDate || '') ||
    (a.kickoffTime || '').localeCompare(b.kickoffTime || '');
}

function collectPlayedMatches() {
  const matches = new Map();
  const fixtureIds = new Map();
  const completed = [];
  for (const source of [scheduledRounds, roundsData]) {
    for (const [roundKey, fixtures] of Object.entries(source || {})) {
      for (const match of fixtures) {
        if (match.byeKo || match.byeEn || match.postponed || match.movedToWeek || match.cancelled || match.canceled) continue;
        if (!match.homeEn || !match.awayEn) continue;
        if (![match.homeScore, match.awayScore].every(score => Number.isInteger(score) && score >= 0)) continue;
        const pair = JSON.stringify([match.homeEn, match.awayEn]);
        completed.push({ match, roundKey, pair });
        if (match.fixtureId) {
          if (!fixtureIds.has(pair)) fixtureIds.set(pair, new Set());
          fixtureIds.get(pair).add(match.fixtureId);
        }
      }
    }
  }
  for (const { match, roundKey, pair } of completed) {
    const ids = fixtureIds.get(pair);
    const id = match.fixtureId || (ids?.size === 1 ? ids.values().next().value : null);
    const key = id ? 'id:' + id : 'pair:' + pair;
    const previous = matches.get(key);
    const sameRound = previous?.roundKey === roundKey ? previous : null;
    const kickoffDate = match.kickoffDate || sameRound?.kickoffDate;
    // 완료 라운드 기록이 먼저 입력된 예정표의 결과를 덮어씁니다.
    matches.set(key, {
      ...match,
      roundKey,
      fixtureId: id || match.fixtureId,
      kickoffDate,
      kickoffTime: match.kickoffTime || (sameRound?.kickoffDate === kickoffDate ? sameRound?.kickoffTime : undefined)
    });
  }
  return Array.from(matches.values()).sort((a, b) => Number(a.roundKey.replace('round', '')) - Number(b.roundKey.replace('round', '')));
}

function collectPredictionMatches(officialMatches = collectPlayedMatches()) {
  // 몰수는 공식 순위에는 반영하고, 전력과 예측 성능 산정에서는 제외합니다.
  return officialMatches.filter(m => !m.forfeit).sort(compareMatchKickoff);
}

// matches: collectPlayedMatches()와 같은 형태의 경기 목록(또는 walk-forward에서
// 그 시점까지만 잘라낸 부분집합). teamNames: 지수를 구할 모든 팀의 nameEn 배열.
// homeBaseline/awayBaseline: 리그 평균 홈/원정 득점(computeTeamHomeAwayStrengths와
// 동일한 기준선). 반환값은 팀별 { homeAttack, homeDefense, awayAttack, awayDefense,
// homePlayed, awayPlayed } — 아직 축소추정(shrinkTeamIndex)을 거치지 않은 "관측"
// 원값(raw)입니다. 호출부에서 표본 수에 맞춰 리그 평균 쪽으로 한 번 더 당겨써야 합니다.
function computeIterativeStrengthEstimates(matches, teamNames, homeBaseline, awayBaseline) {
  const homeAttack = {}, homeDefense = {}, awayAttack = {}, awayDefense = {};
  const homePlayed = {}, awayPlayed = {};
  teamNames.forEach(n => {
    homeAttack[n] = 1; homeDefense[n] = 1; awayAttack[n] = 1; awayDefense[n] = 1;
    homePlayed[n] = 0; awayPlayed[n] = 0;
  });

  // 경기 하나를 "팀 시점의 관측(obs)" 두 개로 풀어서 다룹니다.
  //   venue    : 그 팀이 득점/실점한 장소 유형('home' | 'away')
  //   oppVenue : 상대 팀이 그 경기에서 서 있던 장소 유형 — 상대의 어떤 지수를 쓸지 결정
  // 일반 경기는 (홈팀: home/상대 away), (원정팀: away/상대 home)로 기존과 완전히 같습니다.
  // 구장 공유 경기(isSharedVenueMatch)는 양 팀 모두 자기 홈구장에서 뛴 것으로 보아
  // (둘 다 home/상대도 home) 홈 경기 1경기씩으로만 셉니다 — 원정 경기는 세지 않습니다.
  const obs = [];
  matches.forEach(m => {
    if (homePlayed[m.homeEn] === undefined || awayPlayed[m.awayEn] === undefined) return;
    if (isSharedVenueMatch(m.homeEn, m.awayEn)) {
      obs.push({ team: m.homeEn, opp: m.awayEn, gf: m.homeScore, ga: m.awayScore, venue: 'home', oppVenue: 'home' });
      obs.push({ team: m.awayEn, opp: m.homeEn, gf: m.awayScore, ga: m.homeScore, venue: 'home', oppVenue: 'home' });
    } else {
      obs.push({ team: m.homeEn, opp: m.awayEn, gf: m.homeScore, ga: m.awayScore, venue: 'home', oppVenue: 'away' });
      obs.push({ team: m.awayEn, opp: m.homeEn, gf: m.awayScore, ga: m.homeScore, venue: 'away', oppVenue: 'home' });
    }
  });
  const homeObs = obs.filter(o => o.venue === 'home');
  const awayObs = obs.filter(o => o.venue === 'away');
  homeObs.forEach(o => { homePlayed[o.team] += 1; });
  awayObs.forEach(o => { awayPlayed[o.team] += 1; });

  function clampRaw(v) {
    return Math.min(ITERATIVE_STRENGTH_RAW_MAX, Math.max(ITERATIVE_STRENGTH_RAW_MIN, v));
  }
  function normalize(obj) {
    const vals = teamNames.map(n => obj[n]);
    const m = vals.reduce((s, v) => s + v, 0) / (vals.length || 1);
    if (m > 0) teamNames.forEach(n => { obj[n] = clampRaw(obj[n] / m); });
  }

  if (obs.length) {
    for (let iter = 0; iter < ITERATIVE_STRENGTH_ITERATIONS; iter++) {
      // 1) homeAttack — "이 팀이 홈에서 넣은 골"을, 상대의 (지금까지 추정된) 수비 지수로 나눔
      //    (상대가 원정이면 awayDefense, 구장 공유 경기처럼 상대도 홈이면 homeDefense)
      const sumGoalsHome = {}, sumExpHome = {};
      teamNames.forEach(n => { sumGoalsHome[n] = 0; sumExpHome[n] = 0; });
      homeObs.forEach(o => {
        const oppDef = o.oppVenue === 'home' ? homeDefense[o.opp] : awayDefense[o.opp];
        sumGoalsHome[o.team] += o.gf;
        sumExpHome[o.team] += homeBaseline * oppDef;
      });
      teamNames.forEach(n => { homeAttack[n] = sumExpHome[n] > 0 ? sumGoalsHome[n] / sumExpHome[n] : 1; });
      normalize(homeAttack);

      // 2) awayDefense — "이 팀이 원정에서 내준 골"을, 그 상대(홈팀)의 (갱신된) homeAttack으로 나눔
      const sumConcededAway = {}, sumExpAwayDef = {};
      teamNames.forEach(n => { sumConcededAway[n] = 0; sumExpAwayDef[n] = 0; });
      awayObs.forEach(o => {
        sumConcededAway[o.team] += o.ga;
        sumExpAwayDef[o.team] += homeBaseline * homeAttack[o.opp];
      });
      teamNames.forEach(n => { awayDefense[n] = sumExpAwayDef[n] > 0 ? sumConcededAway[n] / sumExpAwayDef[n] : 1; });
      normalize(awayDefense);

      // 3) awayAttack — "이 팀이 원정에서 넣은 골"을, 그 상대(홈팀)의 (지금까지 추정된) homeDefense로 나눔
      const sumGoalsAway = {}, sumExpAway = {};
      teamNames.forEach(n => { sumGoalsAway[n] = 0; sumExpAway[n] = 0; });
      awayObs.forEach(o => {
        sumGoalsAway[o.team] += o.gf;
        sumExpAway[o.team] += awayBaseline * homeDefense[o.opp];
      });
      teamNames.forEach(n => { awayAttack[n] = sumExpAway[n] > 0 ? sumGoalsAway[n] / sumExpAway[n] : 1; });
      normalize(awayAttack);

      // 4) homeDefense — "이 팀이 홈에서 내준 골"을, 상대 공격 지수로 나눔
      //    (상대가 원정이면 awayBaseline*awayAttack, 구장 공유 경기처럼 상대도 홈이면 homeBaseline*homeAttack)
      const sumConcededHome = {}, sumExpHomeDef = {};
      teamNames.forEach(n => { sumConcededHome[n] = 0; sumExpHomeDef[n] = 0; });
      homeObs.forEach(o => {
        const oppExp = o.oppVenue === 'home'
          ? homeBaseline * homeAttack[o.opp]
          : awayBaseline * awayAttack[o.opp];
        sumConcededHome[o.team] += o.ga;
        sumExpHomeDef[o.team] += oppExp;
      });
      teamNames.forEach(n => { homeDefense[n] = sumExpHomeDef[n] > 0 ? sumConcededHome[n] / sumExpHomeDef[n] : 1; });
      normalize(homeDefense);
    }
  }

  const result = {};
  teamNames.forEach(n => {
    result[n] = {
      homeAttack: homeAttack[n], homeDefense: homeDefense[n],
      awayAttack: awayAttack[n], awayDefense: awayDefense[n],
      homePlayed: homePlayed[n], awayPlayed: awayPlayed[n]
    };
  });
  return result;
}

// ============================================================
// 팀별 홈/원정 특화 공격·수비 지수 (computeTeamHomeAwayStrengths) 계산
// ------------------------------------------------------------
// computeTeamStrengths()는 홈/원정을 합친 "전체 성적" 기준 공격/수비 지수
// 하나만 계산하고, 거기에 리그 전체에 동일한 HOME_ADVANTAGE/AWAY_DISADVANTAGE를
// 곱하는 방식이었습니다. 이 함수는 그 대신 각 팀의 "홈 경기만" 모아 홈 공격/
// 수비 지수를, "원정 경기만" 모아 원정 공격/수비 지수를 따로 계산해서
// 팀별 홈 강세/원정 약세 같은 성향이 예측에 반영되도록 합니다.
//
// - 지수의 기준선(1.0)은 "리그 평균 홈(또는 원정) 득점"입니다.
//   예: 어떤 팀의 homeAttack이 1.2면, 그 팀은 홈에서 리그 평균 홈팀보다
//   20% 더 득점한다는 뜻입니다.
// - "관측치(raw)"는 이제 단순 평균 비율이 아니라 computeIterativeStrengthEstimates()의
//   반복 연산(상대 전력을 반영한 joint 추정)으로 구합니다 — 강팀 상대 득점은
//   더 높게, 약팀 상대 득점은 더 낮게 쳐줍니다.
// - 그렇게 구한 raw 지수를 shrinkTeamIndex()로 한 번 더 축소추정해서, 표본이
//   적은 팀은 리그 평균(=1.0) 쪽으로, 표본이 쌓인 팀은 자기 고유 성향(반복
//   연산으로 SOS까지 반영된 값) 쪽으로 지수가 이동합니다.
// ============================================================
// ============================================================
// 최근 폼(Recent Form) 보정 — 최근 5경기 득점/실점을 팀별 지수에 반영
// ------------------------------------------------------------
// computeTeamHomeAwayStrengths()의 홈/원정 지수는 "이번 시즌 전체" 경기를
// 똑같은 비중으로 반영합니다(오래된 1경기나 어제 경기나 가중치가 같음).
// 이 블록은 거기에 "최근 흐름"을 살짝 얹어주는 보정 레이어입니다.
// - computeFormGuide()가 이미 만들어주는 recentForm(최근 최대 5경기,
//   홈/원정 합산, 상대 무관하게 실제로 넣고 내준 골 기록)을 그대로 재사용합니다.
// - 팀의 "최근 평균 득점/실점"을 "리그 평균 득점"과 비교해 비율을 구하고,
//   그 비율이 1보다 크면(최근에 더 많이 넣었다/내줬다) 해당 방향으로
//   공격·수비 지수를 살짝 밀어줍니다.
// - RECENT_FORM_MAX_ADJUST로 보정 폭 자체를 좁게 제한하고,
//   RECENT_FORM_WINDOW(5경기)보다 표본이 적으면(시즌 초반) 그 비율만큼
//   영향력도 함께 줄여서, 반짝 대승/대패 한두 경기에 시즌 전체 지수가
//   과도하게 휘둘리지 않도록 합니다.
// - 이 보정은 "현재 시점" 예측(predictSingleMatch, runMonteCarloSimulation)에만
//   적용됩니다. computeAiPredictionTrackRecord의 walk-forward 백테스트는
//   이 함수를 거치지 않는 자체 strengthsFromState()를 쓰므로 영향받지 않습니다.
// ============================================================
const RECENT_FORM_WINDOW = 5;
const RECENT_FORM_MAX_ADJUST = 0.04; // 최근 폼으로 인한 지수 보정 폭 상한 (±4%) — 리그 예측에 대한 최근 5경기 반영 비율을 대폭 낮춤(기존 ±15%)

function clampRecentFormFactor(factor) {
  return Math.min(1 + RECENT_FORM_MAX_ADJUST, Math.max(1 - RECENT_FORM_MAX_ADJUST, factor));
}

// 팀별 { attackFactor, defenseFactor, n }을 반환합니다.
// attackFactor > 1  → 최근 N경기 평균 득점이 리그 평균보다 높음(공격 폼 상승)
// defenseFactor > 1 → 최근 N경기 평균 실점이 리그 평균보다 높음(수비 폼 하락)
function computeRecentFormFactors(leagueAvgGoals, playedMatches = collectPredictionMatches()) {
  const byTeam = Object.fromEntries(leagueData.map(t => [t.nameEn, []]));
  playedMatches.forEach(m => {
    byTeam[m.homeEn]?.push([m.homeScore, m.awayScore]);
    byTeam[m.awayEn]?.push([m.awayScore, m.homeScore]);
  });
  const factors = {};
  leagueData.forEach(t => {
    const recent = byTeam[t.nameEn].slice(-RECENT_FORM_WINDOW);
    const n = recent.length;

    if (!n || !leagueAvgGoals) {
      factors[t.nameEn] = { attackFactor: 1, defenseFactor: 1, n: 0 };
      return;
    }

    const avgFor = recent.reduce((s, m) => s + m[0], 0) / n;
    const avgAgainst = recent.reduce((s, m) => s + m[1], 0) / n;
    const attackRatio = avgFor / leagueAvgGoals;
    const defenseRatio = avgAgainst / leagueAvgGoals;

    // 표본이 RECENT_FORM_WINDOW(5경기)보다 적으면 그 비율만큼만 반영합니다.
    const sampleWeight = Math.min(n, RECENT_FORM_WINDOW) / RECENT_FORM_WINDOW;

    factors[t.nameEn] = {
      attackFactor: clampRecentFormFactor(1 + sampleWeight * (attackRatio - 1)),
      defenseFactor: clampRecentFormFactor(1 + sampleWeight * (defenseRatio - 1)),
      n
    };
  });
  return factors;
}

// 시즌 지수(seasonIndex)에 최근 폼 배율(formFactor)을 얼마나 반영할지(weight, 0~1)
// 정해서 곱해줍니다. weight=1이면 formFactor를 온전히 반영, weight=0이면 최근 폼
// 영향 없이 시즌 지수 그대로입니다. 아래 두 호출부(개별 경기 예측 / 리그 시뮬레이션)가
// 이 weight를 서로 다르게 줘서 "다음 한 경기"와 "남은 시즌 전체"를 구분합니다.
function applyRecentFormWeight(seasonIndex, formFactor, weight) {
  return seasonIndex * (1 + weight * (formFactor - 1));
}

// ------------------------------------------------------------
// 리그 시뮬레이션(runMonteCarloSimulation) 전용: "폼 감쇠(decay)"
// ------------------------------------------------------------
// 개별 경기 예측은 딱 "바로 다음 한 경기"만 보므로 최근 폼을 100% 반영해도
// 괜찮습니다. 하지만 리그 시뮬레이션은 팀당 남은 8~10경기를 한 번에 도는데,
// 최근 폼 배율을 시즌 지수에 고정으로 곱해버리면 "지금의 반짝 호조/부진"이
// 남은 시즌 내내 똑같이 적용되고, 매 경기 조금씩 유리(불리)한 효과가
// 복리처럼 누적되어 최종 순위 확률이 비현실적으로 한쪽으로 쏠립니다.
// (예: ±15%의 작은 배율도 10경기 연속 곱해지면 우승 확률을 몇 배로 튀게 만듦)
//
// 그래서 리그 시뮬레이션에서는 팀별로 "남은 경기 중 몇 번째 경기인지"를 세어,
// 바로 다음 경기는 폼을 100% 반영하고 그 다음부터는 RECENT_FORM_DECAY_PER_MATCH
// 비율로 점점 줄여서(지수 감쇠) 몇 경기 지나면 사실상 순수 시즌 지수로
// 돌아가게 합니다. "최근 폼은 오래가지 않는다"는 상식을 모델에 반영한 것입니다.
// ------------------------------------------------------------
const RECENT_FORM_DECAY_PER_MATCH = 0.55; // 경기 하나 지날 때마다 폼 영향력이 이 비율로 감쇠

// decay^0 + decay^1 + ... + decay^(count-1) 의 평균값(등비수열 평균)을 구합니다.
// "몇 번째 경기인지는 모르지만 count번 중 하나"일 때 기대할 수 있는 평균 감쇠
// 가중치를 구하는 데 씁니다(순서를 모르는 2라운드 대진에 사용).
function averageGeometricWeight(decay, count) {
  if (count <= 0) return 0;
  if (decay === 1) return 1;
  return (1 - Math.pow(decay, count)) / (count * (1 - decay));
}

// fixtures(runMonteCarloSimulation의 남은 대진 목록)를 훑어서 대진별 홈/원정
// 감쇠 가중치(homeWeight/awayWeight, 0~1)를 미리 계산해둡니다.
// - leg:1(1라운드 잔여분)은 scheduledRounds의 실제 라운드 순서를 그대로
//   신뢰할 수 있으므로, 배열에 등장하는 순서 = 실제 경기 순서로 보고
//   "몇 번째 남은 경기인지"에 따라 정확하게 감쇠시킵니다.
// - leg:2(2라운드 재대결)는 실제로 몇 주차에 열릴지 알 수 있는 정보가 전혀
//   없습니다(generateRemainingFixtures 참고 — 배열 순서가 팀 인덱스 조합
//   순서일 뿐 경기 순서가 아님). 이런 경기에 leg:1과 같은 방식으로 "배열
//   등장 순서" 기준 감쇠를 적용하면, 실제로는 시즌 후반에 열릴 경기인데도
//   배열상 앞쪽에 있다는 이유만으로 폼 효과를 과하게 받는(혹은 반대로
//   과소하게 받는) 오류가 생깁니다. 그래서 leg:2 경기들은 "그 팀의 leg:1
//   잔여 경기가 모두 끝난 뒤, leg:2 경기들 중 순서를 모르는 채로 하나"라고
//   보고, 가능한 모든 순서에 대한 평균 감쇠 가중치(averageGeometricWeight)를
//   똑같이 적용합니다 — 배열 순서에 따른 편향 없이, "이 팀에게 남은 leg:2
//   경기들은 평균적으로 이 정도 감쇠를 받는다"는 값으로 균일하게 처리합니다.
function computeFixtureFormWeights(fixtures) {
  // 팀별 leg:1 잔여 경기 수(L), leg:2 경기 수(M2)를 먼저 집계합니다.
  const leg1Count = {};
  const leg2Count = {};
  fixtures.forEach(fx => {
    const bucket = fx.leg === 2 ? leg2Count : leg1Count;
    bucket[fx.home.nameEn] = (bucket[fx.home.nameEn] || 0) + 1;
    bucket[fx.away.nameEn] = (bucket[fx.away.nameEn] || 0) + 1;
  });

  // 팀별 leg:2 평균 감쇠 가중치(= decay^L * averageGeometricWeight(decay, M2))를
  // 미리 한 번만 계산해둡니다. 이 값은 그 팀의 모든 leg:2 경기에 동일하게 쓰입니다.
  const leg2AvgWeightByTeam = {};
  leagueData.forEach(t => {
    const L = leg1Count[t.nameEn] || 0;
    const M2 = leg2Count[t.nameEn] || 0;
    leg2AvgWeightByTeam[t.nameEn] = Math.pow(RECENT_FORM_DECAY_PER_MATCH, L) * averageGeometricWeight(RECENT_FORM_DECAY_PER_MATCH, M2);
  });

  const leg1Occurrence = {};
  return fixtures.map(fx => {
    function weightFor(nameEn, isLeg2) {
      if (isLeg2) return leg2AvgWeightByTeam[nameEn] || 0;
      leg1Occurrence[nameEn] = (leg1Occurrence[nameEn] || 0) + 1;
      return Math.pow(RECENT_FORM_DECAY_PER_MATCH, leg1Occurrence[nameEn] - 1);
    }
    const isLeg2 = fx.leg === 2;
    // leg:1 쪽 occurrence 카운터는 배열 순서대로 두 번(홈/원정) 다 증가시켜야
    // 하므로, 홈을 먼저 계산한 뒤 원정을 계산합니다(순서 중요).
    const homeWeight = weightFor(fx.home.nameEn, isLeg2);
    const awayWeight = weightFor(fx.away.nameEn, isLeg2);
    return { homeWeight, awayWeight };
  });
}

function computeTeamHomeAwayStrengths(playedMatches = collectPredictionMatches()) {
  const totalGoals = playedMatches.reduce((sum, m) => sum + m.homeScore + m.awayScore, 0);
  const leagueAvgGoals = totalGoals > 0 ? totalGoals / (2 * playedMatches.length) : 1.3;
  const { homeRatio, awayRatio } = computeHomeAwayBaselineRatio(playedMatches);
  const homeBaseline = leagueAvgGoals * homeRatio;
  const awayBaseline = leagueAvgGoals * awayRatio;
  const teamNames = leagueData.map(t => t.nameEn);
  const iterative = computeIterativeStrengthEstimates(playedMatches, teamNames, homeBaseline, awayBaseline);
  const recentForm = computeRecentFormFactors(leagueAvgGoals, playedMatches);

  const teamHomeAway = {};
  leagueData.forEach(t => {
    // 관측 지수(raw): 이제 단순 "내 득점/리그 평균"이 아니라, 반복 연산으로
    // 상대 전력까지 반영해 추정된 값입니다(computeIterativeStrengthEstimates).
    const est = iterative[t.nameEn] || { homeAttack: 1, homeDefense: 1, awayAttack: 1, awayDefense: 1, homePlayed: 0, awayPlayed: 0 };
    const form = recentForm[t.nameEn] || { attackFactor: 1, defenseFactor: 1, n: 0 };

    // 여기서는 "시즌 전체" 지수만 계산해서 그대로 둡니다(최근 폼을 곱해서
    // 박아넣지 않음). 최근 폼 배율(form.attackFactor/defenseFactor)은 별도
    // 필드로만 실어두고, 실제로 얼마나/어떻게 반영할지는 호출부
    // (predictSingleMatch는 100%, runMonteCarloSimulation은 경기당 감쇠)가
    // applyRecentFormWeight()로 각자 다르게 결정합니다. 안 그러면 리그 시뮬
    // 처럼 같은 지수를 남은 경기 내내 재사용하는 곳에서 폼 효과가 경기 수만큼
    // 복리로 누적되어 버립니다.
    teamHomeAway[t.nameEn] = {
      homeAttack: shrinkTeamIndex(est.homeAttack, est.homePlayed, HOME_AWAY_STRENGTH_PRIOR_WEIGHT),
      homeDefense: shrinkTeamIndex(est.homeDefense, est.homePlayed, HOME_AWAY_STRENGTH_PRIOR_WEIGHT),
      awayAttack: shrinkTeamIndex(est.awayAttack, est.awayPlayed, HOME_AWAY_STRENGTH_PRIOR_WEIGHT),
      awayDefense: shrinkTeamIndex(est.awayDefense, est.awayPlayed, HOME_AWAY_STRENGTH_PRIOR_WEIGHT),
      homeSample: est.homePlayed,
      awaySample: est.awayPlayed,
      recentFormAttackFactor: form.attackFactor,
      recentFormDefenseFactor: form.defenseFactor,
      recentFormSample: form.n
    };
  });

  return { teamHomeAway, leagueAvgGoals, homeBaseline, awayBaseline };
}

// 26/27 리그 전용. 아카이브를 열지 않은 화면과 예측 워커도 같은 요약을 사용한다.
// scripts/league-prior.test.mjs에서 archive-2526.js 원본과 대조한다.
// 몰수 5경기, 불참 1경기, 역산 4경기, 미개최 제보 1경기를 제외했다.
const LEAGUE_PRIOR_2526 = {
  matches: 229, homeGoals: 467, awayGoals: 226,
  // 현재 명칭 → 홈 경기·득점·실점, 원정 경기·득점·실점
  clubs: {
    "Chibavi Real Stars FC": [15, 38, 10, 15, 24, 25],
    "Chihame All Stars FC": [14, 22, 13, 15, 12, 33],
    "Chipolopolo Boys FC": [14, 23, 14, 13, 14, 32],
    "Chizumulu United FC": [11, 26, 9, 15, 19, 42],
    "Ekwendeni FC": [13, 18, 15, 15, 16, 38],
    "Euthini Veterans FC": [15, 26, 15, 13, 10, 35],
    "Lube Masters FC": [15, 36, 17, 14, 18, 27],
    "M'mbelwa Warriors FC": [15, 36, 11, 15, 12, 32],
    "Mafu Stars FC": [15, 38, 12, 15, 17, 19],
    "Raiply FC": [15, 42, 12, 15, 14, 24],
  }
};

// 같은 경기일에 한 번 계산하고 대진에 따라 두 세트 중 하나를 선택한다.
// 실전 경기 수, 최근 폼, 자동 보정 학습에 가상 경기를 추가하지 않는다.
function leagueStrengthsForFixtures(current, playedCount) {
  if (!SEASON_START.startsWith('2026-')) return () => current;
  const { matches, homeGoals, awayGoals, clubs } = LEAGUE_PRIOR_2526;
  const homeMean = homeGoals / matches, awayMean = awayGoals / matches;
  const weight = 30 / (playedCount + 30);
  const league = {
    ...current,
    homeBaseline: (1 - weight) * current.homeBaseline + weight * homeMean,
    awayBaseline: (1 - weight) * current.awayBaseline + weight * awayMean
  };
  const teamHomeAway = { ...current.teamHomeAway };
  const both = { ...league, teamHomeAway };
  for (const [name, values] of Object.entries(clubs)) {
    const team = teamHomeAway[name];
    if (!team) continue;
    const [h, hf, ha, a, af, aa] = values;
    const homeAttack = hf / h / homeMean, homeDefense = ha / h / awayMean;
    const awayAttack = af / a / awayMean, awayDefense = aa / a / homeMean;
    const attack = (homeAttack * h + awayAttack * a) / (h + a);
    const defense = (homeDefense * h + awayDefense * a) / (h + a);
    // 기존 평균 수축 6경기 중 1.5경기씩 장소별·통합 지수로 대체한다.
    function adjust(index, sample, venue, overall) {
      const delta = (1.5 * (venue - 1) + 1.5 * (overall - 1)) / (sample + HOME_AWAY_STRENGTH_PRIOR_WEIGHT);
      return Math.min(HOME_AWAY_STRENGTH_MAX, Math.max(HOME_AWAY_STRENGTH_MIN, index + delta));
    }
    teamHomeAway[name] = {
      ...team,
      homeAttack: adjust(team.homeAttack, team.homeSample, homeAttack, attack),
      homeDefense: adjust(team.homeDefense, team.homeSample, homeDefense, defense),
      awayAttack: adjust(team.awayAttack, team.awaySample, awayAttack, attack),
      awayDefense: adjust(team.awayDefense, team.awaySample, awayDefense, defense)
    };
  }
  return (home, away) => {
    if (!current.teamHomeAway[home] || !current.teamHomeAway[away]) return current;
    return clubs[home] && clubs[away] ? both : league;
  };
}

// 26/27 league forecasts, including the worker. Do not load the archive on the critical path.
// Sum of weighted (margin - expected margin), capped at +/-3 per game before weighting.
// Rates are 10%, 5% and 2.5% by evidence quality. Opponent keys replace 'all' when
// the same cup meetings are already counted in Chizumulu's historical H2H.
// Rebuild with node scripts/cup-forecast-shadow.mjs --prior and compare in tests.
const LEAGUE_CUP_PRIOR_2526 = {
  "Chibavi Real Stars FC": {"all":0.6042703047451556},
  "Jenda United FC": {"all":0.032860616676768595},
  "Chizumulu United FC": {"all":-0.006638134113853458,"Chintheche United FC":-0.13253689637926483,"Chilumba Barracks FC":0.24948469380511695,"Lube Masters FC":-0.03551677274685461},
  "Chintheche United FC": {"all":-0.024469200337091074,"Chizumulu United FC":0.08184837404493384},
  "Chilumba Barracks FC": {"all":-0.1892683979835995,"Chizumulu United FC":-0.47663324921954975},
  "Mafu Stars FC": {"all":-0.03852289379563546},
  "M'mbelwa Warriors FC": {"all":0.36475105893315396},
  "Chipolopolo Boys FC": {"all":-0.35000000000000003},
  "Ekwendeni FC": {"all":-0.14678646696835768},
  "Lube Masters FC": {"all":-0.030780705198097655,"Chizumulu United FC":-0.02446313081607275},
  "Chihame All Stars FC": {"all":-0.05923326723387703},
  "Raiply FC": {"all":0.24246329035974953},
  "Euthini Veterans FC": {"all":0.31047689928134287},
  "Vision S Academy": {"all":0},
  "Luviri FC": {"all":-0.025},
};

function leagueForecastStrengthsForFixtures(current, playedCount) {
  const pick = leagueStrengthsForFixtures(current, playedCount);
  if (!SEASON_START.startsWith('2026-')) return pick;
  const { homeGoals, awayGoals, matches } = LEAGUE_PRIOR_2526;
  const mean = (homeGoals + awayGoals) / (2 * matches);
  const clamp = n => Math.max(HOME_AWAY_STRENGTH_MIN, Math.min(HOME_AWAY_STRENGTH_MAX, n));
  return (home, away) => {
    const strengths = pick(home, away);
    const teams = strengths.teamHomeAway;
    if (!teams[home] || !teams[away]) return strengths;
    // Keep shared season strengths immutable across fixtures and what-if runs.
    const index = { ...teams };
    for (const [name, opponent] of [[home, away], [away, home]]) {
      const signals = LEAGUE_CUP_PRIOR_2526[name];
      const signal = signals?.[opponent] ?? signals?.all;
      if (!signal) continue;
      const team = teams[name];
      const next = index[name] = { ...team };
      for (const venue of ['home', 'away']) {
        const shift = signal / (4 * mean * (team[venue + 'Sample'] + HOME_AWAY_STRENGTH_PRIOR_WEIGHT));
        next[venue + 'Attack'] = clamp(team[venue + 'Attack'] + shift);
        next[venue + 'Defense'] = clamp(team[venue + 'Defense'] - shift);
      }
    }
    return { ...strengths, teamHomeAway: index };
  };
}

function rawFixtureExpectations({ teamHomeAway, homeBaseline, awayBaseline }, homeEn, awayEn, homeWeight = 1, awayWeight = 1) {
  const neutral = { homeAttack: 1, homeDefense: 1, awayAttack: 1, awayDefense: 1,
    homeSample: 0, awaySample: 0, recentFormAttackFactor: 1, recentFormDefenseFactor: 1 };
  const homeHA = teamHomeAway[homeEn] || neutral;
  const awayHA = teamHomeAway[awayEn] || neutral;
  const homeAttack = applyRecentFormWeight(homeHA.homeAttack, homeHA.recentFormAttackFactor, homeWeight);
  const homeDefense = applyRecentFormWeight(homeHA.homeDefense, homeHA.recentFormDefenseFactor, homeWeight);
  const sharedVenue = isSharedVenueMatch(homeEn, awayEn);
  const awayAttack = applyRecentFormWeight(sharedVenue ? awayHA.homeAttack : awayHA.awayAttack, awayHA.recentFormAttackFactor, awayWeight);
  const awayDefense = applyRecentFormWeight(sharedVenue ? awayHA.homeDefense : awayHA.awayDefense, awayHA.recentFormDefenseFactor, awayWeight);
  return {
    homeHA, awayHA, homeAttack, homeDefense, awayAttack, awayDefense, sharedVenue,
    rawExpectedHomeGoals: homeBaseline * homeAttack * awayDefense,
    rawExpectedAwayGoals: (sharedVenue ? homeBaseline : awayBaseline) * awayAttack * homeDefense
  };
}

// 임의의 두 팀 사이의 "이번 시즌" 맞대결 기록을 찾습니다(1경기제 리그이므로 최대 1건).
// roundsData(확정 라운드) + scheduledRounds(라운드 전체는 안 끝났어도 그 경기 자체는
// 스코어가 채워진 경우)를 모두 훑습니다. 아직 안 만났으면 null을 반환합니다.
function computeTeamSeasonH2H(nameEnA, nameKoA, nameEnB, nameKoB) {
  const meetings = computeTeamSeasonMeetings(nameEnA, nameKoA, nameEnB, nameKoB).filter(m => m.played);
  const found = meetings[meetings.length - 1];
  if (!found) return null;
  const aIsHome = found.homeEn === nameEnA || found.homeKo === nameKoA;
  return { roundKey: found.roundKey, weekNum: found.weekNum, aIsHome,
    aScore: aIsHome ? found.homeScore : found.awayScore,
    bScore: aIsHome ? found.awayScore : found.homeScore };
}

// Shared identity and authoritative results for all team combinations.
function computeTeamSeasonMeetings(nameEnA, nameKoA, nameEnB, nameKoB) {
  const isA = (en, ko) => (nameEnA && en === nameEnA) || (nameKoA && ko === nameKoA);
  const isB = (en, ko) => (nameEnB && en === nameEnB) || (nameKoB && ko === nameKoB);
  return collectUniqueH2HLeagueFixtures().filter(m =>
    (isA(m.homeEn, m.homeKo) && isB(m.awayEn, m.awayKo))
    || (isB(m.homeEn, m.homeKo) && isA(m.awayEn, m.awayKo))
  ).map(m => ({
    roundKey: m.roundKey, weekNum: Number(m.roundKey.slice(5)), fixtureId: m.fixtureId,
    homeEn: m.homeEn, homeKo: m.homeKo, awayEn: m.awayEn, awayKo: m.awayKo,
    homeScore: m.homeScore, awayScore: m.awayScore, played: m.played,
    postponed: !!m.postponed, movedFromWeek: m.movedFromWeek,
    kickoffDate: m.kickoffDate, kickoffTime: m.kickoffTime, forfeit: !!m.forfeit
  }));
}


// ===== 상세보기(경기 상세) 모달의 "최근 상대 전적" 자동 생성 =====
// matchLineups[roundKey]에 recentHistory를 수동으로 채워두지 않아도, 이번 경기 결과(방금
// 라운드 데이터에 채운 스코어)와 upcomingMatchHistory[roundKey]에 미리 적어둔 과거 시즌
// 상대전적 메모를 합쳐서 자동으로 만들어줍니다.
// - matchLineups[roundKey].recentHistory를 직접 채워두면(과거처럼) 그 값을 그대로 우선 사용합니다(수동 오버라이드).
// - 안 채워져 있으면: [이번 경기 자동 생성 1건] + [upcomingMatchHistory[roundKey].recentHistory(있다면)] 를 합쳐서 사용합니다.
// 따라서 8, 9, 10주차... 이후로는 라운드가 끝나서 roundsData/scheduledRounds에 스코어만
// 채워주면(그리고 미리 upcomingMatchHistory에 과거 상대전적 메모를 적어뒀다면) 이 함수가
// 상세보기의 "최근 상대 전적" 표를 알아서 채워줍니다.
function buildAutoMatchEntry(roundKey, weekNum, lineup) {
  const ourKo = '치주물루 유나이티드 FC';
  const ourEn = 'Chizumulu United FC';
  const matches = (typeof roundsData !== 'undefined' && roundsData[roundKey])
    || (typeof scheduledRounds !== 'undefined' && scheduledRounds[roundKey])
    || [];
  const found = matches.find(m => {
    if (m.byeKo || m.byeEn) return false;
    const isHomeUs = m.homeKo === ourKo || m.homeEn === ourEn;
    const isAwayUs = m.awayKo === ourKo || m.awayEn === ourEn;
    if (!isHomeUs && !isAwayUs) return false;
    const oppKo = isHomeUs ? m.awayKo : m.homeKo;
    return oppKo === lineup.opponentKo;
  });
  if (!found || typeof found.homeScore !== 'number' || typeof found.awayScore !== 'number') return null;

  const shortKo = nameKo => (nameKo || '').trim().split(' ')[0];
  const homeShort = (found.homeKo === ourKo) ? '치주물루' : shortKo(found.homeKo);
  const awayShort = (found.awayKo === ourKo) ? '치주물루' : shortKo(found.awayKo);
  const comp = `26/27 시즌 NRFA 리그 원 ${(isMakeupWeek(weekNum) && found.movedFromWeek) ? found.movedFromWeek : regularWeekNumber(weekNum)}주차`;
  const score = `${homeShort} ${found.homeScore} : ${found.awayScore} ${awayShort}`;
  let result;
  if (found.homeScore === found.awayScore) {
    result = '무승부';
  } else {
    const winnerShort = found.homeScore > found.awayScore ? homeShort : awayShort;
    result = `${winnerShort} 승`;
  }
  return { comp, score, result };
}

// 상세보기에서 실제로 사용할 "상대 전적" 리스트 + 요약 문구를 반환합니다.
// 이제 "최근 1경기"가 아니라 이 상대와의 모든 전적을 보여줍니다.
//   1) 이번 시즌(26/27) 맞대결 전부 — 끝난 경기만, 최신 경기가 위
//   2) 확정 컵 결과와 과거 상대전적 메모(중복 제거)
// 전체 기록을 만들 수 없으면(상대 정보 없음 등) 예전 방식(수동 recentHistory 또는 이번 경기 + 사전 메모)으로 되돌아갑니다.
function buildFullH2HListForOpponent(opponentKo) {
  if (!opponentKo || typeof computeH2HHistory !== 'function') return null;
  const ourKo = '치주물루 유나이티드 FC';
  const ourEn = 'Chizumulu United FC';
  const info = (typeof resolveH2HOpponent === 'function') ? resolveH2HOpponent(opponentKo) : null;
  const rec = computeH2HHistory().find(r => (info && r.key === info.key) || r.nameKo === opponentKo);
  const oppEn = (rec && rec.nameEn) || (info && info.nameEn) || '';
  const shortKo = nameKo => (nameKo || '').trim().split(' ')[0];

  const list = [];

  // 1) 이번 시즌 맞대결 (최신 → 과거)
  if (typeof computeTeamSeasonMeetings === 'function' && oppEn) {
    computeTeamSeasonMeetings(ourEn, ourKo, oppEn, rec ? rec.nameKo : opponentKo)
      .filter(m => m.played)
      .reverse()
      .forEach(m => {
        const wk = parseInt(String(m.roundKey).replace('round', ''), 10);
        // 연기경기주차에 치른 경기는 "연기경기주차 (N주차에서 이동)", 다른 주차로 옮겨 치른 경기는 "M주차 (N주차에서 이동)"로 표기합니다.
        const fromNo = m.movedFromWeek ? regularWeekNumber(m.movedFromWeek) : null;
        const weekLabel = (isMakeupWeek(wk) ? '연기경기주차' : `${regularWeekNumber(wk)}주차`)
          + (fromNo ? ` (${fromNo}주차에서 이동)` : '');
        const homeShort = (m.homeKo === ourKo) ? '치주물루' : shortKo(m.homeKo);
        const awayShort = (m.awayKo === ourKo) ? '치주물루' : shortKo(m.awayKo);
        let result;
        if (m.homeScore === m.awayScore) result = '무승부';
        else result = `${m.homeScore > m.awayScore ? homeShort : awayShort} 승`;
        list.push({
          comp: `26/27 시즌 NRFA 리그 원 ${weekLabel}`,
          score: `${homeShort} ${m.homeScore} : ${m.awayScore} ${awayShort}`,
          result
        });
      });
  }

  list.push(...buildCupAndHistoricalH2HList(rec));
  return list.length ? list : null;
}

function summarizeH2HList(list) {
  let w = 0, d = 0, l = 0;
  list.forEach(h => {
    const r = String(h.result || '');
    if (r.indexOf('무승부') !== -1) d++;
    else if (r.indexOf('치주물루') !== -1) w++;
    else l++;
  });
  const tone = w > l ? '우세' : (w < l ? '열세' : '백중세');
  return `통산 ${list.length}경기 전적 ${w}승 ${d}무 ${l}패로 ${tone}`;
}

function getEffectiveRoundHistory(roundKey, weekNum, lineup) {
  const full = buildFullH2HListForOpponent(lineup.opponentKo);
  if (full) return { list: full, summary: summarizeH2HList(full) };

  // --- 이하 예전 방식(폴백) ---
  if (lineup.recentHistory && lineup.recentHistory.length) {
    return { list: lineup.recentHistory, summary: lineup.historySummary || '' };
  }

  const autoEntry = buildAutoMatchEntry(roundKey, weekNum, lineup);
  let priorList = (typeof upcomingMatchHistory !== 'undefined'
    && upcomingMatchHistory[roundKey]
    && upcomingMatchHistory[roundKey].recentHistory) || [];

  if (!priorList.length && typeof upcomingMatchHistory !== 'undefined') {
    const pool = (typeof roundsData !== 'undefined' && roundsData[roundKey])
      || (typeof scheduledRounds !== 'undefined' && scheduledRounds[roundKey])
      || [];
    const mv = pool.find(m => !m.byeKo && !m.byeEn && m.movedFromWeek
      && (m.homeKo === lineup.opponentKo || m.awayKo === lineup.opponentKo));
    const alt = mv && upcomingMatchHistory['round' + mv.movedFromWeek];
    if (alt && alt.recentHistory) priorList = alt.recentHistory;
  }
  const list = autoEntry ? [autoEntry, ...priorList] : priorList.slice();
  if (!list.length) return { list: [], summary: '' };
  return { list, summary: summarizeH2HList(list).replace('통산', '최근') };
}

// overrides(선택): '만약에 시뮬레이터'용 결과 고정. { "홈팀 nameEn||원정팀 nameEn": 'H' | 'D' | 'A' }
//   H = 홈팀 승, D = 무승부, A = 원정팀 승. 고정된 경기는 평소처럼 스코어를 뽑되, 고정한 결과와
//   다르면 다시 뽑아서(기각 샘플링) 득실차까지 자연스럽게 반영합니다. 인자를 생략하면 기존과 완전히 동일하게 동작합니다.
function whatIfFixtureId(homeEn, awayEn) { return homeEn + '||' + awayEn; }

// 아직 열리지 않은 경기를 화면용 평범한 객체 목록으로 돌려줍니다(1라운드 잔여 + 재대결).
// 재대결(leg 2)은 대진(누가 홈인지)만 확정이고 날짜는 아직 없어서 kickoffDate가 비어 있습니다 —
// 날짜가 scheduledRounds에 입력되면 generateRemainingFixtures()를 거쳐 자동으로 채워집니다.
function listRemainingFixturesForWhatIf() {
  return generateRemainingFixtures().map(fx => ({
    id: whatIfFixtureId(fx.home.nameEn, fx.away.nameEn),
    leg: fx.leg,
    homeEn: fx.home.nameEn, homeKo: fx.home.nameKo, homeLogo: fx.home.logoSrc,
    awayEn: fx.away.nameEn, awayKo: fx.away.nameKo, awayLogo: fx.away.logoSrc,
    kickoffDate: fx.kickoffDate || null,
    kickoffTime: fx.kickoffTime || null
  }));
}

// ===== 리그 승격·강등 규칙 (한 곳에서만 관리) =====
// 시즌/리그가 바뀌면 이 값만 고치면 시뮬레이션·예측 화면·경우의 수 계산이 함께 따라옵니다.
//   promote  : 승격팀 수 (1이면 1위 = 승격, 우승 확률과 같은 값)
//   relegate : 강등팀 수 (최하위부터 이 팀 수만큼)
//   순위 결정: 승점 > 골득실 > 다득점 > 승자승 (rankByTiebreakers가 처리 - 기존과 동일)
// data.js는 워커(predict-worker.js)도 importScripts로 불러오므로 워커도 이 값을 그대로 씁니다.
const LEAGUE_RULES = { promote: 1, relegate: 3 };
const LEAGUE_SIMULATION_ITERATIONS = 30000;
const LEAGUE_CUP_WEIGHT = 0.25;
const ISLAND_HOME_TEAM = 'Chizumulu United FC';

function leagueProjectionWeight(m) {
  if (m.competition === 'historical') return /컵|\bcup\b/i.test(m.historicalCompetition || '') ? LEAGUE_CUP_WEIGHT : 1;
  return m.competition && m.competition !== 'league' ? LEAGUE_CUP_WEIGHT : 1;
}

// Only registered home league fixtures at Chiteko qualify. A venue override takes precedence.
function isIslandHomeMatch(m) {
  if (m.homeEn !== ISLAND_HOME_TEAM || (m.competition && m.competition !== 'league') ||
      m.cupId || m.haConfirmed === false || (m.venueType && m.venueType !== 'home') ||
      m.cancelled || m.canceled || isSharedVenueMatch(m.homeEn, m.awayEn)) return false;
  const ground = leagueData.find(t => t.nameEn === ISLAND_HOME_TEAM)?.venue;
  if (!ground || ground.nameEn !== 'Chiteko Community Ground') return false;
  const en = m.venueEn || m.venue?.nameEn, ko = m.venueKo || m.venue?.nameKo;
  return (!en || en === ground.nameEn) && (!ko || ko === ground.nameKo);
}

// Keep one observation per completed league fixture. Neutral/shared grounds
// tell us nothing about travelling, and the scoreline alone is never an award.
function islandForfeitObservations(official) {
  const seen = new Set(), rows = [];
  for (const m of official) {
    if (m.postponed || m.movedToWeek || m.cancelled || m.canceled || m.cupId ||
        (m.competition && m.competition !== 'league') || m.haConfirmed === false ||
        (m.venueType && m.venueType !== 'home') || !m.homeEn || !m.awayEn ||
        m.homeEn === m.awayEn || m.byeKo || m.byeEn || m.predictionVenue === 'neutral' ||
        ![m.homeScore, m.awayScore].every(v => Number.isInteger(v) && v >= 0)) continue;
    const island = m.homeEn === ISLAND_HOME_TEAM;
    if (island ? !isIslandHomeMatch(m) : isSharedVenueMatch(m.homeEn, m.awayEn)) continue;
    const ground = leagueData.find(t => t.nameEn === m.homeEn)?.venue;
    const en = m.venueEn || m.venue?.nameEn, ko = m.venueKo || m.venue?.nameKo;
    if ((en && en !== ground?.nameEn) || (ko && ko !== ground?.nameKo)) continue;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(m.kickoffDate || '') ? m.kickoffDate : null;
    const id = m.fixtureId || (date && whatIfFixtureId(m.homeEn, m.awayEn));
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    const award = m.forfeit === true && m.homeScore > m.awayScore;
    // A home team's forfeit is not evidence of the visitor's ability to travel.
    rows.push({ date, island, award, visitor: !m.forfeit || award ? m.awayEn : null });
  }
  return rows;
}

const ISLAND_PRIOR_GAMES = 5;
function islandForfeitForecast(rows) {
  let homes = 0, awards = 0, others = 0, otherAwards = 0;
  const visitors = new Map();
  for (const row of rows) {
    if (row.island) {
      homes++;
      if (row.award) awards++;
      continue;
    }
    others++;
    if (row.award) otherAwards++;
    if (!row.visitor) continue;
    const stats = visitors.get(row.visitor) || { n: 0, awards: 0 };
    stats.n++;
    if (row.award) stats.awards++;
    visitors.set(row.visitor, stats);
  }
  const prior = others ? ISLAND_PRIOR_GAMES : 0;
  const blend = rate => homes + prior ? (awards + prior * rate) / (homes + prior) : 0;
  const baseRate = blend(others ? otherAwards / others : 0);
  const candidateFor = awayEn => {
    const v = visitors.get(awayEn);
    // Replace only the five-game prior. Leave the visitor out of the reference
    // pool and shrink its record towards that pool by one season of away games.
    const season = leagueData.length - 1;
    if (!homes || !v || v.n < 3 || others - v.n < season) return baseRate;
    const reference = (otherAwards - v.awards) / (others - v.n);
    return blend((v.awards + season * reference) / (v.n + season));
  };
  return { baseRate, candidateFor };
}

function buildIslandForfeitModel(official) {
  const rows = islandForfeitObservations(official);
  const { baseRate, candidateFor } = islandForfeitForecast(rows);
  // Each held-out Chiteko game sees strictly earlier dates only. Do not
  // count identical predictions towards the evidence for changing the model.
  let compared = 0, awards = 0, brierGain = 0, logGain = 0;
  for (const game of rows) {
    if (!game.island || !game.date || !game.visitor) continue;
    const past = islandForfeitForecast(rows.filter(r => r.date && r.date < game.date));
    const base = past.baseRate, candidate = past.candidateFor(game.visitor);
    if (Math.abs(candidate - base) < 1e-12) continue;
    compared++;
    if (game.award) awards++;
    const loss = p => -Math.log(Math.max(1e-12, game.award ? p : 1 - p));
    brierGain += (base - Number(game.award)) ** 2 - (candidate - Number(game.award)) ** 2;
    logGain += loss(base) - loss(candidate);
  }
  // Require both classes and a full prior's worth of comparisons. Even a
  // passing candidate gets less than half weight with under a season of data.
  const active = compared >= ISLAND_PRIOR_GAMES && awards >= 2 && compared - awards >= 2 &&
    brierGain > 1e-9 && logGain >= -1e-9;
  const weight = active ? compared / (compared + leagueData.length - 1) : 0;
  const rateFor = awayEn => baseRate + weight * (candidateFor(awayEn) - baseRate);
  return { baseRate, candidateFor, rateFor, compared, weight };
}

function estimateIslandForfeitRate(official, awayEn) {
  return buildIslandForfeitModel(official).rateFor(awayEn);
}

// Separate draws keep on-field scores and all other fixtures on their original streams.
// Conditioning on a win (or a win by 2+) permits an award. Other fixed results rule it out.
function islandScoreSampler(drawPlayed, rate, forced, randAward) {
  if (!rate || (forced && forced !== 'H' && forced !== 'H2')) return drawPlayed;
  const awarded = { h: 3, a: 0 };
  return (rand, award = randAward) => award() < rate ? awarded : drawPlayed(rand);
}

// 한 경기의 득점 분포는 모의 시즌마다 같습니다. 저득점·몰수 추세 보정과
// 조건부 확률을 한 번만 계산해, 희귀한 결과를 고정해도 재추첨/대체 점수가 필요 없습니다.
function buildLeagueScoreSampler(home, away, rho, tilt, rate, forced) {
  const { grid } = computePoissonGrid(home, away, undefined, rho);
  const scores = [], cumulative = [];
  let total = 0, selected = 0;
  for (const cell of grid) {
    const diff = cell.h - cell.a;
    const mass = cell.p * Math.exp(tilt * Math.sign(diff));
    if (!mass) continue;
    total += mass;
    if (forced && ((diff > 0 ? 'H' : diff < 0 ? 'A' : 'D') !== forced[0] ||
        (forced[1] === '1' && Math.abs(diff) !== 1) ||
        (forced[1] === '2' && Math.abs(diff) < 2))) continue;
    selected += mass;
    scores.push(cell);
    cumulative.push(selected);
  }
  if (!selected) throw new Error('No playable score for the selected result');
  const played = rand => {
    const u = rand() * selected;
    let lo = 0, hi = scores.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (u >= cumulative[mid]) lo = mid + 1;
      else hi = mid;
    }
    return scores[lo];
  };
  // 홈승 또는 홈 2골 차 이상 승리를 고정하면 몰수승의 조건부 비율도 커집니다.
  const conditionalRate = rate ? rate / (rate + (1 - rate) * selected / total) : 0;
  return islandScoreSampler(played, conditionalRate, forced);
}

// Preserve positive rare outcomes for the forecast, stored comparisons and alerts.
function leagueProbabilityText(pct, ko) {
  if (pct > 0 && pct < 0.1) return ko ? '0.1% 미만' : '<0.1%';
  return pct.toFixed(1) + '%';
}

function recordedLeaguePercent(pct) {
  return Number(pct.toFixed(pct > 0 && pct < 0.1 ? 3 : 1));
}

// 전승처럼 자연 표본이 매우 적은 조합은 남은 모든 상대에게 승리를 고정해 별도 표본을 만듭니다.
function leagueWinOutPicks(teamEn, fixtures = generateRemainingFixtures()) {
  const picks = {};
  for (const {home, away} of fixtures) {
    if (home.nameEn !== teamEn && away.nameEn !== teamEn) continue;
    picks[whatIfFixtureId(home.nameEn, away.nameEn)] = home.nameEn === teamEn ? 'H' : 'A';
  }
  return picks;
}

// seed(선택): 정수를 주면 그 값으로, 생략하면 현재 리그 데이터(순위표·남은 대진)로 자동 결정됩니다.
//   같은 데이터면 기준 예측과 '만약에/승무패별' 시뮬레이션이 같은 난수열을 공유합니다.
function runMonteCarloSimulation(iterations, overrides, seed, snapshot, { model = 'integrated', forfeitWeight = 0.30 } = {}) {
  const N = iterations || LEAGUE_SIMULATION_ITERATIONS;
  const official = snapshot ? snapshot.official : collectPlayedMatches();
  const fixtures = snapshot ? snapshot.fixtures : generateRemainingFixtures(official);
  // 결과 고정: 남은 경기에 실제로 존재하는 대진만, 유효한 값(H/D/A)만 받아들입니다.
  const fixtureIds = fixtures.map(fx => whatIfFixtureId(fx.home.nameEn, fx.away.nameEn));
  const fixtureRandomKeys = fixtureIds.map(mcHashString);
  const forcedByIdx = fixtureIds.map(id => {
    const v = overrides && overrides[id];
    // 'H'/'D'/'A'(승/무/패) 외에, 점수차까지 지정하는 'H1'/'H2'/'A1'/'A2'도 받습니다.
    // 1 = 정확히 1골 차, 2 = 2골 차 이상 (예: 'H2' = 홈팀이 2골 차 이상으로 승리)
    return (v === 'H' || v === 'D' || v === 'A' || v === 'H1' || v === 'H2' || v === 'A1' || v === 'A2') ? v : null;
  });
  const whatIfFixedCount = forcedByIdx.filter(Boolean).length;
  // 팀별 홈/원정 특화 공격·수비 지수(축소추정 적용) — 팀마다 다른 홈 강세/
  // 원정 약세 성향을 반영합니다. HOME_ADVANTAGE/AWAY_DISADVANTAGE는 이제
  // teamHomeAway 지수의 기준선(homeBaseline/awayBaseline) 안에 녹아 있습니다.
  const training = snapshot?.training ?? collectPredictionMatches(official);
  const integrated = model === 'integrated';
  // 과거 주차는 당시의 컵 결과만, 현재 시점 비교는 양쪽에 같은 승인된 컵 기록을 씁니다.
  const beforeDate = snapshot && !snapshot.current
    ? snapshot.beforeDate || official.map(m => m.kickoffDate || '').sort().at(-1) || '0000-01-01'
    : null;
  const officialForm = integrated ? collectOfficialFormMatches({ includeForfeits: true, official, beforeDate, cups: snapshot?.cups }) : [];
  const playedForm = officialForm.filter(m => !m.forfeit);
  const strengths = integrated ? computeSingleMatchStrengths(training, playedForm, true) : computeTeamHomeAwayStrengths(training);
  const historyRows = integrated ? computeH2HHistory() : [];
  const awardedTrend = integrated ? computeLeagueAwardedTrend(officialForm, forfeitWeight) : {};
  const islandModel = integrated ? buildIslandForfeitModel(official) : null;
  const islandForfeitRate = islandModel?.baseRate ?? 0;
  const islandForfeitRates = fixtures.map(fx => fx.islandHome && islandModel ? islandModel.rateFor(fx.away.nameEn) : 0);
  // AI 예측 성적표에 쌓인 오차 패턴을 남은 경기 시뮬레이션에도 그대로 반영합니다.
  // computeAiPredictionTrackRecord()는 비용이 있으므로 한 번만 호출해서
  // 전역 계수 + 팀별(축소추정) 계수를 얻어두고, 대진별 보정은 아래
  // fixtureCorrections에서 가볍게 룩업만 합니다(팀별 계수는 시뮬레이션
  // 반복(iteration)과 무관하게 고정값이라 매 경기마다 다시 계산할 필요가 없습니다).
  const correctionTrack = snapshot
    ? snapshot.correctionTrack ?? _computeAiPredictionTrackRecordUncached(training.filter(m => m.kickoffDate))
    : computeAiPredictionTrackRecord();
  function correctionForFixture(homeEn, awayEn) {
    return getFixtureCorrectionFactors(homeEn, awayEn, correctionTrack);
  }
  const correction = correctionForFixture(); // 트랙레코드 요약용(하위호환) — 전역 계수(mode 포함)
  // Dixon-Coles 저득점 보정(ρ) — 활성화된 경우, 홈/원정 골을 독립적으로 뽑는
  // 대신 τ로 조정된 결합확률에서 직접 스코어를 샘플링합니다.
  // (correctionTrack을 그대로 넘겨서 computeAiPredictionTrackRecord()가 여기서
  // 다시 한 번 더 돌지 않도록 합니다 — 위 주석대로 "한 번만 호출"을 실제로 지킵니다.)
  const dc = getDCRho(correctionTrack);

  // 최근 폼 감쇠 가중치도 대진별로(고정) 한 번만 미리 계산해둡니다 — 팀별로
  // "이 대진이 남은 경기 중 몇 번째인지"만 따지므로 시뮬레이션 반복(iteration)과
  // 무관한 고정값입니다(fixtureCorrections와 동일한 패턴).
  const fixtureFormWeights = computeFixtureFormWeights(fixtures);

  const teams = leagueData.map(t => ({
    nameEn: t.nameEn,
    nameKo: t.nameKo,
    logoSrc: t.logoSrc
  }));
  const teamCount = teams.length;
  const rankCounts = {}; // nameEn -> [순위1횟수, 순위2횟수, ...]
  const champCount = {};
  const top3Count = {};
  const bottom3Count = {}; // 강등 횟수 (이름은 하위호환용 - 실제 기준은 LEAGUE_RULES.relegate)
  const promoteCount = {};
  const finalPtsSum = {};
  const finalRankSum = {};
  // 순위별 최종 승점 표본(인덱스 0 = 1위): '우승·잔류 라인 예상 승점'에 사용
  const ptsAtRank = Array.from({ length: teamCount }, () => []);
  // 팀별 최종 승점 표본: 예측 표의 '예상 최종승점' 옆에 10~90% 범위를 보여주는 데 사용
  const ptsByTeam = {};
  // 치주물루의 '남은 경기 결과(승·무·패 횟수)'별 집계: { "승-무": [시뮬레이션 횟수, 그중 승격한 횟수] }
  // '3승 1무로 끝나면 승격 확률 몇 %' 표가 사용합니다(같은 루프에서 센 값이라 계산이 늘지 않습니다).
  const MY_PROMO_TEAM_EN = 'Chizumulu United FC';
  const myRecordStats = {};
  const myRemainingGames = fixtures.filter(fx => fx.home.nameEn === MY_PROMO_TEAM_EN || fx.away.nameEn === MY_PROMO_TEAM_EN).length;

  teams.forEach(t => {
    ptsByTeam[t.nameEn] = [];
    rankCounts[t.nameEn] = new Array(teamCount).fill(0);
    champCount[t.nameEn] = 0;
    top3Count[t.nameEn] = 0;
    bottom3Count[t.nameEn] = 0;
    promoteCount[t.nameEn] = 0;
    finalPtsSum[t.nameEn] = 0;
    finalRankSum[t.nameEn] = 0;
  });

  // 시뮬레이션 시작 시점의 팀별 기록 스냅샷 (원본 변형 없음)
  const baseStats = Object.fromEntries(teams.map(t => [t.nameEn, { pts: 0, gf: 0, ga: 0 }]));
  official.forEach(m => {
    const home = baseStats[m.homeEn], away = baseStats[m.awayEn];
    const draw = m.homeScore === m.awayScore;
    if (home) {
      home.gf += m.homeScore; home.ga += m.awayScore;
      home.pts += draw ? 1 : (m.homeScore > m.awayScore ? 3 : 0);
    }
    if (away) {
      away.gf += m.awayScore; away.ga += m.homeScore;
      away.pts += draw ? 1 : (m.awayScore > m.homeScore ? 3 : 0);
    }
  });

  // 대진별 득점 분포는 모든 반복에서 같으므로 한 번 계산합니다.
  const strengthFor = integrated ? leagueForecastStrengthsForFixtures(strengths, training.length) : () => strengths;
  const scoreSamplers = fixtures.map((fx, idx) => {
    const fixtureStrengths = strengthFor(fx.home.nameEn, fx.away.nameEn);
    const { homeWeight, awayWeight } = fixtureFormWeights[idx];
    const raw = rawFixtureExpectations(fixtureStrengths, fx.home.nameEn, fx.away.nameEn, homeWeight, awayWeight);
    const c = correctionForFixture(fx.home.nameEn, fx.away.nameEn);
    const h2h = integrated ? computeHeadToHeadAdjustment(fixtureStrengths, fx.home.nameEn, fx.away.nameEn, { rows: playedForm, historyRows, beforeDate, leagueProjection: true }) : { firstFactor: 1, secondFactor: 1 };
    const home = applyGoalCorrection(raw.rawExpectedHomeGoals, c.mode, c.homeFactor, c.homeOffset) * h2h.firstFactor;
    const away = applyGoalCorrection(raw.rawExpectedAwayGoals, c.mode, c.awayFactor, c.awayOffset) * h2h.secondFactor;
    const tilt = Math.max(-0.04, Math.min(0.04, (awardedTrend[fx.home.nameEn] || 0) * homeWeight - (awardedTrend[fx.away.nameEn] || 0) * awayWeight));
    return buildLeagueScoreSampler(home, away, dc.active ? dc.rho : 0, tilt, islandForfeitRates[idx], forcedByIdx[idx]);
  });

  // 대진과 팀을 매번 다시 만들지 않습니다. 동률 결정용 맞대결에는 해당 회차의 점수만 덮어씁니다.
  const states = teams.map(t => ({ nameEn: t.nameEn, base: baseStats[t.nameEn], pts: 0, gf: 0, ga: 0 }));
  const byName = new Map(states.map(t => [t.nameEn, t]));
  const games = fixtures.map((fx, i) => {
    const homeEn = fx.home.nameEn, awayEn = fx.away.nameEn;
    return { homeEn, awayEn, homeScore: 0, awayScore: 0, home: byName.get(homeEn), away: byName.get(awayEn),
      draw: scoreSamplers[i], key: fixtureRandomKeys[i], island: !!islandForfeitRates[i],
      mine: homeEn === MY_PROMO_TEAM_EN || awayEn === MY_PROMO_TEAM_EN };
  });
  const meetings = official.concat(games);
  const unresolved = new Map();
  const accessors = {
    id: r => r.nameEn, pts: r => r.pts, gf: r => r.gf, ga: r => r.ga,
    onUnresolvedTie: ids => ids.forEach(id => unresolved.set(id, ids))
  };

  // 공통 난수열의 기준 시드: 직접 받았으면 그 값, 아니면 리그 데이터에서 계산(결과 고정 여부와 무관).
  const mcBaseSeed = (typeof seed === 'number' && isFinite(seed))
    ? (seed >>> 0)
    : mcFixtureBaseSeed(baseStats, fixtureIds);

  for (let sim = 0; sim < N; sim++) {
    for (const team of states) {
      team.pts = team.base.pts;
      team.gf = team.base.gf;
      team.ga = team.base.ga;
    }
    let myW = 0, myD = 0;
    for (const game of games) {
      const rand = mcMulberry32(mcMixSeed(mcBaseSeed, sim, game.key));
      const award = game.island ? mcMulberry32(mcMixSeed(mcBaseSeed, sim, game.key ^ 0x514F3A9B)) : null;
      const drawn = game.draw(rand, award);
      const homeGoals = game.homeScore = drawn.h;
      const awayGoals = game.awayScore = drawn.a;
      const homeState = game.home, awayState = game.away;
      homeState.gf += homeGoals;
      homeState.ga += awayGoals;
      awayState.gf += awayGoals;
      awayState.ga += homeGoals;
      if (game.mine) {
        if (homeGoals === awayGoals) myD += 1;
        else if ((homeGoals > awayGoals) === (game.homeEn === MY_PROMO_TEAM_EN)) myW += 1;
      }

      if (homeGoals > awayGoals) {
        homeState.pts += 3;
      } else if (homeGoals < awayGoals) {
        awayState.pts += 3;
      } else {
        homeState.pts += 1;
        awayState.pts += 1;
      }
    }

    unresolved.clear();
    const standings = rankByTiebreakers(states, meetings, accessors);
    // 승자승까지 같은 팀에는 해당 순위의 지분을 균등 배분합니다. 영문명으로 승격을 결정하지 않습니다.
    const record = myW + '-' + myD;
    const slot = myRecordStats[record] || (myRecordStats[record] = [0, 0]);
    slot[0]++;
    for (let idx = 0; idx < teamCount; idx++) {
      const s = standings[idx], rank = idx + 1;
      ptsAtRank[idx].push(s.pts);
      ptsByTeam[s.nameEn].push(s.pts);
      finalPtsSum[s.nameEn] += s.pts;
      const tied = unresolved.get(s.nameEn);
      const size = tied ? tied.length : 1;
      const share = 1 / size;
      for (let k = 0; k < size; k++) {
        const id = tied ? tied[k] : s.nameEn;
        rankCounts[id][idx] += share;
        finalRankSum[id] += rank * share;
        if (rank === 1) champCount[id] += share;
        if (rank <= 3) top3Count[id] += share;
        if (rank > teamCount - LEAGUE_RULES.relegate) bottom3Count[id] += share;
        if (rank <= LEAGUE_RULES.promote) {
          promoteCount[id] += share;
          if (id === MY_PROMO_TEAM_EN) slot[1] += share;
        }
      }
    }
  }

  // 팀별 최종 승점 분위수 (정렬된 표본에서 가장 가까운 값을 사용 — rankLines와 같은 방식)
  const ptsQuantile = (arr, f) => {
    if (!arr.length) return 0;
    const sorted = arr.slice().sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(f * (sorted.length - 1))))];
  };

  const results = teams.map(t => ({
    nameEn: t.nameEn,
    nameKo: t.nameKo,
    logoSrc: t.logoSrc,
    championPct: (champCount[t.nameEn] / N) * 100,
    top3Pct: (top3Count[t.nameEn] / N) * 100,
    bottom3Pct: (bottom3Count[t.nameEn] / N) * 100, // 하위호환 별칭 (= relegatePct)
    relegatePct: (bottom3Count[t.nameEn] / N) * 100,
    promotePct: (promoteCount[t.nameEn] / N) * 100,
    avgFinalPts: finalPtsSum[t.nameEn] / N,
    ptsP10: ptsQuantile(ptsByTeam[t.nameEn], 0.1),
    ptsP50: ptsQuantile(ptsByTeam[t.nameEn], 0.5),
    ptsP90: ptsQuantile(ptsByTeam[t.nameEn], 0.9),
    avgFinalRank: finalRankSum[t.nameEn] / N,
    // 순위별 확률(%) — 인덱스 0이 1위. '순위별 확률 표'(rankProbMatrix)가 사용합니다.
    rankPcts: rankCounts[t.nameEn].map(c => (c / N) * 100)
  }));

  results.sort((a, b) => b.championPct - a.championPct || a.avgFinalRank - b.avgFinalRank);

  // 순위별 최종 승점 분포 요약: N위가 최종적으로 몇 점이었는지의 평균/중앙값/10~90% 구간
  const rankLines = ptsAtRank.map((arr, idx) => {
    const sorted = arr.slice().sort((a, b) => a - b);
    const q = f => sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(f * (sorted.length - 1))))] : 0;
    return {
      rank: idx + 1,
      mean: sorted.length ? sorted.reduce((x, y) => x + y, 0) / sorted.length : 0,
      p10: q(0.1), p50: q(0.5), p90: q(0.9)
    };
  });

  return {
    results,
    rankLines,
    // 치주물루 남은 경기 결과별 승격 집계 [{ w, d, l, n, promoted }] (남은 경기 수 myRemainingGames 기준)
    myRecordCurve: Object.keys(myRecordStats).map(k => {
      const [w, d] = k.split('-').map(Number);
      return { w, d, l: myRemainingGames - w - d, n: myRecordStats[k][0], promoted: myRecordStats[k][1] };
    }),
    myRemainingGames,
    iterations: N,
    islandForfeitRate,
    whatIfFixedCount,
    remainingFixtureCount: fixtures.length,
    correctionApplied: correction.active,
    correctionMode: correction.mode,
    homeCorrectionFactor: correction.homeFactor,
    awayCorrectionFactor: correction.awayFactor,
    homeCorrectionOffset: correction.homeOffset,
    awayCorrectionOffset: correction.awayOffset,
    correctionSampleSize: correction.n,
    dcApplied: dc.active,
    dcRho: dc.rho,
    dcSampleSize: dc.n
  };
}

// ============================================================
// 개별 경기 "AI 예측" (predictSingleMatch)
// ------------------------------------------------------------
// 몬테카를로 시뮬레이션과 동일한 공격/수비 지수 + 홈/원정 배율로 기대 득점을
// 구한 뒤, 무작위 시뮬레이션 대신 포아송 분포를 직접 계산(grid)해서
// 승/무/패 확률과 유력 스코어를 결정론적으로 산출합니다.
// (같은 두 팀이면 새로고침해도 항상 같은 확률이 나옵니다.)
// ============================================================
function poissonProbabilities(lambda, maxGoals) {
  const probabilities = [Math.exp(-lambda)];
  let covered = probabilities[0];
  // 높은 기대 득점에서도 꼬리 확률이 거의 남지 않을 때까지 계산합니다.
  const limit = maxGoals ?? Math.max(8, Math.ceil(lambda + 12 * Math.sqrt(lambda) + 16));
  for (let k = 1; k <= limit; k++) {
    if (maxGoals == null && k > 8 && 1 - covered < 1e-9) break;
    const p = probabilities[k - 1] * lambda / k;
    probabilities.push(p);
    covered += p;
  }
  return probabilities;
}

// 기대 득점(람다) 두 개를 넣으면 포아송 분포로 승/무/패 확률과 가장 유력한
// 스코어를 결정론적으로 계산해줍니다. predictSingleMatch와
// computeAiPredictionTrackRecord가 공통으로 사용하는 핵심 계산 로직입니다.
// rho(ρ)를 넘기면 Dixon-Coles 저득점 보정(τ)을 적용한 격자를 계산합니다.
// rho가 없거나 0이면 기존과 완전히 동일한 순수 독립 포아송 격자입니다.
function computePoissonGrid(expectedHomeGoals, expectedAwayGoals, maxGoals, rho) {
  const home = poissonProbabilities(expectedHomeGoals, maxGoals);
  const away = poissonProbabilities(expectedAwayGoals, maxGoals);
  // 네 저득점 셀의 보정 계수가 모두 음수가 되지 않는 범위로 ρ를 제한합니다.
  const r = Math.min(1, 1 / (expectedHomeGoals * expectedAwayGoals),
    Math.max(rho || 0, -1 / Math.max(expectedHomeGoals, expectedAwayGoals)));
  const grid = [];
  let homeWinP = 0, drawP = 0, awayWinP = 0;
  let bestP = -1, bestH = 0, bestA = 0;
  for (let h = 0; h < home.length; h++) {
    for (let a = 0; a < away.length; a++) {
      let p = home[h] * away[a];
      if (r !== 0) {
        // 음수 확률 방지용 안전장치(clampCorrectionFactor와 같은 취지)
        p *= Math.max(0, tauDC(h, a, expectedHomeGoals, expectedAwayGoals, r));
      }
      grid.push({ h, a, p });
      if (h > a) homeWinP += p;
      else if (h < a) awayWinP += p;
      else drawP += p;
      if (p > bestP) { bestP = p; bestH = h; bestA = a; }
    }
  }
  const total = homeWinP + drawP + awayWinP || 1;
  return {
    grid, total, rho: r,
    homeWinPct: (homeWinP / total) * 100,
    drawPct: (drawP / total) * 100,
    awayWinPct: (awayWinP / total) * 100,
    bestH, bestA
  };
}

// 중립구장은 양 팀에 같은 득점 기준을 적용하고 홈·원정 전력 지수를 기하평균합니다.
// Match Prediction 2.0: official form and bounded head-to-head residuals.
// Keep league standings, simulation and historical calibration inputs unchanged.
function collectOfficialFormMatches({ includeForfeits = false, official = collectPlayedMatches(), beforeDate = null, cups = getCups() } = {}) {
  // Display official results (including awarded scores) separately from played-match predictions.
  const rows = (includeForfeits ? official : collectPredictionMatches(official)).map(m => ({ ...m, competition: 'league', recordYear: Number((m.kickoffDate || SEASON_START).slice(0, 4)) }));
  const seen = new Set();
  const normalize = s => String(s || '').toLowerCase().normalize('NFKC').replace(/\bfc\b/g, '').replace(/[^a-z0-9가-힣]/g, '');
  function teamName(en, ko) {
    const exact = leagueData.find(t => t.nameEn === en || (ko && t.nameKo === ko));
    if (exact) return exact.nameEn;
    const matches = leagueData.filter(t => normalize(t.nameEn) === normalize(en) || (ko && normalize(t.nameKo) === normalize(ko)));
    return matches.length === 1 ? matches[0].nameEn : en;
  }
  for (const cup of cups) for (const round of cup.rounds || []) for (const m of round.matches || []) {
    if (!m.home || !m.away || m.home.includes(' / ') || m.away.includes(' / ') || (!includeForfeits && m.forfeit) || m.postponed || m.cancelled || m.canceled ||
        ![m.homeScore, m.awayScore].every(v => Number.isInteger(v) && v >= 0)) continue;
    const id = JSON.stringify([cup.id, m.id || [round.id || round.labelEn, m.home, m.away, m.date]]);
    if (seen.has(id)) continue;
    seen.add(id);
    const kickoffDate = /^\d{4}-\d{2}-\d{2}$/.test(m.date || '') ? m.date : undefined;
    const recordYear = kickoffDate ? Number(kickoffDate.slice(0, 4)) : Number(cup.year);
    if (!Number.isInteger(recordYear) || recordYear < 1900) continue;
    // Historical projections cannot see same-day or later cup results, or undated results of that year.
    if (beforeDate !== null && (kickoffDate ? kickoffDate >= beforeDate : recordYear >= Number(beforeDate.slice(0, 4)))) continue;
    rows.push({ homeEn: teamName(m.home, m.homeKo), awayEn: teamName(m.away, m.awayKo),
      homeKo: m.homeKo, awayKo: m.awayKo, homeScore: m.homeScore, awayScore: m.awayScore,
      kickoffDate, kickoffTime: kickoffDate ? m.time : undefined, recordYear, competition: cup.id, fixtureId: id, predictionVenue: 'neutral', pso: m.pso, forfeit: !!m.forfeit });
  }
  // Year-only results are eligible; do not invent a date or assert they are newer than dated results in that year.
  return rows.sort(compareOfficialRecordOrder);
}

function compareOfficialRecordOrder(a, b) {
  return (a.recordYear || 0) - (b.recordYear || 0) || compareMatchKickoff(a, b);
}

function historicalRecordYear(label) {
  const full = String(label || '').match(/\b(20\d{2})\b/);
  if (full) return Number(full[1]);
  const short = String(label || '').match(/(?:^|\s)(\d{2})(?=\s*시즌|\/\d{2})/);
  return short ? 2000 + Number(short[1]) : null;
}

function computeOfficialFormGuide(nameEn, nameKo, { includeForfeits = true } = {}) {
  const rows = collectOfficialFormMatches({ includeForfeits }).flatMap(m => {
    const home = m.homeEn === nameEn || (nameKo && m.homeKo === nameKo);
    const away = m.awayEn === nameEn || (nameKo && m.awayKo === nameKo);
    if (home === away) return [];
    const myGoals = home ? m.homeScore : m.awayScore, oppGoals = home ? m.awayScore : m.homeScore;
    return [{ ...m, myGoals, oppGoals, result: myGoals > oppGoals ? 'W' : myGoals < oppGoals ? 'L' : 'D' }];
  });
  return { recentForm: rows.slice(-5) };
}

// For league projections only: awarded outcomes contribute 30% of one real result,
 // with a small bounded W/D/L-only adjustment. Awarded goal margins are never used.
function computeLeagueAwardedTrend(rows, weight = 0.30) {
  const w = Math.max(0, Math.min(1, Number.isFinite(weight) ? weight : 0.30));
  return Object.fromEntries(leagueData.map(t => {
    const recent = rows.filter(m => m.homeEn === t.nameEn || m.awayEn === t.nameEn).slice(-5);
    const signed = recent.reduce((s, m) => s + (m.forfeit ? w * leagueProjectionWeight(m) * Math.sign(m.homeScore - m.awayScore) * (m.homeEn === t.nameEn ? 1 : -1) : 0), 0);
    return [t.nameEn, 0.04 * signed / 5];
  }));
}

function neutralFixtureExpectations(strengths, firstEn, secondEn, weight = 1) {
  const first = strengths.teamHomeAway[firstEn], second = strengths.teamHomeAway[secondEn];
  if (!first || !second) return null;
  const attack = t => applyRecentFormWeight(Math.sqrt(t.homeAttack * t.awayAttack), t.recentFormAttackFactor, weight);
  const defense = t => applyRecentFormWeight(Math.sqrt(t.homeDefense * t.awayDefense), t.recentFormDefenseFactor, weight);
  return [strengths.leagueAvgGoals * attack(first) * defense(second), strengths.leagueAvgGoals * attack(second) * defense(first)];
}

// Shared recent played-match form; the league season baseline always remains league-only.
function computeSingleMatchStrengths(training = collectPredictionMatches(), rows = collectOfficialFormMatches(), leagueProjection = false) {
  return applyOfficialRecentForm(computeTeamHomeAwayStrengths(training), rows, leagueProjection);
}

// 새로 계산한 전력에만 적용한다. 최근 폼 이외의 지수는 바뀌지 않는다.
function applyOfficialRecentForm(strengths, rows, leagueProjection = false) {
  for (const [name, team] of Object.entries(strengths.teamHomeAway)) {
    const recent = rows.filter(m => m.homeEn === name || m.awayEn === name).slice(-5);
    if (!recent.some(m => m.competition !== 'league')) continue;
    let gf = 0, ga = 0, n = 0;
    for (const m of recent) {
      const home = m.homeEn === name;
      const opponent = strengths.teamHomeAway[home ? m.awayEn : m.homeEn];
      // Promotion projections discount every cup result, including known opposition.
      const w = leagueProjection ? leagueProjectionWeight(m) : (m.competition !== 'league' && !opponent ? 0.25 : 1);
      const defense = m.competition !== 'league' && opponent ? Math.sqrt(opponent.homeDefense * opponent.awayDefense) : 1;
      const attack = m.competition !== 'league' && opponent ? Math.sqrt(opponent.homeAttack * opponent.awayAttack) : 1;
      gf += w * (home ? m.homeScore : m.awayScore) / Math.max(0.2, defense);
      ga += w * (home ? m.awayScore : m.homeScore) / Math.max(0.2, attack);
      n += w;
    }
    if (n > 0 && strengths.leagueAvgGoals > 0) {
      const w = n / 5;
      team.recentFormAttackFactor = clampRecentFormFactor(1 + w * (gf / n / strengths.leagueAvgGoals - 1));
      team.recentFormDefenseFactor = clampRecentFormFactor(1 + w * (ga / n / strengths.leagueAvgGoals - 1));
      team.recentFormSample = n;
    }
  }
  return strengths;
}

function computeHeadToHeadAdjustment(strengths, firstEn, secondEn, { rows: formRows = collectOfficialFormMatches(), historyRows = null, beforeDate = null, leagueProjection = false } = {}) {
  const rows = formRows.filter(m =>
    (m.homeEn === firstEn && m.awayEn === secondEn) || (m.homeEn === secondEn && m.awayEn === firstEn));
  const club = 'Chizumulu United FC';
  const opponent = firstEn === club ? secondEn : secondEn === club ? firstEn : null;
  const history = opponent && (historyRows || computeH2HHistory()).find(r => r.nameEn === opponent);
  // Historical notes do not establish the actual venue: treat as neutral.
  const previous = (history?.matches || []).filter(m => ['history', 'upcoming'].includes(m.source) &&
    historicalRecordYear(m.comp || m.compEn) !== null &&
    (beforeDate === null || historicalRecordYear(m.comp || m.compEn) < Number(beforeDate.slice(0, 4))) &&
    !/몰수|forfeit|walkover/i.test([m.resultText, m.scoreText].join(' ')))
    .map(m => ({ homeEn: club, awayEn: opponent, homeScore: m.myGoals, awayScore: m.oppGoals,
      competition: 'historical', predictionVenue: 'neutral', recordYear: historicalRecordYear(m.comp || m.compEn),
      historicalCompetition: String(m.comp || m.compEn || '').replace(/\d+주차|\d+라운드/g, '').trim(),
      historicalWeek: Number((m.comp || '').match(/(\d+)(?:주차|라운드)/)?.[1] || 0) }))
    .sort((a,b) => compareOfficialRecordOrder(a,b) || a.historicalCompetition.localeCompare(b.historicalCompetition) || a.historicalWeek - b.historicalWeek);
  const meetings = previous.concat(rows).sort(compareOfficialRecordOrder).slice(-5);
  const newestYear = Math.max(0, ...meetings.map(m => m.recordYear || 0));
  let residual = 0, sumWeight = 0, neutralCount = 0;
  for (const [i, m] of meetings.entries()) {
    const firstWasHome = m.homeEn === firstEn;
    const homeTeam = leagueData.find(t => t.nameEn === m.homeEn);
    const knownLeagueVenue = m.competition === 'league' && !!(homeTeam?.venue?.nameEn || homeTeam?.venue?.nameKo || Number.isFinite(homeTeam?.venue?.lat))
      && !['neutral','unknown'].includes(m.venueType) && m.haConfirmed !== false;
    let expected;
    if (knownLeagueVenue) {
      const e = rawFixtureExpectations(strengths, m.homeEn, m.awayEn, 0, 0);
      expected = [e.rawExpectedHomeGoals, e.rawExpectedAwayGoals];
    } else {
      neutralCount++;
      expected = neutralFixtureExpectations(strengths, m.homeEn, m.awayEn, 0);
    }
    if (!expected) continue;
    const actualDiff = m.homeScore - m.awayScore;
    const expectedDiff = expected[0] - expected[1];
    // Incomplete dates must not imply exact recency across competitions. Year-only meetings in the same year receive equal weight.
    const w = (leagueProjection ? leagueProjectionWeight(m) : 1) * Math.pow(0.75, newestYear - (m.recordYear || newestYear)) * (m.kickoffDate ? 1 : 0.65);
    residual += w * (firstWasHome ? 1 : -1) * Math.max(-3, Math.min(3, actualDiff - expectedDiff));
    sumWeight += w;
  }
  const delta = sumWeight ? Math.max(-0.05, Math.min(0.05, 0.05 * residual / (sumWeight + 3))) : 0;
  return { firstFactor: 1 + delta, secondFactor: 1 - delta, sample: meetings.length, neutralCount };
}

// Opt-in display / cup-only evidence. Never added to official training or simulation inputs.
function collectFriendlyH2HMatches(firstEn = null, secondEn = null, beforeDate = null) {
  const seen = new Set();
  return (typeof CLUB_FRIENDLIES === 'undefined' ? [] : CLUB_FRIENDLIES).filter(m => {
    if (!m.id || seen.has(m.id) || !m.date || m.forfeit || m.postponed || m.cancelled ||
        ![m.homeScore, m.awayScore].every(n => Number.isInteger(n) && n >= 0) ||
        (beforeDate && m.date >= beforeDate) ||
        (firstEn && !((m.home === firstEn && m.away === secondEn) || (m.home === secondEn && m.away === firstEn)))) return false;
    seen.add(m.id);
    return true;
  }).sort((a,b) => a.date.localeCompare(b.date));
}

// FA Cup match 10 only. Snapshot fitted on 2026-12-31, separate from league simulations.
// NRFA (128 played games) and SULOM (192) Poisson fits: ridge 12 for attack/defence,
// 150 for team venue effects. The regional reference is the mean of six NRFA qualifiers.
// FDH 2025 + Castel 2025/26: 8 and 41 goals in 13 cross-tier ties, adjusted for
// top-flight opposition using 2025 league goals conceded/scored (RSSSF Malawi 2025).
function predictDedzaVenueScenarios(fixture) {
  if (fixture.cupId !== 'faCup2627' || fixture.id !== 'fa-r32-10' ||
      fixture.homeEn !== 'Chizumulu United FC' || fixture.awayEn !== 'Dedza Dynamos FC') return null;
  const chizumulu = { attack:-0.01401583, defence:-0.51275315, venue:0.05920703 };
  const dedza = { attack:-0.20425122, defence:0.15036109, venue:0.01123929 };
  const regional = { attack:0.09500517, defence:-0.25999841 };
  const chizumuluRate = (8 / 11.69747899) * Math.exp(chizumulu.attack - regional.attack + dedza.defence);
  const dedzaRate = (41 / 14.36414566) * Math.exp(dedza.attack + chizumulu.defence - regional.defence);
  const homeFactor = Math.exp(0.38933027 + chizumulu.venue + dedza.venue);
  // The host in the draw does not establish whether the match is at Chiteko.
  const atChiteko = /\bchiteko\b|치테코/i.test([fixture.venueEn, fixture.venueKo].join(' '));
  const sides = fixture.venueType === 'neutral' ? ['neutral'] : atChiteko ? ['home'] : ['home','neutral'];
  return sides.map(side => {
    const factor = side === 'home' ? homeFactor : 1;
    const homeGoals = chizumuluRate * factor, awayGoals = dedzaRate / factor;
    const {grid,total,homeWinPct,drawPct,awayWinPct} = computePoissonGrid(homeGoals,awayGoals,16,0);
    const advance = homeWinPct + drawPct / 2;
    const scores = grid.sort((a,b) => b.p - a.p).slice(0,3).map(({h,a,p}) => ({h,a,pct:100*p/total}));
    return {side,homeGoals,awayGoals,regulation:[homeWinPct,drawPct,awayWinPct],advance:[advance,100-advance],scores};
  });
}

// Cup Prediction Engine 1.0 — isolated read-only inference, never a league training input.
// Only dated, completed evidence strictly before both the prediction day and target fixture.
function predictCupMatchWithFriendlyEvidence(firstEn, secondEn, neutral, beforeDate = null, asOf = new Date(Date.now() + 7200000).toISOString().slice(0,10)) {
  const club = 'Chizumulu United FC';
  const confirmed = name => typeof name === 'string' && name.trim() && !/\s\/\s|\bwinner\b|\bTBD\b|\bTBA\b/i.test(name);
  if (!confirmed(firstEn) || !confirmed(secondEn) || firstEn === secondEn || ![firstEn, secondEn].includes(club)) return null;
  const date = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  const cutoff = date(beforeDate) && beforeDate < asOf ? beforeDate : asOf;
  const eligible = m => date(m.kickoffDate) && m.kickoffDate < cutoff && !m.forfeit && !m.cancelled && !m.canceled && !m.postponed && !m.movedToWeek;
  const scored = m => [m.homeScore,m.awayScore].every(n => Number.isInteger(n) && n >= 0);
  const clamp = (n, min, max) => Math.max(min,Math.min(max,n));
  const normalize = s => String(s || '').toLowerCase().normalize('NFKC').replace(/\bfc\b/g,'').replace(/[^a-z0-9가-힣]/g,'');
  const cups = getCups();
  const tiers = new Map(), aliases = new Map();
  const register = (name, tier, names = []) => {
    if (!name) return;
    const key = normalize(name);
    if (tier && !tiers.has(key)) tiers.set(key,tier);
    for (const alias of names) aliases.set(normalize(alias),key);
  };
  for (const t of leagueData) register(t.nameEn,3,[t.nameKo]);
  const fa = cups.find(c => c.id === 'faCup2627');
  if (fa) {
    if (fa.divisionTwoAsOf < cutoff) for (const t of fa.divisionTwo || []) register(t.en,2,[t.ko,...(t.aliases || [])]);
    for (const r of fa.stages || fa.bracket || []) if (r.entrantsAsOf < cutoff) for (const t of r.entrants || []) register(t.en,1,[t.ko]);
    for (const region of fa.regionalQualifiers || []) for (const group of region.groups || []) {
      // District cup winners are not evidence of league membership.
      const tier = {'National Division League':2,'Regional League One':3,'Regional League Two':4}[group.labelEn];
      const knownAt = group.rankAsOf || group.clusterAsOf || fa.divisionTwoAsOf;
      for (const t of group.teams || []) register(t.en,knownAt < cutoff ? tier : null,[t.ko,...(t.aliases || [])]);
    }
  }
  const key = s => aliases.get(normalize(s)) || normalize(s);
  const first = key(firstEn), second = key(secondEn);
  // Fixture-scoped historical achievements: not match results, league membership,
  // goal samples, or evidence of winning either district final.
  const karonga = key('Karonga Pirates FC');
  const karongaFixture = !!beforeDate &&
    ((first === key(club) && second === karonga) || (second === key(club) && first === karonga)) &&
    (fa?.rounds || []).some(r => (r.matches || []).some(m => m.id === 'north-r2-4' &&
      m.date === beforeDate && [key(m.home),key(m.away)].includes(karonga) &&
      [key(m.home),key(m.away)].includes(key(club))));
  const districtFinals = karongaFixture ? [
    { date: '2024-08-31', competition: 'Castel Challenge Cup', stage: 'Karonga district final', opponent: 'Chicago FC', source: 'https://malawiguardian.com/five-north-castel-challenge-cup-district-finals-set/' },
    { date: '2026-01-04', competition: 'NBM U23 Championship 2025/26', stage: 'Karonga district final', opponent: 'Karonga United Reserves', source: 'https://fam.mw/national-bank-championship-district-finals-set-to-ignite-this-weekend/' }
  ].filter(e => e.date < cutoff) : [];
  // At most 0.20 of the existing cup-form signal; decay older evidence with a
  // one-year half-life and halve youth-tournament relevance to senior football.
  const districtFinalSignal = Math.min(0.20, districtFinals.reduce((sum,e) =>
    sum + 0.10 * Math.pow(0.5,(Date.parse(cutoff)-Date.parse(e.date))/(365.25*86400000)) *
      (e.competition.startsWith('NBM U23') ? 0.5 : 1), 0));
  const cupExperience = districtFinalSignal * (first === karonga ? 1 : -1);
  const seen = new Set(), rows = [];
  function add(m) {
    if (!eligible(m) || !confirmed(m.homeEn) || !confirmed(m.awayEn) || key(m.homeEn) === key(m.awayEn)) return;
    const home = key(m.homeEn), away = key(m.awayEn);
    const id = [m.competition,m.kickoffDate,...[home,away].sort()].join('|');
    if (seen.has(id)) return;
    const score = scored(m) && !m.scoreUnknown;
    if (!score && !['home','away'].includes(m.winnerSide)) return;
    seen.add(id);
    rows.push({...m,home,away,score,weight:score ? 1 : 0.35});
  }
  const training = collectPredictionMatches().filter(m => eligible(m) && scored(m));
  for (const m of training) add({...m,competition:'league'});
  for (const cup of cups) for (const round of cup.rounds || []) for (const m of round.matches || []) {
    const scoreUnknown = m.scoreUnknown || /score (?:unknown|unconfirmed|unavailable)|listed as qualifier/i.test(m.winnerSource || '');
    add({...m,homeEn:m.home,awayEn:m.away,kickoffDate:m.date,competition:cup.id,
      scoreUnknown,winnerSide:m.winnerSide || cupWinnerSide(m)});
  }
  for (const m of collectFriendlyH2HMatches(null,null,cutoff)) add({...m,homeEn:m.home,awayEn:m.away,kickoffDate:m.date,competition:'friendly'});
  rows.sort((a,b) => a.kickoffDate.localeCompare(b.kickoffDate));
  const sideRows = (name, source = rows) => source.flatMap(m => {
    if (m.home !== name && m.away !== name) return [];
    const home = m.home === name;
    const gf = m.score ? (home ? m.homeScore : m.awayScore) : null;
    const ga = m.score ? (home ? m.awayScore : m.homeScore) : null;
    return [{...m,opponent:home ? m.away : m.home,gf,ga,
      result:m.score ? Math.sign(gf-ga) : (m.winnerSide === (home ? 'home' : 'away') ? 1 : -1)}];
  });
  const official = rows.filter(m => m.competition !== 'friendly');
  const a = sideRows(first,official), b = sideRows(second,official);
  const af = sideRows(first,rows.filter(m=>m.competition==='friendly')), bf = sideRows(second,rows.filter(m=>m.competition==='friendly'));
  if (!(a.length+b.length+af.length+bf.length) ||
      (!a.length && !af.length && !tiers.has(first)) || (!b.length && !bf.length && !tiers.has(second))) return null;
  const strengths = computeTeamHomeAwayStrengths(training);
  // Same-tier baseline via shared neutral rating; unknown tier receives average prior.
  const rating = name => {
    const t = strengths.teamHomeAway[name];
    return t ? clamp(Math.log(Math.sqrt(t.homeAttack*t.awayAttack)/Math.sqrt(t.homeDefense*t.awayDefense)),-1,1) : 0;
  };
  const firstTier = tiers.get(first), secondTier = tiers.get(second);
  const leagueSignal = clamp(rating(firstEn)-rating(secondEn)+(firstTier && secondTier ? (secondTier-firstTier)*0.55 : 0),-1.5,1.5);
  const form = (rs, prior = 4) => rs.reduce((s,m)=>s+m.weight*m.result,0)/(prior+rs.reduce((s,m)=>s+m.weight,0));
  const recentA = a.slice(-5), recentB = b.slice(-5);
  const cupRows = rs => rs.filter(m=>m.competition!=='league');
  const ca = cupRows(a), cb = cupRows(b);
  const scoredRate = rs => {
    const ss = rs.filter(m=>m.score).slice(-10);
    return ss.reduce((s,m)=>s+clamp(m.gf-m.ga,-3,3),0)/(5+ss.length)/2;
  };
  const common = [...new Set(a.map(m=>m.opponent))].filter(n=>b.some(m=>m.opponent===n) && n!==first && n!==second);
  const commonSignal = common.length ? common.reduce((sum,n)=>sum+form(a.filter(m=>m.opponent===n),2)-form(b.filter(m=>m.opponent===n),2),0)/common.length : 0;
  // Fixed weights; missing features remain zero instead of reallocating to scarce evidence.
  // Neutral venue contributes zero (no speculative travel penalty); common opposition is part of form.
  const signal = 0.30*leagueSignal + 0.30*clamp(form(recentA)-form(recentB)+0.35*commonSignal,-1.5,1.5)
    + 0.20*clamp(scoredRate(a)-scoredRate(b),-1.5,1.5)
    + 0.10*clamp(form(ca)-form(cb)+cupExperience,-1.5,1.5)
    + 0.05*0 + 0.05*clamp(form(af)-form(bf),-1,1);
  const effective = rs => rs.reduce((n,m)=>n+m.weight,0);
  const sample = Math.min(effective(a),effective(b));
  const confidence = sample >= 10 && firstTier && secondTier ? 'high' : sample >= 5 ? 'medium' : sample > 0 ? 'low' : 'insufficient';
  const shrink = 0.35+0.65*sample/(sample+4);
  const edge = clamp(signal*shrink,-0.75,0.75);
  const avg = clamp(strengths.leagueAvgGoals,0.9,2.3);
  const g = computePoissonGrid(avg*Math.exp(edge),avg*Math.exp(-edge));
  const shootouts = (rs,name) => rs.filter(m=>m.score && m.gf===m.ga && /^\d+\s*:\s*\d+$/.test(m.pso || '')).map(m=>{
    const [h,a] = m.pso.split(':').map(Number);
    return (m.home===name ? h>a : a>h) ? 1 : 0;
  });
  const pa = shootouts(a,first), pb = shootouts(b,second);
  const penaltyAssumption = pa.length<5 || pb.length<5;
  const pkRate = p => (p.reduce((s,v)=>s+v,0)+3)/(p.length+6);
  const penaltyFirst = penaltyAssumption ? 0.5 : clamp(0.5+(pkRate(pa)-pkRate(pb))/2,0.3,0.7);
  const firstAdvancePct = g.homeWinPct + g.drawPct*penaltyFirst;
  const actual = rows.filter(m=>[first,second].includes(m.home)||[first,second].includes(m.away));
  return {...g, predictedHomeGoals:g.bestH,predictedAwayGoals:g.bestA,
    firstAdvancePct,secondAdvancePct:100-firstAdvancePct,penaltyAssumption,penaltyFirst,confidence,
    firstSample:a.length,secondSample:b.length,officialSample:actual.filter(m=>m.competition!=='friendly').length,
    scoredSample:actual.filter(m=>m.competition!=='friendly'&&m.score).length,
    outcomeOnlySample:actual.filter(m=>m.competition!=='friendly'&&!m.score).length,
    friendlySample:actual.filter(m=>m.competition==='friendly').length,friendlyWeight:0.05,
    commonSample:common.length,districtFinalEvidence:districtFinals,districtFinalSignal,unknownOpponentPrior:!firstTier||!secondTier,firstTier:firstTier||null,secondTier:secondTier||null};
}

function predictNeutralMatch(firstEn, secondEn) {
  const strengths = computeSingleMatchStrengths();
  const expected = neutralFixtureExpectations(strengths, firstEn, secondEn);
  if (!expected) return null;
  const h2h = computeHeadToHeadAdjustment(strengths, firstEn, secondEn);
  const firstGoals = expected[0] * h2h.firstFactor;
  const secondGoals = expected[1] * h2h.secondFactor;
  // 홈·원정별 득점 오차 보정은 제외하고 리그의 저득점 보정은 적용합니다.
  const { rho } = getDCRho();
  return { ...computePoissonGrid(firstGoals, secondGoals, undefined, rho), h2h };
}

function predictSingleMatch(homeEn, homeKo, awayEn, awayKo) {
  // 팀별 홈/원정 특화 공격·수비 지수(축소추정 적용)를 사용합니다.
  // 예: homeHA.homeAttack — 이 팀이 "홈에서" 리그 평균 홈팀 대비 얼마나
  // 더/덜 넣는지. HOME_ADVANTAGE/AWAY_DISADVANTAGE는 homeBaseline/
  // awayBaseline 안에 이미 반영되어 있으므로 별도로 다시 곱하지 않습니다.
  const training = collectPredictionMatches();
  const form = collectOfficialFormMatches({ official: training });
  const current = computeSingleMatchStrengths(training, form);
  const strengths = leagueForecastStrengthsForFixtures(current, training.length)(homeEn, awayEn);
  const { leagueAvgGoals } = strengths;
  const { homeHA, awayHA, homeAttack, homeDefense, awayAttack, awayDefense, sharedVenue,
    rawExpectedHomeGoals, rawExpectedAwayGoals } = rawFixtureExpectations(strengths, homeEn, awayEn);

  // computeAiPredictionTrackRecord()는 라운드 전체를 처음부터 다시 훑는 비용이
  // 큰 함수라, runMonteCarloSimulation과 동일하게 여기서도 딱 한 번만 호출해서
  // 자동 보정 계수와 Dixon-Coles ρ 양쪽에 재사용합니다(예전에는 getAutoCorrectionFactors와
  // getDCRho가 각자 내부에서 이 함수를 따로 호출해 같은 백테스트를 두 번 돌렸습니다).
  const track = (typeof computeAiPredictionTrackRecord === 'function') ? computeAiPredictionTrackRecord() : null;

  // AI 예측 성적표에 쌓인 "기대 득점 vs 실제 득점" 오차 패턴을 반영해
  // 기대 득점을 자동으로 보정합니다(표본이 부족하면 보정 계수는 1로 유지됩니다).
  // 홈팀의 "홈에서의" 결정력 보정 + 원정팀의 "원정에서의" 결정력 보정을 각각
  // 팀별로 적용합니다(표본이 적은 팀은 리그 전역 계수 쪽으로 축소추정됩니다).
  const correction = getFixtureCorrectionFactors(homeEn, awayEn, track);
  const h2h = computeHeadToHeadAdjustment(strengths, homeEn, awayEn, { rows: form });
  const expectedHomeGoals = applyGoalCorrection(rawExpectedHomeGoals, correction.mode, correction.homeFactor, correction.homeOffset) * h2h.firstFactor;
  const expectedAwayGoals = applyGoalCorrection(rawExpectedAwayGoals, correction.mode, correction.awayFactor, correction.awayOffset) * h2h.secondFactor;

  // Dixon-Coles 저득점 보정(ρ) — 표본이 부족하면 rho=0이라 아래 호출은
  // 순수 독립 포아송 격자와 동일합니다.
  const dc = getDCRho(track);
  const { grid, total, rho, homeWinPct, drawPct, awayWinPct } = computePoissonGrid(expectedHomeGoals, expectedAwayGoals, undefined, dc.rho);

  const sortedGrid = grid.slice().sort((a, b) => b.p - a.p);
  const topScorelines = sortedGrid.slice(0, 3).map(g => ({
    home: g.h, away: g.a, pct: (g.p / total) * 100
  }));

  return {
    expectedHomeGoals, expectedAwayGoals,
    rawExpectedHomeGoals, rawExpectedAwayGoals, h2h,
    homeWinPct, drawPct, awayWinPct, sharedVenue,
    topScorelines,
    predictedHomeGoals: topScorelines[0].home,
    predictedAwayGoals: topScorelines[0].away,
    // 이 매치업에서 양 팀이 실제로 적용받는 장소별 지수
    // (최근 폼까지 반영된 최종값 — 실제 기대 득점 계산에 쓰인 값과 동일)
    homeAttack, homeDefense, awayAttack, awayDefense,
    homeSample: homeHA.homeSample, awaySample: sharedVenue ? awayHA.homeSample : awayHA.awaySample,
    leagueAvgGoals,
    correctionApplied: correction.active,
    correctionMode: correction.mode,
    homeCorrectionFactor: correction.homeFactor,
    awayCorrectionFactor: correction.awayFactor,
    homeCorrectionOffset: correction.homeOffset,
    awayCorrectionOffset: correction.awayOffset,
    correctionSampleSize: correction.n,
    homeCorrectionTeamSample: correction.homeTeamSample || 0,
    awayCorrectionTeamSample: correction.awayTeamSample || 0,
    dcApplied: dc.active,
    dcRho: rho,
    dcSampleSize: dc.n,
    // 최근 5경기 폼이 이 매치업의 공격/수비 지수에 실제로 얼마나 반영됐는지
    // (1.0이면 최근 폼 영향 없음, RECENT_FORM_MAX_ADJUST 범위 내에서 가감됨)
    homeRecentFormAttackFactor: homeHA.recentFormAttackFactor,
    homeRecentFormDefenseFactor: homeHA.recentFormDefenseFactor,
    awayRecentFormAttackFactor: awayHA.recentFormAttackFactor,
    awayRecentFormDefenseFactor: awayHA.recentFormDefenseFactor
  };
}

// 위 확률 계산 결과 + 순위/최근폼을 엮어서 자연어 코멘트를 자동 생성합니다.
// (진짜 LLM이 아니라, 수치 차이 구간에 따라 미리 정해둔 표현을 조합하는 규칙 기반 코멘트입니다.)
function buildAiPredictionNarrative(params) {
  const {
    homeName, awayName, pred, homeRank, awayRank, homeForm, awayForm, isKorean
  } = params;

  const favPct = Math.max(pred.homeWinPct, pred.drawPct, pred.awayWinPct);
  const isDrawFav = pred.drawPct === favPct;
  const homeFav = !isDrawFav && pred.homeWinPct >= pred.awayWinPct;
  const favName = isDrawFav ? null : (homeFav ? homeName : awayName);
  const favPctRounded = Math.round(favPct);

  function formWDL(form) {
    if (!form || !form.recentForm || !form.recentForm.length) return null;
    let w = 0, d = 0, l = 0;
    form.recentForm.forEach(m => {
      if (m.result === 'W') w++; else if (m.result === 'D') d++; else l++;
    });
    return { w, d, l, n: form.recentForm.length };
  }
  const hForm = formWDL(homeForm);
  const aForm = formWDL(awayForm);

  const lines = [];

  if (isDrawFav) {
    lines.push(isKorean
      ? `무승부 확률이 ${favPctRounded}%로 가장 높아요.`
      : `Both sides look evenly matched, and a draw is the single most likely result (${favPctRounded}%).`);
  } else if (favPctRounded < 45) {
    lines.push(isKorean
      ? `${favName} 승리 확률은 ${favPctRounded}%로 근소하게 앞서요.`
      : `${favName} has a slight edge (${favPctRounded}% win chance), but this looks like a close, even contest.`);
  } else if (favPctRounded < 60) {
    lines.push(isKorean
      ? `${favName}의 승리 확률은 ${favPctRounded}%예요.`
      : `${favName} is projected as the moderate favorite (${favPctRounded}% win chance).`);
  } else {
    lines.push(isKorean
      ? `${favName}의 승리 확률이 ${favPctRounded}%로 높아요.`
      : `${favName} looks like a clear favorite here (${favPctRounded}% win chance).`);
  }

  // 공수 지수 비교
  if (pred.sharedVenue) {
    lines.push(isKorean
      ? '두 팀이 같은 구장을 사용해 두 팀 모두 홈 경기 전력 지수를 적용했어요.'
      : 'Both teams share this ground, so both use their home strength ratings.');
  }
  const atkDiff = pred.homeAttack - pred.awayAttack;
  if (Math.abs(atkDiff) >= 0.15) {
    const strongerAtk = atkDiff > 0 ? homeName : awayName;
    lines.push(isKorean
      ? `${strongerAtk}의 공격 지수가 더 높아요.`
      : `${strongerAtk} has the higher attack rating in this matchup.`);
  }
  const defDiff = pred.awayDefense - pred.homeDefense; // 값이 낮을수록(실점 적을수록) 수비가 좋음
  if (Math.abs(defDiff) >= 0.15) {
    const strongerDef = defDiff > 0 ? homeName : awayName;
    lines.push(isKorean
      ? `수비에서는 ${strongerDef} 쪽이 앞서요.`
      : `${strongerDef}'s stronger defensive rating lowers its expected goals conceded.`);
  }

  // 순위 비교
  if (homeRank && awayRank && homeRank !== awayRank) {
    const higher = homeRank < awayRank ? homeName : awayName;
    const gap = Math.abs(homeRank - awayRank);
    if (gap >= 3) {
      lines.push(isKorean
      ? `${higher}의 리그 순위가 ${gap}계단 높아요.`
        : `${higher} is ${gap} places higher in the current standings.`);
    }
  }

  // 최근 폼 비교
  if (hForm && aForm) {
    const hGood = hForm.w >= Math.ceil(hForm.n * 0.6);
    const aGood = aForm.w >= Math.ceil(aForm.n * 0.6);
    if (hGood && !aGood) {
      lines.push(isKorean
      ? `${homeName}, 최근 ${hForm.n}경기에서 ${hForm.w}승을 거뒀어요.`
        : `${homeName} also arrives in good form, with ${hForm.w} wins in its last ${hForm.n} games.`);
    } else if (aGood && !hGood) {
      lines.push(isKorean
      ? `${awayName}, 최근 ${aForm.n}경기에서 ${aForm.w}승을 거뒀어요.`
        : `${awayName} arrives in good form too, with ${aForm.w} wins in its last ${aForm.n} games, which is a potential upset factor.`);
    }
  }

  lines.push(isKorean
      ? `가장 유력한 스코어는 ${homeName} ${pred.predictedHomeGoals}–${pred.predictedAwayGoals} ${awayName}입니다.`
    : `Most likely scoreline: ${homeName} ${pred.predictedHomeGoals} - ${pred.predictedAwayGoals} ${awayName}.`);

  return lines;
}

// ============================================================
// AI 예측 적중률 트래커 (computeAiPredictionTrackRecord)
// ------------------------------------------------------------
// "지금까지 쌓인 실제 결과를 바탕으로, 그 경기가 열리기 '직전'까지의
// 데이터만 가지고 predictSingleMatch와 동일한 포아송 모델을 돌렸다면
// 어떤 예측이 나왔을까"를 경기일 순서대로 재현(백테스트)한 뒤,
// 실제 스코어와 비교해 적중률을 계산합니다.
//
// 별도 저장소 없이도 매번 roundsData 전체를 훑어 재계산하기 때문에,
// 새 라운드 결과가 roundsData에 추가되기만 하면 트랙레코드도 자동으로
// 함께 늘어납니다.
//
// 반환값:
//   rows: 경기별 { weekNum, home/away 정보, 예측 확률/스코어,
//                  실제 스코어, wdlCorrect, exactScoreCorrect,
//                  goalErrorHome/Away, lowConfidence }
//   summary: 두 팀 모두 이전 경기 결과가 있는 경기의 통계
//   summaryAll: 날짜가 있는 모든 실제 경기의 통계(참고용)
// 후보 성적과 실제로 선택한 예측을 각각 계산합니다. 같은 날짜의 결과는
// 해당 날짜의 예측과 모델 선택을 모두 끝낸 뒤 학습에 반영합니다.
const FORECAST_VARIANTS = ['raw', 'corrected', 'add', 'dc'];
let _trackRecordCache = null;
let _trackRecordCacheKey = null;

function computeAiPredictionTrackRecord() {
  const matches = collectPredictionMatches().filter(m => m.kickoffDate);
  const key = JSON.stringify([
    matches.map(m => [m.roundKey, m.kickoffDate, m.kickoffTime, m.homeEn, m.awayEn, m.homeScore, m.awayScore]),
    collectOfficialFormMatches({ official: [] })
  ]);
  if (_trackRecordCache === null || _trackRecordCacheKey !== key) {
    _trackRecordCache = _computeAiPredictionTrackRecordUncached(matches);
    _trackRecordCacheKey = key;
  }
  return _trackRecordCache;
}

function chooseForecastVariant(scores, dcSampleOk) {
  let selected = 'raw';
  for (const candidate of FORECAST_VARIANTS.slice(1)) {
    if (candidate === 'dc' && !dcSampleOk) continue;
    // 확률 오차가 줄고, 실제 결과에 부여한 확률의 로그 손실도 악화되지 않아야 채택합니다.
    // 같은 점수면 앞에 있는 단순한 모델을 유지합니다.
    if (scores[candidate].brier < scores[selected].brier - 1e-9 &&
        scores[candidate].logLoss <= scores.raw.logLoss + 1e-9) {
      selected = candidate;
    }
  }
  return selected;
}

function _computeAiPredictionTrackRecordUncached(matches = collectPredictionMatches().filter(m => m.kickoffDate)) {
  const rows = [];
  const calibrationByDate = new Map();
  const played = [];
  const seenTeams = new Set();
  const totals = { expHome: 0, actHome: 0, expAway: 0, actAway: 0, n: 0 };
  const byTeam = {};
  const dcHistory = [];
  const scores = Object.fromEntries(FORECAST_VARIANTS.map(name => [name, { brier: 0, logLoss: 0 }]));

  function calibration() {
    const currentCorrection = computeCorrectionFromTotals(totals);
    const currentAdditiveCorrection = computeCorrectionFromTotalsAdditive(totals);
    const currentTeamCorrections = {};
    const currentTeamAdditiveCorrections = {};
    if (currentCorrection.active) {
      for (const [team, result] of Object.entries(byTeam)) {
        const home = computeTeamCorrectionFactor(result.home, currentCorrection.homeFactor);
        const away = computeTeamCorrectionFactor(result.away, currentCorrection.awayFactor);
        currentTeamCorrections[team] = { homeFactor: home.factor, homeN: home.n, awayFactor: away.factor, awayN: away.n };
        const homeAdd = computeTeamCorrectionOffsetAdditive(result.home, currentAdditiveCorrection.homeOffset);
        const awayAdd = computeTeamCorrectionOffsetAdditive(result.away, currentAdditiveCorrection.awayOffset);
        currentTeamAdditiveCorrections[team] = {
          homeOffset: homeAdd.offset, homeN: homeAdd.n, awayOffset: awayAdd.offset, awayN: awayAdd.n
        };
      }
    }
    const dcSampleOk = dcHistory.length >= DC_RHO_MIN_SAMPLES;
    const estimatedDCRho = dcSampleOk ? estimateDixonColesRho(dcHistory) : 0;
    const selectedVariant = currentCorrection.active ? chooseForecastVariant(scores, dcSampleOk) : 'raw';
    return {
      currentCorrection, currentTeamCorrections, currentAdditiveCorrection, currentTeamAdditiveCorrections,
      selectedVariant,
      correctionModeUsed: selectedVariant === 'raw' ? 'off' : (selectedVariant === 'add' ? 'additive' : 'ratio'),
      estimatedDCRho, dcSampleOk, currentDCSampleSize: dcHistory.length,
      currentDCActive: selectedVariant === 'dc', currentDCRho: selectedVariant === 'dc' ? estimatedDCRho : 0
    };
  }

  function teamSide(team, side) {
    if (!byTeam[team]) byTeam[team] = { home: { n: 0, exp: 0, act: 0 }, away: { n: 0, exp: 0, act: 0 } };
    return byTeam[team][side];
  }

  function evaluate(m, expectedHomeGoals, expectedAwayGoals, rho = 0) {
    const grid = computePoissonGrid(expectedHomeGoals, expectedAwayGoals, undefined, rho);
    const probs = { H: grid.homeWinPct / 100, D: grid.drawPct / 100, A: grid.awayWinPct / 100 };
    const actualResult = m.homeScore > m.awayScore ? 'H' : (m.homeScore < m.awayScore ? 'A' : 'D');
    const predictedResult = probs.H >= probs.D && probs.H >= probs.A ? 'H' : (probs.A >= probs.D ? 'A' : 'D');
    return {
      expectedHomeGoals, expectedAwayGoals,
      homeWinPct: grid.homeWinPct, drawPct: grid.drawPct, awayWinPct: grid.awayWinPct,
      predictedHomeGoals: grid.bestH, predictedAwayGoals: grid.bestA, predictedResult, actualResult,
      wdlCorrect: predictedResult === actualResult,
      exactScoreCorrect: grid.bestH === m.homeScore && grid.bestA === m.awayScore,
      goalErrorHome: Math.abs(expectedHomeGoals - m.homeScore),
      goalErrorAway: Math.abs(expectedAwayGoals - m.awayScore),
      brierScore: Object.keys(probs).reduce((sum, key) => sum + (probs[key] - (key === actualResult ? 1 : 0)) ** 2, 0),
      logLoss: -Math.log(Math.max(1e-15, probs[actualResult]))
    };
  }

  function variants(m, strength, model, h2h = { firstFactor: 1, secondFactor: 1 }) {
    const { rawExpectedHomeGoals: hg, rawExpectedAwayGoals: ag } = rawFixtureExpectations(strength, m.homeEn, m.awayEn);
    const ratio = getFixtureCorrectionFactors(m.homeEn, m.awayEn, model, 'ratio');
    const additive = getFixtureCorrectionFactors(m.homeEn, m.awayEn, model, 'additive');
    const ratioHome = applyGoalCorrection(hg, ratio.mode, ratio.homeFactor, ratio.homeOffset);
    const ratioAway = applyGoalCorrection(ag, ratio.mode, ratio.awayFactor, ratio.awayOffset);
    const score = (home, away, rho) => evaluate(m, home * h2h.firstFactor, away * h2h.secondFactor, rho);
    return {
      raw: score(hg, ag),
      corrected: score(ratioHome, ratioAway),
      add: score(applyGoalCorrection(hg, additive.mode, additive.homeFactor, additive.homeOffset),
        applyGoalCorrection(ag, additive.mode, additive.awayFactor, additive.awayOffset)),
      dc: score(ratioHome, ratioAway, model.estimatedDCRho)
    };
  }

  const officialRows = collectOfficialFormMatches({ official: matches });
  const historyRows = computeH2HHistory({ includeCupResults: false });
  let model = calibration();
  for (let start = 0; start < matches.length;) {
    const matchDate = matches[start].kickoffDate;
    let end = start + 1;
    while (end < matches.length && matches[end].kickoffDate === matchDate) end++;
    const day = matches.slice(start, end);
    // 자동 보정과 ρ는 검증 당시와 같은 이번 시즌 리그 예측 오차로 학습한다.
    // 화면의 성적표에는 그날 사용 가능했던 공식전 폼·지난 시즌 전력·맞대결도 적용한다.
    const strength = computeTeamHomeAwayStrengths(played);
    const calibrationForecasts = day.map(m => variants(m, strength, model));
    const form = officialRows.filter(m => m.kickoffDate ? m.kickoffDate < matchDate : m.recordYear < Number(matchDate.slice(0, 4)));
    applyOfficialRecentForm(strength, form);
    const strengthFor = leagueForecastStrengthsForFixtures(strength, played.length);
    const dayRows = day.map(m => {
      const active = strengthFor(m.homeEn, m.awayEn);
      const h2h = computeHeadToHeadAdjustment(active, m.homeEn, m.awayEn, { rows: form, historyRows, beforeDate: matchDate });
      const forecasts = variants(m, active, model, h2h);
      return {
        roundKey: m.roundKey, weekNum: Number(m.roundKey.replace('round', '')), kickoffDate: matchDate,
        homeEn: m.homeEn, homeKo: m.homeKo, awayEn: m.awayEn, awayKo: m.awayKo,
        homeScore: m.homeScore, awayScore: m.awayScore,
        lowConfidence: !seenTeams.has(m.homeEn) || !seenTeams.has(m.awayEn),
        selectedVariant: model.selectedVariant, forecasts, ...forecasts[model.selectedVariant]
      };
    });
    rows.push(...dayRows);
    dayRows.forEach((r, index) => {
      if (r.lowConfidence) return;
      const forecasts = calibrationForecasts[index];
      const raw = forecasts.raw;
      totals.n++;
      totals.expHome += raw.expectedHomeGoals;
      totals.actHome += r.homeScore;
      totals.expAway += raw.expectedAwayGoals;
      totals.actAway += r.awayScore;
      const home = teamSide(r.homeEn, 'home');
      const away = teamSide(r.awayEn, 'away');
      home.n++; home.exp += raw.expectedHomeGoals; home.act += r.homeScore;
      away.n++; away.exp += raw.expectedAwayGoals; away.act += r.awayScore;
      const ratio = forecasts.corrected;
      dcHistory.push({ x: r.homeScore, y: r.awayScore, lambda: ratio.expectedHomeGoals, mu: ratio.expectedAwayGoals });
      FORECAST_VARIANTS.forEach(key => {
        scores[key].brier += forecasts[key].brierScore;
        scores[key].logLoss += forecasts[key].logLoss;
      });
    });
    day.forEach(m => {
      played.push(m);
      seenTeams.add(m.homeEn);
      seenTeams.add(m.awayEn);
    });
    model = calibration();
    calibrationByDate.set(matchDate, model);
    start = end;
  }

  function summarize(list, variant) {
    const n = list.length;
    if (!n) return null;
    const forecasts = variant ? list.map(r => r.forecasts[variant]) : list;
    const mean = get => forecasts.reduce((sum, r) => sum + get(r), 0) / n;
    return {
      n, wdlAccuracyPct: 100 * mean(r => +r.wdlCorrect),
      exactScoreAccuracyPct: 100 * mean(r => +r.exactScoreCorrect),
      avgGoalError: mean(r => (r.goalErrorHome + r.goalErrorAway) / 2),
      avgBrierScore: mean(r => r.brierScore), avgLogLoss: mean(r => r.logLoss)
    };
  }
  const eligible = rows.filter(r => !r.lowConfidence);
  return {
    rows, calibrationByDate, summary: summarize(eligible), summaryAll: summarize(rows),
    summaryRaw: summarize(eligible, 'raw'), summaryCorrected: summarize(eligible, 'corrected'),
    summaryAdditive: summarize(eligible, 'add'), summaryDC: summarize(eligible, 'dc'),
    ...model
  };
}

// ============================================================================
// ===== NRFA 음벨와컵 2026 (NRFA M'mbelwa Cup 2026) =====
// ----------------------------------------------------------------------------
// 컵대회 화면(#cupView)이 읽는 데이터입니다. 대진/일정이 발표되면 아래 rounds만 채우면
// 화면이 자동으로 그려집니다. (rounds가 비어 있으면 "대진 발표 대기 중" 안내가 나옵니다.)
//   - status: 'upcoming'(개막 전) | 'live'(진행 중) | 'finished'(종료)
//   - rounds[].matches[].home / away : 리그와 같은 영문 팀명(nameEn). 리그 소속 팀이면 로고가 자동으로 붙고,
//     리그 밖의 팀이면 이름만 표시됩니다. (한글명은 homeKo / awayKo 로 따로 줄 수 있습니다.)
//   - 점수: homeScore / awayScore (미정이면 생략), 승부차기는 pso: '4:2' 처럼 문자열
//   - date: 'YYYY-MM-DD', time: 'HH:MM', venueKo / venueEn 은 선택
//   - 홈·원정이 확정되면 home / away에 실제 홈팀과 원정팀을 넣고 haConfirmed: true로 표시합니다.
//   - haConfirmed를 생략하면 경기장이 등록된 대진은 홈·원정이 확정된 것으로 표시합니다.
//   예) { labelKo: '16강', labelEn: 'Round of 16', matches: [
//          { home: 'Chizumulu United FC', away: 'Jenda United FC', date: '2026-11-07', time: '14:00', venueKo: '치테코 커뮤니티 그라운드' } ] }
// ============================================================================
// ----------------------------------------------------------------------------
// 컵대회는 cupTournaments 배열에 대회별로 한 항목씩 넣습니다. (컵 화면 상단 칩으로 전환, 배열 첫 항목이 기본 화면)
//   - organizerKo / organizerEn : 주최 (컵 화면 맨 위 작은 문구에 표시)
//   - logoSrc : 컵 화면 상단 로고 (없으면 트로피 아이콘)
//   - infoKo / infoEn : 소개 표 [[항목, 내용], ...]   - scheduleKo / scheduleEn : 일정표 [[날짜, 내용], ...]
//   - 날짜가 아직 안 나온 부분은 '추후 발표'로 두고, 확정되면 고쳐 주세요.
// ----------------------------------------------------------------------------
function cupWinnerSide(match) {
  if (!match || match.postponed) return '';
  if (!Number.isInteger(match.homeScore) || !Number.isInteger(match.awayScore)) {
    // A published qualifier can establish the winner without establishing any score.
    if (match.homeScore != null || match.awayScore != null) return '';
    const side = match.winnerSide;
    return (side === 'home' || side === 'away') && typeof match[side] === 'string' && match[side].trim() && !match[side].includes(' / ') ? side : '';
  }
  const [homePenalties, awayPenalties] = /^\d+\s*:\s*\d+$/.test(match.pso || '') ? match.pso.split(':').map(Number) : [0, 0];
  const difference = match.homeScore - match.awayScore || homePenalties - awayPenalties;
  if (difference) return difference > 0 ? 'home' : 'away';
  // A verified cup qualifier can be known even when the shootout score is absent.
  if (!match.pso && ['home', 'away'].includes(match.winnerSide) && typeof match[match.winnerSide] === 'string' && match[match.winnerSide].trim() && !match[match.winnerSide].includes(' / ')) return match.winnerSide;
  return '';
}

function resolveCupPlayoffWinners(cup) {
  if (!cup.rounds?.some(round => round?.matches?.some(match => match?.homeWinnerOf || match?.awayWinnerOf))) return cup;
  const winners = new Map();
  const rounds = cup.rounds.map(round => !Array.isArray(round?.matches) ? round : ({
    ...round,
    matches: round.matches.map(match => {
      if (!match) return match;
      let resolved = match;
      for (const side of ['home', 'away']) {
        const qualifier = winners.get(match[side + 'WinnerOf']);
        if (qualifier && (!match[side] || match[side].includes(' / '))) {
          resolved = { ...resolved, [side]: qualifier.en, [side + 'Ko']: qualifier.ko };
        }
      }
      const side = cupWinnerSide(resolved);
      const team = resolved[side];
      if (resolved.id && team && !team.includes(' / ')) {
        winners.set(resolved.id, { en: team, ko: resolved[side + 'Ko'] || team });
      }
      return resolved;
    })
  }));
  return { ...cup, rounds };
}

// Attach national draw metadata to real fixtures only. Never publish projected
// round-of-16 games into the fixture, news, live or notification feeds.
function resolveFaNationalDraw(cup) {
  if (cup.id !== 'faCup2627' || !cup.nationalSeeds) return cup;
  const stage = r => cup.bracket.findIndex(b => b.labelEn === r.labelEn || b.labelKo === r.labelKo);
  if (!cup.rounds.some(r => stage(r) !== -1)) return cup;
  const eastern = cup.confirmedQualifiers.find(t => cup.easternPlayoff.some(x => x.en === t.en));
  const seeds = new Set(cup.nationalSeeds.map(s => s.team));
  const clubs = [...cup.bracket[0].entrants, ...cup.confirmedQualifiers, ...cup.easternPlayoff];
  const normal = name => String(name || '').replace(/\s+FC$/i, '').toLowerCase();
  const names = new Map(clubs.map(t => [normal(t.en), t]));
  for (const seed of cup.nationalSeeds) names.set(normal(seed.en || seed.team), { en:seed.team, ko:seed.ko || names.get(normal(seed.team))?.ko });
  for (const [alias, key] of Object.entries(cup.drawAliases)) names.set(normal(alias), names.get(normal(key)));
  const rounds = cup.rounds.map(r => {
    const index = stage(r);
    if (index < 0) return r;
    const matches = r.matches.map((raw, i) => {
      if (!raw) return raw;
      const m = { ...raw, faStage: index, matchNo: Number(raw.matchNo ?? raw.matchNumber ?? (i + 1)) };
      for (const side of ['home','away']) {
        const name = raw[side];
        const pending = name?.includes('/') && cup.easternPlayoff.every(t => name.includes(t.en));
        const club = pending ? eastern : names.get(normal(name));
        if (club) {
          m[side] = club.en;
          m[side+'Ko'] = club.ko || raw[side+'Ko'] || club.en;
        } else if (pending) {
          m[side] = cup.easternPlayoff.map(t => t.en).join(' / ') + ' winner';
          m[side+'Ko'] = cup.easternPlayoff.map(t => t.ko).join(' / ') + ' 승자';
        }
      }
      // Only non-seeded pairings get a host by draw order. For a separate
      // draw the stored home side must be confirmed. Venue is independent.
      const separate = index === 0 && (seeds.has(m.home) || seeds.has(m.away));
      m.faHostKnown = index === 1 || (index === 0 && !separate) || m.haConfirmed === true;
      return m;
    });
    return { ...r, matches };
  });
  return { ...cup, rounds };
}

function getCups() {
  return (typeof cupTournaments !== 'undefined' && Array.isArray(cupTournaments))
    ? cupTournaments.filter(Boolean).map(resolveCupPlayoffWinners).map(resolveFaNationalDraw) : [];
}

const cupTournaments = [
  {
    id: 'faCup2627',
    // Regional results through 28 Dec 2026. Northern names come from the completed
    // north-r2 fixtures below. A hometown entry alone never qualifies a club.
    // FAM results: https://www.facebook.com/FaMalawi/posts/pfbid035Ahf8NehPQftZiKmNjtrDnWVozQtXB3sxsPT1Z1dFLtLWyLE5ECvzXRkwH4HPMfSl
    // Southern results: https://www.facebook.com/photo.php?fbid=1640844724737141
    // Administrative regions differ from the four FA qualifying zones.
    // The final flag denotes a verified home ground only.
    qualifierBases: {
      'Embangweni United FC': ['북부주 · 음짐바현', 'Northern · Mzimba District'],
      'Mzuzu City Hammers FC': ['북부주 · 음주주시', 'Northern · Mzuzu City'],
      'Songwe Border United FC': ['북부주 · 카롱가현', 'Northern · Karonga District'],
      'Chizumulu United FC': ['북부주 · 리코마현', 'Northern · Likoma District'],
      'Extreme FC': ['중부주 · 음친지현', 'Central · Mchinji District'],
      'Chimbiya Stars': ['중부주 · 데자현', 'Central · Dedza District'],
      'Salima Sparrows FC': ['중부주 · 살리마현', 'Central · Salima District'],
      'Dedza Soccer Saints FC': ['중부주 · 데자현', 'Central · Dedza District'],
      'FC Thondwe': ['남부주 · 좀바현', 'Southern · Zomba District'],
      'Rutrand FC': ['남부주 · 발라카현', 'Southern · Balaka District', true],
      'FOMO FC': ['남부주 · 물란제현', 'Southern · Mulanje District'],
      'Chilobwe United FC': ['남부주 · 블랜타이어시', 'Southern · Blantyre City'],
      'Liberty FC': ['남부주 · 블랜타이어시', 'Southern · Blantyre City', true],
      'Ntaja United FC': ['남부주 · 마칭가현', 'Southern · Machinga District'],
      'Toleza Farm FC': ['남부주 · 발라카현', 'Southern · Balaka District']
    },
    northLocations: {
      'Embangweni United FC': ['음짐바현 엠방웨니', 'Embangweni, Mzimba'],
      'Mzuzu City Hammers FC': ['음주주시', 'Mzuzu'],
      'Songwe Border United FC': ['카롱가현 송웨', 'Songwe, Karonga'],
      'Chizumulu United FC': ['리코마현 치주물루섬', 'Chizumulu Island, Likoma']
    },
    // 28 Dec: club reports and ERFA. Salima win confirmed by site owner.
    // FAM fixture artwork (FB photo IDs) East 1635509898603957, Central 1635510155270598, South 1635510468603900.
    confirmedQualifiers: [
      { en: 'Extreme FC', ko: '익스트림 FC', tier: 2, subKo: '중부 · 음친지현 왈리란지', subEn: 'Central · Waliranji, Mchinji' },
      { en: 'Chimbiya Stars', ko: '침비야 스타즈', tier: 3, subKo: '중부 · 데자현 침비야', subEn: 'Central · Chimbiya, Dedza' },
      { en: 'Salima Sparrows FC', ko: '살리마 스패로우즈 FC', tier: 4, subKo: '중부 · 살리마', subEn: 'Central · Salima' },
      { en: 'Dedza Soccer Saints FC', ko: '데자 사커 세인츠 FC', district: true, subKo: '중부 · 데자', subEn: 'Central · Dedza' },
      { en: 'FC Thondwe', ko: '톤드웨 FC', tier: 3, subKo: '남부 · 톤드웨', subEn: 'South · Thondwe' },
      { en: 'Rutrand FC', ko: '루트랜드 FC', tier: 3, subKo: '동부 · 홈경기 장소 울롱궤', subEn: 'East · Home venue in Ulongwe' },
      { en: 'FOMO FC', ko: '포모 FC', tier: 2, subKo: '남부 · 물란제', subEn: 'South · Mulanje' },
      { en: 'Chilobwe United FC', ko: '칠롭웨 유나이티드 FC', tier: 2, subKo: '남부 · 블랜타이어 칠롭웨', subEn: 'South · Chilobwe, Blantyre' },
      { en: 'Liberty FC', ko: '리버티 FC', tier: 3, subKo: '남부 · 홈경기 장소 블랜타이어', subEn: 'South · Home venue in Blantyre' },
      { en: 'Ntaja United FC', ko: '은타자 유나이티드 FC', tier: 2, subKo: '동부 · 마칭가현 은타자', subEn: 'East · Ntaja, Machinga' },
      { en: 'Toleza Farm FC', ko: '톨레자 팜 FC', tier: 3, subKo: '동부 · 발라카현 톨레자', subEn: 'East · Toleza, Balaka' }
    ],
    // FAM national draw, 29 Dec 2026. Keep existing club keys for crests, results and forecasts.
    // https://fam.mw/presidential-fa-cup-national-draw-set-for-wednesday/
    nationalSeeds: [
      { team: 'Nyasa Big Bullets FC', en: 'FCB Nyasa Big Bullets' },
      { team: 'Silver Strikers FC', en: 'Silver Strikers' },
      { team: 'Mighty Wanderers FC', en: 'Mighty Wanderers' },
      { team: 'Blue Eagles FC', en: 'Blue Eagles' },
      { team: 'Ekhaya FC' },
      { team: 'Mitundu Baptist FC', ko: '루아나르 미툰두', en: 'LUANAR Mitundu' },
      { team: 'Chitipa United FC', en: 'Chitipa United' },
      { team: 'Masters FC', ko: '마스터스 유나이티드', en: 'Masters United' }
    ],
    drawAliases: {
      'Civil Service United': 'CIVO United FC', 'Goshen City Dedza Dynamos': 'Dedza Dynamos FC',
      'Moyale FC': 'Moyale Barracks FC', 'Soccer Saints': 'Dedza Soccer Saints FC', 'Rutland FC': 'Rutrand FC'
    },
    // FAM national draw, 30 December. Keep match keys stable for records and crests.
    drawNames: {
      "Mitundu Baptist FC": {"ko":"루아나르 미툰두 뱁티스트","en":"LUANAR Mitundu Baptist"},
      "Ntaja United FC": {"en":"Ntaja United"},
      "CIVO United FC": {"ko":"시빌 서비스 유나이티드","en":"Civil Service United"},
      "Silver Strikers FC": {"en":"Silver Strikers"},
      "Mighty Wanderers FC": {"en":"Mighty Wanderers"},
      "Blue Eagles FC": {"en":"Blue Eagles"},
      "Rutrand FC": {"en":"Rutland FC"},
      "Chitipa United FC": {"en":"Chitipa United"},
      "Nyasa Big Bullets FC": {"ko":"FCB 냐샤 빅 불리츠","en":"FCB Nyasa Big Bullets"},
      "Mzuzu City Hammers FC": {"en":"Mzuzu City Hammers"},
      "Embangweni United FC": {"en":"Embangweni United"},
      "Masters FC": {"ko":"마스터스 유나이티드","en":"Masters United"},
      "Kamuzu Barracks FC": {"en":"Kamuzu Barracks"},
      "Chizumulu United FC": {"en":"Chizumulu United"},
      "Dedza Dynamos FC": {"ko":"고셴 시티 데자 다이너모스","en":"Goshen City Dedza Dynamos"},
      "Karonga United FC": {"en":"Karonga United"},
      "Songwe Border United FC": {"en":"Songwe Border United"},
      "Dedza Soccer Saints FC": {"ko":"사커 세인츠","en":"Soccer Saints"},
      "Chilobwe United FC": {"en":"Chilobwe United"},
      "Salima Sparrows FC": {"en":"Salima Sparrows"},
      "Creck SC": {"ko":"크렉 스포팅 클럽","en":"Creck Sporting Club"},
      "Moyale Barracks FC": {"en":"Moyale Barracks"},
      "Red Lions FC": {"en":"Red Lions"}
    },
    drawNotes: [
      {
        "matchNo": 10,
        "titleKo": "치주물루가 이기면 16강도 홈",
        "textKo": "32강 10번 경기에서 데자를 꺾으면 16강 2번 경기에서 32강 7번 경기 승자를 홈으로 불러들여요. 32강 날짜와 경기장은 추후 발표돼요.",
        "titleEn": "A second home tie for Chizumulu if they win",
        "textEn": "If Chizumulu beat Dedza in match 10, they will host the winners of match 7 in match 2 of the round of 16. Dates and venues for the round of 32 are still to be announced."
      },
      {
        "matchNo": 7,
        "titleKo": "빅 불리츠와 해머스의 재대결",
        "textKo": "지난 시즌 카스텔 챌린지컵 우승팀 FCB 냐샤 빅 불리츠가 2부 음주주 시티 해머스를 맞아요. 2024년 카무주 스타디움에서는 해머스가 빅 불리츠를 탈락시켰어요.",
        "titleEn": "Bullets face Hammers again",
        "textEn": "FCB Nyasa Big Bullets, last season’s Castel Challenge Cup winners, host second-tier Mzuzu City Hammers. Hammers knocked Bullets out at Kamuzu Stadium in 2024."
      },
      {
        "matchNo": 2,
        "titleKo": "릴롱궤 수도 더비",
        "textKo": "시빌 서비스 유나이티드가 같은 도시의 라이벌 실버 스트라이커스를 맞아요. 두 팀 중 한 팀만 16강에 올라요.",
        "titleEn": "The capital derby",
        "textEn": "Civil Service United host city rivals Silver Strikers. Only one of the two Lilongwe clubs can reach the last 16."
      },
      {
        "matchNo": 15,
        "titleKo": "1부 맞대결 두 경기의 승자가 16강에서 만나요",
        "textKo": "릴롱궤에서 크렉 스포팅 클럽이 모얄레 배럭스를 상대해요. 이 경기 승자는 16강 7번 경기에서 수도 더비 승자를 홈에서 상대해요.",
        "titleEn": "The two all-Premiership ties feed the same last-16 match",
        "textEn": "Creck Sporting Club host Moyale Barracks in Lilongwe. The winners will host the capital derby winners in match 7 of the round of 16."
      },
      {
        "matchNo": 13,
        "titleKo": "2부 선두 송웨, 사커 세인츠와 맞대결",
        "textKo": "추첨 당시 내셔널 디비전 리그 선두인 송웨 보더 유나이티드가 중부의 사커 세인츠를 맞아요. 같은 리그에서 우승을 다투는 익스트림은 11번 경기에서 1부 마프코를 홈에서 상대해요.",
        "titleEn": "Second-tier leaders Songwe host Soccer Saints",
        "textEn": "Songwe Border United led the National Division League at the draw. They host Soccer Saints from the Central Region. Fellow title contenders Extreme host top-flight MAFCO in match 11."
      },
      {
        "matchNo": 6,
        "titleKo": "치티파의 상대는 동부 예선 승자",
        "textKo": "나미캉고 미션과 은타자 레인저스 중 승리한 팀이 홈팀으로 치티파 유나이티드를 상대해요.",
        "titleEn": "Chitipa await the eastern qualifier",
        "textEn": "The winners of Namikango Mission against Ntaja Rangers will host Chitipa United."
      }
    ],
    // One Pot 2 entry. On confirmation add only the winner to confirmedQualifiers.
    easternPlayoff: [
      { en: 'Ntaja Rangers', ko: '은타자 레인저스', tier: 3, subKo: '동부' },
      { en: 'Namikango Mission', ko: '나미캉고 미션', tier: 3, subKo: '동부' }
    ],
    year: 2026,
    updatedAt: '2026-12-31', // 마지막으로 내용을 고친 날(YYYY-MM-DD). 이 날부터 7일이 안 지났으면 컵 탭에 반짝이는 NEW 뱃지가 떠요. 컵을 업데이트할 때 이 날짜만 새로 고치세요.
    nameKo: '26/27 대통령배 FA컵',
    nameEn: '26/27 Presidential FA Cup',
    organizerKo: 'FAM', organizerEn: 'FAM',
    eyebrowEn: 'Presidential FA Cup', // 컵 화면 맨 위 작은 문구 (없으면 "주최 CUP"으로 표시)
    logoSrc: './fam-logo.png',
    logoSrc2: './fa-cup-logo.png', // 컵 화면 상단 두 번째 로고(FAM 로고 오른쪽). 없으면 표시 안 함
    chipKo: '대통령배 FA컵', chipEn: 'Presidential FA Cup',
    notchNameKo: 'FA컵', notchNameEn: 'FA Cup',
    status: 'live',
    // 지역 플레이오프(예선)는 리그가 아니라 토너먼트(한 경기 패배 = 탈락)라 순위/승무패 표시는 쓰지 않습니다.
    descKo: '치주물루는 32강 10번 경기에서 홈팀으로 1부 고셴 시티 데자 다이너모스를 상대해요.',
    descEn: 'Chizumulu United host top-flight Goshen City Dedza Dynamos in match 10 of the round of 32.',
    detailsKo: [
      ['대회 취지', '말라위 대통령과 말라위축구협회(FAM)가 주최하고 스포츠부와 FAM이 주관하는 첫 대회예요. 지역 구단에 전국 무대에서 뛸 기회를 주고 유망주를 발굴하기 위해 시작했어요.'],
      ['지역 플레이오프', '2~4부 구단과 지역 대회 우승팀이 단판으로 진출권을 다퉈요. 치주물루가 속한 북부를 비롯해 중부·남부·동부에서 4팀씩 총 16팀이 본선에 올라요.'],
      ['32강 추첨과 본선', '12월 27일 1부 상위 8팀이 시드를 받아요. 32강 경기 번호에 따라 16강 대진과 홈팀이 정해지고, 8강과 4강은 16강 종료 후 별도로 추첨해요.']
    ],
    detailsEn: [
      ['Why the cup began', 'The President of Malawi and the Football Association of Malawi (FAM) host this inaugural cup. The Ministry of Sports and FAM organise it to give local clubs a national stage and help young players get noticed.'],
      ['Regional play-offs', 'Clubs from tiers 2–4 and district champions play knockout ties. The North, Centre, South and East each send four clubs to the national draw, for 16 places in all. Chizumulu compete in the North.'],
      ['National draw and knockout rounds', 'The top eight on 27 December are seeded. Round of 32 match numbers determine the last 16 pairings and hosts. A new draw follows the round of 16 for the quarter-finals and semi-finals.']
    ],
    // 값 형식: 문자열 | 문자열 배열(줄바꿈) | { tag, name, sub, meta, badge } 목록(등급·단계 표시) | { note } 작은 주석 | { teams: [영문팀명…] } 로고 칩
    infoKo: [
      ['주최', '말라위 공화국 대통령 · FAM (말라위축구협회)'],
      ['주관', '말라위 스포츠부 (Ministry of Sports) · FAM (말라위축구협회)'],
      ['참가 팀', [
        { tag: '1부', name: '슈퍼 리그 오브 말라위', sub: 'Super League of Malawi', meta: '16팀', badge: '32강 자동 진출', hl: true },
        { tag: '2부', name: '내셔널 디비전 리그', sub: 'National Division League', meta: '12팀' },
        { tag: '3부', name: '지역 1부 리그 (리그 원)', sub: 'Regional League One', meta: '상위 6팀 × 4' },
        { tag: '4부', name: '지역 2부 리그 (리그 투)', sub: 'Regional League Two', meta: '상위 4팀 × 4' },
        { tag: '별도', name: '디스트릭트 컵 우승팀 (25/26시즌)', sub: 'District Cup winners', meta: '31팀' },
        { note: '※ 3·4부 리그는 26/10/31까지의 순위 기준 · 북부 · 남부 · 중부 · 동부 지역별' }
      ]],
      ['대회 방식', [
        { tag: '예선', name: '32강 이전: 지역 플레이오프' },
        { tag: '본선', name: '32강부터 결승까지 토너먼트' },
        { tag: '예선 통과', name: '북부·중부·남부·동부 4개 권역에서 각 4팀, 총 16팀이 본선 진출' },
        { tag: '직행', name: '1부 16팀은 지역 예선 없이 32강에 진출해요.' },
        { tag: '시드', name: '2026년 12월 27일 1부 1~8위가 포트 1에 들어가요.', sub: '나머지 1부 8팀과 지역 예선 통과 16팀은 포트 2에 들어가요.' }
      ]],
      ['본선 상금', [
        { tag: '우승', name: '우승팀', meta: 'K150M', hl: true },
        { tag: '준우승', name: '준우승팀', meta: 'K80M' },
        { tag: '4강', name: '준결승 탈락 2팀 (팀당)', meta: 'K30M' },
        { tag: '8강', name: '8강 탈락 4팀 (팀당)', meta: 'K20M' },
        { tag: '16강', name: '16강 탈락 8팀 (팀당)', meta: 'K12M' },
        { note: '※ 전국 대회 본선 상금 합계 K466M (M = 100만 콰차)' },
        { note: '※ 원화 환산은 참고용이에요. 공식환율(약 1,750콰차/달러)과 비공식환율(실질, 약 4,300콰차/달러 추정) 기준을 함께 표시하며, 원/달러 1,335원(2026년 11월 중순)을 적용했어요. 환율은 수시로 바뀌어요.' }
      ]],
      ['기타 상금 · 지원금', { folds: [
        { title: '예선 지원금 (팀당)', list: [
        { tag: '지구', name: '지구 리그(디스트릭트) 우승 31팀 (팀당)', sub: '전체 K62M', meta: 'K2M' },
        { tag: '지역', name: '지역 리그 40팀 (팀당)', sub: '전체 K40M', meta: 'K1M' },
        { tag: '예선', name: '지역 예선 참가 지원비', sub: '전체 K48M · 팀당 금액 미확인', meta: 'K48M' }
      ] },
        { title: '개인상 · 미디어상', list: [
        { tag: '득점왕', name: '골든부트', meta: 'K2M' },
        { tag: 'GK', name: '골든글러브 (최우수 골키퍼)', meta: 'K2M' },
        { tag: 'MVP', name: '대회 최우수 선수', meta: 'K2M' },
        { tag: '신인', name: '대회 신인상 (Discovery of the Tournament)', meta: 'K1M' },
        { tag: 'POTM', name: '경기 최우수 선수 (대회 단계별)', meta: 'K200K–300K' },
        { tag: '미디어', name: '대회를 취재하는 언론인 대상 미디어상', meta: 'K7M' },
        { note: '※ 개인상 합계 K12.3M (미디어상 별도)' }
      ] }
      ] }],
      ['참고', '카스텔 챌린지컵(Castel Challenge Cup)도 내년에 계속 개최될 예정이에요.'],
      ['선수 자격', 'Mpira Connect 등록 필수']
    ],
    infoEn: [
      ['Host', 'President of the Republic of Malawi · FAM (Football Association of Malawi)'],
      ['Organiser', 'Ministry of Sports · FAM (Football Association of Malawi)'],
      ['Teams', [
        { tag: 'T1', name: 'Super League of Malawi', meta: '16 teams', badge: 'Auto Round of 32', hl: true },
        { tag: 'T2', name: 'National Division League', meta: '12 teams' },
        { tag: 'T3', name: 'Regional League One', meta: 'Top 6 × 4' },
        { tag: 'T4', name: 'Regional League Two', meta: 'Top 4 × 4' },
        { tag: 'Extra', name: '2025/26 District Cup winners', meta: '31 teams' },
        { note: '* Tier 3 and 4 based on standings as of 31 Oct 2026 · by region: North, South, Central, East' }
      ]],
      ['Format', [
        { tag: 'Qualifying', name: 'Before Round of 32: regional play-offs' },
        { tag: 'Knockout', name: 'Round of 32 to the final' },
        { tag: 'Qualifiers', name: '4 teams from each of the Northern, Central, Southern and Eastern regions (16 in total) reach the national round' },
        { tag: 'Direct', name: 'All 16 Premiership clubs enter the round of 32 automatically.' },
        { tag: 'Seeded', name: 'The top eight Premiership clubs on 27 December 2026 enter Pot 1.', sub: 'Pot 2 contains the remaining eight Premiership clubs and 16 regional qualifiers.' }
      ]],
      ['Prize money', [
        { tag: 'Winner', name: 'Champions', meta: 'K150M', hl: true },
        { tag: 'Runner-up', name: 'Runners-up', meta: 'K80M' },
        { tag: 'SF', name: 'Losing semi-finalists (each)', meta: 'K30M' },
        { tag: 'QF', name: 'Quarter-final losers (each of 4)', meta: 'K20M' },
        { tag: 'R16', name: 'Round of 16 losers (each of 8)', meta: 'K12M' },
        { note: '* Total national-round prize money: K466M (M = million kwacha)' },
        { note: '* KRW figures are indicative: official rate (about K1,750/USD) and an estimated unofficial rate (about K4,300/USD), at about ₩1,335/USD (mid-Nov 2026). Rates change often.' }
      ]],
      ['Other prizes & support', { folds: [
        { title: 'Qualifying support (per team)', list: [
        { tag: 'District', name: '31 district league champions (per team)', sub: 'Total K62M', meta: 'K2M' },
        { tag: 'Regional', name: '40 regional league teams (per team)', sub: 'Total K40M', meta: 'K1M' },
        { tag: 'Qualifiers', name: 'Regional qualifier participation', sub: 'Total K48M · per-team amount not confirmed', meta: 'K48M' }
      ] },
        { title: 'Individual & media awards', list: [
        { tag: 'Boot', name: 'Golden Boot', meta: 'K2M' },
        { tag: 'GK', name: 'Golden Glove', meta: 'K2M' },
        { tag: 'MVP', name: 'Player of the Tournament', meta: 'K2M' },
        { tag: 'Young', name: 'Discovery of the Tournament', meta: 'K1M' },
        { tag: 'POTM', name: 'Player of the Match (by stage)', meta: 'K200K–300K' },
        { tag: 'Media', name: 'Media awards for journalists covering the tournament', meta: 'K7M' },
        { note: '* Individual awards total K12.3M (media awards separate)' }
      ] }
      ] }],
      ['Note', 'The Castel Challenge Cup will also return next year.'],
      ['Eligibility', 'Mpira Connect registration required']
    ],
    // 일정 형식: [날짜, 내용, { end: 'YYYY-MM-DD'(끝난 일정은 흐리게), tag: '추첨' 같은 작은 표시, final: true(결승 강조) }]
    scheduleKo: [
      ['11/11', '대회 발표', { end: '2026-11-11' }],
      ['11/20', '지역 플레이오프 추첨 · 대회 요강 발표', { end: '2026-11-20', tag: '추첨' }],
      ['11/28 – 12/28', '지역 플레이오프', { end: '2026-12-28' }],
      ['12/30 17:30 KST', '32강 대진 추첨', { end: '2026-12-30', tag: '추첨' }],
      ['일정 미정', '32강', { end: '2027-01-25' }],
      ['2/12–13', '16강', { end: '2027-02-13' }],
      ['2/27–28', '8강', { end: '2027-02-28' }],
      ['3/6–7', '4강', { end: '2027-03-07' }],
      ['3/20', '결승', { end: '2027-03-20', final: true }]
    ],
    scheduleEn: [
      ['11 Nov', 'Announcement', { end: '2026-11-11' }],
      ['20 Nov', 'Regional play-offs draw & competition package', { end: '2026-11-20', tag: 'Draw' }],
      ['28 Nov – 28 Dec', 'Regional play-offs', { end: '2026-12-28' }],
      ['30 Dec 17:30 KST', 'Round of 32 draw', { end: '2026-12-30', tag: 'Draw' }],
      ['Dates TBD', 'Round of 32', { end: '2027-01-25' }],
      ['12–13 Feb', 'Round of 16', { end: '2027-02-13' }],
      ['27–28 Feb', 'Quarter-finals', { end: '2027-02-28' }],
      ['6–7 Mar', 'Semi-finals', { end: '2027-03-07' }],
      ['20 Mar', 'Final', { end: '2027-03-20', final: true }]
    ],
    // 치주물루 예선 진출 경로: 본선 단계는 아래 bracket 라벨을 이어 씁니다.
    progressRegionalRounds: [
      { labelKo: '지역 1라운드', labelEn: 'First Round – Regional' },
      { labelKo: '지역 2라운드', labelEn: 'Second Round – Regional' }
    ],
    // 대진표(브라켓) 뼈대: count = 해당 라운드 경기 수. rounds 에 같은 라벨(labelKo/labelEn)로 경기를 넣으면 팀/점수가 자동으로 채워집니다.
    bracket: [
      { labelKo: '32강', labelEn: 'Round of 32', count: 16, dateKo: '일정 미정', dateEn: 'Dates TBD',
      // 1부(슈퍼 리그 오브 말라위) 자동 진출 16팀. 명단 순서는 대진 위치와 무관하며, 대진에는 rounds의 실제 경기만 사용합니다.
      entrantsAsOf: '2026-11-26', // entrants 의 rank = 슈퍼 리그 순위 (이 날짜 기준, 경기가 진행되면 rank 숫자만 고치세요). 시드 기준은 nationalSeeds를 따릅니다.
      entrants: [
        { en: 'Nyasa Big Bullets FC', ko: '냐샤 빅 불리츠 FC', rank: 1 },
        { en: 'Mighty Wanderers FC', ko: '마이티 원더러스 FC', rank: 2 },
        { en: 'Silver Strikers FC', ko: '실버 스트라이커스 FC', rank: 3 },
        { en: 'Blue Eagles FC', ko: '블루 이글즈 FC', rank: 4 },
        { en: 'Moyale Barracks FC', ko: '모얄레 배럭스 FC', rank: 10 },
        { en: 'Mitundu Baptist FC', ko: '루아나르 미툰두', rank: 5 },
        { en: 'Chitipa United FC', ko: '치티파 유나이티드 FC', rank: 6 },
        { en: 'Ekhaya FC', ko: '에카야 FC', rank: 7 },
        { en: 'Masters FC', ko: '마스터스 유나이티드', rank: 8 },
        { en: 'Red Lions FC', ko: '레드 라이언즈 FC', rank: 9 },
        { en: 'CIVO United FC', ko: '시보 유나이티드 FC', rank: 11 },
        { en: 'Dedza Dynamos FC', ko: '데자 다이너모스 FC', rank: 12 },
        { en: 'Karonga United FC', ko: '카롱가 유나이티드 FC', rank: 14 },
        { en: 'Kamuzu Barracks FC', ko: '카무주 배럭스 FC', rank: 15 },
        { en: 'Creck SC', ko: '크렉 SC', rank: 16 },
        { en: 'MAFCO FC', ko: '마프코 FC', rank: 13 }
      ] },
      { labelKo: '16강', labelEn: 'Round of 16', count: 8, dateKo: '2/12–13', dateEn: '12–13 Feb' },
      { labelKo: '8강', labelEn: 'Quarter-finals', count: 4, dateKo: '2/27–28', dateEn: '27–28 Feb' },
      { labelKo: '4강', labelEn: 'Semi-finals', count: 2, dateKo: '3/6–7', dateEn: '6–7 Mar' },
      { labelKo: '결승', labelEn: 'Final', count: 1, dateKo: '3/20', dateEn: '20 Mar' }
    ],
    // 2부(내셔널 디비전 리그) 참가 12팀 — 예선 등급 및 본선 진출팀 대조용. rank = 리그 순위 (divisionTwoAsOf 날짜 기준, 경기가 진행되면 이 숫자만 고치세요)
    divisionTwoAsOf: '2026-11-26',
    divisionTwo: [
      { en: 'Songwe Border United FC', ko: '송웨 보더 유나이티드 FC', rank: 1 },
      { en: 'Extreme FC', ko: '익스트림 FC', rank: 2 },
      { en: 'Mzuzu City Hammers FC', ko: '음주주 시티 해머스 FC', rank: 3 },
      { en: 'FOMO FC', ko: '포모 FC', rank: 4 },
      { en: 'Embangweni United FC', ko: '엠방웨니 유나이티드 FC', rank: 5 },
      { en: 'Ntaja United FC', ko: '은타자 유나이티드 FC', rank: 6 },
      { en: 'Chilobwe United FC', ko: '칠롭웨 유나이티드 FC', rank: 7, logo: '칠롭웨.webp' },
      { en: 'Namitete Zitha FC', ko: '나미테테 지타 FC', rank: 8 },
      { en: 'Ndirande Stars FC', ko: '은디란데 스타스 FC', rank: 9 },
      { en: 'Mighty Tigers FC', ko: '마이티 타이거스 FC', rank: 10 },
      { en: 'Bangwe All Stars FC', ko: '방궤 올 스타스 FC', rank: 11 },
      { en: 'Changalume Barracks FC', ko: '창갈루메 배럭스 FC', rank: 12 }
    ],
    // 지역 플레이오프(예선) 권역별 참가 팀 — 예선 기록 및 승자 연결용. advance = 본선(32강) 진출 팀 수
    regionalQualifiers: [
      { id: 'north', nameKo: '북부 지역', nameEn: 'Northern Region', advance: 4, groups: [
        { labelKo: '2부 · 내셔널 디비전 리그', labelEn: 'National Division League', teams: [
          { en: 'Embangweni United FC', ko: '엠방웨니 유나이티드 FC' },
          { en: 'Mzuzu City Hammers FC', ko: '음주주 시티 해머스 FC' },
          { en: 'Songwe Border United FC', ko: '송웨 보더 유나이티드 FC' }
        ] },
        { labelKo: '3부 · 지역 1부 리그 (리그 원)', labelEn: 'Regional League One', rankAsOf: '2026-10-31', teams: [
          { en: 'Chibavi Real Stars FC', ko: '치바비 리얼 스타즈 FC', rank: 1 },
          { en: 'Jenda United FC', ko: '젠다 유나이티드 FC', rank: 2 },
          { en: 'Chizumulu United FC', ko: '치주물루 유나이티드 FC', rank: 3 },
          { en: 'Chilumba Barracks FC', ko: '칠룸바 배럭스 FC', rank: 4 },
          { en: 'Raiply FC', ko: '라이플리 FC', rank: 5 },
          { en: 'Mafu Stars FC', ko: '마푸 스타즈 FC', rank: 6 }
        ] },
        { labelKo: '4부 · 지역 2부 리그 (리그 투)', labelEn: 'Regional League Two', clusterAsOf: '2026-10-31', teams: [
          { en: 'Mzwawa FC', ko: '음즈와와 FC', aliases: ['Mzwazwa FC'], cluster: 'A', clusterRank: 1 },
          { en: 'Bwabwa FC', ko: '브와브와 FC', cluster: 'B', clusterRank: 1 },
          { en: 'Chipelembe FC', ko: '치펠렘베 FC', aliases: ['Chiperembe FC'], cluster: 'C', clusterRank: 1 },
          { en: 'Chikaya Rangers FC', ko: '치카야 레인저스 FC', aliases: ['Chikaya FC'], cluster: 'D', clusterRank: 1 }
        ] },
        { labelKo: '디스트릭트 컵 우승팀 (2025)', labelEn: 'District champions (2025)', teams: [
          { en: 'Likoma Stars FC', ko: '리코마 스타스 FC', subKo: '리코마', subEn: 'Likoma' },
          { en: 'Brazil Vuwa FC', ko: '브라질 부와 FC', subKo: '은카타 베이', subEn: 'Nkhata Bay' },
          { en: 'Emazwini FC', ko: '에마즈위니 FC', subKo: '음주바', subEn: 'Mzimba' },
          { en: 'Blue Spot FC', ko: '블루 스팟 FC', aliases: ['Blue Sport'], subKo: '음주주', subEn: 'Mzuzu', cluster: 'C', clusterRank: 5 },
          { en: 'Karonga Pirates FC', ko: '카롱가 파이리츠 FC', subKo: '카롱가', subEn: 'Karonga' },
          { en: 'Chandamale FC', ko: '찬다말레 FC', subKo: '룸피', subEn: 'Rumphi' },
          { en: 'Santos FC', ko: '산투스 FC', subKo: '치티파', subEn: 'Chitipa' }
        ] }
      ] }
    ],
    // National rounds use the bracket labels. Store matchNo (1–16) and draw order,
    // or home first with haConfirmed:true after a separate home draw. No seeded host by default.
    // A pending eastern entry uses 'Ntaja Rangers / Namikango Mission winner'.
    // awayWinnerOf는 원정 칸에 들어갈 이전 경기의 id입니다. 홈·원정 순서는 포스터의 좌우를 따르며 실제 홈·원정 확인은 별도로 표시합니다.
    rounds: [
      { labelKo: '플레이오프 1라운드', labelEn: 'Play-off 1', matches: [
        { id: 'north-playoff-1', home: 'Emazwini FC', homeKo: '에마즈위니 FC', away: 'Chandamale FC', awayKo: '찬다말레 FC', date: "2026-11-29", time: "15:00", venueEn: "Lupaso Ground", homeScore: 0, awayScore: 3, winnerSide: "away", winnerSource: "FAM Northern Region 2nd play-offs fixture notice (Chandamale listed as qualifier)" }
      ] },
      { labelKo: '플레이오프 2라운드', labelEn: 'Play-off Second Round', matches: [
        { id: 'north-playoff-2-santos', home: 'Santos FC', homeKo: '산투스 FC', away: 'Likoma Stars FC', awayKo: '리코마 스타스 FC', date: '2026-12-07', time: '15:00', venueEn: 'Rumphi', venueKo: '룸피', homeScore: 2, awayScore: 1, winnerSide: 'home', winnerSource: 'User-confirmed result (2026-12-08)' },
        { id: 'north-playoff-2-brazil', home: 'Brazil Vuwa FC', homeKo: '브라질 부와 FC', away: 'Blue Spot FC', awayKo: '블루 스팟 FC', date: '2026-12-06', time: '15:00', venueEn: 'Masamba Asiyana', venueKo: '마삼바 아시야나', homeScore: 3, awayScore: 3, pso: "2:4" },
        { id: 'north-playoff-2-karonga', home: 'Karonga Pirates FC', homeKo: '카롱가 파이리츠 FC', away: 'Emazwini / Chandamale winner', awayKo: '에마즈위니 / 찬다말레 승자', awayWinnerOf: 'north-playoff-1', date: '2026-12-06', time: '15:00', venueEn: 'Chisumbu', venueKo: '치숨부', homeScore: 0, awayScore: 0, pso: "5:3" }
      ] },
      { labelKo: '지역 1라운드', labelEn: 'First Round – Regional', matches: [
        { id: 'north-r1-1', home: 'Mzwawa FC', homeKo: '음즈와와 FC', away: 'Embangweni United FC', awayKo: '엠방웨니 유나이티드 FC', date: '2026-12-12', time: '15:00', venueEn: 'Rumphi Ground', venueKo: '룸피 그라운드', homeScore: 0, awayScore: 2, winnerSide: 'away', winnerSource: 'User-confirmed result (2026-12-13)' },
        { id: 'north-r1-2', home: 'Bwabwa FC', homeKo: '브와브와 FC', away: 'Mzuzu City Hammers FC', awayKo: '음주주 시티 해머스 FC', date: '2026-12-19', time: '15:00', venueEn: 'Mzuzu Ground', venueKo: '음주주 그라운드', homeScore: 1, awayScore: 6 },
        { id: 'north-r1-3', home: 'Songwe Border United FC', homeKo: '송웨 보더 유나이티드 FC', away: 'Raiply FC', awayKo: '라이플리 FC', date: '2026-12-20', time: '15:00', venueEn: 'Rumphi Ground', venueKo: '룸피 그라운드', homeScore: 3, awayScore: 1 },
        { id: 'north-r1-4', home: 'Chizumulu United FC', homeKo: '치주물루 유나이티드 FC', away: 'Chilumba Barracks FC', awayKo: '칠룸바 배럭스 FC', date: '2026-12-13', time: '15:00', venueEn: 'Masamba Asiyana Ground', venueKo: '마삼바 아시야나 그라운드', venueType: 'neutral', homeScore: 3, awayScore: 0, forfeit: true, chizumuluScorers: [], winnerSide: "home", winnerSource: "Club Facebook walkover announcement (2026-12-13; standard 3-0 awarded score)" },
        { id: 'north-r1-5', home: 'Chipelembe FC', homeKo: '치펠렘베 FC', away: 'Karonga Pirates FC', awayKo: '카롱가 파이리츠 FC', awayWinnerOf: 'north-playoff-2-karonga', date: '2026-12-12', time: '15:00', venueEn: 'Thumbi Ground', venueKo: '툼비 그라운드', winnerSide: 'away', winnerSource: 'NRFA Round 1 full-time result (2026-12-12; source 757)', homeScore: 0, awayScore: 3 },
        { id: 'north-r1-6', home: 'Chibavi Real Stars FC', homeKo: '치바비 리얼 스타즈 FC', away: 'Santos FC', awayKo: '산투스 FC', awayWinnerOf: 'north-playoff-2-santos', date: '2026-12-19', time: '15:00', venueEn: 'Rumphi Ground', venueKo: '룸피 그라운드', homeScore: 1, awayScore: 1, pso: "4:3" },
        { id: 'north-r1-7', home: 'Mafu Stars FC', homeKo: '마푸 스타즈 FC', away: 'Jenda United FC', awayKo: '젠다 유나이티드 FC', date: '2026-12-13', time: '15:00', venueEn: 'Chibavi Ground', venueKo: '치바비 그라운드', homeScore: 1, awayScore: 1, pso: "5:6", winnerSide: 'away', winnerSource: 'User-provided full-time result screenshot (2026-12-13 fixture)' },
        { id: 'north-r1-8', home: 'Chikaya Rangers FC', homeKo: '치카야 레인저스 FC', away: 'Blue Spot FC', awayKo: '블루 스팟 FC', awayWinnerOf: 'north-playoff-2-brazil', date: '2026-12-19', time: '15:00', venueEn: 'Raiply Ground', venueKo: '라이플리 그라운드', homeScore: 4, awayScore: 3 }
      ] },
      { labelKo: '지역 2라운드', labelEn: 'Second Round – Regional', matches: [
        { id: 'north-r2-1', home: 'Mzwawa FC / Embangweni United FC winner', homeKo: '음즈와와 FC / 엠방웨니 유나이티드 FC 승자', away: 'Chikaya Rangers FC / Blue Spot FC winner', awayKo: '치카야 레인저스 FC / 블루 스팟 FC 승자', homeWinnerOf: 'north-r1-1', awayWinnerOf: 'north-r1-8', date: '2026-12-26', time: '15:00', venueEn: 'Mzuzu Stadium', venueKo: '음주주 스타디움', homeScore: 4, awayScore: 0 },
        { id: 'north-r2-2', home: 'Bwabwa FC / Mzuzu City Hammers FC winner', homeKo: '브와브와 FC / 음주주 시티 해머스 FC 승자', away: 'Jenda United FC', awayKo: '젠다 유나이티드 FC', homeWinnerOf: 'north-r1-2', awayWinnerOf: 'north-r1-7', date: '2026-12-27', time: '15:00', venueEn: 'Mzuzu Stadium', venueKo: '음주주 스타디움', homeScore: 3, awayScore: 0 },
        { id: 'north-r2-3', home: 'Songwe Border United FC / Raiply FC winner', homeKo: '송웨 보더 유나이티드 FC / 라이플리 FC 승자', away: 'Chibavi Real Stars FC / Santos FC winner', awayKo: '치바비 리얼 스타즈 FC / 산투스 FC 승자', homeWinnerOf: 'north-r1-3', awayWinnerOf: 'north-r1-6', date: '2026-12-26', time: '15:00', venueEn: 'Rumphi Stadium', venueKo: '룸피 스타디움', homeScore: 4, awayScore: 1 },
        { id: 'north-r2-4', home: 'Chizumulu United FC', homeKo: '치주물루 유나이티드 FC', away: 'Karonga Pirates FC', awayKo: '카롱가 파이리츠 FC', homeWinnerOf: 'north-r1-4', awayWinnerOf: 'north-r1-5', date: '2026-12-28', time: '12:00', venueEn: 'Rumphi Stadium', venueKo: '룸피 스타디움', venueType: 'neutral', homeScore: 1, awayScore: 0 , chizumuluScorers: [{"name":"Steven Phiri","count":1,"minutes":[78]}] }
      ] },
      // FAM national draw, 30 Dec 2026. Home teams are confirmed, dates and venues are pending.
      // https://fam.mw/capital-city-derby-headlines-presidential-fa-cup-draw/
      // https://www.facebook.com/FaMalawi/videos/4253417508286063/
      { labelKo: '32강', labelEn: 'Round of 32', matches: [
        { id: 'fa-r32-1', matchNo: 1, home: 'Mitundu Baptist FC', homeKo: '루아나르 미툰두', away: 'Ntaja United FC', awayKo: '은타자 유나이티드 FC', haConfirmed: true },
        { id: 'fa-r32-2', matchNo: 2, home: 'CIVO United FC', homeKo: '시보 유나이티드 FC', away: 'Silver Strikers FC', awayKo: '실버 스트라이커스 FC', haConfirmed: true },
        { id: 'fa-r32-3', matchNo: 3, home: 'Ekhaya FC', homeKo: '에카야 FC', away: 'FOMO FC', awayKo: '포모 FC', haConfirmed: true },
        { id: 'fa-r32-4', matchNo: 4, home: 'FC Thondwe', homeKo: '톤드웨 FC', away: 'Mighty Wanderers FC', awayKo: '마이티 원더러스 FC', haConfirmed: true },
        { id: 'fa-r32-5', matchNo: 5, home: 'Blue Eagles FC', homeKo: '블루 이글즈 FC', away: 'Rutrand FC', awayKo: '루트랜드 FC', haConfirmed: true },
        { id: 'fa-r32-6', matchNo: 6, home: 'Ntaja Rangers / Namikango Mission winner', homeKo: '은타자 레인저스 / 나미캉고 미션 승자', away: 'Chitipa United FC', awayKo: '치티파 유나이티드 FC', haConfirmed: true },
        { id: 'fa-r32-7', matchNo: 7, home: 'Nyasa Big Bullets FC', homeKo: '냐샤 빅 불리츠 FC', away: 'Mzuzu City Hammers FC', awayKo: '음주주 시티 해머스 FC', haConfirmed: true },
        { id: 'fa-r32-8', matchNo: 8, home: 'Embangweni United FC', homeKo: '엠방웨니 유나이티드 FC', away: 'Masters FC', awayKo: '마스터스 유나이티드', haConfirmed: true },
        { id: 'fa-r32-9', matchNo: 9, home: 'Kamuzu Barracks FC', homeKo: '카무주 배럭스 FC', away: 'Liberty FC', awayKo: '리버티 FC', haConfirmed: true },
        { id: 'fa-r32-10', matchNo: 10, home: 'Chizumulu United FC', homeKo: '치주물루 유나이티드 FC', away: 'Dedza Dynamos FC', awayKo: '데자 다이너모스 FC', haConfirmed: true },
        { id: 'fa-r32-11', matchNo: 11, home: 'Extreme FC', homeKo: '익스트림 FC', away: 'MAFCO FC', awayKo: '마프코 FC', haConfirmed: true },
        { id: 'fa-r32-12', matchNo: 12, home: 'Toleza Farm FC', homeKo: '톨레자 팜 FC', away: 'Karonga United FC', awayKo: '카롱가 유나이티드 FC', haConfirmed: true },
        { id: 'fa-r32-13', matchNo: 13, home: 'Songwe Border United FC', homeKo: '송웨 보더 유나이티드 FC', away: 'Dedza Soccer Saints FC', awayKo: '데자 사커 세인츠 FC', haConfirmed: true },
        { id: 'fa-r32-14', matchNo: 14, home: 'Chilobwe United FC', homeKo: '칠롭웨 유나이티드 FC', away: 'Salima Sparrows FC', awayKo: '살리마 스패로우즈 FC', haConfirmed: true },
        { id: 'fa-r32-15', matchNo: 15, home: 'Creck SC', homeKo: '크렉 SC', away: 'Moyale Barracks FC', awayKo: '모얄레 배럭스 FC', haConfirmed: true },
        { id: 'fa-r32-16', matchNo: 16, home: 'Red Lions FC', homeKo: '레드 라이언즈 FC', away: 'Chimbiya Stars', awayKo: '침비야 스타즈', haConfirmed: true }
      ] }
    ]
  },
  {
    id: 'mmbelwaCup',
    year: 2026,
    updatedAt: '2026-12-02',
    nameKo: 'NRFA 음벨와컵 2026',
    nameEn: "NRFA M'mbelwa Cup 2026",
    organizerKo: 'NRFA', organizerEn: 'NRFA',
    logoSrc: './ddds.webp',
    chipKo: '음벨와컵', chipEn: "M'mbelwa Cup",
    status: 'live',
    registeredTeamCount: 41,
    descKo: '말라위 북부 청소년을 위한 대회로, 41팀이 참가하고 음벨와 5세가 K50M을 후원해요. 3·4부 리그 라운드 9팀과 지역 예선 7팀이 본선 16강에 올라요.',
    descEn: 'This cup for young people in northern Malawi has 41 teams and K50M in sponsorship from Inkosi ya Makhosi M\'mbelwa V. Nine teams from tiers three and four join seven district qualifiers in the round of 16.',
    detailsKo: [
      ['대회 취지', '북부 지역 축구협회(NRFA)가 지역 청소년에게 실력을 선보일 기회를 주려고 마련한 대회예요. 개막 경기는 2026년 12월 5~8일에 열렸어요.'],
      ['치주물루의 진출 경로', '치주물루는 3·4부 구단이 참가하는 지역 라운드에서 뛰어요. 플레이오프와 지역 1·2라운드를 거쳐 총 9팀이 16강에 올라요.'],
      ['별도 지역 예선', '나머지 7팀은 별도 예선으로 뽑아요. 치티파·카롱가·음주주·룸피·음짐바·은카타베이·리코마에서 한 팀씩 올라와요.'],
      ['본선과 우승 상금', '16강부터 8강·4강을 거쳐 결승까지 토너먼트로 진행해요. 대회 전체 후원금은 5,000만 콰차(K50M)이고, 우승팀은 상금 800만 콰차(K8M)를 받아요.']
    ],
    detailsEn: [
      ['Why the cup began', 'The Northern Region Football Association (NRFA) created the cup to give young players in northern Malawi a chance to show their skills. The opening matches took place on 5–8 December 2026.'],
      ['Chizumulu’s route', 'Chizumulu compete in the regional rounds for clubs in tiers 3 and 4. The play-offs and two regional rounds decide nine places in the last 16.'],
      ['Seven district places', 'Chitipa, Karonga, Mzuzu, Rumphi, Mzimba, Nkhata Bay and Likoma each hold a separate qualifier. One team from each joins the nine regional qualifiers.'],
      ['Knockout rounds and prize', 'The last 16 play for a place in the quarter-finals, followed by the semi-finals and final. Sponsorship totals K50 million. The winners receive K8 million.']
    ],
    infoKo: [
      ['주최', 'NRFA (북부 지역 축구협회)'],
      ['개막 경기', '2026년 12월 5~8일'],
      ['후원자', '잉코시 야 마코시 음벨와 5세 (Inkosi ya Makhosi M\'mbelwa V)'],
      ['우승 상금', [{ tag: '우승', name: '우승팀', meta: 'K8M', hl: true }, { note: '※ M = 100만 콰차. 후원 규모와 우승 상금은 별도 항목이에요. 원화 환산은 참고용이며 기존 공식·비공식 환율 기준을 적용해요.' }]],
      ['후원 규모 (상금과 별도)', [{ tag: '후원', name: '전체 대회 후원 규모', meta: 'K50M' }]],
      ['등록 팀 수', '총 41팀 (발표 기준)'],
      ['본선 진출 방식', '3·4부 리그 라운드 9팀 + 별도 지역 예선 7팀 = 본선 16강 (전달받은 방식)'],
      ['별도 지역 예선 진출권 (7팀)', [
        { tag: '예선', name: '치티파', sub: '진출팀 미정', meta: '1팀' },
        { tag: '예선', name: '카롱가', sub: '진출팀 미정', meta: '1팀' },
        { tag: '예선', name: '음주주', sub: '진출팀 미정', meta: '1팀' },
        { tag: '예선', name: '룸피', sub: '진출팀 미정', meta: '1팀' },
        { tag: '예선', name: '음짐바', sub: '진출팀 미정', meta: '1팀' },
        { tag: '예선', name: '은카타베이', sub: '진출팀 미정', meta: '1팀' },
        { tag: '예선', name: '리코마', sub: '진출팀 미정', meta: '1팀' }
      ]],
      ['본선 진행', '본선 16강 → 본선 8강 → 본선 4강 → 본선 결승 (대진 미정)'],
      ['참가 팀', [
        { tag: '등록', name: '실제 등록팀', meta: '41팀', hl: true },
        { tag: '3부', name: '지역 1부 리그 (리그 원)', sub: 'Regional League One · NRFA 명단 표기: Division 1', meta: '15팀' },
        { tag: '4부', name: '지역 2부 리그 (리그 투)', sub: 'Regional League Two · NRFA 명단 표기: Division 2', meta: '32팀' },
        { note: '※ 기존 NRFA 지역 팀 명단은 총 47팀(15+32)으로, 발표된 등록 수 41팀과 차이가 있어요. 최종 명단 확인 전까지 기존 명단을 유지해요.' }
      ]]
    ],
    infoEn: [
      ['Host', 'NRFA (Northern Region Football Association)'],
      ['Opening fixtures', '5–8 December 2026'],
      ['Sponsor', 'Inkosi ya Makhosi M\'mbelwa V'],
      ['Winner’s prize', [{ tag: 'Winner', name: 'Champions', meta: 'K8M', hl: true }, { note: '* M = million kwacha. Sponsorship and the winner’s prize are separate items. KRW conversions are indicative and use the existing official and unofficial exchange-rate assumptions.' }]],
      ['Sponsorship (separate from prize money)', [{ tag: 'Sponsor', name: 'Total tournament sponsorship', meta: 'K50M' }]],
      ['Registered teams', '41 teams (reported)'],
      ['Main draw qualification', '9 from tier 3/4 league rounds + 7 from separate district qualifiers = main Round of 16 (reported format)'],
      ['District qualifier slots (7 teams)', [
        { tag: 'Qualifier', name: 'Chitipa', sub: 'Qualifier TBD', meta: '1 team' },
        { tag: 'Qualifier', name: 'Karonga', sub: 'Qualifier TBD', meta: '1 team' },
        { tag: 'Qualifier', name: 'Mzuzu', sub: 'Qualifier TBD', meta: '1 team' },
        { tag: 'Qualifier', name: 'Rumphi', sub: 'Qualifier TBD', meta: '1 team' },
        { tag: 'Qualifier', name: 'Mzimba', sub: 'Qualifier TBD', meta: '1 team' },
        { tag: 'Qualifier', name: 'Nkhata Bay', sub: 'Qualifier TBD', meta: '1 team' },
        { tag: 'Qualifier', name: 'Likoma', sub: 'Qualifier TBD', meta: '1 team' }
      ]],
      ['Main draw stages', 'Main Round of 16 → Main quarter-finals → Main semi-finals → Main final (draw pending)'],
      ['Teams', [
        { tag: 'Registered', name: 'Actual registrations', meta: '41 teams', hl: true },
        { tag: 'T3', name: 'Regional League One', sub: 'Listed by the NRFA as Division 1', meta: '15 teams' },
        { tag: 'T4', name: 'Regional League Two', sub: 'Listed by the NRFA as Division 2', meta: '32 teams' },
        { note: '* The existing NRFA regional list contains 47 teams (15+32), differing from the reported 41 registrations. The existing list is retained pending confirmation of the final entrants.' }
      ]]
    ],
    // 일정 형식: [날짜, 내용, { end: 'YYYY-MM-DD', tag: '추첨' 같은 작은 표시 }] — 대진·경기 일정이 나오면 아래에 이어서 추가하세요.
    scheduleKo: [
      ['11/28 (토) 09:00', "음벨와컵 추첨 (1부·2부 팀) · 루윙가 인클루시브 아카데미", { end: '2026-11-28', tag: '추첨' }],
      ['12/5–8', '대회 개막 일정 (일부 대진 미확정)', { end: '2026-12-08' }]
    ],
    scheduleEn: [
      ['Sat 28 Nov, 09:00', "M'mbelwa Cup draw (Division 1 & 2) · Luwinga Inclusive Academy", { end: '2026-11-28', tag: 'Draw' }],
      ['5–8 Dec', 'Scheduled opening fixtures (some ties to be confirmed)', { end: '2026-12-08' }]
    ],
    // 참가 팀 명단 (NRFA "MMBELWA CUP · REGIONAL TEAMS" 문서 기준). 1부 15팀은 리그 팀이라 leagueData 의 영문명을 그대로 씁니다(로고·한글 이름 자동 연결).
    // 4부 32팀: en/ko 는 대표 표기, aliases 는 자료마다 다르게 적힌 같은 팀의 다른 표기예요(화면에는 안 나오고 참고용). 철자가 바뀌면 en/ko 만 고치세요. advance 가 없으면 '32강 진출' 문구는 표시되지 않습니다.
    regionalQualifiers: [
      { id: 'nrfa', nameKo: '북부 지역', nameEn: 'Northern Region',
        titleKo: '음벨와컵 지역 팀 명단', titleEn: "M'mbelwa Cup regional team list",
        groups: [
        { labelKo: '3부 · 지역 1부 리그 (리그 원)', labelEn: 'Regional League One', teams: [
          { en: 'Chibavi Real Stars FC', ko: '치바비 리얼 스타즈 FC' },
          { en: 'Chihame All Stars FC', ko: '치하메 올스타즈 FC' },
          { en: 'Chipolopolo Boys FC', ko: '치폴로폴로 보이즈 FC' },
          { en: 'Chintheche United FC', ko: '친테체 유나이티드 FC' },
          { en: 'Chizumulu United FC', ko: '치주물루 유나이티드 FC' },
          { en: 'Jenda United FC', ko: '젠다 유나이티드 FC', aliases: ['Jenda United'] },
          { en: 'Ekwendeni FC', ko: '에크웬데니 FC' },
          { en: 'Chilumba Barracks FC', ko: '칠룸바 배럭스 FC', aliases: ['Chilumba Barracks'] },
          { en: 'Euthini Veterans FC', ko: '에우티니 베테랑스 FC', aliases: ['Euthini Kuseri FC', 'Euthini Kuseli FC', 'Euthini Kuseri', 'Euthini Kuseli', 'Euthinin Veterans'] },
          { en: 'Lube Masters FC', ko: '루베 마스터즈 FC', aliases: ['Lube Masters'] },
          { en: "M'mbelwa Warriors FC", ko: '음벨와 워리어스 FC' },
          { en: 'Luviri FC', ko: '루비리 FC', aliases: ['Luviri Sundowns FC', 'Luviri Sundowns'] },
          { en: 'Mafu Stars FC', ko: '마푸 스타즈 FC', aliases: ['MAFU Stars'] },
          { en: 'Raiply FC', ko: '라이플리 FC' },
          { en: 'Vision S Academy', ko: '비전 S 아카데미' }
        ] },
        { labelKo: '4부 · 지역 2부 리그 (리그 투)', labelEn: 'Regional League Two', teams: [
          { en: 'Mzwawa FC', ko: '음즈와와 FC', aliases: ['Mzwazwa FC', 'Mzwawa Fc'], cluster: 'A', clusterRank: 1, stats: { p: 9, w: 6, d: 2, l: 1, gf: 20, ga: 4, gd: 16, pts: 20 } },
          { en: 'Wovwe Vision FC', ko: '워브웨 비전 FC', aliases: ['Wovwe FC', 'Wovwe Vision'], cluster: 'A', clusterRank: 2, stats: { p: 10, w: 6, d: 1, l: 3, gf: 21, ga: 13, gd: 8, pts: 19 } },
          { en: 'Kapotolora FC', ko: '카포톨로라 FC', aliases: ['Hapotolora FC'], cluster: 'A', clusterRank: 3, stats: { p: 10, w: 4, d: 5, l: 1, gf: 13, ga: 7, gd: 6, pts: 17 } },
          { en: 'Thumbi FC', ko: '툼비 FC', aliases: ['Thumbi United'], cluster: 'A', clusterRank: 4, stats: { p: 10, w: 5, d: 2, l: 3, gf: 15, ga: 15, gd: 0, pts: 17 } },
          { en: 'Mhuju FC', ko: '음후주 FC', cluster: 'A', clusterRank: 5, stats: { p: 10, w: 4, d: 2, l: 4, gf: 10, ga: 12, gd: -2, pts: 14 } },
          { en: 'Air Sport FC', ko: '에어 스포츠 FC', aliases: ['Airsport FC', 'AirSport FC'], cluster: 'A', clusterRank: 6, stats: { p: 10, w: 3, d: 2, l: 5, gf: 10, ga: 15, gd: -5, pts: 11 } },
          { en: 'Mphompha FC', ko: '음폼파 FC', cluster: 'A', clusterRank: 7, stats: { p: 10, w: 2, d: 2, l: 6, gf: 14, ga: 23, gd: -9, pts: 8 } },
          { en: 'Nthalire United FC', ko: '은탈리레 유나이티드 FC', cluster: 'A', clusterRank: 8, stats: { p: 11, w: 1, d: 2, l: 8, gf: 9, ga: 23, gd: -14, pts: 5 } },
          { en: 'Bwabwa United', ko: '브와브와 유나이티드', cluster: 'B', clusterRank: 1, stats: { p: 12, w: 8, d: 1, l: 3, gf: 26, ga: 16, gd: 10, pts: 25 } },
          { en: 'NAD FC', ko: '나드 FC', aliases: ['NAD'], cluster: 'B', clusterRank: 2, stats: { p: 11, w: 6, d: 4, l: 1, gf: 17, ga: 9, gd: 8, pts: 22 } },
          { en: 'Madede FC', ko: '마데데 FC', cluster: 'B', clusterRank: 3, stats: { p: 11, w: 6, d: 2, l: 3, gf: 28, ga: 14, gd: 14, pts: 20 } },
          { en: 'Euthini Arrows FC', ko: '에우티니 애로우즈 FC', aliases: ['Euthini Arrows'], cluster: 'B', clusterRank: 4, stats: { p: 11, w: 6, d: 1, l: 4, gf: 15, ga: 11, gd: 4, pts: 19 } },
          { en: 'Chamaliwa FC', ko: '차말리와 FC', cluster: 'B', clusterRank: 5, stats: { p: 11, w: 5, d: 2, l: 4, gf: 19, ga: 16, gd: 3, pts: 17 } },
          { en: 'Chipohlambo/Mpherembe', ko: '치폴람보/음페렘베', aliases: ['Chipohlambo FC', 'Chipohlambo', 'Chipohlambo United FC', 'Chipohlambo United'], cluster: 'B', clusterRank: 6, stats: { p: 11, w: 4, d: 2, l: 5, gf: 16, ga: 13, gd: 3, pts: 14 } },
          { en: 'Kamsolo FC', ko: '캄솔로 FC', cluster: 'B', clusterRank: 7, stats: { p: 11, w: 3, d: 3, l: 5, gf: 16, ga: 26, gd: -10, pts: 12 } },
          { en: 'Malidade FC', ko: '말리다데 FC', cluster: 'B', clusterRank: 8, stats: { p: 10, w: 2, d: 2, l: 6, gf: 15, ga: 26, gd: -11, pts: 8 } },
          { en: 'Chipelembe FC', ko: '치펠렘베 FC', aliases: ['Chiprerembe FC', 'Chiperembe FC'], cluster: 'C', clusterRank: 1, stats: { p: 9, w: 5, d: 3, l: 1, gf: 16, ga: 8, gd: 8, pts: 18 } },
          { en: 'Moyale Reserve FC', ko: '모얄레 리저브 FC', aliases: ['Moyale Barracks Rsv', 'Moyale Reserve'], cluster: 'C', clusterRank: 2, stats: { p: 10, w: 5, d: 2, l: 3, gf: 18, ga: 13, gd: 5, pts: 17 } },
          { en: 'Sonda United FC', ko: '손다 유나이티드 FC', cluster: 'C', clusterRank: 3, stats: { p: 9, w: 5, d: 2, l: 2, gf: 15, ga: 10, gd: 5, pts: 17 } },
          { en: 'Masamba Asiyana FC', ko: '마삼바 아시야나 FC', aliases: ['Masamba Asiyana'], cluster: 'C', clusterRank: 4, stats: { p: 10, w: 4, d: 3, l: 3, gf: 14, ga: 11, gd: 3, pts: 15 } },
          { en: 'Blue Spot FC', ko: '블루 스팟 FC', aliases: ['Blue Sport'], cluster: 'C', clusterRank: 5, stats: { p: 9, w: 4, d: 2, l: 3, gf: 12, ga: 10, gd: 2, pts: 14 } },
          { en: 'Mzuzu Town Rangers FC', ko: '음주주 타운 레인저스 FC', aliases: ['Mzuzu Tough Rangers', 'Town Rangers'], cluster: 'C', clusterRank: 6, stats: { p: 10, w: 3, d: 3, l: 4, gf: 12, ga: 13, gd: -1, pts: 12 } },
          { en: 'Likoma United FC', ko: '리코마 유나이티드 FC', aliases: ['Likoma FC', 'Likoma Utd FC', 'Likoma Utd', 'Likoma United'], cluster: 'C', clusterRank: 7, stats: { p: 8, w: 2, d: 2, l: 4, gf: 13, ga: 14, gd: -1, pts: 8 } },
          { en: 'Tough Rangers FC', ko: '터프 레인저스 FC', cluster: 'C', clusterRank: 8, stats: { p: 9, w: 0, d: 1, l: 8, gf: 1, ga: 22, gd: -21, pts: 1 } },
          { en: 'Chikaya Rangers FC', ko: '치카야 레인저스 FC', aliases: ['Chikaya FC'], cluster: 'D', clusterRank: 1, stats: { p: 10, w: 7, d: 1, l: 2, gf: 17, ga: 8, gd: 9, pts: 22 } },
          { en: 'Danger Boys FC', ko: '데인저 보이즈 FC', cluster: 'D', clusterRank: 2, stats: { p: 11, w: 6, d: 3, l: 2, gf: 20, ga: 12, gd: 8, pts: 21 } },
          { en: 'Esigohleni FC', ko: '에시고흘레니 FC', cluster: 'D', clusterRank: 3, stats: { p: 10, w: 5, d: 3, l: 2, gf: 21, ga: 12, gd: 9, pts: 18 } },
          { en: 'Kazomba Hardknockers FC', ko: '카좀바 하드노커스 FC', aliases: ['Hazomba Hardknockers', 'Kazomba HK'], cluster: 'D', clusterRank: 4, stats: { p: 10, w: 4, d: 1, l: 5, gf: 18, ga: 24, gd: -6, pts: 13 } },
          { en: 'Luwerezi Pirates FC', ko: '루웨레지 파이리츠 FC', cluster: 'D', clusterRank: 5, stats: { p: 10, w: 3, d: 3, l: 4, gf: 12, ga: 15, gd: -3, pts: 12 } },
          { en: 'Khosolo FC', ko: '코솔로 FC', cluster: 'D', clusterRank: 6, stats: { p: 10, w: 2, d: 3, l: 5, gf: 13, ga: 20, gd: -7, pts: 9 } },
          { en: 'Solola FC', ko: '솔롤라 FC', aliases: ['Solora FC'], cluster: 'D', clusterRank: 7, stats: { p: 10, w: 1, d: 5, l: 4, gf: 9, ga: 12, gd: -3, pts: 8 } },
          { en: 'Mzimba United FC', ko: '음주바 유나이티드 FC', aliases: ['Mzimba United'], cluster: 'D', clusterRank: 8, stats: { p: 9, w: 1, d: 3, l: 5, gf: 9, ga: 16, gd: -7, pts: 6 } }
        ],
        // 순위표에는 있지만 NRFA 참가 명단(32팀)에는 없는 팀 — 클러스터 순위표에만 흐리게 표시돼요.
        clusterExtra: [
          { en: 'Chitokoto FC', ko: '치토코토 FC', cluster: 'B', clusterRank: 9, stats: { p: 10, w: 0, d: 1, l: 9, gf: 7, ga: 28, gd: -21, pts: 1 } }
        ] }
      ] }
    ],
    // NRFA fixture notice (2026-12-15): confirmed Round 2 pairings supersede conflicting original draw. Unannounced teams await confirmation.
    // Roster reconciliation: treat draw spelling Chiprerembe FC as Chipelembe FC (user-confirmed mapping).
    drawUnverifiedTeams: [],
    rounds: [
      // Matchday 716 confirmed the feeder. Its recorded winner also appears in updates 844 and 845.
      { labelKo: "플레이오프 1R", labelEn: "Play-off Round 1", matches: [
        {"id":"mmbelwa-playoff-r1","home":"Likoma United FC","homeKo":"리코마 유나이티드 FC","away":"Moyale Reserve FC","awayKo":"모얄레 리저브 FC","date":"2026-12-06","venueEn":"Mpamba Ground","time":"14:30","matchdayNoticeAt":"2026-12-06T05:11:58.000Z","matchdayNoticeSource":"716","drawConfirmed":true,"homeScore":0,"awayScore":3}
      ] },
      { labelKo: "플레이오프 2R", labelEn: "Play-off Round 2", matches: [
        {"id":"mmbelwa-playoff-1","home":"Chibavi Real Stars FC","homeKo":"치바비 리얼 스타즈 FC","away":"Moyale Reserve FC","awayKo":"모얄레 리저브 FC","awayWinnerOf":"mmbelwa-playoff-r1","date":"2026-12-23","time":"15:00","venueEn":"Botanic Ground","venueKo":"보타닉 그라운드","homeScore":2,"awayScore":1}
      ] },
      { labelKo: "지역 1라운드", labelEn: "Round 1", matches: [
        {"id":"mmbelwa-r1-5","home":"Bwabwa United","homeKo":"브와브와 유나이티드","away":"Madede FC","awayKo":"마데데 FC","date":"2026-12-05","venueEn":"Kapando Primary School Ground","homeScore":2,"awayScore":1},
        {"id":"mmbelwa-r1-1","home":"Chipolopolo Boys FC","homeKo":"치폴로폴로 보이즈 FC","away":"NAD FC","awayKo":"나드 FC","date":"2026-12-05","venueEn":"Thumbi Ground","homeScore":0,"awayScore":0,"pso":"4:2"},
        {"id":"mmbelwa-r1-3","home":"Kapotolora FC","homeKo":"카포톨로라 FC","away":"Chilumba Barracks FC","awayKo":"칠룸바 배럭스 FC","date":"2026-12-05","venueEn":"Rumphi Stadium","homeScore":3,"awayScore":1},
        {"id":"mmbelwa-r1-12","home":"Chipelembe FC","homeKo":"치펠렘베 FC","away":"Lube Masters FC","awayKo":"루베 마스터즈 FC","date":"2026-12-05","venueEn":"Masamba Asiyana Ground","homeScore":2,"awayScore":2,"pso":"4:5"},
        {"id":"mmbelwa-r1-13","home":"Ekwendeni FC","homeKo":"에크웬데니 FC","away":"Vision S Academy","awayKo":"비전 S 아카데미","date":"2026-12-05","venueEn":"Lupaso Ground","homeScore":0,"awayScore":3},
        {"id":"mmbelwa-r1-15","home":"Kazomba Hardknockers FC","homeKo":"카좀바 하드노커스 FC","away":"Mzimba United FC","awayKo":"음주바 유나이티드 FC","date":"2026-12-05","venueEn":"Kavitowo Primary School Ground","homeScore":0,"awayScore":2},
        {"id":"mmbelwa-r1-16","home":"Chikaya Rangers FC","homeKo":"치카야 레인저스 FC","away":"Jenda United FC","awayKo":"젠다 유나이티드 FC","date":"2026-12-06","venueEn":"Chibanja Ground","time":"14:30","matchdayNoticeAt":"2026-12-06T05:11:58.000Z","matchdayNoticeSource":"716","homeScore":1,"awayScore":2},
        {"id":"mmbelwa-r1-11","home":"Tough Rangers FC","homeKo":"터프 레인저스 FC","away":"Chihame All Stars FC","awayKo":"치하메 올스타즈 FC","date":"2026-12-05","venueEn":"Chibavi Ground","homeScore":1,"awayScore":1,"pso":"5:4"},
        {"id":"mmbelwa-r1-2","home":"Wovwe Vision FC","homeKo":"워브웨 비전 FC","away":"Thumbi FC","awayKo":"툼비 FC","date":"2026-12-06","venueEn":"Kakuyu Ground","time":"14:30","matchdayNoticeAt":"2026-12-06T05:11:58.000Z","matchdayNoticeSource":"716","homeScore":2,"awayScore":2,"pso":"2:4"},
        {"id":"mmbelwa-r1-7","home":"Euthini Arrows FC","homeKo":"에우티니 애로우즈 FC","away":"Euthini Veterans FC","awayKo":"에우티니 베테랑스 FC","date":"2026-12-06","venueEn":"Euthini CDSS Ground","time":"14:30","matchdayNoticeAt":"2026-12-06T05:11:58.000Z","matchdayNoticeSource":"716","homeScore":2,"awayScore":3},
        {"id":"mmbelwa-r1-8","home":"Chamaliwa FC","homeKo":"차말리와 FC","away":"Chipohlambo/Mpherembe","awayKo":"치폴람보/음페렘베","date":"2026-12-06","venueEn":"Kapando Primary School Ground","time":"14:30","matchdayNoticeAt":"2026-12-06T05:11:58.000Z","matchdayNoticeSource":"716","homeScore":2,"awayScore":3},
        {"id":"mmbelwa-r1-4","home":"Mzwawa FC","homeKo":"음즈와와 FC","away":"Air Sport FC","awayKo":"에어 스포츠 FC","date":"2026-12-06","venueEn":"Thazima Ground","time":"14:30","matchdayNoticeAt":"2026-12-06T05:11:58.000Z","matchdayNoticeSource":"716","homeScore":2,"awayScore":1},
        {"id":"mmbelwa-r1-14","home":"Chintheche United FC","homeKo":"친테체 유나이티드 FC","away":"Chizumulu United FC","awayKo":"치주물루 유나이티드 FC","date":"2026-12-06","time":"14:30","venueEn":"Mkondezi Ground","venueType":"neutral","matchdayNoticeAt":"2026-12-06T05:11:58.000Z","matchdayNoticeSource":"716","homeScore":1,"awayScore":4,"chizumuluScorers":[{"name":"Desire Enosi","count":2,"minutes":[5,85]},{"name":"Patrick Jiya","count":1,"minutes":[7]},{"name":"Timothy Katapa","count":1,"minutes":[35]}],"opponentGoalMinutes":["90+5"]},
        {"id":"mmbelwa-r1-17","home":"M'mbelwa Warriors FC","homeKo":"음벨와 워리어스 FC","away":"Danger Boys FC","awayKo":"데인저 보이즈 FC","date":"2026-12-06","venueEn":"Kavitowo Primary School Ground","time":"14:30","matchdayNoticeAt":"2026-12-06T05:11:58.000Z","matchdayNoticeSource":"716","homeScore":0,"awayScore":1},
        {"id":"mmbelwa-r1-18","home":"Luviri FC","homeKo":"루비리 FC","away":"Esigohleni FC","awayKo":"에시고흘레니 FC","date":"2026-12-06","venueEn":"Jenda Community Ground","time":"14:30","matchdayNoticeAt":"2026-12-06T05:11:58.000Z","matchdayNoticeSource":"716","homeScore":4,"awayScore":1},
        {"id":"mmbelwa-r1-19","home":"Raiply FC","homeKo":"라이플리 FC","away":"Solola FC","awayKo":"솔롤라 FC","date":"2026-12-06","venueEn":"Kazomba Ground","time":"14:30","matchdayNoticeAt":"2026-12-06T05:11:58.000Z","matchdayNoticeSource":"716","homeScore":2,"awayScore":0},
        {"id":"mmbelwa-r1-10","home":"Mzuzu Town Rangers FC","homeKo":"음주주 타운 레인저스 FC","away":"Masamba Asiyana FC","awayKo":"마삼바 아시야나 FC","date":"2026-12-06","venueEn":"RTC Ground","time":"14:30","matchdayNoticeAt":"2026-12-06T04:14:32.000Z","matchdayNoticeSource":"714","homeScore":0,"awayScore":1},
        {"id":"mmbelwa-r1-9","home":"Sonda United FC","homeKo":"손다 유나이티드 FC","away":"Mafu Stars FC","awayKo":"마푸 스타즈 FC","date":"2026-12-08","venueEn":"Masamba Asiyana Ground","homeScore":1,"awayScore":2},
        {"id":"mmbelwa-r1-6","home":"Blue Spot FC","homeKo":"블루 스팟 FC","away":"Malidade FC","awayKo":"말리다데 FC"}
      ] },
      { labelKo: "지역 2라운드", labelEn: "Round 2", matches: [
        {"id":"mmbelwa-r2-1","home":"Chipolopolo Boys FC","homeKo":"치폴로폴로 보이즈 FC","away":"Kapotolora FC","awayKo":"카포톨로라 FC","homeWinnerOf":"mmbelwa-r1-1","awayWinnerOf":"mmbelwa-r1-3","date":"2026-12-19","time":"14:30","venueEn":"Bolero Community Ground","venueKo":"볼레로 커뮤니티 그라운드","homeScore":1,"awayScore":1,"pso":"4:3"},
        {"id":"mmbelwa-r2-2","home":"Mzwawa FC","homeKo":"음즈와와 FC","away":"Thumbi FC","awayKo":"툼비 FC","homeWinnerOf":"mmbelwa-r1-4","awayWinnerOf":"mmbelwa-r1-2","date":"2026-12-19","time":"14:30","venueEn":"Thazima Ground","venueKo":"타지마 그라운드","homeScore":0,"awayScore":3,"forfeit":true},
        {"id":"mmbelwa-r2-3","home":"Chipohlambo/Mpherembe","homeKo":"치폴람보/음페렘베","away":"Bwabwa United","awayKo":"브와브와 유나이티드","homeWinnerOf":"mmbelwa-r1-8","awayWinnerOf":"mmbelwa-r1-5"},
        {"id":"mmbelwa-r2-4","home":"Blue Spot FC / Malidade FC winner","homeKo":"블루 스팟 FC / 말리다데 FC 승자","away":"Euthini Veterans FC","awayKo":"에우티니 베테랑스 FC","homeWinnerOf":"mmbelwa-r1-6","awayWinnerOf":"mmbelwa-r1-7"},
        {"id":"mmbelwa-r2-5","home":"Mafu Stars FC","homeKo":"마푸 스타즈 FC","away":"Vision S Academy","awayKo":"비전 S 아카데미","homeWinnerOf":"mmbelwa-r1-9","awayWinnerOf":"mmbelwa-r1-13","date":"2026-12-20","time":"14:30","venueEn":"Masamba Asiyana Ground","venueKo":"마삼바 아시야나 그라운드","homeScore":1,"awayScore":2},
        {"id":"mmbelwa-r2-6","home":"Masamba Asiyana FC","homeKo":"마삼바 아시야나 FC","away":"Lube Masters FC","awayKo":"루베 마스터즈 FC","homeWinnerOf":"mmbelwa-r1-10","awayWinnerOf":"mmbelwa-r1-12","date":"2026-12-20","time":"14:30","venueEn":"Botanic Ground","venueKo":"보타닉 그라운드","homeScore":1,"awayScore":3},
        {"id":"mmbelwa-r2-8","home":"Jenda United FC","homeKo":"젠다 유나이티드 FC","away":"Danger Boys FC","awayKo":"데인저 보이즈 FC","homeWinnerOf":"mmbelwa-r1-16","awayWinnerOf":"mmbelwa-r1-17","date":"2026-12-19","time":"14:30","venueEn":"Luviri Ground","venueKo":"루비리 그라운드","homeScore":2,"awayScore":1},
        {"id":"mmbelwa-r2-pending-chizumulu","home":"TBD","homeKo":"상대 미정","away":"Chizumulu United FC","awayKo":"치주물루 유나이티드 FC","awayWinnerOf":"mmbelwa-r1-14","drawPending":true}
      ] }
    ]
  }
];

// ============================================================
// 데이터 검증 (validateSiteData)
// ------------------------------------------------------------
// 페이지를 열 때마다 squadData / formerSquadData / matchLineups / teamAwards 를
// 서로 맞춰보고, 입력 실수가 있으면 브라우저 콘솔(F12)에 경고를 띄웁니다.
//   - 🔴 error : 화면이 틀리게 나오는 문제 (없는 선수 번호, 등번호 중복 등)
//   - 🟡 warn  : 의심스러운 입력 (이름 불일치, 득점 수 불일치 등)
//   - 🔵 info  : 참고용 (오프 더 레코드 득점 등, 정상일 수도 있음)
// 콘솔에서 validateSiteData() 를 직접 호출해 다시 돌려볼 수도 있습니다.
// 이 함수는 데이터를 읽기만 하고 아무것도 바꾸지 않습니다.
// ============================================================
function validateSiteData() {
  const issues = [];
  const add = (level, where, msg) => issues.push({ level, where, msg });

  const former = (typeof formerSquadData !== 'undefined' && Array.isArray(formerSquadData)) ? formerSquadData : [];
  const hasNum = (p) => p.number !== undefined && p.number !== null;

  // ---- 1) 명단 자체 ----
  const POS_OK = ['GK', 'DF', 'MF', 'FW'];
  const seen = {};
  squadData.forEach(p => {
    const label = `squadData · ${p.nameKo || p.nameEn || '(이름 없음)'}`;
    if (hasNum(p)) {
      if (seen[p.number]) add('error', label, `등번호 ${p.number}번이 현역 선수단에서 중복됩니다 (${seen[p.number]} 과 겹침)`);
      else seen[p.number] = p.nameKo;
    }
    if (!p.nameKo) add('warn', label, 'nameKo(한글 이름)가 없습니다');
    if (!p.nameEn) add('warn', label, 'nameEn(영문 이름)이 없습니다');
    if (!POS_OK.includes(p.position)) add('error', label, `position 값이 올바르지 않습니다: "${p.position}" (GK/DF/MF/FW 중 하나)`);
    if (!p.photoSrc) add('info', label, 'photoSrc(사진)가 없습니다');
    if (p.isLoan && !(p.loanClubKo || p.loanClubEn)) add('warn', label, '임대 선수인데 loanClubKo/En(원소속 구단)이 없습니다');
  });
  const captains = squadData.filter(p => p.isCaptain);
  if (captains.length !== 1) add('warn', 'squadData', `주장(isCaptain)이 ${captains.length}명입니다 (1명이어야 정상)`);

  const formerSeen = {};
  former.forEach(p => {
    const label = `formerSquadData · ${p.nameKo || p.nameEn || '(이름 없음)'}`;
    if (hasNum(p)) {
      if (formerSeen[p.number]) add('error', label, `방출/계약종료 명단에서 등번호 ${p.number}번이 중복됩니다`);
      else formerSeen[p.number] = true;
    }
    if (!hasNum(p)) add('warn', label, 'number가 없어 라인업 기록(F번호)과 연결할 수 없습니다');
  });

  const currentByNum = {};
  squadData.forEach(p => { if (hasNum(p)) currentByNum[p.number] = p; });
  const formerByNum = {};
  former.forEach(p => { if (hasNum(p)) formerByNum[p.number] = p; });

  // 라인업 항목 하나가 가리키는 선수를 찾습니다. ref: 숫자 또는 "F9" 형태
  const resolveRef = (ref) => {
    if (typeof ref === 'string' && /^F\d+$/.test(ref)) {
      return { player: formerByNum[parseInt(ref.slice(1), 10)], isFormer: true };
    }
    return { player: currentByNum[ref], isFormer: false };
  };
  const refOf = (ev) => ev.statKey || ev.number;
  const displayRef = (ref) => (typeof ref === 'string' && ref[0] === 'F') ? `${ref.slice(1)}번(방출선수 ${ref})` : `${ref}번`;

  // 한글 이름 일치 검사: 라인업 이름의 각 단어가 명단 이름 안에 들어 있어야 합니다.
  // 명단의 aliasesKo(애칭/약칭)에 적힌 이름과 정확히 같으면 같은 선수로 인정합니다.
  const nameMatches = (lineupName, player) => {
    if (!lineupName || !player || !player.nameKo) return true;
    if ((player.aliasesKo || []).includes(lineupName)) return true;
    const up = lineupName.trim().toUpperCase();
    if ((player.aliasesEn || []).some(a => String(a).trim().toUpperCase() === up)) return true;
    const sq = player.nameKo.replace(/\s+/g, ' ');
    return lineupName.split(/\s+/).filter(Boolean).every(tok => sq.includes(tok));
  };

  // ---- 2) 라운드별 라인업 ----
  const roundKeys = Object.keys(matchLineups || {});
  roundKeys.forEach(roundKey => {
    const lu = matchLineups[roundKey];
    if (!lu) return;
    const R = `matchLineups.${roundKey}`;
    const starters = lu.starters || [];
    const subsIn = lu.subsIn || [];
    const unused = lu.subsUnused || [];

    if (starters.length !== 11) add('error', R, `선발이 ${starters.length}명입니다 (11명이어야 정상)`);

    const gkCount = starters.filter(s => s.pos === 'GK').length;
    if (gkCount !== 1) add('error', R, `선발 골키퍼(GK)가 ${gkCount}명입니다`);

    const posSeen = {};
    starters.forEach(s => {
      if (posSeen[s.pos]) add('error', R, `포지션 ${s.pos}이(가) 선발에 중복됩니다`);
      posSeen[s.pos] = true;
    });

    const capCount = starters.filter(s => s.captain).length;
    if (capCount > 1) add('warn', R, `선발 중 명시된 주장(captain: true)이 ${capCount}명입니다`);

    if (lu.formation) {
      const sum = String(lu.formation).split('-').reduce((n, x) => n + (parseInt(x, 10) || 0), 0);
      if (sum !== 10) add('warn', R, `포메이션 "${lu.formation}"의 합이 10이 아닙니다`);
    }

    const parsed = parseLineupResult(lu.result);
    if (!parsed) add('error', R, `result 형식이 올바르지 않습니다: "${lu.result}" ("3 : 1 승" 형식)`);

    // 같은 선수 중복 / 선발·교체·벤치 겹침
    const used = {};
    const mark = (ref, role) => {
      const k = String(ref);
      if (used[k]) add('error', R, `${displayRef(ref)}이(가) ${used[k]} 와(과) ${role} 에 동시에 들어 있습니다`);
      else used[k] = role;
    };
    starters.forEach(s => mark(refOf(s), '선발'));
    subsIn.forEach(s => mark(refOf(s), '교체 투입'));
    unused.forEach(ref => mark(ref, '벤치(미출전)'));

    // 존재하지 않는 선수 + 이름 불일치
    const checkEv = (ev, role) => {
      const ref = refOf(ev);
      const { player } = resolveRef(ref);
      if (!player) {
        add('error', R, `${role} ${displayRef(ref)} "${ev.nameKo}" 은(는) 명단에 없는 번호입니다`);
        return;
      }
      if (!nameMatches(ev.nameKo, player)) {
        add('warn', R, `${role} ${displayRef(ref)}: 라인업 이름 "${ev.nameKo}" 이(가) 명단 이름 "${player.nameKo}" 과 다릅니다`);
      }
    };
    starters.forEach(s => checkEv(s, '선발'));
    subsIn.forEach(s => checkEv(s, '교체'));
    unused.forEach(ref => {
      if (!resolveRef(ref).player) add('error', R, `벤치 ${displayRef(ref)} 은(는) 명단에 없는 번호입니다`);
    });

    // 교체 투입 선수의 포지션이 선발 포지션과 맞아야 화면(경기장/목록)에 붙습니다
    subsIn.forEach(s => {
      if (!posSeen[s.pos]) add('warn', R, `교체 ${displayRef(refOf(s))}의 포지션 ${s.pos} 에 해당하는 선발이 없어 화면에 표시되지 않습니다`);
    });

    // 어시스트 검증: goals 와 같은 길이, 도운 선수가 그 경기 출전 명단에 있는지, 자기 자신 아님
    starters.concat(subsIn).forEach(p => {
      if (!p.assists) return;
      const who = `${displayRef(refOf(p))} ${p.nameKo}`;
      if (p.assists.length !== (p.goals || []).length) {
        add('warn', R, `${who}: assists(${p.assists.length}개)와 goals(${(p.goals || []).length}개)의 길이가 다릅니다`);
      }
      p.assists.forEach(a => {
        if (a === null || a === undefined) return;
        if (a === (p.statKey || p.number)) { add('error', R, `${who}: 자기 자신의 골을 어시스트할 수 없습니다`); return; }
        const { player } = resolveRef(a);
        if (!player) { add('error', R, `${who}: 어시스트 ${displayRef(a)} 은(는) 명단에 없는 번호입니다`); return; }
        const played = starters.concat(subsIn).some(x => refOf(x) === a);
        if (!played) add('warn', R, `${who}: 어시스트 ${displayRef(a)} ${player.nameKo}이(가) 이 경기 선발/교체 명단에 없습니다 (벤치 미출전으로 적혀 있지 않은지 확인)`);
      });
    });

    // 득점 수 vs 스코어
    if (parsed) {
      const goalsSum = starters.concat(subsIn).reduce((n, p) => n + (p.goals || []).length, 0);
      if (goalsSum > parsed.ownGoals) {
        add('warn', R, `선수 득점 합(${goalsSum})이 우리 팀 스코어(${parsed.ownGoals})보다 많습니다`);
      } else if (goalsSum < parsed.ownGoals) {
        add('info', R, `선수 득점 합(${goalsSum}) < 우리 팀 스코어(${parsed.ownGoals}) — 상대 자책골이거나 득점자 미입력일 수 있습니다`);
      }
    }
  });

  // ---- 3) 수상 기록 ----
  const awards = (typeof teamAwards !== 'undefined') ? teamAwards : null;
  if (awards) {
    Object.keys(awards.motm || {}).forEach(roundKey => {
      const lu = matchLineups[roundKey];
      (awards.motm[roundKey] || []).forEach(num => {
        if (!currentByNum[num]) { add('error', `teamAwards.motm.${roundKey}`, `MOTM ${num}번은 명단에 없는 번호입니다`); return; }
        if (!lu) { add('info', `teamAwards.motm.${roundKey}`, `${roundKey} 라인업 기록이 없어 MOTM 출전 여부를 확인할 수 없습니다`); return; }
        const played = (lu.starters || []).concat(lu.subsIn || []).some(p => !p.statKey && p.number === num);
        if (!played) add('warn', `teamAwards.motm.${roundKey}`, `MOTM ${num}번 ${currentByNum[num].nameKo}이(가) 그 경기 선발/교체 명단에 없습니다`);
      });
    });
    ['playerOfTheMonth', 'goalOfTheMonth'].forEach(kind => {
      Object.keys(awards[kind] || {}).forEach(month => {
        const num = awards[kind][month];
        if (!currentByNum[num]) add('error', `teamAwards.${kind}.${month}`, `${num}번은 명단에 없는 번호입니다`);
      });
    });
  }

  // ---- 결과 출력 ----
  const count = (lv) => issues.filter(i => i.level === lv).length;
  const summary = { errors: count('error'), warnings: count('warn'), infos: count('info'), issues };
  if (typeof console !== 'undefined') {
    if (!issues.length) {
      console.info('%c✅ 데이터 검증 통과', 'color:#2e7d32;font-weight:bold', '— 문제 없음');
    } else {
      const title = `데이터 검증: 🔴 ${summary.errors} · 🟡 ${summary.warnings} · 🔵 ${summary.infos}`;
      (summary.errors ? console.group : console.groupCollapsed).call(console, title);
      issues.filter(i => i.level === 'error').forEach(i => console.error(`[${i.where}] ${i.msg}`));
      issues.filter(i => i.level === 'warn').forEach(i => console.warn(`[${i.where}] ${i.msg}`));
      issues.filter(i => i.level === 'info').forEach(i => console.info(`[${i.where}] ${i.msg}`));
      console.groupEnd();
    }
  }
  return summary;
}

// ============================================================
// 예측 대비 결과 — 이변 지수 & 팀별 기대 승점 (computePredictionSurprise)
// ------------------------------------------------------------
// computeAiPredictionTrackRecord()의 경기별 행(rows)에는, 그 경기 "직전까지의 데이터만으로"
// 계산한 승/무/패 확률(homeWinPct/drawPct/awayWinPct, 미래 데이터 유출 없음)이 들어 있습니다.
// 트랙레코드는 이걸로 "적중했나"를 보지만, 여기서는 같은 확률로 두 가지를 더 뽑습니다.
//  1) 이변 지수: 실제로 나온 결과의 사전 확률(pActual). 낮을수록 의외였던 경기입니다.
//  2) 팀별 기대 승점(xPts): 경기마다 3×승 확률 + 1×무 확률을 팀별로 더한 값. 피타고리안은
//     득실점만 보지만, 이 값은 "그 경기에서 누굴 상대했는지(상대 전력·홈/원정)"까지 반영돼
//     있어서, 실제 승점과의 차이는 일정 난이도까지 감안한 \"기대 대비 성과\"가 됩니다.
// - 표본이 없는 개막 라운드(lowConfidence)는 기존 summary와 같은 이유로 제외합니다.
// - 보정 없는 raw 확률(트랙레코드 표에 보이는 예측과 같은 것)을 씁니다.
// - 반환: { n, matches, topSurprises, favoriteGames, favoriteUpsets, lowProbCount, expectedLowProb, teams }
//   lowProbCount: 사전 확률 20% 미만 결과가 실제로 나온 경기 수
//   expectedLowProb: 모델이 맞다면 그런 결과가 \"나올 것으로 기대되는\" 경기 수(비교용)
//   teams: [{ nameEn, nameKo, played, pts, xPts, diff }] diff 큰 순
// - computeAiPredictionTrackRecord()가 돌려준 객체는 공유되므로 읽기만 합니다.
// ============================================================
const SURPRISE_LOW_PROB = 0.2;       // 이 확률 미만의 결과를 "의외"로 셉니다
const SURPRISE_FAVORITE_MIN = 0.5;   // 이 확률 이상이던 쪽이 못 이기면 "우세 팀의 이변"
const SURPRISE_TOP_N = 5;

function computePredictionSurprise() {
  const track = (typeof computeAiPredictionTrackRecord === 'function') ? computeAiPredictionTrackRecord() : null;
  const rows = ((track && track.rows) || []).filter(r =>
    !r.lowConfidence && typeof r.homeWinPct === 'number' && typeof r.drawPct === 'number' && typeof r.awayWinPct === 'number');
  if (!rows.length) return { n: 0, matches: [], topSurprises: [], favoriteGames: 0, favoriteUpsets: 0, lowProbCount: 0, expectedLowProb: 0, teams: [] };

  const teamMap = {};
  const ensure = (en, ko) => (teamMap[en] = teamMap[en] || { nameEn: en, nameKo: ko, played: 0, pts: 0, xPts: 0 });
  let lowProbCount = 0, expectedLowProb = 0, favoriteUpsets = 0, favoriteGames = 0;

  const matches = rows.map(r => {
    const pH = r.homeWinPct / 100, pD = r.drawPct / 100, pA = r.awayWinPct / 100;
    const pActual = r.actualResult === 'H' ? pH : (r.actualResult === 'A' ? pA : pD);
    const probs = { H: pH, D: pD, A: pA };
    const favorite = (pH >= pD && pH >= pA) ? 'H' : ((pA >= pD && pA >= pH) ? 'A' : 'D');
    const favoriteUpset = probs[favorite] >= SURPRISE_FAVORITE_MIN && r.actualResult !== favorite;
    if (probs[favorite] >= SURPRISE_FAVORITE_MIN) favoriteGames++;
    if (favoriteUpset) favoriteUpsets++;
    if (pActual < SURPRISE_LOW_PROB) lowProbCount++;
    [pH, pD, pA].forEach(p => { if (p < SURPRISE_LOW_PROB) expectedLowProb += p; });

    const home = ensure(r.homeEn, r.homeKo), away = ensure(r.awayEn, r.awayKo);
    home.played++; away.played++;
    home.xPts += 3 * pH + pD; away.xPts += 3 * pA + pD;
    home.pts += r.actualResult === 'H' ? 3 : (r.actualResult === 'D' ? 1 : 0);
    away.pts += r.actualResult === 'A' ? 3 : (r.actualResult === 'D' ? 1 : 0);

    return {
      weekNum: r.weekNum, homeEn: r.homeEn, homeKo: r.homeKo, awayEn: r.awayEn, awayKo: r.awayKo,
      homeScore: r.homeScore, awayScore: r.awayScore, actualResult: r.actualResult,
      pH, pD, pA, pActual, favorite, favoriteUpset
    };
  });

  const topSurprises = matches.slice()
    .sort((x, y) => (x.pActual - y.pActual) || (y.weekNum - x.weekNum))
    .slice(0, SURPRISE_TOP_N);
  const teams = Object.values(teamMap)
    .map(t => Object.assign(t, { diff: t.pts - t.xPts }))
    .sort((x, y) => (y.diff - x.diff) || (y.played - x.played));
  return { n: matches.length, matches, topSurprises, favoriteGames, favoriteUpsets, lowProbCount, expectedLowProb, teams };
}

try { validateSiteData(); } catch (e) { console.warn('데이터 검증 중 오류가 발생했습니다:', e); }


function updateCupPlayerStats() {
  const cups = cupTournaments.filter(c => ['faCup2627', 'mmbelwaCup'].includes(c.id));

  const normalize = v => String(v ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

  const roster = [
    ...squadData.map(p => ({ player: p, key: p.number })),
    ...(typeof formerSquadData !== 'undefined'
      ? formerSquadData.map(p => ({
          player: p, key: 'F' + p.number
        })) : [])
  ];

  const statsLineups = { ...cupMatchLineups };
  const motm = { ...cupTeamAwards.motm };
  const completedMatches = [];
  const lineupCupIds = new Map(Object.entries(cupMatchLineups).map(([key, lu]) => [key, lu.cupId]));
  const lineupFixtureInfo = new Map();
  for (const cup of cups) for (const [ri, round] of (cup.rounds || []).entries()) {
    for (const [mi, m] of (round.matches || []).entries()) {
      if (m.forfeit || m.postponed) continue;
      if (!Number.isInteger(m.homeScore) ||
          !Number.isInteger(m.awayScore)) continue;

      const isChi = v => /^chizumuluunited(fc)?$/.test(normalize(v));
      const home = isChi(m.home);
      if (!home && !isChi(m.away)) continue;

      const opponentEn = home ? m.away : m.home;
      const opponentKo = home ? m.awayKo : m.homeKo;
      const fixtureId = m.id ?? `round:${ri}:match:${mi}`;

      const manual = Object.entries(cupMatchLineups)
        .filter(([, lu]) =>
          (!lu.cupId || lu.cupId === cup.id) &&
          (lu.fixtureId ? lu.fixtureId === fixtureId :
            (!lu.date || lu.date === m.date) &&
            (normalize(lu.opponentEn) === normalize(opponentEn) ||
             (opponentKo && normalize(lu.opponentKo) === normalize(opponentKo))))
        );

      if (manual.length > 1) continue;

      let lineupKey = manual[0]?.[0];
      const announcedKey = `${cup.id}:${fixtureId}`;
      const announced = announcedMatchLineups[announcedKey];
      if (!lineupKey && m.date && !m.cancelled && !m.canceled &&
          announced?.competition === cup.id && announced.fixtureId === fixtureId &&
          announced.date === m.date && announced.home === m.home && announced.away === m.away &&
          Array.isArray(announced.starters) && announced.starters.length === 11 &&
          new Set(announced.starters.map(p => p.number)).size === 11) {
        const starters = announced.starters.flatMap(p => {
          const matches = roster.filter(({ player }) =>
            player.number === p.number && normalize(player.nameKo) === normalize(p.nameKo));
          return matches.length === 1 ? [{ ...p, statKey: matches[0].key }] : [];
        });
        const scored = home ? m.homeScore : m.awayScore;
        const conceded = home ? m.awayScore : m.homeScore;
        lineupKey = announcedKey;
        statsLineups[lineupKey] = {
          starters,
          opponentKo: opponentKo || opponentEn,
          result: `${scored}-${conceded} ${scored > conceded ? '승' : scored < conceded ? '패' : '무'}`,
          roundLabelKo: round.labelKo,
          roundLabelEn: round.labelEn
        };
      }
      if (lineupKey) {
        motm[lineupKey] = cupMotmNumbers(cup.id, fixtureId, lineupKey);
        lineupCupIds.set(lineupKey, cup.id);
        lineupFixtureInfo.set(lineupKey, { date: m.date, opponentEn, opponentKo });
      }
      completedMatches.push({ m, home, lineupKey, cupId: cup.id });
    }
  }

  Object.assign(squadPlayerStatsCup, computeSquadPlayerStats(statsLineups, { ...cupTeamAwards, motm }));

  // Preserve the existing aggregate and its scorer-only supplementation. Split only
  // where the recorded lineup or confirmed fixture explicitly identifies the cup.
  for (const cup of cups) {
    const lineups = Object.fromEntries(Object.entries(statsLineups).filter(([key]) => lineupCupIds.get(key) === cup.id));
    const scopedMotm = Object.fromEntries(Object.entries(motm).filter(([key]) => Object.hasOwn(lineups, key)));
    const scoped = computeSquadPlayerStats(lineups, { motm: scopedMotm });
    for (const stats of Object.values(scoped)) {
      stats.history = stats.history.map(h => ({
        ...h, ...lineupFixtureInfo.get(h.roundKey), cupId: cup.id,
        date: lineupFixtureInfo.get(h.roundKey)?.date || lineups[h.roundKey]?.date || '',
        opponentEn: lineupFixtureInfo.get(h.roundKey)?.opponentEn || lineups[h.roundKey]?.opponentEn || ''
      }));
    }
    squadPlayerStatsByCup[cup.id] = scoped;
  }

  for (const { m, home, lineupKey, cupId } of completedMatches) {
    const goals = m.chizumuluScorers;
    if (!Array.isArray(goals) || !goals.length) continue;
    const lineup = statsLineups[lineupKey];
    const players = [
      ...(lineup?.starters || []),
      ...(lineup?.subsIn || [])
    ];

    if (players.some(p => (p.goals || []).length > 0)) continue;

    if (home ? m.scorersHome?.length : m.scorersAway?.length) continue;

    const expected = home ? m.homeScore : m.awayScore;

    if (goals.some(g => !g ||
        typeof g.name !== 'string' ||
        !g.name.trim() ||
        !Number.isSafeInteger(g.count) ||
        g.count < 1)) continue;

    if (goals.reduce((n, g) => n + g.count, 0) !== expected) continue;

    for (const g of goals) {
      const name = normalize(g.name);

      const matches = roster.filter(({ player: p }) =>
        [p.nameEn, p.nameKo,
         ...(p.aliasesEn || []),
         ...(p.aliasesKo || [])]
          .some(n => normalize(n) === name)
      );

      if (matches.length !== 1) continue;

      const key = matches[0].key;
      if (matches[0].player.number == null) continue;

      const st = squadPlayerStatsCup[key] ??= {
        number: key,
        appearances: 0,
        starts: 0,
        subApps: 0,
        goals: 0,
        assists: 0,
        captainCount: 0,
        motmCount: 0,
        unusedCount: 0,
        history: []
      };

      st.goals += g.count;

      const h = st.history.find(x => x.roundKey === lineupKey);
      if (h) h.goals += g.count;
      const scoped = squadPlayerStatsByCup[cupId];
      if (scoped) {
        const cs = scoped[key] ??= {
          number: key, appearances: 0, starts: 0, subApps: 0,
          goals: 0, assists: 0, captainCount: 0, motmCount: 0, unusedCount: 0, history: []
        };
        cs.goals += g.count;
        const ch = cs.history.find(x => x.roundKey === lineupKey);
        if (ch) ch.goals += g.count;
      }
    }
  }
}

// BEGIN AUTOMATED ANNOUNCED LINEUPS
const announcedMatchLineups = {
  "mmbelwaCup:mmbelwa-r1-14": {
    "competition": "mmbelwaCup",
    "fixtureId": "mmbelwa-r1-14",
    "round": null,
    "date": "2026-12-06",
    "home": "Chintheche United FC",
    "away": "Chizumulu United FC",
    "formation": "4-4-2",
    "starters": [
      {
        "number": 22,
        "nameKo": "티모시 카타파",
        "pos": "LS"
      },
      {
        "number": 21,
        "nameKo": "디자이어 에노시",
        "pos": "RS"
      },
      {
        "number": 80,
        "nameKo": "다니엘 스쿠카",
        "pos": "LM"
      },
      {
        "number": 98,
        "nameKo": "스티브 피리",
        "pos": "LCM"
      },
      {
        "number": 99,
        "nameKo": "패트릭 지야",
        "pos": "RCM"
      },
      {
        "number": 7,
        "nameKo": "디킨스 니렌다",
        "pos": "RM"
      },
      {
        "number": 77,
        "nameKo": "제임스 귄도안",
        "pos": "LB"
      },
      {
        "number": 13,
        "nameKo": "조셉 반다",
        "pos": "LCB"
      },
      {
        "number": 4,
        "nameKo": "켈빈 반다",
        "pos": "RCB"
      },
      {
        "number": 15,
        "nameKo": "만토 카망가",
        "pos": "RB",
        "captain": true
      },
      {
        "number": 88,
        "nameKo": "티나시 카삼발라",
        "pos": "GK"
      }
    ],
    "bench": [
      {
        "number": 3,
        "nameKo": "알란 음롱골라"
      },
      {
        "number": 6,
        "nameKo": "벤자민 니렌다"
      },
      {
        "number": 11,
        "nameKo": "해리 바튼"
      },
      {
        "number": 49,
        "nameKo": "쿰부카니 바냐"
      },
      {
        "number": 66,
        "nameKo": "조던 칠와"
      },
      {
        "number": 90,
        "nameKo": "마야미코 치우시와"
      }
    ],
    "postId": "18113269348933371",
    "approvedAt": "2026-12-06T12:41:43.912Z"
  },
  "league:round21:utd-2026.ekwendeni-fc.chizumulu-united-fc": {
    "competition": "league",
    "fixtureId": "utd-2026.ekwendeni-fc.chizumulu-united-fc",
    "round": "round21",
    "date": "2026-12-20",
    "home": "Ekwendeni FC",
    "away": "Chizumulu United FC",
    "formation": "4-4-2",
    "starters": [
      {
        "number": 22,
        "nameKo": "티모시 카타파",
        "pos": "LS"
      },
      {
        "number": 21,
        "nameKo": "디자이어 에노시",
        "pos": "RS"
      },
      {
        "number": 7,
        "nameKo": "디킨스 니렌다",
        "pos": "LM"
      },
      {
        "number": 98,
        "nameKo": "스티브 피리",
        "pos": "LCM"
      },
      {
        "number": 99,
        "nameKo": "패트릭 지야",
        "pos": "RCM"
      },
      {
        "number": 6,
        "nameKo": "벤자민 니렌다",
        "pos": "RM"
      },
      {
        "number": 25,
        "nameKo": "모버트 카타파",
        "pos": "LB"
      },
      {
        "number": 13,
        "nameKo": "조셉 반다",
        "pos": "LCB"
      },
      {
        "number": 4,
        "nameKo": "켈빈 반다",
        "pos": "RCB"
      },
      {
        "number": 15,
        "nameKo": "만토 카망가",
        "pos": "RB"
      },
      {
        "number": 90,
        "nameKo": "마야미코 치우시와",
        "pos": "GK"
      }
    ],
    "bench": [
      {
        "number": 8,
        "nameKo": "엑스퍼트 카망가"
      },
      {
        "number": 9,
        "nameKo": "제임스 헤르메스"
      },
      {
        "number": 66,
        "nameKo": "조던 칠와"
      },
      {
        "number": 77,
        "nameKo": "제임스 귄도안"
      },
      {
        "number": 88,
        "nameKo": "티나시 카삼발라"
      }
    ],
    "postId": "18203264635388852",
    "approvedAt": "2026-12-20T11:39:02.228Z"
  },
  "faCup2627:north-r2-4": {
    "competition": "faCup2627",
    "fixtureId": "north-r2-4",
    "round": null,
    "date": "2026-12-28",
    "home": "Chizumulu United FC",
    "away": "Karonga Pirates FC",
    "formation": "4-2-3-1",
    "starters": [
      {
        "number": 21,
        "nameKo": "디자이어 에노시",
        "pos": "ST"
      },
      {
        "number": 11,
        "nameKo": "해리 바튼",
        "pos": "LW"
      },
      {
        "number": 10,
        "nameKo": "찰스 데야",
        "pos": "CAM"
      },
      {
        "number": 6,
        "nameKo": "벤자민 니렌다",
        "pos": "RW"
      },
      {
        "number": 98,
        "nameKo": "스티브 피리",
        "pos": "LCM"
      },
      {
        "number": 7,
        "nameKo": "디킨스 니렌다",
        "pos": "RCM"
      },
      {
        "number": 25,
        "nameKo": "모버트 카타파",
        "pos": "LB"
      },
      {
        "number": 13,
        "nameKo": "조셉 반다",
        "pos": "LCB"
      },
      {
        "number": 4,
        "nameKo": "켈빈 반다",
        "pos": "RCB"
      },
      {
        "number": 15,
        "nameKo": "만토 카망가",
        "pos": "RB"
      },
      {
        "number": 90,
        "nameKo": "마야미코 치우시와",
        "pos": "GK"
      }
    ],
    "bench": [
      {
        "number": 5,
        "nameKo": "라반 롱웨"
      },
      {
        "number": 8,
        "nameKo": "엑스퍼트 카망가"
      },
      {
        "number": 9,
        "nameKo": "제임스 헤르메스"
      },
      {
        "number": 20,
        "nameKo": "프란시스 피리"
      },
      {
        "number": 22,
        "nameKo": "티모시 카타파"
      },
      {
        "number": 66,
        "nameKo": "조던 칠와"
      },
      {
        "number": 88,
        "nameKo": "티나시 카삼발라"
      },
      {
        "number": 99,
        "nameKo": "패트릭 지야"
      }
    ],
    "postId": "17919471702482420",
    "approvedAt": "2026-12-28T09:32:23.416Z"
  }
};
// END AUTOMATED ANNOUNCED LINEUPS

updateCupPlayerStats();

// Club friendlies: CAT local kickoff time; never included in official fixture datasets.
const CLUB_FRIENDLIES = [
  { id: 'friendly-2026-12-13-masamba', bench: [{number:3,nameKo:'알란 음롱골라',nameEn:'Allan Mlongola'},{number:9,nameKo:'제임스 헤르메스',nameEn:'James Hermes'},{number:25,nameKo:'모버트 카타파',nameEn:'Movert Katapa'},{number:49,nameKo:'쿰부카니 바냐',nameEn:'Kumbukani Banya'},{number:88,nameKo:'티나시 카삼발라',nameEn:'Tinashe Kasambala'}], goals: [{"number":21,"minute":3,"nameKo":"디자이어 에노시","nameEn":"Desire Enosi"},{"number":6,"minute":8,"nameKo":"벤자민 니렌다","nameEn":"Benjamin Nyirenda"},{"number":90,"minute":20,"nameKo":"마야미코 치우시와","nameEn":"Mayamiko Chiusiwa","penalty":true},{"number":22,"minute":55,"nameKo":"티모시 카타파","nameEn":"Timothy Katapa"},{"number":25,"minute":70,"nameKo":"모버트 카타파","nameEn":"Movert Katapa"},{"number":9,"minute":86,"nameKo":"제임스 헤르메스","nameEn":"James Hermes"}], scorersAway: "Desire Enosi (3′), Benjamin Nyirenda (8′), Mayamiko Chiusiwa (20′ PK), Timothy Katapa (55′), Movert Katapa (70′), James Hermes (86′)", scorersSource: 'Site owner supplied scorer report, 2026-12-14', date: '2026-12-13', time: '15:30', home: 'Masamba Asiyana FC', homeKo: '마삼바 아시야나 FC', away: 'Chizumulu United FC', awayKo: '치주물루 유나이티드 FC', homeScore: 1, awayScore: 6, venueEn: 'Masamba Asiyana Ground', venueKo: '마삼바 아시야나 그라운드', venueType: 'away', source: 'Club Instagram pinned comment; kickoff and venue confirmed by site owner', startingXISource: { competition: 'faCup2627', fixtureId: 'north-r1-4', date: '2026-12-13', sameStartersConfirmed: true, confirmedBy: 'site owner', sourceEvidence: 'Club Instagram FA Cup starting XI graphic vs Chilumba Barracks, supplied by site owner', formation: '4-4-2', starters: [{"number":22,"nameKo":"티모시 카타파","pos":"LS"},{"number":21,"nameKo":"디자이어 에노시","pos":"RS"},{"number":7,"nameKo":"디킨스 니렌다","pos":"LM"},{"number":98,"nameKo":"스티브 피리","pos":"LCM"},{"number":99,"nameKo":"패트릭 지야","pos":"RCM"},{"number":6,"nameKo":"벤자민 니렌다","pos":"RM"},{"number":66,"nameKo":"조던 칠와","pos":"LB"},{"number":13,"nameKo":"조셉 반다","pos":"LCB"},{"number":4,"nameKo":"켈빈 반다","pos":"RCB"},{"number":15,"nameKo":"만토 카망가","pos":"RB","captain":true},{"number":90,"nameKo":"마야미코 치우시와","pos":"GK"}] } }
];
