import {assertAnchoredVideoReady,anchorPrompt} from './visual-anchor.js';
import {selectedCreative,CGI_ROUTES} from '../director/cgi-creative-lab.js';
import {referenceArtLines} from '../director/reference-style.js';
import {anchorState} from '../director/motion-design.js';
import {SHOT_SIZES,ANGLES} from '../director/storyboard-schema.js';
import {digest} from '../../providers/seedance/config.js';
import {productionDigest} from '../video/spec.js';
import {IMAGE_SIZES,SEEDREAM_MODEL} from '../../providers/seedream/config.js';

const roles={opening:'开场视觉',proof:'商品证据',climax:'视觉高潮',hero:'最终主视觉'};
const confirmed=r=>r?.source==='user_provided'||r?.source==='user_confirmed';
const scopeLabels={product_detail:'仅局部纹理与材质',product_packaging:'仅包装形制与配色',product_exterior:'仅可见整品外观',product_interior:'仅可见内部或切面',product_full:'图中确实展示部分的外观和内部',scene:'可见真实空间',style:'仅光色与构图风格'};
const roleLabels={first_frame:'开场边界构图参考',last_frame:'末镜边界构图参考'};
function referenceSelection(story,shot,role){
  const group=story.groups.find(g=>g.shotIds.includes(shot.id));
  const subjects=story.visualBible.subjects.filter(s=>shot.subjectIds.includes(s.id));
  const location=story.visualBible.locations.find(l=>l.id===shot.locationId);
  const mandatory=new Set([...subjects.flatMap(s=>s.referenceIds),...(location.referenceIds??[])]);
  const refs=story.references.filter(r=>group.referenceIds.includes(r.id));
  if([...mandatory].some(id=>!refs.some(r=>r.id===id&&confirmed(r))))throw Error('关键帧存在来源不明的身份或场景参考；先核对真实素材并重新保存原分镜');
  const selected=refs.filter(r=>confirmed(r)&&(mandatory.has(r.id)||r.scope==='style'&&r.role==='reference_image'||
    role==='opening'&&r.role==='first_frame'||role==='hero'&&r.role==='last_frame'));
  if(selected.length>4)throw Error('单张关键帧最多使用4张已确认参考，请先精简原分镜素材，不自动忽略身份图');
  return {refs:selected,subjects,location,skipped:refs.filter(r=>!confirmed(r)).length};
}
function compileFrame(story,shot,role,selected,ratio,request){
  const {refs,subjects,location}=selected,d=story.visualDesign,p=d.productionDesign,idea=d.productIdea;
  const {state,timeMs}=anchorState(story,shot,role);
  const target=role==='opening'?p.openingImage:role==='hero'?p.heroComposition:role==='climax'?(d.motionDesign?state:idea.climaxResult):idea.feature.statement;
  const frameTitle=roles[role];
  const style=story.visualBible.style,art=p.art;
  const unique=values=>[...new Set(values.filter(Boolean))].join('；');
  const lines=[
    '生成一张 '+ratio+' 的专业 CGI 商业广告静态关键帧，'+frameTitle+'。单一画面，不是视频、拼贴、分屏或时间轴。只表现下述确切静止瞬间。',
    '画面目标：'+unique([target,state])+'。',
    '统一美术：'+unique([style.mood,style.palette,art.surface,art.lighting,art.space,art.props])+'。',
    '景别：'+(SHOT_SIZES[shot.camera.size]??shot.camera.size)+'；机位：'+(ANGLES[shot.camera.angle]??shot.camera.angle)+'；构图：'+shot.camera.composition+'；焦点：'+shot.camera.focus+'。'+(shot.camera.lens?'镜头光学：'+shot.camera.lens+'。':'')+(shot.light?'画面灯光：'+shot.light+'。':''),
    '场景：'+location.description+'；保留：'+location.lockedDetails+'。'+(location.basis==='creative_design'?'创意场景，不冒充实际地理或实拍。':'')
  ];
  for(const s of subjects){
    lines.push('主体「'+s.name+'」：'+s.appearance+'；锁定 '+s.lockedDetails+'。');
    if(s.knowledge){
      if(s.knowledge.status==='illustrative'||s.knowledge.identityKind==='specific'&&!refs.some(r=>s.referenceIds.includes(r.id)&&['product_exterior','product_full'].includes(r.scope)))lines.push('商品外观仅为创意示意，不宣称具体实物还原。');
      const known=s.knowledge.facts.filter(f=>['exterior','material','interior','usage','identity'].includes(f.aspect)).map(f=>f.statement);
      if(known.length)lines.push('已声明特征：'+known.join('；')+'。仅画本镜实际可见的信息。');
      if(s.knowledge.unknowns.length)lines.push('未知信息不要虚构：'+s.knowledge.unknowns.join('；')+'。');
    }
    if(s.productFidelity){const f=s.productFidelity;
      lines.push('商品真实性：'+[f.form,f.surface,f.material,f.interior,f.continuity,f.avoid].join('；')+'。未绑定真实商品图的输出为 AI 示意。');
    }
  }
  if(request?.facts?.length)lines.push('用户已提供事实：'+request.facts.join('；')+'。只展示本镜确实可见部分。');
  if(request?.constraints?.length)lines.push('用户硬约束：'+request.constraints.join('；')+'。声音与视频时序要求不在静态图伪装执行。');
  const chosen=selectedCreative(story);
  if(chosen){
    const a=d.creativeSelection.artLock;
    lines.push('选定创意（只画本镜，不引入其他镜头事件）：'+CGI_ROUTES[chosen.route].label+'，'+chosen.concept+'。');
    lines.push('全片美术母题与一致性：'+unique([a.paletteRule,a.formMotif,a.lightHierarchy,a.depthPlan,a.materialContrast].filter(x=>!Object.values(art).includes(x)))+'。');
  }
  lines.push(...referenceArtLines(story));
  const adaptations=d.motionDesign?.referenceTransfer?.adaptations.filter(a=>a.shotIds.includes(shot.id))??[];
  for(const a of adaptations)lines.push('本镜原创参考手法转译：'+a.originalDesign+'。只迁移已观察的视觉规律，不复制参考片身份、品牌、原始画面或未实际观察的效果；当前仍是独立静态关键帧。');
  refs.forEach((ref,i)=>{
    const owners=subjects.filter(s=>s.referenceIds.includes(ref.id)).map(s=>s.name);
    const usage=owners.length?owners.join('、')+' 的'+(scopeLabels[ref.scope]??'已确认可见身份特征'):
      location.referenceIds?.includes(ref.id)?'该场景的可见空间':roleLabels[ref.role]??'仅风格参考，不能复制图中其他主体';
    lines.push('参考图第'+(i+1)+'张：'+usage+'。保持参考中实际覆盖的可见范围，不能推断未展示特征。');
  });
  if(shot.beat?.physicalGuard)lines.push('物理状态约束：'+shot.beat.physicalGuard+'。');
  if(role==='climax')lines.push(d.motionDesign?'此图只画高潮动态事件中间关键转折的可见状态，不画完整过程或终态。':'此图只画高潮事件已完成时的可见结果，不将三阶段合并到同一张图；不添加无关特效。');
  if(d.motionDesign){const a=d.motionDesign.art;lines.push('动态品牌空间的静态截面：'+a.motif+'；'+a.graphicSpace+'；'+a.depth+'；'+a.typographyZone+'。禁止文字、外来品牌。');}
  lines.push('商品材质、结构、形状与已知信息优先于装饰。保留主体辨识，禁止新增品牌、宣传文字、字幕、水印、未经证实的功效或产地地标。');
  const prompt=lines.join('\n');
  if(prompt.length>12000)throw Error('关键帧提示词超过图片接口限制，请精简分镜');
  return {state,target,prompt,timeMs};
}
export function verifySource(project){
  if(!project?.spec?.storyboard||!project.spec.quality?.readyForReview||productionDigest(project.spec,project.route)!==project.digest)throw Error('原分镜不存在、未通过质量规则或摘要已变化，请先编译并保存完整分镜');
  const story=project.spec.storyboard,d=story.visualDesign;
  if(!IMAGE_SIZES[project.spec.ratio]||project.spec.creative?.request?.ratio!==project.spec.ratio)throw Error('关键帧需要已明确选择的横版或竖版画幅');
  if(project.spec.plan.segments.length!==1||project.spec.plan.totalDurationMs>15000||!d?.productIdea||!d.productionDesign||d.approach!=='cgi_tvc')throw Error('本期关键帧仅支持已有 CGI 商品创意和制作契约的4–15秒单段广告；其他场景可用原文字设计流程');
  return story;
}
export function planKeyframes(project,{includeProof=false,mode}={}){
  if(typeof includeProof!=='boolean')throw Error('关键帧证据选项无效');
  const story=verifySource(project),d=story.visualDesign,byId=new Map(story.shots.map(s=>[s.id,s]));
  mode??=d.creativeSelection?'anchored':'independent';
  if(!['anchored','independent','master_only'].includes(mode))throw Error('关键帧视觉模式无效');
  // One still per distinct shot. Deduplicate in priority order, then arrange
  // chronologically; never invent extra paid frames to reach an arbitrary count.
  if(mode==='master_only'&&includeProof)throw Error('单张主视觉模式不能同时追加证据图，请选择完整预演');
  const candidates=mode==='master_only'?[['hero',d.heroShotId]]:[['hero',d.heroShotId],['climax',d.climaxShotId],['opening',story.shots[0].id],...(includeProof?[['proof',d.productIdea.proofShotId]]:[])];
  const used=new Set(),frames=[],warnings=[];
  for(const [role,id] of candidates){
    if(!byId.has(id))throw Error('关键帧镜头不存在');
    if(used.has(id))continue;used.add(id);
    const shot=byId.get(id),selected=referenceSelection(story,shot,role),frame=compileFrame(story,shot,role,selected,project.spec.ratio,project.spec.creative?.request);
    if(selected.skipped)warnings.push(shot.id+' 有未确认参考，未纳入图片请求');
    frames.push({id:'kf_'+role,role,label:roles[role],shotId:shot.id,timeMs:frame.timeMs,startMs:shot.startMs,endMs:shot.endMs,
      referenceIds:selected.refs.map(r=>r.id),referenceScopes:selected.refs.map(r=>({id:r.id,scope:r.scope??null,source:r.source,role:r.role})),
      ...frame});
  }
  frames.sort((a,b)=>a.timeMs-b.timeMs);
  if(mode==='master_only')warnings.push('只生成一张主视觉：可确认商品、美术、构图，不验证开场/高潮或跨镜一致性。可继续完整预演并复用此图。');
  else if(frames.length<3)warnings.push('部分创意镜头重合，已去重；不增加无必要的出图数量。');
  if(project.spec.quality?.cgiProduction?.references?.mode!=='reference_bound')warnings.push('未绑定商品实物图，关键帧仅为基于已声明信息的 AI 示意，不能证明真实商品外观。');
  if(mode==='anchored'||mode==='master_only'){
    assertAnchoredVideoReady(project,frames);
    for(const f of frames)if(f.role!=='hero'){f.prompt+=anchorPrompt(f);if(f.prompt.length>12000)throw Error('加入母版后关键帧提示词过长，请精简冗余设计');}
  }
  const visualContract=project.spec.quality?.productVisualContract;
  if(visualContract?.products.some(p=>p.evidenceState!=='byte_locked_exterior'))warnings.push('本方案仍有外观未锁定原始字节的商品；母版只统一设计，不证明身份。');
  const illustrationApprovalRequired=project.spec.quality?.productKnowledge?.illustrationApprovalRequired===true;
  if(illustrationApprovalRequired)warnings.push('具体商品外观未核实，本次为创意示意，不承诺实物还原。');
  const plan={version:'keyframe-plan-v1',...(illustrationApprovalRequired?{illustrationApprovalRequired:true}:{}),...(['anchored','master_only'].includes(mode)?{visualStrategy:{mode:'anchored',...(mode==='master_only'?{scope:'master_only'}:{}),masterFrameId:'kf_hero',notice:'先生成并确认主视觉母版，再以同一真实图片版本指导其他镜头；只作为 AI 美术参考。'}}:{}),sourceProjectId:project.id,sourceDigest:project.digest,title:project.spec.title,ratio:project.spec.ratio,
    resolution:'1K',size:IMAGE_SIZES[project.spec.ratio],model:SEEDREAM_MODEL,frames,warnings};
  return {plan,digest:digest(plan)};
}
