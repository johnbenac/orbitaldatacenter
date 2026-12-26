// Each evaluation consumes just one reference vehicle. Never resize its schedule.
import {energyRuntime,energySolarDelivery,ammoniaVaporPressurePa} from './energy-system.js';
import {orbitWindow} from './starcatcher-benchmark.js';
import {earthDiskView} from './physics.js';
import {R,DEG} from './orbit.js';

export const june='orbital-1-202606',reflex='orbital-1-202609';
export const cases={installed:'Installed IT',bus:'250 kW bus',array:'250 kW array',custom:'IT trial'};
export function defaults(p){
 return {mode:'installed',target:p.itKw,duty:p.input.duty,age:0,beta:80,faces:2};
}
export const method=[
 'Fixed reference equipment. All tray ratings, internal power branches, bus dimensions, launchers, cooling loops and schedules are study allocations.',
 'Circular orbit with normal solar incidence in sunlight. Beginning-of-life array cap applies before degradation. Uniform recharge in sunlight. No peak shaving by the battery in sunlight.',
 'Active and powered idle intervals repeat rapidly in sunlight and eclipse. Branches must carry the active peak. Heat uses the hotter phase mean, including conversion and battery losses. Long pulses need a transient check.',
 'Warm controls with the duty pump running. Edge losses on the array stay outside the loop. Two exposed panel faces by default, full Sun on one side and a conservative Earth disk load. Limit coolant by liquid pressure, properties, cold plate and junction.',
 'The IT ceiling applies to power and heat only. Sizing estimates extrapolate the existing losses and geometry, with no credit for replacement equipment. Routes and launch are separate gates.',
 'Mounted cable exit sweeps include one bend radius and plug stroke against other body boxes. Cut versus straight chord is a necessary check. Tube paths precede joint replanning. No tool, continuous collision, bend-life or supplier approval is implied.'
];
function upper(low,high,ok){
 if(ok(high))return high;
 for(let i=0;i<38;i++){const x=(low+high)/2;if(ok(x))low=x;else high=x}
 return low;
}
function demand(p,itKW){
 const {electrical:e,thermal:t,coldControl:c}=p.energySystem;
 const hotel=e.peakServiceKW-t.pumpNominalKW-c.totalHeaterKW-c.controlKW;
 const a=energyRuntime(p,{itKW,loadKW:itKW+hotel,loopK:300,radiatorK:300});
 return {itKW,busKW:a.busLoadKW,payloadKW:a.payloadBranchOutputKW,serviceKW:a.serviceBranchOutputKW,
  lossesKW:a.conversionLossKW+a.harnessLossKW,auxKW:a.endpointServiceKW+a.pumpKW+a.controlKW};
}

function environment(p,s){
 const d=p.input,{electrical:e,thermal:t}=p.energySystem;
 const orbit=orbitWindow(d.altitudeKm,s.beta),sun=Math.cos(s.beta*DEG);
 const view=earthDiskView(sun,R/(R+d.altitudeKm));
 const eps=d.emissivity*d.emissivityRetention**s.age,abs=d.absorptivity+d.alphaGrowth*s.age;
 const absorbedWm2=1361*abs*(1+.30*sun*view)+237*eps*view;
 const liquidK=upper(t.fluid.propertyMinK,t.fluid.propertyMaxK,k=>ammoniaVaporPressurePa(k)<=t.fluid.inletPressurePa);
 const arrayKW=s.mode==='array'?Math.min(p.reported.statedPowerKW,e.bolArrayKW):e.bolArrayKW;
 const solar=energySolarDelivery(p,arrayKW*d.pvRetention**s.age);
 return {orbit,absorbedWm2,eps,liquidK,solar,arrayKW,packKWh:p.batteryKWh*d.batteryRetention**s.age};
}

