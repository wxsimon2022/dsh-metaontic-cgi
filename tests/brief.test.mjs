import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {recommendBrief,normalizeCreative} from '../src/businesses/director/brief.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {makeTools} from '../src/platform/dsh.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {normalizeSpec,productionDigest} from '../src/businesses/video/spec.js';

const key='mock-brief-key-not-real';
const cfg=(overrides={})=>resolveConfig({apiKey:key,...overrides},{});
const request=(overrides={})=>({scene:'commercial',subject:'民勤白兰瓜',goal:'产地与产品宣传',ratio:'16:9',durationSeconds:15,...overrides});
const treatment=(overrides={})=>({coreMessage:'真实产地与瓜果质感',hook:'日出时的瓜田',development:'自然生长与切开果肉',ending:'产品定格',visualStyle:'暖色自然光，真实摄影质感',soundDesign:'环境声与真实动作声',...overrides});
const execution={agent:{session:{id:'brief-session',header:{agentPreset:'metaontic-cgi-director'}}}};
const owner=sessionOwner(execution);
const makeSpec=(r=request(),t=treatment(),config=cfg())=>{
  const b=recommendBrief(r,config.route);
  const duration=b.decision.durationSeconds*1000;
  return {
    title:'风里有甜',ratio:b.decision.ratio,resolution:b.decision.resolution,generateAudio:b.decision.generateAudio,
    creative:{request:r,treatment:t},
    plan:{totalDurationMs:duration,modelFamily:config.route.family,shots:[{id:'a',startMs:0,endMs:3000,purpose:'建立产地'},
      {id:'b',startMs:3000,endMs:duration,purpose:'产品定格'}],
      segments:[{id:'seg1',startMs:0,endMs:duration,prompt:'日出瓜田航拍，切换至真实白兰瓜产品特写。',referenceIds:[]}],references:[]}
  };
};

