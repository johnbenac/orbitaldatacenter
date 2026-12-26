import {solvePassivePanel} from './passive-panel.js';
import {redwireThermalSourceComparison} from './reference-thermal-comparison.js';
import {geometry,R,MU,DAY,DEG} from './orbit.js';
import {referenceMissionInputs,ssoInclinationDeg} from './reference-missions.js';

const reference=redwireThermalSourceComparison();
const source=reference.sourceReported;
const maxEarth=.5*(R/(R+source.altitudeKm))**2;
const nominalGrid=52;
export const benchmarkDefaults=Object.freeze({
 busKW:0,concentration:.25,contactWm2K:6000,panelSheetWK:.8,paths:12,disabled:0,
 maskedFront:0,meanEarthView:reference.boundary.meanEarthView,solarProjection:0
});
export const assumptions=Object.freeze([
 'Fixed source geometry and loads. The 10 kW point is a thermal stress case. The published electrical budget pairs 8 kW of compute with 2 kW of services.',
 'The benchmark uses the example coating, a centered spreader and both faces. Masking removes the specified fraction of one face under the spreader. No shadow map or detailed surface optical model is available.',
 'The stock passive allocation uses 12 equivalent paths with 12 kW aggregate capacity. Split the original 1.2 kW/K series resistance budget 20%, 20%, 40%, 20% across contact, pickup, axial transport and condenser. Distribute each bank equally. Contact is varied separately.',
 'An effective 25 W/K per square spreader and 0.8 W/K per square panel are trial sheet conductances. The spreader represents two-phase spreading. Neither value follows from the installed mass alone.',
 'Two equal Gaussian spots at x = ±0.16 m and y = 0 have 0.10 m standard deviation. Their combined load fraction is adjustable. The remainder is uniform. Figure 8 motivates the pattern. Positions and sizes are assumptions.',
 'Radial paths end at equal intervals along each panel edge. Each path couples two isothermal nodes through a capped conductor. Pickup and condenser bands use 0.055 m Gaussian width. Varying path count holds aggregate conductance and capacity fixed before outages.',
 'The optional 200 W/K service strap feeds the left edge with a Gaussian footprint of 0.12 m by 0.35 m standard deviations. The balance of the 2 kW service allocation stays outside the platform model. The spacecraft still needs a rejection path for it.',
 'Steady boundary assumptions use 237 W/m² Earth IR, 1,361 W/m² sunlight, zero albedo and a 3 K space background. The two-face mean Earth view defaults to 0.25. Direct solar projection applies once to the planform. The sources do not determine attitude, reflections or occlusion uniquely.',
 'The study does not provide the thermal mesh, interface conductances, pipe ratings, actual heat map or service routing. Pipe start-up, wick limits, radiation degradation, structural integration and transient qualification remain open.'
]);
const equations=[
 'At each node, injected heat equals the sum of outgoing conductive heat and emitted power. Neighboring square cells exchange Gsheet × (Ti − Tj). Each panel cell emits εσA T⁴ over its exposed faces.',
 'Interface temperature = spreader temperature + local heat flux / contact conductance per unit area. Axial heat = clamp(Gaxial × ΔT, −Qlimit, +Qlimit). Contact resistance is applied once.',
 'Equivalent uniform temperature = fourth root of [(payload + shared service heat + absorbed heat + background) / (εσA)]. At the peak interface cell, add its spreader excess over that temperature and its local contact rise.',
 'Use a circular orbit and cylindrical Earth shadow. Critical |β| = asin(R / a). Below it, shadow half-angle θ = acos(sqrt(1 − (R/a)²) / cos β), otherwise θ = 0. Eclipse duration = period × θ / π.',
 'For a two-sided plate with a nadir normal, mean Earth view = (R/a)² / 2 and orbit-mean direct Sun projection = |cos β| × (2 − sin θ) / π. Apply the latter to one planform. This is a separate orientation sensitivity.'
];
export function orbitPoint(altitudeKm,betaDeg){
 const a=R+altitudeKm,r=R/a,b=Math.abs(betaDeg)*DEG,critical=Math.asin(r);
 if(!Number.isFinite(altitudeKm)||altitudeKm<=0||!Number.isFinite(b)||b>Math.PI/2)throw RangeError('Invalid circular orbit.');
 const periodS=2*Math.PI*Math.sqrt(a**3/MU);
 const theta=b>=critical?0:Math.acos(Math.min(1,Math.sqrt(1-r*r)/Math.cos(b)));
 const eclipseS=periodS*theta/Math.PI,solarProjection=Math.cos(b)*(2-Math.sin(theta))/Math.PI;
 const meanEarthView=r*r/2;
 const earthW=reference.emittingAreaM2*source.emissivity*237*meanEarthView;
 const sunW=reference.radiatorPlanformM2*source.absorptivity*1361*solarProjection;
 return {altitudeKm,betaDeg,criticalDeg:critical/DEG,periodS,eclipseS,eclipseKWh:10*eclipseS/3600,
  solarProjection,meanEarthView,earthW,sunW,absorbedW:earthW+sunW};
}

