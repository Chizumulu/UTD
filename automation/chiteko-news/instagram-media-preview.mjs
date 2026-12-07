// Presentation only. No image downloads, OCR, vision or editorial inputs.
// A trusted rights review must bind approved existing site assets to this post.
import {validInstagramMedia,instagramPostUrl} from '../../chiteko-public-feed.js';
export function selectInstagramMedia(item,rights){
 const source=instagramPostUrl(item?.evidence?.permalink);
 if(!source||item?.id!=='instagram:'+item?.evidence?.postId||rights?.status!=='approved'||rights?.postId!==item.evidence.postId||rights?.source!==source||!Array.isArray(rights.assets))return null;
 // Input order is the official carousel order. Representative is the first
 // approved image or video poster. No image inspection or scoring.
 const paths=[...new Set(rights.assets.map(x=>x?.path))].slice(0,10);
 const value={source,images:paths};
 return validInstagramMedia(value)?value:null;
}
