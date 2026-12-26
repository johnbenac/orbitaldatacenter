import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {starBenchmark,evaluate,settings,orbitWindow,simulate,cycle} from './dist/starcatcher-benchmark.js';
import {starId,inspectInstallation,referenceInstallation} from './dist/starcatcher-audit.js';
import {installation} from './dist/starcatcher-installation.js';
import {referenceCenterOrder} from './dist/reference-centers.js';
import {buildReferenceDesign} from './dist/reference-configurations.js';
import {designIdentity} from './dist/design-contract.js';
import {sizeDesign} from './dist/design.js';
import {buildElectricalArchitecture} from './dist/electrical-architecture.js';
import {matchStarcatcherConstruction} from './dist/starcatcher-construction-cache.js';

const near=(a,b,t=1e-6)=>assert(Number.isFinite(a)&&Math.abs(a-b)<t,`${a} differs from ${b}`);
const start=performance.now(),inst=referenceInstallation(),b=starBenchmark(inst),initial=JSON.stringify(b);
const {nominal:h,audit:a,baseline:r,source:source}=b;
function verifySnapshot(actual,saved){
 if(typeof actual==='number')return near(actual,saved,Math.max(1e-8,1e-9*Math.abs(actual)));
 if(actual==null||typeof actual!=='object')return assert.equal(actual,saved);
 assert.deepEqual(Object.keys(actual),Object.keys(saved));
 for(const key of Object.keys(actual))verifySnapshot(actual[key],saved[key]);
}
verifySnapshot(inst,installation);
near(starBenchmark(installation).baseline.savingKg,r.savingKg,.0001);
assert.equal(h.vehicle,'VEH-857A0E1E');
assert.equal(a.status,'reconciled',JSON.stringify(a.warnings));
assert.equal(a.totals.cuts,537);assert.equal(a.assemblies.length,490);
assert.equal(a.thermal.length,16);assert.equal(a.allPipes,25);
near(a.totals.lengthM,2657.45096,.0001);near(a.totals.massKg,1059.3582,.0001);
near(a.feedLossKW,a.feed.reduce((x,y)=>x+y.amps**2*y.resistanceOhm,0)/1000);
near(a.driveKW,h.driveKW);near(a.loopKg,h.pumpKg+a.feederKg+a.jointKg);
near(a.coolantLedgerKg,a.loopKg+a.coldControlKg);
near(source.runtimeDeltaKW,0);near(source.replayKW,259.230178,.00001);
near(source.minCOP,5.06833,.0001);near(source.powerKW,source.allowedKW*(1+source.minCOP));
assert(source.unliftedKW>9&&source.minCOP>h.allocatedCOP);
near(r.active.therm.cop,.55*368.15/60);
near(r.fluid.ratio,.54350/.084608);assert(!r.fluid.ammoniaSubcritical);
assert(r.fluid.pumpKW>0&&r.fluid.rotaryFillKg>0&&r.fluid.suctionM3S>0);
near(r.orbit.shadowS,r.orbit.periodS*Math.asin(6378.137/6928.137)/Math.PI);
near(orbitWindow(550,90).shadowS,0);
assert(r.active.margins.coldKW<0&&r.active.margins.junctionK<0&&r.active.margins.motorKW<0);
assert(r.passive.areaM2>r.active.areaM2&&r.savingKg<0);
assert(r.passive.busKW<r.active.busKW);
assert(r.transient.complete&&r.transient.rechargeGapKWh>0&&r.transient.coldKWh>0);
assert.equal(cycle(settings,430,400).cop,null);
const finer=simulate(h,settings,r.orbit,r.active,1);
near(finer.peakColdC,r.transient.peakColdC,.02);
near(finer.finalSoc,r.transient.finalSoc,.001);
const loss=simulate({...h,packKWh:10},settings,r.orbit,r.active);
assert(loss.unservedKWh>0&&loss.firstShedS>0);near(loss.minSoc,h.socMin);
near(loss.electricalResidualKWh,0);near(loss.thermalResidualKWh,0);
const trip=evaluate(inst,{interruptS:300}).transient;
assert(!trip.complete&&trip.elapsedS<300);
near(trip.workKWh,0);near(trip.movedKWh,0);
const light=evaluate(inst,{coldC:70,beta:70,faces:1,load:.75,panelDensity:15,efficiency:.75});
assert(light.savingKg>0&&light.active.violations.includes('panelK'));
near(light.active.packKWh,0);near(light.transient.minSoc,h.socMax);
assert(evaluate(inst,{hotC:110}).fluid.ammoniaSubcritical);
assert(evaluate(inst,{approachK:0}).active.workKW<r.active.workKW);
assert(evaluate(inst,{efficiency:.75}).active.workKW<r.active.workKW);
assert(evaluate(inst,{solarFraction:.75}).active.solarM2>r.active.solarM2);
near(evaluate(inst,{passiveKg:300}).savingKg,r.savingKg+300);
for(const trial of [r,light,evaluate(inst,{hotC:180,coldC:70,efficiency:.35,approachK:10}),evaluate(inst,{interruptS:60})]){
 const {active:v,passive:u,transient:t,settings:s,orbit:o}=trial;
 near(v.workKW*v.therm.cop,v.coldKW);
 near(v.hotKW,v.coldKW+v.workKW);near(u.workKW,0);near(u.busKW,u.hotKW);
 near(v.busKW,v.itKW+h.serviceKW+v.lossesKW+v.workKW);
 near(v.areaM2*v.netFluxKWm2,v.busKW);near(v.itKW,u.itKW);
 near(v.packKWh*(h.socMax-h.socMin)*h.dischargeEff,v.eclipseKWh);
 near((v.generationKW-v.busKW)*o.sunS*h.chargeEff*h.dischargeEff,v.busKW*o.shadowS);
 near(trial.savingKg,u.massKg-v.massKg);
 if(trial.breakEvenKgM2!=null)near(trial.savingKg,(s.panelDensity-trial.breakEvenKgM2)*trial.areaSavedM2);
 near(t.electricalResidualKWh,0);near(t.thermalResidualKWh,0);
 assert(t.samples.every(f=>f.soc>=h.socMin-1e-8&&f.soc<=h.socMax+1e-8&&(!f.time||f.workKW<=h.driveKW+1e-7)));
 assert(trial.sweep.every((v,i,arr)=>!i||v.workKW>arr[i-1].workKW));
}
for(const bad of [{load:-1},{beta:91},{efficiency:1.2},{hotC:NaN},{unknown:1}]){
 assert.throws(()=>evaluate(inst,bad),RangeError);
}
assert.equal(JSON.stringify(b),initial);
console.log('PASS cycle, wiring, fluid, limits, mass crossover, eclipse, trip and energy balances in',Math.round(performance.now()-start),'ms');
if(process.argv.includes('--all')){
 const ids=['VEH-F9C2F1B8','VEH-00F09834','VEH-ACCF3946','VEH-BFE78069','VEH-88B39F8F','VEH-857A0E1E'];
 for(const [i,id] of referenceCenterOrder.entries())for(const missionCase of ['source','common']){
  const vehicle=sizeDesign(buildReferenceDesign(id,{missionCase})),identity=designIdentity(vehicle);
  assert.equal(identity.vehicleId,ids[i]);assert(identity.integrity.ok);
  if(id===starId){
   const graph=buildElectricalArchitecture(vehicle),data=matchStarcatcherConstruction(vehicle,graph);
   const audit=inspectInstallation(vehicle,graph,data);
   assert.equal(audit.status,'reconciled');
   near(audit.totals.massKg,a.totals.massKg);
   const cut={...data,electrical:data.electrical.slice(1)};
   assert.equal(inspectInstallation(vehicle,graph,cut).status,'discrepancy');
   const pipe={...data,fluid:data.fluid.map((v,i)=>i?v:{...v,to:[1,2,3]})};
   assert.equal(inspectInstallation(vehicle,graph,pipe).status,'discrepancy');
  }
  assert.equal(designIdentity(vehicle).vehicleId,ids[i]);console.log('PASS',id,missionCase,identity.vehicleId);
 }
 const page=readFileSync('dist/index.html','utf8');
 assert(!page.includes('modulepreload" href="./starcatcher-benchmark'));
}
