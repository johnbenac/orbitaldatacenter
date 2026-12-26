import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {redwireBenchmark,trial,runPoint,orbitPoint,installedStudy,installedInputs} from './dist/redwire-benchmark.js';
import {referenceCenterOrder} from './dist/reference-centers.js';
import {buildReferenceDesign,assessReferenceDesign} from './dist/reference-configurations.js';
import {designIdentity} from './dist/design-contract.js';
import {sizeDesign} from './dist/design.js';

const near=(a,b,tol=1e-5)=>assert(Math.abs(a-b)<tol,`${a} vs ${b}`);
const sum=arr=>arr.reduce((a,b)=>a+b,0);
const b=redwireBenchmark(),initial=JSON.stringify(b);
assert.deepEqual(b.comparison.map(r=>[r.payloadKW,r.sourceMaximumC]),[[8,48],[10,66]]);
function verify(r){
 assert.equal(r.status,'solved');
 const {pitchM:dx,fields,inputs:p}=r;
 assert(r.residualNormW<1e-6);
 near(r.residualW,0);near(r.pipeResidualW,0);
 near(sum(fields.fluxWm2)*dx**2,r.heatW);
 near(sum(r.routes.map(a=>a.flowW)),r.heatW);
 assert(r.routes.every(a=>a.active?Math.abs(a.flowW)<=p.pipeCapacityW:a.flowW===0));
 near(r.peakC,r.uniformC+r.spreadingRiseK+r.contactRiseK);
 near(r.peakC,Math.max(...fields.interfaceC));
 near(r.differenceK,r.peakC-r.sourceC);
 for(const [i,c] of fields.interfaceC.entries())near(c-fields.spreaderC[i],fields.fluxWm2[i]/p.contactWm2K);
 const emitted=sum(fields.panelC.map((c,i)=>{
  const mid=j=>Math.abs((j+.5-r.grid/2)*dx)<.5;
  const area=dx**2*(mid(i%r.grid)&&mid(Math.floor(i/r.grid))?2-p.maskedFront:2);
  return .85*5.670374419e-8*area*(273.15+c)**4;
 }));
 near(emitted,r.heatW+r.busW+r.earthW+r.sunW+p.backgroundW,1e-4);
}
for(const [i,row] of b.baseline.points.entries()){
 verify(row);
 near(row.uniformC+row.heatKW/1.2,b.comparison[i].legacyLumpedC);
 assert(row.panel.spanK>5&&row.interface.spanK>1);
 assert(Math.abs(b.comparison[i].refinementDeltaK)<.3);
 assert(b.sensitivities.every(s=>Math.abs(s.points[i].residualW)<1e-4));
 const mirrored=row.fields.interfaceC.slice().reverse();
 row.fields.interfaceC.forEach((t,j)=>near(t,mirrored[j]));
 const contact=runPoint(row.heatKW,{contactWm2K:3000});
 assert(contact.peakC>row.peakC);
 near(contact.panel.meanC,row.panel.meanC);
 const shared=runPoint(row.heatKW,{busKW:2,maskedFront:1});
 verify(shared);assert(shared.peakC>row.peakC&&shared.busC>row.panel.meanC);
 near(shared.emittingM2,20.125);near(shared.remoteServiceKW,0);
}
const lost=trial({disabled:3});
verify(lost.points[0]);assert(lost.points[0].limitedPaths>0);
assert.equal(lost.points[1].status,'capacity');assert.equal(lost.points[1].peakC,null);
near(lost.points[1].shortfallW,1000);
assert.equal(runPoint(10,{disabled:2}).status,'capacity');
assert.equal(runPoint(8,{disabled:12}).fields,undefined);
for(const bad of [{busKW:2.1},{paths:13},{disabled:-1},{panelSheetWK:0},{contactWm2K:NaN},{meanEarthView:.7},{solarProjection:2},{concentration:-.1}])assert.throws(()=>runPoint(8,bad),RangeError);
near(orbitPoint(1500,90).sunW,0);near(orbitPoint(1500,90).eclipseS,0);
near(orbitPoint(1500,0).eclipseS,b.orbit.zeroBeta.periodS*Math.asin(6378.137/7878.137)/Math.PI);
near(orbitPoint(1500,-12).eclipseS,orbitPoint(1500,12).eclipseS);
assert.equal(b.orbit.source.eclipseDays,0);
assert(b.orbit.lower.eclipseDays>0&&b.orbit.common.eclipseDays>0);
assert(b.orbit.source.hottest.sunW>0);
assert.equal(JSON.stringify(b),initial);
console.log('PASS independent energy sums, mesh, contact, outage, service routing, orbit, immutable baseline');
if(process.argv.includes('--all')){
 const ids=['VEH-F9C2F1B8','VEH-00F09834','VEH-ACCF3946','VEH-BFE78069','VEH-88B39F8F','VEH-857A0E1E'];
 for(const [i,id] of referenceCenterOrder.entries())for(const missionCase of ['source','common']){
  const h=sizeDesign(buildReferenceDesign(id,{missionCase})),identity=designIdentity(h);
  const a=assessReferenceDesign(h);
  assert.equal(identity.vehicleId,ids[i]);assert(identity.integrity.ok);
  assert.equal(!!a.sourcePointComparison,id==='redwire-8kw');
  if(!i){
   near(h.itKw,8.028);near(h.radiatorGrossM2,3.25**2);
   near(h.radiatorM2,10.4475);
   const bridge=installedStudy(installedInputs(h));
   near(bridge.geometry.emittingM2,h.radiatorEmissionAreaM2);
   near(bridge.active.heatW,h.itKw*1000);
   near(bridge.active.residualW,0);
   assert(bridge.geometry.peakC>b.comparison[0].spatialPeakC);
   assert.equal(h.energySystem.thermal.passive.heatPipeCount,b.baseline.settings.paths);
   assert.equal(h.energySystem.thermal.passive.capacityKW*1000,b.baseline.points[0].capacityW);
   near(h.energySystem.thermal.passive.busConductanceKWK*1000,b.baseline.points[0].inputs.strapWK);
  }
  if(i)assert.equal(installedInputs(h),null);
  assert.equal(designIdentity(h).vehicleId,ids[i]);console.log('PASS',id,missionCase,identity.vehicleId);
 }
 for(const n of ['redwire-benchmark.js','redwire-benchmark-ui.js','redwire-benchmark-worker.js','passive-panel.js']){
  assert(!readFileSync('./dist/index.html','utf8').includes('modulepreload" href="./'+n));
 }
}
