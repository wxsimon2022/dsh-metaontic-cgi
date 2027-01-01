import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDirectorDrafts} from '../src/platform/director-drafts.js';
import {draftWriteOutput} from '../src/platform/dsh.js';
import {progressDefinition} from '../src/ui/draft-progress.js';
import {scriptPreview,scriptRows} from '../src/shared/draft-progress.js';

function setup(){
  const drafts=createDirectorDrafts(),owner='script-owner';
  const {draftId}=drafts.open({title:'紫纹引光',compact:true},{subject:'人参果',durationSeconds:15},owner);
  const patch=(section,fields,shotNo)=>drafts.patch({draftId,section,fields,...(shotNo?{shotNo}:{})},owner);
  const status=()=>drafts.execute({action:'status',draftId},owner);
  return {patch,status,read:()=>drafts.read(draftId,owner),draftId};
}
const outline=[{path:'hook',text:'果皮微距，露珠滑过。'},{path:'development',text:'后拉露出整果。'},
  {path:'ending',text:'暖光下果实停稳。'},{path:'soundDesign',text:'露珠滑动声。'}];
test('第一批文字直接形成中文脚本卡，不等分镜编译，不重复传给模型',()=>{
  const {patch,status,draftId}=setup();
  const result=patch('treatment',outline);
  const meta=draftWriteOutput.presentationMeta({draftId},result);
  const event={type:'tool/result',seq:41,data:{turn:1,meta,message:{role:'tool',source:{kind:'tool'}}}};
  const state=progressDefinition.start(null,{event});
  const node=progressDefinition.buildViewNode({...progressDefinition.match(event),state});
  const rows=scriptRows(node.data.script);
  assert.deepEqual(rows.map(x=>x.label),['开场','展开','收尾','声音']);
  assert.deepEqual(rows.map(x=>x.text),outline.map(x=>x.text));
  assert.deepEqual(status().scriptPreview,node.data.script);
  assert.equal(patch('treatment',outline).scriptPreview,undefined);
  assert.doesNotMatch(draftWriteOutput.render({},result)[0].text,/露珠滑动声|scriptPreview/);
  assert.deepEqual(draftWriteOutput.presentationMeta({draftId},{...result,committed:false}),{});
});
test('未完成片段、时间缺口及敏感链接不展示，时间轴恢复后给出真实分镜',()=>{
  const {patch,status}=setup();
  const first={...outline[0],chunk:0,more:true};
  assert(!patch('treatment',[first,...outline.slice(1)]).scriptPreview);
  assert.equal(patch('treatment',[{path:'hook',chunk:1,text:'结束。'}]).scriptPreview.kind,'outline');
  assert(!patch('shot',[{path:'startMs',number:4200},{path:'endMs',number:15000},{path:'action',text:'果实落定。'}],2).scriptPreview);
  patch('shot',[{path:'startMs',number:0},{path:'endMs',number:4000},{path:'action',text:'沿纹路运动。'}],1);
  assert.equal(status().scriptPreview.kind,'outline');
  const m=patch('shot',[{path:'endMs',number:4200}],1).scriptPreview;
  assert.deepEqual(scriptRows(m).map(x=>x.label),['0–4.2 秒','4.2–15 秒','声音']);
  m.lines[1].text='https://example.test/private';
  assert.equal(scriptPreview(m),null);
});
test('连续镜头沿用上镜出口，显式冲突立即报告且保留作者原文',()=>{
  const {patch,read}=setup();
  patch('shot',[{path:'endMs',number:4200},{path:'exitState',text:'在盘心停稳'}],1);
  patch('shot',[{path:'transitionIn',text:'continuous'}],2);
  assert.equal(read().storyboard.shots[1].entryState,'在盘心停稳');
  const result=patch('shot',[{path:'entryState',text:'悬浮'}],2);
  assert.equal(result.shotLinkIssues[0].expected,'在盘心停稳');
  assert.equal(read().storyboard.shots[1].entryState,'悬浮');
});

test('镜头数相同，时间、动作或声音更新后同步卡片，幂等重写不刷新',()=>{
  const {patch}=setup();
  patch('treatment',outline);
  const shot=(id,startMs,endMs,action)=>patch('shot',[{path:'startMs',number:startMs},{path:'endMs',number:endMs},{path:'action',text:action}],id);
  shot(1,0,8600,'果实旋转');
  assert.equal(shot(2,8600,15000,'稳定落下').scriptPreview.kind,'timeline');
  assert.equal(shot(2,8600,15000,'稳定落下').scriptPreview,undefined);
  assert.equal(shot(2,8600,15000,'紫纹清晰').scriptPreview.lines[1].text,'紫纹清晰');
  assert.equal(shot(1,0,7800,'果实旋转').scriptPreview,undefined);
  assert.equal(shot(2,7800,15000,'紫纹清晰').scriptPreview.lines[1].startMs,7800);
  assert.equal(patch('treatment',[{path:'soundDesign',text:'陶盘轻响'}]).scriptPreview.sound,'陶盘轻响');
});

