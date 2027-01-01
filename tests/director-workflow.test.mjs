import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeTools} from '../src/platform/dsh.js';
import {createPerformanceTracker} from '../src/platform/performance.js';
import {sessionOwner} from '../src/businesses/video/store.js';
import {createDirectorDrafts} from '../src/platform/director-drafts.js';
import {createDirectorIntent} from '../src/platform/director-intent.js';
import {physicalAdvice} from '../src/businesses/director/ad-decision.js';

const request={scene:'food',subject:'民勤人参果',goal:'制作 CGI 商品广告',visualApproach:'cgi_tvc',durationSeconds:15,ratio:'16:9'};
function session(id,text='生成一个15S的民勤人参果CGI视频'){
  return {agent:{session:{id,header:{agentPreset:'metaontic-cgi-director'},readEvents:async()=>[
    {type:'turn/start',seq:1},{type:'user/message',seq:2,data:{source:{kind:'user'},content:[{type:'text',text}]}},
    {type:'user/message',seq:3,data:{source:{kind:'runtime-context'},content:[{type:'text',text:'产地是甘肃民勤'}]}}
  ]}}};
}
function tools(config={},deps={},ctx={}){
  const map=new Map(makeTools(ctx,config,{productionTools:true,...deps}).map(t=>[t.name,t]));
  return (exec,name,args)=>map.get('cgi_'+name).execute(args,exec);
}
test('用户只给商品名时不认定产地或拼入搜索，明确说出产地则保留',async()=>{
  const research={search:args=>args},call=tools({},{research});
  for(const [i,text] of ['生成民勤人参果广告','产地不是甘肃民勤','这批民勤人参果，产地是甘肃民勤'].entries()){
    const exec=session('source'+i,text);
    const origin='甘肃民勤',brief=await call(exec,'director_brief',{...request,origin});
    assert.equal(brief.request.origin,i===2?origin:undefined);
    assert.equal(Boolean(brief.originNotice),i!==2);
    assert.equal(brief.cgiCreativeRoutes.routes.some(r=>r.id==='origin_metaphor'),i===2);
    const result=await call(exec,'product_research',{subject:request.subject,scene:'food',origin});
    assert.equal(result.origin,brief.request.origin);
  }
});
test('规则常见别名正常加载，未知模块仍被拒绝',async()=>{
  const call=tools(),exec=session('alias');
  await call(exec,'director_brief',request);
  const base={scene:'food',task:'creative'};
  const rules=await call(exec,'director_rules',{...base,extras:['product-cognition','cgi-production-design']});
  assert.ok(rules.modules.includes('knowledge/product-knowledge.md'));
  assert.ok(rules.modules.includes('knowledge/compact-cgi.md'));
  await assert.rejects(async()=>call(exec,'director_rules',{...base,extras:['../secret']}),/extras/);
});
test('写完场景后不预读视觉及镜头定义，编辑阶段自动下发，初稿立即提醒物理因果',async()=>{
  const call=tools(),exec=session('fields');
  await call(exec,'director_brief',request);
  const {draftId}=await call(exec,'director_draft_open',{title:'清露'});
  const outline=await call(exec,'director_draft_outline',{draftId,hook:'清露沿紫纹滑下',development:'露珠汇到果尖，压得果实一倾，滚下金色沙丘。',ending:'定格整果'});
  assert.match(outline.creativeHint,/支点/);
  assert.ok(physicalAdvice('果尖汇拢的清露使果实重心越过支撑点',request));
  assert.ok(physicalAdvice('果尖悬露压得果实越过支撑点',request));
  assert.equal(physicalAdvice('沙坡塌落使果实滚动，露珠沿表面滑落',request),undefined);
  const product=await call(exec,'director_draft_patch',{draftId,section:'subject',entryId:'fruit',path:'kind',text:'product'});
  assert.ok(product.fieldGuide.visualDesign&&product.fieldGuide.motionArt);
  await call(exec,'director_draft_patch',{draftId,section:'location',entryId:'studio',path:'name',text:'虚拟棚'});
  for(const section of ['visualDesign','motionArt','shot']){
    const result=await call(exec,'director_draft_fields',{section,refresh:true});
    assert.deepEqual(section==='shot'?result.deferred:result.alreadyProvided,[section]);
    assert.deepEqual(result.sections,{});
  }
  const result=await call(exec,'director_draft_patch',{draftId,section:'campaign',path:'concept',text:'果纹投影'});
  assert.deepEqual(result.alreadyProvided,['visualDesign','motionArt']);
});
test('初稿只保留固定标签，跨会话默认关闭，开启后独立新片可参考未审核初稿',async()=>{
  for(const enabled of [false,true]){
    const call=tools({shareCreativeHistory:enabled}),exec=session('first');
    const fresh={...request,briefMode:'new'};
    await call(exec,'director_brief',fresh);
    const {draftId}=await call(exec,'director_draft_open',{title:'秘密标题'});
    await call(exec,'director_draft_outline',{draftId,hook:'水滴滑过私有文字',development:'整果滚下沙丘',ending:'倒影映入镜面'});
    const other=session('another');
    const next=await call(other,'director_brief',fresh);
    if(!enabled)assert.equal(next.creativeVariation,undefined);
    else{
      assert.deepEqual(next.creativeVariation.draftMotifs,['水滴滑落','沙丘滚落']);
      assert.doesNotMatch(JSON.stringify(next.creativeVariation),/私有文字|秘密标题|first/);
      const open=await call(other,'director_draft_open',{title:'再创作'});
      const outline=await call(other,'director_draft_outline',{draftId:open.draftId,hook:'露珠滑落',development:'滚下沙坡',ending:'涟漪'});
      assert.match(outline.creativeHint,/近期同商品已使用/);
    }
  }
});
test('规格弹窗单独计时，重复使用已选规格不重复扣除',async()=>{
  let now=0;
  const exec=session('clock'),intent=createDirectorIntent();
  const tracker=createPerformanceTracker({clock:()=>now,creationIdFor:e=>intent.creationId(e)});
  const call=tools({},{intent,performance:tracker},{get:name=>name==='userQuestions'?{ask:async()=>{
    now+=106000;
    return {answers:[{id:'cgi_ratio',selected:['16:9 横屏']}]};
  }}:undefined});
  const {ratio,...args}=request;
  const brief=await call(exec,'director_brief',args);
  await call(exec,'director_brief',args);
  const {draftId}=await call(exec,'director_draft_open',{title:'清露'});
  now+=31000;
  await call(exec,'director_draft_outline',{draftId,hook:'开场',development:'转折',ending:'收尾'});
  const t=tracker.report(sessionOwner(exec)).creations[brief.creationId].timeline;
  assert.equal(t.specPopupMs,106000);
  assert.equal(t.firstScriptMs,137000);
  assert.equal(t.firstScriptExcludingSpecsMs,31000);
});
test('编号镜头省略起点时显示完整时间轴，未填写末镜终点时不提前展示',()=>{
  const drafts=createDirectorDrafts(),owner='view';
  const {draftId}=drafts.open({compact:true,title:'清露'},request,owner);
  const patch=(shotNo,fields)=>drafts.patch({draftId,section:'shot',shotNo,fields},owner);
  patch(1,[{path:'action',text:'开始'},{path:'endMs',number:5000}]);
  assert.equal(patch(2,[{path:'action',text:'转折'}]).scriptPreview,undefined);
  const r=patch(2,[{path:'endMs',number:15000}]);
  assert.equal(r.scriptPreview.kind,'timeline');
  assert.equal(r.scriptPreview.lines[1].startMs,5000);
  assert.deepEqual(drafts.execute({action:'status',draftId},owner).scriptPreview,r.scriptPreview);
});

