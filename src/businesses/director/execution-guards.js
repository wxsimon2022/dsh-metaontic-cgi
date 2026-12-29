// Conservative checks of affirmative, visible directions only.
const rules=[
  ['光环|光圈','光环|光圈'],
  ['悬浮|漂浮|飘浮','悬浮|漂浮|飘浮'],
  ['水花|液体|水滴','水花|液体|水滴|飞溅'],
  ['切开|切面|剖开|内部','切开|切面|剖开|果肉|内部结构'],
  ['包装','包装盒|包装袋|包装瓶|展示包装|出现包装'],
  ['人物|真人|人手','人物|真人|人手|手持商品|双手'],
  ['旋转|自转','旋转|自转'],
].map(([name,match])=>({name,ban:new RegExp('(?:不要|不得|严禁|禁止|不能|不允许|避免|无|不)[^，。；、]{0,8}(?:'+name+')'),match:new RegExp(match)}));
const affirmative=text=>String(text??'').split(/[，。；、,;！\n]/).filter(v=>!/(?:不|无|禁止|避免|未知|严禁|没有|拒绝)/.test(v));
export function assessExecutionGuards(story,brief,add){
  const d=story.visualDesign;
  if(!d?.productIdea)return;
  const r=brief.request,limits=[r.goal,...r.constraints,...r.facts];
  const banned=rules.filter(rule=>limits.some(v=>rule.ban.test(v)));
  const fixed=limits.some(v=>/固定机位|禁止运镜/.test(v)&&!/不(?:要|用)?固定机位/.test(v));
  const continuous=story.shots.length===1||story.shots.slice(1).every(s=>s.transitionIn==='continuous');
  if(limits.some(v=>/(禁止|不要|不得|避免)一镜到底/.test(v))&&continuous||
     limits.some(v=>/^(?:必须|要求|全程)?一镜到底$/.test(v))&&!continuous)
    add('CGI_CUT_CONFLICT','error','剪辑方式与一镜到底要求冲突','调整镜头数量和转场。',story.shots.map(s=>s.id));
  for(const s of story.shots){
    const effect=d.effects.find(x=>x.shotId===s.id),event=d.motionDesign?.events.find(x=>x.shotId===s.id);
    if(event?.carrier==='product'&&s.beat?.subjectMotion==='still'&&event.kind!=='hold'&&
       /滚动|跳起|旋转|飞出|坠落/.test(affirmative(event.trajectory).join('')))
      add('CGI_PHYSICS_CONFLICT','error','静止商品与主体运动轨迹冲突','将运动明确交给摄影机或环境，或更正商品运动状态。',[s.id]);
    const prose=[s.entryState,s.action,s.exitState,s.beat?.visibleChange,effect?.motion,effect?.element,event?.trajectory,event?.midState,
      s.id===d.climaxShotId?d.productionDesign?.peak.turn:null,s.id===d.heroShotId?d.productionDesign?.heroComposition:null].flatMap(affirmative);
    for(const rule of banned)if(prose.some(v=>rule.match.test(v))||effect?.technique==='suspension'&&rule.match.test('悬浮'))
      add('CGI_FORBIDDEN_ACTION','error','镜头与明确禁令冲突：'+rule.name.split('|')[0],'同步修改动作、特效及事件状态，保留原约束。',[s.id]);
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
