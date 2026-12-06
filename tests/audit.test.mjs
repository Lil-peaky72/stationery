import { loadActivity, mergeEvents, whoLabel } from '../src/features/admin/audit/audit.js';
let f=0,n=0; const eq=(k,a,e)=>{n++; if(JSON.stringify(a)!==JSON.stringify(e)){f++;console.log('FAIL',k,JSON.stringify(a),JSON.stringify(e));}};
eq('who system', whoLabel(null,'x'), 'System'); eq('who you', whoLabel('a-b','a-b'), 'You'); eq('who other', whoLabel('11111111-2222-3333-4444-555566667777','z'), 'Admin 7777');
const ev = mergeEvents({ price:[{id:1,price_key:'k',label:'Binding',old_price:500,new_price:700,changed_by:'u',changed_at:'2026-12-01T10:00:00Z'}],
 stock:[{id:2,quantity_change:-3,kind:'sale',note:'x',created_by:'u',created_at:'2026-12-01T12:00:00Z',stationery_products:{name:'Pen'}}],
 order:[{id:3,from_status:null,to_status:'Pending',changed_by:null,changed_at:'2026-11-30T09:00:00Z',orders:{reference:'ORD-1'}}] },'u');
eq('order newest first', ev.map(e=>e.key), ['s2','p1','o3']);
eq('texts', [ev[0].detail, ev[1].detail, ev[2].title, ev[2].detail, ev[1].by, ev[2].by], ['−3 · x','TZS 500 → TZS 700','Order ORD-1','New → Pending','You','System']);
const mk = (tables) => ({ from: (t) => { const b={}; ['select','gte','lt','order','range'].forEach(m=>b[m]=()=>b); b.then=(r,j)=>Promise.resolve(tables[t]).then(r,j); return b; } });
const r = await loadActivity(mk({ stationery_price_log:{data:null,error:{code:'PGRST205',message:'x'}}, stationery_stock_movements:{data:[{id:1,quantity_change:1,kind:'restock',created_at:'2026-12-01T00:00:00Z',stationery_products:{name:'P'}}],count:500}, stationery_order_status_log:{data:null,error:{message:'boom'}} }),{start:'a',end:'b'});
eq('missing flagged', r.sources.price.missing, true); eq('error flagged', r.sources.order.error, 'boom'); eq('events from good source', r.events.length, 1); eq('truncated', r.truncated, true);
console.log(`${n-f}/${n} audit checks passed`); process.exit(f?1:0);
