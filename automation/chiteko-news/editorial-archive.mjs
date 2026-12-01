import editorial from '../../report.js';
import {fingerprint} from './engine.mjs';
import {renderArticle} from './article.mjs';
import {promotionCopy} from './promotion-engine.mjs';

const copyFields = ['ko','en','editorialVersion'];
// Pure dry-run plan. Each proposed revision uses the original source fact or
// text already present in the checkpoint. The publication cycle owns CAS,
// checkpoint history and rollback, as it does for other ledger edits.
export function planArchiveRevisions(entries) {
  const revisions = [];
  for (const entry of entries) {
    const old = entry.article;
    if (!['active','archived'].includes(entry.status) || old.editorialVersion === editorial.version) continue;
    const fact = entry.sourceFact;
    const impact=entry.promotionLock?.impact;
    if(impact&&fact&&fingerprint(fact)===old.evidenceHash){
      const starts={ko:'동일한 다른 경기 결과를 유지한 모델 비교(',en:'Model comparison holding other registered results fixed ('};
      const path={ko:'패스 파인더 필요 추가 승점:',en:'Path Finder additional points:'};
      if(['ko','en'].every(lang=>old[lang].paragraphs.some(p=>p.startsWith(starts[lang])))){
        const article={...old,editorialVersion:editorial.version};
        for(const lang of ['ko','en']){
          const paragraphs=old[lang].paragraphs.flatMap(p=>p.startsWith(starts[lang])?promotionCopy(impact,lang==='ko'):
            p.startsWith(path[lang])?[]:[p]);
          article[lang]={...old[lang],paragraphs};
        }
        revisions.push({entry,article});
        continue;
      }
    }
    // Preserve registered opponent/spotlight/model paragraphs when their full
    // historical context is absent. Corrections also keep their original copy.
    const supported = fact && fingerprint(fact) === old.evidenceHash &&
      fact.kind === 'match' && (old.type === 'qualifier' || (old.type === 'result' && fact.result?.kind === 'forfeit')) &&
      !entry.promotionLock?.impact && old.ko.paragraphs.length <= 2;
    const rendered = supported ? renderArticle({
      id:fact.id,type:old.type,fact,level:old.importance,points:old.points
    }) : null;
    if (rendered?.status !== 'ready') continue;
    const article = {...old};
    for (const key of copyFields) article[key] = rendered.article[key];
    revisions.push({entry,article});
  }
  return revisions;
}
