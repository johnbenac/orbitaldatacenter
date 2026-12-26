import {deploymentLayout,mechanismPose} from './dist/deployment.js';
import assert from 'node:assert/strict';
import {referencePlant} from './dist/starcloud-installation.js';
import {plant as p} from './dist/starcloud-plant.js';
import {study,solve,evaluate,choices,trials,defaults} from './dist/starcloud-study.js';
import {energySolarDelivery} from './dist/energy-system.js';
import {buildReferenceDesign} from './dist/reference-configurations.js';
import {sizeDesign} from './dist/design.js';
import {referenceCenterOrder} from './dist/reference-centers.js';
import {designIdentity} from './dist/design-contract.js';

const close=(x,y,t=1e-6)=>assert(Math.abs(x-y)<t,x+' vs '+y);
const original=JSON.stringify(p);
const rebuilt=referencePlant();
// Compare the generated schedule, allowing platform roundoff in the motion solver.
function compare(a,b,path='plant'){
 if(typeof a==='number'){close(a,b,Math.max(1e-7,1e-9*Math.abs(a)));return;}
 if(a&&typeof a==='object'){
  assert.deepEqual(Object.keys(a),Object.keys(b),path);
  for(const k in a)compare(a[k],b[k],path+'.'+k);
 }else assert.equal(a,b,path);
}
compare(p,JSON.parse(JSON.stringify(rebuilt)));
const h=sizeDesign(buildReferenceDesign('starcloud-3'));
assert.equal(p.vehicle,'VEH-00F09834');
assert.equal(designIdentity(h).vehicleId,p.vehicle);
const ref=study(p),base=ref.baseline,lab=ref.trials.light;
const mass=id=>p.massLedger.find(x=>x.id===id).kg;
close(p.massLedger.reduce((n,x)=>n+x.kg,0),p.launchKg);
close(p.wetKg+mass('adapter'),p.launchKg);
close(p.dryKg+mass('fuel')+mass('oxidizer')+mass('pressurant'),p.wetKg);
assert.equal(p.massLedger.length,23);
close(base.capacity.kw,147.00884,.001);
close(base.goal.busKW,258.30055,.001);
close(base.goal.heatKW,269.06307,.001);
close(base.goal.flowRequiredKgS,7.08061,.001);
assert.deepEqual(base.goal.limits,['Coolant rise','Radiator']);
assert(!base.design.consistent&&lab.design.consistent&&!lab.stack.boundingFit&&!p.launch.fit);
assert(lab.goal.limits.includes('Radiator')&&lab.goal.radM2>p.radiatorM2);
assert(!solve(p,{...trials.light,technology:'retained'}).design.consistent);
assert(!solve(p,{...trials.light,pvKg:2.6,radKg:3.6}).design.consistent);
close(ref.trials.bus.goal.busKW,235);
close(ref.trials.array.environment.rawKW,235);
close(ref.trials.array.capacity.powerKW,203.47,.01);
close(ref.trials.burst.goal.itKW,(p.itKw+p.idleKw)/2);
assert(!ref.trials.burst.goal.limits.length);
assert.equal(solve(p,{tilt:90}).capacity.kw,0);
assert.equal(solve(p,{tilt:90}).design.wetKg,null);
assert.equal(base.angles.length,11);
assert(evaluate(p,trials.light).map.some(x=>x.consistent));
assert.equal(base.map.length,42);
assert.equal(p.arms.joints.length,14);
assert(base.stack.serviceDiameterM>p.stowedDiameterM&&p.stowedDiameterM>p.launch.maxDiameterM);
close(base.stack.panelM3,30.17);
close(base.stack.maxGaugeM*p.radiatorM2,base.stack.shareM3);
assert(base.stack.shareM3<base.stack.panelM3);
const poses=p.arms.poses,layout=deploymentLayout(p);
close(poses.at(-1).reachM,p.dimensions.fullSolarSpanM);
for(const x of poses){
 const {wings,banks}=mechanismPose(layout,x.fraction);
 const points=banks.flatMap(b=>[...b.panelRoots,b.tip]).concat(wings.map(w=>w.tip));
 const coords=points.map(a=>a[0]);
 close(x.reachM,Math.max(...coords)-Math.min(...coords));
 close(x.payoutM,wings[0].span);
 assert(x.payoutM<1e-6||x.flowReady);
 assert(x.payoutM<=p.wingLengthM+1e-6);
}
for(const j of p.arms.joints){
 assert(j.holds&&j.samples===poses.length&&j.minCableRadiusM>=.2025&&j.minHoseRadiusM>=.108);
 assert(j.minChordM>.27&&j.maxChordM<2.1&&j.wireErrorM<1e-7&&j.hoseVariationM<1e-6);
}
close(solve(p,{rigidity:250}).vibration.hz/base.vibration.hz,Math.sqrt(2.5));
close(solve(p,{frequency:'resonance'}).vibration.gain,1/(2*defaults.damping));
close(base.optical.meanDownMbps,h.serviceArchitecture.route.meanRelayDownMbps);
close(solve(p,{overlap:35}).optical.availability,.95);
close(solve(p,{overlap:35,terminals:1}).optical.availability,base.optical.availability);
assert.equal(solve(p,{request:25000}).optical.downMbps,8000);
for(const s of [{range:4500},{terminals:0},{frequency:'resonance',transfer:.1}]){
 const a=solve(p,s).optical;
 assert(a.failures.length&&a.meanDownMbps===0&&a.meanUpMbps===0);
}
for(const bad of [{beta:-3},{accel:NaN},{delta:0},{power:1},{technology:'custom'}])
 assert.throws(()=>solve(p,bad),RangeError);
