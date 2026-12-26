import {ageProperties,G0,sizingEnvelope} from './design.js';
import {designIdentity} from './design-contract.js';

const finite=Number.isFinite;
const sum=values=>values.reduce((a,b)=>a+b,0);
const accountNames=['Electrical','Thermal','Data','Flight'];
const kwh='kWh';

// Terms carry physical signs. A negative flow is an outflow or an increase
// of stored inventory. A positive energy deficit is never a power source.
export function reconcileWindow(h,s){
 const f=s?.flows,v=s?.totals,a=f?.start,z=v?.end,c=f?.capacityKJK,e=s?.energyKWh;
 const balances=[],limits=[],indicators=[];
 const out={startS:a?.t,endS:z?.t,activeS:f?.seconds,intervals:f?.intervals,clipped:!!f?.clipped,
  firstCrossing:s?.firstCrossing??null,balances,limits,indicators,status:'unassessed'};
 if(!a||!z||!e||!c||!(f.seconds>0))return out;
 let area=accountNames[0];
 const d=h.input;
 function check(id,name,unit,terms){
  const values=Object.values(terms),valid=values.every(finite);
  const residual=valid?sum(values):null;
  // Numerical precision only. These tolerances never offset design margins.
  const tolerance=valid?1e-7+1e-9*sum(values.map(Math.abs)):null;
  const status=!valid?'unassessed':Math.abs(residual)<=tolerance?'balanced':f.clipped?'review':'mismatch';
  balances.push({id,area,name,unit,terms,residual,tolerance,status});
 }
 function limit(name,value,unit,timeS=null){
  limits.push({area,name,value,unit,timeS,status:!finite(value)?'unassessed':value>1e-7?'shortfall':'clear'});
 }
 function show(name,value,unit){indicators.push({area,name,value,unit});}
 check('array','Array to bus',kwh,{'Array potential':f.arrayKWh,'MPPT clipping':-f.clippingKWh,'Array feeder':-f.feederKWh,'Potential MPPT loss':-f.potentialMpptKWh,'Available bus':-e.solar});
 check('bus','Bus dispatch',kwh,{'Available solar':e.solar,Discharge:e.discharge,Served:-e.served,Charge:-e.charge,Curtailed:-e.curtailed});
 check('demand','Demand allocation',kwh,{Requested:e.requestedLoad,Served:-e.served,Unserved:-e.unserved});
 check('loads','Served loads',kwh,{Served:e.served,Compute:-e.it,Recorder:-e.storage,Terminal:-e.terminal,
  Auxiliary:-e.auxiliary,Joints:-e.joints,CMGs:-e.cmg,Coils:-e.coils,Pump:-e.pump,Compressor:-e.heatPump,
  'Battery heaters':-e.batteryHeater,'Loop heaters':-e.loopHeater,'Radiator heaters':-e.radiatorHeater,
  'Thermal control':-e.thermalControl,Converters:-e.epsConversionLoss,'Distribution wiring':-e.harnessLoss});
 check('battery','Battery inventory',kwh,{Initial:a.batteryKWh,Charge:e.charge,Discharge:-e.discharge,
  Dissipation:-e.batteryLoss,'SOC ceiling adjustment':-f.packClipKWh,Final:-z.batteryKWh});
 check('batteryLoss','Pack efficiencies',kwh,{'Charge loss':e.charge*(1-d.chargeEff),'Discharge loss':e.discharge*(1/d.dischargeEff-1),'Modeled loss':-e.batteryLoss});
 check('harvest','Conversion of harvested power',kwh,{'Harvested bus × loss factor':(e.solar-e.curtailed)*(1/h.energySystem.electrical.mppt.efficiency-1),'MPPT heat':-e.solarConversionLoss});
 limit('Unserved bus energy',e.unserved,kwh,f.firstShedS);
 limit('Unserved energy counter disagreement',Math.abs(s.unmetKWh-e.unserved),kwh);
 limit('Compute over installed rating',Math.max(0,e.it-h.itKw*f.seconds/3600),kwh);
 limit('Peak unmet demand',f.peakUnservedKW,'kW',f.firstShedS);
 limit('Compute power shed',f.requestedItKWh-e.it,kwh);
 limit('Distribution limit exceeded',f.branchLimitedS,'s');
 show('Compute served',e.it,kwh);
 show('Minimum charge',s.minSocPct,'%');
 show('Curtailed at bus',e.curtailed,kwh);
 show('Potential feeder loss',f.feederKWh,kwh);
 show('SOC ceiling adjustment',f.packClipKWh,kwh);

 area=accountNames[1];
 const storage=key=>c[key]*(z[key+'K']-a[key+'K'])/3600;
 const loop=storage('loop'),pack=storage('pack'),radiator=storage('radiator'),payload=storage('payload');
 const applied=d.thermalMode==='applied';
 const equipment=applied?{'Applied payload':d.appliedHeatKw*f.seconds/3600,'Loop heater':e.loopHeater,Controller:e.thermalControl,Compressor:e.heatPump}
  :{Served:e.served,'Signal export':-f.signalKWh,'Pack heater':-e.batteryHeater,'Radiator heater':-e.radiatorHeater};
 check('heat','Equipment heat input',kwh,{...equipment,'MPPT heat':e.solarConversionLoss,'Pack transfer':e.packToLoop,'Heat input':-e.heatInput});
 check('pack','Pack thermal store',kwh,{Dissipation:e.batteryLoss,Heater:e.batteryHeater,'To loop':-e.packToLoop,Stored:-pack});
 check('loop','Loop thermal store',kwh,{'Heat input':e.heatInput,'Passive payload':-f.passiveInputKWh,
  'Work to hot side':-e.heatPump,'Enclosure leak':-e.enclosureOutward,'To radiator':-e.loopToRadiator,Stored:-loop});
 if(c.payload>0||e.payloadToRadiator)check('payload','Passive payload store',kwh,{Payload:f.passiveInputKWh,'To radiator':-e.payloadToRadiator,Stored:-payload});
 if(h.energySystem.thermal.kind==='heat-lift'||e.heatPump||e.heatPumpHot)
  check('lift','Heat pump',kwh,{'Cold removal':e.heatPumpCold,'Compressor work':e.heatPump,'Hot rejection':-e.heatPumpHot});
 check('radiator','Radiator thermal store',kwh,{Loop:e.loopToRadiator,'Passive payload':e.payloadToRadiator,
  'Compressor work':e.heatPump,Environment:f.hotBoundaryKWh,Heater:e.radiatorHeater,Emission:-e.radiatorEmission,Stored:-radiator});
 check('net','External thermal balance',kwh,{...equipment,'MPPT heat':e.solarConversionLoss,'Battery losses':e.batteryLoss,
  'Direct pack heating':e.batteryHeater,'Direct radiator heating':e.radiatorHeater,Absorbed:f.hotBoundaryKWh,
  Emitted:-e.radiatorEmission,'Enclosure leak':-e.enclosureOutward,'All stores':-(pack+loop+payload+radiator)});
 limit('Junction above limit',Math.max(0,s.maxJunctionK-d.junctionLimitK),'K',s.maxJunctionTime);
 limit('Compute outside transport model',f.invalidTransportS,'s',f.firstInvalidTransportS);
 show('Peak junction',s.maxJunctionK,'K');
 show('Net heat stored',pack+loop+payload+radiator,kwh);
 show('External heat loss',e.radiatorEmission+e.enclosureOutward-f.hotBoundaryKWh,kwh);
 show('Radiated signal',f.signalKWh,kwh);
 show('Compressor work',e.heatPump,kwh);

 area=accountNames[2];
 check('earth','Waiting for upload','GB',{Initial:a.waitingGB,Offered:v.offeredGB,Uploaded:-s.aiInputUploadedGB,Final:-z.waitingGB});
 check('input','Onboard inputs','GB',{Initial:a.inputGB,Uploaded:s.aiInputUploadedGB,Consumed:-s.aiInputConsumedGB,Final:-z.inputGB});
 check('work','Input used by processing','GB',{'Computed units × input size':h.ai.training?0:s.aiUnitsComputed*h.ai.inputBytesPerUnit/1e9,Consumed:-s.aiInputConsumedGB});
 check('recorder','Output recorder','GB',{Initial:a.recorderGB,Generated:s.generatedGB,Delivered:-s.deliveredGB,Dropped:-s.droppedGB,Final:-z.recorderGB});
 check('product','AI share of output','GB',{Initial:a.productGB,Produced:s.aiProductGeneratedGB,Delivered:-s.aiProductDeliveredGB,Dropped:-s.aiProductDroppedGB,Final:-z.productGB});
 check('writes','Disk writes','GB',{'New inputs':s.aiInputUploadedGB,'Checkpoint writes':s.aiCheckpointWriteGB,
  'Recorded outputs':s.generatedGB-s.droppedGB,'Measured writes':-v.writesGB});
 check('commands','Command queue','GB',{Initial:a.commandsGB,Generated:v.commandsGB,Uploaded:-s.uploadedGB,Dropped:-s.commandDroppedMB/1000,Final:-z.commandsGB});
 limit('Recorder output lost',s.droppedGB,'GB');
 limit('Command traffic lost',s.commandDroppedMB,'MB');
 limit('AI output exceeds total',Math.max(0,z.productGB-z.recorderGB,s.aiProductGeneratedGB-s.generatedGB,
  s.aiProductDeliveredGB-s.deliveredGB,s.aiProductDroppedGB-s.droppedGB),'GB');
 limit('Peak disk write excess',f.peakWriteExcessGBs,'GB/s');
 limit('Peak disk read excess',f.peakReadExcessGBs,'GB/s');
 show('Computed work',s.aiUnitsComputed,h.ai.unit);
 show('Awaiting upload',z.waitingGB,'GB');
 show('Delivered output',s.deliveredGB,'GB');
 show('Awaiting downlink',z.recorderGB,'GB');
 show('Checkpoint writes',s.aiCheckpointWriteGB,'GB');
 show('Housekeeping downlink',s.housekeepingTelemetryGB,'GB');

 area=accountNames[3];
 check('propellant','Propellant inventory','kg',{Initial:a.propellantKg,Used:-s.propellantUsedKg,Final:-z.propellantKg});
 check('thrust','Mass to impulse','N·s',{'Expended mass × exhaust speed':s.propellantUsedKg*G0*d.isp,'Applied impulse':-v.usedNs});
 check('burns','Impulse by maneuver','N·s',{Applied:v.usedNs,Trim:-f.trimNs,Reboost:-f.reboostNs,Disposal:-f.disposalNs});
 check('drag','Uncompensated drag','N·s',{Initial:a.pendingNs,Drag:v.dragNs,Reboost:-f.reboostNs,'Excess impulse':f.overCorrectionNs,Final:-z.pendingNs});
 limit('CMG momentum excess',Math.max(0,-s.minMomentumMarginNms),'N·m·s',s.peakMomentumTime);
 limit('Requested torque above powered limit',f.peakTorqueDeficitNm,'N·m');
 limit('Burn control power deficit',f.thrustControlDemandKWh-f.thrustControlKWh,kwh);
 limit('Tracking drives above joint load',Math.max(0,f.driveKWh-e.joints),kwh);
 limit('Burn controls above auxiliary load',Math.max(0,f.thrustControlKWh-e.auxiliary),kwh);
 if(!f.disposalNs)limit('Below reboost protection floor',Math.max(0,f.maintenanceFloorKg-z.propellantKg),'kg');
 show('CMGs, coils and tracking',e.cmg+e.coils+f.driveKWh,kwh);
 show('Unloading inhibited',f.unloadHeldS,'s');
 show('Powered unloading equivalent',f.unloadPoweredS,'s');
 show('Pending drag impulse',z.pendingNs,'N·s');
 show('Propellant remaining',z.propellantKg,'kg');
 show('Reboost protection floor',f.maintenanceFloorKg,'kg');
 out.status=balances.some(b=>b.status==='mismatch')?'mismatch':balances.some(b=>b.status==='unassessed')||
  limits.some(l=>l.status==='unassessed')?'unassessed':f.clipped?'review':'balanced';
 out.shortfalls=limits.filter(l=>l.status==='shortfall').length;
 return out;
}

