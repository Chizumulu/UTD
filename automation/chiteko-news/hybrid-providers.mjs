export const models = Object.freeze({
  groq: 'qwen/qwen3.8-27b',
  cloudflare: '@cf/zai-org/glm-4.7-flash',
  gemini: 'gemini-3.8-flash'
});
export const editorialModels = Object.freeze({...models,'gemini-lite':'gemini-3.5-flash-lite'});
export const providerFamily = id => id==='gemini-lite'?'gemini':id;
const geminiSharedCaps={rpm:15,rpd:500,tpm:250000};
const caps = {
  groq: {rpm:30,rpd:1000,tpm:8000,tpd:200000},
  cloudflare: {rpm:300,neurons:10000},
  gemini: {rpm:5,rpd:20,tpm:250000},
  'gemini-lite':geminiSharedCaps
};
const cloudflareNeuronRates = {input:5500,output:36400};
const DAY = 86400000;
const pacificDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
const nonempty = value => typeof value === 'string' && /^[\w.-]+$/.test(value);
export function providerConfig(env, now = Date.now()) {
  let confirmed;
  try { confirmed = JSON.parse(env.CHITEKO_EDITORIAL_FREE_LIMITS || '{}'); }
  catch { return {}; }
  const keys = {groq:env.GROQ_API_KEY,cloudflare:env.CLOUDFLARE_AI_TOKEN,gemini:env.GEMINI_API_KEY};
  return Object.fromEntries(Object.entries(caps).flatMap(([id, maxima]) => {
    // Both Gemini models share a confirmed free, exclusive project. Without a
    // separate Lite attestation, never infer a higher ceiling from project defaults.
    const project = confirmed?.gemini;
    const proof = id==='gemini-lite' ? (confirmed?.[id] ?? (project?.model===models.gemini ?
      {...project,...Object.fromEntries(Object.entries(caps.gemini).map(([key,max])=>[key,Math.min(max,project[key])])),
        model:editorialModels[id]} : null)) : confirmed?.[id];
    const family=providerFamily(id);
    const shared=confirmed?.geminiShared??(env.CHITEKO_EDITORIAL_MEASURED_USAGE==='true'?project:geminiSharedCaps);
    if(family==='gemini'&&(project?.model!==models.gemini||project?.free!==true||project?.exclusive!==true||
      !(Date.parse(project.expiresAt)>now&&Date.parse(project.expiresAt)<=now+30*DAY)||
      Object.keys(geminiSharedCaps).some(k=>!Number.isSafeInteger(shared[k])||shared[k]<1)))return [];
    const expiry = Date.parse(proof?.expiresAt);
    if (!nonempty(keys[family]) || proof?.free !== true || proof.exclusive !== true || proof.model !== editorialModels[id] ||
        !(expiry > now && expiry <= now + 30 * DAY)) return [];
    if (id === 'cloudflare' && !/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID || '')) return [];
    const dimensions = family==='gemini' && Object.hasOwn(proof,'tpd') ? {...maxima,tpd:Infinity} : maxima;
    const limits = Object.entries(dimensions).map(([key, max]) => [key, Math.min(max, proof[key])]);
    if (limits.some(([key, limit]) => !Number.isSafeInteger(proof[key]) || !Number.isSafeInteger(limit) || limit < 1)) return [];
    return [[id,{id,model:editorialModels[id],key:keys[family],limits:Object.fromEntries(limits),
      expiresAt:family==='gemini'?Math.min(expiry,Date.parse(project.expiresAt)):expiry,
      measuredUsage:env.CHITEKO_EDITORIAL_MEASURED_USAGE==='true',
      ...(id === 'cloudflare' ? {account:env.CLOUDFLARE_ACCOUNT_ID} : {}),
      ...(family==='gemini'?{sharedLimits:Object.fromEntries(Object.entries(geminiSharedCaps).map(([k,max])=>[k,Math.min(max,shared[k])]))}:{})}]];
  }));
}

