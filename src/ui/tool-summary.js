import {describeSearchFailure} from '../shared/search.js';
import {accent,action,caption,dot,row} from './chat-styles.js';
// Use the host's keyed tool rows. Keep the original arguments and results
// available through the host inspector, never interpolate them into chat.
export const toolTitles=Object.freeze({
  cgi_reference_videos:'查找参考视频',cgi_reference_sample:'抽取参考画面',cgi_reference_report:'分析参考风格',
  cgi_materials:'查看当前素材',cgi_product_assets:'核对商品资料',cgi_product_research:'检索商品资料',
  cgi_director_brief:'整理创作需求',cgi_director_rules:'加载导演规则',cgi_director_validate:'校验时间线',
  cgi_director_draft_open:'建立创意草稿',cgi_director_draft_fields:'核对分镜要求',cgi_director_draft:'查看草稿进度',
  cgi_director_draft_concepts:'比较商品创意',cgi_director_draft_outline:'编写脚本初稿',cgi_director_draft_shot:'编写镜头与动作',cgi_director_draft_batch:'编写分镜草稿',cgi_director_draft_patch:'调整分镜草稿',
  cgi_director_compile_draft:'校验创作方案',cgi_director_compile:'校验完整方案',
  cgi_keyframes_config:'检查关键帧配置',cgi_keyframes_plan:'规划关键帧',cgi_keyframes_revise:'修改关键帧',
  cgi_keyframes_submit:'提交关键帧任务',cgi_keyframes_status:'查询关键帧进度',cgi_keyframes_get:'获取关键帧',
  cgi_keyframes_boards:'查看关键帧方案',cgi_keyframes_select:'选择关键帧',cgi_keyframes_bind:'绑定关键帧',
  cgi_keyframes_consistency:'核对关键帧一致性',cgi_keyframes_consistency_report:'记录一致性检查',
  cgi_keyframe_preview:'预览分镜构图',cgi_video_config:'检查视频配置',cgi_video_plan:'规划视频分段',
  cgi_video_prepare:'保存制作方案',cgi_video_prepare_draft:'保存制作方案',cgi_video_projects:'查看视频项目',
  cgi_video_revise_shot:'调整单个镜头',cgi_video_revise_shots:'调整关联镜头',cgi_video_retake:'建立重拍方案',
  cgi_video_review:'审核制作方案',cgi_video_submit:'提交视频并取件',cgi_video_status:'查询生成进度',
  cgi_video_download:'下载原片',cgi_video_reconcile:'关联原任务',cgi_video_inspect:'检查成片规格',
  cgi_video_visual_evidence:'抽取成片画面',cgi_video_visual_report:'记录画面检查',cgi_video_acceptance:'验收成片',
  cgi_video_compiler_variant:'对比生成方案',cgi_video_quality_compare:'对比成片质量',
  cgi_video_result_feedback:'整理改稿意见',cgi_performance_report:'查看执行耗时',
});

