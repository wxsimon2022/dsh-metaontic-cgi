import {assessProductIntroduction} from './product-introduction.js';
// A planning contract, not a semantic creativity score or video evaluator.
export const CAMPAIGN_TYPES=Object.freeze(['regional_brand','brand_film','product_intro','product_ad','sales_video','demonstration','documentary','standard']);
export const CAMPAIGN_EVIDENCE=Object.freeze(['origin_context','observable_feature','use_or_process','outcome']);
export const LOCATION_CONTEXTS=Object.freeze(['production','place','neutral','metaphor']);
const flagship=new Set(['regional_brand','brand_film']);
const labels={regional_brand:'地域品牌宣传',brand_film:'品牌宣传大片',product_intro:'商品介绍',sales_video:'商品带货',product_ad:'商品广告',demonstration:'产品演示',documentary:'纪实宣传',standard:'普通影视创作'};

// Surface obvious intent from the user goal, while allowing the single Agent to
// classify nuanced requests. This is a limited heuristic, not language inference.
export function recommendCreativeDirection(request){
  const goal=request.goal;
  const explicit=request.campaignType;
  const productScene=['commercial','product','food','agriculture'].includes(request.scene);
  // Strip clearly negated intent words before matching. The Agent is responsible
  // for nuanced language/constraints, not this deliberately narrow heuristic.
  const positive=goal.replace(/(?:不要|不需要|不是|不做|无需|不是要|别做|不拍)\s*(?:[^，。；、！？,;!?\n]{0,4}?)?(?:宣传大片|品牌大片|广告大片|广告|带货|演示|介绍|纪实|宣传)/gu,'');
  const cinematic=/(?:宣传|广告|品牌|形象|文旅)大片|大片(?:感|级)(?:宣传|广告)/u.test(positive);
  const intro=productScene&&/介绍|科普|认识一下|了解一下|讲解/u.test(positive)&&!/广告|带货|促销/u.test(positive)&&!cinematic;
  const regional=!intro&&(/(?:产地|地域|家乡|文旅|城市|地方特产)(?:的|品牌)?(?:宣传|推广|广告|大片|品牌)/u.test(positive)||(request.scene==='tourism'&&/宣传|推广|大片/u.test(positive)));
  const sales=/带货|促销|卖货|购物转化|促成购买/u.test(positive);
  const documentary=/纪实|纪录片|记录.{0,18}(?:采摘|收获|生产|制作|劳作|生活)/u.test(positive);
  const demo=/演示|教程|操作步骤|展示.{0,24}(?:切开|使用|安装|操作|制作)(?:的)?过程/u.test(positive);
  let type=explicit??(regional?'regional_brand':cinematic?'brand_film':sales?'sales_video':documentary?'documentary':demo?'demonstration':intro?'product_intro':request.scene==='documentary'?'documentary':['commercial','product'].includes(request.scene)||/广告|电商|商品宣传|宣传|推广/u.test(positive)||productScene&&/CGI|TVC|三维特效/iu.test(positive)?'product_ad':'standard');
  // Do not let a mismatched extracted label turn a clear introduction into
  // generic advertising, or let a product label downgrade a flagship request.
  if(regional)type='regional_brand';
  else if(cinematic&&(!flagship.has(type)||productScene&&request.origin&&type==='regional_brand'))type='brand_film';
  else if(!cinematic&&!regional){
    if(sales)type='sales_video';
    else if(documentary)type='documentary';
    else if(demo)type='demonstration';
    else if(intro)type='product_intro';
    else if(/广告|电商/u.test(positive)&&!flagship.has(type))type='product_ad';
  }
  const introduction=type==='product_intro';
  return {type,label:labels[type],campaignRequired:flagship.has(type)||introduction,
    ...(introduction?{strategy:{information:['主体身份','真实可观察特征','简洁收束'],...(request.origin?{origin:request.origin}:{}),rhythm:'10秒通常2–3个有信息增量的镜头；非硬性镜头数。',sound:'有原生音频且用户未拒绝旁白时，优先简短画外介绍，不强制配乐。'}}:{}),
    notice:introduction?'先让观众认识是什么、来自哪里（若已明确）、有什么可观察特征；不能把介绍缩成切开/转台演示，不臆造品种或卖点。导演自主选择，无需新增确认项。':flagship.has(type)?'先设计独特创意、可见证据、视觉递进和主视觉；地域品牌必须关联真实或明确示意的地域生产/生活语境，不能用无关风景与摆拍代替。':type==='sales_video'?'以真实消费需求、商品证据和明确购买动机组织镜头，不虚构优惠、功效或承诺。':type==='demonstration'?'以真实操作步骤和可见结果为核心，不强加品牌大片结构。':type==='documentary'?'以真实或明确示意的环境、人物活动和观察为核心，不强加商品广告结构。':'按实际目标选择镜头，不强制品牌大片结构。导演建议，不新增用户确认项。'};
}

