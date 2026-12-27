// DSH's native read_image uses the same exact-model capability gate and
// durable attachment blocks. No new LLM adapter or second agent.
function metadata(ref){
  if(!ref||typeof ref.attachmentId!=='string'||!ref.attachmentId||!['image/jpeg','image/png','image/webp','image/gif'].includes(ref.mediaType)||
    !Number.isSafeInteger(ref.bytes)||ref.bytes<=0||!Number.isSafeInteger(ref.width)||ref.width<=0||!Number.isSafeInteger(ref.height)||ref.height<=0)throw Error('宿主没有返回有效图片附件');
  return {attachmentId:ref.attachmentId,mediaType:ref.mediaType,bytes:ref.bytes,width:ref.width,height:ref.height,
    ...(typeof ref.name==='string'?{name:ref.name.slice(0,150)}:{})};
}
export function createVisualHost(getAttachments,getLlm){
  async function capabilities(exec){
    if(exec?.signal?.aborted)return {available:false,reason:'已取消'};
    try{
      const agent=exec?.agent;
      const routed=agent?.session?.requestHeader?.()?.config;
      const provider=routed?.provider??agent?.options?.provider,model=routed?.model??agent?.options?.model;
      const llm=getLlm(exec),store=getAttachments(exec);
      if(typeof provider!=='string'||typeof model!=='string'||typeof llm?.resolveModelInfo!=='function'||typeof store?.saveImage!=='function'||typeof store?.readImage!=='function')
        return {available:false,reason:'无法解析当前视觉模型或宿主附件服务'};
      const info=await llm.resolveModelInfo(provider,model,exec?.signal);
      if(!Array.isArray(info?.inputModalities)||!info.inputModalities.includes('image'))return {available:false,reason:'当前对话模型未明确支持图片输入，请切换至视觉模型'};
      const limits=store.imageLimits;
      if(!limits?.mediaTypes?.includes('image/jpeg')||!Number.isSafeInteger(limits.maxImagesPerMessage)||limits.maxImagesPerMessage<2||
        !Number.isSafeInteger(limits.maxMessageImageBytes)||!Number.isSafeInteger(limits.maxImageBytes))return {available:false,reason:'宿主没有可用的多图附件容量'};
      return {available:true,provider,model,maxImages:Math.min(limits.maxImagesPerMessage,16),maxBytes:Math.min(limits.maxMessageImageBytes,24*1024*1024),maxImageBytes:limits.maxImageBytes};
    }catch{return {available:false,reason:'无法核实当前视觉模型能力'};}
  }
  async function saveFrame(data,name,exec){
    if(exec?.signal?.aborted)throw Error('成片审查已取消');
    const store=getAttachments(exec);
    return metadata(await store.saveImage({data,mediaType:'image/jpeg',name}));
  }
  async function verify(ref,exec){
    const store=getAttachments(exec);
    const image=await store.readImage(ref,exec?.signal);
    const actual=metadata(image?.ref);
    if(['attachmentId','mediaType','bytes','width','height'].some(k=>actual[k]!==ref[k])||!(image.data instanceof Uint8Array)||image.data.byteLength!==ref.bytes)throw Error('审查附件无法验证');
    return actual;
  }
  async function delivered(receipt,exec){
    try{
      const events=await exec.agent.session.readEvents();
      const expected=[...receipt.frames,...receipt.references].map(f=>f.image.attachmentId);
      return events.some(event=>{
        const message=event?.data?.message;
        if(event.type!=='tool/result'||message?.role!=='tool'||message.source?.kind!=='tool'||message.toolCallId!==receipt.callId||message.isError||
          !Array.isArray(message.content))return false;
        const images=message.content.filter(b=>b.type==='image').map(b=>b.attachment?.attachmentId);
        if(images.length!==expected.length||images.some((id,i)=>id!==expected[i]))return false;
        try{return JSON.parse(message.content[0]?.text).evidenceId===receipt.evidenceId;}catch{return false;}
      });
    }catch{return false;}
  }
  return {capabilities,saveFrame,verify,delivered};
}
// Text labels bind every actual image to its receipt ID and decoded timestamp.
export const visualEvidenceOutput={schema:{type:'object'},render(_args,value){
  if(value?.status!=='evidence_ready')return [{type:'text',text:JSON.stringify(value)}];
  const {frames,references,...summary}=value;
  const blocks=[{type:'text',text:JSON.stringify({...summary,frames:frames.map(({image,...f})=>f),references:references.map(({image,...r})=>r)})}];
  for(const frame of frames){
    blocks.push({type:'text',text:'实际视频抽样 '+frame.frameId+' · '+frame.timeMs+'ms（计划镜头：'+(frame.plannedShotId??'无对应')+'）'},{type:'image',attachment:frame.image});
  }
  for(const reference of references){
    blocks.push({type:'text',text:'真实已绑定参考 '+reference.referenceId+' · '+(reference.scope??'未声明可见范围')},{type:'image',attachment:reference.image});
  }
  return blocks;
}};
