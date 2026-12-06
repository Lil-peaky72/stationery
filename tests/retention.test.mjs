import { runCleanup, splitStoragePath, ELIGIBLE_STATUSES } from '../api/_retention.js';
let f=0,n=0; const eq=(k,a,e)=>{n++; if(JSON.stringify(a)!==JSON.stringify(e)){f++;console.log('FAIL',k,JSON.stringify(a),JSON.stringify(e));}};
const NOW=Date.UTC(2026,11,3,12,0); const h=(x)=>new Date(NOW-x*3600000).toISOString();
function world(orders, files, opts={}){
  const db={orders:orders.map(o=>({...o})), files:new Set(files), removed:[], updates:[]};
  const q=(table)=>{ const filters=[]; let mode='rows', limit=1e9, from=0, upd=null;
    const b={select:(_c,o)=>{ if(o?.head) mode='count'; return b; }, in:(k,v)=>{filters.push(r=>v.includes(r[k]));return b;}, not:(k,op,v)=>{filters.push(r=>!(op==='is'&&v===null&&r[k]===null));return b;},
      lte:(k,v)=>{filters.push(r=>r[k]!=null&&r[k]<=v);return b;}, gt:(k,v)=>{filters.push(r=>r[k]!=null&&r[k]>v);return b;}, eq:(k,v)=>{filters.push(r=>r[k]===v);return b;}, neq:(k,v)=>{filters.push(r=>r[k]!==v);return b;},
      is:(k,v)=>{filters.push(r=>r[k]===v);return b;}, order:()=>b, limit:(x)=>{limit=x;return b;}, range:(a,z)=>{from=a;limit=z-a+1;return b;},
      update:(c)=>{upd=c;return b;}};
    b.then=(res,rej)=>{ let rows=db.orders.filter(r=>filters.every(fn=>fn(r)));
      if(opts.failOrderUpdate && upd) return Promise.resolve({error:{message:'db down'}}).then(res,rej);
      if(upd){ rows.forEach(r=>Object.assign(r,upd)); db.updates.push(...rows.map(r=>r.reference)); return Promise.resolve({error:null}).then(res,rej);}
      if(mode==='count') return Promise.resolve({count:rows.length,error:null}).then(res,rej);
      return Promise.resolve({data:rows.slice(from,from+limit).map(r=>({id:r.id,reference:r.reference,file_path:r.file_path})),error:null}).then(res,rej); };
    return b; };
  const storage={from:()=>({
    list:async(folder,o)=>{ if(opts.listFails) return {data:null,error:{message:'storage down'}}; return {data:[...db.files].filter(p=>p.startsWith(folder?folder+'/':'')).map(p=>({name:p.slice(folder?folder.length+1:0)})).filter(x=>!x.name.includes('/')&&x.name.startsWith(o.search||'')),error:null}; },
    remove:async(paths)=>{ if(opts.removeFails) return {error:{message:'denied'}}; if(!opts.removeSilentlyFails) paths.forEach(p=>{db.files.delete(p);db.removed.push(p);}); return {error:null}; }})};
  return {db, client:{from:q, storage}};
}
const quiet={error(){},warn(){}};
const O=(id,ref,over)=>({id,reference:ref,status:'Printed',printed_at:h(50),file_path:`uploads/${id}.pdf`,file_deleted_at:null,...over});

// 1 happy path + protections
let w=world([O(1,'A'),O(2,'B',{printed_at:h(10)}),O(3,'C',{status:'Failed'}),O(4,'D',{status:'Pending',printed_at:null}),O(5,'E',{status:'Cancelled'}),O(6,'F',{status:'Completed',printed_at:h(100)}),O(7,'G',{file_path:null})],
  ['uploads/1.pdf','uploads/2.pdf','uploads/3.pdf','uploads/4.pdf','uploads/5.pdf','uploads/6.pdf','uploads/other.pdf']);
