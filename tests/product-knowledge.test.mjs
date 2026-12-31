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
    const result=await r.search(args,owner,exec);assert.equal(result.status,status);assert.equal(result.researchRequired,false);assert.equal(result.nextAction,'use_available_evidence_or_illustrate');assert.deepEqual(result.sources,[]);assert.ok(!Object.hasOwn(result,'receiptId'));assert.doesNotMatch(JSON.stringify(result),/sensitive details|想象的内容/);
  }
});
test('同一商品实际来源进入冻结证据；不编译网页摘录、URL或原始回答；重启局部改稿可复用已冻结的同一证据',async t=>{
  const calls=[],dir=await mkdtemp(join(tmpdir(),'film-product-knowledge-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const store=createStore(dir),tools=new Map(makeTools({}, {}, {configSource:cfg,store,getWebService:()=>web(calls)}).map(x=>[x.name,x]));
  const invoke=(name,a,e=exec)=>tools.get(name).execute(a,e);
  const receipt=await invoke('cgi_product_research',{subject:'测试品牌X1',scene:'product'});
  const s=specific(receipt),preview=invoke('cgi_director_compile',{...s,includePrompts:true});
  assert.equal(preview.quality.readyForReview,true);
  const reuse=await invoke('cgi_product_research',{subject:'测试品牌X1',scene:'commercial'});
  assert.equal(reuse.receiptId,receipt.receiptId);
  assert.ok(reuse.citations?.length);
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
  const compile=s=>compileDirectorSource(s,resolveConfig({apiKey:"mock-knowledge-key",referenceImages:true},{}).route).spec.quality;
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
  assert.ok(compile(src).issues.some(i=>i.code==='PRODUCT_ILLUSTRATION_REVIEW_REQUIRED'&&i.severity==='warning'));
  assert.equal(compile(src).readyForReview,true);
  assert.equal(compile(src).productKnowledge.illustrationApprovalRequired,true);
  src.creative.request.productFidelity='reference_required';
  assert.ok(compile(src).issues.some(i=>i.code==='PRODUCT_STRICT_ILLUSTRATION_FORBIDDEN'));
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
  assert.ok(registered.has('cgi_director_compile_draft'));assert.ok(!registered.has('cgi_director_compile'));assert.ok(registered.has('cgi_product_research'));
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

test('实际检索无来源时同一轮不重复查询，新一轮允许主动重新检索；取消优先于缓存',async()=>{
  let calls=0;
  const r=createProductResearch(()=>({search:async()=>{calls++;return {sources:[]};}}));
  const args={subject:'民勤金红宝蜜瓜',scene:'agriculture'};
  assert.equal((await r.search(args,owner,exec,10)).status,'empty');
  assert.equal((await r.search(args,owner,exec,10)).cached,true);
  assert.equal(calls,1);
  const abort=new AbortController();abort.abort();
  assert.equal((await r.search(args,owner,{...exec,signal:abort.signal},10)).nextAction,'stop_cancelled');
  await r.search(args,owner,exec,11);assert.equal(calls,2);
});

test('检索缺失仍可制作具体商品创意草案；必须独立真实确认示意审核和费用才提交',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'film-cognition-fallback-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const {cgiStory,applyCreativeLabFixture}=await import('./fixtures/cgi-story.mjs');
  const {createVideoService}=await import('../src/businesses/video/service.js');
  const {planKeyframes}=await import('../src/businesses/keyframe/planner.js');
  const {imageCostQuestion}=await import('../src/businesses/keyframe/service.js');
  const {recommendBrief}=await import('../src/businesses/director/brief.js');
  const {createDirectorIntent}=await import('../src/platform/director-intent.js');
  const s=cgiStory(),p=s.storyboard.visualBible.subjects[0],d=s.storyboard.visualDesign;
  delete s.creative.request.productFidelity;s.creative.request.facts=[];
  p.appearance='按苹果类别设计的整果自然轮廓，仅创意示意';
  p.basis='creative_design';p.lockedDetails='保持示意整果轮廓，不虚构切面或包装';
  p.knowledge={identityKind:'specific',status:'illustrative',facts:[{aspect:'identity',basis:'user',statement:p.name,evidence:p.name}],unknowns:['实际品种外观和内部未知']};
  d.productIdea.feature={aspect:'exterior',basis:'illustrative',statement:p.appearance};
  d.productIdea.mechanism='以示意整果轮廓引导空间运动';d.productIdea.climaxResult='同一示意整果完整落位';
  s.storyboard.campaign.evidence[0].observation=p.appearance;
  applyCreativeLabFixture(s);
  const brief=recommendBrief(s.creative.request,cfg().route);
  assert.equal(brief.productCognition.researchPolicy,'optional');assert.equal(brief.blockers.length,0);
  const unavailable=await createProductResearch(()=>null).search({subject:p.name,scene:'agriculture'},owner,exec);
  assert.equal(unavailable.status,'unavailable');assert.deepEqual(unavailable.sources,[]);
  const compiled=compileDirectorSource(s,cfg().route);
  assert.equal(compiled.spec.quality.readyForReview,true,JSON.stringify(compiled.spec.quality.issues));
  assert.equal(compiled.spec.quality.productKnowledge.illustrationApprovalRequired,true);
  assert.match(compiled.spec.plan.segments[0].prompt,/外观仅为创意示意/);
  assert.equal(compiled.spec.resolution,'480p');assert.equal(compiled.spec.plan.totalDurationMs,10000);
  const strict=structuredClone(s);strict.creative.request.productFidelity='reference_required';
  const strictRoute=resolveConfig({apiKey:'mock-knowledge-key',referenceImages:true},{}).route;
  const strictBrief=recommendBrief(strict.creative.request,strictRoute);
  assert.equal(strictBrief.productCognition.mode,'reference_required');
  assert.ok(compileDirectorSource(strict,strictRoute).spec.quality.issues.some(i=>i.code==='PRODUCT_STRICT_ILLUSTRATION_FORBIDDEN'));
  const intent=createDirectorIntent();intent.capture(exec,strictBrief,1);
  assert.throws(()=>intent.assertSource(exec,s,strictRoute),/严格实物还原要求降级/);
  assert.throws(()=>intent.capture(exec,brief,1),/严格实物还原要求降级/);
  intent.capture(exec,brief,2);intent.assertSource(exec,s,cfg().route);
  const unknown=structuredClone(s);unknown.storyboard.visualBible.subjects[0].knowledge.status='unresolved';
  assert.equal(compileDirectorSource(unknown,cfg().route).spec.quality.readyForReview,false);
  const store=createStore(dir),questions=[],answers=[false,true,false,true];let posts=0;
  const service=createVideoService({store,configSource:cfg,ask:async(_,q)=>{questions.push(q);return {approved:answers.shift()===true};},
    clientFactory:()=>({submit:async()=>{posts++;return {taskId:'mock-creative-video'};}})});
  const saved=await service.prepare({...s,previewDigest:compiled.digest},owner,[],exec);
  const id=saved.projectId,seg=saved.segments[0].segmentId;
  const record=await store.read(id,owner),{plan}=planKeyframes(record,{mode:'independent'});
  assert.equal(plan.illustrationApprovalRequired,true);assert.match(plan.frames[0].prompt,/外观仅为创意示意/);
  const imageQuestion=imageCostQuestion({plan},plan.frames);
  assert.equal(imageQuestion.approveLabel,'确认示意并付费出图');assert.match(imageQuestion.question,/具体商品外观未核实/);
  // A legacy digest-only review cannot authorize the new illustration contract.
  record.review={digest:record.digest,at:new Date().toISOString()};await store.write(record);
  await assert.rejects(service.submit(id,seg,owner,exec),/真实用户审核/);
  assert.equal((await service.review(id,owner,exec)).status,'draft');assert.equal(posts,0);
  assert.equal(questions[0].approveLabel,'确认创意示意方案');assert.match(questions[0].question,/不承诺实物还原/);
  assert.equal((await service.review(id,owner,exec)).status,'reviewed');
  assert.equal((await store.read(id,owner)).review.illustrationAccepted,true);
  await service.submit(id,seg,owner,exec);assert.equal(posts,0);
  assert.match(questions[2].question,/已确认的创意示意/);
  await service.submit(id,seg,owner,exec);assert.equal(posts,1);
});

test('检索故障短时复用失败提示，隔离会话，恢复后允许新轮次检索',async()=>{
  let time=0,calls=0;
  const r=createProductResearch(()=>({searchReady:async()=>{calls++;return time>=60000;},search:async()=>({sources:[]})}),{now:()=>time});
  const args={subject:'人参果',scene:'food'};
  const first=await r.search(args,owner,exec,1);
  assert.equal(first.code,'DSH_WEB_NOT_READY');
  first.sources.push({title:'污染'});
  const cached=await r.search(args,owner,exec,2);
  assert.equal(cached.cached,true);assert.deepEqual(cached.sources,[]);
  await r.search(args,'other',other,1);
  assert.equal(calls,2);
  time=60001;
  assert.equal((await r.search(args,owner,exec,3)).status,'empty');
  assert.equal(calls,3);
});
