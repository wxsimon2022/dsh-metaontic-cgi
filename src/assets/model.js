export const LIMITS=Object.freeze({products:200,images:9,imageBytes:8*1024*1024,selectedBytes:24*1024*1024,libraryBytes:128*1024*1024, pixels:25_000_000});
export const SCOPES=Object.freeze({whole:'整品/外观',detail:'表面细节',interior:'切面/内部',packaging:'包装/标签',origin:'产地/环境',style:'风格参考'});
export const TYPES=Object.freeze({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'});
export const FIELDS=Object.freeze({name:100,origin:120,category:80,facts:1500,pronunciation:300});
export const uuid=()=>globalThis.crypto.randomUUID();
const idOK=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/i.test(id);
const clean=(value,max)=>{if(typeof value!=='string'||value.length>max)throw Error('商品资料格式或长度不正确');return value.trim();};
export function emptyProduct(){return {id:uuid(),revision:0,name:'',origin:'',category:'',facts:'',pronunciation:'',mainImageId:null,images:[]};}
export function signature(b){if([137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v))return 'image/png';if(b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';if(String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP')return 'image/webp';return null;}
export async function digest(buffer){return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');}
// Encode the original bytes without canvas conversion or lossy recompression.
function encodePhoto(bytes){
  if(typeof bytes.toBase64==='function')return bytes.toBase64();
  // Keep each intermediate string small and pad only the final block.
  const blocks=[],size=3*8192;
  for(let i=0;i<bytes.length;i+=size)
    blocks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+size))));
  return blocks.join('');
}
async function dimensions(blob,base64){
  const img=new Image();
  img.src='data:'+blob.type+';base64,'+base64;
  await img.decode();
  return [img.naturalWidth,img.naturalHeight];
}
export async function readPhoto(file,scope='whole',{decode=dimensions,id=uuid()}={}){
  if(!(file instanceof Blob)||!file.size||file.size>LIMITS.imageBytes||!Object.hasOwn(SCOPES,scope)||!idOK(id))throw Error('请选择不超过 8 MiB 的 PNG、JPEG 或 WebP 图片');
  const bytes=await file.arrayBuffer(),type=signature(new Uint8Array(bytes));if(!type||(file.type&&file.type!==type))throw Error('图片真实格式不支持或与文件类型不符');
  const blob=new Blob([bytes],{type}),base64=encodePhoto(new Uint8Array(bytes));
  let width,height;try{[width,height]=await decode(blob,base64);}catch{throw Error('图片无法正常解码');}
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>LIMITS.pixels)throw Error('图片尺寸无效或超过 2500 万像素');
  const photo={id,name:String(file.name??'图片').replace(/^.*[\\/]/,'').slice(0,120),type,scope,width,height,bytes:blob.size,sha256:await digest(bytes),blob};
  // Transient upload value only. Metadata copies and IndexedDB keep one original.
  return Object.defineProperty(photo,'base64',{value:base64});
}
export function validateProduct(p,{temporary=false}={}){
  if(!p||!idOK(p.id)||!Number.isSafeInteger(p.revision)||p.revision<0||!Array.isArray(p.images)||p.images.length>LIMITS.images)throw Error('商品资料无效或超过9张图片');
  const result={id:p.id,revision:p.revision};for(const [k,max] of Object.entries(FIELDS))result[k]=clean(p[k]??'',max);
  if(!temporary&&!result.name)throw Error('请填写商品名称');
  const ids=new Set(),hashes=new Set();let total=0;
  result.images=p.images.map(i=>{if(!i||!idOK(i.id)||ids.has(i.id)||hashes.has(i.sha256)||!Object.hasOwn(TYPES,i.type)||!Object.hasOwn(SCOPES,i.scope)||!/^([a-f0-9]{64})$/.test(i.sha256)||!(i.blob instanceof Blob)||i.blob.type!==i.type||i.bytes!==i.blob.size||i.bytes<1||i.bytes>LIMITS.imageBytes||!Number.isSafeInteger(i.width)||!Number.isSafeInteger(i.height)||i.width<1||i.height<1||i.width*i.height>LIMITS.pixels)throw Error('图片资料无效或重复');ids.add(i.id);hashes.add(i.sha256);total+=i.bytes;return {id:i.id, name:clean(i.name,120),type:i.type,scope:i.scope,width:i.width,height:i.height,bytes:i.bytes,sha256:i.sha256,blob:i.blob};});
  if(total>LIMITS.selectedBytes)throw Error('单件商品图片总大小不得超过 24 MiB');
  result.mainImageId=p.mainImageId??result.images[0]?.id??null;if(result.mainImageId!==null&&!ids.has(result.mainImageId))throw Error('主图不存在');
  return result;
}
export function appendPhotos(product,photos){const images=[...product.images];for(const photo of photos){if(!images.some(i=>i.sha256===photo.sha256))images.push(photo);}return validateProduct({...product,images},{temporary:true});}
export function productBytes(p){return p.images.reduce((n,i)=>n+i.bytes,0);}
export function searchProducts(products,query){const q=query.trim().toLocaleLowerCase();return products.filter(p=>[p.name,p.origin,p.category,p.facts].join(' ').toLocaleLowerCase().includes(q));}
async function verifiedBytes(photo){
  if(!(photo?.blob instanceof Blob)||photo.bytes!==photo.blob.size||photo.bytes>LIMITS.imageBytes||photo.blob.type!==photo.type)
    throw Error('本地图片资料无效，请重新导入');
  const bytes=new Uint8Array(await photo.blob.arrayBuffer());
  if(signature(bytes)!==photo.type||await digest(bytes)!==photo.sha256)throw Error('本地图片完整性校验失败，请重新导入');
  return bytes;
}
export async function verifyPhoto(photo){await verifiedBytes(photo);}
export async function readPhotoBase64(photo){return encodePhoto(await verifiedBytes(photo));}
