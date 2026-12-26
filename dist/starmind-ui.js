import {plant as p} from './starmind-plant.js';
import {study,evaluate,trials,choices,method,supplier,actionFor,disposition} from './starmind-study.js';
import {referenceIllustrationImage} from './reference-illustrations.js';

const n=(x,d=1)=>Number.isFinite(x)?x.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const kw=x=>n(x)+' kW',pc=x=>n(100*x)+'%',m2=x=>n(x,0)+' m²',temp=x=>n(x)+' K';
const table=(head,rows)=>`<div class="rw-table"><table><thead><tr>${head.map(v=>`<th scope="col">${v}</th>`).join('')}</tr></thead><tbody>${rows.map(([k,...items])=>`<tr><th scope="row">${k}</th>${items.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const line=(k,v)=>`<div class="rw-row"><span>${k}</span><b>${v}</b></div>`;
const badge=(a,b,c,good=false)=>`<div><small>${a}</small><strong class="${good?'rw-mint':'rw-amber'}">${b}</strong><span>${c}</span></div>`;
const option=(key,value)=>{const [,,values,names]=choices.find(x=>x[0]===key);return Array.isArray(names)?names[values.indexOf(value)]:value+names;};
const controls=choices.map(([key,label,values])=>`<label>${label}<select name="${key}">${values.map(v=>`<option value="${v}">${option(key,v)}</option>`).join('')}</select></label>`).join('');
const button=(attr,label,active)=>`<button type="button" ${attr}${active==null?'':' aria-pressed="'+active+'"'}>${label}</button>`;
const cases={baseline:'Restore baseline',faces:'160 m² total',failure:'Isolate loop A',shadow:'Year 5 eclipse',revision:'Larger passages & panels'};
const groups=['Capacity','Peak duty','Cooling','Rack & power','Routing','Deployment','Basis & sources'];
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const nameFor={both:'Both loops',standby:'A on spare',lostA:'A isolated',lostB:'B isolated'};
function summary(r){
 const b=r.conditions,s=r.settings;
 return `<div class="sc-metrics">
 ${badge('SUSTAINED IT',kw(r.continuousKW),r.ceiling?r.binding.join(' · '):'Idle load exceeds budget',r.averageMet)}
 ${badge('175 kW AVERAGE',r.averageMet?'In range':'Shortfall',kw(Math.abs(175-r.continuousKW))+(r.averageMet?' margin':' below target'),r.averageMet)}
 ${badge('250 kW PEAK',r.peakAvailable?n(r.pulse.pulseS,0)+' s':'Unavailable',r.peakAvailable?'Sunlit pulse upper bound':(r.live<128?'Half the rack isolated':'Instantaneous limit'))}
 </div><div class="sc-point">${nameFor[s.state]} · ${r.live} trays · ${m2(b.emittingM2)} emitting · β ${s.beta}° · ${n(b.orbit.shadowS/60)} min eclipse · Year ${s.years}</div>
 <p class="sc-alert">${b.redesign?'Hypothetical redesign. The fixed vehicle retains its 28 mm passages and original panel geometry. ':''}${r.averageMet?'The trial can sustain 175 kW in the resource model. ':r.target?'At 175 kW the limiting factors are '+r.target.limits.join(', ').toLowerCase().replace('radiator & return temperature','radiator and return temperature')+'. ':'The surviving rack peaks at '+kw(r.peak.itKW)+'. '}The original package fails the launch envelope. Routing and structural verification remain open.</p>`;
}
function tradeMap(r){
 const rows=[...new Set(r.map.map(x=>x.bore))],cols=[...new Set(r.map.map(x=>x.panels))];
 const grid=rows.map(d=>[''+d+' mm',...r.map.filter(x=>x.bore===d).map(x=>{
  const label=d+' mm and '+x.panels+' times area, '+kw(x.continuousKW)+', '+x.binding;
  return button('class="sm-cell '+(x.averageMet?'sm-pass':'')+'" aria-label="'+esc(label)+'" data-sm-design="'+d+','+x.panels+'"',
   n(x.continuousKW)+(x.averageMet?' ✓':''),r.settings.bore===d&&r.settings.panels===x.panels);
 })]);
 return `<h3>Which changes reach 175 kW?</h3>
 <p>Select a cell to test a rotary passage diameter against a panel area multiplier. Values show sustained IT in kW. A check mark means the resource budget reaches the average target. Orbit, failure state and area interpretation stay fixed.</p>
 <div class="sm-map">${table(['Bore',...cols.map(x=>x+'×')],grid)}</div>
 <p class="sc-point">${r.settings.bore} mm · ${r.settings.panels}× · ${kw(r.continuousKW)} · ${r.binding.join(', ')}. ${r.map.filter(x=>x.averageMet).length} of ${r.map.length} trials reach the target.</p>
 <p>These changes require new rotary joints or panel hardware. Added mass, packaging and deployment loads have yet to be assessed.</p>`;
}
function capacity(r){
 const b=r.conditions,s=r.settings;
 const compare=r.sweep.filter(a=>a.state===s.state);
 const rows=r.sweep.filter(a=>a.area===s.area);
 return `<h3>How much compute can stay on?</h3>
 <p>SpaceX gives an average of 175 kW and a peak of 250 kW. A rating of 160 m² could describe either the panel footprint or the sum of its two emitting faces. Select a bar to test each reading.</p>
 <div class="sm-bars">${compare.map(x=>button('data-sm-area="'+x.area+'"',
  `<span>${option('area',x.area)} · ${m2(x.emittingM2)} live</span><b>${kw(x.continuousKW)}</b>
  <i><em style="width:${100*x.continuousKW/250}%"></em></i>`,s.area===x.area)).join('')}
 <div class="sm-axis"><span>0</span><span>175 kW mean</span><span>250 kW</span></div></div>
 <p>Both cases use the same live trays, orbit and cooling hardware. The area multiplier is ${s.panels}×. The marker shows the reported mean.</p>
 <div class="sm-compute">${line('Equivalent active trays',n(r.activeTrays)+' of '+r.live)}${line('Gross arithmetic estimate',n(r.computeTflops/1000,2)+' PFLOP/s')}</div>
 <p>${method[7]}</p>
 ${tradeMap(r)}
 <h3>Cooling redundancy</h3>
 ${table(['State','Trays','IT ceiling','Peak rack','Binding limit'],rows.map(a=>[
  button('data-sm-loop="'+a.state+'"',nameFor[a.state],s.state===a.state),a.live,kw(a.continuousKW),kw(a.peakKW),a.binding]))}
 <p>One standby pump can replace a duty pump after a successful transfer. Losing an entire loop disconnects 64 trays and one blade. The common fabric and spacecraft services stay on.</p>
 <h3>Where the power goes</h3>
 ${points(r,[['IT input',a=>kw(a.itKW)],['Bus demand',a=>kw(a.supply.busKW)],['Sunlit bus with recharge',a=>kw(a.orbit.demandKW)],['Heat to remove',a=>kw(a.orbit.heatKW)],['Flow needed',a=>n(a.ladder.requiredFlow,2)+' kg/s'],['Panel temperature required',a=>temp(a.ladder.panelK)]])}
 <p>The array delivers up to ${kw(b.sunKW)} at the bus. Available flow is ${n(b.flow,2)} kg/s. The ceiling is a conditional IT power budget for generic hardware. It does not establish customer throughput.</p>`;
}
function points(r,rows){
 const series=[r.ceiling,r.target,r.peak];
 return table(['Quantity','Sustained','175 kW','Rack peak'],rows.map(([label,get])=>[label,...series.map(x=>x?get(x):'—')]));
}
function pulse(r){
 const u=r.pulse,b=r.conditions,top=r.peak;
 return `<h3>Peak power and repeated duty</h3>
 <p>The live rack draws ${kw(r.idle.itKW)} at idle and ${kw(top.itKW)} at full load. The calculation alternates these two states and includes their different wiring losses.</p>
 <div class="sc-metrics">${badge('DUTY NEEDED',u.requiredDuty==null?'Out of reach':pc(u.requiredDuty),'For a 175 kW mean')}
 ${badge('DUTY CEILING',pc(u.duty),'Optimistic rapid cycling',u.meetsAverage)}
 ${badge('CYCLING MEAN',kw(u.meanKW),r.ceiling?'At this duty ceiling':'Idle itself fails',u.meetsAverage)}</div>
 <h3>One full-rack pulse in sunlight</h3>
 ${line('Bus load / available solar',kw(top.supply.busKW)+' / '+kw(b.sunKW))}
 ${line('Battery contribution',kw(u.deficitKW))}
 ${line('Excess heat / sensible buffer',kw(u.excessKW)+' / '+n(u.bufferKJ/1000,2)+' MJ')}
 ${line('Thermal bound',u.thermalS==null?'No excess heat':n(u.thermalS)+' s')}
 ${line('Battery energy bound',u.packS==null?'No discharge':n(u.packS/60)+' min')}
 ${line('Pulse upper bound',n(u.pulseS)+' s')}
 <p>${top.supply.limits.length?'Peak blocked by '+top.supply.limits.join(', ')+'. ':''}${method[6]}</p>
 <h3>Repeated orbit · ${n(b.orbit.periodS/60)} minutes</h3>
 ${points(r,[['Eclipse withdrawal',a=>n(a.orbit.eclipseKWh)+' kWh'],['Recharge at bus',a=>kw(a.orbit.rechargeKW)],['Sunlit demand',a=>kw(a.orbit.demandKW)],['Generation margin',a=>kw(b.sunKW-a.orbit.demandKW)]])}
 <p>${n(b.usableKWh)} kWh usable. The steady-state columns assume continuous demand at each level. A negative margin drains the battery on repeated orbits.</p>`;
}
function cooling(r){
 const b=r.conditions,l=b.loop,t=p.cooling,a=r.target||r.peak;
 return `<h3>From the cold plates to space</h3>
 <div class="sc-flow"><div>Heat demand<b>${kw(a.orbit.heatKW)}</b>${kw(a.itKW)} IT</div><span>→</span>
 <div>Flow capacity<b>${kw(b.transferKW)}</b>${n(b.flow,2)} kg/s at 8 K</div><span>→</span>
 <div>Rejection limit<b>${kw(a.ladder.rejectionKW)}</b>${m2(b.emittingM2)} emitting</div></div>
 <p>Heat must pass both limits. With the current flow and conductance, the hottest supported coolant return is ${temp(b.returnMaxK)}. The panel calculation includes an effective Earth view of ${pc(r.settings.view)}.</p>
 ${points(r,[['Panel required',v=>temp(v.ladder.panelK)],['Fluid rise',v=>temp(v.ladder.riseK)],['Return required',v=>temp(v.ladder.returnK)],['Junction required',v=>temp(v.ladder.junctionK)],['NH₃ vapor pressure',v=>v.ladder.vaporPa==null?'Out of range':n(v.ladder.vaporPa/1e6,2)+' MPa']])}
 <p>Required temperatures above the 260–315 K property window indicate extrapolation. The model assumes a 2 MPa inlet, a ${temp(t.junctionLimitK)} junction limit and a ${temp(t.radiatorOpMaxK)} panel limit. Loss of liquid margin invalidates single-phase cooling.</p>
 <h3>One operating loop · ${r.settings.bore} mm rotary passages</h3>
 ${line('Operating point',n(l.flow,3)+' kg/s · '+n(l.path.totalPa/1000)+' kPa')}
 ${line('Rotary share of pressure drop',pc(l.path.rotary.pressurePa/l.path.totalPa))}
 ${line('Rotary / branch speed',n(l.path.rotary.velocityMS,2)+' / '+n(l.path.branch.velocityMS,2)+' m/s')}
 ${line('Discharge / design pressure',n(l.pressurePa/1e6,2)+' / '+n(t.fluid.designPressurePa/1e6,2)+' MPa')}
 ${line('Drive input / speed',kw(l.pumpKW)+' / '+pc(l.speed))}
 <p>The 2.5 m/s project velocity check covers the branch. The narrower rotary passage warrants its own erosion and pressure-loss review. The larger-passage trial keeps pump electrical input capped. No new joint or seal is qualified.</p>`;
}
function rack(r){
 const a=p.rack,b=r.conditions,f=a.fabric,top=r.peak.supply;
 const cells=Array.from({length:a.bays},(_,bay)=>{
  const tray=a.trays.filter(x=>x.bay===bay);
  return `<div><small>Bay ${bay+1} · ${tray.length}</small><div class="sm-rack">${Array.from({length:a.rows*a.columns},(_,i)=>{
   const x=tray.find(v=>v.row===a.rows-1-Math.floor(i/a.columns)&&v.column===i%a.columns);
   return x?`<button type="button" tabindex="-1" data-sm-number="${x.number}" class="sm-l${b.ids.includes(x.loop)?x.loop:0}" title="Tray ${x.number} · Leaf ${x.leaf}">${x.number}</button>`:'<i></i>';
  }).join('')}</div></div>`;
 }).join('');
 return `<h3>128 trays across six bays</h3><p>Select a tray to see its 48 V feed and worker link below. The left pair of columns is assigned to loop A and the right pair to B. The sixth bay is empty.</p>
 <div class="sm-racks">${cells}</div>
 <div class="sm-key"><span class="sm-l1">A</span> Loop A <span class="sm-l2">B</span> Loop B <span class="sm-l0">×</span> Isolated</div>
 <label>Inspect tray<select data-sm-tray>${a.trays.map(t=>`<option value="${t.number}">Tray ${t.number} · Bay ${t.bay+1}, column ${t.column+1}, row ${t.row+1}</option>`).join('')}</select></label>
 <output data-sm-link></output>
 <h3>Network and power distribution</h3>
 <p>${f.leafCount} leaf switches × ${f.spineCount} spines × two links give ${a.links} trunks. ${f.portUsableGbps} Gbit/s usable per link supports a ${f.effectivePerWorkerGbps} Gbit/s worker allocation. With ${r.settings.spines} spines offline, each leaf has ${b.fLimit} Gbit/s for up to ${Math.max(...b.leafCounts)} active trays. The traffic ceiling is ${pc(b.trafficFraction)} of full activity. This assumes working routes.</p>
 ${points(r,[['48 V output',v=>kw(v.supply.payloadOut)],['28 V output',v=>kw(v.supply.serviceOut)],['Wiring loss',v=>kw(v.supply.wireKW)],['Conversion & controls',v=>kw(v.supply.converterKW)],['400 V per feed',v=>n(v.supply.primaryA)+' A'],['Max tray current',v=>n(v.supply.tray.amps)+' A'],['Max tray drop',v=>n(v.supply.tray.drop,2)+' V']])}
 <p>Installed limits are ${p.power.payload.capacityKW} kW at 48 V, ${p.power.services.capacityKW} kW at 28 V and ${p.power.distribution.feeds} × ${p.power.distribution.feedRatingA} A at 400 V. The text workload uses ${kw(top.fabricKW)} for switches at peak. Their full equipment allocation is ${kw(f.activeKW)}.</p>
 <p class="sc-alert">Each running pump draws ${n(top.pump.amps)} A against ${n(a.drives[0].allocatedA)} A per feed in the original four-way allocation and a ${n(a.drives[0].limitA)} A contact limit. Confirm drive mapping, protection and start current. Standby pumps receive no flow credit.</p>
 <h3>What the hardware represents</h3><p>The reference uses ${p.chipCount} generic accelerators in 128 trays. NVIDIA describes a compact NVL72 platform with ${supplier.gpu} GPUs and ${supplier.cpu} CPUs connected by NVLink. This trial retains the wired workbench proxy. Supplier tray geometry, cableless interfaces, local thermal paths and flight throughput need separate evidence.</p>`;
}
function routeLabel(x){
 return {fluid:'Pipe search limit',clearance:'Clearance finding',search:'Search limit',bend:'Bend shortfall',service:'Service open',retained:'Preliminary'}[actionFor(x)];
}
function routing(){
 const a=p.audit;
 return `<h3>Which paths still need work?</h3>
 <p>In the shipped geometry, 267 electrical searches hit their bounds and 17 returned clearance findings. Of these 284 flagged paths, 112 also miss the required bend radius. Two of the 25 captured fluid sections need replanning.</p>
 <div class="rw-inputs"><label>Route group<select data-sm-group>${a.groups.slice().reverse().map(g=>`<option value="${g.group}">${g.group} · ${g.total}</option>`).join('')}</select></label>
 <label>Cut or pipe<select data-sm-path></select></label></div>
 <output data-sm-evidence></output>
 ${table(['Group','Paths','Search','Gap','Bend','Service'],a.groups.map(x=>[x.group,x.total,x.searches,x.planner-x.searches,x.bends,x.service]))}
 <p>Gap counts refer to insufficient clearance. These findings overlap. A bounded search does not establish a collision. All 128 mounted tray connectors still need a release and withdrawal test. Loop A supply and return both reached the search limit. Isolation trials assume the surviving installation works.</p>
 <h3>What was retained</h3><p>The earlier H11 review accepted the static P-SA-1/2 collector repair and recorded 109 other planning failures among 496 returns. That review used a different planner stage and neighbor population. Its counts cannot be added to this capture. The repaired conductor remains clear of planner flags here.</p>
 <p>The ${a.wireCount} external cuts correspond to ${a.assemblies} assemblies and ${n(a.assemblyKg)} kg of cable and terminations in the equipment list. Diagnostic paths retain their measured length in the export. They cannot replace the mass estimate until verified. Motion, full-vehicle plumbing and service clearances remain open.</p>`;
}
function deployment(r){
 const g=p.geometry,f=g.fairing,l=r.structure;
 const leaves=g.bank.map(x=>[1,-1].map(sign=>`<rect x="373" y="${205+10*sign*x.station[1]-5*x.dimensionsM[2]}" width="54" height="${10*x.dimensionsM[2]}" rx="2"/>`).join('')).join('');
 return `<h3>The deployed cross exceeds the height allocation</h3>
 <figure class="sm-envelope"><figcaption>Front projection · original installation</figcaption>
 <svg viewBox="0 0 800 414" role="img" aria-label="The two deployed radiator blades extend beyond the dashed 30 metre limit.">
 <g fill="#80cbbb">${leaves}</g>
 <path d="M25 205H775" stroke="#789ee7" stroke-width="8"/><rect x="378" y="192" width="44" height="26" fill="#bccddf"/>
 <g stroke="#ffbb77" stroke-width="2" stroke-dasharray="7 6"><path d="M195 55H605M195 355H605"/></g>
 <g font-size="23" fill="#d4e1ed"><text x="25" y="188">75 m span</text><text x="448" y="39">${n(g.deployed.size[1],2)} m</text><text x="448" y="87" fill="#ffbb77">30 m target</text></g></svg>
 <small>Centers follow the installed stations. Wing and blade thicknesses are exaggerated.</small></figure>
 ${line('Height over target',n(l.heightExcessM,2)+' m')}
 ${line('Stowed bounds · m',g.stowed.size.map(x=>n(x,2)).join(' × '))}
 ${line('Required diameter / proxy envelope',n(g.stowedDiameterM,2)+' m / '+n(f.maxDiameterM,2)+' m')}
 ${line('Radial / axial clearance',n(f.radialClearanceM,2)+' m / '+n(f.axialClearanceM,2)+' m')}
 ${line('Cargo extraction hull margin',n(f.cargoAccess.hullMarginM,2)+' m')}
 ${line('Launch mass / study allowance',n(g.launchKg,0)+' / '+n(g.allowanceKg,0)+' kg')}
 <p class="sc-alert">${f.limitingPart} limits the folded package. The launch mass fits its allowance, but the stack and extraction path do not fit the modeled envelope. A new fold sequence and dispenser need a swept clearance test. The 2020 Starship profile is a planning proxy.</p>
 <h3>Load demand at ${r.settings.acceleration} m/s² transverse acceleration</h3>
 ${table(['Root','Shear · N','Moment · N m'],[['One wing',n(l.wingShearN,2),n(l.wingMomentNm,2)],['One blade',n(l.bladeShearN,2),n(l.bladeMomentNm,2)]])}
 <p>The launch case requires ${n(l.lugKN)} kN per lug. ${method[8]}</p>
 <details><summary>Deployment sequence · ${n(g.durationS/60,0)} min allocated</summary>${table(['Elapsed · s','Scheduled action'],l.stages.map(x=>[n(x.second,0),x.stage]))}</details>`;
}
function basis(){
 const refs=[...p.sources,supplier,{title:'NIST · Ammonia phase data',url:'https://webbook.nist.gov/cgi/cbook.cgi?ID=C7664417&Mask=4'},
 {title:'SpaceX · Starship Users Guide, March 2020, Figure 4',url:p.geometry.fairing.sourceUrl}];
 return `<h3>Evidence and limits</h3><p>The SpaceX overview sets the 175 kW average, 250 kW peak and 75 × 30 m envelope. The August archive supplies the 210 kW array and 160 m² radiator. The 840 m² solar area follows from 250 W/m² under the same rating conditions. The earlier June filing describes a different design point.</p>
 <ol>${method.map(x=>`<li>${x}</li>`).join('')}</ol>
 <h3>Source records</h3><ul>${refs.map(x=>`<li><a href="${esc(x.url)}" target="_blank" rel="noreferrer">${esc(x.title)} ↗</a></li>`).join('')}</ul>`;
}

export function mountBenchmark(host){
 const query=sel=>host.querySelector(sel);
 const baseline=study(p);
 let r=baseline.baseline,tab=0;
 host.innerHTML=`<section class="rw panel sc-study"><div class="sc-lead">
 ${referenceIllustrationImage('starmind-ai1',{className:'sc-art',sizes:'165px',loading:'eager'})}
 <div><small>SPACEX · STARMIND AI1</small><h2>Can AI1 sustain 175 kW?</h2>
 <p>Trace the limits from tray power to heat rejection. This fixed study leaves your mission unchanged.</p></div>
 ${button('data-sm-save','Export JSON')}</div>
 <div data-sm-summary aria-live="polite"></div>
 <div class="rw-buttons" role="group" aria-label="Starmind trials">${Object.entries(cases).map(([key,label])=>button('data-sm-case="'+key+'"',label)).join('')}</div>
 <p class="sc-point" data-sm-status role="status"></p>
 <details><summary>Change assumptions</summary><form><div class="rw-inputs">${controls}</div>
 <p>Changing bore or adding panels is a redesign trial. Transverse acceleration affects root loads only. The installation and launch checks retain the original geometry.</p></form></details>
 </section><section class="rw panel sc-study"><div class="rw-buttons" role="group" aria-label="Starmind details">${groups.map((title,i)=>button('data-sm-tab="'+i+'"',title)).join('')}</div><div data-sm-content></div></section>`;
 function tray(){
  const t=p.rack.trays[Number(query('[data-sm-tray]').value)-1],b=r.conditions;
  const v=p.power.payload.voltageV,watts=p.trayKw*1000;
  const amps=b.ids.includes(t.loop)?2*watts/(v+Math.sqrt(v*v-4*t.ohm*watts)):0;
  host.querySelectorAll('[data-sm-number]').forEach(el=>el.classList.toggle('sm-picked',Number(el.dataset.smNumber)===t.number));
  query('[data-sm-link]').textContent=`P-PAY-${t.number} · ${n(t.cutM,2)} m · ${n(amps)} A at rack peak · ${n(amps*t.ohm,2)} V drop. D-WORKER-${t.number} → leaf ${t.leaf} · ${t.rateGbps} Gbit/s line · ${t.dataOpen?'route open':'no planner flag'}.`;
 }
 function route(reset){
  const paths=p.audit.rows.filter(x=>x.group===query('[data-sm-group]').value);
  const select=query('[data-sm-path]');
  if(reset)select.innerHTML=paths.map((x,i)=>`<option value="${i}">${esc(x.id)} · ${routeLabel(x)}</option>`).join('');
  const x=paths[Number(select.value)];
  query('[data-sm-evidence]').textContent=[x.id,n(x.lengthM,3)+' m',x.reason,
    x.bendMM?n(x.bendMM,2)+' mm bend deficit':'',x.clearanceMM!=null?n(x.clearanceMM,2)+' mm clearance margin':'',
    disposition[actionFor(x)]].filter(Boolean).join(' · ');
 }
 function paint(){
  host.querySelectorAll('[data-sm-tab]').forEach((el,i)=>el.setAttribute('aria-pressed',String(tab===i)));
  query('[data-sm-content]').innerHTML=[capacity,pulse,cooling,rack,routing,deployment,basis][tab](r);
  if(tab===3)tray();
  if(tab===4){
   query('[data-sm-group]').value='Fluid';
   route(true);
   query('[data-sm-path]').value=String(p.audit.rows.filter(x=>x.group==='Fluid').findIndex(x=>x.reason));
   route(false);
  }
 }
 function apply(s){
  r=evaluate(p,s);
  query('[data-sm-summary]').innerHTML=summary(r);
  const notes=[];
  for(const [key,label] of choices){
   query('[name="'+key+'"]').value=String(s[key]);
   if(s[key]!==trials.baseline[key])notes.push(label+' '+option(key,s[key]));
  }
  query('[data-sm-status]').textContent=notes.length?'Trial · '+notes.join(' · '):'Baseline · 160 m² planform · 28 mm passages';
  paint();
 }
 host.onchange=e=>{
  const el=e.target;
  if(el.matches('form select'))apply({...r.settings,[el.name]:typeof r.settings[el.name]==='number'?Number(el.value):el.value});
  if(el.matches('[data-sm-tray]'))tray();
  if(el.matches('[data-sm-group],[data-sm-path]'))route(el.matches('[data-sm-group]'));
 };
 host.onclick=e=>{
  const el=e.target.closest('button');if(!el)return;
  const d=el.dataset;
  if(d.smNumber){
   query('[data-sm-tray]').value=d.smNumber;tray();
   query('[data-sm-link]').scrollIntoView({block:'nearest'});
  }
  if('smTab' in d){tab=Number(d.smTab);paint();
   el.parentElement.scrollIntoView({block:'start'});}
  if(d.smCase){tab=0;apply(trials[d.smCase]);query('[data-sm-summary]').scrollIntoView({block:'nearest'});}
  if(d.smDesign){
   const [bore,panels]=d.smDesign.split(',').map(Number);
   apply({...r.settings,bore,panels});
   query('[data-sm-design="'+d.smDesign+'"]').focus({preventScroll:true});
  }
  if(d.smArea||d.smLoop){
   apply({...r.settings,...(d.smArea?{area:d.smArea}:{state:d.smLoop})});
   query(d.smArea?'[data-sm-area="'+d.smArea+'"]':'[data-sm-loop="'+d.smLoop+'"]').focus({preventScroll:true});
  }
  if('smSave' in d){
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([JSON.stringify({...baseline,trial:r},null,2)],{type:'application/json'}));
   a.download='starmind-capacity.json';host.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
 };
 apply(trials.baseline);
 return {destroy(){host.onclick=null;host.onchange=null;}};
}
