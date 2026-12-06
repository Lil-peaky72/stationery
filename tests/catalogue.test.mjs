import { validateProduct, productToForm, emptyProductForm, hasShopFields } from '../src/features/admin/inventory/inventory.js';
import { loadCatalogue, rowToProduct, syncCart, cartToOrderItems, categoriesOf } from '../src/features/shop/catalogue.js';
let f=0,n=0; const eq=(k,a,e)=>{n++; if(JSON.stringify(a)!==JSON.stringify(e)){f++;console.log('FAIL',k,JSON.stringify(a),JSON.stringify(e));}};
const form = {...emptyProductForm(), name:'Ruler', price:'1500'};
eq('without shop fields value unchanged', Object.keys(validateProduct(form,{creating:true}).value).sort(), ['active','category','low_stock_level','name','openingQty','price','sku','unit']);
let r = validateProduct({...form, imageUrl:' https://x.example/a.jpg ', detail:'30cm', tag:'Ruler', sortOrder:'12', trackStock:false},{creating:true,shop:true});
eq('shop fields', [r.value.image_url, r.value.detail, r.value.tag, r.value.sort_order, r.value.track_stock], ['https://x.example/a.jpg','30cm','Ruler',12,false]);
eq('blank image is null', validateProduct({...form, imageUrl:''},{creating:true,shop:true}).value.image_url, null);
for (const bad of ['http://x.example/a.jpg','javascript:alert(1)','ftp://x','not a url','https://a b']) eq('bad image '+bad, !!validateProduct({...form, imageUrl:bad},{creating:true,shop:true}).errors.imageUrl, true);
eq('same-site path ok', validateProduct({...form, imageUrl:'/products/ruler.png'},{creating:true,shop:true}).errors.imageUrl, undefined);
eq('long detail', !!validateProduct({...form, detail:'x'.repeat(201)},{creating:true,shop:true}).errors.detail, true);
eq('bad sort', !!validateProduct({...form, sortOrder:'-1'},{creating:true,shop:true}).errors.sortOrder, true);
eq('hasShopFields', [hasShopFields([]), hasShopFields([{id:1}]), hasShopFields([{track_stock:true}])], [false,false,true]);
eq('form from product', (({imageUrl,detail,tag,sortOrder,trackStock})=>({imageUrl,detail,tag,sortOrder,trackStock}))(productToForm({name:'a',image_url:'https://i',detail:'d',tag:'t',sort_order:4,track_stock:false})), {imageUrl:'https://i',detail:'d',tag:'t',sortOrder:'4',trackStock:false});
// catalogue loading
const client = (res) => ({ from: () => { const b={}; ['select','eq','order'].forEach(m=>b[m]=()=>b); b.then=(a,j)=>Promise.resolve(res).then(a,j); return b; } });
let c = await loadCatalogue(client({data:[{id:'u1',name:'Pen',category:'Writing',price:'300',detail:null,image_url:'https://i',tag:null,icon:null,sort_order:2}],error:null}));
eq('db catalogue used', [c.ok, c.products[0]], [true,{id:'u1',name:'Pen',category:'Writing',price:300,detail:'',image:'https://i',icon:undefined,tag:'',order:2}]);
eq('error reports not ok', (await loadCatalogue(client({data:null,error:{message:'x'}}))).ok, false);
eq('empty is not ok', (await loadCatalogue(client({data:[],error:null}))).ok, false);
eq('throw is not ok', (await loadCatalogue({from(){throw new Error('x')}})).ok, false);
// The approved prices are seeded by the SQL file: make sure nobody edits them by accident.
import { readFileSync } from 'node:fs';
const seedLines = readFileSync(new URL('../supabase/product-catalogue.sql', import.meta.url), 'utf8').split('\n');
const approved = [['Casio FX-991MS Scientific Calculator',18000],['Casio FX-991ES Plus (Green Button)',25000],['Mini Exercise Book',1000],['Exercise Book Q2',2500],['Exercise Book Q3',3500],['Exercise Book Q4',4500],['Blue Ballpoint Pen',200],['Premium Black Pen',500],['Document File',2500]];
for (const [name, price] of approved) {
  const line = seedLines.find((l) => l.trim().startsWith("('" + name + "'"));
  eq('approved price ' + name, Number(/'piece',\s*(\d+),/.exec(line || '')?.[1]), price);
}
eq('row without image gets an emoji', rowToProduct({id:'u',name:'x',price:1}).icon, '🛍️');
eq('categories come from products', categoriesOf([{category:'Writing'},{category:'Books'},{category:'Writing'}]), ['All','Books','Writing']);
const cart=[{id:'u1',name:'Pen',price:300,quantity:2},{id:'gone',name:'Old',price:5,quantity:1}];
eq('cart follows catalogue', syncCart(cart,[{id:'u1',name:'Pen',price:350,order:1}]), [{id:'u1',name:'Pen',price:350,order:1,quantity:2}]);
eq('only id and quantity are sent', cartToOrderItems([{id:'u1',name:'Pen',price:1,quantity:3,image:'x'}]), [{id:'u1',quantity:3}]);
console.log(`${n-f}/${n} catalogue logic checks passed`); process.exit(f?1:0);