let count=0;
for(const boundary of choices[0][2])
 for(const age of [0,5])for(const beta of [0,60,80])for(const tilt of [0,45,75,90])
  for(const faces of [1,2])for(const delta of [8,14])for(const technology of ['retained','stretch','frontier']){
   const r=solve(p,{age,beta,tilt,faces,delta,boundary,technology});
   const {goal:g,environment:b,capacity:c,design:m}=r;
   close(g.busKW,g.itKW+g.auxKW+g.lossesKW);
   close(g.meanRawKW,g.busKW+g.chargeKW+g.mpptHeatKW+g.arrayWireKW);
   close(g.sunHeatKW,g.busKW+g.mpptHeatKW+g.chargeKW*(1-p.input.chargeEff));
   close(g.chargeKW*b.orbit.sunS*p.input.chargeEff,g.withdrawKWh*3600);
   if(g.requiredKW<=384)close(energySolarDelivery(h,g.requiredKW).busKW,g.sunBusKW);
   if(g.radM2!=null)close(g.heatKW,g.radM2*(faces*b.epsilon*5.670374419e-8*g.designPanelK**4-b.absorbWm2)/1000,.00001);
   assert(c.kw<=c.powerKW+1e-5&&c.kw>=0&&c.kw<=235);
   if(m.wetKg!=null)close(m.wetKg,m.arrayKg+m.panelKg+m.otherDryKg+m.batteryKg+m.growthKg+m.consumablesKg);
   if(m.consistent){
    assert(m.wetKg<=2000&&g.riseK<=delta&&g.blockers.length===0);
    assert(g.requiredKW<=g.pvM2/p.solarM2*p.energySystem.electrical.bolArrayKW*b.generationFactor+.00001);
   }
   count++;
  }
assert.equal(count,1152);
assert.equal(JSON.stringify(p),original);
assert.equal(designIdentity(h).vehicleId,p.vehicle);
console.log('PASS Starcloud mass, energy, cooling, deployment, pointing, relay and '+count+' combinations');

if(process.argv.includes('--all')){
 const expected=['VEH-F9C2F1B8','VEH-00F09834','VEH-ACCF3946','VEH-BFE78069','VEH-88B39F8F','VEH-857A0E1E'];
 assert.equal(referenceCenterOrder.length,expected.length);
 for(const [i,id] of referenceCenterOrder.entries())for(const missionCase of ['source','common']){
  const installed=sizeDesign(buildReferenceDesign(id,{missionCase})),identity=designIdentity(installed);
  assert.equal(identity.vehicleId,expected[i]);
  assert(identity.integrity.ok);
  if(id==='starcloud-3'){
   close(installed.wetKg,p.wetKg);close(installed.launchKg,p.launchKg);
   close(installed.physicalArchitecture.dimensions.fullSolarSpanM,p.dimensions.fullSolarSpanM);
   close(installed.energySystem.thermal.nominalFlowKgS,p.energySystem.thermal.nominalFlowKgS);
  }
  console.log('PASS',id,missionCase,identity.vehicleId);
 }
}
