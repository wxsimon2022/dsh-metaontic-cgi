import {ImageReadError} from './errors.js';
import {IMAGE_ROUTE,IMAGE_SIZES,assertImageConfig} from './config.js';
import {downloadImageBytes,MAX_IMAGE_BYTES} from './artifact.js';
const success=new Set(['succeeded','success','completed','complete','done','finished']);
const failed=new Set(['failed','failure','error','cancelled','canceled','expired']);
const types=new Set(['image/png','image/jpeg','image/webp']);
export const validImageTaskId=id=>typeof id==='string'&&id.length>0&&id.length<=512&&!/[\s/\\?#\u0000-\u001f]/u.test(id)&&!/^\.{1,2}$/.test(id);
export function buildImageBody(frame,ratio,images=[]){
  const size=IMAGE_SIZES[ratio];
  if(!size||typeof frame?.prompt!=='string'||!frame.prompt.trim()||frame.prompt.length>12000||!Array.isArray(images)||images.length>4||(Array.isArray(frame.referenceIds)&&images.length!==frame.referenceIds.length))throw Error('关键帧规格无效');
  let total=0;const image=images.map(i=>{
    if(!types.has(i.mediaType)||!Buffer.isBuffer(i.data)||!i.data.length)throw Error('图片参考格式无效');
    total+=i.data.length;if(total>MAX_IMAGE_BYTES)throw Error('图片参考总量超出限制');
    return 'data:'+i.mediaType+';base64,'+i.data.toString('base64');
  });
  return {model:IMAGE_ROUTE.model,prompt:frame.prompt,size,n:1,response_format:'url',watermark:false,...(image.length?{image}:{})};
}
async function readJson(response){
  if(!response.ok||!response.body)throw Error('图片渠道请求失败');
  let size=0;const chunks=[];
  for await(const chunk of response.body){size+=chunk.length;if(size>1024*1024)throw Error('图片渠道响应超过限制');chunks.push(Buffer.from(chunk));}
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('图片渠道响应格式无效');
  return data;
}
export function createSeedreamClient(config,{fetcher=globalThis.fetch,download=downloadImageBytes}={}){
  assertImageConfig(config);
  // Fixed origin/path; credentials are sent only to the documented API.
  if(config.route.origin!==IMAGE_ROUTE.origin||config.route.path!==IMAGE_ROUTE.path||config.route.model!==IMAGE_ROUTE.model)throw Error('图片渠道不受支持');
  async function request(path,signal,body){
    const budget=signal?AbortSignal.any([signal,AbortSignal.timeout(40000)]):AbortSignal.timeout(40000);
    try{
      const response=await fetcher(IMAGE_ROUTE.origin+IMAGE_ROUTE.path+path,{method:body?'POST':'GET',
        headers:{Authorization:'Bearer '+config.apiKey,'Content-Type':'application/json'},
        body:body?JSON.stringify(body):undefined,signal:budget,credentials:'omit',redirect:'error',cache:'no-store'});
      if(path.endsWith('/artifacts')&&[202,204].includes(response.status))
        throw new ImageReadError('ARTIFACT_PENDING');
      if(!response.ok){
        if([401,403].includes(response.status))throw new ImageReadError('IMAGE_ACCESS');
        if(response.status===404&&path.endsWith('/artifacts'))throw new ImageReadError('ARTIFACT_PENDING');
        throw new ImageReadError(response.status>=500||[408,429].includes(response.status)?'QUERY_FAILED':'IMAGE_REQUEST');
      }
      try{return await readJson(response);}
      catch(error){
        if(budget.aborted||error instanceof TypeError)throw new ImageReadError('QUERY_FAILED');
        throw new ImageReadError('IMAGE_RESPONSE');
      }
    }catch(error){
      if(body)throw Error('Seedream 请求失败，禁止自动重提');
      throw error instanceof ImageReadError?error:new ImageReadError('QUERY_FAILED');
    }
  }
  return {
    async submit(body,signal){
      const data=await request('/doubao',signal,body);
      const id=data.task_id??data.id;
      if(data.error||!validImageTaskId(id))throw Error('图片任务提交结果不明');
      return {taskId:id};
    },
    async status(id,signal){
      if(!validImageTaskId(id))throw Error('图片任务 ID 无效');
      const task=await request('/'+encodeURIComponent(id),signal);
      if(task.task_id!==undefined&&task.task_id!==id)throw new ImageReadError('IMAGE_RESPONSE');
      const state=typeof task.status==='string'?task.status.toLowerCase():'';
      if(failed.has(state))return {state:'failed'};
      if(task.error||!state)throw new ImageReadError('IMAGE_RESPONSE');
      return {state:success.has(state)?'succeeded':'running'};
    },
    async artifact(id,signal){
      if(!validImageTaskId(id))throw Error('图片任务 ID 无效');
      const data=await request('/'+encodeURIComponent(id)+'/artifacts',signal);
      if(data.error||!Array.isArray(data.artifacts)||data.task_id!==undefined&&data.task_id!==id)
        throw new ImageReadError('IMAGE_RESPONSE');
      const images=data.artifacts.filter(a=>typeof a?.type==='string'&&/image/i.test(a.type));
      if(!images.length)throw new ImageReadError('ARTIFACT_PENDING');
      if(images.length!==1)throw new ImageReadError('IMAGE_AMBIGUOUS');
      if(!images[0].content_url)throw new ImageReadError('ARTIFACT_PENDING');
      if(typeof images[0].content_url!=='string')throw new ImageReadError('IMAGE_URL');
      try{return Buffer.from(await download(images[0].content_url,{taskId:id,signal,limit:MAX_IMAGE_BYTES}));}
      catch(error){throw error instanceof ImageReadError?error:new ImageReadError('IMAGE_DOWNLOAD');}
    }
  };
}
