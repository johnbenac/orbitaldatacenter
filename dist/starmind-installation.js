// Reconstruct the fixed study from the same hardware, interfaces and capture
// used by Physical closure. Do this offline and when verifying the PDR.
import {buildReferenceDesign} from './reference-configurations.js';
import {getReferenceCenter} from './reference-centers.js';
import {sizeDesign} from './design.js';
import {designIdentity} from './design-contract.js';
import {buildElectricalArchitecture,connectorSelections} from './electrical-architecture.js';
import {matchStarmindConstruction} from './starmind-construction-cache.js';

const sum=values=>values.reduce((a,b)=>a+b,0);
const delta=(p,q)=>Math.hypot(...p.map((v,k)=>v-q[k]));
const pick=(obj,keys)=>Object.fromEntries(keys.split(' ').map(k=>[k,obj[k]]));
const id='starmind-ai1';

export function auditRoutes(g,c){
 if(!c)throw Error('Starmind physical configuration mismatch');
 const circuits=new Map(g.harnesses.map(x=>[x.id,x])),cuts=new Map();
 for(const m of g.harnessMassRecords)for(const cut of m.routeCuts){
  if(cuts.has(cut.id))throw Error('Duplicate cut '+cut.id);
  cuts.set(cut.id,{cut,m});
 }
 const seen=new Set();
 function inspect(r,pipe=false){
  if(seen.has(r.id))throw Error('Duplicate route '+r.id);
  seen.add(r.id);
  const gap=Math.max(delta(r.from,r.points[0]),delta(r.to,r.points.at(-1)));
  const length=sum(r.points.slice(1).map((p,i)=>delta(p,r.points[i])));
  if(!(length>0&&gap<.0001&&(pipe||Math.abs(length-r.lengthM)<.0001)))throw Error('Path mismatch '+r.id);
  const issue=pipe?(r.routingPlan?.ok===false?r.routingPlan.screen:null):r.planningIssues[0];
  const service=!!r.servicePlanningIssues?.length;
  const bendMM=Math.max(0,1000*(r.bendRadiusM-r.minimumBendRadiusM));
  const row={id:r.id,group:'Fluid',lengthM:length,reason:issue?.reason|| (issue?'planner':''),
   service,bendMM:bendMM>.01?bendMM:0,clearanceMM:issue?.clearanceM!=null?issue.clearanceM*1000:null};
  if(pipe){
   if(!r.routingPlan||(!r.routingPlan.ok&&!issue))throw Error('Missing pipe assessment '+r.id);
   return row;
  }
  const spec=circuits.get(r.harnessId),{cut,m}=cuts.get(r.id)||{};
  if(!m||m.harnessId!==spec.id||spec.fromPortId!==r.fromPortId||spec.toPortId!==r.toPortId)
   throw Error('Broken circuit identity '+r.id);
  cuts.delete(r.id);
  const group=r.id.startsWith('D-WORKER-')?'worker':r.id.startsWith('D-L')?'trunk':spec.groupId;
  return {...row,group,deltaM:length+spec.terminationAllowanceM-cut.cutLengthM};
 }
 const rows=[...c.electrical.map(r=>inspect(r)),...c.fluid.map(r=>inspect(r,true))];
 if(cuts.size)throw Error('Missing electrical cut '+cuts.keys().next().value);
 const groups=[];
 for(const group of new Set(rows.map(r=>r.group))){
  const list=rows.filter(r=>r.group===group);
  groups.push({group,total:list.length,planner:list.filter(x=>x.reason).length,
   searches:list.filter(x=>x.reason==='search-bound').length,bends:list.filter(x=>x.bendMM).length,
   service:list.filter(x=>x.service).length,deltaM:sum(list.map(x=>x.deltaM||0))});
 }
 return {rows,groups,assemblies:g.harnessMassRecords.length,wireCount:c.electrical.length,pipeCount:c.fluid.length,
  assemblyKg:sum(g.harnessMassRecords.map(m=>m.totalMassKg))};
}

