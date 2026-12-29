import {assertMasterLineage,masterPointer,masterIdentity,sameMaster} from './visual-anchor.js';
import {join} from 'node:path';
import {digest,hash,assertConfig} from '../../providers/seedance/config.js';
import {productionDigest,buildBody} from '../video/spec.js';
import {viewProject} from '../video/service.js';
import {createStore} from '../video/store.js';
import {verifySource} from './planner.js';
import {MAX_IMAGE_BYTES} from '../../providers/seedream/artifact.js';
import {readBoundKeyframeImages,validateBinding} from './binding.js';

const now=()=>new Date().toISOString();
const safe=(input,keys)=>input&&typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).every(k=>keys.includes(k));
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const dimensions=Object.freeze(['visible_product_consistency','art_direction','state_continuity','planned_composition']);
export const keyframeCheckDimensions=dimensions;
export const anchoredCheckDimensions=Object.freeze([...dimensions,'reference_fidelity']);
const checksFor=plan=>plan.designMaster?anchoredCheckDimensions:dimensions;
const selectionId=(owner,plan)=>hash('cgi-keyframe-selection-v1:'+owner+':'+digest(plan));
const receiptDigest=r=>{const {evidenceId,...content}=r;return digest(content);};
const sameModel=(a,b)=>a?.available&&a.model===b.model&&a.provider===b.provider;
const unavailable=reason=>({status:'visual_unavailable',reason,notice:'未进行自动视觉一致性评估，可由用户看图后明确选择人工确认；不会自动付费。'});
const publicSelection=r=>({selectionId:r.id,sourceProjectId:r.plan.sourceProjectId,sourceDigest:r.plan.sourceDigest,baseBoardId:r.plan.baseBoardId,ratio:r.plan.ratio,
  frames:r.plan.frames,...(r.plan.previewScope?{previewScope:r.plan.previewScope}:{}),...(r.plan.designMaster?{designMaster:r.plan.designMaster}:{}),requiresVisualReview:!r.report&&!r.approval,report:r.report??null,approved:r.approval??null,projectId:r.projectId??null,
  notice:'AI 设计图的一致性不等于实物鉴定；不自动生成视频。'});
function validReview(record){
  const r=record.report,e=record.evidence;
  return r&&e&&r.selectionId===record.id&&r.evidenceId===e.evidenceId&&receiptDigest(e)===e.evidenceId&&e.selectionId===record.id&&e.selectionDigest===digest(record.plan)&&
    digest(r.checks)===r.checksDigest&&r.status===interpretStatus(r.checks);
}
function interpretStatus(checks){return checks.some(c=>c.status==='issue')?'issues_found':checks.some(c=>c.status==='uncertain'&&c.dimension!=='reference_fidelity')?'uncertain':'consistent';}
function normalizeChecks(checks,frames,references,plan){
  const required=checksFor(plan);
  if(!Array.isArray(checks)||checks.length!==required.length||new Set(checks.map(c=>c?.dimension)).size!==required.length)throw Error('一致性报告必须完整包含 '+required.length+' 个检查维度');
  const ids=new Set(frames.map(f=>f.frameId)),refs=new Map(references.map(r=>[r.referenceId,r]));
  return required.map(d=>{
    const c=checks.find(c=>c?.dimension===d),refIds=c?.referenceIds??[];
    if(!safe(c,['dimension','status','observation','frameIds',...(d==='reference_fidelity'?['referenceIds']:[])])||!['consistent','issue','uncertain'].includes(c.status)||
      typeof c.observation!=='string'||!c.observation.trim()||c.observation.length>500||!Array.isArray(c.frameIds)||!c.frameIds.length||
      c.frameIds.some(id=>!ids.has(id))||new Set(c.frameIds).size!==c.frameIds.length||!Array.isArray(refIds)||new Set(refIds).size!==refIds.length||refIds.some(id=>!refs.has(id))||
      (d!=='planned_composition'&&d!=='reference_fidelity'&&c.status==='consistent'&&c.frameIds.length<2)||
      (plan.designMaster&&d!=='reference_fidelity'&&c.status==='consistent'&&c.frameIds.length!==frames.length)||
      (d==='reference_fidelity'&&c.status!=='uncertain'&&!refIds.some(id=>refs.get(id)?.identityComparable)))throw Error('一致性观察、实际图像依据或维度无效；没有真实身份参考只能标记 uncertain');
    return {dimension:d,status:c.status,observation:c.observation.trim(),frameIds:[...c.frameIds],...(d==='reference_fidelity'?{referenceIds:[...refIds]}:{})};
  });
}

