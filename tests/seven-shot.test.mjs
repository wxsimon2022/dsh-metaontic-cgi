import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeTools} from '../src/platform/dsh.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {createDraftRecovery} from '../src/platform/draft-recovery.js';

const goal='生成一个15S的民勤人参果广告视频';
function session(ctx={},deps={},turn=()=>1){
  const exec={agent:{session:{id:'seven',header:{agentPreset:'metaontic-cgi-director'},
    readEvents:async()=>[{type:'turn/start',seq:turn()},{type:'user/message',seq:turn()+1,data:{source:{kind:'user'},content:[{type:'text',text:goal}]}}]}}};
  const tools=makeTools(ctx,{},{productionTools:true,configSource:()=>resolveConfig({apiKey:'offline'},{}),clientFactory:()=>assert.fail(),...deps});
  return (name,args)=>tools.find(t=>t.name==='cgi_'+name).execute(args,exec);
}

test('民勤人参果：七镜同批写入与校验，不生成视频、不丢失商品示意标注',async()=>{
  let turn=1;
  const invoke=session({},{},()=>turn);
  let count=0;
  const call=(name,args)=>{count++;return invoke('director_'+name,args);};
  const brief=await call('brief',{scene:'food',subject:'民勤人参果',goal,ratio:'16:9',durationSeconds:15,campaignType:'product_ad'});
  assert.ok(brief.sevenGuide,JSON.stringify(brief.blockers));
  const {draftId}=call('draft_open',{title:'紫纹展开',hook:'一线柔紫沿果肩展开',development:'同一颗整果翻正，细纹由密到疏逐道铺开',ending:'淡金果皮上紫色经线静静合拢'});
  const batch=(section,values)=>{
    const args={draftId,section};
    Object.entries(values).forEach(([key,value],i)=>{args['path'+(i+1)]=key;args['value'+(i+1)]=value;});
    const r=call('draft_batch',args);
    assert.ok(r.committed,JSON.stringify(r.issues));
  };
  batch('bundle',{'treatment.coreMessage':'把整果紫纹从局部展开成完整轮廓','treatment.visualStyle':'清透沙色弧台，柔和斜逆光突出淡金果面与柔紫纵纹，低反光背景','treatment.soundDesign':'原创轻柔拨弦随果身转动展开，商品落定后淡出','style.palette':'暖金与柔紫相呼应','style.mood':'清透、轻盈且带惊喜','style.lighting':'左后大柔光勾勒果肩，右前低亮补光','style.texture':'果皮保留细微起伏与柔软蜡质反光'});
  batch('subject',{kind:'product',basis:'creative_design',lockedDetails:'同一颗整果，淡金色与紫纹方向保持一致',appearance:'示意卵形淡金果皮与柔紫纵纹','knowledge.status':'illustrative','knowledge.identityKind':'specific','knowledge.unknowns.0':'具体果形、花纹与内部无实物依据'});
  batch('subject',{'productFidelity.form':'示意完整卵形果身','productFidelity.surface':'淡金果皮柔紫纵纹','productFidelity.material':'果皮微起伏，反光柔和','productFidelity.interior':'内部未知，保持整果不切开','productFidelity.continuity':'始终保持同一颗果实和纹理方向','productFidelity.avoid':'不添加包装、品牌和内部果肉'});
  batch('location',{name:'沙色弧台',description:'低反光沙色坡面平缓过渡到浅弧托，远景为暖白背景',lockedDetails:'左侧高右侧低，光向不变',basis:'creative_design'});
  const c=call('draft_concepts',{draftId,route1:'sensory_food',technique1:'surface_travel',concept1:'以柔紫纵纹为扇骨，果肩翻转让轮廓扇面逐层展开',anchor1:'柔紫纵纹',payoff1:'柔紫纵纹随果肩翻正逐道展开成完整的扇形轮廓',swapLoss1:'换成无纹圆果就没有柔紫纵纹，无法在曲面连成扇骨'});
  assert.ok(c.conceptPreflight?.ready,JSON.stringify(c));
  assert.equal(c.nextTool,'cgi_director_compile_draft');
  const args={draftId,openingState:'弧台上方仅露一线淡金色果肩',peakTurn:'柔紫纵纹由侧缘窄束展开，形成正面扇形',physicalGuard:'整果贴合弧面受重力下行，果皮纹路不滑移，不变形',
    action1:'果肩缓缓倾斜，柔紫纵纹越过果肩边缘',result1:'一束紫纹显露在淡金弧边',
    action2:'果身沿弧台向前倾转，露出完整卵形侧面',result2:'整果侧影立在浅色弧坡上',
    action3:'柔紫纵纹随果皮转向侧光，显出微微起伏的细纹',result3:'紫纹边缘与果面微粒清晰分离',
    action4:'果肩向下翻动，更多细纹从背光面露出',result4:'三道柔紫纵纹在果肩汇成窄束',
    action5:'果身沿弧线减速，纵纹随曲面朝镜头翻开',result5:'窄束转向正面，扇骨初显',
    action6:'果肩翻正，柔紫纵纹在淡金表面逐道分开',result6:'柔紫纵纹展开成完整扇形，整果稳住',
    action7:'完整果身稳定停留，果肩边缘余光渐柔',result7:'完整淡金整果和扇形紫纹在浅弧托中央清晰可见'};
  const out=await call('compile_draft',args);
  assert.ok(out.quality?.readyForReview,JSON.stringify(out.quality?.issues??out));
  assert.equal(count,8);
  assert.equal(out.storyboard.shots.length,7);
  assert.ok(out.quality.issues.some(x=>x.code==='PRODUCT_KNOWLEDGE_ILLUSTRATION'));
  assert.match(out.progressSummary,/已写 7 镜.*建稿后/);
  const duplicate=await call('compile_draft',{...args,result1:'不能覆盖旧分镜的重复写入'});
  assert.equal(duplicate.committed,false);
  const again=await call('compile_draft',{draftId});
  assert.equal(again.previewDigest,out.previewDigest);
  const bad=call('draft_patch',{draftId,section:'effect',shotNo:6,path:'technique',text:'material_reveal'});
  assert.ok(bad.creativeWarnings.some(w=>w.code==='CGI_CLIMAX_TOO_PASSIVE'));
  for(let i=1;i<=3;i++){
    const failed=await call('compile_draft',{draftId});
    assert.equal(failed.recovery.attempts,i);
    assert.equal(failed.recovery.stopRetry,i===3);
  }
  assert.equal((await call('compile_draft',{draftId})).status,'paused');
  assert.equal((await invoke('video_prepare_draft',{draftId,previewDigest:out.previewDigest})).status,'paused');
  turn+=2;
  const resumed=await call('compile_draft',{draftId});
  assert.equal(resumed.recovery.attempts,1);
  await call('compile_draft',{draftId});
  await call('compile_draft',{draftId});
  assert.equal((await call('compile_draft',{draftId})).status,'paused');
});

