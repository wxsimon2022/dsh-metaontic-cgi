import {fileURLToPath} from 'node:url';
import {cp,mkdir,rm,readFile,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url);
const src=new URL('src/',root),dest=new URL('dist/',root);
await rm(dest,{recursive:true,force:true});
await mkdir(dest,{recursive:true});
await cp(src,dest,{recursive:true});
// Bundle platform schema with the host entry and the browser client as a loader-compatible IIFE.
await build({entryPoints:[fileURLToPath(new URL('src/settings/schema.js',root))],bundle:true,platform:'node',target:'node22',format:'esm',outfile:fileURLToPath(new URL('dist/settings/schema.js',root))});
await build({entryPoints:[fileURLToPath(new URL('src/client.js',root))],bundle:true,platform:'browser',target:'es2022',format:'iife',outfile:fileURLToPath(new URL('dist/client.js',root))});
const {corePrompt,loadRules}=await import(new URL('dist/core/prompt-loader.js',root));
const {SCENES,TASKS,MODELS}=await import(new URL('dist/core/manifest.js',root));
for(const scene of SCENES)for(const task of TASKS)for(const modelFamily of MODELS) loadRules({scene,task,modelFamily});
const digest=createHash('sha256').update(corePrompt()).digest('hex');
const pkg=JSON.parse(await readFile(new URL('package.json',root),'utf8'));
await writeFile(new URL('build-info.json',dest),JSON.stringify({version:pkg.version,coreSha256:digest,singleAgent:true},null,2)+'\n');
console.log('Built MetaOntic Film '+pkg.version+'; all routing combinations checked.');
