// Inspect a private copy of the flight model. Do not move the live scene or
// ask the native route planners to reinterpret an estimate as an installation.
import * as T from './vendor/three.module.js';
import {makeCraft} from './craft.js';
import {selectPartGeometry} from './part-model.js';
import {buildPartsCatalog} from './parts-catalog.js';
import {componentMassProperties} from './component-stations.js';
import {deploymentLayout,leafPose} from './deployment.js';
import {buildElectricalArchitecture} from './electrical-architecture.js';
import {matchStarmindConstruction} from './starmind-construction-cache.js';
import {designIdentity} from './design-contract.js';

const vec=a=>new T.Vector3(...a),world=o=>new T.Vector3().setFromMatrixPosition(o.matrixWorld);
const toleranceM=.0001;

function screenFluid(lines,pose,sections){
 for(const c of lines){
  const path=c.tube.sampledPoints().map(p=>p.clone().applyMatrix4(c.tube.mesh.matrixWorld));
  const gap=path.length<2?Infinity:Math.max(world(c.a).distanceTo(path[0]),world(c.b).distanceTo(path.at(-1)));
  const id=c.id,kind=c.part==='propulsion'?'Propellant':c.fluidKind==='sealed-heat-pipe'?'Heat pipe':'Coolant';
  const row=sections[id]??={id,kind,maxEndpointErrorM:0,failedPoses:[]};
  if(!Number.isFinite(gap)||gap>toleranceM)row.failedPoses.push(pose);
  row.maxEndpointErrorM=Math.max(gap,row.maxEndpointErrorM);
  if(pose==='Deployed'){
   row.lengthM=0;
   for(let i=1;i<path.length;i++)row.lengthM+=path[i].distanceTo(path[i-1]);
  }
 }
}

// The family renderer merges all tray boxes in one indexed mesh. Check each
// box separately. The centroid of the complete batch can hide a swapped tray.
function trayBounds(f){
 const out=[],count=new T.BoxGeometry().attributes.position.count;
 f.root.traverse(o=>{
  if(!o.userData.installedTrayRow)return;
  const a=o.geometry.attributes.position;
  for(let j=0;j+count<=a.count;j+=count){
   const box=new T.Box3();
   for(let k=j;k<j+count;k++)box.expandByPoint(new T.Vector3().fromBufferAttribute(a,k));
   out.push({object:o,box});
  }
 });
 return out;
}

