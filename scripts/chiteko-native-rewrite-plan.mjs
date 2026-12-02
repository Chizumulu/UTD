import {readFileSync} from 'node:fs';
import {validateCheckpoint} from '../automation/chiteko-news/publication.mjs';
import {nativeRewritePlan,rewriteSummary} from '../automation/chiteko-news/native-runner.mjs';

const [path]=process.argv.slice(2);
if(!path)throw Error('Usage: node scripts/chiteko-native-rewrite-plan.mjs /path/to/checkpoint.json');
const file=JSON.parse(readFileSync(path,'utf8'));
const state=validateCheckpoint(file.state??file);
const articles=nativeRewritePlan(state.ledger,{firstPublished:state.firstPublished});
console.log(JSON.stringify({mode:'offline-existing-copy',sourceCommit:state.sourceCommit,observedAt:state.ledger.snapshot?.observedAt??null,
  summary:rewriteSummary(articles),articles},null,2));