const errorLabels=new Map([
  ['SHOT_TIMELINE','正在核对相邻镜头的时间'],
  ['SHOT_CONTINUITY','正在核对镜头间的场景与状态'],
  ['CREATIVE_EFFECT_EVENT_MISMATCH','商品动作与高潮设计不一致'],
  ['CGI9_PLACEHOLDER','请移除未要求的分屏或占位'],
  ['CGI9_SWAPPABLE','创意缺少商品独有特征'],
  ['CGI9_NO_PROOF','请补充可见的商品卖点'],
  ['CGI9_BRIEF_PROOF','请延长卖点展示时间'],
  ['CGI9_TRAVEL_ONLY','商品位移过长，缺少新信息'],
  ['CGI9_FOOD_DETAIL','请补充食物质感近景'],
  ['CGI9_EFFECT_ORPHAN','特效缺少商品反馈'],
  ['CGI9_EFFECT_NO_CHANGE','特效缺少可见变化'],
  ['CGI9_EMPTY_PEAK','高潮没有揭示商品特征'],
  ['CGI9_LATE_HOOK','请提前展示商品悬念'],
  ['CGI9_LONG_END','请压缩尾镜停留时间'],
  ['DSH_WEB_UNAVAILABLE','当前环境不支持联网检索'],
  ['DSH_WEB_NOT_READY','检索服务尚未就绪'],
  ['DSH_WEB_SEARCH_FAILED','商品资料检索失败'],
  ['WEB_SEARCH_TIMEOUT','商品资料检索超时'],
  ['NO_USABLE_SOURCES','未找到可用资料'],
  ['RESEARCH_BUSY','检索服务繁忙'],
  ['WEB_PROVIDER_ERROR','商品资料检索服务暂时不可用，未取得外部资料'],
  ['MEDIA_NON_PUBLIC','下载地址解析异常，请检查网络或代理设置'],
  ['MEDIA_CONNECTION','视频下载连接失败，原任务已保留'],
  ['MEDIA_HTTP','未能下载原片，可刷新原任务链接'],
  ['model_not_found','当前对话模型不可用，请检查模型配置'],
  ['CGI_IDEA_IDENTITY_MISMATCH','商品名称与简报不一致'],
  ['CGI_IDEA_REVEAL_UNSUPPORTED','高潮设计缺少商品依据'],
  ['CGI_PEAK_TARGET_MISMATCH','高潮动作与商品表现不一致'],
  ['MOTION_RHYTHM_FLAT','镜头动作或节奏重复'],
  ['MOTION_HERO_UNSTABLE','末镜需要稳定展示商品'],
  ['OPENING_HANDOFF_FORBIDDEN','首镜多填了衔接'],
  ['INCOMING_HANDOFF_REQUIRED','镜头缺少入场衔接'],
]);
const states=new Map([
  ['queued','等待生成'],['running','生成中'],['generating','生成中'],['reviewed','已通过方案审核'],
  ['draft','方案已保存'],['staging','草稿已暂存'],['loaded','规则已加载'],['delta','已补充规则'],
  ['already_loaded','已复用规则'],['unavailable','暂不可用'],['cancelled','已取消'],['failed','处理失败'],
  ['submission_unknown','提交结果待核实，请勿重复提交'],['segments_succeeded','生成完成，待核对原片'],
  ['match','规格匹配'],['mismatch','规格存在偏差'],['inconclusive','暂时无法核实'],['quality_hold','验收暂停'],
]);

export function summarizeTool(name,value){
  if(!value||typeof value!=='object')return '已返回结果';
  if(name==='cgi_director_draft_outline'&&value.status==='retained')return '已保留原脚本，未重复写入';
  if(name==='cgi_director_draft_open'&&value.status==='staging')return value.resumed?'已恢复草稿':'已建稿，下一步编写三段脚本';
  if(name==='cgi_product_research'){
    if(value.status==='checked')return '已检查检索配置，未发起搜索';
    if(value.status==='cancelled')return '已取消检索';
    if(value.status==='found'&&value.citations?.length)return '已复用本会话核对过的来源摘录';
    if(value.status==='found'&&value.fallback==='used')return '备用渠道已找到候选资料，待核实';
    if(value.diagnosis)return describeSearchFailure(value.diagnosis)+(value.fallback==='unavailable'?'，备用渠道不可用':value.fallback==='declined'?'，未使用备用搜索':value.fallback==='used'?'（备用检索）':'')+'，未核实的外观仅作示意';
    if(value.status==='found')return value.cached?'已复用本会话资料，待核实':'已找到候选资料，待核实';
    if(value.offline&&value.status!=='cancelled')return (errorLabels.get(value.code)??'未取得外部资料')+'，未核实的外观仅作示意';
  }
  const error=errorLabels.get(value.deliveryError?.code??value.code);
  if(error)return error;
  if(name==='cgi_keyframes_submit'||name==='cgi_keyframes_status'){
    const results=value.deliverySummary??value.deliveries;
    const ready=Array.isArray(results)?results.filter(r=>r?.status==='image_ready'||r?.status==='local_file_ready').length:0;
    if(ready)return '已取回 '+ready+' 张关键帧原图';
    if(Array.isArray(value.frames)&&value.frames.some(f=>f?.queryError))return '关键帧取件遇到问题，已保留原任务';
  }
  if(value.deliveryError)return '原片下载未完成，原任务已保留';
  if(value.commercialReview?.status==='rework')return '成片需修订，原片已保留';
  if(value.delivery){
    const review=Array.isArray(value.segments)?value.segments.find(s=>s?.segmentId===value.delivery.segmentId)?.technicalReview:null;
    const notes=[];
    const status=value.delivery.technicalStatus??review?.status;
    if(status==='mismatch')notes.push('规格存在偏差');
    if(status==='inconclusive')notes.push('规格待核实');
    if(review?.alignmentNotice)notes.push('请复核清晰度');
    if(review?.layout?.status==='check_panel')notes.push('请复核尾镜分屏');
    return notes.length?'原片已取回，'+notes.join('，'):'已取回原片';
  }
  if(value.pendingConfirmation==='plan')return '方案与模式未确认，已保留草稿';
  if(value.pendingConfirmation==='review')return '审核未确认，已保留方案';
  if(value.pendingConfirmation==='cost')return '费用未确认，未提交生成';
  if(value.pendingConfirmation)return '尚未确认';
  if(value.stopRetry&&name==='cgi_video_review')return '审核已暂停，已保留方案';
  if(value.stopRetry&&name==='cgi_video_submit')return '未获费用授权，未提交生成';
  if(value.recovery?.stopRetry)return '已暂停重复尝试，草稿已保留';
  if(value.status==='needs_revision'||value.committed===false){
    const issues=value.quality?.issues??value.issues;
    const first=Array.isArray(issues)&&issues.find(i=>i?.severity!=='warning');
    return errorLabels.get(first?.code)??(value.committed===false?'本次未写入，需调整内容':'方案需要修改');
  }
  if(value.reason)return '操作未继续';
  if(value.status==='written')return value.shotLinkIssues?.length?'已暂存，镜头衔接待调整':value.creativeWarnings?.length||value.handoffWarnings?.length?'已暂存，有待核对项':'已暂存';
  if(name==='cgi_director_brief'){
    if(value.blockers?.length)return '需求尚未确认完整';
    const {durationSeconds,ratio}=value.request??{};
    if(Number.isSafeInteger(durationSeconds)&&/^\d+:\d+$/.test(ratio))return durationSeconds+' 秒 · '+ratio;
  }
  if(name==='cgi_materials'&&Array.isArray(value.images))return value.images.length?'找到 '+value.images.length+' 张图片':'未发现图片';
  if(name==='cgi_director_compile_draft'&&value.quality?.readyForReview)return '方案校验通过';
  return states.get(value.status)??states.get(value.state)??'已返回结果';
}

