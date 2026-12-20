const C=window.ARTMUG_CONFIG||{};const API=C.API_BASE||'';const PER=Number(C.ITEMS_PER_PAGE||30);let S=null,portfolioState={category:'',page:1},presetState={category:'',page:1},requestSeq=0,scheduleCutoffTimer=0,publicQuoteQty={},availabilityCalendarView=null,availabilitySelectedReservationDate='';const portfolioCache=new Map(),presetCache=new Map();const $=id=>document.getElementById(id);const esc=s=>String(s??'');
function initArtmugEmbedMode(){
  // Report content height for both the complete public page and split embed pages.
  if(window.parent===window)return;
  // Preserve a usable inner scrollbar if the host blocks parent resize scripts.
  // Hide inner scrolling only after the parent confirms it handles live height updates.

  const shell=document.querySelector('.site-shell');
  let raf=0;
  let settleTimer=0;
  let lastHeight=0;

  function actualContentHeight(){
    const target=shell||document.body;
    if(!target)return 0;

    const rect=target.getBoundingClientRect();
    const top=Math.max(0,Math.round(rect.top+window.scrollY));
    const bottom=Math.ceil(rect.bottom+window.scrollY);

    // Measure the real content box, not the iframe viewport. This allows shrinking
    // after dynamically-added inquiry sections are removed again.
    const boxHeight=Math.ceil(rect.height);
    const offsetHeight=Math.ceil(target.offsetHeight||0);
    return Math.max(1,bottom,top+boxHeight,top+offsetHeight);
  }

  function sectionTop(el){
    if(!el||el.hidden)return null;
    const r=el.getBoundingClientRect();
    return Math.max(0,Math.round(r.top+window.scrollY))
  }

  function sendHeight(force){
    if(window.parent===window)return;
    const height=actualContentHeight();
    const contentHeightChanged=height!==lastHeight;
    // Chrome 154+ supports native cross-origin responsive iframe sizing.
    // Recalculate only when the actual content height changes, avoiding resize loops.
    if(contentHeightChanged&&typeof window.requestResize==='function'){
      try{window.requestResize()}catch{}
    }
    if(!force&&!contentHeightChanged)return;
    lastHeight=height;

    const sections={
      top:0,
      notice:sectionTop(document.querySelector('.notice-card')),
      inquiry:sectionTop(document.getElementById('inquirySection')||document.querySelector('.form-card')),
      portfolio:sectionTop(document.getElementById('portfolioAllSectionV2')||document.getElementById('portfolioSection')),
      preset:sectionTop(document.getElementById('showcase-preset')||document.getElementById('showcaseSectionV2')||document.getElementById('presetSection'))
    };
    const role=document.body.classList.contains('artmug-part-inquiry')
      ?'inquiry'
      :document.body.classList.contains('artmug-part-portfolio')
        ?'portfolio'
        :'full';

    const heightPayload={
      type:'artmug-portfolio-height',
      height:height,
      role:role
    };
    const mapPayload={
      type:'artmug-section-map',
      height:height,
      sections:sections,
      role:role
    };

    try{window.parent.postMessage(heightPayload,'*')}catch{}
    try{window.parent.postMessage(mapPayload,'*')}catch{}
    try{
      if(window.top!==window.parent){
        window.top.postMessage(heightPayload,'*');
        window.top.postMessage(mapPayload,'*')
      }
    }catch{}
  }

  function report(force){
    cancelAnimationFrame(raf);
    raf=requestAnimationFrame(()=>sendHeight(!!force));

    clearTimeout(settleTimer);
    settleTimer=window.setTimeout(()=>{
      cancelAnimationFrame(raf);
      raf=requestAnimationFrame(()=>sendHeight(true))
    },80)
  }

  // Size changes from responsive layout, textarea resizing, images, etc.
  if('ResizeObserver'in window){
    const ro=new ResizeObserver(()=>report(false));
    ro.observe(shell||document.body);
    if(shell&&document.body!==shell)ro.observe(document.body);
    window.__artmugHeightResizeObserver=ro
  }

  // DOM additions/removals and conditional fields can change height before a
  // ResizeObserver notification settles, so observe mutations as well.
  if('MutationObserver'in window){
    const mo=new MutationObserver(()=>report(false));
    mo.observe(shell||document.body,{
      subtree:true,
      childList:true,
      characterData:true,
      attributes:true,
      attributeFilter:['hidden','class','style','open']
    });
    window.__artmugHeightMutationObserver=mo
  }

  // Capture lazy image/media completion without assigning per-element handlers.
  document.addEventListener('load',e=>{
    const t=e.target;
    if(t&&(/^(IMG|VIDEO|IFRAME)$/.test(t.tagName||'')))report(false)
  },true);

  window.addEventListener('resize',()=>report(true),{passive:true});
  window.addEventListener('orientationchange',()=>report(true),{passive:true});
  window.addEventListener('artmug-sections-changed',()=>report(true));
  window.addEventListener('message',e=>{
    const d=e&&e.data;
    if(d&&d.type==='artmug-request-section-map')report(true);
    if(d&&d.type==='artmug-parent-resize-ready'){
      document.documentElement.classList.add('artmug-embed-root');
      report(true)
    }
  });

  if(document.fonts&&document.fonts.ready){
    document.fonts.ready.then(()=>report(true)).catch(()=>{})
  }

  window.addEventListener('load',()=>{
    report(true);
    window.setTimeout(()=>report(true),250)
  },{once:true});

  report(true)
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initArtmugEmbedMode,{once:true});else initArtmugEmbedMode();

const ARTMUG_NAV_CHANNEL='artmug-portfolio-section-nav';
function artmugNavTarget(name){
  const body=document.body;
  const inquiryOnly=body&&body.classList.contains('artmug-part-inquiry');
  const portfolioOnly=body&&body.classList.contains('artmug-part-portfolio');

  if(portfolioOnly&&['top','schedule','notice','calendar','inquiry'].includes(name))return null;
  if(inquiryOnly&&['portfolio','preset'].includes(name))return null;

  const map={
    top:document.querySelector('.site-shell'),
    schedule:document.getElementById('workScheduleUnified')||document.querySelector('.schedule-card'),
    calendar:document.getElementById('availabilityCalendarSection')||document.querySelector('.availability-calendar-card'),
    notice:document.querySelector('.notice-card'),
    inquiry:document.getElementById('inquirySection')||document.querySelector('.form-card'),
    portfolio:document.getElementById('portfolioAllSectionV2')||document.getElementById('portfolioSection'),
    showcase:document.getElementById('showcaseSectionV2'),
    preset:document.getElementById('showcase-preset')||document.getElementById('showcaseSectionV2')||document.getElementById('presetSection')
  };
  return map[name]||null
}
function navigateArtmugSection(name){
  const el=artmugNavTarget(name);
  if(!el||el.hidden)return false;

  const root=document.documentElement;
  if(root.classList.contains('artmug-embed-root'))root.classList.add('artmug-nav-programmatic');

  try{el.scrollIntoView({behavior:'auto',block:'start'})}catch{el.scrollIntoView()}

  window.setTimeout(()=>{
    root.classList.remove('artmug-nav-programmatic');
  },120);
  return true
}
function initArtmugSectionNavigation(){
  const sectionMap=[
    ['.site-shell','page-top'],
    ['#workScheduleUnified','schedule-section'],
    ['#availabilityCalendarSection','calendar-section'],
    ['.notice-card','notice-section'],
    ['#inquirySection','inquiry-section'],
    ['#portfolioAllSectionV2','portfolio-section'],
    ['#showcaseSectionV2','preset-section']
  ];
  sectionMap.forEach(([selector,id])=>{
    const el=document.querySelector(selector);
    if(el&&!el.id)el.id=id
  });

  if('BroadcastChannel' in window){
    const ch=new BroadcastChannel(ARTMUG_NAV_CHANNEL);
    ch.onmessage=e=>{
      const d=e&&e.data;
      if(d&&d.type==='navigate'&&d.target)navigateArtmugSection(String(d.target))
    };
    window.__artmugSectionNavChannel=ch
  }

  window.addEventListener('message',e=>{
    const d=e&&e.data;
    if(d&&d.type==='artmug-section-nav'&&d.target)navigateArtmugSection(String(d.target))
  });

  const hashTarget=String(location.hash||'').replace(/^#/,'');
  const hashMap={
    'page-top':'top',
    'schedule-section':'schedule',
    'calendar-section':'calendar',
    'notice-section':'notice',
    'inquiry-section':'inquiry',
    'portfolio-section':'portfolio',
    'preset-section':'preset'
  };
  if(hashMap[hashTarget])requestAnimationFrame(()=>navigateArtmugSection(hashMap[hashTarget]));
  window.addEventListener('hashchange',()=>{
    const key=String(location.hash||'').replace(/^#/,'');
    if(hashMap[key])navigateArtmugSection(hashMap[key])
  })
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initArtmugSectionNavigation,{once:true});else initArtmugSectionNavigation();
async function api(path,opt={}){const r=await fetch(API+path,{...opt,credentials:'include',headers:{'Content-Type':'application/json',...(opt.headers||{})}});if(!r.ok)throw new Error((await r.json().catch(()=>({}))).error||`HTTP ${r.status}`);return r.json()}
const PUBLIC_CATALOG_CACHE_KEY='artmug-public-catalog-v6';
const PUBLIC_CATALOG_FRESH_MS=2*60*1000;
const PUBLIC_CATALOG_FAST_STALE_MS=5*60*1000;
const PUBLIC_CATALOG_STALE_MS=7*24*60*60*1000;
const PUBLIC_RAW='https://raw.githubusercontent.com/kizzzeee0-cmyk/artmug-design-portfolio/main/';
function readPublicCatalogCache(){
  try{
    const x=JSON.parse(localStorage.getItem(PUBLIC_CATALOG_CACHE_KEY)||'null');
    if(!x||!x.data||!x.time)return null;
    return {data:x.data,age:Date.now()-Number(x.time||0)}
  }catch{return null}
}
function writePublicCatalogCache(data){
  if(!data||typeof data!=='object')return;
  try{localStorage.setItem(PUBLIC_CATALOG_CACHE_KEY,JSON.stringify({time:Date.now(),data}))}catch{}
}
async function fetchPublicJson(url,timeout=6500){
  const ctrl=typeof AbortController!=='undefined'?new AbortController():null;
  const timer=ctrl?setTimeout(()=>ctrl.abort(),timeout):0;
  try{
    const freshSettings=url.startsWith(API)&&url.includes('/api/public/settings');
    const r=await fetch(url,{credentials:url.startsWith(API)?'include':'omit',cache:freshSettings?'no-store':'default',signal:ctrl?.signal});
    if(!r.ok)throw new Error('HTTP '+r.status);
    return await r.json()
  }finally{if(timer)clearTimeout(timer)}
}
async function fetchLatestPublicSettings(timeout=5000){
  const d=await fetchPublicJson(API+'/api/public/settings?fresh='+Date.now(),timeout);
  if(!d||!d.settings)throw new Error('Fresh settings unavailable');
  return d.settings
}
async function mergeLatestPublicSettings(data){
  if(!data||typeof data!=='object')return data;
  try{
    const settings=await fetchLatestPublicSettings();
    return {...data,settings}
  }catch{return data}
}
async function fetchPublicCatalogNetwork(){
  let last;
  for(let attempt=0;attempt<2;attempt++){
    try{
      let data=await fetchPublicJson(API+'/api/public/catalog?cv=7',attempt?8500:5500);
      data=await mergeLatestPublicSettings(data);
      if(data&&data.settings){
        data={...data,portfolioIndex:null};
        writePublicCatalogCache(data);
        return data
      }
      throw new Error('Invalid catalog')
    }catch(e){
      last=e;
      if(attempt===0)await new Promise(resolve=>setTimeout(resolve,350))
    }
  }
  throw last||new Error('Catalog unavailable')
}
async function fetchPublicCatalogStaticFallback(){
  const settingsUrl=new URL('/data/settings.json',location.href).href;
  const [settingsResult,indexResult,presetResult]=await Promise.allSettled([
    fetchPublicJson(settingsUrl,7000),
    fetchPublicJson(PUBLIC_RAW+'portfolio/index.json',8000),
    fetchPublicJson(PUBLIC_RAW+'site/data/presets.json',8000)
  ]);
  if(settingsResult.status!=='fulfilled')throw settingsResult.reason||new Error('Static settings unavailable');
  let data={
    settings:settingsResult.value||{},
    portfolioIndex:null,
    presetIndex:presetResult.status==='fulfilled'&&Array.isArray(presetResult.value)?presetResult.value:null
  };
  data=await mergeLatestPublicSettings(data);
  writePublicCatalogCache(data);
  return data
}
function loadPublicCatalogResilient(){
  const cached=readPublicCatalogCache();
  if(cached&&cached.age<PUBLIC_CATALOG_FRESH_MS){
    fetchPublicCatalogNetwork().catch(()=>{});
    return mergeLatestPublicSettings({...cached.data,portfolioIndex:null}).then(data=>{writePublicCatalogCache(data);return data})
  }
  if(cached&&cached.age<PUBLIC_CATALOG_FAST_STALE_MS){
    fetchPublicCatalogNetwork().catch(()=>{});
    return mergeLatestPublicSettings({...cached.data,portfolioIndex:null}).then(data=>{writePublicCatalogCache(data);return data})
  }
  const network=fetchPublicCatalogNetwork();
  const staticFallback=new Promise(resolve=>setTimeout(resolve,900)).then(()=>fetchPublicCatalogStaticFallback());
  if(typeof Promise.any==='function'){
    return Promise.any([network,staticFallback]).catch(()=>{
      if(cached&&cached.age<PUBLIC_CATALOG_STALE_MS)return {...cached.data,portfolioIndex:null};
      throw new Error('Public catalog unavailable')
    })
  }
  return network.catch(()=>staticFallback).catch(()=>{
    if(cached&&cached.age<PUBLIC_CATALOG_STALE_MS)return {...cached.data,portfolioIndex:null};
    throw new Error('Public catalog unavailable')
  })
}
function set(id,v){if($(id))$(id).textContent=esc(v)}
const MEDIA_VERSION='20261015-live-media-v1';
function media(path){return path?API+'/media/'+path.split('/').map(encodeURIComponent).join('/')+'?v='+MEDIA_VERSION:''}
function renderSettings(s){
 S=s;
 set('portfolioTitle',s.portfolioTitle);
 set('footerText',s.footerText);
 if(document.body.classList.contains('artmug-part-portfolio')){
  requestAnimationFrame(()=>window.dispatchEvent(new Event('artmug-sections-changed')));
  return
 }
 set('scheduleTitle',s.scheduleTitle||'작업 일정 안내');
 renderSchedule(s);
 renderAvailabilityCalendar(s);
 armScheduleCutoffRefresh();
 set('noticeTitle',s.noticeTitle);
 set('noticeText',s.noticeText||'');
 set('formTitle',s.formTitle);
 set('formDescription',s.formDescription);
 set('copyButton',s.copyButton);
 renderAuthorIntro(s);
 renderEvents(s);
 renderNotices(s.noticeItems||[]);
 renderInquiryForm();
 bookingRender();refreshBookingAvailability();
 requestAnimationFrame(()=>window.dispatchEvent(new Event('artmug-sections-changed')))
}
function koreaNowParts(){
  const parts=new Intl.DateTimeFormat('en-CA',{
    timeZone:'Asia/Seoul',
    year:'numeric',
    month:'2-digit',
    day:'2-digit',
    hour:'2-digit',
    hourCycle:'h23'
  }).formatToParts(new Date());
  const o={};
  parts.forEach(x=>{if(x.type!=='literal')o[x.type]=x.value});
  return {
    date:`${o.year}-${o.month}-${o.day}`,
    hour:Number(o.hour||0)
  }
}
function addDaysYmd(ymd,days){
  const m=String(ymd||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m)return ymd;
  const d=new Date(Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3])+Number(days||0)));
  return [
    d.getUTCFullYear(),
    String(d.getUTCMonth()+1).padStart(2,'0'),
    String(d.getUTCDate()).padStart(2,'0')
  ].join('-')
}
function koreaDate(){return koreaNowParts().date}
function msUntilNextKorea22(){
  const now=Date.now();
  const kst=new Date(now+9*60*60*1000);
  let target=Date.UTC(
    kst.getUTCFullYear(),
    kst.getUTCMonth(),
    kst.getUTCDate(),
    13,0,0,100
  );
  if(target<=now)target+=24*60*60*1000;
  return Math.max(1000,target-now)
}
function armScheduleCutoffRefresh(){
  if(scheduleCutoffTimer)clearTimeout(scheduleCutoffTimer);
  scheduleCutoffTimer=setTimeout(function(){
    if(S)refreshBookingAvailability();
    armScheduleCutoffRefresh();
  },msUntilNextKorea22())
}
function availabilityNextWorkDate(s,startDate){
  const cfg=s?.availabilityCalendar&&typeof s.availabilityCalendar==='object'&&!Array.isArray(s.availabilityCalendar)?s.availabilityCalendar:{};
  const dates=cfg.dates&&typeof cfg.dates==='object'&&!Array.isArray(cfg.dates)?cfg.dates:{};
  let candidate=String(startDate||'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(candidate))return candidate;
  for(let guard=0;guard<370;guard++){
    const m=candidate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dayOfWeek=new Date(Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3]))).getUTCDay();
    const isWeekend=dayOfWeek===0||dayOfWeek===6;
    const isOff=dates[candidate]==='off';
    if(!isWeekend&&!isOff)return candidate;
    candidate=addDaysYmd(candidate,1)
  }
  return candidate
}
function availabilityAutoScheduleDate(s,minimumDate){
  const dates=s?.availabilityCalendar?.dates;
  if(!dates||typeof dates!=='object'||Array.isArray(dates))return'';
  const reserved=Object.keys(dates)
    .filter(ymd=>/^\d{4}-\d{2}-\d{2}$/.test(ymd)&&dates[ymd]==='reserved'&&ymd>=minimumDate)
    .sort();
  return reserved.length?availabilityNextWorkDate(s,addDaysYmd(reserved[reserved.length-1],1)):''
}
function renderSchedule(s){
  const card=document.querySelector('.schedule-card');
  const dateColor=/^#[0-9a-f]{6}$/i.test(String(s.scheduleDateColor||''))?String(s.scheduleDateColor).toUpperCase():'#6973A3';
  if(card)card.style.setProperty('--schedule-date-color',dateColor);
  const enabled=s.scheduleEnabled!==false;
  const combined=$('workScheduleUnified');if(combined)combined.hidden=!enabled&&s.availabilityCalendar?.enabled!==true;
  if(card)card.hidden=!enabled;
  if(!enabled)return;

  const now=koreaNowParts();
  const today=now.date;
  const minimumDate=now.hour>=22?addDaysYmd(today,1):today;
  const autoReservedDate=bookingAvailability?.earliest||'';
  const savedDate=/^\d{4}-\d{2}-\d{2}$/.test(s.scheduleDate||'')?s.scheduleDate:minimumDate;
  const isStart=!['deadline','custom'].includes(s.scheduleMode);
  if(isStart&&!autoReservedDate){
    $('scheduleText').textContent=bookingLoaded?(bookingAvailability?'현재 작업 가능일이 없습니다.':'일정을 확인할 수 없습니다. 잠시 후 다시 확인해주세요.'):'작업 가능일 확인 중…';return
  }
  const chosen=isStart?autoReservedDate:(savedDate<minimumDate?minimumDate:savedDate);
  const [,m,d]=chosen.split('-');
  const dateLabel=`${Number(m)}월 ${Number(d)}일`;
  const mode=['start','deadline','custom'].includes(s.scheduleMode)?s.scheduleMode:'start';
  const template=mode==='deadline'
    ? '현재 신청시 {date}까지 마감됩니다!'
    : mode==='custom'
      ? String(s.scheduleCustomText||'현재 신청시 {date}부터 작업이 진행됩니다!')
      : '현재 신청시 {date}부터 작업이 진행됩니다!';

  const dayLabel=['일','월','화','수','목','금','토'][new Date(chosen+'T00:00:00Z').getUTCDay()];
  const dateHtml=`<strong class="schedule-date">${htmlAttr(dateLabel)}</strong>`;
  const startDateHtml=`<strong class="schedule-date schedule-start-date">${htmlAttr(dateLabel)} <span class="schedule-start-weekday">(${htmlAttr(dayLabel)})</span></strong>`;
  if(card)card.classList.toggle('is-start-date-card',mode==='start');
  const main=mode==='start'
    ? `<span class="schedule-start-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18"/><path d="m9 15 2 2 4-4"/></svg></span><span class="schedule-start-label">가장 빠른 작업 시작일</span>${startDateHtml}`
    : mode==='deadline'
      ? `<span class="schedule-mobile-line schedule-mobile-line-1">현재 신청시 ${dateHtml}까지</span><span class="schedule-mobile-line schedule-mobile-line-2">마감됩니다!</span>`
      : htmlAttr(template).replaceAll('{date}',dateHtml);
  const extras=(Array.isArray(s.scheduleExtras)?s.scheduleExtras:[])
    .map(x=>String(x||'').trim())
    .filter(Boolean);

  $('scheduleText').innerHTML=
    `<span class="schedule-main-line">${main}</span>`+
    (extras.length?`<span class="schedule-extra-lines">${extras.map(x=>`<span class="schedule-extra-line">${htmlAttr(x)}</span>`).join('')}</span>`:'');
  card?.querySelectorAll('.schedule-date').forEach(el=>el.style.setProperty('color',mode==='start'&&dateColor==='#6973A3'?'#3D405B':dateColor,'important'));

}

