import fs from "node:fs";
import { createHash } from "node:crypto";
import { load } from "cheerio";
import { category, isModBayTextureDetailPath, isRestricted, normalizeSourceUrl, parseRelativeUpdatedDate, subtractCalendarYear, titleKey } from "./resource-pack-utils.mjs";

const file="resource-packs.json";
const packs=JSON.parse(fs.readFileSync(file,"utf8"));
const cutoff=subtractCalendarYear();
const knownUrls=new Set(packs.map(p=>normalizeSourceUrl(p.sourceUrl)).filter(Boolean));
const knownTitles=new Set(packs.map(p=>titleKey(p.title)).filter(Boolean));
const knownIds=new Set(packs.map(p=>p.id));
const attemptedUrls=new Set(),attemptedTitles=new Set();
const headers={"User-Agent":"Mozilla/5.0 (compatible; KaraageChikinBedrockPackDirectory/4.1; +https://karaage-chikin.github.io/tool/)","Accept":"text/html,application/xhtml+xml,application/json"};
const maxNew=Math.max(0,Math.min(20000,Number(process.env.MAX_NEW_PACKS)||3000));
const maxPages=Math.max(1,Math.min(1000,Number(process.env.MAX_ADDITIONAL_PAGES)||1000));
const staleLimit=Math.max(2,Math.min(20,Number(process.env.ADDITIONAL_STALE_PAGE_LIMIT)||12));
const clean=s=>String(s||"").replace(/\s+/g," ").trim();
const liveEvents=[];
const persistentLogTypes=new Set(["listing_scan","listing_result","candidate_filter","discovery_result","discovery_candidates","discovery_error","manifest_tree_unavailable","collector_error"]);
function liveLog(type,provider,detail={}){
 const event={at:new Date().toISOString(),type,provider,...detail};console.log("[LIVE_SCAN] "+JSON.stringify(event));
 if(persistentLogTypes.has(type)&&liveEvents.length<250)liveEvents.push(event);
}
async function flushLiveLogs(){
 const endpoint=process.env.RESOURCE_PACK_LIVE_LOG_URL;
 if(!endpoint||!liveEvents.length)return;
 let token=process.env.ACTIONS_ID_TOKEN||"";
 try{
  const requestUrl=process.env.ACTIONS_ID_TOKEN_REQUEST_URL,requestToken=process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if(requestUrl&&requestToken){
   const tokenUrl=new URL(requestUrl);tokenUrl.searchParams.set("audience","resource-pack-live-monitor");
   const refreshed=await fetch(tokenUrl,{headers:{Authorization:"bearer "+requestToken},signal:AbortSignal.timeout(5000)});
   if(refreshed.ok){const payload=await refreshed.json();if(payload.value)token=payload.value;}
   else console.warn("Could not refresh live-log OIDC token: HTTP",refreshed.status);
  }
 }catch(error){console.warn("Live-log OIDC refresh failed:",error?.message||error);}
 if(!token)return;
 const events=liveEvents.splice(0,250);
 for(let i=0;i<events.length;i+=12){
  const batch=events.slice(i,i+12);
  const results=await Promise.allSettled(batch.map(async event=>{
   const response=await fetch(endpoint,{method:"POST",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(event),signal:AbortSignal.timeout(4000)});
   if(!response.ok)throw new Error("HTTP "+response.status);
  }));
  const failed=results.filter(x=>x.status==="rejected").length;
  if(failed)console.warn("Live log batch delivery failed:",failed,"/",batch.length);
 }
}
const stats={"MCPEDL REST API":{scanned:0,added:0,duplicates:0,tooOld:0,noDate:0,notBedrock:0,errors:0,blocked:0},GitHub:{scanned:0,added:0,duplicates:0,tooOld:0,noDate:0,notBedrock:0,errors:0,blocked:0},ModBay:{scanned:0,added:0,duplicates:0,tooOld:0,noDate:0,notBedrock:0,errors:0,blocked:0},"Planet Minecraft":{scanned:0,added:0,duplicates:0,tooOld:0,noDate:0,notBedrock:0,errors:0,blocked:0},CurseForge:{scanned:0,added:0,duplicates:0,tooOld:0,noDate:0,notBedrock:0,errors:0,blocked:0},"Faithful Official":{scanned:0,added:0,duplicates:0,tooOld:0,noDate:0,notBedrock:0,errors:0,blocked:0}};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function parseDate(value){
 if(!value)return null;
 const d=new Date(value);
 return Number.isNaN(d.getTime())||d.getTime()>Date.now()+86400000?null:d;
}
function dateFromText(text,allowBareRelative=false){
 const relative=parseRelativeUpdatedDate(text,new Date(),allowBareRelative);if(relative)return relative;
 const patterns=[/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4}\b/i,/\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*,?\s+\d{4}\b/i,/\b\d{4}-\d{2}-\d{2}\b/];
 for(const re of patterns){const m=String(text||"").match(re);if(m){const d=parseDate(m[0]);if(d)return d;}}
 return null;
}
function dateFromDocument($){
 const values=[];
 $("time[datetime],meta[property='article:published_time'],meta[property='article:modified_time'],meta[name='datePublished'],meta[name='dateModified'],meta[itemprop='datePublished'],meta[itemprop='dateModified']").each((_,el)=>{
  const x=$(el),raw=x.attr("datetime")||x.attr("content")||x.attr("value");
  const d=parseDate(raw);if(d)values.push(d);
 });
 $("script[type='application/ld+json']").each((_,el)=>{
  try{
   const parsed=JSON.parse($(el).contents().text()||$(el).html()||"");
   const roots=Array.isArray(parsed)?parsed:[parsed];
   for(const root of roots){
    const nodes=root?.["@graph"]||[root];
    for(const node of nodes){const d=parseDate(node?.dateModified)||parseDate(node?.datePublished);if(d)values.push(d);}
   }
  }catch{}
 });
 if(values.length)return values.sort((a,b)=>b-a)[0];
 return null;
}
function jsonLdInfo($){
 let best={};
 $("script[type='application/ld+json']").each((_,el)=>{
  try{
   const parsed=JSON.parse($(el).contents().text()||$(el).html()||"");
   const roots=Array.isArray(parsed)?parsed:[parsed];
   for(const root of roots)for(const node of (root?.["@graph"]||[root])){
    if(node&&typeof node==="object"){
     const author=typeof node.author==="string"?node.author:Array.isArray(node.author)?node.author.map(x=>x?.name).filter(Boolean).join(", "):node.author?.name;
     if(node.description||author||node.datePublished||node.dateModified)best={...best,description:node.description||best.description,author:author||best.author,publishedAt:node.datePublished||best.publishedAt,updatedAt:node.dateModified||best.updatedAt};
    }
   }
  }catch{}
 });
 return best;
}
function meta($,selector){return clean($(selector).first().attr("content"));}
function safeImage(raw,base){
 if(!raw)return "";
 try{const u=new URL(raw,base);if(u.protocol!=="https:"||!u.hostname.includes(".")||/\.svg(?:$|\?)/i.test(u.pathname)||/advert|sponsor|banner|avatar|profile|logo|share/i.test(u.hostname+u.pathname))return "";return u.href;}catch{return "";}
}
function imageFrom($,base){
 const raw=meta($,"meta[property='og:image']")||meta($,"meta[name='twitter:image']")||$("main img,article img").first().attr("data-src")||$("main img,article img").first().attr("src");
 return safeImage(raw,base);
}
function pageDescription($,card,title){
 const raw=meta($,"meta[property='og:description']")||meta($,"meta[name='description']")||clean(card.find("p,[class*='description'],[class*='summary']").first().text())||clean(card.text()).replace(title,"");
 return clean(raw).slice(0,1200);
}
function pageAuthor($,card){
 const ld=jsonLdInfo($);
 if(ld.author)return clean(ld.author).slice(0,120);
 const text=clean(card.text()+" "+$("body").text().slice(0,2000));
 const m=text.match(/(?:\bBy|Uploaded by|Created by|作者|作成者|投稿者)\s*[:：]?\s*([^\n|·]{2,80}?)(?=\s+(?:Updated|Last updated|Downloads|Views|on\b)|$)/i);
 return m?m[1].trim().slice(0,120):"";
}
async function fetchText(url,accept="text/html,application/xhtml+xml"){
 liveLog("page_request","",{url});
 let last;
 for(let attempt=0;attempt<4;attempt++){
  try{
   const requestHeaders={...headers,Accept:accept};try{if(new URL(url).hostname==="api.github.com"&&process.env.GITHUB_TOKEN)requestHeaders.Authorization="Bearer "+process.env.GITHUB_TOKEN;}catch{}
   const response=await fetch(url,{headers:requestHeaders,signal:AbortSignal.timeout(25000),redirect:"follow"});
   if(response.ok){liveLog("page_loaded","",{url:response.url||url,status:response.status});return await response.text();}
   last=new Error("HTTP "+response.status+" at "+url);
   if(response.status!==429&&response.status<500)break;
   const retry=Number(response.headers.get("Retry-After"))||Math.min(10,2**attempt);
   await wait(retry*1000);
  }catch(error){last=error;if(attempt===3)break;await wait(Math.min(8000,1000*2**attempt));}
 }
 throw last||new Error("Request failed: "+url);
}
function bedrockEvidence(provider,url,$,description){
 if(provider==="MCPEDL")return true;
 if(provider==="ModBay"&&new URL(url).pathname.startsWith("/textures/"))return true;
 if(provider==="CurseForge"&&new URL(url).pathname.startsWith("/minecraft-bedrock/"))return true;
 const text=(description+" "+$("title").text()+" "+$("body").text().slice(0,18000)).toLowerCase();
 if(/java edition only|only for java edition|java-only|fabric mod|forge mod/.test(text))return false;
 return /minecraft bedrock|bedrock edition|bedrock platform|mcpe|pocket edition|\.mcpack|\.mcaddon|minecraft for android|minecraft for ios|windows 10 edition/.test(text);
}
function makeRecord(provider,canonical,title,author,description,date,image){
 const slug=new URL(canonical).pathname.split("/").filter(Boolean).at(-1)||"pack";
 const hash=createHash("sha256").update(canonical).digest("hex").slice(0,12);
 const id=provider.toLowerCase().replace(/[^a-z0-9]+/g,"-")+"-"+slug.replace(/[^a-z0-9_-]/gi,"-").slice(0,38)+"-"+hash;
 const parsedUrl=new URL(canonical),sourceUrl=parsedUrl.pathname.endsWith("/")||/\.[a-z0-9]+$/i.test(parsedUrl.pathname)?canonical:canonical+"/";
 return {id,title,author,category:category(title),description:description||"Bedrock Edition向けリソースパックです。詳細・対応バージョンは配布元ページで確認してください。",sourceUrl,compatibility:"Bedrock Edition（対応バージョンは配布元で確認）",source:provider,sourceType:"automatic",createdAt:date.toISOString().slice(0,10),sourceUpdatedAt:date.toISOString().slice(0,10),thumbnailUrl:image,galleryImages:image?[image]:[]};
}
async function addExternal(provider,href,title,card$,card,base){
 const st=stats[provider];liveLog("candidate_found",provider,{title,sourceUrl:href});
 let u;try{u=new URL(href,base);}catch{st.errors++;return false;}
 if(u.protocol!=="https:"||u.hostname.toLowerCase().replace(/^www\./,"")!==new URL(base).hostname.toLowerCase().replace(/^www\./,""))return false;
 const canonical=normalizeSourceUrl(u.href);if(!canonical)return false;
 if(knownUrls.has(canonical)){st.duplicates++;liveLog("candidate_skipped",provider,{title,reason:"URL重複"});return false;}
 const tk=titleKey(title);if(!tk||knownTitles.has(tk)||isRestricted(title,canonical)){st.duplicates++;liveLog("candidate_skipped",provider,{title,reason:!tk?"タイトル不正":knownTitles.has(tk)?"タイトル重複":"登録対象外"});return false;}
 try{
  const html=await fetchText(canonical),$=load(html),ld=jsonLdInfo($);
  const updated=cardDateFromCard(card$,card)||dateFromDocument($)||parseDate(ld.updatedAt)||parseDate(ld.publishedAt)||dateFromText($("body").text());
  if(!updated){st.noDate++;liveLog("candidate_skipped",provider,{title,reason:"公開日・更新日を確認できない"});return false;}
  if(updated<cutoff){st.tooOld++;liveLog("candidate_skipped",provider,{title,reason:"1年以上前"});return false;}
  const description=pageDescription($,card,title)||clean(ld.description).slice(0,1200);
  if(!bedrockEvidence(provider,canonical,$,description)){st.notBedrock++;liveLog("candidate_skipped",provider,{title,reason:"Bedrock対応の根拠なし"});return false;}
  if(isRestricted(title,canonical,description)){st.duplicates++;liveLog("candidate_skipped",provider,{title,reason:"制限対象"});return false;}
  const detailTitle=meta($,"meta[property='og:title']")||$("h1").first().text()||title;
  const finalTitle=clean(detailTitle).replace(/\s*[|–-]\s*(?:ModBay|Planet Minecraft|CurseForge).*$/i,"").slice(0,160)||title;
  const finalKey=titleKey(finalTitle);
  if(!finalKey||knownTitles.has(finalKey)){st.duplicates++;liveLog("candidate_skipped",provider,{title:finalTitle,reason:"詳細ページのタイトル重複"});return false;}
  const image=imageFrom($,canonical)||safeImage(card.find("img").first().attr("data-src")||card.find("img").first().attr("src"),base);
  const record=makeRecord(provider,canonical,finalTitle,pageAuthor($,card),description,updated,image);
  if(knownIds.has(record.id)){st.duplicates++;return false;}
  packs.push(record);knownUrls.add(canonical);knownTitles.add(finalKey);knownIds.add(record.id);st.added++;liveLog("candidate_added",provider,{title:finalTitle,sourceUrl:canonical,hasImage:Boolean(image)});
  return true;
 }catch(error){st.errors++;console.log(provider+" detail skipped:",title,error?.message||error);return false;}
}
function cardDateFromCard($,card){
 const dates=[];
 card.find("time[datetime],[data-date],[data-published],meta[itemprop='datePublished']").each((_,el)=>{
  const x=$(el),d=parseDate(x.attr("datetime")||x.attr("data-date")||x.attr("data-published")||x.attr("content"));if(d)dates.push(d);
 });
 if(dates.length)return dates.sort((a,b)=>b-a)[0];
 return dateFromText(card.text(),true);
}
function cardTitle($,a){
 return clean(a.text()||a.attr("title")||a.find("img").attr("alt")||a.closest("article,li,.card,.resource,.project").find("h2,h3").first().text());
}
async function processListingCandidates(provider,candidates,base){
 stats[provider].scanned+=candidates.length;
 let added=0;
 const eligible=[];
 for(const candidate of candidates){
  const listedDate=cardDateFromCard(candidate.$,candidate.card);
  if(listedDate&&listedDate<cutoff){stats[provider].tooOld++;continue;}
  const normalizedUrl=normalizeSourceUrl(candidate.href),key=titleKey(candidate.title);
  if(knownUrls.has(normalizedUrl)||knownTitles.has(key)||attemptedUrls.has(normalizedUrl)||attemptedTitles.has(key)||isRestricted(candidate.title,candidate.href)){
   stats[provider].duplicates++;continue;
  }
  attemptedUrls.add(normalizedUrl);
  attemptedTitles.add(key);
  eligible.push(candidate);
 }
 liveLog("candidate_filter",provider,{listed:candidates.length,eligible:eligible.length,skipped:candidates.length-eligible.length});
 if(provider==="ModBay"){
  const st=stats[provider];
  async function inspectModBay(candidate){
   const canonical=normalizeSourceUrl(candidate.href);
   let detail$=candidate.$,date=cardDateFromCard(candidate.$,candidate.card);
   let description=clean(candidate.card.find("p,[class*='description'],[class*='summary']").first().text()).slice(0,1200);
   const imageEl=candidate.card.find("img").first();
   let image=safeImage(imageEl.attr("data-src")||imageEl.attr("data-lazy-src")||imageEl.attr("src"),canonical);
   if(!date||!description||!image){
    try{
     const html=await fetchText(canonical),page$=load(html);
     detail$=page$;
     date=dateFromDocument(page$)||date||dateFromText(page$("body").text());
     description=pageDescription(page$,candidate.card,candidate.title)||description;
     image=imageFrom(page$,canonical)||image;
    }catch(error){
     liveLog("candidate_skipped",provider,{title:candidate.title,sourceUrl:canonical,reason:"詳細ページから日付・画像情報を取得できない",detail:String(error?.message||error).slice(0,140)});
    }
   }
   if(!date){st.noDate++;liveLog("candidate_skipped",provider,{title:candidate.title,sourceUrl:canonical,reason:"公開日・更新日を確認できない"});return false;}
   if(date<cutoff){st.tooOld++;return false;}
   if(!bedrockEvidence(provider,canonical,detail$,description)){st.notBedrock++;return false;}
   if(isRestricted(candidate.title,canonical,description)){st.duplicates++;return false;}
   const record=makeRecord(provider,canonical,candidate.title,pageAuthor(detail$,candidate.card),description,date,image);
   const key=titleKey(record.title);
   if(knownUrls.has(canonical)||knownTitles.has(key)||knownIds.has(record.id)){st.duplicates++;return false;}
   packs.push(record);knownUrls.add(canonical);knownTitles.add(key);knownIds.add(record.id);
   st.added++;added++;
   liveLog("candidate_added",provider,{title:record.title,sourceUrl:canonical,hasImage:Boolean(image),updatedAt:date.toISOString().slice(0,10),metadataSource:"detail-page"});
   return true;
  }
  for(let i=0;i<eligible.length&&added<maxNew;i+=5){
   const results=await Promise.all(eligible.slice(i,i+5).map(inspectModBay));
   added+=results.filter(Boolean).length;
   await wait(350);
  }
  return added;
 }
 for(let i=0;i<eligible.length&&added<maxNew;i+=5){
  const batch=eligible.slice(i,i+5);
  const results=await Promise.all(batch.map(c=>addExternal(provider,c.href,c.title,c.$,c.card,base)));
  added+=results.filter(Boolean).length;
  await wait(350);
 }
 return added;
}
async function scanFaithfulOfficial(){
 const provider="Faithful Official",st=stats[provider];let added=0;
 const folders=[
  {path:"32x-Bedrock/September 2026/",title:"Faithful 32x Bedrock"},
  {path:"Classic-32x-Bedrock/",title:"Classic Faithful 32x Bedrock"},
  {path:"Classic-32x-Jappa-Bedrock/",title:"Classic Faithful 32x Jappa Bedrock"}
 ];
 for(const folder of folders){
  const listingUrl="https://database.faithfulpack.net/packs/"+folder.path.split("/").map(encodeURIComponent).join("/");
  try{
   const html=await fetchText(listingUrl),$=load(html),files=[];
   $("tr").each((_,row)=>{
    const r=$(row),a=r.find('a[href$=".mcpack"]').first();
    if(!a.length)return;
    const href=a.attr("href");let fileUrl;
    try{fileUrl=new URL(href,listingUrl).href;}catch{return;}
    const updated=dateFromText(r.text());
    if(!updated){st.noDate++;return;}
    files.push({url:fileUrl,updated,label:clean(a.text())});
   });
   if(!files.length){liveLog("discovery_result",provider,{folder:folder.path,files:0});continue;}
   files.sort((a,b)=>b.updated-a.updated);
   const latest=files[0],canonical=normalizeSourceUrl(latest.url);
   st.scanned++;
   if(latest.updated<cutoff){st.tooOld++;continue;}
   const existing=packs.find(p=>normalizeSourceUrl(p.sourceUrl)===canonical);
   if(existing){
    const oldDate=parseDate(existing.sourceUpdatedAt);
    if(!oldDate||latest.updated>oldDate)existing.sourceUpdatedAt=latest.updated.toISOString().slice(0,10);
    st.duplicates++;continue;
   }
   const title=folder.title,key=titleKey(title);
   if(!canonical||knownUrls.has(canonical)||knownTitles.has(key)||isRestricted(title,latest.label,latest.url)){
    st.duplicates++;continue;
   }
   const description="Faithful公式が配布するMinecraft Bedrock Edition向けテクスチャパックです。配布元の最新ファイル情報を確認して掲載しています。";
   const record=makeRecord(provider,canonical,title,"Faithful Team",description,latest.updated,"");
   record.sourceUrl=latest.url;
   packs.push(record);knownUrls.add(canonical);knownTitles.add(key);knownIds.add(record.id);
   st.added++;added++;
   liveLog("candidate_added",provider,{title,sourceUrl:latest.url,updatedAt:latest.updated.toISOString().slice(0,10),hasImage:false});
  }catch(error){
   st.errors++;st.lastError=String(error?.message||error).slice(0,220);
   liveLog("discovery_error",provider,{folder:folder.path,reason:st.lastError});
  }
 }
 return added;
}
// MCPEDL's public WP REST route currently returns an HTML homepage instead of JSON.
 // The HTML category collector in resource-pack-sync.mjs remains the supported source.
 
