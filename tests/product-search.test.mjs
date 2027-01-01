import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProductResearch} from '../src/businesses/director/product-research.js';
import {makeTools} from '../src/platform/dsh.js';
const args={subject:'民勤人参果',origin:'民勤',variety:'测试品种',scene:'agriculture'};
const exec={agent:{session:{id:'search-test',header:{agentPreset:'metaontic-cgi-director'}}}};
const official='deepseek-official',quote='这是测试样品的外观描述';
function mock(calls){
  const provider={id:official,available:()=>true,ready:()=>true,search:({query})=>{
    calls.push(query);return {sources:[{url:'https://example.org/item',summary:quote}]};
  }};
  return {selectSearchProvider:()=>({id:'deepseek-search-api'}),listProviders:()=>({search:[provider]}),
    searchProviders:new Map([[official,provider]]),search:()=>{calls.push('primary');throw Error('DeepSeek API error (HTTP 403) secret-data');}};
}
test('并发检索只弹窗一次，授权后按去重的商品和品种检索，错误脱敏',async()=>{
  const calls=[],service=mock(calls);
  const ctx={get:name=>name==='userQuestions'?{ask:async({questions:[q]})=>{
    calls.push(q.id);assert.doesNotMatch(q.question,/secret-data/);
    return {answers:[{id:q.id,selected:[q.options[0].label]}]};
  }}:undefined};
  const tool=makeTools(ctx,{},{getWebService:()=>service}).find(t=>t.name==='cgi_product_research');
  const [a,b]=await Promise.all([tool.execute(args,exec),tool.execute(args,exec)]);
  assert.deepEqual(calls,['primary','cgi_search_fallback','民勤人参果 测试品种 品种 外观']);
  assert.equal(a.status,'found');assert.equal(a.receiptId,b.receiptId);
  assert.equal(a.primaryFailure.httpStatus,403);assert.doesNotMatch(JSON.stringify(a),/secret-data/);
});
test('拒绝、禁用、取消、未就绪、空结果或来源不可引用均不追加检索',async()=>{
  for(const mode of ['decline','off','cancel','unready','empty','filtered']){
    const calls=[],service=mock(calls),controller=new AbortController();
    if(mode==='unready')service.searchProviders.get(official).ready=()=>false;
    if(['empty','filtered'].includes(mode))service.search=()=>({sources:mode==='empty'?[]:[{url:'invalid'}]});
    const research=createProductResearch(()=>service,{config:{searchFallback:mode!=='off'},ask:()=>{
      calls.push('ask');if(mode==='cancel')controller.abort();return {approved:mode==='cancel'};
    }});
    const r=await research.search(args,'owner',{signal:controller.signal});
    assert.deepEqual(calls,['empty','filtered'].includes(mode)?[]:['decline','cancel'].includes(mode)?['primary','ask']:['primary']);
    assert.equal(r.diagnosis?.reason,mode==='cancel'?undefined:['empty','filtered'].includes(mode)?mode:'permission');
    if(mode==='cancel')assert.equal(r.status,'cancelled');
    assert.doesNotMatch(JSON.stringify(r),/secret-data/);
  }
});
test('指定渠道只复用本会话同商品同品种已引用的原文',async()=>{
  const calls=[],service=mock(calls);
  const r=createProductResearch(()=>service,{config:{searchChannel:official}});
  const a=await r.search(args,'owner',exec);
  r.remember('owner',[{name:args.subject,knowledge:{researchId:a.receiptId,facts:[quote,'虚构的测试描述'].map(evidence=>({basis:'research',sourceId:'s1',evidence}))}}]);
  const b=await r.search({...args,scene:'food'},'owner',exec);
  assert.deepEqual(b.citations,[{sourceId:'s1',quote}]);assert.equal(b.receiptId,a.receiptId);
  await r.search({...args,variety:'另一品种'},'owner',exec);
  await r.search(args,'different',exec);
  assert.equal(calls.length,3);assert(!calls.includes('primary'));
});
test('嵌套限流错误只保留状态码，宿主中止不触发备用搜索',async()=>{
  for(const abort of [false,true]){
    const service=mock([]);let prompts=0;
    service.search=()=>{throw abort?new DOMException('stop','AbortError'):Error('secret',{cause:{status:429}});};
    const r=await createProductResearch(()=>service,{ask:()=>{prompts++;}}).search(args,'owner',exec);
    assert.equal(prompts,abort?0:1);
    if(abort)assert.equal(r.status,'cancelled');
    else {assert.equal(r.diagnosis.reason,'limit');assert.match(r.notice,/429/);assert.doesNotMatch(JSON.stringify(r),/secret/);}
  }
});

