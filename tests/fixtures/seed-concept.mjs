import assert from 'node:assert/strict';
export function seedConcept(drafts,owner,draftId){
  drafts.patch({draftId,section:'subject',entryId:'prod',fields:[{path:'kind',text:'product'},{path:'appearance',text:'果皮带红色棱线'},{path:'knowledge.status',text:'illustrative'}]},owner);
  const candidate={route:'geometric_space',technique:'geometric_motion','feature.aspect':'exterior','feature.basis':'illustrative','feature.statement':'果皮带红色棱线',anchor:'棱线',concept:'沿棱线聚合成山脊',payoff:'棱线投影接成山脊',swapLoss:'没有棱线无法接续山脊倒影'};
  for(const keys of [Object.keys(candidate).slice(0,5),Object.keys(candidate).slice(5)]){
    const result=drafts.patch({draftId,section:'visualDesign',fields:keys.map(key=>({path:'creativeSelection.candidates.0.'+key,text:candidate[key]}))},owner);
    assert.equal(result.conceptPreflight.ready,keys.includes('payoff'),JSON.stringify(result.conceptPreflight));
  }
}
