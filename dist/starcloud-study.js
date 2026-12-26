// Starcloud-3 boundary comparison. The installed schedule is read only.
import {energyRuntime,energySolarDelivery,ammoniaVaporPressurePa} from './energy-system.js';
import {earthDiskView} from './physics.js';
import {R,DEG} from './orbit.js';
import {orbitWindow} from './starcatcher-benchmark.js';

export const defaults=Object.freeze({boundary:'it',beta:80,age:0,tilt:0,faces:2,delta:8,
 generationLoad:150,duty:.5,technology:'stretch',pvKg:.35,radKg:.8,
 rigidity:100,accel:.0001,frequency:.02,damping:.02,transfer:.01,
 range:2000,terminals:2,overlap:0,request:200});
export const trials={
 baseline:defaults,array:{...defaults,boundary:'array'},bus:{...defaults,boundary:'bus'},
 burst:{...defaults,boundary:'burst'},eclipse:{...defaults,age:5,beta:0},
 light:{...defaults,tilt:30,delta:14}
};
export const labels={it:'Continuous IT',array:'Array rating',bus:'Continuous bus',burst:'Peak IT'};
export const profiles={
 retained:{name:'Installed remainder'},
 stretch:{name:'1,000 kg budget',dry:800,consumables:80,packWhKg:300},
 frontier:{name:'600 kg budget',dry:480,consumables:48,packWhKg:400}
};
export const choices=[
 ['boundary','Meaning of 235 kW',Object.keys(labels),Object.values(labels)],
 ['generationLoad','IT goal for array case',[75,100,125,150,175,200,235],' kW'],
 ['duty','Peak case active time',[.1,.25,.5,.75,1],['10%','25%','50%','75%','100%']],
 ['tilt','Shared off-Sun angle',[0,15,30,45,55,60,65,70,75,80,90],'°'],
 ['beta','Solar beta',[0,30,45,60,65,70,75,80,90],'°'],['age','Age',[0,1,3,5],' yr'],
 ['faces','Radiating faces',[1,2],['One exposed face','Both faces']],
 ['delta','Allowed coolant rise',[6,8,10,12,14,16],' K'],
 ['technology','Other hardware + fluids',Object.keys(profiles),Object.values(profiles).map(p=>p.name)],
 ['pvKg','Array specific mass',[.15,.25,.35,.5,1,1.5,2.6],' kg/m²'],
 ['radKg','Panel specific mass',[.25,.5,.8,1.2,2,3.6],' kg/m²'],
 ['rigidity','Effective arm EI',[1,10,50,100,250,500,1000],' MN·m²'],
 ['accel','Transverse forcing',[.00001,.0001,.001,.01],' m/s²'],
 ['frequency','Excitation',[0,.01,.02,.05,.1,.2,'resonance'],['Static','10 mHz','20 mHz','50 mHz','100 mHz','200 mHz','At first mode']],
 ['damping','Modal damping',[.005,.01,.02,.05],['0.5%','1%','2%','5%']],
 ['transfer','Tip slope reaching terminal',[0,.001,.01,.1],['Isolated','0.1%','1%','10%']],
 ['range','Relay distance',[500,1000,2000,3000,4000,4500],' km'],
 ['terminals','Working terminals',[2,1,0],''],['overlap','Acquisition overlap',[0,15,35],' s'],
 ['request','Requested downlink',[100,200,1000,8000,20000,25000],' Mbit/s']
];
const sigma=5.670374419e-8;
const sum=xs=>xs.reduce((x,y)=>x+y,0);
function upper(lo,hi,ok){
 if(ok(hi))return hi;
 for(let i=0;i<38;i++){const x=(lo+hi)/2;if(ok(x))lo=x;else hi=x;}
 return lo;
}
function environment(p,s){
 const d=p.input,e=p.energySystem.electrical,t=p.energySystem.thermal;
 const orbit=orbitWindow(d.altitudeKm,s.beta),cos=Math.max(0,Math.cos(s.tilt*DEG));
 const epsilon=d.emissivity*d.emissivityRetention**s.age,alpha=d.absorptivity+d.alphaGrowth*s.age;
 // Sun and panel normal in the same meridian. Tilt toward the orbit plane.
 // A two-sided disk integral also bounds the single emitting face case conservatively.
 const earthView=earthDiskView(Math.cos((s.beta-s.tilt)*DEG),R/(R+d.altitudeKm));
 const directWm2=1361*alpha*cos,albedoWm2=1361*.30*alpha*Math.cos(s.beta*DEG)*earthView;
 const irWm2=237*epsilon*earthView,absorbWm2=directWm2+albedoWm2+irWm2;
 const ratingKW=s.boundary==='array'?p.reported.statedPowerKW:e.bolArrayKW;
 const generationFactor=cos*d.pvRetention**s.age,rawKW=ratingKW*generationFactor;
 const solar=energySolarDelivery(p,rawKW),pack=p.batteryKWh*d.batteryRetention**s.age;
 const cp=t.nominalFlowKgS*t.fluid.heatCapacityJkgK/1000;
 const liquidK=upper(t.fluid.propertyMinK,t.fluid.propertyMaxK,k=>ammoniaVaporPressurePa(k)<=t.fluid.inletPressurePa);
 return {orbit,cos,epsilon,alpha,directWm2,albedoWm2,earthView,irWm2,absorbWm2,ratingKW,rawKW,
  solar,generationFactor,pack,cp,liquidK,flowKW:cp*s.delta};
}

