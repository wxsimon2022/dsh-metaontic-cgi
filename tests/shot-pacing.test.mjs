import {seedConcept} from './fixtures/seed-concept.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recommendBrief} from '../src/businesses/director/brief.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {makeTools} from '../src/platform/dsh.js';
import {sessionOwner} from '../src/businesses/video/store.js';
import {createDirectorDrafts} from '../src/platform/director-drafts.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {applyCreativeLabFixture,cgiStory} from './fixtures/cgi-story.mjs';
const request={scene:'agriculture',subject:'民勤人参果',goal:'人参果 CGI 商品广告',ratio:'16:9',durationSeconds:15};
const pacing=overrides=>recommendBrief({...request,...overrides}).visualDirection.shotPacing;
test('CGI 广告按片长建议镜数，用户指定节奏、参考和实拍除外',()=>{
  for(const [durationSeconds,min,max] of [[5,2,3],[10,4,5],[15,6,8],[20,8,10],[30,10,15]]){
    const p=pacing({durationSeconds});
    assert.deepEqual([p.min,p.max],[min,max]);
  }
  assert.equal(pacing({goal:'生成一个15S的民勤人参果CGI视频'}).preferred,7);
  for(const constraint of ['一镜到底','全程慢节奏','只要三个镜头','固定５镜','长镜头'])
    assert.equal(pacing({constraints:[constraint]}).mode,'custom');
  assert.equal(pacing({constraints:['不要一镜到底']}).preferred,7);
  assert.equal(pacing({referenceStyleRequired:true}).mode,'custom');
  assert.equal(pacing({goal:'纯实拍商品广告'}),undefined);
  const {durationSeconds,...undecided}=request;
  assert.equal(recommendBrief(undecided).visualDirection.shotPacing,undefined);
});

function sevenShots(){
  const s=applyCreativeLabFixture(cgiStory({goal:'15秒 CGI 苹果宣传大片'}));
  s.creative.request.durationSeconds=15;
  const b=s.storyboard,m=b.visualDesign.motionDesign;
  const shots=b.shots,events=m.events;
  const added=[
    ['果肩轮廓在侧光下显露','flow','沿苹果边缘由左向右跟拍'],
    ['柔光收窄映出果皮起伏','material','贴近果皮由下向上移动'],
    ['镜头越过棱线展示果肩','pose','沿果肩弧面轻轻环绕']
  ].map(([action,kind,path],i)=>{
    const shot=structuredClone(shots[1]),event=structuredClone(events[1]);
    shot.id=event.shotId='extra'+i;
    shot.action=shot.exitState=shot.beat.visibleChange=event.midState=action;
    shot.camera.path=event.trajectory=path;
    shot.beat.roles=['development'];
    event.kind=kind;event.causality={driver:path,response:action};
    return {shot,event};
  });
  const order=[0,added[0],1,added[1],added[2],2,3];
  const ends=pacing({}).exampleEndMs;
  b.shots=order.map(x=>x.shot??shots[x]);
  m.events=order.map(x=>x.event??events[x]);
  b.shots.forEach((shot,i)=>{
    shot.startMs=ends[i-1]??0;shot.endMs=ends[i];
    if(m.events[i].kind!=='hold')m.events[i].turnMs=shot.startMs+700;
  });
  return s;
}
test('15 秒七镜经过完整编译，自动合入一个生成段',()=>{
  const source=sevenShots();
  const {spec}=compileDirectorSource(source,resolveConfig({apiKey:'fixture'},{}).route,{compilerMode:'compact'});
  assert.equal(spec.quality.readyForReview,true,JSON.stringify(spec.quality.issues.filter(x=>x.severity==='error')));
  assert.equal(spec.plan.segments.length,1);
  assert.deepEqual(spec.storyboard.groups[0].shotIds,source.storyboard.shots.map(x=>x.id));
});

