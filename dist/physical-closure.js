import {designIdentity} from './design-contract.js';
import {componentMassProperties} from './component-stations.js';
import {componentInertia} from './attitude-inertia.js';
import {buildEquipmentList} from './equipment-list.js';
import {buildElectricalArchitecture} from './electrical-architecture.js';
import {launchStructure} from './launch-structure.js';
import {deploymentLayout} from './deployment.js';
import {payloadFreeMET} from './launch-effects-state.js';

// Absolute tolerances are for numerical bookkeeping, not installation specifications.
const axes=[0,1,2],sum=(rows,fn)=>rows.reduce((a,r)=>a+fn(r),0);
const near=(a,b,tol=1e-6)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol;
const point=p=>p?.length===3&&p.every(Number.isFinite);
const same=(p,q)=>point(p)&&point(q)&&axes.every(i=>near(p[i],q[i],1e-7));
const kg=v=>Number.isFinite(v)?v.toFixed(3)+' kg':'unknown';
const byWbs=rows=>new Map(rows.map(r=>[r.wbs,r]));
const total=rows=>sum(rows,r=>r.extendedMassKg);

export function physicalStates(h,s){
 const full=h.propellantKg;
 const pose=(name,deployment,adapterAttached=false,remainingKg=full,attitude=null)=>({name,deployment,remainingKg,adapterAttached,attitude});
 const t=s?.t??Infinity,attached=s?.carrierAttached??(t<payloadFreeMET(h.input.launcher));
 const attitude=Object.fromEntries(['wingPitchDeg','upperRadiatorPitchDeg','lowerRadiatorPitchDeg','upperRadiatorRollDeg',
  'lowerRadiatorRollDeg','dishBoresightBody','opticalBoresightBody'].filter(k=>s?.[k]!=null).map(k=>[k,s[k]]));
 return [pose('Stowed',0,true),pose('Released',0),pose('Half deployed',.5),pose('Deployed',1),
  pose('Liquids spent',1,false,0),pose('Mission instant',s?.deployment??1,attached,s?.propellantKg??full,attitude)];
}

