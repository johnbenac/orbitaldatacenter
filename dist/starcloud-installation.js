// Offline extraction. Sample native frames rather than loading a second scene on the study page.
import {sizeDesign} from './design.js';
import {designIdentity} from './design-contract.js';
import {getReferenceCenter} from './reference-centers.js';
import {buildReferenceDesign} from './reference-configurations.js';
import {deploymentLayout,deploymentSchedule,leafPose,mechanismPose} from './deployment.js';
import {inlineArmServiceAllocation} from './inline-arm-routing.js';
import {accordionFlexAllocation,planarAccordionFlex} from './accordion-flex-routing.js';
import {constantLengthHingeRoute} from './connection-installation-geometry.js';
import {roundedConnectionRoute} from './connection-routes.js';

const pick=(o,keys)=>Object.fromEntries(keys.split(' ').map(k=>[k,o[k]]));
const scale=(v,x)=>v.map(t=>t*x);
const delta=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const shift=(p,v,d)=>p.map((x,i)=>x+d*v[i]);
const at=(p,x,z)=>shift(shift([p.x,p.y,p.z],p.axes[0],x),p.axes[2],z);

function extractArms(h){
 const g=deploymentLayout(h),a=inlineArmServiceAllocation(h),stages=h.physicalArchitecture.deployment.stages;
 const arms=g.banks.map(bank=>g.descriptors.filter(x=>x.type==='rad'&&x.end===bank.end).sort((x,y)=>x.j-y.j));
 const joints=arms.flatMap((arm,i)=>arm.slice(1).map((d,k)=>{
  const spec=accordionFlexAllocation({bendRadiusM:a.bendRadiusM,hingeIndex:d.j,normalOffsetM:d.normalOffset,
   pitchGapM:g.r-d.depth,cradleM:-4*g.hingeStand});
  return {id:d.bankId+'/fold-'+d.j,i,k,spec,hoseM:2*(d.width*.20+.36)+.84+1.2,
   minChordM:Infinity,maxChordM:0,minHoseRadiusM:Infinity,minCableRadiusM:Infinity,
   minHoseM:Infinity,maxHoseM:0,wireErrorM:0,maxPocketM:0,samples:0};
 }));
 const poses=[];
 let packageRadiusM=0;
 function stowedPath(points,tangent,rail,radius){
  // Translate to the opposite extreme of the service rail. The maximum
  // cylindrical radius of a linearly translated lane is at an endpoint.
  for(const x of points)for(const offset of [0,-2*rail]){
   const [a,b]=shift(x,tangent,offset);
   packageRadiusM=Math.max(packageRadiusM,Math.hypot(a,b)+radius);
  }
 }
 const times=new Set([...stages.map(x=>x.at),...Array.from({length:101},(_,i)=>i/100)]);
 for(const u of [...times].sort((x,y)=>x-y)){
  const motion=deploymentSchedule(u,h),pose=mechanismPose(g,u),leaves=arms.map(arm=>arm.map(d=>leafPose(g,d,u)));
  // Each hinge has parallel translated electrical lanes and mirrored hose ports.
  for(const j of joints){
   const {i,k,spec}=j,[p,q]=leaves[i].slice(k,k+2),d=arms[i][k],w=d.width/2,l=d.depth/2;
   const x=w+a.railFirstM+k*a.lanes*a.pitchM;
   const wire=planarAccordionFlex(at(p,x,l-a.outletSetbackM),at(q,x,-l+a.inletSetbackM),
    {...spec,fromTangent:p.axes[2],toTangent:q.axes[2],up:scale(p.axes[1],spec.upSign)});
   if(!wire.ok)throw Error(j.id+' '+wire.reason);
   j.minCableRadiusM=Math.min(j.minCableRadiusM,wire.minimumBendRadiusM);
   j.wireErrorM=Math.max(j.wireErrorM,Math.abs(wire.developedLengthM-spec.restLengthM));
   j.maxPocketM=Math.max(j.maxPocketM,wire.reservoirHeightM);
   const port=w+a.fluidPortOffsetM,start=at(p,port,l-a.fluidOutletSetbackM),end=at(q,port,-l+a.fluidInletSetbackM);
   const chord=delta(start,end),r=.108;
   const hose=roundedConnectionRoute(constantLengthHingeRoute(start,end,{outward:p.axes[0],restLengthM:j.hoseM,bendRadiusM:r}),r);
   if(u===0){
    const rail=x+(a.lanes-1)*a.pitchM;
    stowedPath(wire.points.map(v=>shift(v,p.axes[0],rail-x)),p.axes[0],rail,a.radiusM);
    stowedPath(hose.points,p.axes[0],port,.018);
   }
   j.minHoseRadiusM=Math.min(j.minHoseRadiusM,hose.minimumBendRadiusM);
   j.minChordM=Math.min(j.minChordM,chord);j.maxChordM=Math.max(j.maxChordM,chord);
   j.minHoseM=Math.min(j.minHoseM,hose.developedLengthM);j.maxHoseM=Math.max(j.maxHoseM,hose.developedLengthM);
   j.samples++;
  }
  const points=pose.banks.flatMap(b=>[...b.panelRoots,b.tip]).concat(pose.wings.map(w=>w.tip));
  poses.push({fraction:u,seconds:u*h.physicalArchitecture.deployment.durationS,stage:motion.title,
   reachM:Math.max(...points.map(p=>p[0]))-Math.min(...points.map(p=>p[0])),
   rollRadiusM:pose.wings[0].rollRadius,payoutM:pose.wings[0].span,
   angleA:180*(1-motion.upperTip),angleB:180*(1-motion.lowerTip),
   flowReady:motion.upperFlow===1&&motion.lowerFlow===1,locked:motion.allLocked});
 }
 return {poses,stages,packageRadiusM,leafThicknessM:arms[0][0].thickness,allocation:a,rootX:g.rootX,tipGapM:g.solarTipGapM,leafPitchM:g.r,
  joints:joints.map(({spec,i,k,...v})=>({...v,wireM:spec.restLengthM,hoseVariationM:v.maxHoseM-v.minHoseM,
   holds:v.minCableRadiusM>=a.bendRadiusM&&v.minHoseRadiusM>=.108-1e-8&&v.wireErrorM<1e-6&&
    v.minChordM>=.27&&v.maxChordM<=a.fluidInletSetbackM+a.fluidOutletSetbackM+.22&&v.maxHoseM-v.minHoseM<2e-5}))};
}

