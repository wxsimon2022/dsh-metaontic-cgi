// Match negation around each visual term. "无缝" and "不锈钢" are not
// negations of everything else in the same sentence.
const clauses=text=>String(text??'').normalize('NFKC').split(/[，。；,;！!\n]|但是|但|然而|随后|同时|转而|接着/);
const negator=/(?:禁止|严禁|避免|不得|不能|不可|不许|不允许|不用|不要|没有|未展示|不再|不|无)(?:再|有|任何|添加|出现|展示|呈现|加入|使用|生成|显示|做|要|允许|描绘|采用|画出|拍摄|可见|增加|形成|露出|保留|真实|额外|明显|的|让|产生|表现|改变|带)*$/u;
const suffix=/^(?:不出现|不可见|不展示|不入镜|禁止出现|不得出现|不能出现)/;
function mentions(text,pattern,negative){
  for(const clause of clauses(text)){
    for(const hit of clause.matchAll(pattern)){
      const before=clause.slice(0,hit.index).replace(/\s/g,'');
      const after=clause.slice(hit.index+hit[0].length).trimStart();
      const negated=negator.test(before.slice(-32))||suffix.test(after)||
        /(?:禁止|不要|避免|不得)[^、]{1,16}(?:、[^、]{1,16})*、$/.test(before);
      if(negated===negative)return true;
    }
  }
  return false;
}
const rules=[
  ['光环','光环|光圈'],
  ['悬浮','悬浮|漂浮|飘浮'],
  ['水滴','水滴|水珠|露珠|露滴|凝露|凝结水'],
  ['水花','水花|水幕|溅水|飞溅'],
  ['液体','液体|水滴|水珠|露珠|露滴|凝露|水花|水幕|汁液','液体'],
  ['切开','切开|切面|剖开|果肉|内部结构','切开|切面|剖开|内部'],
  ['包装','包装盒|包装袋|包装瓶|展示包装|出现包装','包装'],
  ['人物','人物|真人|人手|手持商品|双手','人物|真人|人手'],
  ['旋转','旋转|自转']
].map(([name,terms,ban=terms])=>({name,match:new RegExp(terms,'gu'),ban:new RegExp(ban,'gu')}));
const affirmative=text=>clauses(text).flatMap(v=>v.split('、')).filter(v=>!/^(?:不(?!锈)|无(?!缝|瑕|损)|禁止|避免|未知|严禁|没有|拒绝)/.test(v.trim()));
export function assessExecutionGuards(story,brief,add){
  const d=story.visualDesign;
  if(!d?.productIdea)return;
  const r=brief.request,limits=[r.goal,...r.constraints,...r.facts];
  const banned=rules.filter(rule=>limits.some(v=>mentions(v,rule.ban,true)));
  const fixed=limits.some(v=>mentions(v,/固定机位/gu,false)||mentions(v,/运镜/gu,true));
  const continuous=story.shots.length===1||story.shots.slice(1).every(s=>s.transitionIn==='continuous');
  if(limits.some(v=>/(禁止|不要|不得|避免)一镜到底/.test(v))&&continuous||
     limits.some(v=>/^(?:必须|要求|全程)?一镜到底$/.test(v))&&!continuous)
    add('CGI_CUT_CONFLICT','error','剪辑方式与一镜到底要求冲突','调整镜头数量和转场。',story.shots.map(s=>s.id));
  for(const s of story.shots){
    const effect=d.effects.find(x=>x.shotId===s.id),event=d.motionDesign?.events.find(x=>x.shotId===s.id);
    if(event?.carrier==='product'&&s.beat?.subjectMotion==='still'&&event.kind!=='hold'&&
       /滚动|跳起|旋转|飞出|坠落/.test(affirmative(event.trajectory).join('')))
      add('CGI_PHYSICS_CONFLICT','error','静止商品与主体运动轨迹冲突','将运动明确交给摄影机或环境，或更正商品运动状态。',[s.id]);
    const prose=[s.entryState,s.action,s.exitState,s.beat?.visibleChange,s.transitionDetail,s.camera.path,effect?.startState,effect?.endState,event?.causality?.response,effect?.motion,effect?.element,event?.trajectory,event?.midState,
      s.id===d.climaxShotId?d.productionDesign?.peak.turn:null,s.id===d.heroShotId?d.productionDesign?.heroComposition:null];
    for(const rule of banned)if(prose.some(v=>mentions(v,rule.match,false))||effect?.technique==='suspension'&&rule.name==='悬浮')
      add('CGI_FORBIDDEN_ACTION','error','镜头与明确禁令冲突：'+rule.name,'同步修改动作、特效及事件状态，保留原约束。',[s.id]);
    if(fixed&&s.camera.movement!=='static')add('CGI_FIXED_CAMERA','error','固定机位与镜头运动冲突','保持机位固定，改用主体或光影变化。',[s.id]);
    if(limits.some(v=>/无旁白|禁止旁白|不要旁白|不加旁白/.test(v))&&s.narration)
      add('CGI_NARRATION_CONFLICT','error','无旁白要求与分镜朗读冲突','向用户确认声音方案。',[s.id]);
  }
  const products=story.visualBible.subjects.filter(x=>x.kind==='product');
  for(const p of products){
    const colors=values=>new Set(values.flatMap(affirmative).flatMap(x=>[...x.matchAll(/(?:深|浅|纯|亮|暗)?([红黄蓝绿白黑紫橙])色/g)].map(m=>m[1])));
    const facts=colors(r.facts.filter(x=>!/包装|背景|灯光|果肉|内壁/.test(x))),actual=colors([p.appearance]);
    if(products.length===1&&facts.size===1&&actual.size===1&&!facts.has([...actual][0]))
      add('CGI_PRODUCT_COLOR_CONFLICT','error','商品外观与用户提供的单一颜色不一致','核对商品原色与灯光，按用户事实统一外观。',story.shots.filter(s=>s.subjectIds.includes(p.id)).map(s=>s.id));
  }
}
