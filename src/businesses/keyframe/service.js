import {ImageReadError,imageIssue,transientImageIssue} from '../../providers/seedream/errors.js';
import {isAnchored,masterInput,masterPointer,masterIdentity,sameMaster,validateMasterPointer} from './visual-anchor.js';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {digest,hash,assertConfig} from '../../providers/seedance/config.js';
import {assertImageConfig,publicImageConfig} from '../../providers/seedream/config.js';
import {createSeedreamClient,buildImageBody,validImageTaskId} from '../../providers/seedream/client.js';
import {downloadImageBytes,MAX_IMAGE_BYTES} from '../../providers/seedream/artifact.js';
import {createStore} from '../video/store.js';
import {planKeyframes,verifySource} from './planner.js';
import {createKeyframeFiles,inspectImageBytes} from './image-file.js';
const now=()=>new Date().toISOString();
const pending=new Set(['submitted','running','artifact_pending']);
const idFor=(owner,planDigest,config)=>hash('cgi-keyframe-board-v1:'+owner+':'+planDigest+':'+digest({route:config.route,binding:config.binding}));
const safeKeys=(a,keys)=>a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).every(k=>keys.includes(k));
export const assetIdentity=(board,frameId,meta)=>hash('cgi-generated-keyframe:'+board.id+':'+frameId+':'+meta.sha256);
const labelTitle=v=>Array.from(String(v).replace(/\s+/g,' ')).slice(0,40).join('');
export function imageCostQuestion(board,frames,master=null){
  const count=new Set(frames.flatMap(f=>f.referenceIds)).size;
  const revision=board.plan.revision;
  return {id:'cgi_keyframe_cost',header:'确认关键帧费用',
    question:['《'+labelTitle(board.plan.title)+'》',frames.length+' 张 · '+board.plan.ratio+' · 1K · Seedream 5.5',
      frames.map(f=>f.label).join('、')+(revision?' · 重绘第 '+revision.number+' 版':''),count?'将发送 '+count+' 张已确认参考图至 MetaOntic AI（可能在不同请求复用）。':'无真实用户图片参考，按分镜文字设计 AI 示意。',
      ...(board.plan.illustrationApprovalRequired?['具体商品外观未核实，本批仅创意示意，不承诺实物还原。']:[]),
      ...(master?['另发送已确认 AI 主视觉母版 v'+master.version+'（'+master.boardId.slice(0,6)+'），仅作统一美术参考；实物原图优先。']:[]),
      ...(revision?.parentImage?['另发送上一版 AI 关键帧，仅作构图与连续性参考。']:[]),
      '每张独立计费，暂无可靠报价。本次不生成视频。'].join('\n'),
    approveLabel:board.plan.illustrationApprovalRequired?'确认示意并付费出图':'付费生成图片',rejectLabel:'暂不生成'};
}
export function viewBoard(board,{includePrompts=false}={}){
  const {plan}=board;
  return {boardId:board.id,sourceProjectId:plan.sourceProjectId,sourceDigest:plan.sourceDigest,planDigest:board.planDigest,title:plan.title,
    ...(plan.revision?{revision:{number:plan.revision.number,parentBoardId:plan.revision.parentBoardId,rootBoardId:plan.revision.rootBoardId,usesParentImage:Boolean(plan.revision.parentImage),change:plan.revision.change}}:{}),
    model:plan.model,ratio:plan.ratio,resolution:plan.resolution,size:plan.size,imageCount:plan.frames.length,warnings:plan.warnings,
    ...(isAnchored(plan)?{visualMode:'anchored',...(plan.visualStrategy.scope==='master_only'?{previewScope:'master_only'}:{}),masterFrameId:'kf_hero',master:board.masterLock??null,remainingImageCount:plan.frames.filter(f=>board.jobs[f.id].state==='draft'&&!(f.role==='hero'&&board.masterLock)).length,
      visualNotice:plan.visualStrategy.scope==='master_only'?'先看一张主视觉；用户可直接将它作为美术参考绑定（仅人工审查），或复用同图扩展完整预演。':'先实际取得并确认主视觉母版；其余关键帧使用同一版本，确认费后才发送母版。更换母版须建立新方案。'}:{visualMode:'independent'}),
    frames:plan.frames.map(({prompt,...f})=>{
      const j=board.jobs[f.id];return {...f,version:plan.revision?.number??1,...(includePrompts?{prompt}:{}),state:j.state==='submitting'?'submission_unknown':f.role==='hero'&&j.state==='draft'&&board.masterLock?'reused_master':j.state,taskId:j.taskId??null,
        ...(f.role==='hero'&&j.state==='draft'&&board.masterLock?{reusedMaster:board.masterLock}:{}),...(j.designMaster?{designMaster:j.designMaster}:{}),
        ...(j.asset?{asset:{assetId:assetIdentity(board,f.id,j.asset),source:'generated_keyframe',...j.asset}}:{}),
        ...(j.error?{error:j.error}:{}),...(j.queryError?{queryError:j.queryError,queryMessage:imageIssue(j.queryError)??'取件异常',retryable:transientImageIssue(j.queryError)}:{})};
    }),
    notice:isAnchored(plan)?'关键帧为 AI 设计图，选择后经一致性审查或人工确认才能创建参考方案，图片与视频分别授权。':'独立 AI 设计图仅供预览，未绑定视频，不能证明商品真实外观。'};
}
export function createKeyframeService({videoStore,configSource,videoConfigSource=null,store=createStore(join(videoStore.root,'keyframes')),files=createKeyframeFiles(store.root),
  clientFactory=createSeedreamClient,materials=null,download=downloadImageBytes,ask=async()=>({approved:false}),host=null,pause=sleep}){
  async function source(id,owner){
    const p=await videoStore.read(id,owner);
    if(!p)throw Error('当前会话没有该原分镜项目');verifySource(p);return p;
  }
  async function sourceFor(board,owner){
    const p=await source(board.plan.sourceProjectId,owner);
    if(p.digest!==board.plan.sourceDigest)throw Error('原分镜已变化，不能继续旧关键帧');
    return p;
  }
  async function get(id,owner){
    const b=await store.read(id,owner);
    if(!b||b.kind!=='cgi_keyframe_board'||digest(b.plan)!==b.planDigest||idFor(owner,b.planDigest,b)!==id||
      b.plan.frames.some(f=>!Object.hasOwn(b.jobs,f.id)))throw Error('当前会话没有可验证的关键帧方案');
    if(isAnchored(b.plan)){
      if(b.masterLock)validateMasterPointer(b.masterLock);
      if(b.plan.visualStrategy.seedMaster&&!sameMaster(b.plan.visualStrategy.seedMaster,b.masterLock))throw Error('固定视觉母版记录不一致');
      if(b.plan.revision?.designMaster&&!sameMaster(b.plan.revision.designMaster,b.masterLock))throw Error('重绘视觉母版记录不一致');
      for(const f of b.plan.frames){
        const job=b.jobs[f.id];
        if(f.role!=='hero'&&job.state!=='draft'&&!sameMaster(job.designMaster,b.masterLock))throw Error('关键帧视觉母版链路无法核实');
      }
    }
    return b;
  }
  async function save(b){b.updatedAt=now();await store.write(b);}
  const frameFor=(b,id)=>{const frame=b.plan.frames.find(f=>f.id===id);if(!frame)throw Error('该方案不存在此关键帧');return frame;};
  async function plan(input,owner){
    if(!safeKeys(input,['projectId','includeProof','mode','master']))throw Error('关键帧规划参数无效');
    const project=await source(input.projectId,owner);if(project.spec.keyframeBinding)throw Error('请使用原始未绑定关键帧的分镜规划');
    const compiled=planKeyframes(project,{includeProof:input.includeProof??false,mode:input.mode}),config=configSource();
    if(isAnchored(compiled.plan)&&videoConfigSource)assertConfig(videoConfigSource(),project);
    if(input.master!==undefined){
      if(!isAnchored(compiled.plan))throw Error('仅视觉母版模式可复用已生成主视觉');
      // A distinct, immutable board is created when changing the master.
      const a=await resolveMaster(input.master,project,owner,compiled.plan.frames.find(f=>f.role==='hero'));
      compiled.plan.visualStrategy.seedMaster=a.pointer;compiled.digest=digest(compiled.plan);
    }
    const id=idFor(owner,compiled.digest,config);
    return store.lock(id,async()=>{
      const existing=await store.read(id,owner);
      if(existing)return {...viewBoard(await get(id,owner)),imageConfigured:config.configured};
      const board={schemaVersion:1,kind:'cgi_keyframe_board',id,owner,plan:compiled.plan,planDigest:compiled.digest,
        route:config.route,binding:config.binding,...(compiled.plan.visualStrategy?.seedMaster?{masterLock:compiled.plan.visualStrategy.seedMaster}:{}),jobs:Object.fromEntries(compiled.plan.frames.map(f=>[f.id,{state:'draft',taskId:null}])),createdAt:now()};
      await save(board);return {...viewBoard(board),imageConfigured:config.configured};
    });
  }
  // Each redesign is a new one-frame board; v1 records are unchanged.
  async function revise(input,owner){
    if(!safeKeys(input,['boardId','frameId','change','useParentImage'])||typeof input.change!=='string'||input.change.trim().length<3||input.change.length>800||
      (input.useParentImage!==undefined&&typeof input.useParentImage!=='boolean'))throw Error('请提交单帧明确的重绘要求（3–800字符）');
    return store.lock(input.boardId,async()=>{
      const parent=await get(input.boardId,owner),frame=frameFor(parent,input.frameId),job=parent.jobs[frame.id];
      await sourceFor(parent,owner);
      if(!['succeeded','failed'].includes(job.state)||!validImageTaskId(job.taskId))throw Error('仅有已完成或明确失败的原任务可重绘；禁止绕过未知提交');
      const config=configSource();assertImageConfig(config,parent);
      const useParent=input.useParentImage??job.state==='succeeded',designMaster=job.designMaster;
      if(isAnchored(parent.plan)&&frame.role!=='hero'&&!designMaster)throw Error('无法核实待重绘镜头的视觉母版');
      if(useParent&&(!job.asset||job.state!=='succeeded'||frame.referenceIds.length+(designMaster?1:0)>=4))throw Error('上一版原图不可用或参考数量已达4张；可明确选择不复用上一版图');
      if(useParent)await files.read(parent.id,frame.id,job.asset);
      const change=input.change.trim(),rootBoardId=parent.plan.revision?.rootBoardId??parent.id;
      const root=await get(rootBoardId,owner),original=frameFor(root,frame.id);
      if(root.plan.revision||root.plan.sourceDigest!==parent.plan.sourceDigest)throw Error('无法核验原关键帧版本');
      const history=[...(parent.plan.revision?.history??(parent.plan.revision?[parent.plan.revision.change]:[]))];
      const prompt=original.prompt+(history.length?'\n既往重绘要求（本次修改优先）：'+history.join('；')+'。':'')+'\n单帧最新重绘要求（仅调整当前镜头，不修改已冻结商品身份/画幅/物理约束）：'+change+'。'+
        (useParent?'\n参考图第'+(frame.referenceIds.length+(designMaster?1:0)+1)+'张是上一版 AI 设计图，仅用作待调整构图与视觉连续性，不是实物依据。':'')+
        '\n仍需满足原始真实素材约束；如调整与事实或当前镜头可见状态冲突，不构造未知商品特征。';
      if(prompt.length>12000)throw Error('重绘历史过长；请回到原版本重新设计，不追加无界提示词');
      const revision={number:(parent.plan.revision?.number??1)+1,parentBoardId:parent.id,rootBoardId,change,history:[...history,change],...(designMaster?{designMaster}:{}),
        ...(useParent?{parentImage:{boardId:parent.id,frameId:frame.id,assetId:assetIdentity(parent,frame.id,job.asset),metadata:job.asset}}:{})};
      const nextPlan={...root.plan,frames:[{...original,prompt}],revision};
      if(isAnchored(root.plan)&&frame.role==='hero'){nextPlan.visualStrategy={...root.plan.visualStrategy};delete nextPlan.visualStrategy.seedMaster;}
      const planDigest=digest(nextPlan),id=idFor(owner,planDigest,config);
      return store.lock(id,async()=>{
        const existing=await store.read(id,owner);if(existing)return viewBoard(await get(id,owner));
        const child={schemaVersion:1,kind:'cgi_keyframe_board',id,owner,plan:nextPlan,planDigest,route:config.route,binding:config.binding,
          ...(designMaster?{masterLock:designMaster}:{}),jobs:{[frame.id]:{state:'draft',taskId:null}},createdAt:now()};
        await save(child);return viewBoard(child);
      });
    });
  }
  async function readAsset(selection,owner){
    const b=await get(selection.boardId,owner),frame=frameFor(b,selection.frameId),job=b.jobs[frame.id];
    if(job.state!=='succeeded'||!job.asset||selection.assetId!==assetIdentity(b,frame.id,job.asset))throw Error('关键帧资产不存在或版本已变化');
    return {board:b,frame,asset:job.asset,saved:await files.read(b.id,frame.id,job.asset)};
  }
  async function resolveMaster(input,project,owner,expectedHero){
    const selected=masterInput(input),a=await readAsset(selected,owner);
    const hero=expectedHero??planKeyframes(project,{mode:'independent'}).plan.frames.find(f=>f.role==='hero');
    if(a.board.plan.sourceDigest!==project.digest||a.board.plan.sourceProjectId!==project.id||a.board.plan.ratio!==project.spec.ratio||
      a.frame.role!=='hero'||a.frame.shotId!==hero.shotId||a.frame.timeMs!==hero.timeMs||a.frame.target!==hero.target||a.asset.ratioMismatch!==false)
      throw Error('视觉母版不属于同一原分镜、商品、画幅及主视觉状态');
    return {pointer:masterPointer(selected,a.asset,a.board.plan.revision?.number??1),saved:a.saved};
  }
  async function references(project,frame,exec,cache){
    const all=new Map(project.spec.storyboard.references.map(r=>[r.id,r])),result=[];let total=0;
    const cacheOne=(id,image)=>{
      const cached=[...cache.values()].reduce((n,i)=>n+i.data.length,0);
      if(cached+image.data.length>MAX_IMAGE_BYTES)throw Error('本批不同参考图合计超过24 MiB');
      cache.set(id,image);
    };
    const refs=frame.referenceIds.map(id=>{
      const ref=all.get(id);
      if(!ref||!['user_provided','user_confirmed'].includes(ref.source))throw Error('原分镜参考图片未确认');
      return ref;
    });
    const local=refs.filter(r=>r.attachmentId&&!cache.has(r.id));
    if(local.length){
      if(!materials)throw Error('宿主不支持真实附件读取');
      const images=await materials.resolve(local.map(r=>r.attachmentId),exec);
      for(const r of local){
        const image=images.get(r.attachmentId);
        if(!image)throw Error('真实附件无法读取');
        const meta=inspectImageBytes(image.data);
        if(meta.mediaType!==image.mediaType||meta.width!==image.width||meta.height!==image.height||meta.bytes!==image.bytes)throw Error('参考图与宿主记录不符');
        cacheOne(r.id,{data:image.data,mediaType:meta.mediaType});
      }
    }
    for(const r of refs){
      if(!cache.has(r.id)){
        const data=Buffer.from(await download(r.url,{signal:exec?.signal,limit:MAX_IMAGE_BYTES}));
        const meta=inspectImageBytes(data);cacheOne(r.id,{data,mediaType:meta.mediaType});
      }
      const image=cache.get(r.id);total+=image.data.length;if(total>MAX_IMAGE_BYTES)throw Error('单张关键帧参考图合计超过24 MiB');
      result.push(image);
    }
    return result;
  }
  async function submit(input,owner,exec){
    if(!safeKeys(input,['boardId','frameIds','master'])||!Array.isArray(input.frameIds)||input.frameIds.length<1||input.frameIds.length>4||
      new Set(input.frameIds).size!==input.frameIds.length)throw Error('请选择1–4张有效关键帧');
    const initial=await get(input.boardId,owner);
    const sourceLock=hash('cgi-keyframe-source-lock:'+owner+':'+initial.plan.sourceDigest);
    return store.lock(sourceLock,()=>store.lock(input.boardId,async()=>{
      const b=await get(input.boardId,owner),project=await sourceFor(b,owner);
      const selected=input.frameIds.map(id=>frameFor(b,id));
      const selectedDraft=selected.filter(f=>b.jobs[f.id].state==='draft');
      if(!selectedDraft.length)return viewBoard(b);
      if(selectedDraft.length!==selected.length)throw Error('已提交和未提交的关键帧不可混合授权；请仅选择尚未提交的帧');
      const anchored=isAnchored(b.plan),dependents=selected.filter(f=>f.role!=='hero');
      let master=null,masterImage=null;
      if(anchored){
        if(dependents.length&&dependents.length!==selected.length)throw Error('先单独生成主视觉母版并确认，再生成其他关键帧');
        if(!dependents.length&&(input.master!==undefined||b.masterLock))throw Error('已选择母版的方案不得再重复生成主视觉；如需换版请新建方案');
        if(dependents.length){
          const requested=input.master??masterIdentity(b.masterLock);
          if(!requested)throw Error('请先查看并确认实际已完成的主视觉母版，再提交其他关键帧');
          const a=await resolveMaster(requested,project,owner);
          master=a.pointer;masterImage=a.saved;
          if(b.masterLock&&!sameMaster(b.masterLock,master))throw Error('此方案母版已锁定；如需更换请用新母版创建新方案');
          if(selected.some(f=>f.referenceIds.length>=4))throw Error('真实参考数量已满，不能自动丢弃真实素材以加入母版');
        }
      }else if(input.master!==undefined)throw Error('独立出图模式不接受视觉母版');

      // A second board with an extra proof frame must not charge for identical
      // pending, unknown or already generated frames of the same source.
      for(const other of await store.list(owner)){
        if(other.id===b.id||other.kind!=='cgi_keyframe_board'||other.plan?.sourceDigest!==b.plan.sourceDigest||digest(other.plan.revision??null)!==digest(b.plan.revision??null))continue;
        const old=await get(other.id,owner);
        if(selected.some(f=>old.plan.frames.some(o=>o.id===f.id&&o.prompt===f.prompt&&old.jobs[o.id].state!=='draft'&&(!master&&!old.jobs[o.id].designMaster||sameMaster(master,old.jobs[o.id].designMaster)))))
          throw Error('同一原分镜已有相同关键帧任务，请查询原方案，不能重复付费');
      }
      const config=configSource();assertImageConfig(config,b);if(anchored&&videoConfigSource)assertConfig(videoConfigSource(),project);
      const answer=await ask(exec,imageCostQuestion(b,selected,master));
      if(!answer?.approved||exec?.signal?.aborted)return {...viewBoard(b),reason:answer?.timedOut?'确认超时，未提交':'未取得费用授权，未提交'};
      await sourceFor(b,owner);if(anchored&&videoConfigSource)assertConfig(videoConfigSource(),project);const cache=new Map();
      // Resolve all chosen references after one authorization and before any
      // paid POST, so a missing picture cannot lead to unexpected partial cost.
      if(master){
        const a=await resolveMaster(masterIdentity(master),project,owner);
        if(!sameMaster(a.pointer,master))throw Error('母版摘要在确认后变化，未提交');
        masterImage=a.saved;
      }
      const inputs=[];
      for(const frame of selected){
        if(exec?.signal?.aborted)return {...viewBoard(b),reason:'已取消，未提交'};
        assertImageConfig(configSource(),b);
        const images=await references(project,frame,exec,cache);
        if(master){
          if(images.length>=4||[...cache.values()].reduce((n,i)=>n+i.data.length,0)+masterImage.data.length>MAX_IMAGE_BYTES)throw Error('真实参考与视觉母版合计超限，未提交');
          images.push({data:masterImage.data,mediaType:masterImage.mediaType});
        }
        if(b.plan.revision?.parentImage){
          const parent=await readAsset(b.plan.revision.parentImage,owner);
          if(parent.board.plan.sourceDigest!==b.plan.sourceDigest||parent.frame.id!==frame.id||digest(parent.asset)!==digest(b.plan.revision.parentImage.metadata))throw Error('上一版关键帧不匹配');
          if(images.length>=4||[...cache.values()].reduce((n,i)=>n+i.data.length,0)+(masterImage?.data.length??0)+parent.saved.data.length>MAX_IMAGE_BYTES)throw Error('重绘参考图片超过数量或大小限制');
          images.push({data:parent.saved.data,mediaType:parent.saved.mediaType});
        }
        inputs.push(images);
      }
      for(let i=0;i<selected.length;i++){
        const frame=selected[i],job=b.jobs[frame.id];
        if(exec?.signal?.aborted)return {...viewBoard(b),reason:'已取消；保留已提交任务，未提交帧需另行授权'};
        const current=configSource();assertImageConfig(current,b);if(anchored&&videoConfigSource)assertConfig(videoConfigSource(),project);
        const client=clientFactory(current),body=buildImageBody({...frame,referenceIds:[...frame.referenceIds,...(master?['confirmed_design_master']:[]),...(b.plan.revision?.parentImage?['previous_generated_frame']:[])]},b.plan.ratio,inputs[i]);
        if(master){b.masterLock=master;job.designMaster=master;}
        job.state='submitting';job.authorizedAt=now();await save(b); // durable before POST
        let result;
        try{
          result=await client.submit(body,exec?.signal);
          if(!validImageTaskId(result?.taskId)||Object.values(b.jobs).some(j=>j!==job&&j.taskId===result.taskId))throw Error('无有效且独立的任务 ID');
        }catch{
          job.state='submission_unknown';job.error='SUBMISSION_UNKNOWN';await save(b);
          return {...viewBoard(b),reason:'提交结果不明，已停止本批剩余帧；不要自动重提，应先在渠道核实原任务'};
        }
        job.taskId=result.taskId;job.state='submitted';await save(b);
      }
      return viewBoard(b);
    }));
  }
  async function status(input,owner,exec){
    if(!safeKeys(input,['boardId','frameId','frameIds','waitSeconds'])||!Number.isSafeInteger(input.waitSeconds??0)||(input.waitSeconds??0)<0||(input.waitSeconds??0)>90)throw Error('查询参数无效');
    const multiple=Object.hasOwn(input,'frameIds');
    if(multiple===Object.hasOwn(input,'frameId'))throw Error('请指定 frameId 或 frameIds（二选一）');
    const ids=multiple?input.frameIds:[input.frameId];
    if(!Array.isArray(ids)||ids.length<1||ids.length>4||ids.some(id=>typeof id!=='string')||new Set(ids).size!==ids.length)throw Error('关键帧查询需要1–4个不同 ID');
    return store.lock(input.boardId,async()=>{
      const b=await get(input.boardId,owner),frames=ids.map(id=>frameFor(b,id)),waiting=[];
      const failures=new Map();
      for(const f of frames){
        const job=b.jobs[f.id];
        if(job.state==='succeeded'){
          try{await files.read(b.id,f.id,job.asset);continue;}
          catch{job.state='artifact_pending';await save(b);}
        }
        if(pending.has(job.state)&&validImageTaskId(job.taskId))waiting.push(f);
      }
      const windowMs=(input.waitSeconds??0)*1000;
      const deadline=Date.now()+windowMs;
      const timeout=windowMs?AbortSignal.timeout(windowMs):null;
      const signal=timeout&&exec?.signal?AbortSignal.any([timeout,exec.signal]):timeout??exec?.signal;
      const cancelled=()=>({...viewBoard(b),reason:'查询已取消，保留原任务'});
      let backoff=0;
      while(waiting.length){
        for(const f of [...waiting]){
          if(exec?.signal?.aborted)return cancelled();
          if(timeout?.aborted)break;
          const job=b.jobs[f.id],config=configSource();assertImageConfig(config,b);
          const client=clientFactory(config);
          let fallback='QUERY_FAILED';
          try{
            if(job.state!=='artifact_pending'){
              const reply=await client.status(job.taskId,signal);
              if(!['running','succeeded','failed'].includes(reply?.state))throw new ImageReadError('IMAGE_RESPONSE');
              job.state=reply.state==='succeeded'?'artifact_pending':reply.state;
              delete job.queryError;
              fallback='IMAGE_SAVE';
              await save(b);
            }
            if(job.state==='artifact_pending'){
              fallback='IMAGE_ACCESS';
              assertImageConfig(configSource(),b);
              fallback='IMAGE_DOWNLOAD';
              const raw=Buffer.from(await client.artifact(job.taskId,signal));
              fallback='IMAGE_INVALID';
              const meta=inspectImageBytes(raw);
              if(job.asset&&job.asset.sha256!==meta.sha256)throw new ImageReadError('IMAGE_CHANGED');
              fallback='IMAGE_SAVE';
              await files.save(b.id,f.id,raw);
              job.asset={...meta,sizeMismatch:b.plan.size!==meta.width+'x'+meta.height,ratioMismatch:Math.abs(meta.width/meta.height-(b.plan.ratio==='16:9'?16/9:9/16))>.03};
              job.state='succeeded';delete job.queryError;await save(b);
            }
            failures.delete(f.id);
          }catch(error){
            if(exec?.signal?.aborted)return cancelled();
            job.queryError=error instanceof ImageReadError?error.code:fallback;
            if(job.queryError!=='ARTIFACT_PENDING')failures.set(f.id,(failures.get(f.id)??0)+1);
            await save(b);
          }
          const stop=job.queryError&&(!transientImageIssue(job.queryError)||
            job.queryError!=='ARTIFACT_PENDING'&&failures.get(f.id)>=4);
          if(stop||!pending.has(job.state))waiting.splice(waiting.indexOf(f),1);
        }
        if(!waiting.length||timeout?.aborted||Date.now()>=deadline)break;
        const retry=waiting.some(f=>b.jobs[f.id].queryError);
        const delay=retry?Math.min(12000,2000*2**backoff):3000;
        backoff=retry?backoff+1:0;
        try{await pause(Math.min(delay,deadline-Date.now()),undefined,{signal});}
        catch{if(exec?.signal?.aborted)return cancelled();break;}
        if(Date.now()>=deadline)break;
      }
      const problems=frames.filter(f=>b.jobs[f.id].queryError).map(f=>f.label+'：'+imageIssue(b.jobs[f.id].queryError));
      return {...viewBoard(b),...(problems.length?{reason:problems.join('。')+'。保留原任务，禁止重提。'}:{})};
    });
  }
  async function getImage(input,owner,exec){
    if(!safeKeys(input,['boardId','frameId']))throw Error('图片取件参数无效');
    return store.lock(input.boardId,async()=>{
      const b=await get(input.boardId,owner),frame=frameFor(b,input.frameId),job=b.jobs[frame.id];
      if(job.state!=='succeeded'||!job.asset)throw Error('该关键帧尚未成功取件，请先查询原任务');
      const saved=await files.read(b.id,frame.id,job.asset);
      let image=null;
      try{if(host)image=await host.deliver(saved,frame,exec);}catch{/* The verified local original remains the deliverable. */}
      return {status:image?'image_ready':'local_file_ready',boardId:b.id,frameId:frame.id,label:frame.label,assetId:assetIdentity(b,frame.id,job.asset),
        source:'generated_keyframe',localPath:saved.localPath,metadata:job.asset,...(image?{image}:{}),
        notice:'AI 生成关键帧，非真实商品照片或视频帧。'+(image?'已生成真实宿主图片附件，可由支持的客户端展示。':'已验证本地原图，当前宿主未提供内联附件。')+(job.asset.ratioMismatch||job.asset.sizeMismatch?'实际图片画幅或尺寸与请求不符，保留原图，未重绘。':'')+' 未绑定视频。'};
    });
  }
  return {plan,revise,readAsset,submit,status,getImage,config:()=>publicImageConfig(configSource()),read:async(id,owner,includePrompts=false)=>viewBoard(await get(id,owner),{includePrompts}),list:async owner=>{
    const boards=[];for(const b of await store.list(owner)){
      try{boards.push(viewBoard(await get(b.id,owner)));}catch{/* do not expose damaged records */}
    }return boards;
  }};
}
