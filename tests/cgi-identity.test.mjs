import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {AGENT_ID} from '../src/core/manifest.js';
import {PLUGIN_ID,PLUGIN_PACKAGE,MODEL_CHECK_PATH,DEFAULT_MODEL} from '../src/settings/constants.js';
import {makeTools,isDirector} from '../src/platform/dsh.js';
import {resolveConfig,hash} from '../src/providers/seedance/config.js';
import {createStore,sessionOwner} from '../src/businesses/video/store.js';
import {corePrompt} from '../src/core/prompt-loader.js';

const root=new URL('../',import.meta.url);
const read=async path=>readFile(new URL(path,root),'utf8');
const json=async path=>JSON.parse(await read(path));

test('新包、锁文件、DSH 版面、单 Agent、预设三种导出及中英文名称统一',async()=>{
  const pkg=await json('package.json'),lock=await json('package-lock.json'),patch=await read('cordis.patch.yml');
  assert.equal(pkg.name,'dsh-metaontic-cgi');assert.equal(PLUGIN_PACKAGE,pkg.name);
  assert.equal(lock.name,pkg.name);assert.equal(lock.packages[''].name,pkg.name);
  assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version);
  assert.equal(PLUGIN_ID,'metaontic-cgi');assert.equal(AGENT_ID,'metaontic-cgi-director');assert.equal(MODEL_CHECK_PATH,'/plugins/dsh-metaontic-cgi/check-model');
  assert.match(patch,/id: metaontic-cgi\s+name: dsh-metaontic-cgi/);
  assert.match(patch,/id: preset-metaontic-cgi-director\s+name: dsh-metaontic-cgi\/presets\/cgi-director/);
  assert.match(patch,/id: metaontic-cgi-director\s+name: CGI广告导演/);
  assert.equal((patch.match(/name: dsh-metaontic-cgi\/presets\//g)??[]).length,1);
  assert.equal(pkg.exports['./presets/cgi-director'],'./dist/presets/cgi-director.js');
  assert.equal(pkg.exports['./presets/cgi-director/icon'],'./presets/icons/cgi-director.svg');
  assert.equal(pkg.exports['./presets/cgi-director/locale/*.json'],'./locale/presets/cgi-director/*.json');
  assert.ok(!Object.keys(pkg.exports).some(x=>x.includes('film-director')));
  await access(new URL(pkg.exports['./presets/cgi-director'],root));
  await access(new URL(pkg.exports['./presets/cgi-director/icon'],root));
  for(const lang of ['zh','en']){
    assert.equal((await json('locale/'+lang+'.json')).meta.title,'MetaOntic CGI');
    assert.equal((await json('locale/presets/cgi-director/'+lang+'.json')).meta.title,lang==='zh'?'CGI广告导演':'CGI Commercial Director');
  }
});
test('工具与 Agent 隔离：仅新 ID 可以使用新工具，提示词不引用旧工具',()=>{
  const exec=id=>({agent:{session:{id:'same-session',header:{agentPreset:id}}}});
  assert.equal(isDirector(exec('metaontic-cgi-director'),{}),true);
  assert.equal(isDirector(exec('metaontic-film-director'),{}),false);
  const tools=makeTools({},{});assert.ok(tools.length>0);assert.ok(tools.every(t=>t.name.startsWith('cgi_')));
  const rule=tools.find(t=>t.name==='cgi_director_rules');
  assert.throws(()=>rule.execute({scene:'general',task:'creative',modelFamily:'seedance-2.0'},exec('metaontic-film-director')),/CGI广告导演/);
  assert.doesNotMatch(corePrompt(),/\bfilm_(?:director|video|product|materials|keyframe)/);
  assert.match(corePrompt(),/cgi_director_compile/);
});
test('独立 CGI 存储、会话和凭据指纹；旧环境密钥与渠道不会隐式迁移',()=>{
  const old={METAONTIC_FILM_API_KEY:'fixture-old-key',METAONTIC_FILM_PROVIDER:'ark',METAONTIC_FILM_MODEL:'ep-fixture'};
  const c=resolveConfig({},old);
  assert.equal(c.configured,false);assert.equal(c.route.provider,'metaontic');assert.equal(c.route.model,DEFAULT_MODEL);
  const key='fixture-new-key',configured=resolveConfig({}, {...old,METAONTIC_CGI_API_KEY:key});
  assert.equal(configured.apiKey,key);assert.equal(configured.binding,hash('metaontic-cgi-credential-v1:'+key));
  assert.notEqual(configured.binding,hash('metaontic-film-credential-v1:'+key));
  const exec={agent:{session:{id:'same-session'}}};
  assert.equal(sessionOwner(exec),hash('metaontic-cgi-session:same-session'));
  assert.notEqual(sessionOwner(exec),hash('metaontic-film-session:same-session'));
  assert.equal(createStore().root,join(homedir(),'.dsh','metaontic-cgi'));
});