test('确认卡仅展示成功编译的公开字段，支持真实宿主省略工具名称的回放',async()=>{
  const {makeTools}=await import('../src/platform/dsh.js');
  const {mountDraftProgress}=await import('../src/ui/draft-progress.js');
  const output=makeTools({}, {},{productionTools:true}).find(t=>t.name==='cgi_director_compile_draft').output;
  const value={title:'沙纹凝果',ratio:'16:9',resolution:'480p',generateAudio:false,
    totalDurationMs:15000,previewDigest:'a'.repeat(64),
    quality:{readyForReview:true,issues:[{code:'PRODUCT_ILLUSTRATION_REVIEW_REQUIRED'}]},
    storyboard:{shots:Array.from({length:15},(_,i)=>({startMs:i*1000,endMs:(i+1)*1000,action:'镜头动作'+i,private:'隐藏内容'}))},
    creative:{treatment:{soundDesign:'静音不显示'}},segments:[{prompt:'私密提示词'}]};
  const meta=output.presentationMeta({},value);
  assert.equal(meta.metaonticCgiPlan.script.lines.length,15);
  assert.doesNotMatch(JSON.stringify(meta),/隐藏内容|静音不显示|私密提示词|previewDigest/);
  const event={type:'tool/result',seq:33,data:{turn:1,meta,message:{role:'tool',source:{kind:'tool',callId:'call_01'}}}};
  const project=()=>progressDefinition.buildViewNode({...progressDefinition.match(event),state:progressDefinition.start(null,{event})});
  let view;
  const scope={effect:f=>f(),slots:{inject:(_,f)=>f(),register:(_,render)=>{view=render;}}};
  mountDraftProgress(scope,{events:{register:()=>{}}},{createElement:(tag,props,...children)=>({tag,props,children})});
  const plan=view({node:project()});
  assert.equal(plan.tag,'section');
  assert.equal(plan.children[1].children.length,15);
  assert.match(JSON.stringify(plan),/待确认/);
  assert.match(JSON.stringify(plan),/创意示意/);
  assert.match(JSON.stringify(plan),/无原生音频/);
  const full='露珠沿着果皮滑下，'.repeat(12)+'落在台面';
  value.storyboard.shots[0].action=full;
  event.data.meta=output.presentationMeta({},value);
  const detail=view({node:project()}).children[1].children[0].children[1].children[0];
  assert.equal(detail.tag,'details');
  assert.equal(detail.children[0].children[0].slice(0,-1)+detail.children[1].children[0],full);
  event.data.name='cgi_director_draft_patch';
  assert.equal(project().data.plan,null);
  for(const change of [{title:'token=private'},{totalDurationMs:14000},{previewDigest:null},{quality:{readyForReview:false}}])
    assert.equal(output.presentationMeta({},{...value,...change}).metaonticCgiPlan,undefined);
});

test('中间修订不重复发布分镜卡，状态查询仍能看到最新内容',()=>{
  const {patch,status,draftId}=setup();
  const write=text=>patch('shot',[{path:'startMs',number:0},{path:'endMs',number:15000},{path:'action',text}],1);
  assert.equal(draftWriteOutput.presentationMeta({draftId},write('第一稿')).metaonticCgiScript.kind,'timeline');
  const revised=write('最新稿');
  assert.deepEqual(draftWriteOutput.presentationMeta({draftId},revised),{});
  assert.equal(status().scriptPreview.lines[0].text,'最新稿');
  assert.doesNotMatch(draftWriteOutput.render({},revised)[0].text,/timelineRevision|最新稿/);
});

test('用户指定的原名自动引用，外观和新增属性不能从品名推断，显式证据不覆盖',()=>{
 const drafts=createDirectorDrafts(),owner='facts';
 const id=drafts.open({title:'商品',compact:true},{subject:'民勤人参果'},owner).draftId;
 const write=fields=>drafts.patch({draftId:id,section:'subject',entryId:'fruit',fields},owner);
 const fields=(i,aspect,statement)=>['basis','aspect','statement'].map((key,j)=>({path:'knowledge.facts.'+i+'.'+key,text:['user',aspect,statement][j]}));
 const facts=()=>drafts.read(id,owner).storyboard.visualBible.subjects[0].knowledge.facts;
 write([{path:'kind',text:'product'},...fields(0,'identity','民勤人参果（用户指定的商品名称）')]);
 assert.equal(facts()[0].evidence,'民勤人参果');
 const bad=write([...fields(1,'exterior','果皮紫纹'),...fields(2,'identity','民勤人参果特级')]);
 assert.deepEqual(bad.creativeWarnings.map(w=>w.path),[1,2].map(i=>'subject.fruit.knowledge.facts.'+i+'.evidence'));
 assert.equal(facts()[1].evidence,undefined);
 write([{path:'knowledge.facts.0.evidence',text:'其他商品'}]);
 assert.equal(facts()[0].evidence,'其他商品');
});