function reconcilePose(h,state,register,issue){
 const {remainingKg,deployment,adapterAttached,attitude,name}=state;
 const stations=componentMassProperties(h,remainingKg,deployment,adapterAttached,true,attitude);
 const inertia=componentInertia(h,state),terms=byWbs(inertia.contributions);
 const liquid=Math.max(0,Math.min(h.propellantKg,remainingKg)),fuel=liquid/(1+h.input.mixtureRatio);
 const expectedKg=h.wetKg-h.propellantKg+liquid+(adapterAttached?h.launchKg-h.wetKg:0);
 const moment=[0,0,0],tensor=Array(9).fill(0),rows={},missing=new Set(register.keys());
 let massKg=0;
 const fail=(wbs,what)=>issue('Accounting',wbs,name+' · '+what,true);
 for(const r of stations.rows){
  const {wbs,stationsM,stationShares,centroidM}=r,mel=register.get(wbs),term=terms.get(wbs);
  // Uninstalled options can keep zero-mass station and tensor placeholders.
  if(!mel&&r.kg===0&&r.predictedKg===0&&term?.massKg===0&&term.tensorKgM2.every(v=>v===0))continue;
  if(!missing.delete(wbs)||!mel||!term){fail(wbs,'Unmatched or repeated mass station or inertia term.');continue}
  const nominal=mel.extendedMassKg;
  const basic=wbs==='06.06'?fuel:wbs==='06.07'?liquid-fuel:wbs==='09.01'&&!adapterAttached?0:nominal;
  const growth=mel.classification==='Hardware'?basic*(h.input.structureMargin??0):0;
  const mass=basic+growth;
  if(r.id!==mel.ledgerId||r.group!==mel.classification||!near(r.massKg,basic)||!near(r.predictedKg,mass)||!near(term.massKg,mass))
   fail(wbs,'Station, tensor and equipment masses disagree.');
  if(!stationsM.length||!stationsM.every(point)||stationShares.length!==stationsM.length||
    !stationShares.every(v=>Number.isFinite(v)&&v>=-1e-10)||!near(sum(stationShares,v=>v),1,1e-8)){
   fail(wbs,'Invalid station locations or mass shares.');continue;
  }
  const center=axes.map(i=>sum(stationsM.map((p,j)=>p[i]*stationShares[j]),v=>v));
  if(!same(center,centroidM)||!same(center,term.centroidM)||(name==='Stowed'&&!same(center,mel.bodyCentroidM)))
   fail(wbs,'Centroid differs from the weighted physical stations.');
  axes.forEach(i=>moment[i]+=mass*center[i]);
  tensor.forEach((_,i)=>tensor[i]+=term.tensorKgM2[i]);
  rows[wbs]={massKg:mass,basicKg:basic,growthKg:growth,centroidM:center,stationsM,stationShares};
  massKg+=mass;
 }
 for(const wbs of missing)fail(wbs,'Missing mass station.');
 if(inertia.contributions.length!==terms.size||terms.size!==stations.rows.length)fail(null,'Inertia rows do not map uniquely to the register.');
 const cm=moment.map(v=>v/massKg),principal=inertia.principalKgM2;
 if(!near(expectedKg,massKg)||!near(massKg,stations.massKg)||!near(massKg,inertia.massKg)||
   !same(cm,stations.cm)||!same(cm,inertia.cm))fail(null,'Mass or first moments disagree with the vehicle total.');
 const trace=tensor[0]+tensor[4]+tensor[8];
 if(!tensor.every((v,i)=>near(v,inertia.tensorKgM2[i])&&near(v,tensor[(i%3)*3+Math.floor(i/3)]))||
   !point(principal)||principal.some(p=>p<=0||2*p>trace+1e-6)||!near(sum(principal,x=>x),trace,Math.max(1e-6,trace*1e-9)))
  fail(null,'Tensor sums, symmetry or principal moments are inconsistent.');
 return {...state,expectedKg,massKg,residualKg:massKg-expectedKg,cm,momentKgM:moment,tensorKgM2:tensor,principalKgM2:principal,rows};
}

// Signed gap in a common frame. Overlapping proxy volumes need disposition by
// the designer. They do not establish solid contact or fixture tolerances.
export function installationScreen(boxes,tanks){
 const objects=boxes.filter(b=>b.frame==='body'||b.frame==='payload').map(b=>({...b,half:b.dimensionsM.map(v=>v/2)}));
 for(const t of tanks)objects.push({frame:'body',id:t.id+' vessel',positionM:[t.x,t.y,t.z],radius:t.radiusM,
  wbs:({fuel:'06.03',oxidizer:'06.04',helium:'06.05'})[t.id]});
 const findings=[],invalid=[],reviewGapM=.005;
 let minimum=null,pairs=0;
 const valid=objects.filter(o=>{
  const ok=point(o.positionM)&&(o.radius>0||point(o.half)&&o.half.every(v=>v>0));
  if(!ok)invalid.push(o.id);
  return ok;
 });
 for(let i=0;i<valid.length;i++)for(let j=0;j<i;j++){
  const a=valid[i],b=valid[j];
  if(a.frame!==b.frame)continue;
  const delta=axes.map(k=>Math.abs(a.positionM[k]-b.positionM[k])-(a.half?.[k]||0)-(b.half?.[k]||0));
  const gapM=Math.hypot(...delta.map(v=>Math.max(0,v)))+Math.min(0,Math.max(...delta))-(a.radius||0)-(b.radius||0);
  pairs++;
  const pair={a:a.id,b:b.id,wbs:[a.wbs,b.wbs],frame:a.frame,gapM};
  if(!minimum||minimum.gapM>gapM)minimum=pair;
  if(gapM<reviewGapM-1e-8)findings.push(pair);
 }
 return {pairs,reviewGapM,minimum,findings:findings.sort((a,b)=>a.gapM-b.gapM),invalid,excluded:boxes.filter(b=>!['body','payload'].includes(b.frame)).map(b=>b.id)};
}

