import {ReservationStore} from './reservations.js';
const API_VERSION='2026-03-10';
const SETTINGS='site/data/settings.json',PRESETS='site/data/presets.json',INDEX='portfolio/index.json';
const enc=new TextEncoder(),dec=new TextDecoder();
export default {async fetch(req,env,ctx){try{if(req.method==='OPTIONS')return cors(new Response(null,{status:204}),req,env);const u=new URL(req.url),p=u.pathname;
if(p==='/health'&&u.searchParams.get('check')==='github')return cors(await githubReadHealth(env),req,env);
if(p==='/health')return cors(json({ok:true,version:'1.1.1',vars:{owner:!!env.GITHUB_OWNER,repo:!!env.GITHUB_REPO,branch:!!env.GITHUB_BRANCH,password:!!env.ADMIN_PASSWORD,session:!!env.SESSION_SECRET,token:!!env.GITHUB_TOKEN}}),req,env);
if(p==='/auth/login'&&req.method==='POST')return passwordLogin(req,env);if(p==='/auth/logout'&&req.method==='POST')return logout(req,env);
if(p==='/api/public/availability'&&req.method==='GET')return cors(await bookingCall(env,'/availability'),req,env);
if(p==='/api/public/inquiries'&&req.method==='POST'){
  const origin=req.headers.get('Origin')||'';
  if(!origins(env).includes(origin)&&!/^https:\/\/[a-z0-9-]+\.artmug-portfolio\.pages\.dev$/i.test(origin))return cors(json({error:'허용되지 않은 요청입니다.'},403),req,env);
  if(!req.headers.get('Content-Type')?.includes('application/json')||+req.headers.get('Content-Length')>65536)return cors(json({error:'문의 내용이 너무 깁니다.'},413),req,env);
  const body=await req.text();if(body.length>65536)return cors(json({error:'문의 내용이 너무 깁니다.'},413),req,env);
  return cors(await bookingCall(env,'/submit',{method:'POST',body,headers:{'X-Reservation-IP':req.headers.get('CF-Connecting-IP')||'unknown'}}),req,env)
}
if(p==='/api/public/settings'){const settings=env.GITHUB_TOKEN?await ghJson(env,env.GITHUB_TOKEN,SETTINGS).catch(()=>publicJson(env,SETTINGS)):await publicJson(env,SETTINGS);return cors(json({settings:sanitizePublicSettings(settings)},200,{'Cache-Control':'no-store'}),req,env);}
if(p==='/api/public/catalog')return cors(await publicCatalog(env),req,env);
if(p==='/api/public/portfolio-index')return cors(await publicPortfolioIndex(env,u),req,env);
if(p==='/api/public/portfolio')return cors(await publicPortfolio(u,env),req,env);
if(p==='/api/public/presets')return cors(await publicPresets(u,env),req,env);
if(p==='/api/public/nav-summary')return cors(await publicNavSummary(env),req,env);
if(p.startsWith('/media/'))return cors(await media(p.slice(7),env,req,ctx),req,env);
if(p.startsWith('/api/admin/')){const s=await session(req,env);if(!s)return cors(json({error:'로그인이 필요합니다.'},401),req,env);
if(p.startsWith('/api/admin/inquiries')){
 if(req.method==='POST'&&!req.headers.get('Content-Type')?.includes('application/json'))return cors(json({error:'잘못된 요청 형식입니다.'},415),req,env);
 const origin=req.headers.get('Origin');if(origin&&!origins(env).includes(origin)&&!/^https:\/\/[a-z0-9-]+\.artmug-portfolio\.pages\.dev$/i.test(origin))return cors(json({error:'허용되지 않은 요청입니다.'},403),req,env);
 const suffix=p.slice('/api/admin/inquiries'.length);
 const route=(!suffix&&req.method==='GET')?'/admin/list':(suffix==='/action'&&req.method==='POST')?'/admin/action':(suffix==='/config'&&req.method==='POST')?'/admin/config':null;
 if(!route)return cors(json({error:'Not found'},404),req,env);
 return cors(await bookingCall(env,route,{method:req.method,...(req.method==='POST'?{body:await req.text()}: {})}),req,env)
}
if(p==='/api/admin/session')return cors(json({user:{login:s.login,avatar:s.avatar||''}}),req,env);
if(p==='/api/admin/settings'&&req.method==='GET'){const token=env.GITHUB_TOKEN||s.token;if(!token)return cors(json({error:'GitHub 저장 토큰이 없습니다.'},503),req,env);const file=await ghGet(env,token,SETTINGS);const settings=JSON.parse(dec.decode(Uint8Array.from(atob(file.content.replace(/\n/g,'')),c=>c.charCodeAt(0))));return cors(json({settings,revision:file.sha},200,{'Cache-Control':'no-store'}),req,env);}
if(p==='/api/admin/settings'&&req.method==='PUT'){try{return cors(env.RESERVATIONS?await bookingCall(env,'/admin/settings',{method:'PUT',body:await req.text()}):await saveSettings(req,env,s),req,env)}catch(e){console.error(e);return cors(json({error:`설정 저장 실패: ${String(e.message||e)}`},500),req,env)}}
if(p==='/api/admin/portfolio'&&req.method==='GET'){const token=env.GITHUB_TOKEN||s.token;const st=await ghJson(env,token,SETTINGS).catch(()=>publicJson(env,SETTINGS));const cats=Array.isArray(st.portfolioCategories)?st.portfolioCategories:[],catMap=new Map(cats.map(c=>[String(c.id||''),c]));const idx=await livePublicRepoJson(env,INDEX);const all=(Array.isArray(idx)?idx:[]).filter(x=>x&&x.file&&x.category&&['gif','png','jpg','jpeg','webp'].includes(ext(x.file))).map(x=>{const c=catMap.get(String(x.category||''))||{};return {...x,width:Number(x.width||c.displayWidth||0),height:Number(x.height||c.displayHeight||0)}});return cors(json({items:sortPortfolioBySavedOrder(all,st.portfolioOrder,idx)},200,{'Cache-Control':'no-store'}),req,env)}
if(p==='/api/admin/presets'&&req.method==='GET')return cors(json({items:await ghJson(env,env.GITHUB_TOKEN||s.token,PRESETS).catch(()=>[])},200,{'Cache-Control':'no-store'}),req,env);
if(p==='/api/admin/presets'&&req.method==='PUT')return cors(await savePresetsMetadata(req,env,s),req,env);
if(p==='/api/admin/upload'&&req.method==='POST')return cors(await upload(req,env,s,false),req,env);
if(p==='/api/admin/preset-upload'&&req.method==='POST')return cors(await upload(req,env,s,true),req,env);
if(p==='/api/admin/delete'&&req.method==='POST')return cors(await del(req,env,s,false),req,env);
if(p==='/api/admin/site-image'&&req.method==='POST')return cors(await siteImage(req,env,s),req,env);
if(p==='/api/admin/site-image/delete'&&req.method==='POST')return cors(await siteImageDelete(req,env,s),req,env);
if(p==='/api/admin/preset-delete'&&req.method==='POST')return cors(await del(req,env,s,true),req,env);
}
return cors(json({error:'Not found'},404),req,env)}catch(e){console.error(e);return cors(json({error:e.uploadStatus||env.DEBUG==='true'?String(e.message||e):'서버 처리 중 오류가 발생했습니다.'},e.uploadStatus||500),req,env)}}};
function json(x,status=200,extra={}){return new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json; charset=utf-8',...extra}})}
function origins(env){return String(env.ALLOWED_ORIGINS||'').split(',').map(x=>x.trim().replace(/\/$/,'')).filter(Boolean)}
function cors(r, req, env) {
  const h = new Headers(r.headers);
  const origin = req.headers.get("Origin") || "";

  const configured = origins(env);
  const allowed =
    configured.includes(origin) ||
    /^https:\/\/[a-z0-9-]+\.artmug-portfolio\.pages\.dev$/i.test(origin);

  if (allowed) {
    h.set("Access-Control-Allow-Origin", origin);
    h.set("Access-Control-Allow-Credentials", "true");
  }

  h.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  h.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  h.set("Vary", "Origin");

  return new Response(r.body, {
    status: r.status,
    statusText: r.statusText,
    headers: h
  });
}
function b64u(bytes){let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function unb64u(s){s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';const bin=atob(s);return Uint8Array.from(bin,c=>c.charCodeAt(0))}
function random(n=32){const a=new Uint8Array(n);crypto.getRandomValues(a);return b64u(a)}
async function key(secret){const hash=await crypto.subtle.digest('SHA-256',enc.encode(secret));return crypto.subtle.importKey('raw',hash,{name:'AES-GCM'},false,['encrypt','decrypt'])}
async function seal(obj,secret){const iv=new Uint8Array(12);crypto.getRandomValues(iv);const k=await key(secret),data=enc.encode(JSON.stringify(obj));const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,data));const out=new Uint8Array(iv.length+ct.length);out.set(iv);out.set(ct,iv.length);return b64u(out)}
async function openSeal(v,secret){const b=unb64u(v),iv=b.slice(0,12),ct=b.slice(12),k=await key(secret);return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},k,ct)))}
function cookie(name,value,opts=''){return `${name}=${value}; Path=/; Secure; ${opts}`}
async function passwordLogin(req,env){const body=await req.json().catch(()=>({}));const password=String(body.password||'');if(!env.ADMIN_PASSWORD||!password||password!==env.ADMIN_PASSWORD)return cors(json({error:'비밀번호가 올바르지 않습니다.'},401),req,env);const session=await seal({login:env.ADMIN_GITHUB_LOGINS||'admin',avatar:'',token:env.GITHUB_TOKEN,iat:Date.now()},env.SESSION_SECRET);return cors(new Response(JSON.stringify({ok:true}),{status:200,headers:{'Content-Type':'application/json','Set-Cookie':cookie('artmug_session',session,'HttpOnly; SameSite=None; Max-Age=604800')}}),req,env)}
async function callback(req,env){const u=new URL(req.url),state=u.searchParams.get('state'),code=u.searchParams.get('code'),got=(req.headers.get('Cookie')||'').match(/(?:^|; )oauth_state=([^;]+)/)?.[1];if(!state||!code||state!==got) return new Response('OAuth state error',{status:400});const tr=await fetch('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({client_id:env.OAUTH_CLIENT_ID,client_secret:env.OAUTH_CLIENT_SECRET,code,redirect_uri:`${u.origin}/auth/callback`})});const td=await tr.json();if(!td.access_token)throw new Error(td.error_description||'GitHub token exchange failed');const ur=await fetch('https://api.github.com/user',{headers:{Authorization:`Bearer ${td.access_token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':API_VERSION,'User-Agent':'artmug-portfolio'}});const user=await ur.json();if(!ur.ok)throw new Error(user.message||'GitHub user lookup failed');const allowed=String(env.ADMIN_GITHUB_LOGINS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);if(!allowed.includes(String(user.login).toLowerCase()))return new Response('관리자 권한이 없는 GitHub 계정입니다.',{status:403});const session=await seal({login:user.login,avatar:user.avatar_url||'',token:td.access_token,iat:Date.now()},env.SESSION_SECRET);return new Response(null,{status:302,headers:{Location:`${env.ALLOWED_ORIGINS.split(',')[0]}/admin.html`, 'Set-Cookie':cookie('artmug_session',session,'HttpOnly; SameSite=None; Max-Age=604800')}})}
function logout(req,env){return cors(new Response(JSON.stringify({ok:true}),{status:200,headers:{'Content-Type':'application/json','Set-Cookie':cookie('artmug_session','','HttpOnly; SameSite=None; Max-Age=0')}}),req,env)}
async function session(req,env){const v=(req.headers.get('Cookie')||'').match(/(?:^|; )artmug_session=([^;]+)/)?.[1];if(!v)return null;try{const s=await openSeal(v,env.SESSION_SECRET);if(Date.now()-s.iat>604800000)return null;return s}catch{return null}}
function ghHeaders(token){return {'Accept':'application/vnd.github+json','Authorization':`Bearer ${token}`,'X-GitHub-Api-Version':API_VERSION,'User-Agent':'artmug-portfolio'}}
function ghUrl(env,path){return `https://api.github.com/repos/${encodeURIComponent(env.GITHUB_OWNER)}/${encodeURIComponent(env.GITHUB_REPO)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`}
function githubReadError(r,d,path){
  return Object.assign(new Error(`GitHub ${r.status}: ${d.message||path}`),{
    githubStatus:r.status,
    githubRateLimited:r.status===429||(r.status===403&&(r.headers.get('X-RateLimit-Remaining')==='0'||r.headers.has('Retry-After')||/rate limit|abuse detection/i.test(String(d.message||''))))
  })
}
async function ghGet(env,token,path){
  const headers=ghHeaders(token);
  if(!token)delete headers.Authorization;
  const r=await fetch(`${ghUrl(env,path)}?ref=${encodeURIComponent(env.GITHUB_BRANCH||'main')}`,{headers,cache:'no-store'});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw githubReadError(r,d,path);
  return d
}
function decodeGitHubJson(d){return JSON.parse(dec.decode(Uint8Array.from(atob(d.content.replace(/\n/g,'')),c=>c.charCodeAt(0))))}
async function ghJson(env,token,path){return decodeGitHubJson(await ghGet(env,token,path))}
// The repository is public. If its write credential is rejected, public reads can
// still use the current GitHub Contents API response (not a stale Pages/raw copy).
// Never fall back around a rate limit or change the authentication used for writes.
function publicReadFallback(e){return !e?.githubRateLimited&&[401,403,404].includes(e?.githubStatus)}
async function livePublicRepoJson(env,path){
  const token=env.GITHUB_TOKEN||'';
  if(!token)return ghJson(env,'',path);
  try{return await ghJson(env,token,path)}
  catch(e){if(!publicReadFallback(e))throw e;return ghJson(env,'',path)}
}
async function githubReadHealth(env){
  let authenticatedStatus=null,publicStatus=null,rateLimited=false;
  if(env.GITHUB_TOKEN){
    try{await ghJson(env,env.GITHUB_TOKEN,SETTINGS);authenticatedStatus=200}
    catch(e){authenticatedStatus=e?.githubStatus||'read_error';rateLimited=!!e?.githubRateLimited}
  }
  if(authenticatedStatus!==200&&!rateLimited){
    try{await ghJson(env,'',SETTINGS);publicStatus=200}
    catch(e){publicStatus=e?.githubStatus||'read_error'}
  }
  return json({ok:authenticatedStatus===200||publicStatus===200,authenticatedStatus,publicStatus,rateLimited},200,{'Cache-Control':'no-store'})
}
async function publicJson(env,path){const r=await fetch(`https://raw.githubusercontent.com/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/${env.GITHUB_BRANCH||'main'}/${path}`);if(!r.ok)throw new Error(`Public file ${r.status}: ${path}`);return r.json()}
async function ghList(env,token,path){const r=await fetch(ghUrl(env,path),{headers:ghHeaders(token)});const d=await r.json();if(!r.ok)throw new Error(`GitHub ${r.status}: ${d.message||path}`);return Array.isArray(d)?d:[]}
async function publicList(env,path){const r=await fetch(`https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${path}?ref=${env.GITHUB_BRANCH||'main'}`,{headers:{Accept:'application/vnd.github+json','User-Agent':'artmug-public'}});if(!r.ok)return [];const d=await r.json();return Array.isArray(d)?d:[]}
function ext(p){return (p.split('.').pop()||'').toLowerCase()}
function item(file,cat,c={}){const name=file.split('/').pop();const m=name.match(/^(\d{14,17})-/);return{id:`file-${encodeURIComponent(file)}`,category:cat,file,originalName:name,alt:name.replace(/\.[^.]+$/,''),createdAt:m?m[1]:'',width:Number(c.displayWidth||0),height:Number(c.displayHeight||0)}}
function portfolioUploadStamp(x){const created=String(x?.createdAt||'').replace(/\D/g,'');if(created)return created;const name=String(x?.file||'').split('/').pop()||'';return name.match(/^(\d{14,17})-/)?.[1]||''}
function sortPortfolioNewestFirst(items,indexOrder=[]){const pos=new Map((Array.isArray(indexOrder)?indexOrder:[]).map((x,i)=>[String(x?.file||x||''),i]));return [...(items||[])].sort((a,b)=>{const at=portfolioUploadStamp(a),bt=portfolioUploadStamp(b);if(at!==bt)return bt.localeCompare(at);const ap=pos.has(a.file)?pos.get(a.file):-1,bp=pos.has(b.file)?pos.get(b.file):-1;if(ap!==bp)return bp-ap;return String(b?.file||'').localeCompare(String(a?.file||''))})}
function sortPortfolioBySavedOrder(items,savedOrder=[],indexOrder=[]){const source=[...(items||[])],byFile=new Map(source.map(x=>[String(x?.file||''),x])),seen=new Set(),merged=(Array.isArray(savedOrder)?savedOrder:[]).map(String).filter(file=>byFile.has(file)&&!seen.has(file)&&seen.add(file));source.filter(x=>x?.file&&!seen.has(String(x.file))).sort((a,b)=>portfolioUploadStamp(b).localeCompare(portfolioUploadStamp(a))).forEach(x=>{const stamp=portfolioUploadStamp(x);let at=merged.findIndex(file=>portfolioUploadStamp(byFile.get(file))<stamp);if(at<0)at=merged.length;merged.splice(at,0,String(x.file));seen.add(String(x.file))});const pos=new Map(merged.map((file,i)=>[file,i])),indexPos=new Map((Array.isArray(indexOrder)?indexOrder:[]).map((x,i)=>[String(x?.file||x||''),i]));return source.sort((a,b)=>{const ap=pos.has(a.file)?pos.get(a.file):Number.MAX_SAFE_INTEGER,bp=pos.has(b.file)?pos.get(b.file):Number.MAX_SAFE_INTEGER;if(ap!==bp)return ap-bp;const ai=indexPos.has(a.file)?indexPos.get(a.file):-1,bi=indexPos.has(b.file)?indexPos.get(b.file):-1;if(ai!==bi)return bi-ai;return String(b?.file||'').localeCompare(String(a?.file||''))})}
async function listItems(env,token,cat){const s=await publicJson(env,SETTINGS),cats=s.portfolioCategories||[];const use=cat?[...cats.filter(c=>c.id===cat)]:cats;const out=[];for(const c of use){const fs=await publicList(env,`portfolio/${c.id}`).catch(()=>[]);for(const f of fs){if(f.type==='file'&&['gif','png','jpg','jpeg','webp'].includes(ext(f.path)))out.push(item(f.path,c.id,c))}}return sortPortfolioBySavedOrder(out,s.portfolioOrder)}
async function adminPortfolio(env,token){return listItems(env,token,'')}
function maskReservationInitials(text){
  const initials='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  return Array.from(String(text||'')).map(ch=>{
    const code=ch.charCodeAt(0);
    if(code>=0xAC00&&code<=0xD7A3)return initials[Math.floor((code-0xAC00)/588)]||ch;
    return ch
  }).join('')
}
function maskReservationWorkLabel(value){
  const text=String(value||'').trim();
  if(!text)return'';
  return text.split(/\s*\/\s*/).filter(Boolean).map(part=>{
    const item=part.trim();
    const m=item.match(/^(.*?)(님\s*작업.*)$/);
    return m?maskReservationInitials(m[1].trim())+m[2]:maskReservationInitials(item)
  }).join(' / ')
}
function sanitizePublicSettings(settings){
  const out=JSON.parse(JSON.stringify(settings||{}));
  const cfg=out.availabilityCalendar;
  if(cfg&&cfg.reservationNotes&&typeof cfg.reservationNotes==='object'&&!Array.isArray(cfg.reservationNotes)){
    const masked={};
    Object.entries(cfg.reservationNotes).forEach(([date,note])=>{
      const value=maskReservationWorkLabel(note);
      if(value)masked[date]=value
    });
    cfg.reservationNotes=masked
  }
  return out
}
async function publicCatalog(env){
  const token=env.GITHUB_TOKEN||'';
  const [settings,portfolioIndex,presetIndex]=await Promise.all([
    token?ghJson(env,token,SETTINGS).catch(()=>publicJson(env,SETTINGS)):publicJson(env,SETTINGS),
    livePublicRepoJson(env,INDEX).catch(()=>[]),
    token?ghJson(env,token,PRESETS).catch(()=>publicJson(env,PRESETS).catch(()=>[])):publicJson(env,PRESETS).catch(()=>[])
  ]);
  return json({
    settings:sanitizePublicSettings(settings||{}),
    portfolioIndex:Array.isArray(portfolioIndex)?portfolioIndex:[],
    presetIndex:Array.isArray(presetIndex)?presetIndex:[]
  },200,{'Cache-Control':'no-store, no-cache, must-revalidate, max-age=0'})
}
async function publicPortfolioIndex(env,u){
  const [s,idx]=await Promise.all([
    livePublicRepoJson(env,SETTINGS),
    livePublicRepoJson(env,INDEX)
  ]);
  const cats=(s.portfolioCategories||[]).filter(c=>c.enabled!==false&&!c.hiddenLegacy),allowed=new Set(cats.map(c=>String(c.id||''))),meta=s.portfolioMeta&&typeof s.portfolioMeta==='object'?s.portfolioMeta:{};
  const items=(Array.isArray(idx)?idx:[]).filter(x=>{if(!x||!x.file||x.enabled===false||(meta[x.file]||{}).enabled===false||!['gif','png','jpg','jpeg','webp'].includes(ext(x.file)))return false;const id=String(x.category||'');if(/^profile(?:-|$)/.test(id))return allowed.has('profile');if(id==='bottom-split'&&Number(x.width)===720&&Number(x.height)===450)return allowed.has('bottom-three');return allowed.has(id)});
  const sorted=sortPortfolioBySavedOrder(items,s.portfolioOrder,idx);
  const payload=u?.searchParams.get('format')==='gallery'?{items:sorted,categories:cats,portfolioMeta:Object.fromEntries(sorted.map(x=>[x.file,{enabled:true,profileType:meta[x.file]?.profileType,bannerType:meta[x.file]?.bannerType,featured:meta[x.file]?.featured===true}]))}:sorted;
  return json(payload,200,{'Cache-Control':'no-store, no-cache, must-revalidate, max-age=0'})
}
async function publicPortfolio(u,env){
  const cat=u.searchParams.get('category')||'profile';
  const page=Math.max(1,Number(u.searchParams.get('page')||1));
  const per=Math.min(30,Math.max(1,Number(u.searchParams.get('perPage')||30)));
  const filter=String(u.searchParams.get('filter')||'ALL').toUpperCase();
  const token=env.GITHUB_TOKEN||'';
  const [s,idx]=await Promise.all([
    token?ghJson(env,token,SETTINGS).catch(()=>publicJson(env,SETTINGS)):publicJson(env,SETTINGS),
    livePublicRepoJson(env,INDEX).catch(()=>[])
  ]);
  const c=(s.portfolioCategories||[]).find(x=>x.id===cat)||{};
  const pmeta=s.portfolioMeta&&typeof s.portfolioMeta==='object'?s.portfolioMeta:{};
  const compactRequested=String(c.label||'').replace(/\s/g,''),profileRequest=cat==='profile'||/^profile(?:-|$)/.test(cat)||compactRequested.includes('움짤프사')||compactRequested.includes('움짤프로필');
  const profilePhysical=new Set((s.portfolioCategories||[]).filter(x=>x.enabled!==false&&!x.hiddenLegacy&&(/^profile(?:-|$)/.test(String(x.id||''))||String(x.label||'').replace(/\s/g,'').includes('움짤프사'))).map(x=>String(x.id||'')));
  let all=(Array.isArray(idx)?idx:[])
    .filter(x=>x&&(profileRequest?profilePhysical.has(String(x.category||'')):x.category===cat)&&x.file&&['gif','png','jpg','jpeg','webp'].includes(ext(x.file)))
    .map(x=>({...x,category:x.category||cat,file:x.file,width:Number(x.width||c.displayWidth||0),height:Number(x.height||c.displayHeight||0)}));

  all=all.filter(x=>(pmeta[x.file]||{}).enabled!==false);
  const compactLabel=String(c.label||'').replace(/\s/g,''),isProfile=cat==='profile'||/^profile(?:-|$)/.test(cat)||compactLabel.includes('움짤프사')||compactLabel.includes('움짤프로필');
  const isBanner=['top-banner','floating-banner','bottom-banner','bottom-split'].includes(cat)||compactLabel.includes('배너');
  const isFloating=cat==='floating-banner'||compactLabel.includes('플로팅');
  const typeOn=isProfile?s.profileTypeEnabled!==false:isBanner?s.bannerTypeEnabled!==false:false;
  const classOf=x=>{
    const m=pmeta[x.file]||{};
    if(isFloating&&m.isFixed===true)return'FIXED';
    if(isProfile)return ['A','B'].includes(m.profileType)?m.profileType:'A';
    return ['A','B'].includes(m.bannerType)?m.bannerType:'B'
  };
  const availableFilters=typeOn?['A','B'].filter(t=>all.some(x=>classOf(x)===t)):[];
  if(typeOn&&isFloating&&all.some(x=>classOf(x)==='FIXED'))availableFilters.push('FIXED');
  if(typeOn&&['A','B','FIXED'].includes(filter))all=all.filter(x=>classOf(x)===filter);

  // Regular portfolio is always newest upload first. Fixed/preset ordering is handled separately.
  all=sortPortfolioBySavedOrder(all,s.portfolioOrder,idx);
  const total=all.length,tp=Math.max(1,Math.ceil(total/per)),pg=Math.min(page,tp);
  return json({items:all.slice((pg-1)*per,pg*per),total,page:pg,perPage:per,totalPages:tp,availableFilters},200,{'Cache-Control':'no-store, no-cache, must-revalidate, max-age=0'})
}
async function publicPresets(u,env){
  const token=env.GITHUB_TOKEN||'';
  const s=token?await ghJson(env,token,SETTINGS).catch(()=>publicJson(env,SETTINGS)):await publicJson(env,SETTINGS);
  if(s.presetEnabled===false&&s.fixedEnabled!==true)return json({items:[],total:0,page:1,totalPages:1},200,{'Cache-Control':'no-store'});
  let all=token?await ghJson(env,token,PRESETS).catch(()=>publicJson(env,PRESETS).catch(()=>[])):await publicJson(env,PRESETS).catch(()=>[]);
  const cat=u.searchParams.get('category')||s.presetCategories?.find(x=>x.enabled!==false)?.id||'';
  all=(Array.isArray(all)?all:[]).filter(x=>x.enabled!==false&&(!cat||x.category===cat)).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
  const per=Math.min(60,Math.max(1,Number(u.searchParams.get('perPage')||30))),page=Math.max(1,Number(u.searchParams.get('page')||1)),tp=Math.max(1,Math.ceil(all.length/per)),pg=Math.min(page,tp);
  return json({items:all.slice((pg-1)*per,pg*per),total:all.length,page:pg,perPage:per,totalPages:tp},200,{'Cache-Control':'no-store'})
}
function publicCategoryLayout(c){
  const id=String(c?.id||''),label=String(c?.label||'').replace(/\s/g,'');
  if(id==='top-banner'||label.includes('상단배너'))return'top-banner';
  if(id==='floating-banner'||label.includes('플로팅'))return'floating-banner';
  if(id==='bottom-banner'||label.includes('하단배너일반'))return'bottom-banner';
  if(id==='bottom-split'||label.includes('하단배너분할'))return'bottom-split';
  if(/4cut|four-cut/.test(id)||label.includes('인생네컷'))return'four-cut';
  return id
}
async function publicNavSummary(env){
  const token=env.GITHUB_TOKEN||'';
  const [s,idx,presets]=await Promise.all([
    token?ghJson(env,token,SETTINGS).catch(()=>publicJson(env,SETTINGS)):publicJson(env,SETTINGS),
    livePublicRepoJson(env,INDEX).catch(()=>[]),
    token?ghJson(env,token,PRESETS).catch(()=>publicJson(env,PRESETS).catch(()=>[])):publicJson(env,PRESETS).catch(()=>[])
  ]);
  const meta=s.portfolioMeta&&typeof s.portfolioMeta==='object'?s.portfolioMeta:{};
  const pm=s.presetMeta&&typeof s.presetMeta==='object'?s.presetMeta:{};
  const cats=(s.portfolioCategories||[]).filter(c=>c.enabled!==false&&!c.hiddenLegacy);
  const catById=new Map(cats.map(c=>[c.id,c]));
  const works=(Array.isArray(idx)?idx:[]).filter(x=>x&&catById.has(x.category)&&(meta[x.file]||{}).enabled!==false);
  const bannerKinds=new Set(['top-banner','floating-banner','bottom-banner','bottom-split']);
  const bannerWorks=works.filter(x=>bannerKinds.has(publicCategoryLayout(catById.get(x.category))));
  const hasA=bannerWorks.some(x=>{const m=meta[x.file]||{};return m.isFixed!==true&&(m.bannerType||'B')==='A'});
  const hasB=bannerWorks.some(x=>{const m=meta[x.file]||{};return m.isFixed!==true&&(m.bannerType||'B')==='B'});
  const categoryCounts={};
  works.forEach(x=>{categoryCounts[x.category]=(categoryCounts[x.category]||0)+1});
  const four=works.find(x=>publicCategoryLayout(catById.get(x.category))==='four-cut');
  const presetItems=(Array.isArray(presets)?presets:[]).filter(x=>{
    const m=pm[x.file]||{};
    return x.enabled!==false&&m.enabled!==false
  });
  const hasPreset=false;
  const fixedProductVisible=Array.isArray(s.fixedProducts)&&s.fixedProducts.some(p=>
    p&&p.enabled!==false&&Array.isArray(p.previews)&&p.previews.some(v=>v&&v.file&&v.enabled!==false)
  );
  const legacyFixedVisible=presetItems.some(x=>{
    const m=pm[x.file]||{},logical=String(m.fixedPreviewCategory||x.category||'');
    return m.showcaseKind==='fixed'&&(s.fixedCategories||[]).some(c=>c.id===logical&&c.enabled!==false)
  });
  const hasFixed=s.fixedEnabled===true&&(fixedProductVisible||legacyFixedVisible);
  const categories=cats
    .filter(c=>Number(categoryCounts[c.id]||0)>0)
    .map(c=>({
      id:c.id,
      label:String(c.label||c.id),
      kind:publicCategoryLayout(c),
      banner:bannerKinds.has(publicCategoryLayout(c))
    }));
  const workStatus={
    enabled:s.workStatusEnabled===true,
    mode:s.workStatusMode==='sleeping'?'sleeping':'working',
    description:String(
      s.workStatusMode==='sleeping'
        ? (s.workStatusSleepingText??'현재 취침 중으로 문의 답변이 조금 늦을 수 있어요.')
        : (s.workStatusWorkingText??'')
    ).trim()
  };
  const hasSchedule=s.scheduleEnabled!==false;
  const hasAvailability=s.availabilityCalendar?.enabled===true;
  return json({hasPreset,hasFixed,hasA,hasB,hasSchedule,hasAvailability,fourCutId:four?.category||'',categoryCounts,categories,workStatus},200,{'Cache-Control':'public,max-age=15,stale-while-revalidate=60'})
}
async function media(path,env,req,ctx){
 const cache=(typeof caches!=='undefined'&&caches.default)?caches.default:null;
 let cacheKey=null;
 if(cache&&req?.method==='GET'){
  try{
   cacheKey=new Request(req.url,{method:'GET'});
   const cached=await cache.match(cacheKey);
   if(cached){
    const h=new Headers(cached.headers);
    h.set('X-Artmug-Media-Cache','HIT');
    return new Response(cached.body,{status:cached.status,statusText:cached.statusText,headers:h})
   }
  }catch{}
 }

 const upstreamHeaders={};
 const etag=req?.headers?.get('If-None-Match');
 const modified=req?.headers?.get('If-Modified-Since');
 if(etag)upstreamHeaders['If-None-Match']=etag;
 if(modified)upstreamHeaders['If-Modified-Since']=modified;

 const r=await fetch(`https://raw.githubusercontent.com/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/${env.GITHUB_BRANCH||'main'}/${path}`,{headers:upstreamHeaders});
 const h=new Headers({
  'Cache-Control':'public, max-age=31536000, immutable',
  'CDN-Cache-Control':'public, max-age=31536000',
  'Cloudflare-CDN-Cache-Control':'public, max-age=31536000'
 });
 const upstreamEtag=r.headers.get('ETag');
 const lastModified=r.headers.get('Last-Modified');
 const contentLength=r.headers.get('Content-Length');
 if(upstreamEtag)h.set('ETag',upstreamEtag);
 if(lastModified)h.set('Last-Modified',lastModified);
 if(contentLength)h.set('Content-Length',contentLength);
 if(r.status===304)return new Response(null,{status:304,headers:h});
 if(!r.ok)return new Response('Not found',{status:404,headers:h});
 const ct=r.headers.get('Content-Type');
 if(ct)h.set('Content-Type',ct);

 const response=new Response(r.body,{status:200,headers:h});
 if(cache&&cacheKey){
  const put=cache.put(cacheKey,response.clone()).catch(()=>{});
  if(ctx?.waitUntil)ctx.waitUntil(put)
 }
 return response
}
function b64(buf){const bytes=buf instanceof Uint8Array?buf:new Uint8Array(buf);let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(s)}
function decodeB64(s){return Uint8Array.from(atob(s.replace(/\n/g,'')),c=>c.charCodeAt(0))}
function b64Ascii(bytes){
  let out='';
  for(let i=0;i<bytes.length;i+=0x8000)out+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
  return btoa(out)
}
function githubContentStream(file,message,branch,sha){
  const encoder=new TextEncoder();
  const reader=file.stream().getReader();
  let carry=new Uint8Array(0),started=false;
  const head='{"message":'+JSON.stringify(message)+',"content":"';
  const tail='","branch":'+JSON.stringify(branch)+(sha?',"sha":'+JSON.stringify(sha):'')+'}';
  return new ReadableStream({
    async pull(controller){
      if(!started){started=true;controller.enqueue(encoder.encode(head));return}
      const part=await reader.read();
      if(part.done){
        if(carry.length)controller.enqueue(encoder.encode(b64Ascii(carry)));
        carry=new Uint8Array(0);controller.enqueue(encoder.encode(tail));controller.close();return
      }
      const chunk=part.value instanceof Uint8Array?part.value:new Uint8Array(part.value);
      const merged=new Uint8Array(carry.length+chunk.length);
      merged.set(carry);merged.set(chunk,carry.length);
      const usable=merged.length-(merged.length%3);
      if(usable)controller.enqueue(encoder.encode(b64Ascii(merged.subarray(0,usable))));
      carry=merged.slice(usable)
    },
    cancel(){reader.cancel().catch(()=>{})}
  })
}
async function putFile(env,token,path,bytes,message,sha){
  const branch=env.GITHUB_BRANCH||'main';
  const isFile=typeof File!=='undefined'&&bytes instanceof File;
  const body=isFile?githubContentStream(bytes,message,branch,sha):JSON.stringify({...({message,content:b64(bytes),branch}),...(sha?{sha}:{})});
  const r=await fetch(ghUrl(env,path),{method:'PUT',headers:{...ghHeaders(token),'Content-Type':'application/json'},body});
  const d=await r.json().catch(()=>({}));
  if(!r.ok){const e=new Error(`GitHub ${r.status}: ${d.message||path}`);e.status=r.status;throw e}
  return d
}
async function saveJson(env,token,path,obj,msg){
  let lastError;
  for(let attempt=0;attempt<3;attempt++){
    let sha;
    try{
      const file=await ghGet(env,token,path);sha=file.sha;
      if(path===SETTINGS){
        const latest=JSON.parse(dec.decode(Uint8Array.from(atob(file.content.replace(/\n/g,'')),c=>c.charCodeAt(0))));
        for(const k of ['availabilityCalendar','scheduleDate','scheduleMode','scheduleEnabled','scheduleDateColor','scheduleCustomText','scheduleExtras']){if(Object.hasOwn(latest,k))obj[k]=latest[k];else delete obj[k]}
      }
    }catch(e){if(path===SETTINGS)throw e}
    const bytes=enc.encode(JSON.stringify(obj,null,2)+'\n');
    try{return await putFile(env,token,path,bytes,msg,sha)}
    catch(e){
      lastError=e;
      if(Number(e.status)!==409||attempt===2)throw e;
      await new Promise(r=>setTimeout(r,150*(attempt+1)))
    }
  }
  throw lastError
}
async function saveSettings(req,env,s){const body=await req.json();if(!body.settings)throw new Error('settings가 없습니다.');const clean=body.settings;delete clean.__proto__;const token=env.GITHUB_TOKEN||s.token;if(!token)throw new Error('GitHub 저장 토큰이 없습니다.');const expectedSha=String(body.expectedSha||'');const bytes=enc.encode(JSON.stringify(clean,null,2)+'\n');const baseSha=expectedSha||(await ghGet(env,token,SETTINGS)).sha;const result=await putFile(env,token,SETTINGS,bytes,'[CF-Pages-Skip] Update settings',baseSha);return json({ok:true,settings:clean,revision:String(result?.content?.sha||'')})}
function safeName(n){return String(n||'file').replace(/[^a-zA-Z0-9._-]/g,'_')}
function dimensions(b,e){try{if(e==='png')return {width:(b[16]<<24|b[17]<<16|b[18]<<8|b[19])>>>0,height:(b[20]<<24|b[21]<<16|b[22]<<8|b[23])>>>0};if(e==='gif')return {width:b[6]|b[7]<<8,height:b[8]|b[9]<<8};if(e==='webp'){if(String.fromCharCode(...b.slice(0,4))!=='RIFF')return null;const t=String.fromCharCode(...b.slice(12,16));if(t==='VP8X')return {width:1+(b[24]|b[25]<<8|b[26]<<16),height:1+(b[27]|b[28]<<8|b[29]<<16)};if(t==='VP8 ')return {width: b[26]|b[27]<<8,height:b[28]|b[29]<<8};return null}if(e==='jpeg'){let i=2;while(i<b.length){if(b[i]!==0xFF){i++;continue}const m=b[i+1];if([0xC0,0xC1,0xC2,0xC3,0xC5,0xC6,0xC7,0xC9,0xCA,0xCB,0xCD,0xCE,0xCF].includes(m))return {height:b[i+5]<<8|b[i+6],width:b[i+7]<<8|b[i+8]};const n=(b[i+2]<<8)|b[i+3];i+=2+n}}}catch{}return null}
function uploadError(message,status=400){return Object.assign(new Error(message),{uploadStatus:status})}
function allowedSizes(c){
  return (Array.isArray(c?.allowedSizes)?c.allowedSizes:[])
    .map(v=>Array.isArray(v)?[Number(v[0]||0),Number(v[1]||0)]:null)
    .filter(v=>v&&v[0]>0&&v[1]>0)
}
function validateConfiguredSize(bytes,extn,c){
  const allowed=allowedSizes(c);
  if(!allowed.length)return;
  const d=dimensions(bytes,extn==='jpg'?'jpeg':extn);
  if(!d||!allowed.some(([w,h])=>d.width===w&&d.height===h)){
    const expected=allowed.map(([w,h])=>`${w} × ${h}px`).join(' 또는 ');
    throw uploadError(`이미지 크기는 ${expected}만 가능합니다.${d?` 선택한 파일: ${d.width} × ${d.height}px`:" 이미지 크기를 읽을 수 없습니다."}`)
  }
}
async function upload(req,env,s,isPreset){const token=env.GITHUB_TOKEN||s.token;if(!token)throw uploadError('GitHub 저장 연결을 확인해주세요.',503);const f=await req.formData(),file=f.get('file'),cat=String(f.get('category')||''),uploadId=String(f.get('uploadId')||'').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,48),replaceFile=String(f.get('replaceFile')||'');if(!(file instanceof File)||!cat)throw uploadError('파일 또는 카테고리가 없습니다.');if(replaceFile&&!isPreset&&!/^portfolio\/[^/]+\/[^/]+$/.test(replaceFile))throw uploadError('교체할 파일 경로가 올바르지 않습니다.');if(file.size<=0)throw uploadError('빈 파일은 업로드할 수 없습니다.');const extn=ext(file.name);if(!['gif','png','jpg','jpeg','webp'].includes(extn))throw uploadError('지원하지 않는 파일 형식입니다.');const stamp=new Date().toISOString().replace(/[-:TZ.]/g,'').slice(0,17);
if(isPreset){
  const settings=await ghJson(env,token,SETTINGS);
  const pc=(settings.presetCategories||[]).find(x=>x.id===cat);
  if(!pc)throw uploadError('존재하지 않는 프리셋 카테고리입니다.');
  const formats=(pc.formats||['gif','png','jpg','jpeg','webp']).map(String).map(x=>x.toLowerCase());
  const normalizedExt=extn==='jpg'?'jpeg':extn;
  if(!formats.includes(normalizedExt))throw uploadError(`이 프리셋 카테고리는 ${formats.join(', ').toUpperCase()} 파일만 업로드할 수 있습니다.`);
  // Preset source files keep their original pixel dimensions.
  // displayWidth/displayHeight are presentation sizes only, not upload restrictions.
}
if(!isPreset){const settings=await ghJson(env,token,SETTINGS);const c=(settings.portfolioCategories||[]).find(x=>x.id===cat);if(!c)throw uploadError('존재하지 않는 포트폴리오 카테고리입니다.');if(!(c.formats||[]).map(String).map(x=>x.toLowerCase()).includes(extn==='jpg'?'jpeg':extn))throw uploadError(`이 카테고리는 ${(c.formats||[]).join(', ').toUpperCase()} 파일만 업로드할 수 있습니다.`);}const key=uploadId||(`${stamp}-${random(6)}`),name=`${key}-${safeName(file.name)}`,path=isPreset?`preset/${cat}/${name}`:`portfolio/${cat}/${name}`;let alreadyUploaded=false;if(uploadId){try{await ghGet(env,token,path);alreadyUploaded=true}catch{}}if(!alreadyUploaded)await putFile(env,token,path,file,`[CF-Pages-Skip] Upload ${isPreset?'preset':'portfolio'} ${name}`);if(isPreset){let list=await ghJson(env,token,PRESETS).catch(()=>[]);if(!list.some(v=>v&&v.file===path)){list.push({id:`preset-${random(8)}`,category:cat,file:path,originalName:file.name,description:'',enabled:true,createdAt:stamp});await saveJson(env,token,PRESETS,list,'[CF-Pages-Skip] Update presets')}}else{let idx=await ghJson(env,token,INDEX).catch(()=>[]);if(!idx.some(v=>v&&v.file===path)){const old=replaceFile?(Array.isArray(idx)?idx:[]).find(v=>v&&String(v.file||'')===replaceFile):null;const size=cat==='bottom-three'?[720,450]:cat==='bottom-split'?[1440,450]:cat==='soop-banner-set'?[1920,1080]:null;const next={id:String(old?.id||`file-${random(8)}`),category:cat,file:path,originalName:file.name,alt:String(old?.alt||file.name.replace(/\.[^.]+$/,'')),createdAt:String(old?.createdAt||stamp),...(size?{width:size[0],height:size[1]}:{})};if(old){idx=(Array.isArray(idx)?idx:[]).map(v=>v&&String(v.file||'')===replaceFile?next:v)}else idx.push(next);await saveJson(env,token,INDEX,idx,'[CF-Pages-Skip] Update portfolio index')}}return json({ok:true,path,reused:alreadyUploaded})}
async function savePresetsMetadata(req,env,s){
  const body=await req.json().catch(()=>({})),incoming=Array.isArray(body.items)?body.items:null;
  if(!incoming)throw new Error('프리셋 목록이 없습니다.');
  const token=env.GITHUB_TOKEN||s.token,current=await ghJson(env,token,PRESETS).catch(()=>[]),byFile=new Map((Array.isArray(current)?current:[]).map(x=>[x.file,x]));
  const clean=incoming.map(x=>{
    const old=byFile.get(String(x.file||''))||{};
    return {...old,id:String(old.id||x.id||`preset-${random(8)}`),category:String(old.category||x.category||''),groupId:String(x.groupId??old.groupId??''),miniCategory:String(x.miniCategory??old.miniCategory??''),file:String(old.file||x.file||''),originalName:String(old.originalName||x.originalName||''),name:String(x.name??old.name??''),description:String(x.description??old.description??''),enabled:x.enabled!==false,createdAt:String(old.createdAt||x.createdAt||'')}
  }).filter(x=>x.file&&byFile.has(x.file));
  await saveJson(env,token,PRESETS,clean,'[CF-Pages-Skip] Update preset metadata');
  return json({ok:true,items:clean})
}
async function del(req,env,s,isPreset){
  const b=await req.json(),path=String(b.file||'');
  const allowed=isPreset?/^preset\/[^/]+\/[^/]+$/:/^portfolio\/[^/]+\/[^/]+$/;
  if(!allowed.test(path))throw new Error('허용되지 않은 경로입니다.');
  const token=env.GITHUB_TOKEN||s.token;
  if(!token)throw new Error('GitHub 저장 토큰이 없습니다.');

  if(!isPreset){
    let idx=await ghJson(env,token,INDEX).catch(()=>[]);
    idx=(Array.isArray(idx)?idx:[]).filter(v=>String(v?.file||'')!==path);
    await saveJson(env,token,INDEX,idx,'[CF-Pages-Skip] Remove portfolio index entry');

    const settings=await ghJson(env,token,SETTINGS).catch(()=>null);
    if(settings&&typeof settings==='object'){
      settings.portfolioOrder=(Array.isArray(settings.portfolioOrder)?settings.portfolioOrder:[]).filter(v=>String(v)!==path);
      if(settings.portfolioMeta&&typeof settings.portfolioMeta==='object')delete settings.portfolioMeta[path];
      await saveJson(env,token,SETTINGS,settings,'[CF-Pages-Skip] Remove portfolio metadata')
    }

    let missing=false,d=null,cleanupWarning='';
    try{d=await ghGet(env,token,path)}
    catch(e){if(/GitHub 404/.test(String(e?.message||e)))missing=true;else cleanupWarning=String(e?.message||e)}
    if(!missing&&d){
      try{
        const resp=await fetch(ghUrl(env,path),{method:'DELETE',headers:{...ghHeaders(token),'Content-Type':'application/json'},body:JSON.stringify({message:`[CF-Pages-Skip] Delete ${path.split('/').pop()}`,sha:d.sha,branch:env.GITHUB_BRANCH||'main'})});
        if(!resp.ok&&resp.status!==404)cleanupWarning=`GitHub ${resp.status}`
      }catch(e){cleanupWarning=String(e?.message||e)}
    }
    return json({ok:true,alreadyMissing:missing,cleanupWarning})
  }

  let missing=false,d=null;
  try{d=await ghGet(env,token,path)}
  catch(e){if(/GitHub 404/.test(String(e?.message||e)))missing=true;else throw e}
  if(!missing&&d){
    const resp=await fetch(ghUrl(env,path),{method:'DELETE',headers:{...ghHeaders(token),'Content-Type':'application/json'},body:JSON.stringify({message:`[CF-Pages-Skip] Delete ${path.split('/').pop()}`,sha:d.sha,branch:env.GITHUB_BRANCH||'main'})});
    if(!resp.ok&&resp.status!==404)throw new Error(`GitHub ${resp.status}`)
  }
  let x=await ghJson(env,token,PRESETS).catch(()=>[]);
  x=(Array.isArray(x)?x:[]).filter(v=>String(v?.file||'')!==path);
  await saveJson(env,token,PRESETS,x,'[CF-Pages-Skip] Update presets');
  return json({ok:true,alreadyMissing:missing})
}

