import test from "node:test";
import assert from "node:assert/strict";
import {buildComponentIndex, composeKoreanName, planKoreanNames} from "./scorer-korean-names.mjs";

const directory = {
  "ALAN PHIRI": {nameEn:"Alan Phiri",nameKo:"알란 피리"},
  "TONNY MSUKWA": {nameEn:"Tonny Msukwa",nameKo:"토니 음수콰"},
  "JOMOLE PHIRI": {nameEn:"Jomole Phiri",nameKo:"조몰레 피리"}
};
const resolve = name => {
  const key = name.toUpperCase() === "TONY MSUKWA" ? "TONNY MSUKWA" : name.toUpperCase();
  return {key,nameEn:directory[key]?.nameEn ?? name,nameKo:directory[key]?.nameKo ?? ""};
};
const plan = goals => planKoreanNames(goals,directory,resolve);
test("explicit alias preserves existing Korean spelling",()=>{
  assert.equal(plan([{name:"Tony Msukwa",nameKo:"다른 이름"}]).updates.size,0);
});
test("known components combine for display only",()=>{
  const r=plan([{name:"Alan Msukwa",count:2}]);
  assert.deepEqual(r.updates.get("ALAN MSUKWA"),{nameEn:"Alan Msukwa",nameKo:"알란 음수콰",nameKoSource:"dictionary-components"});
});
test("valid API Korean spelling takes precedence",()=>{
  assert.equal(plan([{name:"Alan Msukwa",nameKo:"앨런 음수콰"}]).updates.get("ALAN MSUKWA").nameKo,"앨런 음수콰");
});
test("unknown components stay unresolved",()=>{
  assert.deepEqual(plan([{name:"Unknown Phiri"}]).unresolved,["UNKNOWN PHIRI"]);
});
test("ambiguous readings do not generate a spelling",()=>{
  const index=buildComponentIndex({...directory,"OTHER PHIRI":{nameEn:"Other Phiri",nameKo:"아더 필리"}});
  assert.equal(composeKoreanName("Alan Phiri",index),"");
});
test("estimated entries do not propagate into component dictionary",()=>{
  const index=buildComponentIndex({...directory,"UNKNOWN PHIRI":{nameEn:"Unknown Phiri",nameKo:"언노운 피리",nameKoSource:"dictionary-components"}});
  assert.equal(composeKoreanName("Unknown Msukwa",index),"");
});
test("conflicting explicit Korean spellings are not auto registered",()=>{
  const r=plan([{name:"Alan Msukwa",nameKo:"알란 음수콰"},{name:"Alan Msukwa",nameKo:"앨런 음수콰"}]);
  assert.equal(r.updates.size,0);assert.deepEqual(r.unresolved,["ALAN MSUKWA"]);
});
test("non-Korean input is not auto registered",()=>{
  assert.equal(plan([{name:"Alan Msukwa",nameKo:"Alan Msukwa"}]).updates.size,0);
});
test("multiple approved names are planned once without changing goals",()=>{
  const goals=[{name:"Alan Msukwa",count:2},{name:"Jomole Msukwa",count:1},{name:"Alan Msukwa",count:1}];
  const before=JSON.stringify(goals);
  assert.equal(plan(goals).updates.size,2);assert.equal(JSON.stringify(goals),before);
});
