import {deploymentLayout,leafPose} from './deployment.js';
import {plant as p} from './starcloud-plant.js';
import {evaluate,study,choices,labels,method,profiles,trials} from './starcloud-study.js';
import {referenceIllustrationImage} from './reference-illustrations.js';

const n=(v,d=1)=>Number.isFinite(v)?v.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const kw=v=>n(v)+' kW',kg=v=>n(v,0)+' kg',area=v=>n(v,0)+' m²',pct=v=>n(100*v)+'%';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const row=(label,value)=>`<div class="rw-row"><span>${label}</span><b>${value}</b></div>`;
const box=(label,value,detail,pass)=>`<div><small>${label}</small><strong class="${pass?'rw-mint':'rw-amber'}">${value}</strong><span>${detail}</span></div>`;
const table=(header,rows,klass='')=>`<div class="rw-table ${klass}"><table><thead><tr>${header.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead>
 <tbody>${rows.map(([a,...cells])=>`<tr><th scope="row">${a}</th>${cells.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const values=k=>choices.find(x=>x[0]===k)[2];
const button=(data,label,active)=>`<button type="button" ${data}${active==null?'':' aria-pressed="'+active+'"'}>${label}</button>`;
const cases={baseline:'Restore baseline',array:'235 kW array',bus:'235 kW bus',burst:'50% peak duty',eclipse:'Year 5 eclipse',light:'Lightweight trial'};
const tabs=['Power balance','Mass trade','Wing angle','Deployment','Flexibility','Laser relay','Basis & sources'];
const controls=choices.map(([k,label,list,names])=>`<label>${label}<select name="${k}">${list.map((v,i)=>`<option value="${v}">${Array.isArray(names)?names[i]:v+names}</option>`).join('')}</select></label>`).join('');

const mass=id=>p.massLedger.find(r=>r.id===id).kg;
const issues=xs=>xs.length?xs.join(' · '):'Within budget';
const link=(url,label)=>`<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(label)} ↗</a>`;
function summary(r){
 const {settings:s,capacity:c,environment:b,goal:g,design:m}=r;
 return `<div class="sc-metrics">
  ${box('SUSTAINED IT CEILING',kw(c.kw),c.idle?c.limits.join(' · '):'Cannot sustain idle',!g.limits.length)}
  ${box('REFERENCE WET MASS',kg(p.wetKg),n(p.wetKg/p.reported.massKg)+'× the 2,000 kg target')}
  ${box('SEPARATE MASS TRIAL',m.wetKg==null?'No solution':kg(m.wetKg),m.consistent?'Conditional budget fit':issues(m.issues),m.consistent)}
 </div><div class="sc-point">${labels[s.boundary]} · ${kw(g.itKW)} mean IT · ${s.tilt}° off Sun · β ${s.beta}° · ${n(b.orbit.shadowS/60)} min eclipse · Year ${s.age} · ${s.delta} K rise limit</div>
 <p class="sc-alert">${g.limits.length?'Reference shortfalls include '+g.limits.join(' and ').toLowerCase()+'.':'The selected demand fits the average resource budget.'} ${s.boundary==='burst'?'Peak survival still requires a transient test. ':''}The original package exceeds the launch envelope. ${m.consistent?'The lighter trial depends on unverified mass and cooling allocations.':'See Mass trade for the technology assumptions.'}</p>`;
}
function power(r){
 const {environment:b,settings:s,goal:g}=r,t=p.energySystem.thermal;
 return `<h3>What does 235 kW cover?</h3>
 <p>Pick a row to compare the four interpretations under the same conditions. The October figure leaves the electrical boundary open. The array case uses a 235 kW beginning-of-life rating with a separate ${s.generationLoad} kW IT goal. Peak IT alternates with ${kw(p.idleKw)} idle at ${pct(s.duty)} active time.</p>
 ${table(['Interpretation','Mean IT','Mean bus','Heat load','Limiting checks'],r.boundaries.map(x=>[
 button('data-cloud-boundary="'+x.boundary+'"',labels[x.boundary],s.boundary===x.boundary),kw(x.meanITKW),kw(x.busKW),kw(x.heatKW),x.limits||'In range']))}
 <h3>Where the watts go</h3>
 <div class="cl-split"><div>
 ${row('Available in sunlight',kw(b.rawKW))}
 ${row('Clipped at MPPT input',kw(b.solar.curtailedKW))}
 ${row('Maximum delivered to bus',kw(b.solar.busKW))}
 ${row('IT ceiling from electricity alone',kw(r.capacity.powerKW))}
 ${row('Peak required array output',kw(g.requiredKW))}
 ${row('Peak bus with recharge',kw(g.sunBusKW))}
 ${row('Uniform charge in sunlight',kw(g.chargeKW))}
 ${row('Pack required at launch',n(g.packKWh)+' / '+p.batteryKWh+' kWh')}
 </div><div>
 ${row('IT + services and duty pump',kw(g.itKW)+' + '+kw(g.auxKW))}
 ${row('Load conversion and wiring',kw(g.lossesKW))}
 ${row('Solar conversion heat',kw(g.mpptHeatKW))}
 ${row('Sun / shadow heat',kw(g.sunHeatKW)+' / '+(b.orbit.shadowS?kw(g.shadowHeatKW):'No shadow'))}
 ${row('Transport / radiator at goal',kw(b.flowKW)+' / '+kw(g.radiatorKW))}
 ${row('Required / available flow',n(g.flowRequiredKgS,2)+' / '+n(t.nominalFlowKgS,2)+' kg/s')}
 ${row('Required / allowed rise',n(g.riseK,2)+' / '+s.delta+' K')}
 ${row('Return / ceiling',n(g.returnK)+' / '+n(g.returnLimitK)+' K')}
 </div></div>
 <p>Two radiator branches share a pump with a cold spare. The rotary passage accounts for ${pct(t.rotaryPa/t.headPa)} of the pressure drop at ${n(t.rotaryMS,2)} m/s. Its erosion and seal limits need supplier data. Allowing a larger rise leaves the flow unchanged. Plate temperature, fluid properties and pressure still constrain the return.</p>`;
}
function massTrade(r){
 const {settings:s,design:m,goal:g,map}=r;
 const kept=p.dryKg-mass('margin')-mass('battery')-mass('array')-mass('radiator');
 const headroom=x=>x==null?'Unavailable':x<0?'No allowance':n(x,3)+' kg/m²';
 const pv=values('pvKg'),rad=values('radKg');
 return `<h3>Can both surfaces fit the wet mass budget?</h3>
 <p>This trial sizes new surfaces for the selected load at ${s.tilt}°. Each cell gives wet kilograms. Green cells meet the mass, power and thermal budgets. Select a cell to inspect it. Structural, mission-life and launch checks remain open.</p>
 <div class="sc-point">${map.filter(x=>x.consistent).length} of ${map.length} combinations fit · ${g.pvM2==null?'PV unavailable':area(g.pvM2)+' PV'} · ${area(g.radM2)} radiator · ${profiles[s.technology].name}</div>
 ${table(['Rad ↓<br>PV →',...pv.map(x=>n(x,2))],rad.map(y=>[n(y,2),...map.filter(v=>v.radKg===y).map(x=>
 button(`data-cloud-cell="${x.pvKg},${y}" class="${x.consistent?'cl-ok':''}" aria-label="PV ${x.pvKg}, radiator ${y}, ${kg(x.wetKg)}, ${x.issues||'Within budget'}"`,n(x.wetKg,0).replaceAll(',',''),x.pvKg===s.pvKg&&y===s.radKg))]),'cl-grid')}
 <p>Axes in kg/m² of panel planform. At ${s.pvKg} kg/m² PV and ${s.radKg} kg/m² radiator, the trial has <b>${m.remaining==null?'no finite mass solution':kg(Math.abs(m.remaining))+(m.remaining<0?' excess':' remaining')}</b>. ${issues(m.issues)}.</p>
 ${table(['Mass account','Reference','Trial'],[
 ['Array',area(p.solarM2)+' · '+kg(mass('array')),area(g.pvM2)+' · '+kg(m.arrayKg)],
 ['Radiator',area(p.radiatorM2)+' · '+kg(mass('radiator')),area(g.radM2)+' · '+kg(m.panelKg)],
 ['Battery',p.batteryKWh+' kWh · '+kg(mass('battery')),n(m.batteryKWh)+' kWh · '+kg(m.batteryKg)],
 ['Other dry equipment',kg(kept),kg(m.otherDryKg)],['Dry growth',kg(mass('margin')),kg(m.growthKg)],
 ['Propellants and pressurant',kg(p.wetKg-p.dryKg),kg(m.consumablesKg)],['Wet mass',kg(p.wetKg),kg(m.wetKg)]])}
 <h3>Technology required</h3>
 ${row('Maximum PV density with this radiator',headroom(m.maxPvKgM2))}
 ${row('Maximum radiator density with this PV',headroom(m.maxRadKgM2))}
 ${row('Room for all remaining dry hardware',m.maxOtherDryKg<0?'None':kg(m.maxOtherDryKg))}
 <p>Installed densities are 2.6 and 3.6 kg/m². The rack and host alone weigh ${kg(mass('compute')+mass('host'))}. The entire compute stack, cooling, joints, wiring, shielding, propulsion hardware and bus must share ${kg(m.otherDryKg)}. ${s.technology==='retained'?'This keeps the original remainder and battery.':'That is a '+pct(1-m.otherDryKg/kept)+' reduction. The '+profiles[s.technology].packWhKg+' Wh/kg pack has a 10 kWh floor. The smaller propellant allowance has no verified lifetime.'} Growth applies once to dry equipment. The ${kg(mass('adapter'))} adapter only enters launch mass.</p>
 <details><summary>All 23 reference mass entries</summary>${table(['Item','Group','Mass'],p.massLedger.map(x=>[x.label,x.group,n(x.kg,2)+' kg']))}${row('Dry / launch',kg(p.dryKg)+' / '+kg(p.launchKg))}</details>`;
}
function angles(r){
 const {environment:b,settings:s}=r;
 return `<h3>One angle drives both surfaces</h3>
 <p>The inboard radiator and outboard array share a normal here. Turning away from the Sun reduces generation and direct heating. The same turn can expose more radiator area to Earth. Select an angle to calculate both effects.</p>
 <div class="cl-legend"><span>Net bus capacity</span><span>Radiator at goal</span><span>Steady IT</span></div>
 <div class="cl-chart">${r.angles.map(x=>button(`data-cloud-angle="${x.tilt}" aria-label="${x.tilt} degrees, ${kw(x.netKW)} bus, ${kw(x.radiatorKW)} rejection, ${kw(x.continuousKW)} sustained IT"`,
 `<b>${x.tilt}°</b><span>${[x.netKW,x.radiatorKW,x.continuousKW].map(v=>`<i style="width:${Math.max(0,v/4)}%"></i>`).join('')}</span><b>${kw(x.continuousKW)}</b>`,s.tilt===x.tilt)).join('')}</div>
 <small>All bars use 0–400 kW. Values at right show sustained IT.</small>
 ${row('Direct / reflected / Earth IR',n(b.directWm2)+' / '+n(b.albedoWm2)+' / '+n(b.irWm2)+' W/m²')}
 ${row('Absorbed by the installed panels',kw(b.absorbWm2*p.radiatorM2/1000))}
 ${row('Net bus / radiator at goal',kw(b.solar.busKW)+' / '+kw(r.goal.radiatorKW))}
 ${row('Needed panel temperature',n(r.goal.panelK)+' K')}
 <p>Hot-side bound at 700 km. Including radiation from ${s.faces===2?'both faces':'one face'} and retaining the full incident load gives a conservative comparison. The controls sweep geometry independently of season.</p>`;
}

// Orthographic projection of the same articulated leaf frames as the mission.
// Auto-fit to the current pose so the folded arm remains legible on a phone.
function armDiagram(progress){
 const layout=deploymentLayout(p),shapes=[];
 const project=([x,y,z])=>[.958*x-.287*z,-.186*x-.761*y-.622*z];
 function polygon(points,color){
  const depth=points.reduce((s,[x,y,z])=>s-.218*x+.648*y-.729*z,0)/points.length;
  shapes.push({points:points.map(project),color,depth});
 }
 const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
 const [w,h,l]=[p.bodyWidthM/2,p.bodyHeightM/2,p.bodyLengthM/2];
 polygon(corners.map(([a,b])=>[a*w,b*h,-l]),'#b9793d');
 polygon(corners.map(([a,b])=>[a*w,h,b*l]),'#ffbf78');
 polygon(corners.map(([a,b])=>[-w,a*h,b*l]),'#db934f');
 for(const d of layout.descriptors){
  const v=leafPose(layout,d,progress,0),[ax,,az]=v.axes,c=[v.x,v.y,v.z];
  const width=v.width??d.width;
  if(width<1e-7)continue;
  const point=(u,t)=>c.map((x,i)=>x+width*u*ax[i]/2+d.depth*t*az[i]/2);
  const count=d.type==='pv'?Math.ceil(width/6):1;
  for(let i=0;i<count;i++){
   polygon(corners.map(([u,t])=>point((2*i+1+u)/count-1,t)),
    d.type==='pv'?'#598fcb':d.j%2?'#4fb7a2':'#75d7bf');
  }
 }
 const all=shapes.flatMap(t=>t.points),xs=all.map(t=>t[0]),ys=all.map(t=>t[1]);
 const lo=Math.min(...xs),hi=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
 const sc=Math.min(606/(hi-lo),142/(bottom-top));
 const paths=shapes.sort((a,b)=>a.depth-b.depth).map(({points,color})=>{
  const pts=points.map(([x,y])=>[(320+sc*(x-(lo+hi)/2)).toFixed(2),(84+sc*(y-(top+bottom)/2)).toFixed(2)].join(','));
  return `<polygon points="${pts.join(' ')}" fill="${color}"/>`;
 });
 return `<svg class="cl-arms" viewBox="0 0 640 168" role="img" aria-label="Starcloud panel geometry at ${pct(progress)} of the deployment timeline">
  <g stroke="#0c1822" stroke-width=".8">${paths.join('')}</g></svg>
  <div class="cl-legend"><span>Solar blanket</span><span>Bus</span><span>Radiators</span></div>
  <small>Scale adjusts to the span. Panel outlines omit rolls, hoses and service rails.</small>`;
}

function pose(i){
 const v=p.arms.poses[i];
 return `<b>${n(v.seconds/60,1)} min · ${v.stage}</b>
 ${armDiagram(v.fraction)}
 ${row('Arm centerline span',n(v.reachM,2)+' m')}
 ${row('Fold A / B remaining',n(v.angleA,0)+'° / '+n(v.angleB,0)+'°')}
 ${row('Blanket paid out per side',n(v.payoutM,2)+' m')}
 ${row('Roll radius',n(v.rollRadiusM*1000,0)+' mm')}
 ${row('Deployment gates',v.locked?'All locked':v.flowReady?'Branches ready':'Hold full load')}`;
}
function deployment(r){
 const a=p.arms,f=p.launch,o=r.stack,j=a.joints;
 return `<h3>Two arms, sixteen leaves</h3>
 <p>The study spans ${n(p.dimensions.fullSolarSpanM,2)} m, with ${n(r.vibration.length,2)} m from each root to its tip. The 400 ft statement is ${n(p.reported.deployableDimensionM,2)} m. Its endpoints remain unspecified. Drag through the native one-hour sequence.</p>
 <label>Deployment sample<input type="range" min="0" max="${a.poses.length-1}" value="${a.poses.length-1}" data-cloud-time></label>
 <output data-cloud-pose>${pose(a.poses.length-1)}</output>
 <h3>Flexible connections</h3>
 <p>${j.filter(x=>x.holds).length} of ${j.length} folds retain length and radius at ${a.poses.length} sampled positions. Each has ${a.allocation.circuitCount} conductor paths and two hoses. Equivalent lanes translate along the hinge axis. The electrical rails extend ${n(a.allocation.portOffsetM,2)} m beyond the edge and the hose stations reach ${n(a.allocation.fluidPortOffsetM,2)} m. The panel package alone cannot establish service clearance.</p>
 ${row('Cable bend / required',n(j[0].minCableRadiusM*1000,1)+' / '+n(a.allocation.bendRadiusM*1000,1)+' mm')}
 ${row('Largest slack pocket',n(Math.max(...j.map(x=>x.maxPocketM)),2)+' m')}
 ${row('Min hose radius / maximum length variation',n(Math.min(...j.map(x=>x.minHoseRadiusM))*1000,0)+' mm / '+n(Math.max(...j.map(x=>x.hoseVariationM))*1e6,3)+' μm')}
 <details><summary>Inspect each hinge</summary>${table(['Fold','Cable m','Hose m','Chord range m','Check'],j.map((x,i)=>[(i<7?'B':'A')+(i%7+1),n(x.wireM,2),n(x.maxHoseM,3),n(x.minChordM,3)+'–'+n(x.maxChordM,3),x.holds?'Sampled fit':'Open']))}</details>
 <h3>Launch package fails the historical envelope</h3>
 ${row('Package / available diameter',n(p.stowedDiameterM,2)+' / '+f.maxDiameterM+' m')}
 ${row('Stowed flex paths · sampled diameter',n(o.serviceDiameterM,2)+' m')}
 ${row(f.limitingPart+' · radial margin',n(f.radialClearanceM,2)+' m')}
 ${row('Door width margin',n(f.cargoAccess.widthMarginM,2)+' m')}
 ${row('Two across · 25 high · ideal pitch',n(o.pitchM,3)+' m')}
 ${row('50 wet vehicles / stated target',kg(o.massKg)+' / '+kg(o.targetKg))}
 <p>The standard package check omits the full reach of the cables and hoses. Sampling the outside wire lanes and the hose loops about the body axis increases the required diameter. The paths need a different stowage arrangement.</p>
 ${row('Radiator slabs / ideal share of cylinder',n(o.panelM3,2)+' / '+n(o.shareM3,2)+' m³')}
 ${row('Present / maximum average packed thickness',n(p.arms.leafThicknessM*1000)+' / '+n(o.maxGaugeM*1000)+' mm')}
 <p>Radiator slabs alone exceed the ideal per-vehicle volume. ${o.trialGaugeM?'The mass trial would allow at most '+n(o.trialGaugeM*1000)+' mm per panel before reserving any space for the rest of the vehicle.':''} This bound assumes rigid, non-nesting panels.</p>
 <p>The shortest side of the folded box is ${n(Math.min(...p.dimensions.stowed.size),2)} m. Three stacking directions fail before adding rails or separation gaps. The ${link(f.sourceUrl,'2020 cargo guide')} is a proxy. The current dispenser interface, retention loads and exit clearance remain open.</p>
 ${table(['Pair width','Depth','Stack height','Circle diameter'],o.orientations.map(x=>[x.acrossM,x.depthM,x.stackM,x.diameterM].map(v=>n(v,2)+' m')))}`;
}
function flex(r){
 const v=r.vibration,s=r.settings;
 return `<h3>How sensitive are the deployed arms?</h3>
 <p>Each modeled cantilever carries ${kg(v.armKg)} of panels and deployment hardware. Try a disturbance at the estimated first bending mode. The laser page uses the same vibration result.</p>
 <div class="rw-buttons">${button('data-cloud-excite="resonance"','At first mode',s.frequency==='resonance')}${button('data-cloud-excite="0.02"','20 mHz forcing',s.frequency===.02)}</div>
 <div class="sc-point">${s.rigidity} MN·m² effective EI · ${pct(s.damping)} damping · ${s.accel} m/s² forcing</div>
 ${row('First mode / forcing',n(v.hz*1000)+' / '+n(v.frequency*1000)+' mHz')}
 ${row('Modal mass / stiffness',kg(v.modalKg)+' / '+n(v.stiffness)+' N/m')}
 ${row('Static root moment',n(v.staticMomentNm)+' N·m')}
 ${row('Dynamic amplification',n(v.gain,2)+'×')}
 ${row('Predicted tip motion',n(v.tipM*1000,2)+' mm')}
 ${row('Peak slope',n(v.tipSlopeUrad,2)+' μrad')}
 ${row('2% settling / time from tension to lock',n(v.settleS,0)+' / '+n(v.postTensionS,0)+' s')}
 <p class="sc-alert">${!v.linear?'Large displacement invalidates the linear estimate. ':''}${v.settleS>v.postTensionS?'Budget more settling time or damping before acquisition.':'The estimated settling time fits the interval.'} Actual joint stiffness, blanket tension, damping, control interaction and allowable stresses are unknown. These are screening assumptions for the original arms.</p>`;
}
function optical(r){
 const v=r.optical,a=p.optics,s=r.settings;
 return `<h3>Two terminals, one service path</h3>
 <div class="sc-flow"><div>Starcloud-3<b>${s.terminals} online</b>${a.terminalGbps} Gbit/s each</div>→<div>Relay<b>${n(v.downMbps/1000,2)} Gbit/s</b>scheduled path</div>→<div>Mean delivery<b>${n(v.meanDownMbps)}</b>Mbit/s</div></div>
 <p>The second terminal can acquire the next link during a handover. Change distance, working terminals, overlap or link demand under Change assumptions. No simultaneous bandwidth credit is taken.</p>
 ${row('Relay distance / announced range',n(s.range,0)+' / '+n(a.terminalRangeKm,0)+' km')}
 ${row('One-way light time / allocated relay RTT',n(v.lightMs,2)+' / '+a.relayRoundTripMs+' ms')}
 ${row('RMS jitter / pointing allocation',n(v.jitterUrad,2)+' / '+n(v.limitUrad,2)+' μrad')}
 ${row('Lateral pointing error',n(v.spotM,2)+' m')}
 ${row('Pointing and range checks',issues(v.failures))}
 ${row('Gateway / relay ceiling',a.gatewayCapMbps/1000+' / '+a.relayDownCapMbps/1000+' Gbit/s')}
 ${row('Acquisition / credited overlap',a.acquisitionS+' / '+v.overlapS+' s')}
 ${row('Unavailable per '+a.cycleS+' s cycle',n(v.outageS,0)+' s')}
 ${row('Scheduled usable fraction',pct(v.availability))}
 ${row('Mean up / down',n(v.meanUpMbps)+' / '+n(v.meanDownMbps)+' Mbit/s')}
 ${row('Backlog growth at continuous offered rate',n(v.backlogMB,0)+' MB/cycle')}
 <p>Assume ${pct(a.scheduledAvailability)} relay access before acquisition. The downlink reservation is also the offered traffic for this backlog test. The installed communications allocation of ${n(a.installedPeakKW*1000,0)} W is already in services. The proxy pointing screen cannot verify field of regard, receiver performance or provider access.</p>`;
}
function basis(){
 return `<h3>Evidence and calculation basis</h3><p>Fixed vehicle ${p.vehicle}. The May 200 kW / 3 t revision is a separate design. The October manufacturing demonstrator and the manufacturer’s concept identify goals. Exact dimensions, power boundaries and the flight equipment list remain unresolved.</p>
 <ol>${method.map(x=>`<li>${x}</li>`).join('')}</ol><h3>Source records</h3>
 <ul>${p.sources.map(x=>`<li>${link(x.url,x.title)}</li>`).join('')}</ul>`;
}
export function mountBenchmark(host){
 const query=k=>host.querySelector(k),fixed=study(p);
 let result,tab=0;
 host.innerHTML=`<section class="rw panel sc-study"><div class="sc-lead">
 ${referenceIllustrationImage('starcloud-3',{className:'sc-art',sizes:'165px',loading:'eager'})}
 <div><small>STARCLOUD-3 · INLINE DEPLOYABLES</small><h2>Can 235 kW fit in two tonnes?</h2>
 <p>Compare four power definitions and test what the hardware would need to weigh. This study leaves your mission unchanged.</p></div>
 ${button('data-cloud-save','Export JSON')}</div>
 <div data-cloud-summary aria-live="polite"></div>
 <div class="rw-buttons" role="group" aria-label="Starcloud trials">${Object.entries(cases).map(([k,v])=>button('data-cloud-case="'+k+'"',v)).join('')}</div>
 <details><summary>Change assumptions</summary><div class="rw-inputs">${controls}</div>
 <p>The installed vehicle stays fixed. Specific mass and remaining equipment budgets apply only to the separate design trial. Larger coolant rises require new operating limits. Rigidity and pointing assumptions affect the original arms and relay.</p></details>
 </section><section class="rw panel sc-study"><div class="rw-buttons" role="group" aria-label="Starcloud details">${tabs.map((v,i)=>button('data-cloud-tab="'+i+'"',v)).join('')}</div><div data-cloud-content></div></section>`;
 function paint(){
  host.querySelectorAll('[data-cloud-tab]').forEach((x,i)=>x.setAttribute('aria-pressed',String(i===tab)));
  query('[data-cloud-content]').innerHTML=[power,massTrade,angles,deployment,flex,optical,basis][tab](result);
 }
 function update(s){
  result=evaluate(p,s);
  for(const [key] of choices)query('select[name="'+key+'"]').value=s[key];
  query('[data-cloud-summary]').innerHTML=summary(result);
  paint();
 }
 host.onchange=e=>{
  if(e.target.tagName!=='SELECT')return;
  const key=e.target.name;
  update({...result.settings,[key]:values(key)[e.target.selectedIndex]});
 };
 host.oninput=e=>{
  const slider=e.target;
  if(!slider.hasAttribute('data-cloud-time'))return;
  slider.style.setProperty('--payout',100*slider.value/slider.max+'%');
  query('[data-cloud-pose]').innerHTML=pose(Number(slider.value));
 };
 host.onclick=e=>{
  const el=e.target.closest('button');if(!el)return;
  const d=el.dataset;
  if(d.cloudTab){tab=Number(d.cloudTab);paint();el.parentElement.scrollIntoView({block:'start'});}
  if(d.cloudCase){
   tab=d.cloudCase==='light'?1:0;update(trials[d.cloudCase]);
   query('[data-cloud-summary]').scrollIntoView({block:'nearest'});
  }
  if(d.cloudAngle||d.cloudBoundary||d.cloudCell||d.cloudExcite){
   const s={...result.settings};
   if(d.cloudAngle)s.tilt=Number(d.cloudAngle);
   if(d.cloudBoundary)s.boundary=d.cloudBoundary;
   if(d.cloudCell)[s.pvKg,s.radKg]=d.cloudCell.split(',').map(Number);
   if(d.cloudExcite)s.frequency=d.cloudExcite==='resonance'?'resonance':Number(d.cloudExcite);
   const attr=el.getAttributeNames().find(k=>k.startsWith('data-cloud-'));
   update(s);query('['+attr+'="'+el.getAttribute(attr)+'"]').focus({preventScroll:true});
  }
  if('cloudSave' in d){
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([JSON.stringify({...fixed,trial:result},null,2)],{type:'application/json'}));
   a.download='starcloud-mass-power.json';host.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
 };
 update(trials.baseline);
 return {destroy(){host.onchange=host.oninput=host.onclick=null;}};
}
