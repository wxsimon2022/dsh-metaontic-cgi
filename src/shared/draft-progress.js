export const DRAFT_PROGRESS_KIND='metaontic-cgi-draft-progress';
export function progressText(value){
  if(typeof value!=='string'||!value.trim()||value.length>360||/https?:\/\/|Bearer\s|[\x00-\x08]/i.test(value))return null;
  return value.trim();
}

// Only authored script text and real time ranges cross the chat presentation boundary.
const cleanLine=value=>typeof value==='string'&&value.length<=500&&!/https?:\/\/|Bearer\s|[\x00-\x08]/iu.test(value)
  ?value.trim():null;
export function scriptPreview(value){
  const timed=value?.kind==='timeline';
  if(!timed&&value?.kind!=='outline')return null;
  const {durationSeconds,lines}=value;
  if(!Number.isSafeInteger(durationSeconds)||durationSeconds<=0||!Array.isArray(lines)||
    (timed?(!lines.length||lines.length>12):lines.length!==3))return null;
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