export function createKeyframeWorkflow({videoStore,keyframes,configSource,store=createStore(join(videoStore.root,'keyframes','selections')),
  keyframeHost=null,visualHost=null,materials=null,ask=async()=>({approved:false})}){
  async function source(projectId,owner,expected){
    const p=await videoStore.read(projectId,owner);
    if(!p||p.spec.keyframeBinding||p.digest!==expected)throw Error('关键帧的原始分镜已变化或不存在');
    verifySource(p);return p;
  }
  async function get(id,owner){
    const r=await store.read(id,owner);
    if(!r||r.kind!=='cgi_keyframe_selection'||selectionId(owner,r.plan)!==id||digest(r.plan)!==r.planDigest)throw Error('当前会话没有可核验的关键帧选择');
    if(r.report&&!validReview(r))throw Error('关键帧视觉审查记录无法核验');
    return r;
  }
  async function save(r){r.updatedAt=now();await store.write(r);}
  async function actualImages(r,owner){
    const images=[];let total=0;
    for(const f of r.plan.frames){
      const a=await keyframes.readAsset(f,owner);
      if(a.board.plan.sourceDigest!==r.plan.sourceDigest||a.board.plan.sourceProjectId!==r.plan.sourceProjectId||a.frame.shotId!==f.shotId||
        a.frame.role!==f.role||digest(a.asset)!==digest(f.metadata)||(a.board.plan.revision?.number??1)!==f.version)throw Error('关键帧原图或选择的版本变化');
      if(r.plan.designMaster&&a.frame.role!=='hero'&&!sameMaster(a.board.jobs[a.frame.id].designMaster,r.plan.designMaster))throw Error('实际关键帧的母版版本变化');
      images.push(a);total+=a.saved.bytes;
    }
    if(total>MAX_IMAGE_BYTES)throw Error('关键帧总大小超过24 MiB');
    return images;
  }
  async function select(input,owner){
    if(!safe(input,['baseBoardId','frames'])||!Array.isArray(input.frames)||input.frames.length<1||input.frames.length>4||
      input.frames.some(f=>!safe(f,['boardId','frameId','assetId'])||!hex(f.boardId)||!hex(f.assetId)||typeof f.frameId!=='string')||
      new Set(input.frames.map(f=>f.frameId)).size!==input.frames.length)throw Error('请使用实际已生成资产 ID 为每个关键帧选择一个版本');
    const base=await keyframes.read(input.baseBoardId,owner);
    if(base.revision||base.frames.length!==input.frames.length||base.frames.some(f=>!input.frames.some(v=>v.frameId===f.id)))throw Error('请选择原始关键帧方案，并为其中每个镜头选择唯一版本，不可遗漏或增加');
    await source(base.sourceProjectId,owner,base.sourceDigest);
    const anchored=base.visualMode==='anchored',frames=[];
    for(const original of base.frames){
      const a=await keyframes.readAsset(input.frames.find(f=>f.frameId===original.id),owner);
      if(a.board.plan.sourceDigest!==base.sourceDigest||a.board.plan.sourceProjectId!==base.sourceProjectId||a.board.plan.ratio!==base.ratio||
        a.frame.id!==original.id||a.frame.role!==original.role||a.frame.shotId!==original.shotId||a.frame.timeMs!==original.timeMs||a.frame.target!==original.target)throw Error('所选版本不属于同一原分镜与镜头');
      if(a.asset.ratioMismatch)throw Error('所选关键帧实际画幅不匹配，请先重绘或选择其他版本');
      if(!anchored&&a.board.jobs[a.frame.id].designMaster)throw Error('母版驱动镜头必须使用对应视觉母版方案选择，不可混入独立出图');
      frames.push({boardId:a.board.id,frameId:a.frame.id,assetId:input.frames.find(f=>f.frameId===original.id).assetId,
        role:a.frame.role,shotId:a.frame.shotId,timeMs:a.frame.timeMs,label:a.frame.label,version:a.board.plan.revision?.number??1,metadata:a.asset,
        ...(anchored&&a.board.jobs[a.frame.id].designMaster?{designMaster:a.board.jobs[a.frame.id].designMaster}:{})});
    }
    if(frames.reduce((sum,f)=>sum+f.metadata.bytes,0)>MAX_IMAGE_BYTES)throw Error('选择的图像总大小超过24 MiB');
    let designMaster;
    if(anchored){
      const hero=frames.find(f=>f.role==='hero');
      if(!hero)throw Error('视觉驱动方案必须选择主视觉母版');
      designMaster=masterPointer(masterIdentity(hero),hero.metadata,hero.version);
      assertMasterLineage(frames,designMaster);
      if(base.master&&!sameMaster(base.master,designMaster))throw Error('所选主视觉不是该方案锁定的母版');
    }
    const plan={version:'keyframe-selection-v1',sourceProjectId:base.sourceProjectId,sourceDigest:base.sourceDigest,baseBoardId:base.boardId,ratio:base.ratio,frames,...(base.previewScope?{previewScope:base.previewScope}:{}),...(designMaster?{designMaster}:{})},id=selectionId(owner,plan);
    return store.lock(id,async()=>{
      const existing=await store.read(id,owner);
      if(existing)return publicSelection(await get(id,owner));
      const r={schemaVersion:1,kind:'cgi_keyframe_selection',owner,id,plan,planDigest:digest(plan),createdAt:now()};
      await save(r);return publicSelection(r);
    });
  }
  async function inspect(input,owner,exec){
    if(!safe(input,['selectionId']))throw Error('一致性审查参数无效');
    return store.lock(input.selectionId,async()=>{
      const r=await get(input.selectionId,owner);
      const p=await source(r.plan.sourceProjectId,owner,r.plan.sourceDigest),images=await actualImages(r,owner);
      if(r.plan.previewScope==='master_only')return unavailable('单张主视觉不能核实跨镜一致性；查看真实原图并人工确认，或扩展完整预演');
      if(r.report)return {...publicSelection(r),status:'review_available'};
      if(r.approval)return unavailable('此选择已经批准，保留原批准记录；若需重新评估，请选择新版本');
      if(!keyframeHost||!visualHost||r.plan.frames.length<2||typeof exec?.callId!=='string'||!exec.callId||typeof exec.agent?.session?.readEvents!=='function')return unavailable('当前宿主无法提供可核实的多图视觉审查');
      const route=await visualHost.capabilities(exec);
      if(!route?.available)return unavailable(route?.reason??'当前模型不支持图像输入');
      if(images.length>route.maxImages||images.some(a=>a.saved.bytes>route.maxImageBytes)||images.reduce((n,a)=>n+a.saved.bytes,0)>route.maxBytes)return unavailable('选择的原图超过当前视觉模型附件容量');
      const frames=[],references=[];
      try{
        for(const a of images){
          const image=await keyframeHost.deliver(a.saved,a.frame,exec);
          if(!image)throw Error('无法提供真实图片');
          frames.push({frameId:a.frame.id,boardId:a.board.id,version:a.board.plan.revision?.number??1,assetId:r.plan.frames.find(f=>f.frameId===a.frame.id).assetId,shotId:a.frame.shotId,
            label:a.frame.label,actualSha256:a.saved.sha256,image});
        }
        if(r.plan.designMaster&&materials){
          const story=p.spec.storyboard,subject=story.visualBible.subjects.find(s=>s.id===story.visualDesign.productIdea.subjectId);
          const potential=story.references.filter(ref=>ref.attachmentId&&ref.source==='user_provided'&&ref.role==='reference_image'&&['product_exterior','product_interior','product_full','product_detail','product_packaging'].includes(ref.scope)&&subject.referenceIds.includes(ref.id));
          let bytes=frames.reduce((n,f)=>n+f.image.bytes,0);
          for(const ref of potential.slice(0,Math.min(4,route.maxImages-frames.length))){
            try{
              const actual=(await materials.resolve([ref.attachmentId],exec)).get(ref.attachmentId);
              if(!actual||actual.bytes>route.maxImageBytes||bytes+actual.bytes>route.maxBytes)continue;
              const {data,...image}=actual;delete image.name;
              const sha256=hash(data);
              if(!await keyframeHost.verify(image,sha256,exec))continue;
              references.push({referenceId:ref.id,scope:ref.scope,identityComparable:!['product_detail','product_packaging'].includes(ref.scope),actualSha256:sha256,image:await visualHost.verify(image,exec)});bytes+=image.bytes;
            }catch{/* bounded actual attachment comparison only; never invent references */}
          }
        }
        if(exec.signal?.aborted||!sameModel(await visualHost.capabilities(exec),route))throw Error('视觉模型已变化');
      }catch{return unavailable('实际图片附件保存或核验失败，未进行视觉评估');}
      const e={version:'keyframe-visual-evidence-v1',selectionId:r.id,selectionDigest:digest(r.plan),callId:exec.callId,provider:route.provider,model:route.model,frames,references};
      e.evidenceId=receiptDigest(e);r.evidence=e;await save(r);
      const design=p.spec.storyboard.visualDesign;
      return {status:'evidence_ready',selectionId:r.id,evidenceId:e.evidenceId,frames,references,requiredDimensions:checksFor(r.plan),
        context:{creativeProof:p.spec.quality?.creativeSelection?.creativeProof??null,subject:p.spec.storyboard.visualBible.subjects,style:p.spec.storyboard.visualBible.style,art:design.productionDesign.art,...(design.creativeSelection?{artLock:design.creativeSelection.artLock,selectedRoute:design.creativeSelection.selectedRoute}:{}),...(r.plan.designMaster?{designMaster:r.plan.designMaster}:{}),
          shots:images.map(a=>({frameId:a.frame.id,shotId:a.frame.shotId,role:a.frame.role,target:a.frame.target,state:a.frame.state}))},
        notice:'当前模型接收实际 AI 原图，可能产生模型图像 token 用量。仅评估实际图像的商品一致性、商业美术、静态状态衔接与构图；对照核心创意与开场/高潮/末镜的视觉变化，不证明动态；不验证实物或产地，不推断未展示特征。如有真实上传商品参考则仅比较其可见范围；没有清晰身份依据标记 uncertain。按 requiredDimensions 提交真实图片观察。'};
    });
  }
  async function report(input,owner,exec){
    if(!safe(input,['selectionId','evidenceId','checks']))throw Error('一致性报告参数无效');
    return store.lock(input.selectionId,async()=>{
      const r=await get(input.selectionId,owner),e=r.evidence;
      await actualImages(r,owner);
      if(r.report){if(r.report.evidenceId!==input.evidenceId)throw Error('审查证据已变化');return r.report;}
      if(r.approval)throw Error('已确认版本不覆盖审查记录');
      if(!e||e.evidenceId!==input.evidenceId||receiptDigest(e)!==e.evidenceId||e.selectionId!==r.id||e.selectionDigest!==digest(r.plan))throw Error('无可核实的图像审查证据，请先调用真实图片审查');
      if(!sameModel(await visualHost?.capabilities(exec),e)||!await visualHost.delivered(e,exec))throw Error('未找到同一模型实际接收的图片证据，不能保存一致性报告');
      for(const f of [...e.frames,...e.references]){await visualHost.verify(f.image,exec);if(!await keyframeHost?.verify(f.image,f.actualSha256,exec))throw Error('不能核验视觉审查实际附件字节');}
      const checks=normalizeChecks(input.checks,e.frames,e.references,r.plan);
      r.report={selectionId:r.id,evidenceId:e.evidenceId,model:e.model,source:'current_agent_keyframes',checks,checksDigest:digest(checks),status:interpretStatus(checks),checkedAt:now(),
        notice:'仅为当前模型对静态设计图的可见一致性观察；不代表真实商品鉴定、运动连续性或实际成片品质。'};
      await save(r);return r.report;
    });
  }
  async function bind(input,owner,exec){
    if(!safe(input,['selectionId','manualReview'])||(input.manualReview!==undefined&&typeof input.manualReview!=='boolean'))throw Error('绑定参数无效');
    return store.lock(input.selectionId,async()=>{
      const r=await get(input.selectionId,owner),p=await source(r.plan.sourceProjectId,owner,r.plan.sourceDigest),cfg=configSource();
      assertConfig(cfg,p);await actualImages(r,owner);
      const consistent=r.report?.status==='consistent';
      if(r.plan.designMaster&&r.report?.checks.some(c=>['visible_product_consistency','reference_fidelity'].includes(c.dimension)&&c.status==='issue'))throw Error('视觉母版方案存在已观察商品不一致，先修订相关关键帧，不能通过人工确认覆盖该问题');
      if(p.spec.quality?.creativeSelection?.creativeProof&&r.plan.designMaster&&r.report?.checks.some(c=>c.status==='issue'))throw Error('视觉预演存在已观察美术、构图或状态问题，请先重绘相关帧，不能用人工确认跳过已知问题');
      if(!r.approval&&!consistent&&input.manualReview!==true)throw Error('请先审查真实关键帧；无法审查或存在问题时，需用户看图后明确选择人工确认');
      const approval=r.approval??{mode:consistent?'consistent':'manual_confirmed',at:now(),reviewStatus:r.report?.status??'not_reviewed',
        ...(r.report?{reportDigest:digest(r.report)}:{})};
      const binding={version:'keyframe-video-v1',selectionId:r.id,sourceProjectId:p.id,sourceDigest:p.digest,frames:r.plan.frames,approval,...(r.plan.designMaster?{designMaster:r.plan.designMaster}:{})};
      const spec={...structuredClone(p.spec),keyframeBinding:binding},segment=spec.plan.segments[0];
      validateBinding(spec,p.route);buildBody(spec,segment.id,p.route,{validateOnly:true});
      // No model calls. Confirm exact selected versions and acknowledge review limitations.
      if(!r.approval){
        const answer=await ask(exec,{id:'cgi_keyframe_bind',header:'确认关键帧版本',question:[
          r.plan.frames.map(f=>f.label+' v'+f.version+' ('+f.boardId.slice(0,6)+')').join('、'),r.plan.ratio+' · '+r.plan.frames.length+' 张 AI 设计参考',
          ...(r.plan.previewScope==='master_only'?['仅单张主视觉，不验证开场、高潮画面或跨镜一致性。']:[]),
          ...(r.plan.designMaster?['同一主视觉母版 v'+r.plan.designMaster.version+'；真实商品依据仍优先。'] : []),
          ...(r.plan.designMaster&&r.report?.checks.find(c=>c.dimension==='reference_fidelity')?.status!=='consistent'?['未核实真实实物外观一致性，仅作 AI 设计示意。']:[]),
          ...(r.plan.frames.some(f=>f.metadata.sizeMismatch)?['部分图片实际尺寸不符1K规格，保留已核验的同画幅原图。']:[]),
          consistent?'可见一致性检查通过（不代表真实商品鉴定）。':'尚未通过自动一致性检查：'+(r.report?.status??'未审查')+'，请实际查看图片后人工确认。',
          '作为 Seedance 全参考创建独立视频方案；本次不扣费。'].join('\n'),approveLabel:consistent?'确认并创建方案':'人工确认并创建方案',rejectLabel:'继续调整'});
        if(!answer?.approved||exec?.signal?.aborted)return {...publicSelection(r),status:'not_approved',reason:'未取得真实版本确认，不创建视频方案'};
        assertConfig(configSource(),p);await actualImages(r,owner);approval.at=now();r.approval=approval;await save(r);
      }
      // Create a distinct content-addressed draft; never replace earlier takes.
      const fingerprint=productionDigest(spec,p.route),id=hash(owner+':'+fingerprint);
      const result=await videoStore.lock(id,async()=>{
        let video=await videoStore.read(id,owner);
        if(video){assertConfig(configSource(),video);if(video.digest!==fingerprint||productionDigest(video.spec,video.route)!==fingerprint)throw Error('旧视频方案摘要不匹配');}
        else{
          await readBoundKeyframeImages(spec,p.route,videoStore.root);
          video={schemaVersion:1,id,owner,binding:cfg.binding,route:p.route,digest:fingerprint,spec,review:null,
            jobs:{[segment.id]:{state:'draft',taskId:null}},createdAt:now(),updatedAt:now()};
          await videoStore.write(video);
        }
        return viewProject(video,{includePlan:true});
      });
      r.projectId=id;await save(r);
      return {...result,notice:'已创建使用选定 AI 关键帧的独立视频草案。仍需独立视频方案审核和费用确认；未提交视频。'};
    });
  }
  return {select,inspect,report,bind,read:async(id,owner)=>publicSelection(await get(id,owner))};
}
