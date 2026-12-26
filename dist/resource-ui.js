import {resourceClosure} from './resource-closure.js';

const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const num=n=>!Number.isFinite(n)?'—':n!==0&&(Math.abs(n)<.001||Math.abs(n)>=1e7)?n.toExponential(2):n.toLocaleString('en-US',{maximumSignificantDigits:5});
const signed=n=>(n>0?'+':'')+num(n);
const met=t=>'T+'+num(t)+' s';
const ok=status=>['balanced','clear'].includes(status);
const tone=s=>ok(s)?'rc-good':'rc-review';
const groups=['Electrical','Thermal','Data','Flight'];
const measure=(label,value,extra='')=>`<div><small>${esc(label)}</small><b>${esc(value)}</b><small>${esc(extra)}</small></div>`;
const reading=(name,value,unit,style='')=>`<div class="rc-pair"><span>${esc(name)}</span><strong class="${style}">${esc(value)} ${esc(unit)}</strong></div>`;
function findings(q){
 const w=q.window,list=w.limits.filter(l=>!ok(l.status)),errors=w.balances.filter(b=>!ok(b.status));
 return `<div class="rc-alerts"><h3>Window findings</h3>
 ${w.firstCrossing?`<p><b>First simulation limit · ${met(w.firstCrossing.time)}</b> ${esc(w.firstCrossing.limit)}</p>`:''}
 ${q.assumptions.length?'<p class="rc-review">Assumptions to review · '+esc(q.assumptions.join(' · '))+'</p>':''}
 ${w.clipped?'<p>Partial integration steps at the window edges can leave residuals. Check a midnight-aligned window for comparison.</p>':''}
 ${!w.balances.length?'<p>Active hardware coverage or interval evidence is missing. No balance can be established.</p>':''}
 ${errors.map(b=>reading(b.name+' · '+b.status,signed(b.residual),b.unit,'rc-review')).join('')}
 ${list.map(l=>reading(l.area+' · '+l.name+(l.timeS!=null?' · '+met(l.timeS):''),num(l.value),l.unit,'rc-review')).join('')}
 ${!errors.length&&!list.length&&w.balances.length?'<p>No shortfall in the checks below. Review the design margins separately.</p>':''}
 </div>`;
}
function accounts(w,area){
 const selected=arr=>arr.filter(x=>x.area===area);
 return `<h3>${area} · selected window</h3>
 <div class="rc-indicators">${selected(w.indicators).map(i=>reading(i.name,num(i.value),i.unit)).join('')}</div>
 <p>Expand a balance to trace the signed terms. Positive values enter the account. The residual is their sum.</p>
 ${selected(w.balances).map(b=>`<details class="rc-line" ${ok(b.status)?'':'open'}>
 <summary>${esc(b.name)}<span class="${tone(b.status)}">${esc(b.status)} · ${signed(b.residual)} ${esc(b.unit)}</span></summary>
 <div>${Object.entries(b.terms).map(([name,value])=>reading(name,signed(value),b.unit)).join('')}
 ${reading('Numerical tolerance','±'+num(b.tolerance),b.unit)}</div></details>`).join('')}
 <details class="rc-line"><summary>Limit checks<span>${selected(w.limits).length} checks</span></summary>
 <div>${selected(w.limits).map(l=>reading(l.name,ok(l.status)?'Clear':num(l.value),ok(l.status)?'':l.unit,tone(l.status))).join('')}</div></details>`;
}
function lifetime(q){
 const [b,e]=q.life;
 const cell=r=>`<span class="${tone(r.status)}">${signed(r.margin)}</span>`;
 return `<h3>Installed margins · launch to year ${num(e.years)}</h3>
 <p>Available minus required, with the same equipment at both ages. The zero-beta screen assumes a ${num(b.shadowHours*60)} min eclipse and a ${num(100*b.solarReserve)}% solar reserve. Select a row to see the quantities behind its margin.</p>
 ${!e.transportValid||!b.transportValid?'<p class="rc-review">Heat transport is outside the model’s valid range at '+[!b.transportValid&&'beginning of life',!e.transportValid&&'end of life'].filter(Boolean).join(' and ')+'. Treat thermal margins as provisional.</p>':''}
 <div class="rc-cols rc-label"><span>Resource · units</span><span>Beginning</span><span>End</span></div>
 ${b.rows.map((r,i)=>`<details class="rc-line"><summary><span class="rc-cols"><b>${esc(r.name)} · ${esc(r.unit)}</b>${cell(r)}${cell(e.rows[i])}</span></summary>
 <div>${[r,e.rows[i]].map((v,j)=>reading(j?'End · available / required':'Beginning · available / required',num(v.available)+' / '+num(v.required),r.unit)).join('')}</div></details>`).join('')}`;
}
function chronology(m){
 if(!m)return '<h3>Chronological coverage</h3><p>Only the selected window has been evaluated here. Run the mission audit to check each active day and compare inventories across midnight. Longer missions can take considerable time.</p><button type="button" class="btn" data-action="audit">Run mission audit</button>';
 return `<h3>Chronological coverage · ${esc(m.status)}</h3>
 <p>${m.days} active days · ${num(m.coveredS/3600)} h modeled · ${m.imbalanced} days with mismatches · ${m.unassessed} unassessed · ${m.discontinuities} inventory discontinuities</p>
 ${m.exceptions.map(b=>reading(b.name,'Review',met(b.timeS),'rc-review')).join('')}
 ${m.shortfalls.map(l=>reading(l.name+' · '+l.days+' days','Peak '+num(l.peak),l.unit,'rc-review')).join('')}`;
}

