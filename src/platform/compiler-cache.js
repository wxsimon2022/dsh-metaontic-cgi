import {digest} from '../providers/seedance/config.js';
import {compileDirectorSource} from '../businesses/director/storyboard.js';
// Reuse only the exact canonical source, route, evidence and verified reference
// digests. Re-resolve evidence at prepare; missing/changed evidence invalidates.
export function createCompilerCache({capacity=12,compile=compileDirectorSource}={}){
  const entries=new Map();let hits=0,misses=0;
  function run(owner,source,route,options={}){
    const {attachmentLookup=()=>null,researchLookup=()=>null,referenceLookup=()=>null,compilerMode='compact'}=options;
    const refs=source?.storyboard?.references,subjects=source?.storyboard?.visualBible?.subjects;
    if(refs!==undefined&&!Array.isArray(refs)||!Array.isArray(subjects))return compile(source,route,options);
    const attachments=(refs??[]).filter(r=>r?.attachmentId).map(r=>[r.attachmentId,attachmentLookup(r.attachmentId)]);
    const research=subjects.filter(s=>s?.knowledge?.researchId).map(s=>[s.knowledge.researchId,s.name,researchLookup(s.knowledge.researchId,s.name)]);
    const refId=source.creative?.request?.referenceStyleProfileId??source.storyboard?.visualDesign?.motionDesign?.referenceTransfer?.profileId;
    const profile=refId?referenceLookup(refId):null;
    const cacheable=attachments.every(([,v])=>/^[a-f0-9]{64}$/.test(v?.contentSha256??''));
    const key=cacheable?digest({owner,source,route,attachments,research,profile,compilerMode}):null;
    if(key&&entries.has(key)){
      const value=entries.get(key);entries.delete(key);entries.set(key,value);hits++;return structuredClone(value);
    }
    misses++;
    const result=compile(source,route,{...options,attachmentLookup:id=>attachments.find(([k])=>k===id)?.[1]??null,
      researchLookup:(id,name)=>research.find(([k,n])=>k===id&&n===name)?.[2]??null,
      referenceLookup:id=>id===refId?profile:null});
    // Quality failures are deterministic for the same complete inputs too.
    // Never reuse exceptions, unverified attachments or partial results.
    if(key&&typeof result.spec.quality?.readyForReview==='boolean'){if(entries.size>=capacity)entries.delete(entries.keys().next().value);entries.set(key,structuredClone(result));}
    return result;
  }
  return {run,stats:()=>({hits,misses,entries:entries.size}),clear:()=>entries.clear()};
}
