import {installation} from './starcatcher-installation.js';
import {referenceIllustrationImage} from './reference-illustrations.js';
import {choices,evaluate,settings,starBenchmark} from './starcatcher-benchmark.js';

const n=(x,d=1)=>Number.isFinite(x)?x.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const signed=(x,d=1)=>(x>0?'+':'')+n(x,d);
const pc=x=>n(100*x)+'%';
const kw=x=>n(x)+' kW',kg=x=>n(x)+' kg',temp=x=>n(x)+' °C';
const line=(label,value)=>`<div class="rw-row"><span>${label}</span><b>${value}</b></div>`;
const table=(headers,rows)=>`<div class="rw-table"><table><thead><tr>${headers.map(t=>`<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${rows.map(([k,...values])=>`<tr><th scope="row">${k}</th>${values.map(t=>`<td>${t}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const controls=()=>choices.map(([key,label,values,unit,m=1])=>`<label>${label}<select name="${key}">${values.map(v=>`<option value="${v}">${Number((v*m).toFixed(3))}${unit}</option>`).join('')}</select></label>`).join('');
const groups=['Mass trade','Cycle & limits','Eclipse','Installation','Fluids','Method & sources'];
const preset={baseline:settings,trip:{...settings,interruptS:60},
 light:{...settings,coldC:70,efficiency:.75,beta:70,faces:1,load:.75,panelDensity:15}};
const limitNames={coldKW:'Cooling capacity',motorKW:'Motor rating',feedKW:'Motor wiring',converterKW:'Drive output',
 distributionKW:'Distribution',solarKW:'Solar generation',storageKWh:'Battery energy',dischargeKW:'Battery discharge',
 chargeKW:'Battery recharge',panelM2:'Panel area',panelK:'Radiator temperature',junctionK:'Junction temperature'};
function summary(b){
 const s=b.settings,a=b.active,p=b.passive;
 return `<div class="sc-metrics">
 <div><small>ACTIVE MASS ${b.savingKg>0?'SAVING':'PENALTY'}</small><strong class="${b.savingKg>0?'rw-mint':'rw-amber'}">${kg(Math.abs(b.savingKg))}</strong><span>Compared with passive</span></div>
 <div><small>PANEL AREA SAVED</small><strong>${n(b.areaSavedM2)} m²</strong><span>${n(p.areaM2)} → ${n(a.areaM2)} m²</span></div>
 <div><small>EXTRA BUS DEMAND</small><strong>${kw(a.busKW-p.busKW)}</strong><span>${n(p.busKW)} → ${n(a.busKW)} kW</span></div>
 </div>
 <div class="sc-point">${kw(a.itKW)} IT · ${s.coldC} → ${s.hotC} °C · COP ${n(a.therm.cop,2)} · β ${s.beta}° · ${n(b.orbit.shadowS/60)} min eclipse</div>
 <p class="sc-alert">${a.violations.length?'The active case exceeds '+a.violations.length+' installed '+(a.violations.length===1?'limit':'limits')+' ('+a.violations.map(k=>limitNames[k].toLowerCase()).join(', ')+').':'No quantified active limit exceeded.'} Mass estimates assume the required performance. Qualification remains open.</p>`;
}
function trade(b){
 const a=b.active,p=b.passive,s=b.settings;
 const items=[['panel','Radiator'],['pv','Solar array'],['battery','Eclipse battery'],['transport','Transport'],['feeds','Drive feeds']];
 const max=Math.max(a.massKg,p.massKg);
 const bar=(title,v)=>`<div class="sc-bar"><b>${title}</b><div aria-hidden="true">${items.map(([key],i)=>`<i class="sc-c${i}" style="width:${100*v.mass[key]/max}%"></i>`).join('')}</div><span>${kg(v.massKg)}</span></div>`;
 return `<h3>Does the smaller radiator pay for the power system?</h3>
 <p>${b.breakEvenKgM2!=null?`At this load, powered cooling saves mass above <b>${n(b.breakEvenKgM2,2)} kg/m²</b> of panel planform. The selected panel is ${n(s.panelDensity)} kg/m². `:'The powered configuration saves no panel area at these settings. '}Both cases use the same IT, services, orbit and surface conditions.</p>
 <div class="sc-bars">${bar('Passive',p)+bar('Active',a)}</div>
 ${table(['Mass · kg','Passive','Active','Saved'],[...items.map(([key,title],i)=>[`<i class="sc-dot sc-c${i}"></i>${title}`,n(p.mass[key]),n(a.mass[key]),signed(p.mass[key]-a.mass[key])]),['Compared total',n(p.massKg),n(a.massKg),signed(b.savingKg)]])}
 <p>Panels, solar generation and storage are sized to equal demand on paper. These are incremental equipment totals. All common mass cancels. The installed 351 m² panel and 217 kWh pack stay fixed in the orbit test.</p>
 <h3>Rejection temperature sweep</h3>
 <p>Select a temperature to recalculate the trade. Positive savings favor active cooling. Each row retains the trial’s other assumptions.</p>
 ${table(['Hot side','COP','Work kW','Area m²','Saved kg'],b.sweep.map(r=>[`<button type="button" data-sc-hot="${r.hotC}" aria-pressed="${s.hotC===r.hotC}">${r.hotC} °C</button>`,n(r.cop,2),n(r.workKW),n(r.areaM2),signed(r.savingKg,0)]))}
 <p>Both options require unverified thermal hardware. Passive transport assumes a 5 K temperature drop, no compressor and ${kg(s.passiveKg)} beyond shared hardware. No working-fluid mass or secondary circulation load is credited to either case.</p>`;
}
function cyclePanel(b,report){
 const {active:a,passive:p}=b,t=a.therm,h=report.nominal,r=report.source;
 const margin=(v,k)=>v.margins[k]==null?'—':signed(v.margins[k],2);
 return `<h3>Electrical work becomes rejected heat</h3>
 <div class="sc-flow"><div>Cold load<b>${kw(a.coldKW)}</b></div><span>+</span><div>Compressor<b>${kw(a.workKW)}</b></div><span>=</span><div>Hot side<b>${kw(a.hotKW)}</b></div></div>
 <p>At ${temp(t.evaporatorK-273.15)} evaporation and ${temp(t.condenserK-273.15)} condensation, the reversible cooling COP is ${n(t.carnot,2)}. Using ${pc(b.settings.efficiency)} gives ${n(t.cop,2)}. The motor branch draws ${kw(a.driveInputKW)} before primary distribution losses.</p>
 ${table(['Matched demand','Passive','Active'],[
 ['IT equipment',kw(p.itKW),kw(a.itKW)],['Services',kw(h.serviceKW),kw(h.serviceKW)],['Electrical losses',kw(p.lossesKW),kw(a.lossesKW)],['Compressor',kw(0),kw(a.workKW)],['Bus load',kw(p.busKW),kw(a.busKW)],['PUE at bus',n(p.pue,3),n(a.pue,3)],['Radiator',temp(p.hotC),temp(a.hotC)],['Estimated junction',temp(p.junctionC),temp(a.junctionC)]])}
 <h3>Installed margins</h3><p>Negative values exceed an installed limit. A dash means the check does not apply. Junction rise assumes equal load across ${h.trayCount} trays. The installed junction and radiator operating limits are ${temp(h.junctionLimitK-273.15)} and ${temp(h.radiatorLimitK-273.15)}.</p>
 ${table(['Available − required','Passive','Active'],Object.keys(limitNames).map(k=>[limitNames[k]+' · '+(k.endsWith('KWh')?'kWh':k.endsWith('M2')?'m²':k.endsWith('K')?'K':'kW'),margin(p,k),margin(a,k)]))}
 <h3>Fixed 250 kW source check</h3>
 <p>The paper’s PUE of 1.3 implies ${kw(r.itKW)} IT. With project services and distribution losses, the 250 kW budget leaves ${kw(r.allowedKW)} for the compressor. That requires COP ${n(r.minCOP,2)}, or ${pc(r.minCarnotFraction)} of the baseline Carnot limit. Even then the cold load exceeds the installed 200 kW rating.</p>
 <p>The original workbench caps cooling at ${kw(h.runtimeRemovalKW)} with allocated COP ${h.allocatedCOP}. At the reference temperatures the independent electrical sum reproduces its ${kw(r.replayKW)} bus draw. ${kw(r.unliftedKW)} accumulates on the cold side at that point. The matched trial above calculates what would be required for steady operation.</p>`;
}
function plot(t,o,keys,labels,unit){
 const x=v=>50+525*v/o.periodS,values=t.samples.flatMap(r=>keys.map(k=>r[k]*(unit==='%'?100:1)));
 const lo=unit==='%'?0:Math.floor(Math.min(...values)/10)*10,hi=unit==='%'?100:Math.ceil(Math.max(...values)/10)*10+5;
 const y=v=>155-135*(v-lo)/(hi-lo),colors=['#73decb','#f5b769'];
 return `<figure><figcaption>${labels.map((v,i)=>`<span style="color:${colors[i]}">${v}</span>`).join(' · ')} · ${unit}</figcaption>
 <svg role="img" aria-label="${labels.join(' and ')} over one orbit. Shaded interval is eclipse." viewBox="0 0 605 188">
 <rect x="50" width="${x(o.shadowS)-50}" y="20" height="135" fill="#28394f"/>
 <g fill="#bdcbd9" font-size="14">${[lo,(lo+hi)/2,hi].map(v=>`<path stroke="#526277" stroke-opacity=".7" d="M50 ${y(v)}H575"/><text x="44" y="${y(v)+5}" text-anchor="end">${n(v,0)}</text>`).join('')}
 <text x="50" y="180">0 min</text><text x="575" y="180" text-anchor="end">${n(o.periodS/60)} min</text></g>
 ${keys.map((key,i)=>`<polyline stroke="${colors[i]}" fill="none" stroke-width="2.7" points="${t.samples.map(r=>x(r.time)+','+y(r[key]*(unit==='%'?100:1))).join(' ')}"/>`).join('')}</svg></figure>`;
}
function eclipse(b,h){
 const o=b.orbit,t=b.transient,a=b.active,p=b.passive;
 return `<h3>One orbit at ${o.altitudeKm} km · β ${o.beta}°</h3>
 <p>${n(o.shadowS/60)} minutes in shadow and ${n(o.sunS/60)} in sunlight. A full-load sizing comparison uses the energy required to restore the charge every orbit.</p>
 ${table(['Sizing requirement','Passive','Active'],[['Eclipse at bus',n(p.eclipseKWh)+' kWh',n(a.eclipseKWh)+' kWh'],['Pack capacity',n(p.packKWh)+' kWh',n(a.packKWh)+' kWh'],['Sunlit recharge',kw(p.rechargeKW),kw(a.rechargeKW)],['Sunlit generation',kw(p.generationKW),kw(a.generationKW)],['PV planform',n(p.solarM2)+' m²',n(a.solarM2)+' m²']])}
 <h3>Active case with installed limits</h3>
 <p>Start at ${pc(h.socMax)} charge. The battery floor is ${pc(h.socMin)}. Solar supply is ${kw(h.solarKW*b.settings.solarFraction)} in sunlight. The test assumes ${n(t.panelM2)} m² connected out of ${n(h.panelM2,0)} m². The shaded interval marks eclipse.</p>
 ${t.complete?'':`<p class="sc-alert">Stopped at ${n(t.elapsedS/60,2)} min when the temperature lift vanished. No bypass is modeled. Results cover only the displayed interval.</p>`}
 <div class="sc-pair">${plot(t,o,['soc'],['State of charge'],'%')+plot(t,o,['coldC','hotC'],['Cold store','Radiator'],'°C')}</div>
 ${line('Minimum charge',pc(t.minSoc))+line('Charge at end of trace',pc(t.finalSoc))+line('Recharge gap',n(t.rechargeGapKWh,2)+' kWh')+
 line('Peak cold store',temp(t.peakColdC))+line('Peak hot store',temp(t.peakHotC))+line('Unserved IT energy',n(t.unservedKWh,3)+' kWh')+
 line('Heat retained in cold store',signed(t.coldKWh,2)+' kWh')+line('Absolute energy imbalance',Math.max(Math.abs(t.thermalResidualKWh),Math.abs(t.electricalResidualKWh)).toExponential(1)+' kWh')}
 <p>Work and cooling are capped at ${kw(h.driveKW)} and ${kw(h.coldKW)}. A positive recharge gap means the next orbit starts with less energy if operation continues. Thermal limits are reported without protective shutdown. This stress test cannot establish sustained service.</p>`;
}

function hardware(report){
 const {nominal:h,audit:a,source:r}=report;
 return `<h3>Fixed installation · ${h.vehicle}</h3>
 <p>Star Catcher allocates about 2.5 kg per kW to active thermal equipment. Applying that to 250 kW gives ${kg(r.thermalKg)}. The workbench assigns this entire amount to the pump, drive and internal interfaces. The full thermal mass includes additional hardware.</p>
 ${table(['Component','Installed mass','Account'],[
 ['Heat pump and drive',kg(h.pumpKg),'Coolant'],['Rotary joints · '+a.axes+' axes',kg(a.jointKg),'Coolant'],['Fold feeder metal',kg(a.feederKg),'Coolant'],['Cold control',kg(a.coldControlKg),'Coolant'],['Coolant subtotal',kg(a.coolantLedgerKg),'Includes rows above'],['Radiator',kg(h.panelKg),'Panel'],['Drive and control cables',kg(a.thermalFeedKg),'External wiring'],['Working fluid','Unknown','No charge booked']])}
 <p>Published whole-node estimate ${kg(r.massKg)}. The installed workbench design is ${kg(h.dryKg)} dry and ${kg(h.launchKg)} at launch. The publication does not resolve every mass boundary.</p>
 <h3>Independent routing audit · ${a.status}</h3>
 <p>${a.assemblies.length} assemblies · ${a.totals.cuts} external cuts · ${n(a.totals.lengthM)} m · ${kg(a.totals.massKg)}. Recalculated loss totals ${n(a.totals.lossW)} W at individual circuit currents. This sum covers multiple operating states. The bus calculation uses simultaneous loads.</p>
 ${a.warnings.length?`<p class="sc-alert">${a.warnings.join(' · ')}</p>`:''}
 ${table(['Motor pair','Cut m','Current A','Loss W'],a.feed.map((f,i)=>['Feed '+(i+1),n(f.cutM,2),n(f.amps,2),n(f.lossW,2)]))}
 <p>Measured cuts imply ${n(a.feedLossKW*1000,2)} W at ${kw(a.driveKW)}. Installed conductors use ${n(a.wireAreaMM2)} mm². The original ${n(a.aggregateGaugeMM2)} mm² aggregate sizing field still sets a conservative current limit. Runtime resistance uses the installed cuts.</p>
 ${table(['Thermal pipes','Routes','Length m','OD mm'],a.groups.map(g=>[g.name,g.count,n(g.lengthM,2),n(g.outerMM,0)]))}
 <p>${a.otherPipes} additional propulsion routes checked. Largest recorded bend deficit ${n(a.bendDeficitM*1e6,2)} µm. ${a.scope}</p>
 <p>The fold feeder allocation adds ${n(a.feederM,2)} m of 36/28 mm tubing beyond the fixed paths. The individual fixed tubes have no separate metal mass line. Their share of the package allowance remains unresolved.</p>`;
}
function fluids(b,h){
 const f=b.fluid,a=b.active;
 return `<h3>Which fluids could span this lift?</h3>
 <p>Screen the cycle at ${temp(a.therm.evaporatorK-273.15)} evaporation and ${temp(a.therm.condenserK-273.15)} condensation. No refrigerant is selected in the vehicle.</p>
 ${line('Water · suction pressure',n(f.inletMPa,4)+' MPa absolute')+line('Water · condensing pressure',n(f.exitMPa,4)+' MPa absolute')+line('Pressure ratio',n(f.ratio,2)+' ×')+line('Refrigerant flow',n(f.kgS,3)+' kg/s')+line('Compressor suction volume',n(f.suctionM3S,3)+' m³/s')}
 <p>Water passes the saturation screen. Check compressor displacement, lubricant, seals, freezing and containment. NASA heat-pipe compatibility guidance flags water with aluminum. A qualified barrier or compatible wetted surfaces would need testing in this cycle.</p>
 <p>Ammonia’s critical temperature is 405.4 K. ${f.ammoniaSubcritical?'Condensation is below the critical point, but pressure, materials and compressor compatibility remain unverified.':'The condenser target rules out ordinary subcritical ammonia condensation.'} The existing lower-temperature ammonia model does not apply.</p>
 <h3>Separate liquid transport screen</h3>
 <p>A hypothetical water loop carries the full ${kw(a.hotKW)} over two parallel banks. For a 10 K rise and a 28 mm bore, the longest equivalent route spans ${n(f.longestM)} m including rotary passages.</p>
 ${line('Total liquid flow',n(f.liquidKgS,2)+' kg/s')+line('Mean velocity per bank',n(f.velocityMS,2)+' m/s')+line('Pressure drop',n(f.dropPa/1e6,2)+' MPa')+line('Additional circulation input',kw(f.pumpKW))+line('Liquid in rotary passages and feeders',kg(f.rotaryFillKg))}
 <p>This optional loop would increase electrical demand and heat. The matched comparison excludes this additional work and fluid mass. For a liquid circuit, absolute pressure must also prevent boiling. No pressure rating is established.</p>
 <h3>Temperature applicability</h3>
 <p>The active target is ${temp(a.hotC)}. The workbench radiator operating and survival ceilings are ${temp(h.radiatorLimitK-273.15)} and ${temp(h.radiatorSurvivalK-273.15)}. Confirm joints, adhesives, coatings, electronics and pressure hardware before crediting a higher limit.</p>`;
}
function method(report){
 return `<h3>Traceable inputs and assumptions</h3>
 <ul>${report.references.map(([title,url])=>`<li><a href="${url}" target="_blank" rel="noopener noreferrer">${title} ↗</a></li>`).join('')}</ul>
 <h3>Calculation and boundaries</h3><ol>${report.basis.map(v=>`<li>${v}</li>`).join('')}</ol>
 <p>Geometry audit sums distances between successive route samples, then adds the termination allowance once per cut. Power paths include both polarities, copper resistivity 2.10 × 10⁻⁸ Ω m and contact budgets. Feed losses use I²R. Feeder-metal mass uses the annular section and 8,000 kg/m³. Pressure loss uses (f L/D + ΣK) ρv²/2 with K = 10 per rotary axis.</p>
 <p>Water mass flow uses cooling demand divided by the difference between suction vapor enthalpy and condenser liquid enthalpy. Flow, pressure and lift are screening quantities. A compressor map, cycle efficiency and two-phase behavior in orbit require evidence.</p>`;
}
let cache;
export function mountBenchmark(host){
 let active=true,current,tab=0;
 const query=q=>host.querySelector(q);
 function paint(){
  const b=current;
  query('[data-sc-result]').innerHTML=summary(b);
  host.querySelectorAll('[data-sc-tab]').forEach((el,i)=>el.setAttribute('aria-pressed',String(i===tab)));
  query('[data-sc-detail]').innerHTML=[()=>trade(b),()=>cyclePanel(b,cache),()=>eclipse(b,cache.nominal),()=>hardware(cache),()=>fluids(b,cache.nominal),()=>method(cache)][tab]();
 }
 function apply(values){
  const form=query('form');
  for(const [k,v] of Object.entries(values))form.elements.namedItem(k).value=String(v);
  current=values===settings?cache.baseline:evaluate(cache,values);
  query('[data-sc-note]').textContent=Object.keys(settings).every(k=>current.settings[k]===settings[k])?'Baseline':'Trial · '+choices.filter(([k])=>values[k]!==settings[k]).map(([k,label,,unit,m=1])=>label+' '+Number((values[k]*m).toFixed(3))+unit).join(' · ');
  paint();
 }
 function ready(report){
  if(!active||!host.isConnected)return;
  cache=report;
  host.innerHTML=`<section class="rw panel sc-study">
   <div class="sc-lead">${referenceIllustrationImage('star-catcher-self-powered',{className:'sc-art',sizes:'165px',loading:'eager'})}
   <div><small>STAR CATCHER · SELF-POWERED NODE</small><h2>What does heat lift cost?</h2>
   <p>Compare the same IT demand with and without a compressor. This fixed reference leaves the active mission unchanged.</p></div>
   <button type="button" data-sc-download>Export JSON</button></div>
   <div data-sc-result></div>
   <div class="rw-buttons" aria-label="Trial presets"><button type="button" data-sc-case="baseline">Restore baseline</button><button type="button" data-sc-case="light">Heavy single-sided panel</button><button type="button" data-sc-case="trip">60 s compressor trip</button></div>
   <p class="sc-point" data-sc-note role="status"></p>
   <details class="rw-controls"><summary>Change assumptions</summary><form><div class="rw-inputs">${controls()}</div>
   <p>Changes recalculate both cases immediately. Panel mass and passive transport affect the mass trade only. The outage affects the orbit trace only.</p></form></details>
   </section><section class="rw panel sc-study"><div role="group" class="rw-buttons" aria-label="Benchmark details">${groups.map((v,i)=>`<button type="button" data-sc-tab="${i}">${v}</button>`).join('')}</div><div data-sc-detail></div></section>`;
  query('form').onchange=e=>apply({...current.settings,[e.target.name]:Number(e.target.value)});
  query('form').onsubmit=e=>e.preventDefault();
  apply(settings);
 }
 function failed(e){
  if(!active)return;
  console.error(e);
  host.innerHTML='<p class="panelpad" role="alert">Unable to build the reference installation. <button class="btn" data-sc-retry>Retry</button></p>';
 }
 function start(){
  try{ready(cache||starBenchmark(installation));}
  catch(e){failed(e);}
 }
 host.onclick=e=>{
  const el=e.target.closest('button');
  if(!el)return;
  const d=el.dataset;
  if('scRetry' in d)return start();
  if('scTab' in d){tab=Number(d.scTab);paint();}
  if(d.scCase){
   tab=d.scCase==='trip'?2:0;apply(preset[d.scCase]);
   query(tab===2?'[data-sc-tab]':'[data-sc-result]').scrollIntoView({block:'center'});
  }
  if(d.scHot){
   apply({...current.settings,hotC:Number(d.scHot)});
   query('[data-sc-hot="'+d.scHot+'"]').focus({preventScroll:true});
  }
  if('scDownload' in d){
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([JSON.stringify({...cache,trial:current},null,2)],{type:'application/json'}));
   a.download='starcatcher-benchmark.json';a.hidden=true;host.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
 };
 start();
 return {destroy(){active=false;host.onclick=null;}};
}
