import {seedConcept} from './fixtures/seed-concept.mjs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeTools} from '../src/platform/dsh.js';
import {createDirectorDrafts} from '../src/platform/director-drafts.js';
import {sessionOwner} from '../src/businesses/video/store.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {cgiStory,applyCreativeLabFixture} from './fixtures/cgi-story.mjs';

function host(){
  const exec={agent:{session:{id:'stability',header:{agentPreset:'metaontic-cgi-director'}}}};
  const drafts=createDirectorDrafts(),owner=sessionOwner(exec);
  const tools=new Map(makeTools({}, {},{productionTools:true,drafts}).map(t=>[t.name,t]));
  const run=(name,args)=>tools.get('cgi_director_'+name).execute(args,exec);
  return {run,tools,drafts,owner};
}
test('DSH 草稿：有效中文数组、长文本、整批回滚、纠正与重复提交',async()=>{
  const {run,drafts,owner}=host();
  await run('brief',{scene:'food',subject:'车厘子',goal:'商品广告',durationSeconds:15,ratio:'16:9'});
  const {draftId}=run('draft_open',{title:'车厘子'});
  seedConcept(drafts,owner,draftId);
  const texts=Array.from({length:7},(_,i)=>i+'甲'.repeat(90));
  const input={draftId,section:'subject',entryId:'prod',fields:[{path:'knowledge.unknowns',texts}]};
  assert.equal(Buffer.byteLength(JSON.stringify(input)),2056);
  assert.equal(run('draft_patch',input).status,'written');
  const read=()=>drafts.read(draftId,owner).storyboard;
  assert.deepEqual(read().visualBible.subjects[0].knowledge.unknowns,texts);
  const long='细节'.repeat(170);
  const batch={draftId,packets:[{section:'style',fields:[{path:'mood',text:'暖调'}]},
    {section:'shot',entryId:'s1',fields:[{path:'action',text:long},{path:'camera.size',text:'bad'}]}]};
  const failed=run('draft_batch',batch);
  assert.equal(failed.committed,false);assert.equal(failed.retry,'resend_batch');
  assert.equal(read().visualBible.style,undefined);assert.equal(read().shots.length,0);
  batch.packets[1].fields[1].text='macro';
  for(let i=0;i<2;i++)assert.equal(run('draft_batch',batch).status,'written');
  assert.equal(read().shots.length,1);assert.equal(read().shots[0].action,long);
  assert.equal(read().visualBible.style.mood,'暖调');
  const prior=read().visualBible.subjects[0].appearance;
  const overflow=run('draft_patch',{...input,fields:Array(30).fill({path:'appearance',text:'果'.repeat(240)})});
  assert.equal(overflow.retry,'split_request');assert.equal(overflow.committed,false);
  assert.equal(read().visualBible.subjects[0].appearance,prior);
});
test('指令否定作用域：无缝不否定水滴，露珠同义，禁止水花不误伤水滴',()=>{
  for(const [ban,action,blocked] of [
    ['禁止水滴','无缝转场中水滴滑落',true],['禁止水滴','露珠滑落',true],
    ['禁止水滴','没有水滴，轮廓显露',false],['禁止水滴','不出现水滴',false],
    ['禁止水滴','不改变果形但露珠滑落',true],['禁止水花','水滴沿果皮滑落',false],
    ['禁止水滴','水滴不出现',false],['禁止水滴','无水滴但露珠滑落',true]
  ]){
    const s=applyCreativeLabFixture(cgiStory());
    s.creative.request.constraints=[ban];const shot=s.storyboard.shots[0];shot.action=shot.beat.visibleChange=action;
    const result=compileDirectorSource(s,resolveConfig({apiKey:'fixture'},{}).route).spec;
    assert.equal(result.quality.issues.some(x=>x.code==='CGI_FORBIDDEN_ACTION'),blocked,action);
    assert.equal(result.quality.readyForReview,!blocked,action);
  }
});

