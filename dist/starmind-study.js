// SpaceX AI1 feasibility screen. No state from the active mission is mutated.
import {ammoniaVaporPressurePa} from './energy-system.js';
import {orbitWindow} from './starcatcher-benchmark.js';

const sigma=5.670374419e-8;
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const square=x=>x*x;
const mix=(a,b,x)=>a+(b-a)*x;
const flux=(k,b)=>b.epsilon*(sigma*k**4-b.earth)/1000;
export const defaults=Object.freeze({area:'planform',state:'both',beta:75,years:0,view:.25,
 bore:28,panels:1,acceleration:.01,spines:0});
export const trials={
 baseline:defaults,faces:{...defaults,area:'total'},failure:{...defaults,state:'lostA'},
 shadow:{...defaults,beta:0,years:5},revision:{...defaults,bore:56,panels:2}
};
export const choices=[
 ['area','Meaning of 160 m²',['planform','total'],['Panel planform','Total emitting surface']],
 ['state','Coolant system',['both','standby','lostA','lostB'],['Both loops','A on standby pump','Loop A isolated','Loop B isolated']],
 ['beta','Solar beta',[0,45,60,65,75,90],'°'],['years','Service age',[0,1,3,5],' yr'],
 ['view','Mean Earth view',[0,.15,.25,.4,.5],''],['spines','Spines offline',[0,1,2,3,4],''],
 ['bore','Rotary bore per passage',[28,35,42,49,56],' mm'],['panels','Panel area multiplier',[1,1.25,1.5,2,2.5,3],'×'],
 ['acceleration','Transverse acceleration',[.001,.01,.05,.1,1],' m/s²']
];
export const method=[
 'Fixed reference VEH-ACCF3946. The August AI1 ratings set the comparison. The two-sided panel, 128 generic trays, independent loops, temperatures, mission and package are workbench assumptions. Trial changes never resize the flight model.',
 'The 400 V bus supplies 48 V trays and switches and a 28 V service branch. Solve I(V − IR) = P for each dedicated line with hot copper and contact budgets. Other services and primary distribution retain aggregate I²R. Count pump drives, controls, storage and fabric once. Heaters are off. Every endpoint watt and bus loss becomes heat.',
 'Isolate the first or last two columns with their own loop. Keep all switches powered for surviving trays. A transfer assumes the spare starts successfully. No cross-feed, switching delay or automatic recovery is proven. Peak and idle follow the text workload, with equal tray demand and linear fabric load. Missing spine capacity is shared across each leaf.',
 'A circular 550 km orbit uses cylindrical shadow and sun tracking. Apply annual array, coating and pack retention. Use uniform recharge over sunlight and curtail unused generation. Include MPPT and battery losses in the hot case. Array wiring heats the wings. No direct Sun, albedo, attitude error or heater time history is included.',
 'Use the installed pump curve, Darcy losses and rotary passages, holding one drive per operating loop at or below its installed input power. Flow × specific heat × 8 K caps transport. Solve panel temperature with εσT⁴ less absorbed Earth IR (237 W/m² × view × ε). Limit return by the ammonia property window and liquid pressure, then plate and junction limits. Allow bypass mixing at light load.',
 'Changing radiator area scales effective emitting surface and bond conductance. Hold film conductance and pipe topology fixed. Larger bores keep passage length and minor loss coefficients. All such changes need new mass, packaging and pump validation.',
 'Sustained means constant-power equilibrium in both light and shadow with repeated-orbit recharge. Peak duty is a rapid-cycle upper bound using separately evaluated idle and active loads. The single sunlit pulse assumes 15 kJ/K per live tray, 5 K of available sensible storage and immediate access to the cooling ceiling. It excludes startup, local hot spots and control delay.',
 'Equivalent active trays = live trays × sustained fraction between idle and full power. Scale the installed gross arithmetic estimate by equivalent trays / 128. This assumes linear activity and perfect work distribution. It excludes memory, scheduling and customer delivery limits.',
 'Geometry stays at the original installation. Root reactions use a transverse inertial load on each bare leaf or uniform wing. Launch lugs assume equal axial sharing at an illustrative 3 g. Missing strength, restraint, flexibility, dispenser, flutter and dynamic clearance evidence prevents structural acceptance.'
];
export const supplier={title:'NVIDIA · Kyber Galaxy platform announcement',url:'https://nvidianews.nvidia.com/news/nvidia-launches-vera-rubin-nvl72-space-computing-platform-in-partnership-with-spacex',gpu:72,cpu:36};
export const disposition={
 search:'Hold for replanning. Recheck the corridor with all neighboring solids, bends and service motion. A search limit alone does not prove interference.',
 bend:'Reroute with longer exits or wider raceways. Recover the required bend radius and repeat clearance and strain-relief checks.',
 clearance:'Rework the solar root path against its obstacle and retest both polarities through deployment and tracking.',
 service:'Keep the 48 V connector seated. Demonstrate retainer release and 45 mm withdrawal before crediting service access.',
 fluid:'Keep Loop A routing open. Reroute the internal supply and return as a pair, then check bends, wall penetrations, adjacent paths and pressure integrity.',
 retained:'Retain as preliminary geometry. Motion and qualification remain open.'
};
export function actionFor(row){
 if(row.group==='Fluid'&&row.reason)return 'fluid';
 if(row.bendMM)return 'bend';
 if(row.reason)return row.reason==='search-bound'?'search':'clearance';
 return row.service?'service':'retained';
}
function limit(upper,ok){
 if(ok(upper))return upper;
 let lo=0,hi=upper;
 for(let i=0;i<38;i++){const x=(lo+hi)/2;if(ok(x))lo=x;else hi=x;}
 return lo;
}
// Independent single-bank calculation. Keep the fixed mission solver and its
// construction records unchanged. Compare the 28 mm result with installed data.
function pressurePath(t,bore,m){
 const l=t.layout,a=l.rotaryFluidAllocation,{densityKgM3:rho,viscosityPaS:mu}=t.fluid;
 if(l.branches!==1)throw Error('Expected one independent radiator per AI1 loop');
 function section(d,length,k,parallel=1){
  const velocityMS=4*m/(rho*Math.PI*d*d*parallel);
  const re=rho*velocityMS*d/mu,roughness=1.5e-6;
  const turbulent=.25/square(Math.log10(roughness/(3.7*d)+5.74/re**.9));
  const friction=re>0?mix(64/re,turbulent,Math.max(0,Math.min(1,(re-2300)/1700))):0;
  return {velocityMS,pressurePa:.5*rho*square(velocityMS)*(k+friction*length/d)};
 }
 const header=section(l.headerBoreM,l.headerLengthM,8);
 const branch=section(l.branchBoreM,l.branchLineLengthM,l.branchMinorK);
 const radiator=section(l.radiatorTubeBoreM,l.radiatorPathLengthM,4,l.radiatorParallelPaths);
 const rotary=section(bore/1000,a.internalPassageLengthPerBankM+a.externalFeederLengthPerBankM,
  a.seriesMinorLossCoefficientPerBank);
 const coldPlatePa=15000*square(m/(.08*l.coldPlatePathsPerBranch));
 const totalPa=coldPlatePa+sum([header,branch,radiator,rotary].map(x=>x.pressurePa));
 return {header,branch,radiator,rotary,coldPlatePa,totalPa};
}
function operatingLoop(t,bore){
 const freeFlow=t.pump.freeFlowM3S*t.fluid.densityKgM3;
 const max=limit(freeFlow,m=>pressurePath(t,bore,m).totalPa<=t.pump.shutoffPa*(1-square(m/freeFlow)));
 const watts=m=>20+pressurePath(t,bore,m).totalPa*m/(t.fluid.densityKgM3*t.pump.efficiency);
 const flow=limit(max,m=>watts(m)<=1000*t.pumpNominalKW+1e-7);
 const path=pressurePath(t,bore,flow);
 return {flow,pumpKW:watts(flow)/1000,path,pressurePa:t.fluid.inletPressurePa+path.totalPa,
  speed:Math.sqrt(path.totalPa/t.pump.shutoffPa+square(flow/(t.fluid.densityKgM3*t.pump.freeFlowM3S)))};
}
function prepare(p,s){
 const t=p.cooling,e=p.power,f=p.rack.fabric;
 const ids=s.state==='lostA'?[2]:s.state==='lostB'?[1]:[1,2],count=ids.length;
 const trays=p.rack.trays.filter(x=>ids.includes(x.loop));
 const drives=ids.map(id=>p.rack.drives[id===2?2:s.state==='standby'?1:0]);
 const loop=operatingLoop(t,s.bore),flow=loop.flow*count;
 const factor=s.panels*(s.area==='total'?.5:1),planform=p.reported.radiatorStatedAreaM2*factor;
 const perLoopUA=1/(1/t.fluidFilmKWK+1/(t.tubeBondKWK*factor));
 const rawKW=e.bolArrayKW*e.pvRetention**s.years,raw=Math.min(rawKW,e.mppt.inputCapacityKW);
 const arrayK=e.solar.resistanceOhm*1000/(e.solar.count*square(e.mpptV));
 const sunKW=(raw-square(raw)*arrayK)*e.mppt.efficiency;
 const pack=e.batteryKWh*e.batteryRetention**s.years;
 const supplyKW=Math.min(e.pack.dischargeBusLimitKW,pack*e.dischargeC);
 const fLimit=(f.spineCount-s.spines)*f.linksPerLeafSpine*f.portUsableGbps;
 const leafCounts=Array.from({length:f.leafCount},(_,i)=>trays.filter(x=>x.leaf===i+1).length);
 const trafficFraction=Math.min(1,fLimit/(Math.max(...leafCounts)*f.effectivePerWorkerGbps));
 const idleKW=p.trayIdleKw*trays.length+f.idleKW,peakKW=p.trayKw*trays.length+p.activeFabricKW;
 const capacityKW=idleKW+(peakKW-idleKW)*trafficFraction;
 const cp=flow*t.fluid.heatCapacityJkgK/1000;
 const returnMaxK=Math.min(t.coolantOpMaxK,t.fluid.propertyMaxK,
  limit(371.5,k=>k<164||ammoniaVaporPressurePa(k)<=t.fluid.inletPressurePa));
 return {s,count,trays,drives,ids,loop,flow,cp,returnMaxK,transferKW:cp*t.designDeltaK,planform,
  emittingM2:2*planform*count/t.loopCount,ua:count*perLoopUA,epsilon:t.emissivity*t.emissivityRetention**s.years,
  earth:237*s.view,sunKW,rawKW,supplyKW,chargeMaxKW:Math.min(e.pack.chargeBusLimitKW,pack*e.chargeC),
  usableKWh:pack*(e.socMax-e.socMin),orbit:orbitWindow(p.altitudeKm,s.beta),idleKW,peakKW,capacityKW,
  leafCounts,fLimit,trafficFraction,redesign:s.bore!==28||s.panels!==1};
}
// Solve for the low-current root, retaining distinct terminations per load.
function feed(lines,kw,v){
 let amps=0,drop=0,lossKW=0,ratio=0;
 for(const x of lines){
  const disc=v*v-4000*x.ohm*kw;
  if(disc<0)throw Error('No real regulated-feed operating point');
  const a=2000*kw/(v+Math.sqrt(disc));
  amps=Math.max(amps,a);drop=Math.max(drop,a*x.ohm);ratio=Math.max(ratio,a/x.limitA);
  lossKW+=square(a)*x.ohm/1000;
 }
 return {amps,drop,lossKW,ratio};
}
function electrical(p,b,x){
 const e=p.power,v=e.payload.voltageV,u=e.services.voltageV;
 const trayKW=mix(p.trayIdleKw,p.trayKw,x),fabricKW=mix(p.rack.fabric.idleKW,p.activeFabricKW,x);
 const itKW=trayKW*b.trays.length+fabricKW;
 const tray=feed(b.trays,trayKW,v),fabric=feed(p.rack.switches,fabricKW/p.rack.switches.length,v);
 const pump=feed(b.drives,b.loop.pumpKW,u),pumpKW=b.count*b.loop.pumpKW;
 const payloadOut=itKW+tray.lossKW+fabric.lossKW;
 const auxLoss=square(e.auxiliaryKW*1000/u)*e.service.resistanceOhm/e.service.count/1000;
 const serviceOut=e.auxiliaryKW+pumpKW+pump.lossKW+auxLoss;
 const primary=payloadOut/e.payload.efficiency+serviceOut/e.services.efficiency+e.quiescentKW;
 const primaryA=1000*primary/e.primaryV/e.primary.count;
 const primaryLoss=square(primaryA)*e.primary.resistanceOhm*e.primary.count/1000;
 const busKW=primary+primaryLoss,wireKW=tray.lossKW+fabric.lossKW+pump.lossKW+auxLoss+primaryLoss;
 const converterKW=primary-payloadOut-serviceOut;
 const limits=[];
 if(payloadOut>e.payload.capacityKW)limits.push('48 V conversion');
 if(serviceOut>e.services.capacityKW)limits.push('28 V conversion');
 if(Math.max(tray.ratio,fabric.ratio,pump.ratio)>1)limits.push('Contact current');
 if(busKW>e.distribution.capacityKW||primaryA>Math.min(e.primary.currentRatingA,e.distribution.feedRatingA))limits.push('Distribution');
 if(primaryA*e.primary.resistanceOhm>e.primaryV*e.distribution.voltageDropLimitFraction)limits.push('Primary voltage drop');
 if(x>b.trafficFraction+1e-9)limits.push('Fabric uplinks');
 return {itKW,trial:x,trayKW,fabricKW,pumpKW,tray,fabric,pump,payloadOut,serviceOut,primaryA,wireKW,converterKW,busKW,limits};
}