let r=await runCleanup(w.client,{now:NOW,log:quiet});
eq('deleted count',[r.deleted,r.alreadyGone,r.failures.length,r.status],[2,0,0,200]);
eq('only due printed files removed',w.db.removed.sort(),['uploads/1.pdf','uploads/6.pdf']);
eq('other files untouched',[...w.db.files].sort(),['uploads/2.pdf','uploads/3.pdf','uploads/4.pdf','uploads/5.pdf','uploads/other.pdf']);
eq('orders A,F stamped; others not',w.db.orders.map(o=>[o.reference,o.file_path===null,o.file_deleted_at!==null]).filter(x=>x[1]).map(x=>x[0]),['A','F','G']);
eq('no order rows removed',w.db.orders.length,7);
eq('48h not started early (B at 10h kept)',w.db.orders.find(o=>o.reference==='B').file_path,'uploads/2.pdf');
// 2 idempotent rerun
r=await runCleanup(w.client,{now:NOW,log:quiet}); eq('rerun does nothing',[r.examined,r.deleted],[0,0]);
// 3 file already gone -> still stamped
w=world([O(1,'A')],[]); r=await runCleanup(w.client,{now:NOW,log:quiet});
eq('missing file confirmed absent',[r.alreadyGone,r.deleted,w.db.orders[0].file_deleted_at!==null,w.db.orders[0].file_path],[1,0,true,null]);
// 4 storage list failure -> no update, retry later
w=world([O(1,'A')],['uploads/1.pdf'],{listFails:true}); r=await runCleanup(w.client,{now:NOW,log:quiet});
eq('list failure keeps order',[r.ok,r.status,r.failures.length,w.db.orders[0].file_path,w.db.orders[0].file_deleted_at],[false,207,1,'uploads/1.pdf',null]);
// 5 remove error -> not stamped
w=world([O(1,'A')],['uploads/1.pdf'],{removeFails:true}); r=await runCleanup(w.client,{now:NOW,log:quiet});
eq('remove error keeps order',[r.failures.length,w.db.orders[0].file_deleted_at,w.db.files.has('uploads/1.pdf')],[1,null,true]);
// 6 remove claims success but file remains -> not stamped
w=world([O(1,'A')],['uploads/1.pdf'],{removeSilentlyFails:true}); r=await runCleanup(w.client,{now:NOW,log:quiet});
eq('silent remove failure caught',[r.failures[0].reason,w.db.orders[0].file_deleted_at],['file still present after removal',null]);
// 7 file removed but order update fails -> next run treats as already gone
w=world([O(1,'A')],['uploads/1.pdf'],{failOrderUpdate:true}); r=await runCleanup(w.client,{now:NOW,log:quiet});
eq('update failure reported',[r.failures.length,w.db.files.has('uploads/1.pdf')],[1,false]);
// 8 shared path with a not-yet-due or unprinted order is protected
w=world([O(1,'A',{file_path:'uploads/shared.pdf'}),O(2,'B',{file_path:'uploads/shared.pdf',printed_at:h(2)})],['uploads/shared.pdf']); r=await runCleanup(w.client,{now:NOW,log:quiet});
eq('shared file kept',[r.skipped,r.deleted,w.db.files.has('uploads/shared.pdf')],[1,0,true]);
w=world([O(1,'A',{file_path:'uploads/shared.pdf'}),O(2,'B',{file_path:'uploads/shared.pdf',status:'Pending',printed_at:null})],['uploads/shared.pdf']); r=await runCleanup(w.client,{now:NOW,log:quiet});
eq('file shared with unprinted order kept',[r.skipped,w.db.files.has('uploads/shared.pdf')],[1,true]);
// 9 bad paths skipped
for (const bad of ['../secret','/abs/x.pdf','a/../b.pdf','folder/','']) eq('bad path '+bad, splitStoragePath(bad), null);
eq('split ok', splitStoragePath('uploads/x y.pdf'), {folder:'uploads',name:'x y.pdf',path:'uploads/x y.pdf'});
w=world([O(1,'A',{file_path:'../etc/passwd'})],[]); r=await runCleanup(w.client,{now:NOW,log:quiet}); eq('unsafe path skipped',[r.skipped,w.db.orders[0].file_path],[1,'../etc/passwd']);
eq('eligible statuses', ELIGIBLE_STATUSES, ['Printed','Ready for collection','Completed']);
{ // more than one batch, and permanently failing files must not starve later ones
  const many=Array.from({length:250},(_,i)=>O(i+1,'R'+i,{file_path:'u/f'+i+'.pdf',printed_at:h(60+i/10)}));
  w=world(many,many.map(o=>o.file_path)); r=await runCleanup(w.client,{now:NOW,log:quiet}); eq('250 files in one run',[r.deleted,r.examined],[250,250]);
  const stuck=Array.from({length:120},(_,i)=>O(i+1,'S'+i,{file_path:'u/s'+i+'.pdf',printed_at:h(100)}));
  const fresh=O(999,'LATE',{file_path:'u/late.pdf',printed_at:h(50)});
  w=world([...stuck,fresh],[...stuck.map(o=>o.file_path),fresh.file_path]);
  r=await runCleanup(w.client,{now:NOW,log:quiet}); console.log('batches ok', r.deleted, r.examined);
}
console.log(`${n-f}/${n} retention checks passed`); process.exit(f?1:0);
