import {fingerprint,fixtureKickoff,importance} from './engine.mjs';
import {renderArticle} from './article.mjs';

export const isRoundup=id=>id.includes(':schedule-roundup-');

export function scheduleRoundups(events,entries,next,now){
 const days=new Map(),facts=new Map(next.facts.map(f=>[f.id,f]));
 const date=new Date(Date.parse(now)+2*3600000).toISOString().slice(0,10);
 for(const entry of entries){
  if(entry.article.type==='schedule-roundup'&&entry.status==='active'){
   const {day,competition,members}=entry.article.evidence;
   days.set(entry.id,{day,competition,members:new Set(members)});
  }
 }
 for(const event of events){
  const f=event.fact;
  if(f.club||f.result||!f.resolved||!['schedule','fixture'].includes(event.type))continue;
  const key=f.competition+':schedule-roundup-'+fingerprint([date]).slice(0,20);
  if(!days.has(key))days.set(key,{day:date,competition:f.competition,members:new Set()});
  days.get(key).members.add(f.id);
 }
 const output=[];
 for(const [id,group] of days){
  const members=[],cards=[];
  for(const source of [...group.members].sort()){
   const f=facts.get(source);
   if(!f?.resolved||f.club||f.result)continue;
   const kick=fixtureKickoff(f);
   if(Number.isFinite(kick)&&kick<=Date.parse(now)&&!f.postponed)continue;
   const {status,article}=renderArticle({id:source,type:'schedule',fact:f});
   if(status!=='ready')continue;
   members.push(source);cards.push(article);
  }
  if(cards.length<2){output.push({id});continue;}
  const evidence={...group,members};
  const labels={league:['리그','League'],faCup2627:['FA컵','FA Cup'],mmbelwaCup:['음벨와컵','M’mbelwa Cup']};
  const [ko,en]=labels[group.competition];
  const ranked=members.map(id=>importance('schedule',facts.get(id),{editorial:next.editorial?.[id]})).sort((a,b)=>b.points-a.points);
  const {points,level}=ranked[0];
  function paragraphs(language){
   const lines=cards.map(a=>[a[language].title,a[language].subtitle,...a[language].paragraphs].join(' · '));
   // The public schema has a paragraph bound. Keep the full registered batch.
   const size=Math.ceil(lines.length/40),parts=[];
   for(let i=0;i<lines.length;i+=size)parts.push(lines.slice(i,i+size).join(' / '));
   return parts;
  }
  output.push({id,article:{id,type:'schedule-roundup',competition:group.competition,club:false,
   importance:level,points,sourceFactId:id,evidence,evidenceHash:fingerprint({members,cards}),
   ko:{title:ko+' 일정 종합',subtitle:cards.length+'경기 일정',paragraphs:paragraphs('ko')},
   en:{title:en+' schedule roundup',subtitle:cards.length+' fixtures',paragraphs:paragraphs('en')},
   links:[],eventDate:null,videoUploadedAt:null}});
 }
 return output;
}