test('镜号自动关联、乱序写入、相邻边界推导、重新编辑与显式冲突',async()=>{
  const {run,drafts,owner,tools}=host();
  await run('brief',{scene:'food',subject:'车厘子',goal:'商品广告',durationSeconds:15,ratio:'16:9'});
  const {draftId}=run('draft_open',{title:'车厘子'});
  seedConcept(drafts,owner,draftId);
  const update=(shotNo,path,number)=>run('draft_patch',{draftId,section:'shot',shotNo,fields:[{path,number}]});
  const view=()=>drafts.read(draftId,owner).storyboard;
  const patch={draftId,packets:[
    {section:'location',entryId:'studio',fields:[{path:'name',text:'影棚'}]},
    {section:'shot',shotNo:2,fields:[{path:'beat.roles',texts:['climax']}]},
    {section:'motionEvent',shotNo:2,fields:[{path:'kind',text:'scale'}]},
    {section:'effect',shotNo:2,fields:[{path:'technique',text:'scale_transition'}]}
  ]};
  assert.equal(run('draft_batch',patch).written[2].entryId,'shot_2');
  update(1,'endMs',5100);
  assert.deepEqual(view().shots.map(s=>[s.startMs,s.endMs,s.locationId]),[[0,5100,'studio'],[5100,15000,'studio']]);
  assert.equal(view().visualDesign.climaxShotId,'shot_2');
  assert.equal(view().visualDesign.effects[0].shotId,'shot_2');
  update(1,'endMs',6200);assert.equal(view().shots[1].startMs,6200);
  update(2,'startMs',6400);assert.equal(view().shots[1].startMs,6400);
  const status=run('draft',{action:'status',draftId});
  assert(status.preflight.conflicts.some(x=>x.code==='TIMELINE_CONFLICT'));
  const fail=run('draft_patch',{draftId,section:'shot',shotNo:2,entryId:'other',fields:[{path:'action',text:'私密文本'}]});
  assert.equal(fail.retry,'resend_patch');
  const metrics=tools.get('cgi_performance_report').execute({},{agent:{session:{id:'stability',header:{agentPreset:'metaontic-cgi-director'}}}});
  assert.equal(metrics.phases.draft.reasons.DRAFT_PACKET,1);
  assert.equal(metrics.phases.draft.commits,4);
  assert(!JSON.stringify(metrics).includes('私密文本'));
});
test('动作 500 字上限覆盖字段查询、整段与分段写入，失败不损坏原值',()=>{
  const {drafts:d,owner}=host();
  const {draftId}=d.open({title:'草稿',compact:true},{subject:'车厘子'},owner);
  const patch=op=>d.patch({draftId,section:'shot',entryId:'s1',fields:[{path:'action',...op}]},owner);
  patch({text:'红'.repeat(500)});
  assert.throws(()=>patch({text:'红'.repeat(501)}),/500/);
  assert.equal(d.read(draftId,owner).storyboard.shots[0].action.length,500);
  patch({text:'甲'.repeat(300),chunk:0,more:true});
  assert.throws(()=>patch({text:'乙'.repeat(201),chunk:1}),/500/);
  patch({text:'乙'.repeat(200),chunk:1});
  assert.equal(d.read(draftId,owner).storyboard.shots[0].action.length,500);
});

test('V16–V20 首段提示词与 master 4dc4633 基线一致',()=>{
  const baseline={
    legacy: 'b75a558469a01a84153ff81a87e9c9d3235ffbbf433854f8ef1104cfcb1c2290',
    v17: 'fd884ab3f6fd878859cb115510f64f1754c61a8d3d9af1247fbd75becd33c7ce',
    v18: 'dce0972a008fbd6a4cd6349bd227544ada35503f26b9fde250d2941e81d5393f',
    v19: 'a9c5f7dfce73f77727ea6ca0102e0ce1bda7e5b30f257d078e98d112bbdba162',
    v20: '01c07e40d747dbca0d0f4b304611c469eef6587b56da19dccaeb3a80eae22aed',
  };
  const {route}=resolveConfig({apiKey:'fixture'},{});
  for(const [compilerMode,expected] of Object.entries(baseline)){
    const {spec}=compileDirectorSource(applyCreativeLabFixture(cgiStory()),route,{compilerMode});
    assert.equal(createHash('sha256').update(spec.plan.segments[0].prompt).digest('hex'),expected,compilerMode);
  }
});

