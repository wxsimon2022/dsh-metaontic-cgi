// Editorial suggestions only. These are independent of provider segment limits.
const targets=[[5,2,3,2],[10,4,5,4],[15,6,8,7],[20,8,10,9],[30,10,15,12]];
export function recommendShotPacing(request,seconds,visual){
  if(!Number.isInteger(seconds)||seconds<4||seconds>30||
    visual.approach!=='cgi_tvc'||!visual.commercialDesignRequired)return;
  const text=[request.goal,request.style,...(request.constraints??[])].join('，').normalize('NFKC');
  if(request.referenceStyleRequired||request.referenceStyleProfileId||
    /(?:[零一二两三四五六七八九十百\d]+\s*(?:个|组)?\s*(?:分镜|镜头|镜(?!头感))|镜头数(?:量)?\s*[:为]?\s*[零一二两三四五六七八九十百\d]+|\d+\s*shots?\b)/iu.test(text.replace(/一镜到底/gu,''))||
    /一镜到底|一镜直落|长镜头|少切镜|少镜头|不切镜|无剪辑|慢节奏|舒缓|极简静物|慢镜头|single take|one[ -]shot|slow.paced/iu.test(
      text.replace(/(?:不要|无需|禁止|避免|不做|不需要)\s*(?:一镜到底|长镜头|慢节奏|慢镜头)/gu,'')))
    return {mode:'custom',notice:'遵从用户镜数、剪辑节奏和参考要求。长镜头用景深、主体动作或构图变化推进，不强制切镜。'};
  const i=targets.findIndex(([s])=>seconds<=s),upper=targets[i],lower=targets[i-1];
  const interpolate=k=>lower?Math.round(lower[k]+(upper[k]-lower[k])*(seconds-lower[0])/(upper[0]-lower[0])):upper[k];
  const min=interpolate(1),max=interpolate(2),preferred=interpolate(3);
  return {mode:'suggested',min,max,preferred,
    ...(seconds===15?{rhythm:'前三秒由商品特征触发可见变化，同时建立辨识。开场与高潮优先合写动态效果。中段每镜增加信息，避免连续推拉环绕。高潮后尽快收束，主视觉通常留 1–2 秒，不重复展示同一落点。',exampleEndMs:[1500,3000,5200,7500,10700,13000,15000]}:{}),
    notice:seconds+' 秒建议 '+min+'–'+max+' 镜，优先 '+preferred+' 镜。按商品特征、动作可读性和创意调整。每镜新增信息，保持主体、光向和运动连续。镜数不等于生成段数。'};
}
