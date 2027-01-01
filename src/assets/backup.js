import {LIMITS,validateProduct,readPhotoBase64,readPhoto} from './model.js';
const FORMAT='metaontic-cgi-assets-v1';
const MAX_BACKUP=Math.ceil(LIMITS.libraryBytes*4/3)+4*1024*1024;
export async function exportAssets(products){
  const result=[];
  for(const input of products){
    const p=validateProduct(input),images=[];
    for(const photo of p.images){
      const {blob,...meta}=photo;
      images.push({...meta,data:await readPhotoBase64(photo)});
    }
    result.push({...p,images});
  }
  return new Blob([JSON.stringify({format:FORMAT,products:result})],{type:'application/json'});
}
export async function importAssets(file,options={}){if(!(file instanceof Blob)||file.size>MAX_BACKUP)throw Error('备份文件超过本地限制');let data;try{data=JSON.parse(await file.text());}catch{throw Error('备份不是有效 JSON');}if(data?.format!==FORMAT||!Array.isArray(data.products)||data.products.length>LIMITS.products)throw Error('备份版本不支持或商品数量超限');const result=[];let total=0;const ids=new Set();for(const p of data.products){if(!p||ids.has(p.id)||!Array.isArray(p.images)||p.images.length>LIMITS.images)throw Error('备份商品或图片记录无效');ids.add(p.id);const images=[];for(const i of p.images){if(typeof i?.data!=='string'||i.data.length>Math.ceil(LIMITS.imageBytes/3)*4||typeof i.name!=='string')throw Error('备份图片数据无效');let bytes;try{bytes=Uint8Array.from(atob(i.data),c=>c.charCodeAt(0));}catch{throw Error('备份图片编码错误');}total+=bytes.length;if(total>LIMITS.libraryBytes)throw Error('备份图片总容量超限');const f=new File([bytes],i.name,{type:i.type});const photo=await readPhoto(f,i.scope,{...options,id:i.id});if(photo.sha256!==i.sha256||photo.bytes!==i.bytes||photo.width!==i.width||photo.height!==i.height)throw Error('备份原图完整性不匹配');images.push(photo);}result.push(validateProduct({...p,images}));}return result;}
