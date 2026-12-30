import {IMAGE_ROUTE} from './config.js';
import {ImageReadError} from './errors.js';
import {lookup} from 'node:dns/promises';
import {get} from 'node:https';
import {isIP} from 'node:net';
export const MAX_IMAGE_BYTES=24*1024*1024;
export function validatePublicImageUrl(value){
  if(typeof value!=='string'||value.length>8192)throw Error('图片地址不合法');
  let url;try{url=new URL(value);}catch{throw Error('图片地址不合法');}
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||isIP(url.hostname)||url.hostname.includes(':')||!url.hostname.includes('.')||
    /\.(?:local|localhost|internal|lan|home)\.?$/i.test(url.hostname)||url.hostname.endsWith('.'))throw Error('图片仅允许公网 HTTPS 地址');
  return url;
}
export function publicIpv4(ip){
  if(isIP(ip)!==4)return false;
  const [a,b,c]=ip.split('.').map(Number);
  return a>0&&a<224&&a!==10&&a!==127&&!(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&
    !(a===172&&b>=16&&b<=31)&&!(a===192&&[0,88,168].includes(b))&&!(a===198&&(b===18||b===19||b===51&&c===100))&&
    !(a===203&&b===0&&c===113)&&ip!=='168.63.129.16';
}
// Only the provider's own task result can use a proxy virtual address.
// User-supplied reference images never receive a task ID.
function proxyArtifact(url,taskId,addresses){
  return typeof taskId==='string'&&/^task_[a-zA-Z0-9_-]+$/.test(taskId)&&
    url.origin===IMAGE_ROUTE.origin&&url.pathname===IMAGE_ROUTE.path+'/'+taskId+'/artifacts/image-1/content'&&
    url.searchParams.size===1&&!!url.searchParams.get('access')?.trim()&&
    addresses.every(({address})=>isIP(address)===4&&/^198\.1[89]\./.test(address));
}
// Pin the resolved IPv4 to the TLS connection; never forward a credential,
// follow redirects, trust arbitrary local paths, or let DNS rebind.
export async function downloadImageBytes(value,{taskId,signal,limit=MAX_IMAGE_BYTES,resolve=lookup,request=get}={}){
  let url;
  try{url=validatePublicImageUrl(value);}catch{throw new ImageReadError('IMAGE_URL');}
  if(!Number.isSafeInteger(limit)||limit<1||limit>MAX_IMAGE_BYTES)throw Error('图片大小预算不合法');
  const budget=signal?AbortSignal.any([signal,AbortSignal.timeout(45000)]):AbortSignal.timeout(45000);
  budget.throwIfAborted();
  const addresses=await resolve(url.hostname,{family:4,all:true});
  budget.throwIfAborted();
  if(!Array.isArray(addresses)||!addresses.length)throw new ImageReadError('IMAGE_URL');
  if(!addresses.every(x=>publicIpv4(x.address))&&!proxyArtifact(url,taskId,addresses))
    throw new ImageReadError('IMAGE_DNS');
  const {address}=addresses[0];
  return new Promise((resolve,reject)=>{
    const req=request(url,{signal:budget,agent:false,family:4,rejectUnauthorized:true,servername:url.hostname,autoSelectFamily:false,lookup:(_host,options,done)=>options?.all?done(null,[{address,family:4}]):done(null,address,4)},res=>{
      const length=Number(res.headers['content-length']??0);
      if(res.statusCode!==200||length>limit){
        res.destroy();
        reject(new ImageReadError(length>limit?'IMAGE_SIZE':res.statusCode>=300&&res.statusCode<400?'IMAGE_REDIRECT':'IMAGE_DOWNLOAD'));
        return;
      }
      const chunks=[];let total=0;
      res.on('error',()=>reject(Error('图片取件失败')));
      res.on('aborted',()=>reject(Error('图片取件中断')));
      res.on('data',chunk=>{total+=chunk.length;if(total>limit){reject(new ImageReadError('IMAGE_SIZE'));res.destroy();return;}chunks.push(chunk);});
      res.on('end',()=>length&&length!==total?reject(Error('图片长度不匹配')):resolve(Buffer.concat(chunks,total)));
    });
    req.on('error',()=>reject(Error('图片取件失败')));
  });
}
