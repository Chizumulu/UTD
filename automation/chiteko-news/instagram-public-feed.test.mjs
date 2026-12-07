import test from 'node:test';
import assert from 'node:assert/strict';
import {instagramPostUrl,validInstagramArticle,validatePublicFeed} from '../../chiteko-public-feed.js';
const at='2026-12-07T00:00:00.000Z';
const a={id:'instagram:123456',type:'instagram-brief',competition:'instagram',club:true,teams:[],status:'active',importance:'medium',points:50,acceptedAt:at,firstPublishedAt:null,updatedAt:at,visibleSince:at,ko:{title:'구단 SNS',subtitle:'원본',paragraphs:['공식 게시물']},en:{title:'Club social',subtitle:'Source',paragraphs:['Official post']},links:[{kind:'instagram',url:'https://www.instagram.com/p/Abc123/'}]};
const feed=article=>({version:1,preview:false,revision:'a'.repeat(64),sourceCommit:'b'.repeat(40),generatedAt:at,publicationId:1,crestByTeam:{},articles:[article],archive:[article]});
test('strict canonical Instagram URL and public article validation',()=>{
 assert.equal(instagramPostUrl('https://instagram.com/reel/Abc_123/?igsh=foo'),'https://www.instagram.com/reel/Abc_123/');
 for(const u of ['http://instagram.com/p/Abc123/','https://instagram.com.evil.test/p/Abc123/','https://instagram.com@evil.test/p/Abc123/','https://instagram.com/p/Abc123/embed/','javascript:alert(1)','https://instagram.com:123/p/Abc123/'])assert.equal(instagramPostUrl(u),null);
 assert.equal(validatePublicFeed(feed(a)).articles[0].id,a.id);
 for(const bad of [{...a,club:false},{...a,id:'video:123456'},{...a,type:'result'},{...a,links:[]},{...a,links:[{kind:'instagram',url:a.links[0].url,html:'<script>'}]},{...a,links:[{kind:'instagram',url:'https://evil.test/'}]}])assert.throws(()=>validatePublicFeed(feed(bad)),/Invalid public article/);
});
test('existing article may link original Instagram post without changing canonical ID',()=>{
 const original={...a,id:'league:fixture-1',type:'result',competition:'league',teams:['A','B']};
 assert.equal(validInstagramArticle(original),true);
 assert.equal(validatePublicFeed(feed(original)).articles[0].id,original.id);
 assert.equal(validInstagramArticle({...original,links:[...original.links,...original.links]}),false);
});
