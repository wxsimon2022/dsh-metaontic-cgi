import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decideAds,validateAds,rankAds} from '../src/businesses/director/ad-decision.js';
import {assessCommercialSamples} from '../src/businesses/director/commercial-direction.js';
import {commercialReview} from '../src/businesses/director/commercial-review.js';

function design(payoff='河道与紫色纵纹重合'){
  const feature={statement:'果皮带紫色纵纹'};
  const candidates=[
    {route:'micro_world',anchor:'紫色纵纹',feature,concept:payoff,payoff,swapLoss:'没有紫色纵纹就无法接续河道'},
    {route:'surreal_scale',anchor:'紫色纵纹',feature,concept:'紫色纵纹投影',payoff:'紫色纵纹投影拼成峡谷',swapLoss:'紫色纵纹缺失将失去峡谷的两岸'},
    {route:'geometric_space',anchor:'紫色纵纹',feature,concept:'紫色纵纹引导折面',payoff:'折面沿紫色纵纹闭合',swapLoss:'紫色纵纹决定了折面的边界'}
  ];
  return {shots:[{id:'peak',action:payoff}],visualDesign:{climaxShotId:'peak',creativeSelection:{candidates,selectedRoute:'micro_world'}}};
}
test('15 秒人参果反例：微距、清晰和商品原词不能让滚盘获胜',()=>{
  const s=design('水珠沿紫色纵纹滑落，滚入盘子，微距清晰呈现紫色纵纹，背景变成金色');
  const issues=[];
  const decision=validateAds(s,{goal:'15秒人参果CGI广告'},(...args)=>issues.push(args));
  assert.deepEqual(decision.alternatives,['surreal_scale','geometric_space']);
  assert.equal(issues[0][1],'error');
  assert.match(issues[0][3],/surreal_scale/);
  assert.deepEqual(issues[0][4],['peak']);
  assert.equal(decideAds(s,{goal:'不要水珠滑落和滚入盘子'}).winner.problems.length,1);
  assert.deepEqual(decideAds(s,{goal:'指定水珠滑落，果实滚入盘子'}).winner.problems,[]);
  assert.deepEqual(decideAds(s,{referenceStyleRequired:true}).winner.problems,[]);
});
test('可使用辅助水滴，不能用无关转场或另一个商品特征顶替选案',()=>{
  const s=design('水珠滑落，河道与紫色纵纹重合');
  assert.deepEqual(decideAds(s,{}).winner.problems,[]);
  s.shots[0].action='转场后镜头拉远';
  assert.match(decideAds(s,{}).winner.problems.join(),/action/);
  const [a,b]=s.visualDesign.creativeSelection.candidates;
  a.anchor='金色星点';
  assert.match(decideAds(s,{}).winner.problems.join(),/原文/);
  b.swapLoss=a.swapLoss;
  assert.equal(decideAds(s,{}).duplicate,true);
});
test('跨品类检查商品专属转折，拒绝将三个不同名称的同一创意当成三案',()=>{
  for(const [anchor,payoff] of [['网纹','网纹与城市路网重合'],['棱线','棱线投影拼成山脊'],['双果梗','双果梗交汇构成拱门'],['切面瓶盖','切面瓶盖折射出光谱'],['贯穿尾灯','贯穿尾灯接成地平线']]){
    const s=design(payoff),[a,b]=s.visualDesign.creativeSelection.candidates;
    Object.assign(a,{anchor,feature:{statement:anchor},swapLoss:anchor+'消失则投影关系断开'});
    assert.deepEqual(decideAds(s,{}).winner.problems,[]);
    b.payoff=payoff.replace(anchor,b.anchor);
    assert.equal(decideAds(s,{}).duplicate,true);
  }
});
test('样本验收需同时有峰值两侧的帧和具名特征观察',()=>{
  const decision=validateAds(design(),{},assert.fail);
  const plan={decision,roles:{climax:'peak'},beats:[{shotId:'peak',timeMs:2000}],sensory:{}};
  const frames=[1800,2100].map(timeMs=>({timeMs,plannedShotId:'peak',frameId:String(timeMs)}));
  const row={dimension:'creative_execution',status:'no_issue_seen',observation:'很有创意',frames};
  const check=()=>assessCommercialSamples(plan,['peak'],[row])[0];
  assert.equal(check().status,'insufficient');
  assert.equal(commercialReview([row],[],decision).items[2].points,null);
  row.observation='河道拉远后露出紫色纵纹';
  assert.equal(check().status,'sampled');
  frames.pop();
  assert.equal(check().status,'insufficient');
  Object.assign(row,{status:'issue',severity:'major',plannedShotIds:['peak']});
  assert.equal(commercialReview([row],[],decision).status,'rework');
});

test('悬浮和环绕不能单独替代商品转折，用户指定动作和真实特征带来的变化优先',()=>{
  for(const action of ['果实悬空转动','金砂沿表面盘旋','光点环绕果肩']){
    const s=design(action+'，展示紫色纵纹');
    assert.match(decideAds(s,{}).winner.problems.join(''),/辅助/);
    assert.deepEqual(decideAds(s,{goal:'指定'+action}).winner.problems,[]);
    assert.deepEqual(decideAds(design(action+'，河道与紫色纵纹重合'),{}).winner.problems,[]);
  }
});

