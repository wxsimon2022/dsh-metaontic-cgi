import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {emptyProduct,readPhoto,appendPhotos} from '../src/assets/model.js';
import {createMaterialPack,parseMaterialPack,PACK_MAX} from '../src/assets/transport.js';
import {createMaterials} from '../src/platform/materials.js';
import {compileDirectorSource} from '../src/businesses/director/storyboard.js';
import {createVideoService} from '../src/businesses/video/service.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {resolveConfig} from '../src/providers/seedance/config.js';
import {exampleStory} from './fixtures/storyboard.mjs';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9HcAAAAASUVORK5CYII=','base64');
async function fixture(scope='origin'){
 const photo=await readPhoto(new File([PNG],'original.png',{type:'image/png'}),scope,{decode:async()=>[1,1]});
 const product={...appendPhotos(emptyProduct(),[photo]),name:'民勤白兰瓜',origin:'甘肃民勤',facts:'用户提供事实',pronunciation:'民勤 mín qín'};
 const file=await createMaterialPack(product),bytes=Buffer.from(await file.arrayBuffer());
 const ref={attachmentId:'opaque-file-id-one',name:file.name,bytes:bytes.length};
 return {file,ref,bytes,product};
}
const event=(ref,kind='user',type='file')=>({type:'user/message',data:{role:'user',source:{kind},content:[{type,attachment:ref}]}});
function harness(f){
 const events=[event(f.ref)];let reads=0,validations=0,corrupt=false,badDecode=false;
 const service={async *readFileStream(ref){reads++;assert.equal(ref.attachmentId,f.ref.attachmentId);const b=Buffer.from(f.bytes);if(corrupt)b[b.length-1]^=1;yield b.subarray(0,13);yield b.subarray(13);},async validateImage({data,mediaType}){validations++;assert.equal(mediaType,'image/png');assert.deepEqual(Buffer.from(data),PNG);if(badDecode)throw Error('image invalid');}};
 const exec={agent:{session:{id:'pack-session',header:{agentPreset:'metaontic-cgi-director'},async readEvents(){return events;}}}};
 return {exec,events,service,materials:createMaterials(()=>service),reads:()=>reads,decodes:()=>validations,corrupt:()=>corrupt=true,badDecode:()=>badDecode=true};
}
test('原图素材包无 Base64/压缩路径，拒绝错误名称、篡改、超长、伪造尺寸及尾随字节',async()=>{
 const f=await fixture('whole');const p=await parseMaterialPack(f.bytes,f.file.name);
 assert.equal(p.product.name,'民勤白兰瓜');assert.equal(p.images[0].referenceScope,'product_exterior');assert.deepEqual(Buffer.from(p.images[0].data),PNG);
 const damaged=Buffer.from(f.bytes);damaged[damaged.length-1]^=1;await assert.rejects(parseMaterialPack(damaged,f.file.name),/SHA-256/);
 const oversized=Buffer.alloc(13);f.bytes.copy(oversized,0,0,12);oversized.writeUInt32BE(PACK_MAX,8);
 await assert.rejects(parseMaterialPack(oversized,f.file.name),/清单长度/);
 await assert.rejects(parseMaterialPack(f.bytes,'wrong.mcgipack'),/无效/);
 await assert.rejects(parseMaterialPack(Buffer.concat([f.bytes,Buffer.from([0])]),f.file.name),/长度/);
 const len=f.bytes.readUInt32BE(8),m=JSON.parse(f.bytes.subarray(12,12+len));m.images[0].width=2;const h=Buffer.from(JSON.stringify(m)),header=Buffer.from(f.bytes.subarray(0,12));header.writeUInt32BE(h.length,8);
 await assert.rejects(parseMaterialPack(Buffer.concat([header,h,PNG]),f.file.name),/尺寸/);
});
test('仅真实当前用户普通文件可成为素材；派生 ID 不传给宿主、不跨会话，解析失败不使用旧图',async()=>{
 const f=await fixture(),h=harness(f);h.events.push(event({...f.ref,attachmentId:'fake-tool'},'tool'),event({...f.ref,attachmentId:'other-name',name:'other.zip'}));
 const list=await h.materials.list(h.exec);assert.equal(list.status,'available');assert.equal(list.images.length,1);const image=list.images[0];
 assert.match(image.attachmentId,/^cgi-pack:[a-f0-9]{64}:0$/);assert.equal(image.packName,f.file.name);assert.equal(image.visualAnalysis,false);assert.equal(image.referenceScope,'scene');assert.ok(!JSON.stringify(list).includes(PNG.toString('base64')));assert.equal(h.decodes(),0);
 assert.equal((await h.materials.lookup(h.exec,[image.attachmentId]))(image.attachmentId).name,image.name);
 const other={agent:{session:{id:'other',async readEvents(){return [];}}}};
 await assert.rejects(h.materials.resolve([image.attachmentId],other),/不属于/);
 await assert.rejects(h.materials.resolve([f.ref.attachmentId],h.exec),/不属于/);
 await assert.rejects(h.materials.resolve([image.attachmentId.replace(/:0$/,':8')],h.exec),/不存在/);
 const photo=(await h.materials.resolve([image.attachmentId],h.exec)).get(image.attachmentId);
 assert.deepEqual(photo.data,PNG);assert.equal(h.decodes(),1);
 assert.equal(photo.base64,PNG.toString('base64'));
 assert.equal(Object.keys(photo).includes('base64'),false);
 h.corrupt();await assert.rejects(h.materials.resolve([image.attachmentId],h.exec),/SHA-256/);
 const failed=await h.materials.list(h.exec);assert.equal(failed.images.length,0);assert.equal(failed.invalidPacks.length,1);
});
test('普通文件通道缺少官方解码服务时明确不可用，不返回假图片',async()=>{
 const f=await fixture(),h=harness(f);delete h.service.validateImage;
 const list=await h.materials.list(h.exec);assert.equal(list.images.length,0);assert.equal(list.invalidPacks.length,1);
});
test('素材包原图进入 Seedance 前仍须批准；冻结只保存 locator，不发包或 Base64，拒绝错误用途及不支持渠道',async t=>{
 const h=harness(await fixture()),list=await h.materials.list(h.exec),id=list.images[0].attachmentId,root=await mkdtemp(join(tmpdir(),'cgi-material-pack-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const cfg=resolveConfig({apiKey:'test-key',inlineImages:true},{});
 const s=exampleStory();s.storyboard.references=[{id:'r1',kind:'image',role:'first_frame',attachmentId:id,scope:'scene'}];s.storyboard.groups=[{id:'seg1',shotIds:['s1','s2','s3'],referenceIds:['r1']}];
 const lookup=await h.materials.lookup(h.exec,[id]);
 assert.throws(()=>compileDirectorSource({...s,storyboard:{...s.storyboard,references:[{...s.storyboard.references[0],scope:'product_full'}]}},cfg.route,{attachmentLookup:lookup}),/用途/);
 assert.throws(()=>compileDirectorSource(s,resolveConfig({apiKey:'test-key'},{}).route,{attachmentLookup:lookup}),/未启用本地附件/);
 const compiled=compileDirectorSource(s,cfg.route,{attachmentLookup:lookup});let approved=false,posts=0;
 const service=createVideoService({store:createStore(root),configSource:()=>cfg,materials:h.materials,ask:async(_e,q)=>({approved:q.id==='cgi_review'||approved}),clientFactory:()=>({submit:async body=>{posts++;assert.equal(body.content[1].image_url.url,'data:image/png;base64,'+PNG.toString('base64'));assert.equal(body.content[1].role,'first_frame');return {taskId:'mock-pack-task'};}})});
 const owner=sessionOwner(h.exec),p=await service.prepare({...s,previewDigest:compiled.digest},owner,[],h.exec);
 await service.review(p.projectId,owner,h.exec);
 await service.submit(p.projectId,'seg1',owner,h.exec);assert.equal(posts,0);assert.equal(h.decodes(),0);
 approved=true;h.badDecode();await assert.rejects(service.submit(p.projectId,'seg1',owner,h.exec),/解码验证失败/);assert.equal(posts,0);
 assert.equal((await service.read(p.projectId,owner)).segments[0].state,'draft');
 const record=await readFile(join(root,'projects',p.projectId+'.json'),'utf8');assert.ok(record.includes(id));assert.ok(!record.includes('base64,'));assert.ok(!record.includes('mcgipack'));
});
test('素材包源字节成功通过官方验证后在已授权模拟渠道提交',async t=>{
 const h=harness(await fixture()),id=(await h.materials.list(h.exec)).images[0].attachmentId;
 const root=await mkdtemp(join(tmpdir(),'cgi-pack-submit-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const cfg=resolveConfig({apiKey:'test-key',inlineImages:true},{}),s=exampleStory();s.storyboard.references=[{id:'r1',kind:'image',role:'first_frame',attachmentId:id,scope:'scene'}];s.storyboard.groups=[{id:'seg1',shotIds:['s1','s2','s3'],referenceIds:['r1']}];
 const compiled=compileDirectorSource(s,cfg.route,{attachmentLookup:await h.materials.lookup(h.exec,[id])});let posts=0;
 const service=createVideoService({store:createStore(root),configSource:()=>cfg,materials:h.materials,ask:async()=>({approved:true}),clientFactory:()=>({submit:async body=>{posts++;assert.equal(body.content[1].image_url.url,'data:image/png;base64,'+PNG.toString('base64'));return {taskId:'mock-pack-task'};}})});
 const owner=sessionOwner(h.exec),p=await service.prepare({...s,previewDigest:compiled.digest},owner,[],h.exec);await service.review(p.projectId,owner,h.exec);
 const result=await service.submit(p.projectId,'seg1',owner,h.exec);assert.equal(result.segments[0].taskId,'mock-pack-task');assert.equal(posts,1);assert.equal(h.decodes(),1);
});

// Tiny, locally generated solid-color raster fixtures.
test('JPEG 与 WebP 原图尺寸与字节保持不变',async()=>{
 for(const [type,encoded] of [["image/jpeg", "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDzSiiivojxz//Z"], ["image/webp", "UklGRjYAAABXRUJQVlA4ICoAAACQAQCdASoCAAMAAUAmJaACdLoAA5gA/vh8s/8lP67vKLnu/7FnLYFiAAA="]]){
 const original=Buffer.from(encoded,'base64'),photo=await readPhoto(new File([original],'photo',{type}),'whole',{decode:async()=>[2,3]});
 const file=await createMaterialPack({...appendPhotos(emptyProduct(),[photo]),name:'测试商品'});
 const pack=await parseMaterialPack(new Uint8Array(await file.arrayBuffer()),file.name);
 assert.equal(pack.images[0].width,2);assert.equal(pack.images[0].height,3);assert.equal(pack.images[0].type,type);assert.deepEqual(Buffer.from(pack.images[0].data),original);
 }
});