test('高潮问题跨五分钟、交替报错、新增错误时只允许两次修正，成功后清零',()=>{
  let clock=0;
  const recovery=createDraftRecovery(()=>clock);
  const story={visualDesign:{climaxShotId:'shot_6'}};
  const track=(...codes)=>recovery.track('a','draft','compile',{status:'needs_revision',quality:{issues:codes.map(code=>({code,severity:'error',shotIds:['shot_6']}))}},story);
  assert.equal(track('CGI_CLIMAX_TOO_PASSIVE').recovery.attempts,1);
  clock+=349000;
  assert.equal(track('MOTION_PRODUCT_EVENT_MISSING','CGI_CLIMAX_TOO_PASSIVE').recovery.strategy,'switch_peak_route');
  track('UNRELATED');
  assert.equal(track('CGI_IDEA_EFFECT_ONLY').stopRetry,true);
  recovery.track('a','draft','compile',{status:'ready'},story);
  assert.equal(track('CGI_CLIMAX_TOO_PASSIVE').recovery.attempts,1);
});

test('检索未就绪时只弹一次，上传前暂停，明确示意才继续',async()=>{
  for(const index of [0,1,2]){
    let asked=0;
    const invoke=session({get:name=>name==='userQuestions'?{ask:({questions:[q]})=>{
      asked++;
      return {answers:[{id:q.id,selected:[q.options[index].label]}]};
    }}:undefined},{getWebService:()=>({searchReady:()=>false,search:()=>assert.fail()})});
    const args={scene:'food',subject:'民勤人参果'};
    await invoke('director_brief',{...args,goal,ratio:'16:9',durationSeconds:15,campaignType:'product_ad'});
    for(let i=0;i<2;i++){
      const r=await invoke('product_research',args);
      assert.equal(r.nextAction,['await_upload','illustrate','pause'][index]);
    }
    assert.equal(asked,1);
    if(index!==1){
      const result=await invoke('video_prepare_draft',{draftId:'missing',previewDigest:'old',saveOnly:true});
      assert.equal(result.status,'paused');
    }
    const opened=await invoke('director_draft_open',{title:'紫纹展开'});
    assert.equal(Boolean(opened.draftId),index===1);
  }
});

test('严格还原不提供示意选项，取消与下一轮的选择隔离',async()=>{
  const {createResearchChoice}=await import('../src/platform/research-choice.js');
  const prompts=[];
  const service=createResearchChoice(async(_,question)=>{
    prompts.push(question);
    return {choice:'illustrate'};
  });
  assert.equal((await service.choose('a','draft',1,{},true)).nextAction,'pause');
  assert.deepEqual(prompts[0].choices.map(c=>c.id),['upload']);
  assert.equal((await service.choose('a','draft',2,{},false)).nextAction,'illustrate');
  assert.equal(prompts.length,2);
  assert.equal((await service.choose('a','draft',2,{},true)).nextAction,'pause');
  assert.deepEqual(prompts.at(-1).choices.map(c=>c.id),['upload']);
});

