import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {ReservationStore} from './reservations.js';

const source=readFileSync(new URL('./worker.js',import.meta.url),'utf8');
const settings={portfolioCategories:[{id:'top-banner',enabled:true},{id:'hidden',enabled:false}],portfolioMeta:{'portfolio/top-banner/hidden.png':{enabled:false}},availabilityCalendar:{enabled:true,dates:{'2026-12-28':'reserved'}}};
const index=[{file:'portfolio/top-banner/visible.png',category:'top-banner'},{file:'portfolio/top-banner/hidden.png',category:'top-banner'},{file:'portfolio/hidden/other.png',category:'hidden'}];
function harness({status=401,rateLimited=false,anonymousStatus=200}={}){
  const requests=[];
  const env={GITHUB_TOKEN:'test-token',GITHUB_OWNER:'owner',GITHUB_REPO:'repo',GITHUB_BRANCH:'main'};
  const ctx=vm.createContext({ReservationStore,TextEncoder,TextDecoder,Response,Request,Headers,URL,Uint8Array,btoa,atob,console:{error(){}},fetch:async(url,options={})=>{
    const auth=options.headers.Authorization;
    requests.push({url,auth,cache:options.cache});
    const code=auth?status:anonymousStatus;
    if(code!==200)return Response.json({message:rateLimited?'API rate limit exceeded':'Bad credentials'},{status:code,headers:rateLimited?{'X-RateLimit-Remaining':'0'}:{}});
    return Response.json({content:Buffer.from(JSON.stringify(String(url).includes('settings.json')?settings:index)).toString('base64')});
  }});
  vm.runInContext(source.replace(/^import .*?;\n/,'').replace('export class ReservationCalendar','class ReservationCalendar').replace('export default {','globalThis.worker = {'),ctx);
  return {requests,env,ctx,fetch:path=>ctx.worker.fetch(new Request('https://example.com'+path),env)};
}
test('public gallery recovers on a rejected token without exposing hidden portfolio files',async()=>{
  const h=harness(),r=await h.fetch('/api/public/portfolio-index?format=gallery');
  assert.equal(r.status,200);
  assert.deepEqual((await r.json()).items.map(x=>x.file),['portfolio/top-banner/visible.png']);
  assert.equal(h.requests.filter(x=>!x.auth).length,2);
  assert(h.requests.every(x=>x.cache==='no-store'));
});
test('fresh settings read survives a rejected token; no raw CDN fallback',async()=>{
  const h=harness();
  const result=await h.ctx.livePublicRepoJson(h.env,'site/data/settings.json');
  assert.equal(result.availabilityCalendar.dates['2026-12-28'],'reserved');
  assert.equal(h.requests.length,2);
  assert(h.requests.every(x=>x.url.startsWith('https://api.github.com/')));
});
test('an upstream rate limit fails closed without alternate requests',async()=>{
  const h=harness({status:403,rateLimited:true});
  const r=await h.fetch('/api/public/portfolio-index');
  assert.equal(r.status,500);
  assert(h.requests.every(x=>x.auth));
  await assert.rejects(h.ctx.livePublicRepoJson(h.env,'site/data/settings.json'));
});
test('anonymous failure does not synthesize empty data or available dates',async()=>{
  const h=harness({anonymousStatus:503});
  assert.equal((await h.fetch('/api/public/portfolio-index')).status,500);
  await assert.rejects(h.ctx.livePublicRepoJson(h.env,'site/data/settings.json'));
});
test('read health reports authentication status without credentials or repository contents',async()=>{
  const h=harness();
  const r=await h.fetch('/health?check=github');
  assert.deepEqual(await r.json(),{ok:true,authenticatedStatus:401,publicStatus:200,rateLimited:false});
});
