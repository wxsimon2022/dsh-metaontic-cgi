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
  const env={METAONTIC_CGI_API_KEY:secret,METAONTIC_CGI_ALLOW_AUDIO:'false',METAONTIC_CGI_MAX_SECONDS:'10'};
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
  assert.equal(resolveConfig(next,{METAONTIC_CGI_API_KEY:secret}).apiKey,arkKey);
  assert.throws(()=>resolveConfig({...next,provider:'metaontic'},{}),/绑定渠道/);
  assert.equal(resolveConfig({provider:'ark',model:'ep-example',modelFamily:'seedance-2.0'},{METAONTIC_CGI_API_KEY:secret}).configured,false);
});
test('保存模型时不覆盖密钥，显式清除后不继承环境密钥',()=>{
  const s=snapshot({provider:'metaontic',apiKey:secret,credentialProvider:'metaontic'});
  const ops=saveOps(s,{...draftOf(s),model:'doubao-seedance-2-0-mini-260615'});
  assert.ok(!ops.some(x=>x.path[0]==='apiKey'));
  const cleared=patch(s.value,saveOps(s,{...draftOf(s),clear:true}));
  assert.equal(resolveConfig(cleared,{METAONTIC_CGI_API_KEY:secret}).configured,false);
});
test('宿主不可写、修订冲突或保存失败时拒绝，无原始异常泄漏',async()=>{
  const s=snapshot(),d={...draftOf(s),key:secret};
  assert.throws(()=>saveOps({...s,writable:false},d),/不可写/);
  assert.throws(()=>saveOps({...s,revision:2},d),/修改/);
  let writes=0;
  const form={getSnapshot:()=>s,mutate:async(ops,revision)=>{writes++;assert.equal(revision,1);assert.equal(ops.find(o=>o.path[0]==='apiKey').value,secret);return true;}};
  assert.equal(await persistForm(form,d,verified),true);assert.equal(writes,1);
  form.mutate=async()=>false;await assert.rejects(persistForm(form,d,verified),/未接受/);
  form.mutate=async()=>{throw Error(secret);};await assert.rejects(persistForm(form,d,verified),{message:'宿主保存失败，请重试'});
});
test('实际构建的客户端以宿主 loader 注册正确命名空间、原生设置槽和摘要组件',async()=>{
  let mod,slot;
  const React={createElement:(type,props,...children)=>({type,props,children}),useCallback:x=>x,useSyncExternalStore:(s,g)=>g(),useState:x=>[typeof x==='function'?x():x,()=>{}],useEffect(){},useRef:x=>({current:x}),useId:()=>':test:'};
  runInNewContext(await readFile(new URL('../dist/client.js',import.meta.url),'utf8'),{window:{__ModuleLoader__:{load:x=>mod=x}}});
  assert.equal(mod.id,'dsh-metaontic-cgi');
  const runtime=mod.factory(name=>{assert.equal(name,'react');return React;});
  const form={getSnapshot:()=>snapshot({apiKey:secret}),subscribe:()=>()=>{}};
  runtime.apply({configForms:{get:id=>{assert.equal(id,'metaontic-cgi');return form;}},effect:f=>f(),slots:{inject:(name,f)=>{assert.equal(name,'plugins.bundle.config');return f();},register:(spec,Page)=>slot={spec,Page}}});
  assert.equal(slot.spec.key,'dsh-metaontic-cgi');
  const page=slot.Page({});
  assert.ok(JSON.stringify(page).includes('password'));assert.ok(!JSON.stringify(page).includes(secret));
  assert.match(JSON.stringify(slot.Page({view:'summary'})),/已保存密钥/);
});

test('宿主详情覆盖：中英文均指定包内空白文档，README 仅保留在仓库和包中',async()=>{
  const root=new URL('../',import.meta.url);
  const pkg=JSON.parse(await readFile(new URL('package.json',root),'utf8'));
  assert.ok(pkg.files.includes('README.md'));
  for(const lang of ['zh','en']){
    const locale=JSON.parse(await readFile(new URL('locale/'+lang+'.json',root),'utf8'));
    assert.equal(locale.meta.detail,'plugin-detail.md');
    assert.ok(pkg.files.includes(locale.meta.detail));
    assert.equal((await readFile(new URL(locale.meta.detail,root),'utf8')).trim(),'');
  }
  assert.match(await readFile(new URL('README.md',root),'utf8'),/MetaOntic CGI/);
});