test('只检查检索就绪状态不发出查询，计费错误和备用不可用分别说明',async()=>{
  const calls=[],service=mock(calls);
  service.searchReady=()=>true;
  service.search=()=>{calls.push('search');throw Error('HTTP 402 secret-data');};
  const tool=makeTools({}, {}, {getWebService:()=>service}).find(t=>t.name==='cgi_product_research');
  const check=await tool.execute({...args,checkOnly:true},exec);
  assert.equal(check.primary.state,'ready');
  assert.equal(check.backup.state,'ready');
  assert.deepEqual(calls,[]);
  service.searchProviders.clear();
  const failed=await tool.execute(args,exec);
  assert.equal(failed.diagnosis.reason,'billing');
  assert.equal(failed.fallback,'unavailable');
  assert.match(failed.notice,/可用额度/);
  assert.doesNotMatch(JSON.stringify(failed),/secret-data/);
  assert.deepEqual(calls,['search']);
});

test('计费失败后同会话换题材不重新请求，不影响其他会话及冷却后查询',async()=>{
  let time=0,calls=0;
  const service={search:()=>{calls++;throw Error('HTTP 402');}};
  const research=createProductResearch(()=>service,{now:()=>time});
  await research.search(args,'a',exec,1);
  const alternate={...args,scene:'product'};
  const cached=await research.search(alternate,'a',exec,2);
  assert.equal(cached.cached,true);
  assert.equal(cached.diagnosis.reason,'billing');
  assert.equal(calls,1);
  await research.search(alternate,'b',exec,2);
  assert.equal(calls,2);
  time=60001;
  await research.search(alternate,'a',exec,3);
  assert.equal(calls,3);
});

test('同会话的渠道计费冷却覆盖不同商品，设置页只向宿主所有者提供配置状态',async()=>{
  const {registerSearchCheck}=await import('../src/platform/search-check.js');
  const {searchStatusText}=await import('../src/shared/search.js');
  const calls=[],service=mock(calls);
  service.searchReady=()=>true;
  service.search=()=>{calls.push('search');throw Error('HTTP 402');};
  let time=0,handler;
  const research=createProductResearch(()=>service,{now:()=>time,config:{searchFallback:false}});
  await research.search(args,'a',exec,1);
  const next=await research.search({...args,subject:'苹果'},'a',exec,2);
  assert.equal(next.cached,true);
  assert.doesNotMatch(JSON.stringify(next),/人参果/);
  registerSearchCheck({inject:(_,fn)=>fn({connection:{rpc:{handle:(_,h)=>{handler=h;}}}})},research);
  const check=kind=>handler('check',{channel:'host',fallback:false},new AbortController().signal,{principal:{kind}});
  assert.equal((await check('guest')).ok,false);
  const result=await check('owner');
  assert.match(searchStatusText(result.value),/配置就绪.*402/);
  time=60001;
  assert.doesNotMatch(searchStatusText((await check('owner')).value),/402/);
  assert.deepEqual(calls,['search']);
});

test('402 冷却期内备用恢复后只弹窗授权备用，不重试主搜索',async()=>{
  const calls=[],service=mock(calls),provider=service.searchProviders.get(official);
  service.search=()=>{calls.push('primary');throw Error('HTTP 402');};
  provider.ready=()=>false;
  const research=createProductResearch(()=>service,{ask:()=>{calls.push('popup');return {approved:true};}});
  const failed=await research.search(args,'owner',exec,1);
  assert.equal(failed.backupDiagnosis.reason,'credentials');
  const report=await research.check(exec);
  assert.equal(report.primary.balanceStatus,'unknown');
  assert.ok(report.primary.cooldownSeconds>0);
  provider.ready=()=>true;
  const result=await research.search(args,'owner',exec,2);
  assert.equal(result.fallback,'used');
  assert.equal(result.status,'found');
  assert.deepEqual(calls,['primary','popup','民勤人参果 测试品种 品种 外观']);
});
