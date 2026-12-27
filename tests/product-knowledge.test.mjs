import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createProductResearch} from '../src/businesses/director/product-research.js';
import {makeTools,mount} from '../src/platform/dsh.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {exampleStory} from './fixtures/storyboard.mjs';
const cfg=()=>resolveConfig({apiKey:'mock-knowledge-key'},{}),exec={agent:{session:{id:'knowledge-session',header:{agentPreset:'metaontic-cgi-director'},requestContext:()=>({provider:'deepseek-official'})}}};
const other={agent:{session:{id:'other-session',header:{agentPreset:'metaontic-cgi-director'}}}};
const owner=sessionOwner(exec);
const statement='测试样品的壳体呈银灰色，带圆形旋钮';
function web(calls){
  return {async searchReady(provider){assert.equal(provider,'deepseek-official');return true;},async search(req,signal){
    calls.push(req);assert.ok(signal instanceof AbortSignal);
    return {content:'UNTRUSTED_PROVIDER_ANSWER',sources:[{url:'https://mock.example.test/p',title:'合成测试产品资料',summary:statement+'；这是虚拟测试资料，不代表真实商品。'},{url:'https://mock.example.test/p',title:'重复',summary:'重复内容'},{url:'https://mock.example.test/secret?token=example',title:'凭据链接',summary:'不应进入证据'}]};
  }};
}
function specific(receipt){
  const s=exampleStory({subject:'测试品牌X1',goal:'商品展示',scene:'product',durationSeconds:15,productFidelity:undefined});
  delete s.creative.request.productFidelity;
  const p=s.storyboard.visualBible.subjects[0];
  Object.assign(p,{name:'测试品牌X1',appearance:'银灰色壳体、圆形旋钮',lockedDetails:'保持外观，不猜测未见内部',
    productFidelity:{form:'按声明外壳与旋钮',surface:'银灰色壳体',material:'未验证具体材料，请勿臆测',interior:'不展示内部',continuity:'保持已说明的色泽与旋钮形态',avoid:'不增加未知标识或接口'},
    knowledge:{identityKind:'specific',status:'grounded',researchId:receipt.receiptId,facts:[{aspect:'exterior',statement,basis:'research',sourceId:'s1',evidence:statement}],unknowns:['内部结构未知']}});
  return s;
}
test('使用官方 DSH web 请求形状，控制来源数、过滤凭据、同商品复用，跨商品/会话/过期凭据不通用',async()=>{
  const calls=[];let time=0;const r=createProductResearch(()=>web(calls),{now:()=>time});
  const first=await r.search({subject:'测试品牌X1',scene:'product'},owner,exec);
  assert.equal(first.status,'found');assert.equal(first.sources.length,1);assert.ok(!JSON.stringify(first).includes('UNTRUSTED_PROVIDER'));
  assert.equal(calls[0].maxResults,6);assert.equal(calls[0].llmProvider,'deepseek-official');assert.match(calls[0].query,/测试品牌X1/);
  assert.equal((await r.search({subject:'测试品牌X1',scene:'product'},owner,exec)).cached,true);assert.equal(calls.length,1);
  assert.equal(r.lookup(owner,first.receiptId,'另一个商品'),null);assert.equal(r.lookup(sessionOwner(other),first.receiptId,'测试品牌X1'),null);
  const second=await r.search({subject:'测试品牌X2',scene:'product'},owner,exec);assert.notEqual(first.receiptId,second.receiptId);assert.equal(calls.length,2);
  time=31*60*1000;assert.equal(r.lookup(owner,first.receiptId,'测试品牌X1'),null);
  await assert.rejects(r.search({subject:'token=SECRET',scene:'product'},owner,exec),/不允许网址/);
});
test('未配置、无来源、检索失败：没有虚构来源或凭据，不自动切换渠道',async()=>{
  const args={subject:'测试商品',scene:'food'};
  for(const [r,status] of [
    [createProductResearch(()=>null),'unavailable'],
    [createProductResearch(()=>({searchReady:async()=>false,search(){throw Error('should not call');}})),'unavailable'],
    [createProductResearch(()=>({search:async()=>({content:'想象的内容',sources:[]})})),'empty'],
    [createProductResearch(()=>({search:async()=>{throw Object.assign(Error('sensitive details'),{code:'WEB_PROVIDER_UNAVAILABLE'});}})),'failed'],
  ]){
    const result=await r.search(args,owner,exec);assert.equal(result.status,status);assert.deepEqual(result.sources,[]);assert.ok(!Object.hasOwn(result,'receiptId'));assert.doesNotMatch(JSON.stringify(result),/sensitive details|想象的内容/);
  }
});
test('同一商品实际来源进入冻结证据；不编译网页摘录、URL或原始回答；重启局部改稿可复用已冻结的同一证据',async t=>{
  const calls=[],dir=await mkdtemp(join(tmpdir(),'film-product-knowledge-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const store=createStore(dir),tools=new Map(makeTools({}, {}, {configSource:cfg,store,getWebService:()=>web(calls)}).map(x=>[x.name,x]));
  const invoke=(name,a,e=exec)=>tools.get(name).execute(a,e);
  const receipt=await invoke('cgi_product_research',{subject:'测试品牌X1',scene:'product'});
  const s=specific(receipt),preview=invoke('cgi_director_compile',{...s,includePrompts:true});
  assert.equal(preview.quality.readyForReview,true);
  assert.equal(preview.quality.productKnowledge.products[0].sources[0].url,receipt.sources[0].url);
  assert.match(preview.segments[0].prompt,/测试样品的壳体呈银灰色/);assert.match(preview.segments[0].prompt,/内部结构未知/);
  assert.doesNotMatch(preview.segments[0].prompt,/https:\/\/|虚拟测试资料|UNTRUSTED_PROVIDER/);
  const saved=await invoke('cgi_video_prepare',{...s,previewDigest:preview.previewDigest});
  const record=await store.read(saved.projectId,owner);assert.equal(record.spec.researchEvidence[0].receiptId,receipt.receiptId);
  assert.equal(calls.length,1);
  const cross=invoke('cgi_director_compile',s,other);assert.equal(cross.quality.readyForReview,false);assert.ok(cross.quality.issues.some(i=>i.code==='PRODUCT_RESEARCH_RECEIPT_INVALID'));
  const wrong=structuredClone(s);wrong.storyboard.visualBible.subjects[0].name='另一款';
  assert.equal(invoke('cgi_director_compile',wrong).quality.readyForReview,false);
  const invented=structuredClone(s);invented.storyboard.visualBible.subjects[0].knowledge.facts[0].evidence='网页不存在的摘录';
  assert.ok(invoke('cgi_director_compile',invented).quality.issues.some(i=>i.code==='PRODUCT_RESEARCH_FACT_UNSUPPORTED'));
  const fresh=new Map(makeTools({}, {}, {configSource:cfg,store}).map(x=>[x.name,x]));
  const changes={action:'preview',projectId:saved.projectId,shotId:'s2',changes:{action:'在软光下观察声明的商品外观'}};
  const revised=await fresh.get('cgi_video_revise_shot').execute(changes,exec);assert.equal(revised.quality.readyForReview,true);
  assert.equal((await fresh.get('cgi_video_revise_shot').execute({...changes,action:'prepare',previewDigest:revised.previewDigest},exec)).status,'draft');
});
test('具体商品不准用通用常识伪装事实；名称不证明外观；明确示意才可继续；通用商品无需检索',()=>{
  const src=exampleStory(),p=src.storyboard.visualBible.subjects[0];
  delete src.creative.request.productFidelity;
  const compile=s=>compileDirectorSource(s,cfg().route).spec.quality;
  p.knowledge={identityKind:'specific',status:'grounded',facts:[{aspect:'exterior',basis:'general',statement:'凭想象给商品添加条纹'}],unknowns:[]};
  assert.ok(compile(src).issues.some(i=>i.code==='PRODUCT_SPECIFIC_GUESS'));
  p.knowledge.facts=[{aspect:'exterior',basis:'user',statement:'未知外观',evidence:src.creative.request.subject}];
  assert.ok(compile(src).issues.some(i=>i.code==='PRODUCT_USER_FACT_UNSUPPORTED'));
  const repeated=structuredClone(src);
  const name=repeated.creative.request.subject;
  repeated.creative.request.facts=[name];
  repeated.storyboard.visualBible.subjects[0].knowledge.facts=[
    {aspect:'identity',basis:'user',statement:'商品名称',evidence:name},
    {aspect:'origin',basis:'user',statement:'名称中的地名即产地',evidence:name}
  ];
  const errors=compile(repeated).issues.filter(i=>i.code==='PRODUCT_USER_FACT_UNSUPPORTED');
  assert.equal(errors.length,1);
  assert.match(errors[0].message,/facts\[1\].*origin/);
  assert.match(errors[0].recommendation,/identity.*unknowns/);
  p.knowledge={identityKind:'specific',status:'illustrative',facts:[],unknowns:['整品照片未知']};
  assert.ok(compile(src).issues.some(i=>i.code==='PRODUCT_ILLUSTRATION_NOT_CONFIRMED'));
  src.creative.request.productFidelity='creative_allowed';assert.equal(compile(src).readyForReview,true);
  p.knowledge={identityKind:'generic',status:'grounded',facts:[{aspect:'exterior',basis:'general',statement:'通用水果的自然轮廓'}],unknowns:[]};
  assert.equal(compile(src).readyForReview,true);
  delete p.knowledge;assert.ok(compile(src).issues.some(i=>i.code==='PRODUCT_KNOWLEDGE_MISSING'));
});


test('DSH真实入口形状的可选 web 注入：服务缺失不阻止核心工具注册，服务出现后可执行检索',async()=>{
  const registered=new Map(),calls=[];let bindWeb;
  const ctx={tools:{register(tool){registered.set(tool.name,tool);return ()=>registered.delete(tool.name);}},inject(names,cb){
    if(names.includes('web')){bindWeb=cb;return ()=>{};}
    return cb({systemPrompt:{section(){return ()=>{};}}});
  }};
  const dispose=mount(ctx,{}, {configSource:cfg});
  assert.ok(registered.has('cgi_director_compile'));assert.ok(registered.has('cgi_product_research'));
  const research=registered.get('cgi_product_research');assert.equal((await research.execute({subject:'测试品牌X1',scene:'product'},exec)).status,'unavailable');
  const detach=bindWeb({web:web(calls)});
  const found=await research.execute({subject:'测试品牌X1',scene:'product'},exec);assert.equal(found.status,'found');assert.equal(calls.length,1);
  detach();assert.equal((await research.execute({subject:'测试品牌X2',scene:'product'},exec)).status,'unavailable');
  dispose();assert.equal(registered.size,0);
});

test('搜索服务未响应时离线返回，不下发凭据或重复请求',async()=>{
  let calls=0;
  const r=createProductResearch(()=>({search(){calls++;return new Promise(resolve=>setTimeout(resolve,60));}}),{timeoutMs:10});
  const result=await r.search({subject:'测试商品',scene:'food'},owner,exec);
  assert.equal(result.code,'WEB_SEARCH_TIMEOUT');assert.equal(result.offline,true);
  assert.equal(calls,1);assert.equal(result.receiptId,undefined);
});
