import {mkdir,writeFile,rename,rm} from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {SHOT_SIZES,ANGLES,MOVEMENTS} from './storyboard-schema.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time=ms=>(ms/1000).toFixed(1);
export async function createKeyframePreview({project,selections=[],mode='reference',materials,exec,file}){
  const story=project.spec.storyboard;
  if(!['reference','design'].includes(mode))throw Error('预演模式不合法');
  if(!story)throw Error('原项目没有专业分镜，不能制作参考构图预览');
  if(!Array.isArray(selections)||selections.length>9)throw Error('最多指定9张可选参考图');
  const explicit=new Map();
  for(const item of selections){
    if(!item||Object.keys(item).some(k=>!['shotId','attachmentId'].includes(k))||!story.shots.some(s=>s.id===item.shotId)||
      typeof item.attachmentId!=='string')throw Error('预览素材或镜头 ID 不合法');
    if(!explicit.has(item.shotId))explicit.set(item.shotId,new Set());
    explicit.get(item.shotId).add(item.attachmentId);
  }
  const refs=new Map(story.references.map(r=>[r.id,r]));
  const groups=new Map(story.groups.flatMap(g=>g.shotIds.map(id=>[id,g])));
  const cards=story.shots.map(shot=>{
    const group=groups.get(shot.id),referenceIds=new Set([
      ...story.visualBible.subjects.filter(s=>shot.subjectIds.includes(s.id)).flatMap(s=>s.referenceIds),
      ...(story.visualBible.locations.find(l=>l.id===shot.locationId)?.referenceIds??[]),
      ...(group?.referenceIds??[]).filter(id=>{const role=refs.get(id)?.role;
        return role==='first_frame'?group.shotIds[0]===shot.id:role==='last_frame'?group.shotIds.at(-1)===shot.id:role==='reference_image'&&refs.get(id)?.scope==='style';
      })
    ]);
    const bindings=[...referenceIds].map(id=>refs.get(id)).filter(Boolean);
    const unassigned=(group?.shotIds[0]===shot.id?group.referenceIds:[]).map(id=>refs.get(id)).filter(r=>r?.role==='reference_image'&&r.scope!=='style'&&
      !story.visualBible.subjects.some(s=>s.referenceIds.includes(r.id))&&!story.visualBible.locations.some(l=>l.referenceIds?.includes(r.id)));

    const selected=new Map(bindings.filter(r=>r.attachmentId).map(r=>[r.attachmentId,'已绑定 · '+({first_frame:'首帧',last_frame:'尾帧',reference_image:'主体/场景/风格参考'}[r.role])]));
    for(const r of unassigned)if(r.attachmentId&&!selected.has(r.attachmentId))selected.set(r.attachmentId,'本段参考 · 未指定镜头');
    for(const id of explicit.get(shot.id)??[])if(!selected.has(id))selected.set(id,'仅预演选图 · 未绑定制作');
    return {shot,selected,remote:[...bindings,...unassigned].filter(r=>r.url).length};
  });
  const ids=[...new Set(cards.flatMap(c=>[...c.selected.keys()]))];
  if(!ids.length&&mode==='reference')throw Error('暂无真实上传图片可用于视觉预演；请上传实物图并选择相关镜头。不会伪造关键帧。');
  if(ids.length&&!materials)throw Error('当前宿主不支持附件读取');
  const images=ids.length?await materials.resolve(ids,exec):new Map();
  const d=story.visualDesign,p=d?.productionDesign,creativeProof=project.spec.quality?.creativeSelection?.creativeProof;
  const covered=cards.filter(c=>c.selected.size).length;
  const ratio=project.spec.ratio==='9:16'?'9 / 16':'16 / 9';
  // No network image requests or active scripts.
  // Plain HTML img data URLs are repeated only for bounded card previews.
  // Limit the output size independently of the image input byte limit.
  const MAX_HTML=48*1024*1024;
  let approximate=0;
  const pages=cards.map(({shot,selected,remote})=>{
    const visual=[...selected].map(([id,label])=>{
      const image=images.get(id);if(!image)throw Error('参考预演缺少真实图片');
      approximate+=Math.ceil(image.data.length/3)*4;
      if(approximate>MAX_HTML)throw Error('参考预演图片复用过多，请减少选择的镜头或使用较小的图片');
      return '<figure><img src="data:'+image.mediaType+';base64,'+image.data.toString('base64')+'" alt="真实用户参考照片"><figcaption>'+esc(label)+' · '+image.width+'×'+image.height+'</figcaption></figure>';
    }).join('');
    const peak=p&&d.climaxShotId===shot.id?'<div class="peak"><b>高潮三阶段 · 计划示意</b>'+[p.peak.start,p.peak.turn,p.peak.end].map((v,i)=>'<div><span>'+['入镜','转折','揭示'][i]+'</span> '+esc(v)+'</div>').join('')+'</div>':'';
    const motion=d?.motionDesign?.events.find(e=>e.shotId===shot.id),m=motion?'<div class="peak"><b>动态事件 · 计划示意</b><div>'+esc(motion.element)+' · '+esc(motion.tempo)+'</div><div>'+esc(motion.trajectory)+'</div><div>中间状态：'+esc(motion.midState)+'</div>'+(motion.handoff?'<div>交接：'+esc(motion.handoff.connection)+'</div>':'')+'</div>':'';
    const typePlan=d?.motionDesign?.typographyPlan?.filter(t=>t.shotId===shot.id)??[];
    const typeBoard=typePlan.length?'<div class="peak"><b>后期文字设计 · 未合成</b>'+typePlan.map(t=>'<div>'+esc(t.copy)+' · '+esc(t.placement)+' · '+esc(t.motion)+'</div>').join('')+'</div>':'';
    const goals=creativeProof?.stages.filter(s=>s.shotId===shot.id)??[];
    const goalsBoard=mode==='design'&&goals.length?'<div class="peak"><b>创意视觉验收目标 · 未生成</b>'+goals.map(g=>'<div><span>'+esc(({opening:'开场钩子',proof:'商品证据',climax:'核心转折',hero:'主视觉'})[g.role])+' · '+time(g.timeMs)+'s</span> '+esc(g.visual)+'</div>').join('')+'</div>':'';
    const designImage=p&&shot.id===story.shots[0].id?p.openingImage:p&&shot.id===d.heroShotId?p.heroComposition:null;
    const board=mode==='design'?'<div class="schematic"><span>构图文字示意 · 非生成图</span><b>'+esc(designImage??shot.camera.composition)+'</b><small>'+esc(shot.camera.focus)+'</small></div>':'';
    return '<article><header><span>'+time(shot.startMs)+'–'+time(shot.endMs)+' 秒</span><h2>'+esc(shot.purpose)+'</h2></header>'+
      board+goalsBoard+peak+m+typeBoard+(visual?'<div class="pictures">'+visual+'</div>':'<div class="empty">此镜头没有本地参考画面，不代表模型会生成此处的画面。</div>')+
      (remote?'<p class="note">本镜头另含 '+remote+' 个 HTTPS 参考，预演不联网抓取。</p>':'')+
      '<p class="camera">'+esc(SHOT_SIZES[shot.camera.size])+' · '+esc(ANGLES[shot.camera.angle])+' · '+esc(MOVEMENTS[shot.camera.movement])+'</p>'+
      '<p>'+esc(shot.action)+'</p><p class="note">构图：'+esc(shot.camera.composition)+'；焦点：'+esc(shot.camera.focus)+'</p></article>';
  }).join('');
  const timeline=mode==='design'?'<section class="timeline" aria-label="镜头时间线">'+story.shots.map(s=>'<div style="flex-grow:'+(s.endMs-s.startMs)+'"><b>'+esc(s.id)+'</b><small>'+time(s.endMs-s.startMs)+'s</small></div>').join('')+'</section>':'';
  const art=mode==='design'&&p?'<section class="art"><h2>商业美术</h2>'+Object.entries(p.art).map(([key,v])=>'<p><b>'+({surface:'材质',lighting:'布光',space:'空间',props:'道具'}[key])+'</b> · '+esc(v)+'</p>').join('')+'</section>':'';
  const motionArt=mode==='design'&&d?.motionDesign?'<section class="art"><h2>动态品牌美术</h2>'+Object.entries(d.motionDesign.art).map(([key,v])=>'<p><b>'+({motif:'原创图形母题',graphicSpace:'动态空间',depth:'空间层次',typographyZone:'文字安全区'}[key])+'</b> · '+esc(v)+'</p>').join('')+'</section>':'';
  const proofBoard=mode==='design'&&creativeProof?'<section class="art"><h2>核心原创创意</h2><p>'+esc(creativeProof.concept)+'</p><p>商品依据：'+esc(creativeProof.feature)+'</p><p>视觉机制：'+esc(creativeProof.mechanism)+'</p><p class="note">验收时观察：'+esc(creativeProof.acceptance.join('；'))+'</p></section>':'';
  const label=mode==='design' ?'分镜设计预演':'参考构图预演';
  const html='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
    '<title>'+esc(project.spec.title)+' · '+label+'</title><style>body{margin:0;background:#111216;color:#f0f0f2;font:15px/1.65 system-ui,sans-serif}main{max-width:1160px;margin:auto;padding:28px}h1{font-size:30px;margin:0 0 8px}h2{font-size:18px;margin:4px 0 12px}p{margin:8px 0}.note,figcaption{color:#bcbec7;font-size:13px}.camera,header span{color:#e3b979;font-size:13px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:16px;margin-top:24px}article{background:#1c1e25;border:1px solid #353743;border-radius:12px;padding:16px}.timeline{display:flex;gap:4px;margin-top:22px;overflow:auto}.timeline div{padding:8px;background:#39312a;border-radius:5px;min-width:42px}.timeline small,.schematic small{display:block;color:#ccc}.art,.peak{margin:12px 0;padding:12px;background:#20242b;border-radius:8px}.peak div{margin-top:6px}.peak span,.schematic span{color:#e3b979;font-size:13px}.schematic{background:#13171e;border:1px dashed #656770;border-radius:8px;aspect-ratio:'+ratio+';display:grid;place-content:center;text-align:center;gap:8px;padding:10px;box-sizing:border-box}.pictures{display:grid;gap:12px}figure{margin:0}img,.empty{display:block;width:100%;aspect-ratio:'+ratio+';object-fit:contain;background:#08090c;border-radius:7px}.empty{box-sizing:border-box;display:grid;place-content:center;text-align:center;padding:20px;color:#bcbec7}figcaption{padding:6px 0 0}</style></head><body><main><h1>'+esc(project.spec.title)+'</h1><p>'+label+' · '+esc(project.spec.ratio)+' · '+esc(project.spec.resolution)+' · '+time(project.spec.plan.totalDurationMs)+' 秒</p>'+
    '<p class="note">使用真实上传图片原样适配画幅，非 AI 生成关键帧、实际首帧预测或成片。未绑定制作的预演图片不会自动发送给模型；确认制作用途须重新编译。预演含私人图片，请勿随意分享。文字示意不是商品画面，不能验证渲染。</p>'+proofBoard+timeline+art+motionArt+'<section class="grid">'+pages+'</section></main></body></html>';
  if(Buffer.byteLength(html)>MAX_HTML)throw Error('预演文件超过48 MiB限制');
  if(exec?.signal?.aborted)throw Error('预演已取消');
  await mkdir(dirname(file),{recursive:true,mode:0o700});
  const temp=file+'.'+randomUUID()+'.tmp';
  try{await writeFile(temp,html,{flag:'wx',mode:0o600});await rename(temp,file);}finally{await rm(temp,{force:true}).catch(()=>{});}
  return {status:mode==='design'?'design_preview':'reference_preview',projectId:project.id,previewDigest:project.digest,localPath:file,coveredShots:covered,totalShots:cards.length,
    images:ids.length,notice:(mode==='design'?'离线分镜文字构图与高潮节奏板（有图时附真实参考）；':'离线真实参考构图板；')+'不生成关键帧，不评估成片，不改变制作绑定、审核或费用授权。未绑定的图片仅用于预演。'};
}
