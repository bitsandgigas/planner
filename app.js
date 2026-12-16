const CLIENT='401235071483-0mkfvbr0qneqheehb6lj1pfd38om9jol.apps.googleusercontent.com';
const SCOPE='https://www.googleapis.com/auth/spreadsheets';
let token='', client, snapshot=null, busy=false, refreshing=false, authPending=false;
let session=0, expiresAt=0, expiryTimer;
const hasSession=()=>Boolean(token && Date.now()<expiresAt);
const $=id=>document.getElementById(id), status=s=>$('status').textContent=s;
function controls(){
  $('signin').disabled=authPending||busy;
  $('refresh').disabled=!hasSession()||busy||refreshing;
  $('signout').disabled=busy||!hasSession()&&!authPending;
  if($('change-sheet')) $('change-sheet').disabled=busy||authPending||refreshing;
  $('add').disabled=!snapshot||!hasSession()||busy||refreshing;
}
function clearSession(message){
  session++; clearTimeout(expiryTimer); token=''; expiresAt=0; snapshot=null;
  authPending=false; refreshing=false;
  if($('editor').open) $('editor').close();
  render(); controls(); if(message)status(message);
}
function apiError(code,body){
  const err=body?.error||{};
  const reasons=[...(err.details||[]),...(err.errors||[])].map(x=>x.reason);
  if(code===401)return 'Google session expired. Sign in again.';
  if(code===403){
    if(reasons.some(x=>['SERVICE_DISABLED','accessNotConfigured','serviceDisabled'].includes(x)))
      return 'Google Sheets API is disabled for your OAuth project. Enable it in Google Cloud, then try again.';
    if(reasons.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT')||reasons.includes('insufficientPermissions'))
      return 'Google did not grant Sheets editing access. Sign in again and allow Google Sheets access.';
    if(reasons.some(x=>['rateLimitExceeded','userRateLimitExceeded','quotaExceeded','RATE_LIMIT_EXCEEDED'].includes(x)))
      return 'Google Sheets quota exceeded. Wait and refresh.';
    return 'Google Sheets access denied (403). Choose the Google account with Editor access to this private sheet; also confirm the Sheets API is enabled.';
  }
  if(code===404)return 'Google cannot find this sheet (404). Check the sheet link and the signed-in account.';
  if(code===429)return 'Google Sheets rate limit reached. Wait and refresh.';
  if(code===400)return 'Google rejected the request (400). Check that the Open Tasks and Completed History tabs exist.';
  return 'Google Sheets request failed ('+code+'). Try refreshing.';
}
function oauthError(code){
  if(code==='access_denied')return 'Google access was declined. Sign in with the authorized account and grant Sheets access.';
  if(code==='popup_closed')return 'Sign-in window closed. Tap Sign in with Google to try again.';
  if(code==='popup_failed_to_open')return 'Google sign-in popup was blocked. Open Planner in Chrome and allow popups, then retry.';
  if(code==='origin_mismatch'||code==='invalid_client')return 'Google OAuth configuration error. Verify the Web client ID and authorized JavaScript origin.';
  return 'Google sign-in did not finish. Open Planner directly in Chrome and try again.';
}
const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const iso=v=>typeof v==='number'?new Date(Date.UTC(1899,11,30)+v*86400000).toISOString().slice(0,10):String(v||'');
const serial=v=>v?Math.round((Date.parse(v+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000):'';
const next=v=>iso(serial(v||day())+7);
let sheet=localStorage.getItem('planner-sheet-id')||'';
async function api(path,body){
  if(!hasSession())throw Error('Sign in with Google first.');
  const current=session;
  let r;
  try{
    r=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(sheet)+path,{
      method:body?'POST':'GET',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      cache:'no-store',...(body?{body:JSON.stringify(body)}:{})
    });
  }catch(e){throw Error('Could not reach Google Sheets. Check your connection and refresh.');}
  if(current!==session)throw Error('Google session changed. Refresh before retrying.');
  if(!r.ok){
    let details={};try{details=await r.json()}catch{}
    if(current!==session)throw Error('Google session changed. Refresh before retrying.');
    const message=apiError(r.status,details);
    if(r.status===401)clearSession(message);
    throw Error(message);
  }
  return r.json();
}
async function load(){const ranges=["'Open Tasks'!A:J","'Completed History'!A:J"];const v=await api('/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&'+ranges.map(r=>'ranges='+encodeURIComponent(r)).join('&'));const [o,h]=v.valueRanges.map(x=>x.values||[]);if(o[0]?.[6]!=='Task ID'||h[0]?.[0]!=='Task ID'||o[0]?.[9]!=='Recurrence')throw Error('Unexpected register schema');const m=await api('?fields=sheets(properties(sheetId,title) )'.replaceAll(' ',''));return {o,h,ids:Object.fromEntries(m.sheets.map(s=>[s.properties.title,s.properties.sheetId]))}}
let view='master', editing=null;
function render(){const list=$('list');list.replaceChildren();if(!snapshot)return;const rows=(view==='completed'?snapshot.h:snapshot.o).slice(1).map((r,i)=>({r,i:i+1})).filter(({r})=>r[view==='completed'?0:6]);const q=$('search').value.toLowerCase(),f=$('filter').value;for(const {r,i} of rows.filter(({r})=>(view!=='today'||iso(r[7])===day())&&(f==='All'||String(r[view==='completed'?1:0]).startsWith(f))&&r.join(' ').toLowerCase().includes(q)).sort((a,b)=>view==='today'?(a.r[8]||0)-(b.r[8]||0):view==='master'?(Number(String(b.r[1]).slice(1))||0)-(Number(String(a.r[1]).slice(1))||0):0)){const a=document.createElement('article'),h=document.createElement('strong'),p=document.createElement('p');h.textContent=r[2];p.textContent=r.filter(x=>x!==null&&x!=='').map((x,j)=>String(x)).join(' · ');a.append(h,p);if(view!=='completed'&&hasSession()){for(const [label,fn] of [['Complete',()=>mutate(i,r,null,true)],['Edit / move',()=>edit(i,r)]]){const b=document.createElement('button');b.textContent=label;b.onclick=fn;a.append(b)}}list.append(a)}}
async function refresh(fromMutation=false){
  if(refreshing||(busy&&!fromMutation))return;
  if(!hasSession()){clearSession('Sign in with Google to connect to your private register.');return;}
  const current=session; refreshing=true; snapshot=null; render(); controls();
  status('Connecting to Google Sheets…');
  try{
    const fresh=await load();
    if(current!==session)return;
    snapshot=fresh;render();status('Connected • '+(snapshot.o.length-1)+' register rows');
  }catch(e){if(current===session){snapshot=null;render();status(e.message)}}
  finally{if(current===session){refreshing=false;controls()}}
}
function edit(i,r){if(busy||refreshing||!snapshot||!hasSession())return;editing={i,r};const f=$('form');f.reset();const vals={title:r?.[2],category:r?.[0],priority:String(r?.[1]||'').replace(/^P/,'').replace('Unassigned',''),due:iso(r?.[5]),planned:iso(r?.[7]),order:r?.[8],notes:r?.[4]};for(const n in vals)f.elements[n].value=vals[n]??'';$('editor').showModal()}
const cell=v=>({userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:String(v??'')}});
const write=(id,i,r)=>({updateCells:{start:{sheetId:id,rowIndex:i,columnIndex:0},rows:[{values:r.map(cell)}],fields:'userEnteredValue'}});
async function mutate(i,old,patch,complete=false){if(busy||refreshing||!snapshot||!hasSession())return;busy=true;controls();const current=session;try{const fresh=await load();if(current!==session||!hasSession())throw Error('Google session expired. Sign in again.');const o=fresh.ids['Open Tasks'],h=fresh.ids['Completed History'];if(old&&JSON.stringify(fresh.o[i])!==JSON.stringify(old))throw Error('Conflict: task changed; refresh and retry');let req=[];if(complete){const event=crypto.randomUUID();req.push(write(h,fresh.h.length,[old[6],old[0],old[2],'Complete','Completed in Planner',old[1],old[4]||'',old[5]||'',serial(day()),event]));if(old[9]==='Weekly'){const r=Array.from({length:10},(_,j)=>old[j]??'');r[5]=serial(next(iso(old[5])));r[7]='';r[8]='';r[3]='Open';req.push(write(o,i,r))}else req.push({deleteDimension:{range:{sheetId:o,dimension:'ROWS',startIndex:i,endIndex:i+1}}})}else{const id=old?.[6]||'PL-'+crypto.randomUUID();req.push(write(o,old?i:fresh.o.length,[patch.category,patch.priority?'P'+patch.priority:'Unassigned',patch.title,old?.[3]||'Open',patch.notes,serial(patch.due),id,serial(patch.planned),Number(patch.order)||0,old?.[9]||'']))}await api(':batchUpdate',{requests:req});$('editor').close();await refresh(true)}catch(e){if(current===session){snapshot=null;render();status(e.message+' — refresh before retrying')}}finally{busy=false;controls()}}
$('form').onsubmit=e=>{e.preventDefault();mutate(editing.i,editing.r,Object.fromEntries(new FormData(e.target)))};$('cancel').onclick=()=>$('editor').close();$('add').onclick=()=>{if(snapshot&&hasSession()&&!busy&&!refreshing)edit(null,null);else status('Connect to Google Sheets first.')};$('search').oninput=render;$('filter').onchange=render;document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;render()});
const parseSheet=input=>{
  const value=input.trim();
  if(/^[\w-]+$/.test(value))return value;
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&url.hostname==='docs.google.com'
      ?url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)(?:\/|$)/)?.[1]||'':'';
  }catch{return ''}
};
function chooseSheet(){
  const input=prompt('Paste your private Google Sheet URL or ID',sheet);
  if(input===null)return false;
  const id=parseSheet(input);
  if(!id){status('Invalid Google Sheet link. Use a docs.google.com/spreadsheets URL or sheet ID.');return false;}
  sheet=id;localStorage.setItem('planner-sheet-id',sheet);return true;
}
$('signin').onclick=()=>{
  if(authPending||busy)return;
  if(!sheet&&!chooseSheet())return;
  if(!window.google?.accounts?.oauth2){status('Google sign-in is not ready. Check your connection and try again in Chrome.');return;}
  clearSession();const current=session;authPending=true;controls();
  status('Waiting for Google sign-in…');
  function fail(code){if(current===session){clearSession(oauthError(code));}}
  try{
    client=google.accounts.oauth2.initTokenClient({
      client_id:CLIENT,scope:SCOPE,include_granted_scopes:false,
      callback:r=>{
        if(current!==session)return;
        if(r.error){fail(r.error);return;}
        if(!r.access_token||!String(r.scope||'').split(/\s+/).includes(SCOPE)){
          clearSession('Google did not grant Sheets access. Sign in again and grant Google Sheets access.');return;
        }
        const lifetime=Number(r.expires_in);
        if(!Number.isFinite(lifetime)||lifetime<=0){clearSession('Google returned an invalid session. Sign in again.');return;}
        token=r.access_token;expiresAt=Date.now()+lifetime*1000;authPending=false;
        expiryTimer=setTimeout(()=>{if(current===session)clearSession('Google session expired. Sign in again.');},lifetime*1000);
        controls();refresh();
      },
      error_callback:e=>fail(e.type)
    });
    client.requestAccessToken({prompt:'select_account consent'});
  }catch{fail('unknown')}
};
$('refresh').onclick=()=>refresh();
$('signout').onclick=()=>{
  if(busy)return;
  const previous=token;clearSession('Signed out. Your sheet link is retained on this device.');
  if(previous){try{window.google?.accounts?.oauth2?.revoke(previous,()=>{});}catch{}}
};
if($('change-sheet'))$('change-sheet').onclick=()=>{
  if(busy||authPending||refreshing)return;
  const previous=sheet;
  if(chooseSheet()&&sheet!==previous){
    snapshot=null;render();controls();
    if(hasSession())refresh();else status('Sheet saved. Sign in with the Google account that owns it.');
  }
};
window.addEventListener('focus',()=>{if(hasSession()&&!busy&&!refreshing&&!$('editor').open)refresh();else if(token&&!hasSession())clearSession('Google session expired. Sign in again.')});
controls();
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});