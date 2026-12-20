const C=window.ARTMUG_CONFIG||{},API=C.API_BASE||'',ADMIN_API='/admin-api';let S=null,items=[],presetItems=[],fixedItems=[],quoteState={},quoteOrderEditing=false;let portfolioAdminPage=1,presetAdminPage=1,fixedAdminPage=1,portfolioAdminCategory='all';let availabilityAdminView=null,availabilityAdminSelected=new Set(),availabilityAdminMulti=false,availabilityAdminStatus='available',availabilityAdminDirty=false,availabilityAdminUndo=null;let bookingAdminOverlay={};const ADMIN_PAGE_SIZE=15;const QUOTE_BANNERS=[['top','상단배너'],['floating','플로팅배너'],['bottom1','하단배너 1칸'],['bottom3','하단배너 3칸'],['bottom6','하단배너 6칸']],QUOTE_OPTIONS=[['sameDay','당일마감'],['fast','빠른마감'],['private','포트폴리오 비공개']];const $=id=>document.getElementById(id);
const PRESET_UPLOAD_EXTS=new Set(['gif','png','jpg','jpeg','webp']);
const ADMIN_PAUSED_GIF='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
let adminGifObserver=null;
const adminGifTimers=new WeakMap();
function adminIsGif(url){return /\.gif(?:$|[?#])/i.test(String(url||''))}
function adminRestoreGif(img){
  const src=img?.dataset?.adminGifSrc;
  if(!src||img.dataset.adminGifActive==='1')return;
  const timer=adminGifTimers.get(img);
  if(timer){clearTimeout(timer);adminGifTimers.delete(img)}
  img.dataset.adminGifActive='1';
  img.classList.remove('is-gif-paused');
  if(img.getAttribute('src')!==src)img.setAttribute('src',src)
}
function adminPauseGif(img){
  const src=img?.dataset?.adminGifSrc;
  if(!src||img.dataset.adminGifActive!=='1')return;
  img.dataset.adminGifActive='0';
  img.classList.add('is-gif-paused');
  img.setAttribute('src',ADMIN_PAUSED_GIF)
}
function ensureAdminGifObserver(){
  if(adminGifObserver||!('IntersectionObserver' in window))return adminGifObserver;
  adminGifObserver=new IntersectionObserver(entries=>{
    entries.forEach(entry=>{
      const img=entry.target;
      if(entry.isIntersecting){
        img.dataset.adminGifNear='1';
        adminRestoreGif(img);
        return
      }
      img.dataset.adminGifNear='0';
      const old=adminGifTimers.get(img);
      if(old)clearTimeout(old);
      const timer=setTimeout(()=>{
        adminGifTimers.delete(img);
        if(img.isConnected&&img.dataset.adminGifNear!=='1')adminPauseGif(img)
      },600);
      adminGifTimers.set(img,timer)
    })
  },{root:null,rootMargin:'500px 0px 500px 0px',threshold:0});
  return adminGifObserver
}
function manageAdminGifs(root=document){
  if(!root)return;
  const observer=ensureAdminGifObserver();
  root.querySelectorAll('img').forEach(img=>{
    const src=img.dataset.adminGifSrc||img.getAttribute('src')||'';
    if(!adminIsGif(src))return;
    if(!img.dataset.adminGifSrc)img.dataset.adminGifSrc=src;
    if(img.dataset.adminGifManaged==='1')return;
    img.dataset.adminGifManaged='1';
    if(!img.dataset.adminGifActive){
      img.dataset.adminGifActive=img.getAttribute('src')===img.dataset.adminGifSrc?'1':'0'
    }
    if(observer)observer.observe(img);
    else adminRestoreGif(img)
  })
}
function adminMediaImg(file,alt=''){
  const source=API+'/media/'+String(file||'').split('/').map(encodeURIComponent).join('/');
  const gif=adminIsGif(source);
  const src=gif?ADMIN_PAUSED_GIF:source;
  return '<img src="'+adminEsc(src)+'"'+(gif?' data-admin-gif-src="'+adminEsc(source)+'" data-admin-gif-active="0"':'')+' loading="lazy" decoding="async" draggable="false" alt="'+adminEsc(alt)+'">'
}
document.addEventListener('visibilitychange',()=>{
  document.querySelectorAll('img[data-admin-gif-src]').forEach(img=>{
    if(document.hidden)adminPauseGif(img);
    else{
      const r=img.getBoundingClientRect();
      if(r.bottom>=-500&&r.top<=innerHeight+500)adminRestoreGif(img)
    }
  })
});
function createUploadId(){
  const stamp=new Date().toISOString().replace(/[-:TZ.]/g,'').slice(0,17);
  const rand=new Uint32Array(2);
  crypto.getRandomValues(rand);
  return stamp+'-'+Array.from(rand,n=>n.toString(36)).join('');
}
async function uploadMediaWithRetry(endpoint,cat,file,status){
  const uploadId=createUploadId();
  let lastError;
  for(let attempt=0;attempt<2;attempt++){
    const fd=new FormData();
    fd.append('category',cat);
    fd.append('file',file);
    fd.append('uploadId',uploadId);
    try{
      const r=await fetch(ADMIN_API+endpoint,{method:'POST',credentials:'include',body:fd});
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.error||`HTTP ${r.status}`);
      return d
    }catch(e){
      lastError=e;
      const network=/failed to fetch|networkerror|load failed|fetch failed/i.test(String(e?.message||e||''));
      if(!network||attempt===1)throw e;
      let retrySafe=false;
      try{
        const hr=await fetch(ADMIN_API+'/health',{credentials:'include',cache:'no-store'});
        const hd=await hr.json().catch(()=>({}));
        retrySafe=hr.ok&&hd.version==='1.1.0'
      }catch{}
      if(!retrySafe)throw new Error('업로드 서버 업데이트가 아직 적용되지 않았습니다. 잠시 후 다시 시도해주세요.');
      if(status)status.textContent='연결이 끊겨 자동으로 한 번 더 시도하고 있습니다…';
      await settingsDelay(900)
    }
  }
  throw lastError
}
function validatePresetUploadFile(file){
  if(!file)throw new Error('업로드할 파일을 선택해주세요.');
  const ext=String(file.name||'').split('.').pop().toLowerCase();
  if(!PRESET_UPLOAD_EXTS.has(ext))throw new Error('GIF, PNG, JPG, JPEG, WEBP 파일만 업로드할 수 있습니다.');
  if(file.size<=0)throw new Error('빈 파일은 업로드할 수 없습니다.');
}
// Display width/height and allowedSizes are layout references only.
async function validateCategoryImageSize(file,category){
 const expected={'bottom-three':[720,450],'bottom-split':[1440,450]}[category?.id];if(!expected)return;
 const url=URL.createObjectURL(file);
 try{const size=await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve([im.naturalWidth,im.naturalHeight]);im.onerror=()=>reject(new Error('이미지 규격을 확인할 수 없습니다.'));im.src=url});if(size[0]!==expected[0]||size[1]!==expected[1])throw new Error(category.label+'은 '+expected.join(' × ')+'px 이미지로 등록해 주세요.')}finally{URL.revokeObjectURL(url)}
}
let toastTimer=null;
function showToast(message,type='success'){
  let el=document.getElementById('adminToast');
  if(!el){
    el=document.createElement('div');
    el.id='adminToast';
    el.className='admin-toast';
    el.setAttribute('role','status');
    el.setAttribute('aria-live','polite');
    document.body.appendChild(el);
  }
  el.textContent=message;
  el.className='admin-toast is-show '+(type==='error'?'is-error':'is-success');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{el.classList.remove('is-show')},2200);
}const api=(p,o={})=>fetch(ADMIN_API+p,{...o,credentials:'include',headers:{'Content-Type':'application/json',...(o.headers||{})}}).then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||`HTTP ${r.status}`);return d});
let settingsWriteQueue=Promise.resolve();
function isSettingsConflict(err){
  const m=String(err?.message||err||'');
  return /GitHub\s*409|\b409\b|does not match|\bexpected\s+[0-9a-f]{7,40}\b/i.test(m)
}
const settingsDelay=ms=>new Promise(r=>setTimeout(r,ms));
async function fetchFreshSettings(){
  const d=await api('/api/admin/settings?fresh='+Date.now());
  return {settings:d.settings||{},revision:String(d.revision||'')}
}
function queueSettingsMutation(mutator){
  const run=settingsWriteQueue.then(async()=>{
    let lastError;
    for(let attempt=0;attempt<8;attempt++){
      const fresh=await fetchFreshSettings();
      const next=JSON.parse(JSON.stringify(fresh.settings||{}));
      mutator(next);
      try{
        const saved=await api('/api/admin/settings',{method:'PUT',body:JSON.stringify({settings:next,expectedSha:fresh.revision})});
        return saved.settings||next
      }catch(e){
        lastError=e;
        if(!isSettingsConflict(e)||attempt===7)throw e;
        await settingsDelay(220+attempt*180)
      }
    }
    throw lastError
  });
  settingsWriteQueue=run.catch(()=>{});
  return run
}

function input(label,key,val,wide=false){return `<label class="${wide?'wide':''}"><span>${label}</span><input data-key="${key}" value="${String(val??'').replaceAll('"','&quot;')}"></label>`}function area(label,key,val,wide=false){return `<label class="${wide?'wide':''}"><span>${label}</span><textarea data-key="${key}">${String(val??'')}</textarea></label>`}
function adminEsc(v){return String(v??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
function ensurePresetGroups(){if(!Array.isArray(S.presetGroups))S.presetGroups=[];S.presetGroups.forEach(g=>{if(!Array.isArray(g.miniCategories))g.miniCategories=[]});return S.presetGroups}
function presetGroupById(id){return ensurePresetGroups().find(g=>g.id===id)}
function presetGroupAllowsDescription(id){return !!presetGroupById(id)?.descriptionEnabled}
function parsePresetOriginalName(name){
  const raw=String(name||''),m=raw.match(/^__PG_(.+?)__PM_(.+?)__(.+)$/);
  return m?{groupId:m[1],miniCategory:m[2],cleanName:m[3]}:{groupId:'',miniCategory:'',cleanName:raw}
}
function ensurePresetMeta(){if(!S.presetMeta||typeof S.presetMeta!=='object'||Array.isArray(S.presetMeta))S.presetMeta={};return S.presetMeta}
function presetMetaFor(x){
  const meta=ensurePresetMeta()[x.file]||{};
  return {
    name:String(meta.name||''),
    description:String(meta.description??''),
    enabled:meta.enabled!==undefined?meta.enabled:x.enabled!==false,
    isNew:meta.isNew===true,
    isReserved:meta.isReserved===true,
    isReservable:meta.isReservable===true,
    isNoEdit:meta.isNoEdit===true,
    colorChangeAvailable:meta.colorChangeAvailable===true,
    colorOnlyChangeAvailable:meta.colorOnlyChangeAvailable===true,
    price:Math.max(0,Number(meta.price||0)),
    priceVisible:meta.priceVisible===true,
    priceNote:String(meta.priceNote||''),
    showcaseKind:['preset','fixed'].includes(meta.showcaseKind)?meta.showcaseKind:'preset',
    featured:meta.featured===true,
    pairChild:meta.pairChild===true
  }
}

function stripSeasonData(target){
  if(!target||typeof target!=='object')return target;
  delete target.seasonCategories;
  delete target.presetSeasonCategories;
  delete target.fixedHolidayNotice;
  if(target.presetMeta&&typeof target.presetMeta==='object'){
    Object.values(target.presetMeta).forEach(m=>{
      if(m&&typeof m==='object'){
        delete m.seasonCategoryId;
        delete m.fixedHoliday
      }
    })
  }
  if(Array.isArray(target.fixedProducts)){
    target.fixedProducts.forEach(p=>{if(p&&typeof p==='object')delete p.seasonCategoryId})
  }
  return target
}
function ensurePortfolioMeta(){if(!S.portfolioMeta||typeof S.portfolioMeta!=='object'||Array.isArray(S.portfolioMeta))S.portfolioMeta={};return S.portfolioMeta}
function portfolioMetaFor(x){const meta=ensurePortfolioMeta()[x.file]||{};return {profileType:['A','B'].includes(meta.profileType)?meta.profileType:'',bannerType:['A','B'].includes(meta.bannerType)?meta.bannerType:'B',enabled:meta.enabled!==false,featured:meta.featured===true,name:String(meta.name||''),description:String(meta.description||'')}}
function isProfilePortfolioCategory(id){return /^profile(?:-|$)/.test(String(id||''))}
function logicalPortfolioCategory(id,item){return isProfilePortfolioCategory(id)?'profile':id==='bottom-split'&&Number(item?.width)===720&&Number(item?.height)===450?'bottom-three':id}

function ensureBackgroundGuide(){
  if(!S.backgroundGuide||typeof S.backgroundGuide!=='object')S.backgroundGuide={};
  const g=S.backgroundGuide;
  if(g.enabled===undefined)g.enabled=true;
  const defaults=[
    {key:'a',badge:'A',title:'기본 움짤 프사',description:'원하시는 색상과 키워드를 바탕으로, 분위기에 어울리는 디자인 요소를 더해 제작하는 방식입니다.',details:['간단한 키워드만 전달해 주셔도 전체적인 무드에 맞춰 오마카세 형식으로 제작해드립니다.'],note:'',referenceImage:'',buttonLabel:'디자인 보러가기',targetKind:'portfolio',targetCategory:'profile'}
  ];
  if(!Array.isArray(g.options))g.options=[];
  g.options=defaults.map((d,i)=>({...d,...(g.options[i]||{}),details:Array.isArray(g.options[i]?.details)?g.options[i].details:d.details})).filter(x=>String(x.targetKind||'')!=='fixed');
  return g
}
function renderBackgroundGuideAdmin(){
  if(!$('backgroundGuideFields'))return;
  const g=ensureBackgroundGuide();
  $('backgroundGuideEnabled').checked=g.enabled!==false;
  $('backgroundGuideFields').innerHTML=
    '<label><span>상단 작은 문구</span><input id="backgroundGuideKickerInput" value="'+adminEsc(g.kicker||'')+'"></label>'+
    '<label><span>큰 제목</span><input id="backgroundGuideTitleInput" value="'+adminEsc(g.title||'')+'"></label>'+
    '<label class="wide"><span>부제목</span><input id="backgroundGuideSubtitleInput" value="'+adminEsc(g.subtitle||'')+'"></label>';
  const targetNames=['포트폴리오 · 움짤프사'];
  $('backgroundGuideOptions').innerHTML=g.options.slice(0,1).map((x,i)=>{
    const ref=x.referenceImage||(i===0?S.comparisonAImage:S.comparisonBImage)||'',src=ref?API+'/media/'+ref.split('/').map(encodeURIComponent).join('/'):'';
    return `
    <div class="background-guide-admin-card">
      <div class="background-guide-admin-head"><strong>${adminEsc(x.badge||String.fromCharCode(65+i))} 유형</strong><span class="muted">버튼 이동 위치: ${targetNames[i]}</span></div>
      <div class="guide-reference-admin">
        <div class="guide-reference-preview ${ref?'has-image':''}">${ref?`<img src="${src}" alt="참고 움 미리보기">`:'<span>참고 움 미등록</span>'}</div>
        <div class="guide-reference-tools">
          <label><span>설명 왼쪽 참고 움 · 이미지/GIF 1개</span><input id="guideReferenceFile${i}" type="file" accept=".gif,.png,.jpg,.jpeg,.webp,image/gif,image/png,image/jpeg,image/webp"></label>
          <div class="guide-reference-actions"><button type="button" class="ghost admin-compact" data-guide-reference-upload="${i}">${ref?'참고 움 교체':'참고 움 업로드'}</button><button type="button" class="danger admin-compact" data-guide-reference-delete="${i}" ${ref?'':'disabled'}>삭제</button></div>
        </div>
      </div>
      <div class="fields">
        <label><span>표시 문자</span><input data-bg-badge="${i}" value="${adminEsc(x.badge||'')}"></label>
        <label><span>유형 제목</span><input data-bg-title="${i}" value="${adminEsc(x.title||'')}"></label>
        <label class="wide"><span>설명</span><textarea data-bg-description="${i}">${adminEsc(x.description||'')}</textarea></label>
        <label class="wide"><span>세부 문구 · 한 줄에 하나씩</span><textarea data-bg-details="${i}">${adminEsc((x.details||[]).join('\n'))}</textarea></label>
        <label class="wide"><span>추가 안내 문구</span><textarea data-bg-note="${i}">${adminEsc(x.note||'')}</textarea></label>
        <label class="wide"><span>버튼 문구</span><input data-bg-button="${i}" value="${adminEsc(x.buttonLabel||'')}"></label>
      </div>
    </div>`
  }).join('');
  document.querySelectorAll('[data-guide-reference-upload]').forEach(b=>b.onclick=()=>{
    const i=Number(b.dataset.guideReferenceUpload);
    siteUpload(i===0?'comparison-a':'comparison-b','guideReferenceFile'+i)
  });
  document.querySelectorAll('[data-guide-reference-delete]').forEach(b=>b.onclick=()=>{
    const i=Number(b.dataset.guideReferenceDelete);
    siteDelete(i===0?'comparison-a':'comparison-b')
  })
}
function collectBackgroundGuide(){
  if(!$('backgroundGuideEnabled'))return;
  const g=ensureBackgroundGuide();
  g.enabled=$('backgroundGuideEnabled').checked;
  g.kicker=$('backgroundGuideKickerInput')?.value||'';
  g.title=$('backgroundGuideTitleInput')?.value||'';
  g.subtitle=$('backgroundGuideSubtitleInput')?.value||'';
  g.options.slice(0,1).forEach((x,i)=>{
    x.badge=document.querySelector(`[data-bg-badge="${i}"]`)?.value||'';
    x.title=document.querySelector(`[data-bg-title="${i}"]`)?.value||'';
    x.description=document.querySelector(`[data-bg-description="${i}"]`)?.value||'';
    x.details=(document.querySelector(`[data-bg-details="${i}"]`)?.value||'').split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
    x.note=document.querySelector(`[data-bg-note="${i}"]`)?.value||'';
    x.buttonLabel=document.querySelector(`[data-bg-button="${i}"]`)?.value||'';
  })
}
function ensureProfileTypeGuide(target=S){
  if(!target.profileTypeGuide||typeof target.profileTypeGuide!=='object'||Array.isArray(target.profileTypeGuide))target.profileTypeGuide={};
  const defaults={
    A:{title:'기본',description:'기존 제작 방식의 기본 움짤프사 디자인'},
    B:{title:'심플',description:'장식과 요소를 줄여 더 간결하게 구성한 움짤프사 디자인'}
  };
  ['A','B'].forEach(t=>{
    if(!target.profileTypeGuide[t]||typeof target.profileTypeGuide[t]!=='object')target.profileTypeGuide[t]={};
    const x=target.profileTypeGuide[t],d=defaults[t];
    if(x.title==null)x.title=d.title;
    if(x.description==null)x.description=d.description
  });
  return target.profileTypeGuide
}
function renderProfileTypeGuideAdmin(){
  const root=$('profileTypeGuideAdmin');if(!root)return;
  const g=ensureProfileTypeGuide();
  root.innerHTML=['A','B'].map(t=>{
    const x=g[t]||{};
    return '<div class="banner-type-admin-card profile-type-admin-card">'+
      '<div class="banner-type-admin-card-head"><h4>움짤프사 '+t+'</h4><span class="muted">'+(t==='A'?'기본':'심플')+'</span></div>'+
      '<label>표시 이름<input data-profile-guide-title="'+t+'" value="'+adminEsc(x.title||'')+'" placeholder="'+(t==='A'?'기본':'심플')+'"></label>'+
      '<label class="banner-type-guide-description">설명<textarea rows="2" data-profile-guide-desc="'+t+'">'+adminEsc(x.description||'')+'</textarea></label>'+
    '</div>'
  }).join('')
}
function collectProfileTypeGuideAdmin(){
  if(!$('profileTypeGuideAdmin'))return;
  const g=ensureProfileTypeGuide();
  ['A','B'].forEach(t=>{
    const title=document.querySelector('[data-profile-guide-title="'+t+'"]');
    const desc=document.querySelector('[data-profile-guide-desc="'+t+'"]');
    if(title)g[t].title=title.value.trim()||(t==='A'?'기본':'심플');
    if(desc)g[t].description=desc.value.trim()
  })
}
function ensureBannerTypeGuide(target=S){
  if(!target.bannerTypeGuide||typeof target.bannerTypeGuide!=='object')target.bannerTypeGuide={};
  ['A','B'].forEach(t=>{
    if(!target.bannerTypeGuide[t]||typeof target.bannerTypeGuide[t]!=='object')target.bannerTypeGuide[t]={};
    const x=target.bannerTypeGuide[t];
    if(x.title==null)x.title=t==='A'?'심플형':'기존 디자인형';
    if(x.description==null)x.description=t==='A'?'장식과 패턴이 비교적 적고 깔끔하게 정돈된 디자인':'다양한 패턴과 장식을 조합한 기존 스타일의 디자인';
    if(x.price==null)x.price=0;
    if(x.referenceFile==null)x.referenceFile='';
    if(x.referenceImage==null)x.referenceImage=''
  });
  return target.bannerTypeGuide
}
function renderBannerTypeGuideAdmin(){
  const root=$('bannerTypeGuideAdmin');if(!root)return;
  const g=ensureBannerTypeGuide();
  root.innerHTML=['A','B'].map(t=>{
    const x=g[t]||{},has=!!x.referenceImage;
    return '<div class="banner-type-admin-card">'+
      '<div class="banner-type-admin-card-head"><h4>TYPE '+t+'</h4><span class="muted">통합 대표 이미지</span></div>'+
      '<label>표시 이름<input data-banner-guide-title="'+t+'" value="'+adminEsc(x.title||'')+'" placeholder="'+(t==='A'?'심플형':'기존 디자인형')+'"></label>'+
      '<div class="banner-type-guide-preview '+(has?'has-image':'')+'">'+
        (has?'<img src="'+API+'/media/'+x.referenceImage.split('/').map(encodeURIComponent).join('/')+'" alt="TYPE '+t+' 대표 이미지" loading="lazy">':'<span>대표 이미지 없음</span>')+
      '</div>'+
      '<div class="banner-type-image-actions">'+
        '<input id="bannerTypeGuideFile'+t+'" type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp">'+
        '<button type="button" class="ghost admin-compact" data-upload-banner-guide="'+t+'">'+(has?'이미지 변경':'이미지 업로드')+'</button>'+
        '<button type="button" class="danger admin-compact" data-delete-banner-guide="'+t+'" '+(has?'':'disabled')+'>이미지 삭제</button>'+
      '</div>'+
      '<label class="banner-type-guide-description">설명<textarea rows="2" data-banner-guide-desc="'+t+'">'+adminEsc(x.description||'')+'</textarea></label>'+
    '</div>'
  }).join('');
  root.querySelectorAll('[data-upload-banner-guide]').forEach(b=>b.onclick=()=>uploadBannerTypeGuideImage(b.dataset.uploadBannerGuide));
  root.querySelectorAll('[data-delete-banner-guide]').forEach(b=>b.onclick=()=>deleteBannerTypeGuideImage(b.dataset.deleteBannerGuide))
}
function collectBannerTypeGuideAdmin(){
  if(!$('bannerTypeGuideAdmin'))return;
  const g=ensureBannerTypeGuide();
  ['A','B'].forEach(t=>{
    const title=document.querySelector('[data-banner-guide-title="'+t+'"]');
    const desc=document.querySelector('[data-banner-guide-desc="'+t+'"]');
    if(title)g[t].title=title.value.trim()||(t==='A'?'심플형':'기존 디자인형');
    if(desc)g[t].description=desc.value.trim()
  })
}
async function uploadBannerTypeGuideImage(t){
  t=String(t||'').toUpperCase();
  const input=$('bannerTypeGuideFile'+t),file=input?.files?.[0];
  if(!file)return alert('업로드할 대표 이미지를 선택해주세요.');
  const ext=String(file.name||'').split('.').pop().toLowerCase();
  if(!['png','jpg','jpeg','webp'].includes(ext))return alert('PNG, JPG, JPEG, WEBP 이미지만 업로드할 수 있습니다.');
  collectBannerTypeGuideAdmin();
  const current=ensureBannerTypeGuide()[t],old=String(current.referenceImage||''),description=String(current.description||'');
  const fd=new FormData();fd.append('category','type-guide-assets');fd.append('file',file);
  try{
    const r=await fetch(ADMIN_API+'/api/admin/upload',{method:'POST',credentials:'include',body:fd}),d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||('HTTP '+r.status));
    const path=String(d.path||'');if(!path)throw new Error('업로드 경로를 확인하지 못했습니다.');
    const saved=await queueSettingsMutation(latest=>{
      if(!latest.bannerTypeGuide||typeof latest.bannerTypeGuide!=='object')latest.bannerTypeGuide={};
      if(!latest.bannerTypeGuide[t]||typeof latest.bannerTypeGuide[t]!=='object')latest.bannerTypeGuide[t]={};
      latest.bannerTypeGuide[t].referenceImage=path;
      latest.bannerTypeGuide[t].description=description
    });
    S.bannerTypeGuide=saved.bannerTypeGuide||S.bannerTypeGuide||{};
    if(old&&old!==path&&old.startsWith('portfolio/type-guide-assets/')){
      await api('/api/admin/delete',{method:'POST',body:JSON.stringify({file:old})}).catch(()=>{})
    }
    if(input)input.value='';
    renderBannerTypeGuideAdmin();showToast('TYPE '+t+' 대표 이미지가 저장되었습니다.')
  }catch(e){alert('대표 이미지 업로드에 실패했습니다.\n'+e.message)}
}
async function deleteBannerTypeGuideImage(t){
  t=String(t||'').toUpperCase();
  if(!confirm('TYPE '+t+' 대표 이미지를 삭제할까요?'))return;
  collectBannerTypeGuideAdmin();
  const current=ensureBannerTypeGuide()[t],old=String(current.referenceImage||''),description=String(current.description||'');
  try{
    const saved=await queueSettingsMutation(latest=>{
      if(!latest.bannerTypeGuide||typeof latest.bannerTypeGuide!=='object')latest.bannerTypeGuide={};
      if(!latest.bannerTypeGuide[t]||typeof latest.bannerTypeGuide[t]!=='object')latest.bannerTypeGuide[t]={};
      latest.bannerTypeGuide[t].referenceImage='';
      latest.bannerTypeGuide[t].description=description
    });
    S.bannerTypeGuide=saved.bannerTypeGuide||S.bannerTypeGuide||{};
    if(old.startsWith('portfolio/type-guide-assets/')){
      await api('/api/admin/delete',{method:'POST',body:JSON.stringify({file:old})}).catch(()=>{})
    }
    renderBannerTypeGuideAdmin();showToast('TYPE '+t+' 대표 이미지를 삭제했습니다.')
  }catch(e){alert('대표 이미지 삭제에 실패했습니다.\n'+e.message)}
}
function adminPaginationHtml(page,totalPages){
  if(totalPages<=1)return'';
  const maxDots=12,start=Math.max(1,Math.min(totalPages-maxDots+1,page-Math.floor(maxDots/2))),end=Math.min(totalPages,start+maxDots-1);
  let dots='';
  for(let i=start;i<=end;i++)dots+='<button type="button" class="admin-page-dot '+(i===page?'is-active':'')+'" data-admin-page="'+i+'" aria-label="'+i+'페이지"></button>';
  return '<button type="button" class="admin-page-arrow" data-admin-page="prev" '+(page<=1?'disabled':'')+'>‹</button><div class="admin-page-dots">'+dots+'</div><span class="admin-page-counter">'+page+' / '+totalPages+'</span><button type="button" class="admin-page-arrow" data-admin-page="next" '+(page>=totalPages?'disabled':'')+'>›</button>'
}
function bindAdminPagination(rootId,type,page,totalPages){
  const root=$(rootId);if(!root)return;
  root.innerHTML=adminPaginationHtml(page,totalPages);
  root.hidden=totalPages<=1;
  root.querySelectorAll('[data-admin-page]').forEach(b=>b.onclick=()=>{
    const token=b.dataset.adminPage,next=token==='prev'?page-1:token==='next'?page+1:Number(token);
    if(type==='portfolio'){portfolioAdminPage=Math.max(1,Math.min(totalPages,next));renderItems()}
    else if(type==='fixed'){fixedAdminPage=Math.max(1,Math.min(totalPages,next));renderFixedItems()}
    else{presetAdminPage=Math.max(1,Math.min(totalPages,next));renderPresetItems()}
  })
}

function ensureEventItems(){
  if(!Array.isArray(S.eventsItems)){
    const oldPrice=Number(S.eventsOldPrice||0),newPrice=Number(S.eventsNewPrice||0);
    S.eventsItems=(oldPrice>0||newPrice>0)?[{label:String(S.eventsBenefitLabel||'리뷰 작성 시'),oldPrice,newPrice}]:[]
  }
  return S.eventsItems
}
function renderEventItems(){
  const root=$('eventItemsAdmin');if(!root)return;
  const items=ensureEventItems();
  root.innerHTML=items.map((x,i)=>`<div class="event-item-admin-row">
    <label>항목명<input data-event-label="${i}" value="${adminEsc(x.label||'')}" placeholder="예: 움짤프사"></label>
    <label>기존 가격<input data-event-old="${i}" type="number" min="0" step="100" value="${Number(x.oldPrice||0)}"></label>
    <label>할인가<input data-event-new="${i}" type="number" min="0" step="100" value="${Number(x.newPrice||0)}"></label>
    <button type="button" class="danger admin-compact" data-del-event-item="${i}">삭제</button>
  </div>`).join('')||'<p class="muted event-items-empty">등록된 할인 항목이 없습니다.</p>';
  document.querySelectorAll('[data-del-event-item]').forEach(b=>b.onclick=()=>{
    collectEventItems();
    S.eventsItems.splice(+b.dataset.delEventItem,1);
    renderEventItems()
  })
}
function collectEventItems(){
  const items=ensureEventItems();
  items.forEach((x,i)=>{
    const label=document.querySelector(`[data-event-label="${i}"]`);
    const oldPrice=document.querySelector(`[data-event-old="${i}"]`);
    const newPrice=document.querySelector(`[data-event-new="${i}"]`);
    if(label)x.label=label.value.trim();
    if(oldPrice)x.oldPrice=Number(oldPrice.value||0);
    if(newPrice)x.newPrice=Number(newPrice.value||0)
  });
  S.eventsItems=items
}
function ensureScheduleExtras(){
  if(!Array.isArray(S.scheduleExtras))S.scheduleExtras=[];
  S.scheduleExtras=S.scheduleExtras.map(x=>String(x??''));
  return S.scheduleExtras
}

function ensureAvailabilityCalendar(target=S){
  if(!target.availabilityCalendar||typeof target.availabilityCalendar!=='object'||Array.isArray(target.availabilityCalendar))target.availabilityCalendar={};
  if(target.availabilityCalendar.enabled==null)target.availabilityCalendar.enabled=true;
  if(target.availabilityCalendar.weekendsDefaultOff==null)target.availabilityCalendar.weekendsDefaultOff=true;
  if(!target.availabilityCalendar.dates||typeof target.availabilityCalendar.dates!=='object'||Array.isArray(target.availabilityCalendar.dates))target.availabilityCalendar.dates={};
  if(!target.availabilityCalendar.reservationNotes||typeof target.availabilityCalendar.reservationNotes!=='object'||Array.isArray(target.availabilityCalendar.reservationNotes))target.availabilityCalendar.reservationNotes={};
  return target.availabilityCalendar
}
function adminKoreaDate(){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const o={};parts.forEach(x=>{if(x.type!=='literal')o[x.type]=x.value});
  return o.year+'-'+o.month+'-'+o.day
}
function adminAvailabilityViewFromYmd(ymd){
  const m=String(ymd||'').match(/^(\d{4})-(\d{2})-/);
  return m?{year:Number(m[1]),month:Number(m[2])}:null
}
function adminAvailabilityShift(view,delta){
  const d=new Date(Date.UTC(view.year,view.month-1+Number(delta||0),1));
  return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1}
}
function adminAvailabilityMonthKey(view){return view.year+'-'+String(view.month).padStart(2,'0')}
function adminAvailabilityDays(view){return new Date(Date.UTC(view.year,view.month,0)).getUTCDate()}
function adminAvailabilityFirst(view){return new Date(Date.UTC(view.year,view.month-1,1)).getUTCDay()}
function adminAvailabilityMeta(status){
  return {
    available:{label:'작업 가능',className:'is-available'},
    closed:{label:'마감',className:'is-closed'},
    off:{label:'휴무',className:'is-off'},
    reserved:{label:'예약',className:'is-reserved'},
    pending:{label:'예약중',className:'is-pending'}
  }[status]||null
}
function adminAvailabilityRange(start,end){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end))return[];
  let a=new Date(start+'T00:00:00Z'),b=new Date(end+'T00:00:00Z');
  if(a>b){const t=a;a=b;b=t}
  const out=[];
  for(let d=new Date(a);d<=b;d.setUTCDate(d.getUTCDate()+1))out.push(d.toISOString().slice(0,10));
  return out
}
function markAvailabilityDirty(){
  availabilityAdminDirty=true;
  const el=$('availabilityCalendarSaveState');
  if(el){el.textContent='저장 전 변경사항';el.dataset.state='dirty'}
}
function collectAvailabilityCalendarAdmin(){
  const cfg=ensureAvailabilityCalendar();
  const enabled=$('availabilityCalendarEnabled');
  if(enabled)cfg.enabled=enabled.checked
}
function applyAvailabilityStatus(status,dates=[...availabilityAdminSelected]){
  const cfg=ensureAvailabilityCalendar();
  if(!dates.length)return;
  if(dates.some(date=>bookingAdminOverlay[date])){alert('문의 관리에서 연결된 예약을 먼저 취소하거나 시작일을 변경해주세요.');return}
  availabilityAdminUndo={
    dates:JSON.parse(JSON.stringify(cfg.dates||{})),
    reservationNotes:JSON.parse(JSON.stringify(cfg.reservationNotes||{}))
  };
  dates.forEach(date=>{
    if(status==='unset'){
      delete cfg.dates[date];
      delete cfg.reservationNotes[date]
    }else if(['available','closed','off','reserved'].includes(status)){
      cfg.dates[date]=status;
      if(status!=='reserved')delete cfg.reservationNotes[date]
    }
  });
  markAvailabilityDirty();
  renderAvailabilityCalendarAdmin()
}
async function saveAvailabilityCalendar(){
  collectAvailabilityCalendarAdmin();
  const payload=JSON.parse(JSON.stringify(ensureAvailabilityCalendar()));
  const button=$('saveAvailabilityCalendar'),state=$('availabilityCalendarSaveState');
  try{
    if(button)button.disabled=true;
    if(state){state.textContent='저장 중…';state.dataset.state='saving'}
    const saved=await queueSettingsMutation(latest=>{latest.availabilityCalendar=payload});
    S.availabilityCalendar=saved.availabilityCalendar||payload;
    availabilityAdminDirty=false;
    if(state){state.textContent='저장됨';state.dataset.state='saved'}
    showToast('일정 확인 달력이 저장되었습니다.')
  }catch(e){
    if(state){state.textContent='저장 실패 · 다시 시도해주세요';state.dataset.state='error'}
    alert('일정 달력 저장에 실패했습니다.\n'+e.message)
  }finally{
    if(button)button.disabled=false
  }
}
function renderAvailabilityCalendarAdmin(){
  const root=$('availabilityCalendarAdmin'),toggle=$('availabilityCalendarEnabled');
  if(!root||!S)return;
  const cfg=ensureAvailabilityCalendar();
  if(toggle){
    toggle.checked=cfg.enabled!==false;
    if(toggle.dataset.boundAvailability!=='1'){
      toggle.dataset.boundAvailability='1';
      toggle.onchange=()=>{cfg.enabled=toggle.checked;markAvailabilityDirty()}
    }
  }
  if(!availabilityAdminView)availabilityAdminView=adminAvailabilityViewFromYmd(adminKoreaDate())||{year:new Date().getUTCFullYear(),month:new Date().getUTCMonth()+1};
  const view=availabilityAdminView,key=adminAvailabilityMonthKey(view),days=adminAvailabilityDays(view),first=adminAvailabilityFirst(view),today=adminKoreaDate();
  const cells=[];
  for(let i=0;i<first;i++)cells.push('<span class="availability-admin-day is-empty"></span>');
  for(let day=1;day<=days;day++){
    const ymd=key+'-'+String(day).padStart(2,'0'),savedStatus=bookingAdminOverlay[ymd]||cfg.dates[ymd],dow=new Date(Date.UTC(view.year,view.month-1,day)).getUTCDay(),isWeekend=dow===0||dow===6,weekendsDefaultOff=cfg.weekendsDefaultOff!==false,resolvedStatus=ymd<today?'closed':(['available','closed','off','reserved','pending'].includes(savedStatus)?savedStatus:((weekendsDefaultOff&&isWeekend)?'off':'available')),meta=adminAvailabilityMeta(resolvedStatus),selected=availabilityAdminSelected.has(ymd);
    cells.push(
      '<button type="button" class="availability-admin-day '+meta.className+' '+(selected?'is-selected':'')+' '+(ymd===today?'is-today':'')+'" data-availability-date="'+ymd+'">'+
        '<span>'+day+'</span><small>'+meta.label+'</small>'+
      '</button>'
    )
  }
  const rem=cells.length%7;if(rem)for(let i=rem;i<7;i++)cells.push('<span class="availability-admin-day is-empty"></span>');
  const selectedOne=!availabilityAdminMulti&&availabilityAdminSelected.size===1?[...availabilityAdminSelected][0]:'';
  const selectedStoredStatus=selectedOne?String(bookingAdminOverlay[selectedOne]||cfg.dates[selectedOne]||''):'';
  const selectedLocked=!!bookingAdminOverlay[selectedOne];
  const selectedReservationNote=selectedOne?String(cfg.reservationNotes[selectedOne]||''):'';
  const statusButtons=['available','closed','off','reserved'].map(status=>{
    const meta=adminAvailabilityMeta(status);
    return '<button type="button" class="availability-admin-status '+meta.className+' '+(availabilityAdminStatus===status?'is-active':'')+'" data-availability-status="'+status+'">'+meta.label+'</button>'
  }).join('');
  const singleStatusButtons=['available','closed','off','reserved'].map(status=>{
    const meta=adminAvailabilityMeta(status);
    return '<button type="button" class="availability-admin-status '+meta.className+'" data-availability-single-status="'+status+'">'+meta.label+'</button>'
  }).join('');
  root.innerHTML=
    '<div class="availability-admin-toolbar">'+
      '<div class="availability-admin-nav"><button type="button" data-availability-admin-shift="-1">‹</button><strong>'+view.year+'.'+String(view.month).padStart(2,'0')+'</strong><button type="button" data-availability-admin-shift="1">›</button></div>'+
      '<div class="availability-admin-mode-row"><button type="button" id="availabilityMultiToggle" class="ghost admin-compact '+(availabilityAdminMulti?'is-active':'')+'">'+(availabilityAdminMulti?'여러 날짜 선택 중':'여러 날짜 선택')+'</button><span id="availabilitySelectedCount">'+availabilityAdminSelected.size+'개 선택</span></div>'+
      '<div class="availability-admin-status-row">'+statusButtons+'<button type="button" class="availability-admin-status is-unset '+(availabilityAdminStatus==='unset'?'is-active':'')+'" data-availability-status="unset">미등록</button><button type="button" id="availabilityApplySelected" class="primary-button admin-compact" '+(!availabilityAdminSelected.size?'disabled':'')+'>선택한 날짜에 적용</button></div>'+
      '<div class="availability-admin-quick-row"><button type="button" class="ghost admin-compact" data-availability-select="all">이번 달 전체</button><button type="button" class="ghost admin-compact" data-availability-select="weekdays">평일만</button><button type="button" class="ghost admin-compact" data-availability-select="weekends">주말만</button><button type="button" class="ghost admin-compact" data-availability-select="clear">선택 해제</button><button type="button" class="ghost admin-compact" id="availabilityUndo" '+(availabilityAdminUndo?'':'disabled')+'>이전 상태</button></div>'+
      '<div class="availability-admin-range"><label>범위 시작<input id="availabilityRangeStart" type="date"></label><span>~</span><label>범위 끝<input id="availabilityRangeEnd" type="date"></label><button type="button" class="ghost admin-compact" id="availabilitySelectRange">범위 선택</button></div>'+
    '</div>'+
    '<div class="availability-admin-weekdays">'+['일','월','화','수','목','금','토'].map(x=>'<span>'+x+'</span>').join('')+'</div>'+
    '<div class="availability-admin-days">'+cells.join('')+'</div>'+
    (selectedLocked?'<div class="availability-single-editor"><strong>'+selectedOne+'</strong><p>문의 관리에서 예약 상태와 작업 시작일을 변경할 수 있습니다.</p></div>':selectedOne?'<div class="availability-single-editor"><div class="availability-single-status-line"><strong>'+selectedOne+'</strong><span>상태 변경</span>'+singleStatusButtons+'<button type="button" class="availability-admin-status is-unset" data-availability-single-status="unset">미등록</button></div>'+(selectedStoredStatus==='reserved'?'<label class="availability-reservation-note-editor"><span>예약 작업명 (관리자 전용)</span><input id="availabilityReservationNote" type="text" value="'+adminEsc(selectedReservationNote)+'" placeholder="예: 키제님 작업 / 유이비님 작업"><small>여러 명이면 / 로 구분해 입력하세요. 공개 사이트에는 각 이름을 초성으로 변환해 표시합니다.</small></label>':'')+'</div>':'')+
    '<div class="availability-admin-save-row"><span id="availabilityCalendarSaveState" data-state="'+(availabilityAdminDirty?'dirty':'saved')+'">'+(availabilityAdminDirty?'저장 전 변경사항':'저장됨')+'</span><button type="button" id="saveAvailabilityCalendar" class="primary-button admin-compact">일정 저장</button></div>';

  root.querySelectorAll('[data-availability-admin-shift]').forEach(b=>b.onclick=()=>{availabilityAdminView=adminAvailabilityShift(view,Number(b.dataset.availabilityAdminShift||0));renderAvailabilityCalendarAdmin()});
  root.querySelectorAll('[data-availability-date]').forEach(b=>b.onclick=()=>{
    const date=b.dataset.availabilityDate;
    if(availabilityAdminMulti){
      if(availabilityAdminSelected.has(date))availabilityAdminSelected.delete(date);else availabilityAdminSelected.add(date)
    }else{
      availabilityAdminSelected=new Set([date])
    }
    renderAvailabilityCalendarAdmin()
  });
  root.querySelectorAll('[data-availability-status]').forEach(b=>b.onclick=()=>{availabilityAdminStatus=b.dataset.availabilityStatus;renderAvailabilityCalendarAdmin()});
  root.querySelectorAll('[data-availability-single-status]').forEach(b=>b.onclick=()=>applyAvailabilityStatus(b.dataset.availabilitySingleStatus,[selectedOne]));
  $('availabilityApplySelected').onclick=()=>applyAvailabilityStatus(availabilityAdminStatus);
  $('availabilityMultiToggle').onclick=()=>{availabilityAdminMulti=!availabilityAdminMulti;if(!availabilityAdminMulti&&availabilityAdminSelected.size>1)availabilityAdminSelected.clear();renderAvailabilityCalendarAdmin()};
  root.querySelectorAll('[data-availability-select]').forEach(b=>b.onclick=()=>{
    const mode=b.dataset.availabilitySelect;
    if(mode==='clear'){availabilityAdminSelected.clear();renderAvailabilityCalendarAdmin();return}
    availabilityAdminMulti=true;
    availabilityAdminSelected.clear();
    for(let day=1;day<=days;day++){
      const date=key+'-'+String(day).padStart(2,'0'),dow=new Date(Date.UTC(view.year,view.month-1,day)).getUTCDay();
      if(mode==='all'||(mode==='weekdays'&&dow>=1&&dow<=5)||(mode==='weekends'&&(dow===0||dow===6)))availabilityAdminSelected.add(date)
    }
    renderAvailabilityCalendarAdmin()
  });
  $('availabilitySelectRange').onclick=()=>{
    const list=adminAvailabilityRange($('availabilityRangeStart').value,$('availabilityRangeEnd').value);
    if(!list.length){alert('범위 시작일과 종료일을 선택해주세요.');return}
    availabilityAdminMulti=true;
    availabilityAdminSelected=new Set(list);
    availabilityAdminView=adminAvailabilityViewFromYmd(list[0])||availabilityAdminView;
    renderAvailabilityCalendarAdmin()
  };
  $('availabilityUndo').onclick=()=>{
    if(!availabilityAdminUndo)return;
    const current={
      dates:JSON.parse(JSON.stringify(cfg.dates||{})),
      reservationNotes:JSON.parse(JSON.stringify(cfg.reservationNotes||{}))
    };
    cfg.dates=JSON.parse(JSON.stringify(availabilityAdminUndo.dates||{}));
    cfg.reservationNotes=JSON.parse(JSON.stringify(availabilityAdminUndo.reservationNotes||{}));
    availabilityAdminUndo=current;
    markAvailabilityDirty();
    renderAvailabilityCalendarAdmin()
  };
  const reservationNoteInput=$('availabilityReservationNote');
  if(reservationNoteInput&&selectedOne){
    reservationNoteInput.oninput=()=>{
      const value=reservationNoteInput.value;
      if(value.trim())cfg.reservationNotes[selectedOne]=value;
      else delete cfg.reservationNotes[selectedOne];
      markAvailabilityDirty()
    }
  }
  $('saveAvailabilityCalendar').onclick=()=>saveAvailabilityCalendar();
  syncAdminVisibilityCollapse()
}