// Emit only fixed reason codes and model IDs. Configuration values can contain credentials.
export function freeLimitHealth(env, providers, now = Date.now()) {
  let proof;
  try { proof = JSON.parse(env.CHITEKO_EDITORIAL_FREE_LIMITS || 'null'); }
  catch { return {status:'invalid-json', routes:{}}; }
  if (!proof || typeof proof !== 'object' || Array.isArray(proof)) return {status:'missing-or-invalid',routes:{}};
  const routes = {};
  for (const id of Object.keys(editorialModels)) {
    const attestation = proof[id] ?? (id === 'gemini-lite' ? proof.gemini : undefined);
    const expiry = Date.parse(attestation?.expiresAt);
    const effectiveExpiry = providerFamily(id) === 'gemini' ? Math.min(expiry, Date.parse(proof.gemini?.expiresAt)) : expiry;
    routes[id] = !attestation ? 'unconfigured' : effectiveExpiry <= now ? 'expired' :
      !providers[id] ? 'unavailable' : effectiveExpiry <= now + 7 * DAY ? 'expires-within-seven-days' : 'available';
  }
  return {status:Object.keys(providers).length ? 'configured' : 'no-eligible-providers', routes};
}

function request(provider, prompt, output) {
  const messages = [{role:'system',content:prompt.system},{role:'user',content:prompt.data}];
  if (providerFamily(provider.id) === 'gemini') {
    return {
      url:'https://generativelanguage.googleapis.com/v1beta/models/'+provider.model+':generateContent',
      headers:{'x-goog-api-key':provider.key},
      body:{systemInstruction:{parts:[{text:prompt.system}]},contents:[{role:'user',parts:[{text:prompt.data}]}],
        generationConfig:{maxOutputTokens:output,responseMimeType:'application/json',temperature:0.35,
          thinkingConfig:{thinkingLevel:provider.id==='gemini-lite'?'MINIMAL':'LOW'},...(prompt.schema?{responseJsonSchema:prompt.schema}:{})}}
    };
  }
  const groq = provider.id === 'groq';
  const cloudflareFormat=prompt.schema?{type:'json_schema',json_schema:{name:'editorial_audit',schema:prompt.schema,strict:true}}:{type:'json_object'};
  return {
    url:groq ? 'https://api.groq.com/openai/v1/chat/completions' :
      'https://api.cloudflare.com/client/v4/accounts/'+provider.account+'/ai/run/'+provider.model,
    headers:{authorization:'Bearer '+provider.key},
    body:{messages,temperature:0.35,stream:false,...(groq ?
      {model:provider.model,reasoning_effort:'none',reasoning_format:'hidden',max_completion_tokens:output,response_format:{type:'json_object'}} :
      {max_completion_tokens:output,chat_template_kwargs:{enable_thinking:false},response_format:cloudflareFormat})}
  };
}

export function cloudflareNeurons(input, output) {
  return Math.ceil((input*cloudflareNeuronRates.input+output*cloudflareNeuronRates.output)/1000000);
}

export function reserveUnits(provider, prompt, output) {
  // Byte bound for tokenized text plus overhead for the vendor chat template.
  const schemaBytes=prompt.schema?Buffer.byteLength(JSON.stringify(prompt.schema)):0;
  const input = Buffer.byteLength(prompt.system) + Buffer.byteLength(prompt.data) + schemaBytes + 768;
  return {input,output,tokens:input+output,neurons:provider.id==='cloudflare' ? cloudflareNeurons(input,output) : 1};
}
export function fitsFreeLimit(provider, records, units, now) {
  if (!(provider.expiresAt > now)) return false;
  const used = records.filter(item => item.provider === provider.id);
  if (used.some(item => item.at > now || item.pauseUntil > now)) return false;
  const gemini=providerFamily(provider.id)==='gemini';
  const dayWindow=gemini?DAY+3600000:DAY;
  const minuteToken=gemini?'input':'tokens';
  const fits=(rows,limits)=>{
    const sum=(window,key)=>rows.filter(item=>item.at>now-window).reduce((n,item)=>n+(key?item.units[key]:1),0);
    const dimensions={rpm:sum(60000)+1,rpd:(gemini&&provider.measuredUsage?rows.filter(row=>row.at>now-25*3600000&&pacificDate.format(row.at)===pacificDate.format(now)).length:sum(dayWindow))+1,tpm:sum(60000,minuteToken)+units[minuteToken],
      tpd:sum(dayWindow,'tokens')+units.tokens,neurons:sum(DAY,'neurons')+units.neurons};
    return Object.entries(limits).every(([key,limit])=>dimensions[key]<=Math.floor(limit*0.8));
  };
  if(!fits(used,provider.limits))return false;
  if(!provider.sharedLimits)return true;
  const shared=records.filter(row=>providerFamily(row.provider)==='gemini');
  return !shared.some(row=>row.at>now||row.sharedPauseUntil>now)&&fits(shared,provider.sharedLimits);
}