// Retain the workbench's common comparison environment at *both* ages.
// Sizing requirements are evaluated against this exact installed article.
export function lifeMargins(h){
 const d=h.input;
 function screen(y){
  const e=sizingEnvelope(h,y),p=e.pdr.power,x=e.energyInterfaces,t=x.heatTransport;
  const a=ageProperties(d,y),floor=Math.max(d.targetSOC,d.socMin);
  const rows=[];
  function add(name,unit,available,required){
   const margin=finite(available)&&finite(required)?available-required:null;
   rows.push({name,unit,available,required,margin,status:margin===null?'unassessed':margin< -1e-7?'shortfall':'clear'});
  }
  add('Sunlit bus after reserve','kW',p.eolPowerAvailableKW*(1-p.requiredFraction),p.eolPowerBudgetKW);
  add('Eclipse energy to target SOC',kwh,h.batteryKWh*d.batteryRetention**y*(d.socMax-floor)*d.dischargeEff,e.peakBus*e.shadowHours);
  add('Peak discharge','kW',Math.min(h.energySystem.electrical.battery.dischargeBusLimitKW,h.batteryKWh*d.batteryRetention**y*d.dischargeC),e.peakBus);
  add('Recharge in sunlight','kW',Math.min(h.energySystem.electrical.battery.chargeBusLimitKW,h.batteryKWh*d.batteryRetention**y*d.chargeC),e.meanBus*(1-e.sunFraction)/(e.sunFraction*d.chargeEff*d.dischargeEff));
  add('Main distribution','kW',h.energySystem.electrical.distribution.capacityKW,e.peakBus);
  add('Heat transport','kW',t.transportCapacityKW,t.transportRequiredKW);
  add('Radiator gross area','m²',h.radiatorGrossM2??h.radiatorM2,e.radiatorNeeded);
  add('Junction temperature','K',d.junctionLimitK,e.thermalK);
  add('Input link','Mb/s',e.meanUpMbps,e.meanInputMbps);
  add('Output link','Mb/s',e.linkGoodput,e.goodputNeeded);
  add('Recorder allocation','TB',h.storageTB,e.storageNeeded);
  add('Offered work',h.ai.unit+'/s',h.ai.activeUnitsPerSec*d.duty,h.ai.requiredRate);
  if(d.aiPurpose==='text')add('Decode throughput','tokens/s',h.tokensPerSec,d.requiredTps);
  add('Trim, protected maneuvers and drag','kg',h.propellantKg*(1-e.unusableFrac),e.trimKg+e.otherKg+y*e.propAnnual);
  return {years:y,aging:a,solarReserve:p.requiredFraction,shadowHours:e.shadowHours,heatKW:x.rejectedKw,
   transportValid:t.transportValid,basis:e.environmentalBasis.id,rows};
 }
 return [screen(0),screen(d.missionYears)];
}