test('精简配置页交互：折叠高级设置、保存与取消、清除密钥、换渠道不复用',async()=>{
  let mod,Page,index=0,current=snapshot(),writes=0;
  const states=[],checks=[];
  let inspect;
  const React={
    createElement:(type,props,...children)=>({type,props,children}),
    useCallback:x=>x,useSyncExternalStore:(s,g)=>g(),useEffect(fn,deps){if(deps.length===5)inspect=fn;},
    useState(initial){const i=index++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},
    useRef:x=>({current:x}),useId:()=>':cgi:',
  };
  runInNewContext(await readFile(new URL('../dist/client.js',import.meta.url),'utf8'),{AbortSignal,AbortController,fetch:verified,window:{__ModuleLoader__:{load:x=>mod=x}}});
  const form={getSnapshot:()=>current,subscribe:()=>()=>{},mutate:async(ops,revision)=>{
    assert.equal(revision,current.revision);writes++;
    current=snapshot(patch(current.value,ops),{revision:revision+1});
    return true;
  }};
  mod.factory(()=>React).apply({get:()=>({rpc:{call:async(channel,method,data)=>{
    checks.push([channel,method,JSON.stringify(data)]);
    return {ok:true,value:{primary:{channel:'host',state:'ready',recentBillingError:true}}};
  }}}),configForms:{get:()=>form},effect:f=>f(),slots:{inject:(name,f)=>f(),register:(spec,component)=>Page=component}});
  const render=props=>{index=0;return Page(props??{});};
  function all(node,predicate){
    if(!node||typeof node!=='object')return [];
    return [...(predicate(node)?[node]:[]),...(node.children??[]).flatMap(c=>all(c,predicate))];
  }
  const byId=(page,suffix)=>all(page,n=>n.props?.id===':cgi:'+suffix)[0];
  const byButton=(page,label)=>all(page,n=>n.type==='button'&&n.children.includes(label))[0];
  let page=render();
  assert.match(JSON.stringify(page),/MetaOntic AI/);
  assert.match(JSON.stringify(page),/默认 Seedance 2.0 mini/);
  assert.ok(!JSON.stringify(page).includes('README'));
  assert.equal(all(page,n=>n.props?.className==='mcgi-card').length,1);
  const toggle=byButton(page,'高级设置');
  const panel=byId(page,'advanced');
  assert.equal(toggle.props['aria-controls'],panel.props.id);
  assert.equal(toggle.props['aria-expanded'],false);
  assert.equal(panel.props.hidden,true);
  assert.equal(all(page,n=>n.props?.className==='mcgi-state').length,1);
  assert.equal(all(page,n=>n.props?.className==='mcgi-footer').length,1);
  assert.equal(byId(page,'model'),undefined);
  assert.equal(byButton(page,'保存配置').props.disabled,true);
  assert.equal(byButton(page,'取消改动'),undefined);
  byId(page,'key').props.onChange({target:{value:secret}});
  page=render();assert.equal(byButton(page,'保存配置').props.disabled,false);
  await page.props.onSubmit({preventDefault(){}});
  page=render();assert.equal(writes,1);
  assert.ok(!JSON.stringify(page).includes(secret));
  assert.equal(byId(page,'key').props.value,'');
  assert.match(JSON.stringify(page),/配置已保存/);
  assert.match(JSON.stringify(render({view:'summary'})),/已保存密钥/);
  byButton(page,'高级设置').props.onClick();
  page=render();assert.ok(byId(page,'model'));assert.ok(byId(page,'provider'));
  assert.equal(byId(page,'advanced').props.hidden,false);
  const cancel=inspect();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(checks,[['/metaontic-cgi/search-status','check',JSON.stringify({channel:'host',fallback:true})]]);
  page=render();
  assert.match(JSON.stringify(page),/配置就绪.*最近一分钟收到 HTTP 402/);
  cancel();
  assert.equal(byButton(page,'高级设置').props['aria-expanded'],true);
  byId(page,'key').props.onChange({target:{value:'unused-replacement'}});
  page=render();byId(page,'provider').props.onChange({target:{value:'ark'}});
  page=render();
  assert.equal(byId(page,'key').props.value,'');assert.match(JSON.stringify(page),/需要新密钥/);
  assert.equal(all(page,n=>n.type==='input'&&n.props?.type==='checkbox').length,0);
  byButton(page,'取消改动').props.onClick();
  page=render();assert.equal(byId(page,'provider').props.value,'metaontic');assert.equal(writes,1);
  const clear=all(page,n=>n.type==='input'&&n.props?.type==='checkbox')[0];assert.ok(clear);
  clear.props.onChange({target:{checked:true}});
  page=render();assert.equal(byId(page,'key').props.disabled,true);
  await page.props.onSubmit({preventDefault(){}});
  assert.equal(writes,2);assert.equal(current.value.apiKey,'');
  assert.equal(resolveConfig(current.value,{METAONTIC_CGI_API_KEY:secret}).configured,false);
  page=render();assert.match(JSON.stringify(page),/已清除密钥/);
  assert.ok(!JSON.stringify(page).includes(secret));
});