function connections(h,g,mel,identity,issue){
 const rows=byWbs(mel.rows),records=mel.harnessEntries,details=mel.assemblyDetails;
 const ports=new Map(g.ports.map(p=>[p.id,p])),boxes=new Map(g.boxes.map(b=>[b.id,b])),used=new Set(),cuts=new Set();
 const links=[],parents=[],routeIds=new Set(),harnessIds=new Set(g.harnesses.map(a=>a.id));
 if(ports.size!==g.ports.length||boxes.size!==g.boxes.length||harnessIds.size!==g.harnesses.length)
  issue('Installation','07.05','Duplicate equipment, port or harness identifier.',true);
 for(const r of records){
  const allocated=!!r.allocationStatus;
  if(!allocated&&!harnessIds.has(r.harnessId))issue('Installation',r.parentWbs,r.id+' has no matching harness.',true);
  if(!near(r.cableMassKg+r.connectorMassKg,r.totalMassKg)||!near(sum(r.routeCuts,c=>c.cutLengthM),r.physicalCutLengthM))
   issue('Accounting',r.parentWbs,r.id+' cut length or termination mass mismatch.',true);
  for(const c of r.routeCuts){
   if(cuts.has(c.id)||!Number.isFinite(c.cutLengthM)||c.cutLengthM<=0)issue('Accounting',r.parentWbs,'Repeated or invalid cut '+c.id+'.',true);
   cuts.add(c.id);if(!allocated)routeIds.add(c.id);
  }
 }
 for(const a of g.harnesses){
  const ends=['from','to'].map(end=>{
   const id=a[end+'PortId'],p=ports.get(id),box=a[end+'BoxId'];
   if(!p||p.boxId!==box||!boxes.has(box)||p.connectorTypeId!==a.connectorTypeId||!point(p.positionM)||!point(p.normal)||used.has(id))
    issue('Installation',a.parentWbs,a.id+' · check '+end+' interface '+id+' on '+box+'.',true);
   used.add(id);
   return {box,port:id};
  });
  const routed=records.filter(r=>r.harnessId===a.id&&!r.allocationStatus);
  if(routed.length&&routed.length!==a.quantity)issue('Installation',a.parentWbs,a.id+' has incomplete assembly coverage.',true);
  links.push({id:a.id,parentWbs:a.parentWbs,ends,quantity:a.quantity,interfaces:a.quantity*a.totalMatedInterfacesPerAssembly,
   connector:a.connectorTypeId,cableKg:a.quantity*a.allocatedCableKg,connectorKg:a.quantity*a.allocatedConnectorKg,
   estimatedKg:a.quantity*(a.estimatedCableKg+a.estimatedConnectorKg),basis:routed.length?identity.integrity.harnessBasis:'Budget allocation',cuts:routed.flatMap(r=>r.routeCuts)});
 }
 for(const id of ports.keys())if(!used.has(id))issue('Installation','07.05','Unused port '+id+'.');
 const integrity=identity.integrity;
 if((integrity.cutCount??0)!==routeIds.size||integrity.allocatedCutCount!==cuts.size-routeIds.size)
  issue('Accounting','07.05','Route and allowance counts differ from the installed configuration.',true);
 for(const [wbs,a] of Object.entries(g.massAccounting)){
  const children=details.filter(d=>d.parentWbs===wbs),entries=records.filter(r=>r.parentWbs===wbs);
  const cableKg=total(children.filter(d=>d.kind==='harness')),connectorKg=total(children.filter(d=>d.kind==='connector'));
  const parentKg=rows.get(wbs)?.extendedMassKg;
  if(!near(cableKg+connectorKg,a.allocatedKg)||entries.length&&!near(total(entries),a.allocatedKg)||
    !Number.isFinite(parentKg)||parentKg<a.allocatedKg-1e-6||wbs==='07.05'&&!near(parentKg,a.allocatedKg))
   issue('Accounting',wbs,'Wire and connector detail does not reconcile to its parent allocation.',true);
  const marginKg=a.allocatedKg-a.estimatedRequiredKg;
  if(marginKg<-.000001)issue('Installation',wbs,'Estimated wiring and terminations exceed the allowance by '+kg(-marginKg)+'. Resolve routing or revise the account.');
  parents.push({wbs,parentKg,cableKg,connectorKg,allocatedKg:a.allocatedKg,estimateKg:a.estimatedRequiredKg,marginKg,basis:a.basis});
 }
 if(!near(total(details.filter(d=>d.parentWbs==='08.01')),rows.get('08.01')?.extendedMassKg))issue('Accounting','08.01','Avionics details differ from their parent.',true);
 const wingLeadKg=total(records.filter(r=>r.parentWbs==='02.01'));
 if(wingLeadKg&&!near(rows.get('02.01')?.extendedMassKg,h.input.solarM2*h.input.pvKgM2+wingLeadKg))
  issue('Accounting','02.01','The blanket and embedded lead masses do not sum to the wing account.',true);
 const unsupported=links.filter(l=>!l.cuts.length);
 if(unsupported.length)issue('Connections','07.05',unsupported.length+' connections have no individual cut record. Confirm the path, restraint and service loop for each.');
 if(integrity.harnessBasis==='Estimated route lengths')issue('Connections','07.05','Route lengths are estimates. Resolve planner conflicts before adopting installed cuts.');
 if(integrity.allocatedCutCount)issue('Connections','07.05',integrity.allocatedCutCount+' additional cuts have only an allocation. Verify the wing interfaces and physical paths.');
 return {parents,links,wingLeadKg,interfaces:sum(links,l=>l.interfaces),ports:ports.size,unsupported:unsupported.length,
  allocated:records.filter(r=>r.allocationStatus).map(({id,fromEquipment,toEquipment,routeCuts,totalMassKg,geometryStatus})=>({id,fromEquipment,toEquipment,routeCuts,totalMassKg,geometryStatus}))};
}

