// Verify the versioned handoff to the module graph without a browser cache.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';
const read=name=>readFileSync(new URL('./dist/'+name,import.meta.url),'utf8');
const html=read('index.html'),script=read('bootstrap.js');
const [,version,list]=html.match(/id="workbench-entry" type="module" src="\.\/bootstrap\.js\?v=([a-f0-9]{16})" data-refresh="([^"]+)"/);
const modules=list.split(' '),hash=createHash('sha256');
assert.equal(new Set(modules).size,modules.length);
for(const name of ['bootstrap.js',...modules])hash.update(name).update('\0').update(read(name)).update('\0');
assert.equal(version,hash.digest('hex').slice(0,16));
assert(html.includes('<link rel="modulepreload" href="./bootstrap.js?v='+version+'">'));
assert(!html.includes('rel="modulepreload" href="./app.js"'),'Do not preload an older entry graph before refresh');
for(const name of ['app','design-contract','installed-harness-mass','first-day-record','reference-centers-ui'])
 assert(modules.includes(name+'.js'));
assert(!modules.some(name=>name.includes('construction-cache-data')),'Keep large geometry downloads lazy');
assert(script.indexOf('await refreshConfigurationModules(')<script.indexOf("await import('./app.js')"));
const calls=[],values=new Map(),localStorage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
let failed=true,drained=0;
const fetch=async(url,{cache})=>{
 assert.equal(cache,'reload');calls.push(url);
 return {ok:!(failed&&url==='./app.js'),async arrayBuffer(){drained++}};
};
const refresh=runInNewContext(script.split('// Show a recoverable error')[0].replace('export ','')+'\nrefreshConfigurationModules',{fetch,localStorage});
await refresh(version,modules);
assert.equal(values.size,0,'Offline failure must not suppress the next attempt');
failed=false;calls.length=0;drained=0;
await refresh(version,modules);
assert.deepEqual(calls,modules.map(name=>'./'+name));
assert.equal(drained,modules.length);
calls.length=0;
await refresh(version,modules);
assert.equal(calls.length,0,'No extra fetches on ordinary repeat loads');
await refresh('new-release',modules);
assert.equal(calls.length,modules.length,'A new release refreshes affected modules');
console.log('PASS workbench startup version, cache replacement, repeat visit and offline retry');