// Never sum signed daily residuals. A deficit on Monday cannot cancel a
// surplus on Tuesday. Check continuity separately across midnight.
export function missionBalances(h,audit){
 if(!audit?.dayStats?.length)return null;
 let days=0,coveredS=0,unassessed=0,imbalanced=0,discontinuities=0;
 const exceptions={},shortfalls={};
 let previous=null;
 for(const day of audit.dayStats){
  const r=reconcileWindow(h,day);
  if(day?.flows?.intervals===0)continue; // Beyond terminal hardware coverage.
  if(r.status==='unassessed'||r.clipped)unassessed++;
  if(previous&&day?.flows?.start){
   for(const [key,x] of Object.entries(previous)){
    const y=day.flows.start[key];
    if(!finite(x)||!finite(y)||Math.abs(x-y)>1e-7+1e-9*Math.abs(x)){
     discontinuities++;
     exceptions['boundary-'+key]??={name:key,timeS:r.startS,previous:x,next:y};
    }
   }
  }
  previous=day?.totals?.end;
  days++;coveredS+=r.activeS||0;
  if(r.status==='mismatch')imbalanced++;
  for(const b of r.balances)if(b.status!=='balanced')exceptions[b.id]??={...b,timeS:r.startS};
  for(const l of r.limits)if(l.status==='shortfall'){
   const issue=shortfalls[l.name]??={area:l.area,name:l.name,unit:l.unit,days:0,peak:0,firstDayStartS:r.startS};
   issue.days++;issue.peak=Math.max(issue.peak,l.value);
  }
 }
 return {days,coveredS,unassessed,imbalanced,discontinuities,exceptions:Object.values(exceptions),shortfalls:Object.values(shortfalls),
  status:imbalanced||discontinuities?'mismatch':unassessed||!days?'unassessed':'balanced'};
}