// Reactions can include transferred load. Never sum them as additional mass.
function supports(h,stowed,issue){
 const screen=launchStructure(h),layout=deploymentLayout(h);
 const packages=screen.mounts.map(m=>{
  const mount=layout.mounts.find(a=>a.id===m.id),attachment=mount?.attachment||'service-bus';
  const roots=m.supports.filter(s=>s.role==='root').length;
  const parent=screen.mounts.find(a=>a.id===attachment);
  if(!stowed.rows[m.wbs]||!point(m.centerM)||!(m.kg>0)||!point(m.forceN)||
    !m.supports.length||m.supports.some(s=>!point(s.foot)||!point(s.seat))||!(m.supportSpanM>0)||
    !m.lockCount||(!roots&&!parent?.includesTransferredSolar))
   issue('Structure',m.wbs,m.id+' · verify attachment to '+attachment+', restraint span and stowed load path.');
  return {id:m.id,wbs:m.wbs,attachment,roots,restraints:m.lockCount,spanM:m.supportSpanM,
   supportedKg:m.kg,includesTransferredSolar:m.includesTransferredSolar,forceN:m.forceN,supports:m.supports};
 });
 if(!near(screen.stowedScMassKg,stowed.massKg-stowed.rows['09.01']?.massKg))
  issue('Accounting','09.01','Stowed load model and adapter-free vehicle disagree.',true);
 return {packages,accelerationG:screen.accelerationG,flangeZ:screen.flangeZ,
  basis:'Illustrative quasi-static loads. Packages can carry outboard mass. Loads overlap and do not add to the mass ledger.'};
}