function collectScheduleAdmin(){
  if(!$('scheduleEnabled'))return;
  S.scheduleEnabled=$('scheduleEnabled').checked;
  const mode=document.querySelector('input[name="scheduleMode"]:checked')?.value;
  S.scheduleMode=['start','deadline','custom'].includes(mode)?mode:'start';
  S.scheduleDate=$('scheduleDate').value;
  const dateColorHex=$('scheduleDateColorHex');
  const validDateColor=normalizeHex6(dateColorHex?.value);
  if(validDateColor)S.scheduleDateColor=validDateColor;
  const custom=$('scheduleCustomText');
  if(custom)S.scheduleCustomText=custom.value;
  S.scheduleExtras=Array.from(document.querySelectorAll('[data-schedule-extra]')).map(x=>x.value);

}
function renderScheduleAdmin(){
  if(!$('scheduleFields'))return;
  const mode=['start','deadline','custom'].includes(S.scheduleMode)?S.scheduleMode:'start';
  const extras=ensureScheduleExtras();
  const scheduleDateColor=normalizeHex6(S.scheduleDateColor)||'#6973A3';
  $('scheduleFields').innerHTML=`
    <div class="wide schedule-admin-top">
      <label class="toggle schedule-enabled-toggle"><input id="scheduleEnabled" type="checkbox" ${S.scheduleEnabled!==false?'checked':''}> 작업 일정 안내 표시</label>
    </div>
    <label><span>기준 날짜</span><input id="scheduleDate" type="date" value="${adminEsc(S.scheduleDate||'')}"><small class="field-note">공개 페이지는 한국 시간 기준 밤 10시 전에는 오늘, 이후에는 다음날을 기준으로 합니다. 기준 날짜 이후 예약중·예약·마감·휴무를 제외한 가장 빠른 작업 가능일을 자동 표시합니다. 문의에서 접수된 예약은 문의 관리에서 변경할 수 있습니다.</small></label>
    <div class="wide schedule-date-color-admin">
      <div class="schedule-date-color-controls">
        <label class="schedule-date-color-picker">날짜 강조 색상 <input id="scheduleDateColorPicker" type="color" value="${scheduleDateColor.toLowerCase()}"></label>
        <label class="schedule-date-color-hex">HEX <input id="scheduleDateColorHex" type="text" value="${scheduleDateColor}" maxlength="7" autocomplete="off" spellcheck="false"></label>
        <button id="scheduleDateColorEyedropper" type="button" class="ghost admin-compact" ${'EyeDropper' in window?'':'hidden'}>스포이드</button>
      </div>
      <div class="schedule-date-color-preview">미리보기 · 현재 신청시 <strong id="scheduleDateColorPreview" style="color:${scheduleDateColor}">9월 28일</strong>부터 작업이 진행됩니다!</div>
    </div>
    <fieldset class="wide admin-status-choice schedule-mode-choice">
      <legend>안내 문구 선택</legend>
      <div class="admin-status-pills schedule-mode-pills">
        <label>
          <input type="radio" name="scheduleMode" value="start" ${mode==='start'?'checked':''}>
          <span><strong>작업 시작 안내</strong><small>현재 신청시 {date}부터 작업이 진행됩니다!</small></span>
        </label>
        <label>
          <input type="radio" name="scheduleMode" value="deadline" ${mode==='deadline'?'checked':''}>
          <span><strong>작업 마감 안내</strong><small>현재 신청시 {date}까지 마감됩니다!</small></span>
        </label>
        <label>
          <input type="radio" name="scheduleMode" value="custom" ${mode==='custom'?'checked':''}>
          <span><strong>직접 입력</strong><small>원하는 문구를 직접 작성합니다.</small></span>
        </label>
      </div>
    </fieldset>
    <label id="scheduleCustomField" class="wide" ${mode==='custom'?'':'hidden'}>
      <span>직접 입력 문구</span>
      <input id="scheduleCustomText" value="${adminEsc(S.scheduleCustomText||'')}" placeholder="예: 현재 신청시 {date}까지 주문 가능합니다!">
      <small class="field-note">날짜가 들어갈 위치에 <b>{date}</b>를 입력해주세요.</small>
    </label>
    <div class="wide schedule-extra-admin">
      <div class="schedule-extra-head"><div><strong>추가 안내 문구</strong><p class="muted">선택한 안내 문구 아래에 필요한 내용을 추가할 수 있습니다.</p></div><button id="addScheduleExtra" type="button" class="ghost admin-compact">+ 문구 추가</button></div>
      <div id="scheduleExtraList">${extras.map((text,i)=>`<div class="schedule-extra-row"><input data-schedule-extra="${i}" value="${adminEsc(text)}" placeholder="추가 안내 문구"><button type="button" class="danger admin-compact" data-del-schedule-extra="${i}">삭제</button></div>`).join('')||'<p class="muted schedule-extra-empty">추가 안내 문구가 없습니다.</p>'}</div>
    </div>
  `;

  const scheduleColorPicker=$('scheduleDateColorPicker');
  const scheduleColorHex=$('scheduleDateColorHex');
  const scheduleColorPreview=$('scheduleDateColorPreview');
  const applyScheduleColor=value=>{
    const color=normalizeHex6(value);
    if(!color)return false;
    S.scheduleDateColor=color;
    if(scheduleColorPicker)scheduleColorPicker.value=color.toLowerCase();
    if(scheduleColorHex){scheduleColorHex.value=color;scheduleColorHex.classList.remove('is-invalid')}
    if(scheduleColorPreview)scheduleColorPreview.style.color=color;
    return true
  };
  if(scheduleColorPicker){
    scheduleColorPicker.addEventListener('input',()=>applyScheduleColor(scheduleColorPicker.value));
    scheduleColorPicker.addEventListener('change',()=>applyScheduleColor(scheduleColorPicker.value))
  }
  if(scheduleColorHex){
    scheduleColorHex.addEventListener('input',()=>{
      const color=normalizeHex6(scheduleColorHex.value);
      scheduleColorHex.classList.toggle('is-invalid',!!scheduleColorHex.value&&!color);
      if(color)applyScheduleColor(color)
    })
  }
  const scheduleEyedropper=$('scheduleDateColorEyedropper');
  if(scheduleEyedropper)scheduleEyedropper.onclick=async()=>{
    if(!('EyeDropper' in window))return;
    try{
      const result=await new EyeDropper().open();
      const color=normalizeHex6(result?.sRGBHex);
      if(color)applyScheduleColor(color)
    }catch{}
  };

  document.querySelectorAll('input[name="scheduleMode"]').forEach(r=>r.onchange=()=>{
    const field=$('scheduleCustomField');
    if(field)field.hidden=r.value!=='custom';
  });

  $('addScheduleExtra').onclick=()=>{
    collectScheduleAdmin();
    ensureScheduleExtras().push('');
    renderScheduleAdmin()
  };
  document.querySelectorAll('[data-del-schedule-extra]').forEach(b=>b.onclick=()=>{
    collectScheduleAdmin();
    S.scheduleExtras.splice(Number(b.dataset.delScheduleExtra),1);
    renderScheduleAdmin()
  });
  syncAdminVisibilityCollapse();
}
const ADMIN_COLLAPSE_STORAGE_KEY='artmug-admin-collapsed-blocks-v2';
const ADMIN_COLLAPSE_LEGACY_STORAGE_KEY='artmug-admin-collapsed-blocks-v1';
const ADMIN_DETAILS_STORAGE_KEY='artmug-admin-details-state-v1';

function adminCollapseToken(value){
  return String(value||'').trim().replace(/\s+/g,' ').replace(/[|:]/g,'-')
}
function adminBlockKey(block,index){
  const explicit=String(block.dataset.adminCollapseId||'').trim();
  if(explicit)return 'id:'+explicit;
  const title=adminCollapseToken(block.querySelector('.admin-block-title h3')?.textContent||'section');
  const section=adminCollapseToken(block.closest('[data-section]')?.dataset.section||'page');
  const chip=adminCollapseToken(block.querySelector('.admin-block-title .order-chip')?.textContent||'');
  return section+':'+(chip||'block')+':'+title
}
function readAdminCollapsedBlocks(){
  const out=new Set();
  let hasCurrent=false;
  try{
    const raw=localStorage.getItem(ADMIN_COLLAPSE_STORAGE_KEY);
    hasCurrent=raw!==null;
    const value=JSON.parse(raw||'[]');
    if(Array.isArray(value))value.forEach(x=>out.add(String(x)))
  }catch{}
  if(!hasCurrent){
    try{
      const legacy=JSON.parse(localStorage.getItem(ADMIN_COLLAPSE_LEGACY_STORAGE_KEY)||'[]');
      if(Array.isArray(legacy))legacy.forEach(x=>out.add(String(x)))
    }catch{}
  }
  return out
}
function writeAdminCollapsedBlocks(set){
  try{localStorage.setItem(ADMIN_COLLAPSE_STORAGE_KEY,JSON.stringify([...set]))}catch{}
}
function adminBlockWasSavedCollapsed(saved,block,index,key){
  if(saved.has(key))return true;
  const title=adminCollapseToken(block.querySelector('.admin-block-title h3')?.textContent||'section');
  const section=adminCollapseToken(block.closest('[data-section]')?.dataset.section||'page');
  for(const oldKey of saved){
    const s=String(oldKey||'');
    if(s.startsWith(section+':')&&s.endsWith(':'+title))return true
  }
  return false
}
function updateAdminCollapseButton(block){
  const button=block.querySelector('.admin-collapse-button');
  if(!button)return;
  const visibilityCollapsed=block.classList.contains('is-visibility-collapsed')||block.classList.contains('is-schedule-visibility-collapsed');
  const manualCollapsed=block.classList.contains('is-manual-collapsed');
  const collapsed=visibilityCollapsed||manualCollapsed;
  button.textContent=collapsed?'펼치기':'접기';
  button.setAttribute('aria-expanded',collapsed?'false':'true');
  button.title=collapsed?'세부 설정 펼치기':'세부 설정 접기'
}
function syncAdminManualCollapsers(){
  const saved=readAdminCollapsedBlocks();
  const migrated=new Set([...saved]);
  document.querySelectorAll('.admin-block').forEach((block,index)=>{
    const title=block.querySelector('.admin-block-title');
    if(!title)return;
    if(block.dataset.manualCollapse==='off'){
      block.classList.remove('is-manual-collapsed');
      title.querySelector('.admin-collapse-button')?.remove();
      return
    }
    const key=adminBlockKey(block,index);
    block.dataset.adminCollapseKey=key;
    const shouldCollapse=adminBlockWasSavedCollapsed(saved,block,index,key);
    if(shouldCollapse)migrated.add(key);

    let button=title.querySelector('.admin-collapse-button');
    if(!button){
      button=document.createElement('button');
      button.type='button';
      button.className='ghost admin-collapse-button';
      title.appendChild(button);
      button.addEventListener('click',()=>{
        const autoCollapsed=block.classList.contains('is-visibility-collapsed')||block.classList.contains('is-schedule-visibility-collapsed');
        if(autoCollapsed)return;
        const next=!block.classList.contains('is-manual-collapsed');
        block.classList.toggle('is-manual-collapsed',next);
        const current=readAdminCollapsedBlocks();
        const currentKey=block.dataset.adminCollapseKey||adminBlockKey(block,index);
        if(next)current.add(currentKey);else{
          current.delete(currentKey);
          const blockTitle=adminCollapseToken(block.querySelector('.admin-block-title h3')?.textContent||'section');
          const section=adminCollapseToken(block.closest('[data-section]')?.dataset.section||'page');
          [...current].forEach(savedKey=>{
            const s=String(savedKey||'');
            if(s.startsWith(section+':')&&s.endsWith(':'+blockTitle))current.delete(savedKey)
          })
        }
        writeAdminCollapsedBlocks(current);
        updateAdminCollapseButton(block)
      })
    }
    block.classList.toggle('is-manual-collapsed',shouldCollapse);
    updateAdminCollapseButton(block)
  });
  writeAdminCollapsedBlocks(migrated)
}
function syncPortfolioCategoryCollapse(){
  const button=$('togglePortfolioCats'),body=$('portfolioCatsBody');
  if(!button||!body)return;
  const key='artmug-admin-portfolio-categories-collapsed-v1';
  const apply=collapsed=>{
    body.hidden=collapsed;
    button.textContent=collapsed?'펼치기':'접기';
    button.setAttribute('aria-expanded',collapsed?'false':'true')
  };
  let collapsed=false;
  try{collapsed=localStorage.getItem(key)==='1'}catch{}
  apply(collapsed);
  if(button.dataset.boundPortfolioCats!=='1'){
    button.dataset.boundPortfolioCats='1';
    button.addEventListener('click',()=>{
      const next=!body.hidden;
      apply(next);
      try{localStorage.setItem(key,next?'1':'0')}catch{}
    })
  }
}

function syncAdminVisibilityCollapse(){
  // Restore manual state first. Initial rendering must never erase it.
  syncAdminManualCollapsers();
  const ids=['workStatusEnabled','authorEnabled','eventsEnabled','scheduleEnabled'];
  ids.forEach(id=>{
    const input=$(id);if(!input)return;
    const block=input.closest('.admin-block');if(!block)return;
    const isSchedule=id==='scheduleEnabled';
    const apply=(fromUser=false)=>{
      const collapsed=!input.checked;
      block.classList.toggle('is-visibility-collapsed',collapsed&&!isSchedule);
      block.classList.toggle('is-schedule-visibility-collapsed',collapsed&&isSchedule);

      // Only an explicit user action that turns a disabled section back on opens it.
      // Initial page load/render preserves the user's previously saved manual collapse state.
      if(fromUser&&!collapsed){
        block.classList.remove('is-manual-collapsed');
        const current=readAdminCollapsedBlocks();
        const key=block.dataset.adminCollapseKey||'';
        if(key)current.delete(key);
        writeAdminCollapsedBlocks(current)
      }
      updateAdminCollapseButton(block)
    };
    if(input.dataset.visibilityCollapseBound!=='1'){
      input.dataset.visibilityCollapseBound='1';
      input.addEventListener('change',()=>apply(true))
    }
    apply(false)
  })
}
function readAdminDetailsState(){
  try{
    const value=JSON.parse(localStorage.getItem(ADMIN_DETAILS_STORAGE_KEY)||'{}');
    return value&&typeof value==='object'&&!Array.isArray(value)?value:{}
  }catch{return{}}
}
function writeAdminDetailsState(state){
  try{localStorage.setItem(ADMIN_DETAILS_STORAGE_KEY,JSON.stringify(state||{}))}catch{}
}
function adminDetailsKey(details,index){
  const explicit=String(details.dataset.adminPersistKey||'').trim();
  if(explicit)return explicit;
  const section=adminCollapseToken(details.closest('[data-section]')?.dataset.section||'page');
  const summary=adminCollapseToken(details.querySelector('summary')?.textContent||('details-'+index));
  return section+':details:'+summary
}
function syncAdminDetailsPersistence(root=document){
  const state=readAdminDetailsState();
  root.querySelectorAll('details').forEach((details,index)=>{
    const key=adminDetailsKey(details,index);
    details.dataset.adminPersistKey=key;
    if(Object.prototype.hasOwnProperty.call(state,key))details.open=state[key]===true;
    if(details.dataset.adminPersistBound!=='1'){
      details.dataset.adminPersistBound='1';
      details.addEventListener('toggle',()=>{
        const next=readAdminDetailsState();
        next[details.dataset.adminPersistKey||key]=details.open;
        writeAdminDetailsState(next)
      })
    }
  })
}

function syncProfileTypeAdminUI(){
  const on=S?.profileTypeEnabled!==false,toggle=$('profileTypeEnabled'),details=$('profileTypeAdminDetails');
  if(toggle){
    toggle.checked=on;
    if(toggle.dataset.profileTypeBound!=='1'){
      toggle.dataset.profileTypeBound='1';
      toggle.addEventListener('change',()=>{
        S.profileTypeEnabled=toggle.checked;
        if(details)details.hidden=!toggle.checked;
        updatePortfolioUploadHint();
        renderItems();
        renderQuoteAdmin()
      })
    }
  }
  if(details)details.hidden=!on
}
function syncBannerTypeAdminUI(){
  const on=S?.bannerTypeEnabled!==false,toggle=$('bannerTypeEnabled'),details=$('bannerTypeAdminDetails');
  if(toggle){
    toggle.checked=on;
    if(toggle.dataset.bannerTypeBound!=='1'){
      toggle.dataset.bannerTypeBound='1';
      toggle.addEventListener('change',()=>{
        S.bannerTypeEnabled=toggle.checked;
        if(details)details.hidden=!toggle.checked;
        updatePortfolioUploadHint();
        renderItems();
        renderQuoteAdmin()
      })
    }
  }
  if(details)details.hidden=!on
}


