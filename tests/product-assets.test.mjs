import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProduct,readPhoto,readPhotoBase64,appendPhotos,validateProduct,searchProducts} from '../src/assets/model.js';
import {exportAssets,importAssets} from '../src/assets/backup.js';
import {attachProduct,referenceName,currentCgiSession,modelImageCapability,resolveAssetMode} from '../src/platform/composer-assets.js';
import {AGENT_ID} from '../src/core/manifest.js';
import {parseMaterialPack,PACK_MIME} from '../src/assets/transport.js';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH1sAAAAASUVORK5CYII=','base64');
const decode=async()=>[1,1];
const fixture=async()=>{const image=await readPhoto(new File([PNG],'实物.png',{type:'image/png'}),'interior',{decode});return {...appendPhotos(emptyProduct(),[image]),name:'民勤金红宝蜜瓜',origin:'甘肃民勤',pronunciation:'民勤 mín qín',facts:'实物切面'};};
test('product data validates, de-duplicates photos, searchable and main image retained',async()=>{const p=await fixture();assert.equal(p.images.length,1);assert.equal(p.mainImageId,p.images[0].id);assert.equal(appendPhotos(p,p.images).images.length,1);assert.equal(searchProducts([p],'民勤').length,1);assert.throws(()=>validateProduct({...p,name:''}),/名称/);assert.throws(()=>validateProduct({...p,mainImageId:'gone'}),/主图/);await assert.rejects(readPhoto(new File(['not image'],'a.png',{type:'image/png'}),'whole',{decode}),/格式/);});
test('backup round trip exact original and metadata; tampering rejected',async()=>{const p=await fixture();const blob=await exportAssets([p]);const [actual]=await importAssets(blob,{decode});assert.equal(actual.name,p.name);assert.equal(actual.pronunciation,p.pronunciation);assert.equal(actual.images[0].sha256,p.images[0].sha256);assert.deepEqual(Buffer.from(await actual.images[0].blob.arrayBuffer()),PNG);const data=JSON.parse(await blob.text());data.products[0].images[0].sha256='0'.repeat(64);await assert.rejects(importAssets(new Blob([JSON.stringify(data)]),{decode}),/完整性/);});
function host({accept=true,insert=true}={}){let preset=AGENT_ID;const binding={session:{getSnapshot:()=>({subagent:null})}};const events=[];const actions={addAttachments:ids=>{events.push(['add',ids]);return accept;},removeAttachment:id=>events.push(['remove',id]),captureInsertion:()=>({rev:1}),insertText:(text,span)=>{events.push(['text',text,span]);return insert;}};const sessions={binding:()=>binding,list:{getSnapshot:()=>({byId:{s:{projectionValues:{agentPreset:preset}}}})}};const conversation={createDrafts:(session,files,upload)=>{events.push(['native',session,files,upload]);return files.map((_,i)=>({id:'draft'+i}));},releaseDraftAttachments:ds=>events.push(['release',ds])};return {actions,sessions,conversation,events,change:()=>{preset='other';}};}
test('native draft uses original bytes, filename/scope and existing input actions, never sends',async()=>{const p=await fixture(),h=host();await attachProduct({...h,sessionId:'s',product:p,ids:[p.images[0].id],mode:'vision'});assert.deepEqual(h.events.map(e=>e[0]),['native','add','text']);const file=h.events[0][2][0];assert.equal(file.name,referenceName(p.images[0]));assert.deepEqual(Buffer.from(await file.arrayBuffer()),PNG);assert.equal(h.events[0][3],true);assert.match(h.events[2][1],/切面\/内部/);assert.match(h.events[2][1],/mín qín/);});
test('refusal, draft text conflict and session switch fail closed and release native drafts',async()=>{const p=await fixture();const input={sessionId:'s',product:p,ids:[p.images[0].id]};for(const config of [{accept:false},{insert:false}]){const h=host(config);await assert.rejects(attachProduct({...h,...input}));assert.equal(h.events.at(-1)[0],'release');assert.ok(h.events.some(e=>e[0]==='remove'));}const h=host();const pending=attachProduct({...h,...input});h.change();await assert.rejects(pending,/切换/);assert.equal(h.events.length,0);assert.equal(currentCgiSession(h.sessions,'s'),null);});