function physicalBasis(r,part,integrity,issue){
 const {wbs,extendedMassKg}=r;
 if(part){
  const pieces=part.pieces.map(p=>{
   const allocated=p.massBasis==='declared-functional-component';
   const measured=p.materialTakeoff?sum(p.materialTakeoff,c=>c.quantity*c.cutLengthM*c.areaMM2*1e-6*c.densityKgM3):p.volumeM3*p.densityKgM3;
   if(!allocated&&!near(p.massKg,measured))issue('Accounting',wbs,p.label+' differs from material volume × density.',true);
   if(!Number.isFinite(p.massKg)||p.massKg<0)issue('Accounting',wbs,'Invalid piece mass for '+p.label+'.',true);
   return {id:p.id,label:p.label,basis:p.massBasis,kg:p.massKg,allocated,frame:part.frame,positionM:p.positionM};
  });
  if(!pieces.length||!near(extendedMassKg,sum(pieces,p=>p.kg))||r.ledgerId!==part.ledgerId)
   issue('Accounting',wbs,'Installation pieces do not reconcile with the assembly.',true);
  const allowanceKg=sum(pieces.filter(p=>p.allocated),p=>p.kg);
  return {basis:allowanceKg?'Mixed takeoff':'Material takeoff',evidence:pieces.length+' installation pieces in the '+part.frame+' frame. '+kg(allowanceKg)+' in functional allowances.',pieces,allowanceKg};
 }
 const tank={'06.06':'06.03','06.07':'06.04','06.08':'06.03, 06.04 and 06.05'}[wbs];
 if(tank)return {basis:'Inventory',evidence:'Contents of '+tank+'. Counted separately from vessel hardware.'};
 if(wbs==='07.05')return {basis:integrity.cutCount?'Cut schedule':'Allowance',evidence:integrity.harnessBasis+'. Cable and mating hardware are included here. Fabric paths remain in 01.04.'};
 if(wbs==='07.03')return {basis:'Allowance',evidence:'Allocated by protected area. No independent shield solid.'};
 if(wbs==='09.01')return {basis:'Launch only',evidence:'Adapter at the launch interface. Removed on release.'};
 if(wbs==='01.05')return {basis:'Shared package',evidence:'Modules at compute and switch ports. Port allocation only.'};
 if(wbs==='03.02')return {basis:'Shared package',evidence:'Thermal hardware and working fluid share a subsystem allowance. Tube geometry alone cannot establish the installed mass.'};
 if(['01.01','01.02'].includes(wbs))return {basis:'Shared package',evidence:'Boards and host hardware split the tray mass. Only one rack slot per tray.'};
 return {basis:'Station model',evidence:r.dimensionBasis||'Equipment envelope at the assigned mass stations.'};
}

