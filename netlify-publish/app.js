import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

const $ = (selector, root = document) => root.querySelector(selector);
const dialog = $('#form-dialog');
const dialogContent = $('#dialog-content');
const localKey = 'materialos-dashboard-v1';
const initial = {
  departments: [
    { id:'accounts', name:'Accounts', subs:['Payables','Receivables'], color:'violet' },
    { id:'supply', name:'Supply Chain', subs:['Procurement','Logistics'], color:'blue' },
    { id:'rnd', name:'R & D', subs:['Research','Testing'], color:'pink' },
    { id:'design', name:'Design', subs:['Product Design'], color:'orange' },
    { id:'planning', name:'Planning', subs:['Project Planning'], color:'green' },
    { id:'production', name:'Production', subs:['Assembly'], color:'amber' },
    { id:'hr', name:'HR', subs:['People Operations'], color:'cyan' },
  ],
  projects: [
    {id:'p1',name:'Industrial Pump Upgrade',sub:'Procurement',department:'supply',po:'PO-2026-0842',status:'In progress',due:'2026-10-18',owner:'Olivia Chen',initials:'OC',color:'blue',updated:'12 min ago'},
    {id:'p2',name:'Q4 Materials Forecast',sub:'Project Planning',department:'planning',po:'PO-2026-0837',status:'Planning',due:'2026-10-22',owner:'Noah Williams',initials:'NW',color:'orange',updated:'38 min ago'},
    {id:'p3',name:'Plant 02 Safety Retrofit',sub:'Assembly',department:'production',po:'PO-2026-0819',status:'In progress',due:'2026-10-28',owner:'Maya Patel',initials:'MP',color:'pink',updated:'1 hour ago'},
    {id:'p4',name:'Supplier Quality Review',sub:'Logistics',department:'supply',po:'PO-2026-0806',status:'On hold',due:'2026-11-02',owner:'Ethan Brooks',initials:'EB',color:'green',updated:'2 hours ago'},
    {id:'p5',name:'New Product Line A7',sub:'Product Design',department:'design',po:'PO-2026-0798',status:'In progress',due:'2026-11-06',owner:'Sophia Kim',initials:'SK',color:'violet',updated:'3 hours ago'},
    {id:'p6',name:'ERP Materials Integration',sub:'Research',department:'rnd',po:'PO-2026-0791',status:'Planning',due:'2026-11-12',owner:'Liam Garcia',initials:'LG',color:'cyan',updated:'Yesterday'},
    {id:'p7',name:'Warehouse Reorganization',sub:'Logistics',department:'supply',po:'PO-2026-0783',status:'In progress',due:'2026-11-14',owner:'Olivia Chen',initials:'OC',color:'blue',updated:'Yesterday'},
    {id:'p8',name:'Employee Equipment Refresh',sub:'People Operations',department:'hr',po:'PO-2026-0774',status:'Completed',due:'2026-10-02',owner:'Maya Patel',initials:'MP',color:'pink',updated:'Oct 1'},
  ], target:24, activities:[
    {initials:'OC',color:'blue',text:'Olivia Chen updated <b>Industrial Pump Upgrade</b>',time:'12 min ago'},
    {initials:'MP',color:'pink',text:'Maya Patel added a PO to <b>Plant 02 Safety Retrofit</b>',time:'1 hour ago'},
    {initials:'NW',color:'orange',text:'Noah Williams created <b>Q4 Materials Forecast</b>',time:'3 hours ago'},
  ]
};
let data = readLocal();
let supabase = null;
let currentUser = null;
let role = 'user';
let realtimeChannel = null;
let displayName = 'Alex Morgan';
let activeStatus = 'All';
let searchText = '';
let toastTimer;
let librarySearch='';
let libraryStatus='All';

const previewMode = new URLSearchParams(location.search).get('demo') === '1';
const mmsKey = 'materialos-mms-preview-v1';
const mmsInitial = {
  executions:[
    {execution_id:'ex-1001',serial_number:'SN-24031',sales_order_number:'SO-7601',wbs:'WBS-PL-104',po_number:'4500012840',po_line_item:'10',po_date:'2026-08-14',item_code:'PMP-220-A',description:'Centrifugal process pump assembly',size:'80 mm',material:'SS 316',standard:'API 610',order_quantity:24,type_of_work:'Sub-Contracting',material_received:true,basic_rate:18400,total_rate:21712,inspection_call:'2026-10-06',version:1},
    {execution_id:'ex-1002',serial_number:'SN-24032',sales_order_number:'SO-7614',wbs:'WBS-PL-108',po_number:'4500012840',po_line_item:'20',po_date:'2026-08-14',item_code:'VAL-150-B',description:'High pressure control valve',size:'50 mm',material:'Carbon steel',standard:'ASME B16.34',order_quantity:12,type_of_work:'Bought Out',basic_rate:9600,total_rate:11328,inspection_call:'2026-10-09',version:1},
    {execution_id:'ex-1003',serial_number:'SN-24077',sales_order_number:'SO-7703',wbs:'WBS-ME-022',po_number:'4500012918',po_line_item:'10',po_date:'2026-08-28',item_code:'FAB-09-C',description:'Structural support fabrication',size:'Custom',material:'IS 2062 E250',standard:'IS 800',order_quantity:8,type_of_work:'Services',basic_rate:42600,total_rate:50268,inspection_call:'2026-10-12',version:1},
    {execution_id:'ex-1004',serial_number:'SN-24102',sales_order_number:'SO-7728',wbs:'WBS-UT-031',po_number:'4500013062',po_line_item:'30',po_date:'2026-09-03',item_code:'MTR-075-D',description:'75 kW induction motor',size:'Frame 280',material:'Cast iron',standard:'IEC 60034',order_quantity:6,type_of_work:'Sub-Contracting',material_received:false,basic_rate:73500,total_rate:86730,inspection_call:'2026-10-15',version:1},
    {execution_id:'ex-1005',serial_number:'SN-24115',sales_order_number:'SO-7736',wbs:'WBS-PL-119',po_number:'4500013120',po_line_item:'10',po_date:'2026-09-11',item_code:'HEX-14-E',description:'Shell and tube heat exchanger',size:'1200 mm',material:'SA 516 Gr 70',standard:'TEMA R',order_quantity:3,type_of_work:'Services',basic_rate:218000,total_rate:257240,inspection_call:'2026-10-20',version:1}
  ],
  drawings:[{drawing_id:'DRW-301',execution_id:'ex-1001',file_name:'PMP-220-GA.pdf',file_path:'drawings/PMP-220-GA.pdf',file_type:'pdf',file_size:842100},{drawing_id:'DRW-302',execution_id:'ex-1003',file_name:'FAB-09-C-layout.jpg',file_path:'drawings/FAB-09-C-layout.jpg',file_type:'jpg',file_size:1234000}],
  inspections:[{inspection_id:'INSP-501',execution_id:'ex-1001',status:'Scheduled',inspection_date:'2026-10-06',remarks:'Dimensional check'},{inspection_id:'INSP-502',execution_id:'ex-1002',status:'Requested',inspection_date:'2026-10-09',remarks:'Final inspection'},{inspection_id:'INSP-503',execution_id:'ex-1003',status:'Pending',inspection_date:null,remarks:''},{inspection_id:'INSP-504',execution_id:'ex-1004',status:'Rejected',inspection_date:'2026-09-29',remarks:'Rework required'}],
  dispatches:[{dispatch_id:'DSP-601',execution_id:'ex-1001',status:'Ready',lr_number:'LR-2026-0918',dispatch_date:null,remarks:'Awaiting vehicle'},{dispatch_id:'DSP-602',execution_id:'ex-1002',status:'Dispatched',lr_number:'LR-2026-0902',dispatch_date:'2026-09-25',remarks:''},{dispatch_id:'DSP-603',execution_id:'ex-1003',status:'Pending',lr_number:null,dispatch_date:null,remarks:''}],
  invoices:[{invoice_id:'INV-701',execution_id:'ex-1002',invoice_number:'INV/26-27/0184',invoice_date:'2026-09-26',remarks:'Part supply'}],
  plans:[{plan_id:'PLAN-801',execution_id:'ex-1001',month:'2026-10-01',target_quantity:24,planned_quantity:12,completed_quantity:8,remaining_quantity:4,lr_number:'LR-2026-0918'},{plan_id:'PLAN-802',execution_id:'ex-1002',month:'2026-10-01',target_quantity:12,planned_quantity:8,completed_quantity:6,remaining_quantity:2,lr_number:'LR-2026-0902'},{plan_id:'PLAN-803',execution_id:'ex-1003',month:'2026-11-01',target_quantity:8,planned_quantity:8,completed_quantity:0,remaining_quantity:8,lr_number:null}]
};
let mmsState = readMms();
let mmsTab = 'executions';
let mmsSearch = '';
let mmsStatus = 'All';
let activeSavedPreset = '';
let activeMmsKpi = '';
let mmsWorkType = 'All';
let mmsMonth = 'All';
let showDeleted = false;
let savedViews = readSavedViews();
let dialogDirty = false;
const localDrawingUrls=new Map();

