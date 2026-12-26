// Run in its own process. Check comparison recipes before opening the source
// spacecraft so a remembered route cannot hide a cold-start inventory loss.
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {applyPreset,sizeDesign} from './dist/design.js';
import {referenceCenterOrder} from './dist/reference-centers.js';
import {buildReferenceDesign} from './dist/reference-configurations.js';
import {designIdentity,classifyChanges} from './dist/design-contract.js';
import {missionPreset,parsePreset} from './dist/mission-presets.js';
import {buildEquipmentList} from './dist/equipment-list.js';
import {componentMassProperties} from './dist/component-stations.js';
import {buildElectricalArchitecture,installedElectricalLayoutKey,reconcileInstalledElectricalRouting} from './dist/electrical-architecture.js';

const near=(a,b,why)=>assert.ok(Math.abs(a-b)<1e-7,`${why}: ${a} vs ${b}`);
const sum=(rows,key)=>rows.reduce((s,r)=>s+r[key],0);
const unique=(rows,key,label)=>assert.equal(new Set(rows.map(r=>r[key])).size,rows.length,label);
const same=(a,b,label)=>assert.ok(isDeepStrictEqual(a,b),label);
const savedInput=h=>parsePreset(JSON.stringify(missionPreset({name:'Mission comparison',design:h.input}))).design;
const ids=['vehicleId','missionCaseId','operationsId','missionId','analysisId'];
const native=new Set(['redwire-8kw','star-catcher-self-powered']);

function inspect(h,label){
 assert.deepEqual(h.errors,[],label);
 const identity=designIdentity(h),g=buildElectricalArchitecture(h),mel=buildEquipmentList(h);
 const {integrity}=identity;
 assert.equal(integrity.ok,true,label+' '+JSON.stringify(integrity.issues));
 for(const key of ids)assert.ok(identity[key],label+' missing '+key);
 unique(h.massLedger,'id',label+' ledger IDs');
 unique(mel.rows,'wbs',label+' equipment IDs');
 near(mel.totals.hardwareKg,integrity.basicDryKg,label+' hardware');
 near(sum(h.massLedger,'kg'),h.launchKg,label+' launch ledger');
 for(const key of ['dryKg','wetKg','launchKg']){
  near(integrity[key],h[key],label+' configuration '+key);
  near(mel.totals[key],h[key],label+' equipment '+key);
 }
 near(h.wetKg,h.dryKg+h.propellantKg+h.pressurantKg,label+' loaded spacecraft');
 near(h.launchKg,h.wetKg+h.input.adapterKg,label+' adapter');
 const stowed=componentMassProperties(h,h.propellantKg,0,true),deployed=componentMassProperties(h);
 near(stowed.massKg,h.launchKg,label+' stowed stack');
 near(deployed.massKg,h.wetKg,label+' separated spacecraft');
 for(const row of h.massLedger.filter(r=>r.group!=='Margin')){
  near(sum(mel.rows.filter(r=>r.ledgerId===row.id),'extendedMassKg'),row.kg,label+' ledger '+row.id);
 }
 for(const row of mel.rows){
  near(row.quantity*row.unitMassKg,row.extendedMassKg,label+' quantity '+row.wbs);
  near(sum(stowed.rows.filter(r=>r.wbs===row.wbs),'massKg'),row.extendedMassKg,label+' station '+row.wbs);
 }

 const a=h.installedHarnessAccounting,cuts=h.input.installedHarnessTakeoff?.records;
 if(a){
  const external=g.harnessMassRecords.flatMap(r=>r.routeCuts);
  unique(external,'id',label+' physical cuts');
  assert.equal(external.length,g.totalPhysicalCableSections,label);
  assert.equal(integrity.cutCount,external.length,label);
  near(sum(external,'cutLengthM'),g.totalCableLengthM,label+' installed or estimated cuts');
  near(integrity.cableLengthM,g.totalCableLengthM,label+' configuration cut length');
  near(sum(mel.harnessEntries,'extendedMassKg'),a.totalMassKg,label+' harness mass with embedded leads');
  near(sum(mel.harnessEntries,'physicalCutLengthM'),a.totalCableLengthM,label+' harness length with embedded leads');
  if(h.intraArrayHarnessAllocation){
   const leads=h.intraArrayHarnessAllocation.records.flatMap(r=>r.routeCuts);
   assert.equal(integrity.allocatedCutCount,leads.length,label+' embedded leads');
   near(integrity.allocatedLengthM,sum(leads,'cutLengthM'),label+' embedded lead length');
  }
  if(cuts){
   assert.equal(a.status,'installed-route-mass-adopted',label);
   unique(cuts,'id',label+' saved route IDs');
   const lengths=new Map(external.map(r=>[r.id,r.cutLengthM]));
   const allowances=new Map(g.harnesses.map(r=>[r.id,r.terminationAllowanceM]));
   assert.equal(cuts.length,external.length,label);
   for(const r of cuts)near(lengths.get(r.id),r.lengthM+allowances.get(r.harnessId),label+' cut '+r.id);
  }else assert.equal(a.status,'model-estimate-adopted',label);
 }
 // Compare the numerical records independently of the identity digest.
 const installed={
  geometry:h.physicalArchitecture,stowed,deployed,ledger:h.massLedger,
  equipment:mel.rows.map(r=>[r.wbs,r.ledgerId,r.quantity,r.unit,r.extendedMassKg,r.dimensionsM]),
  electricalId:g.configurationId,layout:installedElectricalLayoutKey(g),cuts,cutLength:g.totalCableLengthM,
  harnesses:mel.harnessEntries,status:a?.status,fabric:h.serviceArchitecture.fabric,
  electrical:h.energySystem.electrical,thermal:h.energySystem.thermal,cold:h.energySystem.coldControl,
  massAllocations:h.energySystem.masses,contract:identity.installed
 };
 return {identity,installed};
}