export function mountResources(host,h,day,audit,name){
 const q=resourceClosure(h,day,audit),w=q.window,life=q.life[1].rows;
 const count=w.balances.filter(b=>ok(b.status)).length;
 const views=[...groups,'Life margins','Mission audit'];
 host.innerHTML=`<section class="rc panel">
 <div class="rc-top"><div><small>${esc(q.vehicleId)} · ${esc(q.missionCase)} case</small><h2>Window balances</h2><div>${esc(name)}</div></div>
 <div class="rc-tools"><button class="btn" type="button" data-action="window">Change window</button>
 <button class="btn" type="button" data-rc-download>Export JSON</button></div></div>
 <p>${met(w.startS)} to ${met(w.endS)} · ${num(w.intervals)} intervals · ${esc(q.basis)}</p>
 <div class="rc-stats">
 ${measure('Balances',w.balances.length?count+' / '+w.balances.length:'—',w.status)}
 ${measure('Window shortfalls',w.shortfalls??'—','resource checks')}
 ${measure('Unserved energy',num(day?.energyKWh?.unserved)+' kWh','at the bus')}
 ${measure('End-of-life deficits',life.filter(r=>r.status==='shortfall').length+' / '+life.length,'design margins')}</div>
 ${q.thermalMode==='applied'?'<p class="rc-review">'+esc(q.notes[0])+'</p>':''}
 ${findings(q)}
 <div class="rc-tools" role="group" aria-label="Resource views">${views.map((v,i)=>`<button class="btn" type="button" data-rc="${i}" aria-pressed="false">${v}</button>`).join('')}</div>
 <div class="rc-view" aria-live="polite"></div>
 <details class="rc-notes"><summary>Accounting rules and model limits</summary>${q.notes.map(n=>'<p>'+esc(n)+'</p>').join('')}
 <small>${esc([q.missionCaseId,q.operationsId,q.analysisId].join(' · '))}</small></details></section>`;
 const buttons=[...host.querySelectorAll('[data-rc]')];
 function select(i){
  buttons.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)));
  host.querySelector('.rc-view').innerHTML=i===4?lifetime(q):i===5?chronology(q.mission):accounts(w,views[i]);
 }
 buttons.forEach((b,i)=>b.onclick=()=>select(i));
 select(0);
 host.querySelector('[data-rc-download]').onclick=()=>{
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(q,null,2)],{type:'application/json'}));
  link.download='resource-closure-'+q.vehicleId+'.json';
  link.hidden=true;host.appendChild(link);
  link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 };
}