test('生产工具单镜单层写入七次，事件无效整镜回滚，允许单字段修复',async()=>{
  const exec={agent:{session:{id:'seven',header:{agentPreset:'metaontic-cgi-director'}}}};
  const drafts=createDirectorDrafts(),owner=sessionOwner(exec);
  const tools=new Map(makeTools({}, {},{productionTools:true,drafts}).map(t=>[t.name,t]));
  const run=(name,args)=>tools.get('cgi_director_'+name).execute(args,exec);
  const s=sevenShots(),b=s.storyboard;
  const brief=await run('brief',s.creative.request);
  assert.equal(brief.visualDirection.shotPacing.preferred,7);
  const {draftId}=run('draft_open',{title:'七镜'});
  const read=()=>drafts.read(draftId,owner).storyboard;
  const blocked=run('draft_patch',{draftId,section:'shot',shotNo:1,path:'action',text:'正在旋转'});
  assert.equal(blocked.committed,false);
  assert.equal(blocked.conceptPreflight.path,'subject');
  assert.equal(read().shots.length,0);
  seedConcept(drafts,owner,draftId);
  const feature=text=>run('draft_patch',{draftId,section:'visualDesign',path:'creativeSelection.candidates.0.feature.statement',text});
  assert.equal(feature('未经确认的透明棱线').conceptPreflight.code,'CREATIVE_CANDIDATE_UNGROUNDED');
  const rejected=run('draft_patch',{draftId,section:'shot',shotNo:1,path:'action',text:'整果转动'});
  assert.equal(rejected.committed,false);
  assert.equal(read().shots.length,0);
  assert.equal(feature('果皮带红色棱线').conceptPreflight.ready,true);
  assert.equal(run('draft',{draftId,action:'status'}).conceptPreflight.ready,true);
  for(const [i,shot] of b.shots.entries()){
    const {id,startMs,subjectIds,beat,camera,...rest}=shot;
    const {roles,...details}=beat;
    const {shotId,causality,handoff,...event}=b.visualDesign.motionDesign.events[i];
    const input={draftId,shotNo:i+1,subjectId:subjectIds[0],role:roles[0],...(roles[1]?{secondRole:roles[1]}:{}),
      ...rest,...camera,...details,...event,...causality,...handoff};
    if(i===1){
      const before=read();
      assert.equal(run('draft_shot',{...input,tempo:'wrong'}).committed,false);
      assert.equal(run('draft_shot',{...input,action:'甲'.repeat(1300)}).committed,false);
      assert.deepEqual(read(),before);
    }
    const r=run('draft_shot',input);
    assert.equal(r.committed,true,JSON.stringify(r.issues));
  }
  assert.deepEqual(read().shots,b.shots.map((shot,i)=>({...shot,id:"shot_"+(i+1)})));
  assert.deepEqual(read().visualDesign.motionDesign.events,b.visualDesign.motionDesign.events.map((event,i)=>({...event,shotId:"shot_"+(i+1)})));
  run('draft_patch',{draftId,section:'shot',shotNo:2,path:'purpose',text:'呈现轮廓'});
  assert.equal(read().shots[1].purpose,'呈现轮廓');
});

test('前三镜重复运镜和长静帧只作提醒，尊重用户指定的节奏',async()=>{
  const {creativeWarnings}=await import('../src/platform/draft-creative.js');
  const source=sevenShots(),s=source.storyboard;
  assert.equal(s.shots.at(-1).startMs,13000);
  const d=s.visualDesign;
  d.effects=d.effects.filter(e=>e.shotId===d.climaxShotId);
  for(const [i,shot] of s.shots.slice(0,3).entries()){
    shot.beat.subjectMotion='environment';
    shot.camera.movement=['push_in','pull_out','orbit'][i];
  }
  s.shots.at(-1).startMs=12000;
  d.motionDesign.events.at(-1).kind='hold';
  const codes=()=>creativeWarnings(source).creativeWarnings?.map(w=>w.code)??[];
  assert.ok(codes().includes('CGI_OPENING_PACING'));
  assert.ok(codes().includes('CGI_ENDING_PACING'));
  source.creative.request.constraints=['全程慢节奏'];
  assert.ok(!codes().some(code=>code.endsWith('_PACING')));
});

