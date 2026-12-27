import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {digest,hash} from '../../providers/seedance/config.js';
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
export function imageCostQuestion(board,frames){
  const count=new Set(frames.flatMap(f=>f.referenceIds)).size;
  const revision=board.plan.revision;
  return {id:'cgi_keyframe_cost',header:'确认关键帧费用',
    question:['《'+labelTitle(board.plan.title)+'》',frames.length+' 张 · '+board.plan.ratio+' · 1K · Seedream 5.5',
      frames.map(f=>f.label).join('、')+(revision?' · 重绘第 '+revision.number+' 版':''),count?'将发送 '+count+' 张已确认参考图至 MetaOntic AI（可能在不同请求复用）。':'无真实用户图片参考，按分镜文字设计 AI 示意。',
      ...(revision?.parentImage?['另发送上一版 AI 关键帧，仅作构图与连续性参考。']:[]),
      '每张独立计费，暂无可靠报价。本次不生成视频。'].join('\n'),
    approveLabel:'付费生成图片',rejectLabel:'暂不生成'};
}
export function viewBoard(board,{includePrompts=false}={}){
  const {plan}=board;
  return {boardId:board.id,sourceProjectId:plan.sourceProjectId,sourceDigest:plan.sourceDigest,planDigest:board.planDigest,title:plan.title,
    ...(plan.revision?{revision:{number:plan.revision.number,parentBoardId:plan.revision.parentBoardId,rootBoardId:plan.revision.rootBoardId,usesParentImage:Boolean(plan.revision.parentImage),change:plan.revision.change}}:{}),
    model:plan.model,ratio:plan.ratio,resolution:plan.resolution,size:plan.size,imageCount:plan.frames.length,warnings:plan.warnings,
    frames:plan.frames.map(({prompt,...f})=>{
      const j=board.jobs[f.id];return {...f,version:plan.revision?.number??1,...(includePrompts?{prompt}:{}),state:j.state==='submitting'?'submission_unknown':j.state,taskId:j.taskId??null,
        ...(j.asset?{asset:{assetId:assetIdentity(board,f.id,j.asset),source:'generated_keyframe',...j.asset}}:{}),
        ...(j.error?{error:j.error}:{}),...(j.queryError?{queryError:j.queryError}:{})};
    }),
    notice:'关键帧是 AI 设计图，不是原视频抽帧或实物依据。可选择已完成版本，经一致性审查或人工确认后创建视频参考方案；图片与视频分别授权。'};
}
export function createKeyframeService({videoStore,configSource,store=createStore(join(videoStore.root,'keyframes')),files=createKeyframeFiles(store.root),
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
    return b;
  }
  async function save(b){b.updatedAt=now();await store.write(b);}
  const frameFor=(b,id)=>{const frame=b.plan.frames.find(f=>f.id===id);if(!frame)throw Error('该方案不存在此关键帧');return frame;};
  async function plan(input,owner){
    if(!safeKeys(input,['projectId','includeProof']))throw Error('关键帧规划参数无效');
    const project=await source(input.projectId,owner);if(project.spec.keyframeBinding)throw Error('请使用原始未绑定关键帧的分镜规划');
    const compiled=planKeyframes(project,{includeProof:input.includeProof??false}),config=configSource();
    const id=idFor(owner,compiled.digest,config);
    return store.lock(id,async()=>{
      const existing=await store.read(id,owner);
      if(existing)return {...viewBoard(await get(id,owner)),imageConfigured:config.configured};
      const board={schemaVersion:1,kind:'cgi_keyframe_board',id,owner,plan:compiled.plan,planDigest:compiled.digest,
        route:config.route,binding:config.binding,jobs:Object.fromEntries(compiled.plan.frames.map(f=>[f.id,{state:'draft',taskId:null}])),createdAt:now()};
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
      const useParent=input.useParentImage??job.state==='succeeded';
      if(useParent&&(!job.asset||job.state!=='succeeded'||frame.referenceIds.length>=4))throw Error('上一版原图不可用或参考数量已达4张；可明确选择不复用上一版图');
      if(useParent)await files.read(parent.id,frame.id,job.asset);
      const change=input.change.trim(),rootBoardId=parent.plan.revision?.rootBoardId??parent.id;
      const root=await get(rootBoardId,owner),original=frameFor(root,frame.id);
      if(root.plan.revision||root.plan.sourceDigest!==parent.plan.sourceDigest)throw Error('无法核验原关键帧版本');
      const history=[...(parent.plan.revision?.history??(parent.plan.revision?[parent.plan.revision.change]:[]))];
      const prompt=original.prompt+(history.length?'\n既往重绘要求（本次修改优先）：'+history.join('；')+'。':'')+'\n单帧最新重绘要求（仅调整当前镜头，不修改已冻结商品身份/画幅/物理约束）：'+change+'。'+
        (useParent?'\n参考图第'+(frame.referenceIds.length+1)+'张是上一版 AI 设计图，仅用作待调整构图与视觉连续性，不是实物依据。':'')+
        '\n仍需满足原始真实素材约束；如调整与事实或当前镜头可见状态冲突，不构造未知商品特征。';
      if(prompt.length>12000)throw Error('重绘历史过长；请回到原版本重新设计，不追加无界提示词');
      const revision={number:(parent.plan.revision?.number??1)+1,parentBoardId:parent.id,rootBoardId,change,history:[...history,change],
        ...(useParent?{parentImage:{boardId:parent.id,frameId:frame.id,assetId:assetIdentity(parent,frame.id,job.asset),metadata:job.asset}}:{})};
      const nextPlan={...root.plan,frames:[{...original,prompt}],revision};
      const planDigest=digest(nextPlan),id=idFor(owner,planDigest,config);
      return store.lock(id,async()=>{
        const existing=await store.read(id,owner);if(existing)return viewBoard(await get(id,owner));
        const child={schemaVersion:1,kind:'cgi_keyframe_board',id,owner,plan:nextPlan,planDigest,route:config.route,binding:config.binding,
          jobs:{[frame.id]:{state:'draft',taskId:null}},createdAt:now()};
        await save(child);return viewBoard(child);
      });
    });
  }
  async function readAsset(selection,owner){
    const b=await get(selection.boardId,owner),frame=frameFor(b,selection.frameId),job=b.jobs[frame.id];
    if(job.state!=='succeeded'||!job.asset||selection.assetId!==assetIdentity(b,frame.id,job.asset))throw Error('关键帧资产不存在或版本已变化');
    return {board:b,frame,asset:job.asset,saved:await files.read(b.id,frame.id,job.asset)};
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
    if(!safeKeys(input,['boardId','frameIds'])||!Array.isArray(input.frameIds)||input.frameIds.length<1||input.frameIds.length>4||
      new Set(input.frameIds).size!==input.frameIds.length)throw Error('请选择1–4张有效关键帧');
    const initial=await get(input.boardId,owner);
    const sourceLock=hash('cgi-keyframe-source-lock:'+owner+':'+initial.plan.sourceDigest);
    return store.lock(sourceLock,()=>store.lock(input.boardId,async()=>{
      const b=await get(input.boardId,owner);await sourceFor(b,owner);
      const selected=input.frameIds.map(id=>frameFor(b,id));
      const selectedDraft=selected.filter(f=>b.jobs[f.id].state==='draft');
      if(!selectedDraft.length)return viewBoard(b); // idempotent read; never issue a duplicate POST
      if(selectedDraft.length!==selected.length)throw Error('已提交和未提交的关键帧不可混合授权；请仅选择尚未提交的帧');
      // A second board with an extra proof frame must not charge for identical
      // pending, unknown or already generated frames of the same source.
      for(const other of await store.list(owner)){
        if(other.id===b.id||other.kind!=='cgi_keyframe_board'||other.plan?.sourceDigest!==b.plan.sourceDigest||digest(other.plan.revision??null)!==digest(b.plan.revision??null))continue;
        const old=await get(other.id,owner);
        if(selected.some(f=>old.plan.frames.some(o=>o.id===f.id&&o.prompt===f.prompt&&old.jobs[o.id].state!=='draft')))
          throw Error('同一原分镜已有相同关键帧任务，请查询原方案，不能重复付费');
      }
      const config=configSource();assertImageConfig(config,b);
      const answer=await ask(exec,imageCostQuestion(b,selected));
      if(!answer?.approved||exec?.signal?.aborted)return {...viewBoard(b),reason:answer?.timedOut?'确认超时，未提交':'未取得费用授权，未提交'};
      const project=await sourceFor(b,owner),cache=new Map();
      // Resolve all chosen references after one authorization and before any
      // paid POST, so a missing picture cannot lead to unexpected partial cost.
      const inputs=[];
      for(const frame of selected){
        if(exec?.signal?.aborted)return {...viewBoard(b),reason:'已取消，未提交'};
        assertImageConfig(configSource(),b);
        const images=await references(project,frame,exec,cache);
        if(b.plan.revision?.parentImage){
          const parent=await readAsset(b.plan.revision.parentImage,owner);
          if(parent.board.plan.sourceDigest!==b.plan.sourceDigest||parent.frame.id!==frame.id||digest(parent.asset)!==digest(b.plan.revision.parentImage.metadata))throw Error('上一版关键帧不匹配');
          if(images.length>=4||[...cache.values()].reduce((n,i)=>n+i.data.length,0)+parent.saved.data.length>MAX_IMAGE_BYTES)throw Error('重绘参考图片超过数量或大小限制');
          images.push({data:parent.saved.data,mediaType:parent.saved.mediaType});
        }
        inputs.push(images);
      }
      for(let i=0;i<selected.length;i++){
        const frame=selected[i],job=b.jobs[frame.id];
        if(exec?.signal?.aborted)return {...viewBoard(b),reason:'已取消；保留已提交任务，未提交帧需另行授权'};
        const current=configSource();assertImageConfig(current,b);
        const client=clientFactory(current),body=buildImageBody(b.plan.revision?.parentImage?{...frame,referenceIds:[...frame.referenceIds,'previous_generated_frame']}:frame,b.plan.ratio,inputs[i]);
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
    if(!safeKeys(input,['boardId','frameId','waitSeconds'])||!Number.isSafeInteger(input.waitSeconds??0)||(input.waitSeconds??0)<0||(input.waitSeconds??0)>90)throw Error('查询参数无效');
    return store.lock(input.boardId,async()=>{
      const b=await get(input.boardId,owner),f=frameFor(b,input.frameId),job=b.jobs[f.id];
      if(job.state==='succeeded'){
        try{await files.read(b.id,f.id,job.asset);return viewBoard(b);}
        catch{job.state='artifact_pending';await save(b);}
      }
      if(!pending.has(job.state)||!validImageTaskId(job.taskId))return viewBoard(b);
      const deadline=Date.now()+(input.waitSeconds??0)*1000;
      for(;;){
        if(exec?.signal?.aborted)return {...viewBoard(b),reason:'查询取消，保留原任务'};
        const config=configSource();assertImageConfig(config,b);
        const client=clientFactory(config);
        try{
          if(job.state!=='artifact_pending'){
            const reply=await client.status(job.taskId,exec?.signal);
            if(!['running','succeeded','failed'].includes(reply?.state))throw Error('状态不明');
            job.state=reply.state==='succeeded'?'artifact_pending':reply.state;
            delete job.queryError;await save(b);
          }
          if(job.state==='artifact_pending'){
            assertImageConfig(configSource(),b);
            const raw=Buffer.from(await client.artifact(job.taskId,exec?.signal)),meta=inspectImageBytes(raw);
            if(job.asset&&job.asset.sha256!==meta.sha256)throw Error('取回结果与原图不一致');
            await files.save(b.id,f.id,raw);
            // Persist only the actual measured metadata and immutable content ID.
            job.asset={...meta,sizeMismatch:b.plan.size!==meta.width+'x'+meta.height,ratioMismatch:Math.abs(meta.width/meta.height-(b.plan.ratio==='16:9'?16/9:9/16))>.03};
            job.state='succeeded';delete job.queryError;await save(b);
            return viewBoard(b);
          }
          if(job.state==='failed'||Date.now()>=deadline)return viewBoard(b);
        }catch{
          job.queryError=job.state==='artifact_pending'?'ARTIFACT_PENDING':'QUERY_FAILED';await save(b);
          return {...viewBoard(b),reason:'读取原任务或取件失败；稍后查询原任务，不重新提交'};
        }
        try{await pause(Math.min(3000,Math.max(0,deadline-Date.now())),undefined,{signal:exec?.signal});}
        catch{return {...viewBoard(b),reason:'查询已取消，保留原任务'};}
      }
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
