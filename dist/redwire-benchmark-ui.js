import {benchmarkDefaults,installedInputs} from './redwire-benchmark.js';

const num=(x,d=1)=>Number.isFinite(x)?x.toFixed(d):'—';
const signed=(x,d=1)=>(x>0?'+':'')+num(x,d);
const temp=x=>Number.isFinite(x)?num(x)+' °C':'No solution';
const html=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const row=(title,value)=>`<div class="rw-row"><span>${title}</span><b>${value}</b></div>`;
const table=(headers,rows)=>`<div class="rw-table"><table><thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(([first,...rest])=>`<tr><th scope="row">${first}</th>${rest.map(c=>'<td>'+c+'</td>').join('')}</tr>`).join('')}</tbody></table></div>`;
const button=(name,key,value,selected=false)=>`<button type="button" data-rw-${key}="${value}" aria-pressed="${selected}">${name}</button>`;
const fields=[['panelC','Radiator'],['interfaceC','Interface'],['fluxWm2','Heat flux']];
const options=[
 ['paths','Radial paths',[12,24,36],''],
 ['disabled','Paths unavailable',[0,1,2,3,4,6,9,12],''],
 ['busKW','Services on panel',[0,.5,1,1.5,2],' kW'],
 ['concentration','Heat in two spots',[0,.25,.5,.75],'%',100],
 ['contactWm2K','Interface conductance',[1500,3000,6000,12000],' W/m²K'],
 ['panelSheetWK','Sheet conductance',[.4,.8,1.6,3.2],' W/K per square'],
 ['maskedFront','Spreader footprint masked',[0,.5,1],'%',100],
 ['meanEarthView','Mean Earth view',[.15,.2,.25,.3,.327],'%',100],
 ['solarProjection','Solar projection',[0,.1,.25,.5,1],'%',100]
];
function controls(){
 return `<details class="rw-controls"><summary>Test different assumptions</summary>
 <p>Changes apply to both heat loads in this experiment. Installed hardware and the standard review packet stay unchanged.</p>
 <form><div class="rw-inputs">${options.map(([key,label,values,unit,m=1])=>`<label>${label}<select name="${key}">${values.map(x=>`<option value="${x}" ${x===benchmarkDefaults[key]?'selected':''}>${Number((x*m).toFixed(3))}${unit}</option>`).join('')}</select></label>`).join('')}</div>
 <div class="rw-buttons"><button type="submit" class="rw-primary">Run both loads</button><button type="reset">Restore baseline</button></div></form>
 <p>Path count redistributes a fixed 12 kW rating. Removing paths reduces capacity. The service strap is a workbench assumption. The paper leaves its thermal route unspecified.</p></details>`;
}

