(()=>{'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
/* Keep navigation responsive even if a later editor feature fails to initialize. */
document.addEventListener('click',e=>{
 const tab=e.target.closest('[data-page]');
 if(!tab)return;
 const key=tab.dataset.page;
 document.querySelectorAll('#mainTabs [data-page]').forEach(b=>{
  const selected=b===tab;
  b.classList.toggle('active',selected);
  b.setAttribute('aria-selected',selected?'true':'false');
 });
 document.querySelectorAll('[data-page-content]').forEach(panel=>{
  panel.classList.toggle('active',panel.dataset.pageContent===key);
 });
});

const canvas=$('#artCanvas'),ctx=canvas.getContext('2d',{willReadFrequently:true}),board=$('#panelBoard');
const makeLayer=(name,w=32,h=32)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return{id:crypto.randomUUID?.()||String(Date.now()+Math.random()),name,canvas:c,visible:true,opacity:1}};
let layers=[makeLayer('レイヤー 1')],active=0,tool='pen',drawing=false,last=null,history=[],future=[],dragPanel=null,rotation=0;
const ui={theme:'dark',accent:'#89b4fa',orientation:'vertical',previewPosition:'right',density:'comfortable',hidden:[],order:['canvas','preview','properties']};
const activeLayer=()=>layers[active],layerCtx=()=>activeLayer().canvas.getContext('2d',{willReadFrequently:true});
function composite(){ctx.clearRect(0,0,canvas.width,canvas.height);for(const l of layers){if(!l.visible)continue;ctx.globalAlpha=l.opacity;ctx.drawImage(l.canvas,0,0)}ctx.globalAlpha=1;refreshPreview()}
function resizeLayers(n){layers.forEach(l=>{const c=document.createElement('canvas');c.width=c.height=n;c.getContext('2d').drawImage(l.canvas,0,0,n,n);l.canvas=c});canvas.width=canvas.height=n;composite();history=[];future=[];historyButtons()}
function refreshPreview(){const p=$('#preview2d');if(p){p.width=canvas.width;p.height=canvas.height;p.getContext('2d').clearRect(0,0,p.width,p.height);p.getContext('2d').drawImage(canvas,0,0)}draw3d()}
function point(e){const r=canvas.getBoundingClientRect();return{x:Math.max(0,Math.min(canvas.width-1,Math.floor((e.clientX-r.left)*canvas.width/r.width))),y:Math.max(0,Math.min(canvas.height-1,Math.floor((e.clientY-r.top)*canvas.height/r.height)))}}
function saveSnapshot(){return layers.map(l=>({name:l.name,visible:l.visible,opacity:l.opacity,data:l.canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height)}))}
function snapshot(){history.push(saveSnapshot());if(history.length>50)history.shift();future=[];historyButtons()}
function restore(s){layers=s.map(x=>{const l=makeLayer(x.name,canvas.width,canvas.height);l.visible=x.visible;l.opacity=x.opacity;l.canvas.getContext('2d').putImageData(x.data,0,0);return l});active=Math.min(active,layers.length-1);renderLayers();composite();historyButtons()}
function historyButtons(){$('#undoBtn').disabled=!history.length;$('#redoBtn').disabled=!future.length}
function drawAt(p){const c=layerCtx(),size=Math.max(1,Math.min(32,+$('#brushSize').value||1)),color=$('#brushColor').value;if(tool==='eyedropper'){const d=ctx.getImageData(p.x,p.y,1,1).data;if(d[3])$('#brushColor').value='#'+[...d.slice(0,3)].map(v=>v.toString(16).padStart(2,'0')).join('');return}
if(tool==='fill'){const im=c.getImageData(0,0,canvas.width,canvas.height),d=im.data,i=(p.y*canvas.width+p.x)*4,t=[...d.slice(i,i+4)],f=[parseInt(color.slice(1,3),16),parseInt(color.slice(3,5),16),parseInt(color.slice(5,7),16),255];if(t.every((v,k)=>v===f[k]))return;const st=[p],seen=new Uint8Array(canvas.width*canvas.height);while(st.length){const q=st.pop(),ix=q.y*canvas.width+q.x,o=ix*4;if(seen[ix]||d[o]!==t[0]||d[o+1]!==t[1]||d[o+2]!==t[2]||d[o+3]!==t[3])continue;seen[ix]=1;d.set(f,o);if(q.x)st.push({x:q.x-1,y:q.y});if(q.x<canvas.width-1)st.push({x:q.x+1,y:q.y});if(q.y)st.push({x:q.x,y:q.y-1});if(q.y<canvas.height-1)st.push({x:q.x,y:q.y+1})}c.putImageData(im,0,0);return}
c.globalCompositeOperation=tool==='eraser'?'destination-out':'source-over';c.fillStyle=color;c.fillRect(p.x-Math.floor(size/2),p.y-Math.floor(size/2),size,size);c.globalCompositeOperation='source-over'}
function finish(){drawing=false;last=null;composite()}
canvas.addEventListener('pointerdown',e=>{e.preventDefault();snapshot();drawing=true;canvas.setPointerCapture(e.pointerId);last=point(e);drawAt(last);composite()});
canvas.addEventListener('pointermove',e=>{if(!drawing)return;const p=point(e),dx=p.x-last.x,dy=p.y-last.y,n=Math.max(Math.abs(dx),Math.abs(dy),1);if(tool==='pen'||tool==='eraser'){for(let i=1;i<=n;i++)drawAt({x:Math.round(last.x+dx*i/n),y:Math.round(last.y+dy*i/n)})}else drawAt(p);last=p;composite()});
canvas.addEventListener('pointerup',finish);canvas.addEventListener('pointercancel',finish);
$$('[data-tool]').forEach(b=>b.addEventListener('click',()=>{tool=b.dataset.tool;$$('[data-tool]').forEach(x=>x.classList.toggle('active',x===b))}));
$('#undoBtn').onclick=()=>{if(!history.length)return;future.push(saveSnapshot());restore(history.pop())};$('#redoBtn').onclick=()=>{if(!future.length)return;history.push(saveSnapshot());restore(future.pop())};
$('#clearBtn').onclick=()=>{snapshot();layerCtx().clearRect(0,0,canvas.width,canvas.height);composite()};
$('#canvasSize').onchange=e=>{snapshot();resizeLayers(+e.target.value)};
function loadImage(file,target=activeLayer()){if(!file)return;const url=URL.createObjectURL(file),img=new Image();img.onload=()=>{snapshot();const c=target.canvas.getContext('2d');c.clearRect(0,0,target.canvas.width,target.canvas.height);const fit=$('#fitMode')?.value||'contain',scale=fit==='cover'?Math.max(target.canvas.width/img.width,target.canvas.height/img.height):Math.min(target.canvas.width/img.width,target.canvas.height/img.height),w=img.width*scale,h=img.height*scale;c.imageSmoothingEnabled=$('#smoothImage')?.checked??false;c.drawImage(img,(target.canvas.width-w)/2,(target.canvas.height-h)/2,w,h);URL.revokeObjectURL(url);composite();$('#editorStatus').textContent='画像を読み込みました。'};img.onerror=()=>{URL.revokeObjectURL(url);$('#editorStatus').textContent='画像を読み込めませんでした。'};img.src=url}
$('#imageInput').onchange=e=>loadImage(e.target.files[0]);$('#applyImageAdjustments').onclick=()=>{snapshot();const c=activeLayer().canvas,x=c.getContext('2d'),im=x.getImageData(0,0,c.width,c.height),d=im.data,b=+$(( '#brightness' )).value/100,co=+$(( '#contrast' )).value/100,s=+$(( '#saturation' )).value/100;for(let i=0;i<d.length;i+=4){const avg=(d[i]+d[i+1]+d[i+2])/3;for(let k=0;k<3;k++){let v=(d[i+k]-128)*co+128;v=avg+(v-avg)*s;d[i+k]=Math.max(0,Math.min(255,(v-128)*b+128))}}x.putImageData(im,0,0);composite();$('#editorStatus').textContent='画像補正を適用しました。'};$('#libraryImageInput').onchange=e=>{loadImage(e.target.files[0]);$('[data-page="editor"]').click()};$('#libraryCategory').onchange=e=>{$('#textureCategory').value=e.target.value;$('#textureCategory').dispatchEvent(new Event('change'))};
function downloadBlob(blob,name){const a=document.createElement('a'),u=URL.createObjectURL(blob);a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)}
function pngBlob(){return new Promise(r=>canvas.toBlob(r,'image/png'))}function download(){pngBlob().then(b=>downloadBlob(b,($('#textureName').value.trim()||'texture')+'.png'))}
$('#downloadPng').onclick=$('#exportPngAgain').onclick=download;
function renderLayers(){const root=$('#layerList');root.innerHTML='';layers.forEach((l,i)=>{const row=document.createElement('div');row.className='layer-row'+(i===active?' selected':'');row.innerHTML='<button class="secondary layer-select"></button><label><input type="checkbox" class="layer-visible"> 表示</label><input class="layer-name" maxlength="40"><button class="secondary layer-up">↑</button><button class="secondary layer-down">↓</button><button class="secondary layer-delete">削除</button>';$('.layer-select',row).textContent=l.name;$('.layer-name',row).value=l.name;$('.layer-select',row).onclick=()=>{active=i;renderLayers()};$('.layer-name',row).onchange=e=>{l.name=e.target.value;$('.layer-select',row).textContent=l.name};$('.layer-visible',row).checked=l.visible;$('.layer-visible',row).onchange=e=>{l.visible=e.target.checked;composite()};$('.layer-up',row).onclick=()=>moveLayer(i,-1);$('.layer-down',row).onclick=()=>moveLayer(i,1);$('.layer-delete',row).onclick=()=>{if(layers.length===1){alert('最後のレイヤーは削除できません');return}snapshot();layers.splice(i,1);active=Math.max(0,Math.min(active,layers.length-1));renderLayers();composite()};root.append(row)})}
function moveLayer(i,d){const j=i+d;if(j<0||j>=layers.length)return;snapshot();[layers[i],layers[j]]=[layers[j],layers[i]];active=j;renderLayers();composite()}
$('#addLayer').onclick=()=>{snapshot();layers.push(makeLayer('レイヤー '+(layers.length+1),canvas.width,canvas.height));active=layers.length-1;renderLayers();composite()};
$('#duplicateLayer').onclick=()=>{snapshot();const old=activeLayer(),l=makeLayer(old.name+' コピー',canvas.width,canvas.height);l.canvas.getContext('2d').drawImage(old.canvas,0,0);layers.splice(active+1,0,l);active++;renderLayers();composite()};
$('#flipH').onclick=()=>transform('h');$('#flipV').onclick=()=>transform('v');$('#rotate').onclick=()=>transform('r');
function transform(type){snapshot();const l=activeLayer(),c=document.createElement('canvas');c.width=c.height=canvas.width;const x=c.getContext('2d');if(type==='h'){x.translate(c.width,0);x.scale(-1,1)}else if(type==='v'){x.translate(0,c.height);x.scale(1,-1)}else{x.translate(c.width/2,c.height/2);x.rotate(Math.PI/2);x.translate(-c.width/2,-c.height/2)}x.drawImage(l.canvas,0,0);l.canvas=c;composite()}
$('#opacity').oninput=e=>{activeLayer().opacity=+e.target.value/100;$('#opacityValue').textContent=e.target.value+'%';composite()};
$$('[data-page]').forEach(b=>b.onclick=()=>{$$('[data-page]').forEach(x=>x.classList.toggle('active',x===b));$$('[data-page-content]').forEach(x=>x.classList.toggle('active',x.dataset.pageContent===b.dataset.page))});
function saveUI(){localStorage.setItem('textureEditorUiV2',JSON.stringify(ui))}
function renderRestore(){$('#restorePanels').innerHTML='';$$('[data-panel]').forEach(p=>{const id=p.dataset.panel,l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.checked=!ui.hidden.includes(id);c.onchange=()=>togglePanel(id,c.checked);l.append(c,document.createTextNode(({canvas:'2Dキャンバス',preview:'プレビュー',properties:'テクスチャ設定'}[id]||id)));$('#restorePanels').append(l)})}
function togglePanel(id,show){ui.hidden=show?ui.hidden.filter(x=>x!==id):[...new Set([...ui.hidden,id])];saveUI();applyUI()}
function applyUI(){document.documentElement.dataset.theme=ui.theme;document.documentElement.style.setProperty('--accent',ui.accent);$('#themeSelect').value=ui.theme;$('#accentSelect').value=ui.accent;$('#tabOrientation').value=ui.orientation;$('#previewPosition').value=ui.previewPosition;$('#densitySelect').value=ui.density;$('.tabs').classList.toggle('horizontal',ui.orientation==='horizontal');board.classList.toggle('preview-bottom',ui.previewPosition==='bottom');board.classList.toggle('compact',ui.density==='compact');$$('[data-panel]').forEach(p=>p.classList.toggle('hidden',ui.hidden.includes(p.dataset.panel)));ui.order.forEach(id=>{const p=$('[data-panel="'+id+'"]');if(p)board.append(p)});$$('[data-panel-toggle]').forEach(c=>c.checked=!ui.hidden.includes(c.dataset.panel));renderRestore()}
$$('[data-panel-toggle]').forEach(c=>c.onchange=()=>togglePanel(c.dataset.panel,c.checked));$$('[data-hide]').forEach(b=>b.onclick=()=>togglePanel(b.dataset.hide,false));
$('#themeSelect').onchange=e=>{ui.theme=e.target.value;saveUI();applyUI()};$('#accentSelect').oninput=e=>{ui.accent=e.target.value;saveUI();applyUI()};$('#tabOrientation').onchange=e=>{ui.orientation=e.target.value;saveUI();applyUI()};$('#previewPosition').onchange=e=>{ui.previewPosition=e.target.value;saveUI();applyUI()};$('#densitySelect').onchange=e=>{ui.density=e.target.value;saveUI();applyUI()};
$('#resetLayout').onclick=()=>{Object.assign(ui,{hidden:[],order:['canvas','preview','properties'],orientation:'vertical',previewPosition:'right',density:'comfortable'});saveUI();applyUI()};
$$('[data-panel]').forEach(p=>{const h=$('.panel-head',p);if(h){h.draggable=true;h.addEventListener('dragstart',e=>{dragPanel=p.dataset.panel;e.dataTransfer.effectAllowed='move'});h.addEventListener('dragend',()=>{dragPanel=null;$$('[data-panel]').forEach(x=>x.classList.remove('drop-target'))})}p.addEventListener('dragover',e=>{if(dragPanel&&dragPanel!==p.dataset.panel){e.preventDefault();p.classList.add('drop-target')}});p.addEventListener('dragleave',()=>p.classList.remove('drop-target'));p.addEventListener('drop',e=>{if(!dragPanel||dragPanel===p.dataset.panel)return;e.preventDefault();const from=$('[data-panel="'+dragPanel+'"]'),r=p.getBoundingClientRect();board.insertBefore(from,e.clientY>r.top+r.height/2?p.nextSibling:p);ui.order=$$('[data-panel]',board).map(x=>x.dataset.panel);saveUI();p.classList.remove('drop-target')})});
function draw3d(){const c=$('#preview3d');if(!c)return;const x=c.getContext('2d'),w=c.width,h=c.height;x.clearRect(0,0,w,h);x.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--card');x.fillRect(0,0,w,h);const cat=$('#textureCategory').value,cx=w/2,cy=h/2,sz=Math.min(w,h)*.31,skew=Math.sin(rotation*Math.PI/180)*sz*.3;x.save();x.beginPath();x.moveTo(cx,cy-sz);x.lineTo(cx+sz+skew,cy-sz*.45);x.lineTo(cx,cy+sz*.1);x.lineTo(cx-sz-skew,cy-sz*.45);x.closePath();x.fillStyle='#9c9c9c';x.fill();x.strokeStyle='#fff9';x.stroke();x.beginPath();x.moveTo(cx-sz-skew,cy-sz*.45);x.lineTo(cx,cy+sz*.1);x.lineTo(cx,cy+sz*1.15);x.lineTo(cx-sz-skew,cy+sz*.62);x.closePath();x.fillStyle='#777';x.fill();x.stroke();x.beginPath();x.moveTo(cx+sz+skew,cy-sz*.45);x.lineTo(cx,cy+sz*.1);x.lineTo(cx,cy+sz*1.15);x.lineTo(cx+sz+skew,cy+sz*.62);x.closePath();x.fillStyle='#555';x.fill();x.stroke();x.fillStyle='#ddd';x.font='12px sans-serif';x.textAlign='center';x.fillText(cat==='UI'?'UIは2Dプレビュー':cat+'（簡易立体プレビュー）',cx,h-12);x.restore()}
$('#preview3d').addEventListener('pointermove',e=>{if(e.buttons){rotation+=e.movementX;draw3d()}});$('#preview3d').addEventListener('pointerdown',e=>{e.currentTarget.setPointerCapture(e.pointerId)});
function projectData(){return{format:'bedrock-texture-studio',version:2,name:$('#textureName').value,category:$('#textureCategory').value,path:$('#texturePath').value,size:canvas.width,layers:layers.map(l=>({name:l.name,visible:l.visible,opacity:l.opacity,png:l.canvas.toDataURL('image/png')})),ui:{json:$('#uiJsonEditor')?.value||'',jsonTarget:uiJsonTargetKey,targets:uiSelectedTargets(),target:uiActiveTarget(),namespace:$('#uiNamespace')?.value||'hud',path:$('#uiJsonPath')?.value||'ui/hud_screen.json',nodes:uiNodes,assets:uiAssets}}}
$('#saveProject').onclick=()=>downloadBlob(new Blob([JSON.stringify(projectData())],{type:'application/json'}),($('#textureName').value||'texture-project')+'.textureproject.json');
$('#loadProject').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const j=JSON.parse(await f.text());if(j.format!=='bedrock-texture-studio'||!Array.isArray(j.layers))throw Error('対応していないプロジェクトです');canvas.width=canvas.height=+j.size||32;$('#canvasSize').value=canvas.width;$('#textureName').value=j.name||'my_texture';$('#textureCategory').value=j.category||'ブロック';$('#texturePath').value=j.path||'textures/blocks/my_texture.png';layers=[];for(const a of j.layers){const l=makeLayer(a.name,canvas.width,canvas.height),im=new Image();await new Promise((ok,no)=>{im.onload=ok;im.onerror=no;im.src=a.png});l.canvas.getContext('2d').drawImage(im,0,0);l.visible=a.visible!==false;l.opacity=a.opacity??1;layers.push(l)}active=0;renderLayers();composite();if(j.ui){$('#uiJsonEditor').value=j.ui.json||'';uiSetTargetSelection(Array.isArray(j.ui.targets)?j.ui.targets:[j.ui.target||'hud']);uiJsonTargetKey=j.ui.jsonTarget||uiActiveTarget();$('#uiNamespace').value=j.ui.namespace||'hud';$('#uiJsonPath').value=j.ui.path||'ui/hud_screen.json';uiTargetChanged();uiNodes=Array.isArray(j.ui.nodes)?j.ui.nodes:[];uiAssets=Array.isArray(j.ui.assets)?j.ui.assets:[];uiSelected=uiNodes.length?0:-1;uiRender();uiFillProps();window.__resourceUiRenderAssets?.()}$('#editorStatus').textContent='プロジェクトを読み込みました'}catch(err){$('#editorStatus').textContent='読み込み失敗：'+err.message}};
const uiEditor=$('#uiJsonEditor'),uiStatus=$('#uiJsonStatus');
let uiNodes=[],uiSelected=-1,uiDrag=null,uiAssets=[];
let uiReferenceImage=null,uiReferenceOpacity=0.75;
const uiStage=$('#uiStage');
function uiDefaultNodes(){return[
 {name:'hud_panel',type:'panel',x:24,y:24,w:672,h:432,text:'',texture:''},
 {name:'title_label',type:'label',x:250,y:90,w:220,h:42,text:'カスタムUI',texture:''},
 {name:'action_button',type:'button',x:270,y:170,w:180,h:52,text:'ボタン',texture:''}
]}
function uiSelect(i){uiSelected=i;uiRender();uiFillProps()}
function uiReferenceMarkup(key){
 const slot=()=>'<i class="mock-slot"></i>';
 if(key==='hud')return '<div class="ui-reference mock-hud"><div class="mock-world-sun"></div><div class="mock-world-horizon"></div><div class="hud-top-left">座標表示例：120, 64, -35</div><div class="hud-status"><div class="hud-armor">◆ ◆ ◆ ◆ ◆ ◆ ◆ ◆ ◆ ◆</div><div class="mock-hearts">♥ ♥ ♥ ♥ ♥ ♥ ♥ ♥ ♥ ♥</div></div><div class="hud-food">● ● ● ● ● ● ● ● ● ●</div><div class="mock-cross">＋</div><div class="hud-xp">経験値レベル 12<i><b></b></i></div><div class="mock-hotbar">'+Array.from({length:9},(_,i)=>'<span class="hud-slot '+(i===4?'active':'')+'">'+(i===4?'▣':'')+'</span>').join('')+'</div><div class="hud-touch-left"><i>◉</i><i>▲</i><i>◉</i></div><div class="hud-touch-right"><i>↗</i><i>●</i><i>▣</i></div><div class="hud-item-name">ダイヤモンドの剣</div><div class="hud-chat">チャットを開く：T またはタップ</div><div class="hud-region-label label-status">体力・防具</div><div class="hud-region-label label-food">満腹度</div><div class="hud-region-label label-hotbar">ホットバー</div><div class="hud-region-label label-xp">経験値バー</div><div class="hud-region-label label-cross">照準</div><div class="hud-region-label label-touch">タッチ操作</div></div>';
 if(key==='inventory')return '<div class="ui-reference mock-inventory"><div class="mock-panel"><div class="mock-heading">インベントリ</div><div class="mock-avatar"></div><div class="mock-items mock-slots">'+Array.from({length:27},()=>slot()).join('')+'</div><div class="mock-bottom mock-slots">'+Array.from({length:9},()=>slot()).join('')+'</div></div></div>';
 if(key==='title')return '<div class="ui-reference mock-title"><div class="mock-logo">MINECRAFT</div><div class="mock-menu"><div class="mock-button">プレイ</div><div class="mock-button">設定</div><div class="mock-button">マーケットプレイス</div></div></div>';
 if(key==='pause')return '<div class="ui-reference mock-pause"><div class="mock-panel"><div class="mock-heading">ゲームメニュー</div><div class="mock-menu"><div class="mock-button">ゲームに戻る</div><div class="mock-button">設定</div><div class="mock-button">セーブして終了</div></div></div></div>';
 if(key==='settings')return '<div class="ui-reference mock-settings"><div class="mock-panel"><div class="mock-heading">設定</div><div class="mock-nav"><div class="mock-button">アクセシビリティ</div><div class="mock-button">ビデオ</div><div class="mock-button">オーディオ</div><div class="mock-button">操作</div></div><div class="mock-content"><div class="mock-setting">画面の明るさ　━━━━━━━━</div><div class="mock-setting">視野角　━━━━━━━━</div><div class="mock-setting">画面の揺れ　ON</div><div class="mock-setting">字幕　OFF</div></div></div></div>';
 if(key==='chat')return '<div class="ui-reference mock-chat"><div class="mock-chatbox"><div>プレイヤー：こんにちは</div><div>ワールドへようこそ</div><div>プレイヤー：準備OK</div><div class="mock-input">メッセージを入力...</div></div></div>';
 if(key==='crafting')return '<div class="ui-reference mock-crafting"><div class="mock-panel"><div class="mock-heading">作業台</div><div class="mock-craftgrid">'+Array.from({length:9},()=>slot()).join('')+'</div><div class="mock-result">➜　▣</div><div class="mock-slots" style="position:absolute;left:8%;bottom:8%;width:84%">'+Array.from({length:9},()=>slot()).join('')+'</div></div></div>';
 return '<div class="ui-reference mock-container"><div class="mock-panel"><div class="mock-heading">チェスト</div><div class="mock-chest">'+Array.from({length:27},()=>slot()).join('')+'</div><div class="mock-player">'+Array.from({length:27},()=>slot()).join('')+'</div></div></div>';
}
function uiRender(){
 if(!uiStage)return;const key=uiActiveTarget();uiStage.innerHTML=uiReferenceMarkup(key);uiStage.setAttribute('data-screen-label',UI_SCREEN_TARGETS[key]?.label+' 見本');
 if(uiReferenceImage){const img=document.createElement('img');img.className='ui-reference-image';img.src=uiReferenceImage;img.alt='読み込んだMinecraft画面の参照画像';img.style.opacity=String(uiReferenceOpacity);uiStage.append(img)}
 uiNodes.forEach((n,i)=>{const el=document.createElement('div');el.className='ui-node'+(i===uiSelected?' selected':'');el.dataset.index=String(i);el.dataset.type=n.type;el.style.left=(n.x/720*100)+'%';el.style.top=(n.y/480*100)+'%';el.style.width=(n.w/720*100)+'%';el.style.height=(n.h/480*100)+'%';if(n.type==='image'){const asset=uiAssets.find(a=>a.path.replace(/\.png$/i,'')===n.texture.replace(/\.png$/i,''));if(asset){el.style.backgroundImage='url("'+asset.dataUrl+'")';el.style.backgroundSize='100% 100%';el.textContent=''}else el.textContent=n.texture.split('/').pop()||'画像'}else el.textContent=n.type==='panel'?(n.text||'パネル'):n.text||n.name;const grip=document.createElement('i');grip.className='ui-resize-grip';el.append(grip);uiStage.append(el)});
}
function uiFillProps(){
 const n=uiNodes[uiSelected],ids=['uiNodeName','uiNodeType','uiNodeX','uiNodeY','uiNodeW','uiNodeH','uiNodeText','uiNodeTexture'];
 ids.forEach(id=>{const el=$('#'+id);if(el)el.disabled=!n});
 if(!n){$('#uiNodeStatus').textContent='まだパーツがありません。上の「＋テキスト」などから追加してください。';['uiNodeName','uiNodeText','uiNodeTexture','uiNodeExtra'].forEach(id=>$('#'+id).value='');return}
 $('#uiNodeName').value=n.name;$('#uiNodeType').value=n.type;$('#uiNodeX').value=n.x;$('#uiNodeY').value=n.y;$('#uiNodeW').value=n.w;$('#uiNodeH').value=n.h;$('#uiNodeText').value=n.text||'';$('#uiNodeTexture').value=n.texture||'';$('#uiNodeExtra').value=n.extra||'';
 $('#uiNodeStatus').textContent='選択中：'+n.name+'（'+n.type+'）';
}
function uiAdd(type){
 const n={name:type+'_'+(uiNodes.length+1),type,x:250+uiNodes.length*12,y:130+uiNodes.length*12,w:type==='panel'?240:160,h:type==='label'?36:52,text:type==='label'?'テキスト':type==='button'?'ボタン':'',texture:'',extra:''};
 uiNodes.push(n);uiSelect(uiNodes.length-1);
}
function uiClamp(n){n.x=Math.max(0,Math.min(720-n.w,Math.round(+n.x||0)));n.y=Math.max(0,Math.min(480-n.h,Math.round(+n.y||0)));n.w=Math.max(1,Math.min(720,Math.round(+n.w||1)));n.h=Math.max(1,Math.min(480,Math.round(+n.h||1)));n.x=Math.min(n.x,720-n.w);n.y=Math.min(n.y,480-n.h)}
const UI_SCREEN_TARGETS={hud:{path:'ui/hud_screen.json',namespace:'hud',insert:'root_panel',label:'HUD'},inventory:{path:'ui/inventory_screen.json',namespace:'crafting',insert:'recipe_inventory_screen_content',label:'インベントリ'},title:{path:'ui/start_screen.json',namespace:'start',insert:'start_screen_content',label:'タイトル・メニュー'},pause:{path:'ui/pause_screen.json',namespace:'pause',insert:'pause_screen_content',label:'ポーズ'},settings:{path:'ui/settings_screen.json',namespace:'settings',insert:'settings_screen_base@settings_common.screen_base',label:'設定'},chat:{path:'ui/chat_screen.json',namespace:'chat',insert:'chat_screen_content',label:'チャット'},crafting:{path:'ui/inventory_screen.json',namespace:'crafting',insert:['work_bench_panel_3x3','crafting_panel_2x2'],label:'作業台・クラフト'},container:{path:'ui/chest_screen.json',namespace:'chest',insert:['small_chest_panel','large_chest_panel','ender_chest_panel','shulker_box_panel','barrel_panel'],label:'チェスト・コンテナ'}};
function uiActiveTarget(){const el=$('#uiTarget');return el&&UI_SCREEN_TARGETS[el.value]?el.value:'hud'}
function uiSelectedTargets(){return $('#uiApplyAllScreens')?.checked?Object.keys(UI_SCREEN_TARGETS):[uiActiveTarget()]}
function uiSetTargetSelection(keys){const el=$('#uiTarget');if(!el)return;const list=Array.isArray(keys)?keys:[];$('#uiApplyAllScreens').checked=list.length>1;el.value=list[0]||'hud';uiTargetChanged()}
function uiTargetChanged(){const key=uiActiveTarget(),cfg=UI_SCREEN_TARGETS[key];$('#uiNamespace').value=cfg.namespace;$('#uiJsonPath').value=cfg.path;if(uiStage){uiStage.setAttribute('data-screen-label',cfg.label+' 見本');uiStage.dataset.screen=key;if(typeof uiNodes!=='undefined')uiRender()}}
let uiJsonTargetKey='hud';
function uiMakeJson(targetKey=uiActiveTarget()){
 const cfg=UI_SCREEN_TARGETS[targetKey]||UI_SCREEN_TARGETS.hud,ns=cfg.namespace,layoutName='resource_studio_'+targetKey+'_layout',prefix='rs_'+targetKey+'_';
 const definitions={},instances=[],used=new Set(['namespace',layoutName,cfg.insert]);
 uiNodes.forEach((n,i)=>{
  const base=prefix+((n.name||('element_'+i)).replace(/[^a-z0-9_]/gi,'_')||('element_'+i));let name=base,k=2;while(used.has(name))name=base+'_'+k++;used.add(name);
  const c={type:n.type,size:[n.w,n.h],offset:[n.x,n.y],anchor_from:'top_left',anchor_to:'top_left'};
  if(n.type==='label')c.text=n.text||'';
  if(n.type==='image'&&n.texture)c.texture=n.texture.replace(/\.png$/i,'');
  if(n.type==='button'){
   c.default_control=name+'_default';c.hover_control=name+'_hover';c.pressed_control=name+'_pressed';
   definitions[name+'_default']={type:'label',text:n.text||'ボタン',size:['100%','100%'],text_alignment:'center'};
   definitions[name+'_hover']={type:'label',text:n.text||'ボタン',size:['100%','100%'],text_alignment:'center'};
   definitions[name+'_pressed']={type:'label',text:n.text||'ボタン',size:['100%','100%'],text_alignment:'center'};
  }
  if(n.type==='toggle'){
   c.toggle_name=name;c.toggle_default_state=false;c.checked_control=name+'_checked';c.unchecked_control=name+'_unchecked';
   definitions[name+'_checked']={type:'label',text:n.text||'ON',size:['100%','100%'],text_alignment:'center'};
   definitions[name+'_unchecked']={type:'label',text:n.text||'OFF',size:['100%','100%'],text_alignment:'center'};
  }
  if(n.extra&&n.extra.trim()){const extra=JSON.parse(n.extra);if(!extra||typeof extra!=='object'||Array.isArray(extra))throw Error(name+' の追加プロパティはJSONオブジェクトにしてください');Object.assign(c,extra)}
  definitions[name]=c;instances.push({[name+'@'+ns+'.'+name]:{}});
 });
 definitions[layoutName]={type:'panel',size:['100%','100%'],controls:instances};
 const out={namespace:ns,...definitions};
 for(const insertKey of (Array.isArray(cfg.insert)?cfg.insert:[cfg.insert]))out[insertKey]={modifications:[{array_name:'controls',operation:'insert_front',value:[{[layoutName+'@'+ns+'.'+layoutName]:{}}]}]};
 return out;
}
function uiSyncJson(){try{const key=uiActiveTarget();uiTargetChanged();uiEditor.value=JSON.stringify(uiMakeJson(key),null,2);uiJsonTargetKey=key;uiStatus.textContent=UI_SCREEN_TARGETS[key].label+'用JSONを生成しました。'}catch(err){uiStatus.textContent='JSON生成エラー：'+err.message}}
function mergeUiObjects(base,add){for(const [key,value] of Object.entries(add)){if(key==='namespace'){if(base.namespace&&base.namespace!==value)throw Error('namespace mismatch');base.namespace=value;continue}if(base[key]?.modifications&&value?.modifications)base[key].modifications.push(...value.modifications);else if(base[key]&&value&&typeof base[key]==='object'&&typeof value==='object'&&!Array.isArray(base[key])&&!Array.isArray(value))Object.assign(base[key],value);else base[key]=value}return base}
function buildUiPackFiles(){const selected=uiSelectedTargets();if(!selected.length)throw Error('画面を1つ以上選択してください');const map=new Map(),manual=uiEditor.value.trim();selected.forEach((key,i)=>{const cfg=UI_SCREEN_TARGETS[key];let value=uiMakeJson(key);if(i===0&&manual&&uiJsonTargetKey===key)value=JSON.parse(manual);map.set(cfg.path,mergeUiObjects(map.get(cfg.path)||{},value))});return [...map].map(([path,value])=>({path,text:JSON.stringify(value,null,2)}))}
function uiParseVisual(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('JSONの最上位はオブジェクトにしてください');
 const ns=typeof value.namespace==='string'?value.namespace:'custom';$('#uiNamespace').value=ns;
 const detected=Object.keys(UI_SCREEN_TARGETS).find(k=>UI_SCREEN_TARGETS[k].path===$('#uiJsonPath').value)||Object.keys(UI_SCREEN_TARGETS).find(k=>value[UI_SCREEN_TARGETS[k].insert]?.modifications)||'hud';uiSetTargetSelection([detected]);uiTargetChanged();uiJsonTargetKey=detected;
 let root=null;
 for(const [key,val] of Object.entries(value)){if(key==='namespace'||!val||typeof val!=='object'||Array.isArray(val))continue;if(Array.isArray(val.controls)){root=val;break}}
 if(!root)throw Error('controls配列を持つUI定義が見つかりません。高度な定義はJSON欄で編集してください。');
 const list=[];
 for(const item of root.controls){if(!item||typeof item!=='object'||Array.isArray(item))continue;const entry=Object.entries(item)[0];if(!entry)continue;const [displayName,instance]=entry;if(!instance||typeof instance!=='object'||Array.isArray(instance))continue;
 const ref=displayName.includes('@')?displayName.split('@').pop().split('.').pop():null;
 const name=displayName.split('@')[0],raw=ref&&value[ref]&&typeof value[ref]==='object'?value[ref]:instance;
 const type=String(raw.type||'panel').split('@')[0];if(!['panel','label','image','button'].includes(type))continue;
 const off=Array.isArray(raw.offset)?raw.offset:[20,20],size=Array.isArray(raw.size)?raw.size:[140,44];
 const num=(v,d)=>typeof v==='number'&&Number.isFinite(v)?v:d;
 const defaultControl=typeof raw.default_control==='string'?value[raw.default_control]:null;
 const known=['type','size','offset','anchor_from','anchor_to','text','texture','default_control','hover_control','pressed_control'];const extra=Object.fromEntries(Object.entries(raw).filter(([k])=>!known.includes(k)));const n={name,type,x:num(off[0],20),y:num(off[1],20),w:num(size[0],140),h:num(size[1],44),text:typeof raw.text==='string'?raw.text:(typeof defaultControl?.text==='string'?defaultControl.text:''),texture:typeof raw.texture==='string'?raw.texture:'',extra:Object.keys(extra).length?JSON.stringify(extra,null,2):''};uiClamp(n);list.push(n);
 }
 if(!list.length)throw Error('ビジュアル編集に変換できる panel・label・image・button がありません。元のJSONはJSON欄に残ります。');
 uiNodes=list;uiSelected=0;uiRender();uiFillProps();uiStatus.textContent=list.length+'個の基本パーツを読み込みました。bindings・animations・Molangなどの高度な設定はJSON欄に残りますが、配置JSONを再生成すると省略されるため、元JSONを別途保存してください。';
}
function uiValidate(){
 try{
 const value=JSON.parse(uiEditor.value);if(!value||typeof value!=='object'||Array.isArray(value))throw Error('最上位はオブジェクトにしてください');
 const warnings=[];if(typeof value.namespace!=='string'||!value.namespace.trim())warnings.push('namespaceがありません');
 const types=['panel','stack_panel','collection_panel','grid','label','image','input_panel','button','toggle','dropdown','slider','slider_box','edit_box','scroll_view','scrollbar_track','scrollbar_box','factory','screen','custom','selection_wheel'];
 const anchors=['top_left','top_middle','top_right','left_middle','center','right_middle','bottom_left','bottom_middle','bottom_right'];
 let definitionCount=0,controlCount=0;
 for(const [key,val] of Object.entries(value)){
  if(key==='namespace')continue;definitionCount++;
  if(!val||typeof val!=='object'||Array.isArray(val)){warnings.push(key+' はオブジェクトではありません');continue}
  if(val.type!==undefined&&!types.includes(val.type))warnings.push(key+' のtype「'+val.type+'」は既知の型ではありません');
  for(const prop of ['size','offset'])if(val[prop]!==undefined&&(!Array.isArray(val[prop])||val[prop].length!==2))warnings.push(key+'.'+prop+' は2要素の配列にしてください');
  for(const prop of ['anchor_from','anchor_to'])if(val[prop]!==undefined&&!anchors.includes(val[prop]))warnings.push(key+'.'+prop+' の値が不正です');
  if(val.controls!==undefined){if(!Array.isArray(val.controls))warnings.push(key+'.controls は配列ではありません');else{controlCount+=val.controls.length;val.controls.forEach((item,i)=>{if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).length!==1)warnings.push(key+'.controls['+i+'] は1つの名前付きコントロールを持つオブジェクトにしてください')})}}
  if(val.type==='image'&&typeof val.texture!=='string'&&!val.bindings)warnings.push(key+'：imageにtextureまたはbindingsがありません');
  if(val.type==='image'&&typeof val.texture==='string'&&/\.png$/i.test(val.texture))warnings.push(key+'：textureの参照名は通常 .png 拡張子を付けません');
  if(val.modifications!==undefined){if(!Array.isArray(val.modifications))warnings.push(key+'.modifications は配列ではありません');else val.modifications.forEach((m,i)=>{if(!m||typeof m!=='object'){warnings.push(key+'.modifications['+i+'] が不正です');return}if(typeof m.array_name!=='string')warnings.push(key+'.modifications['+i+'] にarray_nameがありません');if(!['insert_front','insert_back','insert_after','insert_before','replace','remove','move_front','move_back','move_after','move_before','swap'].includes(m.operation))warnings.push(key+'.modifications['+i+'] のoperationが不明です');if(!['remove','move_front','move_back'].includes(m.operation)&&m.value===undefined&&!m.where)warnings.push(key+'.modifications['+i+'] にvalueまたはwhereがありません')})}
 }
 const p=$('#uiJsonPath').value.trim();if(!/^ui\/[a-z0-9_/-]+\.json$/i.test(p))warnings.push('保存先は ui/ 以下の .json パスにしてください');
 const assetNames=new Set(uiAssets.map(a=>a.path.replace(/\.png$/i,'')));
 for(const [key,val] of Object.entries(value)){if(val&&val.type==='image'&&typeof val.texture==='string'&&val.texture.startsWith('textures/ui/')&&!assetNames.has(val.texture)&&!val.texture.includes('$')){/* vanilla or externally supplied texture; no failure */}}
 uiStatus.textContent='JSON構文OK。定義 '+definitionCount+'件／controls '+controlCount+'件。'+(warnings.length?'確認事項：'+warnings.join(' / '):'基本構造チェックOK。')+' これは静的チェックで、ゲーム内互換性の保証ではありません。';
 return warnings.length===0;
 }catch(err){uiStatus.textContent='検証エラー：'+err.message;return false}
}
if(uiEditor){
 $('#uiAddPanel').onclick=()=>uiAdd('panel');$('#uiAddLabel').onclick=()=>uiAdd('label');$('#uiAddImage').onclick=()=>uiAdd('image');$('#uiAddButton').onclick=()=>uiAdd('button');
 $('#uiDeleteNode').onclick=()=>{if(uiSelected<0)return;uiNodes.splice(uiSelected,1);uiSelected=Math.min(uiSelected,uiNodes.length-1);uiRender();uiFillProps()};
 uiStage.addEventListener('pointerdown',e=>{const el=e.target.closest('.ui-node');if(!el){uiSelect(-1);return}const i=+el.dataset.index;uiSelect(i);const r=uiStage.getBoundingClientRect(),n=uiNodes[i];uiDrag={i,mode:e.target.closest('.ui-resize-grip')?'resize':'move',startX:e.clientX,startY:e.clientY,x:n.x,y:n.y,w:n.w,h:n.h,scaleX:720/r.width,scaleY:480/r.height};uiStage.setPointerCapture(e.pointerId);e.preventDefault()});
 uiStage.addEventListener('pointermove',e=>{if(!uiDrag)return;const n=uiNodes[uiDrag.i];if(uiDrag.mode==='resize'){n.w=uiDrag.w+(e.clientX-uiDrag.startX)*uiDrag.scaleX;n.h=uiDrag.h+(e.clientY-uiDrag.startY)*uiDrag.scaleY}else{n.x=uiDrag.x+(e.clientX-uiDrag.startX)*uiDrag.scaleX;n.y=uiDrag.y+(e.clientY-uiDrag.startY)*uiDrag.scaleY}uiClamp(n);uiRender();uiFillProps()});
 const endDrag=()=>{uiDrag=null};uiStage.addEventListener('pointerup',endDrag);uiStage.addEventListener('pointercancel',endDrag);
 const bindProp=(id,key,convert)=>$('#'+id).addEventListener('input',e=>{const n=uiNodes[uiSelected];if(!n)return;n[key]=convert?convert(e.target.value):e.target.value;if(['x','y','w','h'].includes(key))uiClamp(n);uiRender()});
 bindProp('uiNodeName','name');bindProp('uiNodeType','type');bindProp('uiNodeX','x',Number);bindProp('uiNodeY','y',Number);bindProp('uiNodeW','w',Number);bindProp('uiNodeH','h',Number);bindProp('uiNodeText','text');bindProp('uiNodeTexture','texture');bindProp('uiNodeExtra','extra');
 $('#uiTarget').onchange=()=>{uiTargetChanged();uiStatus.textContent=UI_SCREEN_TARGETS[uiActiveTarget()].label+'の見本に切り替えました。青い枠のパーツを追加してください。'};$('#uiApplyAllScreens').onchange=()=>{uiStatus.textContent=$('#uiApplyAllScreens').checked?'全8画面へ同じパーツを出力します。':'選択中の画面だけに出力します。'};
 $('#uiReferenceImageInput').onchange=async e=>{const f=e.target.files?.[0];if(!f)return;if(!/^image\/(png|jpeg|webp)$/.test(f.type)){uiStatus.textContent='PNG・JPEG・WebP画像を選んでください。';return}const reader=new FileReader();reader.onload=()=>{uiReferenceImage=String(reader.result);uiRender();uiStatus.textContent='スクリーンショットを背景に設定しました。青い追加パーツを本物の画面位置に合わせてください。'};reader.onerror=()=>{uiStatus.textContent='スクリーンショットを読み込めませんでした。'};reader.readAsDataURL(f);e.target.value=''};
 $('#uiReferenceOpacity').oninput=e=>{uiReferenceOpacity=Number(e.target.value)/100;$('#uiReferenceOpacityValue').textContent=e.target.value+'%';const img=uiStage.querySelector('.ui-reference-image');if(img)img.style.opacity=String(uiReferenceOpacity)};
 $('#uiClearReferenceImage').onclick=()=>{uiReferenceImage=null;uiRender();uiStatus.textContent='スクリーンショット背景を外しました。'};
 $('#uiGenerateJson').onclick=uiSyncJson;
 $('#uiLoadJsonVisual').onclick=()=>{try{uiParseVisual(JSON.parse(uiEditor.value))}catch(err){uiStatus.textContent='配置読み込み失敗：'+err.message}};
 $('#uiJsonFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{uiEditor.value=await f.text();$('#uiJsonPath').value='ui/'+f.name.replace(/[^a-z0-9_.-]/gi,'_');uiJsonTargetKey=uiActiveTarget();uiStatus.textContent='JSONを読み込みました。必要なら「JSONから配置を読み込む」を押してください。'}catch(err){uiStatus.textContent='読み込み失敗：'+err.message}};
 $('#validateUiJson').onclick=uiValidate;
 $('#downloadUiJson').onclick=()=>{if(!uiValidate())return;const p=$('#uiJsonPath').value.trim();downloadBlob(new Blob([uiEditor.value],{type:'application/json'}),p.split('/').pop())};
 $('#clearUiJson').onclick=()=>{uiEditor.value='';uiStatus.textContent='UI JSONをクリアしました。'};
 $('#uiAssetFiles').onchange=async e=>{for(const file of [...e.target.files]){if(file.type!=='image/png')continue;const dataUrl=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(file)});const safe=file.name.replace(/[^a-z0-9_.-]/gi,'_');uiAssets.push({name:safe,path:'textures/ui/'+safe,dataUrl});if(uiNodes[uiSelected]?.type==='image'&&!uiNodes[uiSelected].texture)uiNodes[uiSelected].texture='textures/ui/'+safe.replace(/\.png$/i,'')}uiRenderAssets();uiRender();uiFillProps();e.target.value=''};
 function uiRenderAssets(){const root=$('#uiAssetList');root.innerHTML='';uiAssets.forEach((a,i)=>{const row=document.createElement('div');row.className='ui-asset-row';const label=document.createElement('span');label.textContent=a.path;const del=document.createElement('button');del.className='secondary';del.textContent='削除';del.onclick=()=>{uiAssets.splice(i,1);uiRenderAssets()};row.append(label,del);root.append(row)})};window.__resourceUiRenderAssets=uiRenderAssets
 function uiAssetBytes(data){const raw=atob(data.split(',')[1]);const bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes}
 function appendUiAssets(files){const seen=new Set(files.map(f=>f.name));for(const a of uiAssets){if(!/^textures\/ui\/[a-z0-9_.-]+\.png$/i.test(a.path))throw Error('UI画像の保存先が不正です：'+a.path);if(seen.has(a.path))throw Error('同じ保存先のファイルが重複しています：'+a.path);seen.add(a.path);files.push({name:a.path,data:uiAssetBytes(a.dataUrl)})}}
 window.__resourceUiAppendAssets=appendUiAssets;
 uiNodes=[];uiSelected=-1;uiTargetChanged();uiRender();uiFillProps();uiRenderAssets();
}
function crc32(bytes){let c=~0;for(const b of bytes){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(~c)>>>0}
function zipStore(files){const enc=new TextEncoder(),locals=[],centrals=[];let offset=0;for(const f of files){const name=enc.encode(f.name),data=f.data instanceof Uint8Array?f.data:new Uint8Array(f.data),crc=crc32(data),h=new Uint8Array(30+name.length),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);h.set(name,30);locals.push(h,data);const ch=new Uint8Array(46+name.length),d=new DataView(ch.buffer);d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint32(16,crc,true);d.setUint32(20,data.length,true);d.setUint32(24,data.length,true);d.setUint16(28,name.length,true);d.setUint32(42,offset,true);ch.set(name,46);centrals.push(ch);offset+=h.length+data.length}const centralSize=centrals.reduce((n,a)=>n+a.length,0),end=new Uint8Array(22),dv=new DataView(end.buffer);dv.setUint32(0,0x06054b50,true);dv.setUint16(8,files.length,true);dv.setUint16(10,files.length,true);dv.setUint32(12,centralSize,true);dv.setUint32(16,offset,true);return new Blob([...locals,...centrals,end],{type:'application/zip'})}
function uuid(){return'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&3|8)).toString(16)})}

function buildResourcePackFiles(name,path,png){
 const manifest={format_version:2,header:{name,description:$('#packDescription').value||'Created with Resource Pack Studio',uuid:uuid(),version:[1,0,0],min_engine_version:[1,20,0]},modules:[{type:'resources',uuid:uuid(),version:[1,0,0]}]};
 const files=[{name:'manifest.json',data:new TextEncoder().encode(JSON.stringify(manifest,null,2))},{name:'pack_icon.png',data:png},{name:path,data:png}];
 for(const item of buildUiPackFiles()){if(!/^ui\/[a-z0-9_/-]+\.json$/i.test(item.path))throw Error('UI JSON path invalid: '+item.path);files.push({name:item.path,data:new TextEncoder().encode(item.text)})}
 window.__resourceUiAppendAssets?.(files);
 return files;
}
function buildChunkBorderBehaviorFiles(icon){
 const manifest={format_version:2,header:{name:'チャンク境界表示（Behavior Pack）',description:'Script APIでチャンク境界を表示・切替するビヘイビアーパック',uuid:uuid(),version:[1,0,0],min_engine_version:[1,21,60]},modules:[{type:'data',uuid:uuid(),version:[1,0,0]},{type:'script',language:'javascript',entry:'scripts/main.js',uuid:uuid(),version:[1,0,0]}],dependencies:[{module_name:'@minecraft/server',version:'1.17.0'}]};
 const script=`import { world, system, MolangVariableMap } from "@minecraft/server";

const enabledPlayers = new Set();
const EVENT_ID = "chunkborder:toggle";
const PARTICLE_ID = "minecraft:colored_flame_particle";

system.afterEvents.scriptEventReceive.subscribe((event) => {
  if (event.id !== EVENT_ID) return;
  const player = event.sourceEntity;
  if (!player || player.typeId !== "minecraft:player") {
    world.sendMessage("チャンク境界の切替はゲーム内のプレイヤーから実行してください。");
    return;
  }

  const command = (event.message || "toggle").trim().toLowerCase();
  if (command === "on") {
    enabledPlayers.add(player.id);
    player.sendMessage("§bチャンク境界表示：ON");
  } else if (command === "off") {
    enabledPlayers.delete(player.id);
    player.sendMessage("§7チャンク境界表示：OFF");
  } else if (command === "toggle" || command === "") {
    if (enabledPlayers.has(player.id)) {
      enabledPlayers.delete(player.id);
      player.sendMessage("§7チャンク境界表示：OFF");
    } else {
      enabledPlayers.add(player.id);
      player.sendMessage("§bチャンク境界表示：ON");
    }
  } else {
    player.sendMessage("§e使い方：/scriptevent chunkborder:toggle toggle|on|off");
  }
});

world.afterEvents.playerLeave.subscribe((event) => {
  enabledPlayers.delete(event.playerId);
});

system.runInterval(() => {
  for (const player of world.getAllPlayers()) {
    if (!enabledPlayers.has(player.id)) continue;
    try {
      const location = player.location;
      const minX = Math.floor(location.x / 16) * 16;
      const minZ = Math.floor(location.z / 16) * 16;
      const maxX = minX + 16;
      const maxZ = minZ + 16;
      const y = Math.floor(location.y) + 0.08;
      const color = new MolangVariableMap();
      color.setColorRGB("variable.color", { red: 0.12, green: 0.82, blue: 1.0 });
      const spawn = (x, z) => {
        try {
          player.dimension.spawnParticle(PARTICLE_ID, { x, y, z }, color);
        } catch (_) {
          // Ignore particles in unloaded or out-of-world locations.
        }
      };

      // Four edges of the player's current 16x16 chunk, at foot level.
      for (let i = 0; i < 16; i++) {
        const offset = i + 0.5;
        spawn(minX + offset, minZ + 0.04);
        spawn(minX + offset, maxZ - 0.04);
        spawn(minX + 0.04, minZ + offset);
        spawn(maxX - 0.04, minZ + offset);
      }
    } catch (_) {
      // A player may change dimension or become unavailable during this tick.
    }
  }
}, 10);
`;
 return [{name:'manifest.json',data:new TextEncoder().encode(JSON.stringify(manifest,null,2))},{name:'pack_icon.png',data:icon},{name:'scripts/main.js',data:new TextEncoder().encode(script)}];
}
function exportStudioPack(preferredExtension){
 try{
  const name=$('#packName').value.trim()||'My Texture Pack';
  const path=$('#texturePath').value.trim()||'textures/blocks/my_texture.png';
  if(!/^textures\/[a-z0-9_/-]+\.png$/i.test(path))throw Error('保存先は textures/ 以下のPNGパスにしてください');
  const includeChunkBorder=$('#includeChunkBorder')?.checked===true;
  pngBlob().then(async blob=>{
   try{
    const png=new Uint8Array(await blob.arrayBuffer());
    const resourceFiles=buildResourcePackFiles(name,path,png);
    let files=resourceFiles;
    let extension=preferredExtension;
    if(includeChunkBorder){
     const behaviorFiles=buildChunkBorderBehaviorFiles(png);
     files=[
      ...resourceFiles.map(file=>({name:'ChunkBorder_Resource_Pack/'+file.name,data:file.data})),
      ...behaviorFiles.map(file=>({name:'ChunkBorder_Behavior_Pack/'+file.name,data:file.data}))
     ];
     extension='.mcaddon';
    }
    downloadBlob(zipStore(files),name.replace(/[\\/:*?"<>|]/g,'_')+extension);
    $('#exportStatus').textContent=includeChunkBorder
     ?'チャンク境界表示入り .mcaddon を作成しました。ワールドでビヘイビアーパックとリソースパックを有効にし、スクリプト機能を使ってください。'
     :(extension==='.mcpack'?'.mcpackを作成しました。Bedrockで開いてインポートしてください。':'.zipを作成しました。');
   }catch(error){$('#exportStatus').textContent='書き出し失敗：'+error.message}
  });
 }catch(error){$('#exportStatus').textContent='書き出し失敗：'+error.message}
}
$('#exportPack').onclick=()=>exportStudioPack('.mcpack');
$('#exportZip').onclick=()=>exportStudioPack('.zip');
$('#textureCategory').onchange=()=>{const p={ブロック:'textures/blocks/',アイテム:'textures/items/',モブ:'textures/entity/',UI:'textures/ui/'}[$('#textureCategory').value];$('#texturePath').value=p+($('#textureName').value||'my_texture')+'.png';draw3d()};
$('#textureName').oninput=()=>{const p={ブロック:'textures/blocks/',アイテム:'textures/items/',モブ:'textures/entity/',UI:'textures/ui/'}[$('#textureCategory').value];$('#texturePath').value=p+($('#textureName').value||'my_texture')+'.png'};
try{Object.assign(ui,JSON.parse(localStorage.getItem('textureEditorUiV2')||'{}'))}catch{}applyUI();renderLayers();composite();historyButtons();
})();