function compare(base,h,changed,label){
 const actual=inspect(h,label);
 for(const key of ids){
  const expectedChange=changed.includes(key);
  assert.equal(actual.identity[key]!==base.identity[key],expectedChange,label+' '+key);
 }
 for(const [key,value] of Object.entries(base.installed))same(actual.installed[key],value,label+' changed '+key);
 return actual;
}

assert.equal(referenceCenterOrder.length,6);
const mission=['missionCaseId','missionId'];
for(const id of referenceCenterOrder){
 const common=sizeDesign(buildReferenceDesign(id,{missionCase:'common'}));
 const d=buildReferenceDesign(id),h=sizeDesign(d),base=inspect(h,id);
 if(id==='starmind-ai1'){
  // Chrome and Node geometry math can diverge by a few ulps. The nested
  // physical ID encodes those bits, even with identical hardware.
  const drift={...h,bodyWidthM:h.bodyWidthM+1e-13,physicalArchitecture:{...h.physicalArchitecture,physicalId:'alternate-math-library'}};
  assert.equal(designIdentity(drift).vehicleId,base.identity.vehicleId,'Derived geometry roundoff is portable');
  assert.notEqual(designIdentity({...drift,bodyWidthM:h.bodyWidthM+1e-6}).vehicleId,base.identity.vehicleId,'Real geometry changes are identified');
  const precise={...h,input:{...h.input,trayKg:h.input.trayKg+1e-12}};
  assert.notEqual(designIdentity(precise).vehicleId,base.identity.vehicleId,'Direct hardware inputs remain exact');
 }
 assert.equal(Boolean(base.installed.cuts),native.has(id),id+' source routing basis');
 compare(base,common,mission,id+' common mission');
 for(const [role,patch,changed] of [
  ['mission',{altitudeKm:d.altitudeKm+1},mission],
  ['mission',{missionYears:d.missionYears+1,yearsSupply:d.yearsSupply+1},mission],
  ['mission',{...applyPreset({},'workload','llama70'),requiredTps:d.requiredTps+100},mission],
  ['operations',{duty:.25,idleComputePolicy:'off',pumpStandbyPolicy:'follow'},['operationsId','missionId']],
  ['assumption',{computeEfficiency:d.computeEfficiency*.9},['analysisId']]
 ]){
  const input={...h.input,...patch};
  same(classifyChanges(h.input,input)[role].sort(),Object.keys(patch).filter(k=>patch[k]!==h.input[k]).sort(),id+' '+role+' classification');
  compare(base,sizeDesign(input),changed,id+' '+Object.keys(patch).join(', '));
 }
 compare(base,sizeDesign(savedInput(h)),[],id+' saved mission');
 // Commands can move a deployed assembly. Installed mass and shape stay fixed.
 const tilt=inspect(sizeDesign({...h.input,solarTiltDeg:21}),id+' tilt');
 assert.notEqual(tilt.identity.operationsId,base.identity.operationsId,id+' tilt command');
 assert.equal(tilt.identity.vehicleId,base.identity.vehicleId,id+' tilt hardware');
 for(const key of ['ledger','geometry','layout','cuts','electricalId']){
  same(tilt.installed[key],base.installed[key],id+' tilt changed '+key);
 }
 // Dry mass growth is a controlled allowance. Recalculate the budget only.
 const budget=inspect(sizeDesign({...h.input,structureMargin:.20}),id+' allowance');
 assert.equal(budget.identity.vehicleId,base.identity.vehicleId,id+' growth hardware');
 assert.notEqual(budget.identity.analysisId,base.identity.analysisId,id+' growth allowance');
 near(budget.identity.integrity.basicDryKg,base.identity.integrity.basicDryKg,id+' unchanged basic mass');
 near(budget.identity.integrity.dryKg,base.identity.integrity.basicDryKg*1.20,id+' revised dry budget');
 same(budget.installed.cuts,base.installed.cuts,id+' growth changed cuts');
 // A tray mass edit leaves the ports in place but is a genuine hardware change.
 const edited=sizeDesign({...h.input,trayKg:d.trayKg+1});
 assert.notEqual(designIdentity(edited).vehicleId,base.identity.vehicleId,id+' changed tray mass');
 assert.notEqual(edited.dryKg,h.dryKg,id+' changed hardware ledger');
 assert.equal(edited.input.installedHarnessTakeoff,undefined,id+' invalidated old cut inventory');
 console.log('PASS',id,base.identity.vehicleId,base.installed.status||'allocated harness budget');
}

