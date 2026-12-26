import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {plant} from './dist/starmind-plant.js';
import {referencePlant,auditRoutes} from './dist/starmind-installation.js';
import {evaluate,trials,study,actionFor} from './dist/starmind-study.js';
import {designIdentity} from './dist/design-contract.js';
import {buildReferenceDesign} from './dist/reference-configurations.js';
import {referenceCenterOrder} from './dist/reference-centers.js';
import {sizeDesign} from './dist/design.js';
import {buildElectricalArchitecture} from './dist/electrical-architecture.js';
import {matchStarmindConstruction} from './dist/starmind-construction-cache.js';

const close=(x,y,t=1e-6)=>assert(Number.isFinite(x)&&Math.abs(x-y)<t,x+' ≠ '+y);
const source=referencePlant();
const saved=JSON.stringify(plant);
function verify(v,s){
 if(typeof v==='number')return close(v,s,Math.max(1e-8,Math.abs(v)*1e-9));
 if(v===null||typeof v!=='object')return assert.equal(v,s);
 assert.deepEqual(Object.keys(v),Object.keys(s));
 for(const k in v)verify(v[k],s[k]);
}
verify(source,plant);
const {audit:a,rack,power:e}=plant;
assert.equal(plant.vehicle,'VEH-ACCF3946');
assert.equal(a.assemblies,470);
assert.equal(a.wireCount,496);
assert.equal(a.pipeCount,25);
assert.equal(a.rows.filter(x=>x.reason&&x.group!=='Fluid').length,284);
assert.equal(a.rows.filter(x=>x.service).length,128);
assert.equal(a.rows.filter(x=>x.bendMM).length,112);
assert.equal(a.rows.filter(x=>x.clearanceMM<0).length,17);
assert.equal(a.rows.filter(x=>actionFor(x)==='fluid').length,2);
assert.equal(actionFor(a.rows.find(x=>x.id==='P-SA-1/2')),'retained');
assert(a.rows.filter(x=>x.group==='payload').every(x=>!x.reason&&x.service&&Math.abs(x.deltaM)<1e-6));
assert.equal(new Set(rack.trays.map(t=>[t.bay,t.column,t.row].join('-'))).size,128);
assert.equal(rack.links,144);
const {baseline:r}=study(plant),b=r.conditions;
close(b.flow,plant.cooling.nominalFlowKgS*2);
close(b.transferKW,85.986268615);
close(b.ua,2*plant.cooling.nominalConductanceKWK);
close(b.loop.path.totalPa,plant.cooling.pump.operatingHeadPa,.0001);
close(b.sunKW,200.97490166);
close(r.target.supply.itKW,175);
close(r.peak.supply.itKW,250);
assert(r.target.orbit.demandKW<b.sunKW&&r.target.ladder.requiredFlow>b.flow);
assert(!r.averageMet&&r.peakAvailable);
assert(r.peak.supply.pump.amps>rack.drives[0].allocatedA&&r.peak.supply.pump.ratio<1);
close(r.continuousKW,71.66154,.001);
close(r.ceiling.orbit.heatKW,b.transferKW);
close(r.pulse.excessKW*r.pulse.pulseS,r.pulse.bufferKJ);
close(r.pulse.requiredDuty,.6383313331);
assert(r.pulse.duty<r.pulse.requiredDuty&&r.pulse.pulseS<50);
assert.equal(r.sweep.length,8);
close(r.activeTrays/128,(r.continuousKW-plant.idleKW)/(plant.activeKW-plant.idleKW));
close(r.computeTflops,plant.fullTflops*r.activeTrays/128);
assert.equal(r.map.length,30);
assert.equal(r.map.filter(x=>x.averageMet).length,3);
assert(r.map.every(x=>x.averageMet===(x.bore===56&&x.panels>=2)));
const face=evaluate(plant,trials.faces),lost=evaluate(plant,trials.failure),hot=evaluate(plant,trials.revision);
close(face.conditions.emittingM2,160);
close(face.continuousKW,48.059838,.001);
close(face.ceiling.ladder.returnK,315);
assert(face.ceiling.ladder.vaporPa<plant.cooling.fluid.inletPressurePa);
close(lost.conditions.transferKW,b.transferKW/2);
assert.equal(lost.live,64);
assert(!lost.target&&!lost.averageMet&&!lost.peakAvailable);
close(evaluate(plant,{state:'standby'}).continuousKW,r.continuousKW);
assert(hot.averageMet&&hot.pulse.meetsAverage&&hot.structure.fits===false);
assert.equal(hot.binding[0],'Solar energy');
assert(!evaluate(plant,{bore:56}).averageMet);
assert(!evaluate(plant,{panels:2}).averageMet);
const dark=evaluate(plant,trials.shadow);
assert(dark.conditions.sunKW<b.sunKW&&dark.target.orbit.limits.includes('Solar energy'));
assert(dark.conditions.orbit.shadowS>2000);
const cold=evaluate(plant,{area:'total',state:'lostA',view:.5,years:5,beta:0});
assert.equal(cold.ceiling,null);assert.equal(cold.pulse.meanKW,0);
assert.equal(evaluate(plant,{spines:4}).pulse.pulseS,0);
close(r.structure.heightExcessM,6.47);
assert(r.structure.massMarginKg>0&&!r.structure.fits&&plant.geometry.fairing.radialClearanceM<0);
close(evaluate(plant,{acceleration:.1}).structure.wingMomentNm,10*r.structure.wingMomentNm);
for(const bad of [{bore:0},{beta:NaN},{area:'bad'},{a:0}])assert.throws(()=>evaluate(plant,bad),RangeError);
function balance(run){
 for(const x of [run.idle,run.target,run.ceiling,run.peak].filter(Boolean)){
  const {supply:s,orbit:o}=x,b=run.conditions;
  close(s.busKW,s.itKW+s.pumpKW+e.auxiliaryKW+s.wireKW+s.converterKW);
  close(o.rechargeKW*e.chargeEff*b.orbit.sunS/3600,o.eclipseKWh);
  close(o.eclipseKWh*3600*e.dischargeEff,s.busKW*b.orbit.shadowS);
  if(x===run.ceiling){
   assert(!x.limits.length);
   assert(o.heatKW<=x.ladder.coolingKW+1e-6&&o.demandKW<=b.sunKW+1e-6);
   assert(x.ladder.returnK<=b.returnMaxK+1e-6&&x.ladder.riseK<=8.000001);
  }
 }
}
for(const s of Object.values(trials))balance(evaluate(plant,s));
assert.equal(JSON.stringify(plant),saved);
assert(!readFileSync('dist/index.html','utf8').includes('modulepreload" href="./starmind-study'));
console.log('PASS AI1 route dispositions, tray feeds, pump and orbit limits, peak duty, area, stowage and failures');
if(process.argv.includes('--all')){
 const ids=['VEH-F9C2F1B8','VEH-00F09834','VEH-ACCF3946','VEH-BFE78069','VEH-88B39F8F','VEH-857A0E1E'];
 for(const [i,id] of referenceCenterOrder.entries())for(const missionCase of ['source','common']){
  const h=sizeDesign(buildReferenceDesign(id,{missionCase})),identity=designIdentity(h);
  assert.equal(identity.vehicleId,ids[i]);assert(identity.integrity.ok);
  if(id==='starmind-ai1'){
   const g=buildElectricalArchitecture(h),c=matchStarmindConstruction(h,g);
   verify(auditRoutes(g,c),a);
   assert.throws(()=>auditRoutes(g,{...c,electrical:c.electrical.slice(1)}),/Missing electrical cut/);
   assert.throws(()=>auditRoutes(g,{...c,fluid:c.fluid.map((v,i)=>i?v:{...v,to:[0,0,0]})}),/Path mismatch/);
   assert.equal(designIdentity(h).vehicleId,ids[i]);
  }
  console.log('PASS',id,missionCase,identity.vehicleId);
 }
 let count=0;
 for(const beta of [0,60,75])for(const state of ['both','standby','lostA','lostB'])
  for(const area of ['total','planform'])for(const years of [0,5])for(const view of [0,.25,.5])
   for(const bore of [28,42,56])for(const panels of [1,2]){
    balance(evaluate(plant,{beta,state,area,years,view,bore,panels}));count++;
   }
 console.log('PASS',count,'operating combinations');
}