test('特征与变化分句时提示缩短锚点，修正后允许滚动作为辅助动作',()=>{
  const s=design('果实滚下沙丘，紫色纵纹，线条变成河网');
  assert.match(decideAds(s,{}).winner.problems.join(''),/同一小句/);
  assert.deepEqual(decideAds(design('果实滚下沙丘，紫色纵纹接成河网'),{}).winner.problems,[]);
});

test('滚动后由同一紫纹形成中轴可复核，颜色冲突、否定结果和背景变化不能代替转折',()=>{
  const s=design('紫色纵纹随整果滚动依次旋开，越脊落盘的回弹使最宽紫纹反向扫回并正对主光，在果肩亮带下形成清晰紫色中轴。');
  const issues=[];
  validateAds(s,{},(...args)=>issues.push(args));
  assert.deepEqual(issues.map(i=>i.slice(0,2)),[['CGI10_FEATURE_REVIEW','warning']]);
  for(const text of ['红纹形成中轴','紫纹无法形成中轴','背景变成紫纹','紫纹清晰可见']){
    assert.ok(decideAds(design('紫色纵纹随整果滚动，'+text),{}).winner.problems.length,text);
  }
});

test('人参果会话中的否定布局、视觉证据与商品名称',async()=>{
  const {layoutRequested,travelOnly}=await import('../src/businesses/director/commercial-gates.js');
  const {identityEvidence}=await import('../src/platform/draft-creative.js');
  const request={subject:'民勤人参果',goal:'不使用分屏、光轨或装饰图形'};
  assert.equal(layoutRequested(request),false);
  assert.equal(layoutRequested({...request,goal:'不使用光轨，但改为分屏'}),true);
  assert.equal(travelOnly('每道紫纹的宽窄、边缘细微色差与果肩弧面在旋转中清楚可辨','紫色纵向条纹',request,'produce'),false);
  assert.equal(travelOnly('整果旋转，背景纹理清楚可辨','紫色纵向条纹',request,'produce'),true);
  const evidence=statement=>identityEvidence({},request,{aspect:'identity',basis:'user',statement});
  assert.equal(evidence('商品名称为民勤人参果。'),request.subject);
  assert.equal(evidence('商品名称为民勤人参果，产自民勤。'),undefined);
});

test('色纹不能作为导流结构依据，保留光学揭晓和有依据的沟槽',()=>{
  const s=design('紫色纵纹化作导流槽，让外附露珠沿纹汇成果腰的晶亮晨线');
  assert.match(decideAds(s,{}).winner.problems.join(''),/导流结构/);
  s.visualDesign.creativeSelection.candidates[0].feature={statement:'紫色纵纹处有导流槽',basis:'known_feature'};
  assert.deepEqual(decideAds(s,{}).winner.problems,[]);
  assert.deepEqual(decideAds(design('紫色纵纹与晨光边缘重合，露珠沿果肩曲面滑落'),{}).winner.problems,[]);
});

test('物理冲突覆盖硬质变形、密封、重力、受力，并保留有依据的例外',async()=>{
  const {physicalConflicts}=await import('../src/businesses/director/ad-decision.js');
  for(const text of ['水滴仅靠重力向上流动，镜头不使用分屏','未开封的瓶内饮料从瓶口流出，外壁有水珠','玻璃瓶像软糖一样拉伸','密封完好的瓶内饮料流出','水珠仅靠重力向上加速','果实从静止开始无外力自行滚动'])
    assert.equal(physicalConflicts(text).length,1,text);
  for(const text of ['玻璃瓶旁边的软管弹性拉伸','玻璃瓶里的软糖像软糖一样弹性拉伸','玻璃瓶倒影像软糖一样拉伸','未开封瓶身外壁的水珠流出画面','禁止水珠仅靠重力向上加速','惯性驱动果实上坡'])
    assert.deepEqual(physicalConflicts(text),[],text);
  assert.deepEqual(physicalConflicts('水珠仅靠重力向上加速',{goal:'反重力风格'}),[]);
  assert.equal(physicalConflicts('水珠仅靠重力向上加速',{goal:'不要反重力特效'}).length,1);
});

test('只陈述外观的候选不能自动胜出，尊重静物指令和有变化的揭晓',()=>{
  const s=design('紫色纵纹清晰可见');
  const candidates=s.visualDesign.creativeSelection.candidates;
  assert.match(decideAds(s,{}).winner.problems.join(''),/静态外观/);
  assert.equal(rankAds(candidates,{}).rows[0].eligible,false);
  assert.equal(rankAds(candidates.slice(0,1),{}).recommendedRoute,null);
  assert.equal(rankAds(candidates,{goal:'不要静物展示'}).rows[0].eligible,false);
  assert.equal(rankAds(candidates,{goal:'静物定格展示'}).rows[0].eligible,true);
  assert.equal(rankAds(candidates,{goal:'最后一秒定格'}).rows[0].eligible,false);
  assert.deepEqual(decideAds(design('光影移开露出紫色纵纹，果肩清晰可见'),{}).winner.problems,[]);
});
