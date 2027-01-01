// Resolve links on a cloned view. Never write inferred values to checkpoints:
// an earlier shot, a second location or a different role can arrive later.
export function deriveDraftLinks(source,{inferEnd=true}={}){
  const {shots,visualBible,visualDesign:design,campaign,references}=source.storyboard;
  const total=source.creative.request.durationSeconds*1000;
  const fill=(obj,key,value)=>{
    if(obj&&!Object.hasOwn(obj,key)&&value!==undefined)obj[key]=value;
  };
  const unique=role=>{
    const matches=shots.filter(s=>s.beat?.roles?.includes(role));
    return matches.length===1?matches[0].id:undefined;
  };
  fill(design,'climaxShotId',unique('climax'));
  if(!campaign?.heroShotId&&!design?.heroShotId)fill(design,'heroShotId',unique('payoff'));
  if(visualBible.locations.length===1)for(const s of shots)fill(s,'locationId',visualBible.locations[0].id);
  if(!shots.length)return;
  // Numbered shots can arrive out of order. Skip partial and mixed sequences.
  const ordered=[...shots].sort((a,b)=>Number(a.id.slice(5))-Number(b.id.slice(5)));
  if(!ordered.every((s,i)=>s.id==='shot_'+(i+1)))return;
  for(const [i,s] of ordered.entries()){
    if(!i){
      fill(s,'startMs',0);
      fill(s,'transitionIn','start');
    }else{
      const prev=ordered[i-1];
      fill(s,'startMs',prev.endMs);
      fill(prev,'endMs',s.startMs);
      if(s.transitionIn==='continuous'){
        fill(s,'entryState',prev.exitState);
        fill(s,'locationId',prev.locationId);
      }
    }
  }
  if(inferEnd&&Number.isSafeInteger(total)&&total>0)fill(ordered.at(-1),'endMs',total);
  // Only derive the single segment for original photos the director already
  // linked to the sole product. Never select an attachment or infer its scope.
  const product=visualBible.subjects?.length===1&&visualBible.subjects[0];
  if(total===15000&&ordered.at(-1).endMs===total&&product?.kind==='product'&&
    references?.length&&product.referenceIds?.length===references.length&&
    references.every(r=>r.attachmentId&&r.role==='reference_image'&&r.source==='user_provided'&&
      r.scope?.startsWith('product_')&&product.referenceIds.includes(r.id))){
    fill(source.storyboard,'groups',[{id:'seg1',shotIds:ordered.map(s=>s.id),referenceIds:references.map(r=>r.id)}]);
  }
}
