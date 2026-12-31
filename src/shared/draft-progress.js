export const DRAFT_PROGRESS_KIND='metaontic-cgi-draft-progress';
const privateText=/https?:\/\/|Bearer\s|(?:api[_ -]?key|token|password)\s*[:=]|\bsk-[a-z0-9_-]{10,}|[\x00-\x08]/iu;
export function progressText(value){
  if(typeof value!=='string'||!value.trim()||value.length>360||privateText.test(value))return null;
  return value.trim();
}

// Only authored script text and real time ranges cross the chat presentation boundary.
const cleanLine=value=>typeof value==='string'&&value.length<=500&&!privateText.test(value)
  ?value.trim():null;
export function scriptPreview(value){
  const timed=value?.kind==='timeline';
  if(!timed&&value?.kind!=='outline')return null;
  const {durationSeconds,lines}=value;
  if(!Number.isSafeInteger(durationSeconds)||durationSeconds<=0||!Array.isArray(lines)||
    (timed?(!lines.length||lines.length>15):lines.length!==3))return null;
  const rows=[];
  let start=0;
  for(const line of lines){
    const text=cleanLine(line?.text);
    if(!text)return null;
    if(timed){
      if(line.startMs!==start||!Number.isSafeInteger(line.endMs)||line.endMs<=start)return null;
      rows.push({startMs:start,endMs:line.endMs,text});
      start=line.endMs;
    }else rows.push({text});
  }
  if(timed&&start!==durationSeconds*1000)return null;
  const sound=cleanLine(value.sound);
  return {kind:value.kind,durationSeconds,lines:rows,...(sound?{sound}:{})};
}

export function scriptRows(preview){
  const labels=['开场','展开','收尾'];
  const rows=preview.lines.map((line,i)=>({
    label:preview.kind==='timeline'?line.startMs/1000+'–'+line.endMs/1000+' 秒':labels[i],text:line.text
  }));
  if(preview.sound)rows.push({label:'声音',text:preview.sound});
  return rows;
}

// Project only the public editorial fields. A compiled plan is not a render or an approval.
export function planPreview(value){
  const script=scriptPreview(value?.script);
  const title=cleanLine(value?.title);
  if(script?.kind!=='timeline'||!title||title.length>160||
    typeof value.ratio!=='string'||!/^\d{1,2}:\d{1,2}$/.test(value.ratio)||
    typeof value.resolution!=='string'||!/^\d{3,4}p$/.test(value.resolution)||
    typeof value.generateAudio!=='boolean')return null;
  if(!value.generateAudio)delete script.sound;
  return {title,script,ratio:value.ratio,resolution:value.resolution,generateAudio:value.generateAudio,
    illustrative:value.illustrative===true};
}

// A stopped draft carries no approval, generated assets or raw tool errors.
export function pausedPreview(value){
  const title=progressText(value?.title);
  if(!title||title.length>80||!Number.isSafeInteger(value.shotCount)||value.shotCount<0||value.shotCount>120)return null;
  const {durationSeconds,ratio,shotCount}=value;
  return {title,shotCount,opening:value.opening===true,
    ...(Number.isSafeInteger(durationSeconds)&&durationSeconds>0&&durationSeconds<=600?{durationSeconds}:{}),
    ...(typeof ratio==='string'&&/^\d{1,2}:\d{1,2}$/.test(ratio)?{ratio}:{})};
}

export function compiledPlan(value){
  if(value?.quality?.readyForReview!==true||!value.previewDigest||!Array.isArray(value.storyboard?.shots))return null;
  const {title,totalDurationMs,ratio,resolution,generateAudio}=value;
  return planPreview({title,ratio,resolution,generateAudio,
    illustrative:value.quality.issues?.some(i=>i.code==='PRODUCT_ILLUSTRATION_REVIEW_REQUIRED'||i.code==='PRODUCT_KNOWLEDGE_ILLUSTRATION'),
    script:{kind:'timeline',durationSeconds:totalDurationMs/1000,
      lines:value.storyboard.shots.map(({startMs,endMs,action})=>({startMs,endMs,text:action})),
      ...(generateAudio?{sound:value.creative?.treatment?.soundDesign}:{})}});
}
