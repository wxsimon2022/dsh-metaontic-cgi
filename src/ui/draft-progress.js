import {card,caption,divider,row,surface} from './chat-styles.js';
import {DRAFT_PROGRESS_KIND,progressText,scriptPreview,scriptRows} from '../shared/draft-progress.js';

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
  start(_context,{event}){return {seq:event.seq,turn:event.data.turn,summary:fromEvent(event),script:scriptPreview(event.data.meta?.metaonticCgiScript)};},
  update(context){return context.state;},
  buildViewNode({key,id,state}){
    if(!progressText(state?.summary))return null;
    return {key,id,kind:DRAFT_PROGRESS_KIND,target:'chat',anchorSeq:state.seq,
      location:{kind:'session'},visibility:'visible',data:{turn:state.turn,summary:state.summary,script:scriptPreview(state.script)}};
  },
};
export function mountDraftProgress(scope,conversation,React){
  scope.effect(()=>conversation.events.register(progressDefinition),'metaontic-cgi: draft progress');
  scope.effect(()=>scope.slots.inject('conversation.chat.node',()=>scope.slots.register({
    name:'conversation.chat.node',key:DRAFT_PROGRESS_KIND
  },({node})=>{
    const text=progressText(node?.data?.summary);
    const script=scriptPreview(node?.data?.script);
    if(!text)return null;
    const h=React.createElement;
    if(!script)return h('section',{role:'status',style:{...row,fontSize:13,lineHeight:1.65,padding:'5px 0',overflowWrap:'anywhere'}},
      h('span',{style:{...caption,background:surface,borderRadius:6,padding:'1px 7px'}},'方案进度'),
      h('span',{style:{flex:'1 1 12em'}},text),h('small',{style:caption},'尚未生成视频'));

    const timed=script.kind==='timeline';
    const title=timed?'分镜脚本草稿':'脚本初稿';
    return h('section',{'aria-label':title,style:card},
      h('header',{style:{...row,justifyContent:'space-between',padding:'11px 16px',background:surface}},
        h('strong',{style:{fontSize:15}},title),
        h('span',{style:caption},script.durationSeconds+' 秒'+(timed?' · '+script.lines.length+' 个镜头':''))),
      h('dl',{style:{margin:0,padding:'0 16px'}},
        ...scriptRows(script).map(({label,text},i)=>h('div',{key:i,style:{...row,padding:'11px 0',borderTop:i?divider:undefined}},
          h('dt',{style:{margin:0,flex:timed?'0 0 8em':'0 0 3em',fontSize:13,fontWeight:600,
            fontVariantNumeric:'tabular-nums',color:'var(--dsw-alias-brand,inherit)'}},label),
          h('dd',{style:{margin:0,flex:'1 1 11em',minWidth:0,lineHeight:1.75,whiteSpace:'pre-wrap'}},text)))),
      h('footer',{style:{...caption,borderTop:divider,padding:'9px 16px'}},'创意示意，待校验和确认，尚未生成视频'));
  })),'metaontic-cgi: draft progress card');
}