test('一句创意不代选时长及画幅，480p仍推荐，等待真实选择',()=>{
  const missing={...request()};delete missing.ratio;delete missing.durationSeconds;
  const b=recommendBrief(missing,cfg().route);
  assert.deepEqual(b.decision,{durationSeconds:null,ratio:null,resolution:'480p',generateAudio:true});
  assert.equal(b.plannedRequestCount,null);assert.equal(b.sources.ratio,'user_choice_required');assert.equal(b.sources.durationSeconds,'user_choice_required');
  assert.deepEqual(b.blockers.map(x=>x.code),['RATIO_CHOICE_REQUIRED','DURATION_CHOICE_REQUIRED']);
  assert.deepEqual(b.ratioOptions,['16:9','9:16']);assert.deepEqual(b.durationOptions,[5,10,15]);
  assert.equal(recommendBrief({...missing,platform:'short_feed'},cfg().route).decision.ratio,null);
  assert.equal(recommendBrief({...missing,platform:'widescreen'},cfg().route).decision.ratio,null);
  assert.equal(recommendBrief({...missing,platform:'short_feed',ratio:'16:9'},cfg().route).decision.ratio,'16:9');
  assert.deepEqual(recommendBrief(missing,cfg({maxSeconds:10}).route).durationOptions,[5,10]);
  assert.equal(recommendBrief(missing,cfg({maxSeconds:10}).route).decision.durationSeconds,null);
});
test('用户明确规格优先，不被推断默认覆盖，保留事实、禁项及原话',()=>{
  const original=request({durationSeconds:12,ratio:'16:9',resolution:'720p',generateAudio:false,platform:'short_feed',
    facts:['用户明确产地是民勤'],constraints:['不能虚构认证'],style:'真实摄影',audience:'本地消费者'});
  const b=recommendBrief(original,cfg().route);
  assert.deepEqual(b.decision,{durationSeconds:12,ratio:'16:9',resolution:'720p',generateAudio:false});
  assert.ok(Object.values(b.sources).every(x=>x==='user_stated'));assert.equal(b.request.facts[0],original.facts[0]);
  assert.deepEqual(b.request.constraints,original.constraints);
});
test('渠道和事实冲突集中报告，不擅自降低画质、改画幅或静音',()=>{
  const b=recommendBrief(request({durationSeconds:3,ratio:'1:1',resolution:'1080p',generateAudio:true,
    unresolved:['用户的两个产品名称相互冲突']}),cfg({allowAudio:false}).route);
  assert.deepEqual(b.decision,{durationSeconds:3,ratio:'1:1',resolution:'1080p',generateAudio:true});
  assert.ok(['UNSUPPORTED_DURATION','UNSUPPORTED_RATIO','UNSUPPORTED_RESOLUTION','AUDIO_UNSUPPORTED','NEEDS_CLARIFICATION'].every(code=>b.blockers.some(x=>x.code===code)));
  assert.equal(b.plannedRequestCount,null);
  assert.throws(()=>normalizeSpec(makeSpec(request({resolution:'1080p'})),cfg().route),/画幅及分辨率/);
  assert.throws(()=>normalizeSpec(makeSpec(request({unresolved:['需要澄清产品实际品牌']})),cfg().route),/需要确认/);
});
test('长片依实际能力拆段；配置未知只返回草案推荐，不虚构模型',()=>{
  const a=recommendBrief(request({durationSeconds:30}),cfg().route);
  assert.equal(a.plannedRequestCount,2);assert.match(a.warnings.join(''),/不支持自动合成/);
  const b=recommendBrief(request(),null);
  assert.equal(b.modelFamily,'unknown');assert.equal(b.decision.resolution,'480p');assert.equal(b.plannedRequestCount,null);assert.match(b.warnings.join(''),/草案/);
});
test('原始台词粗略时长提示和静音冲突，保留说话人及顺序',()=>{
  const dialogue=[{speaker:'甲',line:'这款瓜来自民勤。'},{speaker:'乙',line:'我们一起去看看吧！'}];
  const r=request({scene:'dialogue',dialogue,generateAudio:true});
  const b=recommendBrief(r,cfg().route);
  assert.deepEqual(b.request.dialogue,dialogue);
  assert.ok(b.speechBudgetSeconds>0);
  const long=recommendBrief(request({scene:'dialogue',durationSeconds:4,dialogue:[{speaker:'甲',line:'今天天气很好。'.repeat(20)}]}),cfg().route);
  assert.match(long.warnings.join(''),/超过目标片长/);
  assert.ok(recommendBrief({...r,generateAudio:false},cfg().route).blockers.some(x=>x.code==='DIALOGUE_AUDIO_CONFLICT'));
  let spec=makeSpec(r);
  spec.plan.segments[0].prompt='甲：这款瓜来自民勤。乙：我们一起去看看吧！';
  assert.deepEqual(normalizeSpec(spec,cfg().route).creative.request.dialogue,dialogue);
  spec.plan.segments[0].prompt='乙：我们一起去看看吧！甲：这款瓜来自民勤。';
  assert.throws(()=>normalizeSpec(spec,cfg().route),/台词/);
  spec.plan.segments[0].prompt='这款瓜来自民勤。我们一起去看看吧！';
  assert.throws(()=>normalizeSpec(spec,cfg().route),/说话人/);
});
test('简报与真实制作规格绑定，拒绝伪造推荐来源、已批准字段和未知字段',()=>{
  const spec=makeSpec();
  const normalized=normalizeSpec(spec,cfg().route);
  assert.equal(normalized.creative.sources.ratio,'user_stated');
  assert.equal(normalized.creative.decision.ratio,'16:9');
  assert.notEqual(productionDigest(normalized,cfg().route),productionDigest(normalizeSpec(makeSpec(request(),treatment({ending:'新结尾'})),cfg().route),cfg().route));
  const bad={...spec,ratio:'9:16'};
  assert.throws(()=>normalizeSpec(bad,cfg().route),/不一致/);
  assert.throws(()=>normalizeCreative({...spec.creative,approved:true},cfg().route,spec),/格式无效/);
  assert.throws(()=>recommendBrief({...request(),sources:{ratio:'user_stated'}},cfg().route),/格式无效/);
  assert.throws(()=>normalizeSpec({...spec,creative:{...spec.creative,treatment:{...treatment(),hook:''}}},cfg().route),/导演方案/);
});
test('原生导演工具读简报不发 HTTP，不暴露密钥，普通会话不能使用；无密钥/无配置仍可设计',async()=>{
  const pick=(configSource)=>new Map(makeTools({}, {}, {configSource}).map(t=>[t.name,t]));
  const tool=pick(()=>cfg()).get('cgi_director_brief');
  const r=await tool.execute(request(),execution);
  assert.ok(r.canPrepare);assert.equal(r.capabilities.maxSeconds,15);
  assert.ok(!JSON.stringify(r).includes(key));assert.ok(!JSON.stringify(r).includes('binding'));
  await assert.rejects(tool.execute(request(),{agent:{session:{header:{agentPreset:'ordinary'}}}}),/CGI广告导演/);
  const noKey=await pick(()=>resolveConfig({},{})).get('cgi_director_brief').execute(request(),execution);
  assert.equal(noKey.canPrepare,false);assert.equal(noKey.modelFamily,'seedance-2.0');
  const invalid=await pick(()=>{throw Error(key)}).get('cgi_director_brief').execute(request(),execution);
  assert.equal(invalid.canPrepare,false);assert.equal(invalid.modelFamily,'unknown');assert.ok(!JSON.stringify(invalid).includes(key));
  await assert.rejects(pick(()=>cfg()).get('cgi_video_prepare').execute({...makeSpec(),creative:undefined},execution),/导演简报/);
});
test('画幅缺失时用真实宿主选择，选中竖屏/横屏才写入简报；显式画幅不再询问',async()=>{
  const missing=request({platform:'widescreen'});delete missing.ratio;
  let calls=0;let chosen='9:16 竖屏';
  const ctx={get(name){if(name==='userQuestions')return {ask:async payload=>{
    calls++;assert.equal(payload.questions.length,1);const q=payload.questions[0];
    assert.equal(q.id,'cgi_ratio');assert.equal(q.multiSelect,false);assert.equal(q.header,'选择画幅');assert.equal(q.question,'请选择视频比例。');
    assert.deepEqual(q.options.map(x=>x.label),['16:9 横屏','9:16 竖屏']);
    return {answers:[{id:q.id,selected:[chosen]}]};
  }}}};
  const tool=makeTools(ctx,{}, {configSource:()=>cfg()}).find(t=>t.name==='cgi_director_brief');
  const vertical=await tool.execute(missing,execution);
  assert.equal(calls,1);assert.equal(vertical.request.ratio,'9:16');assert.equal(vertical.decision.ratio,'9:16');
  assert.equal(vertical.sources.ratio,'user_stated');assert.equal(vertical.ratioSelection.status,'selected');assert.equal(vertical.canPrepare,true);
  chosen='16:9 横屏';
  const horizontal=await tool.execute({...missing,platform:'short_feed',briefMode:'new'},execution);
  assert.equal(horizontal.decision.ratio,'16:9');assert.equal(calls,2);
  const direct=await tool.execute(request({ratio:'9:16'}),execution);
  assert.equal(direct.decision.ratio,'9:16');assert.equal(direct.ratioSelection.status,'user_stated');assert.equal(calls,2);
  const unsupported=await tool.execute(request({ratio:'1:1'}),execution);
  assert.equal(unsupported.canPrepare,false);assert.equal(unsupported.ratioSelection.status,'unsupported');assert.equal(calls,2);
});
test('取消、无宿主或无效画幅选择均阻塞，不替用户选中宽高比',async()=>{
  const missing=request();delete missing.ratio;
  const run=async(ctx,exec=execution)=>makeTools(ctx,{}, {configSource:()=>cfg()}).find(t=>t.name==='cgi_director_brief').execute(missing,exec);
  const host=(answer,policy)=>({get(name){
    if(name==='userQuestions')return {ask:async()=>answer};
    if(name==='approval')return {config:{policy}};
  }});
  for(const ctx of [{},host(undefined),host({answers:[]}),host({answers:[{id:'cgi_ratio',selected:['未知选项']}]}),
    host({answers:[{id:'cgi_ratio',selected:['16:9 横屏','9:16 竖屏']}]}),
    host({answers:[{id:'cgi_ratio',custom:'帮我决定'}]}),host({answers:[{id:'cgi_ratio',selected:['16:9 横屏']}]},'never')]){
      const r=await run(ctx);assert.equal(r.decision.ratio,null);assert.equal(r.canPrepare,false);
      assert.ok(r.blockers.some(b=>b.code==='RATIO_CHOICE_REQUIRED'));
      assert.match(r.nextStep,/暂停.*不在正文追问/);
  }
  const custom=await run(host({answers:[{id:'cgi_ratio',custom:'9:16',selected:[]}]}));
  assert.equal(custom.request.ratio,'9:16');assert.equal(custom.canPrepare,true);
  const aborted=await run(host({answers:[{id:'cgi_ratio',selected:['16:9 横屏']}]}),{...execution,signal:AbortSignal.abort()});
  assert.equal(aborted.ratioSelection.status,'cancelled');assert.equal(aborted.canPrepare,false);
});
test('完整新流程：简报确认规格→方案持久化→一次规格与创意审核→独立费用授权→一次提交',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'film-brief-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const store=createStore(dir);let posts=0;
  const answers=[false,true,false,true]; const questions=[];
  const service=createVideoService({store,configSource:()=>cfg(),ask:async(_e,q)=>{questions.push(q);return {approved:answers.shift()}},
    clientFactory:()=>({async submit(){posts++;return {taskId:'fake-task'};}})});
  const spec=makeSpec();
  const p=await service.prepare(spec,owner);
  assert.equal(p.status,'draft');assert.equal(p.creative.treatment.hook,'日出时的瓜田');
  assert.equal(posts,0);
  assert.equal((await service.prepare(spec,owner)).projectId,p.projectId);
  await assert.rejects(service.submit(p.projectId,'seg1',owner,execution),/审核/);
  assert.equal((await service.review(p.projectId,owner,execution)).status,'draft');
  assert.equal(questions[0].header,'确认方案');
  assert.match(questions[0].question,/确认上方方案？本次不扣费/);
  assert.match(questions[0].question,/480p/);
  assert.doesNotMatch(questions[0].question,/核心表达|开场|结尾|推荐参数/);
  assert.equal(questions[0].approveLabel,'确认方案');
  assert.equal(posts,0);
  assert.equal((await service.review(p.projectId,owner,execution)).status,'reviewed');
  assert.equal((await service.submit(p.projectId,'seg1',owner,execution)).segments[0].state,'draft');
  assert.equal(questions[2].header,'确认付费');assert.equal(questions[2].approveLabel,'付费生成');assert.match(questions[2].question,/按渠道实际用量收费/);assert.equal(posts,0);
  assert.equal((await service.submit(p.projectId,'seg1',owner,execution)).segments[0].taskId,'fake-task');
  await service.submit(p.projectId,'seg1',owner,execution);assert.equal(posts,1);
  const stored=JSON.parse(await readFile(join(dir,'projects',p.projectId+'.json'),'utf8'));
  assert.equal(stored.spec.creative.sources.generateAudio,'director_proposed');
  assert.ok(!JSON.stringify(stored).includes(key));
});

