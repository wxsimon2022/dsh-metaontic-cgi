import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDirectorDrafts} from '../src/platform/director-drafts.js';
import {draftWriteOutput} from '../src/platform/dsh.js';
import {progressDefinition} from '../src/ui/draft-progress.js';

function setup(){
  const d=createDirectorDrafts(),owner='cherry';
  const {draftId}=d.open({title:'红宝石的脆响',compact:true},{subject:'车厘子',durationSeconds:15},owner);
  return {draftId,read:()=>d.read(draftId,owner).storyboard,
    status:()=>d.execute({draftId,action:'status'},owner),
    batch:packets=>d.batch({draftId,packets},owner),
    patch:(section,fields,ids={})=>d.patch({draftId,section,fields,...ids},owner)};
}
const text=(path,value)=>({path,text:value});
const codes=r=>r.creativeWarnings?.map(w=>w.code)??[];

test('19 和 13 字段按顺序分组，后半段出错时整批回滚',()=>{
  const {batch,read}=setup();
  const packets=[19,13].map((n,i)=>({section:'shot',shotNo:i+1,fields:Array.from({length:n},(_,j)=>text('action','滚动'+j))}));
  const bad=structuredClone(packets);
  bad[1].fields[12]=text('camera.size','invalid');
  assert.throws(()=>batch(bad),/camera.size/);
  assert.equal(read().shots.length,0);
  assert.deepEqual(batch(packets).written.map(x=>x.written.length),[19,13]);
  assert.deepEqual(read().shots.map(s=>s.action),['滚动18','滚动12']);
});

test('单一核心商品派生原名，多商品无焦点时不猜测，显式名称冲突只提醒一次',()=>{
  const {patch,read,status}=setup();
  const products=()=>read().visualBible.subjects;
  patch('subject',[text('kind','product')],{entryId:'fruit'});
  assert.equal(products()[0].name,'车厘子');
  patch('subject',[text('kind','product')],{entryId:'prop'});
  assert.deepEqual(products().map(s=>s.name),[undefined,undefined]);
  patch('editorial',[{path:'focusSubjectIds',texts:['fruit']}]);
  assert.equal(products()[0].name,'车厘子');
  assert.deepEqual(codes(patch('subject',[text('name','车厘子（示意）')],{entryId:'fruit'})),['CGI_IDEA_IDENTITY_MISMATCH']);
  assert.deepEqual(codes(patch('style',[text('mood','柔和')])),[]);
  assert.equal(codes(status()).length,1);
  assert.equal(products()[0].name,'车厘子（示意）');
  patch('subject',[text('name','车厘子')],{entryId:'fruit'});
  assert.deepEqual(codes(status()),[]);
});

test('写入即提示高潮依据、载体、重复运动和末镜不稳，修复后清除',()=>{
  const {patch,status}=setup();
  patch('subject',[text('kind','product')],{entryId:'fruit'});
  const v=patch('visualDesign',[text('approach','cgi_tvc'),text('heroShotId','shot_3'),
    text('productIdea.climaxType','sensory_reveal'),text('productIdea.feature.basis','illustrative'),
    text('productionDesign.peak.target','product_body')]);
  assert.deepEqual(codes(v),['CGI_IDEA_REVEAL_UNSUPPORTED','CGI_PEAK_TARGET_MISMATCH']);
  patch('visualDesign',[text('productIdea.climaxType','product_motion')]);
  for(const shotNo of [3,1,2]){
    patch('shot',[{path:'endMs',number:shotNo*5000}],{shotNo});
    patch('motionEvent',[text('kind','gravity'),text('tempo','accelerate')],{shotNo});
  }
  assert.deepEqual(codes(status()).sort(),['MOTION_ART_REQUIRED','MOTION_HERO_UNSTABLE','MOTION_RHYTHM_FLAT']);
  assert(status().preflight.missing.includes('motionArt'));
  patch('motionArt',['motif','graphicSpace','depth','typographyZone'].map(k=>text(k,'暗场连续背景')));
  patch('motionEvent',[text('kind','pose')],{shotNo:3});
  patch('motionEvent',[text('kind','scale'),text('tempo','steady')],{shotNo:2});
  assert.deepEqual(codes(status()),[]);
});

