import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDirectorDrafts,directorDraftPatchSchema} from '../src/platform/director-drafts.js';
import {makeTools} from '../src/platform/dsh.js';
import {sessionOwner} from '../src/businesses/video/store.js';
import {createGuideDelivery} from '../src/platform/draft-guide.js';
import {draftGuide} from '../src/platform/director-drafts.js';
import {MOTION_KINDS} from '../src/businesses/director/motion-design.js';

function setup(){
  const exec={agent:{session:{id:'field-test',header:{agentPreset:'metaontic-cgi-director'}}}};
  const drafts=createDirectorDrafts(),owner=sessionOwner(exec);
  const tools=new Map(makeTools({}, {},{productionTools:true,drafts}).map(t=>[t.name,t]));
  const run=(name,args)=>tools.get('cgi_director_draft_'+name).execute(args,exec);
  const open=()=>drafts.open({title:'樱桃',compact:true},{subject:'樱桃'},owner);
  return {run,open,read:id=>drafts.read(id,owner)};
}

test('字段查询覆盖所有可写模块，不需已有草稿，包含原会话试探的嵌套路径与枚举',()=>{
  const {run}=setup();
  const sections=directorDraftPatchSchema.properties.section.enum;
  const result=run('fields',{sections});
  assert.deepEqual(JSON.parse(JSON.stringify(result)),result);
  assert.deepEqual(Object.keys(result.sections),sections);
  const {subject,campaign,visualDesign,motionArt,effect,motionEvent,typographyPlan}=result.sections;
  assert.equal(subject.entryId,'id');
  assert.equal(subject.fields.id,undefined);
  assert.equal(subject.fields.lockedDetails.type,'text');
  assert.ok(subject.fields.kind.enum.includes('product'));
  assert.ok(subject.required.includes('appearance'));
  assert.equal(campaign.fields.shift.fields.visualChange.type,'text');
  const design=visualDesign.fields;
  assert.equal(design.creativeSelection.fields.artLock.fields.paletteRule.type,'text');
  const candidates=design.creativeSelection.fields.candidates;
  assert.equal(candidates.minItems,1);
  assert.deepEqual(candidates.items.fields.feature.fields.basis.enum,['known_feature','illustrative']);
  assert.equal(design.productionDesign.fields.art.fields.surface.type,'text');
  assert.ok(design.productionDesign.fields.peak.fields.target.enum.length);
  assert.equal(design.productIdea.fields.mechanism.type,'text');
  assert.equal(motionArt.fields.depth.type,'text');
  assert.equal(effect.entryId,'shotId');
  assert.equal(motionEvent.entryId,'shotId');
  assert.deepEqual(motionEvent.fields.kind.enum,MOTION_KINDS);
  assert.equal(typographyPlan.type,'indexed');
  motionEvent.fields.kind.enum.push('zzz');
  assert.deepEqual(run('fields',{sections:['motionEvent']}).sections.motionEvent.fields.kind.enum,MOTION_KINDS);
  for(const input of [{sections:[]},{sections:['__proto__']},{sections:['constructor']},{sections:['subject'],draftId:'private'}])
    assert.throws(()=>run('fields',input),/sections/);
});

test('每个模块的查询示例均可通过真实草稿写入校验',()=>{
  const {run,open}=setup();
  for(const section of directorDraftPatchSchema.properties.section.enum){
    const {example}=run('fields',{sections:[section],refresh:true});
    assert.equal(example.section,section);
    assert.deepEqual(JSON.parse(JSON.stringify(example)),example);
    assert.equal(run('patch',{draftId:open().draftId,...example}).status,'written',section);
  }
});

test('按阶段提供下一组字段，重复写入不再发送；字段查询不含用户草稿正文',()=>{
  const {run,open,read}=setup();
  const {draftId,fieldGuide}=open();
  assert.deepEqual(Object.keys(fieldGuide),['treatment','style']);
  const patch=(section,path,text,entryId)=>run('patch',{draftId,section,fields:[{path,text}],...(entryId?{entryId}:{})});
  const initial=patch('treatment','hook','红色果皮');
  assert.ok(initial.fieldGuide.subject.fields.kind.enum.includes('product'));
  const a=patch('subject','kind','product','cherry');
  assert.ok(a.fieldGuide.campaign.fields.shift);
  assert.equal(patch('subject','name','樱桃','cherry').fieldGuide,undefined);
  patch('subject','knowledge.facts.0.aspect','exterior','cherry');
  patch('subject','knowledge.facts.0.statement','深红果皮带光泽','cherry');
  const b=patch('campaign','concept','果梗的弧线');
  assert.deepEqual(b.featureSources,[{subjectId:'cherry',aspect:'exterior',statement:'深红果皮带光泽'}]);
  assert.ok(b.fieldGuide.visualDesign.fields.creativeSelection);
  const c=patch('visualDesign','approach','cgi_tvc');
  assert.deepEqual(Object.keys(c.fieldGuide),['effect']);
  const details=run('fields',{sections:['shot','motionEvent']});
  assert.ok(details.sections.shot.fields.camera);
  assert.deepEqual(details.sections.motionEvent.fields.kind.enum,MOTION_KINDS);
  const before=read(draftId);
  assert.ok(!JSON.stringify(run('fields',{sections:['campaign']})).includes('果梗的弧线'));
  assert.deepEqual(read(draftId),before);
});