export function toolSummary(name,phase,block){
  if(phase!=='result')return phase==='preparing'?'准备中':'执行中';
  if(block?.meta?.stopped||block?.error?.code==='interrupted')return '已停止';
  if(block?.isError||block?.error)return errorLabels.get(block.error?.code)??'执行失败，请查看详情';
  const text=Array.isArray(block?.content)&&block.content.find(item=>item?.type==='text')?.text;
  if(typeof text!=='string'||text.length>512000)return '已返回结果';
  try{return summarizeTool(name,JSON.parse(text));}catch{return '已返回结果';}
}

export function mountToolSummaries(scope,React){
  const slot='tool.call.toolview',h=React.createElement;
  scope.effect(()=>scope.slots.inject(slot,()=>{
    const dispose=[];
    for(const [name,title] of Object.entries(toolTitles)){
      dispose.push(scope.slots.register({name:slot,key:name},function DirectorToolRow({phase,block,inspect}){
        const summary=toolSummary(name,phase,block);
        const attention=block?.isError||block?.error||/暂停|失败|未确认|未取得|待调整|未获|遇到问题|需要修改|无法|未核实|未能/.test(summary);
        const color=attention?'color-mix(in srgb,#cc801f 64%, currentColor)':phase==='result'?'currentColor':accent;
        return h('div',{'data-tool':name,style:{...row,alignItems:'center',padding:'2px 0',gap:'2px 9px',
          lineHeight:1.65,fontSize:13,overflowWrap:'anywhere'}},
          h('span',{style:{...row,alignItems:'center',gap:7,fontWeight:550}},
            h('i',{'aria-hidden':true,style:{...dot,color,opacity:attention||phase!=='result'?1:.42}}),title),
          h('span',{style:{...caption,flex:'1 1 8em',color,opacity:attention?1:.76}},summary),
          typeof inspect==='function'&&phase==='result'?h('button',{type:'button',onClick:inspect,'aria-label':title+'，查看详情',
            style:{...action,background:'transparent',padding:'3px 5px',opacity:.76}},'详情',h('span',{'aria-hidden':true,style:{marginLeft:5}},'›')):null);
      }));
    }
    return ()=>{for(const remove of dispose)if(typeof remove==='function')remove();};
  }),'metaontic-cgi: Chinese tool summaries');
}
