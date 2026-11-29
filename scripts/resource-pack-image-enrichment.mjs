import fs from "node:fs";
import { load } from "cheerio";
const path="resource-packs.json",packs=JSON.parse(fs.readFileSync(path,"utf8"));
const runStarted=Date.now(),CONCURRENCY=Math.max(3,Math.min(30,Number(process.env.IMAGE_CONCURRENCY)||15));
const headers={"User-Agent":"Mozilla/5.0 (compatible; ResourcePackGalleryIndexer/1.1)","Accept":"text/html,application/xhtml+xml"};
const PROMO=/advert|advertisement|sponsor|promot|banner|revenue|sale|newsletter|subscribe|affiliate|tracking|pixel|doubleclick|googlesyndication|adservice|adsystem|adslot|ad-unit|sponsored|native-ad|sidebar-ad|avatar|gravatar|profile|author-photo|user-photo|site-logo|brand-logo|social-icon|share-button|become-an-author|explore-modding|coupon|discount-code|popunder|interstitial/i;
const SOURCE_HOSTS=["mcpedl.com","curseforge.com","planetminecraft.com","modbay.org","github.com"];
function allowedSource(value){try{const u=new URL(value);return u.protocol==="https:"&&SOURCE_HOSTS.some(base=>u.hostname===base||u.hostname.endsWith("."+base));}catch{return false;}}
function canonicalImage(raw,base){
 try{
  const u=new URL(raw,base);
  if(u.protocol!=="https:"||!u.hostname.includes(".")||/\.svg(?:$|\?)/i.test(u.pathname)||PROMO.test(u.hostname+u.pathname))return "";
  u.hash="";
  for(const key of [...u.searchParams.keys()])if(/^(utm_.+|fbclid|gclid)$/i.test(key))u.searchParams.delete(key);
  return u.href;
 }catch{return "";}
}
function extractImages(html,base){
 const $=load(html),found=[];
 $('meta[property="og:image"],meta[name="twitter:image"],meta[name="twitter:image:src"]').each((_,el)=>{
  const value=$(el).attr("content"),safe=canonicalImage(value,base);
  if(safe)found.push(safe);
 });
 $("img").each((_,el)=>{
  const img=$(el),srcset=(img.attr("srcset")||"").split(",").map(part=>{const bits=part.trim().split(/\\s+/),descriptor=bits[1]||"",width=descriptor.endsWith("w")?Number(descriptor.slice(0,-1)):descriptor.endsWith("x")?Number(descriptor.slice(0,-1))*1000:0;return {url:bits[0],width};}).filter(x=>x.url).sort((a,b)=>b.width-a.width)[0]?.url||"",src=img.attr("data-src")||img.attr("data-lazy-src")||img.attr("data-original")||srcset||img.attr("src")||"";
  const parent=img.closest("article,figure,li,[class*='gallery'],[class*='image'],[class*='media']").first();
  const clues=[img.attr("class"),img.attr("alt"),img.attr("title"),parent.attr("class"),parent.attr("id"),parent.text().slice(0,160)].join(" ");
  if(!src||PROMO.test(clues))return;
  const safe=canonicalImage(src,base);if(safe)found.push(safe);
 });
 return [...new Set(found)].slice(0,20);
}
async function fetchOne(pack){
 if(!allowedSource(pack.sourceUrl))return {pack,images:[]};
 try{
  const response=await fetch(pack.sourceUrl,{headers,signal:AbortSignal.timeout(15000)});
  if(response.status===429)throw new Error("HTTP 429 (rate limited)");
  if(!response.ok)throw new Error("HTTP "+response.status);
  const html=(await response.text()).slice(0,5000000);
  return {pack,images:extractImages(html,pack.sourceUrl),attempted:true};
 }catch(error){console.log("No image:",pack.title,error.message);return {pack,images:[],attempted:true};}
}
(async()=>{
 let updated=0,totalImages=0,failed=0;
 const missingBefore=packs.filter(p=>!p.thumbnailUrl&&!(Array.isArray(p.galleryImages)&&p.galleryImages.length)).length;
 const targets=packs.filter(p=>allowedSource(p.sourceUrl)&&(!p.imagesFetchedAt||p.imagesFetchedAt<(p.sourceUpdatedAt||p.createdAt||""))&&(!(p.imagesAttemptedAt&&p.imagesAttemptedSourceUpdatedAt===(p.sourceUpdatedAt||p.createdAt||""))||Date.now()-Date.parse(p.imagesAttemptedAt)>=30*24*60*60*1000));
 console.log("Eligible packs for image enrichment:",targets.length,"of",packs.length);
 for(let i=0;i<targets.length;i+=CONCURRENCY){
  const batch=await Promise.all(targets.slice(i,i+CONCURRENCY).map(fetchOne));
  for(const item of batch){
   if(item.attempted){item.pack.imagesAttemptedAt=new Date().toISOString();item.pack.imagesAttemptedSourceUpdatedAt=item.pack.sourceUpdatedAt||item.pack.createdAt||"";}
   if(!item.images.length){failed++;continue;}
   item.pack.thumbnailUrl=item.images[0];
   item.pack.galleryImages=item.images;
   item.pack.imagesFetchedAt=new Date().toISOString().slice(0,10);
   updated++;totalImages+=item.images.length;
  }
  console.log("Image enrichment",Math.min(i+CONCURRENCY,targets.length),"/",targets.length,"updated",updated,"without images",failed);
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 fs.writeFileSync(path,JSON.stringify(packs,null,2)+"\n");
 const missingAfter=packs.filter(p=>!p.thumbnailUrl&&!(Array.isArray(p.galleryImages)&&p.galleryImages.length)).length;
 const summary={worker:"画像取得",scanned:targets.length,updated,totalImages,withoutImages:failed,missingBefore,missingAfter,eligibleSources:SOURCE_HOSTS,durationMs:Date.now()-runStarted,concurrency:CONCURRENCY};
 fs.writeFileSync("resource-pack-image-stats.json",JSON.stringify(summary,null,2)+"\n");
 console.log(JSON.stringify(summary,null,2));
})().catch(error=>{console.error(error);process.exit(1);});