test('按镜号乱序写入时根据推导时间识别首镜，删除衔接不影响第二镜',async()=>{
  const {run,drafts,owner}=host();
  await run('brief',{scene:'food',subject:'樱桃',goal:'商品广告',durationSeconds:15,ratio:'16:9'});
  const {draftId}=run('draft_open',{title:'红润瞬间'});
  seedConcept(drafts,owner,draftId);
  const fields=[{path:'handoff.via',text:'cause'},{path:'handoff.connection',text:'承接上一镜滚落的水滴'}];
  const batch=shotNo=>run('draft_batch',{draftId,packets:[
    {section:'motionEvent',shotNo,fields},
    {section:'shot',shotNo,fields:[{path:'endMs',number:shotNo*7500}]}
  ]});
  assert.equal(batch(2).handoffWarnings,undefined);
  assert.match(batch(1).handoffWarnings[0],/shot_1 是首镜/);
  const repaired=run('draft_patch',{draftId,section:'motionEvent',shotNo:1,fields:[{path:'handoff',empty:true}]});
  assert.equal(repaired.committed,true);
  assert.equal(repaired.handoffWarnings,undefined);
  const {events}=drafts.read(draftId,owner).storyboard.visualDesign.motionDesign;
  assert.equal(events[0].handoff,undefined);
  assert.equal(events[1].handoff.connection,fields[1].text);
});

test('扁平初稿独立形成卡片，传输重试、后续模块失败都不改写原句',async()=>{
  const {run,tools}=host();
  await run('brief',{scene:'food',subject:'人参果',goal:'商品 CGI 广告',durationSeconds:15,ratio:'16:9'});
  const {draftId,nextAction}=run('draft_open',{title:'循纹见实'});
  assert.match(nextAction,/draft_outline/);
  const args={draftId,hook:'紫纹占满画面。',development:'露珠滑落，果实缓慢旋转。',ending:'果肩落在暖光中。'};
  const bad=run('draft_outline',{...args,ending:' '});
  assert.equal(bad.retry,'resend_outline');
  const status=()=>run('draft',{action:'status',draftId});
  assert.equal(status().scriptPreview,undefined);
  const saved=run('draft_outline',args);
  assert.equal(saved.committed,true);
  assert.match(saved.creativeHint,/可见转折/);
  const tool=tools.get('cgi_director_draft_outline');
  const meta=tool.output.presentationMeta(args,saved);
  assert.equal(meta.metaonticCgiScript.kind,'outline');
  assert.equal(meta.metaonticCgiScript.lines[0].text,args.hook);
  const {progressDefinition}=await import('../src/ui/draft-progress.js');
  const event={type:'tool/result',seq:3,data:{name:tool.name,turn:1,meta,message:{role:'tool',source:{kind:'tool'}}}};
  assert.ok(progressDefinition.match(event));
  const retry=run('draft_outline',{...args,hook:'另一版'});
  assert.equal(retry.status,'retained');
  assert.deepEqual(tool.output.presentationMeta(args,retry),{});
  assert.equal(run('draft_batch',{draftId,packets:[{section:'subject',entryId:'bad id',values:{kind:'product'}}]}).committed,false);
  assert.deepEqual(status().scriptPreview,saved.scriptPreview);
  assert.equal(run('draft_patch',{draftId,section:'treatment',path:'soundDesign',text:'一声轻响'}).committed,true);
  assert.equal(status().scriptPreview.sound,'一声轻响');
});

