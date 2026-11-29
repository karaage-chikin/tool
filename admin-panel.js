(()=>{"use strict";
const API=document.querySelector('meta[name="resource-packs-api"]')?.content;
if(!API)throw new Error("API endpoint is not configured");
const TOKEN_KEY="resourcePackAdminToken",TOKEN_EXPIRY_KEY="resourcePackAdminTokenExpiresAt";
function clearSavedAdminToken(){
 try{localStorage.removeItem(TOKEN_KEY);localStorage.removeItem(TOKEN_EXPIRY_KEY);}catch{}
 try{sessionStorage.removeItem(TOKEN_KEY);sessionStorage.removeItem(TOKEN_EXPIRY_KEY);}catch{}
}
function getSavedAdminToken(){
 try{
  const value=sessionStorage.getItem(TOKEN_KEY)||"";
  const expiry=Number(sessionStorage.getItem(TOKEN_EXPIRY_KEY)||0);
  if(!/^[A-Za-z0-9_.-]{20,2048}$/.test(value)||(expiry&&expiry<=Date.now())){clearSavedAdminToken();return "";}
  if(!expiry||expiry<=Date.now()){clearSavedAdminToken();return "";}
  return value;
 }catch{return sessionStorage.getItem(TOKEN_KEY)||"";}
}
const token=getSavedAdminToken();
const $=id=>document.getElementById(id);
const PAGE_SIZE=50,MAX_DATE=8640000000000000;
const ESC_MAP={"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"};
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>ESC_MAP[c]);
const number=value=>Number.isFinite(Number(value))?Number(value):0;
const formatBytes=value=>{const n=Math.max(0,number(value));if(n>=1073741824)return (n/1073741824).toFixed(2)+" GB";if(n>=1048576)return (n/1048576).toFixed(2)+" MB";if(n>=1024)return (n/1024).toFixed(1)+" KB";return Math.round(n)+" B";};
const formatDate=value=>{
 const n=Number(value);
 if(!Number.isFinite(n)||Math.abs(n)>MAX_DATE)return "—";
 const d=new Date(n);
 return Number.isNaN(d.getTime())?"—":new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}).format(d);
};
let currentPage="overview",requestSequence=0,logPage=0,accessPage=0;
class ApiError extends Error{constructor(message,status=0){super(message);this.name="ApiError";this.status=status;}}
async function api(path){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);
 try{
  const response=await fetch(API+path,{method:"GET",headers:{...(token?{Authorization:"Bearer "+token}:{}),Accept:"application/json"},cache:"no-store",credentials:"include",signal:controller.signal});
  let data;try{data=await response.json();}catch{throw new ApiError("サーバーから正しいJSON応答がありません。",response.status);}
  if(!response.ok)throw new ApiError(data?.error||("APIエラー（HTTP "+response.status+"）"),response.status);
  return data;
 }catch(error){
  if(error instanceof ApiError)throw error;
  if(error?.name==="AbortError")throw new ApiError("通信がタイムアウトしました。もう一度お試しください。");
  throw new ApiError("通信に失敗しました。ネットワークを確認してください。");
 }finally{clearTimeout(timer);}
}

