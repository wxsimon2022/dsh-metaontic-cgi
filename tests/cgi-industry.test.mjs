import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recommendCgiIndustry} from '../src/businesses/director/cgi-industry.js';
import {recommendBrief} from '../src/businesses/director/brief.js';
import {routeRules} from '../src/core/manifest.js';
import {mapResultFeedback} from '../src/businesses/director/result-feedback.js';
test('当前商品独立获得行业视觉建议，不把建议当商品事实或对话摄影',()=>{
 const cases=[['民勤金红宝蜜瓜','produce'],['天水花牛苹果','produce'],['车厘子','produce'],['口红','beauty'],['钻戒','jewelry'],['汽车','automotive'],['耳机','electronics'],['果汁','beverage'],['跑鞋','sports'],['沙发','home'],['轴承','industrial'],['巧克力','food'],['创意商品','general'],['耳机和香水组合','general']];
 for(const [subject,id] of cases){
  const guidance=recommendCgiIndustry({subject,scene:'product'});
  assert.equal(guidance.id,id,subject);assert.match(guidance.notice,/不是识别结果、商品事实/);
 }
 const brief=recommendBrief({scene:'product',subject:'车厘子',goal:'生成10秒宣传大片',visualApproach:'cgi_tvc'});
 assert.equal(brief.industryVisualGuidance.id,'produce');assert.equal(brief.decision.durationSeconds,10);assert.equal(brief.decision.ratio,null);assert.equal(brief.decision.resolution,'480p');
 const normal=recommendBrief({scene:'product',subject:'汽车',goal:'仅展示',visualApproach:'natural'});
 assert.equal(normal.industryVisualGuidance,undefined);
 assert.ok(routeRules({scene:'product',visualApproach:'cgi_tvc'}).modules.includes('knowledge/cgi-industry.md'));
 assert.ok(!routeRules({scene:'product',visualApproach:'natural'}).modules.includes('knowledge/cgi-industry.md'));
});
test('用户反馈按指定镜头列出真实绑定关键帧和候选路线，不提交、不写入',()=>{
 const p={id:'video',jobs:{seg1:{state:'succeeded',videoUrl:'https://example.com/video.mp4'}},spec:{plan:{segments:[{id:'seg1',startMs:0,endMs:10000}],shots:[{id:'s1',startMs:0,endMs:3000,purpose:'开场'},{id:'s2',startMs:3000,endMs:10000,purpose:'高潮'}]},keyframeBinding:{sourceProjectId:'original',designMaster:{assetId:'m'},frames:[{boardId:'b',frameId:'kf_opening',assetId:'a',version:2,shotId:'s1'},{boardId:'b',frameId:'kf_climax',assetId:'c',version:1,shotId:'s2'}]}}};
 const result=mapResultFeedback(p,{projectId:p.id,segmentId:'seg1',observations:[{startMs:0,endMs:3000,category:'art_direction',description:'用户报告：开场太暗'},{startMs:3000,endMs:9000,category:'reference_style',description:'用户报告：视觉动势不足'}]});
 assert.deepEqual(result.observations.map(x=>x.revisionCandidate.strategy),['review_bound_keyframes','review_creative_and_replan']);
 const c=result.observations[0].revisionCandidate;assert.deepEqual(c.shotIds,['s1']);assert.equal(c.targetFrames[0].assetId,'a');assert.equal(c.sourceProjectId,'original');assert.equal(c.designMaster.assetId,'m');assert.equal(c.automaticSubmit,false);assert.equal(c.requiresNewApproval,true);
});
