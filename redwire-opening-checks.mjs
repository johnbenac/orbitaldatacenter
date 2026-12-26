// Run against the deployable worker and its actual default normalized input.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildReferenceDesign} from './dist/reference-configurations.js';
import {inverseSolve} from './dist/design.js';
import {defaultReferenceCenterId} from './dist/reference-centers.js';
import {firstDay} from './dist/first-day-reader.js';
import {firstDayRecord} from './dist/first-day-record.js';
import {simulationDigest} from './scripts/first-day-sources.mjs';

assert.equal(firstDayRecord.sourceHash,simulationDigest(),
 'Simulation sources changed. Run node scripts/build-first-day.mjs and python3 scripts/package-opening.py.');
execFileSync('python3',[fileURLToPath(new URL('./scripts/package-opening.py',import.meta.url)),'--check'],
 {stdio:'inherit'});
const input=inverseSolve(buildReferenceDesign(defaultReferenceCenterId),'installed').hardware.input;
const data={design:input,closeout:false,start:0,instant:3438,scope:'day',
 cache:{schema:'odc-prepared-model/1',design:JSON.stringify(input),chronological:false,maps:{mainDays:[]}}};
const messages=[],fetchReal=globalThis.fetch;
let requests=0;
globalThis.self={postMessage:message=>messages.push(message)};
try{
 globalThis.fetch=async url=>{
  requests++;
  assert.equal(url.href,new URL('./dist/'+firstDayRecord.asset,import.meta.url).href);
  return new Response(readFileSync(url));
 };
 const cached=await firstDay(data,firstDayRecord,()=>{});
 assert.ok(cached,'The packaged day must load for an unchanged reference');
 assert.equal(cached.design,data.cache.design);
 await import('./dist/model-preview-worker.js');
 assert.ok(messages.shift().ready);
 const start=performance.now();
 await self.onmessage({data});
 const elapsed=performance.now()-start;
 assert.equal(requests,2);
 assert.equal(messages.length,2);
 assert.equal(messages[0].progress.stage,'window');
 const result=messages[1].result;
 assert.deepStrictEqual(result,cached);
 const states=result.maps.mainDays[0][1].states;
 assert.equal(states[0].t,0);
 assert.equal(states.at(-1).t,86400);
 const changed=structuredClone(data);
 changed.design.altitudeKm+=1;
 changed.cache.design=JSON.stringify(changed.design);
 for(const request of [changed,{...data,closeout:true},{...data,start:86400},{...data,scope:'mission'},
  {...data,cache:{...data.cache,chronological:true}},{...data,cache:result}]){
  assert.equal(await firstDay(request,firstDayRecord,()=>{}),null);
 }
 assert.equal(requests,2,'Ineligible requests should not request the reference data');
 globalThis.fetch=async ()=>new Response('damaged record');
 await assert.rejects(firstDay(data,firstDayRecord,()=>{}),/does not match/);
 console.log('PASS Redwire first day, cache misses and integrity checks,',states.length,'states in',
  Math.round(elapsed),'ms for the worker reading local bytes');
}finally{
 globalThis.fetch=fetchReal;
 delete globalThis.self;
}