export function screenAssembly(h,states){
 const factory=makeCraft(h,{installElectrical:false,planFluidRoutes:false});
 const catalog=buildPartsCatalog(h),matches={},checks=[],sections=Object.create(null),alerts=[];
 const layout=deploymentLayout(h),trays=trayBounds(factory),batteries=[],bars=[];
 factory.root.traverse(o=>{
  if(o.isMesh&&o.userData.materialRole==='battery-case')batteries.push(o);
  if(o.isMesh&&['Allocated telescoping launch restraint','Appendage root support','Retracting launch lock','Face-mounted bearing'].includes(o.name))bars.push(o);
 });
 factory.positionPanels(1);factory.setCoreView?.(false);
 if(factory.service)factory.service.visible=true;
 if(factory.gyroPack)factory.gyroPack.visible=true;
 for(const part of catalog.records.filter(r=>r.category==='flight'&&r.wbs&&r.render?.family==='flight'&&!r.render.unavailable)){
  if(!/^[0-9]{2}\.[0-9]{2}$/.test(part.wbs))continue;
  const result=selectPartGeometry({factory,family:'flight',h},part);
  matches[part.wbs]={meshes:result.meshes.length,contextOnly:result.contextOnly,status:result.geometryStatus};
 }
 const check=(name,wbs,test,id,errorM)=>checks.push({name,wbs,test,id,errorM,ok:Number.isFinite(errorM)&&errorM<=toleranceM});
 const angles=[...states.filter(p=>['Stowed','Half deployed','Deployed','Mission instant'].includes(p.name)),
  {name:'Quarter deployed',deployment:.25},{name:'Three quarters',deployment:.75}];
 for(const p of angles){
  const {name,deployment,attitude}=p;
  factory.positionPanels(deployment,attitude);
  factory.root.updateMatrixWorld(true);
  const props=componentMassProperties(h,p.remainingKg,deployment,p.adapterAttached,true,attitude);
  const stations=wbs=>props.rows.find(r=>r.wbs===wbs)?.stationsM||[];
  const slots=stations('01.01');
  check(name,'01.01','Tray count','Rack',slots.length===trays.length&&slots.length===h.trays?0:null);
  for(let i=0;i<slots.length;i++){
   const tray=trays[i];
   const error=tray?tray.box.distanceToPoint(vec(slots[i]).applyMatrix4(tray.object.matrixWorld.clone().invert())):null;
   check(name,'01.01','Station inside chassis','Tray '+(i+1),error);
  }
  const available=new Set(batteries);
  for(const [i,station] of stations('02.02').entries()){
   const pos=vec(station),nearest=[...available].sort((a,b)=>world(a).distanceToSquared(pos)-world(b).distanceToSquared(pos))[0];
   available.delete(nearest);
   check(name,'02.02','Battery center','Pack '+(i+1),nearest?world(nearest).distanceTo(pos):null);
  }
  for(const [id,wbs] of [['fuel','06.03'],['oxidizer','06.04'],['helium','06.05']]){
   const tank=factory.tankMap?.[id],station=stations(wbs)[0];
   check(name,wbs,'Pressure vessel center',id,tank&&station?world(tank).distanceTo(vec(station)):null);
  }
  for(const [i,panel] of (factory.panels||[]).entries()){
   const d=panel.descriptor;
   if(!d||!panel.surface)continue;
   const pose=leafPose(layout,d,deployment,h.input.solarTiltDeg,attitude);
   check(name,d.type==='pv'?'02.01':'03.01','Panel pivot frame','Panel '+(i+1),world(panel.surface).distanceTo(new T.Vector3(pose.x,pose.y,pose.z)));
  }
  // Family support rods run along local Y. Compare the actual seat end
  // with the load model, including any fixed collector pedestal at the foot.
  if(name==='Stowed'){
   const availableBars=new Set(bars);
   for(const m of layout.mounts)for(const [i,s] of m.supports.entries()){
    const target=vec(s.seat),restraint=s.role==='restraint';
    let dist=Infinity,best=null;
    for(const bar of availableBars){
     if(restraint!==['Allocated telescoping launch restraint','Retracting launch lock'].includes(bar.name))continue;
     const end=y=>new T.Vector3(0,y,0).applyMatrix4(bar.matrixWorld).distanceTo(target);
     const gap=Math.min(end(.5),end(-.5));
     if(gap<dist){dist=gap;best=bar}
    }
    if(best)availableBars.delete(best);
    check(name,m.kind==='solar'?'02.01':'03.01','Support seat',m.id+' '+s.role+' '+(i+1),best?dist:null);
   }
  }
  screenFluid(factory.fluidConnections||[],name,sections);
 }
 if(h.architectureFamilyId==='starmind-cross'){
  const asset=matchStarmindConstruction(h,buildElectricalArchitecture(h));
  if(asset){
   for(const [label,items,bad] of [
    ['Electrical routing',asset.electrical,c=>c.planningIssues?.length],
    ['Service withdrawal',asset.electrical,c=>c.servicePlanningIssues?.length],
    ['Fluid routing',asset.fluid,c=>c.routingPlan?.ok===false]
   ])alerts.push({label,total:items.length,paths:items.filter(bad).map(c=>c.id)});
  }else alerts.push({label:'No matching route capture',total:0,paths:[]});
 }
 return {vehicleId:designIdentity(h).vehicleId,matches,toleranceM,poses:angles.map(p=>p.name),checks,sections:Object.values(sections),alerts,
  scope:'Base flight meshes and tube endpoints at six samples. Electrical solids, final pipe detours and launcher geometry are outside this pass. Mesh counts are drawing objects, not unit counts. A station or visible shape does not verify a mount, supplier mass or continuous clearance.'};
}