test('单模块不需要 packets 数组，扁平补写保留已存视觉设计，冲突时回滚',async()=>{
  const {run,drafts,owner}=host();
  await run('brief',{scene:'food',subject:'人参果',goal:'商品广告',durationSeconds:15,ratio:'16:9'});
  const {draftId}=run('draft_open',{title:'果纹'});
  const patch=values=>run('draft_batch',{draftId,section:'visualDesign',values});
  assert.equal(patch({approach:'cgi_tvc'}).committed,true);
  assert.equal(patch({artDirection:'奶金果皮，青灰粗陶'}).committed,true);
  assert.equal(patch({artDirection:'不应写入',badField:'错误'}).committed,false);
  assert.equal(run('draft_batch',{draftId,section:'visualDesign',values:{approach:'cgi_tvc'},fields:[]}).committed,false);
  const design=drafts.read(draftId,owner).storyboard.visualDesign;
  assert.equal(design.approach,'cgi_tvc');
  assert.equal(design.artDirection,'奶金果皮，青灰粗陶');
});

test('宿主 JSON 截断不会进入插件，查进度后逐字段恢复，完整重放不重复追加',async()=>{
  const {run,drafts,owner}=host();
  await run('brief',{scene:'food',subject:'人参果',goal:'广告',durationSeconds:15,ratio:'16:9',facts:{0:'金黄色果皮'}});
  const {draftId}=run('draft_open',{title:'人参果'});
  seedConcept(drafts,owner,draftId);
  const base={draftId,section:'shot',shotNo:1};
  const write=values=>run('draft_batch',{...base,values});
  const read=()=>drafts.read(draftId,owner).storyboard.shots;
  const fields={'subjectIds.1':'b','subjectIds.0':'a',startMs:0,action:'中文，含 "引号"、反斜线 \\ 与换行\n🍈'};
  for(let i=0;i<2;i++)assert.equal(write(fields).committed,true);
  assert.deepEqual(read()[0].subjectIds,['a','b']);
  assert.equal(read()[0].action,fields.action);
  const before=read();
  for(const invalid of [{'camera.size':'错误',action:'不能保留'}, {action:['非法数组']},{'subjectIds.4':'越界'}, {'__proto__.bad':'非法'},{action:'长'.repeat(1200)},Object.fromEntries(Array.from({length:17},(_,i)=>['subjectIds.'+i,String(i)]))]){
    assert.equal(write(invalid).committed,false);
    assert.deepEqual(read(),before);
  }
  const start={...base,path:'action',text:'清风',chunk:0,more:true};
  run('draft_patch',start);
  const finish={...base,path:'action',text:'拂过果皮',chunk:1};
  assert.throws(()=>run('draft_patch',JSON.parse(JSON.stringify(finish).slice(0,-1))),SyntaxError);
  const status=run('draft',{action:'status',draftId});
  assert.equal(status.unfinished[0].nextChunk,1);
  assert.equal(status.nextTool,'cgi_director_draft_patch');
  assert.deepEqual(status.nextPatch,{draftId,section:'shot',entryId:'shot_1',path:'action',chunk:1});
  for(let i=0;i<2;i++)assert.equal(run('draft_patch',finish).committed,true);
  assert.equal(read()[0].action,'清风拂过果皮');
});

test('生产适配按原定义还原多层列表，拒绝缺号、超长和重复值，不修改原参数',async()=>{
  const {productionInput}=await import('../src/platform/tool-input.js');
  let calls=0;
  const ids={type:'array',items:{type:'string'},maxItems:2,uniqueItems:true};
  const tool=productionInput({name:'sample',parameters:{type:'object',properties:{
    checks:{type:'array',minItems:1,items:{type:'object',properties:{frameIds:ids}}}
  }},execute:args=>{calls++;return args;}});
  const input={checks:{0:{frameIds:{1:'f2',0:'f1'}}}};
  const result=tool.execute(input);
  assert.deepEqual(result,{checks:[{frameIds:['f1','f2']}]});
  assert.equal(Array.isArray(input.checks),false);
  for(const frameIds of [{0:'a',2:'b'},{0:'a',1:'a'},{0:'a',1:'b',2:'c'},{'01':'a'}]){
    assert.throws(()=>tool.execute({checks:{0:{frameIds}}}),/frameIds/);
  }
  assert.throws(()=>tool.execute({checks:{}}),/checks/);
  assert.equal(calls,1);
});