test('整镜字段可用于局部修订，真实镜数在同一轮同一草稿卡上更新',()=>{
 const {draftId,patch,read}=setup();
 const shot=n=>patch('shot',[{path:'endMs',number:n*4000},{path:'action',text:'果实落定'},
   {path:'composition',text:'主体居中'},{path:'subjectMotion',text:'subject'}],n);
 const event=(value,seq)=>({type:'tool/result',seq,data:{turn:2,meta:draftWriteOutput.presentationMeta({draftId},value),message:{role:'tool',source:{kind:'tool'}}}});
 const a=event(shot(1),1),b=event(shot(2),2);
 assert.equal(progressDefinition.match(a).id,progressDefinition.match(b).id);
 const state=progressDefinition.update({state:progressDefinition.start(null,{event:a})},{event:b});
 assert.match(state.summary,/2 个镜头.*建稿后/);
 b.data.turn++;
 assert.notEqual(progressDefinition.match(a).id,progressDefinition.match(b).id);
 const motion=patch('motionEvent',[{path:'response',text:'表皮受到压力'},{path:'driver',text:'下落冲击'},
   {path:'kind',text:'reveal'},{path:'turnMs',number:5000}],1);
 assert.ok(motion.creativeWarnings.some(w=>w.code==='MOTION_TURN_RANGE'));
 const s=read().storyboard;
 assert.equal(s.visualDesign.motionDesign.events[0].causality.response,'表皮受到压力');
 assert.equal(s.shots[0].beat.visibleChange,s.shots[0].action);
});

test('15 秒开场缺少独立效果时立即指出具体字段，改文案或扫光仍不通过',()=>{
 const {patch,status}=setup();
 patch('visualDesign',[{path:'approach',text:'cgi_tvc'}]);
 const first=patch('shot',[{path:'endMs',number:1500},{path:'action',text:'晨光滑过紫纹'}],1);
 const issue=result=>result.creativeWarnings?.find(w=>w.code==='CGI_HOOK_TOO_LATE');
 assert.equal(issue(first).path,'effect.shot_1.technique');
 assert.match(issue(first).message,/2500.*effect.*technique/);
 patch('shot',[{path:'action',text:'光从果底滑向果肩'}],1);
 patch('effect',[{path:'technique',text:'light_reveal'}],1);
 assert.ok(issue(status()));
 patch('shot',[{path:'action',text:'沙粒沿紫纹脊线卷起，露出完整轮廓'}],2);
 patch('effect',[{path:'technique',text:'particles'}],2);
 assert.equal(issue(status()),undefined);
});

test('校验暂停卡只展示草稿规格和原因，不复述整段脚本或要求正文回复',async()=>{
  const {makeTools}=await import('../src/platform/dsh.js');
  const {mountDraftProgress}=await import('../src/ui/draft-progress.js');
  const name='cgi_director_compile_draft';
  const output=makeTools({}, {},{productionTools:true}).find(t=>t.name===name).output;
  const pausedDraft={title:'沙海金纹',durationSeconds:15,ratio:'16:9',shotCount:7,opening:true,prompt:'内部提示词'};
  const meta=output.presentationMeta({},{recovery:{stopRetry:true},pausedDraft});
  const event={type:'tool/result',seq:22,data:{turn:1,name,meta,message:{role:'tool',source:{kind:'tool'}}}};
  const state=progressDefinition.start(null,{event});
  const node=progressDefinition.buildViewNode({...progressDefinition.match(event),state});
  let view;
  const scope={effect:f=>f(),slots:{inject:(_,f)=>f(),register:(_,render)=>{view=render;}}};
  mountDraftProgress(scope,{events:{register:()=>{}}},{createElement:(tag,props,...children)=>({tag,props,children})});
  const text=JSON.stringify(view({node}));
  assert.match(text,/沙海金纹.*校验暂停.*15 秒.*16:9.*7 个镜头.*开场.*草稿已保留.*尚未生成视频/);
  assert.doesNotMatch(text,/回复|内部提示词|待确认/);
  event.data.name='cgi_director_draft_patch';
  assert.equal(progressDefinition.start(null,{event}).paused,null);
  assert.equal(output.presentationMeta({},{recovery:{stopRetry:true},pausedDraft:{...pausedDraft,title:'token=private'}}).metaonticCgiPaused,undefined);
});
