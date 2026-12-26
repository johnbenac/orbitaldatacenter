import {R,MU,DEG} from './orbit.js';

const sigma=5.670374419e-8;
export const settings=Object.freeze({
 coldC:100,hotC:150,approachK:5,efficiency:.55,load:1,beta:0,faces:2,
 panelDensity:3.6,passiveKg:0,interruptS:0,solarFraction:1
});
export const choices=[
 ['load','IT demand',[.5,.75,.9,1],'%',100],
 ['coldC','Cold store',[70,80,90,100],' °C'],
 ['hotC','Hot radiator',[110,120,130,140,150,160,170,180],' °C'],
 ['efficiency','Fraction of Carnot COP',[.35,.45,.55,.65,.75],'%',100],
 ['approachK','Approach per exchanger',[0,5,10],' K'],
 ['faces','Emitting faces',[1,2],''],
 ['panelDensity','Panel mass per planform',[1.8,3.6,7.2,15,30,60,90],' kg/m²'],
 ['passiveKg','Passive transport allowance',[0,150,300,450,625],' kg'],
 ['beta','Absolute solar beta',[0,30,45,60,70],'°'],
 ['solarFraction','Solar bus availability',[.75,.9,1],'%',100],
 ['interruptS','Compressor trip at entry',[0,60,300,600],' s']
];
const references=[
 ['Star Catcher · self-powered 250 kW node','https://www.star-catcher.com/news/the-orbital-data-center-power-problem-and-how-to-solve-it'],
 ['NIST · saturated water and steam, Table 1','https://www.nist.gov/system/files/documents/srd/NISTIR5078-Tab1.pdf'],
 ['NIST · ammonia phase change data','https://webbook.nist.gov/cgi/cbook.cgi?ID=C7664417&Mask=4'],
 ['NASA · heat pipe material compatibility','https://llis.nasa.gov/lesson/698'],
 ['NASA · fluid and envelope screening, p. 91','https://tfaws.nasa.gov/wp-content/uploads/Heat-Pipes-Short-Course.pdf#page=91']
];
const basis=[
 'The self-powered study uses 250 kW average electrical power, PUE 1.3, about 1,100 m² of solar array, 41.1 kg/kW total and roughly 2.5 kg/kW for active thermal equipment. The 100 to 150 °C lift is approximate. The paper does not specify our cycle, flight materials or installed plumbing.',
 'Matched load includes the selected fraction of 192.31 kW IT, peak service endpoints and controls. The electrical boundary starts at the regulated bus. Equal-current I²R, converter losses and quiescent power enter the cold store. Work at the compressor terminals goes directly to the hot store. Solar conversion and pack losses are accounted upstream and require separate cooling.',
 'Cooling COP = assumed fraction × evaporator K / (condenser K − evaporator K). Use equal exchanger approaches on both sides. Iterate compressor work W = (bus power − W) / COP including drive and harness losses. This is an effective electric COP. The original mission simulation retains its fixed COP allocation.',
 'Passive heat transport has no compressor, a 5 K cold-to-panel drop and the selected mass allowance. Both radiators reject ε × (σT⁴ − 237 × 0.25) watts per emitting m² at beginning of life. Assume edge-on sunlight, no albedo and a mean Earth view factor of 0.25. No heat pump or passive transport article is qualified.',
 'Compare the mass of panels, array including allocated leads, usable battery, thermal equipment and dedicated feeds. Keep all other vehicle mass common, including rotary hardware. Scale array and pack from installed specific masses, with the same incident flux, charging losses and eclipse. Retain one pump and its wiring. Capacity overruns require redesign and make this estimate optimistic. No credit for deleting existing flight hardware.',
 'The circular 550 km orbit uses cylindrical Earth shadow at fixed beta. Required recharge includes both pack losses. The transient starts at maximum state of charge, runs eclipse then sunlight and caps current, available energy, work and heat transfer. A trip starts at orbit entry even if there is no eclipse. The controller uses 5 K recovery feedback and sheds compute before cooling or services.',
 'Two thermal stores use installed radiator capacity and loop hardware plus 0.75 kJ/kg K for compute and host assemblies. Use the active design area capped at installed planform as a fixed connected fraction. Isolation hardware is assumed. Integrate sensible heat every 2 seconds with exact eclipse transitions. The trace stops at zero lift. Temperatures outside hardware limits do not predict survival.',
 'The water pressure screen assumes saturated suction, saturated liquid at condenser exit and isenthalpic throttling. A separate liquid-water loop screen uses 10 K rise, 4.2 kJ/kg K, 920 kg/m³, Darcy factor 0.02 and 60% circulation efficiency. The latter estimates additional loads only. Passage details, pump curves, line losses outside the stated paths, liquid charge and compatibility need independent evidence.'
];
export function orbitWindow(altitudeKm,beta){
 const a=R+altitudeKm,r=R/a,critical=Math.asin(r)/DEG;
 const periodS=2*Math.PI*Math.sqrt(a**3/MU);
 const shadowS=beta>=critical?0:periodS/Math.PI*Math.acos(Math.sqrt(1-r*r)/Math.cos(beta*DEG));
 return {altitudeKm,beta,periodS,shadowS,sunS:periodS-shadowS,critical};
}
function bus(h,it,work){
 const branch=(kw,wire,eff)=>(kw+kw*kw*wire.kwLossFactor)/eff;
 const primary=branch(it,h.payload,h.payloadEfficiency)+branch(h.serviceKW,h.service,h.serviceEfficiency)+
  branch(work,h.motor,h.driveEfficiency)+h.quiescentKW;
 return primary+h.primary.kwLossFactor*primary*primary;
}
const atLimit=(max,ok)=>{
 if(ok(max))return max;
 if(!ok(0))return 0;
 let a=0,b=max;
 for(let i=0;i<38;i++){
  const m=(a+b)/2;
  if(ok(m))a=m;else b=m;
 }
 return a;
};
const flux=(h,s,K)=>s.faces*h.emissivity*(sigma*K**4-237*.25)/1000;
export function cycle(s,coldK,hotK){
 const evaporatorK=coldK-s.approachK,condenserK=hotK+s.approachK;
 const liftK=condenserK-evaporatorK;
 if(!(liftK>0&&evaporatorK>0))return {liftK,evaporatorK,condenserK,carnot:null,cop:null};
 const carnot=evaporatorK/liftK;
 return {liftK,evaporatorK,condenserK,carnot,cop:s.efficiency*carnot};
}