function siteImageSlot(settings,kind){
  if(kind==='about')return {get:()=>settings.aboutImage||'',set:v=>{settings.aboutImage=v}};
  if(kind==='comparison-a')return {get:()=>settings.comparisonAImage||'',set:v=>{settings.comparisonAImage=v}};
  if(kind==='comparison-b')return {get:()=>settings.comparisonBImage||'',set:v=>{settings.comparisonBImage=v}};
  if(kind==='guide-a'||kind==='guide-b'){
    if(!settings.backgroundGuide||typeof settings.backgroundGuide!=='object')settings.backgroundGuide={};
    if(!Array.isArray(settings.backgroundGuide.options))settings.backgroundGuide.options=[];
    const i=kind==='guide-a'?0:1;
    if(!settings.backgroundGuide.options[i])settings.backgroundGuide.options[i]={key:i===0?'a':'b'};
    return {get:()=>settings.backgroundGuide.options[i].referenceImage||'',set:v=>{settings.backgroundGuide.options[i].referenceImage=v}}
  }
  if(kind==='type-guide-a'||kind==='type-guide-b'){
    if(!settings.bannerTypeGuide||typeof settings.bannerTypeGuide!=='object')settings.bannerTypeGuide={};
    const t=kind==='type-guide-a'?'A':'B';
    if(!settings.bannerTypeGuide[t]||typeof settings.bannerTypeGuide[t]!=='object')settings.bannerTypeGuide[t]={};
    return {get:()=>settings.bannerTypeGuide[t].referenceImage||'',set:v=>{settings.bannerTypeGuide[t].referenceImage=v}}
  }
  return null
}
async function siteImage(req,env,s){const f=await req.formData(),file=f.get('file'),kind=String(f.get('kind')||'');if(!(file instanceof File)||!['about','comparison-a','comparison-b','guide-a','guide-b','type-guide-a','type-guide-b'].includes(kind))throw new Error('이미지 정보가 올바르지 않습니다.');const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length>6291456)throw new Error('이미지는 6MB 이하만 업로드할 수 있습니다.');const e=ext(file.name);if(!['png','jpg','jpeg','gif','webp'].includes(e))throw new Error('지원하지 않는 이미지입니다.');const name=`${Date.now()}-${random(5)}-${safeName(file.name)}`,path=`site-assets/${kind}/${name}`;await putFile(env,s.token,path,bytes,`[CF-Pages-Skip] Upload ${kind}`);const settings=await ghJson(env,s.token,SETTINGS),slot=siteImageSlot(settings,kind);if(!slot)throw new Error('이미지 저장 위치를 찾지 못했습니다.');const old=slot.get();slot.set(path);await saveJson(env,s.token,SETTINGS,settings,'[CF-Pages-Skip] Update site image');if(old&&old!==path){try{const d=await ghGet(env,s.token,old);await fetch(ghUrl(env,old),{method:'DELETE',headers:{...ghHeaders(s.token),'Content-Type':'application/json'},body:JSON.stringify({message:`[CF-Pages-Skip] Replace site image`,sha:d.sha,branch:env.GITHUB_BRANCH||'main'})})}catch{}}return json({ok:true,path,settings})}
async function siteImageDelete(req,env,s){const b=await req.json(),kind=String(b.kind||'');if(!['about','comparison-a','comparison-b','guide-a','guide-b','type-guide-a','type-guide-b'].includes(kind))throw new Error('잘못된 이미지 종류입니다.');const settings=await ghJson(env,s.token,SETTINGS),slot=siteImageSlot(settings,kind);if(!slot)throw new Error('이미지 저장 위치를 찾지 못했습니다.');const old=slot.get();slot.set('');if(old){try{const d=await ghGet(env,s.token,old);await fetch(ghUrl(env,old),{method:'DELETE',headers:{...ghHeaders(s.token),'Content-Type':'application/json'},body:JSON.stringify({message:`[CF-Pages-Skip] Delete site image`,sha:d.sha,branch:env.GITHUB_BRANCH||'main'})})}catch{}}await saveJson(env,s.token,SETTINGS,settings,'[CF-Pages-Skip] Remove site image');return json({ok:true,settings})}


async function bookingCall(env,path,init={}){
  if(!env.RESERVATIONS)return json({error:'예약 서버가 아직 연결되지 않았습니다.'},503,{'Cache-Control':'no-store'});
  const stub=env.RESERVATIONS.get(env.RESERVATIONS.idFromName('main-calendar-v1'));
  return stub.fetch('https://reservation.internal'+path,init)
}
export class ReservationCalendar extends ReservationStore {
  constructor(state,env){
    const token=env.GITHUB_TOKEN;
    super(state,env,{
      read:async()=>livePublicRepoJson(env,SETTINGS),
      write:async(body)=>{
        if(!token)throw new Error('Missing settings token');
        try{return await saveSettings(new Request('https://reservation.internal/settings',{method:'PUT',body:JSON.stringify(body)}),env,{token})}
        catch(e){e.status=e.status||503;throw e}
      }
    })
  }
}
