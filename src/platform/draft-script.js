import {scriptPreview} from '../shared/draft-progress.js';

// An outline is useful before camera and effect details exist. Never invent
// timestamps or expose partial chunks as a completed shot.
export function draftScript(source,fragments){
  const {request,treatment}=source.creative;
  const complete=(section,id,path)=>fragments.get(JSON.stringify([section,id,path]))?.done!==false;
  const durationSeconds=request.durationSeconds;
  const sound=request.generateAudio!==false&&complete('treatment','','soundDesign')?treatment.soundDesign:undefined;
  const shots=source.storyboard.shots;
  if(shots.length&&shots.length<=12&&shots.every(s=>complete('shot',s.id,'action'))){
    const lines=[...shots].sort((a,b)=>a.startMs-b.startMs)
      .map(s=>({startMs:s.startMs,endMs:s.endMs,text:s.action}));
    const preview=scriptPreview({kind:'timeline',durationSeconds,lines,sound});
    if(preview)return preview;
  }
  const paths=['hook','development','ending'];
  if(!paths.every(path=>complete('treatment','',path)))return null;
  return scriptPreview({kind:'outline',durationSeconds,lines:paths.map(path=>({text:treatment[path]})),sound});
}
