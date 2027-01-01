import {accent,badge,card,caption,divider,dot,row,surface,wash} from './chat-styles.js';
import {DRAFT_PROGRESS_KIND,progressText,scriptPreview,scriptRows,planPreview,pausedPreview} from '../shared/draft-progress.js';

function fromEvent(event){
  const d=event?.data,m=d?.message;
  if(event?.type!=='tool/result'||!Number.isSafeInteger(event.seq)||event.seq<0||
    !Number.isSafeInteger(d?.turn)||d.turn<0||m?.role!=='tool'||m.source?.kind!=='tool'||m.isError||d.isError)return null;
  const name=d.name??d.call?.name??m.source.name;
  if(name!==undefined&&!['cgi_director_draft_open','cgi_director_draft_concepts','cgi_director_draft_outline','cgi_director_draft_patch','cgi_director_draft_batch','cgi_director_draft_shot','cgi_director_compile_draft'].includes(name))return null;
  return progressText(d.meta?.metaonticCgiProgress);
}
export const progressDefinition={
  kind:DRAFT_PROGRESS_KIND,target:'chat',
  match(event){
    if(!fromEvent(event))return null;
    const d=event.data,id=d.meta.metaonticCgiDraftId;
    const tracked=typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
    return {id:'draft-progress:'+(tracked?d.turn+':'+id:event.seq),role:'start'};
  },
  start(_context,{event}){
    const d=event.data,meta=d.meta;
    // DSH replay can omit the name and retain only the call ID and plugin metadata.
    const name=d.name??d.call?.name??d.message?.source?.name;
    const compile=name===undefined||name==='cgi_director_compile_draft';
    const plan=compile?planPreview(meta?.metaonticCgiPlan):null;
    const paused=compile&&!plan?pausedPreview(meta?.metaonticCgiPaused):null;
    return {seq:event.seq,turn:d.turn,summary:fromEvent(event),script:scriptPreview(meta?.metaonticCgiScript),plan,paused};
  },
  // DSH calls update for later matches of the same start ID, including replay.
  update(context,match){return match?.event?progressDefinition.start(context,match):context.state;},
  buildViewNode({key,id,state}){
    if(!progressText(state?.summary))return null;
    return {key,id,kind:DRAFT_PROGRESS_KIND,target:'chat',anchorSeq:state.seq,
      location:{kind:'session'},visibility:'visible',data:{turn:state.turn,summary:state.summary,script:scriptPreview(state.script),plan:planPreview(state.plan),paused:pausedPreview(state.paused)}};
  },
};

function durationStrip(h,script){
  return h('div',{'aria-hidden':true,style:{display:'flex',gap:3,marginTop:14}},
    ...script.lines.map(({startMs,endMs},i)=>h('span',{key:i,style:{
      flex:(endMs-startMs)+' 1 0%',height:4,minWidth:2,borderRadius:3,background:accent,opacity:i%2?.46:.9
    }})));
}

function renderScript(h,script,plan,progress){
  const timed=script.kind==='timeline';
  const title=plan?.title??(timed?'分镜草稿':'脚本初稿');
  const total=script.durationSeconds+' 秒'+(timed?' · '+script.lines.length+' 个镜头':'');
  const elapsed=progress?.match(/ · 建稿后 \d+ 秒$/)?.[0]??'';
  const summary=plan?[total,plan.ratio,plan.resolution,plan.generateAudio?'原生音效':'无原生音频'].join('  ·  ')+elapsed:total;
  const heading=h('header',{style:{padding:'14px 17px 12px',background:plan?wash:surface,borderBottom:divider}},
    h('div',{style:{...row,alignItems:'center',justifyContent:'space-between'}},
      h('strong',{style:{fontSize:plan?17:15,letterSpacing:'.02em',fontWeight:650,minWidth:0}},title),
      plan?h('span',{style:badge},h('i',{style:dot,'aria-hidden':true}),'待确认'):null),
    h('div',{style:{...caption,marginTop:4}},summary),
    timed?durationStrip(h,script):null);
  const list=h('dl',{style:{margin:0,padding:'1px 17px'}},
    ...scriptRows(script).map(({label,text},i)=>{
      const shot=timed&&i<script.lines.length;
      const long=plan&&shot&&text.length>80?Array.from(text):null;
      return h('div',{key:i,style:{...row,alignItems:'flex-start',padding:'11px 0',borderTop:i?divider:undefined,gap:'5px 16px'}},
        h('dt',{style:{...row,margin:0,alignItems:'center',flex:timed?'0 1 7.7rem':'0 0 2.5em',
          fontSize:shot?12:13,fontWeight:600,fontVariantNumeric:'tabular-nums',color:accent}},
          shot?h('span',{'aria-label':'镜头 '+(i+1),style:{...badge,fontSize:12,borderRadius:5,padding:'1px 6px',fontVariantNumeric:'tabular-nums'}},
            String(i+1).padStart(2,'0')):null,
          h('span',{style:{fontVariantNumeric:'tabular-nums'}},label)),
        h('dd',{style:{margin:0,flex:'1 1 14em',minWidth:0,lineHeight:1.78,whiteSpace:'pre-wrap'}},
          long?h('details',null,
            h('summary',{style:{cursor:'pointer'}},long.slice(0,54).join('')+'…'),
            h('div',{style:{marginTop:6}},long.slice(54).join(''))):text));
    }));
  const footer=h('footer',{style:{borderTop:divider,padding:'10px 17px',fontSize:12,lineHeight:1.7}},
    plan?.illustrative?h('div',{style:{fontWeight:600,marginBottom:3}},'商品外观为创意示意，尚未核实实物。'):null,
    h('span',{style:caption},plan?'分镜已通过校验，待确认方案与制作模式。尚未生成视频。':'草稿待校验，尚未生成视频。'));
  if(timed&&!plan)return h('details',{'aria-label':title,style:card},
    h('summary',{style:{cursor:'pointer',padding:'10px 16px',fontSize:13,background:surface}},
      h('strong',{style:{marginRight:12}},title),h('span',{style:caption},total+elapsed)),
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
    const paused=pausedPreview(node.data.paused);
    if(paused&&!plan){
      const specs=[paused.durationSeconds&&paused.durationSeconds+' 秒',paused.ratio,paused.shotCount+' 个镜头'].filter(Boolean);
      return h('section',{role:'status',style:card},
        h('header',{style:{...row,justifyContent:'space-between',background:surface,padding:'12px 16px'}},
          h('strong',null,paused.title),h('span',{style:badge},'校验暂停')),
        h('div',{style:{padding:'10px 16px'}},
          h('div',{style:caption},specs.join(' · ')),
          h('div',{style:{margin:'6px 0'}},paused.opening?'开场还需要与商品动作对应的动态效果。':'分镜仍有未通过的校验项。'),
          h('div',{style:caption},'草稿已保留 · 本次尚未生成视频')));
    }
    if(script)return renderScript(h,script,plan,text);
    return h('section',{role:'status',style:{...row,alignItems:'center',gap:10,fontSize:13,lineHeight:1.7,
      margin:'6px 0',padding:'7px 12px',borderLeft:'3px solid '+accent,background:wash,borderRadius:'0 8px 8px 0',overflowWrap:'anywhere'}},
      h('span',{style:{...caption,fontWeight:600}},'方案进度'),
      h('span',{style:{flex:'1 1 12em'}},text));
  })),'metaontic-cgi: draft progress card');
}
