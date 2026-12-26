import assert from 'node:assert/strict';
import {plants} from './dist/orbital-plants.js';
import {study,evaluate,june,reflex} from './dist/orbital-study.js';
import {sizeDesign} from './dist/design.js';
import {designIdentity} from './dist/design-contract.js';
import {buildReferenceDesign} from './dist/reference-configurations.js';
import {getReferenceCenter} from './dist/reference-centers.js';
import {deploymentLayout,leafPose} from './dist/deployment.js';
import {energySolarDelivery,energyRuntime} from './dist/energy-system.js';

const close=(a,b,tol=1e-7)=>assert(Math.abs(a-b)<tol,a+' vs '+b);
const sum=(rows,f)=>rows.reduce((a,x)=>a+f(x),0);
const [a,b]=plants,initial=JSON.stringify(plants);
assert.deepEqual(plants.map(p=>p.id),[june,reflex]);
assert.deepEqual(a.reported,{massKg:2000,generationPowerKW:100,deployedSpanM:100});
assert.deepEqual(b.reported,{statedPowerKW:250});
assert.equal(a.architectureFamilyId,'orbital-rack');
assert.equal(b.architectureFamilyId,'orbital-reflex');
assert(!a.sources.some(x=>x.url.includes('reflexaerospace')));
assert(!b.sources.some(x=>x.url===a.sources[0].url));
assert.equal(a.trial.boxOnly.mm,21);
assert.equal(a.trial.boxOnly.flags,2);
assert.equal(a.trial.mm,199);
assert(a.trial.affected.length===2&&a.trial.affected.every(x=>!x.hits&&x.chordMarginM>0));
assert.equal(b.trial.mm,0);
assert(a.installation.minimum.gapM<0&&b.installation.minimum.gapM>.02);
assert(a.launch.fit&&!b.launch.fit&&b.launch.cargoAccess.hullMarginM<0);
assert.deepEqual(plants.map(p=>p.routing.sections),[104,527]);
assert.deepEqual(plants.map(p=>p.fluid.issues.length),[9,12]);
assert.deepEqual(plants.map(p=>p.routing.probes.length),[44,0]);
assert.deepEqual(plants.map(p=>p.routing.rows.filter(x=>x.hits).length),[2,0]);
assert(a.routing.probes.every(x=>x.lengthChangeM<1e-6&&x.minRadiusM>=x.requiredRadiusM&&x.strokeM===.045));