function availabilityMonthFromYmd(ymd){
  const m=String(ymd||'').match(/^(\d{4})-(\d{2})-/);
  return m?{year:Number(m[1]),month:Number(m[2])}:null
}
function availabilityMonthShift(view,delta){
  const d=new Date(Date.UTC(Number(view.year),Number(view.month)-1+Number(delta||0),1));
  return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1}
}
function availabilityMonthKey(view){
  return String(view.year)+'-'+String(view.month).padStart(2,'0')
}
function availabilityDaysInMonth(year,month){
  return new Date(Date.UTC(Number(year),Number(month),0)).getUTCDate()
}
function availabilityFirstDay(year,month){
  return new Date(Date.UTC(Number(year),Number(month)-1,1)).getUTCDay()
}
function availabilityStatusMeta(status){
  return {
    available:{label:'작업 가능',className:'is-available'},
    closed:{label:'마감',className:'is-closed'},
    off:{label:'휴무',className:'is-off'},
    reserved:{label:'예약',className:'is-reserved'},
    pending:{label:'예약중',className:'is-pending'}
  }[status]||null
}
function publicReservationInitials(text){
  const initials='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  return Array.from(String(text||'')).map(ch=>{
    const code=ch.charCodeAt(0);
    if(code>=0xAC00&&code<=0xD7A3)return initials[Math.floor((code-0xAC00)/588)]||ch;
    return ch
  }).join('')
}
function publicReservationWorkLabel(value){
  const text=String(value||'').trim();
  if(!text)return'';
  return text.split(/\s*\/\s*/).filter(Boolean).map(part=>{
    const item=part.trim();
    const m=item.match(/^(.*?)(님\s*작업.*)$/);
    return m?publicReservationInitials(m[1].trim())+m[2]:publicReservationInitials(item)
  }).join(' / ')
}
function availabilityPublicDateLabel(ymd){
  const m=String(ymd||'').match(/^\d{4}-(\d{2})-(\d{2})$/);
  return m?Number(m[1])+'월 '+Number(m[2])+'일':''
}
function renderAvailabilityCalendar(s){
  const card=document.querySelector('.availability-calendar-card');
  const root=$('availabilityCalendar');
  if(!card||!root)return;
  const cfg=s?.availabilityCalendar&&typeof s.availabilityCalendar==='object'?s.availabilityCalendar:{enabled:false,dates:{}};
  const scheduleDateColor=/^#[0-9a-f]{6}$/i.test(String(s?.scheduleDateColor||''))?String(s.scheduleDateColor).toUpperCase():'#6973A3';
  card.style.setProperty('--schedule-date-color',scheduleDateColor);
  const enabled=bookingAvailability?.enabled??(cfg.enabled===true);
  const combined=$('workScheduleUnified');if(combined)combined.hidden=!enabled&&s.scheduleEnabled===false;
  card.hidden=!enabled;
  if(!enabled){root.innerHTML='';availabilitySelectedReservationDate='';return}
  if(!bookingAvailability){root.innerHTML='<p class="booking-help">'+(bookingLoaded?'일정 연결 오류 · 잠시 후 다시 확인해주세요.':'일정 확인 중…')+'</p>';return}
  const today=koreaDate();
  if(!availabilityCalendarView)availabilityCalendarView=availabilityMonthFromYmd(today)||{year:new Date().getUTCFullYear(),month:new Date().getUTCMonth()+1};
  const view=availabilityCalendarView,days=availabilityDaysInMonth(view.year,view.month),first=availabilityFirstDay(view.year,view.month);
  const dates=bookingAvailability?.dates||(cfg.dates&&typeof cfg.dates==='object'&&!Array.isArray(cfg.dates)?cfg.dates:{});
  const reservationNotes=cfg.reservationNotes&&typeof cfg.reservationNotes==='object'&&!Array.isArray(cfg.reservationNotes)?cfg.reservationNotes:{};
  const weekdayLabels=['일','월','화','수','목','금','토'];
  const cells=[];
  for(let i=0;i<first;i++)cells.push('<span class="availability-day is-empty" aria-hidden="true"></span>');
  for(let day=1;day<=days;day++){
    const ymd=availabilityMonthKey(view)+'-'+String(day).padStart(2,'0');
    const savedStatus=dates[ymd];
    const dayOfWeek=new Date(Date.UTC(view.year,view.month-1,day)).getUTCDay();
    const isWeekend=dayOfWeek===0||dayOfWeek===6;
    const weekendsDefaultOff=cfg.weekendsDefaultOff!==false;
    const resolvedStatus=bookingDateStatus(ymd,cfg);
    const meta=availabilityStatusMeta(resolvedStatus);
    const isReserved=resolvedStatus==='reserved';
    const tag=isReserved?'button':'div';
    const attrs=isReserved?' type="button" data-reservation-date="'+htmlAttr(ymd)+'"':'';
    cells.push(
      '<'+tag+' class="availability-day '+meta.className+' '+(ymd===today?'is-today':'')+'"'+attrs+' aria-label="'+htmlAttr(ymd+' '+meta.label)+'">'+
        '<span class="availability-day-number">'+day+'</span>'+
        '<span class="availability-day-status">'+meta.label+'</span>'+
      '</'+tag+'>'
    )
  }
  const remainder=cells.length%7;
  if(remainder)for(let i=remainder;i<7;i++)cells.push('<span class="availability-day is-empty" aria-hidden="true"></span>');

  const selected=availabilitySelectedReservationDate;
  const selectedVisible=selected&&selected.startsWith(availabilityMonthKey(view)+'-')&&dates[selected]==='reserved';
  const selectedNote=selectedVisible?publicReservationWorkLabel(reservationNotes[selected]||''):'';
  const detail=selectedVisible
    ?'<div class="availability-reservation-detail" role="status"><strong>'+htmlAttr(availabilityPublicDateLabel(selected))+' 예약</strong><span>'+htmlAttr(selectedNote||'예약된 작업입니다.')+'</span></div>'
    :'';

  root.innerHTML=
    '<div class="availability-calendar-inner">'+
      '<div class="availability-calendar-nav">'+
        '<button type="button" data-availability-shift="-1" aria-label="이전 달">‹</button>'+
        '<strong>'+view.year+'.'+String(view.month).padStart(2,'0')+'</strong>'+
        '<button type="button" data-availability-shift="1" aria-label="다음 달">›</button>'+
      '</div>'+
      '<div class="availability-weekdays">'+weekdayLabels.map((x,i)=>'<span class="'+(i===0?'is-sunday':i===6?'is-saturday':'')+'">'+x+'</span>').join('')+'</div>'+
      '<div class="availability-days">'+cells.join('')+'</div>'+
      detail+
    '</div>';

  root.querySelectorAll('[data-availability-shift]').forEach(button=>button.onclick=()=>{
    availabilityCalendarView=availabilityMonthShift(availabilityCalendarView,Number(button.dataset.availabilityShift||0));
    availabilitySelectedReservationDate='';
    renderAvailabilityCalendar(S||s);
    requestAnimationFrame(()=>window.dispatchEvent(new Event('artmug-sections-changed')))
  });
  root.querySelectorAll('[data-reservation-date]').forEach(button=>button.onclick=()=>{
    const date=String(button.dataset.reservationDate||'');
    availabilitySelectedReservationDate=availabilitySelectedReservationDate===date?'':date;
    renderAvailabilityCalendar(S||s);
    requestAnimationFrame(()=>window.dispatchEvent(new Event('artmug-sections-changed')))
  });
  requestAnimationFrame(()=>window.dispatchEvent(new Event('artmug-sections-changed')))
}

function renderAuthorIntro(s){
  const on=!!s.authorEnabled,sec=$('authorIntro');
  sec.hidden=!on;
  if(!on)return;
  const im=$('authorImage'),hasImage=!!s.aboutImage;
  sec.classList.toggle('has-image',hasImage);
  if(hasImage){im.src=media(s.aboutImage);im.hidden=false}else{im.removeAttribute('src');im.hidden=true}
  set('authorName',s.authorName||'CHILGONG DESIGN');
  set('authorText',s.authorText||'');
  $('authorText').style.fontSize=(s.authorFontSize||15)+'px'
}
function renderEvents(s){
  const on=!!s.eventsEnabled,sec=$('eventsSection');sec.hidden=!on;if(!on)return;
  set('eventsKicker',s.eventsKicker||'OPEN EVENT');
  set('eventsTitle',s.eventsTitle||'오픈 기념 이벤트 안내');
  const text=String(s.eventsText||'').trim();
  set('eventsText',text);
  $('eventsText').hidden=!text;
  $('eventsTitle').style.fontSize=(s.eventsTitleFontSize||22)+'px';
  $('eventsText').style.fontSize=(s.eventsFontSize||15)+'px';

  const offer=$('eventOffer');
  const items=(Array.isArray(s.eventsItems)?s.eventsItems:[]).map(x=>({
    label:String(x?.label||'').trim(),
    oldPrice:Number(x?.oldPrice||0),
    newPrice:Number(x?.newPrice||0)
  })).filter(x=>x.label&&x.oldPrice>0&&x.newPrice>0);
  const fmt=n=>new Intl.NumberFormat('ko-KR').format(Math.max(0,Math.round(n)));
  const discounts=items.map(x=>Math.max(0,x.oldPrice-x.newPrice)).filter(v=>v>0);
  const discount=discounts[0]||2000;
  const note=String(s.eventsNote||'※ 움짤프사 + 상단배너 둘 다 주문해도 중복 할인은 적용되지 않습니다.').trim();

  offer.hidden=!items.length;
  if(items.length){
    const rows=items.map(x=>`<div class="event-price-item"><span class="event-price-label">${htmlAttr(x.label)}</span><div class="event-price-row"><del>${fmt(x.oldPrice)}원</del><span class="event-price-arrow">→</span><b>${fmt(x.newPrice)}원</b></div></div>`).join('');
    offer.innerHTML=`<div class="event-offer-summary"><span>리뷰 작성 시</span><strong>${fmt(discount)}원 할인</strong></div><div class="event-price-list">${rows}</div>${note?`<p class="event-offer-note">${htmlAttr(note)}</p>`:''}`
  }else{
    offer.innerHTML=''
  }
}