function ensureInquiryV3(target=S){
 if(!target.inquiryV3||typeof target.inquiryV3!=='object'||Array.isArray(target.inquiryV3)){
  target.inquiryV3={version:3,enabled:true,broadcast:{nicknameLabel:'방송 닉네임',nicknamePlaceholder:'방송 닉네임을 입력해주세요',addressLabel:'방송 주소',addressPlaceholder:'https://...'},designTypeLabel:'신청하시는 디자인 종류',designOrder:[],designs:{},common:{extraLabel:'추가 요청사항',extraPlaceholder:'',optionOrder:['sameDay','fast','private']}}
 }
 const v=target.inquiryV3;v.version=3;if(v.enabled==null)v.enabled=true;
 if(!v.broadcast||typeof v.broadcast!=='object')v.broadcast={};
 v.broadcast.nicknameLabel=String(v.broadcast.nicknameLabel||'방송 닉네임');
 v.broadcast.nicknamePlaceholder=String(v.broadcast.nicknamePlaceholder||'');
 v.broadcast.addressLabel=String(v.broadcast.addressLabel||'방송 주소');
 v.broadcast.addressPlaceholder=String(v.broadcast.addressPlaceholder||'https://...');
 if(!v.designs||typeof v.designs!=='object'||Array.isArray(v.designs))v.designs={};
 if(!Array.isArray(v.designOrder))v.designOrder=Object.keys(v.designs);
 Object.keys(v.designs).forEach(id=>{if(!v.designOrder.includes(id))v.designOrder.push(id)});
 if(!v.common||typeof v.common!=='object')v.common={};
 if(!Array.isArray(v.common.optionOrder))v.common.optionOrder=['sameDay','fast','private'];
 return v
}
function inquiryV3ConditionOptions(pathKey,field){
 const design=String(pathKey||'').split('.')[0],current=(field.conditionKey&&field.conditionValue)?field.conditionKey+':'+field.conditionValue:'';
 const options=[['','항상 표시']];
 if(design==='profile')options.push(['profileModes:custom','맞춤제작 선택 시'],['profileModes:change','재주문 선택 시']);
 if(design==='soopBanner')options.push(['bannerKinds:topBanner','상단배너 선택 시'],['bannerKinds:floatingBanner','플로팅배너 선택 시'],['bannerKinds:bottomBanner','하단배너 선택 시'],['bottomTypes:bottom1','하단 1칸 선택 시'],['bottomTypes:bottom3','하단 3칸 선택 시'],['bottomTypes:bottom6','하단 6칸 선택 시']);
 if(design==='fourCut')options.push(['fourCut.type:large','인생네컷 대형 선택 시'],['fourCut.type:small','인생네컷 소형 선택 시']);
 if(design==='signature')options.push(['signature.mode:omakase','오마카세 선택 시'],['signature.mode:direct','직접 입력 선택 시'],['signature.count:one','1개 선택 시'],['signature.count:three','3개 선택 시'],['signature.count:six','6개 선택 시'],['signature.count:custom','갯수 직접입력 선택 시']);
 return options.map(([v,l])=>'<option value="'+adminEsc(v)+'" '+(current===v?'selected':'')+'>'+adminEsc(l)+'</option>').join('')
}
function inquiryV3FieldAdminHtml(field,pathKey,index){
 const optionText=(field.options||[]).map(v=>typeof v==='object'?String(v.value??v.label??''):String(v)).join(', ');
 return '<div class="inquiry-v3-admin-field-row" data-inquiry-v3-field-row="'+adminEsc(pathKey)+':'+index+'">'+
  '<label>항목명<input data-iq3-field-label="'+adminEsc(pathKey)+':'+index+'" value="'+adminEsc(field.label||'')+'"></label>'+
  '<label>입력 방식<select data-iq3-field-type="'+adminEsc(pathKey)+':'+index+'">'+
   [['text','한 줄 텍스트'],['textarea','여러 줄 텍스트'],['radio','단일 선택'],['multi','다중 선택'],['number','숫자 입력']].map(([v,l])=>'<option value="'+v+'" '+(field.type===v?'selected':'')+'>'+l+'</option>').join('')+
  '</select></label>'+
  '<label>플레이스홀더<input data-iq3-field-placeholder="'+adminEsc(pathKey)+':'+index+'" value="'+adminEsc(field.placeholder||'')+'"></label>'+
  '<label>안내 문구<input data-iq3-field-help="'+adminEsc(pathKey)+':'+index+'" value="'+adminEsc(field.help||'')+'" placeholder="입력 항목 아래에 표시"></label>'+
  '<label>표시 조건<select data-iq3-field-condition="'+adminEsc(pathKey)+':'+index+'">'+inquiryV3ConditionOptions(pathKey,field)+'</select></label>'+
  '<label class="wide">선택지 · 쉼표로 구분<input data-iq3-field-options="'+adminEsc(pathKey)+':'+index+'" value="'+adminEsc(optionText)+'" placeholder="단일/다중 선택일 때 사용"></label>'+
  '<div class="inquiry-v3-admin-field-flags">'+
   '<label class="mini-toggle"><input type="checkbox" data-iq3-field-required="'+adminEsc(pathKey)+':'+index+'" '+(field.required?'checked':'')+'> 필수</label>'+
   '<label class="mini-toggle"><input type="checkbox" data-iq3-field-enabled="'+adminEsc(pathKey)+':'+index+'" '+(field.enabled!==false?'checked':'')+'> 공개</label>'+
   '<label class="mini-toggle"><input type="checkbox" data-iq3-field-wide="'+adminEsc(pathKey)+':'+index+'" '+(field.wide?'checked':'')+'> 전체 너비</label>'+
  '</div>'+
  '<div class="inquiry-v3-admin-field-actions">'+
   '<button type="button" class="ghost cat-order-button" data-iq3-field-move="'+adminEsc(pathKey)+':'+index+'" data-dir="-1" '+(index===0?'disabled':'')+'>↑</button>'+
   '<button type="button" class="ghost cat-order-button" data-iq3-field-move="'+adminEsc(pathKey)+':'+index+'" data-dir="1">↓</button>'+
   '<button type="button" class="danger admin-compact" data-iq3-field-delete="'+adminEsc(pathKey)+':'+index+'">삭제</button>'+
  '</div>'+
 '</div>'
}
function inquiryV3FieldArrayByPath(path,target=S){
 const v=ensureInquiryV3(target),parts=String(path||'').split('.'),design=v.designs[parts[0]];if(!design)return null;
 if(parts[1]==='modeFields'){
  if(!design.modeFields||typeof design.modeFields!=='object')design.modeFields={};
  if(!Array.isArray(design.modeFields[parts[2]]))design.modeFields[parts[2]]=[];
  return design.modeFields[parts[2]]
 }
 if(!Array.isArray(design.customFields))design.customFields=[];
 return design.customFields
}
function collectInquiryV3Admin(){
 const v=ensureInquiryV3(),root=$('inquiryV3Admin');if(!root)return;
 const nickLabel=$('iq3NicknameLabel'),nickPlaceholder=$('iq3NicknamePlaceholder'),addressLabel=$('iq3AddressLabel'),addressPlaceholder=$('iq3AddressPlaceholder'),designTypeLabel=$('iq3DesignTypeLabel');
 if(nickLabel)v.broadcast.nicknameLabel=nickLabel.value;
 if(nickPlaceholder)v.broadcast.nicknamePlaceholder=nickPlaceholder.value;
 if(addressLabel)v.broadcast.addressLabel=addressLabel.value;
 if(addressPlaceholder)v.broadcast.addressPlaceholder=addressPlaceholder.value;
 if(designTypeLabel)v.designTypeLabel=designTypeLabel.value;
 const extraLabel=$('iq3ExtraLabel'),extraPlaceholder=$('iq3ExtraPlaceholder');
 if(extraLabel)v.common.extraLabel=extraLabel.value;
 if(extraPlaceholder)v.common.extraPlaceholder=extraPlaceholder.value;
 root.querySelectorAll('[data-iq3-common-option-label]').forEach(input=>{
   const key=input.dataset.iq3CommonOptionLabel,o=ensureQuoteConfig().pricingV2.options?.[key];if(!o)return;
   o.label=input.value.trim()||o.label;
   const enabled=root.querySelector('[data-iq3-common-option-enabled="'+CSS.escape(key)+'"]');
   if(enabled)o.enabledInInquiry=enabled.checked
 });
 v.designOrder.forEach(id=>{
  const d=v.designs[id];if(!d)return;
  const label=root.querySelector('[data-iq3-design-label="'+CSS.escape(id)+'"]');
  const enabled=root.querySelector('[data-iq3-design-enabled="'+CSS.escape(id)+'"]');
  const coming=root.querySelector('[data-iq3-design-coming="'+CSS.escape(id)+'"]');
  if(label)d.label=label.value.trim()||d.label;
  if(enabled)d.enabled=enabled.checked;
  if(coming)d.comingSoon=coming.checked;
  const priceDesign=ensureQuoteConfig().pricingV2.designs?.[id];if(priceDesign)priceDesign.label=d.label
 });
 root.querySelectorAll('[data-iq3-setting]').forEach(input=>{
   const [id,key]=String(input.dataset.iq3Setting||'').split(':'),d=v.designs[id];if(d&&key)d[key]=input.value
 });
 root.querySelectorAll('[data-iq3-array-label]').forEach(input=>{
   const token=String(input.dataset.iq3ArrayLabel||''),parts=token.split(':'),id=parts[0],key=parts[1],index=Number(parts[2]),d=v.designs[id],arr=d?.[key];
   if(Array.isArray(arr)&&arr[index]){
     arr[index].label=input.value.trim()||arr[index].label;
     const enabled=root.querySelector('[data-iq3-array-enabled="'+CSS.escape(token)+'"]');
     if(enabled)arr[index].enabled=enabled.checked;
     const pricing=ensureQuoteConfig().pricingV2,item=arr[index];
     if(id==='soopBanner'&&pricing.designs?.[item.id])pricing.designs[item.id].label=item.label;
     if(id==='fourCut'&&pricing.fourCutTypes?.[item.id])pricing.fourCutTypes[item.id].label=item.label;
     if(id==='signature'&&pricing.signatureTypes?.[item.id])pricing.signatureTypes[item.id].label=item.label
   }
 });
 root.querySelectorAll('[data-iq3-profile-mode-label]').forEach(input=>{
   const key=input.dataset.iq3ProfileModeLabel,mode=ensureQuoteConfig().pricingV2.profileModes?.[key];if(!mode)return;
   mode.label=input.value.trim()||mode.label;
   const enabled=root.querySelector('[data-iq3-profile-mode-enabled="'+CSS.escape(key)+'"]');
   if(enabled)mode.enabledInInquiry=enabled.checked
 });
 root.querySelectorAll('[data-iq3-field-label]').forEach(input=>{
  const token=input.dataset.iq3FieldLabel,cut=token.lastIndexOf(':'),path=token.slice(0,cut),index=Number(token.slice(cut+1)),arr=inquiryV3FieldArrayByPath(path);if(!arr?.[index])return;
  const q=key=>root.querySelector('['+key+'="'+CSS.escape(token)+'"]'),field=arr[index];
  field.label=input.value.trim()||field.label;
  field.type=q('data-iq3-field-type')?.value||field.type;
  field.placeholder=q('data-iq3-field-placeholder')?.value||'';
  field.help=q('data-iq3-field-help')?.value||'';
  const condition=q('data-iq3-field-condition')?.value||'',conditionParts=condition.split(':');
  field.conditionKey=conditionParts.shift()||'';
  field.conditionValue=conditionParts.join(':')||'';
  field.options=(q('data-iq3-field-options')?.value||'').split(',').map(v=>v.trim()).filter(Boolean);
  field.required=q('data-iq3-field-required')?.checked===true;
  field.enabled=q('data-iq3-field-enabled')?.checked!==false;
  field.wide=q('data-iq3-field-wide')?.checked===true
 })
}
function inquiryV3FieldsPanel(title,path,fields,note=''){
 return '<section class="inquiry-v3-admin-fields-panel"><div class="head"><div><h5>'+adminEsc(title)+'</h5>'+(note?'<p class="muted">'+adminEsc(note)+'</p>':'')+'</div><button type="button" class="ghost admin-compact" data-iq3-field-add="'+adminEsc(path)+'">+ 입력 항목 추가</button></div>'+
  '<div class="inquiry-v3-admin-fields-list">'+((fields||[]).length?(fields||[]).map((field,i)=>inquiryV3FieldAdminHtml(normalizeInquiryField(field),path,i)).join(''):'<p class="muted">추가 입력 항목이 없습니다.</p>')+'</div></section>'
}
function renderInquiryV3DesignCard(id,d,index,total){
 const builtIn=['profile','soopBanner','fourCut','cheki','signature'].includes(id);
 let body='';
 if(id==='profile'){
  const mf=d.modeFields||{},modes=ensureQuoteConfig().pricingV2.profileModes||{};
  body+='<section class="inquiry-v3-admin-fields-panel"><div class="head"><div><h5>움짤프사 신청 방식</h5><p class="muted">표시 이름과 공개 여부를 관리합니다.</p></div></div><div class="inquiry-v3-mode-admin-list">'+
   (Array.isArray(d.modeOrder)?d.modeOrder:['custom','change']).filter(key=>key!=='preset'&&key!=='fixed').map((key,j,arr)=>{const m=modes[key]||{label:key};return '<div class="inquiry-v3-mode-admin-row"><label>표시 이름<input data-iq3-profile-mode-label="'+key+'" value="'+adminEsc(m.label||key)+'"></label><label class="mini-toggle"><input type="checkbox" data-iq3-profile-mode-enabled="'+key+'" '+(m.enabledInInquiry!==false?'checked':'')+'> 공개</label><div class="inquiry-v3-nested-actions"><button type="button" class="ghost cat-order-button" data-iq3-profile-mode-move="'+key+'" data-dir="-1" '+(j===0?'disabled':'')+'>↑</button><button type="button" class="ghost cat-order-button" data-iq3-profile-mode-move="'+key+'" data-dir="1" '+(j===arr.length-1?'disabled':'')+'>↓</button></div></div>'}).join('')+
  '</div></section>';
  body+=inquiryV3FieldsPanel('맞춤제작 상세 입력','profile.modeFields.custom',mf.custom||[],'맞춤제작을 선택했을 때만 표시');
  body+=inquiryV3FieldsPanel('(재주문) 이름/움짤만 변경 상세 입력','profile.modeFields.change',mf.change||[],'재주문을 선택했을 때만 표시');

 }else{
  if(id==='soopBanner'){
   body+='<section class="inquiry-v3-admin-fields-panel"><div class="head"><div><h5>SOOP 배너 기본 항목</h5><p class="muted">종류 이름과 공통 입력 항목명을 수정합니다.</p></div><button type="button" class="ghost admin-compact" data-iq3-array-add="soopBanner:bannerKinds">+ 배너 종류 추가</button></div><div class="fields">'+
    (d.bannerKinds||[]).map((x,j)=>'<div class="inquiry-v3-nested-choice-row"><label>배너 종류 '+(j+1)+'<input data-iq3-array-label="soopBanner:bannerKinds:'+j+'" value="'+adminEsc(x.label||'')+'"></label><label class="mini-toggle"><input type="checkbox" data-iq3-array-enabled="soopBanner:bannerKinds:'+j+'" '+(x.enabled!==false?'checked':'')+'> 공개</label><div class="inquiry-v3-nested-actions"><button type="button" class="ghost cat-order-button" data-iq3-array-move="soopBanner:bannerKinds:'+j+'" data-dir="-1" '+(j===0?'disabled':'')+'>↑</button><button type="button" class="ghost cat-order-button" data-iq3-array-move="soopBanner:bannerKinds:'+j+'" data-dir="1" '+(j===(d.bannerKinds||[]).length-1?'disabled':'')+'>↓</button><button type="button" class="danger admin-compact" data-iq3-array-delete="soopBanner:bannerKinds:'+j+'">삭제</button></div></div>').join('')+
    '<label>컨셉 항목명<input data-iq3-setting="soopBanner:conceptLabel" value="'+adminEsc(d.conceptLabel||'')+'"></label>'+
    '<label>내용 항목명<input data-iq3-setting="soopBanner:contentLabel" value="'+adminEsc(d.contentLabel||'')+'"></label>'+
    '<label>변경 옵션명<input data-iq3-setting="soopBanner:textChangeLabel" value="'+adminEsc(d.textChangeLabel||'')+'"></label>'+
   '</div></section>'
  }
  if(id==='fourCut'){
   body+='<section class="inquiry-v3-admin-fields-panel"><div class="head"><div><h5>인생네컷 기본 항목</h5><p class="muted">대형·소형 이름과 공통 항목명을 수정합니다.</p></div><button type="button" class="ghost admin-compact" data-iq3-array-add="fourCut:types">+ 종류 추가</button></div><div class="fields">'+
    (d.types||[]).map((x,j)=>'<div class="inquiry-v3-nested-choice-row"><label>종류 '+(j+1)+'<input data-iq3-array-label="fourCut:types:'+j+'" value="'+adminEsc(x.label||'')+'"></label><label class="mini-toggle"><input type="checkbox" data-iq3-array-enabled="fourCut:types:'+j+'" '+(x.enabled!==false?'checked':'')+'> 공개</label><div class="inquiry-v3-nested-actions"><button type="button" class="ghost cat-order-button" data-iq3-array-move="fourCut:types:'+j+'" data-dir="-1" '+(j===0?'disabled':'')+'>↑</button><button type="button" class="ghost cat-order-button" data-iq3-array-move="fourCut:types:'+j+'" data-dir="1" '+(j===(d.types||[]).length-1?'disabled':'')+'>↓</button><button type="button" class="danger admin-compact" data-iq3-array-delete="fourCut:types:'+j+'">삭제</button></div></div>').join('')+
    '<label>컨셉 항목명<input data-iq3-setting="fourCut:conceptLabel" value="'+adminEsc(d.conceptLabel||'')+'"></label>'+
    '<label>색상 변경 옵션명<input data-iq3-setting="fourCut:colorChangeLabel" value="'+adminEsc(d.colorChangeLabel||'')+'"></label>'+
   '</div></section>'
  }
  if(id==='cheki'){
   body+='<section class="inquiry-v3-admin-fields-panel"><div class="head"><div><h5>체키틀 기본 항목</h5><p class="muted">체키틀 선택 시 표시할 입력 항목명을 수정합니다.</p></div></div><div class="fields">'+
    '<label>컨셉 항목명<input data-iq3-setting="cheki:conceptLabel" value="'+adminEsc(d.conceptLabel||'원하는 디자인 컨셉 및 색상')+'"></label>'+
    '<label>팬캐릭터 그림 추가 옵션명<input data-cheki-fan-character-label readonly value="'+adminEsc(ensureQuoteConfig().pricingV2.options.chekiFanCharacter.label||'팬캐릭터 그림 추가')+'"><small class="muted">항목명 및 가격은 가격 설정에서 수정합니다.</small></label>'+
   '</div></section>'
  }
  if(id==='signature'){
   body+='<section class="inquiry-v3-admin-fields-panel"><div class="head"><div><h5>시그풍 기본 항목</h5><p class="muted">개수 종류와 신청 방식의 표시 이름을 수정합니다.</p></div><div class="inquiry-v3-nested-actions"><button type="button" class="ghost admin-compact" data-iq3-array-add="signature:counts">+ 개수 종류</button><button type="button" class="ghost admin-compact" data-iq3-array-add="signature:modes">+ 신청 방식</button></div></div><div class="fields">'+
    (d.counts||[]).map((x,j)=>'<div class="inquiry-v3-nested-choice-row"><label>개수 항목 '+(j+1)+'<input data-iq3-array-label="signature:counts:'+j+'" value="'+adminEsc(x.label||'')+'"></label><label class="mini-toggle"><input type="checkbox" data-iq3-array-enabled="signature:counts:'+j+'" '+(x.enabled!==false?'checked':'')+'> 공개</label><div class="inquiry-v3-nested-actions"><button type="button" class="ghost cat-order-button" data-iq3-array-move="signature:counts:'+j+'" data-dir="-1" '+(j===0?'disabled':'')+'>↑</button><button type="button" class="ghost cat-order-button" data-iq3-array-move="signature:counts:'+j+'" data-dir="1" '+(j===(d.counts||[]).length-1?'disabled':'')+'>↓</button><button type="button" class="danger admin-compact" data-iq3-array-delete="signature:counts:'+j+'">삭제</button></div></div>').join('')+
    (d.modes||[]).map((x,j)=>'<div class="inquiry-v3-nested-choice-row"><label>신청 방식 '+(j+1)+'<input data-iq3-array-label="signature:modes:'+j+'" value="'+adminEsc(x.label||'')+'"></label><label class="mini-toggle"><input type="checkbox" data-iq3-array-enabled="signature:modes:'+j+'" '+(x.enabled!==false?'checked':'')+'> 공개</label><div class="inquiry-v3-nested-actions"><button type="button" class="ghost cat-order-button" data-iq3-array-move="signature:modes:'+j+'" data-dir="-1" '+(j===0?'disabled':'')+'>↑</button><button type="button" class="ghost cat-order-button" data-iq3-array-move="signature:modes:'+j+'" data-dir="1" '+(j===(d.modes||[]).length-1?'disabled':'')+'>↓</button><button type="button" class="danger admin-compact" data-iq3-array-delete="signature:modes:'+j+'">삭제</button></div></div>').join('')+
   '</div></section>'
  }
  body+=inquiryV3FieldsPanel('추가 상세 입력 항목',id+'.customFields',d.customFields||[],'이 디자인을 선택했을 때 추가로 표시')
 }
 const price=ensureQuoteConfig().pricingV2?.designs?.[id];
 const priceHtml=!builtIn?'<label class="inquiry-v3-custom-design-price">기본 가격<input type="number" min="0" step="100" data-iq3-design-price="'+adminEsc(id)+'" value="'+quotePriceValue(price?.price||0)+'"></label>':'';
 return '<article class="inquiry-v3-admin-design-card" data-iq3-design-card="'+adminEsc(id)+'">'+
  '<div class="inquiry-v3-admin-design-head">'+
   '<div class="inquiry-v3-admin-design-title"><strong>'+adminEsc(d.label||id)+'</strong><small>ID: '+adminEsc(id)+'</small></div>'+
   '<label>표시 이름<input data-iq3-design-label="'+adminEsc(id)+'" value="'+adminEsc(d.label||id)+'"></label>'+
   priceHtml+
   '<label class="mini-toggle"><input type="checkbox" data-iq3-design-enabled="'+adminEsc(id)+'" '+(d.enabled!==false?'checked':'')+'> 공개</label>'+
   '<label class="mini-toggle"><input type="checkbox" data-iq3-design-coming="'+adminEsc(id)+'" '+(d.comingSoon?'checked':'')+'> 추가예정</label>'+
   '<div class="inquiry-v3-admin-design-actions"><button type="button" class="ghost cat-order-button" data-iq3-design-move="'+adminEsc(id)+'" data-dir="-1" '+(index===0?'disabled':'')+'>↑</button><button type="button" class="ghost cat-order-button" data-iq3-design-move="'+adminEsc(id)+'" data-dir="1" '+(index===total-1?'disabled':'')+'>↓</button>'+(builtIn?'':'<button type="button" class="danger admin-compact" data-iq3-design-delete="'+adminEsc(id)+'">삭제</button>')+'</div>'+
  '</div>'+
  '<div class="inquiry-v3-admin-design-body">'+body+'</div>'+
 '</article>'
}
function renderInquiryV3Admin(){
 const root=$('inquiryV3Admin');if(!root)return;
 const v=ensureInquiryV3(),order=v.designOrder.filter(id=>v.designs[id]);
 root.innerHTML='<div class="inquiry-v3-admin-broadcast">'+
   '<div class="head"><div><h5>방송 정보</h5><p class="muted">공개 문의 양식 맨 위에 표시되는 필수 입력 항목입니다.</p></div></div>'+
   '<div class="fields">'+
    '<label>닉네임 항목<input id="iq3NicknameLabel" value="'+adminEsc(v.broadcast.nicknameLabel)+'"></label>'+
    '<label>닉네임 placeholder<input id="iq3NicknamePlaceholder" value="'+adminEsc(v.broadcast.nicknamePlaceholder)+'"></label>'+
    '<label>방송 주소 항목<input id="iq3AddressLabel" value="'+adminEsc(v.broadcast.addressLabel)+'"></label>'+
    '<label>방송 주소 placeholder<input id="iq3AddressPlaceholder" value="'+adminEsc(v.broadcast.addressPlaceholder)+'"></label>'+
    '<label class="wide">디자인 종류 제목<input id="iq3DesignTypeLabel" value="'+adminEsc(v.designTypeLabel||'신청하시는 디자인 종류')+'"></label>'+
   '</div></div>'+
   '<div class="inquiry-v3-admin-broadcast inquiry-v3-admin-common"><div class="head"><div><h5>추가 요청사항 및 공통 옵션</h5><p class="muted">공통 입력 문구와 추가 옵션 표시 순서를 관리합니다.</p></div></div>'+
    '<div class="fields"><label>추가 요청 항목명<input id="iq3ExtraLabel" value="'+adminEsc(v.common.extraLabel||'추가 요청사항')+'"></label><label class="wide">추가 요청 placeholder<input id="iq3ExtraPlaceholder" value="'+adminEsc(v.common.extraPlaceholder||'')+'"></label></div>'+
    '<div class="inquiry-v3-common-option-admin-list">'+(v.common.optionOrder||[]).map((key,j,arr)=>{const o=ensureQuoteConfig().pricingV2.options?.[key];if(!o)return'';return '<div class="inquiry-v3-mode-admin-row"><label>옵션명<input data-iq3-common-option-label="'+key+'" value="'+adminEsc(o.label||key)+'"></label><label class="mini-toggle"><input type="checkbox" data-iq3-common-option-enabled="'+key+'" '+(o.enabledInInquiry!==false?'checked':'')+'> 공개</label><div class="inquiry-v3-nested-actions"><button type="button" class="ghost cat-order-button" data-iq3-common-option-move="'+key+'" data-dir="-1" '+(j===0?'disabled':'')+'>↑</button><button type="button" class="ghost cat-order-button" data-iq3-common-option-move="'+key+'" data-dir="1" '+(j===arr.length-1?'disabled':'')+'>↓</button></div></div>'}).join('')+'</div></div>'+
   '<div class="inquiry-v3-admin-design-list">'+order.map((id,i)=>renderInquiryV3DesignCard(id,v.designs[id],i,order.length)).join('')+'</div>';
 root.querySelectorAll('[data-iq3-profile-mode-move]').forEach(b=>b.onclick=()=>{collectInquiryV3Admin();const d=v.designs.profile;if(!d)return;const arr=Array.isArray(d.modeOrder)?d.modeOrder:(d.modeOrder=['custom','fixed','preset','change']),i=arr.indexOf(b.dataset.iq3ProfileModeMove),j=i+Number(b.dataset.dir);if(i<0||j<0||j>=arr.length)return;[arr[i],arr[j]]=[arr[j],arr[i]];renderInquiryV3Admin()});
 root.querySelectorAll('[data-iq3-array-move]').forEach(b=>b.onclick=()=>{collectInquiryV3Admin();const token=b.dataset.iq3ArrayMove,parts=token.split(':'),id=parts[0],key=parts[1],i=Number(parts[2]),arr=v.designs?.[id]?.[key],j=i+Number(b.dataset.dir);if(!Array.isArray(arr)||j<0||j>=arr.length)return;[arr[i],arr[j]]=[arr[j],arr[i]];renderInquiryV3Admin()});
 root.querySelectorAll('[data-iq3-array-add]').forEach(b=>b.onclick=()=>{
  collectInquiryV3Admin();
  const [id,key]=String(b.dataset.iq3ArrayAdd||'').split(':'),d=v.designs?.[id],arr=d?.[key];if(!Array.isArray(arr))return;
  const uid='custom-'+Date.now();
  let item={id:uid,label:'새 항목',enabled:true};
  if(id==='soopBanner'&&key==='bannerKinds'){item.label='새 배너 종류';ensureQuoteConfig().pricingV2.designs[uid]={id:uid,label:item.label,price:0}}
  else if(id==='fourCut'&&key==='types'){item.label='새 인생네컷 종류';ensureQuoteConfig().pricingV2.fourCutTypes[uid]={id:uid,label:item.label,price:0}}
  else if(id==='signature'&&key==='counts'){item.label='새 시그풍 종류';item.count=null;ensureQuoteConfig().pricingV2.signatureTypes[uid]={id:uid,label:item.label,price:0}}
  else if(id==='signature'&&key==='modes'){item.label='새 신청 방식'}
  arr.push(item);renderInquiryV3Admin();renderQuoteAdmin();renderQuoteBuilder()
 });
 root.querySelectorAll('[data-iq3-array-delete]').forEach(b=>b.onclick=()=>{
  collectInquiryV3Admin();
  const token=String(b.dataset.iq3ArrayDelete||''),parts=token.split(':'),id=parts[0],key=parts[1],i=Number(parts[2]),arr=v.designs?.[id]?.[key];if(!Array.isArray(arr)||!arr[i])return;
  if(!confirm('이 선택 항목을 문의 양식에서 삭제할까요? 기존 가격 데이터는 안전을 위해 유지됩니다.'))return;
  arr.splice(i,1);renderInquiryV3Admin();renderQuoteAdmin();renderQuoteBuilder()
 });
 root.querySelectorAll('[data-iq3-common-option-move]').forEach(b=>b.onclick=()=>{collectInquiryV3Admin();const arr=v.common.optionOrder||[],i=arr.indexOf(b.dataset.iq3CommonOptionMove),j=i+Number(b.dataset.dir);if(i<0||j<0||j>=arr.length)return;[arr[i],arr[j]]=[arr[j],arr[i]];renderInquiryV3Admin()});
 root.querySelectorAll('[data-iq3-design-move]').forEach(b=>b.onclick=()=>{collectInquiryV3Admin();const id=b.dataset.iq3DesignMove,i=v.designOrder.indexOf(id),j=i+Number(b.dataset.dir);if(i<0||j<0||j>=v.designOrder.length)return;[v.designOrder[i],v.designOrder[j]]=[v.designOrder[j],v.designOrder[i]];renderInquiryV3Admin()});
 root.querySelectorAll('[data-iq3-design-delete]').forEach(b=>b.onclick=()=>{collectInquiryV3Admin();const id=b.dataset.iq3DesignDelete;if(!confirm('이 디자인 종류와 연결된 상세 입력 항목을 삭제할까요?'))return;delete v.designs[id];v.designOrder=v.designOrder.filter(x=>x!==id);delete ensureQuoteConfig().pricingV2.designs[id];renderInquiryV3Admin();renderQuoteAdmin()});
 root.querySelectorAll('[data-iq3-field-add]').forEach(b=>b.onclick=()=>{collectInquiryV3Admin();const arr=inquiryV3FieldArrayByPath(b.dataset.iq3FieldAdd);if(!arr)return;arr.push(normalizeInquiryField({label:'새 입력 항목',type:'text',enabled:true}));renderInquiryV3Admin()});
 root.querySelectorAll('[data-iq3-field-delete]').forEach(b=>b.onclick=()=>{collectInquiryV3Admin();const token=b.dataset.iq3FieldDelete,cut=token.lastIndexOf(':'),path=token.slice(0,cut),index=Number(token.slice(cut+1)),arr=inquiryV3FieldArrayByPath(path);if(!arr)return;arr.splice(index,1);renderInquiryV3Admin()});
 root.querySelectorAll('[data-iq3-field-move]').forEach(b=>b.onclick=()=>{collectInquiryV3Admin();const token=b.dataset.iq3FieldMove,cut=token.lastIndexOf(':'),path=token.slice(0,cut),index=Number(token.slice(cut+1)),arr=inquiryV3FieldArrayByPath(path),j=index+Number(b.dataset.dir);if(!arr||j<0||j>=arr.length)return;[arr[index],arr[j]]=[arr[j],arr[index]];renderInquiryV3Admin()});
 root.querySelectorAll('[data-iq3-design-price]').forEach(input=>input.oninput=()=>{const id=input.dataset.iq3DesignPrice,p=ensureQuoteConfig().pricingV2;if(!p.designs[id])p.designs[id]={id,label:v.designs[id]?.label||id,price:0};p.designs[id].price=quotePriceValue(input.value);renderQuoteBuilder()});
}
function addInquiryV3Design(){
 collectInquiryV3Admin();
 const v=ensureInquiryV3(),id='custom-'+Date.now();
 v.designs[id]={id,label:'새 디자인',enabled:true,comingSoon:false,customFields:[]};
 v.designOrder.push(id);
 const p=ensureQuoteConfig().pricingV2;p.designs[id]={id,label:'새 디자인',price:0};
 renderInquiryV3Admin();renderQuoteAdmin()
}