test('同一创作跨轮、会话包装对象、简报补充和规格调整不重问画幅；新作品和其他会话独立选择',async()=>{
  let calls=0,seq=5;
  const ctx={get:n=>n==='userQuestions'?{ask:async()=>{
    calls++;return {answers:[{id:'cgi_ratio',selected:['16:9 横屏']}]};
  }}:null};
  const session={...execution.agent.session,readEvents:async()=>[{type:'turn/start',seq}]};
  const tools=makeTools(ctx,{}, {configSource:()=>cfg()});
  const tool=tools.find(t=>t.name==='cgi_director_brief');
  const run=(args,s=session)=>tool.execute(args,{agent:{session:s}});
  const args=request();delete args.ratio;
  const first=await run({...args,briefMode:'new'});
  assert.equal(first.decision.ratio,'16:9');
  assert.equal((await run({...args,productFidelity:'creative_allowed'}, {...session})).ratioSelection.reused,true);
  assert.equal((await run({...args,goal:'商品商业宣传大片',scene:'agriculture',durationSeconds:10,platform:'short_feed'}, {...session})).decision.ratio,'16:9');
  seq++;
  const continued=await run({...args,briefMode:'continue',goal:'补充事实后继续当前短片',durationSeconds:10},{...session});
  assert.equal(continued.decision.ratio,'16:9');assert.equal(continued.decision.durationSeconds,10);
  assert.equal(Object.hasOwn(continued.request,'briefMode'),false);assert.equal(calls,1);
  // Draft open consumes the previously captured request and does not prompt.
  const draft=tools.find(t=>t.name==='cgi_director_draft_open').execute({title:'今次广告'},{agent:{session}});
  assert.ok(draft.draftId);assert.equal(calls,1);
  await run({...args,ratio:'9:16',briefMode:'continue'});
  seq++;assert.equal((await run({...args,briefMode:'continue'})).decision.ratio,'9:16');assert.equal(calls,1);
  await run(args,{...session,id:'another'});assert.equal(calls,2);
  seq++;await run({...args,briefMode:'new'});assert.equal(calls,3);
  await run({...args,briefMode:'new',goal:'同一轮再次补充目标'});assert.equal(calls,3);
  seq++;await run({...args,briefMode:'new'});assert.equal(calls,4);
  await run({...args,subject:'民勤金红宝蜜瓜',briefMode:'continue'});assert.equal(calls,5);
  seq++;await run({...args,subject:'民勤金红宝蜜瓜',briefMode:'reselect'});assert.equal(calls,6);
  await run({...args,subject:'民勤金红宝蜜瓜',briefMode:'reselect'});assert.equal(calls,6);
});
test('旧宿主无轮次事件且会话对象重建时，当前目标选过画幅就不重复弹窗',async()=>{
  let calls=0;
  const ctx={get:n=>n==='userQuestions'?{ask:async()=>{calls++;return {answers:[{id:'cgi_ratio',selected:['9:16 竖屏']}]};}}:null};
  const tool=makeTools(ctx,{}, {configSource:()=>cfg()}).find(t=>t.name==='cgi_director_brief');
  const args=request();delete args.ratio;
  const run=a=>tool.execute(a,{agent:{session:{...execution.agent.session}}});
  await run({...args,briefMode:'new'});
  assert.equal((await run(args)).decision.ratio,'9:16');
  assert.equal((await run({...args,briefMode:'continue',goal:'改写创意'})).decision.ratio,'9:16');
  assert.equal(calls,1);
  await run({...args,briefMode:'new'});assert.equal(calls,2);
  await run({...args,briefMode:'new',subject:'不同产品'});assert.equal(calls,3);
});
test('并行简报只发出一次真实画幅问答，所有同一创作复用答复',async()=>{
  let calls=0,answer;
  const host=new Promise(resolve=>{answer=resolve;});
  const ctx={get:n=>n==='userQuestions'?{ask:()=>{calls++;return host;}}:null};
  const tool=makeTools(ctx,{}, {configSource:()=>cfg()}).find(t=>t.name==='cgi_director_brief');
  const args=request();delete args.ratio;
  const run=a=>tool.execute(a,{agent:{session:{...execution.agent.session,readEvents:async()=>[{type:'turn/start',seq:12}]}}});
  const first=run(args),second=run({...args,briefMode:'new'});
  await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,1);
  answer({answers:[{id:'cgi_ratio',selected:['9:16 竖屏']}]});
  const [a,b]=await Promise.all([first,second]);
  assert.equal(a.decision.ratio,'9:16');assert.equal(b.decision.ratio,'9:16');
  assert.equal(b.ratioSelection.reused,true);assert.equal(calls,1);
});
test('取消不自动重复弹窗，用户主动提供规格可以继续；缓存比例不支持时明确阻塞',async()=>{
  let calls=0,seq=1,route=cfg().route;
  const ctx={get:n=>n==='userQuestions'?{ask:async()=>{calls++;return undefined;}}:null};
  const tool=makeTools(ctx,{}, {configSource:()=>({...cfg(),route})}).find(t=>t.name==='cgi_director_brief');
  const args=request();delete args.ratio;
  const run=a=>tool.execute(a,{agent:{session:{...execution.agent.session,readEvents:async()=>[{type:'turn/start',seq}]}}});
  const cancelled=await run(args);assert.equal(cancelled.canPrepare,false);assert.equal(cancelled.ratioSelection.status,'cancelled');
  seq++;const retry=await run({...args,briefMode:'continue'});assert.equal(retry.canPrepare,false);assert.equal(calls,1);
  assert.equal((await run({...args,ratio:'9:16',briefMode:'continue'})).canPrepare,true);
  route={...route,ratios:['16:9']};
  const unsupported=await run({...args,briefMode:'continue'});
  assert.equal(unsupported.decision.ratio,'9:16');assert.equal(unsupported.canPrepare,false);
  assert.equal(unsupported.ratioSelection.status,'unsupported');assert.equal(calls,1);
  assert.equal((await run({...args,ratio:'16:9',briefMode:'continue'})).canPrepare,true);
});
test('换新商品时停止旧问题，迟到答复不能覆盖最新简报',async()=>{
  let calls=0,answer;
  const firstAnswer=new Promise(resolve=>{answer=resolve;});
  const ctx={get:n=>n==='userQuestions'?{ask:()=>++calls===1?firstAnswer:Promise.resolve({answers:[{id:'cgi_ratio',selected:['9:16 竖屏']}]})}:null};
  const tools=makeTools(ctx,{}, {configSource:()=>cfg()});
  const tool=tools.find(t=>t.name==='cgi_director_brief');
  const args=request();delete args.ratio;
  const first=tool.execute(args,execution);await new Promise(resolve=>setImmediate(resolve));
  const second=await tool.execute({...args,subject:'车厘子',briefMode:'new'},execution);
  answer({answers:[{id:'cgi_ratio',selected:['16:9 横屏']}]});
  assert.equal((await first).ratioSelection.status,'superseded');
  assert.equal(second.decision.ratio,'9:16');assert.equal(calls,2);
  const draft=tools.find(t=>t.name==='cgi_director_draft_open').execute({title:'新商品广告'},execution);
  assert.ok(draft.draftId);
});
test('真实文字画幅优先于未完成问答，迟到弹窗答案不能覆盖已明确比例',async()=>{
  let calls=0,answer;
  const pending=new Promise(resolve=>{answer=resolve;});
  const ctx={get:n=>n==='userQuestions'?{ask:()=>{calls++;return pending;}}:null};
  const tool=makeTools(ctx,{}, {configSource:()=>cfg()}).find(t=>t.name==='cgi_director_brief');
  const args=request();delete args.ratio;
  const first=tool.execute(args,execution);await new Promise(resolve=>setImmediate(resolve));
  const direct=await tool.execute({...args,ratio:'9:16',briefMode:'continue'},execution);
  answer({answers:[{id:'cgi_ratio',selected:['16:9 横屏']}]});
  assert.equal((await first).ratioSelection.status,'superseded');
  assert.equal(direct.decision.ratio,'9:16');
  assert.equal((await tool.execute(args,execution)).decision.ratio,'9:16');
  assert.equal(calls,1);
});

