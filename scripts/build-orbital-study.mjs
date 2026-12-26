// Offline only. Use the mounted interfaces before the optional whole-scene search.
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {buildReferenceDesign} from '../dist/reference-configurations.js';
import {getReferenceCenter} from '../dist/reference-centers.js';
import {sizeDesign} from '../dist/design.js';
import {designIdentity} from '../dist/design-contract.js';
import {buildEquipmentList} from '../dist/equipment-list.js';
import {physicalClosure,installationScreen} from '../dist/physical-closure.js';
import {makeCraft} from '../dist/craft.js';
import {electricalRoutingDiagnostics as hooks} from '../dist/installed-electrical-routing.js';
import {sampleMatingReservoir} from '../dist/electrical-service-loops.js';
import {deploymentSchedule} from '../dist/deployment.js';

const pick=(x,keys)=>Object.fromEntries(keys.split(' ').map(k=>[k,x[k]]));
const sum=(rows,f)=>rows.reduce((s,x)=>s+f(x),0);
const distance=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]));

function capture(h){
 const stop=new Error('Mounted hardware');
 const field=h.architectureFamilyId==='orbital-rack'?'onTrayInstallation':'onPhysicalInterfaces';
 const old=hooks[field],doc=globalThis.document;
 const brush=new Proxy({}, {get:(_,k)=>k==='createLinearGradient'?()=>({addColorStop(){}}):()=>{}});
 globalThis.document={createElement:()=>({getContext:()=>brush})};
 let result;
 hooks[field]=c=>{result=c;throw stop};
 try{makeCraft(h)}catch(e){if(e!==stop)throw e}
 finally{
  hooks[field]=old;
  if(doc===undefined)delete globalThis.document;else globalThis.document=doc;
 }
 if(!result)throw Error('Missing '+field);
 return result;
}

// One connector approach plus one bend radius. Intersect the swept lead box
// against foreign body equipment. A hit is a request for detailed review.
function leads(line,world,normal,boxes){
 const hits=new Set(),spec=line.r.spec;
 for(const end of ['from','to']){
  const p=world(line[end]),n=normal(line[end]);
  const q=p.map((x,i)=>x+n[i]*(line.bendRadiusM+line.r[end].matingTravel));
  if(!q.every(Number.isFinite))throw Error(line.id);
  for(const b of boxes){
   if(b.frame!=='body'||b.id===spec[end+'BoxId'])continue;
   if(p.every((x,i)=>Math.abs((x+q[i])/2-b.positionM[i])<
      (b.dimensionsM[i]+Math.abs(x-q[i]))/2+line.radiusM))hits.add(b.id);
  }
 }
 return [...hits];
}

function wiring({lines,architecture:g,world,normal,controlledTrayLines=[]}){
 const rows=g.harnesses.map(h=>{
  const cuts=lines.filter(l=>l.r.spec.id===h.id);
  if(!cuts.length)throw Error('Missing section '+h.id);
  const chordM=Math.max(...cuts.map(l=>distance(world(l.from),world(l.to))));
  const hits=[...new Set(cuts.flatMap(l=>leads(l,world,normal,g.boxes)))];
  return {...pick(h,'id groupId fromBoxId toBoxId quantity cutLengthM voltageDropV powerLossW routeBendLimited'),
   sections:cuts.length,chordM,hits:hits.join(' '),currentA:h.currentA};
 });
 const probes=controlledTrayLines.map(l=>{
  const a=l.serviceAllocation,shapes=[0,a.fromTravelM].flatMap(fromWithdrawalM=>
   [0,a.toTravelM].map(toWithdrawalM=>sampleMatingReservoir(a,{fromWithdrawalM,toWithdrawalM})));
  return {id:l.id,strokeM:Math.min(a.fromTravelM,a.toTravelM),requiredRadiusM:l.bendRadiusM,
   minRadiusM:Math.min(...shapes.map(s=>s.minimumBendRadiusM)),
   lengthChangeM:Math.max(...shapes.map(s=>Math.abs(s.developedLengthM-shapes[0].developedLengthM)))};
 });
 return {rows,probes,sections:lines.length,interfaces:g.totalConnectorInterfaces,cableM:g.totalCableLengthM};
}

