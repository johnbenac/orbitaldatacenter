// Independent reconstruction from installed route vertices and circuit endpoints.
// Keep the heavyweight construction tables off the main thread on benchmark visits.
import {buildReferenceDesign} from './reference-configurations.js';
import {sizeDesign} from './design.js';
import {designIdentity} from './design-contract.js';
import {buildElectricalArchitecture,connectorSelections} from './electrical-architecture.js';
import {matchStarcatcherConstruction} from './starcatcher-construction-cache.js';
import {energySolarDelivery,energyRuntime} from './energy-system.js';

const sum=a=>a.reduce((x,y)=>x+y,0);
const delta=(p,q)=>Math.hypot(...p.map((x,k)=>x-q[k]));
const close=(a,b,t=1e-6)=>Math.abs(a-b)<=t;
export const starId='star-catcher-self-powered';

export function inspectInstallation(h,g,construction){
 const warnings=[];
 let bendDeficitM=0;
 if(!construction)throw Error('The reference installation does not match the archived geometry.');
 function measure(routes){
  const map=new Map();
  for(const r of routes){
   if(map.has(r.id))warnings.push('Duplicate path '+r.id);
   const lengthM=sum(r.points.slice(1).map((v,i)=>delta(v,r.points[i])));
   const gapM=Math.max(delta(r.from,r.points[0]),delta(r.to,r.points.at(-1)));
   if(!(lengthM>0&&gapM<.0001))warnings.push('Endpoint or length discrepancy '+r.id);
   bendDeficitM=Math.max(bendDeficitM,r.bendRadiusM-r.minimumBendRadiusM);
   if(!(r.minimumBendRadiusM>=r.bendRadiusM-.00001))warnings.push('Bend allowance '+r.id);
   if(r.planningIssues?.length||r.routingPlan?.ok===false)warnings.push('Planner finding '+r.id);
   map.set(r.id,{id:r.id,lengthM,gapM,diameterM:r.radiusM*2});
  }
  return map;
 }
 const wire=measure(construction.electrical),pipe=measure(construction.fluid);
 const used=new Set(),totals={cuts:0,lengthM:0,lossW:0,massKg:0};
 const circuits=new Map(g.harnesses.map(r=>[r.id,r])),feed=[];
 const assemblies=g.harnessMassRecords.map(m=>{
  const c=circuits.get(m.harnessId),kind=connectorSelections[c.connectorTypeId];
  const power=c.kind==='power',single=c.connectorTypeId.startsWith('hv-single');
  if(m.routeCuts.length!==(single?2:1))warnings.push('Polarity count '+m.id);
  const cutM=sum(m.routeCuts.map(r=>{
   const w=wire.get(r.id);
   if(!w||used.has(r.id))warnings.push('Missing or repeated cut '+r.id);
   used.add(r.id);
   const length=(w?.lengthM||0)+c.terminationAllowanceM;
   if(!close(length,r.cutLengthM,.00004))warnings.push('Cut length '+r.id);
   totals.cuts++;return length;
  }));
  const conductorM=cutM*(single?1:2),area=c.wire?.areaMM2*1e-6;
  const resistance=power?2.1e-8*conductorM/area+(c.matedContactCount??4)*kind.contactResistanceBudgetOhm+(c.additionalRotaryResistanceOhm||0):0;
  const lossW=power?c.currentA**2*resistance:0;
  const perM=c.kind==='data'?(kind.cableMassKgPerM??.020):c.kind==='control'?.045:.0491;
  const massKg=c.estimatedConnectorKg+(power?conductorM*area*8960*1.4:cutM*perM);
  if(!close(massKg,m.totalMassKg,.0001)||!close(lossW,m.powerLossW,.0001))warnings.push('Material or loss mismatch '+m.id);
  totals.massKg+=massKg;totals.lossW+=lossW;totals.lengthM+=cutM;
  const row={id:m.id,cutM,massKg,lossW,resistanceOhm:resistance};
  if(c.id==='P-THERMAL')feed.push({...row,volts:c.voltageV,amps:c.currentA});
  return row;
 });
 for(const id of wire.keys())if(!used.has(id))warnings.push('Unclaimed path '+id);
 const account=h.installedHarnessAccounting;
 for(const [a,b,label] of [[totals.massKg,account.externalHarnessMassKg,'mass'],[totals.lengthM,account.externalCableLengthM,'length'],[totals.lossW,account.externalPowerLossW,'loss'],[totals.cuts,account.externalPhysicalCutCount,'count']])
  if(!close(a,b,.001))warnings.push('External harness total '+label);
 const e=h.energySystem.electrical,t=h.energySystem.thermal,hp=t.heatPump,u=t.rotaryFluidAccounting;
 const feedLossKW=sum(feed.map(f=>f.lossW))/1000;
 const driveKW=sum(feed.map(f=>f.volts*f.amps))/1000;
 if(!close(driveKW,hp.maxInputKW)||!close(driveKW+feedLossKW,e.heatPumpDrive.peakBranchKW))warnings.push('Motor branch accounting');
 const thermal=Array.from(pipe.values()).filter(r=>/^(Column |Loop |Heat-lift )/.test(r.id));
 const remaining=Array.from(pipe.values()).filter(r=>!thermal.includes(r));
 const groups=[['Cold branches',/^Column /,6],['Evaporator',/^Heat-lift /,2],['Hot trunks',/^Loop /,8]].map(([name,re,count])=>{
  const a=thermal.filter(r=>re.test(r.id));
  if(a.length!==count||a.filter(r=>/supply/.test(r.id)).length!==count/2)warnings.push('Pipe pair count '+name);
  return {name,count:a.length,lengthM:sum(a.map(r=>r.lengthM)),outerMM:a[0]?.diameterM*1000};
 });
 // Two return/supply legs per fold. Four rounded corners replace right angles.
 const banks=h.radiatorBankCount,folds=h.radiatorPanelsPerBank-1;
 const axes=banks*(4+2*folds),feederM=banks*folds*2*(2.98-4*.108*(2-Math.PI/2));
 const feederKg=Math.PI/4*(.036**2-.028**2)*feederM*8000;
 const volumeM3=Math.PI/4*.028**2*(axes+feederM);
 const jointKg=8*axes,loopKg=hp.massKg+feederKg+jointKg;
 const ledger=id=>h.massLedger.find(r=>r.id===id).kg;
 if(!close(u.axisCount,axes)||!close(u.externalFeederLengthM,feederM)||!close(u.internalFluidVolumeM3,volumeM3)||
  !close(u.externalFeederMetalKg,feederKg)||!close(loopKg,t.loopHardwareKg)||
  !close(loopKg+h.energySystem.coldControl.massKg,ledger('coolant')))warnings.push('Heat-pump or rotary hardware ledger');
 const thermalFeedKg=sum(assemblies.filter(m=>/^[CP]-THERMAL#/.test(m.id)).map(m=>m.massKg));
 return {bendDeficitM,totals,feed,feedLossKW,driveKW,thermalFeedKg,assemblies,groups,thermal,
  otherPipes:remaining.length,allPipes:pipe.size,warnings,banks,axes,feederM,feederKg,jointKg,volumeM3,loopKg,
  coolantLedgerKg:ledger('coolant'),coldControlKg:h.energySystem.coldControl.massKg,fluidKg:t.fluidKg,
  wireAreaMM2:circuits.get('P-THERMAL').wire.areaMM2,aggregateGaugeMM2:e.harness.heatPump.areaMM2,
  status:warnings.length?'discrepancy':'reconciled',
  scope:'External circuit cuts, power losses at assigned individual currents, route endpoints and archived bend radii. Numerical comparisons allow 0.1 mm endpoint error and 0.01 mm bend rounding. Includes propulsion paths in the geometry count only. Installation support, deployment motion, interference under load, supplier ratings and pressure qualification remain separate checks.'};
}

let retained;
export function referenceInstallation(){
 if(retained)return retained;
 const h=sizeDesign(buildReferenceDesign(starId)),d=h.input,system=h.energySystem,e=system.electrical,t=system.thermal;
 const graph=buildElectricalArchitecture(h),audit=inspectInstallation(h,graph,matchStarcatcherConstruction(h,graph));
 const hp=t.heatPump,ledger=id=>h.massLedger.find(r=>r.id===id).kg;
 const wire=(id,v)=>{
  const w=e.harness[id];
  return {kwLossFactor:1000*w.resistanceOhm/(w.count*v*v),ratingKW:w.count*w.currentRatingA*v/1000};
 };
 const serviceKW=e.peakServiceKW+system.coldControl.controlKW;
 const supplied=energyRuntime(h,{itKW:h.itKw,loadKW:h.itKw+e.peakServiceKW,loopK:hp.coldK,radiatorK:hp.hotK});
 const nominal={vehicle:designIdentity(h).vehicleId,itKW:h.itKw,serviceKW,altitudeKm:d.altitudeKm,
  driveKW:hp.maxInputKW,coldKW:hp.coldCapacityKW,pumpKg:hp.massKg,allocatedCOP:hp.cop,
  runtimeKW:supplied.busLoadKW,runtimeRemovalKW:supplied.heatPumpColdRemovalKW,
  driveEfficiency:e.heatPumpDrive.efficiency,driveLimitKW:e.heatPumpDrive.capacityKW,quiescentKW:e.quiescentKW,
  payloadEfficiency:e.payload.efficiency,serviceEfficiency:e.service.efficiency,
  primary:wire('primary',e.family.primaryV),motor:wire('heatPump',e.family.primaryV),
  payload:wire('payload',e.payload.voltageV),service:wire('service',e.service.voltageV),
  distributionKW:e.distribution.capacityKW,chargeKW:e.battery.chargeBusLimitKW,dischargeKW:e.battery.dischargeBusLimitKW,
  pvM2:h.solarM2,pvKg:ledger('array'),solarKW:energySolarDelivery(h,e.bolArrayKW).busKW,
  packKWh:h.batteryKWh,packKg:ledger('battery'),socMin:d.socMin,socMax:d.socMax,
  chargeEff:d.chargeEff,dischargeEff:d.dischargeEff,emissivity:d.emissivity,
  panelM2:h.radiatorM2,panelKg:ledger('radiator'),radKgM2:d.radKgM2,dryKg:h.dryKg,launchKg:h.launchKg,
  trayCount:h.trays,contactKPerKW:t.coldPlateResistanceKPerKWPerTray+t.junctionToColdPlateKPerKWPerTray,
  junctionLimitK:d.junctionLimitK,radiatorLimitK:d.radiatorOpMaxK,radiatorSurvivalK:d.radiatorSurvivalMaxK,
  hotKJK:t.radiatorCapacityKJK,coldKJK:t.loopHardwareCapacityKJK+.75*(ledger('compute')+ledger('host'))};
 return retained={nominal,audit};
}