test('合写效果任一字段出错整镜回滚，合法写入即时提示效果冲突，省略字段保留原效果',async()=>{
  const drafts=createDirectorDrafts(),exec={agent:{session:{id:'effects',header:{agentPreset:'metaontic-cgi-director'}}}};
  const tools=makeTools({}, {},{productionTools:true,drafts});
  const run=(name,args)=>tools.find(t=>t.name==='cgi_director_'+name).execute(args,exec);
  const source=sevenShots();
  await run('brief',source.creative.request);
  const {draftId}=run('draft_open',{title:'镜头与效果'});
  seedConcept(drafts,sessionOwner(exec),draftId);
  const read=()=>drafts.read(draftId,sessionOwner(exec)).storyboard;
  const {id,startMs,subjectIds,beat,camera,...rest}=source.storyboard.shots[0];
  const {roles,...details}=beat;
  const {shotId,causality,handoff,...event}=source.storyboard.visualDesign.motionDesign.events[0];
  const input={draftId,shotNo:1,subjectId:subjectIds[0],role:roles[0],...rest,...camera,...details,...event,...causality,subjectMotion:'still'};
  const effect={effectTechnique:'particles',effectElement:'外部金砂',effectMotion:'从果肩向两侧展开',
    effectStart:'沙粒排成一线',effectEnd:'沙粒排成一线',effectGuard:'果实外形保持不变'};
  const before=read();
  assert.equal(run('draft_shot',{...input,effectTechnique:'particles'}).committed,false);
  assert.equal(run('draft_shot',{...input,...effect,effectTechnique:'wrong'}).committed,false);
  assert.deepEqual(read(),before);
  const large={...input,...effect};
  for(const key of ['effectMotion','effectElement','effectGuard','sound','light']){
    if(Buffer.byteLength(JSON.stringify(large))>=3600)break;
    large[key]='金色沙粒沿果肩向外退开'.repeat(19);
  }
  for(const key of ['effectMotion','effectElement','effectGuard','sound','light','composition','trajectory','physicalGuard']){
    if(Buffer.byteLength(JSON.stringify(large))>4800)break;
    large[key]='金色沙粒沿果肩向外退开'.repeat(18);
  }
  assert.ok(Buffer.byteLength(JSON.stringify(large))>4800);
  assert.equal(run('draft_shot',{...large,effectTechnique:'wrong'}).committed,false);
  assert.deepEqual(read(),before);
  assert.equal(run('draft_shot',{...large,action:'甲'.repeat(1600)}).issues[0].code,'DRAFT_LIMIT');
  assert.deepEqual(read(),before);
  const result=run('draft_shot',large);
  assert.equal(result.committed,true);
  for(const code of ['VISUAL_EFFECT_GENERIC','VISUAL_EFFECT_STILL_CONFLICT'])
    assert.ok(result.creativeWarnings.some(w=>w.code===code));
  assert.equal(read().visualDesign.effects[0].shotId,'shot_1');
  const fix={...input,...effect,subjectMotion:'environment',effectEnd:'外部细沙分散到圆台两侧'};
  assert.equal(run('draft_shot',fix).committed,true);
  assert.equal(run('draft_shot',{...input,subjectMotion:'environment'}).committed,true);
  assert.equal(read().visualDesign.effects[0].endState,fix.effectEnd);
});

test('15 秒商品编译按实际时间线精简，保留硬约束、全部动作和历史版本',()=>{
  const s=sevenShots(),route=resolveConfig({apiKey:'offline'},{}).route;
  s.creative.request.constraints=['必须保留自然果梗'];
  const {spec}=compileDirectorSource(s,route);
  const prompt=spec.plan.segments[0].prompt;
  assert.equal(spec.compilerVersion,'seedance-storyboard-v23');
  assert.match(prompt,/必须保留自然果梗/);
  assert.doesNotMatch(prompt,/选定 CGI 创意路线|【声音 AUDIO】/);
  assert.match(prompt,/表皮微起伏/);
  for(const shot of s.storyboard.shots)assert.ok(prompt.includes(shot.action));
  const old=compileDirectorSource(s,route,{compilerMode:'compact'}).spec;
  assert.equal(old.compilerVersion,'seedance-storyboard-v21');
  assert.ok(prompt.length<old.plan.segments[0].prompt.length);
  const shots=s.storyboard.shots;
  for(const other of shots.slice(1,4))other.camera={...shots[0].camera};
  const q=compileDirectorSource(s,route).spec.quality;
  assert.ok(q.issues.some(i=>i.code==='PRODUCT_FRAME_REPEAT'&&i.severity==='warning'));
});
test('高清偏好仅在渠道支持且用户未指定清晰度时生效',async()=>{
  const e={agent:{session:{id:'resolution',header:{agentPreset:'metaontic-cgi-director'}}}};
  const run=(resolution,available=['480p','720p'])=>{
    const cfg=resolveConfig({apiKey:'offline'},{});
    const tools=makeTools({},{preferredResolution:{get:()=> '720p'}},{productionTools:true,
      configSource:()=>({...cfg,route:{...cfg.route,resolutions:available}})});
    return tools.find(t=>t.name==='cgi_director_brief').execute({...request,...(resolution?{resolution}:{})},e);
  };
  const hd=await run();
  assert.equal(hd.sources.resolution,'settings');
  assert.equal(hd.request.resolution,'720p');
  assert.equal((await run('480p')).decision.resolution,'480p');
  assert.equal((await run(undefined,['480p'])).decision.resolution,'480p');
  assert.equal((await run('720p',['480p'])).canPrepare,false);
});