function plumbing(h,factory){
 const timeline=h.physicalArchitecture.deployment;
 const ticks=[...new Set([0,.25,.5,.75,1,...timeline.stages.map(s=>s.at)])].sort((a,b)=>a-b);
 const poses=ticks.map(u=>{
  factory.positionPanels(u);
  factory.root.updateWorldMatrix(true,true);
  const snap=factory.fluidRoutingSnapshot(),r=snap.routes,m=deploymentSchedule(u,h);
  return {fraction:u,seconds:u*timeline.durationS,stage:m.title,locked:m.allLocked,
   ready:m.upperFlow===1&&m.lowerFlow===1,sections:factory.fluidConnections.length,
   paths:r.length,lengthM:sum(r,x=>x.lengthM),bendFlags:r.filter(x=>x.bendConstructionIssue).length,
   sectionIssues:snap.sectionValidation.issueCount,
   maxEndpointM:Math.max(...r.map(x=>x.renderedEndpointMismatchM)),
   renderFlags:r.filter(x=>x.renderedTopologyMismatch||x.renderedCenterlineMismatchM>1e-5).length};
 });
 const {routes:deployed,sectionValidation}=factory.fluidRoutingSnapshot();
 const issues=sectionValidation.issues.map(x=>pick(x,'code routeId actual required'));
 const circuits=[...new Set(deployed.map(x=>x.circuitId))].map(id=>{
  const rows=deployed.filter(x=>x.circuitId===id);
  return {id,paths:rows.length,lengthM:sum(rows,x=>x.lengthM),
   bendFlags:rows.filter(x=>x.bendConstructionIssue).length,minRadiusM:Math.min(...rows.map(x=>x.minimumBendRadiusM))};
 });
 return {poses,circuits,issues};
}

function clearanceTrial(h,{architecture:g,lines,world,normal}){
 const targets=lines.filter(l=>l.r.spec.toBoxId==='deployment-control'||l.r.spec.fromBoxId==='deployment-control');
 const controller=g.boxById['deployment-control'],side=Math.sign(controller.positionM[0]);
 let boxOnly=null;
 for(let mm=0;mm<=350;mm++){
  const positionM=controller.positionM.slice();
  positionM[0]+=side*mm/1000;
  if(Math.abs(positionM[0])+controller.dimensionsM[0]/2+.005>h.bodyWidthM/2)break;
  const screen=installationScreen(g.boxes.map(b=>b===controller?{...b,positionM}:b),h.propulsion.tanks);
  if(screen.findings.length)continue;
  const affected=targets.map(l=>{
   const anchor=l.r.spec.fromBoxId===controller.id?l.from:l.to;
   const shift=port=>world(port).map((x,i)=>port===anchor&&i===0?x+side*mm/1000:x);
   return {id:l.id,hits:leads(l,shift,normal,g.boxes).join(' '),
    chordMarginM:l.r.spec.cutLengthM-distance(shift(l.from),shift(l.to))};
  });
  boxOnly??={mm,gapM:screen.minimum.gapM,flags:affected.filter(x=>x.hits).length};
  if(affected.every(x=>!x.hits&&x.chordMarginM>=0))return {boxOnly,mm,positionM,gapM:screen.minimum.gapM,affected};
 }
 return null;
}