function render(){
 renderScheduleAdmin();
 renderAvailabilityCalendarAdmin();
 $('noticeFields').innerHTML=input('공지 제목','noticeTitle',S.noticeTitle)+area('공지 안내 문구','noticeText',S.noticeText,true);
 $('formFields').innerHTML=input('문의양식 제목','formTitle',S.formTitle)+area('문의양식 설명','formDescription',S.formDescription,true)+input('복사 버튼','copyButton',S.copyButton)+input('복사 완료 문구','copySuccess',S.copySuccess);
 $('portfolioTextFields').innerHTML=input('포트폴리오 제목','portfolioTitle',S.portfolioTitle,true);
 $('footerFields').innerHTML=input('하단 문구','footerText',S.footerText,true);
 renderNotices();renderTypes();renderInquiryV3Admin();renderCats();renderBackgroundGuideAdmin();renderProfileTypeGuideAdmin();renderBannerTypeGuideAdmin();renderQuoteAdmin();renderEventItems();
 $('authorEnabled').checked=!!S.authorEnabled;
 if($('authorName'))$('authorName').value=S.authorName||'CHILGONG DESIGN';
 $('authorText').value=S.authorText||'';
 $('authorFontSize').value=S.authorFontSize||15;
 $('eventsEnabled').checked=!!S.eventsEnabled;
 $('eventsKicker').value=S.eventsKicker||'REVIEW EVENT';
 $('eventsTitle').value=S.eventsTitle||'이벤트 안내';
 $('eventsText').value=S.eventsText||'';
 $('eventsNote').value=S.eventsNote||'※ 움짤프사 + 상단배너 둘 다 주문해도 중복 할인은 적용되지 않습니다.';
 $('eventsTitleFontSize').value=S.eventsTitleFontSize||22;
 $('eventsFontSize').value=S.eventsFontSize||15;
 $('api').textContent=API;
 syncProfileTypeAdminUI();syncBannerTypeAdminUI();syncAdminVisibilityCollapse();syncPortfolioCategoryCollapse();loadItems()
}
const noticeSelectionRanges=new Map();
const noticeColorTargets=new Map();
function normalizeHex6(value){
  const v=String(value||'').trim();
  return /^#[0-9a-f]{6}$/i.test(v)?v.toUpperCase():''
}
function adminNoticeTextHtml(value){
  return adminEsc(value).replace(/\r?\n/g,'<br>')
}
function adminNoticeSafeColor(value){
  const v=String(value||'').trim();
  if(/^#[0-9a-f]{3,8}$/i.test(v))return v;
  if(/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(v))return v;
  return ''
}
function normalizeNoticeRichHtml(html){
  const template=document.createElement('template');
  template.innerHTML=String(html||'');
  const serialize=node=>{
    if(node.nodeType===Node.TEXT_NODE)return adminEsc(node.nodeValue);
    if(node.nodeType!==Node.ELEMENT_NODE)return '';
    const tag=node.tagName.toUpperCase();
    const inner=Array.from(node.childNodes).map(serialize).join('');
    if(tag==='BR')return '<br>';
    if(tag==='B'||tag==='STRONG')return '<strong>'+inner+'</strong>';
    if(tag==='FONT'||tag==='SPAN'){
      const color=adminNoticeSafeColor(tag==='FONT'?node.getAttribute('color'):node.style.color);
      return color?'<span style="color:'+color+'">'+inner+'</span>':inner
    }
    if(tag==='DIV'||tag==='P')return inner+'<br>';
    return inner
  };
  return Array.from(template.content.childNodes).map(serialize).join('').replace(/(?:<br>)+$/,'')
}
function noticeEditorHtml(item,richKey,plainKey){
  const rich=String(item?.[richKey]||'').trim();
  return rich?normalizeNoticeRichHtml(rich):adminNoticeTextHtml(item?.[plainKey]||'')
}
function noticeSelectionKey(editor){
  return String(editor?.dataset?.noticeI??'')
}
function rememberNoticeSelection(editor){
  const sel=window.getSelection();
  if(!editor||!sel||!sel.rangeCount)return;
  const range=sel.getRangeAt(0);
  if(editor.contains(range.commonAncestorContainer)&&!range.collapsed){
    const key=noticeSelectionKey(editor);
    noticeSelectionRanges.set(key,range.cloneRange());
    noticeColorTargets.delete(key)
  }
}
function noticeRangeFor(i){
  const editor=document.querySelector(`[data-notice-rich="description"][data-notice-i="${i}"]`);
  const range=noticeSelectionRanges.get(String(i));
  if(!editor||!range||range.collapsed)return null;
  try{
    if(!editor.contains(range.commonAncestorContainer))return null
  }catch{return null}
  return {editor,range:range.cloneRange()}
}
function selectNoticeRange(i,range){
  if(!range)return;
  const sel=window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  noticeSelectionRanges.set(String(i),range.cloneRange())
}
function wrapNoticeSelection(i,tagName,setup){
  const state=noticeRangeFor(i);
  if(!state)return null;
  const {editor,range}=state;
  editor.focus({preventScroll:true});
  selectNoticeRange(i,range);
  const wrapper=document.createElement(tagName);
  if(typeof setup==='function')setup(wrapper);
  try{
    wrapper.appendChild(range.extractContents());
    range.insertNode(wrapper);
  }catch{
    return null
  }
  const next=document.createRange();
  next.selectNodeContents(wrapper);
  selectNoticeRange(i,next);
  noticeSelectionRanges.set(String(i),next.cloneRange());
  updateNoticePreview(i);
  return wrapper
}
function clearNoticeSelectionFormat(i){
  const state=noticeRangeFor(i);
  if(!state)return;
  const {editor,range}=state;
  editor.focus({preventScroll:true});
  const holder=document.createElement('span');
  let fragment;
  try{fragment=range.extractContents()}catch{return}
  holder.appendChild(fragment);
  holder.querySelectorAll('strong,b,font,span').forEach(el=>el.replaceWith(...Array.from(el.childNodes)));
  range.insertNode(holder);
  const next=document.createRange();
  next.selectNodeContents(holder);
  selectNoticeRange(i,next);
  noticeColorTargets.delete(String(i));
  updateNoticePreview(i)
}
function noticeDefaultColor(){
  return '#475569'
}
function updateNoticePreview(i){
  const desc=document.querySelector(`[data-notice-rich="description"][data-notice-i="${i}"]`);
  const descOut=document.querySelector(`[data-notice-preview-desc="${i}"]`);
  if(descOut)descOut.innerHTML=normalizeNoticeRichHtml(desc?.innerHTML||'')
}
function applyNoticeColor(i,value){
  const color=normalizeHex6(value);
  if(!color)return false;
  const key=String(i);
  let target=noticeColorTargets.get(key);
  const editor=document.querySelector(`[data-notice-rich="description"][data-notice-i="${i}"]`);
  if(!target||!target.isConnected||!editor?.contains(target)){
    target=wrapNoticeSelection(i,'span',el=>{el.style.color=color});
    if(!target)return false;
    noticeColorTargets.set(key,target)
  }else{
    target.style.color=color;
    const next=document.createRange();
    next.selectNodeContents(target);
    selectNoticeRange(i,next);
    updateNoticePreview(i)
  }
  if(S.noticeItems?.[i])S.noticeItems[i].editorColor=color;
  return true
}
function applyNoticeFormat(i,command){
  noticeColorTargets.delete(String(i));
  if(command==='bold'){
    wrapNoticeSelection(i,'strong');
    return
  }
  if(command==='defaultColor'){
    applyNoticeColor(i,noticeDefaultColor());
    return
  }
  if(command==='clear'){
    clearNoticeSelectionFormat(i)
  }
}
async function pickNoticeEyedropper(i){
  if(!('EyeDropper' in window))return;
  try{
    const result=await new EyeDropper().open();
    const color=normalizeHex6(result?.sRGBHex);
    if(!color)return;
    const picker=document.querySelector(`[data-notice-color="${i}"]`);
    const hex=document.querySelector(`[data-notice-hex="${i}"]`);
    if(picker)picker.value=color.toLowerCase();
    if(hex)hex.value=color;
    applyNoticeColor(i,color)
  }catch{}
}

function collectNotices(){
  (S.noticeItems||[]).forEach((x,i)=>{
    const enabled=document.querySelector(`[data-notice-enabled="${i}"]`);
    const desc=document.querySelector(`[data-notice-rich="description"][data-notice-i="${i}"]`);
    if(enabled)x.enabled=enabled.checked;
    if(desc){
      x.descriptionRich=normalizeNoticeRichHtml(desc.innerHTML);
      x.description=String(desc.innerText||'').replace(/\u00a0/g,' ').trim()
    }
  })
}
function renderNotices(){
  const items=Array.isArray(S.noticeItems)?S.noticeItems:[];
  $('notices').innerHTML=items.map((x,i)=>`
    <div class="editable notice-admin-card">
      <div class="notice-admin-head">
        <span class="notice-admin-number">${i+1}</span>
        <label class="mini-toggle"><input type="checkbox" data-notice-enabled="${i}" ${x.enabled!==false?'checked':''}> 공개</label>
        <div class="notice-admin-order">
          <button type="button" class="ghost cat-order-button" data-move-notice="${i}" data-dir="-1" ${i===0?'disabled':''} aria-label="위로 이동">↑</button>
          <button type="button" class="ghost cat-order-button" data-move-notice="${i}" data-dir="1" ${i===items.length-1?'disabled':''} aria-label="아래로 이동">↓</button>
        </div>
        <button class="danger" data-del-notice="${i}">삭제</button>
      </div>
      <label class="notice-rich-label"><span>공지 내용</span><div class="notice-rich-editor notice-rich-description" contenteditable="true" spellcheck="true" data-notice-rich="description" data-notice-i="${i}">${noticeEditorHtml(x,'descriptionRich','description')}</div></label>
      <div class="notice-rich-toolbar">
        <span class="muted">선택 문구 서식</span>
        <button type="button" class="ghost admin-compact" data-notice-format="bold" data-notice-i="${i}">굵게</button>
        <label class="notice-color-tool">글자색 <input type="color" data-notice-color="${i}" value="${(normalizeHex6(x.editorColor)||'#505B87').toLowerCase()}"></label>
        <label class="notice-hex-tool">HEX <input type="text" data-notice-hex="${i}" value="${normalizeHex6(x.editorColor)||'#505B87'}" inputmode="text" autocomplete="off" spellcheck="false" maxlength="7"></label>
        <button type="button" class="ghost admin-compact notice-eyedropper" data-notice-eyedropper="${i}" ${'EyeDropper' in window?'':'hidden'}>스포이드</button>
        <button type="button" class="ghost admin-compact" data-notice-format="defaultColor" data-notice-i="${i}">기본색</button>
        <button type="button" class="ghost admin-compact" data-notice-format="clear" data-notice-i="${i}">강조 해제</button>
      </div>
      <div class="notice-admin-preview" aria-label="공개 미리보기">
        <span class="notice-admin-preview-index">${i+1}</span>
        <div class="notice-admin-preview-copy"><span data-notice-preview-desc="${i}">${noticeEditorHtml(x,'descriptionRich','description')}</span></div>
      </div>
    </div>
  `).join('');

  document.querySelectorAll('.notice-rich-editor').forEach(editor=>{
    const capture=()=>rememberNoticeSelection(editor);
    editor.addEventListener('pointerup',capture);
    editor.addEventListener('keyup',capture);
    editor.addEventListener('focus',capture);
    editor.addEventListener('input',()=>{
      noticeColorTargets.delete(noticeSelectionKey(editor));
      updateNoticePreview(Number(editor.dataset.noticeI))
    })
  });
  if(!window.__noticeSelectionTrackerBound){
    window.__noticeSelectionTrackerBound=true;
    document.addEventListener('selectionchange',()=>{
      const sel=window.getSelection();
      if(!sel||!sel.rangeCount)return;
      let node=sel.anchorNode;
      if(node?.nodeType===Node.TEXT_NODE)node=node.parentElement;
      const editor=node?.closest?.('.notice-rich-editor');
      if(editor)rememberNoticeSelection(editor)
    })
  }
  document.querySelectorAll('[data-notice-format]').forEach(b=>{
    b.addEventListener('mousedown',e=>e.preventDefault());
    b.onclick=()=>applyNoticeFormat(+b.dataset.noticeI,b.dataset.noticeFormat)
  });
  document.querySelectorAll('[data-notice-color]').forEach(input=>{
    const i=+input.dataset.noticeColor;
    const capture=()=>{
      const editor=document.querySelector(`[data-notice-rich="description"][data-notice-i="${i}"]`);
      if(editor)rememberNoticeSelection(editor);
      noticeColorTargets.delete(String(i))
    };
    input.addEventListener('pointerdown',capture);
    const apply=()=>{
      const color=normalizeHex6(input.value);
      if(!color)return;
      const hex=document.querySelector(`[data-notice-hex="${i}"]`);
      if(hex)hex.value=color;
      applyNoticeColor(i,color)
    };
    input.addEventListener('input',apply);
    input.addEventListener('change',apply)
  });
  document.querySelectorAll('[data-notice-hex]').forEach(input=>{
    const i=+input.dataset.noticeHex;
    input.addEventListener('pointerdown',()=>{
      const editor=document.querySelector(`[data-notice-rich="description"][data-notice-i="${i}"]`);
      if(editor)rememberNoticeSelection(editor);
      noticeColorTargets.delete(String(i))
    });
    input.addEventListener('input',()=>{
      const color=normalizeHex6(input.value);
      input.classList.toggle('is-invalid',!!input.value&&!color);
      if(!color)return;
      input.value=color;
      const picker=document.querySelector(`[data-notice-color="${i}"]`);
      if(picker)picker.value=color.toLowerCase();
      applyNoticeColor(i,color)
    })
  });
  document.querySelectorAll('[data-notice-eyedropper]').forEach(b=>{
    b.addEventListener('mousedown',e=>e.preventDefault());
    b.onclick=()=>pickNoticeEyedropper(+b.dataset.noticeEyedropper)
  });
  document.querySelectorAll('[data-move-notice]').forEach(b=>b.onclick=()=>{
    collectNotices();
    const i=+b.dataset.moveNotice,j=i+Number(b.dataset.dir);
    if(j<0||j>=S.noticeItems.length)return;
    [S.noticeItems[i],S.noticeItems[j]]=[S.noticeItems[j],S.noticeItems[i]];
    renderNotices()
  });
  document.querySelectorAll('[data-del-notice]').forEach(b=>b.onclick=()=>{
    collectNotices();
    S.noticeItems.splice(+b.dataset.delNotice,1);
    renderNotices()
  })
}

function renderTypes(){
  $('types').innerHTML=(S.designTypes||[]).map((x,i)=>`<div class="editable type-edit">
    <label class="type-name">디자인 이름<input data-type-label="${i}" value="${adminEsc(x.label||'')}"></label>
    <div class="type-options">
      <label><input type="checkbox" data-type-enabled="${i}" ${x.enabled!==false?'checked':''}> 공개</label>
      <label><input type="checkbox" data-type-frame="${i}" ${x.showFrameRetention?'checked':''}> 틀 보관</label>
      <label><input type="checkbox" data-type-sign="${i}" ${x.showSignatureFields?'checked':''}> 시그풍</label>
      <label><input type="checkbox" data-type-banner="${i}" ${x.showBannerFields?'checked':''}> 하단 배너 종류</label>
      <label><input type="checkbox" data-type-banner-text="${i}" ${x.showBannerTextField?'checked':''}> 내용 입력</label>
    </div>
    <div class="type-order-controls">
      <button type="button" class="ghost cat-order-button" data-move-type="${i}" data-dir="-1" aria-label="위로 이동" title="위로 이동">↑</button>
      <button type="button" class="ghost cat-order-button" data-move-type="${i}" data-dir="1" aria-label="아래로 이동" title="아래로 이동">↓</button>
    </div>
    <button class="danger" data-del-type="${i}">삭제</button>
  </div>`).join('');

  document.querySelectorAll('[data-move-type]').forEach(b=>b.onclick=()=>{
    collect();
    const i=Number(b.dataset.moveType),next=i+Number(b.dataset.dir);
    if(next<0||next>=S.designTypes.length)return;
    [S.designTypes[i],S.designTypes[next]]=[S.designTypes[next],S.designTypes[i]];
    renderTypes()
  });

  document.querySelectorAll('[data-del-type]').forEach(b=>b.onclick=()=>{
    collect();
    S.designTypes.splice(+b.dataset.delType,1);
    renderTypes()
  })
}
function catRow(c,i,prefix='cat'){
  if(prefix==='cat'){
    return `<div class="cat-row cat-row-portfolio">
      <div class="cat-row-main">
        <label class="cat-name-field">이름<input data-${prefix}-label="${i}" value="${adminEsc(c.label||'')}"></label>
        <label class="cat-id-field">ID<input data-${prefix}-id="${i}" value="${adminEsc(c.id||'')}"></label>
        <label class="cat-number-field">표시 가로<input type="number" data-${prefix}-w="${i}" value="${c.displayWidth||200}"></label>
        <label class="cat-number-field">표시 세로<input type="number" data-${prefix}-h="${i}" value="${c.displayHeight||200}"></label>
        <label class="cat-number-field">PC 한 줄<input type="number" min="1" max="12" data-${prefix}-pc-cols="${i}" value="${Number(c.pcColumns||4)}"></label>
        <label class="cat-number-field">PC 페이지<input type="number" min="1" data-${prefix}-pc-page="${i}" value="${Number(c.pcPerPage||16)}"></label>
        <label class="cat-number-field">모바일 한 줄<input type="number" min="1" max="8" data-${prefix}-mo-cols="${i}" value="${Number(c.mobileColumns||2)}"></label>
        <label class="cat-number-field">모바일 페이지<input type="number" min="1" data-${prefix}-mo-page="${i}" value="${Number(c.mobilePerPage||10)}"></label>
      </div>
      <div class="cat-row-actions">
        <label class="mini-toggle"><input type="checkbox" data-${prefix}-enabled="${i}" ${c.enabled!==false?'checked':''}> 공개</label>
        <div class="cat-order-controls"><button type="button" class="ghost cat-order-button" data-move-${prefix}="${i}" data-dir="-1" aria-label="위로 이동">↑</button><button type="button" class="ghost cat-order-button" data-move-${prefix}="${i}" data-dir="1" aria-label="아래로 이동">↓</button></div>
        <button class="danger admin-compact" data-del-${prefix}="${i}">삭제</button>
      </div>
    </div>`
  }
  return `<div class="cat-row"><label>이름<input data-${prefix}-label="${i}" value="${adminEsc(c.label||'')}"></label><label>ID<input data-${prefix}-id="${i}" value="${adminEsc(c.id||'')}"></label><label>표시 가로<input type="number" data-${prefix}-w="${i}" value="${c.displayWidth||200}"></label><label>표시 세로<input type="number" data-${prefix}-h="${i}" value="${c.displayHeight||200}"></label><label class="mini-toggle"><input type="checkbox" data-${prefix}-enabled="${i}" ${c.enabled!==false?'checked':''}> 공개</label><div class="cat-order-controls"><button type="button" class="ghost cat-order-button" data-move-${prefix}="${i}" data-dir="-1" aria-label="위로 이동">↑</button><button type="button" class="ghost cat-order-button" data-move-${prefix}="${i}" data-dir="1" aria-label="아래로 이동">↓</button></div><button class="danger" data-del-${prefix}="${i}">삭제</button></div>`
}
function moveCategory(arr,prefix,index,dir){
  collectCats(arr,prefix);
  let next=index+dir;
  if(prefix==='cat'||prefix==='preset'){
    const visible=arr.map((c,i)=>({c,i})).filter(x=>!x.c.hiddenLegacy).map(x=>x.i),pos=visible.indexOf(index);
    if(pos<0||pos+dir<0||pos+dir>=visible.length)return;
    next=visible[pos+dir]
  }
  if(next<0||next>=arr.length)return;
  [arr[index],arr[next]]=[arr[next],arr[index]];
  if(prefix==='cat')renderCats();else renderPresetCats()
}
function bindCategoryOrder(arr,prefix){
  document.querySelectorAll(`[data-move-${prefix}]`).forEach(b=>b.onclick=()=>moveCategory(arr,prefix,Number(b.getAttribute(`data-move-${prefix}`)),Number(b.dataset.dir)))
}
function updatePortfolioUploadHint(){
  const c=(S?.portfolioCategories||[]).find(x=>x.id===$('uploadCat').value),input=$('files'),hint=$('portfolioUploadHint'),classification=$('portfolioUploadBannerType');
  if(!c){input.removeAttribute('accept');if(hint)hint.textContent='';if(classification)classification.hidden=true;return}
  const formats=(c.formats||[]).map(x=>String(x).toLowerCase());
  input.accept=formats.flatMap(x=>x==='jpeg'||x==='jpg'?['.jpg','.jpeg']:['.'+x]).join(',');
  const logical=logicalPortfolioCategory(c.id),isProfile=logical==='profile',isBanner=['top-banner','floating-banner','bottom-banner','bottom-split','bottom-three'].includes(c.id);
  const profileOn=S?.profileTypeEnabled!==false,bannerOn=S?.bannerTypeEnabled!==false;
  if(classification){
    const guide=isProfile?ensureProfileTypeGuide():ensureBannerTypeGuide(),enabled=(isProfile&&profileOn)||(isBanner&&bannerOn);
    classification.hidden=!enabled;
    classification.dataset.classificationKind=isProfile?'profile':isBanner?'banner':'';
    if(enabled){
      const defaultType=isProfile?'A':'B';
      classification.innerHTML=['A','B'].map(t=>'<option value="'+t+'">'+(isProfile?'움짤프사 ':'TYPE ')+t+' · '+adminEsc(guide[t]?.title||(isProfile?(t==='A'?'기본':'심플'):t))+(t===defaultType?' (기본)':'')+'</option>').join('');
      classification.value=defaultType
    }
  }
  if(hint)hint.textContent='업로드 조건: '+formats.join(', ').toUpperCase()+' · '+(['bottom-three','bottom-split'].includes(c.id)?c.uploadWidth+' × '+c.uploadHeight+'px':'이미지 픽셀 크기 제한 없음')+' · 파일 용량 제한 없음'
}
function renderCats(){
  const cats=(S.portfolioCategories||[]).map((c,i)=>({c,i})).filter(x=>!x.c.hiddenLegacy);
  $('cats').innerHTML=cats.map(({c,i})=>catRow(c,i,'cat')).join('');
  $('uploadCat').innerHTML=cats.map(({c})=>`<option value="${adminEsc(c.id)}">${adminEsc(c.label)}</option>`).join('');
  $('uploadCat').onchange=updatePortfolioUploadHint;
  updatePortfolioUploadHint();
  document.querySelectorAll('[data-del-cat]').forEach(b=>b.onclick=()=>{collectCats(S.portfolioCategories||[],'cat');S.portfolioCategories.splice(+b.dataset.delCat,1);renderCats()});
  bindCategoryOrder(S.portfolioCategories||[],'cat')
}
function renderPresetCats(){
  const cats=(S.presetCategories||[]).map((c,i)=>({c,i})).filter(x=>!x.c.hiddenLegacy);
  $('presetCats').innerHTML=cats.map(({c,i})=>catRow(c,i,'preset')).join('');
  $('presetUploadCat').innerHTML=cats.map(({c})=>`<option value="${adminEsc(c.id)}">${adminEsc(c.label)}</option>`).join('');
  document.querySelectorAll('[data-del-preset]').forEach(b=>b.onclick=()=>{collectCats(S.presetCategories||[],'preset');S.presetCategories.splice(+b.dataset.delPreset,1);renderPresetCats()});
  bindCategoryOrder(S.presetCategories||[],'preset');
  $('presetUploadCat').onchange=updatePresetUploadSelectors;
  updatePresetUploadSelectors()
}
function renderPresetGroups(){}
function collectPresetGroups(){}
function updatePresetUploadSelectors(){
  const file=$('presetFiles'),hint=$('presetFilesHint');
  if(file)file.multiple=false;
  if(hint)hint.textContent='프리셋은 이미지 1장을 선택해 주세요.';
  updatePresetUploadAutoName()
}

function quoteLegacyFindPrice(arr,id,labelPart){
 const x=(Array.isArray(arr)?arr:[]).find(v=>String(v?.id||'')===String(id)||String(v?.name||'').includes(labelPart||''));
 return Math.max(0,Number(x?.price||0))
}
function quoteLegacyCustom(q,labelPart){
 return (Array.isArray(q.customItems)?q.customItems:[]).find(v=>String(v?.name||'').replace(/\s/g,'').includes(String(labelPart||'').replace(/\s/g,'')))||null
}
function quoteDesignTypeByLabel(part){
 return (S?.designTypes||[]).find(x=>String(x?.label||'').replace(/\s/g,'').includes(String(part||'').replace(/\s/g,'')))||null
}
function ensureQuoteConfig(){
  if(!S.quoteConfig||typeof S.quoteConfig!=='object')S.quoteConfig={};
  const q=S.quoteConfig;
  if(!q.designPrices||typeof q.designPrices!=='object')q.designPrices={};
  if(!q.bannerPrices||typeof q.bannerPrices!=='object')q.bannerPrices={};
  if(!q.optionPrices||typeof q.optionPrices!=='object')q.optionPrices={};
  if(!Array.isArray(q.customItems))q.customItems=[];
  if(q.copyIntroText==null)q.copyIntroText='안녕하세요 문의주셔서 감사드립니당!';
  if(q.copyTotalPrefix==null)q.copyTotalPrefix='총 금액';
  if(q.copyTotalSuffix==null)q.copyTotalSuffix='원입니다!';
  if(q.copyClosingText==null)q.copyClosingText='작업 일정 확인 후 괜찮으시다면 위 내용대로 주문 넣어주시면 됩니당!';
  if(!Array.isArray(q.builderOrder))q.builderOrder=[];

  if(!q.priceItems||typeof q.priceItems!=='object'||Array.isArray(q.priceItems))q.priceItems={};
  if(!Array.isArray(q.priceItems.design))q.priceItems.design=[];
  if(!Array.isArray(q.priceItems.banner))q.priceItems.banner=[];
  if(!Array.isArray(q.priceItems.option))q.priceItems.option=[];

  if(!q.pricingV2||typeof q.pricingV2!=='object'||Array.isArray(q.pricingV2)){
    const profile=quoteDesignTypeByLabel('움짤프사')||{id:'profile-a',label:'움짤프사'};
    const top=quoteDesignTypeByLabel('상단배너')||{id:'banner',label:'상단배너'};
    const floating=quoteDesignTypeByLabel('플로팅배너')||{id:'',label:'플로팅배너'};
    const bottom=quoteDesignTypeByLabel('하단배너')||{id:'',label:'하단배너'};
    const four=quoteDesignTypeByLabel('인생네컷')||{id:'',label:'인생네컷'};
    const nameLegacy=quoteLegacyCustom(q,'이름 변경'),gifLegacy=quoteLegacyCustom(q,'움짤 변경'),textLegacy=quoteLegacyCustom(q,'텍스트/이미지 변경');
    const mapped=new Set([nameLegacy?.id,gifLegacy?.id,textLegacy?.id].filter(Boolean));
    q.pricingV2={
      version:2,
      designs:{
        profile:{id:'profile',label:profile.label||'움짤프사',typeId:profile.id||'profile-a',pricing:'profileMode'},
        topBanner:{id:'topBanner',label:top.label||'상단배너',typeId:top.id||'banner',price:quoteLegacyFindPrice(q.priceItems.banner,'top','상단배너')},
        floatingBanner:{id:'floatingBanner',label:floating.label||'플로팅배너',typeId:floating.id||'',price:quoteLegacyFindPrice(q.priceItems.banner,'floating','플로팅배너')},
        bottomBanner:{id:'bottomBanner',label:bottom.label||'하단배너',typeId:bottom.id||'',pricing:'bottomType'},
        fourCut:{id:'fourCut',label:four.label||'인생네컷',typeId:four.id||'',price:quoteLegacyFindPrice(q.priceItems.banner,'fourCut','인생네컷')}
      },
      profileModes:{
        custom:{id:'custom',label:'맞춤제작',price:quoteLegacyFindPrice(q.priceItems.design,'profile-a','움짤프사')||20000},
        fixed:{id:'fixed',label:'고정틀 구매',price:quoteLegacyFindPrice(q.priceItems.design,'__fixed__','고정틀')||15000},
        preset:{id:'preset',label:'프리셋 구매',price:20000},
        change:{id:'change',label:'(재주문) 이름/움짤만 변경',price:null,calculatedByOptions:true}
      },
      bottomTypes:{
        bottom1:{id:'bottom1',label:'하단 1칸',price:quoteLegacyFindPrice(q.priceItems.banner,'bottom1','1칸')},
        bottom3:{id:'bottom3',label:'하단 3칸',price:quoteLegacyFindPrice(q.priceItems.banner,'bottom3','3칸')},
        bottom6:{id:'bottom6',label:'하단 6칸',price:quoteLegacyFindPrice(q.priceItems.banner,'bottom6','6칸')}
      },
      options:{
        nameOnlyChange:{id:'nameOnlyChange',label:'움짤프사 · 이름 변경',price:3000,quantityField:'nameOnlyChangeQty'},
        profileChange:{id:'profileChange',label:'움짤프사 · 이름/움짤 변경',price:3000,quantityField:'profileChangeQty'},
        textImageChange:{id:'textImageChange',label:'배너 · 텍스트/이미지 변경',price:Number(textLegacy?.price||0),quantityField:'textChangeQty'},
        sameDesignColorChange:{id:'sameDesignColorChange',label:'동일 디자인 · 색상 변경',price:0,quantityField:'sameDesignColorChangeQty'},
    chekiFanCharacter:{id:'chekiFanCharacter',label:'팬캐릭터 그림 추가',price:2000,quantityField:'chekiFanCharacterQty'},
        sameDay:{id:'sameDay',label:'당일마감',price:quoteLegacyFindPrice(q.priceItems.option,'sameDay','당일'),checkboxValue:'당일마감',applyMode:'order'},
        fast:{id:'fast',label:'빠른 마감',price:quoteLegacyFindPrice(q.priceItems.option,'fast','빠른'),checkboxValue:'빠른 마감',applyMode:'order'},
        private:{id:'private',label:'포트폴리오 비공개',price:quoteLegacyFindPrice(q.priceItems.option,'private','비공개'),checkboxValue:'포트폴리오 비공개',applyMode:'order'}
      },
      customOptions:q.customItems.filter(x=>!mapped.has(x.id)).map(x=>({id:String(x.id||('qopt-'+Date.now())),label:String(x.name||''),price:Number(x.price||0),enabledInInquiry:true})),
      standaloneItems:(q.priceItems.design||[]).filter(x=>x.id!=='profile-a'&&!/고정틀/.test(String(x.name||''))).map(x=>({id:String(x.id),label:String(x.name||''),price:Number(x.price||0)}))
    }
  }
  const p=q.pricingV2;
  p.version=2;
  if(!p.designs||typeof p.designs!=='object')p.designs={};
  if(!p.profileModes||typeof p.profileModes!=='object')p.profileModes={};
  if(!p.profileTypes||typeof p.profileTypes!=='object')p.profileTypes={};
  if(!p.bannerTypes||typeof p.bannerTypes!=='object')p.bannerTypes={};
  if(!p.bottomTypes||typeof p.bottomTypes!=='object')p.bottomTypes={};
  if(!p.fourCutTypes||typeof p.fourCutTypes!=='object')p.fourCutTypes={};
  if(!p.signatureTypes||typeof p.signatureTypes!=='object')p.signatureTypes={};
  if(!p.options||typeof p.options!=='object')p.options={};
  if(!Array.isArray(p.customOptions))p.customOptions=[];
  if(!Array.isArray(p.standaloneItems))p.standaloneItems=[];

  const designDefaults={
    profile:{id:'profile',label:'움짤프사',typeId:'profile-a',pricing:'profileMode'},
    topBanner:{id:'topBanner',label:'상단배너',typeId:'banner',price:0},
    floatingBanner:{id:'floatingBanner',label:'플로팅배너',typeId:'',price:0},
    bottomBanner:{id:'bottomBanner',label:'하단배너',typeId:'',pricing:'bottomType'},
    fourCut:{id:'fourCut',label:'인생네컷',typeId:'',pricing:'fourCutType',price:0},
    cheki:{id:'cheki',label:'체키틀',typeId:'',price:15000},
    signature:{id:'signature',label:'시그풍',typeId:'signature-style',pricing:'signatureType'}
  };
  Object.entries(designDefaults).forEach(([k,d])=>{p.designs[k]={...d,...(p.designs[k]||{})}});
  const iq3=S.inquiryV3?.designs||{},bannerKinds=iq3.soopBanner?.bannerKinds||[];
  Object.entries(p.designs).forEach(([key,d])=>{
    let label='';
    if(key==='profile')label=iq3.profile?.label||'';
    else if(['topBanner','floatingBanner','bottomBanner'].includes(key))label=bannerKinds.find(x=>String(x.id)===key)?.label||'';
    else if(key==='fourCut')label=iq3.fourCut?.label||'';
    else if(key==='cheki')label=iq3.cheki?.label||'체키틀';
    else if(key==='signature')label=iq3.signature?.label||'';
    else label=iq3[key]?.label||'';
    const t=(S.designTypes||[]).find(x=>String(x.id)===String(d.typeId||''));
    if(label)d.label=String(label);else if(t?.label)d.label=String(t.label)
  });
  const modeDefaults={
    custom:{id:'custom',label:'맞춤제작',price:20000},
    fixed:{id:'fixed',label:'고정틀 구매',price:15000},
    preset:{id:'preset',label:'프리셋 구매',price:20000},
    change:{id:'change',label:'(재주문) 이름/움짤만 변경',price:null,calculatedByOptions:true}
  };
  Object.entries(modeDefaults).forEach(([k,d])=>{p.profileModes[k]={...d,...(p.profileModes[k]||{})}});
  const profileGuide=ensureProfileTypeGuide(),bannerGuide=ensureBannerTypeGuide();
  const legacyProfileB=quotePriceValue(q.designPrices?.['profile-b']||0);
  const profileTypeDefaults={
    A:{id:'A',label:'움짤프사 A · '+String(profileGuide.A?.title||'기본'),price:quotePriceValue(p.profileModes.custom?.price||20000)},
    B:{id:'B',label:'움짤프사 B · '+String(profileGuide.B?.title||'심플'),price:legacyProfileB}
  };
  Object.entries(profileTypeDefaults).forEach(([k,d])=>{p.profileTypes[k]={...d,...(p.profileTypes[k]||{}),label:d.label}});
  const bannerTypeDefaults={
    A:{id:'A',label:'TYPE A · '+String(bannerGuide.A?.title||'심플형'),price:quotePriceValue(bannerGuide.A?.price||0)},
    B:{id:'B',label:'TYPE B · '+String(bannerGuide.B?.title||'기존 디자인형'),price:quotePriceValue(bannerGuide.B?.price||0)}
  };
  Object.entries(bannerTypeDefaults).forEach(([k,d])=>{p.bannerTypes[k]={...d,...(p.bannerTypes[k]||{}),label:d.label}});
  ['A','B'].forEach(t=>{bannerGuide[t].price=quotePriceValue(p.bannerTypes[t]?.price||0)});
  const bottomDefaults={
    bottom1:{id:'bottom1',label:'하단 1칸',price:0},
    bottom3:{id:'bottom3',label:'하단 3칸',price:0},
    bottom6:{id:'bottom6',label:'하단 6칸',price:0}
  };
  Object.entries(bottomDefaults).forEach(([k,d])=>{p.bottomTypes[k]={...d,...(p.bottomTypes[k]||{})}});
  const fourBase=quotePriceValue(p.designs.fourCut?.price||0);
  const fourCutDefaults={
    large:{id:'large',label:'인생네컷 대형 (2×2)',price:fourBase},
    small:{id:'small',label:'인생네컷 소형 (1×4)',price:fourBase}
  };
  Object.entries(fourCutDefaults).forEach(([k,d])=>{p.fourCutTypes[k]={...d,...(p.fourCutTypes[k]||{})}});
  const standaloneByLabel=(part,fallback)=>{
    const x=(p.standaloneItems||[]).find(v=>String(v.label||'').includes(part));
    return x?quotePriceValue(x.price):fallback
  };
  const signatureDefaults={
    one:{id:'one',label:'시그풍 1개',price:standaloneByLabel('1개',11000)},
    three:{id:'three',label:'시그풍 3개 세트',price:standaloneByLabel('3개',30000)},
    six:{id:'six',label:'시그풍 6개 세트',price:standaloneByLabel('6개',55000)},
    direct:{id:'direct',label:'시그풍 직접 수량 · 개당',price:standaloneByLabel('1개',11000)}
  };
  Object.entries(signatureDefaults).forEach(([k,d])=>{p.signatureTypes[k]={...d,...(p.signatureTypes[k]||{})}});
  p.standaloneItems=(p.standaloneItems||[]).filter(x=>!/시그풍\s*(?:1개|3개|6개)/.test(String(x.label||'')));
  const optionDefaults={
    nameOnlyChange:{id:'nameOnlyChange',label:'움짤프사 · 이름 변경',price:3000,quantityField:'nameOnlyChangeQty'},
    profileChange:{id:'profileChange',label:'움짤프사 · 이름/움짤 변경',price:3000,quantityField:'profileChangeQty'},
    textImageChange:{id:'textImageChange',label:'배너 · 텍스트/이미지 변경',price:0,quantityField:'textChangeQty'},
    sameDesignColorChange:{id:'sameDesignColorChange',label:'동일 디자인 · 색상 변경',price:0,quantityField:'sameDesignColorChangeQty'},
    chekiFanCharacter:{id:'chekiFanCharacter',label:'팬캐릭터 그림 추가',price:2000,quantityField:'chekiFanCharacterQty'},
    sameDay:{id:'sameDay',label:'당일마감',price:0,checkboxValue:'당일마감',applyMode:'order'},
    fast:{id:'fast',label:'빠른 마감',price:0,checkboxValue:'빠른 마감',applyMode:'order'},
    private:{id:'private',label:'포트폴리오 비공개',price:0,checkboxValue:'포트폴리오 비공개',applyMode:'order'}
  };
  Object.entries(optionDefaults).forEach(([k,d])=>{p.options[k]={...d,...(p.options[k]||{})}});
  return q
}
function quotePriceValue(v){return Math.max(0,Number(v||0))}
function quoteUpsertLegacy(arr,id,name,price){
 let x=(arr||[]).find(v=>String(v.id)===String(id));
 if(!x&&name)x=(arr||[]).find(v=>String(v.name||'').includes(name));
 if(x){x.price=quotePriceValue(price);return x}
 const n={id,name,price:quotePriceValue(price)};(arr||[]).push(n);return n
}
function syncQuoteInquiryOptionLabels(target=S){
 const q=target?.quoteConfig?.pricingV2||ensureQuoteConfig().pricingV2;
 const v=ensureInquiryV3(target);
 const banner=q?.options?.textImageChange?.label;
 const four=q?.options?.sameDesignColorChange?.label;
 const cheki=q?.options?.chekiFanCharacter?.label;
 if(v.designs?.soopBanner&&banner)v.designs.soopBanner.textChangeLabel=String(banner);
 if(v.designs?.fourCut&&four)v.designs.fourCut.colorChangeLabel=String(four);
 if(v.designs?.cheki&&cheki){v.designs.cheki.fanCharacterLabel=String(cheki);delete v.designs.cheki.colorChangeLabel;}
 const chekiLabel=document.querySelector('[data-cheki-fan-character-label]');if(chekiLabel&&cheki)chekiLabel.value=String(cheki);
 return target
}
function syncQuoteLegacyMirrors(q=ensureQuoteConfig()){
 const p=q.pricingV2;
 quoteUpsertLegacy(q.priceItems.design,'profile-a','움짤프사',S?.profileTypeEnabled!==false?p.profileTypes.A.price:p.profileModes.custom.price);
 quoteUpsertLegacy(q.priceItems.design,'profile-b','움짤프사 B',p.profileTypes.B.price);
 let fixed=(q.priceItems.design||[]).find(x=>/고정틀/.test(String(x.name||'')));
 if(fixed)fixed.price=quotePriceValue(p.profileModes.fixed.price);
 quoteUpsertLegacy(q.priceItems.banner,'top','상단배너',p.designs.topBanner.price);
 quoteUpsertLegacy(q.priceItems.banner,'floating','플로팅배너',p.designs.floatingBanner.price);
 quoteUpsertLegacy(q.priceItems.banner,'bottom1','1칸',p.bottomTypes.bottom1.price);
 quoteUpsertLegacy(q.priceItems.banner,'bottom3','3칸',p.bottomTypes.bottom3.price);
 quoteUpsertLegacy(q.priceItems.banner,'bottom6','6칸',p.bottomTypes.bottom6.price);
 let four=(q.priceItems.banner||[]).find(x=>/인생네컷/.test(String(x.name||'')));if(four)four.price=quotePriceValue(p.fourCutTypes?.large?.price||p.designs.fourCut.price);
 quoteUpsertLegacy(q.priceItems.option,'sameDay','당일마감',p.options.sameDay.price);
 quoteUpsertLegacy(q.priceItems.option,'fast','빠른',p.options.fast.price);
 quoteUpsertLegacy(q.priceItems.option,'private','비공개',p.options.private.price);
 const syncCustom=(part,item)=>{
  const x=(q.customItems||[]).find(v=>String(v.name||'').replace(/\s/g,'').includes(part.replace(/\s/g,'')));
  if(x)x.price=quotePriceValue(item.price)
 };
 syncCustom('텍스트/이미지 변경',p.options.textImageChange);
 return q
}

function quoteGroupTitle(group){
  return {design:'신청 디자인 종류',banner:'배너 종류',option:'추가 옵션'}[group]||group
}
function quotePriceGroupRow(group,x,i){
  return '<div class="quote-price-edit-row">'+
    '<input class="quote-price-name" data-q-group-name="'+group+'" data-q-group-index="'+i+'" value="'+adminEsc(x.name||'')+'" placeholder="항목명">'+
    '<div class="quote-price-input"><input type="number" step="100" data-q-group-price="'+group+'" data-q-group-index="'+i+'" value="'+Number(x.price||0)+'"><em>원</em></div>'+
    '<button type="button" class="danger admin-compact quote-price-delete" data-del-q-group="'+group+'" data-q-group-index="'+i+'">삭제</button>'+
  '</div>'
}
function quotePriceGroup(group,items){
  return '<div class="quote-price-group">'+
    '<div class="quote-price-group-head"><h4>'+quoteGroupTitle(group)+'</h4><button type="button" class="ghost admin-compact" data-add-q-group="'+group+'">+ 항목 추가</button></div>'+
    '<div class="quote-price-group-list">'+
      (items.length?items.map((x,i)=>quotePriceGroupRow(group,x,i)).join(''):'<p class="muted quote-empty">등록된 항목이 없습니다.</p>')+
    '</div>'+
  '</div>'
}
function quoteAdminPriceInput(group,key,item){
 const price=quotePriceValue(item?.price);
 return '<div class="quote-structure-price"><input type="number" min="0" step="100" data-qv2-price="'+group+':'+key+'" value="'+price+'" aria-label="'+adminEsc(item?.label||key)+' 가격"><em>원</em></div>'
}
function quoteAdminLabelControl(group,key,item,editable=true){
 if(!editable)return '<span class="quote-admin-choice-pill">'+adminEsc(item?.label||key)+'</span>';
 return '<input class="quote-admin-choice-pill quote-admin-pill-input" data-qv2-label="'+group+':'+key+'" value="'+adminEsc(item?.label||key)+'" aria-label="항목명">'
}
function quoteAdminRow(group,key,item,opt={}){
 const locked=opt.locked===true;
 return '<div class="quote-structure-row '+(locked?'is-derived ':'')+(opt.applyMode?'has-apply-mode':'')+'">'+
  '<div class="quote-structure-item">'+quoteAdminLabelControl(group,key,item,opt.editable!==false)+(opt.tag?'<small>'+adminEsc(opt.tag)+'</small>':'')+(opt.visibility?'<label class="mini-toggle quote-option-visibility"><input type="checkbox" data-qv2-enabled="'+group+':'+key+'" '+(item.enabledInInquiry!==false?'checked':'')+'> 공개</label>':'')+'</div>'+
  (locked?'<span class="quote-derived-note">'+adminEsc(opt.note||'하위 항목에서 계산')+'</span>':quoteAdminPriceInput(group,key,item))+
  (opt.applyMode?'<label class="quote-apply-mode"><span>적용 기준</span><select data-qv2-apply="'+group+':'+key+'"><option value="order" '+(item.applyMode!=='perItem'?'selected':'')+'>주문 전체 1회</option><option value="perItem" '+(item.applyMode==='perItem'?'selected':'')+'>작업물마다</option></select></label>':'')+
  (opt.deleteIndex!=null?'<button type="button" class="danger admin-compact quote-structure-delete" data-del-qv2-custom="'+opt.deleteIndex+'">삭제</button>':'')+
 '</div>'
}
function quoteStructureSection(title,body,note=''){
 const key='quote:'+adminCollapseToken(title);
 return '<details class="quote-structure-section" data-admin-persist-key="'+adminEsc(key)+'" open><summary><strong>'+adminEsc(title)+'</strong>'+(note?'<span>'+adminEsc(note)+'</span>':'')+'</summary><div class="quote-structure-body">'+body+'</div></details>'
}
function renderQuoteAdmin(){
  if(!$('quotePricing'))return;
  const q=ensureQuoteConfig(),p=q.pricingV2;
  const designRows=
    quoteAdminRow('designs','profile',p.designs.profile,{locked:true,note:'움짤프사 신청 방식에서 계산',editable:false})+
    quoteAdminRow('designs','topBanner',p.designs.topBanner,{editable:false})+
    quoteAdminRow('designs','floatingBanner',p.designs.floatingBanner,{editable:false})+
    quoteAdminRow('designs','bottomBanner',p.designs.bottomBanner,{locked:true,note:'하단배너 종류에서 계산',editable:false})+
    quoteAdminRow('designs','fourCut',p.designs.fourCut,{locked:true,note:'인생네컷 종류에서 계산',editable:false})+
    quoteAdminRow('designs','cheki',p.designs.cheki,{editable:false})+
    quoteAdminRow('designs','signature',p.designs.signature,{locked:true,note:'시그풍 종류/수량에서 계산',editable:false});
  const profileTypeOn=S?.profileTypeEnabled!==false,bannerTypeOn=S?.bannerTypeEnabled!==false;
  const profileRows=
    (profileTypeOn?quoteAdminRow('profileModes','custom',p.profileModes.custom,{locked:true,note:'A/B 단가에서 계산',editable:false}):quoteAdminRow('profileModes','custom',p.profileModes.custom))+
    quoteAdminRow('profileModes','change',p.profileModes.change,{locked:true,note:'추가 옵션에서 계산'});
  const profileTypeRows=profileTypeOn?
    quoteAdminRow('profileTypes','A',p.profileTypes.A,{editable:false})+
    quoteAdminRow('profileTypes','B',p.profileTypes.B,{editable:false}):'';
  const bannerTypeRows=bannerTypeOn?
    quoteAdminRow('bannerTypes','A',p.bannerTypes.A,{editable:false})+
    quoteAdminRow('bannerTypes','B',p.bannerTypes.B,{editable:false}):'';
  const bottomRows=
    quoteAdminRow('bottomTypes','bottom1',p.bottomTypes.bottom1,{visibility:true})+
    quoteAdminRow('bottomTypes','bottom3',p.bottomTypes.bottom3,{visibility:true})+
    quoteAdminRow('bottomTypes','bottom6',p.bottomTypes.bottom6,{visibility:true});
  const fourCutOrder=(ensureInquiryV3().designs?.fourCut?.types||[]).map(x=>String(x.id||'')).filter(Boolean);
  const fourCutKeys=[...new Set([...fourCutOrder,...Object.keys(p.fourCutTypes||{})])];
  const fourCutRows=fourCutKeys.map(k=>quoteAdminRow('fourCutTypes',k,p.fourCutTypes[k]||{id:k,label:k,price:0})).join('');
  const signatureOrder=(ensureInquiryV3().designs?.signature?.counts||[]).map(x=>String(x.id||'')).filter(Boolean).filter(k=>k!=='custom');
  const signatureKeys=[...new Set([...signatureOrder,'direct',...Object.keys(p.signatureTypes||{})])];
  const signatureRows=signatureKeys.map(k=>quoteAdminRow('signatureTypes',k,p.signatureTypes[k]||{id:k,label:k,price:0},{note:k==='direct'?'갯수 직접입력 시 개당 가격':''})).join('');
  let optionRows=['nameOnlyChange','profileChange','textImageChange','sameDesignColorChange','chekiFanCharacter','sameDay','fast','private']
    .map(k=>quoteAdminRow('options',k,p.options[k],{applyMode:['sameDay','fast','private'].includes(k),tag:k==='chekiFanCharacter'?'체키틀 전용':''})).join('');
  optionRows+=(p.customOptions||[]).map((x,i)=>quoteAdminRow('customOptions',String(i),x,{deleteIndex:i,tag:'사용자 추가',applyMode:true,visibility:true})).join('');
  optionRows+='<button type="button" class="ghost admin-compact quote-add-inline" data-add-qv2-custom>+ 추가 옵션 등록</button>';
  $('quotePricing').innerHTML=
    quoteStructureSection('신청하시는 디자인 종류',designRows,'상위 종류와 하위 가격이 중복되지 않도록 계산')+
    (profileTypeOn?quoteStructureSection('움짤프사 A / B',profileTypeRows,'맞춤제작 선택 시 A/B 중 선택한 단가 적용'):'')+
    quoteStructureSection('움짤프사 신청 방식',profileRows,profileTypeOn?'맞춤제작은 A/B 단가에서 계산':'움짤프사는 이 단가만 적용')+
    (bannerTypeOn?quoteStructureSection('배너 TYPE A / B 추가금',bannerTypeRows,'각 배너 기본 가격에 선택한 TYPE 추가금 적용'):'')+
    quoteStructureSection('하단배너 종류',bottomRows,'선택한 칸 종류의 단가만 적용')+
    quoteStructureSection('인생네컷 종류',fourCutRows,'대형·소형 중 실제 선택한 종류만 적용')+
    quoteStructureSection('시그풍',signatureRows,'세트 가격과 직접 수량 개당 가격을 구분')+
    quoteStructureSection('추가 옵션',optionRows,'수량형 옵션은 개당 가격 × 선택 수량');

  const stand=p.standaloneItems||[];
  $('quoteCustomItems').innerHTML=stand.length?stand.map((x,i)=>
    '<div class="quote-custom-row quote-standalone-row"><input data-qv2-standalone-label="'+i+'" value="'+adminEsc(x.label||'')+'" placeholder="항목명"><div class="quote-price-input"><input type="number" min="0" step="100" data-qv2-standalone-price="'+i+'" value="'+quotePriceValue(x.price)+'"><em>원</em></div><button class="danger admin-compact" data-del-q-standalone="'+i+'">삭제</button></div>'
  ).join(''):'<p class="muted quote-empty">문의 양식과 직접 연결되지 않는 독립 가격 항목이 없습니다.</p>';

  if($('quoteCopyIntro'))$('quoteCopyIntro').value=String(q.copyIntroText||'');
  if($('quoteCopyTotalPrefix'))$('quoteCopyTotalPrefix').value=String(q.copyTotalPrefix||'');
  if($('quoteCopyTotalSuffix'))$('quoteCopyTotalSuffix').value=String(q.copyTotalSuffix||'');
  if($('quoteCopyClosing'))$('quoteCopyClosing').value=String(q.copyClosingText||'');
  bindQuoteConfigInputs();
  syncAdminDetailsPersistence($('quotePricing'));
  renderQuoteBuilder()
}
function quoteObjectFor(group,key){
 const p=ensureQuoteConfig().pricingV2;
 if(group==='customOptions')return p.customOptions?.[Number(key)]||null;
 return p[group]?.[key]||null
}
function bindQuoteConfigInputs(){
  document.querySelectorAll('[data-qv2-price]').forEach(e=>e.oninput=()=>{
    const [group,key]=e.dataset.qv2Price.split(':'),x=quoteObjectFor(group,key);
    if(x){x.price=quotePriceValue(e.value);syncQuoteLegacyMirrors();renderQuoteBuilder()}
  });
  document.querySelectorAll('[data-qv2-enabled]').forEach(e=>e.onchange=()=>{
    const [group,key]=e.dataset.qv2Enabled.split(':'),x=quoteObjectFor(group,key);
    if(x)x.enabledInInquiry=e.checked
  });
  document.querySelectorAll('[data-qv2-apply]').forEach(e=>e.onchange=()=>{
    const [group,key]=e.dataset.qv2Apply.split(':'),x=quoteObjectFor(group,key);
    if(x)x.applyMode=e.value==='perItem'?'perItem':'order'
  });
  document.querySelectorAll('[data-qv2-label]').forEach(e=>e.oninput=()=>{
    const [group,key]=e.dataset.qv2Label.split(':'),x=quoteObjectFor(group,key);
    if(x){
      x.label=e.value;
      if(group==='options'&&['textImageChange','sameDesignColorChange','chekiFanCharacter'].includes(key))syncQuoteInquiryOptionLabels();
      renderQuoteBuilder()
    }
  });
  document.querySelectorAll('[data-add-qv2-custom]').forEach(b=>b.onclick=()=>{
    const p=ensureQuoteConfig().pricingV2;
    p.customOptions.push({id:'qopt-'+Date.now(),label:'새 추가 옵션',price:0,enabledInInquiry:true,applyMode:'order'});
    renderQuoteAdmin()
  });
  document.querySelectorAll('[data-del-qv2-custom]').forEach(b=>b.onclick=()=>{
    const p=ensureQuoteConfig().pricingV2,i=Number(b.dataset.delQv2Custom);
    const x=p.customOptions?.[i];if(!x)return;
    if(!confirm('이 추가 옵션을 삭제할까요? 공개 문의 양식에서도 함께 사라집니다.'))return;
    delete quoteState['customOption:'+x.id];p.customOptions.splice(i,1);renderQuoteAdmin()
  });
  document.querySelectorAll('[data-qv2-standalone-label]').forEach(e=>e.oninput=()=>{
    const x=ensureQuoteConfig().pricingV2.standaloneItems[Number(e.dataset.qv2StandaloneLabel)];if(x){x.label=e.value;renderQuoteBuilder()}
  });
  document.querySelectorAll('[data-qv2-standalone-price]').forEach(e=>e.oninput=()=>{
    const x=ensureQuoteConfig().pricingV2.standaloneItems[Number(e.dataset.qv2StandalonePrice)];if(x){x.price=quotePriceValue(e.value);renderQuoteBuilder()}
  });
  document.querySelectorAll('[data-del-q-standalone]').forEach(b=>b.onclick=()=>{
    const p=ensureQuoteConfig().pricingV2,i=Number(b.dataset.delQStandalone),x=p.standaloneItems?.[i];if(!x)return;
    if(!confirm('이 독립 가격 항목을 삭제할까요?'))return;
    delete quoteState['standalone:'+x.id];p.standaloneItems.splice(i,1);renderQuoteAdmin()
  });
  const copyFields=[
    ['quoteCopyIntro','copyIntroText'],
    ['quoteCopyTotalPrefix','copyTotalPrefix'],
    ['quoteCopyTotalSuffix','copyTotalSuffix'],
    ['quoteCopyClosing','copyClosingText']
  ];
  copyFields.forEach(([id,key])=>{
    const el=$(id);if(!el)return;
    el.oninput=()=>{ensureQuoteConfig()[key]=el.value;renderQuotePreview()}
  })
}

function quoteItemsUnordered(){
  const p=ensureQuoteConfig().pricingV2,out=[];
  ['topBanner','floatingBanner'].forEach(k=>{const x=p.designs[k];out.push({key:'design:'+k,label:x.label,price:quotePriceValue(x.price)})});
  if(S?.bannerTypeEnabled!==false){
    ['A','B'].forEach(k=>{const x=p.bannerTypes?.[k];if(x)out.push({key:'bannerType:'+k,label:'배너 · '+x.label+' 추가금',price:quotePriceValue(x.price),zeroAllowed:true})})
  }
  if(S?.profileTypeEnabled!==false){
    ['A','B'].forEach(k=>{const x=p.profileTypes?.[k];if(x)out.push({key:'profileType:'+k,label:x.label,price:quotePriceValue(x.price)})})
  }else{
    const x=p.profileModes.custom;if(x)out.push({key:'profileMode:custom',label:'움짤프사 · '+x.label,price:quotePriceValue(x.price)})
  }

  Object.entries(p.bottomTypes||{}).forEach(([k,x])=>out.push({key:'bottomType:'+k,label:'하단배너 · '+String(x?.label||k),price:quotePriceValue(x?.price)}));
  Object.entries(p.fourCutTypes||{}).forEach(([k,x])=>out.push({key:'fourCutType:'+k,label:String(x?.label||k),price:quotePriceValue(x?.price)}));
  Object.entries(p.signatureTypes||{}).forEach(([k,x])=>out.push({key:'signatureType:'+k,label:String(x?.label||k),price:quotePriceValue(x?.price)}));
  Object.entries(p.designs||{}).filter(([k])=>!['profile','topBanner','floatingBanner','bottomBanner','fourCut','signature'].includes(k)).forEach(([k,x])=>out.push({key:'design:'+k,label:x.label||k,price:quotePriceValue(x.price)}));
  ['nameOnlyChange','profileChange','textImageChange','sameDesignColorChange','chekiFanCharacter','sameDay','fast','private'].forEach(k=>{const x=p.options[k];out.push({key:'option:'+k,label:k==='chekiFanCharacter'?'체키틀 · '+x.label:x.label,price:quotePriceValue(x.price)})});
  (p.customOptions||[]).forEach(x=>out.push({key:'customOption:'+x.id,label:x.label||'이름 없는 추가 옵션',price:quotePriceValue(x.price)}));
  (p.standaloneItems||[]).forEach(x=>out.push({key:'standalone:'+x.id,label:x.label||'이름 없는 독립 항목',price:quotePriceValue(x.price)}));
  return out
}

function quoteItems(){
  const q=ensureQuoteConfig(),items=quoteItemsUnordered(),byKey=new Map(items.map(x=>[x.key,x]));
  const ordered=[],seen=new Set();
  (q.builderOrder||[]).forEach(key=>{
    const item=byKey.get(String(key));
    if(item&&!seen.has(item.key)){ordered.push(item);seen.add(item.key)}
  });
  items.forEach(item=>{if(!seen.has(item.key)){ordered.push(item);seen.add(item.key)}});
  const normalized=ordered.map(x=>x.key);
  if(normalized.join('|')!==(q.builderOrder||[]).join('|'))q.builderOrder=normalized;
  return ordered
}
async function persistQuoteBuilderOrder(){
  const order=[...(ensureQuoteConfig().builderOrder||[])];
  try{
    await queueSettingsMutation(latest=>{
      if(!latest.quoteConfig||typeof latest.quoteConfig!=='object')latest.quoteConfig={};
      latest.quoteConfig.builderOrder=[...order]
    });
    showToast('견적 작성 순서가 저장되었습니다.')
  }catch(e){
    showToast('순서 저장에 실패했습니다.','error')
  }
}
function moveQuoteBuilderItem(key,dir){
  const q=ensureQuoteConfig(),arr=quoteItems().map(x=>x.key),i=arr.indexOf(String(key)),j=i+Number(dir||0);
  if(i<0||j<0||j>=arr.length)return;
  [arr[i],arr[j]]=[arr[j],arr[i]];
  q.builderOrder=arr;
  renderQuoteBuilder();
  persistQuoteBuilderOrder()
}
function updateQuoteOrderEditUI(){
  const builder=$('quoteBuilder'),button=$('quoteOrderEdit');
  if(builder)builder.classList.toggle('is-order-editing',quoteOrderEditing);
  if(button){
    button.textContent=quoteOrderEditing?'수정 완료':'순서 수정';
    button.classList.toggle('is-active',quoteOrderEditing);
    button.setAttribute('aria-pressed',quoteOrderEditing?'true':'false')
  }
}
function toggleQuoteOrderEditing(){
  quoteOrderEditing=!quoteOrderEditing;
  updateQuoteOrderEditUI()
}
function renderQuoteBuilder(){
  if(!$('quoteBuilder'))return;
  const arr=quoteItems();
  $('quoteBuilder').innerHTML=arr.map((x,i)=>{
    const n=Math.max(0,Number(quoteState[x.key]||0));
    return '<div class="quote-select-row '+(n?'is-selected':'')+'" data-quote-builder-key="'+adminEsc(x.key)+'">'+
      '<div class="quote-select-order" aria-label="순서 변경">'+
        '<button type="button" data-quote-order-key="'+adminEsc(x.key)+'" data-order-dir="-1" '+(i===0?'disabled':'')+' title="앞으로 이동" aria-label="'+adminEsc(x.label)+' 앞으로 이동">↑</button>'+
        '<button type="button" data-quote-order-key="'+adminEsc(x.key)+'" data-order-dir="1" '+(i===arr.length-1?'disabled':'')+' title="뒤로 이동" aria-label="'+adminEsc(x.label)+' 뒤로 이동">↓</button>'+
      '</div>'+
      '<div class="quote-select-name"><strong>'+adminEsc(x.label)+'</strong><span>'+x.price.toLocaleString('ko-KR')+'원</span></div>'+
      '<div class="qty-control"><button type="button" data-qty-key="'+adminEsc(x.key)+'" data-delta="-1">−</button><b>'+n+'</b><button type="button" data-qty-key="'+adminEsc(x.key)+'" data-delta="1">+</button></div>'+
    '</div>'
  }).join('');
  $('quoteBuilder').querySelectorAll('[data-qty-key]').forEach(b=>b.onclick=()=>{
    const k=b.dataset.qtyKey,d=Number(b.dataset.delta||0);
    quoteState[k]=Math.max(0,Number(quoteState[k]||0)+d);
    renderQuoteBuilder()
  });
  $('quoteBuilder').querySelectorAll('[data-quote-order-key]').forEach(b=>b.onclick=()=>{
    moveQuoteBuilderItem(b.dataset.quoteOrderKey,Number(b.dataset.orderDir||0))
  });
  updateQuoteOrderEditUI();
  renderQuotePreview()
}
function renderQuotePreview(){
  if(!$('quotePreview'))return;
  const q=ensureQuoteConfig();
  const selected=quoteItems().map(x=>({...x,qty:Number(quoteState[x.key]||0)})).filter(x=>x.qty>0);
  const itemLines=[];
  let total=0,hasInquiryOnly=false;
  selected.forEach(x=>{
    if(x.price>0||x.zeroAllowed){total+=x.price*x.qty;itemLines.push(`${x.label} : ${x.price.toLocaleString('ko-KR')}원${x.qty>1?` × ${x.qty}개`:''}`)}
    else{hasInquiryOnly=true;itemLines.push(`${x.label} : 별도 문의${x.qty>1?` × ${x.qty}개`:''}`)}
  });
  const blocks=[];
  const intro=String(q.copyIntroText||'').trim();
  const closing=String(q.copyClosingText||'').trim();
  if(intro)blocks.push(intro);
  if(itemLines.length)blocks.push(itemLines.join('\n'));
  blocks.push(String(q.copyTotalPrefix||'').trim()+(q.copyTotalPrefix?' ':'')+total.toLocaleString('ko-KR')+String(q.copyTotalSuffix||'')+(hasInquiryOnly?' (별도 문의 항목 제외)':''));
  if(closing)blocks.push(closing);
  $('quotePreview').value=blocks.join('\n\n')
}
async function copyQuote(){
  const btn=$('copyQuote'),original=btn.textContent;
  try{await navigator.clipboard.writeText($('quotePreview').value);btn.textContent='✓ 복사 완료';btn.classList.add('is-copied');setTimeout(()=>{btn.textContent=original;btn.classList.remove('is-copied')},1600)}
  catch{alert('견적 복사에 실패했습니다.')}
}

function collect(){document.querySelectorAll('[data-key]').forEach(e=>S[e.dataset.key]=e.value);collectNotices();(S.designTypes||[]).forEach((x,i)=>{const label=document.querySelector(`[data-type-label="${i}"]`),enabled=document.querySelector(`[data-type-enabled="${i}"]`),frame=document.querySelector(`[data-type-frame="${i}"]`),sign=document.querySelector(`[data-type-sign="${i}"]`),banner=document.querySelector(`[data-type-banner="${i}"]`),bannerText=document.querySelector(`[data-type-banner-text="${i}"]`);if(label)x.label=label.value;if(enabled)x.enabled=enabled.checked;if(frame)x.showFrameRetention=frame.checked;if(sign)x.showSignatureFields=sign.checked;if(banner)x.showBannerFields=banner.checked;if(bannerText)x.showBannerTextField=bannerText.checked})}
function collectCats(arr,prefix){arr.forEach((c,i)=>{const label=document.querySelector(`[data-${prefix}-label="${i}"]`),id=document.querySelector(`[data-${prefix}-id="${i}"]`),w=document.querySelector(`[data-${prefix}-w="${i}"]`),h=document.querySelector(`[data-${prefix}-h="${i}"]`),enabled=document.querySelector(`[data-${prefix}-enabled="${i}"]`),pcCols=document.querySelector(`[data-${prefix}-pc-cols="${i}"]`),pcPage=document.querySelector(`[data-${prefix}-pc-page="${i}"]`),moCols=document.querySelector(`[data-${prefix}-mo-cols="${i}"]`),moPage=document.querySelector(`[data-${prefix}-mo-page="${i}"]`);if(label)c.label=label.value;if(id)c.id=id.value;if(w)c.displayWidth=Number(w.value||c.displayWidth||200);if(h)c.displayHeight=Number(h.value||c.displayHeight||200);if(enabled)c.enabled=enabled.checked;if(pcCols)c.pcColumns=Math.max(1,Number(pcCols.value||4));if(pcPage)c.pcPerPage=Math.max(1,Number(pcPage.value||16));if(moCols)c.mobileColumns=Math.max(1,Number(moCols.value||2));if(moPage)c.mobilePerPage=Math.max(1,Number(moPage.value||10))})}
async function saveSettings(){
  collect();collectInquiryV3Admin();collectScheduleAdmin();collectAvailabilityCalendarAdmin();collectBackgroundGuide();collectProfileTypeGuideAdmin();collectBannerTypeGuideAdmin();collectCats(S.portfolioCategories||[],'cat');
  S.profileTypeEnabled=$('profileTypeEnabled')?$('profileTypeEnabled').checked:(S.profileTypeEnabled!==false);
  S.bannerTypeEnabled=$('bannerTypeEnabled')?$('bannerTypeEnabled').checked:(S.bannerTypeEnabled!==false);
  S.presetEnabled=false;
  S.showcasePresetEnabled=false;
  S.showcasePresetExpandEnabled=false;
  if(S.quoteConfig?.pricingV2?.profileModes?.preset)S.quoteConfig.pricingV2.profileModes.preset.enabledInInquiry=false;
  S.fixedEnabled=false;
  S.showcaseFixedEnabled=false;
  if(S.quoteConfig?.pricingV2?.profileModes?.fixed)S.quoteConfig.pricingV2.profileModes.fixed.enabledInInquiry=false;
  if(Array.isArray(S.inquiryV3?.designs?.profile?.modeOrder))S.inquiryV3.designs.profile.modeOrder=S.inquiryV3.designs.profile.modeOrder.filter(x=>x!=='preset'&&x!=='fixed');
  
  S.authorEnabled=$('authorEnabled').checked;
  S.authorName=$('authorName')?$('authorName').value.trim():(S.authorName||'CHILGONG DESIGN');
  S.authorText=$('authorText').value;
  S.authorFontSize=Number($('authorFontSize').value||15);
  S.eventsEnabled=$('eventsEnabled').checked;
  S.eventsKicker=$('eventsKicker').value;
  S.eventsTitle=$('eventsTitle').value;
  S.eventsText=$('eventsText').value;
  S.eventsNote=$('eventsNote').value;
  collectEventItems();
  delete S.eventsBenefitLabel;delete S.eventsOldPrice;delete S.eventsNewPrice;
  S.eventsTitleFontSize=Number($('eventsTitleFontSize').value||22);
  S.eventsFontSize=Number($('eventsFontSize').value||15);
  syncQuoteLegacyMirrors(ensureQuoteConfig());
  syncQuoteInquiryOptionLabels(S);
  const snapshot=JSON.parse(JSON.stringify(S));
  try{
    $('saveStatus').textContent='저장 중…';
    const saved=await queueSettingsMutation(latest=>{stripSeasonData(latest);Object.assign(latest,stripSeasonData(snapshot))});
    S=saved;
    availabilityAdminDirty=false;
    const availabilitySaveState=$('availabilityCalendarSaveState');
    if(availabilitySaveState){availabilitySaveState.textContent='저장됨';availabilitySaveState.dataset.state='saved'}
    try{localStorage.removeItem('artmug-nav-summary-v11')}catch{}
    $('saveStatus').textContent='저장되었습니다.';
    showToast('저장되었습니다.')
  }catch(e){
    $('saveStatus').textContent=e.message;
    alert('저장에 실패했습니다.\n'+e.message)
  }
}
function applyAdminOrder(list,order){
  if(!Array.isArray(order)||!order.length)return [...list];
  const pos=new Map(order.map((file,i)=>[file,i]));
  return [...list].sort((a,b)=>{
    const ai=pos.has(a.file)?pos.get(a.file):Number.MAX_SAFE_INTEGER;
    const bi=pos.has(b.file)?pos.get(b.file):Number.MAX_SAFE_INTEGER;
    return ai-bi
  })
}
function portfolioUploadStamp(x){
  const created=String(x?.createdAt||'').replace(/\D/g,'');
  if(created)return created;
  const name=String(x?.file||'').split('/').pop()||'';
  return name.match(/^(\d{14,17})-/)?.[1]||''
}
function portfolioEffectiveOrder(list,order=[]){
  const source=Array.isArray(list)?list:[];
  const byFile=new Map(source.map(x=>[String(x?.file||''),x]));
  const seen=new Set();
  const merged=(Array.isArray(order)?order:[]).map(String).filter(file=>byFile.has(file)&&!seen.has(file)&&seen.add(file));
  const missing=source.filter(x=>x?.file&&!seen.has(String(x.file))).sort((a,b)=>portfolioUploadStamp(b).localeCompare(portfolioUploadStamp(a)));
  missing.forEach(x=>{
    const stamp=portfolioUploadStamp(x);
    let at=merged.findIndex(file=>portfolioUploadStamp(byFile.get(file))<stamp);
    if(at<0)at=merged.length;
    merged.splice(at,0,String(x.file));
    seen.add(String(x.file))
  });
  return merged
}
function applyPortfolioAdminOrder(list,order=[]){
  const effective=portfolioEffectiveOrder(list,order),pos=new Map(effective.map((file,i)=>[file,i]));
  return [...(list||[])].sort((a,b)=>(pos.get(a.file)??Number.MAX_SAFE_INTEGER)-(pos.get(b.file)??Number.MAX_SAFE_INTEGER))
}
function portfolioNewestFirstAdmin(list,order=[]){
  const manualPos=new Map((Array.isArray(order)?order:[]).map((file,i)=>[file,i]));
  return (Array.isArray(list)?list:[]).map((x,index)=>({x,index})).sort((a,b)=>{
    const at=portfolioUploadStamp(a.x),bt=portfolioUploadStamp(b.x);
    if(at!==bt)return bt.localeCompare(at);
    const ap=manualPos.has(a.x.file)?manualPos.get(a.x.file):Number.MAX_SAFE_INTEGER;
    const bp=manualPos.has(b.x.file)?manualPos.get(b.x.file):Number.MAX_SAFE_INTEGER;
    if(ap!==bp)return ap-bp;
    return b.index-a.index
  }).map(v=>v.x)
}

/* =========================================================
   2026-10-31 LONG-PRESS DRAG SORTING
   All admin lists that previously used up/down arrows are
   sortable by holding the grip and dragging to a new position.
   ========================================================= */
let adminSortGroupSeq=0;
let adminSortObserver=null;
let adminSortInstallQueued=false;

function adminReorderSlots(arr,orderedOriginalIndexes){
  if(!Array.isArray(arr)||!Array.isArray(orderedOriginalIndexes)||orderedOriginalIndexes.length<2)return arr;
  const source=[...arr];
  const indexes=orderedOriginalIndexes.map(Number).filter(i=>Number.isInteger(i)&&i>=0&&i<source.length);
  const slots=[...indexes].sort((a,b)=>a-b);
  const values=indexes.map(i=>source[i]);
  slots.forEach((slot,i)=>{if(i<values.length)arr[slot]=values[i]});
  return arr
}
function adminSortHandleHost(item){
  const arrow=item.querySelector('.cat-order-button[data-dir], [data-quote-order-key][data-order-dir]');
  if(arrow)return arrow.parentElement;
  return item.querySelector('.item-actions,.preset-admin-actions,.fixed-product-summary-actions,.fixed-preview-admin-actions,.fixed-inquiry-field-actions,.inquiry-v3-admin-design-actions,.inquiry-v3-nested-actions,.notice-admin-order,.type-order-controls,.cat-order-controls,.quote-select-order')||item
}
function bindAdminDragGroup(rawItems,onCommit,options={}){
  const items=[...rawItems].filter(Boolean);
  if(items.length<2)return;
  const parent=items[0].parentElement;
  if(!parent||items.some(item=>item.parentElement!==parent))return;
  if(items.every(item=>item.dataset.adminSortBound))return;
  const group='admin-sort-'+(++adminSortGroupSeq);
  items.forEach(item=>{
    item.dataset.adminSortBound=group;
    item.classList.add('admin-sortable-item');
    const host=(typeof options.host==='function'?options.host(item):null)||adminSortHandleHost(item);
    if(!host)return;
    let handle=host.querySelector(':scope > .admin-drag-handle');
    if(!handle){
      handle=document.createElement('button');
      handle.type='button';
      handle.className='admin-drag-handle';
      handle.setAttribute('aria-label','꾹 눌러 순서 이동');
      handle.title='꾹 눌러 원하는 위치로 이동';
      handle.innerHTML='<span aria-hidden="true">⋮⋮</span>';
      const arrow=host.querySelector('.cat-order-button[data-dir], [data-quote-order-key][data-order-dir]');
      host.insertBefore(handle,arrow||host.firstChild)
    }
    handle.onpointerdown=e=>{
      if(e.pointerType==='mouse'&&e.button!==0)return;
      e.preventDefault();
      e.stopPropagation();
      const pointerId=e.pointerId,startX=e.clientX,startY=e.clientY;
      let active=false,moved=false,lastY=e.clientY,timer=0;
      const activate=()=>{
        if(active)return;
        active=true;
        item.classList.add('is-admin-sorting');
        document.body.classList.add('admin-sort-active');
        try{handle.setPointerCapture(pointerId)}catch{}
      };
      timer=window.setTimeout(activate,e.pointerType==='touch'?220:120);
      const move=ev=>{
        if(ev.pointerId!==pointerId)return;
        lastY=ev.clientY;
        const dist=Math.hypot(ev.clientX-startX,ev.clientY-startY);
        if(!active&&dist>7)activate();
        if(!active)return;
        ev.preventDefault();
        const hit=document.elementFromPoint(ev.clientX,ev.clientY);
        const target=hit?.closest?.('[data-admin-sort-bound="'+group+'"]');
        if(target&&target!==item&&target.parentElement===parent){
          const rect=target.getBoundingClientRect();
          const before=ev.clientY<rect.top+rect.height/2;
          const ref=before?target:target.nextSibling;
          if(ref!==item&&item.nextSibling!==ref){
            parent.insertBefore(item,ref);
            moved=true
          }
        }
        if(lastY<72)window.scrollBy(0,-14);
        else if(lastY>window.innerHeight-72)window.scrollBy(0,14)
      };
      const finish=ev=>{
        if(ev.pointerId!==pointerId)return;
        clearTimeout(timer);
        window.removeEventListener('pointermove',move);
        window.removeEventListener('pointerup',finish);
        window.removeEventListener('pointercancel',cancel);
        if(active){
          item.classList.remove('is-admin-sorting');
          document.body.classList.remove('admin-sort-active');
          try{handle.releasePointerCapture(pointerId)}catch{}
          if(moved){
            const ordered=[...parent.children].filter(el=>el.dataset?.adminSortBound===group);
            Promise.resolve(onCommit(ordered)).catch(err=>{
              console.error(err);
              showToast('순서 저장에 실패했습니다.','error')
            })
          }
        }
      };
      const cancel=ev=>{
        if(ev.pointerId!==pointerId)return;
        clearTimeout(timer);
        window.removeEventListener('pointermove',move);
        window.removeEventListener('pointerup',finish);
        window.removeEventListener('pointercancel',cancel);
        item.classList.remove('is-admin-sorting');
        document.body.classList.remove('admin-sort-active')
      };
      window.addEventListener('pointermove',move,{passive:false});
      window.addEventListener('pointerup',finish);
      window.addEventListener('pointercancel',cancel)
    }
  })
}
function adminRowsByDirectChild(root,selector){
  return root?[...root.children].filter(el=>el.matches?.(selector)):[]
}
function installAdminDragSorters(){
  if(!S)return;

  const notices=$('notices');
  bindAdminDragGroup(adminRowsByDirectChild(notices,'.notice-admin-card'),rows=>{
    collectNotices();
    const indexes=rows.map(row=>Number(row.querySelector('[data-notice-enabled]')?.dataset.noticeEnabled));
    adminReorderSlots(S.noticeItems,indexes);
    renderNotices()
  });

  const types=$('types');
  bindAdminDragGroup(adminRowsByDirectChild(types,'.type-edit'),rows=>{
    collect();
    const indexes=rows.map(row=>Number(row.querySelector('[data-type-label]')?.dataset.typeLabel));
    adminReorderSlots(S.designTypes,indexes);
    renderTypes()
  });

  const cats=$('cats');
  bindAdminDragGroup(adminRowsByDirectChild(cats,'.cat-row'),rows=>{
    collectCats(S.portfolioCategories||[],'cat');
    const indexes=rows.map(row=>Number(row.querySelector('[data-cat-label]')?.dataset.catLabel));
    adminReorderSlots(S.portfolioCategories,indexes);
    renderCats()
  });

  const presetCats=$('presetCats');
  bindAdminDragGroup(adminRowsByDirectChild(presetCats,'.cat-row'),rows=>{
    collectCats(S.presetCategories||[],'preset');
    const indexes=rows.map(row=>Number(row.querySelector('[data-preset-label]')?.dataset.presetLabel));
    adminReorderSlots(S.presetCategories,indexes);
    renderPresetCats()
  });

  const portfolioRoot=$('items');
  bindAdminDragGroup(adminRowsByDirectChild(portfolioRoot,'.portfolio-admin-item'),async rows=>{
    const indexes=rows.map(row=>Number(row.querySelector('[data-replace-portfolio]')?.dataset.replacePortfolio));
    adminReorderSlots(items,indexes);
    await saveMediaOrder('portfolio');
    renderItems()
  });

  const presetRoot=$('presetItems');
  bindAdminDragGroup(adminRowsByDirectChild(presetRoot,'.preset-admin-item-v2'),async rows=>{
    const indexes=rows.map(row=>Number(row.querySelector('[data-replace-preset]')?.dataset.replacePreset));
    adminReorderSlots(presetItems,indexes);
    await saveMediaOrder('preset');
    renderPresetItems()
  });

  document.querySelectorAll('.preset-color-list').forEach(list=>{
    const rows=adminRowsByDirectChild(list,'.preset-color-row');
    bindAdminDragGroup(rows,async ordered=>{
      const token=ordered[0]?.querySelector('[data-preset-color-name]')?.dataset.presetColorName||'';
      const i=Number(token.split(':')[0]),x=presetItems[i];if(!x)return;
      const group=ensurePresetColorGroupForProduct(x);if(!group)return;
      ordered.forEach(row=>{
        const t=row.querySelector('[data-preset-color-name]')?.dataset.presetColorName||'';
        const j=Number(t.split(':')[1]),input=row.querySelector('[data-preset-color-name]');
        if(group.variants[j]&&input)group.variants[j].name=input.value.trim()||group.variants[j].name
      });
      const byFile=new Map(group.variants.map(v=>[v.file,v]));
      group.variants=ordered.map(row=>byFile.get(row.dataset.colorFile)).filter(Boolean);
      await persistPresetColorGroups('색상 순서가 저장되었습니다.');
      presetColorOpenIds.add(group.id);
      renderPresetItems()
    })
  });

  const fixedCats=$('fixedCats');
  bindAdminDragGroup(adminRowsByDirectChild(fixedCats,'.seasonal-fixed-cat-row'),rows=>{
    collectFixedAdmin();
    const arr=ensureFixedCategories();
    const indexes=rows.map(row=>Number(row.querySelector('[data-fixed-cat-name]')?.dataset.fixedCatName));
    adminReorderSlots(arr,indexes);
    renderFixedCats();renderFixedItems()
  });

  const fixedRoot=$('fixedItems');
  bindAdminDragGroup(adminRowsByDirectChild(fixedRoot,'.fixed-product-admin-card'),async rows=>{
    const arr=ensureFixedProducts();
    rows.forEach(row=>{
      const id=String(row.dataset.fixedProductId||''),i=arr.findIndex(p=>String(p.id||'')===id);
      if(i>=0)collectFixedProductFromDom(i)
    });
    const indexes=rows.map(row=>arr.findIndex(p=>String(p.id||'')===String(row.dataset.fixedProductId||''))).filter(i=>i>=0);
    adminReorderSlots(arr,indexes);
    await persistFixedProducts('상품 공개 순서가 저장되었습니다.');
    renderFixedItems()
  });

  document.querySelectorAll('.fixed-preview-admin-list').forEach(list=>{
    const rows=adminRowsByDirectChild(list,'.fixed-preview-admin-row');
    bindAdminDragGroup(rows,async ordered=>{
      const token=ordered[0]?.querySelector('[data-fp-preview-name]')?.dataset.fpPreviewName||'';
      const [i]=token.split(':').map(Number),p=collectFixedProductFromDom(i);if(!p)return;
      const indexes=ordered.map(row=>Number((row.querySelector('[data-fp-preview-name]')?.dataset.fpPreviewName||'0:0').split(':')[1]));
      adminReorderSlots(p.previews,indexes);
      fixedProductOpenIds.add(p.id);
      await persistFixedProducts('디자인 공개 순서가 저장되었습니다.');
      renderFixedItems()
    })
  });

  document.querySelectorAll('.fixed-inquiry-fields-admin-list').forEach(list=>{
    const rows=adminRowsByDirectChild(list,'.fixed-inquiry-field-admin-row');
    bindAdminDragGroup(rows,ordered=>{
      const token=ordered[0]?.querySelector('[data-fp-inquiry-label]')?.dataset.fpInquiryLabel||'';
      const [i]=token.split(':').map(Number),p=collectFixedProductFromDom(i);if(!p)return;
      const indexes=ordered.map(row=>Number((row.querySelector('[data-fp-inquiry-label]')?.dataset.fpInquiryLabel||'0:0').split(':')[1]));
      adminReorderSlots(p.inquiryFields,indexes);
      fixedProductOpenIds.add(p.id);
      renderFixedItems()
    })
  });

  const inquiryRoot=$('inquiryV3Admin');
  if(inquiryRoot){
    const designList=inquiryRoot.querySelector('.inquiry-v3-admin-design-list');
    bindAdminDragGroup(adminRowsByDirectChild(designList,'.inquiry-v3-admin-design-card'),rows=>{
      collectInquiryV3Admin();
      const v=ensureInquiryV3(),ordered=rows.map(row=>String(row.dataset.iq3DesignCard||'')).filter(Boolean);
      const rest=v.designOrder.filter(id=>!ordered.includes(id));
      v.designOrder=[...ordered,...rest];
      renderInquiryV3Admin();renderQuoteAdmin();renderQuoteBuilder()
    });

    const commonList=inquiryRoot.querySelector('.inquiry-v3-common-option-admin-list');
    bindAdminDragGroup(adminRowsByDirectChild(commonList,'.inquiry-v3-mode-admin-row'),rows=>{
      collectInquiryV3Admin();
      const v=ensureInquiryV3(),ordered=rows.map(row=>row.querySelector('[data-iq3-common-option-label]')?.dataset.iq3CommonOptionLabel).filter(Boolean);
      const rest=(v.common.optionOrder||[]).filter(key=>!ordered.includes(key));
      v.common.optionOrder=[...ordered,...rest];
      renderInquiryV3Admin()
    });

    inquiryRoot.querySelectorAll('.inquiry-v3-mode-admin-list').forEach(list=>{
      const rows=adminRowsByDirectChild(list,'.inquiry-v3-mode-admin-row').filter(row=>row.querySelector('[data-iq3-profile-mode-label]'));
      bindAdminDragGroup(rows,ordered=>{
        collectInquiryV3Admin();
        const d=ensureInquiryV3().designs.profile;if(!d)return;
        const arr=Array.isArray(d.modeOrder)?d.modeOrder:(d.modeOrder=['custom','fixed','preset','change']);
        const indexes=ordered.map(row=>arr.indexOf(row.querySelector('[data-iq3-profile-mode-label]')?.dataset.iq3ProfileModeLabel)).filter(i=>i>=0);
        adminReorderSlots(arr,indexes);
        renderInquiryV3Admin()
      })
    });

    const arrayGroups=new Map();
    inquiryRoot.querySelectorAll('.inquiry-v3-nested-choice-row').forEach(row=>{
      const token=row.querySelector('[data-iq3-array-label]')?.dataset.iq3ArrayLabel||'';
      const parts=token.split(':'),key=parts.length>=3?parts.slice(0,2).join(':'):'';
      if(!key)return;
      if(!arrayGroups.has(key))arrayGroups.set(key,[]);
      arrayGroups.get(key).push(row)
    });
    arrayGroups.forEach((rows,key)=>bindAdminDragGroup(rows,ordered=>{
      collectInquiryV3Admin();
      const [id,prop]=key.split(':'),arr=ensureInquiryV3().designs?.[id]?.[prop];if(!Array.isArray(arr))return;
      const indexes=ordered.map(row=>Number((row.querySelector('[data-iq3-array-label]')?.dataset.iq3ArrayLabel||'0:0:0').split(':')[2]));
      adminReorderSlots(arr,indexes);
      renderInquiryV3Admin();renderQuoteAdmin();renderQuoteBuilder()
    }));

    inquiryRoot.querySelectorAll('.inquiry-v3-admin-fields-list').forEach(list=>{
      const rows=adminRowsByDirectChild(list,'.inquiry-v3-admin-field-row');
      bindAdminDragGroup(rows,ordered=>{
        collectInquiryV3Admin();
        const first=ordered[0]?.dataset.inquiryV3FieldRow||'',cut=first.lastIndexOf(':'),path=first.slice(0,cut),arr=inquiryV3FieldArrayByPath(path);if(!arr)return;
        const indexes=ordered.map(row=>Number(String(row.dataset.inquiryV3FieldRow||'').slice(String(row.dataset.inquiryV3FieldRow||'').lastIndexOf(':')+1)));
        adminReorderSlots(arr,indexes);
        renderInquiryV3Admin()
      })
    })
  }

  const quoteBuilder=$('quoteBuilder');
  bindAdminDragGroup(adminRowsByDirectChild(quoteBuilder,'.quote-select-row'),async rows=>{
    const q=ensureQuoteConfig();
    q.builderOrder=rows.map(row=>String(row.dataset.quoteBuilderKey||'')).filter(Boolean);
    renderQuoteBuilder();
    await persistQuoteBuilderOrder()
  },{host:item=>item.querySelector('.quote-select-order')});

  document.querySelectorAll('.cat-order-button[data-dir],[data-quote-order-key][data-order-dir]').forEach(button=>button.setAttribute('aria-hidden','true'))
}
function scheduleAdminDragSorters(){
  if(adminSortInstallQueued)return;
  adminSortInstallQueued=true;
  requestAnimationFrame(()=>{adminSortInstallQueued=false;installAdminDragSorters()})
}
function startAdminDragSorterObserver(){
  if(adminSortObserver)return;
  adminSortObserver=new MutationObserver(scheduleAdminDragSorters);
  adminSortObserver.observe(document.body,{childList:true,subtree:true});
  scheduleAdminDragSorters()
}

function presetAutoName(number){
  return '프리셋 '+String(Math.max(1,Number(number)||1)).padStart(2,'0')
}
const presetColorOpenIds=new Set();
function makePresetColorGroupId(){
  return 'pcg-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8)
}
function ensurePresetColorGroups(target=S){
  if(!target)return[];
  if(!Array.isArray(target.presetColorGroups))target.presetColorGroups=[];
  target.presetColorGroups=target.presetColorGroups.map((g,gi)=>{
    const variants=(Array.isArray(g?.variants)?g.variants:[]).map((v,vi)=>({
      file:String(v?.file||''),
      name:String(v?.name||('색상 '+String(vi+1).padStart(2,'0')))
    })).filter(v=>v.file);
    const primaryFile=String(g?.primaryFile||variants[0]?.file||'');
    return {id:String(g?.id||('pcg-'+gi)),category:String(g?.category||''),primaryFile,variants}
  }).filter(g=>g.primaryFile&&g.variants.length);
  return target.presetColorGroups
}
function presetColorGroupByFile(file,target=S){
  const f=String(file||'');
  return ensurePresetColorGroups(target).find(g=>g.primaryFile===f||g.variants.some(v=>v.file===f))||null
}
function presetColorGroupForPrimary(file,target=S){
  const f=String(file||'');
  return ensurePresetColorGroups(target).find(g=>g.primaryFile===f)||null
}
function presetProductItems(list=presetItems,target=S){
  const children=new Set();
  ensurePresetColorGroups(target).forEach(g=>g.variants.forEach(v=>{if(v.file!==g.primaryFile)children.add(v.file)}));
  return (Array.isArray(list)?list:[]).filter(x=>!children.has(x.file))
}
function presetColorVariantsForProduct(x,target=S){
  if(!x)return[];
  const group=presetColorGroupForPrimary(x.file,target);
  return group?group.variants:[{file:x.file,name:'기본 색상'}]
}
function presetColorManagerKey(x){
  const group=presetColorGroupForPrimary(x?.file);
  return group?.id||('solo:'+String(x?.file||''))
}
function presetItemByFile(file){
  return presetItems.find(x=>x.file===file)||null
}
function copyPresetProductMeta(target,fromFile,toFile){
  if(!target.presetMeta||typeof target.presetMeta!=='object'||Array.isArray(target.presetMeta))target.presetMeta={};
  const from=target.presetMeta[fromFile]||{},to=target.presetMeta[toFile]||{};
  const keys=['name','description','price','priceVisible','priceNote','enabled','isNew','isReserved','isReservable','isNoEdit','colorChangeAvailable','colorOnlyChangeAvailable','showcaseKind','featured'];
  const patch={};
  keys.forEach(k=>{if(Object.prototype.hasOwnProperty.call(from,k))patch[k]=from[k]});
  target.presetMeta[toFile]={...to,...patch}
}
async function persistPresetColorGroups(message='색상 설정이 저장되었습니다.'){
  const groups=JSON.parse(JSON.stringify(ensurePresetColorGroups()));
  const saved=await queueSettingsMutation(latest=>{
    latest.presetColorGroups=groups;
    latest.presetMeta=JSON.parse(JSON.stringify(S.presetMeta||{}));
    latest.presetOrder=JSON.parse(JSON.stringify(S.presetOrder||[]))
  });
  S.presetColorGroups=saved.presetColorGroups||[];
  S.presetMeta=saved.presetMeta||S.presetMeta||{};
  S.presetOrder=saved.presetOrder||S.presetOrder||[];
  if(message)showToast(message)
}
function presetAutoNameMap(list=presetItems){
  const counts=new Map(),names=new Map();
  presetProductItems(list).forEach(x=>{
    const category=String(x?.category||'');
    const next=(counts.get(category)||0)+1;
    counts.set(category,next);
    names.set(x.file,presetAutoName(next))
  });
  return names
}
function applyPresetAutoNamesLocal(list=presetItems){
  const names=presetAutoNameMap(list);
  if(!S.presetMeta||typeof S.presetMeta!=='object'||Array.isArray(S.presetMeta))S.presetMeta={};
  names.forEach((name,file)=>{
    S.presetMeta[file]={...(S.presetMeta[file]||{}),name}
  });
  return names
}
function nextPresetAutoName(category){
  const count=presetProductItems(presetItems).filter(x=>String(x?.category||'')===String(category||'')).length;
  return presetAutoName(count+1)
}
function updatePresetUploadAutoName(){
  const input=$('presetUploadName'),category=$('presetUploadCat')?.value||'';
  if(!input)return;
  input.value=nextPresetAutoName(category);
  input.readOnly=true;
  input.setAttribute('aria-readonly','true')
}
async function syncPresetAutoNames(){
  const names=presetAutoNameMap(presetItems);
  let changed=false;
  names.forEach((name,file)=>{
    if(String(S?.presetMeta?.[file]?.name||'')!==name)changed=true
  });
  applyPresetAutoNamesLocal(presetItems);
  if(!changed)return;
  const saved=await queueSettingsMutation(latest=>{
    if(!latest.presetMeta||typeof latest.presetMeta!=='object'||Array.isArray(latest.presetMeta))latest.presetMeta={};
    names.forEach((name,file)=>{
      latest.presetMeta[file]={...(latest.presetMeta[file]||{}),name}
    })
  });
  S.presetMeta=saved.presetMeta||S.presetMeta||{}
}
function capturePresetEditorValues(){
  if(!S.presetMeta||typeof S.presetMeta!=='object'||Array.isArray(S.presetMeta))S.presetMeta={};
  presetItems.forEach((x,i)=>{
    if(!x?.file)return;
    const description=document.querySelector('[data-preset-description="'+i+'"]');
    const price=document.querySelector('[data-preset-price="'+i+'"]');
    const priceVisible=document.querySelector('[data-preset-price-visible="'+i+'"]');
    const priceNote=document.querySelector('[data-preset-price-note="'+i+'"]');
    if(!description&&!price&&!priceVisible&&!priceNote)return;
    const prev=S.presetMeta[x.file]||{};
    S.presetMeta[x.file]={
      ...prev,
      description:description?description.value:String(prev.description||''),
      price:price?Math.max(0,Number(price.value||0)):Math.max(0,Number(prev.price||0)),
      priceVisible:priceVisible?priceVisible.checked:prev.priceVisible===true,
      priceNote:priceNote?priceNote.value:String(prev.priceNote||'')
    }
  })
}
async function saveMediaOrder(kind){
  const key=kind==='preset'?'presetOrder':'portfolioOrder',list=kind==='preset'?presetItems:items,order=list.map(x=>x.file);
  S[key]=order;
  if(kind==='preset')applyPresetAutoNamesLocal(list);
  const names=kind==='preset'?presetAutoNameMap(list):null;
  const saved=await queueSettingsMutation(latest=>{
    latest[key]=order;
    if(kind==='preset'){
      if(!latest.presetMeta||typeof latest.presetMeta!=='object'||Array.isArray(latest.presetMeta))latest.presetMeta={};
      names.forEach((name,file)=>{
        latest.presetMeta[file]={...(latest.presetMeta[file]||{}),name}
      })
    }
  });
  S[key]=saved[key]||order;
  if(kind==='preset')S.presetMeta=saved.presetMeta||S.presetMeta||{};
  showToast('순서가 저장되었습니다.')
}
async function moveMediaItem(kind,index,dir){
  const list=kind==='preset'?presetItems:items,x=list[index];if(!x)return;
  const productSet=kind==='preset'?new Set(presetProductItems(list).map(v=>v.file)):null;
  const same=list.map((v,i)=>({v,i})).filter(o=>{
    if(kind==='portfolio')return logicalPortfolioCategory(o.v.category,o.v)===logicalPortfolioCategory(x.category,x);
    return productSet.has(o.v.file)&&o.v.category===x.category
  });
  const pos=same.findIndex(o=>o.i===index),next=pos+dir;
  if(next<0||next>=same.length)return;
  const target=same[next].i;
  [list[index],list[target]]=[list[target],list[index]];
  if(kind==='preset'){applyPresetAutoNamesLocal(list);renderPresetItems()}else renderItems();
  try{await saveMediaOrder(kind)}catch(e){alert('순서 저장에 실패했습니다.\n'+e.message)}
}
async function savePortfolioTag(i,type,checked){
  const x=items[i];if(!x)return;
  const value=checked?type:'';
  const saved=await queueSettingsMutation(latest=>{
    if(!latest.portfolioMeta||typeof latest.portfolioMeta!=='object'||Array.isArray(latest.portfolioMeta))latest.portfolioMeta={};
    const prev=latest.portfolioMeta[x.file]||{};
    latest.portfolioMeta[x.file]={...prev,profileType:value}
  });
  S.portfolioMeta=saved.portfolioMeta||S.portfolioMeta||{};
  renderItems();
  showToast(value?`움짤프사 ${value} 태그를 켰습니다.`:'태그를 껐습니다.')
}
function isPresetStorageOnlyItem(x){
  const category=String(x?.category||'');
  if(category.startsWith('fixed-store-'))return true;
  const cat=(Array.isArray(S?.presetCategories)?S.presetCategories:[]).find(c=>String(c?.id||'')===category);
  return cat?.hiddenLegacy===true
}
function isLegacyFixedPresetItem(x){
  if(!x)return false;
  return presetMetaFor(x).showcaseKind==='fixed'
}
async function loadPresetItemsOnly(){
  const q=await api('/api/admin/presets').catch(()=>({items:[]}));
  const meta=S?.presetMeta||{},pairedChildren=new Set(Object.values(meta).map(m=>m&&m.secondaryFile).filter(Boolean));
  const source=[...(q.items||[])].filter(x=>!pairedChildren.has(x.file)&&!(meta[x.file]||{}).pairChild);
  const fixedBase=source
    .filter(x=>isLegacyFixedPresetItem(x)&&!isPresetStorageOnlyItem(x))
    .sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
  fixedItems=applyAdminOrder(fixedBase,S?.presetOrder);
  presetItems=[];
  renderFixedItems()
}

async function loadItems(){
  try{
    const [d]=await Promise.all([
      api('/api/admin/portfolio'),
      loadPresetItemsOnly()
    ]);
    items=applyPortfolioAdminOrder((d.items||[]).filter(x=>x.category!=='type-guide-assets'),S?.portfolioOrder);
    renderItems();renderBannerTypeGuideAdmin()
  }catch(e){$('uploadStatus').textContent=e.message}
}
function presetLocationText(x){
  return (S.presetCategories||[]).find(c=>c.id===x.category)?.label||x.category||''
}
async function savePresetItem(i){
  const x=presetItems[i];if(!x)return;
  const same=presetProductItems(presetItems).filter(v=>v.category===x.category),position=same.findIndex(v=>v.file===x.file);
  const patch={name:presetAutoName(position+1)};

  const saved=await queueSettingsMutation(latest=>{
    if(!latest.presetMeta||typeof latest.presetMeta!=='object'||Array.isArray(latest.presetMeta))latest.presetMeta={};
    const prev=latest.presetMeta[x.file]||{};
    latest.presetMeta[x.file]={...prev,...patch}
  });
  S.presetMeta=saved.presetMeta||S.presetMeta||{};
  showToast('프리셋 이름이 자동 번호로 저장되었습니다.');
  renderPresetItems()
}
async function savePresetBadgeToggle(i,key,value){
  const x=presetItems[i];if(!x)return;
  const saved=await queueSettingsMutation(latest=>{
    if(!latest.presetMeta||typeof latest.presetMeta!=='object'||Array.isArray(latest.presetMeta))latest.presetMeta={};
    const prev=latest.presetMeta[x.file]||{};
    latest.presetMeta[x.file]={...prev,[key]:value}
  });
  S.presetMeta=saved.presetMeta||S.presetMeta||{};
  renderPresetItems();
  const label=key==='isNew'?'NEW':'예약중';
  showToast(value?label+' 표시를 켰습니다.':label+' 표시를 껐습니다.')
}
async function savePresetToggle(i,key,value){
  const x=presetItems[i];if(!x)return;
  const saved=await queueSettingsMutation(latest=>{
    if(!latest.presetMeta||typeof latest.presetMeta!=='object'||Array.isArray(latest.presetMeta))latest.presetMeta={};
    const prev=latest.presetMeta[x.file]||{};
    latest.presetMeta[x.file]={...prev,[key]:value}
  });
  S.presetMeta=saved.presetMeta||S.presetMeta||{};
  const message=key==='enabled'
    ? (value?'공개로 변경되었습니다.':'비공개로 변경되었습니다.')
    : key==='isNew'
      ? (value?'NEW 표시를 켰습니다.':'NEW 표시를 껐습니다.')
      : (value?'수정가능 표시를 켰습니다.':'수정가능 표시를 껐습니다.');
  showToast(message)
}
function chooseReplacementFile(){
  return new Promise(resolve=>{
    const input=document.createElement('input');
    input.type='file';
    input.accept='.gif,.png,.jpg,.jpeg,.webp,image/gif,image/png,image/jpeg,image/webp';
    input.onchange=()=>resolve(input.files?.[0]||null);
    input.click()
  })
}
function replaceOrderPath(order,oldPath,newPath){
  const arr=Array.isArray(order)?[...order]:[];
  const i=arr.indexOf(oldPath);
  if(i>=0)arr[i]=newPath;else arr.push(newPath);
  return arr
}
async function replaceMediaFile(kind,index){
  const list=kind==='fixed'?fixedItems:kind==='preset'?presetItems:items,x=list[index];if(!x)return;
  const file=await chooseReplacementFile();if(!file)return;
  const isPreset=kind==='preset'||kind==='fixed',endpoint=isPreset?'/api/admin/preset-upload':'/api/admin/upload',deleteEndpoint=isPreset?'/api/admin/preset-delete':'/api/admin/delete';
  const targetCategory=isPreset?x.category:logicalPortfolioCategory(x.category,x);
  if(!isPreset){try{await validateCategoryImageSize(file,(S.portfolioCategories||[]).find(c=>c.id===targetCategory))}catch(e){showToast(e.message,'error');return}}
  const fd=new FormData();fd.append('category',targetCategory);fd.append('file',file);
  if(!isPreset)fd.append('replaceFile',x.file);
  let newPath='',metadataMoved=false;
  try{
    showToast('새 파일을 업로드하고 있습니다.');
    const r=await fetch(ADMIN_API+endpoint,{method:'POST',credentials:'include',body:fd}),d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||`HTTP ${r.status}`);
    newPath=String(d.path||'');if(!newPath)throw new Error('새 파일 경로를 확인하지 못했습니다.');

    const presetMeta=isPreset?{
      ...presetMetaFor(x),
      name:(document.querySelector(`[data-${kind==='fixed'?'fixed':'preset'}-name="${index}"]`)?.value||presetMetaFor(x).name).trim()
    }:null;
    const saved=await queueSettingsMutation(latest=>{
      if(isPreset){
        if(!latest.presetMeta||typeof latest.presetMeta!=='object'||Array.isArray(latest.presetMeta))latest.presetMeta={};
        latest.presetMeta[newPath]={...(latest.presetMeta[x.file]||{}),...presetMeta};
        const secondary=latest.presetMeta[newPath].secondaryFile;
        if(secondary&&latest.presetMeta[secondary])latest.presetMeta[secondary]={...latest.presetMeta[secondary],pairParent:newPath};
        delete latest.presetMeta[x.file];
        latest.presetOrder=replaceOrderPath(latest.presetOrder,x.file,newPath);
        if(Array.isArray(latest.presetColorGroups))latest.presetColorGroups.forEach(g=>{
          if(g.primaryFile===x.file)g.primaryFile=newPath;
          if(Array.isArray(g.variants))g.variants.forEach(v=>{if(v.file===x.file)v.file=newPath})
        })
      }else{
        if(!latest.portfolioMeta||typeof latest.portfolioMeta!=='object'||Array.isArray(latest.portfolioMeta))latest.portfolioMeta={};
        latest.portfolioMeta[newPath]={...(latest.portfolioMeta[x.file]||{})};
        delete latest.portfolioMeta[x.file];
        const currentOrder=list.map(v=>v.file);
        currentOrder[index]=newPath;
        latest.portfolioOrder=currentOrder
      }
    });
    metadataMoved=true;
    if(isPreset){S.presetMeta=saved.presetMeta||{};S.presetOrder=saved.presetOrder||[];S.presetColorGroups=saved.presetColorGroups||S.presetColorGroups||[]}
    else{S.portfolioMeta=saved.portfolioMeta||{};S.portfolioOrder=saved.portfolioOrder||[]}

    try{
      await api(deleteEndpoint,{method:'POST',body:JSON.stringify({file:x.file})})
    }catch(deleteError){
      await loadItems();
      alert('새 파일은 정상 반영됐지만 기존 파일 삭제에 실패했습니다.\n목록 새로고침 후 중복 항목이 보이면 기존 파일만 삭제해주세요.\n'+deleteError.message);
      return
    }

    await loadItems();
    showToast('파일이 변경되었습니다.')
  }catch(e){
    if(newPath&&!metadataMoved)await api(deleteEndpoint,{method:'POST',body:JSON.stringify({file:newPath})}).catch(()=>{});
    alert('파일 변경에 실패했습니다.\n'+e.message)
  }
}
function presetColorManagerHtml(x,i){
  const group=presetColorGroupForPrimary(x.file),variants=presetColorVariantsForProduct(x),key=presetColorManagerKey(x),open=presetColorOpenIds.has(key);
  const primary=group?.primaryFile||x.file;
  const primaryVariant=variants.find(v=>v.file===primary)||variants[0];
  const rows=variants.map((v,j)=>{
    const canDelete=!!group&&variants.length>1;
    return '<div class="preset-color-row" data-color-file="'+adminEsc(v.file)+'">'+
      '<div class="preset-color-thumb">'+adminMediaImg(v.file,v.name||'색상')+'</div>'+
      '<div class="preset-color-row-body">'+
        '<input class="preset-color-name-input" data-preset-color-name="'+i+':'+j+'" value="'+adminEsc(v.name||'')+'" placeholder="색상 이름">'+
        '<div class="preset-color-row-actions">'+
          '<label class="mini-toggle"><input type="radio" name="preset-color-primary-'+adminEsc(key)+'" data-preset-color-primary="'+i+':'+j+'" '+(v.file===primary?'checked':'')+'> 대표</label>'+
          '<div class="preset-color-order"><button type="button" class="ghost cat-order-button" data-preset-color-move="'+i+':'+j+'" data-dir="-1" '+(j===0?'disabled':'')+'>↑</button><button type="button" class="ghost cat-order-button" data-preset-color-move="'+i+':'+j+'" data-dir="1" '+(j===variants.length-1?'disabled':'')+'>↓</button></div>'+
          '<button type="button" class="ghost admin-compact" data-preset-color-replace="'+i+':'+j+'">교체</button>'+
          (canDelete?'<button type="button" class="danger admin-compact" data-preset-color-delete="'+i+':'+j+'">삭제</button>':'')+
        '</div>'+
      '</div>'+
    '</div>'
  }).join('');
  return '<div class="preset-color-manager" data-preset-color-manager="'+adminEsc(key)+'" '+(open?'':'hidden')+'>'+
    '<div class="preset-color-manager-head"><div class="preset-color-manager-head-copy"><strong>색상 관리</strong><span>대표 이미지: '+adminEsc(primaryVariant?.name||'기본 색상')+' · 등록된 색상 '+variants.length+'개</span></div>'+
    '<div class="preset-color-manager-actions">'+(group?'<button type="button" class="ghost admin-compact" data-preset-color-ungroup="'+i+'">그룹 해제</button>':'')+'</div></div>'+
    '<div class="preset-color-list">'+rows+'</div>'+
    '<div class="preset-color-add"><input type="text" data-preset-color-new-name="'+i+'" placeholder="새 색상 이름"><input type="file" data-preset-color-new-file="'+i+'" accept=".gif,.png,.jpg,.jpeg,.webp,image/gif,image/png,image/jpeg,image/webp"><button type="button" class="primary-button admin-compact" data-preset-color-add="'+i+'">+ 색상 추가</button></div>'+
  '</div>'
}
function renderPresetItems(){
  const products=presetProductItems(presetItems);
  const totalPages=Math.max(1,Math.ceil(products.length/ADMIN_PAGE_SIZE));
  presetAdminPage=Math.min(Math.max(1,presetAdminPage),totalPages);
  const start=(presetAdminPage-1)*ADMIN_PAGE_SIZE;
  const pageItems=products.slice(start,start+ADMIN_PAGE_SIZE).map(x=>({x,i:presetItems.findIndex(v=>v.file===x.file)}));
  $('presetItems').innerHTML=pageItems.map(({x,i})=>{
    const meta=presetMetaFor(x),same=products.filter(v=>v.category===x.category),samePos=same.findIndex(v=>v.file===x.file),autoName=presetAutoName(samePos+1);
    const variants=presetColorVariantsForProduct(x),key=presetColorManagerKey(x),open=presetColorOpenIds.has(key);
    return `<div class="preset-admin-item preset-admin-item-v2 ${open?'is-color-open':''}" data-preset-product-file="${adminEsc(x.file)}">
      <label class="preset-group-select"><input type="checkbox" data-preset-group-select="${adminEsc(x.file)}"> 묶기</label>
      <div class="preset-admin-preview">${adminMediaImg((presetColorGroupForPrimary(x.file)?.primaryFile||x.file),meta.name||'프리셋')}</div>
      <div class="preset-admin-fields">
        <div class="muted preset-location">${adminEsc(presetLocationText(x))}</div>
        <label class="preset-name-field">상품 이름<input data-preset-name="${i}" value="${adminEsc(autoName)}" readonly aria-readonly="true"></label>
        <div class="preset-admin-toggle-grid">
          <label class="mini-toggle"><input type="checkbox" data-preset-enabled="${i}" ${meta.enabled?'checked':''}> 공개</label>
          <label class="mini-toggle"><input type="checkbox" data-preset-new="${i}" ${meta.isNew?'checked':''}> NEW</label>
          <label class="mini-toggle"><input type="checkbox" data-preset-reserved="${i}" ${meta.isReserved?'checked':''}> 예약중</label>
          <label class="mini-toggle"><input type="checkbox" data-preset-reservable="${i}" ${meta.isReservable?'checked':''}> 예약가능</label>
          <label class="mini-toggle"><input type="checkbox" data-preset-color-change="${i}" ${meta.colorChangeAvailable?'checked':''}> 수정가능</label>
          <label class="mini-toggle preset-color-only-toggle"><input type="checkbox" data-preset-color-only-change="${i}" ${meta.colorOnlyChangeAvailable?'checked':''}> 색상만 수정가능</label>
          <label class="mini-toggle"><input type="checkbox" data-preset-no-edit="${i}" ${meta.isNoEdit?'checked':''}> 수정불가</label>
        </div>
        <div class="preset-admin-detail-fields">
          <label class="wide">상세 설명<textarea rows="2" data-preset-description="${i}" placeholder="상세보기 팝업에 표시할 설명">${adminEsc(meta.description||'')}</textarea></label>
          <label>가격<input type="number" min="0" step="100" data-preset-price="${i}" value="${Number(meta.price||0)}"></label>
          <label class="mini-toggle preset-price-visible-toggle"><input type="checkbox" data-preset-price-visible="${i}" ${meta.priceVisible?'checked':''}> 가격 공개</label>
          <label class="wide">가격 추가 안내<input data-preset-price-note="${i}" value="${adminEsc(meta.priceNote||'')}" placeholder="선택사항"></label>
        </div>
      </div>
      <div class="preset-admin-actions">
        <div class="media-order-controls">
          <button type="button" class="ghost cat-order-button" data-move-preset-item="${i}" data-dir="-1" ${samePos<=0?'disabled':''} title="위로 이동">↑</button>
          <button type="button" class="ghost cat-order-button" data-move-preset-item="${i}" data-dir="1" ${samePos>=same.length-1?'disabled':''} title="아래로 이동">↓</button>
        </div>
        <button class="ghost admin-compact preset-color-manage-button" data-preset-color-toggle="${i}">색상 관리 <span class="preset-color-count-badge">${variants.length}</span></button>
        <button class="ghost admin-compact" data-preset-detail-save="${i}">상세정보 저장</button>
        <button class="ghost admin-compact" data-replace-preset="${i}">대표 이미지 수정</button>
        <button class="danger admin-compact" data-delete-preset-product="${i}">삭제</button>
      </div>
      ${presetColorManagerHtml(x,i)}
    </div>`
  }).join('')||'<p class="muted">등록된 프리셋이 없습니다.</p>';
  bindAdminPagination('presetItemsPagination','preset',presetAdminPage,totalPages);

  document.querySelectorAll('[data-move-preset-item]').forEach(b=>b.onclick=()=>moveMediaItem('preset',+b.dataset.movePresetItem,Number(b.dataset.dir)));
  document.querySelectorAll('[data-replace-preset]').forEach(b=>b.onclick=()=>replaceMediaFile('preset',+b.dataset.replacePreset));
  document.querySelectorAll('[data-preset-enabled]').forEach(el=>el.onchange=()=>savePresetMetaField(+el.dataset.presetEnabled,'enabled',el.checked));
  document.querySelectorAll('[data-preset-new]').forEach(el=>el.onchange=()=>savePresetBadgeToggle(+el.dataset.presetNew,'isNew',el.checked).catch(e=>{el.checked=!el.checked;alert('NEW 표시 저장에 실패했습니다.\n'+e.message)}));
  document.querySelectorAll('[data-preset-reserved]').forEach(el=>el.onchange=()=>savePresetBadgeToggle(+el.dataset.presetReserved,'isReserved',el.checked).catch(e=>{el.checked=!el.checked;alert('예약 표시 저장에 실패했습니다.\n'+e.message)}));
  document.querySelectorAll('[data-preset-reservable]').forEach(el=>el.onchange=()=>savePresetMetaField(+el.dataset.presetReservable,'isReservable',el.checked));
  document.querySelectorAll('[data-preset-color-change]').forEach(el=>el.onchange=()=>savePresetEditPolicy(+el.dataset.presetColorChange,'colorChangeAvailable',el.checked));
  document.querySelectorAll('[data-preset-color-only-change]').forEach(el=>el.onchange=()=>savePresetEditPolicy(+el.dataset.presetColorOnlyChange,'colorOnlyChangeAvailable',el.checked));
  document.querySelectorAll('[data-preset-no-edit]').forEach(el=>el.onchange=()=>savePresetEditPolicy(+el.dataset.presetNoEdit,'isNoEdit',el.checked));
  document.querySelectorAll('[data-preset-detail-save]').forEach(b=>b.onclick=()=>savePresetDetailInfo(+b.dataset.presetDetailSave));
  document.querySelectorAll('[data-preset-color-toggle]').forEach(b=>b.onclick=()=>{
    const i=+b.dataset.presetColorToggle,x=presetItems[i];if(!x)return;
    const key=presetColorManagerKey(x);
    if(presetColorOpenIds.has(key))presetColorOpenIds.delete(key);else presetColorOpenIds.add(key);
    renderPresetItems()
  });
  document.querySelectorAll('[data-preset-color-name]').forEach(el=>el.onchange=()=>{const [i,j]=el.dataset.presetColorName.split(':').map(Number);updatePresetColorVariant(i,j,{name:el.value.trim()||('색상 '+String(j+1).padStart(2,'0'))})});
  document.querySelectorAll('[data-preset-color-primary]').forEach(el=>el.onchange=()=>{if(!el.checked)return;const [i,j]=el.dataset.presetColorPrimary.split(':').map(Number);setPresetColorPrimary(i,j)});
  document.querySelectorAll('[data-preset-color-move]').forEach(b=>b.onclick=()=>{const [i,j]=b.dataset.presetColorMove.split(':').map(Number);movePresetColorVariant(i,j,Number(b.dataset.dir))});
  document.querySelectorAll('[data-preset-color-replace]').forEach(b=>b.onclick=()=>{const [i,j]=b.dataset.presetColorReplace.split(':').map(Number);replacePresetColorVariant(i,j)});
  document.querySelectorAll('[data-preset-color-delete]').forEach(b=>b.onclick=()=>{const [i,j]=b.dataset.presetColorDelete.split(':').map(Number);deletePresetColorVariant(i,j)});
  document.querySelectorAll('[data-preset-color-add]').forEach(b=>b.onclick=()=>addPresetColorVariant(+b.dataset.presetColorAdd));
  document.querySelectorAll('[data-preset-color-ungroup]').forEach(b=>b.onclick=()=>ungroupPresetColors(+b.dataset.presetColorUngroup));
  document.querySelectorAll('[data-delete-preset-product]').forEach(b=>b.onclick=()=>deletePresetProduct(+b.dataset.deletePresetProduct));
  const groupButton=$('groupSelectedPresets');if(groupButton)groupButton.onclick=()=>groupSelectedPresetProducts();
  const clearButton=$('clearPresetGroupSelection');if(clearButton)clearButton.onclick=()=>document.querySelectorAll('[data-preset-group-select]').forEach(x=>x.checked=false);
  manageAdminGifs($('presetItems'))
}