function size(inst,s,o,active){
 const {nominal:h,audit:a}=inst;
 const itKW=h.itKW*s.load,hotC=active?s.hotC:s.coldC-5;
 const therm=active?cycle(s,s.coldC+273.15,hotC+273.15):null;
 let workKW=0;
 if(active){
  for(let i=0;i<32;i++){
   const next=(bus(h,itKW,workKW)-workKW)/therm.cop;
   if(Math.abs(next-workKW)<1e-10)break;
   workKW=next;
  }
 }
 const busKW=bus(h,itKW,workKW),coldKW=busKW-workKW;
 if(active&&Math.abs(coldKW-therm.cop*workKW)>1e-7)throw Error('Cycle balance did not converge.');
 const driveInputKW=(workKW+h.motor.kwLossFactor*workKW**2)/h.driveEfficiency;
 const netFluxKWm2=flux(h,s,hotC+273.15),areaM2=busKW/netFluxKWm2;
 const eclipseKWh=busKW*o.shadowS/3600,drawKWh=eclipseKWh/h.dischargeEff;
 const rechargeKW=drawKWh*3600/(h.chargeEff*o.sunS),generationKW=busKW+rechargeKW;
 const packKWh=drawKWh/(h.socMax-h.socMin),solarM2=generationKW*h.pvM2/(h.solarKW*s.solarFraction);
 const mass={panel:areaM2*s.panelDensity,pv:solarM2*h.pvKg/h.pvM2,battery:packKWh*h.packKg/h.packKWh,
  transport:active?h.pumpKg:s.passiveKg,feeds:active?a.thermalFeedKg:0};
 const massKg=Object.values(mass).reduce((x,y)=>x+y,0);
 const junctionC=s.coldC+itKW/h.trayCount*h.contactKPerKW;
 const margins={panelM2:h.panelM2-areaM2,solarKW:h.solarKW*s.solarFraction-generationKW,
  storageKWh:h.packKWh-packKWh,dischargeKW:o.shadowS? h.dischargeKW-busKW:null,chargeKW:h.chargeKW-rechargeKW,
  distributionKW:h.distributionKW-busKW,junctionK:h.junctionLimitK-273.15-junctionC,panelK:h.radiatorLimitK-273.15-hotC};
 if(active)Object.assign(margins,{coldKW:h.coldKW-coldKW,motorKW:h.driveKW-workKW,
  converterKW:h.driveLimitKW-driveInputKW*h.driveEfficiency,feedKW:h.motor.ratingKW-workKW});
 const violations=Object.keys(margins).filter(k=>margins[k]!=null&&margins[k]<-1e-7);
 return {itKW,hotC,therm,workKW,busKW,coldKW,driveInputKW,hotKW:workKW+coldKW,pue:busKW/itKW,
  lossesKW:busKW-itKW-workKW-h.serviceKW,netFluxKWm2,areaM2,solarM2,packKWh,drawKWh,eclipseKWh,rechargeKW,
  generationKW,mass,massKg,junctionC,margins,violations};
}
function compare(inst,s,o){
 const active=size(inst,s,o,true),passive=size(inst,s,o,false);
 const areaSavedM2=passive.areaM2-active.areaM2;
 const savingKg=passive.massKg-active.massKg;
 const addedKg=areaSavedM2*s.panelDensity-savingKg;
 const breakEvenKgM2=areaSavedM2>1e-8?addedKg/areaSavedM2:null;
 return {active,passive,areaSavedM2,addedKg,savingKg,breakEvenKgM2};
}