test('单条主体与场景省略编号可续写，多条不猜目标，不改写已有数据',async()=>{
  const call=tools(),exec=session('automatic-id');
  await call(exec,'director_brief',request);
  const {draftId}=await call(exec,'director_draft_open',{title:'自动编号'});
  const visual={draftId,section:'visualDesign',path1:'visualDesign.escalation',value1:'随晨光揭晓'};
  assert.equal((await call(exec,'director_draft_batch',visual)).committed,true);
  assert.equal((await call(exec,'director_draft_batch',{...visual,path2:'escalation',value2:'冲突'})).committed,false);
  for(const section of ['subject','location']){
    const first=await call(exec,'director_draft_batch',{draftId,section,path1:'name',value1:'第一条'});
    assert.equal(first.entryId,section+'_1');
    const patch=(entryId,text)=>call(exec,'director_draft_patch',{draftId,section,...(entryId?{entryId}:{}),path:'name',text});
    assert.equal((await patch(null,'继续')).entryId,first.entryId);
    assert.equal((await patch('second','第二条')).committed,true);
    const rejected=await patch(null,'不明确');
    assert.equal(rejected.committed,false);
    assert.match(rejected.issues[0].message,/entryId.*name/);
    assert.equal((await patch('second','修订')).committed,true);
  }
});

test('批量初稿共享创意检查和避重，用户开启共享后只记录固定标签',async()=>{
  const call=tools({shareCreativeHistory:true}),exec=session('batch-outline');
  const fresh={...request,briefMode:'new'};
  await call(exec,'director_brief',fresh);
  const {draftId}=await call(exec,'director_draft_open',{title:'盘心'});
  const result=await call(exec,'director_draft_batch',{draftId,section:'treatment',
    path1:'hook',value1:'微距紫纹',path2:'development',value2:'整果滚入浅凹陶盘',path3:'ending',value3:'落在盘心'});
  assert.match(result.creativeHint,/可见转折/);
  const other=await call(session('other-outline'),'director_brief',fresh);
  assert.deepEqual(other.creativeVariation.draftMotifs,['陶盘滚动']);
});