function ensurePresetColorGroupForProduct(x){
  if(!x)return null;
  let group=presetColorGroupForPrimary(x.file);
  if(group)return group;
  group={id:makePresetColorGroupId(),category:x.category,primaryFile:x.file,variants:[{file:x.file,name:'기본 색상'}]};
  ensurePresetColorGroups().push(group);
  presetColorOpenIds.delete('solo:'+x.file);presetColorOpenIds.add(group.id);
  return group
}
async function groupSelectedPresetProducts(){
  const selected=[...document.querySelectorAll('[data-preset-group-select]:checked')].map(x=>x.dataset.presetGroupSelect).filter(Boolean);
  if(selected.length<2){alert('같은 디자인으로 묶을 프리셋을 2개 이상 선택해 주세요.');return}
  const roots=selected.map(file=>presetItemByFile(file)).filter(Boolean);
  if(roots.length!==selected.length){alert('선택한 프리셋 정보를 다시 불러온 뒤 시도해 주세요.');return}
  const categories=[...new Set(roots.map(x=>x.category))];
  if(categories.length!==1){alert('같은 디자인 종류의 프리셋끼리만 색상으로 묶을 수 있습니다.');return}
  const oldGroups=selected.map(file=>presetColorGroupForPrimary(file)).filter(Boolean);
  const variants=[],seen=new Set();
  selected.forEach(file=>{
    const group=presetColorGroupForPrimary(file);
    const source=group?group.variants:[{file,name:''}];
    source.forEach(v=>{
      if(seen.has(v.file))return;
      seen.add(v.file);
      variants.push({file:v.file,name:String(v.name||('색상 '+String(variants.length+1).padStart(2,'0')))})
    })
  });
  const removeIds=new Set(oldGroups.map(g=>g.id));
  S.presetColorGroups=ensurePresetColorGroups().filter(g=>!removeIds.has(g.id));
  const group={id:oldGroups[0]?.id||makePresetColorGroupId(),category:categories[0],primaryFile:selected[0],variants};
  S.presetColorGroups.push(group);
  presetColorOpenIds.add(group.id);
  await persistPresetColorGroups('선택한 프리셋을 하나의 다중 색상 상품으로 묶었습니다.');
  await syncPresetAutoNames();
  renderPresetItems();updatePresetUploadAutoName()
}
async function updatePresetColorVariant(i,j,patch){
  const x=presetItems[i];if(!x)return;
  const group=ensurePresetColorGroupForProduct(x),variant=group?.variants?.[j];if(!variant)return;
  Object.assign(variant,patch||{});
  if(!String(variant.name||'').trim())variant.name='색상 '+String(j+1).padStart(2,'0');
  await persistPresetColorGroups('색상 정보가 저장되었습니다.');
  presetColorOpenIds.add(group.id);renderPresetItems()
}
async function setPresetColorPrimary(i,j){
  const x=presetItems[i];if(!x)return;
  const group=ensurePresetColorGroupForProduct(x),variant=group?.variants?.[j];if(!group||!variant||variant.file===group.primaryFile)return;
  const oldPrimary=group.primaryFile,newPrimary=variant.file;
  copyPresetProductMeta(S,oldPrimary,newPrimary);
  const order=Array.isArray(S.presetOrder)?[...S.presetOrder]:[];
  const a=order.indexOf(oldPrimary),b=order.indexOf(newPrimary);
  if(a>=0&&b>=0)[order[a],order[b]]=[order[b],order[a]];
  else if(a>=0)order[a]=newPrimary;
  S.presetOrder=order;
  group.primaryFile=newPrimary;
  await persistPresetColorGroups('대표 이미지가 변경되었습니다.');
  await syncPresetAutoNames();
  presetColorOpenIds.add(group.id);
  renderPresetItems()
}
async function movePresetColorVariant(i,j,dir){
  const x=presetItems[i],group=x&&presetColorGroupForPrimary(x.file);if(!group)return;
  const k=j+dir;if(k<0||k>=group.variants.length)return;
  [group.variants[j],group.variants[k]]=[group.variants[k],group.variants[j]];
  await persistPresetColorGroups('색상 순서가 저장되었습니다.');
  presetColorOpenIds.add(group.id);renderPresetItems()
}
async function addPresetColorVariant(i){
  const x=presetItems[i];if(!x)return;
  const nameInput=document.querySelector('[data-preset-color-new-name="'+i+'"]');
  const fileInput=document.querySelector('[data-preset-color-new-file="'+i+'"]');
  const file=fileInput?.files?.[0];if(!file){alert('추가할 색상 이미지 또는 GIF를 선택해 주세요.');return}
  validatePresetUploadFile(file);
  const colorName=String(nameInput?.value||'').trim()||('색상 '+String(presetColorVariantsForProduct(x).length+1).padStart(2,'0'));
  let newPath='';
  try{
    showToast('새 색상 파일을 업로드하고 있습니다.');
    const d=await uploadMediaWithRetry('/api/admin/preset-upload',x.category,file);
    newPath=String(d.path||'');if(!newPath)throw new Error('업로드된 파일 경로를 확인하지 못했습니다.');
    const group=ensurePresetColorGroupForProduct(x);
    group.variants.push({file:newPath,name:colorName});
    if(!S.presetMeta||typeof S.presetMeta!=='object'||Array.isArray(S.presetMeta))S.presetMeta={};
    S.presetMeta[newPath]={...(S.presetMeta[newPath]||{}),enabled:true,showcaseKind:'preset',pairChild:false};
    const order=Array.isArray(S.presetOrder)?[...S.presetOrder]:[];
    const memberPositions=group.variants.slice(0,-1).map(v=>order.indexOf(v.file)).filter(v=>v>=0);
    const insertAt=memberPositions.length?Math.max(...memberPositions)+1:order.length;
    order.splice(Math.min(insertAt,order.length),0,newPath);S.presetOrder=order;
    presetColorOpenIds.add(group.id);
    await persistPresetColorGroups('새 색상이 추가되었습니다.');
    await loadPresetItemsOnly()
  }catch(e){
    if(newPath)await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:newPath})}).catch(()=>{});
    alert('색상 추가에 실패했습니다.\n'+e.message)
  }
}
async function replacePresetColorVariant(i,j){
  const x=presetItems[i];if(!x)return;
  const group=presetColorGroupForPrimary(x.file);
  if(!group){await replaceMediaFile('preset',i);return}
  const variant=group.variants[j];if(!variant)return;
  const file=await chooseReplacementFile();if(!file)return;
  validatePresetUploadFile(file);
  let newPath='';
  try{
    showToast('색상 파일을 교체하고 있습니다.');
    const d=await uploadMediaWithRetry('/api/admin/preset-upload',x.category,file);
    newPath=String(d.path||'');if(!newPath)throw new Error('새 파일 경로를 확인하지 못했습니다.');
    const oldPath=variant.file,isPrimary=group.primaryFile===oldPath;
    variant.file=newPath;if(isPrimary)group.primaryFile=newPath;
    if(!S.presetMeta||typeof S.presetMeta!=='object'||Array.isArray(S.presetMeta))S.presetMeta={};
    S.presetMeta[newPath]={...(S.presetMeta[oldPath]||{}),showcaseKind:'preset'};
    delete S.presetMeta[oldPath];
    S.presetOrder=replaceOrderPath(S.presetOrder,oldPath,newPath);
    await persistPresetColorGroups('색상 파일이 교체되었습니다.');
    await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:oldPath})}).catch(()=>showToast('새 파일은 저장됐지만 이전 파일 정리에 실패했습니다.','error'));
    presetColorOpenIds.add(group.id);
    await loadPresetItemsOnly()
  }catch(e){
    if(newPath)await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:newPath})}).catch(()=>{});
    alert('색상 파일 교체에 실패했습니다.\n'+e.message)
  }
}
async function deletePresetColorVariant(i,j){
  const x=presetItems[i],group=x&&presetColorGroupForPrimary(x.file);if(!group)return;
  if(group.variants.length<=1){alert('마지막 색상은 상품 삭제를 이용해 주세요.');return}
  const variant=group.variants[j];if(!variant||!confirm('"'+(variant.name||'색상')+'" 색상 파일을 삭제할까요?'))return;
  const oldPrimary=group.primaryFile;
  group.variants.splice(j,1);
  if(oldPrimary===variant.file){
    group.primaryFile=group.variants[0].file;
    copyPresetProductMeta(S,oldPrimary,group.primaryFile)
  }
  if(S.presetMeta)delete S.presetMeta[variant.file];
  S.presetOrder=(S.presetOrder||[]).filter(v=>v!==variant.file);
  await persistPresetColorGroups('색상을 삭제했습니다.');
  await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:variant.file})}).catch(()=>showToast('목록에서는 제거됐지만 파일 정리에 실패했습니다.','error'));
  await syncPresetAutoNames();
  presetColorOpenIds.add(group.id);
  await loadPresetItemsOnly()
}
async function ungroupPresetColors(i){
  const x=presetItems[i],group=x&&presetColorGroupForPrimary(x.file);if(!group)return;
  if(!confirm('색상 그룹을 해제할까요? 기존 파일은 삭제되지 않고 다시 개별 프리셋으로 표시됩니다.'))return;
  S.presetColorGroups=ensurePresetColorGroups().filter(g=>g.id!==group.id);
  presetColorOpenIds.delete(group.id);
  await persistPresetColorGroups('색상 그룹을 해제했습니다. 기존 파일은 그대로 유지됩니다.');
  await syncPresetAutoNames();
  renderPresetItems();updatePresetUploadAutoName()
}
async function deletePresetProduct(i){
  const x=presetItems[i];if(!x)return;
  const group=presetColorGroupForPrimary(x.file);
  const productMeta=JSON.parse(JSON.stringify(S?.presetMeta?.[x.file]||{}));
  const files=group?group.variants.map(v=>v.file):[x.file];
  if(!confirm('"'+(presetMetaFor(x).name||'프리셋')+'" 상품'+(files.length>1?'과 색상 '+files.length+'개':'')+'를 삭제할까요?'))return;
  const failed=[],deleted=[];
  for(const file of files){
    try{await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file})});deleted.push(file)}
    catch(e){failed.push(file)}
  }
  deleted.forEach(file=>{if(S.presetMeta)delete S.presetMeta[file]});
  S.presetOrder=(S.presetOrder||[]).filter(file=>!deleted.includes(file));
  if(group){
    if(failed.length){
      group.variants=group.variants.filter(v=>failed.includes(v.file));
      if(!failed.includes(group.primaryFile)){
        group.primaryFile=failed[0];
        if(!S.presetMeta||typeof S.presetMeta!=='object'||Array.isArray(S.presetMeta))S.presetMeta={};
        S.presetMeta[group.primaryFile]={...(S.presetMeta[group.primaryFile]||{}),...productMeta}
      }
    }else{
      S.presetColorGroups=ensurePresetColorGroups().filter(g=>g.id!==group.id)
    }
  }
  await persistPresetColorGroups(failed.length?'일부 파일만 삭제되었습니다.':'프리셋 상품을 삭제했습니다.');
  await loadPresetItemsOnly();
  if(failed.length)alert('일부 색상 파일 삭제에 실패했습니다. 실패한 파일은 상품에 남겨두었습니다.')
}
async function savePresetDetailInfo(i){
  const x=presetItems[i];if(!x)return;
  const description=document.querySelector('[data-preset-description="'+i+'"]')?.value||'';
  const price=Math.max(0,Number(document.querySelector('[data-preset-price="'+i+'"]')?.value||0));
  const priceVisible=document.querySelector('[data-preset-price-visible="'+i+'"]')?.checked===true;
  const priceNote=document.querySelector('[data-preset-price-note="'+i+'"]')?.value||'';
  const saved=await queueSettingsMutation(latest=>{
    if(!latest.presetMeta||typeof latest.presetMeta!=='object'||Array.isArray(latest.presetMeta))latest.presetMeta={};
    const prev=latest.presetMeta[x.file]||{};
    latest.presetMeta[x.file]={...prev,description,price,priceVisible,priceNote}
  });
  S.presetMeta=saved.presetMeta||S.presetMeta||{};
  renderPresetItems();
  showToast('프리셋 상세정보가 저장되었습니다.')
}
async function savePresetEditPolicy(i,key,value){
  const x=presetItems[i];if(!x)return;
  const policyKeys=['colorChangeAvailable','colorOnlyChangeAvailable','isNoEdit'];
  const saved=await queueSettingsMutation(latest=>{
    if(!latest.presetMeta||typeof latest.presetMeta!=='object'||Array.isArray(latest.presetMeta))latest.presetMeta={};
    const prev=latest.presetMeta[x.file]||{};
    const exclusive=value?Object.fromEntries(policyKeys.filter(k=>k!==key).map(k=>[k,false])):{};
    latest.presetMeta[x.file]={...prev,[key]:value,...exclusive}
  });
  S.presetMeta=saved.presetMeta||{};
  renderPresetItems();
  showToast('프리셋 수정 정책이 저장되었습니다.')
}
async function savePresetMetaField(i,key,value,exclusiveStatus){
  const x=presetItems[i];if(!x)return;
  const saved=await queueSettingsMutation(latest=>{
    if(!latest.presetMeta||typeof latest.presetMeta!=='object'||Array.isArray(latest.presetMeta))latest.presetMeta={};
    const prev=latest.presetMeta[x.file]||{};
    const extra=exclusiveStatus&&value?{isNew:false,isReserved:false}:{};
    latest.presetMeta[x.file]={...prev,[key]:value,...extra}
  });
  S.presetMeta=saved.presetMeta||{};
  renderPresetItems();
  showToast('프리셋 설정이 저장되었습니다.')
}

