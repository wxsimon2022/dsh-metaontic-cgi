// Single-product, uncompressed binary transport. Not a library backup or ZIP:
// a bounded JSON manifest followed by exact original bytes; no paths,
// compression, extraction, or image/base64 content in the conversation text.
import {LIMITS,SCOPES,TYPES,FIELDS,signature,digest,uuid,verifyPhoto} from './model.js';
const MAGIC=Uint8Array.of(77,67,71,73,80,75,49,10);
const MANIFEST_MAX=32*1024;
export const PACK_MAX=LIMITS.selectedBytes+MANIFEST_MAX+12;
export const PACK_MIME='application/vnd.metaontic.cgi-assets';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const HASH=/^[a-f0-9]{64}$/;
export const PACK_NAME=/^cgi-product-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.mcgipack$/i;
export const referenceName=image=>`cgi-${image.id}-${image.scope}.${TYPES[image.type]}`;
// A partial surface detail or packaging picture is supplemental, not proof
// of the whole product, nor of an unshown cutaway.
export const referenceScope=scope=>({whole:'product_exterior',interior:'product_interior',origin:'scene',detail:'product_detail',packaging:'product_packaging',style:'style'})[scope];
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
function validateManifest(m){
  if(!exact(m,['format','transferId','product','images'])||m.format!=='metaontic-cgi-material-v1'||typeof m.transferId!=='string'||!UUID.test(m.transferId)||!exact(m.product,['id','mainImageId',...Object.keys(FIELDS)])||
    typeof m.product.id!=='string'||!UUID.test(m.product.id)||!Array.isArray(m.images)||m.images.length<1||m.images.length>LIMITS.images)throw Error('商品素材包清单无效');
  for(const [k,max] of Object.entries(FIELDS))if(typeof m.product[k]!=='string'||m.product[k].length>max)throw Error('商品素材包资料无效');
  const ids=new Set(),hashes=new Set();let total=0;
  for(const i of m.images){
    if(!exact(i,['id','scope','type','width','height','bytes','sha256'])||typeof i.id!=='string'||!UUID.test(i.id)||ids.has(i.id)||typeof i.sha256!=='string'||!HASH.test(i.sha256)||hashes.has(i.sha256)||!Object.hasOwn(SCOPES,i.scope)||!Object.hasOwn(TYPES,i.type)||
      !Number.isSafeInteger(i.bytes)||i.bytes<1||i.bytes>LIMITS.imageBytes||!Number.isSafeInteger(i.width)||!Number.isSafeInteger(i.height)||i.width<1||i.height<1||i.width*i.height>LIMITS.pixels)throw Error('商品素材包图片清单无效或重复');
    ids.add(i.id);hashes.add(i.sha256);total+=i.bytes;
  }
  if(total>LIMITS.selectedBytes||m.product.mainImageId!==null&&!ids.has(m.product.mainImageId))throw Error('素材包容量或主图无效');
  return total;
}
function rasterSize(bytes,type){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const ascii=(off,n)=>String.fromCharCode(...bytes.subarray(off,off+n));
  if(type==='image/png'){
    if(bytes.length<24||v.getUint32(8)!==13||ascii(12,4)!=='IHDR')throw Error('PNG 图片头无效');
    return [v.getUint32(16),v.getUint32(20)];
  }
  if(type==='image/jpeg'){
    let at=2;
    while(at+4<=bytes.length){
      if(bytes[at++]!==255)break;
      while(bytes[at]===255)at++;
      const marker=bytes[at++];
      if(marker===0xd9||marker===0xda)break;
      if(marker===1||marker>=0xd0&&marker<=0xd7)continue;
      if(at+2>bytes.length)break;
      const length=v.getUint16(at);
      if(length<2||at+length>bytes.length)break;
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
        if(length<8)break;return [v.getUint16(at+5),v.getUint16(at+3)];
      }
      at+=length;
    }
    throw Error('JPEG 图片头无效');
  }
  if(type==='image/webp'){
    if(bytes.length<20||v.getUint32(4,true)+8!==bytes.length)throw Error('WebP 图片头无效');
    for(let at=12;at+8<=bytes.length;){
      const kind=ascii(at,4),n=v.getUint32(at+4,true),p=at+8;
      if(p+n>bytes.length)break;
      if(kind==='VP8X'&&n>=10)return [1+bytes[p+4]+bytes[p+5]*256+bytes[p+6]*65536,1+bytes[p+7]+bytes[p+8]*256+bytes[p+9]*65536];
      if(kind==='VP8 '&&n>=10&&bytes[p+3]===0x9d&&bytes[p+4]===1&&bytes[p+5]===0x2a)return [v.getUint16(p+6,true)&0x3fff,v.getUint16(p+8,true)&0x3fff];
      if(kind==='VP8L'&&n>=5&&bytes[p]===0x2f){const bits=v.getUint32(p+1,true);return [1+(bits&0x3fff),1+((bits>>>14)&0x3fff)];}
      at=p+n+(n%2);
    }
    throw Error('WebP 图片头无效');
  }
  throw Error('图片格式无效');
}
export async function createMaterialPack(product){
  const transferId=uuid(),selected=product.images;
  const manifest={format:'metaontic-cgi-material-v1',transferId,product:{id:product.id,mainImageId:selected.some(i=>i.id===product.mainImageId)?product.mainImageId:null,...Object.fromEntries(Object.keys(FIELDS).map(k=>[k,product[k]]))},
    images:selected.map(({id,scope,type,width,height,bytes,sha256})=>({id,scope,type,width,height,bytes,sha256}))};
  validateManifest(manifest);
  await Promise.all(selected.map(verifyPhoto));
  const json=new TextEncoder().encode(JSON.stringify(manifest));
  if(json.length>MANIFEST_MAX)throw Error('商品素材包清单过大');
  const header=new Uint8Array(12);header.set(MAGIC);new DataView(header.buffer).setUint32(8,json.length);
  return new File([header,json,...selected.map(i=>i.blob)],`cgi-product-${transferId}.mcgipack`,{type:PACK_MIME});
}
export async function parseMaterialPack(input,name){
  if(!(input instanceof Uint8Array)||input.length<13||input.length>PACK_MAX||!MAGIC.every((b,i)=>input[i]===b)||typeof name!=='string'||!PACK_NAME.test(name))throw Error('无效商品素材包');
  const length=new DataView(input.buffer,input.byteOffset,input.byteLength).getUint32(8);
  if(length<1||length>MANIFEST_MAX||12+length>input.length)throw Error('商品素材包清单长度无效');
  let m;try{m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(input.subarray(12,12+length)));}catch{throw Error('商品素材包清单无法解析');}
  const total=validateManifest(m);
  if(name!==`cgi-product-${m.transferId}.mcgipack`||12+length+total!==input.length)throw Error('商品素材包名称或实际长度不匹配');
  let at=12+length;const images=[];
  for(const i of m.images){
    const data=input.subarray(at,at+i.bytes);at+=i.bytes;
    if(signature(data)!==i.type||await digest(data)!==i.sha256)throw Error('商品素材包原图 SHA-256 或格式验证失败');
    const [w,h]=rasterSize(data,i.type);
    if(w<1||h<1||w*h>LIMITS.pixels||!((w===i.width&&h===i.height)||(i.type==='image/jpeg'&&w===i.height&&h===i.width)))throw Error('商品素材包图片尺寸不匹配');
    images.push({...i,name:referenceName(i),referenceScope:referenceScope(i.scope),data});
  }
  return {product:m.product,images};
}