export function resourceClosure(h,stats,audit=null){
 const {vehicleId,missionCaseId,operationsId,analysisId,integrity}=designIdentity(h);
 const window=reconcileWindow(h,stats),life=lifeMargins(h),mission=missionBalances(h,audit);
 const assumptions=[...(h.errors||[]),...integrity.issues];
 if(h.input.thermalMode==='applied'&&stats?.energyKWh?.served>0)assumptions.push('Equipment heat and served electrical energy are intentionally independent in this diagnostic.');
 if(life.some(point=>!point.transportValid))assumptions.push('Heat transport falls outside the sizing model at one or both ages. Treat the thermal margins as provisional.');
 const notes=[
  'Array potential includes feeder and converter losses before bus curtailment. Only harvested converter heat enters the thermal network. Array feeder heat has no modeled return path to the bus enclosure.',
  'Battery SOC ceiling adjustments remove stored inventory as capacity fades. The thermal model assigns no heat to this adjustment.',
  'Tracking drives are part of joint demand. Burn controls are part of auxiliary demand. Heat-pump work enters once at the hot side. Internal transfers cancel across the spacecraft boundary.',
  'AI products share the output recorder. Checkpoints consume disk writes. Commands and housekeeping use separate counters.',
  'Torque is a peak guidance request against powered capacity. Short transitions can produce extreme requests. Magnetic unloading depends on field direction. Pending drag excludes trim and disposal.',
  'The reboost floor protects reserves and wet-mass maneuver allocations. The life screen uses the sizing model’s sequential burn masses and moderate mean drag.',
  'Both age screens use the same zero-beta eclipse, installed equipment, demand and hot-case assumptions. Negative margins indicate a shortfall. These bounds cannot establish mission survival.'
 ];
 if(h.input.thermalMode==='applied')notes.unshift('Diagnostic mode replaces equipment dissipation with the applied heat input. Electrical-to-thermal closure is outside this test.');
 if(h.ai.training)notes.unshift('Training rereads a resident corpus. Reads consume bandwidth and leave the input inventory intact.');
 if(window.clipped)notes.unshift('A boundary cuts an integration step. Endpoint inventories use partial propagation and flows use interval means. Review residuals at an aligned midnight.');
 return {schema:'odc-resource-closure/1',vehicleId,missionCaseId,operationsId,analysisId,
  missionCase:h.input.referenceMissionCase||'custom',integrity,thermalMode:h.input.thermalMode,
  basis:mission?'Chronological mission checkpoints':'Selected simulation window · later dates may use a projected opening inventory',
  assumptions,notes,window,mission,life};
}
