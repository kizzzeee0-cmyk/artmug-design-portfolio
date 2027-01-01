// Private SQLite-backed Durable Object. Only the Worker invokes this object.
const DAY=86400000,HOUR=3600000,HORIZON=365;
const clean=(x,max)=>typeof x==='string'?x.trim().slice(0,max):'';
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
export function kstDate(now=Date.now()){return new Date(now+9*HOUR).toISOString().slice(0,10)}
export function addDays(date,n){return new Date(Date.parse(date+'T00:00:00Z')+n*DAY).toISOString().slice(0,10)}
export function validDate(date){return typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&addDays(date,0)===date}
export function limits(settings,now=Date.now()){
  const today=kstDate(now),tomorrow=new Date(now+9*HOUR).getUTCHours()>=22?addDays(today,1):today;
  const saved=settings.scheduleMode==='start'&&validDate(settings.scheduleDate)?settings.scheduleDate:tomorrow;
  return {today,minDate:saved>tomorrow?saved:tomorrow,maxDate:addDays(today,HORIZON-1)}
}
export function baseStatus(settings,date,now=Date.now()){
  if(!validDate(date))return 'closed';
  const cfg=settings.availabilityCalendar||{},value=cfg.dates?.[date];
  if(['closed','off','reserved'].includes(value))return value;
  const {minDate,maxDate}=limits(settings,now);
  if(date<minDate||date>maxDate)return 'closed';
  if(value==='available')return 'available';
  const dow=new Date(date+'T00:00:00Z').getUTCDay();
  return cfg.weekendsDefaultOff!==false&&(dow===0||dow===6)?'off':'available'
}
const active=p=>p==='pending'||p==='confirmed';
const list=(sql,...args)=>sql.exec(...args).toArray();
const parse=r=>r?{...r,types:JSON.parse(r.types),confirmedAt:r.confirmed_at,cancelledAt:r.cancelled_at,expiredAt:r.expired_at,expiresAt:r.expires_at,createdAt:r.created_at,readAt:r.read_at}:null;
async function digest(s){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')}
function validateForm(settings,b){
  const schema=settings.inquiryV3,legacy=Array.isArray(settings.designTypes)?settings.designTypes:[];
  const designs=schema&&schema.enabled!==false?schema.designs||{}:Object.fromEntries(legacy.map(x=>[x.id,x]));
  const ids=b.typeIds,values=b.values||{},profile=b.profile||{};
  const vals=k=>Array.isArray(values[k])?values[k]:values[k]==null||values[k]===''?[]:[values[k]];
  const has=k=>vals(k).some(v=>typeof v==='string'?v.trim():typeof v==='number'&&Number.isFinite(v));
  const require=(ok)=>{if(!ok)throw fail('필수 문의 항목 또는 신청 옵션을 확인해주세요.')};
  require(Array.isArray(ids)&&ids.length>0&&ids.length<=30&&ids.every(x=>typeof x==='string'&&Object.hasOwn(designs,x)&&designs[x].enabled!==false));
  const allowed=(key,options)=>vals(key).length>0&&vals(key).every(v=>(options||[]).some(o=>String(o.id)===String(v)&&o.enabled!==false));
  const requiredFields=(fields,prefix)=>{for(const f of fields||[]){
    if(f.enabled===false||!f.required)continue;
    if(f.conditionKey&&f.conditionValue&&!vals(f.conditionKey).map(String).includes(String(f.conditionValue)))continue;
    require(has(prefix+'.'+f.id));
    if(f.type==='number')require(Number(values[prefix+'.'+f.id])>=Number(f.min||0));
  }};
  for(const id of ids){
    const d=designs[id];
    if(!schema||schema.enabled===false)continue;
    if(id==='soopBanner'){
      require(allowed('bannerKinds',d.bannerKinds)&&has('banner.concept')&&has('banner.content'));
      if(vals('bannerKinds').includes('bottomBanner'))require(vals('bottomTypes').length>0&&vals('bottomTypes').every(x=>['bottom1','bottom3','bottom6'].includes(x)&&settings.pricingV2?.bottomTypes?.[x]?.enabledInInquiry!==false));
      requiredFields(d.customFields,'banner.custom')
    }else if(id==='fourCut')require(allowed('fourCut.type',d.types));
    else if(id==='signature'){
      require(allowed('signature.count',d.counts)&&allowed('signature.mode',d.modes)&&has('signature.content'));
      if(values['signature.count']==='custom')require(Number(values['signature.customQty'])>=1);
      require(has(values['signature.mode']==='omakase'?'signature.colors':'signature.concept'));
      requiredFields(d.customFields,'signature.custom')
    }else if(id==='profile'){
      const modes=vals('profileModes');require(modes.length>0&&modes.every(x=>['custom','preset','fixed','change'].includes(x)));
      if(modes.includes('change')){require(modes.length===1&&Number(values['profile.change.nameOnlyQty']||0)+Number(values['profile.change.fullQty']||0)>=1);requiredFields(d.modeFields?.change,'profile.change')}
      if(modes.includes('fixed'))require(typeof profile.selectedFixedProductId==='string'&&profile.selectedFixedProductId.length>0);
      if(modes.includes('preset'))require(typeof profile.selectedPresetFile==='string'&&profile.selectedPresetFile.length>0);
      for(const mode of modes.filter(x=>x==='custom'||x==='preset')){
        requiredFields((d.modeFields?.[mode]||[]).filter(f=>f.id!=='frameKeep'),'profile.'+mode);
        if((d.modeFields?.[mode]||[]).some(f=>f.id==='frameKeep'&&f.required&&f.enabled!==false))require(has('profile.common.frameKeep')||has('profile.'+mode+'.frameKeep'))
      }
    }else if(id!=='cheki')requiredFields(d.customFields,'generic.'+id)
  }
  return ids.flatMap(id=>{
    const d=designs[id];let label=String(d.label||id);
    if(id==='soopBanner'&&d.bannerKinds){const kinds=vals('bannerKinds').flatMap(k=>k==='bottomBanner'?vals('bottomTypes').map(x=>({bottom1:'하단배너 1칸',bottom3:'하단배너 3분할',bottom6:'하단배너 6분할'}[x]||x)):[d.bannerKinds.find(x=>x.id===k)?.label||k]);if(kinds.length)return kinds}
    return label
  })
}
function receipt(r){return {number:r.number,date:r.date,status:r.status,expiresAt:r.expires_at,text:'문의 번호: '+r.number+'\n희망 작업 시작일: '+r.date.replaceAll('-','.')+'\n\n'+r.content}}
export class ReservationStore {
  constructor(state,env,settingsIO){
    this.state=state;this.env=env;this.io=settingsIO;this.sql=state.storage.sql;this.queue=Promise.resolve();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS inquiries (
      id TEXT PRIMARY KEY, client TEXT NOT NULL, ip_hash TEXT NOT NULL, fingerprint TEXT NOT NULL,
      number TEXT UNIQUE NOT NULL, nickname TEXT NOT NULL, types TEXT NOT NULL, content TEXT NOT NULL,
      date TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER,
      confirmed_at INTEGER, cancelled_at INTEGER, expired_at INTEGER, read_at INTEGER, memo TEXT NOT NULL DEFAULT ''
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_date ON inquiries(date) WHERE status IN ('pending','confirmed');
    CREATE INDEX IF NOT EXISTS inquiry_client ON inquiries(client,created_at);
    CREATE INDEX IF NOT EXISTS inquiry_ip ON inquiries(ip_hash,created_at);
    CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS attempts (ip_hash TEXT NOT NULL, client TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS attempt_ip ON attempts(ip_hash,created_at);
    CREATE INDEX IF NOT EXISTS attempt_client ON attempts(client,created_at);`);
  }
  async readBase(force=false){const now=Date.now();if(!force&&this.baseCache&&now-this.baseCache.at<15000)return this.baseCache.value;const value=await this.io.read();this.baseCache={at:Date.now(),value};return value}
  serial(fn){const run=this.queue.then(fn);this.queue=run.catch(()=>{});return run}
  getHours(){return list(this.sql,"SELECT value FROM config WHERE key='holdHours'")[0]?.value||24}
  expire(now){this.sql.exec("UPDATE inquiries SET status='expired', expired_at=expires_at WHERE status='pending' AND expires_at<=?",now)}
  async arm(){const next=list(this.sql,"SELECT MIN(expires_at) AS t FROM inquiries WHERE status='pending'")[0]?.t;if(next!=null)await this.state.storage.setAlarm(Math.max(Date.now()+1,next));else await this.state.storage.deleteAlarm()}
  async alarm(){return this.serial(async()=>{this.expire(Date.now());await this.arm()})}
  overlay(){return Object.fromEntries(list(this.sql,"SELECT date,status FROM inquiries WHERE status IN ('pending','confirmed')").map(x=>[x.date,x.status==='pending'?'pending':'reserved']))}
  availability(settings,now){const overlay=this.overlay(),cfg=settings.availabilityCalendar||{},bounds=limits(settings,now),dates={...(cfg.dates||{}),...overlay};
    let earliest='';for(let date=bounds.minDate;date<=bounds.maxDate;date=addDays(date,1)){if(!overlay[date]&&baseStatus(settings,date,now)==='available'){earliest=date;break}}
    return {dates,overlay,...bounds,earliest,holdHours:this.getHours(),weekendsDefaultOff:cfg.weekendsDefaultOff!==false,enabled:cfg.enabled===true};
  }
  assertFree(settings,date,now,except=''){
    if(baseStatus(settings,date,now)!=='available'||list(this.sql,"SELECT id FROM inquiries WHERE date=? AND status IN ('pending','confirmed') AND id<>?",date,except).length)throw fail('이미 예약되었거나 작업이 불가능한 날짜입니다. 다른 날짜를 선택해주세요.',409)
  }
  async fetch(req){return this.serial(async()=>{
    try{
      const now=Date.now(),p=new URL(req.url).pathname;this.expire(now);
      if(p==='/availability'&&req.method==='GET'){const settings=await this.readBase();return json(this.availability(settings,now))}
      if(p==='/submit'&&req.method==='POST'){
        const b=await req.json().catch(()=>null);if(!b||typeof b!=='object')throw fail('문의 내용을 확인해주세요.');
        const id=clean(b.id,80),client=clean(b.client,80),date=b.date,nickname=typeof b.nickname==='string'?b.nickname:'',content=typeof b.content==='string'?b.content:'';
        if(!/^[a-f0-9-]{36}$/i.test(id)||!/^[a-f0-9-]{36}$/i.test(client)||!validDate(date)||!nickname.trim()||nickname.length>300||!content.trim()||content.length>24000||!Array.isArray(b.types)||!b.types.length||b.types.length>30||!b.types.every(x=>typeof x==='string'&&x.trim()&&x.length<=100))throw fail('필수 문의 항목을 확인해주세요.');
        const types=[...new Set(b.types.map(x=>x.trim()))],fingerprint=await digest(JSON.stringify([date,nickname,types,content]));
        const existing=list(this.sql,'SELECT * FROM inquiries WHERE id=?',id)[0];
        if(existing){if(existing.client!==client||existing.fingerprint!==fingerprint)throw fail('문의 요청이 변경되었습니다. 다시 시도해주세요.',409);if(existing.status==='deleted')throw fail('삭제된 문의입니다. 새 문의를 작성해주세요.',409);await this.arm();return json({receipt:receipt(existing),overlay:this.overlay()})}
        const duplicate=list(this.sql,"SELECT * FROM inquiries WHERE client=? AND fingerprint=? AND status IN ('pending','confirmed') LIMIT 1",client,fingerprint)[0];
        if(duplicate){await this.arm();return json({receipt:receipt(duplicate),overlay:this.overlay()})}
        const ipHash=await digest((this.env.SESSION_SECRET||'')+'|'+(req.headers.get('X-Reservation-IP')||'unknown'));
        this.sql.exec('DELETE FROM attempts WHERE created_at<?',now-HOUR);
        if(list(this.sql,'SELECT COUNT(*) AS n FROM attempts WHERE ip_hash=? OR client=?',ipHash,client)[0].n>=15)throw fail('요청이 너무 많습니다. 잠시 후 다시 시도해주세요.',429);
        this.sql.exec('INSERT INTO attempts VALUES (?,?,?)',ipHash,client,now);
        if(list(this.sql,'SELECT COUNT(*) AS n FROM inquiries WHERE created_at>? AND (ip_hash=? OR client=?)',now-HOUR,ipHash,client)[0].n>=3||list(this.sql,"SELECT COUNT(*) AS n FROM inquiries WHERE status='pending' AND (ip_hash=? OR client=?)",ipHash,client)[0].n>=3)throw fail('임시 예약 요청이 많습니다. 기존 문의를 먼저 전달하거나 관리자에게 문의해주세요.',429);
        const settings=await this.readBase(true);
        const commitTime=Date.now();this.expire(commitTime);
        // Validate configured designs; availability and insert are serialized and atomic.
        const canonicalTypes=validateForm(settings,b);
        const expiry=commitTime+this.getHours()*HOUR;
        const row=this.state.storage.transactionSync(()=>{
          this.assertFree(settings,date,commitTime);
          const day=kstDate(commitTime).replaceAll('-',''),prefix=day+'-';
          const seq=list(this.sql,'SELECT COUNT(*) AS n FROM inquiries WHERE number LIKE ?',prefix+'%')[0].n+1;
          const number=prefix+String(seq).padStart(3,'0');
          this.sql.exec('INSERT INTO inquiries (id,client,ip_hash,fingerprint,number,nickname,types,content,date,status,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',id,client,ipHash,fingerprint,number,nickname,JSON.stringify(canonicalTypes),content,date,'pending',commitTime,expiry);
          return list(this.sql,'SELECT * FROM inquiries WHERE id=?',id)[0]
        });
        await this.arm();return json({receipt:receipt(row),overlay:this.overlay()},201)
      }
      if(p==='/admin/list'&&req.method==='GET'){
        const records=list(this.sql,"SELECT id,number,nickname,types,content,date,status,created_at,expires_at,confirmed_at,cancelled_at,expired_at,read_at,memo FROM inquiries WHERE status<>'deleted' ORDER BY created_at DESC").map(parse);
        return json({records,holdHours:this.getHours(),overlay:this.overlay()})
      }
      if(p==='/admin/config'&&req.method==='POST'){
        const {hours}=await req.json();if(!Number.isInteger(hours)||hours<1||hours>168)throw fail('유지시간은 1~168시간으로 설정해주세요.');
        this.sql.exec("INSERT INTO config VALUES ('holdHours',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",hours);return json({ok:true,holdHours:hours})
      }
      if(p==='/admin/action'&&req.method==='POST'){
        const b=await req.json(),id=clean(b.id,80),action=b.action;
        let r=list(this.sql,'SELECT * FROM inquiries WHERE id=?',id)[0];if(!r||r.status==='deleted'&&action!=='delete')throw fail('문의를 찾을 수 없습니다.',404);
        let settings;if(['confirm','move'].includes(action))settings=await this.readBase(true);
        const at=Date.now();this.expire(at);
        this.state.storage.transactionSync(()=>{
          r=list(this.sql,'SELECT * FROM inquiries WHERE id=?',id)[0];
          if(action==='read'){this.sql.exec('UPDATE inquiries SET read_at=COALESCE(read_at,?) WHERE id=?',at,id)}
          else if(action==='memo'){if(typeof b.memo!=='string'||b.memo.length>10000)throw fail('메모는 10,000자 이하로 입력해주세요.');this.sql.exec('UPDATE inquiries SET memo=?,read_at=COALESCE(read_at,?) WHERE id=?',b.memo,at,id)}
          else if(action==='confirm'){
            if(r.status==='confirmed')return;
            if(!['pending','expired'].includes(r.status))throw fail('확정할 수 없는 문의입니다.',409);
            if(r.status==='expired')this.assertFree(settings,r.date,at,id);else if(r.date<kstDate(at)||['closed','off','reserved'].includes(settings.availabilityCalendar?.dates?.[r.date]))throw fail('작업 시작일을 변경한 뒤 확정해주세요.',409);this.sql.exec("UPDATE inquiries SET status='confirmed',confirmed_at=?,read_at=COALESCE(read_at,?) WHERE id=?",at,at,id)
          }else if(action==='cancel'){
            if(!active(r.status))throw fail('이미 종료된 문의입니다.',409);
            this.sql.exec("UPDATE inquiries SET status='cancelled',cancelled_at=?,read_at=COALESCE(read_at,?) WHERE id=?",at,at,id)
          }else if(action==='delete'){
            if(r.status==='deleted')return; // Safe to retry an acknowledged deletion.
            if(r.status!=='cancelled')throw fail('예약 취소된 문의만 삭제할 수 있습니다.',409);
            // Erase inquiry details permanently; retain only an internal tombstone to prevent
            // reused inquiry numbers, resurrection by stale retries, and rate-limit bypass.
            this.sql.exec("UPDATE inquiries SET status='deleted',nickname='',types='[]',content='',date='',memo='',expires_at=NULL,confirmed_at=NULL,cancelled_at=NULL,expired_at=NULL,read_at=NULL WHERE id=? AND status='cancelled'",id)
          }else if(action==='extend'){
            if(r.status!=='pending'||!Number.isInteger(b.hours)||b.hours<1||b.hours>168)throw fail('활성 임시 예약만 1~168시간 연장할 수 있습니다.');
            this.sql.exec('UPDATE inquiries SET expires_at=?,read_at=COALESCE(read_at,?) WHERE id=?',Math.max(at,r.expires_at)+b.hours*HOUR,at,id)
          }else if(action==='move'){
            if(!active(r.status)&&r.status!=='expired')throw fail('날짜 변경이 불가능한 문의입니다.');
            if(b.date!==r.date)this.assertFree(settings,b.date,at,id);
            this.sql.exec('UPDATE inquiries SET date=?,read_at=COALESCE(read_at,?) WHERE id=?',b.date,at,id)
          }else throw fail('알 수 없는 요청입니다.');
        });
        await this.arm();return json({ok:true,overlay:this.overlay()})
      }
      if(p==='/admin/settings'&&req.method==='PUT'){
        const b=await req.json();if(!b.settings||typeof b.settings!=='object')throw fail('설정이 없습니다.');
        const current=await this.readBase(true);
        const locks=this.overlay();
        for(const date of Object.keys(locks)){
          if(date<kstDate(now))continue;
          const old=baseStatus(current,date,now),next=baseStatus(b.settings,date,now);
          if((old!==next&&next!=='available')||String(current.availabilityCalendar?.dates?.[date]||'')!==String(b.settings.availabilityCalendar?.dates?.[date]||'')&&['reserved','closed','off'].includes(b.settings.availabilityCalendar?.dates?.[date]))throw fail('문의 관리에서 해당 날짜의 예약을 먼저 취소하거나 변경해주세요: '+date,409)
        }
        const response=await this.io.write(b);if(response.ok)this.baseCache={value:b.settings,at:Date.now()};return response
      }
      return json({error:'Not found'},404)
    }catch(e){if(e.status)return json({error:e.message},e.status);console.error('Reservation operation failed',e?.name);return json({error:'예약 서버 처리에 실패했습니다. 다시 시도해주세요.'},503)}
  })}
}