test('时长和画幅均缺失合并为一次真实弹窗；指定任一项只询问另一项，指定两项不询问',async()=>{
 const asked=[];
 const ctx={get:n=>n==='userQuestions'?{ask:async({questions})=>{
   asked.push(questions.map(q=>q.id));
   const duration=questions.find(q=>q.id==='cgi_duration');
   if(duration)assert.deepEqual(duration.options.map(o=>o.label),['5 秒','10 秒','15 秒']);
   return {answers:questions.map(q=>({id:q.id,selected:[q.id==='cgi_ratio'?'9:16 竖屏':'10 秒']}))};
 }}:null};
 const tool=makeTools(ctx,{}, {configSource:()=>cfg()}).find(t=>t.name==='cgi_director_brief');
 const args=request();delete args.ratio;delete args.durationSeconds;
 const run=a=>tool.execute({...args,...a,briefMode:'new'},execution);
 const both=await run({});
 assert.equal(both.canPrepare,true);assert.equal(both.request.ratio,'9:16');assert.equal(both.request.durationSeconds,10);
 assert.equal(both.durationSelection.status,'selected');assert.equal(both.plannedRequestCount,1);
 assert.equal((await run({ratio:'16:9'})).decision.durationSeconds,10);
 assert.equal((await run({durationSeconds:5})).decision.ratio,'9:16');
 const explicit=await run({ratio:'16:9',durationSeconds:12});
 assert.equal(explicit.request.durationSeconds,12);assert.equal(explicit.durationSelection.status,'user_stated');
 assert.deepEqual(asked,[['cgi_ratio','cgi_duration'],['cgi_duration'],['cgi_ratio']]);
});