test('生产草稿每次最多八项，超限保留原稿并提示逐字段恢复',async()=>{
  const {run,tools}=host();
  await run('brief',{scene:'food',subject:'人参果',goal:'广告',durationSeconds:15,ratio:'16:9'});
  const {draftId}=run('draft_open',{title:'果纹'});
  const batch=tools.get('cgi_director_draft_batch');
  assert.ok(batch.parameters.properties.path8);
  assert.ok(!batch.parameters.properties.path9);
  assert.ok(!batch.parameters.properties.values);
  const base={draftId,section:'treatment'};
  const failed=run('draft_batch',{...base,path9:'hook',value9:'测试'});
  assert.equal(failed.issues[0].code,'DRAFT_LIMIT');
  assert.equal(failed.nextTool,'cgi_director_draft_patch');
  const status=run('draft',{draftId,action:'status'});
  assert.match(status.resumeHint,/lastWrite/);
  assert.equal(status.scriptPreview,undefined);
  assert.equal(run('draft_patch',{...base,path:'hook',text:'微距下的紫纹'}).committed,true);
});

test('宿主参数重试与插件拒绝独立统计，不返回原始消息，读取失败不假报零次',async()=>{
  const {tools}=host();
  const report=tools.get('cgi_performance_report');
  const session={id:'stability',header:{agentPreset:'metaontic-cgi-director'}};
  const exec={agent:{session}};
  const event=name=>({type:'llm/retry',data:{failure:{code:'INVALID_TOOL_ARGUMENTS',message:'Tool call "'+name+'": fail private-text'}}});
  session.readEvents=async()=>[event('cgi_director_draft_batch'),event('cgi_director_draft_patch'),event('cgi_video_submit'),event('other'),{...event('cgi_video_submit'),type:'llm/retry-started'}];
  const result=await report.execute({},exec);
  assert.equal(result.hostRetries.invalidArguments,3);
  assert.equal(result.hostRetries.draftWrites,2);
  assert.doesNotMatch(JSON.stringify(result),/private-text/);
  session.readEvents=async()=>{throw Error('private-text');};
  assert.deepEqual((await report.execute({},exec)).hostRetries,{available:false});
});

test('生产写稿只公开单层标量，重复、缺项、越界和混合格式不污染最近一次写入',async()=>{
  const {run,tools,drafts,owner}=host();
  for(const name of ['draft_open','draft_outline','draft_batch','draft_patch','draft']){
    const schema=tools.get('cgi_director_'+name).parameters;
    assert.equal(schema.additionalProperties,false);
    for(const leaf of Object.values(schema.properties)){
      for(const t of leaf.anyOf??[leaf])assert.ok(['string','integer','boolean'].includes(t.type),name);
    }
  }
  await run('brief',{scene:'food',subject:'人参果',goal:'广告',durationSeconds:15,ratio:'16:9'});
  const {draftId}=run('draft_open',{title:'果纹'});
  seedConcept(drafts,owner,draftId);
  const base={draftId,section:'shot',shotNo:1};
  const status=()=>run('draft',{draftId,action:'status'});
  const write=args=>run('draft_batch',JSON.parse(JSON.stringify({...base,...args})));
  const action='镜头推进，果皮上出现“纹路”。\n反光里有 "光斑" 和 \\。';
  const good={path1:'action',value1:action,path2:'subjectIds.1',value2:'b',path3:'subjectIds.0',value3:'a',path4:'startMs',value4:0};
  assert.equal(write(good).committed,true);
  const saved=drafts.read(draftId,owner),last=status().lastWrite;
  assert.deepEqual(saved.storyboard.shots[0].subjectIds,['a','b']);
  assert.equal(saved.storyboard.shots[0].action,action);
  assert.equal(last.entryId,'shot_1');
  assert.ok(last.paths.includes('action'));
  assert.doesNotMatch(JSON.stringify(last),/光斑/);
  for(const bad of [
    {path1:'action'}, {value1:1}, {path2:'action',value2:'缺首项'},
    {path1:'action',value1:null}, {path1:'action',value1:'越界',path9:'endMs',value9:1},
    {path1:'action',value1:'跳号',path3:'endMs',value3:1},
    {path1:'action',value1:'混合',values:{endMs:2}},
    {path1:'action',value1:'丢弃',path2:'action',value2:'重复'},
    {path1:'action',value1:['非法']},{path1:'action',value1:{text:'非法'}},
    {path1:'action',value1:'超'.repeat(1100)}
  ]){
    assert.equal(write(bad).committed,false);
    assert.deepEqual(status().lastWrite,last);
    assert.deepEqual(drafts.read(draftId,owner),saved);
  }
  const duplicate=write({section:'visualDesign',shotNo:undefined,
    path1:'selectionReason',value1:'第一份',path2:'creativeSelection.selectionReason',value2:'第二份'});
  assert.match(duplicate.issues[0].message,/重复写入/);
  assert.deepEqual(status().lastWrite,last);
  const error=write({path1:'action',value1:'不可提交',path2:'camera.size',value2:'错误'});
  assert.equal(error.committed,false);
  assert.deepEqual(error.nextPatch,{draftId,section:'shot',entryId:'shot_1',path:'camera.size'});
  assert.deepEqual(drafts.read(draftId,owner),saved);
  assert.equal(run('draft_patch',{...error.nextPatch,text:'macro'}).committed,true);
  assert.deepEqual(status().lastWrite.paths,['camera.size']);
});

