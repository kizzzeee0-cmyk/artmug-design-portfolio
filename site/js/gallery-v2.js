(function(){
'use strict';
const C=window.ARTMUG_CONFIG||{};
const API=C.API_BASE||'';
const RAW='https://raw.githubusercontent.com/kizzzeee0-cmyk/artmug-design-portfolio/main/';
const rawJson=async path=>{
 let last;
 for(let attempt=0;attempt<2;attempt++){
  const ctrl=typeof AbortController!=='undefined'?new AbortController():null;
  const timer=ctrl?setTimeout(()=>ctrl.abort(),attempt?10000:7000):0;
  try{
   const r=await fetch(RAW+path,{cache:'default',signal:ctrl?.signal});
   if(!r.ok)throw new Error('HTTP '+r.status);
   return await r.json()
  }catch(e){
   last=e;
   if(attempt===0)await new Promise(resolve=>setTimeout(resolve,350))
  }finally{if(timer)clearTimeout(timer)}
 }
 throw last||new Error('Raw data unavailable')
};
const $=s=>document.querySelector(s);
const qsa=(s,root=document)=>Array.from(root.querySelectorAll(s));
const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const MEDIA_VERSION='20261015-live-media-v1';
const rawMedia=path=>{const v=String(path||'');return !v?'':/^https?:\/\//i.test(v)?v:RAW+v.split('/').map(encodeURIComponent).join('/')};
const workerMedia=path=>path?API+'/media/'+String(path).split('/').map(encodeURIComponent).join('/')+'?v='+MEDIA_VERSION:'';
const media=path=>workerMedia(path);
const fallbackMedia=path=>rawMedia(path);
const api=async path=>{
 let last;
 for(let attempt=0;attempt<2;attempt++){
  const ctrl=typeof AbortController!=='undefined'?new AbortController():null;
  const timer=ctrl?setTimeout(()=>ctrl.abort(),attempt?9000:6000):0;
  try{
   const freshPublic=/\/api\/public\/(?:portfolio(?:-index)?|catalog|settings)/.test(path);
   const r=await fetch(API+path,{credentials:'include',cache:freshPublic?'no-store':'default',signal:ctrl?.signal});
   if(!r.ok)throw new Error('HTTP '+r.status);
   return await r.json()
  }catch(e){
   last=e;
   if(attempt===0)await new Promise(resolve=>setTimeout(resolve,300))
  }finally{if(timer)clearTimeout(timer)}
 }
 throw last||new Error('Network unavailable')
};
const state={settings:null,portfolioIndex:null,presetIndex:null,portfolio:new Map(),showcase:{preset:[],fixed:[]},presetFilter:{kind:'all',id:''},fixedFilter:{design:'all'},expanded:{preset:false,fixed:false},presetVariantSelection:{},fixedVariantSelection:{},showcasePage:{fixed:1,preset:1},mobile:matchMedia('(max-width:680px)').matches};
const V2_CATALOG_CACHE_KEY='artmug-public-catalog-v6';
function v2ReadCatalogCache(){
 try{
  const x=JSON.parse(localStorage.getItem(V2_CATALOG_CACHE_KEY)||'null');
  return x&&x.data?x.data:null
 }catch{return null}
}
function v2WriteCatalogCache(data){
 try{if(data&&data.settings)localStorage.setItem(V2_CATALOG_CACHE_KEY,JSON.stringify({time:Date.now(),data}))}catch{}
}
async function v2MergeFreshSettings(data){
 if(!data||typeof data!=='object')return data;
 try{
  const fresh=await api('/api/public/settings?fresh='+Date.now());
  if(fresh?.settings)return {...data,settings:fresh.settings}
 }catch{}
 return data
}
async function loadCatalogResilientV2(){
 try{
  let data=await api('/api/public/catalog?cv=8&fresh='+Date.now());
  data=await v2MergeFreshSettings(data);
  if(data&&data.settings){data={...data,portfolioIndex:null};v2WriteCatalogCache(data);return data}
 }catch{}
 const cached=v2ReadCatalogCache();
 if(cached&&cached.settings){const data=await v2MergeFreshSettings({...cached,portfolioIndex:null});v2WriteCatalogCache(data);return data}
 const settings=await rawJson('site/data/settings.json');
 const [portfolioIndex,presetIndex]=await Promise.all([
  rawJson('portfolio/index.json').catch(()=>null),
  rawJson('site/data/presets.json').catch(()=>null)
 ]);
 const data={settings,portfolioIndex:null,presetIndex};
 v2WriteCatalogCache(data);
 return data
}
const portfolioPageCache=new Map();
let portfolioHydrationObserver=null;
let animatedMediaObserver=null;
const animatedMediaTimers=new WeakMap();
const animatedMediaQueue=[];
let animatedMediaActiveLoads=0;
const connectionInfo=navigator.connection||navigator.mozConnection||navigator.webkitConnection||null;
const SLOW_NETWORK=!!(connectionInfo?.saveData||/^(?:slow-)?2g$|^3g$/i.test(String(connectionInfo?.effectiveType||'')));
const ANIMATED_MEDIA_LOAD_LIMIT=SLOW_NETWORK?1:2;
const PAUSED_MEDIA_SRC='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
let presetSourcePromise=null;
let fixedPage=1;
const portfolioOrder=['profile','top-banner','floating-banner','bottom-banner','bottom-split','four-cut'];
const bannerIds=new Set(['top-banner','floating-banner','bottom-banner','bottom-split','bottom-three']);
const defaults={
 profile:{pcColumns:6,pcPerPage:24,mobileColumns:4,mobilePerPage:16},
 'top-banner':{pcColumns:2,pcPerPage:18,mobileColumns:2,mobilePerPage:18},
 'floating-banner':{pcColumns:8,pcPerPage:24,mobileColumns:5,mobilePerPage:15},
 'bottom-banner':{pcColumns:2,pcPerPage:16,mobileColumns:2,mobilePerPage:16},
 'bottom-split':{pcColumns:2,pcPerPage:10,mobileColumns:2,mobilePerPage:10},
 'four-cut':{pcColumns:5,pcPerPage:15,mobileColumns:3,mobilePerPage:9},
 'four-cut-small':{pcColumns:8,pcPerPage:16,mobileColumns:5,mobilePerPage:10}
};
function layoutKey(c){
 const id=String(c?.id||''),label=String(c?.label||'').replace(/\s/g,'');
 if(/^profile(?:-|$)/.test(id)||label.includes('움짤프사'))return'profile';
 if(id==='top-banner'||label.includes('상단배너'))return'top-banner';
 if(id==='floating-banner'||label.includes('플로팅'))return'floating-banner';
 if(id==='bottom-banner'||label.includes('하단배너일반'))return'bottom-banner';
 if(id==='bottom-three')return'bottom-three';
 if(id==='bottom-split'||label.includes('하단배너분할'))return'bottom-split';
 if(id==='4cutframe-small')return'four-cut-small';
 if(/four-cut|4cut/.test(id)||label.includes('인생네컷'))return'four-cut';
 return id||'custom'
}
function catConfig(c){
 if(c.id==='bottom-split'||c.id==='bottom-three')return {columns:state.mobile?(c.id==='bottom-three'?2:1):Number(c.pcColumns||(c.id==='bottom-three'?4:2)),perPage:Math.max(1,Number(state.mobile?c.mobilePerPage||10:c.pcPerPage||10))};
 const k=layoutKey(c),d=defaults[k]||{pcColumns:4,pcPerPage:16,mobileColumns:2,mobilePerPage:10};
 const configured=state.mobile?Number(c.mobilePerPage||d.mobilePerPage):Number(c.pcPerPage||d.pcPerPage);
 return {
  columns:state.mobile?Number(c.mobileColumns||d.mobileColumns):Number(c.pcColumns||d.pcColumns),
  perPage:Math.max(1,configured)
 }
}
function visibleCats(){
 const cats=(state.settings?.portfolioCategories||[]).filter(c=>c.enabled!==false&&!c.hiddenLegacy);
 const seen=new Set(),out=[];
 const get=id=>cats.find(c=>layoutKey(c)===id||c.id===id);
 portfolioOrder.forEach(id=>{const c=get(id);if(c&&!seen.has(c.id)){seen.add(c.id);out.push(c)}});
 cats.forEach(c=>{if(!seen.has(c.id)&&layoutKey(c)!=='profile'){seen.add(c.id);out.push(c)}});
 return out
}
async function fetchAll(kind,category){
 const base=kind==='preset'?'/api/public/presets?category=':'/api/public/portfolio?category=';
 const first=await api(base+encodeURIComponent(category)+'&page=1&perPage=60');
 const count=Number(first.totalPages||1);
 if(count<=1)return [...(first.items||[])];
 const rest=await Promise.all(Array.from({length:count-1},(_,i)=>api(base+encodeURIComponent(category)+'&page='+(i+2)+'&perPage=60').catch(()=>({items:[]}))));
 return [...(first.items||[]),...rest.flatMap(d=>d.items||[])]
}
async function fetchPortfolioPage(category,page,perPage,filter='ALL'){
 return api('/api/public/portfolio?category='+encodeURIComponent(category)+'&page='+page+'&perPage='+perPage+'&filter='+encodeURIComponent(filter)+'&fresh='+Date.now())
}
function applyOrder(items,order){
 const pos=new Map((order||[]).map((x,i)=>[x,i]));
 return [...items].sort((a,b)=>(pos.get(a.file)??1e9)-(pos.get(b.file)??1e9))
}
function portfolioUploadStamp(x){
 const created=String(x?.createdAt||'').replace(/\D/g,'');
 if(created)return created;
 const name=String(x?.file||'').split('/').pop()||'';
 return name.match(/^(\d{14,17})-/)?.[1]||''
}
function portfolioNewestFirst(items){
 const source=[...(items||[])],order=Array.isArray(state.settings?.portfolioOrder)?state.settings.portfolioOrder:[];
 const byFile=new Map(source.map(x=>[String(x?.file||''),x])),seen=new Set();
 const merged=order.map(String).filter(file=>byFile.has(file)&&!seen.has(file)&&seen.add(file));
 source.filter(x=>x?.file&&!seen.has(String(x.file))).sort((a,b)=>portfolioUploadStamp(b).localeCompare(portfolioUploadStamp(a))).forEach(x=>{
  const stamp=portfolioUploadStamp(x);let at=merged.findIndex(file=>portfolioUploadStamp(byFile.get(file))<stamp);
  if(at<0)at=merged.length;merged.splice(at,0,String(x.file));seen.add(String(x.file))
 });
 const pos=new Map(merged.map((file,i)=>[file,i]));
 return source.sort((a,b)=>(pos.get(a.file)??Number.MAX_SAFE_INTEGER)-(pos.get(b.file)??Number.MAX_SAFE_INTEGER))
}
function pmeta(x){
 const m=state.settings?.portfolioMeta?.[x.file]||{},k=layoutKey({id:x.category,label:x.category});
 return {
  enabled:m.enabled!==false,
  profileType:['A','B'].includes(m.profileType)?m.profileType:(k==='profile'?'A':''),
  bannerType:['A','B'].includes(m.bannerType)?m.bannerType:(bannerIds.has(k)?'B':''),
  featured:m.featured===true
 }
}
function presetRegistered(x){
 const meta=state.settings?.presetMeta;
 return !!(x?.file&&meta&&typeof meta==='object'&&Object.prototype.hasOwnProperty.call(meta,x.file))
}
function smeta(x){
 const m=state.settings?.presetMeta?.[x.file]||{};
 return {
  name:String(m.name||''),
  enabled:presetRegistered(x)&&(m.enabled!==false),
  isNew:m.isNew===true,
  isReserved:m.isReserved===true,
  isReservable:m.isReservable===true,
  isNoEdit:m.isNoEdit===true,
  colorChangeAvailable:m.colorChangeAvailable===true,
  colorOnlyChangeAvailable:m.colorOnlyChangeAvailable===true,
  description:String(m.description||''),
  price:Math.max(0,Number(m.price||0)),
  priceVisible:m.priceVisible===true,
  priceNote:String(m.priceNote||''),
  showcaseKind:['preset','fixed'].includes(m.showcaseKind)?m.showcaseKind:'preset',
  featured:m.featured===true,
  pairChild:m.pairChild===true
 }
}
function presetColorGroups(){
 const raw=Array.isArray(state.settings?.presetColorGroups)?state.settings.presetColorGroups:[];
 return raw.map((g,gi)=>{
  const variants=(Array.isArray(g?.variants)?g.variants:[]).map((v,vi)=>({
   file:String(v?.file||''),
   name:String(v?.name||('색상 '+String(vi+1).padStart(2,'0')))
  })).filter(v=>v.file);
  const primaryFile=String(g?.primaryFile||variants[0]?.file||'');
  return {id:String(g?.id||('preset-color-group-'+gi)),category:String(g?.category||''),primaryFile,variants}
 }).filter(g=>g.primaryFile&&g.variants.length)
}
function presetColorGroupForFile(file){
 const f=String(file||'');
 return presetColorGroups().find(g=>g.primaryFile===f||g.variants.some(v=>v.file===f))||null
}
function presetColorGroupForPrimary(file){
 const f=String(file||'');
 return presetColorGroups().find(g=>g.primaryFile===f)||null
}
function presetIndexItem(file){
 return (Array.isArray(state.presetIndex)?state.presetIndex:[]).find(x=>x.file===file)||null
}
function presetVisibleVariants(primaryFile){
 const group=presetColorGroupForPrimary(primaryFile);
 if(!group)return [{file:String(primaryFile||''),name:'기본 색상'}];
 const existing=new Set((Array.isArray(state.presetIndex)?state.presetIndex:[]).map(x=>x.file));
 return group.variants.filter(v=>!existing.size||existing.has(v.file))
}
function collapsePresetProducts(items){
 const groups=presetColorGroups(),childToPrimary=new Map();
 groups.forEach(g=>g.variants.forEach(v=>{if(v.file!==g.primaryFile)childToPrimary.set(v.file,g.primaryFile)}));
 const seen=new Set();
 return (Array.isArray(items)?items:[]).filter(x=>{
  if(childToPrimary.has(x.file))return false;
  if(seen.has(x.file))return false;
  seen.add(x.file);return true
 })
}
function presetVariantSource(file){
 const x=presetIndexItem(file);
 return media(x?.demoSrc||x?.file||file)
}
function presetSelectedVariant(primaryFile){
 const variants=presetVisibleVariants(primaryFile);
 if(!variants.length)return {file:primaryFile,name:'기본 색상'};
 const selected=state.presetVariantSelection[primaryFile];
 return variants.find(v=>v.file===selected)||variants.find(v=>v.file===primaryFile)||variants[0]
}
let presetColorPopover=null;
function closePresetColorPopover(){
 if(presetColorPopover){presetColorPopover.remove();presetColorPopover=null}
 document.querySelectorAll('[data-preset-color-menu].is-open,[data-fixed-variant-menu].is-open').forEach(b=>b.classList.remove('is-open'))
}
function positionPresetColorPopover(button,pop){
 const r=button.getBoundingClientRect(),gap=7;
 pop.style.visibility='hidden';pop.style.display='block';
 const w=Math.min(220,Math.max(154,pop.offsetWidth||174)),h=Math.min(260,pop.offsetHeight||180);
 let left=r.right-w,top=r.bottom+gap;
 if(left<8)left=Math.min(innerWidth-w-8,r.left);
 if(left+w>innerWidth-8)left=Math.max(8,innerWidth-w-8);
 if(top+h>innerHeight-8)top=Math.max(8,r.top-h-gap);
 pop.style.left=Math.round(left)+'px';
 pop.style.top=Math.round(top)+'px';
 pop.style.maxWidth=Math.max(140,innerWidth-16)+'px';
 pop.style.maxHeight=Math.max(120,innerHeight-16)+'px';
 pop.style.visibility='visible'
}
function setPresetCardVariant(primaryFile,file){
 const variants=presetVisibleVariants(primaryFile);
 const variant=variants.find(v=>v.file===file);if(!variant)return;
 state.presetVariantSelection[primaryFile]=file;
 const card=document.querySelector('.v2-showcase-card[data-preset-product-file="'+CSS.escape(primaryFile)+'"]');
 const img=card?.querySelector('.v2-showcase-media>img');if(!img)return;
 const source=presetVariantSource(file);
 if(isAnimatedMediaUrl(source)){
  img.dataset.v2AnimatedSrc=source;
  img.dataset.v2GifActive='0';
  img.classList.add('is-gif-paused');
  img.setAttribute('src',PAUSED_MEDIA_SRC);
  manageAnimatedMedia(card);
  const r=img.getBoundingClientRect();
  if(r.bottom>=-280&&r.top<=innerHeight+280)restoreAnimatedMedia(img)
 }else{
  animatedMediaObserver?.unobserve?.(img);
  delete img.dataset.v2AnimatedSrc;delete img.dataset.v2GifManaged;delete img.dataset.v2GifActive;delete img.dataset.v2GifNear;
  img.classList.remove('is-gif-paused');
  img.setAttribute('src',source)
 }
 closePresetColorPopover()
}
function openPresetColorPopover(button){
 const primary=String(button.dataset.presetColorMenu||''),variants=presetVisibleVariants(primary);
 const wasOpen=button.classList.contains('is-open')&&!!presetColorPopover;
 closePresetColorPopover();
 if(wasOpen||variants.length<2)return;
 button.classList.add('is-open');
 const selected=presetSelectedVariant(primary);
 const pop=document.createElement('div');
 pop.className='v2-preset-color-popover';
 pop.setAttribute('role','menu');
 pop.innerHTML='<div class="v2-preset-color-popover-title">색상 선택</div><div class="v2-preset-color-options">'+variants.map(v=>{
  const source=presetVariantSource(v.file),active=v.file===selected.file;
  const thumb='<span class="v2-preset-color-thumb"><img src="'+esc(source)+'" alt="" loading="lazy" decoding="async" fetchpriority="low"></span>';
  return '<button type="button" class="v2-preset-color-option '+(active?'is-selected':'')+'" data-preset-color-choice="'+esc(v.file)+'" role="menuitemradio" aria-checked="'+(active?'true':'false')+'">'+
   thumb+
   '<span class="v2-preset-color-name">'+esc(v.name||'색상')+'</span>'+
   '<span class="v2-preset-color-check" aria-hidden="true">✓</span></button>'
 }).join('')+'</div>';
 document.body.appendChild(pop);presetColorPopover=pop;positionPresetColorPopover(button,pop);
 pop.querySelectorAll('[data-preset-color-choice]').forEach(b=>b.onclick=e=>{e.stopPropagation();setPresetCardVariant(primary,b.dataset.presetColorChoice)});
 requestAnimationFrame(()=>positionPresetColorPopover(button,pop))
}
function presetBadges(m){
 const out=[];
 if(m.isNew)out.push({label:'NEW',cls:'is-new'});
 if(m.isReserved)out.push({label:'예약중',cls:'is-reserved'});
 else if(m.isReservable)out.push({label:'예약가능',cls:'is-reservable'});
 if(m.isNoEdit)out.push({label:'수정불가',cls:'is-no-edit'});
 return out
}
function portfolioRankForSalesCategory(cat,ownCategories){
 const pc=state.settings?.portfolioCategories||[],key=layoutKey(cat);
 const exact=pc.findIndex(x=>x.id===cat.id);if(exact>=0)return exact;
 const logical=pc.findIndex(x=>layoutKey(x)===key);if(logical>=0)return logical;
 const own=(ownCategories||[]).findIndex(x=>x.id===cat.id);
 return 1000+(own<0?999:own)
}
function portfolioRankForPresetCategory(cat){return portfolioRankForSalesCategory(cat,state.settings?.presetCategories||[])}
function portfolioRankForFixedCategory(cat){return portfolioRankForSalesCategory(cat,state.settings?.fixedCategories||[])}
function profileTypeEnabled(){return state.settings?.profileTypeEnabled!==false}
function bannerTypeEnabled(){return state.settings?.bannerTypeEnabled!==false}
function typeEnabledForLayout(k){
 if(k==='profile')return profileTypeEnabled();
 return bannerIds.has(k)&&bannerTypeEnabled()
}
function portfolioTypeFor(x,k){
 const m=pmeta(x);
 return k==='profile'?(m.profileType||'A'):(m.bannerType||'B')
}
function typeGuideConfig(k){
 if(k==='profile'){
  const g=state.settings?.profileTypeGuide||{};
  return {
   kind:'profile',
   summary:'A / B 차이 보기',
   A:{title:String(g.A?.title||'기본'),description:String(g.A?.description||'기존 제작 방식의 기본 움짤프사 디자인')},
   B:{title:String(g.B?.title||'심플'),description:String(g.B?.description||'장식과 요소를 줄여 더 간결하게 구성한 움짤프사 디자인')}
  }
 }
 const g=state.settings?.bannerTypeGuide||{};
 return {
  kind:'banner',
  summary:'TYPE A / B 차이 보기',
  A:{title:String(g.A?.title||'심플형'),description:String(g.A?.description||'장식과 패턴이 적은 깔끔한 구성'),referenceImage:String(g.A?.referenceImage||'')},
  B:{title:String(g.B?.title||'기존 디자인형'),description:String(g.B?.description||'패턴과 장식이 더 풍부한 구성'),referenceImage:String(g.B?.referenceImage||'')}
 }
}
function isAnimatedMediaUrl(url){
 return /\.gif(?:$|[?#])/i.test(String(url||''))
}
function rememberAnimatedMediaRatio(img){
 if(!img||!img.naturalWidth||!img.naturalHeight)return;
 const holder=img.closest('.fixed-product-preview-media');
 if(holder&&!holder.style.aspectRatio)holder.style.aspectRatio=img.naturalWidth+'/'+img.naturalHeight
}
function pumpAnimatedMediaQueue(){
 while(animatedMediaActiveLoads<ANIMATED_MEDIA_LOAD_LIMIT&&animatedMediaQueue.length){
  const img=animatedMediaQueue.shift();
  if(!img||!img.isConnected||img.dataset.v2GifQueued!=='1'||img.dataset.v2GifNear==='0'){
   if(img)img.dataset.v2GifQueued='0';
   continue
  }
  const src=img.dataset.v2AnimatedSrc;
  if(!src){img.dataset.v2GifQueued='0';continue}
  img.dataset.v2GifQueued='0';
  img.dataset.v2GifLoading='1';
  img.dataset.v2GifActive='1';
  img.classList.remove('is-gif-paused');
  animatedMediaActiveLoads++;
  let done=false;
  const settle=()=>{
   if(done)return;
   done=true;
   animatedMediaActiveLoads=Math.max(0,animatedMediaActiveLoads-1);
   delete img.dataset.v2GifLoading;
   img.removeEventListener('load',settle);
   img.removeEventListener('error',settle);
   if(img.dataset.v2GifActive==='1')rememberAnimatedMediaRatio(img);
   pumpAnimatedMediaQueue()
  };
  img.addEventListener('load',settle);
  img.addEventListener('error',settle);
  if(img.getAttribute('src')!==src)img.setAttribute('src',src);
  else if(img.complete)settle()
 }
}
function restoreAnimatedMedia(img){
 const src=img?.dataset?.v2AnimatedSrc;
 if(!src||img.dataset.v2GifActive==='1'||img.dataset.v2GifLoading==='1'||img.dataset.v2GifQueued==='1')return;
 const timer=animatedMediaTimers.get(img);
 if(timer){clearTimeout(timer);animatedMediaTimers.delete(img)}
 img.dataset.v2GifQueued='1';
 animatedMediaQueue.push(img);
 pumpAnimatedMediaQueue()
}
function pauseAnimatedMedia(img){
 const src=img?.dataset?.v2AnimatedSrc;
 if(!src)return;
 if(img.dataset.v2GifQueued==='1')img.dataset.v2GifQueued='0';
 if(img.dataset.v2GifActive!=='1'&&img.dataset.v2GifLoading!=='1')return;
 rememberAnimatedMediaRatio(img);
 img.dataset.v2GifActive='0';
 img.classList.add('is-gif-paused');
 img.setAttribute('src',PAUSED_MEDIA_SRC)
}
function ensureAnimatedMediaObserver(){
 if(animatedMediaObserver||!('IntersectionObserver' in window))return animatedMediaObserver;
 animatedMediaObserver=new IntersectionObserver(entries=>{
  entries.forEach(entry=>{
   const img=entry.target;
   if(entry.isIntersecting){
    img.dataset.v2GifNear='1';
    restoreAnimatedMedia(img);
    return
   }
   img.dataset.v2GifNear='0';
   const old=animatedMediaTimers.get(img);
   if(old)clearTimeout(old);
   const timer=setTimeout(()=>{
    animatedMediaTimers.delete(img);
    if(img.isConnected&&img.dataset.v2GifNear!=='1')pauseAnimatedMedia(img)
   },700);
   animatedMediaTimers.set(img,timer)
  })
 },{root:null,rootMargin:SLOW_NETWORK?'80px 0px 80px 0px':'280px 0px 280px 0px',threshold:0});
 return animatedMediaObserver
}
function manageAnimatedMedia(root=document){
 const imgs=Array.from(root.querySelectorAll('img')).filter(img=>{
  const src=img.dataset.v2AnimatedSrc||img.getAttribute('src')||'';
  return isAnimatedMediaUrl(src)
 });
 if(!imgs.length)return;
 const observer=ensureAnimatedMediaObserver();
 imgs.forEach(img=>{
  if(!img.dataset.v2AnimatedSrc)img.dataset.v2AnimatedSrc=img.getAttribute('src')||'';
  if(img.dataset.v2GifManaged==='1')return;
  img.dataset.v2GifManaged='1';
  if(!img.dataset.v2GifActive){
   img.dataset.v2GifActive=img.getAttribute('src')===img.dataset.v2AnimatedSrc?'1':'0'
  }
  img.addEventListener('load',()=>{
   if(img.dataset.v2GifActive==='1')rememberAnimatedMediaRatio(img)
  });
  if(observer)observer.observe(img);
  else restoreAnimatedMedia(img)
 })
}
function bindPortfolioMediaFallbacks(root){
 if(!root)return;
 root.querySelectorAll('img[data-v2-fallback-src]').forEach(img=>{
  if(img.dataset.v2FallbackBound==='1')return;
  img.dataset.v2FallbackBound='1';
  img.addEventListener('error',()=>{
   if(img.dataset.v2FallbackTried==='1'){img.classList.add('is-media-error');return}
   const fallback=img.dataset.v2FallbackSrc;
   if(!fallback)return;
   img.dataset.v2FallbackTried='1';
   if(img.dataset.v2AnimatedSrc)img.dataset.v2AnimatedSrc=fallback;
   img.src=fallback
  })
 })
}
function itemCard(x,c,firstRow=false,firstImage=false){
 const k=layoutKey(c),type=typeEnabledForLayout(k)?portfolioTypeFor(x,k):'';
 const badgeLabel=type?(k==='profile'?type+' · '+String(typeGuideConfig(k)[type]?.title||type):'TYPE '+type):'';
 const badge=type?'<span class="v2-type-badge"><span class="v2-badge-label">'+esc(badgeLabel)+'</span></span>':'';
 const source=media(x.demoSrc||x.file),deferGif=k==='profile'&&isAnimatedMediaUrl(source);
 const imgSrc=deferGif?PAUSED_MEDIA_SRC:source;
 const gifAttrs=deferGif?' data-v2-animated-src="'+esc(source)+'" data-v2-gif-active="0" class="is-gif-paused"':'';
 return '<article class="v2-work-card '+(k==='profile'?'is-profile':'')+'"'+(x.__v2SplitSlot?' data-split-slot="'+x.__v2SplitSlot+'"':'')+'>'+
   '<div class="v2-media"><img src="'+esc(imgSrc)+'"'+gifAttrs+' data-v2-media-path="'+esc(x.demoSrc||x.file)+'" data-v2-fallback-src="'+esc(fallbackMedia(x.demoSrc||x.file))+'" alt="'+esc(x.alt||x.originalName||c.label)+'" loading="'+(!SLOW_NETWORK&&!deferGif&&firstRow?'eager':'lazy')+'" decoding="async" fetchpriority="'+(!SLOW_NETWORK&&!deferGif&&firstImage?'high':firstRow?'auto':'low')+'" draggable="false"></div>'+
   (badge?'<div class="v2-work-tags">'+badge+'</div>':'')+
  '</article>'
}
function presetCard(x){
 const m=smeta(x),c=(state.settings?.presetCategories||[]).find(v=>v.id===x.category)||{},profile=layoutKey(c)==='profile';
 const badges=[{label:'1인 한정',cls:'is-limited-sale'},...presetBadges(m)].map(b=>'<span class="v2-preset-badge '+b.cls+'"'+(b.style?' style="'+esc(b.style)+'"':'')+'><span class="v2-badge-label">'+esc(b.label)+'</span></span>').join('');
 const variants=presetVisibleVariants(x.file),selected=presetSelectedVariant(x.file),source=presetVariantSource(selected.file||x.file),deferGif=profile&&isAnimatedMediaUrl(source);
 const imgSrc=deferGif?PAUSED_MEDIA_SRC:source;
 const gifAttrs=deferGif?' data-v2-animated-src="'+esc(source)+'" data-v2-gif-active="0" class="is-gif-paused"':'';
 const colorButton=variants.length>1?'<button type="button" class="v2-preset-color-button" data-preset-color-menu="'+esc(x.file)+'" aria-label="색상 선택" aria-haspopup="menu"><svg viewBox="0 0 12 8" aria-hidden="true" focusable="false"><path d="M2 2.25 6 5.75l4-3.5"/></svg></button>':'';
 const price=m.price>0?m.price.toLocaleString('ko-KR')+'원':'가격 문의';
 return '<article class="v2-showcase-card '+(profile?'is-profile':'')+'" data-file="'+esc(x.file)+'" data-preset-product-file="'+esc(x.file)+'">'+
   '<div class="v2-showcase-media-wrap"><button type="button" class="v2-fixed-media-button" data-preset-detail-open="'+esc(x.file)+'" aria-label="'+esc(m.name||'프리셋')+' 상세보기"><span class="v2-showcase-media"><img src="'+esc(imgSrc)+'"'+gifAttrs+' alt="'+esc(m.name||'프리셋')+'" loading="lazy" decoding="async" fetchpriority="low" draggable="false"></span></button>'+colorButton+'</div>'+
   '<div class="v2-showcase-name-row"><button type="button" class="v2-showcase-name-button" data-preset-detail-open="'+esc(x.file)+'">'+esc(m.name||'이름 없음')+'</button></div>'+
   '<div class="v2-preset-badges">'+badges+'</div>'+
   (m.priceVisible?'<span class="v2-unified-price">'+esc(price)+'</span>':'')+
   (m.colorChangeAvailable&&!m.isNoEdit?'<span class="v2-editable-note">수정가능</span>':'')+
   (m.colorOnlyChangeAvailable&&!m.isNoEdit?'<span class="v2-editable-note">색상만 수정가능</span>':'')+
  '</article>'
}
function pagination(catId,total,page){
 if(total<=1)return'';
 const maxDots=state.mobile?9:26;
 const start=Math.max(1,Math.min(total-maxDots+1,page-Math.floor(maxDots/2)));
 const stop=Math.min(total,start+maxDots-1);
 let html='<nav class="v2-pagination" aria-label="페이지 이동">'+
   '<button class="v2-page-arrow" type="button" aria-label="이전 페이지" data-v2-page="'+catId+':prev" '+(page<=1?'disabled':'')+'>‹</button>'+
   '<div class="v2-page-dots" aria-label="페이지 선택">';
 for(let i=start;i<=stop;i++)html+='<button class="v2-page-dot '+(i===page?'is-active':'')+'" type="button" data-v2-page="'+catId+':'+i+'" aria-label="'+i+'페이지" aria-current="'+(i===page?'page':'false')+'" title="'+i+'페이지"></button>';
 return html+'</div><span class="v2-page-counter">'+page+' / '+total+'</span>'+
  '<button class="v2-page-arrow" type="button" aria-label="다음 페이지" data-v2-page="'+catId+':next" '+(page>=total?'disabled':'')+'>›</button></nav>'
}
function mixAB(items,k){
 const a=items.filter(x=>portfolioTypeFor(x,k)==='A');
 const b=items.filter(x=>portfolioTypeFor(x,k)==='B');
 if(!a.length||!b.length)return items;
 const out=[];let i=0,j=0;
 while(i<a.length||j<b.length){
  if(i<a.length)out.push(a[i++]);
  if(j<b.length)out.push(b[j++])
 }
 return out
}
function guideHtml(cat){
 const k=layoutKey(cat);
 if(!typeEnabledForLayout(k))return'';
 const g=typeGuideConfig(k);
 return '<details class="v2-type-guide '+(g.kind==='profile'?'is-profile-type-guide':'')+'"><summary>'+esc(g.summary)+'</summary><div class="v2-type-guide-grid">'+
  ['A','B'].map(t=>{
   const x=g[t]||{},image=x.referenceImage||'';
   return '<div class="v2-type-guide-item">'+
    (image?'<img src="'+esc(media(image))+'" alt="'+(g.kind==='profile'?'움짤프사 ':'TYPE ')+t+' 참고 이미지" loading="lazy" decoding="async">':'')+
    '<div><strong>'+(g.kind==='profile'?'움짤프사 ':'TYPE ')+t+' · '+esc(x.title||t)+'</strong><p>'+esc(x.description||'')+'</p></div></div>'
  }).join('')+'</div></details>'
}

function imageSizeFor(x){
 if(x.__v2NaturalWidth&&x.__v2NaturalHeight)return Promise.resolve([x.__v2NaturalWidth,x.__v2NaturalHeight]);
 return new Promise(resolve=>{
  const im=new Image();
  const done=(w,h)=>{x.__v2NaturalWidth=w||0;x.__v2NaturalHeight=h||0;resolve([x.__v2NaturalWidth,x.__v2NaturalHeight])};
  im.onload=()=>done(im.naturalWidth,im.naturalHeight);
  im.onerror=()=>done(0,0);
  im.src=media(x.demoSrc||x.file)
 })
}
async function preclassifyBottomSplit(items){
 await Promise.all(items.map(async x=>{
  const [w,h]=await imageSizeFor(x);
  x.__v2SplitSlot=w===720&&h===450?'three':w===1440&&h===450?'six':(w&&h?(w/h>2.4?'six':'three'):'other')
 }));
 return items
}
function splitCardLabel(card,slot){
 if(!card)return;
 card.classList.remove('is-three-split','is-six-split','is-split-other');
 if(slot==='three')card.classList.add('is-three-split');
 else if(slot==='six')card.classList.add('is-six-split');
 else card.classList.add('is-split-other');
}
function arrangeSplit(root){
 const cards=qsa('.v2-work-card',root);
 if(!cards.length)return;
 const place=rows=>{
  const units=[];
  const threes=rows.filter(x=>(x.slot||'other')==='three');
  const rest=rows.filter(x=>(x.slot||'other')!=='three');
  for(let i=0;i<threes.length;i+=2){
   const pair=document.createElement('div');
   pair.className='v2-split-pair';
   const first=threes[i],second=threes[i+1];
   splitCardLabel(first.card,'three');
   pair.appendChild(first.card);
   if(second){
    splitCardLabel(second.card,'three');
    pair.appendChild(second.card)
   }else{
    const empty=document.createElement('div');
    empty.className='v2-split-half-empty';
    empty.setAttribute('aria-hidden','true');
    pair.appendChild(empty)
   }
   units.push(pair)
  }
  rest.forEach(row=>{
   splitCardLabel(row.card,row.slot||'other');
   units.push(row.card)
  });
  root.replaceChildren(...units)
 };
 const known=cards.map(card=>({card,slot:card.dataset.splitSlot||''}));
 if(known.every(x=>x.slot)){place(known);return}
 let loaded=0;
 const rows=cards.map(card=>({card,slot:card.dataset.splitSlot||''}));
 rows.forEach((row,index)=>{
  if(row.slot){if(++loaded===rows.length)place(rows);return}
  const img=row.card.querySelector('img');
  const done=()=>{
   const w=img?.naturalWidth||0,h=img?.naturalHeight||0;
   row.slot=w===720&&h===450?'three':w===1440&&h===450?'six':(w&&h?(w/h>2.4?'six':'three'):'other');
   row.card.dataset.splitSlot=row.slot;
   if(++loaded===rows.length)place(rows)
  };
  if(img?.complete&&img.naturalWidth)done();
  else if(img)img.addEventListener('load',done,{once:true});
  else done()
 })
}
async function loadRemotePortfolioPage(data){
 const cfg=catConfig(data.cat),res=await fetchPortfolioPage(data.cat.id,data.page||1,cfg.perPage,data.filter||'ALL');
 data.items=portfolioNewestFirst(res.items||[]).filter(x=>pmeta(x).enabled);
 data.total=Number(res.total||data.items.length);
 data.totalPages=Math.max(1,Number(res.totalPages||1));
 data.availableFilters=Array.isArray(res.availableFilters)?res.availableFilters:[];
 return data
}
async function renderPortfolioCategory(id,scroll,loadRemote=true){
 const data=state.portfolio.get(id);if(!data)return;
 const {cat}=data,k=layoutKey(cat),cfg=catConfig(cat);
 const groupedSection=['bottom-split','bottom-three','bottom-banner'].includes(k)||['4cutframe','4cutframe-small'].includes(id);
 const sectionHeading=(controls='')=>groupedSection?'<div class="v2-cat-head v2-bottom-heading"><h3>'+esc(cat.displayLabel||cat.label)+'</h3>'+controls+'</div>':controls?'<div class="v2-cat-head v2-filter-only">'+controls+'</div>':'';
 const sec=document.querySelector('[data-v2-cat="'+CSS.escape(id)+'"]');if(!sec)return;
 sec.dataset.v2Hydrated='1';
 sec.classList.remove('is-pending');
 portfolioHydrationObserver?.unobserve?.(sec);
 const typeOn=typeEnabledForLayout(k);
 if(!typeOn&&data.filter!=='ALL'){data.filter='ALL';data.page=1}
 if(data.remote&&loadRemote){
  sec.setAttribute('aria-busy','true');
  try{
   await loadRemotePortfolioPage(data)
  }catch(e){
   sec.innerHTML='<div class="v2-load-failed"><p>네트워크가 느려 작품을 불러오지 못했습니다.</p><div class="v2-load-failed-actions"><button type="button" data-v2-retry="'+esc(id)+'">다시 불러오기</button></div></div>';
   sec.removeAttribute('aria-busy');
   sec.querySelector('[data-v2-retry]')?.addEventListener('click',()=>{
    sec.innerHTML='<p class="v2-loading">작품을 다시 불러오는 중…</p>';
    data.remote=true;
    renderPortfolioCategory(id,false,true)
   },{once:true});
   return
  }
 }
 let items,pages,filterValues;
 if(data.remote){
  items=data.items||[];
  pages=Math.max(1,Number(data.totalPages||1));
  filterValues=typeOn?['ALL',...(data.availableFilters||[]).filter(v=>v==='A'||v==='B')]:[];
 }else{
  items=(data.items||[]).filter(x=>pmeta(x).enabled);
  if(typeOn&&(data.filter==='A'||data.filter==='B'))items=items.filter(x=>portfolioTypeFor(x,k)===data.filter);
  const presentTypes=typeOn?['A','B'].filter(t=>(data.items||[]).some(x=>portfolioTypeFor(x,k)===t)):[];
  filterValues=typeOn?['ALL',...presentTypes]:[];
  pages=Math.max(1,Math.ceil(items.length/cfg.perPage));
  data.page=Math.min(Math.max(1,data.page||1),pages);
  items=items.slice((data.page-1)*cfg.perPage,data.page*cfg.perPage)
 }
 if(typeOn&&data.filter!=='ALL'&&!filterValues.includes(data.filter)){data.filter='ALL';data.page=1;return renderPortfolioCategory(id,false,data.remote)}
 if((data.filter||'ALL')==='ALL'&&Number(data.total??items.length)===0){
  sec.hidden=cat.showEmpty!==true;
  sec.innerHTML=cat.showEmpty===true?sectionHeading()+'<p class="v2-loading">'+esc(cat.emptyText||'현재 포트폴리오 준비 중입니다!')+'</p>':'';
  sec.removeAttribute('aria-busy');
  refreshVisiblePortfolioCategoryEdges();
  sendDetailedSectionMap();requestHeight();
  return
 }
 data.page=Math.min(Math.max(1,data.page||1),pages);
 if(k==='bottom-split'||k==='bottom-three')items=items.map(x=>({...x,__v2SplitSlot:k==='bottom-three'?'three':'six'}));
 const guide=typeGuideConfig(k);
 const typeButtonLabel=v=>v==='ALL'?'전체':(k==='profile'?'움짤프사 '+v+' · '+String(guide[v]?.title||v):'TYPE '+v+' · '+String(guide[v]?.title||v));
 const controls=typeOn?'<div class="v2-type-filter">'+filterValues.map(v=>'<button type="button" data-v2-filter="'+id+':'+v+'" class="'+((data.filter||'ALL')===v?'is-active':'')+'">'+esc(typeButtonLabel(v))+'</button>').join('')+'</div>':'';
 sec.hidden=false;
 const frameRatio=k==='four-cut-small'?';--v2-frame-ratio:'+Math.max(1,Number(cat.displayWidth)||1200)+' / '+Math.max(1,Number(cat.displayHeight)||4000):'';
 const heading=sectionHeading(controls);
 sec.innerHTML=heading+guideHtml(cat)+
  '<div class="v2-cat-grid v2-layout-'+k+' '+(k==='bottom-split'?'is-bottom-split':'')+'" style="--v2-cols:'+cfg.columns+frameRatio+'">'+items.map((x,i)=>itemCard(x,cat,i<cfg.columns,i===0)).join('')+'</div>'+
  pagination(id,pages,data.page);
 const grid=sec.querySelector('.v2-cat-grid');if(grid&&(k==='bottom-split'||k==='bottom-three')){grid.classList.remove('is-bottom-split');grid.classList.add('v2-size-separated');grid.querySelectorAll('.v2-work-card').forEach(card=>splitCardLabel(card,k==='bottom-three'?'three':'six'))}
 bindPortfolioMediaFallbacks(sec);
 sec.querySelectorAll('[data-v2-filter]').forEach(b=>b.onclick=async()=>{
  const [,f]=b.dataset.v2Filter.split(':');data.filter=f;data.page=1;
  await renderPortfolioCategory(id,true,true);announceActive('portfolio:'+id+':'+f);refreshPortfolioSnapshot()
 });
 sec.querySelectorAll('[data-v2-page]').forEach(b=>b.onclick=async()=>{
  const token=b.dataset.v2Page.split(':').pop();
  data.page=token==='prev'?data.page-1:token==='next'?data.page+1:Number(token);
  await renderPortfolioCategory(id,false,true);refreshPortfolioSnapshot()
 });
 sec.querySelectorAll('img').forEach(img=>{if(!img.complete)img.addEventListener('load',requestHeight,{once:true})});
 manageAnimatedMedia(sec);
 sec.removeAttribute('aria-busy');
 refreshVisiblePortfolioCategoryEdges();
 sendDetailedSectionMap();requestHeight();
 if(scroll&&!sec.closest('#portfolioAllSections'))scrollToElement(sec)
}
function refreshVisiblePortfolioCategoryEdges(){
 const sections=qsa('.v2-portfolio-category');
 sections.forEach(x=>x.classList.remove('is-first-visible'));
 const first=sections.find(x=>!x.hidden);
 if(first)first.classList.add('is-first-visible')
}
let selectedPortfolioGroup='',portfolioGroups=[],portfolioRenderVersion=0;
let portfolioSnapshotAt=0,portfolioSnapshotSignature='',portfolioRefreshPromise=null,portfolioRefreshAttemptAt=0;
const PORTFOLIO_RECHECK_MS=30000;
const publicGroupOrder=[['profile','움짤프사'],['top-banner','상단배너'],['floating-banner','플로팅배너'],['bottom','하단배너'],['signature','시그풍'],['4cutframe','인생네컷'],['cheki','체키틀']];
function logicalPublicPortfolioId(x){const id=String(x?.category||'');return /^profile(?:-|$)/.test(id)?'profile':id==='bottom-split'&&Number(x.width)===720&&Number(x.height)===450?'bottom-three':id}
function groupForPortfolioId(id){return ['bottom-split','bottom-three','bottom-banner'].includes(id)?'bottom':['4cutframe','4cutframe-small'].includes(id)?'4cutframe':/^profile(?:-|$)/.test(id)?'profile':id}
function drawPortfolioMenu(){
 const el=$('#portfolioCategoryMenu');if(!el)return;
 el.innerHTML=portfolioGroups.map(x=>'<button type="button" data-portfolio-group="'+esc(x.id)+'" aria-pressed="'+String(x.id===selectedPortfolioGroup)+'" class="'+(x.id===selectedPortfolioGroup?'is-active':'')+'">'+esc(x.label)+'</button>').join('');
 el.querySelectorAll('button').forEach(b=>b.onclick=()=>{selectPortfolioGroup(b.dataset.portfolioGroup,true);refreshPortfolioSnapshot()})
}
async function selectPortfolioGroup(id,explicit=false,filter='ALL',preservePages=false){
 const group=portfolioGroups.find(x=>x.id===id);if(!group)return;
 const root=$('#portfolioAllSections');if(!root)return;
 selectedPortfolioGroup=id;drawPortfolioMenu();
 const version=++portfolioRenderVersion;
 if(!preservePages)state.portfolio.forEach(d=>{d.page=1;d.filter='ALL'});
 root.innerHTML=group.ids.map(cid=>'<section class="v2-portfolio-category" data-v2-cat="'+esc(cid)+'" id="portfolio-'+esc(cid)+'"><p class="v2-loading">작품을 불러오는 중…</p></section>').join('');
 const load=async()=>{
  if(version!==portfolioRenderVersion)return;
  await Promise.all(group.ids.map(cid=>{const d=state.portfolio.get(cid);if(d&&['A','B'].includes(filter)&&typeEnabledForLayout(layoutKey(d.cat)))d.filter=filter;return renderPortfolioCategory(cid,false,false)}));
  if(version===portfolioRenderVersion){sendDetailedSectionMap();requestHeight()}
 };
 if(SLOW_NETWORK&&!explicit){root.innerHTML='<div class="v2-load-failed"><p>저속 인터넷 환경에서는 작품 이미지를 자동으로 불러오지 않습니다.</p><button type="button" class="v2-group-load">이 카테고리 불러오기</button></div>';root.querySelector('button').onclick=()=>selectPortfolioGroup(id,true,filter)}
 else await load();
 announceActive('portfolio')
}
function applyPortfolioSnapshot(live,index){
 const previous=state.portfolio;
 state.portfolioIndex=index;
 if(Array.isArray(live?.categories))state.settings={...state.settings,portfolioCategories:live.categories,portfolioMeta:live.portfolioMeta||{}};
 state.portfolio=new Map();
 const cats=(state.settings?.portfolioCategories||[]).filter(c=>c.enabled!==false&&!c.hiddenLegacy);
 for(const cat of cats){
  const items=index.filter(x=>logicalPublicPortfolioId(x)===cat.id);
  if(!items.length&&cat.showEmpty!==true)continue;
  const labels={'bottom-split':'6분할','bottom-three':'3분할','bottom-banner':'1칸'};
  const old=previous.get(cat.id);
  state.portfolio.set(cat.id,{cat:{...cat,displayLabel:labels[cat.id]||cat.label},items,page:old?.page||1,filter:old?.filter||'ALL',remote:false})
 }
 const bottomIds=['bottom-split','bottom-three','bottom-banner'].filter(id=>state.portfolio.has(id));
 const fourCutIds=['4cutframe','4cutframe-small'].filter(id=>state.portfolio.has(id));
 portfolioGroups=publicGroupOrder.map(([id,label])=>({id,label,ids:id==='bottom'?bottomIds:id==='4cutframe'?fourCutIds:state.portfolio.has(id)?[id]:[]})).filter(x=>x.ids.length);
 for(const [id,d] of state.portfolio)if(!portfolioGroups.some(x=>x.ids.includes(id)))portfolioGroups.push({id,label:d.cat.label,ids:[id]});
}
function refreshPortfolioSnapshot(force=false){
 if(portfolioRefreshPromise)return portfolioRefreshPromise;
 const now=Date.now();
 if(!force&&(now-portfolioSnapshotAt<PORTFOLIO_RECHECK_MS||now-portfolioRefreshAttemptAt<10000))return Promise.resolve(false);
 portfolioRefreshAttemptAt=now;
 portfolioRefreshPromise=(async()=>{
  const root=$('#portfolioAllSections'),menu=$('#portfolioCategoryMenu');
  if(!root||!menu)return false;
  try{
   const live=await api('/api/public/portfolio-index?format=gallery&fresh='+Date.now());
   const index=Array.isArray(live)?live:live?.items;
   if(!Array.isArray(index))throw Error('Invalid portfolio index');
   const signature=JSON.stringify([index,live?.categories||null,live?.portfolioMeta||null]);
   const initial=!portfolioSnapshotAt;
   portfolioSnapshotAt=Date.now();
   if(signature===portfolioSnapshotSignature)return false;
   const active=selectedPortfolioGroup;
   const oldGroup=portfolioGroups.find(x=>x.id===active);
   const fingerprint=group=>JSON.stringify((group?.ids||[]).map(id=>{const d=state.portfolio.get(id);return [d?.cat,d?.items,(d?.items||[]).map(x=>state.settings?.portfolioMeta?.[x.file]||{})]}));
   const before=fingerprint(oldGroup);
   applyPortfolioSnapshot(live,index);portfolioSnapshotSignature=signature;
   if(!portfolioGroups.length){
    selectedPortfolioGroup='';menu.innerHTML='';root.innerHTML='<p class="v2-loading">현재 공개된 포트폴리오가 없습니다.</p>';
    sendDetailedSectionMap();requestHeight();announceNavData();return true
   }
   const next=portfolioGroups.find(x=>x.id===active)||portfolioGroups[0];
   const explicit=!initial&&!root.querySelector('.v2-group-load');
   if(initial||next.id!==active||before!==fingerprint(next))await selectPortfolioGroup(next.id,explicit,'ALL',!initial&&next.id===active);
   else drawPortfolioMenu();
   announceNavData();return true
  }catch(e){
   // A failed refresh must not replace the current session's confirmed list with a stale disk snapshot.
   if(!portfolioSnapshotAt){
    menu.innerHTML='';root.innerHTML='<div class="v2-load-failed"><p>최신 포트폴리오를 불러오지 못했습니다.</p><button type="button" class="v2-group-load">다시 불러오기</button></div>';
    root.querySelector('button').onclick=()=>refreshPortfolioSnapshot(true);requestHeight()
   }
   return false
  }
 })().finally(()=>{portfolioRefreshPromise=null});
 return portfolioRefreshPromise
}
async function renderPortfolio(){
 const root=$('#portfolioAllSections');if(!root)return;
 const section=$('#portfolioAllSectionV2');if(section)section.hidden=false;
 let menu=$('#portfolioCategoryMenu');if(!menu){menu=document.createElement('nav');menu.id='portfolioCategoryMenu';menu.className='v2-portfolio-menu';menu.setAttribute('aria-label','포트폴리오 카테고리');root.before(menu)}
 if(!portfolioSnapshotAt){root.innerHTML='<p class="v2-loading">최신 포트폴리오를 불러오는 중…</p>';return refreshPortfolioSnapshot(true)}
 if(selectedPortfolioGroup)await selectPortfolioGroup(selectedPortfolioGroup,!root.querySelector('.v2-group-load'));
 refreshPortfolioSnapshot()
}

async function fetchSharedPresetItems(){
 if(!presetSourcePromise){
  const cats=[...(state.settings?.presetCategories||[]).filter(c=>c.enabled!==false),...(state.settings?.fixedEnabled!==false?(state.settings?.fixedCategories||[]).filter(c=>c.enabled!==false):[])];
  const ids=[...new Set(cats.map(c=>String(c.id||'')).filter(Boolean))];
  presetSourcePromise=Promise.all(ids.map(id=>fetchAll('preset',id).catch(()=>[]))).then(batches=>{
   const seen=new Set();return batches.flat().filter(x=>{
    if(!x.file||seen.has(x.file))return false;seen.add(x.file);return true
   })
  }).catch(e=>{presetSourcePromise=null;throw e})
 }
 return presetSourcePromise
}
function portfolioCategoryForFixed(cat){
 const list=state.settings?.portfolioCategories||[],key=layoutKey(cat);
 return list.find(x=>x.id===cat.id)||list.find(x=>layoutKey(x)===key)||null
}
function fixedPreviewDisplayConfig(categoryId){
 const cat=(state.settings?.fixedCategories||[]).find(c=>c.id===categoryId)||{id:categoryId,label:categoryId};
 const source=portfolioCategoryForFixed(cat),key=layoutKey(cat);
 const fallback={profile:[1,1],'top-banner':[2320,338],'floating-banner':[80,209],'bottom-banner':[720,150],'bottom-split':[1440,450],'four-cut':[1200,1600]}[key]||null;
 const width=Math.max(1,Number(source?.displayWidth||source?.uploadWidth||fallback?.[0]||1));
 const height=Math.max(1,Number(source?.displayHeight||source?.uploadHeight||fallback?.[1]||1));
 return {key,width,height,known:!!source||!!fallback}
}
function normalizePublicFixedOption(x){
 return {label:String(x?.label||''),detail:String(x?.detail||''),choices:Array.isArray(x?.choices)?x.choices.map(v=>String(v)).filter(Boolean):[]}
}
function normalizePublicFixedPreview(x){
 return {file:String(x?.file||''),category:String(x?.category||'profile'),name:String(x?.name||''),description:String(x?.description||''),enabled:x?.enabled!==false}
}
function normalizePublicFixedProduct(x){
 return {
  id:String(x?.id||''),
  name:String(x?.name||'고정틀'),
  description:String(x?.description||''),
  enabled:x?.enabled!==false,
  pcColumns:Math.max(1,Math.min(8,Number(x?.pcColumns||5))),
  mobileColumns:Math.max(1,Math.min(4,Number(x?.mobileColumns||2))),
  showPreviewNames:x?.showPreviewNames!==false,
  changeableOptions:(Array.isArray(x?.changeableOptions)?x.changeableOptions:[]).map(normalizePublicFixedOption).filter(o=>o.label),
  fixedOptions:(Array.isArray(x?.fixedOptions)?x.fixedOptions:[]).map(normalizePublicFixedOption).filter(o=>o.label),
  note:String(x?.note||x?.changeableOptions?.[0]?.label||x?.fixedOptions?.[0]?.label||''),
  price:Math.max(0,Number(x?.price||0)),
  priceVisible:x?.priceVisible!==false,
  priceNote:String(x?.priceNote||''),
  priceScope:String(x?.priceScope||''),
  inquiryFields:(Array.isArray(x?.inquiryFields)?x.inquiryFields:[]).map(v=>({
   id:String(v?.id||'field'),
   label:String(v?.label||'항목'),
   type:String(v?.type||'text'),
   required:v?.required===true,
   enabled:v?.enabled!==false,
   placeholder:String(v?.placeholder||''),
   help:String(v?.help||''),
   conditionKey:String(v?.conditionKey||''),
   conditionValue:String(v?.conditionValue||''),
   options:Array.isArray(v?.options)?v.options.map(o=>typeof o==='object'?{label:String(o.label??o.value??''),value:String(o.value??o.label??'')}:String(o)):[]
  })).filter(v=>v.enabled!==false),
  previews:(Array.isArray(x?.previews)?x.previews:[]).map(normalizePublicFixedPreview).filter(v=>v.file&&v.enabled!==false)
 }
}
async function publicFixedProducts(){
 const hasProductSchema=Array.isArray(state.settings?.fixedProducts);
 const configured=(hasProductSchema?state.settings.fixedProducts:[]).map(normalizePublicFixedProduct);
 if(hasProductSchema)return configured.filter(p=>p.enabled&&p.previews.length);
 const used=new Set(configured.flatMap(p=>p.previews.map(v=>v.file)));
 let legacy=[];
 try{
  const source=await fetchSharedPresetItems();
  legacy=applyOrder(source,state.settings?.presetOrder).filter(x=>{
   const m=smeta(x);return presetRegistered(x)&&m.enabled&&m.showcaseKind==='fixed'&&!m.pairChild&&!used.has(x.file)
  }).map(x=>{
   const raw=state.settings?.presetMeta?.[x.file]||{};
   return normalizePublicFixedProduct({
    id:'legacy:'+x.file,
    name:smeta(x).name||'기존 고정틀',
    description:String(raw.fixedDescription||''),
    enabled:smeta(x).enabled,
    pcColumns:5,mobileColumns:2,showPreviewNames:true,
    price:Number(raw.fixedPrice||0),priceVisible:true,
    previews:[{file:x.file,category:String(raw.fixedPreviewCategory||x.category||'profile'),name:smeta(x).name||'디자인 01',description:String(raw.description||''),enabled:true}]
   })
  })
 }catch{}
 return [...configured,...legacy].filter(p=>p.enabled&&p.previews.length)
}
function fixedOptionPublicHtml(title,items,kind){
 const rows=(Array.isArray(items)?items:[]).map(o=>({
  label:String(o?.label||'').trim(),
  detail:String(o?.detail||'').trim()
 })).filter(o=>o.label);
 if(!rows.length)return'';
 return '<section class="fixed-product-option-group '+kind+'">'+
  '<span class="fixed-product-option-heading">'+esc(title)+'</span>'+
  '<div class="fixed-product-option-summary">'+rows.map(o=>
   '<span class="fixed-product-option-summary-item"><span class="fixed-product-option-label">'+esc(o.label)+'</span>'+
   (o.detail?'<span class="fixed-product-option-detail"><i aria-hidden="true">│</i>'+esc(o.detail)+'</span>':'')+
   '</span>'
  ).join('<i class="fixed-product-option-separator" aria-hidden="true">·</i>')+'</div>'+
 '</section>'
}
function fixedPreviewPublicHtml(v,p){
 const cfg=fixedPreviewDisplayConfig(v.category),source=media(v.file),deferGif=cfg.key==='profile'&&isAnimatedMediaUrl(source);
 const imgSrc=deferGif?PAUSED_MEDIA_SRC:source;
 const gifAttrs=deferGif?' data-v2-animated-src="'+esc(source)+'" data-v2-gif-active="0" class="is-gif-paused"':'';
 const caption=(p.showPreviewNames&&v.name)||v.description
  ? '<figcaption>'+(p.showPreviewNames&&v.name?'<strong>'+esc(v.name)+'</strong>':'')+(v.description?'<p>'+esc(v.description)+'</p>':'')+'</figcaption>'
  : '';
 return '<figure class="fixed-product-preview fixed-preview-layout-'+esc(cfg.key)+'">'+
  '<div class="fixed-product-preview-media"><img src="'+esc(imgSrc)+'"'+gifAttrs+' alt="'+esc(v.name||p.name)+'" loading="lazy" decoding="async" fetchpriority="low" draggable="false"></div>'+
  caption+
 '</figure>'
}
function fixedSelectedPreview(productId){
 const p=(state.showcase.fixed||[]).find(x=>String(x.id)===String(productId));
 const previews=(p?.previews||[]).filter(v=>v.enabled!==false);
 if(!previews.length)return null;
 const selected=state.fixedVariantSelection[String(productId)];
 return previews.find(v=>v.file===selected)||previews[0]
}
function applyManagedShowcaseImage(card,img,source){
 if(!img||!card)return;
 if(isAnimatedMediaUrl(source)){
  animatedMediaObserver?.unobserve?.(img);
  delete img.dataset.v2GifManaged;delete img.dataset.v2GifNear;delete img.dataset.v2GifQueued;delete img.dataset.v2GifLoading;
  img.dataset.v2AnimatedSrc=source;
  img.dataset.v2GifActive='0';
  img.classList.add('is-gif-paused');
  img.setAttribute('src',PAUSED_MEDIA_SRC);
  manageAnimatedMedia(card);
  const r=img.getBoundingClientRect();
  if(r.bottom>=-280&&r.top<=innerHeight+280)restoreAnimatedMedia(img)
 }else{
  animatedMediaObserver?.unobserve?.(img);
  delete img.dataset.v2AnimatedSrc;delete img.dataset.v2GifManaged;delete img.dataset.v2GifActive;delete img.dataset.v2GifNear;delete img.dataset.v2GifQueued;delete img.dataset.v2GifLoading;
  img.classList.remove('is-gif-paused');
  img.setAttribute('src',source)
 }
}
function setFixedCardVariant(productId,file){
 const p=(state.showcase.fixed||[]).find(x=>String(x.id)===String(productId));if(!p)return;
 const preview=(p.previews||[]).find(v=>v.enabled!==false&&v.file===file);if(!preview)return;
 state.fixedVariantSelection[String(productId)]=file;
 const card=document.querySelector('.v2-fixed-showcase-card[data-fixed-product-id="'+CSS.escape(String(productId))+'"]');
 const img=card?.querySelector('.v2-showcase-media>img');if(!img)return;
 applyManagedShowcaseImage(card,img,media(preview.file));
 closePresetColorPopover()
}
function openFixedVariantPopover(button){
 const productId=String(button.dataset.fixedVariantMenu||'');
 const p=(state.showcase.fixed||[]).find(x=>String(x.id)===productId);
 const variants=(p?.previews||[]).filter(v=>v.enabled!==false);
 const wasOpen=button.classList.contains('is-open')&&!!presetColorPopover;
 closePresetColorPopover();
 if(wasOpen||variants.length<2)return;
 button.classList.add('is-open');
 const selected=fixedSelectedPreview(productId);
 const pop=document.createElement('div');
 pop.className='v2-preset-color-popover';
 pop.setAttribute('role','menu');
 pop.innerHTML='<div class="v2-preset-color-popover-title">디자인 선택</div><div class="v2-preset-color-options">'+variants.map(v=>{
  const source=media(v.file),active=v.file===selected?.file;
  const thumb='<span class="v2-preset-color-thumb"><img src="'+esc(source)+'" alt="" loading="lazy" decoding="async" fetchpriority="low"></span>';
  return '<button type="button" class="v2-preset-color-option '+(active?'is-selected':'')+'" data-fixed-variant-choice="'+esc(v.file)+'" role="menuitemradio" aria-checked="'+(active?'true':'false')+'">'+
   thumb+
   '<span class="v2-preset-color-name">'+esc(v.name||'디자인')+'</span>'+
   '<span class="v2-preset-color-check" aria-hidden="true">✓</span></button>'
 }).join('')+'</div>';
 document.body.appendChild(pop);presetColorPopover=pop;positionPresetColorPopover(button,pop);
 pop.querySelectorAll('[data-fixed-variant-choice]').forEach(b=>b.onclick=e=>{e.stopPropagation();setFixedCardVariant(productId,b.dataset.fixedVariantChoice)});
 requestAnimationFrame(()=>positionPresetColorPopover(button,pop))
}
function detailPopupAnchor(trigger){
 const target=trigger?.closest?.('.v2-showcase-card')||trigger;
 const r=target?.getBoundingClientRect?.();
 const scrollY=window.scrollY||document.documentElement.scrollTop||0;
 return {
  centerY:r?scrollY+r.top+(r.height/2):scrollY+(innerHeight/2),
  documentHeight:Math.max(document.documentElement.scrollHeight||0,document.body?.scrollHeight||0,innerHeight||0)
 }
}
function positionDetailPopup(modal,anchorData){
 const dialog=modal?.querySelector?.('.v2-fixed-detail-dialog');if(!modal||!dialog)return;
 const data=anchorData||detailPopupAnchor(null);
 modal.classList.add('is-anchored');
 modal.style.top='0px';modal.style.left='0px';modal.style.right='0px';
 dialog.style.left='50%';dialog.style.transform='translateX(-50%)';
 requestAnimationFrame(()=>{
  if(!modal.isConnected||!dialog.isConnected)return;
  const h=Math.max(1,dialog.offsetHeight||dialog.getBoundingClientRect().height||1);
  const offset=Math.min(96,Math.max(52,h*.12));
  const top=Math.max(16,data.centerY-offset);
  const overlayHeight=Math.max(data.documentHeight,top+h+24);
  modal.style.height=Math.ceil(overlayHeight)+'px';
  modal.style.minHeight=Math.ceil(overlayHeight)+'px';
  dialog.style.top=Math.round(top)+'px';
  requestHeight()
 })
}
let presetDetailModal=null;
function closePresetDetailModal(){
 if(presetDetailModal){presetDetailModal.remove();presetDetailModal=null}
 if(!fixedDetailModal)document.body.classList.remove('v2-fixed-detail-open');
 requestHeight()
}
function presetPreviewPublicHtml(v,x){
 const cat=(state.settings?.presetCategories||[]).find(c=>c.id===x.category)||{id:x.category,label:x.category};
 const key=layoutKey(cat),source=presetVariantSource(v.file),deferGif=key==='profile'&&isAnimatedMediaUrl(source);
 const imgSrc=deferGif?PAUSED_MEDIA_SRC:source;
 const gifAttrs=deferGif?' data-v2-animated-src="'+esc(source)+'" data-v2-gif-active="0" class="is-gif-paused"':'';
 return '<figure class="fixed-product-preview fixed-preview-layout-'+esc(key)+'">'+
  '<div class="fixed-product-preview-media"><img src="'+esc(imgSrc)+'"'+gifAttrs+' alt="'+esc(v.name||smeta(x).name||'프리셋')+'" loading="lazy" decoding="async" fetchpriority="low" draggable="false"></div>'+
  '<figcaption><strong>'+esc(v.name||'기본 색상')+'</strong></figcaption>'+
 '</figure>'
}
function presetPolicyHtml(m){
 if(m.isNoEdit)return fixedOptionPublicHtml('변경 불가',[{label:'수정 불가',detail:'디자인 변경이 불가능한 프리셋입니다.'}],'is-fixed');
 const rows=[];
 if(m.colorChangeAvailable)rows.push({label:'수정 가능',detail:'디자인 요소를 자유롭게 수정할 수 있습니다.'});
 if(m.colorOnlyChangeAvailable)rows.push({label:'색상 변경 가능',detail:'색상 위주로 변경할 수 있습니다.'});
 return rows.length?fixedOptionPublicHtml('변경 가능',rows,'is-changeable'):''
}
function openPresetDetailModal(primaryFile,trigger){
 const anchorData=detailPopupAnchor(trigger);
 closePresetColorPopover();closeFixedDetailModal();closePresetDetailModal();
 const x=(state.showcase.preset||[]).find(v=>String(v.file)===String(primaryFile));if(!x)return;
 const m=smeta(x),variants=presetVisibleVariants(x.file),price=m.price>0?m.price.toLocaleString('ko-KR')+'원':'가격 문의';
 const badges=[{label:'1인 한정',cls:'is-limited-sale'},...presetBadges(m)].map(b=>'<span class="v2-preset-badge '+b.cls+'"><span class="v2-badge-label">'+esc(b.label)+'</span></span>').join('');
 const modal=document.createElement('div');
 modal.className='v2-fixed-detail-backdrop v2-preset-detail-backdrop';
 modal.innerHTML='<section class="v2-fixed-detail-dialog v2-preset-detail-dialog" role="dialog" aria-modal="true" aria-label="'+esc(m.name||'프리셋 상세')+'">'+
  '<button type="button" class="v2-fixed-detail-close" data-preset-detail-close aria-label="닫기">×</button>'+
  '<header class="v2-fixed-detail-head"><h3>'+esc(m.name||'프리셋')+'</h3>'+
   '<div class="v2-preset-badges v2-detail-badges">'+badges+'</div>'+
   (m.priceVisible?'<strong class="v2-fixed-detail-price">'+esc(price)+'</strong>':'')+
   (m.priceVisible&&m.priceNote?'<div class="v2-fixed-detail-price-meta"><span>'+esc(m.priceNote)+'</span></div>':'')+
   (m.description?'<p>'+esc(m.description)+'</p>':'')+
  '</header>'+
  '<div class="v2-fixed-detail-previews">'+variants.map(v=>presetPreviewPublicHtml(v,x)).join('')+'</div>'+
  '<div class="v2-fixed-detail-options">'+presetPolicyHtml(m)+'</div>'+
 '</section>';
 document.body.appendChild(modal);presetDetailModal=modal;document.body.classList.add('v2-fixed-detail-open');
 positionDetailPopup(modal,anchorData);
 modal.querySelector('[data-preset-detail-close]')?.addEventListener('click',closePresetDetailModal);
 modal.addEventListener('click',e=>{if(e.target===modal)closePresetDetailModal()});
 modal.querySelectorAll('img').forEach(img=>{if(!img.complete)img.addEventListener('load',()=>{positionDetailPopup(modal,anchorData);requestHeight()},{once:true})});
 manageAnimatedMedia(modal)
}
let fixedDetailModal=null;
function closeFixedDetailModal(){
 if(fixedDetailModal){fixedDetailModal.remove();fixedDetailModal=null}
 document.body.classList.remove('v2-fixed-detail-open');
 requestHeight()
}
function openFixedDetailModal(productId,trigger){
 const anchorData=detailPopupAnchor(trigger);
 closePresetColorPopover();closePresetDetailModal();closeFixedDetailModal();
 const p=(state.showcase.fixed||[]).find(x=>String(x.id)===String(productId));if(!p)return;
 const previews=(p.previews||[]).filter(v=>v.enabled!==false);
 const price=p.price>0?p.price.toLocaleString('ko-KR')+'원':'가격 문의';
 const meta=[p.priceScope,p.priceNote].map(v=>String(v||'').trim()).filter(Boolean);
 const note=String(p.note||'').trim();
 const modal=document.createElement('div');
 modal.className='v2-fixed-detail-backdrop';
 modal.innerHTML='<section class="v2-fixed-detail-dialog" role="dialog" aria-modal="true" aria-label="'+esc(p.name||'고정틀 상세')+'">'+
  '<button type="button" class="v2-fixed-detail-close" data-fixed-detail-close aria-label="닫기">×</button>'+
  '<header class="v2-fixed-detail-head"><h3>'+esc(p.name||'고정틀')+'</h3>'+
   (p.priceVisible?'<strong class="v2-fixed-detail-price">'+esc(price)+'</strong>':'')+
   (meta.length?'<div class="v2-fixed-detail-price-meta">'+meta.map(v=>'<span>'+esc(v)+'</span>').join('')+'</div>':'')+
   (p.description?'<p>'+esc(p.description)+'</p>':'')+
  '</header>'+
  '<div class="v2-fixed-detail-previews">'+previews.map(v=>fixedPreviewPublicHtml(v,p)).join('')+'</div>'+
  '<div class="v2-fixed-detail-options">'+
   fixedOptionPublicHtml('변경 가능',p.changeableOptions,'is-changeable')+
   fixedOptionPublicHtml('변경 불가',p.fixedOptions,'is-fixed')+
  '</div>'+
  (note?'<p class="v2-fixed-detail-note">'+esc(note)+'</p>':'')+
 '</section>';
 document.body.appendChild(modal);fixedDetailModal=modal;document.body.classList.add('v2-fixed-detail-open');
 positionDetailPopup(modal,anchorData);
 modal.querySelector('[data-fixed-detail-close]')?.addEventListener('click',closeFixedDetailModal);
 modal.addEventListener('click',e=>{if(e.target===modal)closeFixedDetailModal()});
 modal.querySelectorAll('img').forEach(img=>{if(!img.complete)img.addEventListener('load',()=>{positionDetailPopup(modal,anchorData);requestHeight()},{once:true})});
 manageAnimatedMedia(modal)
}
function fixedProductPublicCard(p){
 const selected=fixedSelectedPreview(p.id);if(!selected)return'';
 const previews=(p.previews||[]).filter(v=>v.enabled!==false);
 const cfg=fixedPreviewDisplayConfig(selected.category),profile=cfg.key==='profile';
 const source=media(selected.file),deferGif=profile&&isAnimatedMediaUrl(source);
 const imgSrc=deferGif?PAUSED_MEDIA_SRC:source;
 const gifAttrs=deferGif?' data-v2-animated-src="'+esc(source)+'" data-v2-gif-active="0" class="is-gif-paused"':'';
 const variantButton=previews.length>1?'<button type="button" class="v2-preset-color-button" data-fixed-variant-menu="'+esc(p.id)+'" aria-label="디자인 선택" aria-haspopup="menu"><svg viewBox="0 0 12 8" aria-hidden="true" focusable="false"><path d="M2 2.25 6 5.75l4-3.5"/></svg></button>':'';
 const price=p.price>0?p.price.toLocaleString('ko-KR')+'원':'가격 문의';
 return '<article class="v2-showcase-card v2-fixed-showcase-card '+(profile?'is-profile':'')+'" data-fixed-product-id="'+esc(p.id)+'">'+
  '<div class="v2-showcase-media-wrap"><button type="button" class="v2-fixed-media-button" data-fixed-detail-open="'+esc(p.id)+'" aria-label="'+esc(p.name||'고정틀')+' 상세보기"><span class="v2-showcase-media"><img src="'+esc(imgSrc)+'"'+gifAttrs+' alt="'+esc(p.name||'고정틀')+'" loading="lazy" decoding="async" fetchpriority="low" draggable="false"></span></button>'+variantButton+'</div>'+
  '<div class="v2-showcase-name-row"><button type="button" class="v2-showcase-name-button" data-fixed-detail-open="'+esc(p.id)+'">'+esc(p.name||'이름 없음')+'</button></div>'+
  '<div class="v2-preset-badges"><span class="v2-preset-badge is-fixed-sale"><span class="v2-badge-label">고정틀</span></span></div>'+
  (p.priceVisible?'<span class="v2-unified-price">'+esc(price)+'</span>':'')+
 '</article>'
}
function combinedShowcaseLimits(fixedCount,presetCount){
 if(state.mobile){
  const perGroup=innerWidth>=520?3:2;
  return {fixed:fixedCount?Math.min(perGroup,fixedCount):0,preset:presetCount?Math.min(perGroup,presetCount):0}
 }
 const total=innerWidth>=1180?6:5;
 if(!fixedCount)return {fixed:0,preset:Math.min(total,presetCount)};
 if(!presetCount)return {fixed:Math.min(total,fixedCount),preset:0};
 const fixed=Math.min(fixedCount,Math.max(1,total-1));
 const preset=Math.min(presetCount,Math.max(1,total-fixed));
 return {fixed,preset}
}
function showcasePageData(items,perPage,key){
 const safe=Math.max(1,Number(perPage||1)),pages=Math.max(1,Math.ceil(items.length/safe));
 const page=Math.min(Math.max(1,Number(state.showcasePage?.[key]||1)),pages);
 if(!state.showcasePage)state.showcasePage={fixed:1,preset:1};
 state.showcasePage[key]=page;
 return {page,pages,shown:items.slice((page-1)*safe,page*safe)}
}
async function renderFixed(){
 const old=$('#seasonalFixedSection');
 if(old){old.hidden=true;old.innerHTML=''}
 if(state.settings?.fixedEnabled===false){state.showcase.fixed=[];return[]}
 const products=await publicFixedProducts();
 state.showcase.fixed=products;
 return products
}
async function renderShowcase(){
 const root=$('#showcaseSectionV2');if(!root)return;
 const fixed=state.settings?.fixedEnabled===false?[]:(state.showcase.fixed||[]);
 state.showcase.preset=[];
 if(!fixed.length){root.hidden=true;root.innerHTML='';return}
 const visibleCount=state.mobile?(innerWidth>=520?3:2):(innerWidth>=1180?6:5);
 const fixedData=showcasePageData(fixed,Math.max(1,Math.min(visibleCount,fixed.length)),'fixed');
 const fixedTitle=String(state.settings?.fixedTitle||'고정틀').trim()||'고정틀';
 const fixedNotice=String(state.settings?.fixedNotice??'배경 디자인 외 모든 요소는 자유롭게 변경 가능합니다.\n※ 완성된 틀만 별도로 판매하는 방식이 아닌, 해당 디자인을 기반으로 제작해드리는 상품입니다.').trim();
 const fixedNoticeLines=fixedNotice.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
 const fixedNoticeHtml=fixedNoticeLines.map((line,index)=>'<span class="v2-fixed-notice-line '+(index===0?'is-primary':'is-desktop-only')+'">'+esc(line)+'</span>').join('');
 root.hidden=false;
 root.innerHTML='<h2>'+esc(fixedTitle)+'</h2><div class="v2-unified-showcase is-single">'+
  '<section class="v2-unified-group is-fixed" style="--group-weight:'+Math.max(1,fixedData.shown.length)+';--group-cols:'+Math.max(1,fixedData.shown.length)+'">'+
   (fixedNoticeHtml?'<header class="v2-unified-group-head"><p class="v2-fixed-notice">'+fixedNoticeHtml+'</p></header>':'')+
   '<div class="v2-unified-grid">'+fixedData.shown.map(fixedProductPublicCard).join('')+'</div>'+
   pagination('showcase-fixed',fixedData.pages,fixedData.page)+
  '</section>'+
 '</div>';
 root.querySelectorAll('[data-fixed-variant-menu]').forEach(b=>b.onclick=e=>{e.stopPropagation();openFixedVariantPopover(b)});
 root.querySelectorAll('[data-fixed-detail-open]').forEach(b=>b.onclick=e=>{e.stopPropagation();openFixedDetailModal(b.dataset.fixedDetailOpen,b)});
 root.querySelectorAll('[data-v2-page^="showcase-fixed:"]').forEach(b=>b.onclick=()=>{const token=b.dataset.v2Page.split(':').pop(),cur=state.showcasePage.fixed||1;state.showcasePage.fixed=token==='prev'?cur-1:token==='next'?cur+1:Number(token);renderShowcase();requestHeight()});
 root.querySelectorAll('img').forEach(img=>{img.draggable=false;img.setAttribute('draggable','false');if(!img.complete)img.addEventListener('load',requestHeight,{once:true})});
 manageAnimatedMedia(root);
 requestHeight()
}

let heightRaf=0,heightTimer=0;
function requestHeight(){
 if(!heightRaf){
  heightRaf=requestAnimationFrame(()=>{
   heightRaf=0;
   window.dispatchEvent(new Event('artmug-sections-changed'));
   sendDetailedSectionMap()
  })
 }
 clearTimeout(heightTimer);
 heightTimer=setTimeout(()=>{
  window.dispatchEvent(new Event('artmug-sections-changed'));
  sendDetailedSectionMap()
 },100)
}
function scrollToElement(el){
 if(!el||el.hidden||!el.getClientRects().length)return;
 const offset=Math.max(0,Math.round(el.getBoundingClientRect().top+window.scrollY-8));
 let sent=false;
 try{if(window.parent!==window){window.parent.postMessage({type:'artmug-scroll-request',offset,role:document.body.classList.contains('artmug-part-inquiry')?'inquiry':document.body.classList.contains('artmug-part-portfolio')?'portfolio':'full'},'*');sent=true}}catch{}
 if(!sent||window.parent===window)window.scrollTo({top:offset,behavior:'smooth'});
 requestHeight()
}
function navigate(target){
 target=String(target||'');
 if(target==='top'){try{window.parent.postMessage({type:'artmug-scroll-request',offset:0,top:true},'*')}catch{};window.scrollTo({top:0,behavior:'smooth'});return}
 if(target==='schedule')return scrollToElement(($('#workScheduleUnified')||$('.schedule-card')));
 if(target==='calendar')return scrollToElement($('#availabilityCalendarSection')||$('.availability-calendar-card'));
 if(target==='notice')return scrollToElement($('.notice-card'));
 if(target==='inquiry')return scrollToElement($('#inquirySection')||$('.form-card'));
 if(target==='showcase'||target==='preset'||target==='showcase-preset')return scrollToElement($('#showcaseSectionV2'));
 if(target==='fixed'||target==='seasonal-fixed')return scrollToElement($('#showcaseSectionV2'))
 if(target==='portfolio')return scrollToElement($('#portfolioAllSectionV2'));

 if(target.startsWith('banner:')){
  const group=portfolioGroups.find(x=>['top-banner','floating-banner','bottom'].includes(x.id));
  if(group)selectPortfolioGroup(group.id,true,target.slice(7)).then(()=>scrollToElement($('#portfolioAllSectionV2')));
  return
 }
 if(target.startsWith('portfolio:')){
  const [,id,type]=target.split(':');const group=groupForPortfolioId(id);
  selectPortfolioGroup(group,true,type||'ALL').then(()=>scrollToElement($('#portfolioAllSectionV2')));
  return
 }
}
function announceActive(target){
 try{window.__v2nav?.postMessage({type:'active',target})}catch{}
}
function sendDetailedSectionMap(){
 const sections=[];
 const add=(target,el)=>{
  if(!el||el.hidden||!el.getClientRects().length)return;
  sections.push({target,offset:Math.max(0,Math.round(el.getBoundingClientRect().top+window.scrollY))})
 };
 add('schedule',($('#workScheduleUnified')||$('.schedule-card')));
 add('calendar',$('#availabilityCalendarSection')||$('.availability-calendar-card'));
 add('notice',$('.notice-card'));
 add('portfolio',$('#portfolioAllSectionV2'));
 add('fixed',$('#showcaseSectionV2'));
 add('showcase',$('#showcaseSectionV2'));
 state.portfolio.forEach((d,id)=>{
  const target='portfolio:'+id+(bannerTypeEnabled()&&['A','B'].includes(d.filter)?':'+d.filter:'');
  add(target,document.querySelector('[data-v2-cat="'+CSS.escape(id)+'"]'))
 });
 add('inquiry',$('#inquirySection'));
 const role=document.body.classList.contains('artmug-part-inquiry')?'inquiry':document.body.classList.contains('artmug-part-portfolio')?'portfolio':'full';
 try{if(window.parent!==window)window.parent.postMessage({type:'artmug-v2-section-map',role,sections},'*')}catch{}
}
function announceNavData(){
 const cats=[...state.portfolio.entries()].map(([id,d])=>{
  const filters=d.remote?(d.availableFilters||[]):null;
  const k=layoutKey(d.cat);
  return {id,label:d.cat.label,kind:k,banner:bannerIds.has(k),
   hasA:filters?filters.includes('A'):(d.items||[]).some(x=>portfolioTypeFor(x,k)==='A'),
   hasB:filters?filters.includes('B'):(d.items||[]).some(x=>portfolioTypeFor(x,k)==='B')}
 });
 const payload={type:'nav-data',preset:false,fixed:state.showcase.fixed.length>0,categories:cats};
 try{window.__v2nav?.postMessage(payload)}catch{}
}
function initNav(){
 if('BroadcastChannel'in window){
  const ch=new BroadcastChannel('artmug-portfolio-section-nav');window.__v2nav=ch;
  ch.addEventListener('message',e=>{const d=e.data;if(d?.type==='navigate')navigate(d.target)})
 }
 window.addEventListener('message',e=>{const d=e.data;if(d?.type==='artmug-section-nav')navigate(d.target)})
}
function selectedTypeInputs(card){
 return Array.from(card.querySelectorAll('input[data-field="requestType"]:checked')).map(i=>({id:i.value,label:i.parentElement?.innerText?.trim()||''}))
}
function fixedInquiryProducts(){
 return (state.showcase.fixed||[]).filter(p=>
  p&&p.enabled!==false&&Array.isArray(p.previews)&&p.previews.some(v=>{
   const c=(state.settings?.fixedCategories||[]).find(x=>x.id===v.category)||{id:v.category,label:v.category};
   return layoutKey(c)==='profile'
  })
 )
}
function selectedFixedProduct(card){
 const id=String(card.dataset.selectedFixedProductId||'');
 return fixedInquiryProducts().find(p=>String(p.id)===id)||null
}
function selectedFixedProductName(card){
 return selectedFixedProduct(card)?.name||''
}
function fixedSelectionHtml(card){
 const selectedId=String(card.dataset.selectedFixedProductId||'');
 const arr=fixedInquiryProducts();
 const options=arr.map(p=>
  '<label class="choice-pill v2-fixed-product-choice">'+
   '<input type="radio" data-v2-select="fixed" data-v3-field="profile.fixed.product" data-product-id="'+esc(p.id)+'" name="v2-fixed-product-'+esc(card.dataset.requestId||'0')+'" value="'+esc(p.id)+'" '+(selectedId===String(p.id)?'checked':'')+'>'+
   '<span>'+esc(p.name||'이름 없음')+'</span>'+
  '</label>'
 ).join('');
 return '<fieldset class="v2-mode-field v2-product-select v2-fixed-product-select choice-field inquiry-plain-choice" data-product-kind="fixed"><legend data-question-title>고정틀 선택</legend>'+
  '<div class="choice-row v2-fixed-product-grid">'+(options||'<p class="v2-empty-products">현재 선택 가능한 움짤프사 고정틀이 없습니다.</p>')+'</div></fieldset>'
}
function v2Pricing(){
 return state.settings?.quoteConfig?.pricingV2||{}
}
function v2ProfileMode(key,fallback){
 const x=v2Pricing()?.profileModes?.[key]||{};
 return {id:String(x.id||key),label:String(x.label||fallback||key),price:Math.max(0,Number(x.price||0)),enabledInInquiry:x.enabledInInquiry!==false}
}
function v2ProfileType(key){
 const guide=typeGuideConfig('profile'),x=v2Pricing()?.profileTypes?.[key]||{};
 return {id:key,label:String(x.label||('움짤프사 '+key+' · '+String(guide[key]?.title||key))),price:Math.max(0,Number(x.price||0))}
}
function v2BannerType(key){
 const guide=typeGuideConfig('top-banner'),x=v2Pricing()?.bannerTypes?.[key]||{};
 return {id:key,label:String(x.label||('TYPE '+key+' · '+String(guide[key]?.title||key))),price:Math.max(0,Number(x.price||0))}
}
function selectedPresetProduct(card){
 const file=String(card.dataset.selectedPresetFile||'');
 return (state.showcase.preset||[]).find(v=>String(v.file)===file)||null
}
function selectedPresetPrice(card){
 const x=selectedPresetProduct(card);return x?Math.max(0,Number(smeta(x).price||0)):0
}
function selectedProfileModes(card){
 const raw=String(card?.dataset?.profileModes||'').split(',').map(x=>x.trim()).filter(x=>x&&x!=='fixed');
 if(raw.length)return [...new Set(raw)];
 const legacy=String(card?.dataset?.profileMode||'').trim();
 return legacy&&legacy!=='fixed'?[legacy]:[]
}
function setSelectedProfileModes(card,modes){
 const list=[...new Set((modes||[]).filter(x=>['custom','change'].includes(x)))];
 card.dataset.profileModes=list.join(',');
 if(list.length===1)card.dataset.profileMode=list[0];else delete card.dataset.profileMode;
 return list
}

function inquiryV3Active(){
 return state.settings?.inquiryV3?.enabled!==false&&Number(state.settings?.inquiryV3?.version||0)>=3
}
function v3ProfileFieldValue(card,key,fallback=''){
 const stateMap=card.__v3State||{};
 return stateMap[key]==null?fallback:stateMap[key]
}
function v3ProfileRequired(required){return required?'<small class="required-badge">필수</small>':''}
function v3ProfileFieldHtml(card,field,prefix){
 if(!field||field.enabled===false)return'';
 const conditionKey=String(field.conditionKey||''),conditionValue=String(field.conditionValue||'');
 if(conditionKey&&conditionValue){
  const stateMap={...(card.__v3State||{}),...(window.readV3Map?window.readV3Map(card):{})};
  const actual=conditionKey==='profileModes'?selectedProfileModes(card):stateMap[conditionKey];
  const visible=Array.isArray(actual)?actual.map(String).includes(conditionValue):String(actual??'')===conditionValue;
  if(!visible)return''
 }
 const key=prefix+'.'+String(field.id||'field'),type=String(field.type||'text'),label=String(field.label||'항목'),value=v3ProfileFieldValue(card,key,'');
 const help=String(field.help||(field.id==='frameKeep'?state.settings?.frameKeepDescription||'':'')).trim();
 let helpHtml='';
 if(help){
  if(field.id==='frameKeep'){
   const first='추후 이름 · 움짤 변경을 원하시면 O를 선택해 주세요';
   const second='(X 선택 시 작업 파일 미보관)';
   helpHtml='<small class="field-help frame-retention-help"><span>'+esc(first)+'</span><span>'+esc(second)+'</span></small>'
  }else{
   helpHtml='<small class="field-help">'+esc(help)+'</small>'
  }
 }
 if(type==='radio'||type==='multi'){
  const opts=Array.isArray(field.options)?field.options:[];
  const selected=Array.isArray(value)?value.map(String):[String(value||'')];
  const wide=field.wide||field.id==='frameKeep';
  return '<fieldset class="inquiry-v3-field inquiry-v3-choice-field '+(wide?'is-wide':'')+'"><legend>'+esc(label)+v3ProfileRequired(field.required)+'</legend><div class="choice-row">'+opts.map(opt=>{
   const raw=typeof opt==='object'?String(opt.value??opt.label??''):String(opt),text=typeof opt==='object'?String(opt.label??opt.value??''):String(opt),inputType=type==='multi'?'checkbox':'radio';
   return '<label class="choice-pill"><input type="'+inputType+'" data-v3-field="'+esc(key)+'" '+(field.required?'data-v3-required="1" ':'')+'name="v3-profile-'+esc(card.dataset.requestId||'0')+'-'+esc(key)+'" value="'+esc(raw)+'" '+(selected.includes(raw)?'checked':'')+'><span>'+esc(text)+'</span></label>'
  }).join('')+'</div>'+helpHtml+'</fieldset>'
 }
 if(type==='textarea')return '<label class="inquiry-v3-field is-wide"><span class="inquiry-field-title">'+esc(label)+v3ProfileRequired(field.required)+'</span><textarea data-v3-field="'+esc(key)+'" '+(field.required?'data-v3-required="1" ':'')+'placeholder="'+esc(field.placeholder||'')+'">'+esc(value)+'</textarea>'+helpHtml+'</label>';
 if(type==='number')return '<label class="inquiry-v3-field"><span class="inquiry-field-title">'+esc(label)+v3ProfileRequired(field.required)+'</span><input type="number" data-v3-field="'+esc(key)+'" '+(field.required?'data-v3-required="1" ':'')+'min="'+esc(field.min??0)+'" step="'+esc(field.step??1)+'" value="'+esc(value)+'" placeholder="'+esc(field.placeholder||'')+'">'+helpHtml+'</label>';
 return '<label class="inquiry-v3-field '+((field.wide||field.id==='name')?'is-wide':'')+'"><span class="inquiry-field-title">'+esc(label)+v3ProfileRequired(field.required)+'</span><input type="text" data-v3-field="'+esc(key)+'" '+(field.required?'data-v3-required="1" ':'')+'value="'+esc(value)+'" placeholder="'+esc(field.placeholder||'')+'"></label>'
}
function v3ProfileModeFields(card,mode){
 const cfg=(state.settings?.inquiryV3?.designs?.profile?.modeFields?.[mode]||[]).filter(field=>field?.id!=='frameKeep');
 return '<div class="inquiry-v3-field-grid profile-mode-fields profile-mode-'+esc(mode)+'">'+cfg.map(field=>v3ProfileFieldHtml(card,field,'profile.'+mode)).join('')+'</div>'
}
function v3FixedInquiryFields(card){
 const p=selectedFixedProduct(card);if(!p)return'';
 let fields=(Array.isArray(p.inquiryFields)?p.inquiryFields:[]).filter(field=>field?.id!=='frameKeep');
 const isFixedA=/^고정틀\s*A(?:\s|-|$)/i.test(String(p.name||'').trim());
 if(isFixedA){
  const order={backgroundPatternColor:0,frameBorder:1,name:2,lace:3};
  fields=[...fields].sort((a,b)=>(order[a?.id]??99)-(order[b?.id]??99))
 }
 if(!fields.length)return'';
 return '<div class="inquiry-v3-field-grid fixed-inquiry-fields" data-fixed-inquiry-product="'+esc(p.id)+'">'+fields.map(field=>v3ProfileFieldHtml(card,field,'profile.fixed.'+p.id)).join('')+'</div>'
}
function v3ProfileFrameKeepField(card,profileModes){
 const modes=Array.isArray(profileModes)?profileModes:[];
 if(!modes.some(mode=>mode!=='change'))return'';
 const profile=state.settings?.inquiryV3?.designs?.profile||{},candidates=[];
 modes.forEach(mode=>{
  const fields=profile.modeFields?.[mode]||[];
  fields.forEach(field=>{if(field?.id==='frameKeep')candidates.push({field,prefix:'profile.'+mode})})
 });
 if(modes.includes('fixed')){
  const p=selectedFixedProduct(card);
  (Array.isArray(p?.inquiryFields)?p.inquiryFields:[]).forEach(field=>{if(field?.id==='frameKeep')candidates.push({field,prefix:'profile.fixed.'+p.id})})
 }
 const source=candidates[0]?.field||{id:'frameKeep',label:'움짤프사 파일 보관 여부',type:'radio',required:true,options:['O','X'],enabled:true};
 const stateMap={...(card.__v3State||{}),...(window.readV3Map?window.readV3Map(card):{})};
 if(stateMap['profile.common.frameKeep']==null||stateMap['profile.common.frameKeep']===''){
  const legacy=candidates.map(x=>stateMap[x.prefix+'.frameKeep']).find(v=>v!=null&&v!=='');
  if(legacy!=null&&legacy!=='')card.__v3State={...(card.__v3State||{}),'profile.common.frameKeep':legacy}
 }
 const field={...source,id:'frameKeep',label:source.label||'움짤프사 파일 보관 여부',type:'radio',required:source.required!==false,options:Array.isArray(source.options)&&source.options.length?source.options:['O','X'],wide:true};
 return '<div class="inquiry-v3-field-grid profile-common-fields">'+v3ProfileFieldHtml(card,field,'profile.common')+'</div>'
}
function v3ProfileChangeQtyHtml(card){
 const p=v2Pricing(),name=p?.options?.nameOnlyChange||{},full=p?.options?.profileChange||{};
 const stateMap=card.__v3State||{};
 const n1=Math.max(0,Math.floor(Number(stateMap['profile.change.nameOnlyQty']||0))),n2=Math.max(0,Math.floor(Number(stateMap['profile.change.fullQty']||0)));
 const row=(key,v3key,label,value)=>'<div class="inquiry-qty-row inquiry-v3-qty-row"><span class="inquiry-qty-label">'+esc(label)+'</span><div class="inquiry-qty-control">'+
  '<button type="button" class="inquiry-qty-button" data-v3-profile-qty="'+key+'" data-qty-delta="-1">−</button>'+
  '<input class="inquiry-qty-input" data-field="'+key+'" data-v3-field="'+v3key+'" type="number" min="0" step="1" value="'+value+'">'+
  '<button type="button" class="inquiry-qty-button" data-v3-profile-qty="'+key+'" data-qty-delta="1">+</button></div></div>';
 return '<div class="inquiry-v3-design-options profile-change-options">'+
  row('nameOnlyChangeQty','profile.change.nameOnlyQty',String(name.label||'움짤프사 · 이름 변경'),n1)+
  row('profileChangeQty','profile.change.fullQty',String(full.label||'움짤프사 · 이름/움짤 변경'),n2)+
 '</div>'
}
function upgradeMobileProfileNameInputs(root){
 if(!root||!window.matchMedia?.('(max-width:680px)').matches)return;
 root.querySelectorAll('input[type="text"][data-v3-field$=".name"]').forEach(input=>{
  const textarea=document.createElement('textarea');
  textarea.className='mobile-resizable-name-input';
  textarea.rows=1;
  textarea.value=input.value||'';
  ['data-v3-field','data-v3-required','placeholder','aria-required','aria-label'].forEach(name=>{
   if(input.hasAttribute(name))textarea.setAttribute(name,input.getAttribute(name))
  });
  input.replaceWith(textarea)
 })
}
function injectInquiryV3(card){
 const slot=card.querySelector('[data-v3-profile-slot]');if(!slot)return;
 const types=selectedTypeInputs(card),hasProfile=types.some(x=>x.id==='profile'||/움짤\s*프사/.test(x.label));
 if(!hasProfile){slot.innerHTML='';return}
 const profileModes=selectedProfileModes(card),hasChange=profileModes.includes('change'),hasOrderMode=profileModes.some(x=>x!=='change');
 const profileTypeOn=profileTypeEnabled(),profileState={...(card.__v3State||{}),...(window.readV3Map?window.readV3Map(card):{})};
 let profileType=String(profileState['profile.type']||'A').toUpperCase();if(!['A','B'].includes(profileType))profileType='A';
 if(profileTypeOn&&profileState['profile.type']!==profileType)card.__v3State={...(card.__v3State||{}),'profile.type':profileType};
 const modeChoice=(value,label,disabled)=>'<label class="choice-pill '+(disabled?'is-disabled':'')+'"><input type="checkbox" data-v2-mode="profile" data-v3-field="profileModes" value="'+value+'" '+(profileModes.includes(value)?'checked':'')+' '+(disabled?'disabled':'')+'><span>'+esc(label)+'</span></label>';
 const modeMap={
   custom:['custom',v2ProfileMode('custom','맞춤제작'),hasChange],
   preset:['preset',v2ProfileMode('preset','프리셋 구매'),hasChange],
   change:['change',v2ProfileMode('change','(재주문) 이름/움짤만 변경'),hasOrderMode]
 };
 const modeOrder=state.settings?.inquiryV3?.designs?.profile?.modeOrder||['custom','preset','change'];
 const modeDefs=modeOrder.filter(key=>key!=='fixed').map(key=>modeMap[key]).filter(Boolean).filter(([,m])=>m.enabledInInquiry!==false);
 let html='<fieldset class="v2-mode-field choice-field inquiry-plain-choice inquiry-profile-mode-field"><legend>움짤프사 신청 방식'+v3ProfileRequired(true)+'</legend><div class="choice-row">';
 if(profileTypeOn){
  html+=['A','B'].map(t=>{const x=v2ProfileType(t),checked=profileModes.includes('custom')&&profileType===t;return '<label class="choice-pill '+(hasChange?'is-disabled':'')+'"><input type="checkbox" data-v2-profile-type-mode="'+t+'" value="'+t+'" '+(checked?'checked':'')+' '+(hasChange?'disabled':'')+'><span>'+esc(x.label)+'</span></label>'}).join('');
  html+=modeDefs.filter(([value])=>value!=='custom').map(([value,m,disabled])=>modeChoice(value,m.label,disabled)).join('')
 }else{
  html+=modeDefs.map(([value,m,disabled])=>modeChoice(value,m.label,disabled)).join('')
 }
 html+='</div></fieldset>';
 if(profileModes.includes('change')){
  html+='<div class="profile-reorder-only">'+v3ProfileModeFields(card,'change')+v3ProfileChangeQtyHtml(card)+'</div>'
 }else{
  if(profileModes.includes('custom'))html+='<div class="profile-mode-subcard"><strong class="profile-mode-subtitle">'+esc(profileTypeOn?v2ProfileType(profileType).label:v2ProfileMode('custom','맞춤제작').label)+'</strong>'+v3ProfileModeFields(card,'custom')+'</div>';
  if(profileModes.includes('preset')){
   html+='<div class="profile-mode-subcard"><strong class="profile-mode-subtitle">'+esc(v2ProfileMode('preset','프리셋 구매').label)+'</strong>'+selectionHtml(card.dataset.selectedPresetFile)+presetInquiryColorHtml(card)+v3ProfileModeFields(card,'preset')+'</div>'
  }
  if(profileModes.length){
   html+='<div class="profile-shared-change-options">'+v3ProfileChangeQtyHtml(card)+'</div>';
   html+=v3ProfileFrameKeepField(card,profileModes)
  }
 }
 if(slot.dataset.renderSignature!==html){slot.innerHTML=html;slot.dataset.renderSignature=html}
 upgradeMobileProfileNameInputs(slot);
 slot.querySelectorAll('[data-v2-profile-type-mode]').forEach(i=>i.onchange=()=>{
  if(window.readV3Map)card.__v3State={...(card.__v3State||{}),...window.readV3Map(card)};
  const type=String(i.dataset.v2ProfileTypeMode||i.value||'A').toUpperCase();
  let modes=selectedProfileModes(card).filter(x=>x!=='change'&&x!=='custom');
  if(i.checked){
   modes.push('custom');
   card.__v3State={...(card.__v3State||{}),'profile.type':['A','B'].includes(type)?type:'A'}
  }
  setSelectedProfileModes(card,modes);
  window.refreshInquiryRequestFields?.(card)
 });
 slot.querySelectorAll('[data-v2-mode]').forEach(i=>i.onchange=()=>{
  if(window.readV3Map)card.__v3State={...(card.__v3State||{}),...window.readV3Map(card)};
  let modes=selectedProfileModes(card),value=i.value;
  if(value==='change')modes=i.checked?['change']:[];
  else{modes=modes.filter(x=>x!=='change'&&x!==value);if(i.checked)modes.push(value)}
  setSelectedProfileModes(card,modes);
  window.refreshInquiryRequestFields?.(card)
 });
 slot.querySelectorAll('[data-v2-select="fixed"]').forEach(i=>i.onchange=()=>{
  if(window.readV3Map)card.__v3State={...(card.__v3State||{}),...window.readV3Map(card)};
  card.dataset.selectedFixedProductId=String(i.dataset.productId||i.value||'');
  window.refreshInquiryRequestFields?.(card)
 });
 slot.querySelectorAll('[data-v2-select="preset"]').forEach(b=>b.onclick=()=>{
  if(card.dataset.selectedPresetFile!==b.dataset.file)delete card.dataset.selectedPresetColorFile;
  card.dataset.selectedPresetFile=b.dataset.file;
  injectInquiryV3(card);window.refreshInquiryEstimate?.()
 });
 slot.querySelectorAll('[data-v2-select="preset-color"]').forEach(i=>i.onchange=()=>{card.dataset.selectedPresetColorFile=i.value;window.refreshInquiryEstimate?.()});
 slot.querySelectorAll('[data-v3-field]').forEach(el=>{
  const sync=()=>{if(window.readV3Map)card.__v3State={...(card.__v3State||{}),...window.readV3Map(card)};window.refreshInquiryEstimate?.()};
  el.addEventListener(el.tagName==='TEXTAREA'||['text','number'].includes(el.type)?'input':'change',sync)
 });
 slot.querySelectorAll('[data-v3-profile-qty]').forEach(btn=>btn.onclick=()=>{
  const input=slot.querySelector('[data-field="'+CSS.escape(btn.dataset.v3ProfileQty)+'"]');if(!input)return;
  input.value=String(Math.max(0,Math.floor(Number(input.value||0))+Number(btn.dataset.qtyDelta||0)));
  input.dispatchEvent(new Event('input',{bubbles:true}))
 });
 manageAnimatedMedia(slot);
 requestAnimationFrame(()=>{window.refreshInquiryEstimate?.();requestHeight()})
}
function injectInquiry(card){
 if(inquiryV3Active())return injectInquiryV3(card);
 const fields=card.querySelector('.request-fields');if(!fields)return;
 const types=selectedTypeInputs(card),hasProfile=types.some(x=>/움짤\s*프사/.test(x.label)||x.id==='profile-a');
 const banners=types.filter(x=>/배너/.test(x.label));
 let box=fields.querySelector('.v2-inquiry-enhancements');
 if(!box){box=document.createElement('div');box.className='v2-inquiry-enhancements';fields.prepend(box)}
 const profileModes=selectedProfileModes(card);
 const hasChange=profileModes.includes('change'),hasOrderMode=profileModes.some(x=>x!=='change');
 let html='';
 if(hasProfile){
  const modeChoice=(value,label,disabled)=>'<label class="choice-pill '+(disabled?'is-disabled':'')+'"><input type="checkbox" data-v2-mode="profile" value="'+value+'" '+(profileModes.includes(value)?'checked':'')+' '+(disabled?'disabled':'')+'><span>'+esc(label)+'</span></label>';
  html+='<fieldset class="v2-mode-field choice-field inquiry-plain-choice"><legend data-question-title>움짤프사 신청 방식</legend><div class="choice-row">'+
   modeChoice('custom',v2ProfileMode('custom','맞춤제작').label,hasChange)+modeChoice('fixed',v2ProfileMode('fixed','고정틀 구매').label,hasChange)+modeChoice('change',v2ProfileMode('change','(재주문) 이름/움짤만 변경').label,hasOrderMode)+'</div></fieldset>';
  if(profileModes.includes('fixed'))html+=fixedSelectionHtml(card)
 }
 if(bannerTypeEnabled()&&banners.length){
  html+='<div class="v2-banner-type-fields">'+banners.map((x,i)=>{const val=card.dataset['bannerType'+i]||'B';return '<fieldset class="v2-mode-field choice-field inquiry-plain-choice"><legend data-question-title>'+esc(x.label)+' TYPE</legend><div class="choice-row">'+['A','B'].map(t=>'<label class="choice-pill"><input type="radio" data-v2-banner-index="'+i+'" name="v2-banner-'+card.dataset.requestId+'-'+i+'" value="'+t+'" '+(val===t?'checked':'')+'><span>TYPE '+t+'</span></label>').join('')+'</div></fieldset>'}).join('')+'</div>'
 }
 if(box.dataset.renderSignature!==html){box.innerHTML=html;box.dataset.renderSignature=html}
 box.hidden=!String(html||'').trim()
}
function presetInquiryColorHtml(card){
 const primary=String(card.dataset.selectedPresetFile||'');if(!primary)return'';
 const variants=presetVisibleVariants(primary);
 if(variants.length<2)return'';
 const selected=String(card.dataset.selectedPresetColorFile||'');
 return '<fieldset class="v2-mode-field choice-field inquiry-plain-choice v2-preset-color-inquiry"><legend data-question-title>색상 선택</legend><div class="choice-row">'+variants.map(v=>
  '<label class="choice-pill v2-preset-color-choice"><input type="radio" data-v2-select="preset-color" name="v2-preset-color-'+esc(card.dataset.requestId||'0')+'" value="'+esc(v.file)+'" '+(selected===v.file?'checked':'')+'><span>'+esc(v.name||'색상')+'</span></label>'
 ).join('')+'</div></fieldset>'
}
function selectionHtml(selected){
 const arr=state.showcase.preset.filter(x=>{
  const c=(state.settings?.presetCategories||[]).find(v=>v.id===x.category)||{},m=smeta(x);
  return layoutKey(c)==='profile'&&m.enabled
 });
 const options=arr.map(x=>{
  const m=smeta(x),disabled=false,status=m.isReserved?'예약중':m.isReservable?'예약가능':m.isNew?'NEW':'';
  const representative=presetSelectedVariant(x.file),source=presetVariantSource(representative.file||x.file),gif=isAnimatedMediaUrl(source);
  const imgSrc=gif?PAUSED_MEDIA_SRC:source,gifAttrs=gif?' data-v2-animated-src="'+esc(source)+'" data-v2-gif-active="0" class="is-gif-paused"':'';
  return '<button type="button" data-v2-select="preset" data-file="'+esc(x.file)+'" class="'+(selected===x.file?'is-selected':'')+'" '+(disabled?'disabled':'')+'>'+
   '<img src="'+esc(imgSrc)+'"'+gifAttrs+' alt="" loading="lazy" decoding="async" fetchpriority="low"><span>'+esc(m.name||'이름 없음')+'</span>'+
   (status?'<em>'+status+'</em>':'')+'</button>'
 }).join('');
 return '<fieldset class="v2-mode-field v2-product-select choice-field inquiry-plain-choice" data-product-kind="preset"><legend data-question-title>프리셋 선택</legend>'+
  '<div class="v2-product-grid">'+(options||'<p class="v2-empty-products">현재 선택 가능한 상품이 없습니다.</p>')+'</div></fieldset>'
}
function initInquiryObserver(){
 const root=$('#requestsContainer');if(!root)return;
 const sync=()=>root.querySelectorAll('.request-card').forEach(injectInquiry);
 let pending=false;
 const mo=new MutationObserver(()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;sync()})});
 mo.observe(root,{subtree:true,childList:true});
 root.addEventListener('change',e=>{if(e.target.matches('input[data-field="requestType"]'))setTimeout(sync,0)});
 sync()
}
function selectedProductName(card){
 const file=card.dataset.selectedPresetFile;
 const x=state.showcase.preset.find(v=>v.file===file);return x?smeta(x).name:''
}
function selectedProductStatus(card){
 const file=card.dataset.selectedPresetFile;
 const x=state.showcase.preset.find(v=>v.file===file);
 if(!x)return'';
 const m=smeta(x);
 return m.isReserved?'예약중':m.isReservable?'예약가능':m.isNew?'NEW':''
}
function selectedPresetColor(card){
 const primary=String(card.dataset.selectedPresetFile||''),variants=presetVisibleVariants(primary);
 if(variants.length<2)return variants[0]||null;
 const file=String(card.dataset.selectedPresetColorFile||'');
 return variants.find(v=>v.file===file)||null
}
function selectedPresetNeedsColor(card){
 const primary=String(card.dataset.selectedPresetFile||'');
 return presetVisibleVariants(primary).length>1
}
window.__ARTMUG_V2__={
 inquiryData(card){
  const types=selectedTypeInputs(card),banners=types.filter(x=>/배너/.test(x.label));
  const fixedProduct=selectedFixedProduct(card);
  const profileModes=selectedProfileModes(card);
  return {
   profileModes,
   profileMode:profileModes.length===1?profileModes[0]:'',
   profileType:profileTypeEnabled()?String((window.readV3Map?window.readV3Map(card):card.__v3State||{})['profile.type']||'A').toUpperCase():'',
   selectedPresetFile:card.dataset.selectedPresetFile||'',
   selectedPresetName:selectedProductName(card),
   selectedPresetStatus:selectedProductStatus(card),
   selectedPresetColorName:selectedPresetColor(card)?.name||'',
   selectedPresetColorFile:selectedPresetColor(card)?.file||'',
   selectedPresetNeedsColor:selectedPresetNeedsColor(card),
   selectedFixedProductId:card.dataset.selectedFixedProductId||'',
   selectedFixedProductName:fixedProduct?.name||'',
   selectedFixedPrice:Math.max(0,Number(fixedProduct?.price||0)),
   selectedPresetPrice:selectedPresetPrice(card),
   bannerTypes:bannerTypeEnabled()?banners.map((x,i)=>({label:x.label,type:card.dataset['bannerType'+i]||'B'})):[],
   profileSelected:types.some(x=>/움짤\s*프사/.test(x.label)||/움짤\s*프로필/.test(x.label)||x.id==='profile-a'||x.id==='profile')
  }
 },
 validateCard(card){
  const d=this.inquiryData(card),modes=d.profileModes||[];
  if(d.profileSelected&&!modes.length)return {ok:false,message:'움짤프사 신청 방식을 선택해주세요.'};
  if(modes.includes('change')&&modes.length>1)return {ok:false,message:'(재주문) 이름/움짤만 변경은 다른 신청 방식과 함께 선택할 수 없습니다.'};
  if(modes.includes('fixed')&&!d.selectedFixedProductName)return {ok:false,message:'구매할 고정틀을 선택해주세요.'};
  if(modes.includes('change')){
   const nameQty=Math.max(0,Number(card.querySelector('[data-field="nameOnlyChangeQty"]')?.value||0));
   const fullQty=Math.max(0,Number(card.querySelector('[data-field="profileChangeQty"]')?.value||0));
   if(nameQty+fullQty<1)return {ok:false,message:'재주문할 이름 변경 또는 이름/움짤 변경 수량을 1개 이상 선택해주세요.'}
  }
  return {ok:true}
 },
 inquiryLines(card){
  const d=this.inquiryData(card),out=[],modes=d.profileModes||[];
  if(d.profileSelected&&modes.length){
   const labels=modes.map(mode=>v2ProfileMode(mode,mode==='change'?'(재주문) 이름/움짤만 변경':'맞춤제작').label);
   out.push('움짤프사 신청 방식: '+labels.join(', '));
   if(profileTypeEnabled()&&modes.includes('custom'))out.push('움짤프사 A/B: '+v2ProfileType(d.profileType||'A').label);
  }
  d.bannerTypes.forEach(x=>out.push(x.label+' TYPE: '+x.type));
  return out
 }
};
async function init(){
 initNav();
 const settingsPromise=window.__ARTMUG_PUBLIC_SETTINGS_PROMISE__||(window.__ARTMUG_PUBLIC_SETTINGS_PROMISE__=loadCatalogResilientV2());
 const d=await settingsPromise;
 state.settings=d.settings||{};
 state.portfolioIndex=null;
 state.presetIndex=Array.isArray(d.presetIndex)?d.presetIndex:null;
 const title=$('#portfolioAllTitle');if(title)title.textContent=state.settings.portfolioTitle||'포트폴리오';
 const inquiryPart=document.body.classList.contains('artmug-part-inquiry');
 const portfolioPart=document.body.classList.contains('artmug-part-portfolio');
 const fixedPromise=portfolioPart?Promise.resolve():renderFixed();
 const portfolioPromise=inquiryPart?Promise.resolve():renderPortfolio();
 await fixedPromise;
 if(!portfolioPart)await renderShowcase();
 if(!portfolioPart)initInquiryObserver();
 await portfolioPromise;
 // Only the complete all-in-one page may announce a menu snapshot.
 // Split inquiry/portfolio frames are intentionally excluded because each holds partial state.
 if(!inquiryPart&&!portfolioPart)announceNavData();
 document.addEventListener('contextmenu',e=>{if(e.target.closest?.('.v2-media,.v2-showcase-media,.v2-product-grid,.fixed-product-preview-media'))e.preventDefault()});
 document.addEventListener('dragstart',e=>{if(e.target.closest?.('.v2-media,.v2-showcase-media,.v2-product-grid,.fixed-product-preview-media'))e.preventDefault()});
 document.addEventListener('click',e=>{if(presetColorPopover&&!e.target.closest('.v2-preset-color-popover')&&!e.target.closest('[data-preset-color-menu]')&&!e.target.closest('[data-fixed-variant-menu]'))closePresetColorPopover()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){closePresetColorPopover();closePresetDetailModal();closeFixedDetailModal()}});
 let showcaseResizeTimer=0;
 if(!portfolioPart)window.addEventListener('resize',()=>{closePresetColorPopover();clearTimeout(showcaseResizeTimer);showcaseResizeTimer=setTimeout(()=>{state.showcasePage.fixed=1;state.showcasePage.preset=1;renderShowcase();requestHeight()},120)},{passive:true});
 window.addEventListener('scroll',closePresetColorPopover,{passive:true});
 if(!inquiryPart){
  window.addEventListener('focus',()=>refreshPortfolioSnapshot());
  window.addEventListener('pageshow',e=>{if(e.persisted)refreshPortfolioSnapshot()});
 }
 document.addEventListener('visibilitychange',()=>{
  if(!inquiryPart&&!document.hidden)refreshPortfolioSnapshot();
  document.querySelectorAll('img[data-v2-animated-src]').forEach(img=>{
   if(document.hidden)pauseAnimatedMedia(img);
   else{
    const r=img.getBoundingClientRect();
    if(r.bottom>=-280&&r.top<=innerHeight+280)restoreAnimatedMedia(img)
   }
  })
 });
 const mq=matchMedia('(max-width:680px)');
 mq.addEventListener?.('change',e=>{
  state.mobile=e.matches;
  if(!portfolioPart){state.showcasePage.fixed=1;state.showcasePage.preset=1;renderShowcase()}
  if(!inquiryPart){state.portfolio.forEach(d=>{d.page=1});renderPortfolio()}
 });
 requestHeight()
}
function showPortfolioBootFailure(error){
 console.error(error);
 const root=$('#portfolioAllSections');
 if(root)root.innerHTML='<div class="v2-load-failed is-boot-failed"><p>네트워크 연결이 불안정합니다.</p><div class="v2-load-failed-actions"><button type="button" data-v2-boot-retry>포트폴리오 다시 불러오기</button></div></div>';
 document.querySelector('[data-v2-boot-retry]')?.addEventListener('click',()=>location.reload(),{once:true})
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>init().catch(showPortfolioBootFailure),{once:true});else init().catch(showPortfolioBootFailure);
})();