export function extract(id){
 const h=sizeDesign(buildReferenceDesign(id)),r=getReferenceCenter(id),mel=buildEquipmentList(h);
 const physical=physicalClosure(h,null,mel),{electrical:e,thermal:t,coldControl}=h.energySystem;
 if(!physical.balanced||!physical.integrity.ok)throw Error('Mass or interface mismatch '+id);
 const c=capture(h),g=c.architecture,wire=k=>pick(e.harness[k],'count resistanceOhm currentRatingA');
 const routing=wiring(c),fluid=plumbing(h,c.factory);
 const equipment=mel.rows.map(x=>pick(x,'subsystem wbs item quantity unit extendedMassKg operatingPowerW ledgerId'));
 const rack=h.rackLayout,slots=rack.slots.map(({index,column,row,bay})=>{
  const box='compute-'+(index+1),power=routing.rows.find(x=>x.toBoxId===box&&x.groupId==='payload');
  const edge=routing.rows.find(x=>x.toBoxId===box&&x.groupId==='fabric');
  return {tray:index+1,column,row,bay,feed:power.id,switchId:edge.fromBoxId,data:edge.id,
   currentA:power.currentA,dropV:power.voltageDropV,leadReview:!!(power.hits||edge.hits)};
 });
 const boxes=g.boxes.filter(b=>!b.id.startsWith('compute-')).map(b=>pick(b,'id positionM dimensionsM frame'));
 return {id,vehicle:designIdentity(h).vehicleId,revision:r.revision,
  reported:Object.fromEntries(Object.entries(r.reported).filter(([,v])=>v.value!=null).map(([k,v])=>[k,v.value])),
  sources:r.sources.map(s=>pick(s,'title date url')),unresolved:r.unresolved,
  ...pick(h,'itKw idleKw wetKg dryKg launchKg trays solarM2 radiatorM2 bodyWidthM bodyHeightM bodyLengthM architectureFamilyId solarRootOffsetM radiatorPanelsPerBank radiatorWidthM radiatorLengthM wingWidthM wingLengthM stowedDiameterM stowedLengthM batteryKWh launcherLabel'),
  input:pick(h.input,'altitudeKm duty batteryRetention pvRetention chargeC dischargeC socMin socMax chargeEff dischargeEff emissivity emissivityRetention absorptivity alphaGrowth coolantOpMaxK radiatorOpMaxK coldPlateOpMaxK junctionLimitK trayKg trayKw'),
  energySystem:{electrical:{...pick(e,'bolArrayKW mppt battery service payload distribution quiescentKW peakServiceKW'),
    family:{primaryV:e.family.primaryV},source:{nominalMppV:e.source.nominalMppV},
    harness:{array:wire('array'),primary:wire('primary'),payload:wire('payload'),service:wire('service')}},
   thermal:{...pick(t,'kind nominalFlowKgS designDeltaK fluid nominalConductanceKWK fluidFilmKWK tubeBondKWK pumpNominalKW coldPlateResistanceKPerKWPerTray junctionToColdPlateKPerKWPerTray hydraulicHeatCapacityKW pumpsInstalled pumpsOperating pump requiredFlowKgS fluidKg lineMetalKg'),
    layout:pick(t.layout,'headerLengthM branchLineLengthM branchBoreM headerBoreM branches radiatorParallelPaths coldPlatePathsPerBranch'),headPa:t.nominal.totalPa},coldControl},
  routing,fluid,equipment,boxes,rack:{...pick(rack,'slotDimensionsM pitchM rows columns capacity serviceAisleM spare bays usedBays'),slots},
  installation:physical.installation,trial:clearanceTrial(h,c),totals:physical.totals,
  fabric:pick(h.serviceArchitecture.fabric,'topology switchCount leafCount spineCount edgePortCount usedSwitchPorts availableSwitchPorts allocatedBisectionGbps maxEdgeCableM'),
  dimensions:h.physicalArchitecture.dimensions,clearance:h.assemblyChecks.find(c=>c.id==='deployment-clearance'),
  launch:pick(h.fairing,'fit radialClearanceM axialClearanceM limitingPart maxDiameterM heightM cargoAccess sourceUrl')};
}

export const ids=['orbital-1-202606','orbital-1-202609'];
export const serialize=p=>JSON.stringify(p,(_,x)=>typeof x==='number'?Number(x.toPrecision(12)):x);
if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const plants=ids.map(extract);
 const data=serialize(plants);
 writeFileSync(new URL('../dist/orbital-plants.js',import.meta.url),
  '// Generated by scripts/build-orbital-study.mjs\nexport const plants='+data+';\n');
 for(const p of plants)console.log(p.id,serialize(p).length,p.trial,p.fluid.poses.at(-1),p.routing.probes[0]);
}