function energy(p,b,busKW){
 const e=p.power,{shadowS,sunS}=b.orbit;
 const eclipseKWh=busKW*shadowS/3600/e.dischargeEff;
 const rechargeKW=eclipseKWh*3600/sunS/e.chargeEff;
 const demandKW=busKW+rechargeKW;
 const usedKW=Math.min(b.sunKW,demandKW);
 const mpptKW=usedKW*(1/e.mppt.efficiency-1);
 const sunlightKW=busKW+mpptKW+rechargeKW*(1-e.chargeEff);
 const shadowKW=shadowS?busKW/e.dischargeEff:0;
 const heatKW=Math.max(sunlightKW,shadowKW);
 const limits=[];
 if(demandKW>b.sunKW+1e-8)limits.push('Solar energy');
 if(eclipseKWh>b.usableKWh)limits.push('Storage');
 if(rechargeKW>b.chargeMaxKW)limits.push('Charge rate');
 if(shadowS&&busKW>b.supplyKW)limits.push('Discharge rate');
 return {busKW,eclipseKWh,rechargeKW,demandKW,mpptKW,sunlightKW,shadowKW,heatKW,limits};
}

function thermal(p,b,heatKW,trayKW){
 const t=p.cooling,contact=t.coldPlateResistanceKPerKWPerTray,stack=contact+t.junctionToColdPlateKPerKWPerTray;
 const maxK=Math.min(b.returnMaxK,t.coldPlateOpMaxK-trayKW*contact,t.junctionLimitK-trayKW*stack);
 const panelCap=q=>Math.min(t.radiatorOpMaxK,maxK-q/(2*b.cp)-q/b.ua);
 const rejectionKW=limit(1000,q=>q<=flux(panelCap(q),b)*b.emittingM2&&panelCap(q)>0);
 const coolingKW=Math.min(b.transferKW,rejectionKW);
 const areaFlux=flux(panelCap(heatKW),b);
 const requiredM2=areaFlux>0&&panelCap(heatKW)>0?heatKW/areaFlux:null;
 const panelK=Math.pow((heatKW*1000/b.emittingM2/b.epsilon+b.earth)/sigma,.25);
 // Treat the ladder above capacity as required conditions, never as a prediction of hardware survival.
 const riseK=heatKW/b.cp,returnK=Math.max(285,panelK+heatKW/b.ua)+riseK/2;
 const junctionK=returnK+trayKW*stack;
 const vaporPa=ammoniaVaporPressurePa(returnK);
 const limits=[];
 if(heatKW>b.transferKW+1e-8)limits.push('Coolant flow');
 if(heatKW>rejectionKW+1e-8)limits.push('Radiator & return temperature');
 if(b.loop.pressurePa>t.fluid.designPressurePa)limits.push('Pressure');
 return {rejectionKW,coolingKW,requiredM2,requiredFlow:heatKW*1000/(t.fluid.heatCapacityJkgK*t.designDeltaK),
  panelK,returnK,riseK,junctionK,vaporPa,limits};
}
function point(p,b,x){
 const supply=electrical(p,b,x),orbit=energy(p,b,supply.busKW);
 const ladder=thermal(p,b,orbit.heatKW,supply.trayKW);
 return {itKW:supply.itKW,supply,orbit,ladder,limits:[...supply.limits,...orbit.limits,...ladder.limits]};
}

