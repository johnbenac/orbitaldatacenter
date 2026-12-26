import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sizeDesign} from './dist/design.js';
import {designIdentity} from './dist/design-contract.js';
import {buildReferenceDesign} from './dist/reference-configurations.js';
import {referenceCenterOrder} from './dist/reference-centers.js';
import {createSimulation} from './dist/model.js';
import {firstDayRecord} from './dist/first-day-record.js';
import {decodeDay} from './dist/first-day-reader.js';
import {resourceClosure,reconcileWindow,missionBalances} from './dist/resource-closure.js';

const all=process.argv.includes('--all');
const unpacked=await decodeDay(readFileSync(new URL('./dist/'+firstDayRecord.asset,import.meta.url)));
const first=unpacked.maps.mainDays[0][1].stats;
const near=(x,y)=>assert(Math.abs(x-y)<1e-7,[x,y].join(' vs '));
const balanced=w=>assert.equal(w.status,'balanced',JSON.stringify(w.balances.filter(b=>b.status!=='balanced')));
const ids=['VEH-F9C2F1B8','VEH-00F09834','VEH-ACCF3946','VEH-BFE78069','VEH-88B39F8F','VEH-857A0E1E'];
for(const [i,id] of referenceCenterOrder.entries()){
 if(!all&&i)break;
 for(const missionCase of all?['source','common']:['source']){
  const h=sizeDesign(buildReferenceDesign(id,{missionCase})),before=JSON.stringify(h.input);
  const s=all?createSimulation(h).auditStep(undefined,7300).stats:first;
  const q=resourceClosure(h,s),w=q.window,[bol,eol]=q.life;
  assert.equal(q.vehicleId,ids[i]);
  assert.equal(q.vehicleId,designIdentity(h).vehicleId);
  assert.equal(JSON.stringify(h.input),before);
  balanced(w);
  assert(w.balances.length>=21&&w.activeS>0&&s.energyKWh.it>0);
  assert.equal(w.shortfalls,w.limits.filter(x=>x.status==='shortfall').length);
  assert.equal(bol.years,0);
  assert.equal(eol.years,h.input.missionYears);
  assert.equal(bol.basis,eol.basis);
  assert(eol.rows[0].available<=bol.rows[0].available+1e-8);
  near(eol.rows[1].available,bol.rows[1].available*h.input.batteryRetention**h.input.missionYears);
  for(const item of [...bol.rows,...eol.rows]){
   assert.notEqual(item.status,'unassessed',item.name);
   near(item.margin,item.available-item.required);
  }
  console.log('PASS',id,missionCase,w.intervals,'intervals',w.balances.length,'accounts',w.shortfalls,'shortfalls');
 }
}
const h=sizeDesign(buildReferenceDesign()),base=reconcileWindow(h,first);
balanced(base);
assert(base.limits.some(v=>v.name.includes('reboost')&&v.value>38));
assert(resourceClosure(h,first).life[1].rows.some(v=>v.status==='shortfall'));
assert.equal(reconcileWindow(h,{}).status,'unassessed');
const counterFault=reconcileWindow(h,{...first,unmetKWh:first.unmetKWh+1});
assert(counterFault.limits.some(l=>l.name.includes('disagreement')&&l.status==='shortfall'));
const textScreen=resourceClosure(h,first).life[0];
near(textScreen.rows.find(r=>r.name==='Decode throughput').required,h.input.requiredTps);
function corrupt(id,edit,status='mismatch'){
 const copy=structuredClone(first);edit(copy);
 assert.equal(reconcileWindow(h,copy).balances.find(b=>b.id===id).status,status,id);
 return copy;
}
const wrong=corrupt('loads',s=>s.energyKWh.joints+=s.flows.driveKWh);
corrupt('array',s=>s.flows.feederKWh=0);
corrupt('loads',s=>delete s.energyKWh.terminal,'unassessed');
corrupt('battery',s=>s.totals.end.batteryKWh+=.1);
corrupt('net',s=>s.flows.signalKWh+=.1);
corrupt('radiator',s=>s.totals.end.radiatorK+=.2);
corrupt('writes',s=>s.aiCheckpointWriteGB+=3);
corrupt('recorder',s=>s.deliveredGB+=s.generatedGB);
corrupt('work',s=>s.aiInputConsumedGB+=.01);
corrupt('commands',s=>s.uploadedGB+=.1);
corrupt('thrust',s=>s.propellantUsedKg+=.2);
corrupt('drag',s=>s.flows.reboostNs+=4);
corrupt('bus',s=>{s.flows.clipped=true;s.energyKWh.charge+=1},'review');
assert.equal(missionBalances(h,{dayStats:[wrong]}).imbalanced,1);
assert(missionBalances(h,{dayStats:[first,first]}).discontinuities>0);
assert.equal(missionBalances(h,null),null);
if(all){
 for(const mode of ['diagnostic','starved']){
  const input=buildReferenceDesign(),sim=createSimulation(sizeDesign({...input,...(mode==='diagnostic'?
   {thermalMode:'applied',appliedHeatKw:6}:{solarM2:5,batteryKWh:1,socInitial:input.socMin})}));
  const s=sim.auditStep(undefined,7300).stats,r=resourceClosure(sim.hardware,s);
  balanced(r.window);
  if(mode==='diagnostic')assert.match(r.notes[0],/Diagnostic/);
  else assert(s.unmetKWh>1&&r.window.limits.find(l=>l.name==='Unserved bus energy').status==='shortfall');
  console.log('PASS',mode,s.unmetKWh,'kWh unserved');
 }
}
console.log('PASS replay, injected accounting faults, missing evidence and continuity');
