// Native dialog copy, separate from the frozen plan and authorization logic.
// Detailed creative content belongs in the conversation, never in the dialog.
import {DEFAULT_MODEL} from '../../settings/constants.js';
const title=value=>{
  const chars=Array.from(String(value).replace(/\s+/g,' ').trim());
  return '《'+(chars.length>40?chars.slice(0,40).join('')+'…':chars.join(''))+'》';
};
const specs=(seconds,ratio,resolution,audio)=>[seconds+'秒',ratio,resolution,audio?'原生音频开':'原生音频关'].join(' · ');
const take=project=>project.take?'（重拍第 '+project.take.number+' 版）':'';
const provider=route=>route.provider==='ark'?'火山方舟':'MetaOntic AI';

export const requiresIllustrationApproval=project=>project.spec?.quality?.productKnowledge?.illustrationApprovalRequired===true;
export const hasProductionReview=project=>Boolean(project.review&&project.review.digest===project.digest&&(!requiresIllustrationApproval(project)||project.review.illustrationAccepted===true));

export function reviewQuestion(project){
  const {spec}=project, count=spec.plan.segments.length;
  const lines=[
    title(spec.title)+take(project)+(spec.creative?.request?.subject?' · '+spec.creative.request.subject:''),
    specs(spec.plan.totalDurationMs/1000,spec.ratio,spec.resolution,spec.generateAudio)+(count>1?' · '+count+'段':''),
  ];
  // Retain essential authenticity caveats, without duplicating detailed
  // research, campaign, quality reports, and reference scopes.
  const fidelity=spec.quality?.productFidelity;
  const products=fidelity?.products??[];
  const illustrative=requiresIllustrationApproval(project);
  if(illustrative)lines.push('具体商品外观尚未核实，本次仅作创意示意，不承诺实物还原。');
  else if(products.some(p=>!p.referenceBound||!p.sourceDeclared))lines.push('未绑定实物的商品为 AI 示意。');
  else if(products.some(p=>p.referenceScopes?.includes('product_interior')&&!p.referenceScopes.some(s=>s==='product_exterior'||s==='product_full')))lines.push('部分整品外观没有实物参考。');
  if(fidelity?.locations?.some(l=>l.basis==='creative_design'))lines.push('部分场景为创意示意。');
  if(spec.keyframeBinding)lines.push('已选择 '+spec.keyframeBinding.frames.length+' 张 AI 设计图作全参考（非实物照片）。');
  if(spec.quality?.voiceDesign?.requiresListeningReview)lines.push('原生旁白/对白需成片实际听审，读音约束不保证零错读。');
  lines.push('确认上方方案？本次不扣费。');
  return {id:'cgi_review',header:'确认方案',question:lines.join('\n'),approveLabel:illustrative?'确认创意示意方案':'确认方案',rejectLabel:'修改方案'};
}
export function costQuestion(project,body,index,attachmentCount){
  const count=project.spec.plan.segments.length;
  const channel=provider(project.route);
  const model=body.model===DEFAULT_MODEL?'Seedance 2.0 mini':body.model;
  const lines=[
    title(project.spec.title)+take(project)+(project.spec.creative?.request?.subject?' · '+project.spec.creative.request.subject:'')+(count>1?' · 第 '+(index+1)+'/'+count+' 段':''),
    specs(body.duration,body.ratio,body.resolution,body.generate_audio),
    channel+' · '+model,
  ];
  if(requiresIllustrationApproval(project))lines.push('按已确认的创意示意生成，不承诺实物还原。');
  if(project.spec.keyframeBinding)lines.push('发送 '+project.spec.keyframeBinding.frames.length+' 张已确认 AI 关键帧至'+channel+'。');
  if(attachmentCount)lines.push('本段将发送 '+attachmentCount+' 张用户图片至'+channel+'。');
  lines.push('暂无可靠报价，按渠道实际用量收费。');
  return {id:'cgi_cost',header:'确认付费',question:lines.join('\n'),approveLabel:'付费生成',rejectLabel:'暂不生成'};
}
export function reconcileQuestion(taskId){
  return {id:'cgi_reconcile',header:'关联原任务',question:'任务 ID：'+taskId+'\n请确认是上次提交的原任务。仅关联，不重新生成或收费。',
    approveLabel:'确认关联',rejectLabel:'取消'};
}