function pulses(p,b,idle,peak){
 const top=peak.supply,base=idle.supply,dt=b.orbit;
 const x=(p.reported.itPowerKW-base.itKW)/(top.itKW-base.itKW);
 const average=duty=>energy(p,b,mix(base.busKW,top.busKW,duty));
 // Rapid duty assumes small cycling losses beyond the orbit transaction.
 // This is an optimistic ceiling. Individual pulse and pack limits still apply.
 const instantaneous=top.limits.length===0&&top.busKW-b.sunKW<=b.supplyKW&&
  (!dt.shadowS||top.busKW<=b.supplyKW);
 const sustainable=d=>{
  const o=average(d);
  return !o.limits.length&&o.heatKW<=peak.ladder.coolingKW;
 };
 const duty=instantaneous&&sustainable(0)?limit(1,sustainable):0;
 const deficitKW=Math.max(0,top.busKW-b.sunKW);
 const lossKW=deficitKW*(1/p.power.dischargeEff-1)+Math.min(b.sunKW,top.busKW)*(1/p.power.mppt.efficiency-1);
 const excessKW=Math.max(0,top.busKW+lossKW-peak.ladder.coolingKW);
 const bufferKJ=15*5*b.trays.length;
 const thermalS=excessKW>0?bufferKJ/excessKW:null;
 const packS=deficitKW>0?b.usableKWh*3600*p.power.dischargeEff/deficitKW:null;
 const pulseS=top.limits.length||deficitKW>b.supplyKW?0:Math.min(thermalS??Infinity,packS??Infinity,dt.sunS);
 return {duty,requiredDuty:x<=1&&x>=0?x:null,meanKW:idle.limits.length?0:mix(base.itKW,top.itKW,duty),
  meetsAverage:x>=0&&x<=duty,excessKW,deficitKW,bufferKJ,thermalS,packS,pulseS,
  pulseKWh:deficitKW*pulseS/3600/p.power.dischargeEff};
}
function structure(p,s){
 const g=p.geometry,acc=s.acceleration,perLeaf=g.radiatorKg/(2*g.bank.length);
 const wingMass=g.arrayKg/2,root=g.bodyHeightM/2;
 const wingMomentNm=acc*wingMass*g.wingLengthM/2;
 const bladeMomentNm=acc*perLeaf*sum(g.bank.map(x=>Math.abs(x.station[1])-root));
 return {wingMomentNm,bladeMomentNm,wingShearN:wingMass*acc,bladeShearN:g.radiatorKg*acc/2,
  lugKN:g.wetKg*3*9.80665/g.rootCount/1000,heightExcessM:g.deployed.size[1]-p.reported.deployedHeightM,
  spanExcessM:g.deployed.size[0]-p.reported.deployedSpanM,massMarginKg:g.allowanceKg-g.launchKg,
  fits:g.fairing.fit,stages:g.stage.map(x=>({stage:x.title,second:x.at*g.durationS}))};
}
function scenario(p,s){
 const b=prepare(p,s),idle=point(p,b,0),peak=point(p,b,1);
 const targetX=(p.reported.itPowerKW-b.idleKW)/(b.peakKW-b.idleKW);
 const target=targetX<=1?point(p,b,targetX):null;
 const canRun=!idle.limits.length;
 const x=canRun?limit(1,y=>!point(p,b,y).limits.length):0;
 const ceiling=canRun?point(p,b,x):null;
 const binding=point(p,b,Math.min(1,x+1e-5)).limits;
 const pulse=pulses(p,b,idle,peak);
 const activeTrays=b.trays.length*x;
 const computeTflops=p.fullTflops*activeTrays/p.rack.trays.length;
 const {trays,drives,...conditions}=b;
 return {settings:s,conditions,live:trays.length,activeTrays,computeTflops,idle,peak,target,ceiling,pulse,
  continuousKW:ceiling?.itKW||0,binding:binding.length?binding:['Tray rating'],
  averageMet:target!=null&&!target.limits.length,
  peakAvailable:peak.itKW>=p.reported.peakItPowerKW-1e-6&&pulse.pulseS>0};
}
export function evaluate(p,settings=defaults){
 for(const key of Object.keys(settings))if(!Object.hasOwn(defaults,key))throw new RangeError('Unknown '+key);
 const s={...defaults,...settings};
 for(const [key,,values] of choices)if(!values.includes(s[key]))throw new RangeError('Unsupported '+key);
 const result=scenario(p,s);
 const sweep=[];
 for(const area of ['planform','total'])for(const state of ['both','standby','lostA','lostB']){
  const r=s.area===area&&s.state===state?result:scenario(p,{...s,area,state});
  const b=r.conditions;
  sweep.push({area,state,live:r.live,emittingM2:b.emittingM2,transferKW:b.transferKW,
   rejectKW:r.peak.ladder.rejectionKW,continuousKW:r.continuousKW,activeFraction:r.ceiling?.supply.trial??0,
   peakKW:r.peak.itKW,pulseS:r.pulse.pulseS,binding:r.binding.join(', ')});
 }
 // Keep the mission and the selected failure state constant across this map.
 const map=[];
 for(const bore of choices.find(x=>x[0]==='bore')[2]){
  for(const panels of choices.find(x=>x[0]==='panels')[2]){
   const r=s.bore===bore&&s.panels===panels?result:scenario(p,{...s,bore,panels});
   map.push({bore,panels,continuousKW:r.continuousKW,averageMet:r.averageMet,
    activeTrays:r.activeTrays,computeTflops:r.computeTflops,binding:r.binding.join(', ')});
  }
 }
 return {...result,sweep,map,structure:structure(p,s)};
}
export function study(plant){
 return {schema:'odc-starmind/1',plant,method,supplier,disposition,baseline:evaluate(plant)};
}