test('一次返回同包与跨包字段错误，纠正前不创建条目，不保留分段，不吞掉会话错误',()=>{
  const {run,open,read}=setup();
  const {draftId}=open(),before=read(draftId);
  const subject={section:'subject',entryId:'cherry',fields:[
    {path:'kind',text:'produce'},{path:'role',text:'hero'},{path:'description',text:'樱桃'},
    {path:'lockedDetails',texts:['红色']}
  ]};
  const result=run('batch',{draftId,packets:[
    {section:'treatment',fields:[{path:'hook',text:'草稿',chunk:0,more:true}]},subject,
    {section:'motionEvent',entryId:'s1',fields:[{path:'kind',text:'zzz'}]}
  ]});
  assert.equal(result.status,'needs_revision');
  assert.equal(result.committed,false);
  assert.deepEqual(result.issues.map(i=>[i.packet,i.path]),[[1,'kind'],[1,'role'],[1,'description'],[1,'lockedDetails'],[2,'kind']]);
  assert.match(result.issues[0].message,/product/);
  assert.match(result.issues[3].message,/text/);
  assert.deepEqual(JSON.parse(JSON.stringify(result)),result);
  assert.equal(run('patch',{draftId,...subject}).issues.length,4);
  assert.deepEqual(read(draftId),before);
  assert.throws(()=>run('patch',{draftId:'missing',...subject}),/当前会话/);
  const fixed=run('batch',{draftId,packets:[{...subject,fields:[
    {path:'kind',text:'product'},{path:'appearance',text:'深红果皮'},{path:'lockedDetails',text:'连梗'}
  ]}]});
  assert.equal(fixed.status,'written');
  assert.equal(read(draftId).storyboard.visualBible.subjects[0].kind,'product');
});

test('同一阶段字段增量返回，支持重取及跨会话、草稿、简报、超时隔离',()=>{
  let time=0;
  const delivery=createGuideDelivery(draftGuide,()=>time);
  const sections=['treatment','style','subject','location','editorial','campaign','visualDesign','effect','motionArt','motionEvent','shot','typographyPlan'];
  const info={draftId:'one',fieldGuide:draftGuide.lookup({sections:sections.slice(0,2)}).sections};
  delivery.automatic('a',info);
  const broad=delivery.query('a',{sections});
  assert.deepEqual(broad.alreadyProvided,['treatment','style']);
  assert.deepEqual(broad.deferred,sections.slice(2));
  assert.deepEqual(broad.sections,{});
  assert.ok(JSON.stringify(broad).length<400);
  const ask={sections:['style','subject']};
  assert.deepEqual(Object.keys(delivery.query('a',ask).sections),['subject']);
  assert.deepEqual(Object.keys(delivery.query('a',{...ask,refresh:true}).sections),ask.sections);
  assert.deepEqual(Object.keys(delivery.query('b',ask).sections),ask.sections);
  const next=delivery.automatic('a',{draftId:'one',fieldGuide:draftGuide.lookup({sections:['subject','location']}).sections});
  assert.deepEqual(Object.keys(next.fieldGuide),['location']);
  assert.deepEqual(next.alreadyProvided,['subject']);
  assert.ok(delivery.automatic('a',{...info,draftId:'two'}).fieldGuide);
  delivery.begin('a');
  assert.ok(delivery.query('a',ask).sections.style);
  assert.deepEqual(delivery.query('a',ask).sections,{});
  time=300001;
  assert.ok(delivery.query('a',ask).sections.style);
  assert.throws(()=>delivery.query('a',{...ask,refresh:'yes'}),/布尔/);
});

