export const models = Object.freeze({
  groq: 'qwen/qwen3.8-27b',
  cloudflare: '@cf/zai-org/glm-4.7-flash',
  gemini: 'gemini-3.8-flash'
});
const caps = {
  groq: {rpm:30,rpd:1000,tpm:8000,tpd:200000},
  cloudflare: {rpm:300,neurons:10000},
  gemini: {rpm:5,rpd:20,tpm:250000}
};
const cloudflareNeuronRates = {input:5500,output:36400};
const DAY = 86400000;
const nonempty = value => typeof value === 'string' && /^[\w.-]+$/.test(value);
export function providerConfig(env, now = Date.now()) {
  let confirmed;
  try { confirmed = JSON.parse(env.CHITEKO_EDITORIAL_FREE_LIMITS || '{}'); }
  catch { return {}; }
  const keys = {groq:env.GROQ_API_KEY,cloudflare:env.CLOUDFLARE_AI_TOKEN,gemini:env.GEMINI_API_KEY};
  return Object.fromEntries(Object.entries(caps).flatMap(([id, maxima]) => {
    const proof = confirmed?.[id];
    const expiry = Date.parse(proof?.expiresAt);
    if (!nonempty(keys[id]) || proof?.free !== true || proof.exclusive !== true || proof.model !== models[id] ||
        !(expiry > now && expiry <= now + 30 * DAY)) return [];
    if (id === 'cloudflare' && !/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID || '')) return [];
    const dimensions = id==='gemini' && Object.hasOwn(proof,'tpd') ? {...maxima,tpd:Infinity} : maxima;
    const limits = Object.entries(dimensions).map(([key, max]) => [key, Math.min(max, proof[key])]);
    if (limits.some(([key, limit]) => !Number.isSafeInteger(proof[key]) || !Number.isSafeInteger(limit) || limit < 1)) return [];
    return [[id,{id,model:models[id],key:keys[id],limits:Object.fromEntries(limits),expiresAt:expiry,
      ...(id === 'cloudflare' ? {account:env.CLOUDFLARE_ACCOUNT_ID} : {})}]];
  }));
}

function request(provider, prompt, output) {
  const messages = [{role:'system',content:prompt.system},{role:'user',content:prompt.data}];
  if (provider.id === 'gemini') {
    return {
      url:'https://generativelanguage.googleapis.com/v1beta/models/'+provider.model+':generateContent',
      headers:{'x-goog-api-key':provider.key},
      body:{systemInstruction:{parts:[{text:prompt.system}]},contents:[{role:'user',parts:[{text:prompt.data}]}],
        generationConfig:{maxOutputTokens:output,responseMimeType:'application/json',temperature:0.35,
          thinkingConfig:{thinkingLevel:'LOW'},...(prompt.schema?{responseJsonSchema:prompt.schema}:{})}}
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
  const sum = (window,key) => used.filter(item => item.at > now-window).reduce((n,item) => n+(key ? item.units[key] : 1),0);
  const dayWindow = provider.id==='gemini' ? DAY+3600000 : DAY;
  const minuteToken = provider.id==='gemini' ? 'input' : 'tokens';
  const dimensions = {rpm:sum(60000)+1,rpd:sum(dayWindow)+1,tpm:sum(60000,minuteToken)+units[minuteToken],
    tpd:sum(dayWindow,'tokens')+units.tokens,neurons:sum(DAY,'neurons')+units.neurons};
  // A rolling 24-hour window remains conservative across provider midnight resets, including DST.
  return Object.entries(provider.limits).every(([key,limit]) => dimensions[key] <= Math.floor(limit*0.8));
}

const googleErrors = new Set(['INVALID_ARGUMENT','FAILED_PRECONDITION','UNAUTHENTICATED','PERMISSION_DENIED','NOT_FOUND',
  'RESOURCE_EXHAUSTED','UNAVAILABLE','DEADLINE_EXCEEDED','INTERNAL','CANCELLED']);
const googleReasons = new Set(['API_KEY_INVALID','API_KEY_SERVICE_BLOCKED','API_KEY_HTTP_REFERRER_BLOCKED',
  'SERVICE_DISABLED','RATE_LIMIT_EXCEEDED','BILLING_DISABLED','CONSUMER_INVALID']);

async function readJson(response) {
  const chunks = [];
  let size = 0;
  if (!response.body) throw new SyntaxError('Missing response');
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > 128 * 1024) throw new SyntaxError('Oversized response');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function generateDraft(provider, prompt, output, {fetcher=fetch,timeoutMs=provider.id==='groq'?25000:45000}={}) {
  const {url,headers,body} = request(provider,prompt,output);
  const started = Date.now();
  let httpStatus = null;
  const diagnostic = (code,extra={}) => ({code,httpStatus,elapsedMs:Date.now()-started,...extra});
  try {
    const response = await fetcher(url,{method:'POST',headers:{...headers,'content-type':'application/json'},
      body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
    const status = httpStatus = response.status;
    if (!response.ok) {
      let vendor = {};
      if (provider.id==='gemini') {
        const data = await readJson(response).catch(()=>null);
        const error=data?.error;
        const reason=Array.isArray(error?.details) ? error.details.find(d=>googleReasons.has(d?.reason))?.reason : null;
        if (googleErrors.has(error?.status)) vendor.vendorStatus=error.status;
        if (reason) vendor.vendorReason=reason;
      } else if (response.body) await response.body.cancel().catch(()=>{});
      const value = response.headers.get('retry-after');
      const retry = Number(value);
      const retryDate = Date.parse(value);
      const retryMs = Number.isFinite(retry) && retry>0 ? retry*1000 :
        Number.isFinite(retryDate) && retryDate>Date.now() ? retryDate-Date.now() : DAY;
      const code = vendor.vendorReason==='BILLING_DISABLED' ? 'project-billing' :
        status===429 || vendor.vendorStatus==='RESOURCE_EXHAUSTED' ? 'quota' :
        [401,403].includes(status) || vendor.vendorReason?.startsWith('API_KEY_') ? 'auth-or-access' :
        [404,410].includes(status) ? 'model-or-endpoint' :
        status===503 ? 'provider-capacity' : status===504 ? 'provider-deadline' :
        status>=500 ? 'provider-http-error' : 'request-rejected';
      return {diagnostic:diagnostic(code,vendor),status:status===429 ? 'quota' : status>=500 ? 'unavailable' :
        [401,403,404,410].includes(status) ? 'disabled-model' : 'invalid-request',
        pauseMs:status===429 ? Math.max(60000,retryMs) : status>=500 ? (provider.id==='gemini'?120000:900000) : DAY};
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
    try { draft = typeof raw === 'string' ? JSON.parse(raw) : raw; }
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
    return {status:'unavailable',pauseMs:provider.id==='gemini'?120000:900000,diagnostic:diagnostic(code)};
  }
}