function portfolioAdminVisibleCategories(){
  const cats=(S?.portfolioCategories||[]).filter(c=>c&&!c.hiddenLegacy&&c.id!=='type-guide-assets');
  const seen=new Set(),out=[];
  cats.forEach(c=>{
    const key=logicalPortfolioCategory(c.id);
    if(seen.has(key))return;
    seen.add(key);
    out.push({id:key,label:c.label||c.id})
  });
  return out
}
function renderPortfolioAdminCategoryFilter(filteredCount){
  const select=$('portfolioAdminCategoryFilter'),count=$('portfolioAdminCategoryCount');
  if(!select)return;
  const cats=portfolioAdminVisibleCategories();
  const valid=portfolioAdminCategory==='all'||cats.some(c=>c.id===portfolioAdminCategory);
  if(!valid)portfolioAdminCategory='all';
  const signature=['all',...cats.map(c=>c.id+':'+c.label)].join('|');
  if(select.dataset.signature!==signature){
    select.innerHTML='<option value="all">전체 카테고리</option>'+cats.map(c=>'<option value="'+adminEsc(c.id)+'">'+adminEsc(c.label)+'</option>').join('');
    select.dataset.signature=signature
  }
  select.value=portfolioAdminCategory;
  select.onchange=()=>{
    portfolioAdminCategory=select.value||'all';
    portfolioAdminPage=1;
    renderItems()
  };
  if(count)count.textContent=Number(filteredCount||0).toLocaleString('ko-KR')+'개'
}
function portfolioAdminFilteredItems(){
  return items.map((x,i)=>({x,i})).filter(({x})=>portfolioAdminCategory==='all'||logicalPortfolioCategory(x.category,x)===portfolioAdminCategory)
}
function renderItems(){
  const bannerTypeOn=S?.bannerTypeEnabled!==false,profileTypeOn=S?.profileTypeEnabled!==false;
  const filtered=portfolioAdminFilteredItems();
  const totalPages=Math.max(1,Math.ceil(filtered.length/ADMIN_PAGE_SIZE));
  portfolioAdminPage=Math.min(Math.max(1,portfolioAdminPage),totalPages);
  const start=(portfolioAdminPage-1)*ADMIN_PAGE_SIZE;
  const pageItems=filtered.slice(start,start+ADMIN_PAGE_SIZE);
  renderPortfolioAdminCategoryFilter(filtered.length);
  $('items').innerHTML=pageItems.map(({x,i})=>{
    const logical=logicalPortfolioCategory(x.category,x);
    const isProfile=logical==='profile',isBanner=['top-banner','floating-banner','bottom-banner','bottom-split','bottom-three'].includes(x.category),meta=portfolioMetaFor(x),cat=(S.portfolioCategories||[]).find(c=>c.id===logical);
    return `<div class="item portfolio-admin-item">
      ${adminMediaImg(x.file,x.originalName||'')}
      <div class="portfolio-item-info">
        <strong title="${adminEsc(x.originalName)}">${adminEsc(x.originalName)}</strong>
        <div class="muted portfolio-item-category">${adminEsc(cat?.label||(isProfile?'움짤프사':x.category))}</div>
        <div class="portfolio-admin-meta">
          <label class="mini-toggle"><input type="checkbox" data-portfolio-enabled="${i}" ${meta.enabled?'checked':''}> 공개</label>
          ${isProfile&&profileTypeOn?'<label class="portfolio-classification-field">A/B<select data-portfolio-profile-type="'+i+'"><option value="A" '+(meta.profileType!=='B'?'selected':'')+'>A · '+adminEsc(ensureProfileTypeGuide().A.title||'기본')+'</option><option value="B" '+(meta.profileType==='B'?'selected':'')+'>B · '+adminEsc(ensureProfileTypeGuide().B.title||'심플')+'</option></select></label>':''}
          ${isBanner&&bannerTypeOn?'<label class="portfolio-classification-field">TYPE<select data-portfolio-banner-type="'+i+'"><option value="A" '+(meta.bannerType==='A'?'selected':'')+'>TYPE A</option><option value="B" '+(meta.bannerType!=='A'?'selected':'')+'>TYPE B</option></select></label>':''}
        </div>
      </div>
      <div class="item-actions">
        <button class="ghost admin-compact" data-replace-portfolio="${i}">파일 수정</button>
        <button class="danger admin-compact" data-delete="${encodeURIComponent(x.file)}">삭제</button>
      </div>
    </div>`
  }).join('');
  bindAdminPagination('itemsPagination','portfolio',portfolioAdminPage,totalPages);
  document.querySelectorAll('[data-replace-portfolio]').forEach(b=>b.onclick=()=>replaceMediaFile('portfolio',+b.dataset.replacePortfolio));
  document.querySelectorAll('[data-portfolio-enabled]').forEach(el=>el.onchange=()=>savePortfolioMeta(+el.dataset.portfolioEnabled,{enabled:el.checked}));
  document.querySelectorAll('[data-portfolio-profile-type]').forEach(el=>el.onchange=()=>savePortfolioMeta(+el.dataset.portfolioProfileType,{profileType:el.value}));
  document.querySelectorAll('[data-portfolio-banner-type]').forEach(el=>el.onchange=()=>savePortfolioMeta(+el.dataset.portfolioBannerType,{bannerType:el.value}));
  document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=async()=>{if(!confirm('이 작업물을 삭제할까요?'))return;const file=decodeURIComponent(b.dataset.delete);S.portfolioOrder=(S.portfolioOrder||[]).filter(x=>x!==file);await api('/api/admin/delete',{method:'POST',body:JSON.stringify({file})});await queueSettingsMutation(latest=>{latest.portfolioOrder=(latest.portfolioOrder||[]).filter(x=>x!==file);if(latest.portfolioMeta&&typeof latest.portfolioMeta==='object')delete latest.portfolioMeta[file]}).catch(()=>{});loadItems()});
  manageAdminGifs($('items'))
}
async function savePortfolioMeta(i,patch){
  const x=items[i];if(!x)return;
  const saved=await queueSettingsMutation(latest=>{
    if(!latest.portfolioMeta||typeof latest.portfolioMeta!=='object'||Array.isArray(latest.portfolioMeta))latest.portfolioMeta={};
    latest.portfolioMeta[x.file]={...(latest.portfolioMeta[x.file]||{}),...patch}
  });
  S.portfolioMeta=saved.portfolioMeta||{};
  showToast('작업물 설정이 저장되었습니다.')
}
async function uploadFiles(kind){
  const isPreset=kind==='preset',fileInput=isPreset?$('presetFiles'):$('files'),cat=isPreset?$('presetUploadCat').value:$('uploadCat').value,status=$(isPreset?'presetUploadStatus':'uploadStatus'),files=[...fileInput.files];
  if(!files.length)return;
  try{
    if(isPreset){
      const name=nextPresetAutoName(cat);
      if(files.length>1)throw new Error('프리셋은 이미지 1장만 선택해 주세요.');
      const isNoEdit=!!$('presetUploadNoEdit')?.checked;
      const isReservable=!!$('presetUploadReservable')?.checked;
      const file=files[0],presetCat=(S.presetCategories||[]).find(x=>x.id===cat)||{};
      validatePresetUploadFile(file);await validateCategoryImageSize(file,presetCat);
      status.textContent='프리셋 이미지 업로드 중…';
      const d=await uploadMediaWithRetry('/api/admin/preset-upload',cat,file,status);
      const path=String(d.path||'');if(!path)throw new Error('업로드된 파일 경로를 확인하지 못했습니다.');
      try{
        const saved=await queueSettingsMutation(latest=>{
          if(!latest.presetMeta||typeof latest.presetMeta!=='object'||Array.isArray(latest.presetMeta))latest.presetMeta={};
          latest.presetMeta[path]={...(latest.presetMeta[path]||{}),name,enabled:true,isNew:false,isReserved:false,isReservable,isNoEdit,colorChangeAvailable:false,colorOnlyChangeAvailable:false,showcaseKind:'preset',featured:false};
          const order=Array.isArray(latest.presetOrder)?latest.presetOrder.filter(v=>v!==path):[];
          order.push(path);latest.presetOrder=order;
          delete latest.presetColorMeta
        });
        S.presetMeta=saved.presetMeta||{};S.presetOrder=saved.presetOrder||S.presetOrder||[];
        if($('presetUploadNoEdit'))$('presetUploadNoEdit').checked=false;if($('presetUploadReservable'))$('presetUploadReservable').checked=false;fileInput.value='';status.textContent='프리셋이 등록되었습니다.';
        await loadPresetItemsOnly();showToast('프리셋이 등록되었습니다.');return
      }catch(e){
        await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:path})}).catch(()=>{});
        throw e
      }
    }

    const uploadedPaths=[];
    const portfolioCat=(S.portfolioCategories||[]).find(x=>x.id===cat)||{};
    for(let i=0;i<files.length;i++){
      status.textContent=`${i+1}/${files.length} 업로드 중…`;
      await validateCategoryImageSize(files[i],portfolioCat);
      const d=await uploadMediaWithRetry('/api/admin/upload',cat,files[i],status);
      if(d.path)uploadedPaths.push(String(d.path))
    }
    if(uploadedPaths.length){
      const classification=$('portfolioUploadBannerType'),selectedType=classification?.value||'';
      const isProfileUpload=logicalPortfolioCategory(cat)==='profile',isBannerUpload=['top-banner','floating-banner','bottom-banner','bottom-split','bottom-three'].includes(cat);
      let classificationPatch={};
      if(isProfileUpload&&S?.profileTypeEnabled!==false)classificationPatch={profileType:['A','B'].includes(selectedType)?selectedType:'A'};
      else if(isBannerUpload&&S?.bannerTypeEnabled!==false)classificationPatch={bannerType:['A','B'].includes(selectedType)?selectedType:'B'};
      const saved=await queueSettingsMutation(latest=>{
        const current=Array.isArray(latest.portfolioOrder)?latest.portfolioOrder:[],fresh=[...uploadedPaths].reverse(),newSet=new Set(fresh);
        latest.portfolioOrder=[...fresh,...current.filter(v=>!newSet.has(v))];
        if(!latest.portfolioMeta||typeof latest.portfolioMeta!=='object'||Array.isArray(latest.portfolioMeta))latest.portfolioMeta={};
        uploadedPaths.forEach(path=>{latest.portfolioMeta[path]={...(latest.portfolioMeta[path]||{}),enabled:true,...classificationPatch}})
      });
      S.portfolioOrder=saved.portfolioOrder||S.portfolioOrder||[];
      S.portfolioMeta=saved.portfolioMeta||S.portfolioMeta||{}
    }
    status.textContent='업로드가 완료되었습니다.';fileInput.value='';portfolioAdminPage=1;await loadItems();showToast('업로드되었습니다.')
  }catch(e){status.textContent=e.message;alert('업로드에 실패했습니다.\n'+e.message)}
}