function demand(p,it){
 const {electrical:e,thermal:t,coldControl:c}=p.energySystem;
 const service=e.peakServiceKW-t.pumpNominalKW-c.totalHeaterKW-c.controlKW;
 const a=energyRuntime(p,{loadKW:it+service,itKW:it,loopK:300,radiatorK:300});
 return {itKW:it,busKW:a.busLoadKW,payloadKW:a.payloadBranchOutputKW,serviceKW:a.serviceBranchOutputKW,
  lossesKW:a.harnessLossKW+a.conversionLossKW,auxKW:a.endpointServiceKW+a.pumpKW+a.controlKW};
}

// Constant endpoint loads, or a rapid cycle between two *separately* converted loads.
// Uniform charging during all sunlit seconds. No discharge credit for a peak in sunlight.
function budget(p,s,b,on,duty=1,inverse=false){
 const d=p.input,{electrical:e,thermal:t}=p.energySystem,o=b.orbit;
 const off=duty===1?on:demand(p,p.idleKw),avg=k=>duty*on[k]+(1-duty)*off[k];
 const busKW=avg('busKW'),itKW=avg('itKW'),withdrawKWh=busKW*o.shadowS/3600/d.dischargeEff;
 const chargeKW=withdrawKWh*3600/o.sunS/d.chargeEff,sunBusKW=on.busKW+chargeKW;
 const packKWh=Math.max(withdrawKWh/(d.socMax-d.socMin),o.shadowS?on.busKW/d.dischargeC:0,chargeKW/d.chargeC)/d.batteryRetention**s.age;
 const wire=e.harness.array,k=1000*wire.resistanceOhm/(wire.count*e.source.nominalMppV**2);
 const requiredSolar=load=>{
  const x=(load+chargeKW)/e.mppt.efficiency;
  return 2*x/(1+Math.sqrt(1-4*k*x));
 };
 const requiredKW=requiredSolar(on.busKW),meanRawKW=duty*requiredKW+(1-duty)*requiredSolar(off.busKW);
 const mpptHeatKW=(busKW+chargeKW)*(1/e.mppt.efficiency-1);
 const sunHeatKW=busKW+mpptHeatKW+chargeKW*(1-d.chargeEff);
 const shadowHeatKW=o.shadowS?busKW/d.dischargeEff:0;
 const heatKW=Math.max(sunHeatKW,shadowHeatKW),riseK=heatKW/b.cp;
 const returnLimitK=Math.min(d.coolantOpMaxK,b.liquidK,d.coldPlateOpMaxK-on.itKW/p.trays*t.coldPlateResistanceKPerKWPerTray,
  d.junctionLimitK-on.itKW/p.trays*(t.coldPlateResistanceKPerKWPerTray+t.junctionToColdPlateKPerKWPerTray));
 const areaLimitK=area=>Math.min(d.radiatorOpMaxK,returnLimitK-riseK/2-heatKW*(1/t.fluidFilmKWK+p.radiatorM2/(t.tubeBondKWK*area)));
 const rejection=area=>area*(s.faces*b.epsilon*sigma*Math.max(0,areaLimitK(area))**4-b.absorbWm2)/1000;
 const radiatorKW=rejection(p.radiatorM2);
 const panelK=((1000*heatKW/p.radiatorM2+b.absorbWm2)/(s.faces*b.epsilon*sigma))**.25;
 const returnK=Math.max(285,panelK+heatKW/t.nominalConductanceKWK)+riseK/2;
 const flowRequiredKgS=1000*heatKW/(t.fluid.heatCapacityJkgK*s.delta);
 const blockers=[];
 if(on.payloadKW>e.payload.capacityKW||on.serviceKW>e.service.capacityKW||on.busKW>e.distribution.capacityKW||
    sunBusKW>e.distribution.busbarCapacityKW||requiredKW>e.mppt.inputCapacityKW||
    chargeKW>e.battery.chargeBusLimitKW||(o.shadowS&&on.busKW>e.battery.dischargeBusLimitKW))blockers.push('Power electronics');
 if(riseK>s.delta)blockers.push('Coolant rise');
 if(returnLimitK-riseK<t.fluid.propertyMinK)blockers.push('Cold supply');
 const limits=[...blockers];
 if(packKWh>p.batteryKWh)limits.push('Storage');
 if(requiredKW>b.rawKW)limits.push('Generation');
 if(radiatorKW<heatKW)limits.push('Radiator');
 const row={itKW,busKW,peakBusKW:on.busKW,chargeKW,withdrawKWh,packKWh,sunBusKW,requiredKW,meanRawKW,
  mpptHeatKW,sunHeatKW,shadowHeatKW,heatKW,riseK,flowRequiredKgS,returnLimitK,radiatorKW,panelK,returnK,
  arrayWireKW:meanRawKW-(busKW+chargeKW)/e.mppt.efficiency,lossesKW:avg('lossesKW'),auxKW:avg('auxKW'),limits};
 if(inverse){
  // Re-size only the separate technology budget. Preserve converters, pump and losses.
  const pvKW=s.boundary==='array'?b.ratingKW:requiredKW/Math.max(1e-12,b.generationFactor);
  if(b.generationFactor<1e-8||(s.boundary==='array'&&requiredKW>b.rawKW))blockers.push('Generation');
  const pvM2=b.generationFactor<1e-8&&s.boundary!=='array'?null:p.solarM2*pvKW/e.bolArrayKW;
  let radM2=null;
  if(rejection(1e5)>=heatKW)radM2=upper(0,1e5,x=>rejection(x)<heatKW);
  else blockers.push('Radiator');
  Object.assign(row,{pvM2,radM2,blockers,designPanelK:radM2?areaLimitK(radM2):null});
 }
 return row;
}
function target(p,s,b){
 const rating=p.reported.statedPowerKW;
 const peak=s.boundary==='array'?s.generationLoad:s.boundary==='bus'?
  upper(p.idleKw,p.itKw,x=>demand(p,x).busKW<=rating):rating;
 return budget(p,s,b,demand(p,peak),s.boundary==='burst'?s.duty:1,true);
}
function capacity(p,s,b){
 const check=it=>budget(p,s,b,demand(p,it));
 const powered=r=>!r.limits.some(x=>['Storage','Power electronics','Generation'].includes(x));
 const powerKW=powered(check(p.idleKw))?upper(p.idleKw,p.itKw,x=>powered(check(x))):0;
 const idle=check(p.idleKw);
 if(idle.limits.length)return {kw:0,powerKW,limits:idle.limits,idle:false};
 const kw=upper(p.idleKw,p.itKw,x=>!check(x).limits.length);
 return {kw,powerKW,limits:kw===p.itKw?['Installed IT']:check(kw+.00001).limits,idle:true};
}
export function massTrial(p,s,r){
 const d=p.input,m=profiles[s.technology],growth=1+d.structureMargin;
 const retained=s.technology==='retained',mass=id=>p.massLedger.find(x=>x.id===id).kg;
 const otherDryKg=retained?p.dryKg-mass('margin')-mass('array')-mass('radiator')-mass('battery'):m.dry;
 const consumablesKg=retained?p.wetKg-p.dryKg:m.consumables;
 const batteryKWh=retained?p.batteryKWh:Math.max(10,r.packKWh);
 const batteryKg=batteryKWh*1000/(retained?d.packWhKg:m.packWhKg);
 const availableKg=(p.reported.massKg-consumablesKg)/growth-otherDryKg-batteryKg;
 const invalid=r.pvM2==null||r.radM2==null;
 const arrayKg=r.pvM2==null?null:r.pvM2*s.pvKg,panelKg=r.radM2==null?null:r.radM2*s.radKg;
 const dryKg=invalid?null:otherDryKg+batteryKg+arrayKg+panelKg;
 const wetKg=invalid?null:dryKg*growth+consumablesKg;
 const remaining=invalid?null:p.reported.massKg-wetKg;
 const issues=[...r.blockers];
 if(retained&&r.packKWh>p.batteryKWh)issues.push('Storage');
 if(remaining!=null&&remaining<0)issues.push('Mass');
 return {arrayKg,panelKg,otherDryKg,consumablesKg,batteryKg,batteryKWh,availableKg,wetKg,remaining,
  growthKg:invalid?null:dryKg*d.structureMargin,maxPvKgM2:invalid?null:(availableKg-panelKg)/r.pvM2,
  maxRadKgM2:invalid?null:(availableKg-arrayKg)/r.radM2,
  maxOtherDryKg:invalid?null:availableKg+otherDryKg-arrayKg-panelKg,
  issues,consistent:!issues.length&&!invalid};
}

