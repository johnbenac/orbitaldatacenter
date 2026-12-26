import {deploymentLayout,leafPose,deploymentSchedule} from './deployment.js';
import {plants} from './orbital-plants.js';
import {evaluate,study,cases,defaults,june,reflex,method} from './orbital-study.js';
import {referenceIllustrationImage} from './reference-illustrations.js';

const n=(v,d=1)=>Number.isFinite(v)?v.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const kw=v=>n(v)+' kW',kg=v=>n(v,0)+' kg',area=v=>n(v,0)+' m²',pct=v=>n(100*v)+'%';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const row=(label,value)=>`<div class="rw-row"><span>${label}</span><b>${value}</b></div>`;
const box=(label,value,detail,pass)=>`<div><small>${label}</small><strong class="${pass?'rw-mint':'rw-amber'}">${value}</strong><span>${detail}</span></div>`;
const table=(header,rows,klass='')=>`<div class="rw-table ${klass}"><table><thead><tr>${header.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead>
 <tbody>${rows.map(([a,...cells])=>`<tr><th scope="row">${a}</th>${cells.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const button=(data,label,active)=>`<button type="button" ${data}${active==null?'':' aria-pressed="'+active+'"'}>${label}</button>`;
// Orthographic projection of the same articulated leaf frames as the mission.
// Auto-fit to the current pose so the folded arm remains legible on a phone.
function armDiagram(p,progress){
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
 return `<svg class="ob-visual" viewBox="0 0 640 168" role="img" aria-label="Orbital panel geometry at ${pct(progress)} of the deployment timeline">
  <g stroke="#0c1822" stroke-width=".8">${paths.join('')}</g></svg>
  <div class="ob-legend"><span>Solar blanket</span><span>Radiators</span><span>Bus</span></div>
  <small>Scale adjusts to the span. Panel outlines omit rolls, hoses and service rails.</small>`;
}

const mm=x=>n(1000*x,1)+' mm',flow=x=>n(x,2)+' kg/s';
const metric=(label,value)=>row(label,'<span>'+value+'</span>');
const fixed=plants.map(study);
const names=['June 2026','September · Reflex'];
const tabs=['Power & cooling','Rack & bus','Physical routes','Deployment','Evolution','Evidence'];
function controls(p,s){
 const modes=p.id===june?['installed','custom']:Object.keys(cases);
 const select=(key,name,options,label=x=>x)=>`<label>${name}<select name="${key}">${options.map(v=>
  `<option value="${v}"${s[key]===v?' selected':''}>${label(v)}</option>`).join('')}</select></label>`;
 return `<div class="rw-inputs">
 ${select('mode','Power definition',modes,x=>x==='installed'?n(p.itKw,0)+' kW IT':cases[x])}
 ${select('target','Trial IT load',Array.from(new Set([p.itKw,50,75,100,125,150,175,200,225,250])).sort((a,b)=>a-b),kw)}
 ${select('duty','Time at peak',[.1,.25,.5,.78,1],x=>Math.round(x*100)+'%')}
 ${select('beta','Solar beta',[0,30,45,60,65,70,80,90],v=>v+'°')}
 ${select('age','Service age',[0,1,3,5],v=>v+' yr')}
 ${select('faces','Emitting faces',[2,1])}</div>`;
}
function summary(p,b){
 const x=b.result,s=b.settings,t=p.energySystem.thermal,pass=!x.limits.length;
 return `<div class="sc-metrics">
 ${box('Requested peak IT',kw(x.peakITKW),kw(x.meanITKW)+' mean with powered idle',pass)}
 ${box('Peak IT within limits',b.ceilingKW===null?'Below idle':kw(b.ceilingKW),'Up to this request · power and heat only',pass)}
 ${box('Coolant required',flow(x.flowKgS),flow(t.nominalFlowKgS)+' available at '+t.designDeltaK+' K rise',x.flowKgS<=t.nominalFlowKgS)}
 </div>
 <p class="${pass?'sc-point':'sc-alert'}">${pass?'Power and cooling support this load.':'Outside limits · '+x.limits.join(' · ')+'.'}
 ${p.id===june?'The study weighs '+kg(p.wetKg)+' wet, '+kg(p.wetKg-p.reported.massKg)+' above the approximate June mass.':'The folded radiator exceeds the launch envelope by '+n(-p.launch.radialClearanceM,2)+' m radially.'}
 Routing remains open.</p>
 <small>${s.mode==='array'?'Array output capped before aging. ':s.mode==='bus'?'Bus limit covers active loads before recharge. ':''}${pct(s.duty)} active · year ${s.age} · β ${s.beta}° · ${n(b.environment.orbit.shadowS/60)} min in eclipse</small>`;
}
function power(p,b){
 const x=b.result,v=b.environment,{electrical:e,thermal:t}=p.energySystem;
 return `<h3>Time at the requested peak</h3>
 <p>${b.dutyLimit>0?`Power and cooling allow up to <b>${pct(b.dutyLimit)}</b> of each orbit at ${kw(x.peakITKW)}, with the rest at ${kw(p.idleKw)} idle. This assumes rapid cycling. The percentage cannot be read as a single continuous compute session.`:
 'No positive duty cycle fits this request. Lower the peak or change the hardware. Shorter pulses still draw the full branch current.'}</p>
 <h3>Where the power goes</h3>
 <div class="ob-split"><div>
 ${metric('Solar rating / available',kw(v.arrayKW)+' / '+kw(v.solar.inputKW))}
 ${metric('Clipped at converters',kw(v.solar.curtailedKW))}
 ${metric('Maximum delivered to bus',kw(v.solar.busKW))}
 ${metric('Peak bus / recharge',kw(x.peakBusKW)+' / '+kw(x.chargeKW))}
 ${metric('Mean IT + auxiliaries + losses',n(x.meanITKW)+' + '+n(x.auxKW)+' + '+kw(x.lossesKW))}
 ${metric('Mean bus demand',kw(x.busKW))}
 ${metric('Eclipse withdrawal',n(x.withdrawKWh)+' kWh')}
 </div><div>
 ${metric('Sunlight / eclipse heat',kw(x.sunHeatKW)+' / '+(v.orbit.shadowS?kw(x.shadowHeatKW):'No eclipse'))}
 ${metric('Absorbed radiation',n(v.absorbedWm2)+' W/m²')}
 ${metric('Radiator equilibrium',n(x.panelK)+' K')}
 ${metric('Coolant rise',n(x.riseK)+' K')}
 ${metric('Return / liquid limit',n(x.returnK)+' / '+n(x.returnLimitK)+' K')}
 ${metric('Panel area needed / installed',(x.radM2===null?'No solution':area(x.radM2))+' / '+area(p.radiatorM2))}
 ${metric('Solar area needed / installed',area(x.pvM2)+' / '+area(p.solarM2))}
 </div></div>
 <p>Peak branch current and recharge must fit together. Coolant sizing uses the hotter phase average with rapid cycling. A long burst can demand more cooling. Area estimates hold the installed pump and wiring fixed.</p>
 <h3>Capacity checks</h3>
 ${table(['Limit','Required','Available','Margin'],[...x.checks].sort((a,b)=>a.ok-b.ok).map(c=>{
  const fmt=v=>n(v,c.unit==='kg/s'?2:1)+' '+c.unit;
  return [c.name,fmt(c.required),fmt(c.available),`<span class="${c.ok?'rw-mint':'rw-amber'}">${fmt(c.margin)}</span>`];
 }))}
 <p>${e.mppt.count} solar converters · ${e.payload.modules} payload converters · ${e.distribution.feeds} primary feeds at ${e.family.primaryV} V. The ${t.pump.id} pump draws ${kw(t.pumpNominalKW)} at ${n(t.headPa/1000)} kPa.
 ${x.flowKgS>t.nominalFlowKgS?'Rework the pump, passages and manifold losses together. Increasing panel area alone cannot move that heat.':''}</p>`;
}
function rack(p,st){
 const r=p.rack,f=p.fabric,i=p.installation,slot=r.slots[st.tray-1];
 const cells=[];
 for(let y=r.rows-1;y>=0;y--)for(let x=0;x<r.columns;x++){
  const a=r.slots.find(v=>v.row===y&&v.column===x&&v.bay===st.bay);
  if(!a)cells.push('<span aria-label="Spare"></span>');
  else cells.push(button(`data-tray="${a.tray}" class="${i.findings.some(b=>[b.a,b.b].includes('compute-'+a.tray))?'ob-risk':''}"`,'Tray '+a.tray,st.tray===a.tray));
 }
 const proposal=p.trial;
 return `<h3>Installed rack · ${p.trays} trays in ${r.capacity} positions</h3>
 <p>${p.id===june?'One rack with about eight servers was described. The study assigns three generic trays per server equivalent. The mapping is illustrative.':'The study assigns four columns of generic trays. The server count and bus drawing remain undisclosed.'}
 Each slot reserves ${r.slotDimensionsM.map(v=>n(v,2)).join(' × ')} m with a ${mm(r.serviceAisleM)} service aisle.</p>
 <div class="rw-buttons" role="group" aria-label="Rack bay">${Array.from({length:r.bays},(_,i)=>button('data-bay="'+i+'"','Bay '+(i+1),st.bay===i)).join('')}</div>
 <div class="ob-split"><div class="ob-slots" style="grid-template-columns:repeat(${r.columns},minmax(0,1fr))">${cells.join('')}</div>
 <div>${slot?`<h3>Tray ${slot.tray} · installed rating</h3>
 ${i.findings.some(x=>[x.a,x.b].includes('compute-'+slot.tray))?'<small class="rw-amber">Check controller clearance</small>':''}
 ${row('Column / row',(slot.column+1)+' / '+(slot.row+1))}
 ${row('Power feed',slot.feed+' · '+n(slot.currentA,2)+' A')}
 ${row('Lead drop',n(slot.dropV,3)+' V')}
 ${row('Data link',slot.data+' → '+slot.switchId)}
 ${row('Cooling','Column '+(slot.column+1)+' supply + return')}`:'<p>Empty bay. Spare volume does not include additional feeds, switches or cooling.</p>'}
 <small>View along the bus axis. Dashed positions are unoccupied. Amber marks an equipment conflict.</small></div></div>
 <h3>Bus accommodation</h3>
 <p>${[p.bodyWidthM,p.bodyHeightM,p.bodyLengthM].map(v=>n(v,2)).join(' × ')} m bus · ${f.topology.toLowerCase()} · ${f.leafCount} leaf and ${f.spineCount} spine switches · ${f.usedSwitchPorts} of ${f.availableSwitchPorts} ports assigned · ${n(f.allocatedBisectionGbps,0)} Gbit/s bisection.</p>
 <p class="${i.findings.length?'sc-alert':'sc-point'}">${n(i.pairs,0)} equipment pairs checked. Closest pair is ${i.minimum.a} and ${i.minimum.b} with ${mm(i.minimum.gapM)} signed clearance.</p>
 ${proposal?.mm?`<h3>Controller relocation trial</h3><p>Moving the controller ${proposal.boxOnly.mm} mm outward clears the 5 mm equipment review band but leaves ${proposal.boxOnly.flags} cable exits obstructed. The first 1 mm step clearing both exit sweeps is +${proposal.mm} mm along X. The smallest box gap becomes ${mm(proposal.gapM)}. Recheck the mount, cut lengths, service access and complete cable runs before accepting the move. The reference stays unchanged.</p>`:''}
 <details><summary>Bus equipment positions in metres</summary>${table(['Box','Frame','X · Y · Z','Width · height · depth'],p.boxes.map(x=>[x.id,x.frame,x.positionM.map(v=>n(v,3)).join(' · '),x.dimensionsM.map(v=>n(v,3)).join(' · ')]))}</details>
 <h3>Equipment mass by subsystem</h3>
 ${table(['Subsystem','Entries','Mass'],[...new Set(p.equipment.map(x=>x.subsystem))].map(k=>{
  const rows=p.equipment.filter(x=>x.subsystem===k);
  return [k,rows.length,kg(rows.reduce((a,x)=>a+x.extendedMassKg,0))];
 }))}
 <p>Dry equipment ${kg(p.totals.hardwareKg)} + growth ${kg(p.totals.growthKg)} + consumables ${kg(p.totals.consumablesKg)} = ${kg(p.wetKg)} wet. The ${kg(p.totals.adapterKg)} launch interface is separate. Totals use unrounded values.</p>
 <details><summary>All ${p.equipment.length} equipment allocations</summary>${table(['ID','Item','Quantity','Mass'],p.equipment.map(x=>[x.wbs,esc(x.item),n(x.quantity,0)+' '+esc(x.unit),n(x.extendedMassKg,2)+' kg']))}</details>`;
}

function routes(p){
 const r=p.routing,f=p.fluid,last=f.poses.at(-1),t=p.energySystem.thermal;
 const groups=[...new Set(r.rows.map(x=>x.groupId))].map(id=>{
  const rows=r.rows.filter(x=>x.groupId===id);
  return [id,rows.length,rows.reduce((s,x)=>s+x.sections,0),n(Math.min(...rows.map(x=>x.cutLengthM-x.chordM)),2)+' m',
   rows.filter(x=>x.hits||x.routeBendLimited||x.chordM>x.cutLengthM).length];
 });
 return `<h3>Electrical routes · mounted connectors</h3>
 <p>${r.sections} physical sections and ${n(r.interfaces,0)} connector interfaces. The cut margin subtracts the longest straight connector span from the specified cut. Flags include a short cut, constrained nominal bend or a cable exit crossing another equipment box.</p>
 ${table(['Group','Circuits','Sections','Min cut margin','Flags'],groups)}
 <p>${r.rows.filter(x=>x.hits).map(x=>`${x.id} needs space at ${x.hits}.`).join(' ')}
 ${r.probes.length?`${r.probes.length} controlled conductors hold length and minimum radius at all four combinations of seated and 45 mm withdrawn plugs. The remaining cuts need independent service checks.`:
 'No controlled plug withdrawal paths have been established for this revision.'}
 The screen leaves full route separation, ties, vibration and service access open.</p>
 <details><summary>Inspect individual circuits</summary>
 ${table(['Circuit','From','To','Cut','Span','Exit review'],r.rows.map(x=>[x.id,x.fromBoxId,x.toBoxId,n(x.cutLengthM,2)+' m',n(x.chordM,2)+' m',x.hits||'—']))}</details>
 <h3>Coolant and propulsion lines</h3>
 <p>${t.pumpsOperating} duty and ${t.pumpsInstalled-t.pumpsOperating} standby pump · ${t.layout.branches} banks · ${t.layout.coldPlatePathsPerBranch} cold plates per branch. Hydraulic model bores are ${mm(t.layout.headerBoreM)} at the header and ${mm(t.layout.branchBoreM)} on each branch. The ledger carries ${kg(t.fluidKg)} of fluid and ${kg(t.lineMetalKg)} of line metal.</p>
 <p class="sc-alert">${last.sectionIssues} section findings in the deployed pose. The checks cover ${last.sections} tube sections joined into ${last.paths} paths (${n(last.lengthM)} m). Fitting approach and bend issues require rerouting before a pressure or clearance sign-off.</p>
 ${table(['Affected line','Finding'],[...new Set(f.issues.map(x=>x.routeId))].map(id=>[esc(id),f.issues.filter(x=>x.routeId===id).map(x=>x.code.replaceAll('-',' ')).join(' · ')]))}
 <details><summary>All fluid circuits at deployment</summary>
 ${table(['Circuit','Paths','Length','Min radius'],f.circuits.map(x=>[x.id,x.paths,n(x.lengthM,2)+' m',x.minRadiusM==null?'Straight':mm(x.minRadiusM)]))}</details>
 <p>These geometric centerlines precede joint route planning. Reconcile lengths, fittings and headers with the thermal model before changing the pump selection.</p>`;
}
function pose(p,i){
 const v=p.fluid.poses[i],m=deploymentSchedule(v.fraction,p);
 return `${armDiagram(p,v.fraction)}
 <div class="sc-point">${n(v.seconds/60,1)} min · ${v.locked?'All locked':esc(m.title)} · ${pct(m.pv)} solar payout</div>
 ${row('Radiator branches ready',v.ready?'Both banks':'Hold full load')}
 ${row('Joined fluid length',n(v.lengthM,2)+' m')}
 ${row('Section findings',v.sectionIssues)}
 ${row('Maximum endpoint residual',n(v.maxEndpointM*1e6,2)+' µm')}`;
}
function deployment(p,st){
 const l=p.launch,c=p.clearance;
 return `<h3>From launch restraints to full span</h3>
 <div data-pose aria-live="polite">${pose(p,st.pose)}</div>
 <label>Deployment sample · ${p.fluid.poses.length} positions
 <input type="range" data-motion min="0" max="${p.fluid.poses.length-1}" value="${st.pose}" style="--pos:${pct(st.pose/(p.fluid.poses.length-1))}"></label>
 <p>Each wing measures ${n(p.wingLengthM)} × ${n(p.wingWidthM)} m. Two radiator banks each unfold ${p.radiatorPanelsPerBank} leaves to ${n(p.radiatorLengthM)} m. The rigid panel and bus screen finds ${c.actual} intersections at ${c.samples} poses. It excludes brackets, hose sweeps, flexure and continuous motion.</p>
 <h3>Launch screen · ${esc(p.launcherLabel)} proxy</h3>
 <div class="ob-split"><div>
 ${row('Deployed span',n(p.dimensions.fullSolarSpanM,2)+' m')}
 ${row('Stowed diameter × length',n(p.stowedDiameterM,2)+' × '+n(p.stowedLengthM,2)+' m')}
 ${row('Maximum fairing diameter',n(l.maxDiameterM,2)+' m')}
 ${row('Launch mass',kg(p.launchKg))}</div><div>
 ${row('Limiting part',esc(l.limitingPart))}
 ${row('Radial clearance',mm(l.radialClearanceM))}
 ${row('Axial clearance',mm(l.axialClearanceM))}
 ${l.cargoAccess?row('Hull passage margin',mm(l.cargoAccess.hullMarginM)):''}
 </div></div>
 <p class="${l.fit?'sc-point':'sc-alert'}">${l.fit?'The folded stack fits the study profile with little radial reserve. Check tolerances and vibration travel.':'The folded stack fails both the fairing profile and cargo passage. Repartition the leaves and recheck hinges, lines and release before assigning a carrier.'} No operational launcher is established.</p>`;
}
function evolution(){
 const [a,b]=plants;
 const pairs=[['Peak IT',p=>p.itKw,'kW'],['Wet mass',p=>p.wetKg,'kg'],['Full span',p=>p.dimensions.fullSolarSpanM,'m'],
  ['Trays',p=>p.trays,''],['Fabric switches',p=>p.fabric.switchCount,''],['Array',p=>p.solarM2,'m²'],
  ['Radiators',p=>p.radiatorM2,'m²'],['Battery',p=>p.batteryKWh,'kWh'],['Cable sections',p=>p.routing.sections,''],
  ['Nominal flow',p=>p.energySystem.thermal.nominalFlowKgS,'kg/s']];
 return `<h3>What changed between the two designs?</h3>
 <p>June reports generation. September gives a peak without identifying the electrical boundary. Dividing the two claims would mix unlike quantities. Compare these fixed engineering allocations instead. This view ignores changes to the trial above.</p>
 <div class="ob-legend"><span>June</span><span>September</span></div>
 <div class="ob-bars">${pairs.map(([label,get,unit])=>{
  const values=plants.map(get);
  return `<span>${label}</span><div>${values.map(x=>`<i style="width:${pct(x/Math.max(...values))}"></i>`).join('')}</div><b>${values.map(x=>n(x,x%1?1:0)).join(' → ')} ${unit}</b>`;
 }).join('')}</div>
 <p>The study increases peak IT by ${n(b.itKw/a.itKw)}× and changes from one fabric switch to a leaf–spine network. Coolant flow increases only ${n(b.energySystem.thermal.nominalFlowKgS/a.energySystem.thermal.nominalFlowKgS)}×. The radiator folds become the launch constraint. Each pair of bars uses its own scale.</p>
 <h3>Three readings of the September peak</h3>
 ${table(['250 kW at','Peak IT','Mean IT','Peak bus','Max duty','Limits'],fixed[1].trials.map(x=>[{installed:'IT',array:'Array',bus:'Bus'}[x.mode],kw(x.peakITKW),kw(x.meanITKW),kw(x.peakBusKW),pct(x.dutyLimit),x.limits]))}
 <p>The array case caps generation and retains the 250 kW IT request to expose unmet demand. The bus case solves for the IT share. All three assume 78% active time.</p>
 <h3>Same continuous IT request</h3>
 <p>At 80° beta in year zero, how much heat and coolant would each design need? Values past the installed tray count extrapolate existing branch losses. They describe the redesign burden. No extra hardware is installed.</p>
 ${table(['IT','June heat','Sept heat','June flow','Sept flow'],fixed[1].sweep.map(y=>{
  const x=fixed[0].sweep.find(v=>v.peakITKW===y.peakITKW);
  return [kw(y.peakITKW),kw(x.heatKW),kw(y.heatKW),flow(x.flowKgS),flow(y.flowKgS)];
 }))}
 <p>At 250 kW the June study would need about ${fixed[0].sweep.at(-1).trays} equivalent trays for ${a.rack.capacity} slots. September provides those watts in ${b.trays} higher-power trays, but still needs a new heat transport design.</p>`;
}
function evidence(p){
 return `<h3>${esc(p.revision)} · ${p.vehicle}</h3>
 <p>${p.id===june?'The June figures describe one historical configuration. The April render is a visual antecedent only. The 35 kW IT allocation and the radiator axis are study choices.':'Reflex leads the platform effort. Approaching 250 kW is a target. Mass, span, server count and the power measurement point are unresolved. Passive radiation can coexist with pumped internal transport.'} The FCC notice describes the broader program. The separate GPU demonstration does not identify the operational launcher.</p>
 <h3>Open evidence</h3><ul>${p.unresolved.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>
 <h3>Sources</h3><ul>${p.sources.map(x=>`<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a> · ${esc(x.date)}</li>`).join('')}
 <li><a href="${esc(p.launch.sourceUrl)}" target="_blank" rel="noopener noreferrer">Historical launch profile · ${esc(p.launcherLabel)}</a></li></ul>
 <h3>How to read the results</h3><ul>${method.map(x=>`<li>${x}</li>`).join('')}</ul>`;
}

export function mountBenchmark(host,hardware,revision){
 const requested=revision||new URLSearchParams(location.search).get('revision')||hardware?.input?.referenceCenterId;
 let index=requested===reflex?1:0,tab=0;
 const states=plants.map(p=>({settings:defaults(p),bay:0,tray:1,pose:p.fluid.poses.length-1}));
 const query=s=>host.querySelector(s);
 host.innerHTML=`<section class="rw panel sc-study">
 <div class="rw-top"><div class="rw-buttons" role="group" aria-label="Orbital revision">
 ${names.map((v,i)=>button('data-rev="'+i+'"',v)).join('')}</div>${button('data-save-orbital','Export JSON')}</div>
 <div class="sc-lead" data-heading></div>
 <div data-result aria-live="polite"></div>
 <div class="rw-buttons">${button('data-scenario="base"','Reset revision')}${button('data-scenario="full"','Continuous IT')}${button('data-scenario="eclipse"','Year 5 eclipse')}${button('data-scenario="stress"','250 kW IT trial')}</div>
 <div data-controls></div><small>Changing the trial load selects the IT trial. Each revision keeps its own settings while this page is open.</small></section>
 <section class="rw panel sc-study"><div class="rw-buttons" role="group" aria-label="Orbital details">
 ${tabs.map((v,i)=>button('data-orbital-tab="'+i+'"',v)).join('')}</div><div data-content></div></section>`;
 function redraw(){
  const p=plants[index],st=states[index],b=evaluate(p,st.settings);
  const selected=document.activeElement;
  const focus=host.contains(selected)?['name','data-bay','data-tray'].find(k=>selected.hasAttribute(k)):null;
  host.querySelectorAll('[data-rev]').forEach((el,i)=>el.setAttribute('aria-pressed',i===index));
  host.querySelectorAll('[data-orbital-tab]').forEach((el,i)=>el.setAttribute('aria-pressed',i===tab));
  if(query('[data-heading]').dataset.id!==p.id){
   query('[data-heading]').dataset.id=p.id;
   query('[data-heading]').innerHTML=referenceIllustrationImage(p.id,{className:'sc-art',sizes:'165px',loading:'eager'})+
    `<div><small>ORBITAL · FIXED REFERENCE · ${p.vehicle}</small>
    <h2>${index?'What can a 250 kW peak support?':'How much compute can 100 kW of solar support?'}</h2>
    <p>${index?'Reflex describes a peak approaching 250 kW. Try IT, bus or array power. The mass and dimensions are study estimates.':'June describes about 100 kW of generation, 100 m of span and two tonnes for the spacecraft. The study installs 35 kW of IT.'} Trials leave the active mission unchanged.</p></div>`;
  }
  query('[data-result]').innerHTML=summary(p,b);
  query('[data-controls]').innerHTML=controls(p,st.settings);
  query('[data-content]').innerHTML=[()=>power(p,b),()=>rack(p,st),()=>routes(p),()=>deployment(p,st),evolution,()=>evidence(p)][tab]();
  if(focus)query('['+focus+'="'+selected.getAttribute(focus)+'"]')?.focus({preventScroll:true});
 }
 host.onchange=e=>{
  if(e.target.tagName!=='SELECT')return;
  const {name,value}=e.target,s=states[index].settings;
  s[name]=name==='mode'?value:Number(value);
  if(name==='target')s.mode='custom';
  redraw();
 };
 host.oninput=e=>{
  if(!e.target.hasAttribute('data-motion'))return;
  const i=states[index].pose=Number(e.target.value);
  query('[data-pose]').innerHTML=pose(plants[index],i);
  e.target.style.setProperty('--pos',pct(i/Number(e.target.max)));
 };
 host.onclick=e=>{
  const el=e.target.closest('button');if(!el)return;
  const d=el.dataset,st=states[index],p=plants[index];
  if('saveOrbital' in d){
   const a=document.createElement('a'),data={...fixed[index],trialResult:evaluate(p,st.settings)};
   a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
   a.download=p.id+'-engineering.json';host.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);
   return;
  }
  if(d.rev)index=Number(d.rev);
  if(d.orbitalTab)tab=Number(d.orbitalTab);
  if(d.bay){st.bay=Number(d.bay);st.tray=p.rack.slots.find(x=>x.bay===st.bay)?.tray||0;}
  if(d.tray)st.tray=Number(d.tray);
  if(d.scenario)st.settings={...defaults(p),...({base:{},full:{duty:1},eclipse:{age:5,beta:0},stress:{duty:1,mode:'custom',target:250}}[d.scenario])};
  redraw();
  if(d.orbitalTab)el.parentElement.scrollIntoView({block:'start'});
 };
 redraw();
 return {destroy(){host.onclick=host.onchange=host.oninput=null}};
}