test('宿主生产工具先交付核心字段，批量查询不重发，提交后补充下一阶段',async()=>{
  const exec={agent:{session:{id:'delta',header:{agentPreset:'metaontic-cgi-director'}}}};
  const tools=makeTools({}, {},{productionTools:true});
  const run=(name,args)=>tools.find(t=>t.name==='cgi_director_'+name).execute(args,exec);
  const brief=await run('brief',{scene:'food',subject:'樱桃',goal:'商品广告',durationSeconds:15,ratio:'16:9'});
  assert.ok(brief.cgiCreativeRoutes.routes.every(r=>r.techniques.length));
  assert.ok(brief.cgiCreativeRoutes.routes.filter(r=>r.focus).length===3);
  const open=run('draft_open',{title:'樱桃'});
  assert.equal(open.nextTool,'cgi_director_draft_outline');
  assert.deepEqual(open.fields,['hook','development','ending']);
  assert.equal(open.fieldGuide,undefined);
  const result=run('draft_fields',{section:'visualDesign'});
  assert.deepEqual(result.sections,{});
  const written=run('draft_patch',{draftId:open.draftId,section:'treatment',fields:[{path:'hook',text:'红珠'}]});
  assert.deepEqual(Object.keys(written.fieldGuide),['treatment','style','subject','location']);
  assert.ok(!run('draft',{draftId:open.draftId,action:'status'}).fieldGuide);
  assert.ok(run('draft_fields',{sections:['subject'],refresh:true}).sections.subject);
});

test('创意暂存提示只在首次具备核心信息、开场与结尾时出现',()=>{
  const {run,open}=setup(),{draftId}=open();
  const patch=paths=>run('patch',{draftId,section:'treatment',fields:paths.map(path=>({path,text:'樱桃摆动'}))});
  assert.equal(patch(['hook']).progressHint,undefined);
  assert.match(patch(['coreMessage','ending']).progressHint,/已暂存/);
  assert.equal(patch(['ending']).progressHint,undefined);
});

test('批量刷新只返回四个模块，保留待查列表',()=>{
  const delivery=createGuideDelivery(draftGuide);
  delivery.begin('owner','draft');
  const sections=['shot','motionEvent','effect','style','campaign'];
  const result=delivery.query('owner',{sections,refresh:true});
  assert.deepEqual(Object.keys(result.sections),sections.slice(0,4));
  assert.deepEqual(result.deferred,['campaign']);
});

test('同一错误第三次停止重试，成功后恢复，写入与编译分开计数',async()=>{
  const {createDraftRecovery}=await import('../src/platform/draft-recovery.js');
  let time=0;
  const r=createDraftRecovery(()=>time);
  const fail=(owner='a',id='1',phase='compile',message='同一错误')=>r.track(owner,id,phase,{status:'needs_revision',issues:[{message}]}).recovery;
  assert.equal(fail().attempts,1);
  assert.equal(fail().attempts,2);
  assert.equal(fail('b').attempts,1);
  assert.equal(fail('a','2').attempts,1);
  assert.equal(fail('a','1','write').attempts,1);
  assert.equal(fail().stopRetry,true);
  assert.equal(fail('a','1','compile','不同错误').attempts,1);
  fail();
  r.track('a','1','compile',{status:'ready'});
  assert.equal(fail().attempts,1);
  time+=300001;
  assert.equal(fail().attempts,1);
});

test('第三镜错误不受其他镜头、警告和报错顺序变化影响，修复后计数清零',async()=>{
  const {createDraftRecovery}=await import('../src/platform/draft-recovery.js');
  const tracker=createDraftRecovery();
  const issue=(id,code='CREATIVE_EFFECT_EVENT_MISMATCH')=>({code,shotIds:[id],severity:'error'});
  const run=(...issues)=>tracker.track('owner','draft','compile',{status:'needs_revision',quality:{issues}}).recovery;
  const warning={code:'MISSING',severity:'warning'};
  const a=issue('shot_3');
  assert.equal(run(a,warning,issue('shot_2')).attempts,1);
  assert.equal(run(warning,{...a,message:'载体已变化'},a).redesignShotId,'shot_3');
  assert.equal(run(issue('shot_3','MOTION_HERO_UNSTABLE'),a).stopRetry,true);
  assert.equal(run(warning,issue('shot_2')).attempts,1);
  assert.equal(run(a).attempts,1);
});
test('一次指出所有连续镜头断点，明确相邻镜头和字段',async()=>{
  const {checkHandoffs}=await import('../src/platform/draft-recovery.js');
  const shots=[{id:'a',locationId:'x',exitState:'落下'},{id:'b',transitionIn:'continuous',locationId:'y',entryState:'悬浮'}];
  const result=checkHandoffs({storyboard:{shots}});
  assert.deepEqual(result.quality.issues.map(i=>i.path),['locationId','entryState']);
  assert.match(result.quality.issues[1].message,/a 的 exitState/);
});

