import assert from 'node:assert/strict';
import {canvas} from './render-test-canvas.mjs';
import {buildReferenceDesign} from './dist/reference-configurations.js';
import {referenceCenterOrder} from './dist/reference-centers.js';
import {sizeDesign} from './dist/design.js';
import {buildEquipmentList} from './dist/equipment-list.js';
import {physicalClosure,physicalStates,joinAssembly,installationScreen} from './dist/physical-closure.js';
import {payloadFreeMET} from './dist/launch-effects-state.js';
globalThis.document={createElement:canvas};
const {screenAssembly}=await import('./dist/physical-assembly.js');
const near=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' vs '+b);
const all=process.argv.includes('--all');
const cases=[
 ['VEH-F9C2F1B8',2427.158020388173,62],['VEH-00F09834',23024.849087191695,null],
 ['VEH-ACCF3946',18173.070953594113,496],['VEH-BFE78069',25625.07012431523,null],
 ['VEH-88B39F8F',5305.25561970691,null],['VEH-857A0E1E',21103.419165570285,537]
];
for(const [index,id] of referenceCenterOrder.entries()){
 if(!all&&index)break;
 const [vehicle,launchKg,cuts]=cases[index];
 for(const missionCase of all?['source','common']:['source']){
  const h=sizeDesign(buildReferenceDesign(id,{missionCase}));
  const release=payloadFreeMET(h.input.launcher);
  const s={deployment:.73,t:release+300,propellantKg:h.propellantKg*.37,wingPitchDeg:12};
  const mel=buildEquipmentList(h,s),base=physicalClosure(h,s,mel);
  assert.equal(base.vehicleId,vehicle);assert.equal(base.integrity.cutCount,cuts);
  const geometry=screenAssembly(structuredClone(h),physicalStates(h,s));
  const report=joinAssembly(base,geometry);
  assert(report.balanced,JSON.stringify(report.findings.filter(c=>c.blocking).slice(0,3)));
  near(report.totals.launchKg,launchKg);
  const [stowed,released,half,deployed,empty,instant]=report.poses;
  assert(physicalStates(h,{t:release-.01}).at(-1).adapterAttached);
  assert(!physicalStates(h,{t:release}).at(-1).adapterAttached);
  near(stowed.massKg-released.massKg,report.totals.adapterKg);
  for(const p of [released,half,deployed])near(p.massKg,h.wetKg);
  assert.notDeepEqual(stowed.rows['02.01'].stationsM,deployed.rows['02.01'].stationsM);
  near(empty.massKg,h.dryKg+h.pressurantKg);near(instant.massKg,empty.massKg+s.propellantKg);
  near(instant.rows['09.01'].massKg,0);
  for(const p of report.poses){
   near(p.residualKg,0);
   for(const r of report.rows){
    assert(r.basis&&r.massBasis&&r.evidence&&p.rows[r.wbs].stationsM.length);
    if(r.classification==='Hardware')near(p.rows[r.wbs].massKg,r.kg*(1+h.input.structureMargin));
   }
  }
  const supports=report.mounts.packages.flatMap(m=>m.supports);
  assert(supports.length>0&&supports.some(s=>s.role==='restraint'));
  assert.equal(geometry.checks.filter(c=>c.test==='Support seat').length,supports.length);
  near(report.electrical.wingLeadKg,h.installedHarnessAccounting?.allocatedIntraArrayHarnessKg??0);
  assert(geometry.matches['01.01'].meshes>0&&geometry.matches['06.03'].meshes>0);
  assert(geometry.checks.length>60&&geometry.checks.every(c=>c.ok),JSON.stringify(geometry.checks.filter(c=>!c.ok).slice(0,2)));
  assert(geometry.sections.length>0&&geometry.sections.every(c=>c.lengthM>0&&!c.failedPoses.length));
  assert(report.installation.pairs>200&&report.electrical.interfaces>100);
  assert.equal(report.electrical.unsupported===0,!!cuts);
  if(id==='starmind-ai1')assert.deepEqual(geometry.alerts.map(a=>a.paths.length),[284,128,2]);
  if(id==='starcloud-3')assert(report.electrical.parents.some(p=>p.marginKg< -880));
  if(!index&&missionCase==='source'){
   // Corrupt only the test register. Neither coalesced ledger IDs nor totals
   // should hide an offsetting equipment error.
   const rows=mel.rows.map(r=>({...r}));
   rows[0].extendedMassKg+=1;rows[1].extendedMassKg-=1;
   assert(!physicalClosure(h,s,{...mel,rows}).balanced);
   assert(!physicalClosure(h,s,{...mel,rows:mel.rows.slice(1)}).balanced);
   assert(!physicalClosure(h,s,{...mel,rows:[...mel.rows,mel.rows[0]]}).balanced);
   assert.throws(()=>joinAssembly(base,{...geometry,vehicleId:'different'}));
   const broken=joinAssembly(base,{...geometry,checks:[{ok:false,wbs:'01.01',id:'missing tray'}]});
   assert(broken.balanced&&broken.findings.some(x=>x.area==='Placement'));
  }
  console.log(id,missionCase,report.rows.length,'accounts,',geometry.checks.length,'placement checks,',geometry.sections.length,'fluid paths,',report.findings.length,'open items');
 }
}
const box=(id,x,frame='body')=>({id,positionM:[x,0,0],dimensionsM:[1,1,1],frame});
const test=installationScreen([box('a',0),box('b',.9),box('c',1.903),box('d',0,'payload')],[{id:'fuel',x:-1,y:0,z:0,radiusM:.6}]);
assert.equal(test.pairs,6);assert.equal(test.findings.length,3);
near(test.minimum.gapM,-.1);near(test.findings.at(-1).gapM,.003);
console.log('Physical realization and mass closure checks passed.');
