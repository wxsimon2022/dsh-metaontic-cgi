import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeTools} from '../src/platform/dsh.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {deriveDraftLinks} from '../src/platform/draft-links.js';
import {exampleStory} from './fixtures/storyboard.mjs';

test('普通商品七镜从简报到可审核方案只需 15 次工具调用，不依赖联网或付费',async()=>{
  const goal='生成一个15S的民勤白兰瓜视频';
  const exec={agent:{session:{id:'quick',header:{agentPreset:'metaontic-cgi-director'},
    readEvents:async()=>[{type:'turn/start',seq:1},{type:'user/message',seq:2,data:{source:{kind:'user'},content:[{type:'text',text:goal}]}}]}}};
  const tools=makeTools({},{},{productionTools:true,configSource:()=>resolveConfig({apiKey:'offline'},{}),
    clientFactory:()=>assert.fail(),getWebService:()=>assert.fail()});
  let count=0;
  const call=(name,args)=>{
    count++;
    return tools.find(t=>t.name==='cgi_director_'+name).execute(args,exec);
  };
  const {creative,storyboard:s,title}=exampleStory({goal});
  const brief=await call('brief',creative.request);
  assert.equal(brief.quickRules.status,'loaded');
  const {hook,development,ending,...rest}=creative.treatment;
  const {draftId}=call('draft_open',{title,hook,development,ending});
  function batch(section,data,entryId){
    const args={draftId,section,...(entryId?{entryId}:{})};
    Object.entries(data).forEach(([key,v],i)=>{args['path'+(i+1)]=key;args['value'+(i+1)]=v;});
    const r=call('draft_batch',args);
    assert.equal(r.committed,true,JSON.stringify(r.issues));
  }
  const prefix=(section,v)=>Object.fromEntries(Object.entries(v).map(([k,x])=>[section+'.'+k,x]));
  batch('bundle',{...prefix('treatment',rest),...prefix('style',s.visualBible.style)});
  const {kind,basis,lockedDetails,productFidelity}=s.visualBible.subjects[0];
  batch('subject',{kind,basis,lockedDetails,appearance:'淡色果皮的完整椭圆瓜果','knowledge.status':'illustrative',
    'knowledge.identityKind':'specific','knowledge.unknowns.0':'没有实物照片，果皮颜色与纹理为示意'},'melon');
  batch('subject',prefix('productFidelity',{...productFidelity,interior:'内部未知，保持整果不切开'}),'melon');
  batch('location',{name:'木台',description:'窗边木台，浅色背景',lockedDetails:'窗在左侧',basis:'creative_design'},'table');
  batch('editorial',{intent:'observational',visualMotif:'果实与投影的弧线',emotionArc:'从好奇到安静',rhythm:'balanced','focusSubjectIds.0':'melon'});
  const actions=['瓜叶轻摆露出整果','侧光移向瓜肩','柔光显出细小纹理','叶影沿瓜皮下移','露珠顺着瓜身滑落','水珠落到桌面','叶片停止晃动，完整瓜果留在中央'];
  actions.forEach((action,i)=>{
    const r=call('draft_shot',{draftId,shotNo:i+1,subjectId:'melon',role:i===0?'hook':i===2?'evidence':i===6?'payoff':'development',
      endMs:brief.quickPlan.endMs[i],purpose:'观察'+action,action,entryState:actions[i-1]??'瓜叶遮住瓜肩',exitState:action,
      ...(i?{transitionIn:'cut',transitionDetail:'保持瓜肩位置和窗光方向，接上镜动作'}:{}),
      ...s.shots[1].camera,subjectMotion:'environment',viewerEffect:'看清瓜皮质感和光影层次',emotion:'安静',physicalGuard:'果实保持原形，露珠顺重力下落'});
    assert.equal(r.committed,true,JSON.stringify(r.issues));
  });
  const result=await call('compile_draft',{draftId});
  assert.equal(result.quality.readyForReview,true,JSON.stringify(result.quality.issues));
  assert.equal(result.storyboard.shots.length,7);
  assert.equal(count,15);
});

test('单段商品分组只沿用已明确绑定的本地参考，保留手动分组',()=>{
  const source=exampleStory(),s=source.storyboard;
  s.shots.forEach((shot,i)=>shot.id='shot_'+(i+1));
  s.references=[{id:'fruit',role:'reference_image',scope:'product_exterior',attachmentId:'photo',source:'user_provided'}];
  deriveDraftLinks(source);
  assert.equal(s.groups,undefined);
  s.visualBible.subjects[0].referenceIds=['fruit'];
  deriveDraftLinks(source);
  assert.deepEqual(s.groups,[{id:'seg1',shotIds:['shot_1','shot_2','shot_3'],referenceIds:['fruit']}]);
  s.groups[0].id='chosen';
  deriveDraftLinks(source);
  assert.equal(s.groups[0].id,'chosen');
});