export function physicalClosure(h,s=null,mel=buildEquipmentList(h,s)){
 const identity=designIdentity(h),{integrity,vehicleId,missionId,missionCaseId,analysisId,operationsId}=identity;
 const findings=[],issue=(area,wbs,text,blocking=false)=>findings.push({area,wbs,text,blocking});
 const register=byWbs(mel.rows),parts=byWbs(h.cableInstallationHardware?.parts||[]);
 const ledger=new Map(h.massLedger.map(r=>[r.id,r]));
 if(ledger.size!==h.massLedger.length||register.size!==mel.rows.length)issue('Accounting',null,'Duplicate ledger or equipment identifier.',true);
 for(const r of h.massLedger){
  if(r.group==='Margin')continue;
  const members=mel.rows.filter(m=>m.ledgerId===r.id);
  if(!members.length||!near(r.kg,total(members)))issue('Accounting',members[0]?.wbs,r.id+' ledger '+kg(r.kg)+' vs equipment '+kg(total(members))+'.',true);
 }
 const rows=mel.rows.map(r=>{
  const {wbs,item,ledgerId,classification,quantity,extendedMassKg,massBasis,dimensionsM}=r;
  if(ledger.get(ledgerId)?.group!==classification||!massBasis||!point(r.bodyCentroidM)||extendedMassKg<0||
    !near(quantity*r.unitMassKg,extendedMassKg)||!(quantity>0))
   issue('Accounting',wbs,'Missing source, station or inconsistent unit extension.',true);
  if(ledgerId.startsWith('cable-installation:')&&!parts.has(wbs))issue('Accounting',wbs,'Missing installation takeoff.',true);
  return {wbs,item,ledgerId,classification,quantity,kg:extendedMassKg,massBasis,dimensionsM,...physicalBasis(r,parts.get(wbs),integrity,issue)};
 });
 const byGroup=group=>sum(rows.filter(r=>r.classification===group),r=>r.kg);
 const hardwareKg=byGroup('Hardware'),consumablesKg=byGroup('Consumables'),adapterKg=byGroup('Launch only');
 const growthKg=hardwareKg*(h.input.structureMargin??0),dryKg=hardwareKg+growthKg,wetKg=dryKg+consumablesKg,launchKg=wetKg+adapterKg;
 const totals={hardwareKg,growthKg,dryKg,consumablesKg,wetKg,adapterKg,launchKg,residualKg:launchKg-h.launchKg,
  installationKg:sum(rows.filter(r=>r.pieces),r=>r.kg),functionalKg:sum(rows,r=>r.allowanceKg||0)};
 if(!near(ledger.get('margin')?.kg,growthKg)||!near(h.launchKg,launchKg)||!near(h.wetKg,wetKg)||!near(h.dryKg,dryKg)||
  !near(sum(h.massLedger,r=>r.kg),launchKg)||!integrity.ok)issue('Accounting',null,'Check mass growth, dry, wet and launch totals against the vehicle ledger.',true);
 const poses=physicalStates(h,s).map(state=>reconcilePose(h,state,register,issue));
 const mounts=supports(h,poses[0],issue);
 const graph=buildElectricalArchitecture(h),electrical=connections(h,graph,mel,identity,issue);
 const account=h.installedHarnessAccounting;
 if(account&&(!near(total(mel.harnessEntries),account.totalMassKg)||!near(totals.installationKg,account.installationHardwareKg??0)||
   !near(total(mel.harnessEntries.filter(r=>r.parentWbs==='02.01')),account.allocatedIntraArrayHarnessKg??0)))
  issue('Accounting','07.05','Assembly, internal lead or installation totals disagree with the harness schedule.',true);
 const installation=installationScreen(graph.boxes,h.propulsion.tanks);
 for(const id of installation.invalid)issue('Fit',null,'Missing dimensions or station for '+id+'.');
 for(const pair of installation.findings)issue('Fit',pair.wbs[0],pair.a+' / '+pair.b+' · '+(pair.gapM*1000).toFixed(2)+' mm in the '+pair.frame+' frame. Check the shared envelope and installation access.');
 const packaging=(h.assemblyChecks||[]).filter(c=>/^(launch-|payload-accommodation|deployment-clearance|deployed-(height|span)$)/.test(c.id));
 for(const c of packaging)if(c.status!=='meets')issue('Fit',null,c.id.replaceAll('-',' ')+' · '+c.status+' ('+Number(c.actual).toFixed(3)+' vs '+c.required+' '+c.unit+'). '+(c.detail||''));
 const thermal=h.energySystem.thermal;
 const plumbing={type:thermal.kind,fluidKg:thermal.fluidKg??null,lineMetalKg:thermal.lineMetalKg??null,loopFluidKg:thermal.loopFluidKg??null};
 if(thermal.loopFluidKg>0)issue('Connections','03.02','Verify modeled line metal and coolant against routed bores, branches, fittings and flexible sections.');
 issue('Connections','06.02','Feed assemblies include lines and fittings by allowance. Verify routing, isolation and support masses against the installed plumbing.');
 issue('Structure','07.01','Frame and equipment allowances include mounts. Confirm bracket, insert, fastener and restraint quantities against structural drawings.');
 if(!parts.size)issue('Structure','07.05','No separate installation takeoff. Resolve tray supports, service access, retainers and strain relief within the structure and harness allowances.');
 else if(totals.functionalKg>0)issue('Structure',null,kg(totals.functionalKg)+' of installation hardware uses declared component masses. Confirm with supplier data.');
 issue('Structure','07.03','Shielding is an area allowance. Verify coverage, penetrations and attachment details.');
 return {schema:'odc-physical-closure/1',vehicleId,missionId,missionCaseId,analysisId,operationsId,integrity,missionTimeS:s?.t??null,
  totals,rows,poses,electrical,plumbing,installation,mounts,packaging,findings,balanced:!findings.some(f=>f.blocking),
  limitations:'Screening model. Growth follows dry equipment once. Piece, connection and route details are nested in their parent. The 5 mm review band is a study choice. Rigid same-frame box and vessel checks exclude rotating interfaces, continuous sweeps, as-built tolerances, tools, flexible lines and coupled loads.'};
}