test('自定义节奏、参考片、指定镜数和对白不进入七镜合写',async()=>{
  const {sevenEligible}=await import('../src/platform/seven-shot.js');
  const direction={approach:'cgi_tvc',commercialDesignRequired:true};
  for(const extra of [{goal:'只拍四个镜头'},{style:'一镜到底'},{referenceStyleRequired:true},{dialogue:['原文']},{narration:'原文'},{goal:'三案'},{durationSeconds:10}]){
    assert.equal(sevenEligible({goal,durationSeconds:15,...extra},direction),false);
  }
});

test('资料不齐时不推荐合写，补齐场景后自动恢复，写入前拦截过长的派生字段',async()=>{
  const invoke=session(),call=(name,args)=>invoke('director_'+name,args);
  await call('brief',{scene:'food',subject:'民勤人参果',goal,ratio:'16:9',durationSeconds:15});
  const {draftId}=call('draft_open',{title:'果肩',hook:'侧光落在果肩',development:'紫纹沿果肩显露',ending:'整果落稳'});
  function batch(section,data){
    const args={draftId,section};
    Object.entries(data).forEach(([k,v],i)=>{args['path'+(i+1)]=k;args['value'+(i+1)]=v;});
    const result=call('draft_batch',args);
    assert.equal(result.committed,true);
    return result;
  }
  batch('bundle',{'treatment.coreMessage':'从果肩到整果','treatment.visualStyle':'低反光浅色背景与自然柔光','treatment.soundDesign':'轻盈弦乐与木质拨奏','style.palette':'浅金色与温暖白色','style.mood':'安静的晨光氛围','style.lighting':'暖色侧光勾勒边缘','style.texture':'果皮柔和自然微光'});
  batch('subject',{kind:'product',basis:'creative_design',lockedDetails:'示意色纹不变',appearance:'示意卵形淡金果皮与柔紫纵纹','knowledge.status':'illustrative','knowledge.identityKind':'specific','knowledge.unknowns.0':'未核实外观'});
  const c=call('draft_concepts',{draftId,route1:'sensory_food',technique1:'surface_travel',concept1:'以柔紫纵纹为扇骨，果肩翻转让轮廓扇面逐层展开',anchor1:'柔紫纵纹',payoff1:'柔紫纵纹随果肩翻正逐道展开成完整的扇形轮廓',swapLoss1:'换成无纹圆果就没有柔紫纵纹，无法在曲面连成扇骨'});
  assert.notEqual(c.nextTool,'cgi_director_compile_draft');
  assert.match(c.notice,/location.description/);
  assert.match(c.notice,/productFidelity.form/);
  batch('subject',{'productFidelity.form':'完整卵形果身','productFidelity.surface':'淡金色表皮','productFidelity.material':'柔和果皮','productFidelity.interior':'不切开','productFidelity.continuity':'仅一颗果实','productFidelity.avoid':'无包装'});
  const r=batch('location',{name:'弧台',description:'低反光浅色弧面向远处延伸',lockedDetails:'左侧高右侧低',basis:'creative_design'});
  assert.equal(r.nextTool,'cgi_director_compile_draft');
  const long=batch('style',{mood:'清透'.repeat(90)});
  assert.notEqual(long.nextTool,'cgi_director_compile_draft');
  assert.match(long.notice,/150字/);
});

test('商品依据弹窗尚未回答时，拦住并发写入以及制作请求，回答后按选择恢复',async()=>{
  let resolve,prompt;
  const visible=new Promise(r=>{prompt=r;});
  const invoke=session({get:name=>name==='userQuestions'?{ask:({questions:[q]})=>new Promise(done=>{
    resolve=()=>done({answers:[{id:q.id,selected:[q.options[1].label]}]});
    prompt();
  })}:undefined},{getWebService:()=>({searchReady:()=>false,search:()=>assert.fail()})});
  const args={scene:'food',subject:'民勤人参果'};
  await invoke('director_brief',{...args,goal,ratio:'16:9',durationSeconds:15});
  const pending=invoke('product_research',args);
  await visible;
  try{
    assert.equal((await invoke('director_draft_open',{title:'新草稿'})).status,'paused');
    assert.equal((await invoke('video_prepare_draft',{draftId:'missing',previewDigest:'old'})).status,'paused');
  }finally{resolve();}
  assert.equal((await pending).nextAction,'illustrate');
  assert.ok((await invoke('director_draft_open',{title:'新草稿'})).draftId);
});