async function scanGithubRepos(){
 const provider="GitHub",st=stats[provider];let added=0;
 const queryTerms=["bedrock resource pack","mcpe texture pack","minecraft bedrock texture pack","bedrock mcpack","minecraft bedrock resources","bedrock texture pack manifest","mcpe resource packs","minecraft bedrock pack format","bedrock resource pack manifest"];
 const repoMap=new Map();
 const addRepo=repo=>{if(repo?.full_name&&!repoMap.has(repo.full_name.toLowerCase()))repoMap.set(repo.full_name.toLowerCase(),repo);};
 for(const term of queryTerms){
  for(let page=1;page<=3;page++){
   const q=encodeURIComponent(term+" in:name,description,readme pushed:>="+cutoff.toISOString().slice(0,10));
   const url="https://api.github.com/search/repositories?q="+q+"&sort=updated&order=desc&per_page=100&page="+page;
   try{
    const payload=JSON.parse(await fetchText(url,"application/vnd.github+json"));
    const items=Array.isArray(payload.items)?payload.items:[];
    for(const repo of items)addRepo(repo);
    liveLog("discovery_result",provider,{query:term,page,found:items.length,totalUnique:repoMap.size});
    if(items.length<100)break;
   }catch(error){
    st.errors++;liveLog("discovery_error",provider,{query:term,page,reason:String(error?.message||error).slice(0,180)});break;
   }
  }
 }
 const candidates=[...repoMap.values()].filter(repo=>{
  const updated=parseDate(repo.pushed_at||repo.updated_at);
  const evidence=(clean(repo.name)+" "+clean(repo.description)+" "+(Array.isArray(repo.topics)?repo.topics.join(" "):"")).toLowerCase();
  return updated&&updated>=cutoff&&!repo.archived&&!repo.fork&&/(bedrock|mcpe)/.test(evidence)&&/(resource.?pack|texture.?pack)/.test(evidence)&&!isRestricted(repo.name,repo.description,repo.html_url);
 }).slice(0,300);
 liveLog("discovery_candidates",provider,{repositories:candidates.length,uniqueRepositories:repoMap.size});
 async function verifyRepo(repo){
  st.scanned++;
  const updated=parseDate(repo.pushed_at||repo.updated_at),repoUrl=String(repo.html_url||""),canonical=normalizeSourceUrl(repoUrl);
  if(!canonical||knownUrls.has(canonical)){st.duplicates++;return false;}
  try{
   const branch=repo.default_branch||"main";
   const rawBase="https://raw.githubusercontent.com/"+repo.full_name+"/"+encodeURIComponent(branch)+"/";
   let manifest=null,manifestPath="";
   const candidatePaths=["manifest.json"];
   try{
    const treeUrl="https://api.github.com/repos/"+repo.full_name+"/git/trees/"+encodeURIComponent(branch)+"?recursive=1";
    const tree=JSON.parse(await fetchText(treeUrl,"application/vnd.github+json"));
    for(const item of (Array.isArray(tree.tree)?tree.tree:[])){
     if(item.type==="blob"&&String(item.path||"").toLowerCase().endsWith("/manifest.json"))candidatePaths.push(item.path);
    }
   }catch(treeError){
    liveLog("manifest_tree_unavailable",provider,{repository:repo.full_name,reason:String(treeError?.message||treeError).slice(0,160)});
   }
   for(const candidatePath of candidatePaths.slice(0,13)){
    try{
     const parsed=JSON.parse(await fetchText(rawBase+candidatePath.split("/").map(encodeURIComponent).join("/"),"application/json"));
     if(Array.isArray(parsed.modules)&&parsed.modules.some(m=>m?.type==="resources")){manifest=parsed;manifestPath=candidatePath;break;}
    }catch{}
   }
   if(!manifest)throw new Error("No Bedrock resource manifest found in repository root or subfolders");
   const resourceModule=Array.isArray(manifest.modules)&&manifest.modules.some(m=>m?.type==="resources");
   const finalTitle=clean(manifest.header?.name||repo.name).replace(/[-_]+/g," ").slice(0,160);
   const description=clean(manifest.header?.description||repo.description).slice(0,1200);
   if(!resourceModule||!updated||updated<cutoff||isRestricted(finalTitle,description,repo.topics?.join(" ")||"",repoUrl)){st.notBedrock++;return false;}
   const key=titleKey(finalTitle);
   if(!key||knownTitles.has(key)){st.duplicates++;return false;}
   const record=makeRecord(provider,repoUrl,finalTitle,repo.owner?.login||"",description,updated,"");
   if(knownIds.has(record.id)){st.duplicates++;return false;}
   packs.push(record);knownUrls.add(canonical);knownTitles.add(key);knownIds.add(record.id);
   st.added++;added++;liveLog("candidate_added",provider,{title:finalTitle,sourceUrl:repoUrl,hasImage:false,manifestPath,updatedAt:updated.toISOString().slice(0,10)});
   return true;
  }catch(error){
   const reason=String(error?.message||error);
   if(/No Bedrock resource manifest found|HTTP 404|HTTP 409|HTTP 422/.test(reason)){
    st.notBedrock++;liveLog("candidate_skipped",provider,{repository:repo.full_name,reason:"Bedrock resource manifest not found"});
   }else{
    st.errors++;liveLog("discovery_error",provider,{repository:repo.full_name,reason:reason.slice(0,180)});
   }
   return false;
  }
 }
 for(let i=0;i<candidates.length;i+=8){
  await Promise.all(candidates.slice(i,i+8).map(verifyRepo));
  if(i+8<candidates.length)await wait(250);
 }
 return added;
}
async function scanHtmlSource(provider){
 let added=0,stale=0;
 for(let pageNo=1;pageNo<=maxPages&&added<maxNew;pageNo++){
  let url,base,selector;
  if(provider==="ModBay"){base="https://modbay.org";url=pageNo===1?base+"/textures/":base+"/textures/page/"+pageNo+"/";selector='a[href*="/textures/"]';}
  else if(provider==="Planet Minecraft"){base="https://www.planetminecraft.com";url=pageNo===1?base+"/texture-packs/":base+"/texture-packs/?p="+(pageNo-1);selector='a[href*="/texture-pack/"]';}
  else{base="https://www.curseforge.com";url=base+"/minecraft-bedrock/search?categories=texture-packs&page="+pageNo+"&pageSize=50&sortBy=latest+update";selector='a[href*="/minecraft-bedrock/texture-packs/"]';}
  liveLog("listing_scan",provider,{page:pageNo,url});
  const html=await fetchText(url),$=load(html),anchors=$(selector).toArray(),candidates=[],seen=new Set();
  for(const el of anchors){
   const a=$(el);let u;try{u=new URL(a.attr("href"),base);}catch{continue;}
   const parts=u.pathname.split("/").filter(Boolean);
   if(u.protocol!=="https:"||u.hostname!==new URL(base).hostname)continue;
   if(provider==="ModBay"&&!isModBayTextureDetailPath(u.href))continue;
   if(provider==="Planet Minecraft"&&(parts.length<2||parts[0]!=="texture-pack"))continue;
   if(provider==="CurseForge"&&(parts.length!==3||parts[0]!=="minecraft-bedrock"||parts[1]!=="texture-packs"))continue;
   u.search="";u.hash="";
   const canonical=normalizeSourceUrl(u.href);if(!canonical||seen.has(canonical))continue;seen.add(canonical);
   const card=a.closest("article,li,.post,.entry,.card,.resource,.project,.tile,[class*='post-item'],[class*='texture'],[class*='resource'],[class*='project']").first();
   const title=cardTitle($,a);if(title.length<4||title.length>160||/^download$/i.test(title))continue;
   if(knownUrls.has(canonical)){stats[provider].duplicates++;continue;}
   candidates.push({href:canonical,title,$,card:card.length?card:a.parent().parent().parent()});
  }
  const pageAdded=await processListingCandidates(provider,candidates,base);
  added+=pageAdded;
  liveLog("listing_result",provider,{page:pageNo,url,candidateLinks:candidates.length,added:pageAdded,totalAdded:added});
  if(candidates.length===0){console.warn(provider+" parser found no candidate links; stopping.");break;}
  stale=pageAdded===0?stale+1:0;
  const providerStaleLimit=provider==="CurseForge"?Math.max(12,staleLimit):staleLimit;
  if(stale>=providerStaleLimit){console.log(provider+" stopped after "+stale+" pages without new verified Bedrock entries.");break;}
  await wait(450);
 }
 return added;
}
function save(){fs.writeFileSync(file,JSON.stringify(packs,null,2)+"\n");}
(async()=>{
 const results={},workerStats={};
 async function runWorker(workerName,tasks){
  const started=Date.now();
  for(const [name,scan] of tasks){
   try{results[name]=await scan();save();}
   catch(error){
    const message=String(error?.message||error);
    console.warn(name+" scan failed; keeping already collected records:",message);
    if(/HTTP 403/.test(message)){
     stats[name].blocked=(stats[name].blocked||0)+1;
     stats[name].lastError=message.slice(0,240);
     liveLog("source_blocked",name,{status:403,reason:"提供元が自動アクセスを拒否。回避せず巡回を停止"});
    }else{
     stats[name].errors=(stats[name].errors||0)+1;
     stats[name].lastError=message.slice(0,240);
    }
    results[name]=0;save();
   }
  }
  const entries=tasks.map(([name])=>stats[name]);
  workerStats[workerName]={scanned:entries.reduce((n,x)=>n+Number(x.scanned||0),0),added:entries.reduce((n,x)=>n+Number(x.added||0),0),errors:entries.reduce((n,x)=>n+Number(x.errors||0),0),durationMs:Date.now()-started,sources:tasks.map(([name])=>name)};
 }
 stats["MCPEDL REST API"].unavailable=true;
 stats["MCPEDL REST API"].reason="公開REST APIがJSONではなくHTMLを返すため停止。通常のカテゴリ一覧巡回は継続";
 results["MCPEDL REST API"]=0;
 // GitHubはBedrock向け配布パックの候補がほぼないため、今後の自動収集対象から除外。
 stats.GitHub.unavailable=true;
 stats.GitHub.reason="収録候補がほぼないため自動収集対象から除外";
 results.GitHub=0;
 await Promise.all([
  runWorker("Worker 1",[]),
  runWorker("Worker 2",[["Faithful Official",scanFaithfulOfficial]]),
  runWorker("Worker 3",[["CurseForge",()=>scanHtmlSource("CurseForge")],["ModBay",()=>scanHtmlSource("ModBay")],["Planet Minecraft",()=>scanHtmlSource("Planet Minecraft")]])
 ]);
 const added=Object.values(results).reduce((sum,n)=>sum+n,0);
 let primary={};try{primary=JSON.parse(fs.readFileSync("resource-pack-primary-stats.json","utf8"));}catch{}
 const addedBySource={"MCPEDL category listing":Number(primary.added||0),...results};
 const sourceStats={"MCPEDL category listing":{scanned:Number(primary.scanned||0),added:Number(primary.added||0),updated:Number(primary.updated||0),removed:Number(primary.removed||0),noDate:Number(primary.noDate||0),tooOld:Number(primary.tooOld||0)},...stats};
 const summary={workerStats,addedFromAdditionalSource:added,totalNewAdded:Object.values(addedBySource).reduce((sum,n)=>sum+Number(n||0),0),addedBySource,sourceStats,total:packs.length,cutoff:cutoff.toISOString().slice(0,10),maxPages,maxNew,staleLimit};
 fs.writeFileSync("resource-pack-collector-stats.json",JSON.stringify(summary,null,2)+"\n");
 await flushLiveLogs();
 console.log(JSON.stringify(summary,null,2));
})().catch(error=>{console.error(error);process.exit(1);});