const cache=new WeakMap();
function requestAssembly(h,states){
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./physical-worker.js',import.meta.url),{type:'module'});
  const stop=()=>{clearTimeout(timer);worker.terminate()};
  const fail=error=>{stop();reject(error)};
  const timer=setTimeout(()=>fail(Error('Geometry worker timed out')),90000);
  worker.onerror=e=>fail(Error(e.message));
  worker.onmessageerror=()=>fail(Error('Geometry could not be transferred'));
  worker.onmessage=({data})=>{
   stop();
   if(data.assembly)resolve(data.assembly);
   else reject(Error(data.error));
  };
  try{worker.postMessage({hardware:h,states})}catch(e){fail(e)}
 });
}

export function joinAssembly(report,assembly){
 if(!assembly||assembly.vehicleId!==report.vehicleId)throw Error('Geometry does not match the vehicle');
 const findings=report.findings.slice(),add=(area,wbs,text)=>findings.push({area,wbs,text,blocking:false});
 const failed=assembly.checks.filter(c=>!c.ok);
 for(const wbs of new Set(failed.map(c=>c.wbs))){
  const affected=failed.filter(c=>c.wbs===wbs),one=affected[0];
  add('Placement',wbs,affected.length+' placement checks need review, including '+one.id+' at '+one.name+'.');
 }
 const gaps=assembly.sections.filter(c=>c.failedPoses.length);
 if(gaps.length)add('Connections',null,gaps.length+' tube paths miss an endpoint, including '+gaps[0].id+'.');
 for(const a of assembly.alerts){
  if(!a.total)add('Connections',null,'No matching construction record. Review this variant separately.');
  else if(a.paths.length)add('Connections',a.label==='Fluid routing'?'03.02':'07.05',a.label+' · '+a.paths.length+' of '+a.total+' paths flagged, including '+a.paths.slice(0,3).join(', ')+'.');
 }
 const rows=report.rows.map(row=>{
  const match=assembly.matches[row.wbs];
  if(row.basis==='Station model'&&!match?.meshes){
   return {...row,basis:'Envelope only',evidence:'Installed station and envelope. No independent match in the base flight scene. '+row.evidence};
  }
  return row;
 });
 return {...report,rows,assembly,findings};
}

export async function completePhysical(h,s,report=physicalClosure(h,s)){
 const states=physicalStates(h,s),key=JSON.stringify([report.vehicleId,states]);
 let entry=cache.get(h);
 if(!entry||entry.key!==key){
  entry={key,pending:requestAssembly(h,states)};
  cache.set(h,entry);
 }
 try{return joinAssembly(report,await entry.pending)}
 catch(error){
  if(cache.get(h)===entry)cache.delete(h);
  return {...report,assembly:null,findings:[...report.findings,{area:'Placement',wbs:null,
   text:'3D assembly check unavailable. Mesh and pipe continuity are unverified.',blocking:false}]};
 }
}
