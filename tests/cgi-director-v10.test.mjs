import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decideAds,validateAds} from '../src/businesses/director/ad-decision.js';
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
