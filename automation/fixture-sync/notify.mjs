import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const reasons = {
  protected_fixture:'결과·진행 상태가 있는 경기',
  previous_value_mismatch:'공지의 변경 전 값과 현재 일정이 다름',
  fixture_not_unique:'일치하는 단일 경기를 찾을 수 없음',
  edited_notice:'이미 처리한 공지의 내용 변경',
  superseded_or_conflicting:'같은 경기의 최신 공지 또는 충돌 확인 필요',
  invalid_week:'옮길 주차 확인 필요',
  past_kickoff:'이미 지난 킥오프 확인 필요',
  manual_review:'취소·몰수·대진 변경 또는 확정 여부 검토 필요'
};
const evidence = {
  matchday_omission:'MATCHDAY 같은 시간대 명단에서 빠져 연기로 추정했습니다. 별도 연기 공지는 확인되지 않았습니다.',
  matchday_listed:'MATCHDAY 명단에서 재확인해 자동 연기를 해제했습니다.',
  matchday_played:'리그 경기 기록이 확인되어 자동 연기를 해제했습니다. 점수는 기존 승인 절차를 따릅니다.'
};
const summary = s => [s.week ? s.week+'주차' : '연기경기 주차',s.date,s.time && s.time+' CAT',s.venue,s.postponed?'연기':'예정'].filter(Boolean).join(' · ');

export function notify(history,owner,gh,now=Date.now()) {
  // The shared writer queue serializes this check and create. Retry on later
  // ticks after a GitHub failure even if the data commit already succeeded.
  const rows = history.filter(e => !e.bootstrap && ['review','applied'].includes(e.status)
    && now-Date.parse(e.published) <= 48*3600000);
  if (!rows.length) return;
  const existing = JSON.parse(gh('issue','list','--state','all','--limit','200','--json','number,title,state'));
  for (const e of rows) {
    const held = e.status === 'review';
    const title = '[리그 일정 '+(held?'승인 대기':'자동 반영')+'] 공지 '+e.id+' · '+e.digest.slice(0,12);
    let issue = existing.find(x=>x.title===title);
    if (!issue) {
      const lines = ['@'+owner+' NRFA 리그 원 일정을 확인했습니다.',
        !held && evidence[e.kind],
        '공지 '+e.id+' · '+e.published, e.fixtureId && '경기 ID '+e.fixtureId,
        e.before && '변경 전  '+summary(e.before), e.after && '변경 후  '+summary(e.after),
        held && (reasons[e.reason] ?? '원문 대조 필요')+' ('+e.reason+')',
        held && '일정은 자동 수정하지 않았습니다. 원문 확인 후 수정 PR을 승인·병합하거나 변경 없이 이 이슈를 닫아 주세요. 몰수 결과는 기존 승인 절차를 사용합니다.'];
      const url = gh('issue','create','--title',title,'--body',lines.filter(Boolean).join('\n\n')).trim();
      issue = {number:url.split('/').at(-1),state:'OPEN'};
      existing.push({title,...issue});
    }
    if (!held && issue.state === 'OPEN') {
      gh('issue','close',String(issue.number));
      issue.state='CLOSED';
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const history = JSON.parse(fs.readFileSync(new URL('./history.json',import.meta.url),'utf8'));
  notify(history,process.env.GITHUB_REPOSITORY_OWNER,(...args)=>execFileSync('gh',args,{encoding:'utf8'}));
}