function mapSection(r,field){
 const flux=field==='fluxWm2',plate=field==='panelC',width=plate?r.grid:r.spreaderGrid;
 const data=r.fields[field],lo=Math.min(...data),hi=Math.max(...data),unit=flux?' kW/m²':' °C';
 const label=x=>num(flux?x/1000:x)+unit;
 const title=plate?'Radiator temperature':flux?'Applied heat density':'Compute-module interface';
 return `<div class="rw-map"><div class="rw-top"><h3>${title}</h3><small>${width} × ${width} cells</small></div>
 <div class="rw-surface"><canvas width="624" height="624" tabindex="0" role="img" aria-label="${title} from ${label(lo)} to ${label(hi)}. Use the arrow keys to inspect cells."></canvas></div>
 <div class="rw-scale">${hi===lo?'<b>Uniform · '+label(lo)+'</b>':'<b>'+label(lo)+'</b><i></i><b>'+label(hi)+'</b>'}</div>
 <output data-cell></output>
 <small>${plate?'3.25 m square · white outline marks the 1 m spreader. Lines mark radial paths.':'1 m spreader · coordinates relative to center.'} Select a cell to inspect it.</small></div>`;
}
const colors=[[36,52,112],[37,122,156],[72,187,162],[242,209,101],[228,109,69],[184,49,64]];
function color(f){
 const v=Math.min(1,Math.max(0,f))*(colors.length-1),a=Math.min(colors.length-2,Math.floor(v));
 return 'rgb('+colors[a].map((x,i)=>Math.round(x+(colors[a+1][i]-x)*(v-a))).join(',')+')';
}
function drawMap(section,r,field){
 const canvas=section.querySelector('canvas');
 if(!canvas)return;
 const ctx=canvas.getContext('2d'),W=canvas.width,plate=field==='panelC',flux=field==='fluxWm2';
 const w=plate?r.grid:r.spreaderGrid,d=W/w,values=r.fields[field],lo=Math.min(...values),hi=Math.max(...values);
 const buffer=document.createElement('canvas');buffer.width=buffer.height=W;
 const c=buffer.getContext('2d');
 for(let i=0;i<values.length;i++){
  c.fillStyle=color((values[i]-lo)/Math.max(hi-lo,1e-9));c.fillRect(i%w*d,(w-1-Math.floor(i/w))*d,d,d);
 }
 if(plate){
  const scale=W/3.25;
  for(const q of r.routes){
   c.strokeStyle=q.active?'#05192b77':'#fff';c.setLineDash(q.active?[]:[9,6]);c.lineWidth=2;
   c.beginPath();c.moveTo(W/2,W/2);c.lineTo(W/2+scale*q.endXM,W/2-scale*q.endYM);c.stroke();
  }
  c.setLineDash([]);c.strokeStyle='white';c.lineWidth=3;c.strokeRect(W/2-scale/2,W/2-scale/2,scale,scale);
 }
 const max=values.indexOf(hi);
 let x=max%w,y=Math.floor(max/w);
 function sample(i,j){
  x=Math.max(0,Math.min(w-1,i));y=Math.max(0,Math.min(w-1,j));
  const v=values[x+w*y],coord=k=>signed((k+.5-w/2)*r.pitchM,3);
  ctx.drawImage(buffer,0,0);
  ctx.lineWidth=5;ctx.strokeStyle='#051422';ctx.strokeRect(x*d,(w-y-1)*d,d,d);
  ctx.lineWidth=2;ctx.strokeStyle='white';ctx.strokeRect(x*d,(w-y-1)*d,d,d);
  section.querySelector('[data-cell]').textContent=`${num(flux?v/1000:v,2)} ${flux?'kW/m²':'°C'} · x ${coord(x)} m · y ${coord(y)} m`;
 }
 sample(x,y);
 canvas.onpointerdown=e=>{
  const b=canvas.getBoundingClientRect();
  sample(Math.floor((e.clientX-b.left)*w/b.width),w-1-Math.floor((e.clientY-b.top)*w/b.height));
 };
 canvas.onkeydown=e=>{
  const move={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
  if(move){e.preventDefault();sample(x+move[0],y+move[1]);}
 };
}

function thermalPath(r){
 const s=r.inputs;
 if(r.status!=='solved')return `<aside class="rw-cap"><h3>Transport limit · ${num(r.capacityW/1000)} kW available</h3>
 <p>${r.reason} The requested load is ${r.heatKW} kW. ${r.shortfallW>0?num(r.shortfallW/1000)+' kW has no modeled path to the radiator.':''}</p>
 <p>The temperature map is withheld. Restore paths or select a lower load.</p></aside>`;
 return `<div class="rw-path"><small>PEAK MODULE INTERFACE</small>
 <div class="rw-peak">${temp(r.peakC)}</div>
 <p class="rw-diff">${signed(r.differenceK)} K vs. Redwire’s ${r.sourceC} °C</p>
 <h3>Where the temperature rise occurs</h3>
 ${row('Uniform radiative equilibrium',temp(r.uniformC))}
 ${row('Transport and spreading at peak',signed(r.spreadingRiseK)+' K')}
 ${row('Local contact rise',signed(r.contactRiseK)+' K')}
 ${row('Interface max − min',num(r.interface.spanK)+' K')}
 <h3>Where the heat goes</h3>
 ${row('Payload through pipes',num(r.heatW/1000)+' kW')}
 ${row('Services on panel',num(r.busW/1000)+' kW')}
 ${row('Absorbed IR and sunlight',num(r.absorbedW/1000,3)+' kW')}
 ${row('Panel emission',num(r.radiatedW/1000,3)+' kW')}
 ${row('Energy residual',Math.abs(r.residualW)<1e-5?'&lt; 0.00001 W':num(r.residualW,6)+' W')}
 <p>${num(r.remoteServiceKW)} kW of the service allocation remains outside this balance. ${r.busC!=null?'The modeled strap inlet reaches '+temp(r.busC)+'.':''}</p>
 <details><summary>Heat pipes · ${s.pipeCount-s.disabled} active · ${r.limitedPaths} at limit</summary>
 <p>${num(r.marginW/1000)} kW aggregate headroom. Each working path is capped at ${num(s.pipeCapacityW,0)} W. Dashed lines mark outages.</p>
 ${table(['Path','Pickup °C','Outlet °C','Heat W'],r.routes.map(p=>[p.id,p.active?num(p.evaporatorC):'Off',num(p.condenserC),num(p.flowW,0)+(p.limited?'*':'')]))}</details></div>`;
}

function comparisons(b,installation){
 const changes=b.sensitivities;
 const peakDelta=(i,j)=>signed(changes[i].points[j].changeK)+' K';
 return `<h3>Peak temperature at the module interface</h3>
 <p>The paper reports two steady maxima. The earlier workbench calculation used a uniform radiator and a single transport resistance. The spatial model locates the hottest interface cell on each grid.</p>
 ${table(['Payload','Paper','Lumped','Spatial','Gap'],b.comparison.map(r=>[r.payloadKW+' kW',temp(r.sourceMaximumC),temp(r.legacyLumpedC),temp(r.spatialPeakC),signed(r.modelMinusSourceK)+' K']))}
 <p>Both models predict a hotter interface at the higher load. Redwire’s two points imply ${num(b.sourceRiseKPerKW)} K per added kW. The spatial baseline yields ${num(b.modelRiseKPerKW)} K/kW. It overpredicts both maxima.</p>
 <h3>Which assumptions explain the gap?</h3>
 <p>At 8 kW, distributing the same transport capacity across 24 paths changes the peak by ${peakDelta(3,0)}. Removing the two concentrated spots changes it by ${peakDelta(0,0)}. Routing all services here adds ${num(changes[5].points[0].changeK)} K. The unreported pipe layout alone can reverse the sign of the discrepancy.</p>
 <p>Each row changes one assumption or boundary from the fixed baseline. Select a row to load both cases into the map.</p>
 ${table(['Peak change','8 kW','10 kW'],changes.map((s,i)=>[`<button type="button" data-sensitivity="${i}">${s.name} ↗</button>`,peakDelta(i,0),peakDelta(i,1)]))}
 <h3>How the installed design differs</h3>
 ${installation?installed(installation):'<p>Open an 8 kW Redwire design with the original panel and passive transport ratings to compare workbench hardware. The published comparison stays fixed for every active design.</p>'}
 <p>Resolving the mismatch requires the as-modeled pipe network, contact test data, area masks, bus dissipation and boundary fluxes. The source points were held out of the solve.</p>`;
}
function installed(s){
 const a=s.inputs;
 return `<p>The gross area of 21.125 m² loses ${num(2*a.reliefM2,3)} m² at the hinge across both faces and ${num(a.blockedM2,3)} m² on the front. The workbench credits ${num(a.emittingM2,3)} m² for emission.</p>
 ${table(['Installation test','Peak','vs. 8 kW baseline'],[['Area change only',temp(s.geometry.peakC),signed(s.geometry.deltaFromBaselineK)+' K'],['Area + installed IT and coating',temp(s.active.peakC),signed(s.active.deltaFromBaselineK)+' K']])}
 <p>Installed IT totals ${num(a.itKW,3)} kW, including ${num(a.acceleratorKW,3)} kW of accelerators, ${num(a.hostKW,3)} kW of hosts and ${num(a.fabricKW,3)} kW of fabric. ${s.basis}</p>`;
}
function orbitPanel(o){
 const s=o.source,l=o.lower,c=o.common,crit=o.fixed.criticalDeg;
 const curve=(v,color)=>`<polyline fill="none" stroke="${color}" stroke-width="2.5" points="${v.betaDeg.map((x,i)=>[40+i*1.55,198-2*Math.abs(x)].join(',')).join(' ')}"/>`;
 const line=(y,t)=>`<path stroke="#435061" d="M40 ${y}H606"/><text x="34" y="${y+4}" text-anchor="end">${t}</text>`;
 return `<h3>Is continuous sunlight a reasonable assumption?</h3>
 <p>The published β = 90° case is a steady boundary. The allocated 1,500 km sun-synchronous orbit reaches |β| as low as ${num(s.minBetaDeg,2)}°, only ${num(s.minBetaDeg-crit,2)}° above eclipse onset. None of the 366 dates sampled entered eclipse. A different orbital plane can change that conclusion.</p>
 <figure><figcaption>Absolute solar beta angle · first year from ${html(s.orbit.epoch.slice(0,10))} UTC</figcaption>
 <svg viewBox="0 0 630 228" role="img" aria-label="Absolute beta for the two sun-synchronous cases. The 550 km curve crosses its eclipse threshold.">
 <g fill="#b8c9d9" font-size="13">${line(18,'90°')+line(108,'45°')+line(198,'0°')}
 <text x="40" y="219">Insertion</text><text x="606" y="219" text-anchor="end">Day 365</text></g>
 <path d="M40 ${198-2*crit}H606" stroke="#72dcca" stroke-dasharray="6 4"/>
 <path d="M40 ${198-2*l.hottest.criticalDeg}H606" stroke="#f4b967" stroke-dasharray="6 4"/>
 ${curve(s,'#72dcca')+curve(l,'#f4b967')}</svg>
 <small><b class="rw-mint">1,500 km</b> · <b class="rw-amber">550 km</b> · dashed lines show each eclipse threshold</small></figure>
 ${table(['Orbit','Min |β|','Eclipse days','Longest','Shadow load'],[s,l,c].map((r,i)=>[['1,500 km SSO','550 km SSO','550 km, 53°'][i],num(r.minBetaDeg)+'°',r.eclipseDays+' / 366',num(r.darkest.eclipseS/60)+' min',num(r.darkest.eclipseKWh,2)+' kWh']))}
 <p>At 1,500 km the period is ${num(o.fixed.periodS/60)} minutes. A zero-beta stress case gives ${num(o.zeroBeta.eclipseS/60)} minutes in shadow, requiring ${num(o.zeroBeta.eclipseKWh,2)} kWh at the bus.</p>
 <h3>Sunlight also heats the radiator</h3>
 <p>With one face toward Earth, the plate is edge-on to the Sun at β = 90°. Mean Earth view over both faces is ${num(o.fixed.meanEarthView,3)}. Earth IR contributes ${num(o.fixed.earthW,0)} W. At the highest sampled orbit-average heating the same plate absorbs ${num(s.hottest.absorbedW,0)} W including ${num(s.hottest.sunW,0)} W of direct sunlight.</p>
 <p>${o.scope}</p>`;
}
function methodPanel(b){
 return `<h3>Evidence and limits</h3>
 <p><a href="${b.source.url}#page=10" target="_blank" rel="noopener noreferrer">Redwire white paper · printed p. 9, figures 7–8 ↗</a> · Electrical allocation on printed p. 7. The reference specifies a 1 m square spreader on a two-sided 3.25 m square panel with radial heat pipes. The example coating has absorptivity 0.15 and emissivity 0.85.</p>
 <p><a href="${b.methodsUrl}" target="_blank" rel="noopener noreferrer">NASA passive thermal control guide ↗</a> · Method background for orbital heating and interface resistance. Numerical conductances and path ratings are project assumptions.</p>
 <h3>Grid refinement · baseline peaks</h3>
 ${table(['Panel grid','8 kW','10 kW'],b.convergence.map(c=>[c.grid+' × '+c.grid,...c.points.map(p=>temp(p.peakC))]))}
 <p>Refining from 52 to 78 cells per side shifts the peak by ${num(b.comparison[0].refinementDeltaK,2)} K and ${num(b.comparison[1].refinementDeltaK,2)} K respectively. These shifts measure numerical sensitivity. Physical uncertainty is larger.</p>
 <p>${b.numericalMethod}</p>
 <h3>Calculation</h3><ul>${b.equations.map(t=>'<li>'+t+'</li>').join('')}</ul>
 <h3>Assumptions to verify</h3><ul>${b.assumptions.map(t=>'<li>'+t+'</li>').join('')}</ul>`;
}

let baselineCache;
export function mountBenchmark(host,hardware){
 let worker,id=0,selected=0,field='panelC',report,installation,experiment,active=true;
 const inputs=installedInputs(hardware);
 const get=q=>host.querySelector(q);
 const setGroup=(group,value)=>host.querySelectorAll('[data-rw-'+group+']').forEach(el=>el.setAttribute('aria-pressed',String(el.getAttribute('data-rw-'+group)===String(value))));
 function show(){
  const custom=!!experiment,points=(experiment||report.baseline).points,r=points[selected];
  setGroup('heat',selected);setGroup('field',field);
  get('[data-summary]').innerHTML=points.map((p,i)=>`<button type="button" data-rw-heat="${i}" aria-pressed="${i===selected}">
   <span>${p.heatKW} kW · ${custom?'Trial':'Baseline'}</span><strong>${temp(p.peakC)}</strong>
   <span>Paper ${p.sourceC} °C · ${p.peakC==null?'Capacity limit':signed(p.differenceK)+' K'}</span></button>`).join('');
  get('[data-field-buttons]').hidden=r.status!=='solved';
  const stage=get('[data-stage]');
  stage.innerHTML=(r.status==='solved'?mapSection(r,field):'')+thermalPath(r);
  drawMap(stage,r,field);
  const changes=custom?options.filter(([k])=>experiment.settings[k]!==benchmarkDefaults[k]).map(([k,label,,unit,m=1])=>label+' '+Number((experiment.settings[k]*m).toFixed(3))+unit):[];
  get('[data-case]').textContent=changes.length?'Trial · '+changes.join(' · '):'Baseline · 12 radial paths · 25% concentrated heat · services separate';
 }
 function initialize(){
  host.innerHTML=`<section class="rw panel">
    <div class="rw-top"><div><small>REDWIRE · 1,500 KM SSO · β = 90°</small><h2>Steady-state heat rejection</h2></div>
    <button type="button" data-rw-download>Export JSON</button></div>
    <p>Compare the published module-interface maxima with an independent spatial calculation. This fixed reference study leaves the active spacecraft and its mission clock unchanged.</p>
    <div class="rw-loads" data-summary role="group" aria-label="Select payload heat"></div>
    <div class="rw-top rw-mode"><span data-case></span>
    <div class="rw-buttons" data-field-buttons role="group" aria-label="Map field">${fields.map(([k,v])=>button(v,'field',k)).join('')}</div></div>
    <div data-status role="status"></div><div class="rw-stage" data-stage></div>
    ${controls()}
   </section>
   <section class="rw panel"><div class="rw-buttons" role="group" aria-label="Reference evidence">
   ${['Comparison','Orbit','Method & sources'].map((v,i)=>button(v,'tab',i,i===0)).join('')}</div>
   <div data-info></div></section>`;
  show();info(0);
  const form=get('form');
  form.onsubmit=e=>{e.preventDefault();apply(Object.fromEntries(Array.from(new FormData(form),([k,v])=>[k,Number(v)])));};
  form.onreset=()=>{id++;experiment=null;get('[data-status]').textContent='';show();get('[data-summary]').scrollIntoView({block:'center'});};
  form.onchange=()=>{get('[data-status]').textContent='Settings changed. Run both loads to update the results.';};
 }
 function info(i){
  setGroup('tab',i);
  get('[data-info]').innerHTML=i===0?comparisons(report,installation):i===1?orbitPanel(report.orbit):methodPanel(report);
 }
 function apply(settings){
  get('[data-summary]').scrollIntoView({block:'center'});
  if(Object.keys(benchmarkDefaults).every(k=>settings[k]===benchmarkDefaults[k])){
   id++;experiment=null;get('[data-status]').textContent='';show();return;
  }
  get('[data-status]').textContent='Solving both heat loads…';
  request(settings);
 }
 function receive(data){
  if(!active||data.id!==id||!host.isConnected)return;
  if(data.error){
   if(report)get('[data-status]').textContent=data.error+' The last completed calculation is still shown.';
   else host.innerHTML='<p role="alert" class="panelpad">'+html(data.error)+' <button class="btn" data-retry>Retry</button></p>';
   return;
  }
  if(data.report){
   report=baselineCache=data.report;installation=data.installation;initialize();
  }else{
   experiment=data.experiment;get('[data-status]').textContent='';show();
  }
 }
 async function fallback(payload){
  try{
   const m=await import('./redwire-benchmark.js');
   if(!active||payload.id!==id)return;
   receive({id:payload.id,...(payload.settings?{experiment:m.trial(payload.settings)}:{report:m.redwireBenchmark(),installation:m.installedStudy(inputs)})});
  }catch(e){receive({id:payload.id,error:e.message});}
 }
 function request(settings){
  const payload={id:++id,settings,hardware:inputs};
  try{
   if(!worker){
    worker=new Worker(new URL('./redwire-benchmark-worker.js',import.meta.url),{type:'module'});
    worker.onmessage=e=>receive(e.data);
   }
   worker.onerror=e=>{e.preventDefault();worker.terminate();worker=null;fallback(payload);};
   worker.postMessage(payload);
  }catch{fallback(payload);}
 }
 host.onclick=e=>{
  const el=e.target.closest('button');
  if(!el)return;
  const d=el.dataset;
  if('retry' in d){host.textContent='Preparing thermal fields…';request();return;}
  if('rwHeat' in d){selected=Number(d.rwHeat);show();get('[data-rw-heat="'+selected+'"]').focus({preventScroll:true});}
  if(d.rwField){field=d.rwField;show();}
  if('rwTab' in d)info(Number(d.rwTab));
  if('sensitivity' in d){
   const settings={...benchmarkDefaults,...report.sensitivities[Number(d.sensitivity)].changes};
   for(const [k,v] of Object.entries(settings)){
    const select=get('form').elements.namedItem(k);
    if(!Array.from(select.options).some(o=>o.value===String(v)))select.add(new Option('Orbit case · '+num(100*v,2)+'%',v));
    select.value=String(v);
   }
   apply(settings);
  }
  if('rwDownload' in d){
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([JSON.stringify({...report,installation,experiment:experiment??null},null,2)],{type:'application/json'}));
   a.download='redwire-thermal-benchmark.json';a.hidden=true;host.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
 };
 if(baselineCache&&!inputs)receive({report:baselineCache,id,installation:null});
 else request();
 return {destroy(){active=false;worker?.terminate();host.onclick=null;}};
}