let liveScanLastId=0;
function liveEventLabel(x){
 const map={page_request:"ページ取得開始",page_loaded:"ページ取得完了",listing_scan:"一覧ページ巡回",listing_result:"一覧解析完了",candidate_filter:"候補の条件判定",candidate_found:"候補を発見",candidate_skipped:"候補を除外",candidate_added:"図鑑に追加",discovery_result:"検索結果を解析",discovery_candidates:"検索候補を取得",discovery_error:"検索取得エラー",manifest_tree_unavailable:"GitHub構成情報を取得できず",collector_error:"収集エラー"};
 return map[x.event_type]||x.event_type;
}
function liveScanRows(logs){
 return (logs||[]).map(x=>{
  let detail={};try{detail=JSON.parse(x.detail||"{}");}catch{}
  const when=formatDate(Date.parse(x.at));
  const title=x.title?'<strong>'+esc(x.title)+'</strong>':"";
  const url=x.url?'<a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.url)+'</a>':"";
  const extra=detail.reason||detail.status||detail.page&&("ページ "+detail.page)||"";
  const tone=x.event_type==="candidate_added"?"good":x.event_type==="candidate_skipped"?"muted":x.event_type==="collector_error"||x.event_type==="discovery_error"?"error":"";
  return '<article class="live-scan-row '+tone+'"><div class="live-scan-meta"><span>'+esc(when)+'</span><b>'+esc(x.provider||"")+'</b><span>'+esc(liveEventLabel(x))+'</span></div>'+title+(extra?'<div class="muted">'+esc(extra)+'</div>':"")+(url?'<div class="live-scan-url">'+url+'</div>':"")+'</article>';
 }).join("");
}
async function liveScanPanel(){
 try{
  const d=await api("/api/admin/monitor/live-scan?after=0");
  liveScanLastId=Math.max(liveScanLastId,number(d.latestId));
  return '<section class="panel live-scan-panel"><div class="live-scan-heading"><h2>リアルタイム収集モニター</h2><span class="live-scan-indicator"><i></i>ログ受信</span></div><p class="muted">収集プログラムが実際に取得・判定したページと候補を表示します。新しいログは約3秒ごとに追加されます。</p><div id="liveScanRows" class="live-scan-rows">'+(d.logs?.length?liveScanRows(d.logs):'<div class="empty">まだ収集ログはありません。収集ジョブ開始後にここへ表示されます。</div>')+'</div></section>';
 }catch(e){return '<section class="panel"><h2>リアルタイム収集モニター</h2><p class="notice error">ログを取得できません：'+esc(e.message)+'</p></section>';}
}
async function refreshLiveScan(){
 const host=$("liveScanRows");if(!host||document.visibilityState!=="visible")return;
 try{
  const d=await api("/api/admin/monitor/live-scan?after="+liveScanLastId);
  const logs=d.logs||[];if(!logs.length)return;
  liveScanLastId=Math.max(liveScanLastId,...logs.map(x=>number(x.id)));
  const empty=host.querySelector(".empty");if(empty)host.innerHTML="";
  host.insertAdjacentHTML("afterbegin",liveScanRows(logs));
  while(host.children.length>100)host.lastElementChild.remove();
 }catch{}
}

