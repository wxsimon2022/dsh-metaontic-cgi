import {inspectAudioSignal,listeningChecklist,soundReview} from './audio-review.js';
import {productionDigest} from './spec.js';
import {digest} from '../../providers/seedance/config.js';
import {videoFingerprint,probeCommercialLayout} from './frame-sampler.js';
import {inspectTechnicalResult} from './technical-review.js';
import {shotVoicePlan} from '../director/voice-design.js';

const collectVoice=(p,s)=>(p.spec.storyboard?.shots??[]).filter(x=>x.startMs>=s.startMs&&x.endMs<=s.endMs)
  .map(x=>shotVoicePlan(x,p.spec.creative?.request??{})).filter(x=>x.spoken.length)
  .map(x=>({...x,startMs:x.startMs-s.startMs,endMs:x.endMs-s.startMs}));
function verifiedVisual(job,p,s,videoHash){
  const r=job.visualEvidence,v=job.visualReview;
  if(!r||!v||r.videoHash!==videoHash||r.projectId!==p.id||r.segmentId!==s.id||r.projectDigest!==p.digest||r.evidenceId!==v.evidenceId)return null;
  const {evidenceId,...rest}=r;
  return digest(rest)===evidenceId?v:null;
}
// Only host-confirmed user judgments can close the manual listening gate.
// This does not claim automated TTS, ASR, complete motion analysis or exact
// product authentication. Receipts are scoped to original bytes and plan.
export function createAcceptanceService({store,ask,fingerprint=videoFingerprint,inspect=inspectTechnicalResult,audioInspector=inspectAudioSignal}){
  return async function acceptance(input,owner,exec){
    if(!input||Object.keys(input).some(k=>!['projectId','segmentId','action'].includes(k))||!['read','review'].includes(input.action))throw Error('验收参数无效');
    return store.lock(input.projectId,async()=>{
      const p=await store.read(input.projectId,owner);
      if(!p||productionDigest(p.spec,p.route)!==p.digest)throw Error('当前会话无法核实原项目');
      const s=p.spec.plan.segments.find(x=>x.id===input.segmentId),j=s&&p.jobs[s.id];
      if(!j||j.state!=='succeeded'||!j.videoUrl)throw Error('该段尚无确认成功的原任务');
      const file=store.outputPath(p.id,s.id);
      if(j.localPath!==file||!Number.isSafeInteger(j.bytes)||!await store.hasOutput(file,j.bytes))throw Error('请先下载原成片');
      const videoHash=await fingerprint(file,j.bytes,exec?.signal).catch(()=>null);
      if(!videoHash)return {status:'unavailable',notice:'无法验证原视频字节，不能验收。'};
      const expected={durationSeconds:(s.endMs-s.startMs)/1000,ratio:p.spec.ratio,resolution:p.spec.resolution,generateAudio:p.spec.generateAudio};
      const technical=await inspect(file,expected,{expectedBytes:j.bytes,route:p.route});
      const visual=verifiedVisual(j,p,s,videoHash);
      const script=collectVoice(p,s);
      const commercial=p.spec.quality?.cgiDirector3?.commercial;
      const mix=p.spec.generateAudio&&commercial?.sound;
      const audioSignal=p.spec.generateAudio&&(script.length||mix)&&technical.status==='match'?await audioInspector(file,{durationMs:s.endMs-s.startMs,signal:exec?.signal}):null;
      const listening= listeningChecklist(script,audioSignal);
      // Silence diagnostics are advisory, not an ASR or pronunciation judgment.
      const products=p.spec.quality?.productKnowledge?.products??[];
      const visibleIds=new Set((p.spec.storyboard?.shots??[]).filter(x=>x.startMs>=s.startMs&&x.endMs<=s.endMs).flatMap(x=>x.subjectIds??[]));
      const illustration=products.some(x=>visibleIds.has(x.subjectId)&&x.identityKind==='specific'&&(x.status==='illustrative'||(x.appearanceUnverified??!p.spec.quality?.productFidelity?.products?.some(y=>y.subjectId===x.subjectId&&y.referenceBound&&y.sourceDeclared&&y.referenceScopes?.some(r=>['product_exterior','product_full'].includes(r))))));
      const identityReferenceUnverified=products.some(x=>visibleIds.has(x.subjectId)&&x.identityKind==='specific')&&
        !visual?.checks?.some(x=>x.dimension==='identity'&&x.status==='no_issue_seen');
      const issues=visual?.issues??[];
      const layout=await probeCommercialLayout(file,commercial,{signal:exec?.signal});
      const editorial=visual?.commercialReview;
      const panel=layout?.status==='check_panel';
      const basis={...(layout?{layout}:{}),...(editorial?{editorial}:{}),projectDigest:p.digest,segmentId:s.id,videoHash,technicalStatus:technical.status,visualEvidenceId:visual?.evidenceId??null,
        visualIssues:issues.map(x=>({dimension:x.dimension,severity:x.severity})),illustration,identityReferenceUnverified,script};
      const basisDigest=digest(basis);
      const blocked=technical.status!=='match'||issues.some(x=>x.severity==='major')||editorial?.status==='rework';
      const reviewPrompts=[];
      if(technical.alignmentNotice)reviewPrompts.push(technical.alignmentNotice);
      if(panel)reviewPrompts.push(layout.suggestion);
      if(layout?.status==='unavailable')reviewPrompts.push('未能检测尾镜占位，请人工核对完整构图。');
      if(editorial)reviewPrompts.push(editorial.score===null?'抽样证据不足，不能给出商业总分。':'抽样编辑分 '+editorial.score+'/100，目标 85。');
      if(editorial?.status==='rework')reviewPrompts.push('按缺陷镜号及修订建议重新设计，未自动发起生成。');
      if(commercial){
        const inSegment=id=>commercial.beats.some(b=>b.shotId===id&&b.timeMs>=s.startMs&&b.timeMs<s.endMs);
        if(inSegment(commercial.roles.proof))reviewPrompts.push(commercial.sensory.question);
        if(inSegment(commercial.roles.hero))reviewPrompts.push('看完后记住了商品的什么特征？是否想进一步了解或购买？');
        if(mix)reviewPrompts.push(...soundReview(mix,s,audioSignal,script.length));
        else if(commercial.audioTurnMs!=null&&inSegment(commercial.roles.climax))
          reviewPrompts.push('请听辨本段第 '+(commercial.audioTurnMs-s.startMs)/1000+' 秒附近的声画同步和余音。');
        if(visual?.missingShotIds?.length)reviewPrompts.push('抽样证据不足，请人工复查镜头 '+visual.missingShotIds.join('、')+'。');
      }
      const existing=j.acceptance?.basisDigest===basisDigest&&j.acceptance?.source==='host_user_review'?j.acceptance:null;
      const result={...(layout?{layout}:{}),...(editorial?{commercialReview:editorial}:{}),projectId:p.id,segmentId:s.id,status:blocked?'quality_hold':existing?'user_reviewed':'review_pending',
        ...(reviewPrompts.length?{reviewPrompts}:{}),technicalStatus:technical.status,technicalIssues:technical.checks?.filter(c=>c.status!=='match')??[],visualStatus:visual?.status??'not_reviewed',visualIssues:basis.visualIssues,
        identityStatus:illustration?'illustration_only':identityReferenceUnverified?'unverified':'no_known_identity_block',
        audioStatus:!p.spec.generateAudio?'no_audio_requested':existing?(script.length?'user_listened':'user_reviewed'):(script.length?'listening_required':'sound_review_pending'),
        script,...(script.length?{listeningChecklist:listening}:{}),...(script.length||mix?{audioSignal}:{}), ...(existing?{reviewedAt:existing.at}:{}),
        notice:'用户亲自查看/听取原视频才可记录人工验收；抽样、术语词典、音轨或计划不代表真实准确。原片始终保留，不自动重拍或付费。'};
      if(input.action==='read'||blocked||existing)return result;
      if(exec?.signal?.aborted)return result;
      const lines=[p.spec.title+' · '+(s.endMs-s.startMs)/1000+'秒',
        '请先完整观看已下载的本段原视频，核对商品外观、动态和结尾。',...reviewPrompts];
      if(illustration)lines.push('此版本为创意示意，不能作为具体实物还原验收。');
      else if(identityReferenceUnverified)lines.push('具体商品实物一致性仍未核实；人工确认不代表已鉴定。');
      if(issues.length)lines.push('抽样仍有非重大问题，请先核对。');
      if(listening.some(x=>x.signalHint==='mostly_low_signal'))lines.push('本地音频信号提示：部分台词时间段大多为低电平，请重点实际听辨。');
      if(p.spec.generateAudio)lines.push(script.length?'请对照上方台词原文实际听辨商品名、地名、每句发音与声画同步。':'请实际听辨音画配合，确认没有意外旁白。');
      const response=await ask(exec,{id:'cgi_quality_accept',header:'成片人工验收',question:lines.join('\n'),approveLabel:'已观看并确认',rejectLabel:'暂不验收'});
      if(!response?.approved||exec?.signal?.aborted)return {...result,...(response?.feedback?{feedback:response.feedback}:{}),reason:response?.timedOut?'确认超时':'未经真实用户确认'};
      if(await fingerprint(file,j.bytes,exec?.signal).catch(()=>null)!==videoHash)throw Error('成片已变更，重新查看后再验收');
      const at=new Date().toISOString();
      j.acceptance={basisDigest,source:'host_user_review',at};p.updatedAt=at;await store.write(p);
      return {...result,status:'user_reviewed',audioStatus:script.length?'user_listened':p.spec.generateAudio?'user_reviewed':'no_audio_requested',reviewedAt:at};
    });
  };
}