// With no new calls the rolling usage and project counters only decrease.
// Reuse the reservation rules, including Pacific midnight and provider pauses.
// The result is a scheduling hint only. Recheck the live ledger before sending.
export function nextFreeLimitAt(provider,records,units,now){
  const rows=records.filter(row=>row.provider===provider.id||
    (provider.sharedLimits&&providerFamily(row.provider)===providerFamily(provider.id)));
  const fits=at=>fitsFreeLimit(provider,rows,units,at);
  if(fits(now))return now;
  let lo=now,hi=now+25*3600000;
  for(const row of rows)hi=Math.max(hi,row.at+25*3600000,row.pauseUntil??0,row.sharedPauseUntil??0);
  hi=Math.min(hi,provider.expiresAt-1);
  if(hi<=now||!fits(hi))return null;
  while(hi-lo>1){
    const mid=lo+Math.floor((hi-lo)/2);
    if(fits(mid))hi=mid;
    else lo=mid;
  }
  return hi;
}

const googleErrors = new Set(['INVALID_ARGUMENT','FAILED_PRECONDITION','UNAUTHENTICATED','PERMISSION_DENIED','NOT_FOUND',
  'RESOURCE_EXHAUSTED','UNAVAILABLE','DEADLINE_EXCEEDED','INTERNAL','CANCELLED']);
const googleReasons = new Set(['API_KEY_INVALID','API_KEY_SERVICE_BLOCKED','API_KEY_HTTP_REFERRER_BLOCKED',
  'SERVICE_DISABLED','RATE_LIMIT_EXCEEDED','BILLING_DISABLED','CONSUMER_INVALID']);

