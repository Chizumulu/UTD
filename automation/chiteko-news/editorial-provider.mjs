import editorial from '../../report.js';

// The production pipeline calls only compose(). Future adapters receive a bounded
// style plan with opaque keys. They cannot supply facts, strings, URLs or credentials.
export const writerModes = Object.freeze(['RULE_BASED','LLM','HYBRID']);
export async function rehearseProvider(plan, provider, {timeoutMs=100}={}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 1000) throw Error('Invalid rehearsal timeout');
  const fallback = () => editorial.compose(plan);
  if (!provider || typeof provider.plan !== 'function') return fallback();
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