export function referencePlant(){
 const id='starcloud-3',h=sizeDesign(buildReferenceDesign(id)),d=h.input,r=getReferenceCenter(id);
 const {electrical:e,thermal:t,coldControl}=h.energySystem,sa=h.serviceArchitecture;
 const wire=k=>pick(e.harness[k],'count resistanceOhm currentRatingA');
 return {vehicle:designIdentity(h).vehicleId,source:r.revision,
  reported:Object.fromEntries(Object.entries(r.reported).filter(([,q])=>q.value!=null).map(([k,q])=>[k,q.value])),
  sources:r.sources.map(s=>pick(s,'title date url')),history:r.sourceHistory,unresolved:r.unresolved,
  ...pick(h,'itKw idleKw wetKg dryKg launchKg trays solarM2 radiatorM2 bodyWidthM bodyHeightM bodyLengthM architectureFamilyId solarRootOffsetM solarTipGapM radiatorPanelsPerBank radiatorWidthM radiatorLengthM wingWidthM wingLengthM stowedDiameterM stowedLengthM massLedger batteryKWh'),
  input:pick(d,'altitudeKm batteryRetention pvRetention chargeC dischargeC socMin socMax chargeEff dischargeEff emissivity emissivityRetention absorptivity alphaGrowth coolantOpMaxK radiatorOpMaxK coldPlateOpMaxK junctionLimitK structureMargin packWhKg pvKgM2 radKgM2 opticalJitterUrad opticalApertureM requiredLineMbps'),
  energySystem:{electrical:{...pick(e,'bolArrayKW mppt battery service payload distribution quiescentKW peakServiceKW'),
   family:{primaryV:e.family.primaryV},source:{nominalMppV:e.source.nominalMppV},
   harness:{array:wire('array'),primary:wire('primary'),payload:wire('payload'),service:wire('service')}},
   thermal:{...pick(t,'kind nominalFlowKgS designDeltaK fluid nominalConductanceKWK fluidFilmKWK tubeBondKWK pumpNominalKW coldPlateResistanceKPerKWPerTray junctionToColdPlateKPerKWPerTray hydraulicHeatCapacityKW'),
    rotaryMS:t.nominal.rotary.velocityMS,rotaryPa:t.nominal.rotary.pressurePa,headPa:t.nominal.totalPa},
   coldControl},
  optics:{...r.communications,positions:h.physicalArchitecture.terminals.filter(x=>x.kind==='optical').map(x=>x.positionM),
   ...pick(sa.terminal,'relayUpCapMbps relayDownCapMbps gatewayCapMbps installedPeakKW'),
   ...pick(sa.route,'requestedUpMbps requestedDownMbps acquisitionS cycleS scheduledAvailability relayRoundTripMs')},
  dimensions:h.physicalArchitecture.dimensions,arms:extractArms(h),
  launch:pick(h.fairing,'fit radialClearanceM axialClearanceM limitingPart maxDiameterM heightM cargoAccess sourceUrl')};
}
