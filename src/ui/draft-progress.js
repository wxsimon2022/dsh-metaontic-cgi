import {accent,badge,card,caption,divider,dot,row,surface,wash} from './chat-styles.js';
import {DRAFT_PROGRESS_KIND,progressText,scriptPreview,scriptRows,planPreview} from '../shared/draft-progress.js';

function fromEvent(event){
  const d=event?.data,m=d?.message;
  if(event?.type!=='tool/result'||!Number.isSafeInteger(event.seq)||event.seq<0||
    !Number.isSafeInteger(d?.turn)||d.turn<0||m?.role!=='tool'||m.source?.kind!=='tool'||m.isError||d.isError)return null;
  const name=d.name??d.call?.name??m.source.name;
  if(name!==undefined&&!['cgi_director_draft_outline','cgi_director_draft_patch','cgi_director_draft_batch','cgi_director_draft_shot','cgi_director_compile_draft'].includes(name))return null;
  return progressText(d.meta?.metaonticCgiProgress);
}
export const progressDefinition={
  kind:DRAFT_PROGRESS_KIND,target:'chat',
  match(event){return fromEvent(event)?{id:'draft-progress:'+event.seq,role:'start'}:null;},
  start(_context,{event}){
    const d=event.data,meta=d.meta;
    // DSH replay can omit the name and retain only the call ID and plugin metadata.
    const name=d.name??d.call?.name??d.message?.source?.name;
    const plan=name===undefined||name==='cgi_director_compile_draft'?planPreview(meta?.metaonticCgiPlan):null;
    return {seq:event.seq,turn:d.turn,summary:fromEvent(event),script:scriptPreview(meta?.metaonticCgiScript),plan};
  },
  update(context){return context.state;},
  buildViewNode({key,id,state}){
    if(!progressText(state?.summary))return null;
    return {key,id,kind:DRAFT_PROGRESS_KIND,target:'chat',anchorSeq:state.seq,
      location:{kind:'session'},visibility:'visible',data:{turn:state.turn,summary:state.summary,script:scriptPreview(state.script),plan:planPreview(state.plan)}};
  },
};

function durationStrip(h,script){
  return h('div',{'aria-hidden':true,style:{display:'flex',gap:3,marginTop:14}},
    ...script.lines.map(({startMs,endMs},i)=>h('span',{key:i,style:{
      flex:(endMs-startMs)+' 1 0%',height:4,minWidth:2,borderRadius:3,background:accent,opacity:i%2?.46:.9
    }})));
}

function renderScript(h,script,plan){
  const timed=script.kind==='timeline';
  const title=plan?.title??(timed?'分镜草稿':'脚本初稿');
  const total=script.durationSeconds+' 秒'+(timed?' · '+script.lines.length+' 个镜头':'');
  const summary=plan?[total,plan.ratio,plan.resolution,plan.generateAudio?'原生音效':'无原生音频'].join('  ·  '):total;
  const heading=h('header',{style:{padding:'14px 17px 12px',background:plan?wash:surface,borderBottom:divider}},
    h('div',{style:{...row,alignItems:'center',justifyContent:'space-between'}},
      h('strong',{style:{fontSize:plan?17:15,letterSpacing:'.02em',fontWeight:650,minWidth:0}},title),
      plan?h('span',{style:badge},h('i',{style:dot,'aria-hidden':true}),'待确认'):null),
    h('div',{style:{...caption,marginTop:4}},summary),
    timed?durationStrip(h,script):null);
  const list=h('dl',{style:{margin:0,padding:'1px 17px'}},
    ...scriptRows(script).map(({label,text},i)=>{
      const shot=timed&&i<script.lines.length;
      return h('div',{key:i,style:{...row,alignItems:'flex-start',padding:'11px 0',borderTop:i?divider:undefined,gap:'5px 16px'}},
        h('dt',{style:{...row,margin:0,alignItems:'center',flex:timed?'0 1 7.7rem':'0 0 2.5em',
          fontSize:shot?12:13,fontWeight:600,fontVariantNumeric:'tabular-nums',color:accent}},
          shot?h('span',{'aria-label':'镜头 '+(i+1),style:{...badge,fontSize:12,borderRadius:5,padding:'1px 6px',fontVariantNumeric:'tabular-nums'}},
            String(i+1).padStart(2,'0')):null,
          h('span',{style:{fontVariantNumeric:'tabular-nums'}},label)),
        h('dd',{style:{margin:0,flex:'1 1 14em',minWidth:0,lineHeight:1.78,whiteSpace:'pre-wrap'}},text));
    }));
  const footer=h('footer',{style:{borderTop:divider,padding:'10px 17px',fontSize:12,lineHeight:1.7}},
    plan?.illustrative?h('div',{style:{fontWeight:600,marginBottom:3}},'商品外观为创意示意，尚未核实实物。'):null,
    h('span',{style:caption},plan?'分镜已通过校验，待确认方案与制作模式。尚未生成视频。':'草稿待校验，尚未生成视频。'));
  if(timed&&!plan)return h('details',{'aria-label':title,style:card},
    h('summary',{style:{cursor:'pointer',padding:'10px 16px',fontSize:13,background:surface}},
      h('strong',{style:{marginRight:12}},title),h('span',{style:caption},total)),
    list,footer);
  return h('section',{'aria-label':title,style:card},heading,list,footer);
}

export function mountDraftProgress(scope,conversation,React){
  scope.effect(()=>conversation.events.register(progressDefinition),'metaontic-cgi: draft progress');
  scope.effect(()=>scope.slots.inject('conversation.chat.node',()=>scope.slots.register({
    name:'conversation.chat.node',key:DRAFT_PROGRESS_KIND
  },({node})=>{
    const text=progressText(node?.data?.summary);
    if(!text)return null;
    const plan=planPreview(node.data.plan);
    const script=plan?.script??scriptPreview(node.data.script);
    const h=React.createElement;
    if(script)return renderScript(h,script,plan);
    return h('section',{role:'status',style:{...row,alignItems:'center',gap:10,fontSize:13,lineHeight:1.7,
      margin:'6px 0',padding:'7px 12px',borderLeft:'3px solid '+accent,background:wash,borderRadius:'0 8px 8px 0',overflowWrap:'anywhere'}},
      h('span',{style:{...caption,fontWeight:600}},'方案进度'),
      h('span',{style:{flex:'1 1 12em'}},text));
  })),'metaontic-cgi: draft progress card');
}
