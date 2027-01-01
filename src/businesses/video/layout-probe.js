// A sustained straight edge beside a low-detail strip is a review cue.
// Natural horizons, a single cut or a smooth background alone do not qualify.
export const width=192,height=108;
const size=width*height;
function panel(frame){
  const edges=new Uint16Array(width),strength=new Uint32Array(width);
  for(let y=3;y<height-3;y++)for(let x=1;x<width;x++){
    const i=y*width+x,v=Math.abs(frame[i]-frame[i-1]);
    if(v>6)edges[x]++;
    strength[x]+=v;
  }
  let best=null;
  for(let x=39;x<width-38;x++){
    if(edges[x]<65||strength[x]<1250)continue;
    for(const side of ['left','right']){
      const area=side==='left'?edges.subarray(2,x-3):edges.subarray(x+4,width-1);
      if(area.reduce((a,b)=>a+b,0)>area.length*2||area.some(n=>n>15))continue;
      // Smooth gradients on both sides can both meet the threshold.
      // Prefer the quieter side of the strongest seam.
      const detail=strength.subarray(side==='left'?2:x+4,side==='left'?x-3:width-1)
        .reduce((a,b)=>a+b,0)/area.length;
      if(!best||best.strength<strength[x]||best.strength===strength[x]&&detail<best.detail)
        best={side,x,strength:strength[x],detail};
    }
  }
  return best;
}
export function assessLayoutSamples(raw){
  const count=raw.length/size;
  if(!Number.isInteger(count)||count<3||count>120)return {status:'unavailable'};
  let streak=0,last;
  for(let i=count-1;i>=0;i--){
    const hit=panel(raw.subarray(i*size,(i+1)*size));
    if(!hit||last&&(hit.side!==last.side||Math.abs(hit.x-last.x)>6))break;
    last=hit;streak++;
  }
  if(streak<3)return {status:'no_signal',sampleCount:count};
  return {status:'check_panel',sampleCount:count,side:last.side,tailSamples:streak,
    approximateMs:streak*500,
    suggestion:'连续尾帧存在明显竖直边界和低细节区域。核查原片是否有异常分屏，若属占位则移除排版指令、恢复连续背景，重做尾镜并重新确认费用。'};
}

// Two grayscale samples per second. Similarity is a review cue, never a
// semantic identity, material, motion or effect verdict.
export function assessProductSamples(raw){
  const n=raw.length/size;
  if(!Number.isInteger(n)||n<4||n>120)return {status:'unavailable'};
  function difference(a,b){
    let sum=0;
    for(let i=0;i<size;i++)sum+=Math.abs(raw[a*size+i]-raw[b*size+i]);
    return sum/size;
  }
  let still=0,changes=0;
  for(let i=1;i<n;i++){
    const delta=difference(i-1,i);
    if(delta>=18)changes++;
    still=delta<2?still+1:0;
  }
  return {status:'sampled',sampleCount:n,similarEnds:difference(0,n-1)<14,
    lowChangeTailMs:still*500,largeChanges:changes};
}