test('未确认片长不可编译/保存；取消、缺失、无效、冲突或无宿主均不代选',async()=>{
 const args=request();delete args.durationSeconds;
 const contexts=[{},...[
  undefined,{answers:[]},{answers:[{id:'cgi_duration',selected:['未知选项']}]},
  {answers:[{id:'cgi_duration',selected:['5 秒','10 秒']}]},
  {answers:[{id:'cgi_duration',custom:'你决定'}]},
  {answers:[{id:'cgi_duration',custom:'7.5秒'}]},
  {answers:[{id:'cgi_duration',selected:['5 秒'],custom:'10秒'}]}
 ].map(answer=>({get:n=>n==='userQuestions'?{ask:async()=>answer}:null}))];
 for(const ctx of contexts){
   const tools=makeTools(ctx,{}, {configSource:()=>cfg()});
   const r=await tools.find(t=>t.name==='cgi_director_brief').execute(args,execution);
   assert.equal(r.decision.durationSeconds,null);assert.equal(r.canPrepare,false);
   assert.ok(r.blockers.some(b=>b.code==='DURATION_CHOICE_REQUIRED'));
   assert.throws(()=>tools.find(t=>t.name==='cgi_director_draft_open').execute({title:'未确认'},execution),/阻塞项/);
 }
 const {exampleStory}=await import('./fixtures/storyboard.mjs');
 const {compileDirectorSource}=await import('../src/businesses/director/storyboard.js');
 const story=exampleStory();delete story.creative.request.durationSeconds;
 assert.throws(()=>compileDirectorSource(story,cfg().route),/DURATION_CHOICE_REQUIRED/);
 const host=answer=>({get:n=>n==='userQuestions'?{ask:async()=>answer}:null});
 const custom=async value=>makeTools(host({answers:[{id:'cgi_duration',custom:value,selected:[]}]}),{}, {configSource:()=>cfg()}).find(t=>t.name==='cgi_director_brief').execute(args,execution);
 const seven=await custom('７秒');assert.equal(seven.request.durationSeconds,7);assert.equal(seven.canPrepare,true);
 const long=await custom('20');assert.equal(long.plannedRequestCount,2);assert.match(long.warnings.join(''),/不支持自动合成/);
 const invalid=await custom('3秒');assert.equal(invalid.durationSelection.status,'unsupported');assert.equal(invalid.canPrepare,false);
 assert.ok(invalid.blockers.some(b=>b.code==='UNSUPPORTED_DURATION'));
 const original=await makeTools({}, {}, {configSource:()=>cfg()}).find(t=>t.name==='cgi_director_brief').execute({...args,goal:'生成10S的蜜瓜宣传大片'},execution);
 assert.equal(original.request.durationSeconds,10);assert.equal(original.canPrepare,true);
});

