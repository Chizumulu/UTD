import test from 'node:test';
import assert from 'node:assert/strict';
import {freeLimitHealth} from './hybrid-providers.mjs';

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