// One orbit with finite stores and the actual installed electrical limits.
// Signed energy residuals are in kWh and include both changes in stored heat.
export function simulate(h,s,o,design,dt=2){
 if(!(dt>=.25&&dt<=10))throw RangeError('Integration step outside comparison range.');
 const initial=h.socMax*h.packKWh,floor=h.socMin*h.packKWh;
 const panelM2=Math.min(design.areaM2,h.panelM2);
 const startCold=s.coldC+273.15,startHot=s.hotC+273.15;
 let cold=startCold,hot=startHot,pack=initial,minimum=initial,peakCold=cold,peakHot=hot,time=0;
 let unservedKWh=0,busKWh=0,netKWh=0,pvKWh=0,lossKWh=0,workKWh=0,movedKWh=0;
 let firstShedS=null,next=0,atSunrise=o.shadowS?null:initial;
 const samples=[{time:0,soc:h.socMax,coldC:s.coldC,hotC:s.hotC}];
 const rated=Math.min(h.driveKW,h.motor.ratingKW,atLimit(h.driveKW,w=>w+w*w*h.motor.kwLossFactor<=h.driveLimitKW));
 while(time<o.periodS){
  const shadow=time<o.shadowS,trip=time<s.interruptS;
  const end=Math.min(time+dt,o.periodS,shadow?o.shadowS:Infinity,trip?s.interruptS:Infinity);
  const sec=end-time,hours=sec/3600;
  const solar=shadow?0:h.solarKW*s.solarFraction;
  const available=Math.min(h.distributionKW,solar+Math.min(h.dischargeKW,Math.max(0,pack-floor)*h.dischargeEff/hours));
  const {cop}=cycle(s,cold,hot);
  if(!cop)break;
  const desired=Math.max(0,Math.min(h.coldKW,design.coldKW+(cold-startCold)*h.coldKW/5));
  // Avoid extrapolating the compressor through zero lift. No free cooling path assumed.
  const request=trip||!cop?0:Math.min(rated,desired/cop);
  const w=atLimit(request,x=>bus(h,0,x)<=available);
  const it=atLimit(design.itKW,x=>bus(h,x,w)<=available);
  const on=bus(h,0,0)<=available,demand=on?bus(h,it,w):0;
  const q=on?w*(cop||0):0;
  const charge=Math.min(h.chargeKW,Math.max(0,solar-demand),Math.max(0,initial-pack)/(hours*h.chargeEff));
  const discharge=Math.max(0,demand-solar);
  pack+=(charge*h.chargeEff-discharge/h.dischargeEff)*hours;
  minimum=Math.min(minimum,pack);
  if(end===o.shadowS)atSunrise=pack;
  const reject=panelM2*flux(h,s,hot);
  cold+=sec*(demand-w-q)/h.coldKJK;
  hot+=sec*(q+w-reject)/h.hotKJK;
  peakCold=Math.max(peakCold,cold);peakHot=Math.max(peakHot,hot);
  busKWh+=demand*hours;workKWh+=w*hours;movedKWh+=q*hours;netKWh+=reject*hours;
  pvKWh+=(Math.min(demand,solar)+charge)*hours;
  lossKWh+=(charge*(1-h.chargeEff)+discharge*(1/h.dischargeEff-1))*hours;
  if(it<design.itKW-1e-6&&firstShedS===null)firstShedS=time;
  unservedKWh+=(design.itKW-it)*hours;
  time=end;
  if(time>=next||time===o.shadowS||time===o.periodS||time===s.interruptS||cold>=hot+2*s.approachK){
   samples.push({time,soc:pack/h.packKWh,coldC:cold-273.15,hotC:hot-273.15,itKW:it,workKW:w,busKW:demand,movedKW:q,netKW:reject});
   next=time+30;
  }
 }
 const coldKWh=(cold-startCold)*h.coldKJK/3600,hotKWh=(hot-startHot)*h.hotKJK/3600;
 return {samples,dt,panelM2,peakColdC:peakCold-273.15,peakHotC:peakHot-273.15,minSoc:minimum/h.packKWh,
  sunriseSoc:atSunrise==null?null:atSunrise/h.packKWh,finalSoc:pack/h.packKWh,rechargeGapKWh:initial-pack,firstShedS,
  unservedKWh,elapsedS:time,complete:time===o.periodS,workKWh,movedKWh,busKWh,pvKWh,lossKWh,netKWh,coldKWh,hotKWh,
  thermalResidualKWh:busKWh-netKWh-coldKWh-hotKWh,electricalResidualKWh:initial+pvKWh-pack-lossKWh-busKWh};
}