test('完整暂存后展示一次宿主创意卡，过滤失败、错误来源与跨草稿结果',()=>{
  const {patch,draftId,status}=setup();
  const partial=patch('treatment',[text('hook','新月'),text('ending','落定'),text('soundDesign','柔和鼓声'),
    {...text('coreMessage','滚落'),chunk:0,more:true}]);
  assert.equal(partial.progressHint,undefined);
  assert.deepEqual(codes(partial),['TITLE_SOUND_REVIEW']);
  const result=patch('treatment',[{...text('coreMessage','入缎'),chunk:1}]);
  assert.match(result.progressHint,/暂存/);
  const meta=draftWriteOutput.presentationMeta({draftId},result);
  assert.equal(meta.metaonticCgiProgress,'滚落入缎');
  assert.deepEqual(draftWriteOutput.presentationMeta({draftId:'other'},result),{});
  assert.deepEqual(draftWriteOutput.presentationMeta({draftId},{...result,committed:false}),{});
  const event={type:'tool/result',seq:4,data:{turn:1,meta,name:'cgi_director_draft_batch',message:{role:'tool',source:{kind:'tool'}}}};
  const match=progressDefinition.match(event);
  const state=progressDefinition.start(null,{event});
  assert.equal(progressDefinition.buildViewNode({...match,state}).data.summary,'滚落入缎');
  event.data.name='other';
  assert.equal(progressDefinition.match(event),null);
  const fixed=patch('treatment',[text('soundDesign','清脆的叮声')]);
  assert.equal(fixed.progressHint,undefined);
  assert.deepEqual(codes(status()),[]);
});

test('导演工作流统一使用宿主弹窗，禁止文字追问回退',async()=>{
  const {corePrompt}=await import('../src/core/prompt-loader.js');
  const {readFile}=await import('node:fs/promises');
  const files=['../src/prompts/knowledge/workflow-reference.md','../cordis.patch.yml','../docs/PRODUCTION.md'];
  for(const text of [corePrompt(),...await Promise.all(files.map(file=>readFile(new URL(file,import.meta.url),'utf8')))]){
    assert.match(text,/ask_user_question/);
    assert.doesNotMatch(text,/不可用则用文字|用文字询问|则文字询问|等待文字答复/);
  }
});

test('分镜进度随真实写入更新，允许清除可选停留说明及未完片段，必填字段不可删',()=>{
  const {patch,read,status}=setup();
  const shot=fields=>patch('shot',fields,{shotNo:1});
  const first=shot([text('action','人参果的紫纹逐渐显露')]);
  assert.match(first.progressSummary,/分镜/);
  const finish=shot([{path:'endMs',number:15000},text('camera.composition','整果居中'),text('beat.subjectMotion','subject'),
    {...text('beat.holdReason','等待'),chunk:0,more:true}]);
  assert.match(finish.progressSummary,/1 个镜头/);
  assert.equal(status().unfinishedCount,1);
  assert.equal(shot([{path:'beat.holdReason',empty:true}]).progressSummary,undefined);
  assert.equal(status().unfinishedCount,0);
  assert(!Object.hasOwn(read().shots[0].beat,'holdReason'));
  assert.throws(()=>shot([{path:'beat.subjectMotion',empty:true}]));
  assert.equal(read().shots[0].beat.subjectMotion,'subject');
});
test('合镜高潮在写入时即可定位环境扫光与商品动作冲突',()=>{
  const {patch,status}=setup();
  patch('visualDesign',[text('approach','cgi_tvc'),text('climaxShotId','shot_1'),text('heroShotId','shot_1'),
    text('creativeSelection.selectedRoute','micro_world'),text('creativeSelection.candidates.0.route','micro_world'),
    text('creativeSelection.candidates.0.technique','surface_travel')]);
  patch('shot',[text('beat.subjectMotion','environment'),{path:'endMs',number:15000}],{shotNo:1});
  const event=patch('motionEvent',[text('kind','reveal'),text('carrier','product')],{shotNo:1});
  const conflict=event.creativeWarnings.find(w=>w.code==='CREATIVE_EFFECT_EVENT_MISMATCH');
  assert.match(conflict.message,/beat.subjectMotion.*environment.*subject/);
  assert.match(conflict.message,/reveal/);
  patch('shot',[text('beat.subjectMotion','subject'),text('action','果实倾转露出紫纹再平稳落定')],{shotNo:1});
  assert(!codes(status()).includes('CREATIVE_EFFECT_EVENT_MISMATCH'));
});

test('编译卡仅在重构、暂停或真实预览通过时展示，保留原始工具数据',async()=>{
  const {makeTools}=await import('../src/platform/dsh.js');
  const name='cgi_director_compile_draft';
  const output=makeTools({}, {},{productionTools:true}).find(t=>t.name===name).output;
  const show=value=>{
    const meta=output.presentationMeta({},value);
    assert.deepEqual(JSON.parse(output.render({},value)[0].text),value);
    const event={type:'tool/result',seq:5,data:{turn:1,name,meta,message:{role:'tool',source:{kind:'tool'}}}};
    return progressDefinition.start(null,{event}).summary;
  };
  assert.equal(show({quality:{readyForReview:true}}),null);
  assert.match(show({quality:{readyForReview:true},previewDigest:'test'}),/待展示和确认/);
  assert.match(show({recovery:{redesignShotId:'shot_3'}}),/重新设计/);
  assert.match(show({recovery:{stopRetry:true}}),/暂停/);
});

