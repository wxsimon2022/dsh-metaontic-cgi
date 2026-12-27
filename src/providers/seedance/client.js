import {assertConfig} from './config.js';
export class ProviderError extends Error{
  constructor(message,{code='PROVIDER_ERROR',status=null,phase='query'}={}){super(message);this.code=code;this.status=status;this.phase=phase;}
}
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const validTaskId=v=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,200}$/.test(v);
const httpsUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?v:null;}catch{return null;}};
export function extractTaskId(payload){
  for(const x of [payload,payload?.data,payload?.result,payload?.data?.result]){
    if(!object(x))continue;
    const id=x.task_id??x.taskId??x.id;if(validTaskId(id))return id;
  }
  return null;
}
export function parseTask(payload,expectedId){
  const p=[payload?.data?.result,payload?.data,payload?.result,payload].find(x=>object(x)&&(typeof x.status==='string'||typeof x.state==='string'));
  if(!p)throw new ProviderError('渠道未返回有效任务状态',{code:'INVALID_RESPONSE'});
  const id=extractTaskId(p);
  if(!id||id!==expectedId)throw new ProviderError('渠道返回的任务 ID 缺失或不匹配',{code:'TASK_ID_MISMATCH'});
  const remote=String(p.status??p.state).toLowerCase();
  const aliases={pending:'queued',processing:'running',success:'succeeded',completed:'succeeded',canceled:'cancelled',error:'failed'};
  const state=Object.hasOwn(aliases,remote)?aliases[remote]:remote;
  if(!['queued','running','succeeded','failed','cancelled','expired'].includes(state))throw new ProviderError('渠道返回未知任务状态',{code:'UNKNOWN_STATUS'});
  // 只读取明确的输出字段，不搜索输入参考或任意 URL。
  const url=httpsUrl(p.content?.video_url)||httpsUrl(p.output?.video_url)||httpsUrl(p.video_url);
  const code=typeof p.error?.code==='string'&&/^[A-Za-z0-9_.-]{1,100}$/.test(p.error.code)?p.error.code:null;
  return {id,state,videoUrl:state==='succeeded'?url:null,model:typeof p.model==='string'?p.model:null,errorCode:code};
}
async function request(config,fetcher,method,path,body,signal){
  assertConfig(config);
  const timeout=AbortSignal.timeout(60000);
  const combined=signal?AbortSignal.any([signal,timeout]):timeout;
  const phase=method==='POST'?'submit':'query';
  let response;
  try{
    response=await fetcher(config.route.origin+path,{method,headers:{Authorization:'Bearer '+config.apiKey,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:combined,redirect:'error'});
  }catch{throw new ProviderError('渠道网络请求未取得明确响应',{code:'NETWORK_UNKNOWN',phase});}
  if(!response.ok)throw new ProviderError('渠道返回 HTTP '+response.status,{code:'HTTP_ERROR',status:response.status,phase});
  let data;
  try{data=await response.json();}catch{throw new ProviderError('渠道响应无法解析',{code:'INVALID_RESPONSE',phase});}
  // Never expose raw payload, Authorization, input URLs or provider messages containing secrets.
  if(!object(data))throw new ProviderError('渠道响应格式无效',{code:'INVALID_RESPONSE',phase});
  return data;
}
export function createSeedanceClient(config,fetcher=globalThis.fetch){
  return {
    async submit(body,signal){
      const result=await request(config,fetcher,'POST',config.route.path,body,signal);
      const id=extractTaskId(result);
      if(!id||result.error||result.data?.error)throw new ProviderError('创建任务未返回可确认的任务 ID，请在渠道核实，禁止自动重试',{code:'SUBMISSION_UNKNOWN',phase:'submit'});
      return {taskId:id};
    },
    async query(id,signal){
      if(!validTaskId(id))throw new ProviderError('无效任务 ID',{code:'INVALID_TASK_ID'});
      const data=await request(config,fetcher,'GET',config.route.path+'/'+encodeURIComponent(id),undefined,signal);
      return parseTask(data,id);
    }
  };
}