// Rayleigh estimate with a unit tip-deflection shape on a stepped mass distribution.
// EI is a trial equivalent for the entire deployed arm, including locked joints.
function dynamics(p,s){
 const length=p.dimensions.fullSolarSpanM/2-p.arms.rootX,base=length-p.wingLengthM;
 const mass=id=>p.massLedger.find(x=>x.id===id).kg/2;
 const stiffness=3*s.rigidity*1e6/length**3;
 let modalKg=0,momentKgM=0,participationKg=0;
 for(const [start,len,kg] of [[0,base,mass('radiator')],[base,p.wingLengthM,mass('array')],[0,length,mass('hinges')]]){
  for(let i=0;i<100;i++){
   const x=start+len*(i+.5)/100,u=x/length,phi=u*u*(3-u)/2;
   modalKg+=kg*phi**2/100;momentKgM+=kg*x/100;participationKg+=kg*phi/100;
  }
 }
 const omega=Math.sqrt(stiffness/modalKg),hz=omega/(2*Math.PI),frequency=s.frequency==='resonance'?hz:s.frequency;
 const ratio=frequency/hz,gain=1/Math.hypot(1-ratio**2,2*s.damping*ratio);
 const tipM=gain*s.accel*participationKg/stiffness,tipSlopeUrad=1.5*tipM/length*1e6;
 return {length,stiffness,modalKg,participationKg,hz,frequency,gain,tipM,tipSlopeUrad,
  staticMomentNm:s.accel*momentKgM,settleS:Math.log(50)/(s.damping*omega),
  postTensionS:p.arms.poses.at(-1).seconds*(1-p.arms.stages.find(x=>x.id==='tension').at),
  linear:tipM/length<.05,armKg:mass('radiator')+mass('array')+mass('hinges')};
}
function relay(p,s,v){
 const a=p.optics,base=p.input.opticalJitterUrad,beamUrad=1e6*1.22*1.55e-6/p.input.opticalApertureM;
 const limitUrad=beamUrad/4,jitterUrad=Math.hypot(base,s.transfer*v.tipSlopeUrad/Math.SQRT2);
 const failures=[];
 if(!v.linear)failures.push('Large deflection');
 if(s.range>a.terminalRangeKm)failures.push('Range');
 if(jitterUrad>limitUrad)failures.push('Pointing');
 if(s.terminals===0)failures.push('No terminal');
 const overlapS=s.terminals===2?Math.min(s.overlap,a.acquisitionS):0;
 const lostS=a.cycleS*(1-a.scheduledAvailability)+a.acquisitionS-overlapS;
 const availability=failures.length?0:Math.max(0,1-lostS/a.cycleS);
 const lineMbps=s.terminals?a.terminalGbps*1000:0;
 const downMbps=Math.min(s.request,lineMbps,a.relayDownCapMbps,a.gatewayCapMbps);
 const upMbps=Math.min(a.requestedUpMbps,lineMbps,a.relayUpCapMbps,a.gatewayCapMbps);
 return {failures,overlapS,beamUrad,limitUrad,jitterUrad,spotM:jitterUrad*s.range/1000,
  lightMs:s.range/299.792458,availability,lineMbps,upMbps,downMbps,
  meanDownMbps:downMbps*availability,meanUpMbps:upMbps*availability,
  outageS:failures.length?a.cycleS:lostS,backlogMB:(s.request-availability*downMbps)*a.cycleS/8};
}
function stack(p,goal){
 const f=p.launch,across=2,high=25;
 const [width,depth,height]=p.dimensions.stowed.size;
 const orientations=[[width,depth,height],[width,height,depth],[depth,height,width]].map(([x,y,z])=>({
  acrossM:across*Math.min(x,y),depthM:Math.max(x,y),stackM:z*high,
  diameterM:Math.hypot(across*Math.min(x,y),Math.max(x,y)),heightRatio:z*high/f.heightM
 }));
 // Necessary volume bound only. Give each satellite a full share of
 // the entire cylindrical envelope, before taper, structure and gaps.
 const shareM3=Math.PI*(f.maxDiameterM/2)**2*f.heightM/(across*high);
 const panelM3=p.arms.leafThicknessM*p.radiatorM2;
 return {across,high,pitchM:f.heightM/high,shareM3,panelM3,
  maxGaugeM:shareM3/p.radiatorM2,trialGaugeM:goal.radM2?shareM3/goal.radM2:null,
  serviceDiameterM:2*p.arms.packageRadiusM,
  massKg:p.wetKg*across*high,targetKg:p.reported.massKg*across*high,orientations,
  boundingFit:orientations.some(x=>x.diameterM<=f.maxDiameterM&&x.stackM<=f.heightM)};
}
export function solve(p,settings={}){
 const s={...defaults,...settings};
 for(const key of Object.keys(settings))if(!Object.hasOwn(defaults,key))throw new RangeError('Unknown Starcloud setting '+key);
 for(const [key,,values] of choices)if(!values.includes(s[key]))throw new RangeError('Invalid Starcloud setting '+key);
 const b=environment(p,s),r=target(p,s,b),v=dynamics(p,s);
 return {settings:s,environment:b,goal:r,capacity:capacity(p,s,b),design:massTrial(p,s,r),
  vibration:v,optical:relay(p,s,v),stack:stack(p,r)};
}
const values=key=>choices.find(x=>x[0]===key)[2];
export function evaluate(p,settings={}){
 const result=solve(p,settings),s=result.settings;
 const boundaries=Object.keys(labels).map(boundary=>{
  const trial={...s,boundary},b=environment(p,trial),r=target(p,trial,b),c=capacity(p,trial,b),m=massTrial(p,trial,r);
  return {boundary,meanITKW:r.itKW,busKW:r.busKW,solarKW:b.rawKW,heatKW:r.heatKW,continuousKW:c.kw,electricalKW:c.powerKW,
   limits:r.limits.join(', '),requiredPvM2:r.pvM2,requiredRadM2:r.radM2,trialWetKg:m.wetKg,issues:m.issues.join(', ')};
 });
 const angles=values('tilt').map(tilt=>{
  const trial={...s,tilt},b=environment(p,trial),c=capacity(p,trial,b),r=target(p,trial,b);
  return {tilt,rawKW:b.rawKW,netKW:b.solar.busKW,absorbedKW:b.absorbWm2*p.radiatorM2/1000,
   radiatorKW:r.radiatorKW,continuousKW:c.kw,limits:c.limits.join(', ')};
 });
 const map=values('radKg').flatMap(radKg=>values('pvKg').map(pvKg=>{
  const m=massTrial(p,{...s,pvKg,radKg},result.goal);
  return {pvKg,radKg,wetKg:m.wetKg,consistent:m.consistent,issues:m.issues.join(', ')};
 }));
 return {...result,boundaries,angles,map};
}
export const method=[
 'Use the October tour figures as comparison points. The current concept page describes a 2,000+ kg class spacecraft. The 2,000 kg line here is a study target. Treat the May revision separately. The workbench allocates the rack, pump, panel area, geometry and power electronics.',
 'Continuous IT feeds the payload. Continuous bus includes service loads and electrical losses. Array rating substitutes a 235 kW normal-incidence beginning-of-life source cap before wiring and MPPT. The peak case cycles between full and powered idle, averaging their separately converted loads. Both endpoints must fit instantaneous electrical ratings. No transient hot-spot or buffer validation is implied.',
 'Use one common normal for both photovoltaic and radiator sections at zero relative pitch. Tilt from the Sun toward the orbital plane. Use cylindrical eclipse and peak Earth disk view, 237 W/m² IR, 0.30 albedo and 1,361 W/m² direct flux. Hold that hot view even in shadow as a bound. The one-face penalty retains all absorbed heat. Ignore local shadow, pointing errors and cold survival.',
 'Use the reference 400 V network with heaters off, full service and a duty pump. Recharge uniformly in sunlight. Charge and discharge efficiencies include battery conversion. Apply age retention to arrays, coating and storage. Source wire losses heat the wings. Compare bus plus MPPT and charging losses against bus plus eclipse discharge losses, then size for the larger heat load.',
 'Heat transport is flow × heat capacity × allowed rise. Hold pump flow fixed. Return temperature includes half the actual rise and the film and bond drops. Bond conductance scales with area. Limit return by liquid pressure, the 315 K property ceiling, plates and junctions. Radiator output is area × (faces × εσT⁴ − absorbed flux). A larger permitted rise requires a new loop specification.',
 'The separate mass trial sizes PV for the peak sunlit demand and panels for the hot balance. The array case preserves the stated rating. Retain conversion ratings and thermal paths. Apply 15% dry growth once. New budgets include a smaller pack sized for eclipse energy, charge and discharge with a 10 kWh floor. No cost, lifetime, propulsion or material feasibility is inferred.',
 'The launch screen compares non-nesting rectangular boxes in all three stacking directions. A separate optimistic volume bound shares one 8 m × 17.24 m cylinder equally among 50 vehicles. Even that overstates the space available to uncompressed radiator panels alone. The sampled fold geometry supplies an independent diameter at the extreme service lanes.',
 'The native mechanism supplies the folded and deployed frames. Evaluate one representative translated cable lane and one mirrored U-hose per hinge at each pose. Radius and length do not prove adjacent clearances, pressure integrity, fatigue or deployment reliability.',
 'Estimate the first bending mode with a cantilever shape u²(3 − u)/2, u = distance / length. Use one effective stiffness for the locked chain, distributed panels and hinges, and harmonic base acceleration. Exclude flexible plumbing, harnesses and bus modes. A 5% tip-to-span ratio flags departure from the small-motion screen.',
 'Combine base jitter with a trial fraction of RMS tip slope. Gate at one quarter of 1.22λ/D using a 1.55 μm workbench optical proxy. One relay path carries traffic. The second can acquire the next link in advance. No second stream, RF fallback, clear line of sight, receiver sensitivity or contracted service is assumed.'
];
export const study=p=>({schema:'odc-starcloud/1',plant:p,method,profiles,baseline:evaluate(p),
 trials:Object.fromEntries(Object.entries(trials).map(([key,s])=>[key,solve(p,s)]))});