// A saved installation can contain cut lengths other than the default
// inventory. Loading it must not affect another copy of the same study.
const stock=()=>sizeDesign(buildReferenceDesign('redwire-8kw'));
const original=inspect(stock(),'original'),custom=stock();
const fine=savedInput(stock());
fine.installedHarnessTakeoff.records[0].lengthM+=1e-12;
assert.notEqual(designIdentity(sizeDesign(fine)).vehicleId,original.identity.vehicleId,'Installed lengths retain their exact precision');
const records=custom.input.installedHarnessTakeoff.records.map((r,i)=>i?r:{...r,lengthM:r.lengthM+.05});
reconcileInstalledElectricalRouting(buildElectricalArchitecture(custom),records,{source:{kind:'configuration-test'}});
const refreshed=inspect(custom,'rerouted');
assert.notEqual(refreshed.identity.vehicleId,original.identity.vehicleId,'An installed cut change must revise vehicle identity');
compare(refreshed,sizeDesign({...savedInput(custom),altitudeKm:800}),mission,'saved custom routing in a new orbit');
compare(original,stock(),[],'fresh study after importing custom routing');
// A different physical inventory can have exactly the same total length and mass.
const swapped=savedInput(stock());
const [feed,returnLead]=swapped.installedHarnessTakeoff.records.filter(r=>r.harnessId==='P-SA-1');
[feed.lengthM,returnLead.lengthM]=[returnLead.lengthM,feed.lengthM];
const revised=inspect(sizeDesign(swapped),'exchanged solar leads');
near(revised.identity.integrity.dryKg,original.identity.integrity.dryKg,'same dry mass after lead exchange');
assert.notEqual(revised.identity.vehicleId,original.identity.vehicleId,'cut identity must distinguish equal-mass installations');
// Design key emitted by the previous release for the unedited Redwire recipe.
// Migration requires the exact original input and all cut IDs, even when the
// physical installation and the newer hardware-only key would still match.
const legacy=savedInput(custom);
legacy.installedHarnessTakeoff.designKey='sha256:6ea2f408795556f188e9e5c95e958234f466dfbdeb7c260020d60a0a1493cbc1';
const migrated=sizeDesign(legacy);
compare(refreshed,migrated,[],'legacy inventory migration');
assert.equal(migrated.input.installedHarnessTakeoff.designKey,custom.input.installedHarnessTakeoff.designKey);
compare(original,sizeDesign({...legacy,altitudeKm:800}),mission,'legacy inventory with different original input');
for(const mutate of [
 rows=>rows.pop(),
 rows=>{rows[1].id=rows[0].id;},
 rows=>{rows[0].harnessId='unrelated';},
 rows=>{rows[0].lengthM=-1;},
 rows=>{rows[0]=null;}
]){
 const corrupt=savedInput(custom);
 mutate(corrupt.installedHarnessTakeoff.records);
 compare(original,sizeDesign(corrupt),[],'malformed inventory fallback');
}
const damaged=stock();
damaged.massLedger.find(r=>r.id==='cables').kg+=1;
const audit=designIdentity(damaged).integrity;
assert.equal(audit.ok,false,'An inconsistent cable ledger must be reported');
assert.ok(audit.issues.length>0);
console.log('PASS saved installation isolation and ledger discrepancy detection');
