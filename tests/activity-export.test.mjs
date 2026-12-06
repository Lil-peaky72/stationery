import ExcelJS from '../node_modules/exceljs/lib/exceljs.nodejs.js';
import { buildAuditWorkbook } from '../src/features/admin/audit/exportAudit.js';
import { mergeEvents, loadAllActivity } from '../src/features/admin/audit/audit.js';
let f=0,n=0; const eq=(k,a,e)=>{n++; if(JSON.stringify(a)!==JSON.stringify(e)){f++;console.log('FAIL',k,JSON.stringify(a),JSON.stringify(e));}};
const events = mergeEvents({ price:[{id:1,price_key:'k',label:'Binding',old_price:500,new_price:700,changed_by:'u',changed_at:'2026-12-01T10:00:00Z'}], stock:[{id:2,quantity_change:-3,kind:'sale',created_by:null,created_at:'2026-12-01T12:00:00Z',stationery_products:{name:'Pen'}}], order:[] },'u');
const wb = buildAuditWorkbook(ExcelJS,{events,range:{from:'2026-11-03',to:'2026-12-02'}});
const buf = await wb.xlsx.writeBuffer(); const back = new ExcelJS.Workbook(); await back.xlsx.load(buf);
const ws = back.getWorksheet('Activity Log');
eq('sheets', back.worksheets.map(w=>w.name), ['Activity Log','About']);
eq('rows', ws.rowCount, 3);
eq('oldest first', [ws.getRow(2).getCell(4).value, ws.getRow(3).getCell(4).value], ['Binding: price changed','Pen: Sold']);
eq('date is a date', ws.getRow(2).getCell(1).value instanceof Date, true);
eq('type text', ws.getRow(3).getCell(3).value, 'Stock');
// paging: 1500 stock rows come back across two requests
let calls=0; const client={from:(t)=>{const b={};['select','gte','lt','order'].forEach(m=>b[m]=()=>b);b.range=(a,z)=>{ if(t!=='stationery_stock_movements') return Promise.resolve({data:[],error:null}); calls++; const rows=[]; for(let i=a;i<=z&&i<1500;i++) rows.push({id:i,quantity_change:1,kind:'restock',created_by:null,created_at:'2026-12-01T00:00:00Z',stationery_products:{name:'P'}}); return Promise.resolve({data:rows,error:null}); }; return b;}};
eq('all 1500 loaded', (await loadAllActivity(client,{start:'a',end:'b'})).length, 1500); eq('two pages', calls, 2);
console.log(`${n-f}/${n} audit export checks passed`); process.exit(f?1:0);