// NISTIR 5078 Table 1, selected saturation states. °C, absolute MPa,
// saturated-liquid enthalpy and saturated-vapour enthalpy in kJ/kg, vapour kg/m³.
const water=[
 [60,.019946,251.18,2608.8,.13043],[65,.025042,272.12,2617.5,.16146],
 [70,.031201,293.07,2626.1,.19843],[75,.038595,314.03,2634.6,.24219],
 [80,.047414,335.01,2643,.29367],[85,.057867,356.01,2651.3,.35388],
 [90,.070182,377.04,2659.5,.42390],[95,.084608,398.09,2667.6,.50491],
 [100,.10142,419.17,2675.6,.59817],[110,.14338,461.42,2691.1,.82693],
 [115,.16918,482.59,2698.6,.96540],[120,.19867,503.81,2705.9,1.1221],
 [125,.23224,525.07,2713.1,1.2987],[130,.27028,546.38,2720.1,1.4970],
 [135,.31323,567.74,2726.9,1.7190],[140,.36154,589.16,2733.4,1.9667],
 [145,.41568,610.64,2739.8,2.2423],[150,.47616,632.18,2745.9,2.5481],
 [155,.54350,653.79,2751.8,2.8863],[160,.61823,675.47,2757.4,3.2596],
 [165,.70093,697.24,2762.8,3.6707],[170,.79219,719.08,2767.9,4.1222],
 [175,.89260,741.02,2772.7,4.6182],[180,1.0028,763.05,2777.2,5.1588],
 [185,1.1235,785.19,2781.4,5.7504],[190,1.2552,807.43,2785.3,6.3954]
];
function workingFluids(a,active){
 const {evaporatorK,condenserK}=active.therm;
 const state=K=>water.find(v=>Math.abs(v[0]+273.15-K)<1e-6);
 const low=state(evaporatorK),high=state(condenserK);
 if(!low||!high)throw Error('Unavailable saturation state.');
 const kgS=active.coldKW/(low[3]-high[2]);
 const liquidKgS=active.hotKW/(4.2*10),area=Math.PI*.028**2/4;
 const velocityMS=liquidKgS/(a.banks*920*area);
 const hotLengths=Array.from({length:a.banks},(_,i)=>a.thermal.filter(p=>p.id.startsWith('Loop '+(i+1)+' ')).reduce((m,r)=>m+r.lengthM,0));
 const longestM=Math.max(...hotLengths)+(a.feederM+a.axes)/a.banks;
 const dropPa=(10*a.axes/a.banks+.02*longestM/.028)*920*velocityMS**2/2;
 return {inletMPa:low[1],exitMPa:high[1],ratio:high[1]/low[1],kgS,suctionM3S:kgS/low[4],
  ammoniaCriticalK:405.4,ammoniaSubcritical:condenserK<405.4,liquidKgS,velocityMS,longestM,dropPa,
  pumpKW:dropPa*liquidKgS/920/.60/1000,rotaryFillKg:a.volumeM3*920};
}

