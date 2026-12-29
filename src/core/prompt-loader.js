import { readFileSync } from 'node:fs';
import { routeRules } from './manifest.js';
const cache = new Map();
// 只读取代码清单产生的固定相对路径；用户输入不作为文件路径。
function loadBundled(path) {
  if(!cache.has(path)) {
    // Keep transmitted text and prompt budgets identical after a Windows checkout.
    const value=readFileSync(new URL('../prompts/'+path,import.meta.url),'utf8').replace(/\r\n?/g,'\n').trim();
    if(!value) throw new Error('提示词模块为空：'+path);
    cache.set(path,value);
  }
  return cache.get(path);
}
export const corePrompt=()=>loadBundled('system-prompt.md');
// Only use paths emitted by routeRules. The optional selector is internal to
// the plugin, not exposed as a file-reading API.
export function renderRoutedRules(routed, select = () => true, onModule = () => {}) {
  const modules=routed.modules.filter(select);
  return {...(routed.profile?{profile:routed.profile}:{}),scene:routed.scene,task:routed.task,modelFamily:routed.modelFamily,...(routed.campaignType?{campaignType:routed.campaignType}:{}),...(routed.visualApproach?{visualApproach:routed.visualApproach}:{}),
    modules,
    instructions:modules.map(path=>{const text=loadBundled(path);onModule(path,text.length);return text;}).join('\n\n---\n\n')};
}
export function loadRules(input) {
  return renderRoutedRules(routeRules(input));
}
