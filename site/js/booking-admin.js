// Private inquiries UI, using the same origin admin-session API as existing settings.
let managedInquiries=[],managedHoldHours=24,managedFilter='all',managedLoading=null,managedDialogId='';
const bookingAdminLabels={pending:'예약중',confirmed:'예약 확정',cancelled:'예약 취소',expired:'예약 만료'};
const bookingAdminClass={pending:'is-pending',confirmed:'is-reserved',cancelled:'is-closed',expired:'is-off'};
function adminBookingTime(value){return value?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value)):'—'}
function adminBookingDate(value){return value?value.replaceAll('-','.'):'—'}
function adminBookingText(row){return '문의 번호: '+row.number+'\n희망 작업 시작일: '+adminBookingDate(row.date)+'\n\n'+row.content}
function adminBookingBadge(row){return '<span class="booking-admin-badge '+bookingAdminClass[row.status]+'">'+bookingAdminLabels[row.status]+'</span>'}
function adminBookingActions(row,detail=false){
  return (row.status==='pending'||row.status==='expired'?'<button type="button" class="primary-button admin-compact" data-booking-action="confirm">예약 확정</button>':'')+
    (row.status==='pending'||row.status==='confirmed'?'<button type="button" class="danger admin-compact" data-booking-action="cancel">예약 취소</button>':'')+
    (row.status==='cancelled'?'<button type="button" class="danger admin-compact" data-booking-action="delete">삭제</button>':'')+
    (!detail?'<button type="button" class="ghost admin-compact" data-booking-action="detail">상세 보기</button>':'')
}
function adminBookingCounts(){
  const counts={all:managedInquiries.length,pending:0,confirmed:0,cancelled:0,expired:0};
  managedInquiries.forEach(r=>{if(Object.hasOwn(counts,r.status))counts[r.status]++});
  const unread=managedInquiries.filter(r=>r.status==='pending'&&!r.readAt).length;
  $('bookingUnread').textContent=unread?String(unread):'';$('bookingUnread').hidden=!unread;
  $('bookingUnreadTitle').textContent='미확인 '+unread+'건';
  return counts
}
function renderManagedInquiries(){
  if(!$('bookingAdminList'))return;
  const counts=adminBookingCounts();
  $('bookingAdminFilters').innerHTML=[['all','전체'],...Object.entries(bookingAdminLabels)].map(([key,label])=>'<button class="ghost booking-admin-filter '+(managedFilter===key?'is-active':'')+'" data-booking-filter="'+key+'" aria-pressed="'+(key===managedFilter)+'">'+label+' <strong>'+counts[key]+'</strong></button>').join('');
  $('bookingAdminFilters').querySelectorAll('button').forEach(b=>b.onclick=()=>{managedFilter=b.dataset.bookingFilter;renderManagedInquiries()});
  const typeSelect=$('bookingAdminType'),oldType=typeSelect.value;
  typeSelect.replaceChildren(new Option('전체 작업 종류',''),...Array.from(new Set(managedInquiries.flatMap(r=>r.types))).sort().map(t=>new Option(t,t)));
  if(Array.from(typeSelect.options).some(o=>o.value===oldType))typeSelect.value=oldType;
  const query=$('bookingAdminSearch').value.trim().toLowerCase(),type=typeSelect.value,sort=$('bookingAdminSort').value;
  const rows=managedInquiries.filter(r=>(managedFilter==='all'||r.status===managedFilter)&&(!type||r.types.includes(type))&&(!query||[r.nickname,r.number].some(x=>String(x).toLowerCase().includes(query))));
  rows.sort((a,b)=>sort==='date'?a.date.localeCompare(b.date)||b.createdAt-a.createdAt:sort==='oldest'?a.createdAt-b.createdAt:b.createdAt-a.createdAt);
  $('bookingAdminList').innerHTML=rows.length?rows.map(r=>'<article class="booking-admin-row" data-booking-id="'+adminEsc(r.id)+'"><div class="booking-admin-identity"><div class="booking-admin-name"><strong>'+adminEsc(r.nickname)+'</strong>'+(!r.readAt&&r.status==='pending'?'<span class="booking-new-dot" aria-label="미확인"></span>':'')+adminBookingBadge(r)+'</div><span class="booking-admin-types">'+adminEsc(r.types.join(' · '))+'</span><small>문의 번호 '+adminEsc(r.number)+' · 접수 '+adminBookingTime(r.createdAt)+'</small></div><div class="booking-admin-date"><small>희망 작업 시작일</small><strong>'+adminBookingDate(r.date)+'</strong>'+(r.status==='pending'?'<small>만료 '+adminBookingTime(r.expiresAt)+'</small>':'')+'</div><div class="booking-admin-actions">'+adminBookingActions(r)+'</div></article>').join(''):'<p class="muted booking-empty">조건에 맞는 문의가 없습니다.</p>';
  $('bookingAdminList').querySelectorAll('[data-booking-action]').forEach(b=>b.onclick=()=>{
    const id=b.closest('[data-booking-id]').dataset.bookingId,action=b.dataset.bookingAction;
    if(action==='detail')openManagedInquiry(id);else runManagedAction(id,action,{},b)
  })
}
async function loadManagedInquiries(){
  if($('panel').hidden)return;
  if(managedLoading)return managedLoading;
  managedLoading=(async()=>{try{
    const d=await api('/api/admin/inquiries?fresh='+Date.now());
    managedInquiries=d.records||[];managedHoldHours=d.holdHours||24;bookingAdminOverlay=d.overlay||{};
    if(document.activeElement!==$('bookingHoldHours'))$('bookingHoldHours').value=managedHoldHours;
    $('bookingAdminStatus').textContent='';
    renderManagedInquiries();if(S&&!availabilityAdminDirty)renderAvailabilityCalendarAdmin()
  }catch(e){$('bookingAdminStatus').textContent='문의 목록을 불러오지 못했습니다. '+e.message}
  finally{managedLoading=null}})();return managedLoading
}
async function runManagedAction(id,action,extra={},button){
  const row=managedInquiries.find(r=>r.id===id);if(!row)return;
  if(action==='confirm'&&!confirm(adminBookingDate(row.date)+' 작업 예약을 확정할까요?'))return;
  if(action==='cancel'&&!confirm('예약을 취소하고 연결된 날짜를 해제할까요? 문의 이력은 보관됩니다.'))return;
  if(action==='delete'){
    if(row.status!=='cancelled')return;
    if(!confirm('취소된 문의를 삭제할까요? 문의 내용과 관리자 메모는 복구할 수 없습니다.'))return
  }
  if(button)button.disabled=true;
  try{
    const d=await api('/api/admin/inquiries/action',{method:'POST',body:JSON.stringify({id,action,...extra})});
    bookingAdminOverlay=d.overlay||bookingAdminOverlay;
    if(S&&!availabilityAdminDirty)renderAvailabilityCalendarAdmin();
    if(managedLoading)await managedLoading;
    if(action==='delete'){
      managedInquiries=managedInquiries.filter(r=>r.id!==id);renderManagedInquiries();
      if(managedDialogId===id&&$('bookingAdminDialog').open)$('bookingAdminDialog').close()
    }
    await loadManagedInquiries();
    if(action!=='read')showToast({confirm:'예약이 확정되었습니다.',cancel:'예약이 취소되었습니다.',delete:'문의가 삭제되었습니다.',memo:'메모를 저장했습니다.',extend:'임시 예약 시간이 연장되었습니다.',move:'작업 시작일을 변경했습니다.'}[action]||'저장되었습니다.');
    if(managedDialogId===id&&action!=='read'&&$('bookingAdminDialog').open)renderManagedDialog(id)
  }catch(e){showToast(e.message,'error');if($('bookingAdminDialog').open)$('bookingDialogStatus').textContent=e.message;else $('bookingAdminStatus').textContent=e.message}
  finally{if(button)button.disabled=false}
}
function renderManagedDialog(id){
  const r=managedInquiries.find(v=>v.id===id),root=$('bookingDialogContent');if(!r||!root)return;
  const canMove=['pending','confirmed','expired'].includes(r.status);
  root.innerHTML='<div class="booking-dialog-head"><div><strong>'+adminEsc(r.nickname)+'</strong><small>'+adminEsc(r.number)+' · '+adminBookingTime(r.createdAt)+'</small></div>'+adminBookingBadge(r)+'</div>'+
    '<div class="booking-dialog-metadata"><div><small>희망 작업 시작일</small><strong>'+adminBookingDate(r.date)+'</strong></div>'+(r.expiresAt?'<div><small>임시 예약 만료</small><strong>'+adminBookingTime(r.expiresAt)+'</strong></div>':'')+(r.confirmedAt?'<div><small>예약 확정 일시</small><strong>'+adminBookingTime(r.confirmedAt)+'</strong></div>':'')+(r.cancelledAt?'<div><small>취소 일시</small><strong>'+adminBookingTime(r.cancelledAt)+'</strong></div>':'')+(r.expiredAt?'<div><small>만료 일시</small><strong>'+adminBookingTime(r.expiredAt)+'</strong></div>':'')+'</div>'+
    '<label class="booking-dialog-label">전체 문의 내용<textarea id="bookingDialogText" readonly rows="9"></textarea></label><button class="ghost admin-compact" id="bookingCopyInquiry">문의 내용 복사</button>'+
    '<label class="booking-dialog-label">관리자 전용 메모<textarea id="bookingDialogMemo" rows="3" maxlength="10000"></textarea></label><button class="ghost admin-compact" data-booking-action="memo">메모 저장</button>'+
    (canMove?'<div class="booking-dialog-inline"><label>작업 시작일 변경<input id="bookingMoveDate" type="date" min="'+adminKoreaDate()+'" value="'+adminEsc(r.date)+'"></label><button type="button" class="ghost admin-compact" data-booking-action="move">변경</button></div>':'')+
    (r.status==='pending'?'<div class="booking-dialog-inline"><label>임시 예약 연장 (시간)<input id="bookingExtendHours" type="number" min="1" max="168" step="1" value="'+managedHoldHours+'"></label><button type="button" class="ghost admin-compact" data-booking-action="extend">연장</button></div>':'')+
    '<div class="booking-admin-actions">'+adminBookingActions(r,true)+'</div><p id="bookingDialogStatus" class="status"></p>';
  $('bookingDialogText').value=adminBookingText(r);
  $('bookingDialogMemo').value=r.memo||'';
  $('bookingCopyInquiry').onclick=async()=>{
    const t=$('bookingDialogText');
    try{await navigator.clipboard.writeText(t.value);showToast('문의 내용이 복사되었습니다.')}
    catch{t.focus();t.select();try{if(document.execCommand('copy'))showToast('문의 내용이 복사되었습니다.');else throw 0}catch{$('bookingDialogStatus').textContent='선택된 내용을 직접 복사해주세요.'}}
  };
  root.querySelectorAll('[data-booking-action]').forEach(b=>b.onclick=()=>{
    const action=b.dataset.bookingAction,extra=action==='memo'?{memo:$('bookingDialogMemo').value}:action==='move'?{date:$('bookingMoveDate').value}:action==='extend'?{hours:Number($('bookingExtendHours').value)}:{};
    if(action==='move'&&!extra.date){$('bookingDialogStatus').textContent='변경할 날짜를 선택해주세요.';return}
    runManagedAction(id,action,extra,b)
  })
}
function openManagedInquiry(id){
  managedDialogId=id;renderManagedDialog(id);
  if(!$('bookingAdminDialog').open)$('bookingAdminDialog').showModal();
  const row=managedInquiries.find(x=>x.id===id);
  if(row&&!row.readAt)runManagedAction(id,'read')
}
$('bookingAdminDialogClose').onclick=()=>$('bookingAdminDialog').close();
$('bookingAdminDialog').addEventListener('close',()=>{managedDialogId=''});
$('bookingAdminSearch').addEventListener('input',renderManagedInquiries);
$('bookingAdminType').onchange=renderManagedInquiries;
$('bookingAdminSort').onchange=renderManagedInquiries;
$('bookingAdminReload').onclick=loadManagedInquiries;
$('bookingAdminTab').addEventListener('click',loadManagedInquiries);
$('bookingHoldSave').onclick=async()=>{
  const b=$('bookingHoldSave');b.disabled=true;
  try{
    await api('/api/admin/inquiries/config',{method:'POST',body:JSON.stringify({hours:Number($('bookingHoldHours').value)})});
    showToast('새 문의의 임시 예약 시간이 변경되었습니다.');await loadManagedInquiries()
  }catch(e){$('bookingAdminStatus').textContent=e.message}finally{b.disabled=false}
};
// Check new inquiries immediately after login, then periodically without touching unsaved calendar edits.
const bookingPanelObserver=new MutationObserver(()=>{if(!$('panel').hidden)loadManagedInquiries()});
bookingPanelObserver.observe($('panel'),{attributes:true,attributeFilter:['hidden']});
if(!$('panel').hidden)loadManagedInquiries();
setInterval(()=>{if(!document.hidden&&!$('panel').hidden)loadManagedInquiries()},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$('panel').hidden)loadManagedInquiries()});