export function evaluate(inst,overrides={}){
 const s={...settings,...overrides};
 if(Object.keys(s).length!==choices.length||choices.some(([k,,v])=>!v.includes(s[k])))throw RangeError('Invalid Star Catcher trial.');
 const h=inst.nominal,orbit=orbitWindow(h.altitudeKm,s.beta);
 const result=compare(inst,s,orbit),{active}=result;
 const sweep=choices.find(c=>c[0]==='hotC')[2].map(hotC=>{
  const r=compare(inst,{...s,hotC},orbit),a=r.active;
  return {hotC,cop:a.therm.cop,busKW:a.busKW,workKW:a.workKW,areaM2:a.areaM2,savingKg:r.savingKg,
   breakEvenKgM2:r.breakEvenKgM2,limits:a.violations.join(' / ')};
 });
 return {settings:s,orbit,...result,sweep,fluid:workingFluids(inst.audit,active),transient:simulate(h,s,orbit,active)};
}

export function starBenchmark(inst){
 const h=inst.nominal;
 const allowedKW=atLimit(250,w=>bus(h,h.itKW,w)<=250);
 const baseline=evaluate(inst);
 const replayKW=bus(h,h.itKW,h.driveKW);
 return {schema:'odc-starcatcher-benchmark/1',scope:'Fixed self-powered reference. Independent engineering screens. Active mission and installed choices stay unchanged.',
  references,basis,...inst,baseline,
  source:{powerKW:250,pue:1.3,itKW:250/1.3,massKg:250*41.1,thermalKg:250*2.5,pvM2:1100,
   allowedKW,minCOP:(250-allowedKW)/allowedKW,minCarnotFraction:(250-allowedKW)/allowedKW/baseline.active.therm.carnot,
   replayKW,unliftedKW:replayKW-h.driveKW-h.runtimeRemovalKW,
   runtimeDeltaKW:replayKW-h.runtimeKW}};
}