const role=(shot,r)=>shot.beat?.roles.includes(r)===true;
const compact=v=>String(v??'').replace(/[\s，。！？、；：,.!?:;]/gu,'');
const generic=/^(?:高级感|电影感|大片感|宣传大片|品牌大片|高端大气|视觉盛宴|广告大片|震撼画面|突出产品|体现品质|自然衔接|产品展示)$/u;
export function assessCampaign(story,brief,add){
  const recommended=recommendCreativeDirection(brief.request),campaign=story.campaign;
  if(!campaign){
    if(recommended.campaignRequired)add('CAMPAIGN_MISSING','error',recommended.type==='product_intro'?'用户要求商品介绍，但缺少认识商品的信息结构。':'用户要求宣传大片，但方案只有通用镜头设计。',recommended.type==='product_intro'?'先设计 product_intro campaign：主体身份、已知产地（如有）、实际可观察特征和收束；再编排镜头。':'先设计 campaign：独特创意、差异点、可见递进、证据及收束主视觉；再编排镜头。');
    return recommended.campaignRequired?{recommended:recommended.type,designed:false}:null;
  }
  const {shots,visualBible,editorial}=story,byShot=new Map(shots.map(s=>[s.id,s])),byLocation=new Map(visualBible.locations.map(l=>[l.id,l]));
  const focus=new Set(editorial?.focusSubjectIds??[]);
  const focusedProducts=visualBible.subjects.filter(s=>s.kind==='product'&&focus.has(s.id));
  const hasFocus=shot=>shot.subjectIds.some(id=>focus.has(id));
  const hasProduct=shot=>focusedProducts.some(p=>shot.subjectIds.includes(p.id));
  const hasCore=shot=>focusedProducts.length?hasProduct(shot):hasFocus(shot);
  const flagshipMode=flagship.has(campaign.type);
  if(flagship.has(recommended.type)&&(!flagshipMode||recommended.type==='regional_brand'&&campaign.type!=='regional_brand'))
    add('CAMPAIGN_MODE_MISMATCH','error','设计类型与用户要求的宣传大片/地域品牌意图不一致。','不得把用户的大片要求降级成普通商品展示。');
  if(recommended.type==='product_intro'&&campaign.type!=='product_intro')
    add('INTRO_MODE_MISMATCH','error','商品介绍被设计成其他传播类型。','保留 product_intro，以身份、可见特征、产地（如有）和认识商品的信息为重点。');
  if(campaign.type==='product_intro'&&recommended.type!=='product_intro')
    add('INTRO_UNEXPECTED_MODE','error','当前传播目的不是商品介绍，却选用了介绍契约。','保留简报确定的真实用户传播意图，按对应策略重新设计。');
  if(campaign.type==='product_intro')assessProductIntroduction(story,brief,add);
  if(flagshipMode){
    if(visualBible.subjects.some(s=>s.kind==='product'&&shots.some(x=>x.subjectIds.includes(s.id)))&&!focusedProducts.length)add('CAMPAIGN_PRODUCT_FOCUS_MISSING','error','宣传大片存在可见商品，但未将商品列入核心传播主体。','明确需要传播的商品，而不是仅选择其他人物或装饰。');
    if(editorial?.intent!=='commercial')add('CAMPAIGN_EDITORIAL_MISMATCH','error','品牌宣传必须按商业传播目的设计。','设置 editorial.intent=commercial，并设计开场、可见证据、品牌收束。');
    if([campaign.concept,campaign.differentiation,campaign.shift.visualChange].some(v=>generic.test(compact(v))))
      add('CAMPAIGN_GENERIC','error','创意或视觉递进仅是通用高级词。','写出与主体相关的具体视觉概念、不同于通用广告的差异点和观众实际看到的变化。');
    const from=byShot.get(campaign.shift.fromShotId),to=byShot.get(campaign.shift.toShotId),hero=byShot.get(campaign.heroShotId);
    if(from.startMs>to.startMs)add('CAMPAIGN_SHIFT_ORDER','error','视觉递进的起点晚于终点。','按实际时间顺序重设创意变化。',[from.id,to.id]);
    if(from.id===to.id?from.beat?.subjectMotion==='still'&&compact(from.entryState)===compact(from.exitState):compact(from.action)===compact(to.action)||compact(from.beat?.viewerEffect)===compact(to.beat?.viewerEffect))
      add('CAMPAIGN_SHIFT_FLAT','error','宣传大片的视觉递进没有可辨识的信息变化。','从不同尺度、真实动作、用途、环境或结果形成可见变化；静物一镜也可通过有意义的揭示设计完成，不只转动商品或拉近。',[from.id,to.id]);
    if(hero.id!==shots.at(-1).id||!role(hero,'payoff')||focusedProducts.length&&!hasProduct(hero))
      add('CAMPAIGN_HERO_MISSING','error','主视觉没有在结尾兑现品牌记忆点或缺少核心商品。','在结尾用已确认的核心主体完成明确收束。',[hero.id]);
    const proof=campaign.evidence.filter(e=>e.kind!=='origin_context'&&role(byShot.get(e.shotId),'evidence')&&(!focus.size||hasCore(byShot.get(e.shotId))));
    if(!proof.length)add('CAMPAIGN_PROOF_MISSING','error','缺少与核心传播主体直接相关的可见证据。','用明确的商品特征、真实操作或可观察结果兑现传播表达；风景、光效或抽象形容词不算。');
    if(campaign.type==='regional_brand'){
      const origins=campaign.evidence.filter(e=>e.kind==='origin_context');
      const valid=origins.some(e=>{
        const shot=byShot.get(e.shotId),location=byLocation.get(shot.locationId);
        return (role(shot,'context')||role(shot,'evidence'))&&
          (focusedProducts.length?location.contextKind==='production'&&shots.some(s=>s.locationId===location.id&&hasProduct(s)):
            ['place','production'].includes(location.contextKind));
      });
      const refs=new Map(story.references.map(r=>[r.id,r]));
      for(const origin of origins){
        const l=byLocation.get(byShot.get(origin.shotId).locationId);
        if(l.basis==='reference'&&l.referenceIds.some(id=>!['user_provided','user_confirmed'].includes(refs.get(id)?.source)||refs.get(id)?.scope!=='scene'))add('CAMPAIGN_ORIGIN_SOURCE_UNCONFIRMED','error','地域镜头参考未声明用户提供或确认的来源。','实际产地参考需为用户提供或确认的对应图片；否则使用明确示意的场景。',[origin.shotId]);
      }
      if(!valid)add('CAMPAIGN_ORIGIN_UNLINKED','error','地域宣传缺少与核心主体相连的产地/在地证据；象征性风景或沙地摆拍不能代替。','让真实或明确标注为创意示意的生产空间与商品出现在同一场景链内；非商品地域宣传用相关真实生活或地方空间。',origins.map(e=>e.shotId));
    }
  }
  return {recommended:recommended.type,type:campaign.type,designed:true,heroShotId:campaign.heroShotId,
    notice:'仅校验创意结构、证据类型与实际镜头/主体关联；不认证产地、图片内容、广告价值或实际视频质量。'};
}