for(const p of plants){
 const h=sizeDesign(buildReferenceDesign(p.id)),identity=designIdentity(h);
 assert.equal(identity.vehicleId,p.vehicle);
 assert.equal(p.vehicle,p===a?'VEH-88B39F8F':'VEH-BFE78069');
 assert(identity.integrity.ok);
 assert.deepEqual(p.sources.map(x=>x.url),getReferenceCenter(p.id).sources.map(x=>x.url));
 for(const k of ['wetKg','launchKg','itKw','idleKw','solarM2','radiatorM2','trays','batteryKWh'])close(p[k],h[k]);
 close(sum(p.equipment,x=>x.extendedMassKg)+p.totals.growthKg,p.launchKg);
 close(p.totals.hardwareKg+p.totals.growthKg+p.totals.consumablesKg,p.wetKg);
 close(p.wingWidthM*p.wingLengthM*2,p.solarM2);
 close(p.radiatorWidthM*p.radiatorLengthM*2,p.radiatorM2);
 assert.equal(p.rack.slots.length,p.trays);
 assert.equal(new Set(p.rack.slots.map(x=>[x.bay,x.column,x.row].join('/'))).size,p.trays);
 for(const x of p.rack.slots){
  for(const id of [x.feed,x.data]){
   const link=p.routing.rows.find(v=>v.id===id);
   assert.equal(link.toBoxId,'compute-'+x.tray);
   assert(link.cutLengthM>=link.chordM);
  }
  assert(x.currentA<=p.energySystem.electrical.payload.feedRatingA);
 }
 assert.equal(sum(p.routing.rows,x=>x.sections),p.routing.sections);
 assert.equal(p.routing.sections*2,p.routing.interfaces);
 const last=p.fluid.poses.at(-1);
 assert.equal(last.sectionIssues,p.fluid.issues.length);
 assert(last.ready&&last.locked&&!p.fluid.poses[0].ready);
 close(sum(p.fluid.circuits,x=>x.lengthM),last.lengthM);
 const layout=deploymentLayout(p),full=deploymentLayout(h);
 for(const v of p.fluid.poses){
  assert(v.maxEndpointM<1e-5&&!v.renderFlags&&v.paths===last.paths);
  for(const [i,d] of layout.descriptors.entries()){
   const q=leafPose(layout,d,v.fraction,0),r=leafPose(full,full.descriptors[i],v.fraction,0);
   for(const k of ['x','y','z'])close(q[k],r[k]);
  }
 }
 const model=study(p),base=model.baseline;
 assert.equal(model.trials.length,p===a?1:3);
 assert.equal(model.sweep.at(-1).peakITKW,250);
 const {electrical:e,thermal:t,coldControl:c}=h.energySystem;
 const hotel=e.peakServiceKW-t.pumpNominalKW-c.totalHeaterKW-c.controlKW;
 const native=energyRuntime(h,{itKW:p.itKw,loadKW:p.itKw+hotel,loopK:300,radiatorK:300});
 close(native.busLoadKW,base.result.peakBusKW);
 for(const arg of [{},{age:5,beta:0},{duty:.1},{duty:1},{faces:1},{mode:'custom',target:250}]){
  const {result:x,environment:v,ceilingKW,settings:s}=evaluate(p,arg);
  const o=v.orbit,d=p.input;
  close(x.meanITKW,s.duty*x.peakITKW+(1-s.duty)*p.idleKw);
  close(x.busKW,x.meanITKW+x.lossesKW+x.auxKW);
  close(x.chargeKW*o.sunS*d.chargeEff,x.busKW*o.shadowS/d.dischargeEff,1e-6);
  close(x.heatKW,x.flowKgS*t.fluid.heatCapacityJkgK*t.designDeltaK/1000);
  close(x.heatKW,t.nominalFlowKgS*t.fluid.heatCapacityJkgK*x.riseK/1000);
  if(x.requiredKW<e.mppt.inputCapacityKW)close(energySolarDelivery(h,x.requiredKW).busKW,x.sunBusKW);
  assert.equal(x.limits.length===0,ceilingKW===x.peakITKW);
  if(ceilingKW!==null){
   const at=target=>evaluate(p,{...s,mode:'custom',target}).result.limits;
   assert(!at(ceilingKW).length);
   if(ceilingKW<x.peakITKW-.001)assert(at(ceilingKW+.001).length);
  }
 }
 if(process.argv.includes('--native')){
  const {extract,serialize}=await import('./scripts/build-orbital-study.mjs');
  assert(serialize(extract(p.id))===JSON.stringify(p),'Refresh the mounted interfaces for '+p.id);
 }
 console.log('PASS',p.id,p.vehicle,p.trays,'trays',p.fluid.poses.length,'poses',base.ceilingKW,'kW');
}
close(evaluate(a).ceilingKW,35);
close(evaluate(a).dutyLimit,1);
const duty=evaluate(b).dutyLimit;
close(duty,.13294746,1e-6);
assert(!evaluate(b,{duty}).result.limits.length);
assert(evaluate(b,{duty:duty+.0001}).result.limits.includes('Pump flow'));
assert.equal(evaluate(b,{mode:'array'}).dutyLimit,0);
assert.equal(evaluate(a,{mode:'custom',target:250}).dutyLimit,0);
close(evaluate(a,{beta:0,age:5}).ceilingKW,26.7054,.001);
close(evaluate(b).ceilingKW,78.21545,.001);
close(evaluate(b,{duty:1}).ceilingKW,70.3948,.001);
close(evaluate(b,{mode:'bus'}).result.peakBusKW,250);
close(evaluate(b,{mode:'array'}).environment.arrayKW,250);
assert.deepEqual(evaluate(b).result.limits,['Pump flow']);
assert(evaluate(b,{mode:'array'}).result.limits.includes('Solar input'));
assert(evaluate(a,{mode:'custom',target:250}).result.limits.includes('Tray feed'));
for(const bad of [{mode:'bus'},{mode:'array'},{duty:0},{age:6},{beta:91},{target:NaN},{faces:0},{span:100}])
 assert.throws(()=>evaluate(a,bad),RangeError);
assert.equal(JSON.stringify(plants),initial);
console.log('PASS independent power boundaries, heat, storage, service and unchanged schedules');