function safeNoticeTextHtml(value){
  return String(value??'')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/\r?\n/g,'<br>')
}
function safeNoticeColor(value){
  const v=String(value||'').trim();
  if(/^#[0-9a-f]{3,8}$/i.test(v))return v;
  if(/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(v))return v;
  return ''
}
function noticeRichHtml(raw,fallback){
  const source=String(raw||'').trim();
  if(!source)return safeNoticeTextHtml(fallback);
  const template=document.createElement('template');
  template.innerHTML=source;
  const serialize=node=>{
    if(node.nodeType===Node.TEXT_NODE)return safeNoticeTextHtml(node.nodeValue);
    if(node.nodeType!==Node.ELEMENT_NODE)return '';
    const tag=node.tagName.toUpperCase();
    const inner=Array.from(node.childNodes).map(serialize).join('');
    if(tag==='BR')return '<br>';
    if(tag==='B'||tag==='STRONG')return '<strong>'+inner+'</strong>';
    if(tag==='FONT'||tag==='SPAN'){
      const color=safeNoticeColor(tag==='FONT'?node.getAttribute('color'):node.style.color);
      return color?'<span style="color:'+color+'">'+inner+'</span>':inner
    }
    if(tag==='DIV'||tag==='P')return inner+'<br>';
    return inner
  };
  return Array.from(template.content.childNodes).map(serialize).join('').replace(/(?:<br>)+$/,'')
}
function renderNotices(items){
  const visible=(Array.isArray(items)?items:[]).filter(x=>x&&x.enabled!==false);
  $('noticeItems').innerHTML=visible.map((x,i)=>{
    const description=noticeRichHtml(x.descriptionRich,x.description);
    return `
      <article class="notice-item">
        <span class="notice-index" aria-hidden="true">${i+1}</span>
        <div class="notice-message">
          <span class="notice-item-description">${description}</span>
        </div>
      </article>
    `
  }).join('')
}

function guideDefaults(){
  return {
    enabled:true,kicker:'PROFILE OPTIONS',title:'움짤 프사 옵션 구성',subtitle:'',
    options:[
      {key:'a',badge:'A',title:'기본 움짤 프사',description:'원하시는 색상과 키워드를 바탕으로, 분위기에 어울리는 디자인 요소를 더해 제작하는 방식입니다.',details:['간단한 키워드만 전달해 주셔도 전체적인 무드에 맞춰 오마카세 형식으로 제작해드립니다.'],note:'',referenceImage:'',buttonLabel:'디자인 보러가기',targetKind:'portfolio',targetCategory:'profile'}
    ]
  }
}
function renderBackgroundGuide(s){
  const sec=$('backgroundTypeSection');if(!sec)return;
  const d=guideDefaults(),raw=s.backgroundGuide&&typeof s.backgroundGuide==='object'?s.backgroundGuide:{},g={...d,...raw};
  g.options=d.options.map((base,i)=>({...base,...((raw.options||[])[i]||{})})).filter(x=>String(x.targetKind||'')!=='fixed');
  sec.hidden=g.enabled===false;
  if(sec.hidden)return;
  set('backgroundGuideKicker',g.kicker||'');
  set('backgroundGuideTitle',g.title||'움짤 프사 옵션 구성');
  set('backgroundGuideSubtitle',g.subtitle||'배경 디자인 유형');
  const grid=$('backgroundTypeGrid');
  grid.innerHTML=g.options.map((x,i)=>{
    const details=(Array.isArray(x.details)?x.details:[]).filter(Boolean);
    const targetAvailable=x.targetKind==='fixed'
      ? !!s.fixedEnabled&&Array.isArray(s.fixedProducts)&&s.fixedProducts.some(p=>p&&p.enabled!==false&&Array.isArray(p.previews)&&p.previews.some(v=>v&&v.file&&v.enabled!==false))
      : visiblePortfolioCats(s.portfolioCategories||[]).some(c=>c.id===x.targetCategory);
    const referencePath=x.referenceImage||(i===0?s.comparisonAImage:s.comparisonBImage)||'';
    const reference=referencePath?`<div class="background-type-reference"><img src="${esc(media(referencePath))}" alt="${htmlAttr(x.title||'')} 참고 움" loading="lazy"></div>`:'';
    return `<article class="background-type-card">
      <span class="background-type-letter">${htmlAttr(x.badge||String.fromCharCode(65+i))}</span>
      <h3>${htmlAttr(x.title||'')}</h3>
      <div class="background-type-content ${reference?'has-reference':''}">
        ${reference}
        ${x.description?`<p class="background-type-description">${htmlAttr(x.description)}</p>`:''}
        <div class="background-type-secondary">
          ${details.length?`<ul class="background-type-details">${details.map(v=>`<li>${htmlAttr(v)}</li>`).join('')}</ul>`:''}
          ${x.note?`<p class="background-type-note">${htmlAttr(x.note)}</p>`:''}
        </div>
      </div>
      <button type="button" class="background-type-jump" data-guide-kind="${htmlAttr(x.targetKind||'')}" data-guide-category="${htmlAttr(x.targetCategory||'')}" ${targetAvailable?'':'disabled'}>${htmlAttr(x.buttonLabel||'디자인 보기')}</button>
    </article>`
  }).join('');
  grid.querySelectorAll('[data-guide-kind]').forEach(b=>b.onclick=()=>jumpToGuideTarget(b.dataset.guideKind,b.dataset.guideCategory))
}
function jumpToGuideTarget(kind,category){
  if(kind==='fixed'){
    requestAnimationFrame(()=>document.getElementById('showcaseSectionV2')?.scrollIntoView({behavior:'smooth',block:'start'}));
    return
  }
  if(kind==='portfolio'){
    const cats=visiblePortfolioCats(S?.portfolioCategories||[]);
    if(!cats.some(c=>c.id===category))return;
    portfolioState.category=category;portfolioState.page=1;
    renderPortfolioTabs(cats);loadPortfolio();
    requestAnimationFrame(()=>$('portfolioSection')?.scrollIntoView({behavior:'smooth',block:'start'}))
  }
}
function visibleCats(xs){return (xs||[]).filter(function(x){return x.enabled!==false})}
function visiblePortfolioCats(xs){
  return visibleCats(xs).filter(x=>x.id!=='profile-b'&&x.id!=='profile-c'&&!x.hiddenLegacy)
}

function inquirySchema(){
  const v=S?.inquiryV3;
  return v&&v.enabled!==false&&v.version>=3?v:null
}
function inquiryTypes(){
  const v=inquirySchema();
  if(v){
    const designs=v.designs||{};
    return (Array.isArray(v.designOrder)?v.designOrder:Object.keys(designs))
      .map(id=>designs[id])
      .filter(x=>x&&(x.enabled!==false||x.comingSoon===true))
      .map(x=>({...x,disabled:x.enabled===false,displayLabel:x.enabled===false&&x.comingSoon?String(x.label||x.id)+' (추가예정)':String(x.label||x.id)}))
  }
  return visibleCats((S&&S.designTypes)||[])
}
function inquiryType(id){
  const v=inquirySchema();
  if(v)return v.designs?.[id]||{};
  return ((S&&S.designTypes)||[]).find(function(x){return x.id===id})||{}
}
function isProfileInquiryType(t){
  const id=String(t?.id||''),label=String(t?.label||'').replace(/\s/g,'');
  return id==='profile'||id==='profile-a'||label.includes('움짤프사')||label.includes('움짤프로필')
}
function isFourCutInquiryType(t){
  const id=String(t?.id||'').toLowerCase(),label=String(t?.label||'').replace(/\s/g,'');
  return id==='fourcut'||/four-cut|4cut/.test(id)||label.includes('인생네컷')
}
function isBannerInquiryType(t){
  const id=String(t?.id||''),label=String(t?.label||'').replace(/\s/g,'');
  return id==='soopBanner'||label.includes('배너')
}
function showsContentField(t){
  return t?.showContentField===true||t?.showBannerTextField===true||String(t?.id||'')==='soopBanner'
}
function inquiryPricing(){
  const p=S?.quoteConfig?.pricingV2;
  return p&&typeof p==='object'?p:{designs:{},profileModes:{},profileTypes:{},bannerTypes:{},bottomTypes:{},fourCutTypes:{},signatureTypes:{},options:{},customOptions:[]}
}
function inquiryPrice(v){return Math.max(0,Number(v||0))}
function inquiryProfileModesFromCard(card){
  const raw=String(card?.dataset?.profileModes||'').split(',').map(x=>x.trim()).filter(x=>x&&x!=='fixed');
  if(raw.length)return [...new Set(raw)];
  const legacy=String(card?.dataset?.profileMode||'').trim();
  return legacy&&legacy!=='fixed'?[legacy]:[]
}
function inquiryOption(key,fallbackLabel){
  const x=inquiryPricing().options?.[key]||{};
  return {...x,id:String(x.id||key),label:String(x.label||fallbackLabel||key),price:inquiryPrice(x.price)}
}
function inquiryProfileMode(key,fallbackLabel){
  const x=inquiryPricing().profileModes?.[key]||{};
  return {...x,id:String(x.id||key),label:String(x.label||fallbackLabel||key),price:x.price==null?null:inquiryPrice(x.price)}
}
function inquiryProfileType(key){
  key=['A','B'].includes(String(key).toUpperCase())?String(key).toUpperCase():'A';
  const guide=S?.profileTypeGuide?.[key]||{},x=inquiryPricing().profileTypes?.[key]||{};
  return {...x,id:key,label:String(x.label||('움짤프사 '+key+' · '+String(guide.title||(key==='A'?'기본':'심플')))),price:inquiryPrice(x.price)}
}
function inquiryBannerType(key){
  key=['A','B'].includes(String(key).toUpperCase())?String(key).toUpperCase():'B';
  const guide=S?.bannerTypeGuide?.[key]||{},x=inquiryPricing().bannerTypes?.[key]||{};
  return {...x,id:key,label:String(x.label||('TYPE '+key+' · '+String(guide.title||key))),price:inquiryPrice(x.price)}
}
function inquiryBottomType(key,fallbackLabel){
  const x=inquiryPricing().bottomTypes?.[key]||{};
  return {...x,id:String(x.id||key),label:String(x.label||fallbackLabel||key),price:inquiryPrice(x.price)}
}
function inquiryFourCutType(key,fallbackLabel){
  const x=inquiryPricing().fourCutTypes?.[key]||{};
  return {...x,id:String(x.id||key),label:String(x.label||fallbackLabel||key),price:inquiryPrice(x.price)}
}
function inquirySignatureType(key,fallbackLabel){
  const x=inquiryPricing().signatureTypes?.[key]||{};
  return {...x,id:String(x.id||key),label:String(x.label||fallbackLabel||key),price:inquiryPrice(x.price)}
}
function inquiryDesignPriceForType(t){
  const designs=inquiryPricing().designs||{},id=String(t?.id||''),label=String(t?.label||'').replace(/\s/g,'');
  if(id==='profile')return designs.profile||{id:'profile',pricing:'profileMode'};
  if(id==='soopBanner')return {id:'soopBanner',pricing:'bannerGroup'};
  if(id==='fourCut')return designs.fourCut||{id:'fourCut',pricing:'fourCutType'};
  if(id==='signature')return designs.signature||{id:'signature',pricing:'signatureType'};
  const entries=Object.values(designs);
  const exact=entries.find(x=>String(x?.typeId||'')&&String(x.typeId)===id);
  if(exact)return exact;
  if(isProfileInquiryType(t))return designs.profile||{id:'profile',pricing:'profileMode'};
  if(isFourCutInquiryType(t))return designs.fourCut||{id:'fourCut',pricing:'fourCutType'};
  if(label.includes('상단배너'))return designs.topBanner||{id:'topBanner',price:0};
  if(label.includes('플로팅배너'))return designs.floatingBanner||{id:'floatingBanner',price:0};
  if(label.includes('하단배너'))return designs.bottomBanner||{id:'bottomBanner',pricing:'bottomType'};
  return null
}
function inquiryCustomOptions(){
  return (Array.isArray(inquiryPricing().customOptions)?inquiryPricing().customOptions:[]).filter(x=>x&&x.enabledInInquiry!==false)
}
function inquiryQuantityOptions(t){
  if(isProfileInquiryType(t))return [
    {key:'nameOnlyChangeQty',label:inquiryOption('nameOnlyChange','움짤프사 · 이름 변경').label},
    {key:'profileChangeQty',label:inquiryOption('profileChange','움짤프사 · 이름/움짤 변경').label}
  ];
  if(isFourCutInquiryType(t))return [
    {key:'sameDesignColorChangeQty',label:inquiryOption('sameDesignColorChange','동일 디자인 · 색상 변경').label}
  ];
  if(isBannerInquiryType(t))return [
    {key:'textChangeQty',label:inquiryOption('textImageChange','배너 · 텍스트/이미지 변경').label}
  ];
  return []
}
function inquiryQuantityOptionsForTypes(types){
  const seen=new Set(),out=[];
  (types||[]).forEach(t=>inquiryQuantityOptions(t).forEach(o=>{
    if(!seen.has(o.key)){seen.add(o.key);out.push(o)}
  }));
  return out
}
function htmlAttr(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
function requiredLabel(text){return '<span class="field-label-row"><span>'+htmlAttr(text)+'</span><small class="required-badge">필수</small></span>'}
function updateInquiryQuestionNumbers(){
  const form=document.querySelector('.contact-form');
  if(!form)return;
  if(inquirySchema())return;
  let number=0;
  form.querySelectorAll('[data-question-title]').forEach(function(el){
    const hiddenParent=el.closest('[hidden]');
    const visible=!hiddenParent&&el.getClientRects().length>0;
    if(!visible){delete el.dataset.questionNumber;return}
    el.dataset.questionNumber=String(++number)
  })
}
window.updateInquiryQuestionNumbers=updateInquiryQuestionNumbers;

function readV3Map(card){
  const out={};
  if(!card)return out;
  const checkboxKeys=new Set(Array.from(card.querySelectorAll('input[type="checkbox"][data-v3-field]')).map(el=>String(el.dataset.v3Field||'')).filter(Boolean));
  checkboxKeys.forEach(key=>{out[key]=[]});
  card.querySelectorAll('[data-v3-field]').forEach(el=>{
    const key=String(el.dataset.v3Field||'');if(!key)return;
    if(el.type==='checkbox'){
      if(!el.checked)return;
      if(!Array.isArray(out[key]))out[key]=[];
      out[key].push(el.value||'1');
      return
    }
    if(el.type==='radio'){
      if(el.checked)out[key]=el.value;
      return
    }
    out[key]=el.value
  });
  return out
}
window.readV3Map=readV3Map;
function v3Remember(card,map){
  card.__v3State={...(card.__v3State||{}),...(map||{})};
  return card.__v3State
}
function v3Value(state,key,fallback=''){
  const v=state?.[key];
  return v==null?fallback:v
}
function v3Array(state,key){
  const v=state?.[key];
  if(Array.isArray(v))return v;
  return v==null||v===''?[]:[v]
}
function v3Checked(state,key,value){
  return v3Array(state,key).map(String).includes(String(value))
}
function v3RequiredMark(required){return required?'<small class="required-badge">필수</small>':''}
function v3FieldVisible(field,state){
  if(!field||field.enabled===false)return false;
  const key=String(field.conditionKey||''),expected=String(field.conditionValue||'');
  if(!key||!expected)return true;
  const actual=state?.[key];
  return Array.isArray(actual)?actual.map(String).includes(expected):String(actual??'')===expected
}
function v3FieldHtml(field,prefix,rid,state){
  if(!v3FieldVisible(field,state))return'';
  if(String(field?.id||'')==='concept'||String(field?.label||'').includes('원하는 디자인 컨셉 및 색상'))field={...field,placeholder:'원하시는 디자인 요소와 색상을 각각 최소 1가지 이상 전달해 주세요'};
  const key=prefix+'.'+String(field.id||'field'),label=String(field.label||'항목'),type=String(field.type||'text'),value=v3Value(state,key,''),help=String(field.help||'').trim(),helpHtml=help?'<small class="field-help">'+htmlAttr(help)+'</small>':'';
  const cls='inquiry-v3-field '+(field.wide?'is-wide':'')+(field.required?' is-required':'');
  if(type==='radio'||type==='multi'){
    const opts=Array.isArray(field.options)?field.options:[];
    return '<fieldset class="'+cls+' inquiry-v3-choice-field"><legend>'+htmlAttr(label)+v3RequiredMark(field.required)+'</legend><div class="choice-row">'+opts.map(opt=>{
      const raw=typeof opt==='object'?String(opt.value??opt.label??''):String(opt);
      const text=typeof opt==='object'?String(opt.label??opt.value??''):String(opt);
      const inputType=type==='multi'?'checkbox':'radio';
      const checked=type==='multi'?v3Checked(state,key,raw):String(value)===raw;
      return '<label class="choice-pill"><input type="'+inputType+'" data-v3-field="'+htmlAttr(key)+'" '+(field.required?'data-v3-required="1" ':'')+'name="v3-'+htmlAttr(rid)+'-'+htmlAttr(key)+'" value="'+htmlAttr(raw)+'" '+(checked?'checked':'')+'><span>'+htmlAttr(text)+'</span></label>'
    }).join('')+'</div>'+helpHtml+'</fieldset>'
  }
  if(type==='textarea'){
    return '<label class="'+cls+'"><span class="inquiry-field-title">'+htmlAttr(label)+v3RequiredMark(field.required)+'</span><textarea data-v3-field="'+htmlAttr(key)+'" '+(field.required?'data-v3-required="1" ':'')+'placeholder="'+htmlAttr(field.placeholder||'')+'">'+htmlAttr(value)+'</textarea>'+helpHtml+'</label>'
  }
  if(type==='number'){
    return '<label class="'+cls+'"><span class="inquiry-field-title">'+htmlAttr(label)+v3RequiredMark(field.required)+'</span><input type="number" data-v3-field="'+htmlAttr(key)+'" '+(field.required?'data-v3-required="1" ':'')+'min="'+htmlAttr(field.min??0)+'" step="'+htmlAttr(field.step??1)+'" value="'+htmlAttr(value)+'" placeholder="'+htmlAttr(field.placeholder||'')+'">'+helpHtml+'</label>'
  }
  return '<label class="'+cls+'"><span class="inquiry-field-title">'+htmlAttr(label)+v3RequiredMark(field.required)+'</span><input type="text" data-v3-field="'+htmlAttr(key)+'" '+(field.required?'data-v3-required="1" ':'')+'value="'+htmlAttr(value)+'" placeholder="'+htmlAttr(field.placeholder||'')+'">'+helpHtml+'</label>'
}
function v3QtyHtml(fieldKey,label,value){
  const n=Math.max(0,Math.floor(Number(value||0)));
  return '<div class="inquiry-qty-row inquiry-v3-qty-row"><span class="inquiry-qty-label">'+htmlAttr(label)+'</span><div class="inquiry-qty-control">'+
    '<button type="button" class="inquiry-qty-button" data-qty-field="'+htmlAttr(fieldKey)+'" data-qty-delta="-1" aria-label="'+htmlAttr(label)+' 수량 감소">−</button>'+
    '<input class="inquiry-qty-input" data-field="'+htmlAttr(fieldKey)+'" data-v3-field="'+htmlAttr(fieldKey==='textChangeQty'?'banner.textChangeQty':fieldKey==='sameDesignColorChangeQty'?'fourCut.colorChangeQty':fieldKey==='chekiFanCharacterQty'?'cheki.fanCharacterQty':fieldKey)+'" type="number" min="0" step="1" inputmode="numeric" value="'+n+'" aria-label="'+htmlAttr(label)+' 수량">'+
    '<button type="button" class="inquiry-qty-button" data-qty-field="'+htmlAttr(fieldKey)+'" data-qty-delta="1" aria-label="'+htmlAttr(label)+' 수량 증가">+</button>'+
  '</div></div>'
}
function v3DesignCardHead(label){
  return '<div class="inquiry-design-card-head"><strong>'+htmlAttr(label)+'</strong></div>'
}
function renderV3BannerCard(card,design,state){
  const rid=card.dataset.requestId||'0',kinds=(Array.isArray(design.bannerKinds)?design.bannerKinds:[]).filter(x=>x.enabled!==false),selected=v3Array(state,'bannerKinds');
  const selectedBottom=selected.includes('bottomBanner'),bottomTypes=['bottom1','bottom3','bottom6'].map(k=>inquiryBottomType(k,k)).filter(x=>x.enabledInInquiry!==false);
  let html='<section class="inquiry-design-detail-card" data-design-card="soopBanner">'+v3DesignCardHead(design.label||'SOOP 배너')+
    '<fieldset class="inquiry-v3-field inquiry-v3-choice-field"><legend>배너 종류'+v3RequiredMark(true)+'</legend><div class="choice-row">'+
      kinds.map(x=>'<label class="choice-pill"><input type="checkbox" data-v3-field="bannerKinds" data-v3-rerender="1" value="'+htmlAttr(x.id)+'" '+(selected.includes(x.id)?'checked':'')+'><span>'+htmlAttr(x.label)+'</span></label>').join('')+
    '</div></fieldset>';
  if(selectedBottom){
    html+='<fieldset class="inquiry-v3-field inquiry-v3-choice-field"><legend>하단배너 종류'+v3RequiredMark(true)+'</legend><div class="choice-row">'+
      bottomTypes.map(x=>'<label class="choice-pill"><input type="checkbox" data-v3-field="bottomTypes" data-v3-rerender="1" value="'+htmlAttr(x.id)+'" '+(v3Checked(state,'bottomTypes',x.id)?'checked':'')+'><span>'+htmlAttr(x.label)+'</span></label>').join('')+
    '</div></fieldset>'
  }
  if(S?.bannerTypeEnabled!==false&&selected.length){
    html+='<div class="inquiry-v3-banner-types">'+selected.map(kind=>{
      const k=kinds.find(x=>x.id===kind),key='banner.type.'+kind,val=String(v3Value(state,key,'B'));
      return '<fieldset class="inquiry-v3-field inquiry-v3-choice-field"><legend>'+htmlAttr(k?.label||kind)+' TYPE</legend><div class="choice-row">'+
        ['A','B'].map(t=>{const type=inquiryBannerType(t);return '<label class="choice-pill"><input type="radio" data-v3-field="'+htmlAttr(key)+'" name="v3-'+rid+'-'+htmlAttr(key)+'" value="'+t+'" '+(val===t?'checked':'')+'><span>'+htmlAttr(type.label)+'</span></label>'}).join('')+
      '</div></fieldset>'
    }).join('')+'</div>'
  }
  html+='<div class="inquiry-v3-field-grid">'+
    v3FieldHtml({id:'concept',label:design.conceptLabel||'원하는 디자인 컨셉 및 색상',type:'textarea',required:true,placeholder:S?.conceptPlaceholder||'',wide:true},'banner',rid,state)+
    v3FieldHtml({id:'content',label:design.contentLabel||'내용 입력',type:'textarea',required:true,placeholder:S?.bannerTextPlaceholder||'',wide:true},'banner',rid,state)+
  '</div>';
  html+='<div class="inquiry-v3-design-options">'+v3QtyHtml('textChangeQty',inquiryOption('textImageChange',design.textChangeLabel||'배너 · 텍스트/이미지 변경').label,v3Value(state,'banner.textChangeQty',0))+'</div>';
  (design.customFields||[]).filter(x=>x.enabled!==false).forEach(field=>{html+=v3FieldHtml(field,'banner.custom',rid,state)});
  return html+'</section>'
}
function renderV3FourCutCard(card,design,state){
  const rid=card.dataset.requestId||'0',types=(Array.isArray(design.types)?design.types:[]).filter(x=>x.enabled!==false),selected=v3Array(state,'fourCut.type').map(String);
  let html='<section class="inquiry-design-detail-card" data-design-card="fourCut">'+v3DesignCardHead(design.label||'인생네컷')+
    '<fieldset class="inquiry-v3-field inquiry-v3-choice-field"><legend>인생네컷 종류</legend><div class="choice-row">'+
      types.map(x=>'<label class="choice-pill"><input type="checkbox" data-v3-field="fourCut.type" data-v3-rerender="1" value="'+htmlAttr(x.id)+'" '+(selected.includes(String(x.id))?'checked':'')+'><span>'+htmlAttr(x.label)+'</span></label>').join('')+
    '</div></fieldset>'+
    '<div class="inquiry-v3-field-grid">'+v3FieldHtml({id:'concept',label:design.conceptLabel||'원하는 디자인 컨셉 및 색상',type:'textarea',required:false,placeholder:S?.conceptPlaceholder||'',wide:true},'fourCut',rid,state)+'</div>'+
    '<div class="inquiry-v3-design-options">'+v3QtyHtml('sameDesignColorChangeQty',inquiryOption('sameDesignColorChange',design.colorChangeLabel||'동일 디자인 · 색상 변경').label,v3Value(state,'fourCut.colorChangeQty',0))+'</div>';
  (design.customFields||[]).filter(x=>x.enabled!==false).forEach(field=>{html+=v3FieldHtml({...field,required:false},'fourCut.custom',rid,state)});
  return html+'</section>'
}
function renderV3ChekiCard(card,design,state){
  const rid=card.dataset.requestId||'0';
  let html='<section class="inquiry-design-detail-card" data-design-card="cheki">'+v3DesignCardHead(design.label||'체키틀')+
    '<div class="inquiry-v3-field-grid">'+
      v3FieldHtml({id:'concept',label:design.conceptLabel||'원하는 디자인 컨셉 및 색상',type:'textarea',required:false,placeholder:S?.conceptPlaceholder||'',wide:true},'cheki',rid,state)+
    '</div>'+
    '<div class="inquiry-v3-design-options">'+
      v3QtyHtml('chekiFanCharacterQty',inquiryOption('chekiFanCharacter',design.fanCharacterLabel||'팬캐릭터 그림 추가').label,v3Value(state,'cheki.fanCharacterQty',0))+
    '</div>';
  (design.customFields||[]).filter(x=>x.enabled!==false).forEach(field=>{html+=v3FieldHtml({...field,required:false},'cheki.custom',rid,state)});
  return html+'</section>'
}
function renderV3SignatureCard(card,design,state){
  const rid=card.dataset.requestId||'0',counts=(Array.isArray(design.counts)?design.counts:[]).filter(x=>x.enabled!==false),modes=(Array.isArray(design.modes)?design.modes:[]).filter(x=>x.enabled!==false),count=String(v3Value(state,'signature.count','')),mode=String(v3Value(state,'signature.mode',''));
  let html='<section class="inquiry-design-detail-card" data-design-card="signature">'+v3DesignCardHead(design.label||'시그풍')+
    '<fieldset class="inquiry-v3-field inquiry-v3-choice-field"><legend>시그풍 종류'+v3RequiredMark(true)+'</legend><div class="choice-row">'+
      counts.map(x=>'<label class="choice-pill"><input type="radio" data-v3-field="signature.count" data-v3-rerender="1" name="v3-sign-count-'+rid+'" value="'+htmlAttr(x.id)+'" '+(count===String(x.id)?'checked':'')+'><span>'+htmlAttr(x.label)+'</span></label>').join('')+
    '</div></fieldset>';
  if(count==='custom')html+=v3FieldHtml({id:'customQty',label:'갯수 직접입력',type:'number',required:true,min:1,step:1,placeholder:'1 이상의 숫자'},'signature',rid,state);
  html+='<fieldset class="inquiry-v3-field inquiry-v3-choice-field"><legend>디자인 신청 방식'+v3RequiredMark(true)+'</legend><div class="choice-row">'+
    modes.map(x=>'<label class="choice-pill"><input type="radio" data-v3-field="signature.mode" data-v3-rerender="1" name="v3-sign-mode-'+rid+'" value="'+htmlAttr(x.id)+'" '+(mode===String(x.id)?'checked':'')+'><span>'+htmlAttr(x.label)+'</span></label>').join('')+
  '</div></fieldset>';
  if(mode){
    html+='<div class="inquiry-v3-field-grid">'+
      v3FieldHtml({id:'content',label:'시그풍 숫자 및 내용',type:'textarea',required:true,placeholder:'숫자와 문구를 여러 줄로 작성해주세요',wide:true},'signature',rid,state)+
      (mode==='omakase'
        ?v3FieldHtml({id:'colors',label:'색상 입력',type:'textarea',required:true,placeholder:'원하는 색상 / 싫어하는 색상을 작성해주세요',wide:true},'signature',rid,state)
        :v3FieldHtml({id:'concept',label:'원하는 디자인 컨셉 및 색상',type:'textarea',required:true,placeholder:'원하시는 디자인 요소와 색상을 각각 최소 1가지 이상 전달해 주세요',wide:true},'signature',rid,state))+
    '</div>'
  }
  (design.customFields||[]).filter(x=>x.enabled!==false).forEach(field=>{html+=v3FieldHtml(field,'signature.custom',rid,state)});
  return html+'</section>'
}
function renderV3GenericCard(card,design,state){
  const rid=card.dataset.requestId||'0';
  let html='<section class="inquiry-design-detail-card" data-design-card="'+htmlAttr(design.id||'custom')+'">'+v3DesignCardHead(design.label||'새 디자인')+
    '<div class="inquiry-v3-field-grid">';
  (design.customFields||[]).filter(x=>x.enabled!==false).forEach(field=>{html+=v3FieldHtml(field,'generic.'+design.id,rid,state)});
  html+='</div></section>';
  return html
}
function renderInquiryCommonSections(card,prev,state){
  const host=card.querySelector('.inquiry-v3-global-sections');if(!host)return;
  const schema=inquirySchema(),common=schema?.common||{};
  const optionOrder=Array.isArray(common.optionOrder)?common.optionOrder:['sameDay','fast','private'];
  const checkboxOptions=optionOrder.map(k=>inquiryOption(k,k)).filter(o=>o.enabledInInquiry!==false).concat(inquiryCustomOptions().map(x=>({id:String(x.id||''),label:String(x.label||'추가 옵션'),price:inquiryPrice(x.price),custom:true,enabledInInquiry:x.enabledInInquiry!==false})));
  const extraValue=v3Value(state,'extraRequest',prev.extra||'');
  host.innerHTML='<section class="inquiry-v3-common-section inquiry-v3-extra-section"><div class="inquiry-v3-step-heading"><span class="inquiry-v3-step-number">5</span><div><strong>'+htmlAttr(common.extraLabel||'추가 요청사항')+'</strong></div></div>'+
    '<textarea data-field="extra" data-v3-field="extraRequest" placeholder="'+htmlAttr(common.extraPlaceholder||'')+'">'+htmlAttr(extraValue)+'</textarea></section>'+
    '<section class="inquiry-v3-common-section inquiry-v3-option-section"><div class="inquiry-v3-step-heading"><span class="inquiry-v3-step-number">6</span><div><strong>추가 옵션</strong></div></div><div class="check-grid">'+
      checkboxOptions.map(o=>'<label class="choice-pill"><input data-field="extraOption" data-quote-option-id="'+htmlAttr(o.id)+'" type="checkbox" value="'+htmlAttr(o.label)+'" '+((prev.optionIds||[]).includes(o.id)||(prev.options||[]).includes(o.label)?'checked':'')+'><span>'+htmlAttr(o.label)+'</span></label>').join('')+
    '</div></section>';
  host.querySelectorAll('[data-v3-field]').forEach(el=>{
    const sync=()=>{card.__v3State={...card.__v3State,...readV3Map(card)};window.refreshInquiryEstimate?.()};
    el.addEventListener(el.tagName==='TEXTAREA'||['text','number','url'].includes(el.type)?'input':'change',sync)
  });
  const sameDay=host.querySelector('input[data-quote-option-id="sameDay"]'),fast=host.querySelector('input[data-quote-option-id="fast"]');
  if(sameDay&&fast){
    sameDay.addEventListener('change',()=>{if(sameDay.checked)fast.checked=false});
    fast.addEventListener('change',()=>{if(fast.checked)sameDay.checked=false})
  }
  bookingRender();
}
function renderRequestFieldsV3(card,typeIds,prev){
  prev=prev||{};
  const state=v3Remember(card,prev.v3||readV3Map(card));
  const schema=inquirySchema(),designs=schema?.designs||{},fields=card.querySelector('.request-fields');
  const selected=(typeIds||[]).map(id=>designs[id]).filter(Boolean);
  let html='<div class="inquiry-v3-step-heading inquiry-v3-detail-heading"><span class="inquiry-v3-step-number">3</span><div><strong>상세 옵션</strong></div></div>';
  if(selected.length){
    html+='<div class="inquiry-design-cards">';
    selected.forEach(design=>{
      if(design.id==='profile')html+='<section class="inquiry-design-detail-card" data-design-card="profile">'+v3DesignCardHead(design.label||'움짤프사')+'<div data-v3-profile-slot></div></section>';
      else if(design.id==='soopBanner')html+=renderV3BannerCard(card,design,state);
      else if(design.id==='fourCut')html+=renderV3FourCutCard(card,design,state);
      else if(design.id==='cheki')html+=renderV3ChekiCard(card,design,state);
      else if(design.id==='signature')html+=renderV3SignatureCard(card,design,state);
      else html+=renderV3GenericCard(card,design,state);
    });
    html+='</div>'
  }
  fields.innerHTML=html;
  renderInquiryCommonSections(card,prev,state);

  fields.querySelectorAll('[data-v3-rerender]').forEach(el=>el.addEventListener('change',()=>{
    const now={...card.__v3State,...readV3Map(card)};card.__v3State=now;
    renderRequestFieldsV3(card,typeIds,{...readRequestValues(card),v3:now});
    clearRequiredMessageIfComplete()
  }));
  fields.querySelectorAll('[data-v3-field]').forEach(el=>{
    const sync=()=>{card.__v3State={...card.__v3State,...readV3Map(card)};window.refreshInquiryEstimate?.()};
    el.addEventListener(el.tagName==='TEXTAREA'||['text','number','url'].includes(el.type)?'input':'change',sync)
  });
  fields.querySelectorAll('[data-qty-field]').forEach(btn=>btn.onclick=()=>{
    const input=fields.querySelector('[data-field="'+CSS.escape(btn.dataset.qtyField)+'"]');if(!input)return;
    input.value=String(Math.max(0,Math.floor(Number(input.value||0))+Number(btn.dataset.qtyDelta||0)));
    input.dispatchEvent(new Event('input',{bubbles:true}))
  });
  fields.querySelectorAll('.inquiry-qty-input').forEach(input=>input.addEventListener('blur',()=>{input.value=String(Math.max(0,Math.floor(Number(input.value||0))))}));
  requestAnimationFrame(()=>window.dispatchEvent(new Event('artmug-sections-changed')))
}
function renderInquiryForm(){
  const schema=inquirySchema(),broadcast=schema?.broadcast||{};
  const nickname=$('nicknameInput');
  if(nickname){
    nickname.placeholder=broadcast.nicknamePlaceholder||S.nicknamePlaceholder||'방송 닉네임과 주소를 입력해주세요';
    nickname.value='';
    nickname.classList.remove('is-required-missing');
    nickname.setAttribute('aria-invalid','false')
  }
  const container=$('requestsContainer');container.innerHTML='';requestSeq=0;
  const types=inquiryTypes();
  if(!types.length){container.innerHTML='<div class="request-empty">현재 신청 가능한 디자인 종류가 없습니다.</div>';return}
  addRequest([]);
  initInquiryEstimate();
  if(nickname)nickname.oninput=()=>{
    if(String(nickname.value||'').trim()){nickname.classList.remove('is-required-missing');nickname.setAttribute('aria-invalid','false')}
    clearRequiredMessageIfComplete()
  };
  requestAnimationFrame(updateInquiryQuestionNumbers)
}
function requestTypeOptions(selectedIds){
  selectedIds=Array.isArray(selectedIds)?selectedIds:[];
  return inquiryTypes().map(t=>{
    const disabled=t.disabled===true;
    return '<label class="request-type-option '+(disabled?'is-disabled':'')+'"><input type="checkbox" data-field="requestType" value="'+htmlAttr(t.id)+'" '+(selectedIds.includes(t.id)?'checked ':'')+(disabled?'disabled ':'')+'><span>'+htmlAttr(t.displayLabel||t.label)+'</span></label>'
  }).join('')
}
function selectedInquiryTypes(card){
  return Array.from(card.querySelectorAll('input[data-field="requestType"]:checked'))
    .map(input=>inquiryType(input.value))
    .filter(t=>t&&t.id)
}
function addRequest(typeIds){
  const types=inquiryTypes();if(!types.length)return;
  typeIds=Array.isArray(typeIds)?typeIds:[];
  const id=++requestSeq,card=document.createElement('article');
  card.className='request-card request-card-combined request-card-v3';
  card.dataset.requestId=String(id);card.dataset.typeIds=typeIds.join(',');
  card.innerHTML='<div class="request-type-selector">'+
    '<div class="inquiry-v3-step-heading"><span class="inquiry-v3-step-number">2</span><div><strong>'+htmlAttr(inquirySchema()?.designTypeLabel||S.designTypeLabel||'신청하시는 디자인 종류')+' <span class="inquiry-title-note">(중복 선택 가능)</span></strong></div></div>'+
    '<div class="request-type-options">'+requestTypeOptions(typeIds)+'</div>'+
  '</div><div class="request-fields"></div><div class="inquiry-v3-global-sections"></div>';
  $('requestsContainer').appendChild(card);
  card.querySelectorAll('input[data-field="requestType"]').forEach(input=>input.onchange=()=>{
    const prev=readRequestValues(card),selected=Array.from(card.querySelectorAll('input[data-field="requestType"]:checked')).map(x=>x.value);
    card.dataset.typeIds=selected.join(',');
    if(!selected.includes('profile')){
      delete card.dataset.profileMode;delete card.dataset.profileModes;delete card.dataset.selectedFixedProductId;delete card.dataset.selectedPresetFile;delete card.dataset.selectedPresetColorFile
    }
    renderRequestFields(card,selected,prev);clearRequiredMessageIfComplete()
  });
  renderRequestFields(card,typeIds,{})
}
function updateRequestCardMeta(){}
window.refreshInquiryRequestFields=function(card){
  if(!card)return;
  const prev=readRequestValues(card),selected=Array.from(card.querySelectorAll('input[data-field="requestType"]:checked')).map(x=>x.value);
  renderRequestFields(card,selected,prev)
};
function readRequestValues(card){
  const q=s=>card.querySelector(s),qa=s=>Array.from(card.querySelectorAll(s)),v3=readV3Map(card);
  return{
    typeIds:qa('input[data-field="requestType"]:checked').map(x=>x.value),
    signatureNumber:String(v3['signature.content']||''),
    signatureContent:String(v3['signature.content']||''),
    frameKeep:String(v3['profile.common.frameKeep']||v3['profile.custom.frameKeep']||'O'),
    concept:String(v3['banner.concept']||v3['fourCut.concept']||v3['profile.custom.concept']||''),
    extra:String(v3.extraRequest||(q('[data-field="extra"]')||{}).value||''),
    bannerText:String(v3['banner.content']||''),
    banners:v3Array(v3,'bottomTypes'),
    bannerIds:v3Array(v3,'bottomTypes'),
    nameOnlyChangeQty:Math.max(0,Number((q('[data-field="nameOnlyChangeQty"]')||{}).value||v3['profile.change.nameOnlyQty']||0)),
    profileChangeQty:Math.max(0,Number((q('[data-field="profileChangeQty"]')||{}).value||v3['profile.change.fullQty']||0)),
    textChangeQty:Math.max(0,Number((q('[data-field="textChangeQty"]')||{}).value||v3['banner.textChangeQty']||0)),
    sameDesignColorChangeQty:Math.max(0,Number((q('[data-field="sameDesignColorChangeQty"]')||{}).value||v3['fourCut.colorChangeQty']||0)),
    chekiFanCharacterQty:Math.max(0,Number((q('[data-field="chekiFanCharacterQty"]')||{}).value||v3['cheki.fanCharacterQty']||0)),
    options:qa('input[data-field="extraOption"]:checked').map(x=>x.value),
    optionIds:qa('input[data-field="extraOption"]:checked').map(x=>x.dataset.quoteOptionId||'').filter(Boolean),
    v3
  }
}
function renderRequestFields(card,typeIds,prev){
  if(inquirySchema())return renderRequestFieldsV3(card,typeIds,prev);
  const fields=card.querySelector('.request-fields');
  fields.innerHTML='<label class="request-full-field"><span class="inquiry-field-title">추가 요청사항</span><textarea data-field="extra"></textarea></label>'
}

function ensureInquiryEstimateBox(){
  let box=$('inquiryEstimate');
  if(box)return box;
  const attachment=document.querySelector('.inquiry-attachment-notice');
  if(!attachment?.parentNode)return null;
  box=document.createElement('section');
  box.id='inquiryEstimate';
  box.className='span-2 inquiry-estimate';
  box.hidden=true;
  box.setAttribute('aria-live','polite');
  attachment.parentNode.insertBefore(box,attachment);
  return box
}
function estimateQty(key){
  if(publicQuoteQty[key]==null)publicQuoteQty[key]=1;
  return Math.max(1,Math.floor(Number(publicQuoteQty[key]||1)))
}

function selectedInquiryEstimateRows(card){
  if(!card)return[];
  if(!inquirySchema()){
    const p=inquiryPricing(),types=selectedInquiryTypes(card),v=readRequestValues(card),rows=[];
    types.forEach(t=>{const d=inquiryDesignPriceForType(t);if(d)rows.push({key:'design:'+d.id,label:String(d.label||t.label||''),price:inquiryPrice(d.price),qty:estimateQty('design:'+d.id),adjustable:true})});
    return rows
  }
  const p=inquiryPricing(),types=selectedInquiryTypes(card),v=readRequestValues(card),rows=[],state={...(card.__v3State||{}),...v.v3};
  const v2=window.__ARTMUG_V2__?.inquiryData?.(card)||{};
  const designs=inquirySchema()?.designs||{};
  types.forEach(t=>{
    if(t.id==='profile'){
      const modes=Array.isArray(v2.profileModes)&&v2.profileModes.length?v2.profileModes:inquiryProfileModesFromCard(card);
      modes.filter(mode=>mode&&mode!=='change').forEach(mode=>{
        const m=inquiryProfileMode(mode,mode);
        let label='움짤프사 · '+m.label,price=inquiryPrice(m.price),key='profile:'+mode;
        if(mode==='custom'&&S?.profileTypeEnabled!==false){
          const type=inquiryProfileType(v2.profileType||state['profile.type']||'A');
          label=type.label;price=type.price;key='profileType:'+type.id
        }
        if(mode==='fixed'&&v2.selectedFixedProductName){
          label='고정틀 · '+v2.selectedFixedProductName;
          key='fixed:'+String(v2.selectedFixedProductId||v2.selectedFixedProductName);
          if(inquiryPrice(v2.selectedFixedPrice)>0)price=inquiryPrice(v2.selectedFixedPrice)
        }
        if(mode==='preset'&&v2.selectedPresetName){
          label='프리셋 · '+v2.selectedPresetName;
          key='preset:'+String(v2.selectedPresetFile||v2.selectedPresetName);
          if(inquiryPrice(v2.selectedPresetPrice)>0)price=inquiryPrice(v2.selectedPresetPrice)
        }
        rows.push({key,label,price,qty:estimateQty(key),adjustable:true})
      });
      return
    }
    if(t.id==='soopBanner'){
      const kinds=v3Array(state,'bannerKinds');
      kinds.forEach(kind=>{
        const typeOn=S?.bannerTypeEnabled!==false,type=typeOn?inquiryBannerType(state['banner.type.'+kind]||'B'):null,typeExtra=typeOn?inquiryPrice(type?.price):0;
        if(kind==='bottomBanner'){
          v3Array(state,'bottomTypes').forEach(id=>{
            const b=inquiryBottomType(id,id),key='bottom:'+b.id+(typeOn?':'+type.id:'');
            rows.push({key,label:'하단배너 · '+b.label+(typeOn?' · '+type.label:''),price:inquiryPrice(b.price)+typeExtra,qty:estimateQty(key),adjustable:true})
          })
        }else{
          const d=p.designs?.[kind]||{},key='design:'+kind+(typeOn?':'+type.id:'');
          rows.push({key,label:String(d.label||designs.soopBanner?.bannerKinds?.find(x=>x.id===kind)?.label||kind)+(typeOn?' · '+type.label:''),price:inquiryPrice(d.price)+typeExtra,qty:estimateQty(key),adjustable:true})
        }
      });
      return
    }
    if(t.id==='fourCut'){
      const ids=v3Array(state,'fourCut.type').map(String);
      ids.forEach(id=>{
        const x=inquiryFourCutType(id,id),key='fourCut:'+id;
        rows.push({key,label:x.label,price:x.price,qty:estimateQty(key),adjustable:true})
      });
      return
    }
    if(t.id==='cheki'){
      const x=p.designs?.cheki;
      if(x)rows.push({key:'design:cheki',label:String(x.label||'체키틀'),price:inquiryPrice(x.price),qty:estimateQty('design:cheki'),adjustable:true});
      return
    }
    if(t.id==='signature'){
      const id=String(v3Value(state,'signature.count',''));if(!id)return;
      if(id==='custom'){
        const qty=Math.max(0,Math.floor(Number(v3Value(state,'signature.customQty',0)||0))),x=inquirySignatureType('direct','시그풍 직접 수량 · 개당');
        if(qty>0)rows.push({key:'signature:custom',label:'시그풍 직접 수량',price:x.price,qty,adjustable:false})
      }else{
        const x=inquirySignatureType(id,id);
        rows.push({key:'signature:'+id,label:x.label,price:x.price,qty:1,adjustable:false})
      }
      return
    }
    const customPrice=p.designs?.[t.id];
    if(customPrice)rows.push({key:'design:'+t.id,label:String(customPrice.label||t.label||t.id),price:inquiryPrice(customPrice.price),qty:estimateQty('design:'+t.id),adjustable:true})
  });
  [
    ['nameOnlyChange','nameOnlyChangeQty'],
    ['profileChange','profileChangeQty'],
    ['textImageChange','textChangeQty'],
    ['sameDesignColorChange','sameDesignColorChangeQty']
  ].forEach(pair=>{
    const o=inquiryOption(pair[0],pair[0]),qty=Math.max(0,Number(v[pair[1]]||0));
    if(qty>0)rows.push({key:'option:'+o.id,label:o.label,price:o.price,qty,adjustable:false})
  });
  if(v.chekiFanCharacterQty>0){
    const o=inquiryOption('chekiFanCharacter','팬캐릭터 그림 추가'),label=o.label;
    rows.push({key:'option:'+o.id,label:'체키틀 · '+label,price:o.price,qty:v.chekiFanCharacterQty,adjustable:false})
  }
  const workCount=Math.max(1,rows.filter(x=>!String(x.key||'').startsWith('option:')).reduce((sum,x)=>sum+Math.max(1,Number(x.qty||1)),0));
  card.querySelectorAll('input[data-field="extraOption"]:checked').forEach(input=>{
    const id=String(input.dataset.quoteOptionId||''),built=p.options?.[id],custom=(p.customOptions||[]).find(x=>String(x.id)===id),o=built||custom;
    const qty=o?.applyMode==='perItem'?workCount:1;
    rows.push({key:'option:'+id,label:String(o?.label||input.value||'추가 옵션'),price:inquiryPrice(o?.price),qty,adjustable:false})
  });
  return rows
}

function renderInquiryEstimate(){
  const box=ensureInquiryEstimateBox();if(!box)return;
  const card=document.querySelector('.request-card'),types=card?selectedInquiryTypes(card):[];
  if(!card){box.hidden=true;box.innerHTML='';return}
  const rows=types.length?selectedInquiryEstimateRows(card):[];
  let total=0,hasInquiryOnly=false;
  rows.forEach(x=>{if(x.price>0)total+=x.price*x.qty;else hasInquiryOnly=true});
  const rowHtml=rows.map(x=>{
    const unit=x.price>0?x.price.toLocaleString('ko-KR')+'원':'별도 문의';
    const subtotal=x.price>0?(x.price*x.qty).toLocaleString('ko-KR')+'원':'별도 문의';
    const qty=x.adjustable
      ?'<div class="inquiry-estimate-qty"><button type="button" data-estimate-qty-key="'+htmlAttr(x.key)+'" data-estimate-delta="-1">−</button><b>'+x.qty+'</b><button type="button" data-estimate-qty-key="'+htmlAttr(x.key)+'" data-estimate-delta="1">+</button></div>'
      :'<span class="inquiry-estimate-count">× '+x.qty+'개</span>';
    return '<div class="inquiry-estimate-row"><div class="inquiry-estimate-name"><strong>'+htmlAttr(x.label)+'</strong><span>'+unit+'</span></div>'+qty+'<b class="inquiry-estimate-subtotal">'+subtotal+'</b></div>'
  }).join('');
  const emptyText=types.length?'선택된 가격 항목이 없습니다.':'디자인 종류를 선택하면 예상 견적이 표시됩니다.';
  const wasOpen=box.dataset.open==='1';
  box.innerHTML='<details class="inquiry-estimate-details" '+(wasOpen?'open':'')+'>'+
    '<summary class="inquiry-estimate-head"><div class="inquiry-estimate-head-title"><strong>예상 견적</strong></div><div class="inquiry-estimate-head-total"><b>'+total.toLocaleString('ko-KR')+'원</b><span class="inquiry-estimate-chevron" aria-hidden="true">▾</span></div></summary>'+
    '<div class="inquiry-estimate-body">'+(rowHtml?'<div class="inquiry-estimate-list">'+rowHtml+'</div>':'<p class="inquiry-estimate-empty">'+emptyText+'</p>')+
    (hasInquiryOnly?'<p class="inquiry-estimate-note">※ 별도 문의 항목은 총 금액에서 제외됩니다.</p>':'')+'</div></details>';
  const details=box.querySelector('details');if(details)details.ontoggle=()=>{box.dataset.open=details.open?'1':'0'};
  box.hidden=false
}
let inquiryEstimateObserver=null;
function initInquiryEstimate(){
  const box=ensureInquiryEstimateBox(),root=$('requestsContainer');if(!box||!root)return;
  if(box.dataset.bound!=='1'){
    box.dataset.bound='1';
    box.addEventListener('click',function(e){
      const b=e.target.closest('[data-estimate-qty-key]');if(!b)return;
      const key=b.dataset.estimateQtyKey,delta=Number(b.dataset.estimateDelta||0);
      publicQuoteQty[key]=Math.max(1,estimateQty(key)+delta);
      renderInquiryEstimate()
    })
  }
  if(root.dataset.quoteBound!=='1'){
    root.dataset.quoteBound='1';
    const syncInquiry=()=>{requestAnimationFrame(renderInquiryEstimate);requestAnimationFrame(clearRequiredMessageIfComplete)};
    root.addEventListener('change',syncInquiry);
    root.addEventListener('input',syncInquiry);
  }
  if(!inquiryEstimateObserver){
    let pending=false;
    inquiryEstimateObserver=new MutationObserver(()=>{
      if(pending)return;pending=true;
      requestAnimationFrame(()=>{pending=false;renderInquiryEstimate()})
    });
    inquiryEstimateObserver.observe(root,{subtree:true,childList:true})
  }
  window.refreshInquiryEstimate=renderInquiryEstimate;
  requestAnimationFrame(renderInquiryEstimate)
}


function v3FormatValue(value){
  if(Array.isArray(value))return value.filter(Boolean).join(', ');
  return String(value??'').trim()
}
function v3FieldLines(fields,prefix,state){
  const out=[];
  (Array.isArray(fields)?fields:[]).filter(f=>v3FieldVisible(f,state)).forEach(f=>{
    const value=v3FormatValue(state[prefix+'.'+f.id]);
    if(value)out.push(String(f.label||f.id)+': '+value)
  });
  return out
}
function requestText(card,startDate=''){
  const v=readRequestValues(card),types=v.typeIds.map(inquiryType).filter(t=>t&&t.id);
  if(!inquirySchema())return [...types.map(t=>'['+(t.label||t.id)+']'),...(startDate?['희망 작업 시작일: '+startDate.replaceAll('-','.')]:[])].join('\n\n');
  const schema=inquirySchema(),state={...(card.__v3State||{}),...v.v3},v2=window.__ARTMUG_V2__?.inquiryData?.(card)||{},blocks=[];

  types.forEach(type=>{
    const design=schema.designs?.[type.id]||type;

    if(type.id==='profile'){
      const modes=Array.isArray(v2.profileModes)?v2.profileModes:inquiryProfileModesFromCard(card);
      const modeLabels=modes.map(mode=>inquiryProfileMode(mode,mode).label).filter(Boolean);
      const groups=[];

      if(modes.includes('custom')){
        const items=v3FieldLines((design.modeFields?.custom||[]).filter(f=>f.id!=='frameKeep'),'profile.custom',state);
        if(S?.profileTypeEnabled!==false)items.unshift('A/B 선택: '+inquiryProfileType(v2.profileType||state['profile.type']||'A').label);
        groups.push(['- '+inquiryProfileMode('custom','맞춤제작').label,...items].join('\n'))
      }

      if(modes.includes('preset')){
        const presetTitle=v2.selectedPresetName||inquiryProfileMode('preset','프리셋 구매').label;
        const items=[];
        if(v2.selectedPresetNeedsColor&&v2.selectedPresetColorName)items.push('색상 선택: '+v2.selectedPresetColorName);
        items.push(...v3FieldLines((design.modeFields?.preset||[]).filter(f=>f.id!=='frameKeep'),'profile.preset',state));
        groups.push(['- '+presetTitle,...items].join('\n'))
      }

      if(modes.includes('change')){
        const items=v3FieldLines(design.modeFields?.change,'profile.change',state);
        groups.push(['- '+inquiryProfileMode('change','(재주문) 이름/움짤만 변경').label,...items].join('\n'))
      }

      const shared=[];
      if(modes.some(mode=>mode!=='change')){
        const frameKeep=v3FormatValue(state['profile.common.frameKeep']);
        if(frameKeep)shared.push('움짤프사 파일 보관 여부: '+frameKeep)
      }
      if(v.nameOnlyChangeQty>0)shared.push(inquiryOption('nameOnlyChange','움짤프사 · 이름 변경').label+': × '+v.nameOnlyChangeQty+'개');
      if(v.profileChangeQty>0)shared.push(inquiryOption('profileChange','움짤프사 · 이름/움짤 변경').label+': × '+v.profileChangeQty+'개');

      const header='['+(design.label||type.label||'움짤프사')+']'+(modeLabels.length?' - '+modeLabels.join(', '):'');
      const body=[...groups,shared.join('\n')].filter(Boolean).join('\n\n');
      blocks.push(header+(body?'\n'+body:''));
      return
    }

    if(type.id==='soopBanner'){
      const kinds=v3Array(state,'bannerKinds'),kindDefs=design.bannerKinds||[];
      const kindLabels=kinds.map(id=>kindDefs.find(x=>x.id===id)?.label||id).filter(Boolean);
      const lines=[];
      if(kinds.includes('bottomBanner')){
        const bottoms=v3Array(state,'bottomTypes');
        if(bottoms.length)lines.push('하단배너 종류: '+bottoms.map(id=>inquiryBottomType(id,id).label).join(', '))
      }
      if(S?.bannerTypeEnabled!==false)kinds.forEach(id=>{
        const label=kindDefs.find(x=>x.id===id)?.label||id,val=v3FormatValue(state['banner.type.'+id]);
        if(val)lines.push(label+' TYPE: '+inquiryBannerType(val).label)
      });
      const concept=v3FormatValue(state['banner.concept']),content=v3FormatValue(state['banner.content']);
      if(concept)lines.push((design.conceptLabel||'원하는 디자인 컨셉 및 색상')+': '+concept);
      if(content)lines.push((design.contentLabel||'내용 입력')+': '+content);
      if(v.textChangeQty>0)lines.push((inquiryOption('textImageChange',design.textChangeLabel||'배너 · 텍스트/이미지 변경').label)+': × '+v.textChangeQty+'개');
      lines.push(...v3FieldLines(design.customFields,'banner.custom',state));
      const header='['+(design.label||type.label||'SOOP 배너')+']'+(kindLabels.length?' - '+kindLabels.join(', '):'');
      blocks.push(header+(lines.length?'\n'+lines.join('\n'):''));
      return
    }

    if(type.id==='fourCut'){
      const ids=v3Array(state,'fourCut.type').map(String);
      const typeLabels=ids.map(id=>(design.types||[]).find(x=>String(x.id)===id)?.label||id).filter(Boolean);
      const lines=[];
      const concept=v3FormatValue(state['fourCut.concept']);
      if(concept)lines.push((design.conceptLabel||'원하는 디자인 컨셉 및 색상')+': '+concept);
      if(v.sameDesignColorChangeQty>0)lines.push((inquiryOption('sameDesignColorChange',design.colorChangeLabel||'동일 디자인 · 색상 변경').label)+': × '+v.sameDesignColorChangeQty+'개');
      lines.push(...v3FieldLines(design.customFields,'fourCut.custom',state));
      const header='['+(design.label||type.label||'인생네컷')+']'+(typeLabels.length?' - '+typeLabels.join(', '):'');
      blocks.push(header+(lines.length?'\n'+lines.join('\n'):''));
      return
    }

    if(type.id==='cheki'){
      const lines=[],concept=v3FormatValue(state['cheki.concept']);
      if(concept)lines.push((design.conceptLabel||'원하는 디자인 컨셉 및 색상')+': '+concept);
      if(v.chekiFanCharacterQty>0)lines.push(inquiryOption('chekiFanCharacter',design.fanCharacterLabel||'팬캐릭터 그림 추가').label+': × '+v.chekiFanCharacterQty+'개');
      lines.push(...v3FieldLines(design.customFields,'cheki.custom',state));
      blocks.push('['+(design.label||type.label||'체키틀')+']'+(lines.length?'\n'+lines.join('\n'):''));
      return
    }

    if(type.id==='signature'){
      const lines=[],countId=v3FormatValue(state['signature.count']),countDef=(design.counts||[]).find(x=>String(x.id)===countId);
      const countLabel=countId?(countDef?.label||countId)+(countId==='custom'&&state['signature.customQty']?' · '+state['signature.customQty']+'개':''):'';
      const mode=v3FormatValue(state['signature.mode']),modeDef=(design.modes||[]).find(x=>String(x.id)===mode);
      if(mode)lines.push('디자인 신청 방식: '+(modeDef?.label||mode));
      const content=v3FormatValue(state['signature.content']);if(content)lines.push('시그풍 숫자 및 내용: '+content);
      if(mode==='omakase'){const colors=v3FormatValue(state['signature.colors']);if(colors)lines.push('색상 입력: '+colors)}
      if(mode==='direct'){const concept=v3FormatValue(state['signature.concept']);if(concept)lines.push('원하는 디자인 컨셉 및 색상: '+concept)}
      lines.push(...v3FieldLines(design.customFields,'signature.custom',state));
      const header='['+(design.label||type.label||'시그풍')+']'+(countLabel?' - '+countLabel:'');
      blocks.push(header+(lines.length?'\n'+lines.join('\n'):''));
      return
    }

    const lines=v3FieldLines(design.customFields,'generic.'+type.id,state);
    blocks.push('['+(design.label||type.label||type.id)+']'+(lines.length?'\n'+lines.join('\n'):''))
  });

  if(startDate)blocks.push('희망 작업 시작일: '+startDate.replaceAll('-','.'));
  const extra=v3FormatValue(state.extraRequest);
  if(extra)blocks.push('추가 요청사항: '+extra);

  if(v.options.length)blocks.push('[추가 옵션] - '+v.options.join(', '));

  return blocks.join('\n\n')
}
function buildInquiryText(startDate=''){
  const schema=inquirySchema(),combined=String($('nicknameInput')?.value||'').trim(),card=document.querySelector('.request-card'),request=card?requestText(card,startDate):'';
  const b=schema?.broadcast||{};
  return [
    (b.nicknameLabel||S.nicknameLabel||'방송 닉네임 및 주소')+': '+combined,
    request
  ].filter(Boolean).join('\n\n')
}
function validBroadcastUrl(value){
  try{const u=new URL(String(value||'').trim());return ['http:','https:'].includes(u.protocol)&&!!u.hostname}catch{return false}
}
function inquiryValidationState(mark){
  let firstMissing=null,message='';
  if(mark)document.querySelectorAll('.inquiry-inline-error').forEach(el=>el.remove());
  const markEl=(el,missing)=>{
    if(!el)return;
    el.classList.toggle('is-required-missing',!!missing);
    if(el.matches?.('input,textarea,select'))el.setAttribute('aria-invalid',missing?'true':'false')
  };
  const nickname=$('nicknameInput'),nicknameMissing=!String(nickname?.value||'').trim();
  if(mark)markEl(nickname,nicknameMissing);
  if(nicknameMissing){firstMissing=nickname;message='방송 닉네임 및 주소를 입력해주세요.'}
  const card=document.querySelector('.request-card');
  if(!card)return {ok:false,first:firstMissing||nickname,message:message||'신청 정보를 확인해주세요.'};
  const selector=card.querySelector('.request-type-selector'),types=selectedInquiryTypes(card),typeMissing=!types.length;
  if(mark)selector?.classList.toggle('is-required-missing',typeMissing);
  if(!firstMissing&&typeMissing){firstMissing=selector?.querySelector('input')||selector;message='신청하시는 디자인 종류를 선택해주세요.'}
  if(!firstMissing&&window.__ARTMUG_V2__?.validateCard){
    const r=window.__ARTMUG_V2__.validateCard(card);
    if(r&&!r.ok){firstMissing=card.querySelector('[data-design-card="profile"]')||card;message=r.message||'움짤프사 필수 항목을 확인해주세요.'}
  }
  const state={...(card.__v3State||{}),...readV3Map(card)};
  if(!firstMissing&&types.some(x=>x.id==='soopBanner')){
    const kinds=v3Array(state,'bannerKinds');
    if(!kinds.length){firstMissing=card.querySelector('[data-design-card="soopBanner"]');message='SOOP 배너 종류를 선택해주세요.'}
    else if(kinds.includes('bottomBanner')&&!v3Array(state,'bottomTypes').length){firstMissing=card.querySelector('[data-design-card="soopBanner"]');message='하단배너 종류를 선택해주세요.'}
  }
  if(!firstMissing&&types.some(x=>x.id==='fourCut')&&!v3FormatValue(state['fourCut.type'])){firstMissing=card.querySelector('[data-design-card="fourCut"]');message='인생네컷 종류를 선택해주세요.'}
  if(!firstMissing&&types.some(x=>x.id==='signature')){
    const count=v3FormatValue(state['signature.count']),mode=v3FormatValue(state['signature.mode']);
    if(!count){firstMissing=card.querySelector('[data-design-card="signature"]');message='시그풍 종류를 선택해주세요.'}
    else if(count==='custom'&&Math.floor(Number(state['signature.customQty']||0))<1){firstMissing=card.querySelector('[data-v3-field="signature.customQty"]');message='시그풍 갯수를 1개 이상 입력해주세요.'}
    else if(!mode){firstMissing=card.querySelector('[data-design-card="signature"]');message='시그풍 디자인 신청 방식을 선택해주세요.'}
  }
  if(!firstMissing){
    const seen=new Set();
    for(const el of card.querySelectorAll('[data-v3-required="1"]')){
      if(el.closest('[hidden]'))continue;
      const key=String(el.dataset.v3Field||'');if(!key||seen.has(key))continue;seen.add(key);
      let missing=false;
      if(el.type==='radio'||el.type==='checkbox')missing=!card.querySelector('[data-v3-field="'+CSS.escape(key)+'"]:checked');
      else if(el.type==='number')missing=!String(el.value||'').trim()||Number(el.value)<Number(el.min||0);
      else missing=!String(el.value||'').trim();
      const wrap=el.closest('.inquiry-v3-field')||el;
      if(mark)wrap.classList.toggle('is-required-missing',missing);
      if(missing){firstMissing=el;message=(wrap.querySelector('legend,.inquiry-field-title')?.textContent||'필수 항목').replace('필수','').trim()+'을(를) 입력해주세요.';break}
    }
  }
  if(mark&&firstMissing){
    const host=firstMissing.closest?.('.inquiry-v3-field,.inquiry-v3-choice-field,.inquiry-broadcast-grid label,.request-type-selector,.inquiry-design-detail-card')||firstMissing.parentElement;
    if(host){
      const error=document.createElement('small');error.className='inquiry-inline-error';error.textContent=message||'필수 항목을 확인해주세요.';host.appendChild(error)
    }
  }
  return {ok:!firstMissing,first:firstMissing,message}
}
function validateRequiredInquiryFields(){
  $('copyStatus').textContent='';
  document.querySelectorAll('.inquiry-inline-error').forEach(el=>el.remove());
  document.querySelectorAll('.is-required-missing').forEach(el=>el.classList.remove('is-required-missing'));
  document.querySelectorAll('[aria-invalid="true"]').forEach(el=>el.setAttribute('aria-invalid','false'));
  return true
}
function allRequiredInquiryFieldsFilled(){return true}
function clearRequiredMessageIfComplete(){
  $('copyStatus').textContent='';
  document.querySelectorAll('.inquiry-inline-error').forEach(el=>el.remove());
  document.querySelectorAll('.is-required-missing').forEach(el=>el.classList.remove('is-required-missing'));
  document.querySelectorAll('[aria-invalid="true"]').forEach(el=>el.setAttribute('aria-invalid','false'))
}

function parsePresetOriginalName(name){
  const raw=String(name||''),m=raw.match(/^__PG_(.+?)__PM_(.+?)__(.+)$/);
  return m?{cleanName:m[3]}:{cleanName:raw}
}
function presetMetaForItem(x){
  const meta=S?.presetMeta;
  const registered=!!(x?.file&&meta&&typeof meta==='object'&&Object.prototype.hasOwnProperty.call(meta,x.file));
  const saved=registered?meta[x.file]:{};
  return {
    registered,
    name:String(saved.name||''),
    enabled:registered&&saved.enabled!==false,
    isNew:saved.isNew===true,
    isReserved:saved.isReserved===true,
    colorChangeAvailable:saved.colorChangeAvailable===true,
    colorOnlyChangeAvailable:saved.colorOnlyChangeAvailable===true
  }
}
function renderPreset(s){
  const on=!!s.presetEnabled,sec=$('presetSection');
  if(document.getElementById('showcaseSectionV2')){
    if(sec)sec.hidden=true;
    return
  }
  sec.hidden=!on;
  set('presetTitle',s.presetTitle||'프리셋');
  const notice=$('presetNotice'),noticeText=String(s.presetNotice||'').trim();
  notice.textContent=noticeText;
  notice.hidden=!noticeText;
  if(!on)return;
  const cats=visibleCats(s.presetCategories||[]);
  if(!presetState.category||!cats.some(c=>c.id===presetState.category))presetState.category=cats[0]?.id||'';
  renderPresetTabs(cats);
  loadPresets()
}
function updateTabWrapState(tabs){
  if(!tabs||tabs.hidden)return;
  const buttons=[...tabs.querySelectorAll('button')];
  if(buttons.length<2){tabs.classList.remove('is-multiline');return}
  requestAnimationFrame(()=>{
    const firstTop=buttons[0]?.offsetTop;
    tabs.classList.toggle('is-multiline',buttons.some(b=>b.offsetTop!==firstTop))
  });
  if(!tabs.dataset.wrapObserved&&'ResizeObserver' in window){
    tabs.dataset.wrapObserved='1';
    new ResizeObserver(()=>updateTabWrapState(tabs)).observe(tabs)
  }
}
function renderPresetTabs(cats){
  cats=visibleCats(cats);
  const tabs=$('presetTabs');
  tabs.hidden=cats.length<=1;
  tabs.innerHTML=cats.map(c=>`<button class="tab ${c.id===presetState.category?'is-active':''}" data-preset-cat="${esc(c.id)}">${esc(c.label)}</button>`).join('');
  updateTabWrapState(tabs);
  tabs.querySelectorAll('button').forEach(b=>b.onclick=()=>{
    presetState.category=b.dataset.presetCat;
    presetState.page=1;
    renderPresetTabs(cats);
    loadPresets()
  })
}
function renderPortfolioTabs(cats){cats=visiblePortfolioCats(cats);if(!portfolioState.category||!cats.some(c=>c.id===portfolioState.category))portfolioState.category=cats[0]?.id||'';const tabs=$('portfolioTabs');tabs.hidden=cats.length<=1;tabs.innerHTML=cats.map(c=>`<button class="tab ${c.id===portfolioState.category?'is-active':''}" data-cat="${esc(c.id)}">${esc(c.label)}</button>`).join('');updateTabWrapState(tabs);tabs.querySelectorAll('button').forEach(b=>b.onclick=()=>{portfolioState.category=b.dataset.cat;portfolioState.page=1;renderPortfolioTabs(cats);loadPortfolio()})}
function portfolioLayout(c={}){const w=Number(c.uploadWidth||0),h=Number(c.uploadHeight||0),label=String(c.label||'').replace(/\s/g,'');if(c.id==='top-banner'||w===2320&&h===338||label.includes('상단배너'))return'top-banner';if(w===80&&h===209||label.includes('플로팅'))return'floating-banner';if(w===720&&h===150||label.includes('하단배너일반'))return'bottom-banner';if(c.id==='bottom-split'||label.includes('하단배너분할'))return'bottom-split';if(c.id==='four-cut'||w===1200&&h===1800||label.includes('인생네컷'))return'four-cut';if(w===293&&h===165||label.includes('시그'))return'signature';if(w===200&&h===200||label.includes('움짤프사')||/^profile(?:-|$)/.test(String(c.id||'')))return'profile';return'default'}
function portfolioMetaForItem(x){
  const saved=(S?.portfolioMeta&&S.portfolioMeta[x.file])||{};
  return {profileType:['A','B'].includes(saved.profileType)?saved.profileType:''}
}
function portfolioUploadStamp(x){
  const created=String(x?.createdAt||'').replace(/\D/g,'');
  if(created)return created;
  const name=String(x?.file||'').split('/').pop()||'';
  return name.match(/^(\d{14,17})-/)?.[1]||''
}
function portfolioNewestFirst(items){
  const source=[...(items||[])],order=Array.isArray(S?.portfolioOrder)?S.portfolioOrder:[];
  const byFile=new Map(source.map(x=>[String(x?.file||''),x])),seen=new Set();
  const merged=order.map(String).filter(file=>byFile.has(file)&&!seen.has(file)&&seen.add(file));
  source.filter(x=>x?.file&&!seen.has(String(x.file))).sort((a,b)=>portfolioUploadStamp(b).localeCompare(portfolioUploadStamp(a))).forEach(x=>{
    const stamp=portfolioUploadStamp(x);let at=merged.findIndex(file=>portfolioUploadStamp(byFile.get(file))<stamp);
    if(at<0)at=merged.length;merged.splice(at,0,String(x.file));seen.add(String(x.file))
  });
  const pos=new Map(merged.map((file,i)=>[file,i]));
  return source.sort((a,b)=>(pos.get(a.file)??Number.MAX_SAFE_INTEGER)-(pos.get(b.file)??Number.MAX_SAFE_INTEGER))
}
function applyManualOrder(items,order){
  if(!Array.isArray(order)||!order.length)return [...items];
  const pos=new Map(order.map((file,i)=>[file,i]));
  return [...items].sort((a,b)=>{
    const ai=pos.has(a.file)?pos.get(a.file):Number.MAX_SAFE_INTEGER;
    const bi=pos.has(b.file)?pos.get(b.file):Number.MAX_SAFE_INTEGER;
    return ai-bi
  })
}
function setupBottomSplitGrid(g){
  if(!g)return;
  const cards=Array.from(g.querySelectorAll('.work-card'));
  if(!cards.length)return;
  cards.forEach(card=>{const img=card.querySelector('img');if(img)img.loading='eager'});
  const rows=cards.map(card=>({card,slot:card.dataset.bottomSplitSlot||''}));
  const labelCard=(card,slot)=>{
    card.classList.remove('is-three-split','is-six-split','is-split-other');
    if(slot==='three')card.classList.add('is-three-split');
    else if(slot==='six')card.classList.add('is-six-split');
    else card.classList.add('is-split-other');
  };
  const arrange=()=>{
    const units=[];
    const threes=rows.filter(x=>(x.slot||'other')==='three');
    const rest=rows.filter(x=>(x.slot||'other')!=='three');
    for(let i=0;i<threes.length;i+=2){
      const pair=document.createElement('div');
      pair.className='bottom-split-pair';
      const first=threes[i],second=threes[i+1];
      labelCard(first.card,'three');
      pair.appendChild(first.card);
      if(second){labelCard(second.card,'three');pair.appendChild(second.card)}
      else{const empty=document.createElement('div');empty.className='bottom-split-half-empty';empty.setAttribute('aria-hidden','true');pair.appendChild(empty)}
      units.push(pair)
    }
    rest.forEach(row=>{labelCard(row.card,row.slot||'other');units.push(row.card)});
    g.replaceChildren(...units)
  };
  let loaded=0;
  rows.forEach(row=>{
    if(row.slot){if(++loaded===rows.length)arrange();return}
    const img=row.card.querySelector('img');
    const classify=()=>{
      const w=Number(img?.naturalWidth||0),h=Number(img?.naturalHeight||0);
      row.slot=w===720&&h===450?'three':w===1440&&h===450?'six':(w&&h?(w/h>2.4?'six':'three'):'other');
      row.card.dataset.bottomSplitSlot=row.slot;
      if(++loaded===rows.length)arrange()
    };
    if(img?.complete&&img.naturalWidth)classify();
    else if(img)img.addEventListener('load',classify,{once:true});
    else classify()
  })
}
function grid(items,cat){
  const c=(S?.portfolioCategories||[]).find(x=>x.id===cat)||{},g=$('portfolioGrid'),layout=portfolioLayout(c);
  g.className='portfolio-grid layout-'+layout;
  g.style.setProperty('--display-width',`${c.displayWidth||200}px`);
  g.style.setProperty('--display-height',`${c.displayHeight||200}px`);
  g.innerHTML=items.length?items.map(x=>{
    const src=x.demoSrc||media(x.file);
    return `<article class="work-card portfolio-work-card"><div class="work-button protected-media-button"><div class="media-wrap"><img src="${esc(src)}" alt="${esc(x.alt||x.originalName)}" loading="lazy" draggable="false"></div></div></article>`
  }).join(''):`<div class="empty-state">현재 포트폴리오 준비 중입니다!</div>`;
  if(layout==='bottom-split')setupBottomSplitGrid(g);
  protectMedia()
}
function presetGrid(items,cat){
  const c=(S?.presetCategories||[]).find(x=>x.id===cat)||{},g=$('presetGrid'),layout=portfolioLayout(c);
  g.className='portfolio-grid preset-grid'+(['top-banner','bottom-split','four-cut'].includes(layout)?' layout-'+layout:'');
  g.dataset.layout=layout;
  g.innerHTML=items.length?items.map(x=>{
    const meta=presetMetaForItem(x),rep=x.demoSrc||media(x.file);
    const name=meta.name.trim()?`<strong class="preset-card-name">${esc(meta.name.trim())}</strong>`:'';
    const colorNote=meta.colorChangeAvailable?'<span class="preset-color-change-note">수정가능</span>':meta.colorOnlyChangeAvailable?'<span class="preset-color-change-note">색상만 수정가능</span>':'';
    const badgeType=meta.isReserved?'reserved':meta.isNew?'new':'';
    const badgeText=badgeType==='reserved'?'예약중':badgeType==='new'?'NEW':'';
    const mobileBadge=badgeType?`<span class="preset-status-badge preset-${badgeType}-badge">${badgeText}</span>`:'';
    const desktopBadge=badgeType?`<span class="preset-inline-status-badge preset-inline-${badgeType}-badge">${badgeText}</span>`:'';
    return `<article class="work-card preset-work-card">${mobileBadge}<div class="work-button protected-media-button"><div class="media-wrap"><img src="${esc(rep)}" alt="${esc(meta.name||'프리셋')}" loading="lazy" decoding="async" draggable="false"></div></div><div class="preset-card-copy"><div class="preset-name-row">${name}${desktopBadge}</div>${colorNote}</div></article>`
  }).join(''):`<div class="empty-state">${esc(c.emptyText||'등록된 프리셋이 아직 없습니다.')}</div>`;
  if(layout==='bottom-split')setupBottomSplitGrid(g);
  protectMedia()
}
function pages(el,total,current,fn){el.innerHTML=total>1?Array.from({length:total},(_,i)=>`<button class="page-button ${i+1===current?'is-active':''}" data-page="${i+1}">${i+1}</button>`).join(''):'';el.querySelectorAll('button').forEach(b=>b.onclick=()=>fn(Number(b.dataset.page)))}
function portfolioCacheKey(category,page){return category+'::'+page}
function getPortfolioPage(category,page){
  const key=portfolioCacheKey(category,page);
  if(!portfolioCache.has(key)){
    portfolioCache.set(key,api(`/api/public/portfolio?category=${encodeURIComponent(category)}&page=${page}&perPage=${PER}`).catch(e=>{portfolioCache.delete(key);throw e}))
  }
  return portfolioCache.get(key)
}
function fetchPhysicalPortfolio(category){
  const allKey='physical::'+category;
  if(portfolioCache.has(allKey))return portfolioCache.get(allKey);
  const promise=(async()=>{
    const first=await getPortfolioPage(category,1);
    let all=[...(first.items||[])];
    const count=Number(first.totalPages||1);
    if(count>1){
      const more=await Promise.all(Array.from({length:count-1},(_,i)=>getPortfolioPage(category,i+2).catch(()=>({items:[]}))));
      more.forEach(d=>all.push(...(d.items||[])))
    }
    return all
  })().catch(e=>{portfolioCache.delete(allKey);throw e});
  portfolioCache.set(allKey,promise);
  return promise
}
function fetchAllPortfolio(category){
  const allKey='all::'+category;
  if(portfolioCache.has(allKey))return portfolioCache.get(allKey);
  const promise=(async()=>{
    if(category==='profile'){
      const groups=await Promise.all(['profile','profile-b','profile-c'].map(c=>fetchPhysicalPortfolio(c).catch(()=>[])));
      const seen=new Set(),all=[];
      groups.flat().forEach(x=>{if(x?.file&&!seen.has(x.file)){seen.add(x.file);all.push(x)}});
      return all
    }
    return fetchPhysicalPortfolio(category)
  })().catch(e=>{portfolioCache.delete(allKey);throw e});
  portfolioCache.set(allKey,promise);
  return promise
}
function prefetchPortfolioCategories(cats){
  (cats||[]).forEach(c=>{if(c.id!==portfolioState.category)fetchAllPortfolio(c.id).catch(()=>{})})
}
async function loadPortfolio(){
  try{
    const allKey='all::'+portfolioState.category;
    if(!portfolioCache.has(allKey))$('portfolioStatus').textContent='불러오는 중…';
    let all=await fetchAllPortfolio(portfolioState.category);
    all=portfolioNewestFirst(all);
    const total=all.length,totalPages=Math.max(1,Math.ceil(total/PER)),page=Math.min(Math.max(1,portfolioState.page),totalPages),items=all.slice((page-1)*PER,page*PER);
    portfolioState.page=page;
    grid(items,portfolioState.category);
    $('portfolioStatus').textContent='';
    pages($('pagination'),totalPages,page,p=>{portfolioState.page=p;loadPortfolio()})
  }catch(e){$('portfolioStatus').textContent='포트폴리오를 불러오지 못했습니다.'}
}
function fetchAllPresets(category){
  if(presetCache.has(category))return presetCache.get(category);
  const promise=(async()=>{
    const first=await api('/api/public/presets?category='+encodeURIComponent(category)+'&page=1&perPage=60');
    let all=[...(first.items||[])];
    const count=Number(first.totalPages||1);
    if(count>1){
      const more=await Promise.all(Array.from({length:count-1},(_,i)=>api('/api/public/presets?category='+encodeURIComponent(category)+'&page='+(i+2)+'&perPage=60').catch(()=>({items:[]}))));
      more.forEach(d=>all.push(...(d.items||[])))
    }
    return all
  })().catch(e=>{presetCache.delete(category);throw e});
  presetCache.set(category,promise);
  return promise
}
function prefetchPresetCategories(cats){
  (cats||[]).forEach(c=>{if(c.id!==presetState.category)fetchAllPresets(c.id).catch(()=>{})})
}
async function loadPresets(){
  try{
    if(!presetCache.has(presetState.category))$('presetStatus').textContent='불러오는 중…';
    let all=await fetchAllPresets(presetState.category);
    all=[...all].sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
    all=applyManualOrder(all,S?.presetOrder);
    all=all.filter(x=>{const meta=presetMetaForItem(x);return meta.registered&&meta.enabled});
    const total=all.length,totalPages=Math.max(1,Math.ceil(total/PER)),page=Math.min(Math.max(1,presetState.page),totalPages),items=all.slice((page-1)*PER,page*PER);
    presetState.page=page;
    presetGrid(items,presetState.category);
    $('presetStatus').textContent='';
    pages($('presetPagination'),totalPages,page,p=>{presetState.page=p;loadPresets()})
  }catch(e){$('presetStatus').textContent='프리셋을 불러오지 못했습니다.'}
}
function protectMedia(root=document){
  root.querySelectorAll?.('#portfolioGrid img,#presetGrid img,#lightboxImage').forEach(img=>{
    img.draggable=false;
    img.setAttribute('draggable','false');
    img.oncontextmenu=e=>{e.preventDefault();return false};
    img.ondragstart=e=>{e.preventDefault();return false}
  })
}
document.addEventListener('contextmenu',e=>{
  if(e.target.closest?.('#portfolioGrid,#presetGrid,#lightbox'))e.preventDefault()
});
document.addEventListener('dragstart',e=>{
  if(e.target.closest?.('#portfolioGrid,#presetGrid,#lightbox'))e.preventDefault()
});
function showCopied(btn,text='✓ 복사 완료'){const original=btn.textContent;btn.classList.add('is-copied');btn.textContent=text;setTimeout(()=>{btn.classList.remove('is-copied');btn.textContent=original},1800)}
async function copyText(text){
  if(navigator.clipboard&&window.isSecureContext){
    try{await navigator.clipboard.writeText(text);return true}catch{}
  }
  const ta=document.createElement('textarea');
  ta.value=text;
  ta.setAttribute('readonly','');
  ta.style.position='fixed';
  ta.style.left='-9999px';
  ta.style.top='0';
  ta.style.opacity='0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0,ta.value.length);
  let ok=false;
  try{ok=document.execCommand('copy')}catch{}
  ta.remove();
  return ok
}
$('lightboxClose').onclick=()=>$('lightbox').close();

// Booking is independent from the cached portfolio catalog; only the live server can authorize a date.
let bookingAvailability=null,bookingSelected='',bookingView=null,bookingBusy=false,bookingRefreshPromise=null;
let bookingReceipt=null,bookingAttempt=null,bookingLoaded=false,bookingCalendarOpen=false,bookingManual=false;
const BOOKING_SESSION='artmug-booking-v1';
function bookingRead(){
  try{return JSON.parse(sessionStorage.getItem(BOOKING_SESSION)||'{}')}catch{return {}}
}
function bookingPersist(){
  try{sessionStorage.setItem(BOOKING_SESSION,JSON.stringify({client:bookingClient,receipt:bookingReceipt,attempt:bookingAttempt}))}catch{}
}
const bookingSaved=bookingRead();
const bookingClient=bookingSaved.client||crypto.randomUUID();
// Only an unfinished clipboard operation survives reload; completed inquiries never lock the form.
bookingReceipt=bookingSaved.receipt?.copied===false?bookingSaved.receipt:null;bookingAttempt=bookingSaved.attempt||null;
bookingSelected=bookingReceipt?.date||bookingAttempt?.date||'';
bookingPersist();
// Customer clipboard text omits the internal inquiry number. Keep the original server record intact.
function bookingReceiptContent(r){
  const prefix='문의 번호: '+r.number+'\n희망 작업 시작일: '+r.date.replaceAll('-','.')+'\n\n';
  return r.content??(r.text.startsWith(prefix)?r.text.slice(prefix.length):r.text)
}
function bookingClipboardText(r){
  if(r.clipboardText)return r.clipboardText;
  const content=bookingReceiptContent(r),dateLine='희망 작업 시작일: '+r.date.replaceAll('-','.');
  // Compatibility with receipts saved by earlier versions. New inquiries use the structured form order.
  const extra=content.lastIndexOf('\n\n추가 요청사항: '),options=content.lastIndexOf('\n\n[추가 옵션] - ');
  const index=extra>=0?extra:options;
  return index<0?content+'\n\n'+dateLine:content.slice(0,index)+'\n\n'+dateLine+content.slice(index)
}
function bookingDateStatus(ymd,cfg=S?.availabilityCalendar||{}){
  const a=bookingAvailability,stored=(a?.dates||cfg.dates||{})[ymd];
  if(ymd<(a?.today||koreaDate()))return 'closed';
  if(['reserved','pending','closed','off'].includes(stored))return stored;
  if(a&&(ymd<a.minDate||ymd>a.maxDate))return 'closed';
  if(stored==='available')return 'available';
  const dow=new Date(ymd+'T00:00:00Z').getUTCDay();
  return (a?.weekendsDefaultOff??cfg.weekendsDefaultOff??true)&&(dow===0||dow===6)?'off':'available'
}
// An automatic choice follows the same live earliest date as the public calendar.
// A deliberate later selection is preserved only while it remains available.
function bookingSyncSelection(){
  const a=bookingAvailability;if(!a||bookingAttempt)return;
  if(bookingReceipt){
    const active=['pending','reserved'].includes(bookingDateStatus(bookingReceipt.date));
    if(active&&bookingReceipt.copied===false){bookingSelected=bookingReceipt.date;return}
    bookingReceipt=null;bookingManual=false;bookingPersist()
  }
  if(bookingManual&&bookingSelected&&bookingDateStatus(bookingSelected)==='available')return;
  bookingManual=false;
  bookingSelected=a.earliest||'';
  if(!bookingCalendarOpen||!bookingView)bookingView=availabilityMonthFromYmd(bookingSelected||a.minDate)
}
function bookingDateLabel(date){
  return date?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'long',day:'numeric',weekday:'short'}).format(new Date(date+'T00:00:00+09:00')):'미선택'
}
function bookingShortDateLabel(date){
  if(!date)return '날짜 선택';
  const [year,month,day]=date.split('-');
  const currentYear=(bookingAvailability?.today||koreaDate()).slice(0,4);
  return (year!==currentYear?Number(year)+'년 ':'')+Number(month)+'월 '+Number(day)+'일'
}
function bookingCloseCalendar(restoreFocus=false){
  if(!bookingCalendarOpen)return;
  bookingCalendarOpen=false;bookingRender();
  if(restoreFocus)$('bookingCalendarToggle')?.focus({preventScroll:true})
}
function bookingPositionCalendar(){
  const pop=$('bookingCalendarPopover'),root=$('bookingPicker');if(!pop||!root)return;
  pop.classList.remove('is-above');
  const rect=pop.getBoundingClientRect(),rootRect=root.getBoundingClientRect(),trigger=$('bookingCalendarToggle')?.getBoundingClientRect();
  if(trigger)pop.style.left=Math.max(0,Math.min(trigger.left-rootRect.left,rootRect.width-rect.width))+'px';
  if(rect.bottom>window.innerHeight-10&&rootRect.top>rect.height+12)pop.classList.add('is-above')
}
function bookingEnsurePicker(){
  const footer=document.querySelector('#inquirySection .inquiry-form-footer');if(!footer)return;
  const anchor=document.querySelector('#inquirySection .inquiry-v3-extra-section')||document.querySelector('#inquirySection .request-fields .request-full-field')||footer;
  let section=$('bookingPicker');
  if(!section){section=document.createElement('section');section.id='bookingPicker';section.className='inquiry-v3-common-section booking-picker'}
  if(section.nextElementSibling!==anchor)anchor.before(section);
  $('bookingReceipt')?.remove();
}
function bookingHeading(){
  return '<div class="inquiry-v3-step-heading"><span class="inquiry-v3-step-number">4</span><div><strong>희망 작업 시작일</strong></div></div>'
}
function bookingRender(){
  bookingEnsurePicker();const root=$('bookingPicker'),button=$('copyButton');if(!root||!button)return;
  const a=bookingAvailability;
  const hasReceipt=!!bookingReceipt,hasAttempt=!!bookingAttempt;
  root.hidden=false;
  if(!a){
    bookingCalendarOpen=false;root.innerHTML='<div class="booking-compact-row">'+bookingHeading()+(bookingLoaded?'<button class="ghost booking-reload" type="button">일정 새로고침</button>':'<span class="booking-help" role="status">확인 중…</span>')+'</div>'+(bookingLoaded?'<p class="booking-warning" role="status">일정 서버에 연결하지 못했습니다. 다시 시도해주세요.</p>':'');
    const retry=root.querySelector('button');if(retry)retry.onclick=()=>refreshBookingAvailability()
  }else{
    if(!bookingView)bookingView=availabilityMonthFromYmd(bookingSelected||a.minDate);
    if(bookingBusy||hasAttempt)bookingCalendarOpen=false;
    const view=bookingView,key=availabilityMonthKey(view);
    const calendarIcon='<svg class="booking-calendar-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18"/><path d="M8 14h2m4 0h2m-8 3h2m4 0h2"/></svg>';
    // Keep the date summary on one line; build the compact floating calendar only while open.
    let calendar='';
    if(bookingCalendarOpen){
      const first=(availabilityFirstDay(view.year,view.month)+6)%7,days=availabilityDaysInMonth(view.year,view.month);
      const cells=Array(first).fill('<span class="booking-day is-empty" aria-hidden="true"></span>');
      for(let day=1;day<=days;day++){
        const date=key+'-'+String(day).padStart(2,'0'),status=bookingDateStatus(date),meta=availabilityStatusMeta(status),selected=date===bookingSelected,available=status==='available';
        cells.push('<button type="button" class="booking-day '+meta.className+(selected?' is-selected':'')+'" data-booking-date="'+date+'" aria-pressed="'+selected+'" aria-label="'+date+' '+meta.label+'" '+(!available?'disabled':'')+'><strong>'+day+'</strong><small>'+htmlAttr(available?'가능':meta.label)+'</small></button>')
      }
      while(cells.length%7)cells.push('<span class="booking-day is-empty" aria-hidden="true"></span>');
      const prev=key>a.minDate.slice(0,7),next=key<a.maxDate.slice(0,7);
      calendar='<div id="bookingCalendarPopover" class="booking-calendar-popover" role="group" aria-label="작업 시작일 달력">'+
        '<div class="booking-calendar-nav"><button type="button" data-booking-shift="-1" aria-label="이전 달" '+(!prev?'disabled':'')+'>‹</button><strong>'+view.year+'년 '+view.month+'월</strong><button type="button" data-booking-shift="1" aria-label="다음 달" '+(!next?'disabled':'')+'>›</button></div>'+
        '<div class="booking-weekdays">'+['월','화','수','목','금','토','일'].map(x=>'<span>'+x+'</span>').join('')+'</div>'+
        '<div class="booking-days">'+cells.join('')+'</div>'+
        '<div class="booking-legend"><span class="is-available">작업 가능</span><span class="is-pending">예약중</span><span class="is-reserved">예약</span><span class="is-closed">마감</span><span class="is-off">휴무</span></div></div>';
    }
    root.innerHTML='<div class="booking-compact-row">'+bookingHeading()+
      '<button type="button" id="bookingCalendarToggle" class="booking-date-trigger" aria-expanded="'+bookingCalendarOpen+'" '+(bookingCalendarOpen?'aria-controls="bookingCalendarPopover" ':'')+'aria-label="희망 작업 시작일: '+htmlAttr(bookingDateLabel(bookingSelected))+(bookingCalendarOpen?', 달력 닫기':', 달력 열기')+'" '+(bookingBusy||hasAttempt?'disabled':'')+'><span>'+htmlAttr(bookingShortDateLabel(bookingSelected))+'</span>'+calendarIcon+'</button></div>'+
      (!a.earliest&&!hasReceipt?'<p class="booking-warning" role="status">현재 선택 가능한 작업 시작일이 없습니다.</p>':'')+calendar;
    $('bookingCalendarToggle').onclick=()=>{
      if(bookingCalendarOpen){bookingCloseCalendar(true);return}
      bookingView=availabilityMonthFromYmd(bookingSelected||a.earliest||a.minDate);
      bookingCalendarOpen=true;bookingRender();
      $('bookingCalendarToggle')?.focus({preventScroll:true})
    };
    root.querySelectorAll('[data-booking-shift]').forEach(b=>b.onclick=()=>{
      const shift=Number(b.dataset.bookingShift);bookingView=availabilityMonthShift(view,shift);bookingRender();
      root.querySelector('[data-booking-shift="'+shift+'"]:not(:disabled)')?.focus({preventScroll:true})
    });
    root.querySelectorAll('[data-booking-date]').forEach(b=>b.onclick=()=>{
      if(bookingReceipt&&b.dataset.bookingDate!==bookingReceipt.date){bookingReceipt=null;bookingPersist();$('copyStatus').textContent=''}
      bookingManual=true;bookingSelected=b.dataset.bookingDate;bookingCloseCalendar(true)
    });
    if(bookingCalendarOpen)bookingPositionCalendar()
  }
  button.disabled=bookingBusy||(!hasReceipt&&!hasAttempt&&(!a||!bookingSelected||bookingDateStatus(bookingSelected)!=='available'));
  button.textContent=bookingBusy?'문의 접수 중…':hasAttempt?'접수 확인 및 다시 복사':S?.copyButton||'문의 내용 복사하기';
}
document.addEventListener('pointerdown',event=>{
  const root=$('bookingPicker');
  if(bookingCalendarOpen&&root&&!root.contains(event.target))bookingCloseCalendar()
});
document.addEventListener('keydown',event=>{
  if(bookingCalendarOpen&&event.key==='Escape'){event.preventDefault();bookingCloseCalendar(true)}
});
window.addEventListener('resize',()=>{if(bookingCalendarOpen)bookingPositionCalendar()});
async function refreshBookingAvailability(force=false){
  if(bookingRefreshPromise){
    if(!force)return bookingRefreshPromise;
    await bookingRefreshPromise;
    if(bookingRefreshPromise)return refreshBookingAvailability(true)
  }
  bookingRefreshPromise=(async()=>{
    try{
      const data=await fetchPublicJson(API+'/api/public/availability?fresh='+Date.now(),12000);
      if(!data||!data.dates||!data.minDate)throw new Error('Invalid availability');
      bookingAvailability=data;bookingSyncSelection();
    }catch(e){bookingAvailability=null}
    finally{
      bookingLoaded=true;
      if(S&&!document.body.classList.contains('artmug-part-portfolio')){
        renderSchedule(S);renderAvailabilityCalendar(S);bookingRender();
        requestAnimationFrame(()=>window.dispatchEvent(new Event('artmug-sections-changed')))
      }
      bookingRefreshPromise=null
    }
  })();return bookingRefreshPromise
}
async function bookingCopy(){
  if(bookingBusy)return;
  const status=$('copyStatus');
  bookingBusy=true;status.textContent='';bookingRender();
  try{
    // Read the live calendar before each new submission. Cancelled or expired cached receipts
    // cannot block a new inquiry, and a reopening date becomes the automatic choice again.
    await refreshBookingAvailability(true);
    if(bookingReceipt){
      const unchanged=buildInquiryText()===bookingReceiptContent(bookingReceipt);
      if(unchanged||!$('nicknameInput').value.trim()){
        // The only cached receipt here is a failed clipboard attempt. Retry the same
        // submission ID if available, so a cancelled/moved reservation is never treated as active.
        if(bookingReceipt.retryPayload){
          const r=await fetch(API+'/api/public/inquiries',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(bookingReceipt.retryPayload),cache:'no-store',signal:AbortSignal.timeout(25000)});
          const data=await r.json().catch(()=>({}));
          if(!r.ok||!data.receipt?.text)throw new Error(data.error||'문의 접수 상태를 확인하지 못했습니다. 다시 시도해주세요.');
          if(['expired','cancelled'].includes(data.receipt.status)){
            bookingReceipt=null;bookingManual=false;bookingPersist();await refreshBookingAvailability(true)
          }else{
            const previous=bookingReceipt;
            bookingReceipt={...previous,...data.receipt,clipboardText:data.receipt.date===previous.date?previous.clipboardText:undefined};
            bookingSelected=data.receipt.date;bookingPersist()
          }
        }
        if(bookingReceipt){
          const ok=await copyText(bookingClipboardText(bookingReceipt));
          if(ok){
            bookingReceipt=null;bookingManual=false;bookingSelected='';bookingPersist();
            await refreshBookingAvailability(true)
          }else status.textContent='복사에 실패했습니다. 다시 시도해주세요.';
          return
        }
      }else{
        // Edited form = new inquiry. Do not display or copy an older inquiry.
        bookingReceipt=null;bookingManual=false;bookingPersist();bookingSyncSelection()
      }
    }
    if(!bookingAttempt){
      const validation=inquiryValidationState(true);
      if(!validation.ok){status.textContent=validation.message;validation.first?.scrollIntoView({behavior:'smooth',block:'center'});validation.first?.focus?.({preventScroll:true});return}
      if(!bookingSelected||!bookingAvailability||bookingDateStatus(bookingSelected)!=='available'){status.textContent='작업 가능한 시작일을 선택해주세요.';return}
      const card=document.querySelector('.request-card'),types=selectedInquiryTypes(card),profile=window.__ARTMUG_V2__?.inquiryData?.(card)||{};
      const values=readV3Map(card);
      if(profile.profileModes)values.profileModes=profile.profileModes;
      if(profile.profileModes?.includes('preset')&&(!profile.selectedPresetFile||(profile.selectedPresetNeedsColor&&!profile.selectedPresetColorFile))){status.textContent='프리셋 및 색상을 선택해주세요.';return}
      bookingAttempt={id:crypto.randomUUID(),client:bookingClient,date:bookingSelected,nickname:$('nicknameInput').value.trim(),types:types.map(t=>t.label||t.id),typeIds:types.map(t=>t.id),content:buildInquiryText(),clipboardText:buildInquiryText(bookingSelected),values,profile:{selectedPresetFile:profile.selectedPresetFile||'',selectedFixedProductId:profile.selectedFixedProductId||''}};
      bookingPersist()
    }
    const {clipboardText,...payload}=bookingAttempt;
    const r=await fetch(API+'/api/public/inquiries',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(25000)});
    const data=await r.json().catch(()=>({}));
    if(!r.ok){
      if([400,403,409,413,429].includes(r.status)){
        bookingAttempt=null;bookingPersist();if(r.status===409){bookingSelected='';bookingManual=false;await refreshBookingAvailability(true)}
      }
      throw new Error(data.error||'접수 상태를 확인하지 못했습니다. 다시 시도해주세요.')
    }
    if(!data.receipt?.text)throw new Error('접수 상태를 확인하지 못했습니다. 다시 시도해주세요.');
    bookingReceipt={...data.receipt,content:payload.content,clipboardText:data.receipt.date===payload.date?clipboardText:undefined,retryPayload:payload,copied:false};
    bookingAttempt=null;bookingPersist();
    if(['expired','cancelled'].includes(bookingReceipt.status)){
      bookingReceipt=null;bookingSelected='';bookingManual=false;bookingPersist();await refreshBookingAvailability(true);
      status.textContent='접수 가능한 작업일을 다시 확인했습니다. 문의 내용 복사하기를 눌러주세요.';return
    }
    const ok=await copyText(bookingClipboardText(bookingReceipt));
    if(ok){
      // Successful copy leaves no receipt state or success message, and follows the next live date.
      bookingReceipt=null;bookingManual=false;bookingSelected='';bookingPersist();status.textContent=''
    }else status.textContent='클립보드 복사에 실패했습니다. 문의 내용 복사하기를 다시 눌러주세요.';
    await refreshBookingAvailability(true)
  }catch(e){status.textContent=(e.message||'문의 접수에 실패했습니다.')+(bookingAttempt?' 같은 요청으로 접수 확인을 다시 시도해주세요.':'')}
  finally{bookingBusy=false;bookingRender()}
}

$('copyButton').disabled=true;
$('copyButton').onclick=bookingCopy;
const publicSettingsPromise=window.__ARTMUG_PUBLIC_SETTINGS_PROMISE__||(window.__ARTMUG_PUBLIC_SETTINGS_PROMISE__=loadPublicCatalogResilient());
(async()=>{try{
  const d=await publicSettingsPromise;
  renderSettings(d.settings);
  const legacyPortfolio=$('portfolioSection');
  if(document.getElementById('portfolioAllSectionV2')){
    if(legacyPortfolio)legacyPortfolio.hidden=true;
    return
  }
  const cats=visiblePortfolioCats(S.portfolioCategories||[]);
  renderPortfolioTabs(cats);
  loadPortfolio()
 }catch(e){$('portfolioStatus').textContent='설정을 불러오지 못했습니다.'}})();

if(!document.body.classList.contains('artmug-part-portfolio')){
  setInterval(()=>{if(S&&!document.hidden&&!bookingBusy)refreshBookingAvailability()},10000);
  document.addEventListener('visibilitychange',()=>{if(S&&!document.hidden)refreshBookingAvailability()});
  window.addEventListener('focus',()=>{if(S)refreshBookingAvailability()})
}
