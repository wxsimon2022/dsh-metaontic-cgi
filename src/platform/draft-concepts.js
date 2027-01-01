import {creativeSelectionSchema,creativeDepth} from '../businesses/director/cgi-creative-lab.js';
import {primaryProduct} from './draft-creative.js';
import {DraftFieldError} from './director-drafts.js';

const candidate=creativeSelectionSchema.properties.candidates.items.properties;
const keys=['route','technique','concept','anchor','payoff','swapLoss'];
const properties={draftId:{type:'string'},factIndex:{type:'integer',minimum:0},
  selectedRoute:creativeSelectionSchema.properties.selectedRoute};
for(const n of [1,2,3])for(const key of keys)properties[key+n]=candidate[key];
export const conceptSchema={type:'object',additionalProperties:false,properties,
  required:['draftId',...keys.map(k=>k+1)]};

// Expand a single authoritative reference. No guessed product attributes,
// no auto-rewrite of an existing decision or of the authored alternatives.
export function conceptPacket(args,source){
  const fail=message=>{throw new DraftFieldError([{code:'DRAFT_PACKET',section:'visualDesign',message}],false);};
  if(Object.keys(args).some(k=>!Object.hasOwn(properties,k)))fail('只传定义的创意字段。');
  const s=source.storyboard,product=primaryProduct(s),knowledge=product?.knowledge;
  if(!product)fail('先写唯一核心商品，或用 productIdea.subjectId 指定。');
  if(s.shots.length||s.visualDesign?.creativeSelection?.candidates?.length)
    fail('已有候选或分镜。保留原稿，用 visualDesign 局部调整。');
  let feature;
  if(Object.hasOwn(args,'factIndex')){
    const i=args.factIndex;
    const fact=Number.isSafeInteger(i)&&i>=0&&knowledge?.facts?.[i];
    if(!fact?.statement||!candidate.feature.properties.aspect.enum.includes(fact.aspect))fail('factIndex 必须对应同一商品已有的外观、材质、内部或用途记录。');
    feature={aspect:fact.aspect,basis:'known_feature',statement:fact.statement};
  }else{
    if(knowledge?.status!=='illustrative'||!product.appearance)fail('已有商品事实请传 factIndex。省略只适用于明确声明的示意外观。');
    feature={aspect:'exterior',basis:'illustrative',statement:product.appearance};
  }
  const count=creativeDepth(source.creative.request)==='professional'||keys.some(k=>k+'2' in args||k+'3' in args)?3:1;
  const fields=[];
  for(let i=1;i<=count;i++){
    const prefix='creativeSelection.candidates.'+(i-1)+'.';
    for(const key of keys){
      const text=args[key+i];
      if(typeof text!=='string'||!text.trim())fail('请补 '+key+i+'，一案或完整三案。');
      fields.push({path:prefix+key,text});
    }
    for(const [key,text] of Object.entries(feature))fields.push({path:prefix+'feature.'+key,text});
  }
  if(Object.hasOwn(args,'selectedRoute'))fields.push({path:'creativeSelection.selectedRoute',text:args.selectedRoute});
  return {draftId:args.draftId,section:'visualDesign',fields};
}
