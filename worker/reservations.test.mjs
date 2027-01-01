import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {ReservationStore,baseStatus,kstDate,addDays,limits} from './reservations.js';
import worker from './worker.js';
const date=addDays(kstDate(),5),other=addDays(date,1);
const settings=()=>({scheduleMode:'start',scheduleDate:kstDate(),availabilityCalendar:{enabled:true,weekendsDefaultOff:false,dates:{}},inquiryV3:{enabled:true,designs:{cheki:{id:'cheki',label:'체키틀',enabled:true},soopBanner:{id:'soopBanner',label:'SOOP 배너',enabled:true,bannerKinds:[{id:'topBanner',label:'상단배너'}]}}}});
function harness(){
  const db=new DatabaseSync(':memory:');let base=settings(),alarm=null,failWrite=false,failRead=false;
  const sql={exec(q,...args){if(!args.length&&q.includes(';')){db.exec(q);return{toArray:()=>[]}}const st=db.prepare(q);if(/^\s*(SELECT|PRAGMA)/i.test(q))return {toArray:()=>st.all(...args)};st.run(...args);return{toArray:()=>[]}}};
  const storage={sql,transactionSync(fn){db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}},setAlarm:async t=>{alarm=t},deleteAlarm:async()=>{alarm=null}};
  const make=()=>new ReservationStore({storage},{SESSION_SECRET:'test'},{
    read:async()=>{if(failRead)throw new Error('read failed');return structuredClone(base)},
    write:async b=>{if(failWrite)throw new Error('write failed');base=structuredClone(b.settings);return Response.json({ok:true,settings:base})}
  });
  let store=make();
  return {db,get store(){return store},get alarm(){return alarm},get base(){return base},restart(){store=make()},setFailRead(x){failRead=x},setFailWrite(x){failWrite=x},
    async request(path,body,method=body?'POST':'GET',ip='192.0.2.1'){const response=await store.fetch(new Request('https://internal'+path,{method,headers:{'X-Reservation-IP':ip},...(body?{body:JSON.stringify(body)}:{})}));return {status:response.status,...await response.json()}},
    async list(){return (await this.request('/admin/list')).records},
    async action(id,action,extra={}){return this.request('/admin/action',{id,action,...extra})}
  }
}
const form=(d=date)=>({id:crypto.randomUUID(),client:crypto.randomUUID(),date:d,nickname:'테스트 고객',types:['체키틀'],typeIds:['cheki'],content:'방송 닉네임 및 주소: 테스트 고객\n\n[체키틀]',values:{}});
test('KST minimum, manual statuses, weekends, and horizon',()=>{
  const now=Date.parse('2026-12-21T13:01:00Z'),s=settings();s.scheduleDate='2026-12-01';s.availabilityCalendar.weekendsDefaultOff=true;s.availabilityCalendar.dates={'2026-12-23':'reserved','2026-12-26':'available'};
  assert.equal(limits(s,now).minDate,'2026-12-22');assert.equal(baseStatus(s,'2026-12-21',now),'closed');assert.equal(baseStatus(s,'2026-12-23',now),'reserved');assert.equal(baseStatus(s,'2026-12-26',now),'available');assert.equal(baseStatus(s,'2026-12-27',now),'off');
});
test('concurrent submissions have exactly one winner, private records and retry are stable',async()=>{
  const h=harness(),a=form(),b=form();const results=await Promise.all([h.request('/submit',a),h.request('/submit',b)]);
  assert.deepEqual(results.map(x=>x.status).sort(),[201,409]);
  const w=results[0].status===201?a:b,win=results.find(x=>x.status===201);
  assert.match(win.receipt.number,/^\d{8}-001$/);assert.equal(win.receipt.status,'pending');assert.ok(h.alarm);
  const retry=await h.request('/submit',w);assert.equal(retry.receipt.number,win.receipt.number);
  const avail=await h.request('/availability');assert.equal(avail.dates[date],'pending');assert.ok(!JSON.stringify(avail).includes('테스트 고객'));assert.equal((await h.list()).length,1);
  h.restart();assert.equal((await h.request('/availability')).dates[date],'pending');assert.equal((await h.list()).length,1);
});
test('confirmation, admin calendar guard, move and cancel restore only own dates',async()=>{
  const h=harness();const a=form();await h.request('/submit',a);
  assert.equal((await h.action(a.id,'confirm')).status,200);assert.equal((await h.request('/availability')).dates[date],'reserved');
  const next=structuredClone(h.base);next.availabilityCalendar.dates[date]='off';assert.equal((await h.request('/admin/settings',{settings:next},'PUT')).status,409);
  assert.equal((await h.action(a.id,'move',{date:other})).status,200);const avail=await h.request('/availability');assert.equal(avail.overlay[date],undefined);assert.equal(avail.overlay[other],'reserved');
  assert.equal((await h.action(a.id,'memo',{memo:'관리자 메모'})).status,200);assert.equal((await h.action(a.id,'cancel')).status,200);assert.equal((await h.request('/availability')).overlay[other],undefined);assert.equal((await h.list())[0].status,'cancelled');assert.equal((await h.list())[0].memo,'관리자 메모')
});
test('alarm expires hold; expired inquiry cannot steal a newly reserved date',async()=>{
  const h=harness();const a=form();await h.request('/submit',a);
  h.db.prepare("UPDATE inquiries SET expires_at=? WHERE id=?").run(Date.now()-1,a.id);await h.store.alarm();
  assert.equal((await h.list())[0].status,'expired');assert.equal((await h.request('/availability')).overlay[date],undefined);
  const b=form();assert.equal((await h.request('/submit',b)).status,201);assert.equal((await h.action(a.id,'confirm')).status,409);
  assert.equal((await h.action(b.id,'cancel')).status,200);assert.equal((await h.action(a.id,'confirm')).status,200)
});
test('hold settings default, new duration and extension',async()=>{
  const h=harness();assert.equal((await h.request('/availability')).holdHours,24);assert.equal((await h.request('/admin/config',{hours:2})).status,200);
  const a=form();await h.request('/submit',a);let r=(await h.list())[0];assert.equal(r.expiresAt-r.createdAt,2*3600000);
  await h.action(a.id,'extend',{hours:3});assert.equal((await h.list())[0].expiresAt-r.expiresAt,3*3600000);
});
test('server validation, failed storage read, malformed date and closed date never create inquiry',async()=>{
  const h=harness();const a=form();a.typeIds=['soopBanner'];a.types=['배너'];assert.equal((await h.request('/submit',a)).status,400);
  assert.equal((await h.request('/submit',form('2026-02-31'))).status,400);
  h.setFailRead(true);assert.equal((await h.request('/submit',form())).status,503);assert.equal((await h.list()).length,0);
  h.setFailRead(false);const next=structuredClone(h.base);next.availabilityCalendar.dates[date]='reserved';assert.equal((await h.request('/admin/settings',{settings:next},'PUT')).status,200);assert.equal((await h.request('/submit',form())).status,409);assert.equal((await h.list()).length,0);
});
test('repeated submissions rate-limited; duplicate same client gets original number',async()=>{
  const h=harness();const a=form();const original=await h.request('/submit',a);
  const retry=await h.request('/submit',{...a,id:crypto.randomUUID()});assert.equal(retry.receipt.number,original.receipt.number);
  await h.request('/submit',form(other));await h.request('/submit',form(addDays(other,1)));
  assert.equal((await h.request('/submit',form(addDays(other,2)))).status,429);
});
test('unauthenticated clients cannot access admin inquiry routes; public origin enforced',async()=>{
  const env={ALLOWED_ORIGINS:'https://artmug-portfolio.pages.dev'};
  for(const [path,method] of [['/api/admin/inquiries','GET'],['/api/admin/inquiries/action','POST'],['/api/admin/inquiries/config','POST']]){
    const r=await worker.fetch(new Request('https://example.test'+path,{method}),env);assert.equal(r.status,401)
  }
  const r=await worker.fetch(new Request('https://example.test/api/public/inquiries',{method:'POST',headers:{Origin:'https://other.example','Content-Type':'application/json'},body:'{}'}),env);assert.equal(r.status,403)
});
test('admin deletion erases only cancelled inquiries and preserves other reservations and numbers',async()=>{
  const h=harness(),a=form();
  const first=await h.request('/submit',a);assert.equal(first.status,201);
  assert.equal((await h.action(a.id,'delete')).status,409);
  await h.action(a.id,'confirm');assert.equal((await h.action(a.id,'delete')).status,409);
  await h.action(a.id,'memo',{memo:'private memo'});await h.action(a.id,'cancel');
  const b=form(),second=await h.request('/submit',b);assert.equal(second.status,201);
  const before=await h.request('/availability');
  assert.equal((await h.action(a.id,'delete')).status,200);
  assert.equal((await h.action(a.id,'delete')).status,200);
  assert.deepEqual((await h.request('/availability')).overlay,before.overlay);
  assert.deepEqual((await h.list()).map(r=>r.id),[b.id]);
  const tombstone=h.db.prepare('SELECT * FROM inquiries WHERE id=?').get(a.id);
  assert.equal(tombstone.status,'deleted');assert.equal(tombstone.nickname,'');assert.equal(tombstone.content,'');assert.equal(tombstone.memo,'');assert.equal(tombstone.date,'');assert.equal(tombstone.types,'[]');
  assert.equal((await h.action(a.id,'memo',{memo:'stale'})).status,404);
  assert.equal((await h.request('/submit',a)).status,409);
  const c=form(other),third=await h.request('/submit',c);assert.equal(third.status,201);
  assert.notEqual(third.receipt.number,first.receipt.number);assert.notEqual(third.receipt.number,second.receipt.number);
  assert.match(third.receipt.number,/-003$/);
  assert.equal((await h.request('/submit',form(addDays(other,1)))).status,429);
  h.restart();assert.deepEqual((await h.list()).map(r=>r.id).sort(),[b.id,c.id].sort());
  assert.equal((await h.request('/availability')).overlay[date],'pending');
});
test('expired inquiries cannot be deleted by the cancelled-only action',async()=>{
  const h=harness(),a=form();await h.request('/submit',a);
  h.db.prepare('UPDATE inquiries SET expires_at=? WHERE id=?').run(Date.now()-1,a.id);
  await h.store.alarm();assert.equal((await h.action(a.id,'delete')).status,409);
  assert.equal((await h.list())[0].status,'expired');
});

test('inquiry Unicode, literal markup, whitespace and line breaks survive storage and idempotent receipt',async()=>{
  const h=harness(),a=form();
  a.nickname='  남라 ♡ 👩🏻‍🎨  ';
  a.content='방송 닉네임 및 주소: '+a.nickname+'\n\n[체키틀]\n원하는 디자인 컨셉 및 색상: \n  ✧ (๑˃̵ᴗ˂̵)و 🩷 🇰🇷 👨‍👩‍👧‍👦  \n<하트> & "별" &amp; \'글자\'\n\n추가 요청사항:  끝♡️\n\n  ';
  const first=await h.request('/submit',a);
  assert.equal(first.status,201);
  assert.equal(first.receipt.text,'문의 번호: '+first.receipt.number+'\n희망 작업 시작일: '+a.date.replaceAll('-','.')+'\n\n'+a.content);
  const saved=(await h.list())[0];assert.equal(saved.nickname,a.nickname);assert.equal(saved.content,a.content);
  h.restart();
  const retry=await h.request('/submit',a);assert.equal(retry.status,200);assert.equal(retry.receipt.text,first.receipt.text);
  assert.equal((await h.list())[0].content,a.content);
});