export function parseEditorialJson(raw){
  const parsed=JSON.parse(raw);
  const stack=[];
  for(const match of raw.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\]:,]|[^\s"{}\[\]:,]+/gu)){
    const token=match[0];
    if(token==='{')stack.push(new Set());
    else if(token==='[')stack.push(null);
    else if(token==='}'||token===']')stack.pop();
    else if(token[0]==='"'&&stack.at(-1)&&/^\s*:/u.test(raw.slice(match.index+token.length))){
      const key=JSON.parse(token), keys=stack.at(-1);
      if(keys.has(key))throw new SyntaxError('duplicate-json-key');
      keys.add(key);
    }
  }
  return parsed;
}
function decodeCompletion(raw,cloudflare){
  if(typeof raw!=='string')return raw;
  const fenced=cloudflare?/^\s*\x60{3}(?:json)?[ \t]*\r?\n([\s\S]+?)\r?\n\x60{3}\s*$/iu.exec(raw):null;
  return parseEditorialJson(fenced?fenced[1]:raw);
}
export function retryAfterMs(value,now){
  if(typeof value!=='string'||!value.trim())return null;
  if(/^\d+(?:\.\d+)?$/u.test(value.trim())){
    const delay=Math.ceil(Number(value)*1000);
    return Number.isSafeInteger(now+delay)?delay:null;
  }
  const at=Date.parse(value);
  return Number.isFinite(at)?Math.max(0,at-now):null;
}
const timeouts={groq:25000,cloudflare:55000,gemini:60000,'gemini-lite':25000};
async function readJson(response) {
  const chunks = [];
  let size = 0;
  if (!response.body) throw new SyntaxError('Missing response');
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > 128 * 1024) throw new SyntaxError('Oversized response');
    chunks.push(chunk);
  }
  return parseEditorialJson(Buffer.concat(chunks).toString('utf8'));
}
export async function generateDraft(provider, prompt, output, {fetcher=fetch,timeoutMs=timeouts[provider.id]??45000}={}) {
  const {url,headers,body} = request(provider,prompt,output);
  const started = Date.now();
  let httpStatus = null, headersMs=null;
  const diagnostic = (code,extra={}) => ({code,httpStatus,elapsedMs:Date.now()-started,headersMs,...extra});
  try {
    const response = await fetcher(url,{method:'POST',headers:{...headers,'content-type':'application/json'},
      body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
    headersMs=Date.now()-started;
    const status = httpStatus = response.status;
    if (!response.ok) {
      let vendor = {};
      let vendorDelay=null;
      if (providerFamily(provider.id)==='gemini') {
        const data = await readJson(response).catch(()=>null);
        const error=data?.error;
        const details=Array.isArray(error?.details)?error.details:[];
        const reason=details.find(d=>googleReasons.has(d?.reason))?.reason;
        const retryInfo=details.find(d=>d?.['@type']==='type.googleapis.com/google.rpc.RetryInfo')?.retryDelay;
        if(typeof retryInfo==='string'&&/^\d+(?:\.\d+)?s$/u.test(retryInfo))vendorDelay=retryAfterMs(retryInfo.slice(0,-1),Date.now());
        if (googleErrors.has(error?.status)) vendor.vendorStatus=error.status;
        if (reason) vendor.vendorReason=reason;
      } else if (response.body) await response.body.cancel().catch(()=>{});
      const hint=retryAfterMs(response.headers.get('retry-after'),Date.now());
      const retryMs=hint===null&&vendorDelay===null?null:Math.max(hint??0,vendorDelay??0);
      const code = vendor.vendorReason==='BILLING_DISABLED' ? 'project-billing' :
        status===429 || vendor.vendorStatus==='RESOURCE_EXHAUSTED' ? 'quota' :
        [401,403].includes(status) || vendor.vendorReason?.startsWith('API_KEY_') ? 'auth-or-access' :
        [404,410].includes(status) ? 'model-or-endpoint' :
        status===503 ? 'provider-capacity' : status===504 ? 'provider-deadline' :
        status>=500 ? 'provider-http-error' : 'request-rejected';
      return {diagnostic:diagnostic(code,vendor),status:status===429 ? 'quota' : status>=500||status===408 ? 'unavailable' :
        [401,403,404,410].includes(status) ? 'disabled-model' : 'invalid-request',
        pauseMs:status===429 ? Math.max(60000,retryMs??DAY) : status>=500||status===408 ? Math.max(120000,retryMs??0) : DAY,
        ...(retryMs!==null?{retryAfterMs:retryMs}:{})};
    }
    const data = await readJson(response);
    if (!data || typeof data!=='object') return {status:'invalid-response',diagnostic:diagnostic('invalid-envelope')};
    const result = data.result || data;
    const choice = result.choices?.[0];
    const candidate = data.candidates?.[0];
    const usage = data.usageMetadata || result.usage || data.usage;
    const count = value => Number.isSafeInteger(value)&&value>=0 ? value : null;
    const input = count(usage?.promptTokenCount ?? usage?.prompt_tokens);
    const total = count(usage?.totalTokenCount ?? usage?.total_tokens);
    const completion = count(usage?.completion_tokens);
    const outputTokens = Math.max(completion ?? -1, total!==null&&input!==null ? total-input : -1);
    const tokens = Math.max(total ?? -1,input!==null&&outputTokens>=0 ? input+outputTokens : -1);
    const measured = {tokens:count(tokens),input,output:count(outputTokens)};
    if (data.success === false || (choice?.finish_reason && choice.finish_reason !== 'stop') ||
        (candidate && candidate.finishReason !== 'STOP')) return {status:'invalid-response',...measured,diagnostic:diagnostic(
          candidate?.finishReason==='MAX_TOKENS'||choice?.finish_reason==='length'?'completion-limit':'generation-blocked')};
    const raw = candidate?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||'').join('') ??
      (choice ? choice.message?.content : result.response);
    let draft;
    try { draft = decodeCompletion(raw,provider.id==='cloudflare'); }
    catch { return {status:'invalid-response',...measured,diagnostic:diagnostic('completion-not-json')}; }
    if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return {status:'invalid-response',...measured,diagnostic:diagnostic('missing-json-object')};
    const head = key => {
      const value = response.headers.get('x-ratelimit-'+key);
      return value!==null && /^\d+$/.test(value) ? Number(value) : null;
    };
    const reported = provider.id==='groq' ? {requests:head('limit-requests'),requestsLeft:head('remaining-requests'),
      tokens:head('limit-tokens'),tokensLeft:head('remaining-tokens')} : null;
    return {status:'ok',draft,reported,...measured,diagnostic:diagnostic('response-ok')};
  } catch (error) {
    if (error instanceof SyntaxError) return {status:'invalid-response',diagnostic:diagnostic('invalid-http-json')};
    const code = error?.name==='TimeoutError' || error?.name==='AbortError' ? 'client-deadline' : 'transport-error';
    return {status:'unavailable',pauseMs:120000,diagnostic:diagnostic(code)};
  }
}
