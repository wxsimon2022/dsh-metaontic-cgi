import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cgiStory,applyCreativeLabFixture} from './fixtures/cgi-story.mjs';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {interpretVisualChecks,requiredVisualDimensions} from '../src/businesses/director/visual-review.js';
import {referenceScope} from '../src/assets/transport.js';
import {createVideoMonitor} from '../src/platform/video-monitor.js';
import {productMechanisms} from '../src/businesses/director/product-mechanisms.js';

const source=()=>applyCreativeLabFixture(cgiStory());
const cfg=resolveConfig({apiKey:'local-test',referenceImages:true,inlineImages:true},{});
const compile=(s,opts)=>compileDirectorSource(s,cfg.route,opts).spec;
test('禁令、剪辑、画面原色和旁白矛盾不能通过制作预检',()=>{
  for(const ban of ['禁止悬浮','不要光环','固定机位','一镜到底']){
    const s=source();s.creative.request.constraints=[ban];
    assert.equal(compile(s).quality.readyForReview,false,ban);
  }
  const s=source();s.storyboard.visualBible.subjects[0].appearance='绿色苹果';
  assert(compile(s).quality.issues.some(x=>x.code==='CGI_PRODUCT_COLOR_CONFLICT'));
  const a=source();Object.assign(a.creative.request,{constraints:['无旁白'],generateAudio:true,narration:'天水花牛。'});
  a.storyboard.shots[0].narration='天水花牛。';
  assert(compile(a).quality.issues.some(x=>x.code==='CGI_NARRATION_CONFLICT'));
});
test('同品类按用户事实选择拍法，不跨商品复制',()=>{
  const plan=fact=>productMechanisms('produce',{subject:'测试商品',facts:[fact]}).candidates[0];
  assert.notEqual(plan('可见网纹').camera,plan('轮廓圆形').camera);
  assert.equal(plan('未知纹理').evidence,undefined);
});
test('细节、包装图经真实编译传递，均不提供整品证据',()=>{
  const s=source(),story=s.storyboard,p=story.visualBible.subjects[0];
  story.references=['detail','packaging'].map(id=>({id,kind:'image',role:'reference_image',attachmentId:id,scope:referenceScope(id)}));
  p.referenceIds=['detail','packaging'];p.basis='reference';
  story.groups=[{id:'seg1',shotIds:story.shots.map(s=>s.id),referenceIds:p.referenceIds}];
  const spec=compile(s,{attachmentLookup:id=>({materialSource:'product_asset_pack',referenceScope:referenceScope(id),productName:p.name,contentSha256:'a'.repeat(64)})});
  assert.match(spec.plan.segments[0].prompt,/@图片1 .*局部纹理/);
  assert.match(spec.plan.segments[0].prompt,/@图片2 .*包装形制/);
  assert.equal(spec.quality.productVisualContract.products[0].evidenceState,'illustration_or_partial');
});
test('参考片转折 20% 和 85% 改变执行词，保留原片段边界且不注入参考片内容',()=>{
  const s=source(),profileId='a'.repeat(64);
  s.storyboard.visualDesign.motionDesign.referenceTransfer={profileId,adaptations:[{techniqueId:'rhythm',shotIds:['s1','s2'],originalDesign:'用当前商品的棱线做快慢交接'}]};
  const at=t=>compile(s,{referenceLookup:()=>({profileId,durationMs:20000,techniques:[{techniqueId:'rhythm',status:'observed'}],
    beats:[{fromMs:0,toMs:t,visibleChange:'绝不复制的品牌'},{fromMs:t,toMs:20000}]})}).plan.segments[0];
  assert.match(at(4000).prompt,/0–2秒、2–10秒/);
  assert.match(at(17000).prompt,/0–8.5秒、8.5–10秒/);
  assert.doesNotMatch(at(4000).prompt,/绝不复制的品牌/);
  assert.equal(at(4000).endMs,10000);
});
test('开场两帧不足以证明中后段，区分未抽样与未引用',()=>{
  const frames=['a','b','c'].map((frameId,i)=>({frameId,timeMs:100*i,plannedShotId:i<2?'s1':'s2'}));
  const checks=Object.keys(requiredVisualDimensions(true)).map(dimension=>({dimension,status:dimension==='identity'?'uncertain':'no_issue_seen',frameIds:['a','b'],observation:'仅核对开场'}));
  const r=interpretVisualChecks({frames,references:[]},checks,{productIdea:true,shotIds:['s1','s2','s3','s4']});
  assert.equal(r.status,'inconclusive');assert.deepEqual(r.missingShotIds,['s2','s3','s4']);
  assert.equal(r.coverage[1].sampled,true);assert.equal(r.coverage[2].sampled,false);
});
test('重启恢复超过并发上限的任务，跳过已替换任务，绝不提交',async()=>{
  const seen=[],view=id=>({segments:[{segmentId:'s',taskId:id,state:'running'}]});
  const m=createVideoMonitor({
    recoverMonitors:async()=>['p1','p2','p3'].map(id=>({projectId:id,owner:'u',segmentId:'s',taskId:id,view:view(id)})),
    read:async id=>view(id==='p2'?'changed':id),
    status:async id=>{seen.push(id);return {segments:[]};}
  },{maxActive:1,pause:async()=>{}});
  await m.restore();await new Promise(resolve=>setImmediate(resolve));m.close();
  assert.deepEqual(seen,['p1','p3']);
});
test('V19 清除与原始旁白冲突的静音模板，保留逐字台词',()=>{
  const s=source();Object.assign(s.creative.request,{generateAudio:true,narration:'天水花牛。'});
  s.storyboard.shots[0].narration='天水花牛。';
  const prompt=compile(s).plan.segments[0].prompt;
  assert.doesNotMatch(prompt,/无原生音频/);assert.match(prompt,/“天水花牛。”/);
  assert(prompt.length<compile(s,{compilerMode:'previous'}).plan.segments[0].prompt.length);
});
