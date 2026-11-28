// Deployment-only version handshake: tie cached simulation results and worker
// responses to the exact loaded data payload, not merely the requested URL.
// GitHub Pages query strings are cache keys, not immutable server filenames.
import {createHash} from 'node:crypto';
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('Expected unique cache coherence anchor: '+a.slice(0,100));
 return s.replace(a,()=>b);
}
export function stampPredictionData(data){
 if(data.includes('UTD_DATA_CACHE_REVISION'))throw Error('Unexpected existing data revision');
 const revision=createHash('sha256').update(data).digest('hex');
 return {revision,data:'const UTD_DATA_CACHE_REVISION = '+JSON.stringify(revision)+';\n'+data};
}
export function protectPredictionCache(app){
 app=once(app,"predictWorker = new Worker('predict-worker.js?v=' + workerV + '&dataV=' + dataV);",
 "const dataRevision = typeof UTD_DATA_CACHE_REVISION === 'string' ? UTD_DATA_CACHE_REVISION : '';\n      predictWorker = new Worker('predict-worker.js?v=' + workerV + '&dataV=' + dataV + (dataRevision ? '&dataRev=' + encodeURIComponent(dataRevision) : ''));");
 app=once(app,"        if (e.data.error) reject(new Error(e.data.error));\n        else resolve(e.data.result);",
 "        const expectedRevision = typeof UTD_DATA_CACHE_REVISION === 'string' ? UTD_DATA_CACHE_REVISION : '';\n        if (expectedRevision && e.data.dataRevision !== expectedRevision) {\n          // A stale worker response must never populate the new model cache.\n          if (predictWorker === worker) { predictWorker = null; predictWorkerFailed = true; }\n          worker.terminate();\n          for (const cancel of pending) cancel(new Error('Prediction data revision mismatch'));\n          try { resolve(fallbackFn()); } catch (err) { reject(err); }\n        } else if (e.data.error) reject(new Error(e.data.error));\n        else resolve(e.data.result);");
 return once(app,"return [ASSET_VERSIONS.data || '', fx ? fx.id : 'none', teams].join('#');",
 "const revision = typeof UTD_DATA_CACHE_REVISION === 'string' ? UTD_DATA_CACHE_REVISION : ASSET_VERSIONS.data || '';\n    return [revision, ASSET_VERSIONS.predictWorker || '', fx ? fx.id : 'none', teams].join('#');");
}
export function protectPredictionWorker(worker){
 worker=once(worker,"importScripts('data.js?v=' + DATA_VERSION);",
 "importScripts('data.js?v=' + DATA_VERSION);\nconst expectedDataRevision = new URLSearchParams(self.location.search).get('dataRev');\nconst loadedDataRevision = typeof UTD_DATA_CACHE_REVISION === 'string' ? UTD_DATA_CACHE_REVISION : '';\nif (expectedDataRevision && expectedDataRevision !== loadedDataRevision) throw Error('Prediction data revision mismatch');");
 worker=once(worker,"self.postMessage({ requestId, result });","self.postMessage({ requestId, result, dataRevision: loadedDataRevision });");
 return once(worker,"self.postMessage({ requestId, error: (err && err.message) || String(err) });","self.postMessage({ requestId, error: (err && err.message) || String(err), dataRevision: loadedDataRevision });");
}