function readLocal(){ try { return JSON.parse(localStorage.getItem(localKey)) || structuredClone(initial); } catch { return structuredClone(initial); } }
function saveLocal(){ localStorage.setItem(localKey, JSON.stringify(data)); }
function readMms(){try{return JSON.parse(localStorage.getItem(mmsKey))||structuredClone(mmsInitial);}catch{return structuredClone(mmsInitial);}}
function saveMms(){localStorage.setItem(mmsKey,JSON.stringify(mmsState));}
function readSavedViews(){try{return JSON.parse(localStorage.getItem('materialos-saved-views-v1'))||[];}catch{return[];}}
function writeSavedViews(){localStorage.setItem('materialos-saved-views-v1',JSON.stringify(savedViews));}
function esc(value=''){ return String(value).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function notify(message){ const el=$('#toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('show'),2800); }
function departmentName(id){ return data.departments.find(d=>d.id===id)?.name || 'Unassigned'; }
function persist(){ saveLocal(); render(); }
function renderDepartments(){
  $('#department-nav').innerHTML = data.departments.map(d=>`<div class="department-group"><button class="department-link" data-dept="${esc(d.id)}"><span class="department-dot ${esc(d.color)}"></span><span>${esc(d.name)}</span><span class="department-number">${data.projects.filter(p=>p.department===d.id).length}</span><span class="department-more" data-edit-dept="${esc(d.id)}" title="Edit ${esc(d.name)}">···</span></button><div class="subdepartment-list">${d.subs.map(sub=>`<div class="subdepartment-row"><button class="subdepartment-link" data-sub="${esc(sub)}" data-dept="${esc(d.id)}"><span></span>${esc(sub)}</button><button class="subdepartment-edit" data-edit-sub="${esc(d.id)}" data-sub-name="${esc(sub)}" title="Edit ${esc(sub)}">···</button></div>`).join('')}<button class="add-subdepartment" data-add-sub="${esc(d.id)}">+ Add sub-department</button></div></div>`).join('') + '<button class="add-department-link" id="add-department-bottom"><span>+</span> Add department</button>';
  $('#add-department-bottom').onclick=addDepartment;
  document.querySelectorAll('[data-edit-dept]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();editDepartment(btn.dataset.editDept);});
  document.querySelectorAll('[data-add-sub]').forEach(btn=>btn.onclick=()=>addSubdepartment(btn.dataset.addSub));
  document.querySelectorAll('[data-edit-sub]').forEach(btn=>btn.onclick=()=>editSubdepartment(btn.dataset.editSub,btn.dataset.subName));
  document.querySelectorAll('[data-dept]').forEach(btn=>btn.onclick=()=>{activeStatus='All';$('#search-input').value='';searchText='';const id=btn.dataset.dept;renderRows(data.projects.filter(p=>p.department===id));$('#table-count').textContent=`${data.projects.filter(p=>p.department===id).length} projects in ${departmentName(id)}`;} );
  document.querySelectorAll('[data-sub]').forEach(btn=>btn.onclick=()=>{const found=data.projects.filter(p=>p.sub===btn.dataset.sub&&p.department===btn.dataset.dept);renderRows(found);$('#table-count').textContent=`${found.length} projects in ${btn.dataset.sub}`;});
}
function projectRow(p){ return `<tr><td><div class="project-name-cell"><span class="project-glyph ${esc(p.color||'blue')}">${esc((p.name||'?').slice(0,1))}</span><div><b>${esc(p.name)}</b><small>${esc(p.sub||'')}</small></div></div></td><td><span class="department-cell"><i class="department-dot ${esc(data.departments.find(d=>d.id===p.department)?.color||'blue')}"></i>${esc(departmentName(p.department))}</span></td><td><span class="po-number">${esc(p.po||'—')}</span></td><td><span class="status-pill ${esc((p.status||'Planning').toLowerCase().replace(' ','-'))}"><i></i>${esc(p.status||'Planning')}</span></td><td><span class="due-date">${formatDate(p.due)}</span></td><td><button class="row-more" data-view-project="${esc(p.id)}" aria-label="View ${esc(p.name)} details">···</button></td></tr>`; }
const mmsLabels={executions:'Execution records',drawings:'Drawings',inspections:'Inspections',dispatches:'Dispatches',invoices:'Invoices',plans:'Monthly load plans'};
const mmsColumns={
  drawings:[['drawing_number','DRAWING ID'],['drawing_revision','REVISION'],['drawing_title','TITLE'],['file_name','FILE NAME'],['po_number','PO NUMBER'],['status','STATUS'],['file_type','TYPE'],['file_size','SIZE'],['uploaded_at','UPLOADED']],
  inspections:[['inspection_number','INSPECTION NO'],['po_number','PO NUMBER'],['po_line_item','LINE'],['inspection_type','TYPE'],['status','STATUS'],['result','RESULT'],['inspection_date','INSPECTION DATE'],['quantity_inspected','QTY INSPECTED'],['quantity_passed','PASSED'],['quantity_failed','FAILED'],['remarks','REMARKS']],
  dispatches:[['po_number','PO NUMBER'],['po_line_item','LINE'],['status','STATUS'],['quantity','QUANTITY'],['lr_number','LR NUMBER'],['dispatch_date','DISPATCH DATE'],['transport_name','TRANSPORT'],['vehicle_number','VEHICLE'],['driver_name','DRIVER'],['remarks','REMARKS']],
  invoices:[['invoice_number','INVOICE NUMBER'],['po_number','PO NUMBER'],['po_line_item','LINE'],['invoice_date','INVOICE DATE'],['invoice_amount','AMOUNT'],['payment_status','PAYMENT'],['due_date','DUE DATE'],['paid_at','PAID DATE'],['remarks','REMARKS']],
  plans:[['month','MONTH'],['po_number','PO NUMBER'],['po_line_item','LINE'],['target_quantity','TARGET'],['planned_quantity','PLANNED'],['completed_quantity','COMPLETED'],['remaining_quantity','REMAINING'],['lr_number','LR NUMBER']]
};
function executionFor(id){return mmsState.executions.find(x=>x.execution_id===id);}
function linkedRows(list){return list.map(x=>({...x,execution:executionFor(x.execution_id)}));}
function mmsRecords(tab){
  if(tab==='executions')return mmsState.executions;
  const key={drawings:'drawings',inspections:'inspections',dispatches:'dispatches',invoices:'invoices',plans:'plans'}[tab];
  return linkedRows(mmsState[key]||[]);
}
function statusPill(status){const s=status||'Pending';return `<span class="status-pill ${esc(s.toLowerCase())}"><i></i>${esc(s)}</span>`;}
function renderMms(){
  const activeExecutions=mmsState.executions.filter(x=>!x.deleted_at);
  $('#execution-nav-count').textContent=String(activeExecutions.length).padStart(2,'0');
  const inspectionPending=mmsState.inspections.filter(x=>!['Complete','Rejected'].includes(x.status)&&!executionFor(x.execution_id)?.deleted_at).length;
  $('#mms-total-orders').textContent=activeExecutions.length;
  const totalQuantity=activeExecutions.reduce((sum,x)=>sum+Number(x.order_quantity||0),0),completedQuantity=mmsState.plans.filter(p=>!executionFor(p.execution_id)?.deleted_at).reduce((sum,p)=>sum+Number(p.completed_quantity||0),0),planTarget=mmsState.plans.filter(p=>!executionFor(p.execution_id)?.deleted_at).reduce((sum,p)=>sum+Number(p.target_quantity||0),0);
  $('#mms-total-quantity').textContent=totalQuantity.toLocaleString();$('#mms-pending-quantity').textContent=Math.max(0,totalQuantity-completedQuantity).toLocaleString();
  $('#mms-pending-inspection').textContent=inspectionPending;
  const activeDispatches=mmsState.dispatches.filter(x=>!executionFor(x.execution_id)?.deleted_at);
  $('#mms-ready-dispatch').textContent=activeDispatches.filter(x=>x.status==='Ready').length;
  $('#mms-dispatched').textContent=activeDispatches.filter(x=>['Dispatched','Delivered'].includes(x.status)).length;
  $('#mms-invoice-pending').textContent=activeExecutions.filter(x=>!mmsState.invoices.some(i=>i.execution_id===x.execution_id)).length;
  $('#mms-plan-progress').textContent=`${planTarget?Math.min(100,Math.round(completedQuantity/planTarget*100)):0}%`;
  for(const [tab,key] of Object.entries({executions:'executions',drawings:'drawings',inspections:'inspections',dispatches:'dispatches',invoices:'invoices',plans:'plans'}))$(`#count-${tab}`).textContent=tab==='executions'?activeExecutions.length:(mmsState[key]||[]).filter(x=>!executionFor(x.execution_id)?.deleted_at).length;
  const months=[...new Set(mmsState.plans.map(p=>String(p.month).slice(0,7)).filter(Boolean))].sort();
  if(!months.includes($('#execution-month-filter').value)){ $('#execution-month-filter').innerHTML='<option value="All">All months</option>'+months.map(m=>`<option value="${esc(m)}">${esc(m)}</option>`).join(''); $('#execution-month-filter').value=mmsMonth; }
  const admin=previewMode||role==='admin';document.querySelectorAll('.admin-only').forEach(el=>{el.hidden=!admin;});
  $('#execution-table-title').textContent=mmsLabels[mmsTab];
  $('#execution-table-subtitle').textContent=mmsTab==='executions'?'PO number and line item identify each order. Select a row for complete details.':'Linked records stay connected to their execution UUID.';
  const rollup=$('#monthly-rollup');rollup.hidden=mmsTab!=='plans';if(mmsTab==='plans'){const plans=mmsState.plans.filter(p=>!executionFor(p.execution_id)?.deleted_at);const sums=plans.reduce((a,p)=>({target:a.target+Number(p.target_quantity||0),planned:a.planned+Number(p.planned_quantity||0),completed:a.completed+Number(p.completed_quantity||0),remaining:a.remaining+Number(p.remaining_quantity??Number(p.planned_quantity||0)-Number(p.completed_quantity||0))}),{target:0,planned:0,completed:0,remaining:0});rollup.innerHTML=`<div><small>ANNUAL TARGET</small><b>${sums.target.toLocaleString()}</b></div><div><small>PLANNED</small><b>${sums.planned.toLocaleString()}</b></div><div><small>COMPLETED</small><b>${sums.completed.toLocaleString()}</b></div><div><small>REMAINING</small><b>${sums.remaining.toLocaleString()}</b></div>`;}
  const search=mmsSearch.trim().toLowerCase();
  const nowMonth=new Date().toISOString().slice(0,7);
  let rows=mmsRecords(mmsTab).filter(x=>{
    const full=mmsTab==='executions'?x:{...x,...(x.execution||{})};
    let text=Object.values(full).filter(v=>v!==null&&typeof v!=='object').join(' ').toLowerCase();
    if(mmsTab==='executions'){const linked=[...mmsState.drawings,...mmsState.inspections,...mmsState.dispatches,...mmsState.invoices,...mmsState.plans].filter(r=>r.execution_id===x.execution_id);text+=' '+linked.map(r=>Object.values(r).filter(v=>v!==null&&typeof v!=='object').join(' ')).join(' ').toLowerCase();}
    const currentStatus=x.status||(mmsTab==='executions'?mmsState.inspections.find(i=>i.execution_id===x.execution_id)?.status:'');
    const parent=mmsTab==='executions'?x:x.execution;
    const visible=parent&&parent.deleted_at?showDeleted&&admin:!parent?.deleted_at;
    const workMatch=mmsWorkType==='All'||(parent?.type_of_work===mmsWorkType);
    const monthValue=mmsTab==='plans'?String(x.month||'').slice(0,7):mmsTab==='dispatches'?String(x.dispatch_date||'').slice(0,7):String(parent?.po_date||'').slice(0,7);
    const monthMatch=mmsMonth==='All'||monthValue===mmsMonth;
    const missingInvoice=mmsTab==='executions'&&!mmsState.invoices.some(i=>i.execution_id===x.execution_id);
    const presetMatch=activeSavedPreset!=='pending-invoice'||mmsTab!=='executions'||missingInvoice;
    const kpiMatch=!activeMmsKpi||(
      ['orders','quantity'].includes(activeMmsKpi)
      ||activeMmsKpi==='pending-quantity'&&mmsTab==='executions'&&mmsState.plans.filter(p=>p.execution_id===x.execution_id).reduce((sum,p)=>sum+Number(p.completed_quantity||0),0)<Number(x.order_quantity||0)
      ||activeMmsKpi==='pending-inspection'&&mmsTab==='inspections'&&['Pending','Requested','Scheduled'].includes(x.status)
      ||activeMmsKpi==='ready-dispatch'&&mmsTab==='dispatches'&&x.status==='Ready'
      ||activeMmsKpi==='dispatched'&&mmsTab==='dispatches'&&['Dispatched','Delivered'].includes(x.status)
      ||activeMmsKpi==='pending-invoice'&&mmsTab==='executions'&&!mmsState.invoices.some(i=>i.execution_id===x.execution_id)
      ||activeMmsKpi==='monthly-plan'&&mmsTab==='plans'
    );
    return visible&&kpiMatch&&(!search||text.includes(search))&&(mmsStatus==='All'||currentStatus===mmsStatus)&&workMatch&&monthMatch&&presetMatch;
  });
  const head=$('#execution-head'),body=$('#execution-rows');
  if(mmsTab==='executions'){
    head.innerHTML='<tr><th>SERIAL NO.</th><th>SALES ORDER</th><th>WBS</th><th>PO NUMBER</th><th>PO LINE</th><th>PO DATE</th><th>ITEM CODE</th><th>ORDER QTY</th><th>TYPE OF WORK</th><th>BASIC RATE</th><th>TOTAL RATE</th><th>INSPECTION CALL</th><th>DISPATCH STATUS</th><th>INVOICE NUMBER</th><th></th></tr>';
    body.innerHTML=rows.length?rows.map(x=>{const insp=mmsState.inspections.find(i=>i.execution_id===x.execution_id),disp=mmsState.dispatches.find(i=>i.execution_id===x.execution_id),inv=mmsState.invoices.find(i=>i.execution_id===x.execution_id);return `<tr class="execution-record-row"><td>${esc(x.serial_no??x.serial_number??'—')}</td><td>${esc(x.sales_order_number||'—')}</td><td>${esc(x.wbs||'—')}</td><td><b>${esc(x.po_number)}</b></td><td>${esc(x.po_line_item)}</td><td>${esc(x.po_date||'—')}</td><td>${esc(x.item_code||'—')}</td><td>${Number(x.order_quantity||0).toLocaleString()}</td><td>${esc(x.type_of_work||'—')}</td><td>${Number(x.basic_rate||0).toLocaleString()}</td><td><b>${Number(x.total_rate||Number(x.basic_rate||0)*(1+Number(x.gst_rate??18)/100)).toLocaleString()}</b></td><td>${esc(x.inspection_call||'—')}</td><td>${statusPill(disp?.status||x.dispatch_status||'Pending')}</td><td>${esc(inv?.invoice_number||x.invoice_number||'Pending')}</td><td><button class="row-more" data-open-execution="${esc(x.execution_id)}" aria-label="View execution details">↗</button></td></tr>`;}).join(''):'<tr><td colspan="15" class="empty-state">No execution records match this view.</td></tr>';
  }else{
    const columns=mmsColumns[mmsTab];head.innerHTML=`<tr>${columns.map(([,label])=>`<th>${label}</th>`).join('')}<th>EXECUTION</th></tr>`;
    body.innerHTML=rows.length?rows.map(x=>`<tr>${columns.map(([key])=>{let value=x[key];if(key==='file_size'&&value)value=`${(Number(value)/1048576).toFixed(2)} MB`;if(key==='month'||key.endsWith('_date')||key==='uploaded_at')value=value?esc(String(value).slice(0,10)):'—';if(key==='drawing_id')return `<td><button class="table-link" data-open-drawing="${esc(x.file_path||'')}">${esc(value||'—')}</button></td>`;if(key==='status')return `<td>${statusPill(value)}</td>`;return `<td>${esc(value??'—')}</td>`;}).join('')}<td>${x.execution?`<button class="table-link" data-open-execution="${esc(x.execution_id)}">${esc(x.execution.po_number)} / ${esc(x.execution.po_line_item)}</button>`:'—'}</td></tr>`).join(''):'<tr><td colspan="9" class="empty-state">No ${mmsLabels[mmsTab].toLowerCase()} found.</td></tr>';
  }
  $('#execution-table-count').textContent=`Showing ${rows.length} ${mmsLabels[mmsTab].toLowerCase()}`;
  document.querySelectorAll('.execution-tab').forEach(b=>b.classList.toggle('active',b.dataset.mmsTab===mmsTab));
  document.querySelectorAll('[data-open-execution]').forEach(b=>b.onclick=()=>showExecutionDetail(b.dataset.openExecution));
   document.querySelectorAll('[data-open-drawing]').forEach(b=>b.onclick=()=>openDrawingFile(b.dataset.openDrawing));
  $('#execution-month-filter').value=mmsMonth;
  updateSavedViewOptions();
}
function updateSavedViewOptions(){
  const select=$('#execution-view-select');if(!select)return;
  const selected=select.value;const builtins=[['pending-inspection','Pending inspection'],['this-month-dispatch',"This month's dispatch"],['pending-invoice','Pending invoice'],['monthly-load-plan','Monthly load plan']];
  select.innerHTML='<option value="">Saved views</option>'+builtins.map(([v,n])=>`<option value="${v}">${n}</option>`).join('')+(savedViews.length?`<optgroup label="Your saved views">${savedViews.map(v=>`<option value="custom:${esc(v.saved_view_id)}">${esc(v.name)}</option>`).join('')}</optgroup>`:'');
  if([...select.options].some(o=>o.value===selected))select.value=selected;
}
function applySavedView(view){
  activeSavedPreset='';activeMmsKpi='';mmsSearch='';$('#execution-search').value='';mmsStatus='All';$('#execution-status-filter').value='All';mmsWorkType='All';$('#execution-work-filter').value='All';mmsMonth='All';$('#execution-month-filter').value='All';
  if(view==='pending-inspection'){mmsTab='inspections';activeMmsKpi='pending-inspection';}
  else if(view==='this-month-dispatch'){mmsTab='dispatches';mmsMonth=new Date().toISOString().slice(0,7);}
  else if(view==='pending-invoice'){mmsTab='executions';activeSavedPreset='pending-invoice';}
  else if(view==='monthly-load-plan')mmsTab='plans';
  else if(view.startsWith('custom:')){const saved=savedViews.find(v=>v.saved_view_id===view.slice(7));if(saved){mmsTab=saved.filters.tab||'executions';mmsSearch=saved.filters.search||'';$('#execution-search').value=mmsSearch;mmsStatus=saved.filters.status||'All';$('#execution-status-filter').value=mmsStatus;mmsWorkType=saved.filters.work||'All';$('#execution-work-filter').value=mmsWorkType;mmsMonth=saved.filters.month||'All';$('#execution-month-filter').value=mmsMonth;}}
  document.querySelectorAll('.execution-tab').forEach(b=>b.classList.toggle('active',b.dataset.mmsTab===mmsTab));renderMms();
}
function openMmsKpi(key){
  const tabs={orders:'executions',quantity:'executions','pending-quantity':'executions','pending-inspection':'inspections','ready-dispatch':'dispatches',dispatched:'dispatches','pending-invoice':'executions','monthly-plan':'plans'};
  if(!tabs[key])return;
  activeMmsKpi=key;activeSavedPreset='';mmsTab=tabs[key];mmsSearch='';$('#execution-search').value='';mmsStatus='All';$('#execution-status-filter').value='All';mmsWorkType='All';$('#execution-work-filter').value='All';mmsMonth='All';$('#execution-month-filter').value='All';$('#execution-view-select').value='';
  setView('execution');renderMms();
}
async function saveCurrentView(){
  const name=prompt('Name this saved view');if(!name?.trim())return;
  const view={saved_view_id:crypto.randomUUID(),name:name.trim(),filters:{tab:mmsTab,search:mmsSearch,status:mmsStatus,work:mmsWorkType,month:mmsMonth}};
  if(supabase&&currentUser){const {data:created,error}=await supabase.from('saved_views').insert({name:view.name,filters:view.filters}).select().single();if(error){notify(`Could not save view: ${error.message}`);return;}Object.assign(view,created);}
  savedViews=[...savedViews.filter(x=>x.name.toLowerCase()!==view.name.toLowerCase()),view];writeSavedViews();updateSavedViewOptions();notify('Saved view added.');
}
async function loadSavedViews(){
  if(!supabase||!currentUser)return;
  const {data:views,error}=await supabase.from('saved_views').select('saved_view_id,name,filters').order('name');
  if(error){notify(`Could not load saved views: ${error.message}`);return;}
  savedViews=views||[];writeSavedViews();updateSavedViewOptions();
}
function parseCsv(text){
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(c==='"')quoted=false;else cell+=c;}else if(c==='"')quoted=true;else if(c===','){row.push(cell);cell='';}else if(c==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}else cell+=c;}
  if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row);}return rows;
}
async function loadXlsx(){
  if(window.XLSX)return window.XLSX;
  await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';s.onload=resolve;s.onerror=()=>reject(new Error('Excel reader could not load. Save the workbook as CSV and try again.'));document.head.append(s);});
  return window.XLSX;
}
async function readImportFile(file){
  const ext=file.name.split('.').pop().toLowerCase();
  if(ext==='csv')return parseCsv(await file.text());
  const XLSX=await loadXlsx();const bytes=await file.arrayBuffer();const workbook=XLSX.read(bytes,{type:'array',cellDates:true});return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]],{header:1,defval:''});
}
function headerKey(value){return String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');}
function importedDate(value){
  if(value===null||value===undefined||String(value).trim()==='')return null;
  const normalize=(year,month,day)=>{const date=new Date(Date.UTC(year,month-1,day));return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day?date.toISOString().slice(0,10):null;};
  if(value instanceof Date)return Number.isNaN(value.getTime())?null:value.toISOString().slice(0,10);
  if(typeof value==='number'){if(!Number.isFinite(value)||value<1)return null;const date=new Date(Date.UTC(1899,11,30)+value*86400000);return Number.isNaN(date.getTime())?null:date.toISOString().slice(0,10);}
  const text=String(value).trim(),iso=text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/),monthOnly=text.match(/^(\d{4})-(\d{1,2})$/),dayFirst=text.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
  if(iso)return normalize(Number(iso[1]),Number(iso[2]),Number(iso[3]));
  if(monthOnly)return normalize(Number(monthOnly[1]),Number(monthOnly[2]),1);
  if(dayFirst)return normalize(Number(dayFirst[3]),Number(dayFirst[2]),Number(dayFirst[1]));
  return null;
}
const importAliases={po_number:['ponumber','purchaseordernumber','po'],po_line_item:['polineitem','lineitem','poline','itemline'],sales_order_number:['salesordernumber','salesorder','so'],wbs:['wbs','wbselement'],po_date:['podate','purchaseorderdate'],serial_number:['serialnumber','serialno'],item_code:['itemcode','materialcode'],description:['description','itemdescription'],size:['size','dimension'],material:['material'],standard:['standard'],order_quantity:['orderquantity','quantity','qty'],type_of_work:['typeofwork','worktype'],material_received:['materialreceived'],basic_rate:['basicrate','rate'],gst_rate:['gstrate','taxrate'],inspection_call:['inspectioncall','inspectiondate'],drawing_reference:['drawingid','drawingreference','drawingfile','drawingpath','drawinglink'],inspection_status:['inspectionstatus'],dispatch_status:['dispatchstatus'],lr_number:['lrnumber','lrno'],invoice_number:['invoicenumber','invoice'],invoice_date:['invoicedate'],plan_month:['planmonth','month'],target_quantity:['targetquantity'],planned_quantity:['plannedquantity'],completed_quantity:['completedquantity']};
function importRecord(row,headers){
  const values={};for(const [field,aliases] of Object.entries(importAliases)){const idx=headers.findIndex(h=>aliases.includes(headerKey(h)));if(idx>=0)values[field]=row[idx];}
  const required=['po_number','po_line_item','sales_order_number','wbs','po_date','item_code','order_quantity','basic_rate','type_of_work'];const missing=required.filter(k=>values[k]===undefined||String(values[k]).trim()==='');if(missing.length)throw new Error(`Missing required fields: ${missing.join(', ')}.`);
  const work=['Sub-Contracting','Services','Bought Out'].find(x=>headerKey(x)===headerKey(values.type_of_work));if(!work)throw new Error(`Invalid type of work for PO ${values.po_number}.`);
  const rate=Number(String(values.basic_rate??0).replace(/[,₹$\s]/g,''));const qty=Number(String(values.order_quantity??0).replace(/[,\s]/g,''));
  if(!Number.isFinite(rate)||rate<0||!Number.isFinite(qty)||qty<0)throw new Error(`Invalid quantity or rate for PO ${values.po_number}, line ${values.po_line_item}.`);
  const gst=values.gst_rate===undefined||String(values.gst_rate).trim()===''?18:Number(String(values.gst_rate).replace(/[%\s]/g,''));if(!Number.isFinite(gst)||gst<0||gst>100)throw new Error(`Invalid GST rate for PO ${values.po_number}.`);
  const poDate=importedDate(values.po_date);if(!/^\d{4}-\d{2}-\d{2}$/.test(poDate||''))throw new Error(`Invalid PO date for PO ${values.po_number}.`);
  const rec={execution_id:crypto.randomUUID(),po_number:String(values.po_number).trim(),po_line_item:String(values.po_line_item).trim(),type_of_work:work,basic_rate:rate,gst_rate:gst,order_quantity:qty,version:1,duplicate_exception:false};
  for(const key of ['serial_number','sales_order_number','wbs','po_date','item_code','description','size','material','standard','inspection_call'])if(values[key]){if(['po_date','inspection_call'].includes(key)){rec[key]=importedDate(values[key]);if(!rec[key])throw new Error(`Invalid ${key.replaceAll('_',' ')} for PO ${values.po_number}.`);}else rec[key]=String(values[key]).trim();}
  if(work==='Sub-Contracting'){const mr=headerKey(values.material_received);rec.material_received=['yes','true','1'].includes(mr);}else rec.material_received=null;
  if(values.drawing_reference)rec.drawing_reference=String(values.drawing_reference).trim();
  const inspectionStatus=['Pending','Requested','Scheduled','Complete','Rejected'].find(x=>headerKey(x)===headerKey(values.inspection_status));
  const dispatchStatus=['Pending','Ready','Dispatched','Delivered'].find(x=>headerKey(x)===headerKey(values.dispatch_status));
  rec._linked={};if(inspectionStatus)rec._linked.inspection={status:inspectionStatus,inspection_date:rec.inspection_call||null};if(dispatchStatus||values.lr_number)rec._linked.dispatch={status:dispatchStatus||'Pending',lr_number:String(values.lr_number||'').trim()||null};if(values.invoice_number){const invoiceDate=importedDate(values.invoice_date);if(values.invoice_date&&!invoiceDate)throw new Error(`Invalid invoice date for PO ${values.po_number}.`);rec._linked.invoice={invoice_number:String(values.invoice_number).trim(),invoice_date:invoiceDate};}
  if(values.plan_month){const planned=Number(values.planned_quantity||0),completed=Number(values.completed_quantity||0),target=Number(values.target_quantity||0);if([planned,completed,target].some(n=>!Number.isFinite(n)||n<0)||completed>planned)throw new Error(`Invalid monthly plan quantities for PO ${values.po_number}; completed cannot exceed planned.`);const planDate=importedDate(values.plan_month)||(/^\d{4}-\d{1,2}$/.test(String(values.plan_month))?`${String(values.plan_month).slice(0,7)}-01`:null);if(!/^\d{4}-\d{2}-\d{2}$/.test(planDate||''))throw new Error(`Invalid monthly plan month for PO ${values.po_number}.`);rec._linked.plan={month:`${planDate.slice(0,7)}-01`,target_quantity:target,planned_quantity:planned,completed_quantity:completed,remaining_quantity:planned-completed,lr_number:String(values.lr_number||'').trim()||null};}
  rec.total_rate=Math.round(rate*(1+gst/100)*100)/100;return rec;
}
function sameOrderData(a,b){return ['serial_number','sales_order_number','wbs','po_date','item_code','description','size','material','standard','order_quantity','type_of_work','material_received','basic_rate','inspection_call'].every(k=>String(a[k]??'').trim().toLowerCase()===String(b[k]??'').trim().toLowerCase());}
async function openImportDialog(){
  if(!(previewMode||role==='admin')){notify('Excel import is restricted to administrators.');return;}
  const input=$('#import-file');input.value='';input.click();
}
async function stageImportSelection(files){
  const all=[...files],workbooks=all.filter(f=>['xlsx','xls','csv'].includes(f.name.split('.').pop().toLowerCase()));
  if(workbooks.length!==1){notify('Choose one workbook. You can also select its referenced JPG/PDF drawing files at the same time.');return;}
  const assets=all.filter(f=>f!==workbooks[0]);if(assets.length>100||assets.reduce((sum,file)=>sum+file.size,0)>52428800){notify('Select no more than 100 drawing files and keep their combined size under 50 MB.');return;}await stageExcelImport(workbooks[0],assets);
}
async function stageExcelImport(file,drawingFiles=[]){
  if(!file)return;
  if(file.size>20*1024*1024){notify('Workbook is larger than 20 MB.');return;}
  let parsed;try{parsed=await readImportFile(file);}catch(error){notify(error.message);return;}
  if(parsed.length<2){notify('The workbook has no data rows.');return;}
  const headers=parsed[0].map(x=>String(x||'').trim());
  const hasPo=headers.some(h=>importAliases.po_number.includes(headerKey(h))),hasLine=headers.some(h=>importAliases.po_line_item.includes(headerKey(h)));
  if(!hasPo||!hasLine){notify('Add columns named PO Number and PO Line Item before importing.');return;}
  const assetByName=new Map(drawingFiles.map(f=>[f.name.toLowerCase(),f]));const staged=[],firstByKey=new Map(),errors=[];
  for(let i=1;i<parsed.length;i++){if(parsed[i].every(v=>String(v).trim()===''))continue;try{const rec=importRecord(parsed[i],headers),key=`${rec.po_number.toLowerCase()}|${rec.po_line_item.toLowerCase()}`;let drawingFile=null;if(rec.drawing_reference){const ref=rec.drawing_reference.replaceAll('\\','/').split('/').pop().toLowerCase();drawingFile=assetByName.get(ref);if(!drawingFile)throw new Error(`Referenced drawing "${ref}" was not selected with the workbook.`);const ext=drawingFile.name.split('.').pop().toLowerCase();if(!['jpg','jpeg','pdf'].includes(ext)||drawingFile.size>5242880||drawingFile.size===0)throw new Error(`Drawing "${drawingFile.name}" must be JPG/JPEG/PDF and no larger than 5 MB.`);}const match=firstByKey.has(key)?firstByKey.get(key):mmsState.executions.find(x=>!x.deleted_at&&x.po_number.toLowerCase()===rec.po_number.toLowerCase()&&String(x.po_line_item).toLowerCase()===rec.po_line_item.toLowerCase());let entry;if(match){if(sameOrderData(match.record||match,rec))entry={record:rec,kind:'exact',target:match,drawingFile};else entry={record:rec,kind:'conflict',target:match,decision:'',drawingFile};}else entry={record:rec,kind:'new',drawingFile};staged.push(entry);if(!firstByKey.has(key))firstByKey.set(key,match||entry);}catch(error){errors.push(`Row ${i+1}: ${error.message}`);}}
  if(errors.length){notify(errors.slice(0,2).join(' '));return;}
  if(!staged.length){notify('No importable rows found.');return;}
  renderImportReview(file.name,staged);
}
function renderImportReview(fileName,staged){
  dialogContent.innerHTML=`<span class="dialog-eyebrow">ADMIN IMPORT · REVIEW BEFORE SAVING</span><h2>Review workbook</h2><p class="dialog-description">${esc(fileName)} · ${staged.length} rows checked. Nothing has been saved yet.</p><div class="import-summary"><span>${staged.filter(x=>x.kind==='new').length} new</span><span>${staged.filter(x=>x.kind==='exact').length} exact duplicates to skip</span><span>${staged.filter(x=>x.kind==='conflict').length} conflicts to resolve</span></div><div class="import-review-list">${staged.map((x,i)=>`<div class="import-review-row"><div><b>${esc(x.record.po_number)} / ${esc(x.record.po_line_item)}</b><small>${esc(x.record.description||x.record.item_code||'Execution record')}${x.record.drawing_reference?` · Drawing: ${esc(x.record.drawing_reference)}`:''}</small><em>${x.kind==='new'?'Ready to import':x.kind==='exact'?'Exact duplicate · keep existing':'Conflicting data'}</em></div>${x.kind==='conflict'?`<select class="field-input" data-import-decision="${i}"><option value="">Choose…</option><option value="first">Keep first</option><option value="second">Keep second</option><option value="both">Add both</option></select>`:''}</div>`).join('')}</div><div class="dialog-actions"><button class="button button-subtle" id="cancel-import">Cancel</button><button class="button button-primary" id="confirm-import">Confirm import</button></div>`;
  dialog.showModal();$('#cancel-import').onclick=()=>dialog.close();
  $('#confirm-import').onclick=async()=>{
    for(const select of document.querySelectorAll('[data-import-decision]'))if(!select.value){notify('Choose how to resolve each conflicting duplicate.');return;}
    const operations=[],accepted=[];
    for(let i=0;i<staged.length;i++){
      const item=staged[i];
      if(item.kind==='new'){operations.push({mode:'insert',record:item.record,linked:item.record._linked||{}});accepted.push({record:item.record,drawingFile:item.drawingFile});}
      if(item.kind==='exact')accepted.push({record:item.target.record||item.target,drawingFile:item.drawingFile,includeLinked:false});
      if(item.kind==='conflict'){
        const decision=$(`[data-import-decision="${i}"]`).value,target=item.target.record||item.target;
        if(decision==='both'){item.record.duplicate_exception=true;operations.push({mode:'insert',record:item.record,linked:item.record._linked||{}});accepted.push({record:item.record,drawingFile:item.drawingFile});}
        if(decision==='first')accepted.push({record:target,drawingFile:item.drawingFile,includeLinked:false});
        if(decision==='second'){
          if(item.target?.record&&item.target.kind==='new'){
            const keepId=item.target.record.execution_id;Object.assign(item.target.record,item.record,{execution_id:keepId,version:1});
            const insertOperation=operations.find(op=>op.mode==='insert'&&op.record===item.target.record);if(insertOperation)insertOperation.linked=item.record._linked||{};
            const attached=accepted.find(row=>row.record===item.target.record);if(attached)attached.drawingFile=item.drawingFile;
          }else{
            item.record.execution_id=target.execution_id;item.record.version=target.version;
            operations.push({mode:'update',record:item.record,linked:item.record._linked||{},target});
            accepted.push({record:item.record,target,drawingFile:item.drawingFile});
          }
        }
      }
    }
    let inserted=[];
    if(supabase&&currentUser&&operations.length){
      const payload=operations.map(({mode,record,linked})=>{const{total_rate,drawing_reference,_linked,...row}=record;return{mode,record:row,linked};});
      const{data:result,error}=await supabase.rpc('import_mms_batch',{p_operations:payload});
      if(error){notify(`Import failed or its response was lost. Refresh before retrying: ${error.message}`);return;}
      const savedRows=Array.isArray(result)?result:[];
      if(savedRows.length!==operations.length){notify('Import response was incomplete. Refresh the records before attempting another import.');return;}
      for(let i=0;i<operations.length;i++){
        const operation=operations[i],saved=savedRows[i];Object.assign(operation.record,saved);
        if(operation.mode==='insert'){inserted.push(saved);mmsState.executions.push(saved);}
        else if(operation.target)Object.assign(operation.target,saved);
      }
    }else{
      for(const operation of operations){
        const record=operation.record;
        if(operation.mode==='insert'){record.serial_no=Math.max(0,...mmsState.executions.map(x=>Number(x.serial_no)||0))+1;record.created_at=new Date().toISOString();record.updated_at=record.created_at;inserted.push(record);mmsState.executions.push(record);}
        else if(operation.target)Object.assign(operation.target,record,{version:(operation.target.version||0)+1,updated_at:new Date().toISOString()});
        const id=record.execution_id,linked=operation.linked||{};
        if(linked.inspection)mmsState.inspections.unshift({inspection_id:crypto.randomUUID(),execution_id:id,...linked.inspection});
        if(linked.dispatch)mmsState.dispatches.unshift({dispatch_id:crypto.randomUUID(),execution_id:id,...linked.dispatch});
        if(linked.invoice)mmsState.invoices.unshift({invoice_id:crypto.randomUUID(),execution_id:id,...linked.invoice});
        if(linked.plan)mmsState.plans.unshift({plan_id:crypto.randomUUID(),execution_id:id,...linked.plan,remaining_quantity:Number(linked.plan.planned_quantity||0)-Number(linked.plan.completed_quantity||0)});
      }
    }
    for(const item of accepted){const id=item.record.execution_id;if(item.drawingFile){const saved=await storeDrawingFile(item.drawingFile,id);if(saved)mmsState.drawings.unshift(saved);else notify('Execution and linked database rows were imported, but a referenced drawing could not be attached.');}}
    if(supabase&&currentUser)await loadMmsRemote();
    saveMms();renderMms();dialog.close();const updatedCount=operations.filter(x=>x.mode==='update').length;notify(`${inserted.length} execution record${inserted.length===1?'':'s'} added; ${updatedCount} updated; exact duplicates skipped.`);
  };
}
function showExecutionDetail(id){
  const x=executionFor(id);if(!x)return;
  const detail=$('#execution-detail'),admin=previewMode||role==='admin';
  const field=(label,value)=>`<div><small>${label}</small><b>${esc(value??'—')}</b></div>`;
  const groups=[['drawings','Drawings','drawing_id',r=>`${r.drawing_number||r.drawing_id} · Rev ${r.drawing_revision||'A'} · ${r.status||'Pending'} · ${r.file_name}`],['inspections','Inspections','inspection_id',r=>`${r.inspection_number?`${r.inspection_number} · `:''}${r.status}${r.result?` / ${r.result}`:''} · ${r.inspection_date||'Date not set'}${r.remarks?` · ${r.remarks}`:''}`],['dispatches','Dispatches','dispatch_id',r=>`${r.status} · ${Number(r.quantity||0).toLocaleString()} qty · ${r.lr_number||'No LR number'}${r.transport_name?` · ${r.transport_name}`:''}`],['invoices','Invoices','invoice_id',r=>`${r.invoice_number} · ${r.invoice_date||'Date not set'} · ${r.payment_status||'Unpaid'}${r.invoice_amount!=null?` · ${Number(r.invoice_amount).toLocaleString()}`:''}`],['plans','Monthly load plan','plan_id',r=>`${String(r.month).slice(0,7)} · ${r.planned_quantity} planned / ${r.completed_quantity} complete / ${r.remaining_quantity} remaining`]];
  detail.innerHTML=`<article class="panel execution-detail-card"><div class="panel-heading"><div><h2>${esc(x.po_number)} <span class="detail-line">/ Line ${esc(x.po_line_item)}</span></h2><p>${esc(x.description||'Execution record')} · UUID ${esc(x.execution_id)}</p></div><div class="execution-actions"><button class="button button-subtle" id="edit-execution">Edit record</button>${admin?(x.deleted_at?'<button class="button button-primary" id="restore-execution">Restore</button>':'<button class="button button-danger" id="delete-execution">Soft delete</button>'):''}<button class="button button-subtle" id="close-execution-detail">Close</button></div></div>${x.deleted_at?'<div class="deleted-banner">Deleted record · restore it to return it to active views.</div>':''}<div class="execution-detail-grid">${field('SERIAL NUMBER',x.serial_no??x.serial_number)}${field('SALES ORDER',x.sales_order_number)}${field('WBS',x.wbs)}${field('PO DATE',x.po_date)}${field('ITEM CODE',x.item_code)}${field('ORDER QUANTITY',x.order_quantity)}${field('TYPE OF WORK',x.type_of_work)}${field('MATERIAL RECEIVED',x.type_of_work==='Sub-Contracting'?(x.material_received?'Yes':'No'):'Not required')}${field('BASIC RATE',Number(x.basic_rate||0).toLocaleString())}${field(`TOTAL RATE INCLUDING ${Number(x.gst_rate??18)}% GST`,Number(x.total_rate||Number(x.basic_rate||0)*(1+Number(x.gst_rate??18)/100)).toLocaleString())}${field('SIZE / MATERIAL',`${x.size||'—'} / ${x.material||'—'}`)}${field('STANDARD',x.standard)}${field('INSPECTION CALL',x.inspection_call)}</div><div class="linked-record-grid">${groups.map(([key,title,idKey,format])=>{const list=mmsState[key].filter(r=>r.execution_id===id);return `<section><div class="linked-section-heading"><h3>${title} <span>${list.length}</span></h3><button class="button button-subtle" data-add-linked="${key}" ${x.deleted_at?'disabled':''}>＋ Add</button></div>${list.length?`<ul>${list.map(r=>`<li><span>${esc(format(r))}</span>${key!=='drawings'?`<button class="table-link" data-edit-linked="${key}:${esc(r[idKey])}">Edit</button>`:`<button class="table-link" data-open-drawing="${esc(r.file_path)}">Open</button>${r.status!=='Obsolete'?`<button class="table-link" data-revise-drawing="${esc(r.drawing_id)}">New revision</button>`:''}${admin&&r.status!=='Approved'&&r.status!=='Obsolete'?`<button class="table-link" data-approve-drawing="${esc(r.drawing_id)}">Approve</button>`:''}`}</li>`).join('')}</ul>`:'<p>No linked records yet.</p>'}</section>`;}).join('')}</div></article>`;
  detail.hidden=false;$('#close-execution-detail').onclick=()=>{detail.hidden=true;};$('#edit-execution').onclick=()=>openExecutionForm(x);
  $('#delete-execution')?.addEventListener('click',()=>setExecutionDeleted(x,true));$('#restore-execution')?.addEventListener('click',()=>setExecutionDeleted(x,false));
  detail.querySelectorAll('[data-add-linked]').forEach(b=>b.onclick=()=>openRelatedForm(b.dataset.addLinked,id));
  detail.querySelectorAll('[data-edit-linked]').forEach(b=>b.onclick=()=>{const [key,recordId]=b.dataset.editLinked.split(':');openRelatedForm(key,id,mmsState[key].find(r=>String(r[({drawings:'drawing_id',inspections:'inspection_id',dispatches:'dispatch_id',invoices:'invoice_id',plans:'plan_id'})[key]])===recordId));});
  detail.querySelectorAll('[data-open-drawing]').forEach(b=>b.onclick=()=>openDrawingFile(b.dataset.openDrawing));
  detail.querySelectorAll('[data-revise-drawing]').forEach(b=>b.onclick=()=>openRelatedForm('drawings',id,mmsState.drawings.find(r=>r.drawing_id===b.dataset.reviseDrawing)));
  detail.querySelectorAll('[data-approve-drawing]').forEach(b=>b.onclick=async()=>{const drawing=mmsState.drawings.find(r=>r.drawing_id===b.dataset.approveDrawing);if(!drawing)return;if(supabase&&currentUser){const{data:updated,error}=await supabase.from('drawings').update({status:'Approved'}).eq('drawing_id',drawing.drawing_id).select().maybeSingle();if(error||!updated){notify(`Could not approve drawing: ${error?.message||'Refresh the record and try again.'}`);return;}Object.assign(drawing,updated);}else{drawing.status='Approved';drawing.approved_at=new Date().toISOString();}saveMms();renderMms();showExecutionDetail(id);notify('Drawing approved.');});
  detail.scrollIntoView({behavior:'smooth',block:'nearest'});
}
async function setExecutionDeleted(record,deleted){
  if(!(previewMode||role==='admin'))return;
  if(!confirm(`${deleted?'Move':'Restore'} ${record.po_number} / ${record.po_line_item} ${deleted?'to deleted records':'to active records'}?`))return;
  const changes={deleted_at:deleted?new Date().toISOString():null,deleted_by:deleted?(currentUser?.id||null):null};
  if(supabase&&currentUser){const {data:updated,error}=await supabase.from('execution_records').update(changes).eq('execution_id',record.execution_id).eq('version',record.version).select().maybeSingle();if(error||!updated){notify(error?`Could not update record: ${error.message}`:'This record changed. Refresh and try again.');return;}Object.assign(record,updated);}
  else Object.assign(record,changes,{version:(record.version||0)+1});
  saveMms();renderMms();showExecutionDetail(record.execution_id);notify(deleted?'Record soft-deleted; linked data was kept.':'Record restored.');
}
function openExecutionForm(existing=null){
  if(supabase&&!currentUser){notify('Sign in with a company account to add execution records.');return;}
  if(existing&&supabase&&!currentUser){notify('Sign in to edit execution records.');return;}
  const admin=previewMode||role==='admin',disabled=(core)=>existing&&!admin&&core?'disabled':'';
  const f=(id,label,key,type='text',core=false)=>`<label class="field-label">${label}<input class="field-input" id="${id}" type="${type}" value="${esc(existing?.[key]??'')}" ${disabled(core)} ${type==='number'?'min="0" step="0.001"':''}></label>`;
  const work=existing?.type_of_work||'Sub-Contracting';
  openForm(existing?'Edit execution record':'New execution record','PO number and line item identify the order. Total rate is calculated from Basic Rate and GST.',`<div class="field-grid">${f('mms-po','PO number','po_number','text',true)}${f('mms-line','PO line item','po_line_item','text',true)}</div><div class="field-grid">${f('mms-sales-order','Sales order number','sales_order_number','text',true)}${f('mms-wbs','WBS','wbs','text',true)}</div><div class="field-grid">${f('mms-serial','Serial number','serial_number')}${f('mms-item-code','Item code','item_code','text',true)}</div>${f('mms-description','Description','description')}<div class="field-grid">${f('mms-size','Size','size')}${f('mms-material-text','Material','material')}</div>${f('mms-standard','Standard','standard')}<div class="field-grid">${f('mms-quantity','Order quantity','order_quantity','number',true)}<label class="field-label">Type of work<select class="field-input" id="mms-work-type">${['Sub-Contracting','Services','Bought Out'].map(x=>`<option ${work===x?'selected':''}>${x}</option>`).join('')}</select></label></div><div class="field-grid"><label class="field-label">Material received<select class="field-input" id="mms-material"><option value="true" ${existing?.material_received?'selected':''}>Yes</option><option value="false" ${existing&&!existing.material_received?'selected':''}>No</option></select></label>${f('mms-rate','Basic rate','basic_rate','number',true)}${f('mms-gst','GST rate (%)','gst_rate','number',true)}</div><div class="field-grid">${f('mms-po-date','PO date','po_date','date',true)}${f('mms-inspection-call','Inspection call','inspection_call','date')}</div>`,existing?'Save changes':'Create execution',async()=>{
    const po=$('#mms-po').value.trim(),line=$('#mms-line').value.trim();const required=['mms-sales-order','mms-wbs','mms-po','mms-line','mms-po-date','mms-item-code','mms-quantity','mms-rate'];if(required.some(id=>!$(`#${id}`).value.trim())){notify('Complete the required order, date, item, quantity, and rate fields.');return false;}if(!Number.isFinite(Number($('#mms-quantity').value))||Number($('#mms-quantity').value)<0||!Number.isFinite(Number($('#mms-rate').value))||Number($('#mms-rate').value)<0){notify('Quantity and rate must be valid non-negative numbers.');return false;}const gst=Number($('#mms-gst').value||18);if(!Number.isFinite(gst)||gst<0||gst>100){notify('GST rate must be between 0 and 100%.');return false;}const dup=mmsState.executions.find(x=>x.execution_id!==existing?.execution_id&&!x.deleted_at&&x.po_number.toLowerCase()===po.toLowerCase()&&String(x.po_line_item).toLowerCase()===line.toLowerCase());if(dup){notify('That PO number and line item already exists. Use the Excel conflict review for intentional duplicate records.');return false;}
    const type=$('#mms-work-type').value,record={...(existing||{}),execution_id:existing?.execution_id||crypto.randomUUID(),po_number:po,po_line_item:line,serial_number:$('#mms-serial').value.trim()||null,sales_order_number:$('#mms-sales-order').value.trim()||null,wbs:$('#mms-wbs').value.trim()||null,po_date:$('#mms-po-date').value||null,item_code:$('#mms-item-code').value.trim()||null,description:$('#mms-description').value.trim()||null,size:$('#mms-size').value.trim()||null,material:$('#mms-material-text').value.trim()||null,standard:$('#mms-standard').value.trim()||null,order_quantity:Number($('#mms-quantity').value),type_of_work:type,material_received:type==='Sub-Contracting'?$('#mms-material').value==='true':null,basic_rate:Number($('#mms-rate').value),gst_rate:gst,inspection_call:$('#mms-inspection-call').value||null};
    record.total_rate=Math.round(record.basic_rate*(1+record.gst_rate/100)*100)/100;
    if(supabase&&currentUser){const {execution_id,total_rate,version,...payload}=record;if(existing){const {data:latest,error:latestError}=await supabase.from('execution_records').select('*').eq('execution_id',execution_id).maybeSingle();if(latestError||!latest){notify(latestError?"Could not refresh record: "+latestError.message:"Record no longer exists. Refresh the page and try again.");return false;}const {data:updated,error}=await supabase.from('execution_records').update(payload).eq('execution_id',execution_id).eq('version',latest.version).select().maybeSingle();if(error||!updated){notify(error?"Could not save: "+error.message:"Another user saved changes first. Refresh this record before editing.");return false;}Object.assign(record,updated);}else{const {data:created,error}=await supabase.rpc('create_execution_record',{p_record:payload});const saved=Array.isArray(created)?created[0]:created;if(error||!saved){notify(`Could not save execution: ${error?.message||'The create operation returned no record.'}`);return false;}Object.assign(record,saved);}}
    else record.version=(existing?.version||0)+1;
    if(existing)Object.assign(existing,record);else mmsState.executions.unshift(record);saveMms();renderMms();if(existing)showExecutionDetail(record.execution_id);notify(existing?'Execution updated.':'Execution record saved.');
  });
  $('#mms-work-type').onchange=()=>{$('#mms-material').closest('.field-label').hidden=$('#mms-work-type').value!=='Sub-Contracting';};$('#mms-work-type').onchange();
}
function openRelatedForm(type,executionId,existing=null){
  const parent=executionFor(executionId);if(!parent||parent.deleted_at){notify('Restore the execution record before changing linked details.');return;}
  if(supabase&&!currentUser){notify('Sign in to manage linked records.');return;}
  const admin=previewMode||role==='admin';
  const cfg={drawings:['drawings','drawing_id','Drawing'],inspections:['inspections','inspection_id','Inspection'],dispatches:['dispatches','dispatch_id','Dispatch'],invoices:['invoices','invoice_id','Invoice'],plans:['plans','plan_id','Monthly load plan']}[type];if(!cfg)return;
  const title=cfg[2],dateVal=v=>v?String(v).slice(0,10):'';let fields='';
  if(type==='drawings')fields=`<div class="field-grid"><label class="field-label">Drawing ID<input class="field-input" id="related-drawing-number" value="${esc(existing?.drawing_number||'')}" required></label><label class="field-label">Revision<input class="field-input" id="related-drawing-revision" value="${esc(existing?.drawing_revision||'A')}" required></label></div><label class="field-label">Title<input class="field-input" id="related-drawing-title" value="${esc(existing?.drawing_title||'')}"></label><label class="field-label">Drawing file (JPG/JPEG/PDF · max 5 MB)<input class="field-input" id="related-file" type="file" accept=".jpg,.jpeg,.pdf,image/jpeg,application/pdf" required></label>${existing&&admin?`<label class="field-label">New revision status<select class="field-input" id="related-drawing-status">${['Pending','In Review','Approved'].map(s=>`<option ${s==='Pending'?'selected':''}>${s}</option>`).join('')}</select></label>`:''}<label class="field-label">Remarks<textarea class="field-input" id="related-remarks" rows="2">${esc(existing?.remarks||'')}</textarea></label><p class="login-hint">A replacement is saved as a new revision so the earlier file remains available.</p>`;
  if(type==='inspections')fields=`<div class="field-grid"><label class="field-label">Inspection number<input class="field-input" id="related-inspection-number" value="${esc(existing?.inspection_number||'')}"></label><label class="field-label">Type<input class="field-input" id="related-inspection-type" value="${esc(existing?.inspection_type||'')}"></label></div><label class="field-label">Status<select class="field-input" id="related-status">${['Pending','Requested','Scheduled','Complete','Rejected'].map(s=>`<option ${existing?.status===s?'selected':''}>${s}</option>`).join('')}</select></label><div class="field-grid"><label class="field-label">Result<select class="field-input" id="related-result">${['','Pass','Fail','Conditional'].map(s=>`<option value="${s}" ${existing?.result===s?'selected':''}>${s||'Not recorded'}</option>`).join('')}</select></label><label class="field-label">Inspection date<input class="field-input" id="related-date" type="date" value="${esc(dateVal(existing?.inspection_date))}"></label></div><div class="field-grid"><label class="field-label">Quantity inspected<input class="field-input" id="related-inspected" type="number" min="0" step="0.001" value="${esc(existing?.quantity_inspected??'')}"></label><label class="field-label">Passed<input class="field-input" id="related-passed" type="number" min="0" step="0.001" value="${esc(existing?.quantity_passed??'')}"></label><label class="field-label">Failed<input class="field-input" id="related-failed" type="number" min="0" step="0.001" value="${esc(existing?.quantity_failed??'')}"></label></div><label class="field-label">Inspector user ID<input class="field-input" id="related-inspector" value="${esc(existing?.inspector_id||'')}"></label><label class="field-label">Remarks<textarea class="field-input" id="related-remarks" rows="3">${esc(existing?.remarks||'')}</textarea></label>`;
  if(type==='dispatches')fields=`<label class="field-label">Status<select class="field-input" id="related-status">${['Pending','Ready','Dispatched','Delivered','Cancelled'].map(s=>`<option ${existing?.status===s?'selected':''}>${s}</option>`).join('')}</select></label><div class="field-grid"><label class="field-label">Quantity<input class="field-input" id="related-dispatch-quantity" type="number" min="0.001" step="0.001" value="${esc(existing?.quantity??'')}" required></label><label class="field-label">LR number<input class="field-input" id="related-lr" value="${esc(existing?.lr_number||'')}"></label><label class="field-label">Dispatch date<input class="field-input" id="related-date" type="date" value="${esc(dateVal(existing?.dispatch_date))}"></label></div><div class="field-grid"><label class="field-label">Transport<input class="field-input" id="related-transport" value="${esc(existing?.transport_name||'')}"></label><label class="field-label">Vehicle<input class="field-input" id="related-vehicle" value="${esc(existing?.vehicle_number||'')}"></label><label class="field-label">Driver<input class="field-input" id="related-driver" value="${esc(existing?.driver_name||'')}"></label></div><div class="field-grid"><label class="field-label">Customer<input class="field-input" id="related-customer" value="${esc(existing?.customer||'')}"></label><label class="field-label">Delivery address<input class="field-input" id="related-address" value="${esc(existing?.delivery_address||'')}"></label></div>${(previewMode||role==='admin')?`<label class="field-label">Admin override reason <span class="optional">Required when dispatch exceeds completed production</span><input class="field-input" id="related-override" value="${esc(existing?.quantity_override_reason||'')}"></label>`:''}<label class="field-label">Remarks<textarea class="field-input" id="related-remarks" rows="3">${esc(existing?.remarks||'')}</textarea></label>`;
  if(type==='invoices')fields=`<div class="field-grid"><label class="field-label">Invoice number<input class="field-input" id="related-invoice-number" value="${esc(existing?.invoice_number||'')}" required></label><label class="field-label">Invoice date<input class="field-input" id="related-date" type="date" value="${esc(dateVal(existing?.invoice_date))}"></label><label class="field-label">Amount<input class="field-input" id="related-invoice-amount" type="number" min="0" step="0.01" value="${esc(existing?.invoice_amount??'')}"></label></div><div class="field-grid"><label class="field-label">Payment status<select class="field-input" id="related-payment-status">${['Unpaid','Partially Paid','Paid','Overdue'].map(s=>`<option ${existing?.payment_status===s?'selected':''}>${s}</option>`).join('')}</select></label><label class="field-label">Due date<input class="field-input" id="related-due-date" type="date" value="${esc(dateVal(existing?.due_date))}"></label><label class="field-label">Paid date<input class="field-input" id="related-paid-date" type="date" value="${esc(dateVal(existing?.paid_at))}"></label></div><label class="field-label">Remarks<textarea class="field-input" id="related-remarks" rows="3">${esc(existing?.remarks||'')}</textarea></label>`;
  if(type==='plans')fields=`<label class="field-label">Month<input class="field-input" id="related-month" type="month" value="${esc(String(existing?.month||'').slice(0,7))}" required></label><div class="field-grid"><label class="field-label">Target quantity<input class="field-input" id="related-target" type="number" min="0" step="0.001" value="${esc(existing?.target_quantity??0)}"></label><label class="field-label">Planned quantity<input class="field-input" id="related-planned" type="number" min="0" step="0.001" value="${esc(existing?.planned_quantity??0)}"></label></div><div class="field-grid"><label class="field-label">Completed quantity<input class="field-input" id="related-completed" type="number" min="0" step="0.001" value="${esc(existing?.completed_quantity??0)}"></label><label class="field-label">LR number<input class="field-input" id="related-lr" value="${esc(existing?.lr_number||'')}"></label></div>`;
  openForm(`${existing&&type==='drawings'?'Upload new drawing revision':`${existing?'Edit':'Add'} ${title.toLowerCase()}`}`,`${esc(parent.po_number)} / line ${esc(parent.po_line_item)} · UUID-linked workflow`,fields,existing&&type==='drawings'?'Save revision':existing?'Save changes':`Save ${title.toLowerCase()}`,async()=>{
    const record={...(existing||{}),execution_id:executionId};
    if(type==='drawings'){
      const file=$('#related-file').files[0];if(!file){notify('Choose the new drawing file.');return false;}
      const drawingNumber=$('#related-drawing-number').value.trim(),revision=$('#related-drawing-revision').value.trim();if(!drawingNumber||!revision){notify('Drawing ID and revision are required.');return false;}if(existing&&revision===existing.drawing_revision){notify('Use a new revision value to preserve the previous drawing.');return false;}
      const metadata={drawing_number:drawingNumber,drawing_revision:revision,drawing_title:$('#related-drawing-title').value.trim()||null,status:existing&&admin?$('#related-drawing-status').value:'Pending',remarks:$('#related-remarks').value.trim()||null,supersedes_drawing_id:existing?.drawing_id||null};
      const saved=await storeDrawingFile(file,executionId,crypto.randomUUID(),metadata);if(!saved)return false;
      if(existing&&!supabase){const prior=mmsState.drawings.find(d=>d.drawing_id===existing.drawing_id);if(prior)prior.status='Obsolete';}
      Object.assign(record,saved);
    }else if(type==='inspections'){
      record.inspection_number=$('#related-inspection-number').value.trim()||null;record.inspection_type=$('#related-inspection-type').value.trim()||null;record.status=$('#related-status').value;record.result=$('#related-result').value||null;record.inspection_date=$('#related-date').value||null;record.inspector_id=$('#related-inspector').value.trim()||null;record.quantity_inspected=$('#related-inspected').value===''?null:Number($('#related-inspected').value);record.quantity_passed=$('#related-passed').value===''?null:Number($('#related-passed').value);record.quantity_failed=$('#related-failed').value===''?null:Number($('#related-failed').value);record.remarks=$('#related-remarks').value.trim()||null;
      const numbers=[record.quantity_inspected,record.quantity_passed,record.quantity_failed].filter(v=>v!==null);if(numbers.some(v=>!Number.isFinite(v)||v<0)||record.quantity_inspected!==null&&(record.quantity_passed||0)+(record.quantity_failed||0)>record.quantity_inspected){notify('Inspection quantities must be non-negative and passed plus failed cannot exceed inspected.');return false;}
    }
    else if(type==='dispatches'){record.status=$('#related-status').value;record.quantity=Number($('#related-dispatch-quantity').value);if(!Number.isFinite(record.quantity)||record.quantity<=0){notify('Dispatch quantity must be greater than zero.');return false;}record.lr_number=$('#related-lr').value.trim()||null;record.dispatch_date=$('#related-date').value||null;record.transport_name=$('#related-transport').value.trim()||null;record.vehicle_number=$('#related-vehicle').value.trim()||null;record.driver_name=$('#related-driver').value.trim()||null;record.customer=$('#related-customer').value.trim()||null;record.delivery_address=$('#related-address').value.trim()||null;record.quantity_override_reason=$('#related-override')?.value.trim()||null;record.remarks=$('#related-remarks').value.trim()||null;record.cancelled_at=record.status==='Cancelled'?(existing?.cancelled_at||new Date().toISOString()):null;}
    else if(type==='invoices'){record.invoice_number=$('#related-invoice-number').value.trim();if(!record.invoice_number){notify('Invoice number is required.');return false;}record.invoice_date=$('#related-date').value||null;record.invoice_amount=$('#related-invoice-amount').value===''?null:Number($('#related-invoice-amount').value);if(record.invoice_amount!==null&&(!Number.isFinite(record.invoice_amount)||record.invoice_amount<0)){notify('Invoice amount must be a non-negative number.');return false;}record.payment_status=$('#related-payment-status').value;record.due_date=$('#related-due-date').value||null;record.paid_at=$('#related-paid-date').value||null;record.remarks=$('#related-remarks').value.trim()||null;}
    else {const month=$('#related-month').value;if(!month){notify('Choose a plan month.');return false;}if(mmsState.plans.some(p=>p.plan_id!==existing?.plan_id&&p.execution_id===executionId&&String(p.month).slice(0,7)===month)){notify('A load plan already exists for this execution and month.');return false;}record.month=`${month}-01`;record.target_quantity=$('#related-target').value===''?0:Number($('#related-target').value);record.planned_quantity=$('#related-planned').value===''?0:Number($('#related-planned').value);record.completed_quantity=$('#related-completed').value===''?0:Number($('#related-completed').value);if([record.target_quantity,record.planned_quantity,record.completed_quantity].some(v=>!Number.isFinite(v)||v<0)||record.completed_quantity>record.planned_quantity){notify('Plan quantities must be non-negative and completed quantity cannot exceed planned quantity.');return false;}record.remaining_quantity=record.planned_quantity-record.completed_quantity;record.lr_number=$('#related-lr').value.trim()||null;}
    if(type!=='drawings'){
      const [collection,idKey]=cfg;record[idKey]=existing?.[idKey]||crypto.randomUUID();
      if(supabase&&currentUser){const table={plans:'monthly_load_plans'}[collection]||collection;let result;if(existing){let query=supabase.from(table).update(Object.fromEntries(Object.entries(record).filter(([k])=>!['created_at','updated_at','remaining_quantity',idKey].includes(k)))).eq(idKey,existing[idKey]);if(existing.updated_at)query=query.eq('updated_at',existing.updated_at);const {data:updated,error}=await query.select().maybeSingle();result={data:updated,error};}else{const payload={...record};delete payload.remaining_quantity;const{data:created,error}=await supabase.from(table).insert(payload).select().single();result={data:created,error};}if(result.error||!result.data){notify(result.error?`Could not save ${title.toLowerCase()}: ${result.error.message}`:'Another user changed this record. Refresh it before saving.');return false;}Object.assign(record,result.data);}
      else if(!existing)record.created_at=new Date().toISOString();
      const arr=mmsState[collection];if(existing)Object.assign(existing,record);else arr.unshift(record);
    }else {mmsState.drawings.unshift(record);}
    saveMms();renderMms();showExecutionDetail(executionId);notify(`${title} ${existing?'updated':'saved'}.`);
  });
}
async function openDrawingFile(path){
  if(localDrawingUrls.has(path)){window.open(localDrawingUrls.get(path),'_blank','noopener');return;}
  if(supabase&&currentUser&&!String(path).startsWith('local:')){
    const preview=window.open('about:blank','_blank');
    if(!preview){notify('Allow pop-ups for this app to open drawing files.');return;}
    preview.opener=null;
    const{data,error}=await supabase.storage.from('mms-drawings').createSignedUrl(path,3600);
    if(error||!data?.signedUrl){preview.close();notify(`Could not open drawing: ${error?.message||'No signed file URL was returned.'}`);return;}
    preview.location.replace(data.signedUrl);return;
  }
  notify('This sample drawing has metadata only. Upload a file to preview it here.');
}
async function storeDrawingFile(file,executionId,drawingId=crypto.randomUUID(),metadata={}){
  const ext=file.name.split('.').pop().toLowerCase(),expectedMime=ext==='pdf'?'application/pdf':'image/jpeg';if(!['jpg','jpeg','pdf'].includes(ext)||file.size>5242880||file.size===0||file.type&&file.type!==expectedMime){notify('Choose a matching JPG, JPEG, or PDF file up to 5 MB.');return null;}
  const path=`${executionId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`;
  const record={...metadata,drawing_id:drawingId,execution_id:executionId,file_name:file.name,file_path:path,file_type:ext,file_size:file.size,uploaded_at:new Date().toISOString()};
  if(supabase&&currentUser){const{error:uploadError}=await supabase.storage.from('mms-drawings').upload(path,file,{contentType:ext==='pdf'?'application/pdf':'image/jpeg',upsert:false});if(uploadError){notify(`Drawing upload failed: ${uploadError.message}`);return null;}record.uploaded_by=currentUser.id;let saved,error;if(metadata.supersedes_drawing_id){({data:saved,error}=await supabase.rpc('save_drawing_revision',{p_record:record}));saved=Array.isArray(saved)?saved[0]:saved;}else{({data:saved,error}=await supabase.from('drawings').insert(record).select().single());}if(error||!saved){await supabase.storage.from('mms-drawings').remove([path]);notify(`Drawing metadata was not saved: ${error?.message||'The revision operation returned no record.'}`);return null;}Object.assign(record,saved);}
  else{record.file_path=`local:${drawingId}`;localDrawingUrls.set(record.file_path,URL.createObjectURL(file));}
  return record;
}
async function exportMms(){
  let rows=mmsRecords(mmsTab).filter(x=>{const parent=mmsTab==='executions'?x:x.execution;return !parent?.deleted_at||showDeleted;}).map(x=>{if(mmsTab==='executions')return {...x,total_rate:x.total_rate??Math.round(Number(x.basic_rate||0)*1.18*100)/100};const flat={...x};delete flat.execution;flat.po_number=x.execution?.po_number||'';flat.po_line_item=x.execution?.po_line_item||'';return flat;});
  if(!rows.length){notify('There are no records in this view to export.');return;}
  if(supabase&&currentUser){const{error}=await supabase.rpc('log_mms_export',{p_table:mmsTab,p_row_count:rows.length});if(error){notify(`Export was not created because the audit event could not be saved: ${error.message}`);return;}}
  try{const XLSX=await loadXlsx();const book=XLSX.utils.book_new(),sheet=XLSX.utils.json_to_sheet(rows);XLSX.utils.book_append_sheet(book,sheet,mmsLabels[mmsTab].slice(0,31));const bytes=XLSX.write(book,{bookType:'xlsx',type:'array'});downloadFile(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),`mms-${mmsTab}.xlsx`);}
  catch{const cols=Object.keys(rows[0]);const csv=[cols.join(','),...rows.map(row=>cols.map(key=>`"${String(row[key]??'').replaceAll('"','""')}"`).join(','))].join('\r\n');downloadFile(new Blob([csv],{type:'text/csv'}),`mms-${mmsTab}.csv`);notify('Excel library unavailable; exported this view as CSV.');}
}
function downloadFile(blob,name){const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function formatDate(date){if(!date)return '—';return new Date(`${date}T00:00:00`).toLocaleDateString('en-US',{month:'short',day:'numeric'});}
function renderRows(projects){$('#project-rows').innerHTML=projects.length?projects.slice(0,5).map(projectRow).join(''):'<tr><td colspan="6" class="empty-state">No projects match this view.</td></tr>';document.querySelectorAll('[data-view-project]').forEach(b=>b.onclick=()=>openProjectDetails(b.dataset.viewProject));}
function renderProjectLibrary(){
  const term=librarySearch.toLowerCase();const projects=data.projects.filter(p=>(libraryStatus==='All'||p.status===libraryStatus)&&`${p.name} ${p.po} ${departmentName(p.department)} ${p.sub} ${p.owner} ${p.status}`.toLowerCase().includes(term));
  $('#project-library-rows').innerHTML=projects.length?projects.map(p=>`<tr><td><button class="table-link project-name-link" data-project-detail="${esc(p.id)}">${esc(p.name)}</button></td><td>${esc(departmentName(p.department))}</td><td>${esc(p.sub||'—')}</td><td>${esc(p.po||'—')}</td><td>${statusPill(p.status)}</td><td>${esc(p.due||'—')}</td><td>${esc(p.owner||'—')}</td><td>${esc(p.updated_at?new Date(p.updated_at).toLocaleDateString():p.updated||'—')}</td><td><button class="row-more" data-project-detail="${esc(p.id)}" aria-label="View ${esc(p.name)}">↗</button></td></tr>`).join(''):'<tr><td colspan="9" class="empty-state">No projects match this view.</td></tr>';
  $('#project-library-count').textContent=`Showing ${projects.length} of ${data.projects.length} projects`;
  document.querySelectorAll('[data-project-detail]').forEach(b=>b.onclick=()=>openProjectDetails(b.dataset.projectDetail));
}
function openProjectDetails(id){
  const p=data.projects.find(x=>String(x.id)===String(id));if(!p)return;const admin=!supabase||role==='admin';
  const dateLabel=value=>value?new Date(value).toLocaleString():'—';
  dialogContent.innerHTML=`<span class="dialog-eyebrow">PROJECT REGISTER · READ ONLY</span><h2>${esc(p.name)}</h2><p class="dialog-description">Project details. This view does not allow edits.</p><div class="project-detail-grid"><div><small>PROJECT ID</small><b>${esc(p.id||'—')}</b></div><div><small>DEPARTMENT</small><b>${esc(departmentName(p.department))}</b></div><div><small>SUB-DEPARTMENT</small><b>${esc(p.sub||'—')}</b></div><div><small>PO NUMBER</small><b>${esc(p.po||'—')}</b></div><div><small>STATUS</small><b>${esc(p.status||'—')}</b></div><div><small>DUE DATE</small><b>${esc(p.due||'—')}</b></div><div><small>OWNER</small><b>${esc(p.owner||'—')}</b></div><div><small>CREATED</small><b>${esc(dateLabel(p.created_at))}</b></div><div><small>LAST UPDATED</small><b>${esc(p.updated_at?dateLabel(p.updated_at):p.updated||'—')}</b></div></div><div class="dialog-actions project-detail-actions">${admin?'<button class="button button-danger" id="delete-project-detail">Delete project</button>':''}<button class="button button-subtle" id="close-project-detail">Close</button></div>`;
  dialog.showModal();$('#close-project-detail').onclick=()=>dialog.close();$('#delete-project-detail')?.addEventListener('click',async()=>{if(!confirm(`Delete ${p.name}? This removes it from the project register.`))return;const error=await deleteProjectRemote(p.id);if(error){notify(`Could not delete project: ${error.message}`);return;}data.projects=data.projects.filter(x=>String(x.id)!==String(p.id));persist();renderProjectLibrary();dialog.close();notify('Project deleted.');});
}
function renderActivities(){ $('#activity-list').innerHTML=data.activities.slice(0,3).map(a=>`<div class="activity-item"><span class="activity-avatar ${esc(a.color)}">${esc(a.initials)}</span><div><p>${a.text}</p><small>${esc(a.time)}</small></div></div>`).join(''); }
function render(){
  renderDepartments();
  const matching=data.projects.filter(p=>(activeStatus==='All'||p.status===activeStatus)&&`${p.name} ${p.po} ${departmentName(p.department)} ${p.sub}`.toLowerCase().includes(searchText.toLowerCase()));
  renderRows(matching); $('#table-count').textContent=`Showing ${Math.min(matching.length,5)} of ${matching.length} project${matching.length===1?'':'s'}`;
  $('#active-value').textContent=data.projects.filter(p=>p.status!=='Completed').length; $('#pending-value').textContent=data.projects.filter(p=>p.status==='On hold').length;
  const nowForMonth=new Date(),monthKey=`${nowForMonth.getFullYear()}-${String(nowForMonth.getMonth()+1).padStart(2,'0')}`;$('#due-this-month').textContent=data.projects.filter(p=>p.status!=='Completed'&&p.due?.startsWith(monthKey)).length;
  $('#completed-value').textContent=data.projects.filter(p=>p.status==='Completed').length; $('#target-value').textContent=data.target;
  const completed=Number($('#completed-value').textContent), pct=data.target?Math.min(100,Math.round(completed/data.target*100)):0;
  $('#target-percent').textContent=`${pct}%`; $('#target-progress-bar').style.width=`${pct}%`; $('#donut-percent').innerHTML=`${pct}<span>%</span>`; $('#legend-completed').textContent=completed; $('#legend-remaining').textContent=Math.max(0,data.target-completed); $('#legend-target').textContent=`${data.target} projects`; $('.donut').style.setProperty('--progress',`${pct*3.6}deg`);
  $('#department-count').textContent=data.departments.length; $('#project-nav-count').textContent=String(data.projects.length).padStart(2,'0'); renderActivities();
  renderProjectLibrary();
  const now=new Date(); $('#today-label').textContent=now.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
  $('#connection-label').textContent=supabase?(currentUser?'Live sync enabled':'Sign in to sync'):'Local demo data';
  $('#profile-display-name').textContent=currentUser?displayName:'Alex Morgan'; $('#profile-role').textContent=currentUser?(role==='admin'?'Administrator':'Team member'):'Administrator'; $('#greeting-name').textContent=(currentUser?displayName:'Alex').split(' ')[0];
  if(currentUser){const initials=displayName.split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase();$('#profile-avatar').textContent=initials;$('#top-account').textContent=initials;}
  renderMms();
}
function setView(view){
  const execution=view==='execution';
  const projects=view==='projects';document.body.dataset.view=execution?'execution':projects?'projects':'overview';
  $('#execution-workspace').hidden=!execution;
  $('#mms-dashboard').hidden=execution||projects;
  $('.page-content > .welcome-row').hidden=execution||projects;
  $('.metric-grid').hidden=execution||projects;
  $('.content-grid').hidden=execution||projects;
  $('#project-library').hidden=!projects;
  document.querySelectorAll('[data-view-link]').forEach(a=>a.classList.toggle('active',a.dataset.viewLink===(execution?'execution':view==='projects'?'projects':'overview')));
  $('.breadcrumbs b').textContent=execution?'Execution records':projects?'All projects':'Overview';
  if(projects)renderProjectLibrary();
  if(execution)renderMms();
}
function openForm(title,description,body,submitLabel,onSubmit){ dialogDirty=false;dialogContent.innerHTML=`<span class="dialog-eyebrow">MATERIALOS WORKSPACE</span><h2>${title}</h2><p class="dialog-description">${description}</p>${body}<div class="dialog-actions"><button class="button button-subtle" type="button" id="dialog-cancel">Cancel</button><button class="button button-primary" type="button" id="dialog-submit">${submitLabel}</button></div>`;if(!dialog.open)dialog.showModal();dialogContent.querySelectorAll('input,select,textarea').forEach(control=>{control.addEventListener('input',()=>dialogDirty=true);control.addEventListener('change',()=>dialogDirty=true);});$('#dialog-cancel').onclick=()=>{if(dialogDirty&&!confirm('Discard unsaved changes?'))return;dialogDirty=false;dialog.close('cancel');};$('#dialog-submit').onclick=async()=>{const result=await onSubmit();if(result!==false){dialogDirty=false;dialog.close('saved');}}; }
function addDepartment(){if(!canManage())return;openForm('Add a department','Create a space for another team to organize its work.',`<label class="field-label">Department name<input class="field-input" id="department-name" placeholder="e.g. Quality Assurance" maxlength="60" required></label><label class="field-label">First sub-department <span class="optional">Optional</span><input class="field-input" id="subdepartment-name" placeholder="e.g. Inspections" maxlength="60"></label>`, 'Add department',async()=>{const name=$('#department-name').value.trim();if(!name){notify('Enter a department name.');return false;}if(data.departments.some(d=>d.name.toLowerCase()===name.toLowerCase())){notify('That department already exists.');return false;}const item={id:crypto.randomUUID(),name,subs:$('#subdepartment-name').value.trim()?[$('#subdepartment-name').value.trim()]:[],color:['violet','blue','pink','orange','green','amber','cyan'][data.departments.length%7]};data.departments.push(item);await syncDepartment(item);persist();notify('Department added.');}); }
function editDepartment(id){if(!canManage())return;const d=data.departments.find(x=>x.id===id);if(!d)return;openForm('Edit department','Update this department or remove it from the workspace.',`<label class="field-label">Department name<input class="field-input" id="department-name" value="${esc(d.name)}" maxlength="60" required></label><div class="destructive-row"><div><b>Remove department</b><small>Projects in this department will become unassigned.</small></div><button class="button button-danger" type="button" id="delete-department">Remove</button></div>`, 'Save changes',async()=>{const name=$('#department-name').value.trim();if(!name){notify('Enter a department name.');return false;}d.name=name;await syncDepartment(d);persist();notify('Department updated.');});$('#delete-department').onclick=async()=>{if(!confirm(`Remove ${d.name} and its sub-departments?`))return;data.departments=data.departments.filter(x=>x.id!==id);data.projects.forEach(p=>{if(p.department===id)p.department=null;});await deleteDepartmentRemote(id);persist();dialog.close();notify('Department removed.');}; }
function addSubdepartment(id){if(!canManage())return;const d=data.departments.find(x=>x.id===id);openForm('Add a sub-department',`Add a sub-team under ${esc(d.name)}.`,`<label class="field-label">Sub-department name<input class="field-input" id="subdepartment-name" placeholder="e.g. Vendor Management" maxlength="60" required></label>`,'Add sub-department',async()=>{const name=$('#subdepartment-name').value.trim();if(!name){notify('Enter a sub-department name.');return false;}if(d.subs.some(x=>x.toLowerCase()===name.toLowerCase())){notify('That sub-department already exists.');return false;}d.subs.push(name);await syncDepartment(d);persist();notify('Sub-department added.');}); }
function editSubdepartment(id,oldName){if(!canManage())return;const d=data.departments.find(x=>x.id===id);if(!d)return;openForm('Edit sub-department',`Update this sub-team in ${esc(d.name)}.`,`<label class="field-label">Sub-department name<input class="field-input" id="subdepartment-name" value="${esc(oldName)}" maxlength="60" required></label><div class="destructive-row"><div><b>Remove sub-department</b><small>Existing projects keep their saved sub-department label.</small></div><button class="button button-danger" type="button" id="delete-subdepartment">Remove</button></div>`,'Save changes',async()=>{const name=$('#subdepartment-name').value.trim();if(!name){notify('Enter a sub-department name.');return false;}if(d.subs.some(x=>x.toLowerCase()===name.toLowerCase()&&x!==oldName)){notify('That sub-department already exists.');return false;}d.subs=d.subs.map(x=>x===oldName?name:x);data.projects.forEach(p=>{if(p.department===id&&p.sub===oldName)p.sub=name;});await syncDepartment(d);for(const p of data.projects.filter(p=>p.department===id&&p.sub===name))await syncProject(p);persist();notify('Sub-department updated.');});$('#delete-subdepartment').onclick=async()=>{if(!confirm(`Remove ${oldName}?`))return;d.subs=d.subs.filter(x=>x!==oldName);await syncDepartment(d);persist();dialog.close();notify('Sub-department removed.');}; }
function editProject(id){const p=data.projects.find(x=>x.id===id);if(!p)return;if(!canEdit())return;openProjectForm(p);}
function openProjectForm(project=null){if(!canEdit())return;const p=project||{name:'',sub:'',department:data.departments[0]?.id||'',po:'',status:'Planning',due:''};const options=data.departments.map(d=>`<option value="${esc(d.id)}" ${d.id===p.department?'selected':''}>${esc(d.name)}</option>`).join('');openForm(project?'Edit project':'Create a project','Track project progress, due dates, and its purchase order.',`<label class="field-label">Project name<input class="field-input" id="project-name" value="${esc(p.name)}" maxlength="100" placeholder="e.g. Warehouse expansion" required></label><div class="field-grid"><label class="field-label">Department<select class="field-input" id="project-department">${options}</select></label><label class="field-label">Sub-department<input class="field-input" id="project-sub" value="${esc(p.sub)}" list="sub-options" placeholder="Choose or type"><datalist id="sub-options"></datalist></label></div><div class="field-grid"><label class="field-label">PO number<input class="field-input" id="project-po" value="${esc(p.po)}" placeholder="e.g. PO-2026-0123"></label><label class="field-label">Status<select class="field-input" id="project-status">${['Planning','In progress','On hold','Completed'].map(s=>`<option ${p.status===s?'selected':''}>${s}</option>`).join('')}</select></label></div><label class="field-label">Due date<input class="field-input" id="project-due" type="date" value="${esc(p.due)}"></label>${project&&role==='admin'?'<div class="destructive-row"><div><b>Delete project</b><small>Remove this project and its details.</small></div><button class="button button-danger" type="button" id="delete-project">Delete</button></div>':''}`,project?'Save changes':'Create project',async()=>{const name=$('#project-name').value.trim();if(!name){notify('Enter a project name.');return false;}Object.assign(p,{name,department:$('#project-department').value,sub:$('#project-sub').value.trim(),po:$('#project-po').value.trim(),status:$('#project-status').value,due:$('#project-due').value});if(!project){p.id=crypto.randomUUID();p.owner=currentUser?displayName:'Alex Morgan';p.initials=(currentUser?displayName:'Alex Morgan').split(' ').map(x=>x[0]).join('').slice(0,2).toUpperCase();p.color='blue';p.updated='Just now';data.projects.unshift(p);data.activities.unshift({initials:p.initials,color:'blue',text:`${esc(p.owner)} created <b>${esc(name)}</b>`,time:'Just now'});}await syncProject(p);persist();notify(project?'Project updated.':'Project created.');});if(project&&role==='admin')$('#delete-project').onclick=async()=>{if(!confirm(`Delete ${p.name}?`))return;data.projects=data.projects.filter(x=>x.id!==p.id);await deleteProjectRemote(p.id);persist();dialog.close();notify('Project deleted.');};$('#project-department').onchange=()=>{const d=data.departments.find(x=>x.id===$('#project-department').value);$('#sub-options').innerHTML=(d?.subs||[]).map(x=>`<option value="${esc(x)}">`).join('');};$('#project-department').onchange(); }
function canManage(){if(!supabase)return true;if(!currentUser){notify('Sign in with a company account to manage departments.');return false;}if(role==='admin')return true;notify('Department changes are restricted to administrators.');return false;}
function canEdit(){if(!supabase)return true;if(currentUser)return true;notify('Sign in with a company account to manage projects.');return false;}
function accountDialog(){if(!supabase){notify('Local preview mode is using sample data.');return;}if(currentUser){openForm('Your account','Signed in to the company workspace.',`<div class="account-info"><span class="avatar">${esc((currentUser.email||'U').slice(0,2).toUpperCase())}</span><div><b>${esc(currentUser.email)}</b><small>${esc(role==='admin'?'Administrator':'Team member')}</small></div></div>${role==='admin'?'<button class="button button-subtle user-management-open" id="user-management">Manage user roles</button>':''}`,'Sign out',async()=>{await supabase.auth.signOut();currentUser=null;role='user';render();notify('Signed out.');});$('#user-management')?.addEventListener('click',openUserManagement);return;}openForm('Welcome back','Sign in with your company ID and password.',`<label class="field-label">Company ID (email)<input class="field-input" id="login-email" type="email" autocomplete="username" placeholder="you@company.com" required></label><label class="field-label">Password<input class="field-input" id="login-password" type="password" autocomplete="current-password" placeholder="Your password" required></label><p class="login-hint">Your administrator provides your login credentials.</p>`,'Sign in',async()=>{const email=$('#login-email').value.trim(),password=$('#login-password').value;if(!email||!password){notify('Enter your company ID and password.');return false;}const {error}=await supabase.auth.signInWithPassword({email,password});if(error){notify(error.message);return false;}await loadSession();render();notify('Welcome back.');}); }
async function openUserManagement(){
  if(role!=='admin'||!currentUser){notify('User role management is restricted to administrators.');return;}
  const{data:users,error}=await supabase.from('profiles').select('id,email,display_name,role,is_active,department,created_at').order('created_at');if(error){notify(`Could not load users: ${error.message}`);return;}
  dialogContent.innerHTML=`<span class="dialog-eyebrow">ADMINISTRATION</span><h2>Users and roles</h2><p class="dialog-description">Create employee accounts in Supabase Auth. Role, department, and active status are enforced by database policies.</p><div class="dialog-actions"><button class="button button-primary" id="create-user">Create user</button></div><div class="user-role-list">${users.map(u=>`<div class="user-role-row"><div><b>${esc(u.display_name||u.email||'Team member')}</b><small>${esc(u.email||u.id)}${u.department?` · ${esc(u.department)}`:''}</small></div><select class="field-input" data-user-role="${esc(u.id)}" aria-label="Role for ${esc(u.email||u.id)}"><option value="user" ${u.role==='user'?'selected':''}>User</option><option value="admin" ${u.role==='admin'?'selected':''}>Admin</option></select><button class="button button-subtle" type="button" data-user-active="${esc(u.id)}" ${u.id===currentUser.id?'disabled title="You cannot deactivate your own account here"':''}>${u.is_active?'Deactivate':'Activate'}</button></div>`).join('')}</div><div class="dialog-actions"><button class="button button-subtle" id="open-audit-log">Audit log</button><button class="button button-subtle" id="close-user-management">Close</button></div>`;
  $('#close-user-management').onclick=()=>dialog.close();if(!dialog.open)dialog.showModal();
  dialog.querySelectorAll('[data-user-role]').forEach(select=>select.onchange=async()=>{if(select.dataset.userRole===currentUser.id&&select.value!=='admin'){notify('Assign another administrator before changing your own role.');await openUserManagement();return;}const{error:updateError}=await supabase.from('profiles').update({role:select.value}).eq('id',select.dataset.userRole);if(updateError){notify(`Could not change role: ${updateError.message}`);await openUserManagement();return;}notify('User role updated.');});
  dialog.querySelectorAll('[data-user-active]').forEach(button=>button.onclick=async()=>{const user=users.find(x=>x.id===button.dataset.userActive);if(!user)return;const{error:updateError}=await supabase.from('profiles').update({is_active:!user.is_active}).eq('id',user.id);if(updateError){notify(`Could not update account: ${updateError.message}`);await openUserManagement();return;}notify(user.is_active?'User deactivated.':'User activated.');await openUserManagement();});
  $('#open-audit-log').onclick=openAuditLog;
  $('#create-user').onclick=()=>openForm('Create user account','Set an initial password and role. The employee can change it after signing in.',`<label class="field-label">Name<input class="field-input" id="new-user-name" maxlength="100" required></label><label class="field-label">Work email<input class="field-input" id="new-user-email" type="email" required></label><label class="field-label">Initial password<input class="field-input" id="new-user-password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label><div class="field-grid"><label class="field-label">Role<select class="field-input" id="new-user-role"><option value="user">User</option><option value="admin">Admin</option></select></label><label class="field-label">Department<input class="field-input" id="new-user-department" maxlength="80"></label></div>`, 'Create account',async()=>{const body={display_name:$('#new-user-name').value.trim(),email:$('#new-user-email').value.trim(),password:$('#new-user-password').value,role:$('#new-user-role').value,department:$('#new-user-department').value.trim()};if(!body.display_name||!body.email||body.password.length<12){notify('Enter a name, valid email, and password with at least 12 characters.');return false;}const{error:functionError}=await supabase.functions.invoke('admin-create-user',{body});if(functionError){notify(`Could not create user: ${functionError.message}`);return false;}notify('User account created.');setTimeout(openUserManagement,0);return true;});
}
async function openAuditLog(){
  if(role!=='admin'||!currentUser){notify('Audit logs are restricted to administrators.');return;}
  const{data:entries,error}=await supabase.from('audit_logs').select('audit_id,actor_id,action,table_name,record_id,old_values,new_values,created_at').order('created_at',{ascending:false}).limit(200);
  if(error){notify(`Could not load audit log: ${error.message}`);return;}
  dialogContent.innerHTML=`<span class="dialog-eyebrow">ADMINISTRATION</span><h2>Audit log</h2><p class="dialog-description">Latest 200 recorded changes. Records are written by database triggers.</p><div class="import-review-list">${(entries||[]).map(e=>`<div class="import-review-row"><div><b>${esc(e.action)} · ${esc(e.table_name)} · ${esc(e.record_id||'—')}</b><small>${esc(e.created_at?new Date(e.created_at).toLocaleString():'')} · ${esc(e.actor_id||'system')}</small><small>${esc(JSON.stringify(e.new_values||e.old_values||{}).slice(0,320))}</small></div></div>`).join('')||'<p>No audit events yet.</p>'}</div><div class="dialog-actions"><button class="button button-subtle" id="close-audit-log">Close</button></div>`;
  $('#close-audit-log').onclick=()=>dialog.close();if(!dialog.open)dialog.showModal();
}
function setAuthScreen(show){$('#auth-screen').classList.toggle('hidden',!show);$('.app-shell').hidden=show;}
async function signInFromPage(event){event.preventDefault();const errorBox=$('#auth-error');errorBox.textContent='';const email=$('#auth-email').value.trim(),password=$('#auth-password').value;const button=$('.auth-submit');button.disabled=true;button.textContent='Signing in…';const {error}=await supabase.auth.signInWithPassword({email,password});button.disabled=false;button.innerHTML='Sign in <span>→</span>';if(error){errorBox.textContent='We couldn’t sign you in with those credentials.';return;}await loadSession();if(!currentUser){setAuthScreen(true);return;}await loadRemote();setAuthScreen(false);render();}
async function loadSession(){const {data:sessionData}=await supabase.auth.getSession();currentUser=sessionData.session?.user||null;if(currentUser){const {data:profile,error}=await supabase.from('profiles').select('role,display_name,is_active').eq('id',currentUser.id).maybeSingle();if(error||!profile||profile.is_active===false){await supabase.auth.signOut();currentUser=null;role='user';if($('#auth-error'))$('#auth-error').textContent='This account is inactive or its profile could not be loaded. Contact your administrator.';return;}role=profile.role||'user';displayName=profile.display_name||currentUser.email?.split('@')[0]||'Team member';} }
async function loadRemote(){if(!supabase||!currentUser)return;const [depts,projects,settings]=await Promise.all([supabase.from('departments').select('id,name,color,subdepartments').order('name'),supabase.from('projects').select('*').order('updated_at',{ascending:false}),supabase.from('workspace_settings').select('annual_target').eq('id',1).maybeSingle()]);if(depts.error||projects.error){notify('Could not load company data. Check the Supabase schema and access policies.');return;}data.departments=(depts.data||[]).map(d=>({id:d.id,name:d.name,color:d.color||'blue',subs:d.subdepartments||[]}));data.projects=(projects.data||[]).map(p=>({...p,owner:p.owner_name||'Team member',initials:(p.owner_name||'TM').split(' ').map(x=>x[0]).join('').slice(0,2).toUpperCase(),color:data.departments.find(d=>d.id===p.department_id)?.color||'blue',department:p.department_id,sub:p.subdepartment||'',po:p.po_number||'',due:p.due_date||''}));data.target=settings.data?.annual_target||24;render();
  await loadMmsRemote();
  await loadSavedViews();
  if(!realtimeChannel)realtimeChannel=supabase.channel('company-dashboard').on('postgres_changes',{event:'*',schema:'public',table:'projects'},()=>loadRemote()).on('postgres_changes',{event:'*',schema:'public',table:'departments'},()=>loadRemote()).on('postgres_changes',{event:'*',schema:'public',table:'workspace_settings'},()=>loadRemote()).on('postgres_changes',{event:'*',schema:'public',table:'execution_records'},()=>loadMmsRemote()).on('postgres_changes',{event:'*',schema:'public',table:'drawings'},()=>loadMmsRemote()).on('postgres_changes',{event:'*',schema:'public',table:'inspections'},()=>loadMmsRemote()).on('postgres_changes',{event:'*',schema:'public',table:'dispatches'},()=>loadMmsRemote()).on('postgres_changes',{event:'*',schema:'public',table:'invoices'},()=>loadMmsRemote()).on('postgres_changes',{event:'*',schema:'public',table:'monthly_load_plans'},()=>loadMmsRemote()).subscribe();
}
async function loadMmsRemote(){
  if(!supabase||!currentUser)return;
  const tables=[['executions','execution_records'],['drawings','drawings'],['inspections','inspections'],['dispatches','dispatches'],['invoices','invoices'],['plans','monthly_load_plans']];
  const results=await Promise.all(tables.map(([,table])=>supabase.from(table).select('*')));
  const failed=results.find(r=>r.error);
  if(failed){notify(`Could not load MMS records: ${failed.error.message}`);return;}
  for(let i=0;i<tables.length;i++)mmsState[tables[i][0]]=results[i].data||[];
  saveMms();renderMms();
}
async function syncProject(p){if(!supabase||!currentUser)return;const payload={name:p.name,department_id:p.department||null,subdepartment:p.sub||null,po_number:p.po||null,status:p.status,due_date:p.due||null,owner_name:p.owner||currentUser.email};const {error}=await supabase.from('projects').upsert({...payload,id:p.id});if(error)notify(`Saved locally. Sync failed: ${error.message}`);}
async function deleteProjectRemote(id){if(supabase&&currentUser){const{error}=await supabase.from('projects').delete().eq('id',id);return error;}return null;}
async function syncDepartment(d){if(!supabase||!currentUser)return;const {error}=await supabase.from('departments').upsert({id:d.id,name:d.name,color:d.color,subdepartments:d.subs});if(error)notify(`Saved locally. Sync failed: ${error.message}`);}
async function deleteDepartmentRemote(id){if(supabase&&currentUser)await supabase.from('departments').delete().eq('id',id);}
function bind(){
  $('#auth-form').onsubmit=signInFromPage;$('#add-department').onclick=addDepartment;$('#new-project').onclick=()=>openProjectForm();$('#edit-target').onclick=()=>{if(!canManage())return;openForm('Edit annual target','Set the number of projects your company aims to complete this year.',`<label class="field-label">Annual project target<input class="field-input" id="target-input" type="number" min="1" max="9999" value="${data.target}" required></label>`,'Save target',async()=>{const n=Number($('#target-input').value);if(!n){notify('Enter a target above zero.');return false;}data.target=n;if(supabase&&currentUser){const {error}=await supabase.from('workspace_settings').update({annual_target:n}).eq('id',1);if(error)notify(`Saved locally. Sync failed: ${error.message}`);}persist();notify('Annual target updated.');});};
  $('#search-input').oninput=e=>{searchText=e.target.value;render();};$('#status-filter').onclick=()=>$('#filter-menu').classList.toggle('hidden');document.querySelectorAll('#filter-menu button').forEach(b=>b.onclick=()=>{activeStatus=b.dataset.status;$('#status-filter span').textContent=activeStatus==='All'?'All status':activeStatus;$('#filter-menu').classList.add('hidden');render();});$('#view-all').onclick=()=>{activeStatus='All';searchText='';$('#search-input').value='';setView('projects');};$('#library-project-search').oninput=e=>{librarySearch=e.target.value;renderProjectLibrary();};$('#library-project-status').onchange=e=>{libraryStatus=e.target.value;renderProjectLibrary();};$('#account-button').onclick=accountDialog;$('#top-account').onclick=accountDialog;$('#activity-link').onclick=()=>notify('You’re viewing the latest activity.');$('#mobile-menu').onclick=()=>{const open=$('#sidebar').classList.toggle('sidebar-open');$('#mobile-menu').setAttribute('aria-expanded',String(open));};document.addEventListener('pointerdown',e=>{if(!$('#sidebar').classList.contains('sidebar-open'))return;if($('#sidebar').contains(e.target)||$('#mobile-menu').contains(e.target))return;$('#sidebar').classList.remove('sidebar-open');$('#mobile-menu').setAttribute('aria-expanded','false');});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#sidebar').classList.contains('sidebar-open')){$('#sidebar').classList.remove('sidebar-open');$('#mobile-menu').setAttribute('aria-expanded','false');}if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#search-input').focus();}});
  document.querySelectorAll('[data-view-link]').forEach(a=>a.onclick=e=>{e.preventDefault();history.replaceState(null,'',a.getAttribute('href'));setView(a.dataset.viewLink);$('#sidebar').classList.remove('sidebar-open');});
  document.querySelectorAll('[data-mms-kpi]').forEach(button=>button.onclick=()=>openMmsKpi(button.dataset.mmsKpi));
  document.querySelectorAll('.execution-tab').forEach(b=>b.onclick=()=>{mmsTab=b.dataset.mmsTab;activeSavedPreset='';activeMmsKpi='';$('#execution-status-filter').value='All';mmsStatus='All';renderMms();});
  $('#execution-search').oninput=e=>{activeMmsKpi='';mmsSearch=e.target.value;renderMms();};$('#execution-status-filter').onchange=e=>{activeMmsKpi='';mmsStatus=e.target.value;renderMms();};$('#execution-work-filter').onchange=e=>{activeMmsKpi='';mmsWorkType=e.target.value;renderMms();};$('#execution-month-filter').onchange=e=>{activeMmsKpi='';mmsMonth=e.target.value;renderMms();};$('#execution-view-select').onchange=e=>{if(e.target.value)applySavedView(e.target.value);};$('#save-execution-view').onclick=saveCurrentView;$('#show-deleted').onchange=e=>{showDeleted=e.target.checked;renderMms();};$('#new-execution').onclick=()=>openExecutionForm();$('#import-excel').onclick=openImportDialog;$('#import-file').onchange=e=>stageImportSelection(e.target.files||[]);
  $('#execution-export').onclick=exportMms;$('#refresh-mms').onclick=async()=>{if(!supabase||!currentUser){renderMms();notify('Preview data refreshed.');return;}await loadRemote();notify('MMS data refreshed.');};
  document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(!$('#execution-workspace').hidden)$('#execution-search').focus();}});
  $('#dialog-form').addEventListener('submit',e=>{e.preventDefault();});$('#dialog-form').querySelector('.dialog-close').addEventListener('click',e=>{if(dialogDirty&&!confirm('Discard unsaved changes?'))e.preventDefault();else dialogDirty=false;});
  window.addEventListener('beforeunload',e=>{if(dialog.open&&dialogDirty){e.preventDefault();e.returnValue='';}});
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(dialogDirty&&!confirm('Discard unsaved changes?'))return;dialogDirty=false;dialog.close('cancel');});dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){if(dialogDirty&&!confirm('Discard unsaved changes?'))return;dialogDirty=false;dialog.close('cancel');}});
}
async function boot(){
  bind();
  if(!previewMode&&SUPABASE_URL&&SUPABASE_PUBLISHABLE_KEY){
    setAuthScreen(true);
    try{
      const {createClient}=await import('https://esm.sh/@supabase/supabase-js@2.117.2');
      supabase=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
      await loadSession();setAuthScreen(!currentUser);if(currentUser)await loadRemote();
      supabase.auth.onAuthStateChange((event,session)=>{
        currentUser=session?.user||null;
        setTimeout(async()=>{
          if(currentUser){
            const {data:profile,error}=await supabase.from('profiles').select('role,display_name,is_active').eq('id',currentUser.id).maybeSingle();
            if(error||!profile||profile.is_active===false){
              currentUser=null;role='user';displayName='Team member';setAuthScreen(true);
              if($('#auth-error'))$('#auth-error').textContent='This account is inactive or its profile could not be loaded. Contact your administrator.';
              await supabase.auth.signOut();
              if(realtimeChannel){await supabase.removeChannel(realtimeChannel);realtimeChannel=null;}
            }else{
              role=profile.role||'user';displayName=profile.display_name||currentUser.email?.split('@')[0]||'Team member';
              if(event==='SIGNED_IN'){const{error:auditError}=await supabase.rpc('log_mms_login');if(auditError)notify(`Signed in, but the login audit event could not be saved: ${auditError.message}`);}
              await loadRemote();setAuthScreen(false);
            }
          }else{
            role='user';setAuthScreen(true);
            if(realtimeChannel){await supabase.removeChannel(realtimeChannel);realtimeChannel=null;}
          }
          render();
        },0);
      });
    }catch(error){console.error(error);setAuthScreen(true);$('#auth-error').textContent='We couldn’t connect to the company workspace. Check config.js and try again.';}
  }
  render();
  if(location.hash==='#execution')setView('execution');else if(location.hash==='#projects')setView('projects');
}
boot();