/* Product-based fixed templates. Files continue to use the existing secure preset
   upload API, while product grouping/options live in settings.fixedProducts. */
const fixedProductOpenIds=new Set();
function makeFixedId(prefix='fixed'){
  return prefix+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8)
}
function defaultFixedCategories(){
 return [
  {id:'profile',label:'움짤프사',enabled:true},
  {id:'top-banner',label:'상단배너',enabled:true},
  {id:'floating-banner',label:'플로팅배너',enabled:true},
  {id:'bottom-banner',label:'하단배너 일반',enabled:true},
  {id:'bottom-split',label:'하단배너 분할',enabled:true},
  {id:'fixed-four-cut',label:'인생네컷',enabled:true}
 ]
}
function ensureFixedCategories(){
 if(!Array.isArray(S.fixedCategories))S.fixedCategories=defaultFixedCategories();
 const defaults=defaultFixedCategories();
 defaults.forEach(d=>{if(!S.fixedCategories.some(c=>c.id===d.id))S.fixedCategories.push({...d})});
 return S.fixedCategories
}
function fixedCategoryKind(c){
 const id=String(c?.id||''),label=String(c?.label||'').replace(/\s/g,'');
 if(/^profile(?:-|$)/.test(id)||label.includes('움짤프사'))return'profile';
 if(id==='top-banner'||label.includes('상단배너'))return'top-banner';
 if(id==='floating-banner'||label.includes('플로팅'))return'floating-banner';
 if(id==='bottom-banner'||label.includes('하단배너일반'))return'bottom-banner';
 if(id==='bottom-split'||label.includes('하단배너분할'))return'bottom-split';
 if(/four-cut|4cut/.test(id)||label.includes('인생네컷'))return'four-cut';
 return id||'custom'
}
function fixedCategoryById(id){return ensureFixedCategories().find(c=>c.id===id)}
function fixedLogicalCategoryFromStorage(id){
 const raw=String(id||'');
 if(!raw.startsWith('fixed-store-'))return raw;
 const kind=raw.slice('fixed-store-'.length);
 const found=ensureFixedCategories().find(c=>fixedCategoryKind(c)===kind);
 return found?.id||kind
}
function fixedStorageCategoryId(logicalId){
 const cat=fixedCategoryById(logicalId)||{id:logicalId,label:logicalId},kind=fixedCategoryKind(cat);
 return 'fixed-store-'+String(kind||logicalId||'custom').replace(/[^a-zA-Z0-9_-]/g,'-')
}
function portfolioCategoryForFixedAdmin(c){
 const list=Array.isArray(S.portfolioCategories)?S.portfolioCategories:[],kind=fixedCategoryKind(c);
 return list.find(x=>x.id===c.id)||list.find(x=>fixedCategoryKind(x)===kind)||null
}
function fixedInheritedColumns(c){
 const p=portfolioCategoryForFixedAdmin(c);
 return {pc:Math.max(1,Number(p?.pcColumns||4)),mobile:Math.max(1,Number(p?.mobileColumns||2))}
}
function syncFixedUploadCategories(target){
 const cats=Array.isArray(target.fixedCategories)?target.fixedCategories:[];
 if(!Array.isArray(target.presetCategories))target.presetCategories=[];
 cats.forEach(c=>{
  if(!c?.id)return;
  const storageId='fixed-store-'+String(fixedCategoryKind(c)||c.id).replace(/[^a-zA-Z0-9_-]/g,'-');
  const found=target.presetCategories.find(p=>p.id===storageId);
  const next={id:storageId,label:'고정틀 저장 · '+String(c.label||c.id),enabled:false,hiddenLegacy:true,displayWidth:200,displayHeight:200,strictSize:false,formats:['gif','png','jpeg','webp']};
  if(found)Object.assign(found,next);else target.presetCategories.push(next)
 })
}
function normalizeFixedOption(x){
 return {
  id:String(x?.id||makeFixedId('opt')),
  label:String(x?.label||''),
  detail:String(x?.detail||''),
  choices:Array.isArray(x?.choices)?x.choices.map(v=>String(v)).filter(Boolean):[]
 }
}
function normalizeFixedPreview(x){
 return {
  id:String(x?.id||makeFixedId('preview')),
  file:String(x?.file||''),
  category:fixedLogicalCategoryFromStorage(String(x?.category||'profile')),
  name:String(x?.name||''),
  description:String(x?.description||''),
  enabled:x?.enabled!==false
 }
}
function normalizeInquiryField(x){
 return {
  id:String(x?.id||('field-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7))),
  label:String(x?.label||'새 입력 항목'),
  type:['text','textarea','radio','multi','number'].includes(String(x?.type||''))?String(x.type):'text',
  required:x?.required===true,
  enabled:x?.enabled!==false,
  wide:x?.wide===true,
  placeholder:String(x?.placeholder||''),
  help:String(x?.help||''),
  conditionKey:String(x?.conditionKey||''),
  conditionValue:String(x?.conditionValue||''),
  options:Array.isArray(x?.options)?x.options.map(v=>typeof v==='object'?String(v.value??v.label??''):String(v)).filter(Boolean):[]
 }
}
function normalizeFixedProduct(x){
 return {
  id:String(x?.id||makeFixedId('product')),
  name:String(x?.name||'새 고정틀'),
  description:String(x?.description||''),
  enabled:x?.enabled!==false,
  pcColumns:Math.max(1,Math.min(8,Number(x?.pcColumns||5))),
  mobileColumns:Math.max(1,Math.min(4,Number(x?.mobileColumns||2))),
  showPreviewNames:x?.showPreviewNames!==false,
  changeableOptions:(Array.isArray(x?.changeableOptions)?x.changeableOptions:[]).map(normalizeFixedOption),
  fixedOptions:(Array.isArray(x?.fixedOptions)?x.fixedOptions:[]).map(normalizeFixedOption),
  note:String(x?.note||x?.changeableOptions?.[0]?.label||x?.fixedOptions?.[0]?.label||''),
  price:Math.max(0,Number(x?.price||0)),
  priceVisible:x?.priceVisible!==false,
  priceNote:String(x?.priceNote||''),
  priceScope:String(x?.priceScope||''),
  inquiryFields:(Array.isArray(x?.inquiryFields)?x.inquiryFields:[]).map(normalizeInquiryField),
  previews:(Array.isArray(x?.previews)?x.previews:[]).map(normalizeFixedPreview).filter(v=>v.file)
 }
}
function ensureFixedProducts(){
 if(!Array.isArray(S.fixedProducts))S.fixedProducts=[];
 S.fixedProducts=S.fixedProducts.map(normalizeFixedProduct);
 return S.fixedProducts
}
function fixedProductById(id){return ensureFixedProducts().find(x=>x.id===id)}
function fixedCategoryOptions(selected=''){
 return ensureFixedCategories().filter(c=>c.enabled!==false).map(c=>'<option value="'+adminEsc(c.id)+'" '+(c.id===selected?'selected':'')+'>'+adminEsc(c.label||c.id)+'</option>').join('')
}
function collectFixedAdmin(){
 if(!$('fixedEnabled'))return;
 S.fixedEnabled=$('fixedEnabled').checked;
 const title=$('fixedTitle'),notice=$('fixedNotice');
 if(title)S.fixedTitle=title.value;
 if(notice)S.fixedNotice=notice.value;
 ensureFixedCategories().forEach((c,i)=>{
  const label=document.querySelector('[data-fixed-cat-name="'+i+'"]');
  const enabled=document.querySelector('[data-fixed-cat-enabled="'+i+'"]');
  if(label)c.label=label.value.trim()||c.label;
  if(enabled)c.enabled=enabled.checked
 });
 syncFixedUploadCategories(S)
}
function collectFixedProductFromDom(i){
 const p=ensureFixedProducts()[i];if(!p)return null;
 const q=sel=>document.querySelector(sel);
 const val=(key,fallback='')=>q('[data-fp-'+key+'="'+i+'"]')?.value??fallback;
 p.name=String(val('name',p.name)).trim()||'새 고정틀';
 p.description=String(val('description',p.description));
 const enabledInput=q('[data-fp-enabled-summary="'+i+'"]')||q('[data-fp-enabled="'+i+'"]');
 if(enabledInput)p.enabled=enabledInput.checked;
 p.pcColumns=Math.max(1,Math.min(8,Number(val('pc',p.pcColumns)||5)));
 p.mobileColumns=Math.max(1,Math.min(4,Number(val('mobile',p.mobileColumns)||2)));
 p.showPreviewNames=q('[data-fp-show-names="'+i+'"]')?.checked!==false;
 p.note=String(val('note',p.note)).trim();
 p.price=Math.max(0,Number(val('price',p.price)||0));
 p.priceVisible=q('[data-fp-price-visible="'+i+'"]')?.checked!==false;
 p.priceNote=String(val('price-note',p.priceNote));
 p.priceScope=String(val('price-scope',p.priceScope));
 p.inquiryFields=(p.inquiryFields||[]).map((field,j)=>{
   const label=q('[data-fp-inquiry-label="'+i+':'+j+'"]');
   const type=q('[data-fp-inquiry-type="'+i+':'+j+'"]');
   const placeholder=q('[data-fp-inquiry-placeholder="'+i+':'+j+'"]');
   const help=q('[data-fp-inquiry-help="'+i+':'+j+'"]');
   const options=q('[data-fp-inquiry-options="'+i+':'+j+'"]');
   const required=q('[data-fp-inquiry-required="'+i+':'+j+'"]');
   const enabled=q('[data-fp-inquiry-enabled="'+i+':'+j+'"]');
   const wide=q('[data-fp-inquiry-wide="'+i+':'+j+'"]');
   return normalizeInquiryField({...field,
     label:label?label.value:field.label,
     type:type?type.value:field.type,
     placeholder:placeholder?placeholder.value:field.placeholder,
     help:help?help.value:field.help,
     options:options?options.value.split(',').map(v=>v.trim()).filter(Boolean):field.options,
     required:required?required.checked:field.required,
     enabled:enabled?enabled.checked:field.enabled,
     wide:wide?wide.checked:field.wide
   })
 });
 p.previews.forEach((v,j)=>{
   const name=q('[data-fp-preview-name="'+i+':'+j+'"]');
   const cat=q('[data-fp-preview-cat="'+i+':'+j+'"]');
   const description=q('[data-fp-preview-description="'+i+':'+j+'"]');
   const enabled=q('[data-fp-preview-enabled="'+i+':'+j+'"]');
   if(name)v.name=name.value;
   if(cat)v.category=cat.value;
   if(description)v.description=description.value;
   if(enabled)v.enabled=enabled.checked
 });
 return p
}
function renderFixedCats(){
 const cats=ensureFixedCategories();
 const root=$('fixedCats');if(!root)return;
 root.innerHTML=cats.map((c,i)=>{
  const inherited=fixedInheritedColumns(c);
  return '<div class="cat-row seasonal-fixed-cat-row">'+
   '<label>종류 이름<input data-fixed-cat-name="'+i+'" value="'+adminEsc(c.label)+'"></label>'+
   '<span class="muted">ID: '+adminEsc(c.id)+'</span>'+
   '<span class="muted">포트폴리오 기준 · PC '+inherited.pc+' / 모바일 '+inherited.mobile+'</span>'+
   '<label class="mini-toggle"><input type="checkbox" data-fixed-cat-enabled="'+i+'" '+(c.enabled!==false?'checked':'')+'> 사용</label>'+
   '<button type="button" class="ghost cat-order-button" data-fixed-cat-move="'+i+'" data-dir="-1" '+(i===0?'disabled':'')+'>↑</button>'+
   '<button type="button" class="ghost cat-order-button" data-fixed-cat-move="'+i+'" data-dir="1" '+(i===cats.length-1?'disabled':'')+'>↓</button>'+
   '<button type="button" class="danger admin-compact" data-fixed-cat-delete="'+i+'">삭제</button></div>'
 }).join('');
 root.querySelectorAll('[data-fixed-cat-move]').forEach(b=>b.onclick=()=>{
  collectFixedAdmin();const i=+b.dataset.fixedCatMove,j=i+Number(b.dataset.dir);if(j<0||j>=cats.length)return;
  [cats[i],cats[j]]=[cats[j],cats[i]];renderFixedCats();renderFixedItems()
 });
 root.querySelectorAll('[data-fixed-cat-delete]').forEach(b=>b.onclick=()=>{
  collectFixedAdmin();const i=+b.dataset.fixedCatDelete,id=cats[i]?.id;
  if(ensureFixedProducts().some(p=>p.previews.some(v=>v.category===id))){alert('이 디자인 종류를 사용하는 고정틀 미리보기가 있습니다. 먼저 다른 종류로 변경해 주세요.');return}
  cats.splice(i,1);renderFixedCats();renderFixedItems()
 })
}
function renderFixedAdmin(){
 if(!$('fixedEnabled'))return;
 $('fixedEnabled').checked=S.fixedEnabled!==false;
 $('fixedTitle').value=S.fixedTitle||'고정틀';
 $('fixedNotice').value=S.fixedNotice||'';
 ensureFixedProducts();
 renderFixedCats();renderFixedItems()
}
async function saveFixedSettings(){
 collectFixedAdmin();
 const saved=await queueSettingsMutation(latest=>{
  latest.fixedEnabled=S.fixedEnabled;
  latest.fixedTitle=S.fixedTitle;
  latest.fixedNotice=S.fixedNotice;
  latest.fixedCategories=JSON.parse(JSON.stringify(S.fixedCategories||[]));
  syncFixedUploadCategories(latest);
  delete latest.fixedHolidayNotice;delete latest.fixedSalesNotice;delete latest.fixedNoEditNotice;
  delete latest.fixedPcColumns;delete latest.fixedMobileColumns
 });
 S.fixedEnabled=saved.fixedEnabled!==false;S.fixedTitle=saved.fixedTitle||'고정틀';S.fixedNotice=saved.fixedNotice||'';
 S.fixedCategories=saved.fixedCategories||S.fixedCategories;S.presetCategories=saved.presetCategories||S.presetCategories;
 renderFixedCats();showToast('고정틀 기본 설정이 저장되었습니다.')
}
function fixedOptionEditorHtml(kind,o,i,j){
 const title=kind==='change'?'변경 가능 항목':'변경 불가 항목';
 return '<div class="fixed-option-editor-row">'+
  '<label>'+title+'<input data-fp-opt-label="'+kind+':'+i+':'+j+'" value="'+adminEsc(o.label)+'" placeholder="'+(kind==='change'?'예: 가운데 문양 변경':'예: 기본 레이아웃 변경')+'"></label>'+
  '<label>상세 안내<input data-fp-opt-detail="'+kind+':'+i+':'+j+'" value="'+adminEsc(o.detail)+'" placeholder="선택사항"></label>'+
  '<label class="wide">선택지 · 쉼표로 구분<input data-fp-opt-choices="'+kind+':'+i+':'+j+'" value="'+adminEsc((o.choices||[]).join(', '))+'" placeholder="예: 하트, 네모, 원, 클로버, 별, 꽃"></label>'+
  '<button type="button" class="danger admin-compact" data-fp-opt-delete="'+kind+':'+i+':'+j+'">삭제</button>'+
 '</div>'
}
function fixedPreviewAdminHtml(v,i,j){
 const cat=fixedCategoryById(v.category),kind=fixedCategoryKind(cat||{id:v.category,label:v.category});
 return '<div class="fixed-preview-admin-row">'+
  '<div class="fixed-preview-admin-thumb fixed-preview-'+adminEsc(kind)+'">'+adminMediaImg(v.file,v.name||'')+'</div>'+
  '<div class="fixed-preview-admin-fields">'+
   '<label>디자인 종류<select data-fp-preview-cat="'+i+':'+j+'">'+fixedCategoryOptions(v.category)+'</select></label>'+
   '<label>미리보기 이름<input data-fp-preview-name="'+i+':'+j+'" value="'+adminEsc(v.name||'')+'" placeholder="예: 디자인 01"></label>'+
   '<label class="fixed-preview-description-field">짧은 설명<input data-fp-preview-description="'+i+':'+j+'" value="'+adminEsc(v.description||'')+'" placeholder="선택사항"></label>'+
   '<label class="mini-toggle"><input type="checkbox" data-fp-preview-enabled="'+i+':'+j+'" '+(v.enabled!==false?'checked':'')+'> 표시</label>'+
  '</div>'+
  '<div class="fixed-preview-admin-actions">'+
   '<button type="button" class="ghost cat-order-button" data-fp-preview-move="'+i+':'+j+'" data-dir="-1" '+(j===0?'disabled':'')+'>↑</button>'+
   '<button type="button" class="ghost cat-order-button" data-fp-preview-move="'+i+':'+j+'" data-dir="1" '+(j===ensureFixedProducts()[i].previews.length-1?'disabled':'')+'>↓</button>'+
   '<button type="button" class="ghost admin-compact" data-fp-preview-replace="'+i+':'+j+'">교체</button>'+
   '<button type="button" class="danger admin-compact" data-fp-preview-delete="'+i+':'+j+'">삭제</button>'+
  '</div>'+
 '</div>'
}
function fixedInquiryFieldAdminHtml(field,i,j){
 const options=(field.options||[]).join(', ');
 return '<div class="fixed-inquiry-field-admin-row">'+
  '<label>항목명<input data-fp-inquiry-label="'+i+':'+j+'" value="'+adminEsc(field.label)+'"></label>'+
  '<label>입력 방식<select data-fp-inquiry-type="'+i+':'+j+'">'+
   [['text','한 줄 텍스트'],['textarea','여러 줄 텍스트'],['radio','단일 선택'],['multi','다중 선택'],['number','숫자 입력']].map(([v,l])=>'<option value="'+v+'" '+(field.type===v?'selected':'')+'>'+l+'</option>').join('')+
  '</select></label>'+
  '<label>플레이스홀더<input data-fp-inquiry-placeholder="'+i+':'+j+'" value="'+adminEsc(field.placeholder||'')+'"></label>'+
  '<label>안내 문구<input data-fp-inquiry-help="'+i+':'+j+'" value="'+adminEsc(field.help||'')+'" placeholder="항목 아래 도움말"></label>'+
  '<label class="wide">선택지 · 쉼표로 구분<input data-fp-inquiry-options="'+i+':'+j+'" value="'+adminEsc(options)+'" placeholder="O, X 또는 선택지 입력"></label>'+
  '<div class="fixed-inquiry-field-flags">'+
   '<label class="mini-toggle"><input type="checkbox" data-fp-inquiry-required="'+i+':'+j+'" '+(field.required?'checked':'')+'> 필수</label>'+
   '<label class="mini-toggle"><input type="checkbox" data-fp-inquiry-enabled="'+i+':'+j+'" '+(field.enabled!==false?'checked':'')+'> 공개</label>'+
   '<label class="mini-toggle"><input type="checkbox" data-fp-inquiry-wide="'+i+':'+j+'" '+(field.wide?'checked':'')+'> 전체 너비</label>'+
  '</div>'+
  '<div class="fixed-inquiry-field-actions">'+
   '<button type="button" class="ghost cat-order-button" data-fp-inquiry-move="'+i+':'+j+'" data-dir="-1" '+(j===0?'disabled':'')+'>↑</button>'+
   '<button type="button" class="ghost cat-order-button" data-fp-inquiry-move="'+i+':'+j+'" data-dir="1" '+(j===(p=>p)(ensureFixedProducts()[i]?.inquiryFields||[]).length-1?'disabled':'')+'>↓</button>'+
   '<button type="button" class="danger admin-compact" data-fp-inquiry-delete="'+i+':'+j+'">삭제</button>'+
  '</div>'+
 '</div>'
}
function fixedProductAdminCard(p,i){
 const open=fixedProductOpenIds.has(p.id),first=p.previews.find(v=>v.enabled!==false)||p.previews[0];
 const price=p.price>0?p.price.toLocaleString('ko-KR')+'원':'가격 문의';
 return '<article class="fixed-product-admin-card" data-fixed-product-id="'+adminEsc(p.id)+'">'+
  '<div class="fixed-product-admin-summary">'+
   '<div class="fixed-product-summary-thumb">'+(first?adminMediaImg(first.file,first.name||''):'<span>미리보기 없음</span>')+'</div>'+
   '<div class="fixed-product-summary-copy"><strong>'+adminEsc(p.name||'새 고정틀')+'</strong><span>미리보기 '+p.previews.length+'개 · '+(p.priceVisible?adminEsc(price):'가격 비공개')+'</span></div>'+
   '<label class="mini-toggle fixed-product-summary-enabled"><input type="checkbox" data-fp-enabled-summary="'+i+'" '+(p.enabled!==false?'checked':'')+'> 공개</label>'+
   '<div class="fixed-product-summary-actions"><button type="button" class="ghost cat-order-button" data-fp-product-move="'+i+'" data-dir="-1" '+(i===0?'disabled':'')+'>↑</button><button type="button" class="ghost cat-order-button" data-fp-product-move="'+i+'" data-dir="1" '+(i===ensureFixedProducts().length-1?'disabled':'')+'>↓</button><button type="button" class="ghost admin-compact" data-fp-edit="'+i+'">'+(open?'닫기':'편집')+'</button><button type="button" class="danger admin-compact" data-fp-delete="'+i+'">삭제</button></div>'+
  '</div>'+
  '<div class="fixed-product-editor" '+(open?'':'hidden')+'>'+
   '<div class="fields fixed-product-fields">'+
    '<label>상품명<input data-fp-name="'+i+'" value="'+adminEsc(p.name)+'"></label>'+

    '<label class="wide">디자인 소개<textarea data-fp-description="'+i+'" rows="2" placeholder="짧은 한두 줄 소개">'+adminEsc(p.description)+'</textarea></label>'+
    '<label>PC 한 줄 이미지 개수<input data-fp-pc="'+i+'" type="number" min="1" max="8" value="'+p.pcColumns+'"></label>'+
    '<label>모바일 한 줄 이미지 개수<input data-fp-mobile="'+i+'" type="number" min="1" max="4" value="'+p.mobileColumns+'"></label>'+
    '<label class="mini-toggle"><input type="checkbox" data-fp-show-names="'+i+'" '+(p.showPreviewNames?'checked':'')+'> 이미지별 이름 표시</label>'+
   '</div>'+
   '<div class="fixed-product-subsection"><div class="head"><div><h5>디자인 미리보기</h5><p class="muted">GIF·PNG·JPG·WEBP · 여러 파일을 한 번에 추가할 수 있습니다.</p></div></div>'+
    '<div class="fixed-product-upload-row"><select data-fp-upload-cat="'+i+'">'+fixedCategoryOptions(p.previews[0]?.category||'profile')+'</select><input data-fp-files="'+i+'" type="file" multiple accept=".gif,.png,.jpg,.jpeg,.webp,image/gif,image/png,image/jpeg,image/webp"><button type="button" class="primary-button admin-compact" data-fp-upload="'+i+'">미리보기 추가</button></div>'+
    '<p class="status" data-fp-upload-status="'+i+'"></p>'+
    '<div class="fixed-preview-admin-list">'+(p.previews.length?p.previews.map((v,j)=>fixedPreviewAdminHtml(v,i,j)).join(''):'<p class="muted">등록된 미리보기가 없습니다.</p>')+'</div>'+
   '</div>'+
   '<div class="fixed-product-subsection fixed-product-bottom-copy-admin"><div class="head"><div><h5>하단 안내 문구</h5><p class="muted">고정틀 카드 하단 중앙에 한 문장으로 표시됩니다.</p></div></div><input data-fp-note="'+i+'" value="'+adminEsc(p.note)+'" placeholder="예: 배경 디자인 외의 모든 부분은 자유롭게 변경하실 수 있습니다"></div>'+
   '<div class="fixed-product-subsection fixed-inquiry-fields-admin"><div class="head"><div><h5>문의 양식 입력 항목</h5><p class="muted">이 상품을 선택했을 때만 공개 문의 양식에 표시됩니다. 상품명 대신 고유 ID로 연결됩니다.</p></div><button type="button" class="ghost admin-compact" data-fp-inquiry-add="'+i+'">+ 입력 항목 추가</button></div>'+
    '<div class="fixed-inquiry-fields-admin-list">'+((p.inquiryFields||[]).length?(p.inquiryFields||[]).map((field,j)=>fixedInquiryFieldAdminHtml(field,i,j)).join(''):'<p class="muted">등록된 문의 입력 항목이 없습니다.</p>')+'</div></div>'+
   '<div class="fields fixed-product-price-fields">'+
    '<label>상품 가격<input data-fp-price="'+i+'" type="number" min="0" step="100" value="'+p.price+'"></label>'+
    '<label class="mini-toggle"><input type="checkbox" data-fp-price-visible="'+i+'" '+(p.priceVisible?'checked':'')+'> 가격 공개</label>'+
    '<label class="wide">가격 기준 안내<input data-fp-price-scope="'+i+'" value="'+adminEsc(p.priceScope)+'" placeholder="예: 미리보기 중 디자인 1개 선택 기준"></label>'+
    '<label class="wide">가격 추가 안내<input data-fp-price-note="'+i+'" value="'+adminEsc(p.priceNote)+'" placeholder="선택사항"></label>'+

   '</div>'+
   '<div class="fixed-product-editor-actions"><button type="button" class="primary-button" data-fp-save="'+i+'">상품 저장</button></div>'+
  '</div>'+
 '</article>'
}
function bindFixedProductAdminEvents(){
 const root=$('fixedItems');if(!root)return;
 root.querySelectorAll('[data-fp-edit]').forEach(b=>b.onclick=()=>{const i=+b.dataset.fpEdit,p=ensureFixedProducts()[i];if(!p)return;collectFixedProductFromDom(i);if(fixedProductOpenIds.has(p.id))fixedProductOpenIds.delete(p.id);else fixedProductOpenIds.add(p.id);renderFixedItems()});
 root.querySelectorAll('[data-fp-enabled-summary]').forEach(e=>e.onchange=async()=>{const i=+e.dataset.fpEnabledSummary,p=ensureFixedProducts()[i];if(!p)return;p.enabled=e.checked;await saveFixedProduct(i,true)});
 root.querySelectorAll('[data-fp-product-move]').forEach(b=>b.onclick=()=>moveFixedProduct(+b.dataset.fpProductMove,Number(b.dataset.dir)));
 root.querySelectorAll('[data-fp-delete]').forEach(b=>b.onclick=()=>deleteFixedProduct(+b.dataset.fpDelete));
 root.querySelectorAll('[data-fp-save]').forEach(b=>b.onclick=()=>saveFixedProduct(+b.dataset.fpSave));
 root.querySelectorAll('[data-fp-upload]').forEach(b=>b.onclick=()=>uploadFixedProductPreviews(+b.dataset.fpUpload));
 root.querySelectorAll('[data-fp-preview-move]').forEach(b=>{const [i,j]=b.dataset.fpPreviewMove.split(':').map(Number);b.onclick=()=>moveFixedPreview(i,j,Number(b.dataset.dir))});
 root.querySelectorAll('[data-fp-preview-replace]').forEach(b=>{const [i,j]=b.dataset.fpPreviewReplace.split(':').map(Number);b.onclick=()=>replaceFixedProductPreview(i,j)});
 root.querySelectorAll('[data-fp-preview-delete]').forEach(b=>{const [i,j]=b.dataset.fpPreviewDelete.split(':').map(Number);b.onclick=()=>deleteFixedProductPreview(i,j)});
 root.querySelectorAll('[data-fp-inquiry-add]').forEach(b=>b.onclick=()=>{
   const i=Number(b.dataset.fpInquiryAdd),p=ensureFixedProducts()[i];if(!p)return;
   collectFixedProductFromDom(i);p.inquiryFields.push(normalizeInquiryField({label:'새 입력 항목',type:'text',enabled:true}));renderFixedItems()
 });
 root.querySelectorAll('[data-fp-inquiry-move]').forEach(b=>b.onclick=()=>{
   const [i,j]=b.dataset.fpInquiryMove.split(':').map(Number),p=ensureFixedProducts()[i];if(!p)return;
   collectFixedProductFromDom(i);const k=j+Number(b.dataset.dir);if(k<0||k>=p.inquiryFields.length)return;
   [p.inquiryFields[j],p.inquiryFields[k]]=[p.inquiryFields[k],p.inquiryFields[j]];renderFixedItems()
 });
 root.querySelectorAll('[data-fp-inquiry-delete]').forEach(b=>b.onclick=()=>{
   const [i,j]=b.dataset.fpInquiryDelete.split(':').map(Number),p=ensureFixedProducts()[i];if(!p)return;
   collectFixedProductFromDom(i);p.inquiryFields.splice(j,1);renderFixedItems()
 });
}
function renderFixedItems(){
 const root=$('fixedItems');if(!root)return;
 const products=ensureFixedProducts(),totalPages=Math.max(1,Math.ceil(products.length/ADMIN_PAGE_SIZE));
 fixedAdminPage=Math.max(1,Math.min(totalPages,fixedAdminPage));
 const start=(fixedAdminPage-1)*ADMIN_PAGE_SIZE;
 root.innerHTML=products.slice(start,start+ADMIN_PAGE_SIZE).map((p,local)=>fixedProductAdminCard(p,start+local)).join('')||'<p class="muted">등록된 고정틀 상품이 없습니다. + 고정틀 추가로 새 상품을 만들어 주세요.</p>';
 bindAdminPagination('fixedItemsPagination','fixed',fixedAdminPage,totalPages);
 bindFixedProductAdminEvents();
 manageAdminGifs(root)
}
function syncFixedPresetOrderFromProducts(target,products){
 const ordered=(Array.isArray(products)?products:[]).flatMap(p=>(Array.isArray(p?.previews)?p.previews:[]).filter(v=>v&&v.file).map(v=>String(v.file)));
 if(!ordered.length)return;
 const orderedSet=new Set(ordered),existing=Array.isArray(target?.presetOrder)?target.presetOrder.map(String):[];
 const next=[];let inserted=false;
 existing.forEach(file=>{
  if(orderedSet.has(file)){
   if(!inserted){next.push(...ordered);inserted=true}
   return
  }
  next.push(file)
 });
 if(!inserted)next.push(...ordered);
 target.presetOrder=[...new Set(next)]
}
async function persistFixedProducts(message='고정틀 상품이 저장되었습니다.'){
 const saved=await queueSettingsMutation(latest=>{
  stripSeasonData(latest);stripSeasonData(S);
  latest.fixedProducts=JSON.parse(JSON.stringify(S.fixedProducts||[]));
  latest.fixedInquiryPatternProductId=String(S.fixedInquiryPatternProductId||'');
  latest.presetMeta=JSON.parse(JSON.stringify(S.presetMeta||{}));
  latest.presetOrder=JSON.parse(JSON.stringify(S.presetOrder||[]));
  syncFixedPresetOrderFromProducts(latest,latest.fixedProducts);
  latest.fixedCategories=JSON.parse(JSON.stringify(S.fixedCategories||[]));
  syncFixedUploadCategories(latest)
 });
 S.fixedProducts=saved.fixedProducts||[];S.presetMeta=saved.presetMeta||{};S.presetOrder=saved.presetOrder||[];S.presetCategories=saved.presetCategories||S.presetCategories;
 if(message)showToast(message)
}
async function saveFixedProduct(i,quiet=false){
 const p=collectFixedProductFromDom(i);if(!p)return;
 const summaryToggle=document.querySelector('[data-fp-enabled-summary="'+i+'"]');if(summaryToggle)p.enabled=summaryToggle.checked;
 p.previews.forEach(v=>{
  if(!S.presetMeta||typeof S.presetMeta!=='object')S.presetMeta={};
  S.presetMeta[v.file]={...(S.presetMeta[v.file]||{}),name:v.name,description:v.description,enabled:v.enabled!==false,showcaseKind:'fixed',fixedProductId:p.id,fixedPreviewCategory:v.category,colorChangeAvailable:false}
 });
 await persistFixedProducts(quiet?'':p.name+' 저장 완료');
 renderFixedItems()
}
async function addFixedProduct(){
 collectFixedAdmin();
 const p=normalizeFixedProduct({name:'새 고정틀',enabled:true,pcColumns:5,mobileColumns:2,showPreviewNames:true,priceVisible:true});
 ensureFixedProducts().push(p);fixedProductOpenIds.add(p.id);fixedAdminPage=Math.ceil(S.fixedProducts.length/ADMIN_PAGE_SIZE);
 await persistFixedProducts('새 고정틀 상품을 추가했습니다.');renderFixedItems()
}
async function moveFixedProduct(i,dir){
 const arr=ensureFixedProducts(),j=i+dir;if(j<0||j>=arr.length)return;
 collectFixedProductFromDom(i);collectFixedProductFromDom(j);
 [arr[i],arr[j]]=[arr[j],arr[i]];
 const desiredIds=arr.map(p=>String(p.id||''));
 renderFixedItems();
 try{
  const saved=await queueSettingsMutation(latest=>{
   const current=Array.isArray(latest.fixedProducts)?latest.fixedProducts:[];
   const byId=new Map(current.map(p=>[String(p?.id||''),p]));
   const localById=new Map((S.fixedProducts||[]).map(p=>[String(p?.id||''),JSON.parse(JSON.stringify(p))]));
   const ordered=desiredIds.map(id=>localById.get(id)||byId.get(id)).filter(Boolean);
   current.forEach(p=>{const id=String(p?.id||'');if(id&&!desiredIds.includes(id))ordered.push(p)});
   latest.fixedProducts=ordered;
   syncFixedPresetOrderFromProducts(latest,latest.fixedProducts)
  });
  S.fixedProducts=(saved.fixedProducts||[]).map(normalizeFixedProduct);
  S.presetOrder=saved.presetOrder||S.presetOrder||[];
  const actual=S.fixedProducts.map(p=>String(p.id||''));
  if(desiredIds.some((id,index)=>actual[index]!==id))throw new Error('저장된 상품 순서를 다시 확인하지 못했습니다.');
  showToast('상품 공개 순서가 저장되었습니다.');
 }catch(e){
  const fresh=await fetchFreshSettings().catch(()=>null);
  if(fresh?.fixedProducts)S.fixedProducts=fresh.fixedProducts.map(normalizeFixedProduct);
  alert('상품 순서 저장에 실패했습니다.\n'+e.message)
 }
 renderFixedItems()
}
async function ensureFixedUploadInfrastructure(){
 collectFixedAdmin();
 const saved=await queueSettingsMutation(latest=>{
  latest.fixedCategories=JSON.parse(JSON.stringify(S.fixedCategories||[]));
  syncFixedUploadCategories(latest)
 });
 S.fixedCategories=saved.fixedCategories||S.fixedCategories;S.presetCategories=saved.presetCategories||S.presetCategories
}
async function uploadFixedProductPreviews(i){
 const p=collectFixedProductFromDom(i);if(!p)return;
 const input=document.querySelector('[data-fp-files="'+i+'"]'),files=[...(input?.files||[])],cat=document.querySelector('[data-fp-upload-cat="'+i+'"]')?.value||'profile',status=document.querySelector('[data-fp-upload-status="'+i+'"]');
 if(!files.length){alert('추가할 이미지 또는 GIF를 선택해 주세요.');return}
 const uploaded=[];
 try{
  await ensureFixedUploadInfrastructure();
  for(let n=0;n<files.length;n++){
   validatePresetUploadFile(files[n]);
   if(status)status.textContent=(n+1)+'/'+files.length+' 업로드 중…';
   const storage=fixedStorageCategoryId(cat),d=await uploadMediaWithRetry('/api/admin/preset-upload',storage,files[n],status),path=String(d.path||'');
   if(!path)throw new Error('업로드된 파일 경로를 확인하지 못했습니다.');
   uploaded.push(path);
   p.previews.push(normalizeFixedPreview({file:path,category:cat,name:'디자인 '+String(p.previews.length+1).padStart(2,'0'),enabled:true}))
  }
  if(!S.presetMeta||typeof S.presetMeta!=='object')S.presetMeta={};
  p.previews.filter(v=>uploaded.includes(v.file)).forEach(v=>{S.presetMeta[v.file]={...(S.presetMeta[v.file]||{}),name:v.name,description:v.description,enabled:true,showcaseKind:'fixed',fixedProductId:p.id,fixedPreviewCategory:v.category,colorChangeAvailable:false}});
  const order=Array.isArray(S.presetOrder)?S.presetOrder:[];
  uploaded.forEach(path=>{if(!order.includes(path))order.push(path)});S.presetOrder=order;
  await persistFixedProducts('미리보기가 추가되었습니다.');
  if(input)input.value='';if(status)status.textContent='업로드 완료';
  fixedProductOpenIds.add(p.id);renderFixedItems()
 }catch(e){
  for(const path of uploaded)await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:path})}).catch(()=>{});
  if(uploaded.length){
   p.previews=p.previews.filter(v=>!uploaded.includes(v.file));
   uploaded.forEach(path=>{if(S.presetMeta)delete S.presetMeta[path]});
   S.presetOrder=(S.presetOrder||[]).filter(path=>!uploaded.includes(path))
  }
  if(status)status.textContent=e.message;alert('미리보기 업로드에 실패했습니다.\n'+e.message)
 }
}
async function moveFixedPreview(i,j,dir){
 const p=collectFixedProductFromDom(i);if(!p)return;const k=j+dir;if(k<0||k>=p.previews.length)return;
 [p.previews[j],p.previews[k]]=[p.previews[k],p.previews[j]];
 const productId=String(p.id||''),desiredFiles=p.previews.map(v=>String(v.file||'')),productSnapshot=JSON.parse(JSON.stringify(p));
 fixedProductOpenIds.add(productId);
 renderFixedItems();
 try{
  const saved=await queueSettingsMutation(latest=>{
   if(!Array.isArray(latest.fixedProducts))latest.fixedProducts=[];
   const pi=latest.fixedProducts.findIndex(x=>String(x?.id||'')===productId);
   if(pi<0)throw new Error('순서를 저장할 고정틀 상품을 찾지 못했습니다.');
   latest.fixedProducts[pi]=productSnapshot;
   syncFixedPresetOrderFromProducts(latest,latest.fixedProducts)
  });
  S.fixedProducts=(saved.fixedProducts||[]).map(normalizeFixedProduct);
  S.presetOrder=saved.presetOrder||S.presetOrder||[];
  const stored=S.fixedProducts.find(x=>String(x.id||'')===productId);
  const actual=(stored?.previews||[]).map(v=>String(v.file||''));
  if(desiredFiles.some((file,index)=>actual[index]!==file))throw new Error('저장된 디자인 순서를 다시 확인하지 못했습니다.');
  showToast('디자인 공개 순서가 저장되었습니다.');
 }catch(e){
  const fresh=await fetchFreshSettings().catch(()=>null);
  if(fresh?.fixedProducts)S.fixedProducts=fresh.fixedProducts.map(normalizeFixedProduct);
  if(fresh?.presetOrder)S.presetOrder=fresh.presetOrder;
  alert('디자인 순서 저장에 실패했습니다.\n'+e.message)
 }
 fixedProductOpenIds.add(productId);
 renderFixedItems()
}
async function replaceFixedProductPreview(i,j){
 const p=collectFixedProductFromDom(i),v=p?.previews[j];if(!p||!v)return;
 const file=await chooseReplacementFile();if(!file)return;
 const productId=String(p.id||''),previewId=String(v.id||''),oldPath=String(v.file||'');
 let newPath='';
 try{
  validatePresetUploadFile(file);
  await ensureFixedUploadInfrastructure();
  showToast('미리보기 파일을 교체하고 있습니다.');
  const storage=fixedStorageCategoryId(v.category),d=await uploadMediaWithRetry('/api/admin/preset-upload',storage,file),uploaded=String(d.path||'');
  if(!uploaded)throw new Error('새 파일 경로를 확인하지 못했습니다.');
  newPath=uploaded;

  // Update the collected product first, then persist only this product against the freshest settings.
  v.file=newPath;
  const productSnapshot=JSON.parse(JSON.stringify(p));
  const nextMeta={
   ...(S?.presetMeta?.[oldPath]||{}),
   name:v.name,
   description:v.description,
   enabled:v.enabled!==false,
   showcaseKind:'fixed',
   fixedProductId:productId,
   fixedPreviewCategory:v.category,
   colorChangeAvailable:false
  };

  let saved;
  try{
   saved=await queueSettingsMutation(latest=>{
    if(!Array.isArray(latest.fixedProducts))latest.fixedProducts=[];
    const pi=latest.fixedProducts.findIndex(x=>String(x?.id||'')===productId);
    if(pi<0)throw new Error('저장할 고정틀 상품을 최신 설정에서 찾지 못했습니다.');
    latest.fixedProducts[pi]=productSnapshot;

    if(!latest.presetMeta||typeof latest.presetMeta!=='object'||Array.isArray(latest.presetMeta))latest.presetMeta={};
    latest.presetMeta[newPath]={...(latest.presetMeta[oldPath]||{}),...nextMeta};
    delete latest.presetMeta[oldPath];
    latest.presetOrder=replaceOrderPath(latest.presetOrder,oldPath,newPath);
   });
  }catch(e){
   v.file=oldPath;
   await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:newPath})}).catch(()=>{});
   throw e
  }

  const savedProduct=(saved.fixedProducts||[]).find(x=>String(x?.id||'')===productId);
  const savedPreview=savedProduct?.previews?.find(x=>
   (previewId&&String(x?.id||'')===previewId)||String(x?.file||'')===newPath
  );
  if(!savedPreview||String(savedPreview.file||'')!==newPath){
   v.file=oldPath;
   await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:newPath})}).catch(()=>{});
   throw new Error('새 미리보기 경로가 설정에 저장되지 않았습니다.')
  }

  // Read once more from the public settings endpoint to verify the committed value, not only the PUT response.
  const fresh=await fetchFreshSettings();
  const freshProduct=(fresh.fixedProducts||[]).find(x=>String(x?.id||'')===productId);
  const freshPreview=freshProduct?.previews?.find(x=>
   (previewId&&String(x?.id||'')===previewId)||String(x?.file||'')===newPath
  );
  if(!freshPreview||String(freshPreview.file||'')!==newPath){
   v.file=oldPath;
   await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:newPath})}).catch(()=>{});
   throw new Error('저장 확인 과정에서 새 미리보기 경로를 찾지 못했습니다.')
  }

  // Adopt the verified settings before removing the old file.
  S.fixedProducts=fresh.fixedProducts||saved.fixedProducts||S.fixedProducts||[];
  S.presetMeta=fresh.presetMeta||saved.presetMeta||S.presetMeta||{};
  S.presetOrder=fresh.presetOrder||saved.presetOrder||S.presetOrder||[];

  try{
   await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:oldPath})})
  }catch(e){
   const hidden=await queueSettingsMutation(latest=>{
    if(!latest.presetMeta||typeof latest.presetMeta!=='object'||Array.isArray(latest.presetMeta))latest.presetMeta={};
    latest.presetMeta[oldPath]={...(latest.presetMeta[oldPath]||{}),enabled:false,showcaseKind:'fixed',pairChild:true,fixedProductId:''}
   }).catch(()=>null);
   if(hidden)S.presetMeta=hidden.presetMeta||S.presetMeta||{};
   showToast('새 파일은 저장됐지만 기존 파일 삭제에 실패해 숨김 처리했습니다.','error')
  }

  fixedProductOpenIds.add(productId);
  renderFixedItems();
  showToast('미리보기 파일이 저장되었습니다.');
 }catch(e){
  if(newPath){
   // Best-effort cleanup only when the new path was not verified into the current product.
   const current=(S.fixedProducts||[]).find(x=>String(x?.id||'')===productId);
   const linked=current?.previews?.some(x=>String(x?.file||'')===newPath);
   if(!linked)await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:newPath})}).catch(()=>{})
  }
  fixedProductOpenIds.add(productId);
  renderFixedItems();
  alert('파일 교체에 실패했습니다.\n'+e.message)
 }
}
async function deleteFixedProductPreview(i,j){
 const p=collectFixedProductFromDom(i),v=p?.previews[j];if(!p||!v||!confirm('이 미리보기 파일을 삭제할까요?'))return;
 try{
  await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:v.file})});
  p.previews.splice(j,1);if(S.presetMeta)delete S.presetMeta[v.file];S.presetOrder=(S.presetOrder||[]).filter(x=>x!==v.file);
  await persistFixedProducts('미리보기를 삭제했습니다.');fixedProductOpenIds.add(p.id);renderFixedItems()
 }catch(e){alert('미리보기 삭제에 실패했습니다.\n'+e.message)}
}
async function deleteFixedProduct(i){
 const p=collectFixedProductFromDom(i);if(!p||!confirm('"'+p.name+'" 상품과 등록된 미리보기 파일을 모두 삭제할까요?'))return;
 if(String(S.fixedInquiryPatternProductId||'')===String(p.id||''))S.fixedInquiryPatternProductId='';
 const failed=[],deleted=[];
 for(const v of p.previews){
  try{await api('/api/admin/preset-delete',{method:'POST',body:JSON.stringify({file:v.file})});deleted.push(v.file)}
  catch(e){failed.push(v)}
 }
 deleted.forEach(file=>{if(S.presetMeta)delete S.presetMeta[file]});S.presetOrder=(S.presetOrder||[]).filter(file=>!deleted.includes(file));
 if(failed.length){
  p.previews=failed;await persistFixedProducts('');
  fixedProductOpenIds.add(p.id);renderFixedItems();alert('일부 파일 삭제에 실패해 상품을 유지했습니다. 실패한 미리보기만 남겨두었습니다.');return
 }
 ensureFixedProducts().splice(i,1);fixedProductOpenIds.delete(p.id);await persistFixedProducts('고정틀 상품을 삭제했습니다.');renderFixedItems()
}
async function migrateLegacyFixedProducts(){
 const products=ensureFixedProducts(),used=new Set(products.flatMap(p=>p.previews.map(v=>v.file))),legacy=fixedItems.filter(x=>!used.has(x.file));
 if(!legacy.length)return false;
 legacy.forEach(x=>{
  const meta=presetMetaFor(x),raw=S.presetMeta?.[x.file]||{},cat=String(raw.fixedPreviewCategory||x.category||'profile');
  const p=normalizeFixedProduct({
   id:makeFixedId('legacy'),
   name:meta.name||'기존 고정틀',
   description:String(raw.fixedDescription||''),
   enabled:meta.enabled,
   pcColumns:5,mobileColumns:2,showPreviewNames:true,
   price:Number(raw.fixedPrice||0),priceVisible:true,
   previews:[{file:x.file,category:fixedLogicalCategoryFromStorage(cat),name:meta.name||'디자인 01',description:String(raw.description||''),enabled:meta.enabled}]
  });
  products.push(p);
  if(!S.presetMeta||typeof S.presetMeta!=='object')S.presetMeta={};
  S.presetMeta[x.file]={...(S.presetMeta[x.file]||{}),showcaseKind:'fixed',fixedProductId:p.id,fixedPreviewCategory:p.previews[0].category}
 });
 await persistFixedProducts('기존 고정틀을 새 상품 구조로 자동 변환했습니다.');
 return true
}