// Minimal transaction-shaped IndexedDB double. The native browser/WebView is
// deliberately not claimed by this test; verification targets repository I/O
// ordering, atomic abort, conflict and revision semantics.
import {createAssetRepository} from '../src/assets/database.js';
function mockIndexedDB(){
  let rows=new Map(),created=0;
  const db={createObjectStore(name,{keyPath}){assert.equal(name,'products');assert.equal(keyPath,'id');created++;},transaction(name,mode){
    assert.equal(name,'products');const copy=new Map([...rows].map(([id,p])=>[id,structuredClone(p)]));let aborted=false;
    const tx={objectStore:()=>({getAll(){const req={};queueMicrotask(()=>{req.result=[...copy.values()];req.onsuccess();if(!aborted){if(mode==='readwrite')rows=copy;tx.oncomplete();}});return req;},put(p){assert.equal(mode,'readwrite');copy.set(p.id,structuredClone(p));},delete(id){assert.equal(mode,'readwrite');copy.delete(id);}}),abort(){aborted=true;queueMicrotask(()=>tx.onabort());}};
    return tx;
  }};
  return {open(name,version){assert.equal(name,'dsh-metaontic-cgi-assets');assert.equal(version,1);const req={result:db};queueMicrotask(()=>{if(!created)req.onupgradeneeded();req.onsuccess();});return req;}};
}
test('repository saves original blobs, rejects stale writes, imports only new IDs and deletes with revision',async()=>{
  const idb=mockIndexedDB(),repo=createAssetRepository(idb),p=await fixture();
  const saved=await repo.save(p);assert.equal(saved.revision,1);
  const reopened=createAssetRepository(idb);const [loaded]=await reopened.list();assert.deepEqual(Buffer.from(await loaded.images[0].blob.arrayBuffer()),PNG);
  await assert.rejects(repo.save(p),/其他窗口/);assert.equal((await repo.list()).length,1);
  const next=await reopened.save({...loaded,name:'替换商品名'});assert.equal(next.revision,2);
  await assert.rejects(repo.remove(p.id,1),/其他窗口/);
  const another=await fixture();assert.deepEqual(await repo.import([p,another]),{added:1,skipped:1});
  assert.equal((await repo.list()).find(x=>x.id===p.id).name,'替换商品名');
  await repo.remove(p.id,2);assert.equal((await reopened.list()).length,1);
});

test('文字模型与能力未知时自动发送真实普通文件，不加入图片输入；用户可明确选视觉',async()=>{
 const p=await fixture();const input={sessionId:'s',product:p,ids:[p.images[0].id]};
 for(const capability of ['unknown','unsupported']){
   const h=host(),result=await attachProduct({...h,...input,getCapability:()=>capability});
   const [file]=h.events[0][2];
   assert.equal(result.mode,'pack');assert.equal(file.type,PACK_MIME);assert.match(file.name,/\.mcgipack$/);
   assert.match(h.events[2][1],/独立商品素材包/);assert.ok(h.events[2][1].includes(file.name));assert.ok(!h.events[2][1].includes('base64'));
   const pack=await parseMaterialPack(new Uint8Array(await file.arrayBuffer()),file.name);
   assert.equal(pack.product.name,p.name);assert.equal(pack.images[0].referenceScope,'product_interior');assert.deepEqual(Buffer.from(pack.images[0].data),PNG);
 }
 const h=host();assert.equal((await attachProduct({...h,...input,getCapability:()=> 'supported'})).mode,'vision');assert.equal(h.events[0][2][0].type,'image/png');
 const unavailable=host();await assert.rejects(attachProduct({...unavailable,...input,mode:'vision',getCapability:()=> 'unsupported'}),/素材直传/);assert.equal(unavailable.events.length,0);
 assert.equal(resolveAssetMode('pack','supported'),'pack');
 const dir=state=>({store:{getSnapshot:()=>state}});
 const state={status:'ready',routable:true,pending:null,current:{provider:'test',model:'m'},groups:[{id:'test',models:[{id:'m',inputModalities:['text','image']}]}]};
 assert.equal(modelImageCapability(dir(state)),'supported');assert.equal(modelImageCapability(dir({...state,current:{provider:'other',model:'m'}})),'unknown');
 assert.equal(modelImageCapability(dir({...state,groups:[{id:'test',models:[{id:'m'}]}]})),'unknown');
 assert.equal(modelImageCapability(dir({...state,groups:[{id:'test',models:[{id:'m',inputModalities:['text']}]}]})),'unsupported');
 assert.equal(modelImageCapability(dir({...state,status:'selecting'})),'unknown');
});

test('上传时读取原始 Base64，保存后可重新校验读取，元数据不含长编码',async()=>{
  for(const size of [PNG.length,24576,24577,49154]){
    const bytes=Buffer.alloc(size,0xab);
    PNG.copy(bytes);
    const expected=bytes.toString('base64');
    let decoded;
    const photo=await readPhoto(new File([bytes],'图.png',{type:'image/png'}),'whole',{
      decode:async(_blob,base64)=>{decoded=base64;return [1,1];}
    });
    assert.equal(decoded,expected);
    assert.equal(photo.base64,expected);
    assert.equal(JSON.stringify(photo).includes(expected),false);
    const [saved]=appendPhotos(emptyProduct(),[photo]).images;
    assert.equal('base64' in saved,false);
    assert.equal(await readPhotoBase64(saved),expected);
    await assert.rejects(readPhotoBase64({...saved,sha256:'0'.repeat(64)}),/完整性/);
  }
});
