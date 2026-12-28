import { readFileSync } from 'node:fs';
import { routeRules } from './manifest.js';
const cache = new Map();
// 只读取代码清单产生的固定相对路径；用户输入不作为文件路径。
function loadBundled(path) {
  if(!cache.has(path)) {
    const value=readFileSync(new URL('../prompts/'+path,import.meta.url),'utf8').trim();
    if(!value) throw new Error('提示词模块为空：'+path);
    cache.set(path,value);
  }
  return cache.get(path);
}
export const corePrompt=()=>loadBundled('system-prompt.md');
export function loadRules(input) {
  const routed=routeRules(input);
  return {...(routed.profile?{profile:routed.profile}:{}),scene:routed.scene,task:routed.task,modelFamily:routed.modelFamily,...(routed.campaignType?{campaignType:routed.campaignType}:{}),...(routed.visualApproach?{visualApproach:routed.visualApproach}:{}),
    modules:routed.modules,
    instructions:routed.modules.map(path=>loadBundled(path)).join('\n\n---\n\n')};
}