test('时间轴重叠和空隙同时给出镜号及相邻端点',async()=>{
  const {checkHandoffs}=await import('../src/platform/draft-recovery.js');
  const shots=[{id:'a',startMs:0,endMs:3000},{id:'b',startMs:2900,endMs:6000},{id:'c',startMs:6300}];
  assert.deepEqual(checkHandoffs({storyboard:{shots}}).quality.issues.map(i=>[i.entryId,i.actual,i.expected]),
    [['b',2900,3000],['c',6300,6000]]);
});

test('初稿后的六个提前查询不载入后续定义，显式刷新和进入相应阶段可正常读取',()=>{
  const {run,open}=setup(),{draftId}=open();
  run('outline',{draftId,hook:'表皮微距',development:'露出整果',ending:'落在圆台'});
  for(const section of ['visualDesign','editorial','campaign','motionArt','effect','typographyPlan']){
    const result=run('fields',{section});
    assert.deepEqual(result.sections,{});
    assert.deepEqual(result.deferred,[section]);
  }
  assert.deepEqual(run('fields',{section:'effect',refresh:true}).deferred,['effect']);
  assert.ok(run('fields',{section:'effect',refresh:true,recoveryReason:'context_compacted'}).sections.effect);
  const subject=run('patch',{draftId,section:'subject',entryId:'fruit',path:'kind',text:'product'});
  assert.ok(subject.fieldGuide.editorial);
  assert.ok(subject.fieldGuide.campaign);
  assert.match(subject.progressSummary,/主体/);
});

test('开场失败定位候选镜头，二次要求局部重做，三次仍未补效果则暂停，修复后恢复完整校验',async()=>{
  const {createDraftRecovery}=await import('../src/platform/draft-recovery.js');
  const recovery=createDraftRecovery();
  const story={shots:[{id:'a',startMs:0},{id:'b',startMs:2500,beat:{subjectMotion:'environment'}},
    {id:'c',startMs:3500,endMs:15000}],visualDesign:{approach:'cgi_tvc',effects:[{shotId:'c',technique:'particles'}]}};
  const before=structuredClone(story);
  const failure={status:'needs_revision',quality:{issues:[{code:'CGI_HOOK_TOO_LATE',severity:'error',shotIds:['a']}]}};
  const track=result=>recovery.track('owner','draft','compile',result,story);
  const first=track(failure).recovery;
  assert.deepEqual(first.openingRepair.eligibleShotIds,['a','b']);
  assert.equal(first.openingRepair.section,'effect');
  assert.equal(first.redesignShotId,undefined);
  assert.equal(track(failure).recovery.redesignShotId,'b');
  assert.deepEqual(story,before);
  assert.equal(recovery.blockedOpening('other','draft',story),undefined);
  story.visualDesign.effects.push({shotId:'b',technique:'light_reveal'});
  const stop=track(recovery.blockedOpening('owner','draft',story));
  assert.equal(stop.stopRetry,true);
  assert.equal(stop.recovery.openingRepair,undefined);
  story.visualDesign.effects[1].technique='geometric_motion';
  assert.equal(recovery.blockedOpening('owner','draft',story),undefined);
  track({quality:{readyForReview:true}});
  assert.equal(track(failure).recovery.attempts,1);
});

test('简报错配换字段仍停止，重复美术问题改为单字段修复',async()=>{
  const {createDraftRecovery}=await import('../src/platform/draft-recovery.js');
  const tracker=createDraftRecovery();
  const fail=(code,path)=>tracker.track('owner','one','compile',{status:'needs_revision',quality:{issues:[{code,path,severity:'error'}]}});
  assert.equal(fail('BRIEF_CHANGED','goal').recovery.attempts,1);
  assert.equal(fail('BRIEF_CHANGED','visualApproach').stopRetry,true);
  assert.equal(fail('ART_DIRECTION_REQUIRED','artDirection').recovery.attempts,1);
  assert.equal(fail('ART_DIRECTION_REQUIRED','artDirection').recovery.strategy,'replace_field');
  assert.equal(fail('ART_DIRECTION_REQUIRED','artDirection').stopRetry,true);
});