test('首稿未到达插件时按缺项逐句恢复，已写原文不变，连续失败不再提示重试',async()=>{
  const {run}=host();
  await run('brief',{scene:'food',subject:'人参果',goal:'广告',durationSeconds:15,ratio:'16:9'});
  const {draftId}=run('draft_open',{title:'果纹'});
  const status=()=>run('draft',{action:'status',draftId});
  const lines={hook:'一道紫纹。',development:'沿纹路拉远。',ending:'露出果肩。'};
  for(const [path,text] of Object.entries(lines)){
    const state=status();
    assert.equal(state.nextTool,'cgi_director_draft_patch');
    assert.deepEqual(state.nextPatch,{draftId,section:'treatment',path});
    assert.equal(run('draft_patch',{...state.nextPatch,text}).committed,true);
  }
  assert.equal(status().nextPatch,undefined);
  const fail=()=>run('draft_batch',{draftId,section:'shot',shotNo:1,path1:'camera.size',value1:'无效'});
  assert.ok(fail().nextPatch);
  assert.ok(fail().nextTool);
  const paused=fail();
  assert.equal(paused.recovery.stopRetry,true);
  for(const key of ['retry','nextTool','nextPatch'])assert.equal(Object.hasOwn(paused,key),false);
  assert.deepEqual(status().scriptPreview.lines.map(x=>x.text),Object.values(lines));
});

test('历史错参：缺少镜号不猜测，错放开场构图只提供正确位置，原镜头不被改写',async()=>{
  const {run,drafts,owner}=host();
  await run('brief',{scene:'food',subject:'人参果',goal:'广告',durationSeconds:15,ratio:'16:9'});
  const {draftId}=run('draft_open',{title:'果纹'});
  const missing=run('draft_patch',{draftId,section:'shot',path:'entryState',text:'紫纹特写'});
  assert.match(missing.issues[0].message,/shotNo/);
  const wrong=run('draft_batch',{draftId,section:'shot',shotNo:1,path1:'action',value1:'果肩显现',path2:'openingImage',value2:'紫纹特写'});
  assert.equal(wrong.committed,false);
  assert.deepEqual(wrong.nextPatch,{draftId,section:'visualDesign',path:'productionDesign.openingImage'});
  assert.equal(drafts.read(draftId,owner).storyboard.shots.length,0);
  assert.equal(wrong.nextTool,'cgi_director_draft_patch');
  assert.equal(run('draft_patch',{...wrong.nextPatch,text:'紫纹特写'}).committed,true);
  assert.equal(drafts.read(draftId,owner).storyboard.visualDesign.productionDesign.openingImage,'紫纹特写');
});