function season(d){
 const series=[];
 for(let day=0;day<=365;day++){
  const {betaDeg}=geometry(d,540+day*DAY);
  series.push({day,...orbitPoint(d.altitudeKm,betaDeg)});
 }
 const hottest=series.reduce((a,b)=>a.absorbedW>b.absorbedW?a:b);
 const darkest=series.reduce((a,b)=>a.eclipseS>b.eclipseS?a:b);
 return {orbit:d,minBetaDeg:Math.min(...series.map(x=>Math.abs(x.betaDeg))),
  maxBetaDeg:Math.max(...series.map(x=>Math.abs(x.betaDeg))),hottest,darkest,
  eclipseDays:series.filter(x=>x.eclipseS>0).length,
  betaDeg:series.map(x=>x.betaDeg)};
}
export function orbitStudy(){
 const d=referenceMissionInputs('redwire-8kw','source');
 const lower={...d,altitudeKm:550,inclinationDeg:ssoInclinationDeg(550),referenceMissionCase:'altitude-only SSO sensitivity'};
 return {fixed:orbitPoint(1500,90),zeroBeta:orbitPoint(1500,0),source:season(d),lower:season(lower),
  common:season(referenceMissionInputs('redwire-8kw','common')),
  scope:'Daily samples over the first 365 days after insertion. J2 nodal drift and the workbench Sun model use the allocated epoch and 18 h ascending node for both sun-synchronous cases. The 550 km common orbit also changes inclination and node. Energy in eclipse assumes 10 kW electrical draw before storage losses. Thermal inputs use a nadir-facing plate with no albedo. This screen omits radiation damage, orbital lifetime and time-dependent thermal storage.'};
}

export function runPoint(heatKW,overrides={},grid=nominalGrid){
 const o={...benchmarkDefaults,...overrides};
 if(![8,10].includes(heatKW)||!Number.isFinite(o.busKW)||o.busKW<0||o.busKW>2||
    !Number.isFinite(o.meanEarthView)||o.meanEarthView<0||o.meanEarthView>maxEarth+1e-12||
    !Number.isFinite(o.solarProjection)||o.solarProjection<0||o.solarProjection>1||
    ![12,24,36].includes(o.paths)||![26,52,78,104].includes(grid))throw RangeError('Invalid Redwire comparison case.');
 const sideM=source.radiatorWidthM,area=2*sideM**2-o.maskedFront*source.spreaderAreaM2;
 const earthW=area*237*source.emissivity*o.meanEarthView;
 const sunW=sideM**2*1361*source.absorptivity*o.solarProjection;
 const p={sideM,spreaderM:1,grid,pipeCount:o.paths,disabled:o.disabled,heatW:heatKW*1000,busW:o.busKW*1000,
  pipeCapacityW:12000/o.paths,pipeConductanceWK:3000,pickupWK:6000,condenserWK:6000,contactWm2K:o.contactWm2K,
  spreaderSheetWK:25,panelSheetWK:o.panelSheetWK,strapWK:200,emissivity:source.emissivity,absorbedW:earthW+sunW,
  backgroundW:area*(1-o.meanEarthView)*source.emissivity*5.670374419e-8*3**4,maskedFront:o.maskedFront,
  concentration:o.concentration,spotOffsetM:.16,spotSigmaM:.1,bandSigmaM:.055};
 // Neither published temperature enters the solve or sets a conductance.
 const result=solvePassivePanel(p);
 const sourceC=source.points.find(row=>row.payloadHeatKW===heatKW).maximumInterfaceC;
 return {...result,inputs:p,sourceC,heatKW,earthW,sunW,remoteServiceKW:source.busElectricalAllocationKW-o.busKW,
  peakC:result.interface?.maxC??null,differenceK:result.interface?result.interface.maxC-sourceC:null,
  limitedPaths:result.routes?.filter(r=>r.limited).length??null};
}

const cases=[8,10];
const compact=r=>({peakC:r.peakC,differenceK:r.differenceK,status:r.status,residualW:r.residualW,
 marginW:r.marginW,limitedPaths:r.limitedPaths,spreadK:r.interface?.spanK,grid:r.grid});
export function trial(overrides={}){
 const settings={...benchmarkDefaults,...overrides};
 return {settings,points:cases.map(q=>runPoint(q,settings))};
}

