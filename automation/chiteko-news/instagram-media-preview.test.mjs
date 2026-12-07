import test from 'node:test';
import assert from 'node:assert/strict';
import {selectInstagramMedia} from './instagram-media-preview.mjs';
import {validInstagramArticle} from '../../chiteko-public-feed.js';
const source='https://www.instagram.com/p/Abc123/';
const item={id:'instagram:123456',evidence:{postId:'123456',permalink:source}};
const rights={status:'approved',postId:'123456',source,assets:[{path:'news-media/instagram/first.jpg'},{path:'news-media/instagram/second.webp'}]};
test('approved asset order preserved, no image analysis or unapproved urls',()=>{
 assert.deepEqual(selectInstagramMedia(item,rights),{source,images:['news-media/instagram/first.jpg','news-media/instagram/second.webp']});
 assert.equal(selectInstagramMedia(item,{...rights,status:'pending'}),null);
 assert.equal(selectInstagramMedia(item,{...rights,postId:'654321'}),null);
 assert.equal(selectInstagramMedia(item,{...rights,assets:[{path:'https://evil.test/a.png'}]}),null);
 assert.equal(selectInstagramMedia(item,{...rights,assets:[{path:'news-media/instagram/../a.png'}]}),null);
 const a={id:item.id,competition:'instagram',type:'instagram-brief',club:true,teams:[],links:[{kind:'instagram',url:source}],instagramMedia:selectInstagramMedia(item,rights)};
 assert.equal(validInstagramArticle(a),true);
 assert.equal(validInstagramArticle({...a,links:[]}),false);
});