test('继续创作复用已选时长，部分取消可文字补齐；单项重选只重问该项，独立新片清空',async()=>{
 let seq=1;const asked=[];
 const ctx={get:n=>n==='userQuestions'?{ask:async({questions})=>{
  asked.push(questions.map(q=>q.id));
  return {answers:questions.filter(q=>seq!==1||q.id==='cgi_ratio').map(q=>({id:q.id,selected:[q.id==='cgi_ratio'?'9:16 竖屏':'5 秒']}))};
 }}:null};
 const tool=makeTools(ctx,{}, {configSource:()=>cfg()}).find(t=>t.name==='cgi_director_brief');
 const args=request();delete args.ratio;delete args.durationSeconds;
 const run=a=>tool.execute({...args,...a},{agent:{session:{...execution.agent.session,readEvents:async()=>[{type:'turn/start',seq}]}}});
 const partial=await run({briefMode:'new'});assert.equal(partial.decision.ratio,'9:16');assert.equal(partial.decision.durationSeconds,null);
 seq++;const continued=await run({briefMode:'continue',durationSeconds:10});assert.equal(continued.canPrepare,true);
 seq++;const reused=await run({briefMode:'continue',goal:'当前创作补商品资料'});assert.equal(reused.durationSelection.reused,true);assert.equal(reused.decision.durationSeconds,10);
 seq++;const reselect=await run({briefMode:'reselect_duration'});assert.equal(reselect.decision.ratio,'9:16');assert.equal(reselect.decision.durationSeconds,5);
 seq++;const ratio=await run({briefMode:'reselect'});assert.equal(ratio.decision.durationSeconds,5);
 seq++;await run({briefMode:'new'});
 assert.deepEqual(asked,[['cgi_ratio','cgi_duration'],['cgi_duration'],['cgi_ratio'],['cgi_ratio','cgi_duration']]);
});

