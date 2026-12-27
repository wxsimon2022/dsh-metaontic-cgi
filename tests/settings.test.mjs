import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {Config} from '../src/settings/schema.js';
import {resolveConfig,publicConfig} from '../src/providers/seedance/config.js';
import {draftOf,viewOf,saveOps,editProvider,persistForm} from '../src/settings/form.js';
const secret='fake-key-for-test-only', arkKey='fake-ark-key-test';
const snapshot=(value={},overrides={})=>({status:'ready',writable:true,revision:1,value,...overrides});
const patch=(value,ops)=>({...value,...Object.fromEntries(ops.map(o=>[o.path[0],o.value]))});
test('真实 Schemastery volatile schema：默认不覆盖环境，读取 get()，密钥和能力实时生效',()=>{
  const config=Config({});
  const env={METAONTIC_FILM_API_KEY:secret,METAONTIC_FILM_ALLOW_AUDIO:'false',METAONTIC_FILM_MAX_SECONDS:'10'};
  let c=resolveConfig(config,env);
  assert.equal(c.apiKey,secret);assert.equal(c.route.allowAudio,false);assert.equal(c.route.maxSeconds,10);
  const changed=Config({provider:'metaontic',apiKey:arkKey,credentialProvider:'metaontic',allowAudio:true});
  c=resolveConfig(changed,env);assert.equal(c.apiKey,arkKey);assert.equal(c.route.allowAudio,true);
  assert.ok(!JSON.stringify(publicConfig(c)).includes(arkKey));
});
test('默认 UI 只需要密钥，保存 ops 含渠道绑定，展示值不含明文',()=>{
  const s=snapshot(), d={...draftOf(s),key:'Bearer '+secret};
  const value=patch(s.value,saveOps(s,d));
  assert.equal(value.provider,'metaontic');assert.equal(value.credentialProvider,'metaontic');
  assert.equal(resolveConfig(value,{}).apiKey,secret);
  const v=viewOf(snapshot(value));
  assert.equal(v.storedKey,true);assert.ok(!JSON.stringify(v).includes(secret));
  assert.equal(draftOf(snapshot(value)).key,'');
});
test('渠道切换不复用已保存密钥，必须填写新密钥和 Ark 模型；原子提交',()=>{
  const s=snapshot({provider:'metaontic',apiKey:secret,credentialProvider:'metaontic'});
  const switched=editProvider(draftOf(s),'ark');
  assert.throws(()=>saveOps(s,{...switched,model:'ep-example',modelFamily:'seedance-2.0'}),/新.*密钥/);
  assert.throws(()=>saveOps(s,{...switched,key:arkKey}),/模型 ID/);
  assert.throws(()=>saveOps(s,{...switched,key:arkKey,model:'ep-example'}),/系列/);
  const next=patch(s.value,saveOps(s,{...switched,key:arkKey,model:'ep-example',modelFamily:'seedance-2.0'}));
  assert.equal(resolveConfig(next,{METAONTIC_FILM_API_KEY:secret}).apiKey,arkKey);
  assert.throws(()=>resolveConfig({...next,provider:'metaontic'},{}),/绑定渠道/);
  assert.equal(resolveConfig({provider:'ark',model:'ep-example',modelFamily:'seedance-2.0'},{METAONTIC_FILM_API_KEY:secret}).configured,false);
});
test('保存模型时不覆盖密钥，显式清除后不继承环境密钥',()=>{
  const s=snapshot({provider:'metaontic',apiKey:secret,credentialProvider:'metaontic'});
  const ops=saveOps(s,{...draftOf(s),model:'doubao-seedance-2-0-mini-260615'});
  assert.ok(!ops.some(x=>x.path[0]==='apiKey'));
  const cleared=patch(s.value,saveOps(s,{...draftOf(s),clear:true}));
  assert.equal(resolveConfig(cleared,{METAONTIC_FILM_API_KEY:secret}).configured,false);
});
test('宿主不可写、修订冲突或保存失败时拒绝，无原始异常泄漏',async()=>{
  const s=snapshot(),d={...draftOf(s),key:secret};
  assert.throws(()=>saveOps({...s,writable:false},d),/不可写/);
  assert.throws(()=>saveOps({...s,revision:2},d),/修改/);
  let writes=0;
  const form={getSnapshot:()=>s,mutate:async(ops,revision)=>{writes++;assert.equal(revision,1);assert.equal(ops.find(o=>o.path[0]==='apiKey').value,secret);return true;}};
  assert.equal(await persistForm(form,d),true);assert.equal(writes,1);
  form.mutate=async()=>false;await assert.rejects(persistForm(form,d),/未接受/);
  form.mutate=async()=>{throw Error(secret);};await assert.rejects(persistForm(form,d),{message:'宿主保存失败，请重试'});
});
test('实际构建的客户端以宿主 loader 注册正确命名空间、原生设置槽和摘要组件',async()=>{
  let mod,slot;
  const React={createElement:(type,props,...children)=>({type,props,children}),useCallback:x=>x,useSyncExternalStore:(s,g)=>g(),useState:x=>[typeof x==='function'?x():x,()=>{}],useEffect(){},useRef:x=>({current:x}),useId:()=>':test:'};
  runInNewContext(await readFile(new URL('../dist/client.js',import.meta.url),'utf8'),{window:{__ModuleLoader__:{load:x=>mod=x}}});
  assert.equal(mod.id,'dsh-metaontic-film');
  const runtime=mod.factory(name=>{assert.equal(name,'react');return React;});
  const form={getSnapshot:()=>snapshot({apiKey:secret}),subscribe:()=>()=>{}};
  runtime.apply({configForms:{get:id=>{assert.equal(id,'metaontic-film');return form;}},effect:f=>f(),slots:{inject:(name,f)=>{assert.equal(name,'plugins.bundle.config');return f();},register:(spec,Page)=>slot={spec,Page}}});
  assert.equal(slot.spec.key,'dsh-metaontic-film');
  const page=slot.Page({});
  assert.ok(JSON.stringify(page).includes('password'));assert.ok(!JSON.stringify(page).includes(secret));
  assert.match(JSON.stringify(slot.Page({view:'summary'})),/已保存密钥/);
});