let saved;
export function redwireBenchmark(){
 if(saved)return saved;
 const baseline=trial(),orbit=orbitStudy(),hot=orbit.source.hottest;
 const sensitivities=[
  ['Uniform compute heat',{concentration:0}],
  ['Half contact conductance',{contactWm2K:3000}],
  ['Double sheet conductance',{panelSheetWK:1.6}],
  ['24 paths, same total rating',{paths:24}],
  ['One path out',{disabled:1}],
  ['Full service heat on panel',{busKW:2}],
  ['Front footprint blocked',{maskedFront:1}],
  ['Nadir normal at β = 90°',{meanEarthView:orbit.fixed.meanEarthView}],
  ['Highest sampled nadir heating',{meanEarthView:hot.meanEarthView,solarProjection:hot.solarProjection}]
 ].map(([name,changes])=>({name,changes,points:cases.map((q,i)=>{
  const r=runPoint(q,changes);
  return {...compact(r),changeK:r.peakC==null?null:r.peakC-baseline.points[i].peakC};
 })}));
 const convergence=[26,52,78].map(grid=>({grid,points:cases.map((q,i)=>{
  const r=grid===nominalGrid?baseline.points[i]:runPoint(q,{},grid);
  return {...compact(r),changeK:r.peakC-baseline.points[i].peakC};
 })}));
 const comparison=baseline.points.map((p,i)=>({
  payloadKW:p.heatKW,sourceMaximumC:p.sourceC,legacyLumpedC:reference.modelResult[i].interfaceC,
  uniformC:p.uniformC,spreadingRiseK:p.spreadingRiseK,contactRiseK:p.contactRiseK,spatialPeakC:p.peakC,
  modelMinusSourceK:p.differenceK,refinementDeltaK:convergence[2].points[i].changeK
 }));
 const slope=rows=>(rows[1]-rows[0])/2;
 saved={schema:'odc-redwire-benchmark/1',scope:'Independent steady-state screening model for the published geometry. Fixed reference hardware, separate from the active mission simulation.',
  source,methodsUrl:'https://ntrs.nasa.gov/citations/20220006584',assumptions,equations,
  baseline,comparison,convergence,sensitivities,orbit,
  sourceRiseKPerKW:slope(comparison.map(p=>p.sourceMaximumC)),
  modelRiseKPerKW:slope(comparison.map(p=>p.spatialPeakC)),
  numericalMethod:'Square finite volumes. Solve the nonlinear radiation balance with damped Newton steps and a preconditioned conjugate gradient linear solve. Require the Euclidean norm of the nodal heat residuals below 0.00000001 W. Field arrays run from negative to positive x in rows of increasing y, in metres from the panel center.'};
 return saved;
}

// Build a small, explicit bridge from the installed equipment into an
// auxiliary study. Never send the full hardware graph to a comparison worker.
export function installedInputs(h){
 if(h?.input?.referenceCenterId!=='redwire-8kw'||h.architectureFamilyId!=='redwire-platform')return null;
 const a=h.radiatorSurfaceAccounting,t=h.energySystem.thermal.passive;
 if(!a||!t||Math.abs(h.radiatorWidthM-3.25)>1e-7||Math.abs(h.radiatorLengthM-3.25)>1e-7||
  t.heatPipeCount!==12||Math.abs(t.conductanceKWK-1.2)>1e-8||Math.abs(t.capacityKW-12)>1e-8)return null;
 return {itKW:h.itKw,acceleratorKW:h.acceleratorKw,hostKW:h.ai.hostKw,fabricKW:h.ai.fabricKw,
  emissivity:h.input.emissivity,netM2:a.netPlanformM2,blockedM2:a.frontBlockedAreaM2,reliefM2:a.reliefM2,
  emittingM2:a.emissionAreaM2,case:h.input.referenceMissionCase,altitudeKm:h.input.altitudeKm};
}
export function installedStudy(inputs){
 if(!inputs)return null;
 const base=redwireBenchmark().baseline.points[0];
 function apply(heatKW,emissivity){
  const faceScale=inputs.emittingM2/base.emittingM2;
  // Keep IR absorption on both net faces, consistent with the workbench's
  // conservative area screen. Only the effective open area emits.
  const p={...base.inputs,heatW:1000*heatKW,faceScale,emissivity,
   absorbedW:2*inputs.netM2*237*emissivity*benchmarkDefaults.meanEarthView,
   backgroundW:base.backgroundW*faceScale*emissivity/source.emissivity};
  const r=solvePassivePanel(p);
  return {...compact({...r,peakC:r.interface?.maxC??null}),heatW:p.heatW,emissivity,emittingM2:inputs.emittingM2,
   absorbedW:p.absorbedW,deltaFromBaselineK:r.interface?r.interface.maxC-base.peakC:null};
 }
 return {inputs,geometry:apply(8,source.emissivity),active:apply(inputs.itKW,inputs.emissivity),
  basis:'Apply the workbench open-area fraction uniformly across the plate. IR absorption uses both net faces. Then apply installed IT power as heat and the selected beginning-of-life emissivity. Geometry is an area sensitivity, without a cable-by-cable temperature solution. Both steps retain the fixed 1,500 km boundary and exclude service heat.'};
}