test('并发的两项规格只问一次，新的明确时长使旧弹窗失效，不覆盖当前草稿',async()=>{
 let answer;const pending=new Promise(resolve=>{answer=resolve;});let calls=0;
 const ctx={get:n=>n==='userQuestions'?{ask:()=>{calls++;return pending;}}:null};
 const tools=makeTools(ctx,{}, {configSource:()=>cfg()});
 const tool=tools.find(t=>t.name==='cgi_director_brief');
 const args=request();delete args.ratio;delete args.durationSeconds;
 const run=a=>tool.execute({...args,...a},execution);
 const old=run({}),joined=run({briefMode:'continue'});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,1);
 const direct=await run({briefMode:'continue',durationSeconds:12,ratio:'16:9'});
 assert.equal(direct.decision.durationSeconds,12);
 answer({answers:[{id:'cgi_duration',selected:['5 秒']},{id:'cgi_ratio',selected:['9:16 竖屏']}]});
 const previous=await Promise.all([old,joined]);
 assert.ok(previous.every(r=>r.durationSelection.status==='superseded'&&!r.canPrepare));
 const current=await run({briefMode:'continue'});
 assert.equal(current.decision.durationSeconds,12);assert.equal(current.decision.ratio,'16:9');assert.equal(calls,1);
});
