(()=>{"use strict";
const API=document.querySelector('meta[name="resource-packs-api"]')?.content;if(!API)throw new Error("API endpoint is not configured");
const form=document.getElementById("homeAdminLogin"),status=document.getElementById("homeAdminStatus"),button=document.getElementById("homeAdminLoginBtn");
if(!form)return;
form.addEventListener("submit",async event=>{
 event.preventDefault();button.disabled=true;status.className="login-status";status.textContent="認証中…";
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  const response=await fetch(API+"/api/admin/login",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({password:document.getElementById("homeAdminPassword").value}),signal:controller.signal,cache:"no-store",credentials:"include"});
  let data;try{data=await response.json();}catch{throw new Error("サーバーから正しい応答がありません。");}
  if(!response.ok)throw new Error(data.error||"ログインできませんでした。");
  if(data.ok!==true)throw new Error("認証応答が不正です。");
  const session=await fetch(API+"/api/admin/session",{headers:{Accept:"application/json"},cache:"no-store",credentials:"include"});
  if(!session.ok){
   if(typeof data.token!=="string"||!/^[A-Za-z0-9_.-]{20,2048}$/.test(data.token))throw new Error("セッションCookieを利用できず、互換認証も受け取れませんでした。");
   try{sessionStorage.setItem("resourcePackAdminToken",data.token);sessionStorage.setItem("resourcePackAdminTokenExpiresAt",String(Date.now()+Math.max(60000,Number(data.expiresIn)||30*24*60*60*1000)));}
   catch{throw new Error("このブラウザでは管理者セッションを保存できません。");}
  }else{
   sessionStorage.removeItem("resourcePackAdminToken");sessionStorage.removeItem("resourcePackAdminTokenExpiresAt");
   localStorage.removeItem("resourcePackAdminToken");localStorage.removeItem("resourcePackAdminTokenExpiresAt");
  }
  location.href="admin.html";
 }catch(error){status.className="login-status error";status.textContent=error.name==="AbortError"?"通信がタイムアウトしました。":"ログインできませんでした："+error.message;const hint=document.getElementById("homeAdminSetupHint");if(hint&&/設定されていません|シークレット/.test(error.message))hint.hidden=false;}
 finally{clearTimeout(timer);button.disabled=false;}
});
})();