import {checkModel} from '../src/platform/check-model.js';
import {DEFAULT_MODEL} from '../src/settings/constants.js';
const verified=async()=>Response.json({result:'ok'});
test('保存前精确检查模型，失败、超时、冲突均不写入，不回显密钥',async()=>{
  let current=snapshot({apiKey:secret}),writes=0;
  const form={getSnapshot:()=>current,mutate:()=>{writes++;return true;}};
  const draft={...draftOf(current),model:DEFAULT_MODEL};
  for(const result of ['auth','missing','unavailable','key','host',secret]){
    await assert.rejects(persistForm(form,draft,async(path,options)=>{
      assert.ok(!options.body.includes(secret));
      return Response.json({result});
    }),e=>!e.message.includes(secret));
  }
  await assert.rejects(persistForm(form,draft,async()=>{throw Error(secret);}),/宿主/);
  await assert.rejects(persistForm(form,draft,async()=>{current=snapshot({},{revision:2});return verified();}),/修改/);
  assert.equal(writes,0);
});
test('宿主按渠道读取有效模型与密钥，只读查询且不跟随重定向',async()=>{
  const draft={provider:'metaontic',key:'',model:'',modelFamily:''};
  const host=Config({apiKey:secret,credentialProvider:'metaontic'});
  const list=id=>Response.json({data:[{id}]});
  assert.equal(await checkModel(host,draft,async(url,options)=>{
    assert.equal(url,'https://ai.bileego.com/v1/models');assert.equal(options.method,'GET');
    assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer '+secret);
    return list(DEFAULT_MODEL);
  },{}),'ok');
  assert.equal(await checkModel(host,draft,async()=>list(DEFAULT_MODEL+'-other'),{}),'missing');
  assert.equal(await checkModel(host,draft,async()=>list(DEFAULT_MODEL),{METAONTIC_CGI_MODEL:DEFAULT_MODEL+'-other'}),'missing');
  const ark={provider:'ark',model:'ep-example',modelFamily:'seedance-2.0',key:arkKey};
  assert.equal(await checkModel(host,ark,async(url,options)=>{
    assert.equal(url,'https://ark.cn-beijing.volces.com/api/v3/models');
    assert.equal(options.headers.Authorization,'Bearer '+arkKey);
    return list('ep-example');
  },{}),'ok');
  assert.equal(await checkModel(host,{...ark,key:''},null,{}),'config');
  assert.equal(await checkModel({},draft,null,{}),'key');
  assert.equal(await checkModel(host,draft,async()=>Response.json({},{status:401}),{}),'auth');
  assert.equal(await checkModel(host,draft,async()=>{throw Error(secret);},{}),'unavailable');
});
test('高级设置保存本地图片及全参考能力，换渠道不会继承已开启的能力',()=>{
  const s=snapshot();
  const enabled=patch(s.value,saveOps(s,{...draftOf(s),inlineImages:'on',referenceImages:'on'}));
  assert.equal(enabled.inlineImages,true);assert.equal(enabled.referenceImages,true);
  const switched=editProvider(draftOf(snapshot(enabled)),'ark');
  const next=patch(enabled,saveOps(snapshot(enabled),{...switched,model:'ep-test',modelFamily:'seedance-2.0',key:arkKey}));
  assert.equal(next.inlineImages,false);assert.equal(next.referenceImages,false);
  assert.equal(resolveConfig(next,{}).route.inlineImages,undefined);
});

test('只改图片开关时校验现有模型，仅写入图片开关',async()=>{
  const current=snapshot({provider:'ark',model:'ep-example',modelFamily:'seedance-2.0',apiKey:arkKey});
  let payload,changes;
  const form={getSnapshot:()=>current,mutate:ops=>{changes=ops;return true;}};
  await persistForm(form,{...draftOf(current),inlineImages:'on'},async(_,options)=>{
    payload=JSON.parse(options.body);return verified();
  });
  assert.deepEqual(payload,{provider:'ark',model:'ep-example',modelFamily:'seedance-2.0',key:''});
  assert.deepEqual(changes,[{op:'set',path:['inlineImages'],value:true}]);
});

test('单独切换检索渠道不校验或覆盖视频配置',async()=>{
  const s=snapshot({provider:'ark'});let ops;
  const form={getSnapshot:()=>s,mutate:changes=>{ops=changes;return true;}};
  await persistForm(form,{...draftOf(s),searchChannel:'deepseek-official',searchFallback:false},()=>assert.fail());
  assert.deepEqual(patch({},ops),{searchChannel:'deepseek-official',searchFallback:false});
});

test('默认清晰度仅更新偏好，不覆盖渠道或凭据',()=>{
  const original=snapshot(),draft=draftOf(original);
  assert.equal(draft.preferredResolution,'480p');
  assert.deepEqual(saveOps(original,{...draft,preferredResolution:'720p'}),[{op:'set',path:['preferredResolution'],value:'720p'}]);
  assert.throws(()=>saveOps(original,{...draft,preferredResolution:'4k'}),/清晰度/);
});
