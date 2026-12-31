import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRuleDelivery} from '../src/platform/rule-delivery.js';
import {loadRules} from '../src/core/prompt-loader.js';
import {makeTools} from '../src/platform/dsh.js';

const args={scene:'agriculture',task:'storyboard',modelFamily:'seedance-2.0',campaignType:'brand_film',visualApproach:'cgi_tvc'};
const exec=(id,turn)=>({agent:{session:{id,header:{agentPreset:'metaontic-cgi-director'},...(turn?{readEvents:async()=>[{type:'turn/start',seq:turn()}]}:{})}}});
const modulePath='knowledge/compact-cgi.md';
const characters=x=>JSON.stringify(x).length;
test('真实 DSH 工具入口：三次同轮调用（含并发）只发送一份正文，缓存命中小于300字符',async()=>{
 const ctx=exec('same',()=>10),tools=makeTools({},{}),rules=tools.find(t=>t.name==='cgi_director_rules'),report=tools.find(t=>t.name==='cgi_performance_report');
 const calls=await Promise.all(Array.from({length:3},()=>rules.execute(args,ctx)));
 const full=calls.find(x=>x.status==='loaded'),hits=calls.filter(x=>x.status==='already_loaded');
 assert.equal(full.instructions,loadRules({...args,profile:'focused'}).instructions);assert.equal(hits.length,2);
 assert.ok(hits.every(x=>x.instructions===''&&x.modules.length===0&&characters(x)<300));
 assert.ok(hits.every(x=>x.reusedCount===6&&x.suppressedInstructionCharacters===full.instructions.length));
 const baseline=loadRules({...args,profile:'full'});const old=characters(baseline)*3,current=calls.reduce((n,r)=>n+characters(r),0);
 assert.ok(current<old*.12);
 const phase=(await report.execute({},ctx)).phases.rules;
 assert.equal(phase.calls,3);assert.equal(phase.ruleCacheHits,2);assert.equal(phase.ruleDeliveredModules,6);assert.equal(phase.ruleReusedModules,12);
 assert.equal(phase.ruleSuppressedInstructionCharacters,full.instructions.length*2);
 console.log('RULE_DEDUP_FOCUSED',JSON.stringify({previousFullTripleCharacters:old,first:characters(full),repeat:characters(hits[0]),total:current}));
});
test('详细 full 档案三次只返回一次；只改任务、模块顺序或已覆盖辅助题材不重发共同文档',async()=>{
 const service=createRuleDelivery(),ctx=exec('full',()=>4),input={...args,profile:'full'};
 const first=await service.deliver(input,ctx),second=await service.deliver({...input,task:'prompt'},ctx),third=await service.deliver(input,ctx);
 assert.equal(first.instructions,loadRules(input).instructions);
 assert.equal(second.status,'already_loaded');assert.equal(third.instructions,'');
 const old=characters(loadRules(input))*3,now=[first,second,third].reduce((n,r)=>n+characters(r),0);
 assert.ok(now<old*.35);console.log('RULE_DEDUP_FULL',JSON.stringify({old,now,first:characters(first),repeat:characters(second)}));
 // Same task/route, changed optional order: no repeated text.
 const add=await service.deliver({...input,extras:['workflow-review','workflow-keyframes']},ctx);
 assert.equal(add.status,'delta');assert.deepEqual(add.modules,['knowledge/workflow-review.md','knowledge/workflow-keyframes.md']);
 assert.equal((await service.deliver({...input,extras:['workflow-keyframes','workflow-review']},ctx)).status,'already_loaded');
});
test('阶段变化仅补新模块；参考风格、商品介绍和模型适配实际正文不丢失',async()=>{
 const service=createRuleDelivery(),ctx=exec('delta',()=>6);
 const first=await service.deliver(args,ctx);
 const next=await service.deliver({...args,task:'creative',referenceStyleRequired:true},ctx);
 assert.equal(next.status,'delta');assert.deepEqual(next.modules,['knowledge/reference-style.md']);
 assert.ok(next.instructions.length>200);
 assert.ok(!first.modules.includes('knowledge/reference-style.md'));
 const intro=await service.deliver({...args,campaignType:'product_intro',visualApproach:'natural'},ctx);
 assert.deepEqual(intro.modules,['knowledge/product-introduction.md']);
 const adapter=await service.deliver({...args,modelFamily:'seedance-2.5'},ctx);
 assert.deepEqual(adapter.modules,['adapters/seedance-2.5.md']);
 const workflow=await service.deliver({...args,extras:['workflow-materials','workflow-review','workflow-revision']},ctx);
 assert.equal(workflow.modules.length,3);assert.ok(workflow.instructions.length<8000);
 assert.ok(!workflow.modules.includes('knowledge/workflow-reference.md'));
});
test('真实新轮、不同会话、插件清理及无标识会话均不错误复用',async()=>{
 const service=createRuleDelivery();let turn=1;const a=exec('a',()=>turn),b=exec('b',()=>turn);
 assert.equal((await service.deliver(args,a)).status,'loaded');
 // Transient session wrapper in same host turn.
 assert.equal((await service.deliver(args,exec('a',()=>turn))).status,'already_loaded');
 assert.equal((await service.deliver(args,b)).status,'loaded');
 turn=2;assert.equal((await service.deliver(args,a)).status,'loaded');
 service.clear();assert.equal((await service.deliver(args,a)).status,'loaded');
 const anonymous={agent:{session:{header:{agentPreset:'metaontic-cgi-director'}}}};
 assert.equal(service.deliver(args,anonymous).status,'loaded');assert.equal(service.deliver(args,anonymous).status,'loaded');
});
test('旧宿主短时间去重，同简报不破坏缓存，变更简报/过期/容量淘汰安全重载',()=>{
 let time=0;const service=createRuleDelivery({now:()=>time,legacyWindowMs:50,capacity:1}),a=exec('a'),b=exec('b');
 service.brief(a,null,{subject:'商品A'});
 assert.equal(service.deliver(args,a).status,'loaded');service.brief(a,null,{subject:'商品A'});
 assert.equal(service.deliver(args,a).status,'already_loaded');
 service.brief(a,null,{subject:'商品B'});assert.equal(service.deliver(args,a).status,'loaded');
 time=51;assert.equal(service.deliver(args,a).status,'loaded');
 service.deliver(args,b);assert.equal(service.deliver(args,a).status,'loaded');
});
test('定点恢复限次、不支持任意路径；取消或失败不标记已返回',async()=>{
 const service=createRuleDelivery(),ctx=exec('recover',()=>9);
 const ctl=new AbortController();ctl.abort();
 await assert.rejects(service.deliver(args,{...ctx,signal:ctl.signal}),/取消/);
 assert.equal((await service.deliver(args,ctx)).status,'loaded');
 const request={...args,recoveryModules:[modulePath],recoveryReason:'context_compacted'};
 const repaired=await service.deliver(request,ctx);assert.equal(repaired.status,'delta');assert.deepEqual(repaired.modules,[modulePath]);
 assert.equal((await service.deliver(request,ctx)).status,'already_loaded');
 assert.throws(()=>service.deliver({...args,recoveryModules:['../../secret'],recoveryReason:'result_missing'},ctx),/当前已选/);
 assert.throws(()=>service.deliver({...args,recoveryModules:[modulePath]},ctx),/真实原因/);
 assert.equal((await service.deliver(args,ctx)).status,'already_loaded');
});

