// Supplement the existing energyKWh and traffic counters. Only accepted
// intervals reach this ledger. No samples or state references are retained.
function inventory(s){
 return {
  t:s.t,batteryKWh:s.energy,packK:s.packK,loopK:s.loopK,radiatorK:s.heat,payloadK:s.payloadColdK,
  waitingGB:s.aiEarth,inputGB:s.aiBuffer,recorderGB:s.queue,productGB:s.aiPQueue,commandsGB:s.uplinkQueue,
  propellantKg:s.prop,pendingNs:s.pendingImpulse
 };
}
export function beginFlows(s,maintenanceFloorKg){
 return {
  start:inventory(s),maintenanceFloorKg,intervals:0,seconds:0,clipped:false,
  arrayKWh:0,feederKWh:0,clippingKWh:0,potentialMpptKWh:0,signalKWh:0,
  hotBoundaryKWh:0,passiveInputKWh:0,packClipKWh:0,requestedItKWh:0,peakUnservedKW:0,
  thrustControlKWh:0,thrustControlDemandKWh:0,driveKWh:0,unloadHeldS:0,unloadPoweredS:0,
  reboostNs:0,trimNs:0,disposalNs:0,overCorrectionNs:0,firstShedS:null,firstInvalidTransportS:null,
  invalidTransportS:0,branchLimitedS:0,peakTorqueDeficitNm:0,peakWriteExcessGBs:0,peakReadExcessGBs:0
 };
}
export function acceptFlow(r,a,z,b,h,released,packCapacity){
 const dt=z.t-a.t,hr=dt/3600,portion=dt/b.stepSeconds,d=h.input;
 if(!r.intervals)r.capacityKJK={loop:b.loopCapacityKJK,pack:packCapacity,radiator:b.radiatorCapacityKJK,payload:b.payloadCapacityKJK};
 r.intervals++;
 r.seconds+=dt;
 if(Math.abs(dt-b.stepSeconds)>1e-7)r.clipped=true;
 r.arrayKWh+=b.f.solarArrayInputKW*hr;
 r.feederKWh+=b.f.solarHarnessLossKW*hr;
 r.clippingKWh+=b.f.solarHardwareCurtailedKW*hr;
 r.potentialMpptKWh+=b.f.solarConversionLossKW*hr;
 r.signalKWh+=b.signalExport*hr;
 r.hotBoundaryKWh+=(released?b.f.absorbedKW:0)*hr;
 r.passiveInputKWh+=b.payloadHeatKW*hr;
 // Loss of inventory at the shrinking SOC ceiling is separate from
 // electrochemical dissipation. It is not a modeled heat source.
 r.packClipKWh+=Math.max(0,a.energy+(b.p.charge*d.chargeEff-b.p.discharge/d.dischargeEff)*hr-b.availableKWh*d.socMax);
 r.requestedItKWh+=b.wantedIT*hr;
 r.peakUnservedKW=Math.max(r.peakUnservedKW,b.p.unmet);
 if(b.p.unmet>.001)r.firstShedS??=a.t;
 if(b.dispatch.capacityLimited)r.branchLimitedS+=dt;
 if(b.itKW>.001&&!b.transportApplicable){r.invalidTransportS+=dt;r.firstInvalidTransportS??=a.t;}
 r.driveKWh+=b.trackingDriveKW*b.poweredSupport*hr;
 if(b.unloadRequested&&b.unloadInhibit)r.unloadHeldS+=dt;
 if(b.unloading)r.unloadPoweredS+=dt*b.poweredSupport;
 if(released)r.peakTorqueDeficitNm=Math.max(r.peakTorqueDeficitNm,Math.hypot(...b.f.attitudeDynamics.requestedTorqueNm)-d.cmgTorqueNm*b.poweredSupport);
 if(b.burn){
  r.thrustControlDemandKWh+=.15*hr;
  r.thrustControlKWh+=.15*b.poweredSupport*hr;
  const impulse=b.appliedImpulse*portion;
  if(a.burnKind==='reboost'){
   r.reboostNs+=impulse;
   r.overCorrectionNs+=Math.max(0,impulse-a.pendingImpulse-b.dragN*dt);
  }else if(a.burnKind==='trim')r.trimNs+=impulse;
  else if(a.burnKind==='disposal')r.disposalNs+=impulse;
 }
 r.peakWriteExcessGBs=Math.max(r.peakWriteExcessGBs,(z.writeGB-a.writeGB)/dt-h.diskWriteGBs);
 r.peakReadExcessGBs=Math.max(r.peakReadExcessGBs,(b.payloadReadGB+b.delivered)/b.stepSeconds-h.diskReadGBs);
}
export function finishFlows(a,z){
 return {
  end:inventory(z),offeredGB:z.aiOffered-a.aiOffered,commandsGB:z.uplinkGenerated-a.uplinkGenerated,
  writesGB:z.writeGB-a.writeGB,dragNs:z.dragImpulse-a.dragImpulse,usedNs:z.usedImpulse-a.usedImpulse
 };
}