test('建稿合写三段初稿仅展示一次，重试保留原句，部分输入可续写',async()=>{
  const call=tools(),exec=session('open-lines');
  await call(exec,'director_brief',request);
  const args={title:'果肩',hook:'初见弧线',development:'沿着果肩拉远',ending:'整果定格'};
  const opened=await call(exec,'director_draft_open',args);
  assert.equal(opened.scriptPreview.kind,'outline');
  assert.ok(opened.fieldGuide.subject);
  const again=await call(exec,'director_draft_open',{...args,hook:'不覆盖'});
  assert.equal(again.draftId,opened.draftId);
  assert.equal(again.resumed,true);
  const status=await call(exec,'director_draft',{draftId:again.draftId,action:'status'});
  assert.equal(status.scriptPreview.lines[0].text,args.hook);
  const partial=await call(exec,'director_draft_open',{title:'新稿',hook:'未完'});
  assert.equal(partial.committed,false);
  assert.ok(partial.draftId);
});

test('同一商品三案合写，剔除虚构结构，按分数选中且保留明确有效选案',async()=>{
  for(const specified of [false,true]){
    const drafts=createDirectorDrafts(),call=tools({},{drafts}),exec=session('rank'+specified);
    await call(exec,'director_brief',{...request,goal:'专业模式商品 CGI 广告'});
    const {draftId}=await call(exec,'director_draft_open',{title:'果纹三案'});
    const write=(section,fields)=>call(exec,'director_draft_batch',{draftId,section,...fields});
    await write('subject',{path1:'kind',value1:' PRODUCT ',path2:'appearance',value2:'果皮上有紫色纵纹',path3:'knowledge.status',value3:'illustrative'});
    const data={draftId,...(specified?{selectedRoute:'geometric_space'}:{})};
    const ideas=[
      ['micro_world','surface_travel','紫色纵纹化作导流槽','紫色纵纹化作导流槽引导露珠','没有紫色纵纹水滴就无法汇集'],
      ['surreal_scale','scale_transition','紫色纵纹与地平线重合','地平线拉远与紫色纵纹重合','没有紫色纵纹就无法接续地平线'],
      ['geometric_space','geometric_motion','果实滚动时紫色纵纹拼成拱门','紫色纵纹投影拼成拱门','紫色纵纹决定拱门的边界位置']
    ];
    for(const [i,[route,technique,concept,payoff,swapLoss]] of ideas.entries())
      for(const [key,v] of Object.entries({route,technique,concept,payoff,swapLoss,anchor:'紫色纵纹'}))data[key+(i+1)]=v;
    const go=args=>call(exec,'director_draft_concepts',args);
    assert.equal((await go({...data,route3:'invalid'})).committed,false);
    const result=await go(data);
    assert.equal(result.committed,true,JSON.stringify(result.issues));
    const check=result.conceptPreflight;
    assert.equal(check.ready,true,JSON.stringify(check));
    assert.equal(check.ranking.rows[0].eligible,false);
    assert.equal(check.ranking.recommendedRoute,'surreal_scale');
    const selected=specified?'geometric_space':'surreal_scale';
    assert.equal(check.selectedRoute,selected);
    assert.equal((await go(data)).committed,false);
    const read=()=>drafts.read(draftId,sessionOwner(exec)).storyboard.visualDesign;
    assert.equal(read().creativeSelection.selectedRoute,selected);
    assert.equal(read().creativeSelection.candidates[1].feature.statement,'果皮上有紫色纵纹');
    const fix=await write('visualDesign',{path1:'visualDesign.candidates[0].anchor',value1:'纵纹',path2:'heroHoldMs',value2:'1500'});
    assert.equal(fix.committed,true);
    assert.equal(read().heroHoldMs,1500);
    assert.equal(read().creativeSelection.candidates[0].anchor,'纵纹');
    // A pre-shot edit changes the winning route only for an automatic pick.
    const revised=await write('visualDesign',{path1:'candidates.1.concept',value1:'紫色纵纹化作导流槽聚拢水珠'});
    assert.equal(revised.conceptPreflight.ready,true,JSON.stringify(revised.conceptPreflight));
    assert.equal(revised.conceptPreflight.selectedRoute,'geometric_space');
    assert.equal(read().creativeSelection.selectedRoute,'geometric_space');
    const restored=await write('visualDesign',{path1:'candidates.1.concept',value1:ideas[1][2]});
    assert.equal(restored.conceptPreflight.selectedRoute,selected);
    const status=await call(exec,'director_draft',{action:'status',draftId});
    assert.equal(status.conceptPreflight.selectedRoute,selected);
    assert.equal((await call(exec,'director_draft_patch',{draftId,section:'shot',shotNo:1,path:'action',text:'弧线投影'})).committed,true);
    await write('visualDesign',{path1:'candidates.1.concept',value1:'紫色纵纹化作导流槽聚拢水珠'});
    assert.equal(read().creativeSelection.selectedRoute,selected);
    assert.equal((await write('visualDesign',{path1:'heroHoldMs',value1:'1.5秒'})).committed,false);
    assert.equal(read().heroHoldMs,1500);
  }
});