function formatElapsed(ms){const total=Math.max(0,Math.floor(Number(ms||0)/1000));const h=Math.floor(total/3600),m=Math.floor((total%3600)/60),sec=total%60;return h>0?String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")+":"+String(sec).padStart(2,"0"):String(m).padStart(2,"0")+":"+String(sec).padStart(2,"0");}
function updateElapsedClocks(){document.querySelectorAll("[data-elapsed-start]").forEach(el=>{const start=Number(el.dataset.elapsedStart);if(Number.isFinite(start)&&start>0)el.textContent=formatElapsed(Date.now()-start);});}
function status(message,kind=""){
 const el=$("pageStatus");if(!el)return;
 el.textContent=String(message??"");el.className="status "+kind;
}
function cards(items){return '<div class="grid">'+items.map(x=>'<section class="card"><small>'+esc(x.label)+'</small><div class="value">'+esc(x.value)+'</div></section>').join("")+'</div>';}
function rows(items){return '<div class="rows">'+(items.length?items.map(x=>'<div class="row"><strong>'+esc(x.title)+'</strong><div>'+esc(x.body||"")+'</div><div class="muted">'+esc(x.meta||"")+'</div></div>').join(""):'<div class="empty">記録はまだありません。</div>')+'</div>';}
function activateNav(){document.querySelectorAll("[data-nav]").forEach(a=>{const active=a.dataset.nav===currentPage;a.classList.toggle("active",active);a.setAttribute("aria-current",active?"page":"false");});}
function failurePanel(error){return '<section class="panel"><h2>一部の情報を読み込めませんでした</h2><p class="notice">'+esc(error?.message||"不明なエラー")+'</p><button type="button" data-retry>再読み込み</button></section>';}
function pager(kind,page,total,hasMore){
 const prev=page>0, next=Boolean(hasMore);
 return '<div class="pager"><button type="button" data-page="'+kind+'" data-step="-1" '+(!prev?"disabled":"")+'>前へ</button><span>'+(page+1)+'ページ目 / '+Math.max(1,Math.ceil(number(total)/PAGE_SIZE))+'ページ</span><button type="button" data-page="'+kind+'" data-step="1" '+(!next?"disabled":"")+'>次へ</button></div>';
}
async function expansionPanel(){
 let count=null,run=null,measurement=null,catalogueError="",monitorError="";
 try{
  const response=await fetch("./resource-packs.json",{cache:"no-store"});
  if(!response.ok)throw new Error("図鑑JSON HTTP "+response.status);
  const catalogue=await response.json();
  count=Array.isArray(catalogue)?catalogue.length:(Array.isArray(catalogue?.packs)?catalogue.packs.length:null);
  if(count===null)throw new Error("図鑑JSONの形式が想定と異なります");
 }catch(e){catalogueError=e?.message||"図鑑件数を取得できません";}
 try{
  const monitor=await api("/api/admin/monitor/storage");
  run=monitor.expansion||null;measurement=monitor.expansionProgress||null;
  if(run?.available===false)monitorError=run.error||"GitHub Actionsの実行状況を取得できません";
  if(run?.error)monitorError=run.error.includes("HTTP 403")?"GitHub Actions APIがHTTP 403を返しました（認証・API利用制限の可能性）。":run.error;
 }catch(e){monitorError=e?.message||"実行状況を取得できません";}
 const milestone=10000,pct=count===null?0:Math.min(100,count/milestone*100),remaining=count===null?null:Math.max(0,milestone-count);
 const activeRuns=Array.isArray(run?.activeRuns)?run.activeRuns:[];
 const runningCount=activeRuns.filter(x=>x.status==="in_progress").length;
 const waitingCount=activeRuns.filter(x=>x.status==="pending"||x.status==="queued").length;
 let state="状態を取得できません",stateClass="muted";
 if(runningCount){state="収集中："+runningCount+"件";stateClass="running";}
 else if(waitingCount){state="開始待ち："+waitingCount+"件";stateClass="waiting";}
 else if(run?.status==="completed"&&run?.conclusion==="success"){state="待機中（前回の巡回は成功）";stateClass="done";}
 else if(run?.status==="completed"){state="前回の巡回は失敗："+(run.conclusion||"結果不明");stateClass="error";}
 else if(run?.status==="not_started"){state="まだ実行履歴がありません";stateClass="muted";}
 const countText=count===null?"件数取得不可":count.toLocaleString("ja-JP")+" 件";
 const progressText=count===null?catalogueError:count>=milestone?"10,000件の通過目標を達成（以後も収集継続）":"10,000件の通過目標まで "+pct.toFixed(1)+"%";
 const history=Array.isArray(measurement?.history)?measurement.history.slice(-5).reverse():[];
 const last=measurement?.lastRun||history[0]||null;
 const completedRuns=history.filter(x=>Number(x.added)>0&&Number(x.durationMs)>0);
 const avgAddedPerRun=completedRuns.length?completedRuns.reduce((sum,x)=>sum+Number(x.added),0)/completedRuns.length:0;
 const hoursRemaining=avgAddedPerRun>0&&remaining!==null?remaining/avgAddedPerRun:null;
 const etaDate=hoursRemaining===null?null:new Date(Date.now()+hoursRemaining*3600000);
 const durationLabel=ms=>{const m=Math.max(0,Math.round(Number(ms||0)/60000));return m<60?m+"分":Math.floor(m/60)+"時間"+(m%60)+"分";};
 const etaText=count!==null&&count>=milestone?"10,000件は通過目標です。達成後も新規パックを追加します":hoursRemaining!==null?"参考予測："+durationLabel(hoursRemaining*3600000)+"（追加があった回の平均。保証値ではありません）":"到達予測：追加実績が集まるまで算出できません";
 const stageMap={"開始":"収集ジョブを開始","MCPEDL収集完了・追加サイト収集中":"MCPEDL収集完了 → 他サイトを巡回中","追加サイト収集完了・説明情報取得中":"他サイト巡回完了 → 説明情報を取得中","説明・メタデータ取得完了・画像情報取得中":"説明情報完了 → 画像情報を取得中","画像情報取得完了・図鑑更新中":"画像情報完了 → 図鑑データを保存中","完了":"今回の巡回サイクル終了"};
 const rawStage=measurement?.stage||"工程情報なし";
 const stageText=measurement?.status==="completed"?"今回の巡回："+(stageMap[rawStage]||"終了") : "現在の工程："+(stageMap[rawStage]||rawStage);
 const elapsedStart=measurement?.runStartedAt&&measurement?.status==="running"?Date.parse(measurement.runStartedAt):0;
 const elapsed=elapsedStart>0?'<span class="elapsed-clock" data-elapsed-start="'+elapsedStart+'">'+formatElapsed(Date.now()-elapsedStart)+'</span>':"";
 const lastRunText=last?"前回の巡回："+durationLabel(last.durationMs)+" ／ 新規追加 "+Number(last.added||0).toLocaleString("ja-JP")+"件 ／ "+Number(last.finalCount||last.currentCount||0).toLocaleString("ja-JP")+"件":"前回の巡回結果：まだありません";
 const etaDateText=etaDate&&!Number.isNaN(etaDate.getTime())?"予測到達日時："+formatDate(etaDate.getTime()):"";
 const sourceStats=last?.sourceStats&&typeof last.sourceStats==="object"?last.sourceStats:{};
 const sourceRows=Object.entries(sourceStats).map(([name,x])=>{
  const status=x.unavailable?"未対応":Number(x.blocked||0)>0?"アクセス拒否（403）":Number(x.errors||0)>0?"要確認（エラー）":"稼働";
  const detail=x.reason||x.lastError||"";
  return '<tr><td>'+esc(name)+(detail?'<br><span class="muted">'+esc(detail)+'</span>':"")+'</td><td>'+esc(Number(x.added||0))+'</td><td>'+esc(Number(x.updated||0))+'</td><td>'+esc(Number(x.scanned||0))+'</td><td>'+esc(Number(x.duplicates||0))+'</td><td>'+esc(Number(x.tooOld||0))+'</td><td>'+esc(Number(x.noDate||0))+'</td><td>'+esc(Number(x.notBedrock||0))+'</td><td>'+esc(Number(x.errors||0))+'</td><td>'+esc(status)+'</td></tr>';
 }).join("");
 const sourceTable=sourceRows?'<h3>前回の収集元別結果</h3><table><thead><tr><th>収集元</th><th>追加</th><th>更新</th><th>調査</th><th>重複</th><th>1年以上前</th><th>日付不明</th><th>Bedrock確認不可</th><th>エラー</th><th>状態</th></tr></thead><tbody>'+sourceRows+'</tbody></table>':"";

 let workerFiles={};
 try{
  const [collector,detailStats,imageStats]=await Promise.all(["resource-pack-collector-stats.json","resource-pack-detail-stats.json","resource-pack-image-stats.json"].map(async path=>{const response=await fetch("./"+path+"?v="+Date.now(),{cache:"no-store"});return response.ok?response.json():{};}));
  workerFiles={collector,detailStats,imageStats};
 }catch{}
 const workerRows=[];
 for(const [name,x] of Object.entries(workerFiles.collector?.workerStats||{}))workerRows.push('<tr><td>'+esc(name)+'<br><span class="muted">'+esc((x.sources||[]).join(" / "))+'</span></td><td>'+esc(Number(x.scanned||0).toLocaleString("ja-JP"))+'</td><td>'+esc(Number(x.added||0).toLocaleString("ja-JP"))+'</td><td>'+esc(Number(x.errors||0).toLocaleString("ja-JP"))+'</td><td>'+esc(durationLabel(x.durationMs))+'</td></tr>');
 for(const x of [workerFiles.detailStats,workerFiles.imageStats])if(x&&x.worker)workerRows.push('<tr><td>'+esc(x.worker)+'<br><span class="muted">同時実行 '+esc(x.concurrency||"—")+'</span></td><td>'+esc(Number(x.scanned||x.targets||0).toLocaleString("ja-JP"))+'</td><td>'+esc(Number(x.updated||0).toLocaleString("ja-JP"))+'</td><td>'+esc(Number(x.errors||0).toLocaleString("ja-JP"))+'</td><td>'+esc(durationLabel(x.durationMs))+'</td></tr>');
 const workerTable=workerRows.length?'<h3>Worker別の処理実績</h3><table><thead><tr><th>Worker</th><th>処理件数</th><th>成功・追加</th><th>エラー</th><th>処理時間</th></tr></thead><tbody>'+workerRows.join("")+'</tbody></table><p class="notice">Worker 1〜3は収集元を分担して同時実行。説明・画像Workerは同時取得数を制限しています。</p>':'<p class="notice">Worker別の実績は次回の収集完了後に表示されます。</p>';

 const stageHistory=Array.isArray(last?.stageHistory)?last.stageHistory:[];
 const stageRows=stageHistory.map(x=>'<tr><td>'+esc(formatDate(Date.parse(x.at)))+'</td><td>'+esc(x.stage||"")+'</td><td>'+esc(Number(x.count||0).toLocaleString("ja-JP"))+'件</td></tr>').join("");
 const stageTable=stageRows?'<h3>前回の工程別進捗</h3><table><thead><tr><th>時刻</th><th>工程</th><th>その時点の登録数</th></tr></thead><tbody>'+stageRows+'</tbody></table>':"";
 const historyRows=history.map(x=>'<tr><td>'+esc(formatDate(Date.parse(x.finishedAt||x.startedAt)))+'</td><td>'+esc(durationLabel(x.durationMs))+'</td><td>'+esc(Number(x.added||0).toLocaleString("ja-JP"))+'件</td><td>'+esc(Number(x.finalCount||0).toLocaleString("ja-JP"))+'件</td></tr>').join("");
  const historyValues=[...history].reverse(),historyMax=Math.max(1,...historyValues.map(x=>Number(x.finalCount||0))),historyChart=historyValues.length?'<h3>登録件数の推移（直近5回）</h3><div class="access-chart" role="img" aria-label="直近5回の登録件数推移">'+historyValues.map(x=>{const n=Number(x.finalCount||0);return '<div class="access-bar-row"><span>'+esc(formatDate(Date.parse(x.finishedAt||x.startedAt)).slice(5,10))+'</span><div class="access-bar-track"><i style="width:'+Math.max(1,n/historyMax*100).toFixed(1)+'%"></i></div><b>'+n.toLocaleString("ja-JP")+'</b></div>';}).join("")+'</div>':"";
 return '<section class="panel expansion-panel"><h2>リソースパック図鑑の収集状況</h2><div class="progress-head"><strong>'+esc(countText)+'</strong><span class="job-state '+(stateClass)+'">'+esc(state)+'</span></div><div class="meter" role="progressbar" aria-label="10,000件の通過目標" aria-valuemin="0" aria-valuemax="10000" aria-valuenow="'+(count===null?0:Math.min(count,10000))+'"><span style="width:'+pct.toFixed(2)+'%"></span></div><div class="progress-foot"><span>'+esc(progressText)+'</span><span>'+(remaining===null?"":"目安まで残り "+remaining.toLocaleString("ja-JP")+"件")+'</span></div><p class="notice">重要：10,000件は最初の通過目標で、上限でも処理完了条件でもありません。達成後も新しいBedrock向けパックを探して追加します。</p><div class="notice stage-notice">'+(measurement?.status==="running"?'<span class="stage-live"><span class="pulse-dot"></span><span class="stage-sweep" aria-hidden="true"></span>'+esc(stageText)+'</span> ／ 経過 '+elapsed:esc(stageText))+'</div>'+(measurement?.status==="running"?'<div class="stage-progress" aria-label="巡回処理中"><span></span></div>':'')+'<p class="notice">'+esc(lastRunText)+'</p><p class="notice">'+esc(etaText)+'</p><p class="notice">'+esc(etaDateText)+'</p><p class="notice">'+esc(measurement?.updatedAt?"進捗最終更新："+formatDate(Date.parse(measurement.updatedAt)):"進捗最終更新：未取得")+'</p>'+sourceTable+workerTable+stageTable+historyChart+(historyRows?'<h3>直近5回の巡回履歴</h3><table><thead><tr><th>終了日時</th><th>所要時間</th><th>新規追加</th><th>終了時の登録数</th></tr></thead><tbody>'+historyRows+'</tbody></table>':"")+(monitorError?'<p class="notice error">実行状況の取得エラー：'+esc(monitorError)+'</p>':"")+(run?.url?'<a href="'+esc(run.url)+'" target="_blank" rel="noopener noreferrer">実際の収集ログを見る（ページ取得・候補の判定結果） ↗</a>':"")+'</section>';
}
function accessChart(items){
 const totals=new Map();
 for(const item of items||[])totals.set(item.day,(totals.get(item.day)||0)+number(item.count));
 const days=[...totals.entries()].sort((x,y)=>x[0].localeCompare(y[0])).slice(-30),max=Math.max(1,...days.map(x=>x[1]));
 if(!days.length)return "";
 return '<div class="access-chart" role="img" aria-label="直近30日の日別アクセス数">'+days.map(([day,count])=>'<div class="access-bar-row"><span>'+esc(day.slice(5))+'</span><div class="access-bar-track"><i style="width:'+Math.max(1,count/max*100).toFixed(1)+'%"></i></div><b>'+count.toLocaleString("ja-JP")+'</b></div>').join("")+'</div>';
}
function storageMeter(label,used,limit,detail,unlimited=false){
 const u=number(used),l=number(limit),pct=unlimited||!l?null:Math.min(100,u/l*100);
 return '<div class="storage-item"><div class="storage-head"><strong>'+esc(label)+'</strong><b>'+formatBytes(u)+(l?' / '+formatBytes(l):'')+'</b></div>'+(pct===null?'<div class="capacity-no-limit">上限未設定（使用量のみ表示）</div>':'<div class="meter"><span style="width:'+pct.toFixed(2)+'%"></span></div>')+'<div class="storage-foot"><span>'+(pct===null?"固定上限なし・使用量のみ":pct.toFixed(2)+"% 使用")+'</span><span>'+esc(detail||"")+'</span></div></div>';
}
async function loadOverview(seq){
 const specs=[
  ["overview","/api/admin/monitor/overview"],
  ["updates","/api/admin/monitor/logs?type=update&limit=4&offset=0"],
  ["debug","/api/admin/monitor/logs?type=debug&limit=4&offset=0"],
  ["access","/api/admin/monitor/access?limit=4&offset=0"]
 ];
 const results=await Promise.allSettled(specs.map(x=>api(x[1])));
 if(seq!==requestSequence)return;
 const data={};const errors=[];
 results.forEach((r,i)=>{if(r.status==="fulfilled")data[specs[i][0]]=r.value;else errors.push(specs[i][0]+": "+r.reason.message);});
 const d=data.overview||{},p=d.packs||{},c=d.candidates||{},ac=d.access||{};
 let html=cards([{label:"リソースパック（D1登録分）",value:number(p.count)},{label:"未承認候補",value:number(c.count)},{label:"累計アクセス",value:number(ac.count)},{label:"監査ログ",value:number(d.logs?.count)},{label:"パック情報の概算容量",value:formatBytes(p.approx_bytes)}]);
 html+='<section class="panel expansion-panel" id="expansionMount"><h2>図鑑拡張の進捗</h2><p class="muted">進捗情報を取得しています…（他の管理情報は先に表示します）</p></section>';
 html+='<section class="panel" id="liveScanMount"><h2>リアルタイム収集モニター</h2><p class="muted">収集ログを取得しています…</p></section>';
 html+='<div class="overview-grid">';
 html+='<section class="panel overview-panel"><h2>更新履歴</h2>'+(data.updates?'<p class="muted">直近4件を表示'+(number(data.updates.total)>4?'（ほか '+(number(data.updates.total)-4)+' 件）':'')+'</p>'+rows((data.updates.logs||[]).map(x=>({title:x.action,body:x.detail,meta:formatDate(x.created_at)}))):failurePanel({message:errors.find(x=>x.startsWith("updates"))||"取得失敗"}))+'</section>';
 html+='<section class="panel overview-panel"><h2>Debug・エラー</h2>'+(data.debug?'<p class="muted">直近4件を表示'+(number(data.debug.total)>4?'（ほか '+(number(data.debug.total)-4)+' 件）':'')+'</p>'+rows((data.debug.logs||[]).map(x=>({title:x.action,body:x.detail,meta:formatDate(x.created_at)}))):failurePanel({message:errors.find(x=>x.startsWith("debug"))||"取得失敗"}))+'</section>';
 html+='<section class="panel overview-panel"><h2>アクセス記録</h2>'+(data.access?((data.access.daily||[]).length?'<table><thead><tr><th>日付</th><th>アクセス数</th></tr></thead><tbody>'+data.access.daily.map(x=>'<tr><td>'+esc(x.day)+'</td><td>'+esc(x.count)+'</td></tr>').join("")+'</tbody></table>':'<div class="empty">アクセス記録はまだありません。</div>'):failurePanel({message:errors.find(x=>x.startsWith("access"))||"取得失敗"}))+'</section>';
 html+='<section class="panel overview-panel"><h2>更新・画像処理の状態</h2>'+rows([{title:d.imageJob?.status||"未実行",body:d.imageJob?.result_json||"処理結果はまだありません。",meta:"開始: "+formatDate(d.imageJob?.started_at)+" / 完了: "+formatDate(d.imageJob?.finished_at)}])+'</section></div>';
 if(errors.length)html+='<p class="notice">一部のAPIに接続できませんでした。各欄の再読み込みを試してください。<br>'+esc(errors.join(" / "))+'</p>';
 $("pageContent").innerHTML=html;
 expansionPanel().then(panel=>{const mount=$("expansionMount");if(mount)mount.outerHTML=panel;});
 liveScanPanel().then(panel=>{const mount=$("liveScanMount");if(mount)mount.outerHTML=panel;});
 status("最終確認: "+formatDate(Date.now()),errors.length?"error":"good");
}
async function loadLogs(type,page,seq){
 const offset=page*PAGE_SIZE;
 const d=await api("/api/admin/monitor/logs?type="+encodeURIComponent(type)+"&limit="+PAGE_SIZE+"&offset="+offset);
 if(seq!==requestSequence)return;
 const all=d.logs||[],serverPaged=Number.isFinite(Number(d.total));
 const total=serverPaged?number(d.total):all.length;
 const list=serverPaged?all:all.slice(offset,offset+PAGE_SIZE);
 const progress=await expansionPanel();
 const hasMore=serverPaged?Boolean(d.hasMore):offset+PAGE_SIZE<total;
 $("pageContent").innerHTML=progress+'<section class="panel"><h2>'+(type==="update"?"更新・管理操作":"Debug・エラー記録")+'</h2>'+rows(list.map(x=>({title:x.action,body:x.detail,meta:formatDate(x.created_at)+" / "+x.type})))+pager("logs",page,total,hasMore)+'</section>';
 status("全"+total+"件中 "+(total?offset+1:0)+"〜"+(offset+list.length)+"件を表示","good");
}
async function loadStorage(seq){
 const [d,overview]=await Promise.all([api("/api/admin/monitor/storage"),api("/api/admin/monitor/overview")]);
 if(seq!==requestSequence)return;
 const d1=d.d1||{},sb=d.supabase||{},guard=d.packUploadGuard||{},gh=d.github||{};
 let html=await expansionPanel();
 html+=cards([{label:"Cloudflare D1",value:d1.available?formatBytes(d1.usedBytes):"取得不可"},{label:"Supabase Storage",value:sb.available?formatBytes(sb.usedBytes):"取得不可"},{label:"GitHubリポジトリ",value:gh.available?formatBytes(gh.sizeBytes):"取得不可"},{label:"パック情報（文字数概算）",value:formatBytes(overview.packs?.approx_bytes)}]);
 html+='<section class="panel"><h2>保存先ごとの使用容量</h2>';
 if(d1.available)html+=storageMeter("Cloudflare D1（mapart_data）",d1.usedBytes,d1.databaseLimitBytes,"Workers FreeのDB単体上限500MiB。アカウント全体のFree枠は5GiB。");
 else html+='<p class="notice">Cloudflare D1の実使用量を取得できませんでした。</p>';
 if(sb.available){
  html+=storageMeter("Supabase Storage（画像＋パック合計）",sb.usedBytes,1024*1024*1024,"Free枠1GiB・両バケット共有");
  html+='<h3>バケット別の容量内訳（共通1GiB枠）</h3>';
  for(const b of (sb.buckets||[]))html+=storageMeter(b.id,b.usedBytes,1024*1024*1024,number(b.count)+'ファイル · 1ファイル上限 '+formatBytes(b.maxFileBytes));
  html+='<div class="storage-subgrid">'+(sb.buckets||[]).map(b=>'<div class="storage-subcard"><strong>'+esc(b.id)+'</strong><div>'+formatBytes(b.usedBytes)+' · '+number(b.count)+'ファイル</div><small>1ファイル上限 '+formatBytes(b.maxFileBytes)+'</small></div>').join("")+'</div>';
 }else html+='<p class="notice">Supabase Storageの実使用量：'+esc(sb.error||"取得不可")+'。実際の容量はSupabase管理画面でも確認できます。</p>';
 if(gh.available)html+=storageMeter("GitHubリポジトリ（tool）",gh.sizeBytes,null,"GitHub APIの現在のリポジトリサイズ。契約上限はAPIで確認できないため割合は表示しません。",true);
 else html+='<p class="notice">GitHubリポジトリ容量を取得できませんでした：'+esc(gh.error||"")+'</p>';
 html+=storageMeter("パック保存のアプリ側安全枠",guard.usedBytes,guard.limitBytes,number(guard.files)+"ファイルをD1で管理");
 html+='</section><section class="panel"><h2>容量の見方・注意点</h2><p class="notice">Supabaseの1GiBは2つの公開バケットで共有されます。各バケットの5MiB／50MiBは1ファイルごとの上限です。パック保存の700MiBはアプリ側で設けた追加の安全枠で、Supabaseの契約容量とは別です。Cloudflare D1の数値はD1 APIのsize_afterを使った実DBサイズです。GitHubは現在サイズのみ表示し、固定上限がないため達成率は出していません。</p></section>';
 $("pageContent").innerHTML=html;
 status("最終確認: "+formatDate(d.checkedAt||Date.now()),"good");
}
async function loadAccess(page,seq){
 const offset=page*PAGE_SIZE,d=await api("/api/admin/monitor/access?limit="+PAGE_SIZE+"&offset="+offset);
 if(seq!==requestSequence)return;
 const daily=(d.daily||[]),allAdmins=(d.admin||[]),serverPaged=Number.isFinite(Number(d.adminTotal));
 const total=serverPaged?number(d.adminTotal):allAdmins.length;
 const admins=serverPaged?allAdmins:allAdmins.slice(offset,offset+PAGE_SIZE);
 const hasMore=serverPaged?Boolean(d.hasMore):offset+PAGE_SIZE<total;
 $("pageContent").innerHTML='<section class="panel"><h2>公開ページの日別アクセス（直近90日）</h2>'+accessChart(daily)+(daily.length?'<table><thead><tr><th>日付（日本時間）</th><th>ページ/API</th><th>アクセス数</th></tr></thead><tbody>'+daily.map(x=>'<tr><td>'+esc(x.day)+'</td><td>'+esc(x.route)+'</td><td>'+esc(x.count)+'</td></tr>').join("")+'</tbody></table>':'<div class="empty">アクセス記録はまだありません。</div>')+'</section><section class="panel"><h2>管理者アクセス記録</h2>'+rows(admins.map(x=>({title:x.action,body:x.detail,meta:formatDate(x.created_at)+" / IP識別ハッシュ: "+x.ip_hash+" / "+x.user_agent})))+pager("access",page,total,hasMore)+'</section><p class="notice">公開アクセスは日別・ページ別に集計しています。管理者アクセスではIPアドレスそのものではなくハッシュ値を保存します。</p>';
 status("管理者ログ "+total+"件中 "+(total?offset+1:0)+"〜"+(offset+admins.length)+"件を表示","good");
}
async function renderPage(){
 const seq=++requestSequence;activateNav();status("読み込み中…");$("pageContent").innerHTML='<div class="panel loading" role="status">データを読み込んでいます…</div>';
 try{
  if(currentPage==="overview")await loadOverview(seq);
  else if(currentPage==="updates")await loadLogs("update",logPage,seq);
  else if(currentPage==="debug")await loadLogs("debug",logPage,seq);
  else if(currentPage==="storage")await loadStorage(seq);
  else if(currentPage==="access")await loadAccess(accessPage,seq);
  else{currentPage="overview";await loadOverview(seq);}
 }catch(error){
  if(seq!==requestSequence)return;
  status(error.message,"error");
  $("pageContent").innerHTML=failurePanel(error);
 }
}
function pageFromHash(){const p=location.hash.replace(/^#/,"");return ["overview","updates","debug","storage","access"].includes(p)?p:"overview";}
async function init(){
 
 try{await api("/api/admin/session");}
 catch(error){
  if(error.status===401){clearSavedAdminToken();location.href="index.html";return;}
  status(error.message,"error");$("pageContent").innerHTML=failurePanel(error);return;
 }
 $("logoutBtn")?.addEventListener("click",async()=>{try{await fetch(API+"/api/admin/logout",{method:"POST",headers:{...(token?{Authorization:"Bearer "+token}:{}),Accept:"application/json"},credentials:"include"});}catch{}clearSavedAdminToken();location.href="index.html";});
 $("refreshBtn")?.addEventListener("click",()=>renderPage());
 document.querySelectorAll("[data-nav]").forEach(a=>a.addEventListener("click",e=>{
  e.preventDefault();const next=a.dataset.nav;
  if(next===currentPage){renderPage();return;}
  if(next==="updates"||next==="debug")logPage=0;
  if(next==="access")accessPage=0;
  location.hash=next;
 }));
 $("pageContent")?.addEventListener("click",e=>{
  if(e.target.closest("[data-retry]")){renderPage();return;}
  const p=e.target.closest("[data-page]");if(!p||p.disabled)return;
  const step=Number(p.dataset.step)||0;
  if(p.dataset.page==="logs")logPage=Math.max(0,logPage+step);
  if(p.dataset.page==="access")accessPage=Math.max(0,accessPage+step);
  renderPage();
 });
 window.addEventListener("hashchange",()=>{currentPage=pageFromHash();renderPage();});
 currentPage=pageFromHash();renderPage();
 setInterval(updateElapsedClocks,1000);
 setInterval(()=>{if(currentPage==="overview"||currentPage==="storage")refreshLiveScan();},3000);
 setInterval(()=>{if(currentPage==="overview"&&document.visibilityState==="visible")renderPage();},60000);
}
init();

})();