import editorial from '../../report.js';

// The production pipeline calls only compose(). Future adapters receive a bounded
// style plan with opaque keys. They cannot supply facts, strings, URLs or credentials.
export const writerModes = Object.freeze(['RULE_BASED','LLM','HYBRID']);
export function providerSettings({
  model='mock',endpoint=null,credentialRef=null,timeoutMs=100,maxCalls=1,maxTokens=128,maxCostMicros=0
}={}) {
  const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
  const reference=credentialRef===null||/^CHITEKO_[A-Z0-9_]{1,64}$/.test(credentialRef);
  if(typeof model!=='string'||!/^[\w./:-]{1,100}$/.test(model)||
     (endpoint!==null&&(typeof endpoint!=='string'||new URL(endpoint).protocol!=='https:'))||
     !reference||!integer(timeoutMs,1,1000)||!integer(maxCalls,1,20)||!integer(maxTokens,16,4096)||
     !integer(maxCostMicros,0,1_000_000)) throw Error('Invalid provider settings');
  return Object.freeze({model,endpoint,credentialRef,timeoutMs,maxCalls,maxTokens,maxCostMicros});
}

export async function rehearseProvider(plan, provider, settings) {
  const {timeoutMs,maxTokens}=providerSettings(settings);
  const fallback = () => editorial.compose(plan);
  if (!provider || typeof provider.plan !== 'function' || plan.blocks.length>Math.min(40,maxTokens)) return fallback();
  const controller = new AbortController();
  let timer;
  try {
    const response = await Promise.race([
      Promise.resolve().then(() => provider.plan(Object.freeze({
        version:editorial.version, sections:Object.freeze(plan.blocks.map((_, i) => i))
      }), {signal:controller.signal})),
      new Promise((_, reject) => {timer = setTimeout(() => reject(Error('Provider timed out')), timeoutMs);})
    ]);
    if (!response || Object.keys(response).length !== 1 || !Array.isArray(response.order) ||
        response.order.length !== plan.blocks.length || response.order.some(i => !Number.isSafeInteger(i) || !plan.blocks[i])) return fallback();
    const output = editorial.write(plan,response.order.map(i => plan.blocks[i].id));
    return output?.score >= 90 ? output : fallback();
  } catch {
    return fallback();
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