test('多镜合写兼容短路径、错误事务回滚及字段复用',()=>{
  const {batch,read}=setup();
  const packets=[
    {section:'visualDesign',values:{openingImage:'果皮起伏','peak.start':'整果慢旋','peak.end':'紫纹归位'}},
    {section:'shot',shotNo:1,values:{action:'整果旋转',endMs:15000,subjectIds:['fruit']}},
    {section:'effect',shotNo:1,values:{element:'果皮紫纹'}},
    {section:'motionEvent',shotNo:1,values:{kind:'hold'}},
    {section:'motionArt',values:{graphicSpace:'自然连续'}},
  ];
  assert(batch(packets).committed);
  const story=read();
  assert.equal(story.visualDesign.productionDesign.peak.end,'紫纹归位');
  assert.equal(story.visualDesign.motionDesign.events[0].element,'果皮紫纹');
  assert.equal(story.visualDesign.motionDesign.events[0].tempo,'hold');
  assert.throws(()=>batch([{section:'shot',shotNo:1,values:{action:'回滚','camera.unknown':3}}]));
  assert.throws(()=>batch([{...packets[0],fields:[]}]));
  assert.deepEqual(read(),story);
});

test('主视觉选项取决于图片配置和视频绑定能力，其他时长暂停制作',async()=>{
  const {makeTools}=await import('../src/platform/dsh.js');
  const {resolveConfig}=await import('../src/providers/seedance/config.js');
  for(const [enabled,binding,duration,expected] of [[true,false,15,['quick','independent']],[false,true,15,['quick']],[true,true,15,['quick','master_only','anchored']],[true,true,30,['quick']]]){
    const tools=makeTools({}, {},{productionTools:true,
      configSource:()=>resolveConfig({apiKey:'fixture',referenceImages:binding,inlineImages:binding},{}),
      imageConfigSource:()=>({configured:enabled})});
    const exec={agent:{session:{id:'choice',header:{agentPreset:'metaontic-cgi-director'}}}};
    const b=await tools.find(t=>t.name==='cgi_director_brief').execute({scene:'food',subject:'人参果',goal:'商品广告大片',visualApproach:'cgi_tvc',durationSeconds:duration,ratio:'16:9'},exec);
    if(duration!==15){
      assert.equal(b.canPrepare,false);
      assert.equal(b.blockers[0].code,'FIXED_DURATION');
      continue;
    }
    assert.deepEqual(b.visualPreview.options.map(o=>o.id),expected);
    assert(expected.includes(b.visualPreview.suggestedMode));
  }
});

test('聊天脚本卡区分三段初稿与时间线，保留声音、换行和未生成提示',async()=>{
 const {mountDraftProgress}=await import('../src/ui/draft-progress.js');
 let render;
 const scope={effect:f=>f(),slots:{inject:(_,f)=>f(),register:(_,view)=>{render=view;}}};
 mountDraftProgress(scope,{events:{register:()=>{}}},{createElement:(tag,props,...children)=>({tag,props,children})});
 const view=script=>render({node:{data:{summary:'已暂存',script}}});
 const outline=view({kind:'outline',durationSeconds:5,lines:['山间','晨光','定格'].map(text=>({text}))});
 const labels=card=>card.children[1].children.map(r=>r.children[0].children.at(-1).children[0]);
 assert.deepEqual(labels(outline),['开场','展开','收尾']);
 const script={kind:'timeline',durationSeconds:5,lines:[{startMs:0,endMs:1250,text:'晨雾\n散开'},{startMs:1250,endMs:5000,text:'定格'}],sound:'风声'};
 const timeline=view(script);
 assert.deepEqual(labels(timeline),['0–1.25 秒','1.25–5 秒','声音']);
 assert.equal(timeline.tag,'details');
 assert.equal(timeline.children[0].tag,'summary');
 assert.equal(timeline.props.open,undefined);
 assert.equal(timeline.children[0].children[1].children[0],'5 秒 · 2 个镜头');
 assert.equal(timeline.children[1].children[0].children[1].children[0],'晨雾\n散开');
 assert.match(timeline.children[2].children.at(-1).children[0],/尚未生成视频/);
 assert.equal(view({...script,durationSeconds:6}).props.role,'status');
 assert.equal(render({node:{data:{summary:'Bearer hidden',script}}}),null);
});
