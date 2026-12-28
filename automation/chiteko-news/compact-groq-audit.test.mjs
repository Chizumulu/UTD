import test from 'node:test';
import assert from 'node:assert/strict';
import {auditPrompt,compactGroqAudit} from './native-copy.mjs';
import {fitsFreeLimit,reserveUnits} from './hybrid-providers.mjs';

test('compact audit preserves all evidence and article units within the same free ceiling',()=>{
 const copy={title:'리그 일정',subtitle:'변경 내용',paragraphs:['일정이 변경됐다. 다음 경기는 연기됐다.']};
 const facts=Array.from({length:10},(_,i)=>({id:'E'+i,kind:'fixture',required:i%2===0,
  data:{teams:['팀A','팀B'],round:i,venue:'장'.repeat(85),date:null,postponed:true}}));
 const original=auditPrompt(copy,{facts});
 const small=compactGroqAudit(original);
 const unpacked=JSON.parse(small.data);
 assert.deepEqual(unpacked.facts.map(([id,kind,required,data])=>({id,kind,required,data})),facts);
 assert.deepEqual(Object.entries(unpacked.units).map(([id,text])=>({id,text})),JSON.parse(original.data).units);
 const provider={id:'groq',expiresAt:100000,limits:{tpm:8000}};
 assert.equal(fitsFreeLimit(provider,[],reserveUnits(provider,original,850),0),false);
 assert.equal(fitsFreeLimit(provider,[],reserveUnits(provider,small,850),0),true);
 assert.equal(fitsFreeLimit(provider,[{at:0,provider:'groq',units:{tokens:3000}}],reserveUnits(provider,small,850),0),false);
});