function calculate(p,s,b,peakITKW){
 const {electrical:e,thermal:t}=p.energySystem,d=p.input,o=b.orbit;
 const on=demand(p,peakITKW),idle=demand(p,p.idleKw);
 const mean=k=>on[k]*s.duty+idle[k]*(1-s.duty);
 const busKW=mean('busKW'),withdrawKWh=busKW*o.shadowS/3600/d.dischargeEff;
 const chargeKW=withdrawKWh*3600/o.sunS/d.chargeEff,sunBusKW=on.busKW+chargeKW;
 const storageKWh=Math.max(withdrawKWh/(d.socMax-d.socMin),o.shadowS?on.busKW/d.dischargeC:0,chargeKW/d.chargeC);
 // Invert the same paired-conductor I²R loss as energySolarDelivery at the demanded load.
 const wire=e.harness.array,k=1000*wire.resistanceOhm/(wire.count*e.source.nominalMppV**2);
 const raw=load=>{
  const y=(load+chargeKW)/e.mppt.efficiency;
  return 2*y/(1+Math.sqrt(1-4*k*y));
 };
 const requiredKW=raw(on.busKW),meanRawKW=s.duty*requiredKW+(1-s.duty)*raw(idle.busKW);
 const sunHeatKW=busKW+(busKW+chargeKW)*(1/e.mppt.efficiency-1)+chargeKW*(1-d.chargeEff);
 const shadowHeatKW=o.shadowS?busKW/d.dischargeEff:0,heatKW=Math.max(sunHeatKW,shadowHeatKW);
 const heatCapacity=t.fluid.heatCapacityJkgK/1000,flowKgS=heatKW/(heatCapacity*t.designDeltaK);
 const riseK=heatKW/(heatCapacity*t.nominalFlowKgS);
 const returnLimitK=Math.min(b.liquidK,d.coolantOpMaxK,d.coldPlateOpMaxK-peakITKW/p.trays*t.coldPlateResistanceKPerKWPerTray,
  d.junctionLimitK-peakITKW/p.trays*(t.coldPlateResistanceKPerKWPerTray+t.junctionToColdPlateKPerKWPerTray));
 const maxK=area=>Math.min(d.radiatorOpMaxK,returnLimitK-riseK/2-heatKW*(1/t.fluidFilmKWK+p.radiatorM2/(t.tubeBondKWK*area)));
 const flux=s.faces*b.eps*5.670374419e-8,reject=area=>area*(flux*Math.max(0,maxK(area))**4-b.absorbedWm2)/1000;
 const radiatorKW=reject(p.radiatorM2),panelK=((1000*heatKW/p.radiatorM2+b.absorbedWm2)/flux)**.25;
 const returnK=panelK+heatKW/t.nominalConductanceKWK+riseK/2;
 const feedA=1000*peakITKW/(p.trays*e.payload.feedsPerTray*e.payload.voltageV);
 const checks=[];
 function check(name,required,available,unit='kW'){
  checks.push({name,required,available,unit,margin:available-required,ok:required<=available+1e-8});
 }
 check('Installed IT',peakITKW,p.itKw);
 check('Tray feed',feedA,e.payload.feedRatingA,'A');
 check('Payload converters',on.payloadKW,e.payload.capacityKW);
 check('Service converters',on.serviceKW,e.service.capacityKW);
 check('Primary feeds',on.busKW,e.distribution.capacityKW);
 check('Busbar',sunBusKW,e.distribution.busbarCapacityKW);
 check('Solar input',requiredKW,b.solar.inputKW);
 check('Solar converters',requiredKW,e.mppt.inputCapacityKW);
 check('Recharge',chargeKW,e.battery.chargeBusLimitKW);
 check('Eclipse discharge',o.shadowS?on.busKW:0,e.battery.dischargeBusLimitKW);
 check('Storage',storageKWh,b.packKWh,'kWh');
 check('Pump flow',flowKgS,t.nominalFlowKgS,'kg/s');
 check('Liquid temperature span',riseK,returnLimitK-t.fluid.propertyMinK,'K');
 check('Radiators',heatKW,radiatorKW);
 return {peakITKW,meanITKW:mean('itKW'),peakBusKW:on.busKW,busKW,sunBusKW,chargeKW,withdrawKWh,storageKWh,
  requiredKW,meanRawKW,heatKW,sunHeatKW,shadowHeatKW,flowKgS,riseK,returnLimitK,returnK,panelK,radiatorKW,
  lossesKW:mean('lossesKW'),auxKW:mean('auxKW'),feedA,checks,limits:checks.filter(x=>!x.ok).map(x=>x.name),
  pvM2:p.solarM2*requiredKW/(e.bolArrayKW*d.pvRetention**s.age),
  radM2:reject(1e5)>=heatKW?upper(.001,1e5,x=>reject(x)<heatKW):null};
}

export function evaluate(p,trial={}){
 const base=defaults(p),s={...base,...trial};
 if(![june,reflex].includes(p.id)||Object.keys(trial).some(k=>!Object.hasOwn(base,k))||
  typeof s.mode!=='string'||!Object.hasOwn(cases,s.mode)||(p.id===june&&['array','bus'].includes(s.mode))||
  ![s.age,s.beta,s.duty,s.target].every(Number.isFinite)||s.age<0||s.age>5||s.beta<0||s.beta>90||
  s.duty<=0||s.duty>1||s.target<p.idleKw||s.target>250||![1,2].includes(s.faces))throw RangeError('Invalid Orbital trial');
 const b=environment(p,s);
 const peak=s.mode==='custom'?s.target:s.mode==='bus'?
  upper(p.idleKw,p.itKw,x=>demand(p,x).busKW<=p.reported.statedPowerKW):p.itKw;
 const at=x=>calculate(p,s,b,x),result=at(peak);
 const valid=x=>!at(x).limits.length;
 const ceilingKW=valid(p.idleKw)?upper(p.idleKw,peak,valid):null;
 // Keep the peak on every branch even in the zero-duration limiting case.
 // Only mean heat, recharge and eclipse energy can benefit from shorter activity.
 const canPulse=duty=>!calculate(p,{...s,duty},b,peak).limits.length;
 const dutyLimit=canPulse(0)?upper(0,1,canPulse):0;
 const load=at(p.idleKw);
 return {settings:s,environment:b,result,ceilingKW,dutyLimit,idleLimits:load.limits};
}

export function study(p){
 const baseline=evaluate(p);
 const modes=p.id===june?['installed']:['installed','array','bus'];
 const trials=modes.map(mode=>{
  const {result:x,ceilingKW,dutyLimit,environment:b}=mode==='installed'?baseline:evaluate(p,{mode});
  return {mode,arrayKW:b.arrayKW,peakITKW:x.peakITKW,peakBusKW:x.peakBusKW,meanITKW:x.meanITKW,
   heatKW:x.heatKW,ceilingKW,dutyLimit,limits:x.limits.join(', ')};
 });
 const sweep=[p.itKw,50,75,100,125,150,175,200,225,250].filter((x,i,a)=>a.indexOf(x)===i).sort((x,y)=>x-y).map(peak=>{
  const x=calculate(p,{...baseline.settings,duty:1},baseline.environment,peak);
  return {peakITKW:peak,busKW:x.busKW,heatKW:x.heatKW,pvM2:x.pvM2,radM2:x.radM2,flowKgS:x.flowKgS,
   trays:Math.ceil(p.trays*peak/p.itKw),limits:x.limits.join(', ')};
 });
 return {schema:'orbital-revision/1',plant:p,baseline,trials,sweep,method};
}