async function init(){let loggedIn=false;try{const s=await api('/api/admin/session');loggedIn=true;$('login').hidden=true;$('panel').hidden=false;$('userBox').hidden=false;$('userName').textContent=s.user.login;$('githubUser').textContent=s.user.login;try{const d=await api('/api/admin/settings');S=stripSeasonData(d.settings||{});render()}catch(e){$('saveStatus').textContent='설정을 불러오지 못했습니다: '+e.message}}catch(e){$('login').hidden=false;$('panel').hidden=true}$('health').textContent='확인 중…';try{$('health').textContent=(await api('/health')).ok?'정상':'오류'}catch(e){$('health').textContent='연결 오류'}}
$('loginForm').onsubmit=async e=>{e.preventDefault();$('loginError').textContent='';try{await api('/auth/login',{method:'POST',body:JSON.stringify({password:$('adminPassword').value})});location.reload()}catch(err){$('loginError').textContent=err.message}};$('logout').onclick=async()=>{await api('/auth/logout',{method:'POST'}).catch(()=>{});location.reload()};document.querySelectorAll('.admin-tabs .tab').forEach(b=>b.onclick=()=>{document.querySelectorAll('.admin-tabs .tab').forEach(x=>x.classList.remove('is-active'));b.classList.add('is-active');document.querySelectorAll('[data-section]').forEach(x=>x.hidden=x.dataset.section!==b.dataset.panel)});$('save').onclick=saveSettings;$('reload').onclick=loadItems;$('addNotice').onclick=()=>{collectNotices();S.noticeItems=[...(S.noticeItems||[]),{icon:'',title:'',description:'새 공지 내용을 입력해 주세요.',enabled:true,titleRich:'',descriptionRich:''}];renderNotices()};if($('addEventItem'))$('addEventItem').onclick=()=>{collectEventItems();S.eventsItems=[...ensureEventItems(),{label:'',oldPrice:0,newPrice:0}];renderEventItems()};$('addType').onclick=()=>{S.designTypes=[...(S.designTypes||[]),{id:'type-'+Date.now(),label:'새 디자인',enabled:true,showFrameRetention:false,showSignatureFields:false,showBannerFields:false,showBannerTextField:false}];renderTypes()};if($('addInquiryV3Design'))$('addInquiryV3Design').onclick=addInquiryV3Design;$('addCat').onclick=()=>{S.portfolioCategories=[...(S.portfolioCategories||[]),{id:'category-'+Date.now(),label:'새 카테고리',enabled:true,displayWidth:200,displayHeight:200,pcColumns:4,pcPerPage:16,mobileColumns:2,mobilePerPage:10,strictSize:false,uploadWidth:0,uploadHeight:0,formats:['png','jpeg','gif','webp'],emptyText:'등록된 작업물이 아직 없습니다.'}];renderCats()};$('saveCats').onclick=saveSettings;if($('saveQuoteConfig'))$('saveQuoteConfig').onclick=saveSettings;if($('addQuoteItem'))$('addQuoteItem').onclick=()=>{const p=ensureQuoteConfig().pricingV2;p.standaloneItems.push({id:'qstand-'+Date.now(),label:'새 독립 항목',price:0});renderQuoteAdmin()};if($('copyQuote'))$('copyQuote').onclick=copyQuote;if($('quoteOrderEdit'))$('quoteOrderEdit').onclick=toggleQuoteOrderEditing;if($('addFixedCat'))$('addFixedCat').onclick=()=>{collectFixedAdmin();S.fixedCategories.push({id:'fixed-'+Date.now(),label:'새 디자인 종류',enabled:true});renderFixedCats();renderFixedItems()};if($('addFixedProduct'))$('addFixedProduct').onclick=()=>addFixedProduct().catch(e=>alert('고정틀 추가 실패: '+e.message));if($('saveFixedSettings'))$('saveFixedSettings').onclick=()=>saveFixedSettings().catch(e=>alert('고정틀 설정 저장 실패: '+e.message));$('upload').onclick=()=>uploadFiles('portfolio');
async function siteUpload(kind,inputId){const file=$(inputId).files[0];if(!file)return;const fd=new FormData();fd.append('file',file);fd.append('kind',kind);try{await fetch(ADMIN_API+'/api/admin/site-image',{method:'POST',credentials:'include',body:fd}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||`HTTP ${r.status}`);return d});const d=await api('/api/admin/settings');S=d.settings;render();showToast('이미지가 업로드되었습니다.')}catch(e){alert(e.message)}}
async function siteDelete(kind){if(!confirm('등록된 이미지를 삭제할까요?'))return;try{const d=await api('/api/admin/site-image/delete',{method:'POST',body:JSON.stringify({kind})});S=d.settings||S;render()}catch(e){alert(e.message)}}
$('uploadAbout').onclick=()=>siteUpload('about','aboutFile');$('deleteAbout').onclick=()=>siteDelete('about');
startAdminDragSorterObserver();
init();
