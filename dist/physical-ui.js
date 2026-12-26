import {physicalClosure,completePhysical} from './physical-closure.js';

const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=(n,d=2)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
const xyz=p=>p.map(v=>fmt(v,3)).join(' / ');
const residual=n=>Math.abs(n)<1e-6?'&lt; 0.001 g':fmt(n*1000,4)+' g';
const action=(key,label)=>`<button type="button" class="btn" data-pc="${key}">${esc(label)}</button>`;
const metric=(label,value,note='')=>`<div><small>${label}</small><b>${value}</b>${note?'<small>'+note+'</small>':''}</div>`;
const table=(caption,heads,rows)=>`<div class="pc-scroll" role="region" aria-label="${caption}" tabindex="0"><table><thead><tr>${heads.map(s=>'<th scope="col">'+s+'</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const filter=items=>'<option value="">All</option>'+[...new Set(items)].map(s=>'<option>'+esc(s)+'</option>').join('');

function summary(r){
 const t=r.totals;
 const parts=[['Hardware',t.hardwareKg,'#79bfb6'],['Growth',t.growthKg,'#b2a0da'],['Consumables',t.consumablesKg,'#79a6d6'],['Adapter',t.adapterKg,'#e7af72']];
 return `<div class="pc-ledger"><div class="pc-line"><span class="${r.balanced?'pc-pass':'pc-open'}">${r.balanced?'Mass balanced':'Mass review required'} · ${r.rows.length} equipment rows</span>
  <span>Launch residual ${residual(t.residualKg)}</span></div>
  <div class="pc-bar" aria-hidden="true">${parts.map(([,v,c])=>`<i style="background:${c};width:${100*v/t.launchKg}%"></i>`).join('')}</div>
  <div class="pc-values">${parts.map(([label,v,c])=>metric(`<i style="background:${c}"></i>${label}`,fmt(v)+' kg')).join('')}</div></div>`;
}

function projection(p,all){
 const dots=[],colors=['#9bb5c9','#f6bf81','#91dec7','#d9aae4','#9fa8e6','#8fbae9','#8dc6c9','#ceaccd','#e59f79','#b3c4ce'];
 // Use one scale across poses so deployment and tank depletion are comparable.
 let radius=1;
 for(const pose of all)for(const row of Object.values(pose.rows))
  for(const v of row.stationsM)radius=Math.max(radius,Math.abs(v[0]),Math.abs(v[2]));
 const scale=112/radius;
 for(const [wbs,row] of Object.entries(p.rows)){
  row.stationsM.forEach(([x,y,z],j)=>{
   const m=row.massKg*row.stationShares[j];
   if(m>0)dots.push({x:132+x*scale,y:132-z*scale,m,wbs});
  });
 }
 return `<svg class="pc-plot" viewBox="0 0 264 264" role="img" aria-label="Mass stations projected onto the X and Z body axes. A cross marks the center of mass.">
  <g stroke="#374959" stroke-width=".7" fill="none">${[20,48,76,104,132,160,188,216,244].map(n=>`<path d="M20 ${n}H244M${n} 20V244"/>`).join('')}</g>
  <path d="M20 132H244M132 20V244" stroke="#69818e" stroke-dasharray="4 3"/>
  <g fill="#b1bfce" font-size="10"><text x="15" y="13">+Z</text><text x="234" y="257">+X</text><text x="20" y="257">±${fmt(radius,1)} m</text></g>
  ${dots.sort((a,b)=>b.m-a.m).map(d=>`<circle cx="${d.x}" cy="${d.y}" r="${Math.max(1.3,Math.min(10,Math.sqrt(d.m)*.6))}" fill="${colors[Number(d.wbs.slice(0,2))]}" fill-opacity=".73"><title>${esc(d.wbs)} · ${fmt(d.m)} kg</title></circle>`).join('')}
  <g transform="translate(${132+p.cm[0]*scale} ${132-p.cm[2]*scale})" fill="none" stroke="#fff" stroke-width="1.6"><circle r="8"/><path d="M-12 0H12M0 -12V12"/></g>
 </svg>`;
}

function configurations(r,i){
 const p=r.poses[i],start=r.poses[0],travel=Math.hypot(...p.cm.map((v,k)=>v-start.cm[k]));
 return `<div class="pc-config"><div><div class="pc-line"><h3>${p.name}</h3><span>${fmt(p.deployment*100,1)}% deployed · ${p.adapterAttached?'Adapter attached':'Free flight'}</span></div>
  <div class="pc-values pc-pair">${metric('Total mass',fmt(p.massKg)+' kg','Residual '+residual(p.residualKg))}${metric('Center shift',fmt(travel*1000,1)+' mm','From stowed position')}</div>
  <p>Center of mass · X / Y / Z (m)<strong>${xyz(p.cm)}</strong></p>
  <p>Principal moments (kg·m²)<strong>${xyz(p.principalKgM2)}</strong></p>
  <small>Projected mass stations on a fixed scale. The cross marks the center of mass. Points can coincide.</small></div>
  ${projection(p,r.poses)}</div>
  <div class="pc-line"><h3>Configuration comparison</h3><small>Select a row to inspect its stations.</small></div>
  ${table('Spacecraft mass by configuration',['Configuration','Total kg','Liquid kg','Center X / Y / Z (m)','Residual'],r.poses.map((a,k)=>`<tr aria-current="${k===i}"><th scope="row"><button type="button" data-pose="${k}" aria-pressed="${k===i}">${a.name}</button></th><td>${fmt(a.massKg)}</td><td>${fmt(a.remainingKg)}</td><td>${xyz(a.cm)}</td><td>${residual(a.residualKg)}</td></tr>`))}
  <p>Dry mass is ${fmt(r.totals.dryKg)} kg. Growth follows each hardware row once. Release removes the adapter. Depletion removes liquids and retains helium. The mission instant uses the active clock${r.missionTimeS==null?'':' at '+fmt(r.missionTimeS)+' s'}.</p>`;
}

function equipment(r,key,q){
 const visible=r.rows.filter(a=>(!key||key===a.basis)&&[a.wbs,a.item,a.ledgerId,a.massBasis].join(' ').toLowerCase().includes(q.toLowerCase().trim()));
 return `<p role="status">${visible.length} of ${r.rows.length} rows · ${fmt(visible.reduce((n,a)=>n+a.kg,0))} kg before growth</p>`+
 visible.map(a=>{
  const w=esc(a.wbs),match=r.assembly?.matches[a.wbs],at=r.poses[0].rows[a.wbs],now=r.poses.at(-1).rows[a.wbs];
  return `<details class="pc-item"><summary><span class="pc-code">${w}</span><span>${esc(a.item)}<small>${a.basis} · ${at?.stationsM.length??'—'} stowed ${at?.stationsM.length===1?'station':'stations'}</small></span><b>${fmt(a.kg,3)} kg</b></summary>
   <div><p>${esc(a.massBasis)}</p><p>${esc(a.evidence)}</p>
   <small>${esc(a.ledgerId)} · ${fmt(a.quantity)} ${a.quantity===1?'unit':'units'} · ${match?.meshes?match.meshes+' flight meshes'+(match.contextOnly?' in a shared package':''):'No independent base mesh confirmed'}</small>
   ${at&&now?`<p>Stowed center (m) <b>${xyz(at.centroidM)}</b><br>Mission center (m) <b>${now.massKg?xyz(now.centroidM):'No mass on vehicle'}</b><br>Growth <b>${fmt(at.growthKg,3)} kg</b></p>`:''}
   ${a.pieces?'<ul>'+a.pieces.map(p=>`<li>${esc(p.label)} · ${fmt(p.kg,4)} kg · ${esc(p.basis.replaceAll('-',' '))}</li>`).join('')+'</ul>':''}
   <div class="pc-tools"><button type="button" class="btn" data-open-part="flight:${w}">Open part record ↗</button><button type="button" class="btn" data-mel-wbs="${w}">Equipment list ↗</button></div>
  </div></details>`;
 }).join('');
}

function interfaces(r){
 const e=r.electrical,a=r.assembly,t=r.plumbing,i=r.integrity;
 return `<h3>${esc(i.harnessBasis)}</h3>
  <div class="pc-values">${metric('Port definitions',fmt(e.ports))}${metric('Mated interfaces',fmt(e.interfaces))}${metric('External cuts',i.cutCount??'No schedule') }${metric('Wing allowances',i.allocatedCutCount+' cuts')}</div>
  <p>${i.cutCount?fmt(i.cableLengthM)+' m in external cuts. '+fmt(i.allocatedLengthM)+' m in allocated wing leads.':'No individual installed cuts. Parent budgets are compared with engineering estimates.'} Connector and wire masses are already inside their parent accounts.</p>
  ${table('Harness mass by parent',['WBS','Wire kg','Connectors kg','Allowance kg','Estimate kg','Margin kg'],e.parents.map(c=>`<tr><th>${esc(c.wbs)}</th><td>${fmt(c.cableKg)}</td><td>${fmt(c.connectorKg)}</td><td>${fmt(c.allocatedKg)}</td><td>${fmt(c.estimateKg)}</td><td class="${c.marginKg<-.000001?'pc-open':''}">${fmt(c.marginKg)}</td></tr>`))}
  ${e.allocated.length?`<p>WBS 02.01 includes ${fmt(e.wingLeadKg)} kg of estimated embedded solar leads. These are separate from the external cuts above.</p>`:''}
  <h3>Mounts and installation</h3><p>${fmt(r.totals.installationKg,3)} kg in separately scheduled hardware, including ${fmt(r.totals.functionalKg,3)} kg in declared component allowances. Other brackets and fixtures remain within parent estimates.</p>
  <details class="pc-fold"><summary>Stowed supports and load paths</summary><p>${esc(r.mounts.basis)}</p>
   ${table('Stowed mounts',['Package','Attached to','Roots','Restraints','Span m','Supported kg'],r.mounts.packages.map(m=>`<tr><th>${esc(m.id)}</th><td>${esc(m.attachment)}</td><td>${m.roots}</td><td>${m.restraints}</td><td>${fmt(m.spanM,3)}</td><td>${fmt(m.supportedKg)}</td></tr>`))}</details>
  <h3>Plumbing · ${esc(t.type)}</h3><p>${t.lineMetalKg!=null?'Thermal model includes '+fmt(t.lineMetalKg)+' kg of line metal and '+fmt(t.loopFluidKg)+' kg of loop fluid. ':''}${a?fmt(a.sections.length)+' tube sections checked for endpoint continuity.':'Tube continuity pending or unavailable.'} Base tube lengths exclude routing detours and do not determine installed mass.</p>
  <details class="pc-fold"><summary>Explore ${e.links.length} electrical connections</summary>
   ${table('Port and harness schedule',['Harness','From / to port','Connector','Qty','Basis'],e.links.map(l=>`<tr><th>${esc(l.id)}</th><td>${l.ends.map(p=>esc(p.box)+' · '+esc(p.port)).join('<br>')}</td><td>${esc(l.connector)}</td><td>${l.quantity}</td><td>${esc(l.basis)}</td></tr>`))}</details>
  ${a?`<details class="pc-fold"><summary>Explore tube sections</summary>${table('Tube paths',['Section','Fluid system','Deployed m','Endpoint gaps'],a.sections.map(c=>`<tr><th>${esc(c.id)}</th><td>${esc(c.kind)}</td><td>${fmt(c.lengthM,3)}</td><td>${c.failedPoses.join(', ')||'Within tolerance'}</td></tr>`))}</details>`:''}`;
}

function review(r){
 const a=r.assembly,f=r.installation;
 return `<div class="pc-values pc-pair">${metric('Equipment and vessel pairs',fmt(f.pairs),f.findings.length+' within the review band')}
  ${metric('Placement checks',a?fmt(a.checks.length):'—',a?a.checks.filter(c=>!c.ok).length+' exceptions across '+a.poses.length+' poses':'Pending or unavailable')}</div>
  <p>${esc(r.limitations)} Negative gaps flag overlapping envelopes. ${a?esc(a.scope)+' The numerical placement tolerance is '+fmt(a.toleranceM*1000)+' mm.':''}</p>
  ${f.minimum?`<small>Closest pair · ${esc(f.minimum.a)} / ${esc(f.minimum.b)} · ${fmt(f.minimum.gapM*1000,2)} mm in the ${esc(f.minimum.frame)} frame</small>`:''}
  <h3>Items for review</h3>
  ${r.findings.map(m=>`<div class="pc-issue"><span class="pc-open">${esc(m.area)}</span><div>${esc(m.text)}</div>${m.wbs?`<button type="button" data-trace="${esc(m.wbs)}">${esc(m.wbs)} ↗</button>`:''}</div>`).join('')}
  <details class="pc-fold"><summary>Packaging and deployment screens</summary>
  ${r.packaging.map(c=>`<p><b>${esc(c.id.replaceAll('-',' '))} · ${esc(c.status)}</b> ${fmt(c.actual,3)} vs ${fmt(c.required,3)} ${esc(c.unit)}<br>${esc(c.detail)}</p>`).join('')}</details>`;
}

export function mountPhysical(host,h,s,name,openMel){
 let report=physicalClosure(h,s),mode='Configurations',pose=3,pending=false;
 const modes=['Configurations','Equipment','Connections','Review'];
 host.innerHTML=`<section class="panel pc">
  <div class="pc-line"><div><small class="pc-code">${esc(name)} · ${report.vehicleId}</small><h2>Launch mass · ${fmt(report.totals.launchKg)} kg</h2></div>
  <div class="pc-tools">${h.input.referenceCenterId?.startsWith('orbital-1-')?'<button class="btn" type="button" data-page="orbital">Orbital revisions ↗</button>':''}${h.input.referenceCenterId==='starcloud-3'?'<button class="btn" type="button" data-page="starcloud">Starcloud reference ↗</button>':''}${h.input.referenceCenterId==='starmind-ai1'?'<button class="btn" type="button" data-page="starmind">Starmind reference ↗</button>':''}<button class="btn" type="button" data-page="equipment">Equipment list ↗</button>${action('save','Download JSON')}</div></div>
  ${summary(report)}<div class="pc-line pc-status"><span role="status"></span><span class="pc-open">Physical review open</span></div>
  <div class="pc-tabs" role="group" aria-label="Physical review view">${modes.map(m=>action(m,m)).join('')}</div>
  <div class="pc-body"></div></section>`;
 const body=host.querySelector('.pc-body'),status=host.querySelector('[role=status]'),save=host.querySelector('[data-pc=save]');
 function register(query=''){
  body.innerHTML='<div class="pc-tools"><label>Find equipment<input type="search" placeholder="WBS or equipment"></label><label>Mass basis<select>'+filter(report.rows.map(a=>a.basis))+'</select></label></div><div class="pc-results"></div>';
  const input=body.querySelector('input'),select=body.querySelector('select'),list=body.querySelector('.pc-results');
  const update=()=>list.innerHTML=equipment(report,select.value,input.value);
  input.value=query;input.oninput=select.onchange=update;update();
  if(query)list.querySelector('details')?.setAttribute('open','');
 }
 function buttons(){
  for(const el of host.querySelectorAll('.pc-tabs button')){
   el.setAttribute('aria-pressed',el.dataset.pc===mode);
   if(el.dataset.pc==='Review')el.textContent='Review ('+report.findings.length+')';
  }
 }
 function show(query=''){
  buttons();
  if(mode==='Equipment')register(query);
  else body.innerHTML=mode==='Configurations'?configurations(report,pose):mode==='Connections'?interfaces(report):review(report);
 }
 function download(){
  const a=document.createElement('a');
  a.download='physical-closure-'+report.vehicleId+'.json';
  a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 async function run(){
  if(pending)return;
  pending=true;save.disabled=true;status.textContent='Checking the 3D assembly…';
  report=await completePhysical(h,s,report);
  if(!host.isConnected)return;
  pending=false;save.disabled=false;
  const a=report.assembly;
  status.innerHTML=a?fmt(a.checks.length)+' placement checks · '+fmt(a.sections.length)+' tube sections · '+a.poses.length+' poses':'Assembly unavailable '+action('retry','Retry');
  buttons();
  if(mode==='Equipment'){
   const input=body.querySelector('input'),select=body.querySelector('select'),open=[...body.querySelectorAll('details[open] [data-mel-wbs]')].map(b=>b.dataset.melWbs);
   const value=select.value;select.innerHTML=filter(report.rows.map(r=>r.basis));select.value=value;input.oninput();
   for(const b of body.querySelectorAll('[data-mel-wbs]'))if(open.includes(b.dataset.melWbs))b.closest('details').open=true;
  }else if(mode!=='Configurations')show();
 }
 host.addEventListener('click',e=>{
  const el=e.target.closest('button');if(!el)return;
  const {pc,pose:index,trace,melWbs}=el.dataset;
  if(pc==='save')download();
  else if(pc==='retry')run();
  else if(modes.includes(pc)){mode=pc;show()}
  else if(index!=null){pose=Number(index);show();body.querySelector('[data-pose][aria-pressed=true]').focus({preventScroll:true})}
  else if(trace){mode='Equipment';show(trace);body.scrollIntoView({block:'nearest'})}
  else if(melWbs)openMel(melWbs);
 });
 show();run();
}
