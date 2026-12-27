import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewQuestion,costQuestion,reconcileQuestion} from '../src/businesses/video/confirmation.js';
import {DEFAULT_MODEL} from '../src/settings/constants.js';
const project=(spec={},extra={})=>({route:{provider:'metaontic'},spec:{title:'民勤金红宝蜜瓜宣传片',ratio:'16:9',resolution:'480p',generateAudio:true,plan:{totalDurationMs:10000,segments:[{id:'seg1'}]},...spec},...extra});
const body={duration:10,ratio:'16:9',resolution:'480p',generate_audio:true,model:DEFAULT_MODEL};
test('普通单段方案和付费确认只显示必要信息，且授权文案明确区分',()=>{
  const p=project();
  assert.deepEqual(reviewQuestion(p),{id:'film_review',header:'确认方案',
    question:'《民勤金红宝蜜瓜宣传片》\n10秒 · 16:9 · 480p · 原生音频开\n确认上方方案？本次不扣费。',approveLabel:'确认方案',rejectLabel:'修改方案'});
  assert.deepEqual(costQuestion(p,body,0,0),{id:'film_cost',header:'确认付费',
    question:'《民勤金红宝蜜瓜宣传片》\n10秒 · 16:9 · 480p · 原生音频开\nMetaOntic AI · Seedance 2.0 mini\n暂无可靠报价，按渠道实际用量收费。',
    approveLabel:'付费生成',rejectLabel:'暂不生成'});
});
test('真实性风险简短保留，不重复研究结果、创意、镜头或原始提示词',()=>{
  const p=project({quality:{productFidelity:{products:[{referenceBound:false,sourceDeclared:false}],locations:[{basis:'creative_design'}],notice:'很长的报告'.repeat(60)},
    productKnowledge:{products:[{name:'超长商品资料'.repeat(20)}]},issues:[{message:'很长的编辑建议'.repeat(40)}]},storyboard:{campaign:{concept:'长创意'.repeat(100)}}});
  const q=reviewQuestion(p);
  assert.match(q.question,/未绑定实物的商品为 AI 示意/);assert.match(q.question,/部分场景为创意示意/);
  assert.doesNotMatch(q.question,/很长|超长|长创意/);assert.ok(q.question.length<100);
  p.spec.quality.productFidelity.products=[{referenceBound:true,sourceDeclared:true,referenceScopes:['product_interior']}];
  assert.match(reviewQuestion(p).question,/整品外观没有实物参考/);
});
test('多段、重拍、定制模型、图片发送的实质信息不因缩短弹窗丢失',()=>{
  const p=project({title:'一个非常长的项目标题'.repeat(12),plan:{totalDurationMs:24000,segments:[{id:'a'},{id:'b'}]},ratio:'9:16',resolution:'720p',generateAudio:false},{route:{provider:'ark'},take:{number:2}});
  const review=reviewQuestion(p),cost=costQuestion(p,{...body,duration:12,ratio:'9:16',resolution:'720p',generate_audio:false,model:'ep-custom-seedance'},1,2);
  assert.match(review.question,/24秒 · 9:16 · 720p · 原生音频关 · 2段/);
  assert.match(review.question,/重拍第 2 版/);
  assert.match(cost.question,/第 2\/2 段/);assert.match(cost.question,/12秒 · 9:16 · 720p · 原生音频关/);
  assert.match(cost.question,/火山方舟 · ep-custom-seedance/);
  assert.match(cost.question,/发送 2 张用户图片至火山方舟/);assert.match(cost.question,/按渠道实际用量收费/);
  assert.ok(cost.question.includes('…'));assert.ok(cost.question.length<200);
});
test('异常提交恢复只询问原任务关联，保留原任务ID和不重发语义',()=>{
  assert.deepEqual(reconcileQuestion('task-recovered'),{id:'film_reconcile',header:'关联原任务',
    question:'任务 ID：task-recovered\n请确认是上次提交的原任务。仅关联，不重新生成或收费。',approveLabel:'确认关联',rejectLabel:'取消'});
});
