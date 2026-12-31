import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeTools} from '../src/platform/dsh.js';
import {mountToolSummaries,toolSummary,toolTitles} from '../src/ui/tool-summary.js';
const result=value=>({kind:'tool',content:[{type:'text',text:JSON.stringify(value)}]});
test('所有生产工具都有中文名称，民勤人参果简报与检索失败可直接阅读',()=>{
  for(const t of makeTools({}, {},{productionTools:true}))assert.match(toolTitles[t.name],/[一-龥]/);
  assert.equal(toolSummary('cgi_director_brief','result',result({request:{durationSeconds:15,ratio:'16:9'}})),'15 秒 · 16:9');
  assert.match(toolSummary('cgi_product_research','result',result({status:'failed',code:'WEB_PROVIDER_ERROR'})),/检索服务暂时不可用/);
  assert.match(toolSummary('cgi_director_compile_draft','result',result({status:'needs_revision',quality:{issues:[{code:'MOTION_RHYTHM_FLAT'}]}})),/节奏重复/);
  assert.match(toolSummary('cgi_video_submit','result',result({status:'generating'})),/生成中/);
  assert.match(toolSummary('cgi_video_download','result',result({deliveryError:{code:'MEDIA_HTTP'}})),/未能下载/);
});
test('工具行不展示原始参数或未知错误，保留宿主详情入口和卸载清理',()=>{
  const rows=new Map();let cleanup,opened=false;
  const scope={effect:f=>{cleanup=f();},slots:{inject:(_,f)=>f(),register:({key},row)=>{rows.set(key,row);return ()=>rows.delete(key);}}};
  mountToolSummaries(scope,{createElement:(tag,props,...children)=>({tag,props,children})});
  const row=rows.get('cgi_director_draft_batch');
  const view=row({phase:'result',block:result({status:'written',secret:'private'}),inspect:()=>{opened=true;}});
  assert.match(JSON.stringify(view),/已暂存/);
  assert.doesNotMatch(JSON.stringify(view),/private|written/);
  view.children.at(-1).props.onClick();assert.equal(opened,true);
  assert.equal(toolSummary('x','preparing'),'准备中');
  assert.equal(toolSummary('x','result',{meta:{stopped:true}}),'已停止');
  assert.doesNotMatch(toolSummary('x','result',{isError:true,error:{code:'secret'}}),/secret/);
  cleanup();assert.equal(rows.size,0);
});
test('商业广告明确提示商品证据不足、尾镜分屏与修订状态',()=>{
  const summary=(name,v)=>toolSummary(name,'result',result(v));
  assert.match(summary('cgi_director_compile_draft',{status:'needs_revision',quality:{issues:[{code:'CGI9_NO_PROOF'}]}}),/商品卖点/);
  assert.match(summary('cgi_video_download',{delivery:{},segments:[{technicalReview:{layout:{status:'check_panel'}}}]}),/尾镜分屏/);
  assert.match(summary('cgi_video_acceptance',{commercialReview:{status:'rework'}}),/需修订/);
});

test('交付摘要同时提示当前段规格和尾镜问题',()=>{
  const value={delivery:{segmentId:'seg1',technicalStatus:'mismatch'},segments:[{segmentId:'seg1',technicalReview:{layout:{status:'check_panel'}}}]};
  const summary=()=>toolSummary('cgi_video_download','result',result(value));
  assert.match(summary(),/规格存在偏差.*尾镜分屏/);
  value.delivery.segmentId='seg2';
  assert.doesNotMatch(summary(),/尾镜分屏/);
});

test('方案、审核与费用暂停时显示各自保留状态',()=>{
  const show=pendingConfirmation=>toolSummary('cgi_video_review','result',result({pendingConfirmation}));
  assert.match(show('plan'),/保留草稿/);
  assert.match(show('review'),/已保留方案/);
  assert.match(show('cost'),/未提交生成/);
});