function rackSchedule(h,g,audit){
 const records=new Map(g.harnessMassRecords.map(r=>[r.id,r]));
 const cables=new Map(g.harnesses.map(x=>[x.id,x])),byId=new Map(audit.rows.map(x=>[x.id,x]));
 const circuit=(id,instance=1)=>{
  const m=records.get(id+'#'+instance),spec=cables.get(id),contact=connectorSelections[spec.connectorTypeId];
  const ohm=m.conductorLengthM*2.1e-8/(spec.wire.areaMM2*1e-6)+4*contact.contactResistanceBudgetOhm;
  if(Math.abs(ohm*spec.currentA**2-m.powerLossW)>1e-6)throw Error('Power path '+id);
  return {ohm,limitA:Math.min(spec.wire.areaMM2*3,contact.allocatedCurrentA),allocatedA:spec.currentA,
   cutM:m.physicalCutLengthM};
 };
 const trays=h.rackLayout.slots.map(({index,column,row,bay})=>{
  const number=index+1,power='P-PAY-'+number,worker='D-WORKER-'+number,link=cables.get(worker);
  if(link.toBoxId!==cables.get(power).toBoxId||link.toBoxId!=='compute-'+number)throw Error('Tray '+number);
  return {number,column,row,bay,loop:column<2?1:2,leaf:Number(link.fromBoxId.split('-')[1]),
   ...circuit(power),dataOpen:!!byId.get(worker+'/0').reason,rateGbps:link.rateMbps/1000};
 });
 const f=h.serviceArchitecture.fabric;
 const switches=Array.from({length:f.switchCount},(_,i)=>circuit('P-SVC-fabric-'+(i+1)));
 const drives=Array.from({length:h.energySystem.thermal.pumpsInstalled},(_,i)=>circuit('P-THERMAL',i+1));
 const trunks=g.harnesses.filter(x=>/^D-L\d+-S\d+$/.test(x.id));
 const links=sum(trunks.map(x=>x.quantity));
 if(links!==f.interswitchLinks||trays.length!==h.trays||trays.some(x=>!x.leaf||x.leaf>f.leafCount))
  throw Error('Fabric inventory mismatch');
 return {trays,switches,drives,links,...pick(h.rackLayout,'columns rows bays capacity usedBays slotDimensionsM serviceAisleM'),
  fabric:pick(f,'leafCount spineCount switchCount linksPerLeafSpine leafEndpointPorts endpointPortGbps portUsableGbps effectivePerWorkerGbps oneWayBisectionGbps allocatedBisectionGbps idleKW activeKW')};
}
export function referencePlant(){
 const h=sizeDesign(buildReferenceDesign(id)),d=h.input,reference=getReferenceCenter(id);
 const g=buildElectricalArchitecture(h),audit=auditRoutes(g,matchStarmindConstruction(h,g));
 const rack=rackSchedule(h,g,audit),{electrical:e,thermal:t,coldControl:control}=h.energySystem;
 const wire=k=>pick(e.harness[k],'resistanceOhm count currentRatingA');
 const mass=id=>h.massLedger.find(x=>x.id===id).kg;
 const assembly=h.physicalArchitecture,profile=h.fairing;
 const bank=assembly.parts.filter(x=>x.id.startsWith('radiator-0-'));
 const geometry={...assembly.dimensions,stage:assembly.deployment.stages,durationS:assembly.deployment.durationS,
  ...pick(h,'wingLengthM wingWidthM radiatorWidthM radiatorLengthM bodyHeightM launchKg wetKg stowedDiameterM'),
  arrayKg:mass('array'),radiatorKg:mass('radiator'),bank,rootCount:h.payloadInterface.lugPositionsBodyM.length,
  fairing:pick(profile,'limitingPart maxDiameterM radialClearanceM axialClearanceM cargoAccess sourceUrl fit'),
  allowanceKg:d.launchAllowanceKg};
 const loop=t.loops[0],cooling={...pick(loop,'pump nominalFlowKgS pumpNominalKW fluidFilmKWK tubeBondKWK nominalConductanceKWK designDeltaK coldPlateResistanceKPerKWPerTray junctionToColdPlateKPerKWPerTray'),
  layout:loop.layout,fluid:t.fluid,pumps:t.pumpsInstalled,loopCount:t.loopCount,
  ...pick(d,'emissivity emissivityRetention radiatorOpMaxK coolantOpMaxK coldPlateOpMaxK junctionLimitK')};
 const power={...pick(e,'bolArrayKW quiescentKW'),primaryV:e.family.primaryV,mpptV:e.source.nominalMppV,
  solar:wire('array'),primary:wire('primary'),service:wire('service'),mppt:e.mppt,
  payload:e.payload,distribution:e.distribution,services:e.service,pack:e.battery,
  auxiliaryKW:e.peakServiceKW-t.pumpNominalKW-control.totalHeaterKW,
  ...pick(d,'pvRetention chargeEff dischargeEff batteryRetention chargeC dischargeC socMax socMin batteryKWh')};
 return {vehicle:designIdentity(h).vehicleId,reported:Object.fromEntries(Object.entries(reference.reported)
   .filter(([,q])=>q.value!=null).map(([name,q])=>[name,q.value])),sources:reference.sources.map(s=>pick(s,'title url date')),
  ...pick(d,'trayKw trayIdleKw altitudeKm missionYears'),idleKW:h.idleKw,activeKW:h.itKw,activeFabricKW:h.ai.fabricKw,
  fullTflops:h.tflops,chipCount:h.chips,
  rack,power,cooling,geometry,audit};
}
