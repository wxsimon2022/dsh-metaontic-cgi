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
  assert.deepEqual(codes(status()).sort(),['MOTION_HERO_UNSTABLE','MOTION_RHYTHM_FLAT']);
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
