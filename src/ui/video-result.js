import {mountToolSummaries} from './tool-summary.js';
import {mountDraftProgress} from './draft-progress.js';
import {VIDEO_RESULT_KIND,deliveryMetadata,playbackUrl} from '../shared/video-delivery.js';

// Only replay tool-owned, successfully completed download/status metadata.
// Do not parse assistant prose or generic JSON as media references.
export function videoDeliveryFromEvent(event){
  const d=event?.data,message=d?.message;
  if(event?.type!=='tool/result'||!Number.isSafeInteger(event.seq)||event.seq<0||
    !Number.isSafeInteger(d?.turn)||d.turn<0||message?.role!=='tool'||message.source?.kind!=='tool'||message.isError||d.isError)return null;
  const name=d.name??d.call?.name??message.source?.name;
  if(name!==undefined&&!['cgi_video_download','cgi_video_status','cgi_video_submit'].includes(name))return null;
  return deliveryMetadata(d.meta?.metaonticCgiVideo);
}

export function createVideoResultDefinition(){
  return {kind:VIDEO_RESULT_KIND,target:'chat',
    match(event){return videoDeliveryFromEvent(event)?{id:'delivery:'+event.seq,role:'start'}:null;},
    start(_context,match){
      const delivery=videoDeliveryFromEvent(match.event);
      if(!delivery)throw Error('Missing verified CGI video delivery');
      return {turn:match.event.data.turn,seq:match.event.seq,delivery};
    },
    update(context){return context.state;},
    buildViewNode(context){
      const d=deliveryMetadata(context.state?.delivery);
      if(!d)return null;
      return {key:context.key,kind:VIDEO_RESULT_KIND,id:context.id,target:'chat',anchorSeq:context.state.seq,
        location:{kind:'session'},visibility:'visible',data:{turn:context.state.turn,delivery:d}};
    },
  };
}
const FALLBACK_BLOB_MAX=64*1024*1024;
export function createVideoResultNode(React,{getBase=()=>document.baseURI,request=(url,opts)=>globalThis.fetch(url,opts),objectUrls=globalThis.URL}={}){
  const h=React.createElement;
  function VideoCard({delivery}){
    const primary=playbackUrl(getBase(),delivery),native=playbackUrl(getBase(),delivery,{native:true});
    const [stage,setStage]=React.useState(0),[blobUrl,setBlobUrl]=React.useState(null),[attempt,setAttempt]=React.useState(0);
    // Some older WebViews cannot play an authenticated custom-scheme src.
    // After both direct routes fail, allow a bounded, verified MP4 Blob
    // fallback. No provider URL or external network request is used.
    React.useEffect(()=>{
      if(stage!==2||delivery.bytes>FALLBACK_BLOB_MAX||!primary&&!native)return;
      const controller=new AbortController();let active=true,created;
      (async()=>{
        for(const url of [...new Set([primary,native].filter(Boolean))]){
          try{
            const response=await request(url,{signal:controller.signal,credentials:'same-origin'});
            if(!response.ok||!/^video\/mp4(?:;|$)|^application\/octet-stream(?:;|$)/i.test(response.headers.get('content-type')??''))continue;
            const length=Number(response.headers.get('content-length'));
            if(length&&length!==delivery.bytes)continue;
            // Bound the fallback even if Content-Length is omitted.
            const reader=response.body?.getReader();if(!reader)continue;
            const chunks=[];let total=0;
            try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;
              if(total>delivery.bytes||total>FALLBACK_BLOB_MAX){await reader.cancel();throw Error('Invalid video size');}chunks.push(value);}}
            finally{reader.releaseLock();}
            if(!active)return;
            if(total!==delivery.bytes)continue;
            created=objectUrls.createObjectURL(new Blob(chunks,{type:'video/mp4'}));
            if(active)setBlobUrl(created);return;
          }catch{if(!active||controller.signal.aborted)return;}
        }
        if(active)setStage(3);
      })();
      return ()=>{active=false;controller.abort();if(created)objectUrls.revokeObjectURL(created);};
    },[stage,attempt,primary,native,delivery.bytes]);
    const src=stage===0?primary:stage===1?native:stage===2?blobUrl:null;
    const loading=stage===2&&!blobUrl&&delivery.bytes<=FALLBACK_BLOB_MAX;
    const error=()=>{setBlobUrl(null);setStage(s=>Math.min(3,s+1));};
    const retry=()=>{setBlobUrl(null);setAttempt(x=>x+1);setStage(0);};
    const failed=!src&&!loading||stage===3;
    const primaryDownload=playbackUrl(getBase(),delivery,{download:true});
    const download=stage===1?native:blobUrl||primaryDownload||native;
    const title=delivery.technicalStatus==='mismatch'?'规格不符 · 原视频':delivery.segmentCount===1?'生成视频':`生成片段 ${delivery.segmentIndex}/${delivery.segmentCount}`;
    return h('figure',{className:'mcgi-video-card','data-metaontic-cgi-video':'true',style:{margin:'10px 0',border:'1px solid var(--dsw-alias-border-l2,#d8dce2)',borderRadius:12,overflow:'hidden',maxWidth:640}},
      h('figcaption',{style:{display:'flex',justifyContent:'space-between',alignItems:'baseline',gap:8,padding:'10px 12px',flexWrap:'wrap'}},
        h('strong',{style:{fontSize:14,overflowWrap:'anywhere'}},title+' · '+delivery.title),
        h('small',{style:{opacity:.7}},(delivery.actualDurationMs?`实际 ${delivery.actualDurationMs/1000} 秒 · 计划 ${delivery.durationMs/1000} 秒`:`计划 ${delivery.durationMs/1000} 秒 · 实际时长待核实`)+` · ${delivery.ratio} · ${delivery.resolution}`)),
      delivery.subject?h('div',{style:{padding:'0 12px 8px',fontSize:12,opacity:.8}},'商品/主体：'+delivery.subject):null,
      delivery.technicalStatus==='mismatch'?h('div',{role:'status',style:{padding:'0 12px 8px',fontSize:12,color:'#b45309'}},'实际文件与生成规格不符，保留原片供检查，未通过技术验收。'):null,
      src?h('video',{key:src,src,controls:true,playsInline:true,preload:'metadata',onError:error,'aria-label':title,referrerPolicy:'no-referrer',
        style:{display:'block',width:'100%',maxHeight:430,aspectRatio:delivery.ratio.replace(':',' / '),objectFit:'contain',background:'#111317'}}):
        h('div',{role:'status',style:{padding:18,fontSize:13}},
          failed?'无法播放此 MP4，可能是文件已移动、宿主不支持或视频编码不可解码。可重新取件或下载原文件，不需要重拍。':'正在恢复本地视频预览…'),
      h('div',{style:{display:'flex',gap:12,alignItems:'center',padding:'9px 12px',fontSize:13,flexWrap:'wrap'}},
        download?h('a',{href:download,download:delivery.segmentId+'.mp4',referrerPolicy:'no-referrer'},'下载 MP4'):null,
        failed&&native&&native!==download?h('a',{href:native,download:delivery.segmentId+'.mp4',referrerPolicy:'no-referrer'},'宿主文件下载'):null,
        failed?h('button',{type:'button',onClick:retry},'重试播放'):null),
      failed?h('p',{style:{fontSize:12,opacity:.7,padding:'0 12px 10px',overflowWrap:'anywhere',margin:0}},'本地文件：'+delivery.localPath):null);
  }
  return function VideoResultNode(props){
    const delivery=deliveryMetadata(props?.node?.data?.delivery);
    return delivery?h(VideoCard,{key:delivery.projectId+':'+delivery.segmentId,delivery}):null;
  };
}

export function mountVideoResults(ctx,React){
  const mount=scope=>{
    const conversation=scope.uiConversation??scope.get?.('uiConversation')??ctx.get?.('uiConversation');
    if(typeof conversation?.events?.register!=='function'||typeof scope.slots?.inject!=='function')return;
    scope.effect(()=>conversation.events.register(createVideoResultDefinition()),'metaontic-cgi: completed video events');
    scope.effect(()=>scope.slots.inject('conversation.chat.node',()=>scope.slots.register({
      name:'conversation.chat.node',key:VIDEO_RESULT_KIND,
    },createVideoResultNode(React))),'metaontic-cgi: inline video player');
    mountDraftProgress(scope,conversation,React);
    mountToolSummaries(scope,React);
  };
  if(typeof ctx.inject==='function')ctx.inject(['uiConversation'],mount);
  else mount(ctx);
}