test('简报后首次规则读取继承同轮同场景路由，不先加载 unknown，也不污染其他会话或轮次',async()=>{
 let turn=8;
 const service=createRuleDelivery(),ctx=exec('cherry',()=>turn);
 const request={scene:'food',task:'creative'};
 const brief={modelFamily:'seedance-2.0',creativeDirection:{type:'product_ad'},visualDirection:{approach:'cgi_tvc'}};
 service.brief(ctx,turn,{scene:'food',subject:'樱桃'},brief);
 const first=await service.deliver({...request,modelFamily:'unknown'},ctx);
 assert.ok(first.modules.includes(modulePath));
 assert.ok(first.modules.includes('adapters/seedance-2.0.md'));
 assert.ok(!first.modules.includes('adapters/unknown.md'));
 assert.equal(first.campaignType,'product_ad');
 assert.equal((await service.deliver(request,ctx)).status,'already_loaded');
 assert.equal((await service.deliver({...request,modelFamily:'seedance-2.5'},ctx)).modelFamily,'seedance-2.5');
 assert.equal((await service.deliver(request,exec('another',()=>turn))).modelFamily,'unknown');
 assert.equal((await service.deliver({...request,scene:'general'},ctx)).modelFamily,'unknown');
 turn++;
 assert.equal((await service.deliver(request,ctx)).modelFamily,'unknown');
});
