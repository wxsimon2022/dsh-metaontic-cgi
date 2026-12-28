import {LIMITS,validateProduct,productBytes} from './model.js';
export const DB_NAME='dsh-metaontic-cgi-assets';
export function createAssetRepository(idb=globalThis.indexedDB){
  let opening;
  function open(){if(!idb)return Promise.reject(Error('当前客户端不支持 IndexedDB'));if(!opening)opening=new Promise((resolve,reject)=>{const r=idb.open(DB_NAME,1);r.onupgradeneeded=()=>r.result.createObjectStore('products',{keyPath:'id'});r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>{db.close();opening=undefined;};resolve(db);};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('请关闭其他旧版本窗口后重试'));}).catch(e=>{opening=undefined;throw e;});return opening;}
  async function run(mode,body){const db=await open();return new Promise((resolve,reject)=>{let value,failure;const tx=db.transaction('products',mode),store=tx.objectStore('products');const done=v=>{value=v;};const fail=e=>{failure=e;try{tx.abort();}catch{reject(e);}};tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(failure??tx.error??Error('本地存储事务失败'));tx.onerror=()=>{};try{body(store,done,fail);}catch(e){fail(e);}});}
  function all(store,fail,fn){const r=store.getAll();r.onsuccess=()=>{try{fn(r.result);}catch(e){fail(e);}};}
  function checkCapacity(rows){if(rows.length>LIMITS.products||rows.reduce((n,p)=>n+productBytes(p),0)>LIMITS.libraryBytes)throw Error('本地资产库已达 200 件商品或 128 MiB 上限');}
  return {
    list:()=>run('readonly',(s,done,fail)=>all(s,fail,rows=>done(rows.map(p=>validateProduct(p)).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'))))),
    save:input=>{const p=validateProduct(input);return run('readwrite',(s,done,fail)=>all(s,fail,rows=>{const old=rows.find(x=>x.id===p.id);if((old?.revision??0)!==p.revision||(!old&&p.revision!==0))throw Error('商品已在其他窗口修改，请刷新后重试');const next={...p,revision:p.revision+1};checkCapacity([...rows.filter(x=>x.id!==p.id),next]);s.put(next);done(next);}));},
    remove:(id,revision)=>run('readwrite',(s,done,fail)=>all(s,fail,rows=>{const old=rows.find(x=>x.id===id);if(!old||old.revision!==revision)throw Error('商品已在其他窗口改变，请刷新');s.delete(id);done(true);})),
    import:inputs=>{const products=inputs.map(p=>validateProduct(p));return run('readwrite',(s,done,fail)=>all(s,fail,rows=>{const ids=new Set(rows.map(p=>p.id));const add=[];for(const p of products){if(ids.has(p.id))continue;ids.add(p.id);add.push({...p,revision:1});}checkCapacity([...rows,...add]);for(const p of add)s.put(p);done({added:add.length,skipped:products.length-add.length});}));},
  };
}
