import test from 'node:test';
import assert from 'node:assert/strict';
import {freeLimitHealth,nextFreeLimitAt,fitsFreeLimit} from './hybrid-providers.mjs';

test('configuration health exposes fixed diagnostics and observes the shared Gemini expiry',()=>{
 const now=Date.UTC(2026,11,3);
 const date=days=>new Date(now+days*86400000).toISOString();
 const env={CHITEKO_EDITORIAL_FREE_LIMITS:JSON.stringify({groq:{expiresAt:date(0)},gemini:{expiresAt:date(7)},'gemini-lite':{expiresAt:date(20)}})};
 const result=freeLimitHealth(env,{gemini:{},'gemini-lite':{}},now);
 assert.deepEqual(result.routes,{groq:'expired',cloudflare:'unconfigured',gemini:'expires-within-seven-days','gemini-lite':'expires-within-seven-days'});
 assert.equal(freeLimitHealth({}, {},now).status,'missing-or-invalid');
 assert.equal(freeLimitHealth({CHITEKO_EDITORIAL_FREE_LIMITS:'secret junk'}, {},now).status,'invalid-json');
 assert.equal(freeLimitHealth(env,{},now).status,'no-eligible-providers');
});

test('retry waits for both minute and daily quota and does not pass an attestation expiry',()=>{
 const now=Date.UTC(2026,11,22,4),day=86400000;
 const provider={id:'groq',limits:{tpm:100,tpd:100},expiresAt:now+2*day};
 const units={input:10,tokens:15,neurons:1};
 const rows=[{provider:'groq',at:now-3600000,units:{...units,tokens:60}},
             {provider:'groq',at:now-1000,units:{...units,tokens:20}}];
 const retry=nextFreeLimitAt(provider,rows,units,now);
 assert.equal(retry,rows[0].at+day);
 assert.equal(fitsFreeLimit(provider,rows,units,retry-1),false);
 assert.equal(fitsFreeLimit(provider,rows,units,retry),true);
 assert.equal(nextFreeLimitAt({...provider,expiresAt:retry},rows,units,now),null);
 assert.equal(nextFreeLimitAt(provider,[],units,now),now);
});
test('shared Gemini calls wait for Pacific midnight and shared pauses',()=>{
 const now=Date.UTC(2026,11,22,4);
 const provider={id:'gemini-lite',limits:{rpd:50},sharedLimits:{rpd:2},expiresAt:now+2*86400000,measuredUsage:true};
 const units={input:10,tokens:12,neurons:1};
 const rows=[{provider:'gemini',at:now-1000,units}];
 assert.equal(nextFreeLimitAt(provider,rows,units,now),now+4*3600000);
 rows[0].sharedPauseUntil=now+5*3600000;
 assert.equal(nextFreeLimitAt(provider,rows,units,now),now+5*3600000);
 assert.equal(nextFreeLimitAt({...provider,measuredUsage:false},rows,units,now),rows[0].at+25*3600000);
});
