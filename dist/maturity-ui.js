import {controls} from './design.js';
import {inputRole,roleLabels} from './design-inputs.js';
import {referenceCenterOrder,getReferenceCenter} from './reference-centers.js';
import {getReferenceSource,evidenceClassLabels} from './reference-evidence.js';
import {referenceMissionCases,referenceMissionDescription} from './reference-missions.js';
import {goldInventory,goldRules} from './mission-gold-rules.js';
import {missionBaseline} from './mission-policy.js';
import {traces,relevantFields,assessmentAxes,matchesFinding,unpackStudies} from './maturity-model.js';

const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=new Intl.NumberFormat('en-US',{maximumSignificantDigits:6});
const value=(v,u='')=>v==null?'Unknown':esc(typeof v==='number'?fmt.format(v):v)+(u?' '+esc(u):'');
const count=(n,word)=>n+' '+word+(n===1?'':'s');
const badge=(k,label)=>'<span class="em-badge" data-em-status="'+esc(k)+'">'+esc(label)+'</span>';
const labels={meets:'Meets',shortfall:'Shortfall',unassessed:'Unassessed',not_applicable:'Not applicable',
 inside:'In bounds',outside:'Out of bounds',open:'Open',constrained:'Constrained'};
const link=(url,label)=>/^https:\/\//.test(url)?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>':esc(label);
const codeLink=file=>link('https://github.com/johnbenac/orbitaldatacenter/blob/main/dist/'+file,file);
const bullets=items=>'<ul>'+items.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
const fold=(name,html,open=false)=>'<details class="em-fold"'+(open?' open':'')+'><summary>'+esc(name)+'</summary>'+html+'</details>';
const inputs=new Map(controls.map(c=>[c.key,c]));
const rules=new Map(goldRules.map(r=>[r.id,r]));
function citations(ids=[]){
 return ids.map(getReferenceSource).filter(Boolean).map(s=>'<div class="em-cite">'+link(s.url,s.title)+'<small>'+esc(s.date)+' · '+esc(s.location)+'</small></div>').join('');
}
function ruleLinks(ids=[]){
 return ids.map(id=>{
  const r=rules.get(id);
  return r?link(goldInventory.sourceUrl+'#page='+r.sourcePage,'GOLD '+id+' · '+r.title+' · p. '+r.sourcePage):esc(id);
 }).join(' · ');
}
function headroom(c){
 if(!Number.isFinite(c.actual)||!Number.isFinite(c.required)||!['meets','shortfall'].includes(c.status))return '';
 const sign=['≥','>=','>'].includes(c.operator)?1:['≤','<=','<'].includes(c.operator)?-1:0;
 if(!sign)return '';
 const delta=sign*(c.actual-c.required);
 if(delta===0)return '<span>At threshold</span>';
 const unit=c.unit==='%'?(Math.abs(delta)===1?'percentage point':'percentage points'):c.unit;
 return '<span>'+(delta<0?'Gap ':'Headroom ')+value(Math.abs(delta),unit)+'</span>';
}
function checkRow(c){
 const test=c.status==='not_applicable'?'Outside this case':c.actual==null?'No result':'Result '+value(c.actual,c.unit);
 const target=c.required==null||c.status==='not_applicable'?'':'<span>Required '+esc(c.operator)+' '+value(c.required,c.unit)+'</span>';
 return '<article class="em-item"><div>'+badge(c.status,labels[c.status])+' <strong>'+esc(c.label)+'</strong></div>'+
  '<div class="em-values"><span>'+test+'</span>'+target+headroom(c)+'</div><p>'+esc(c.basis)+'</p>'+
  (c.evidence?'<p>'+esc(c.evidence)+'</p>':'')+'<small>'+esc(c.id)+' · '+esc(c.verificationMethod)+'</small>'+ruleLinks(c.ruleIds)+'</article>';
}
function limitRow(c){
 const bounds=[c.minimum!=null?'≥ '+value(c.minimum,c.unit):'',c.maximum!=null?'≤ '+value(c.maximum,c.unit):''].filter(Boolean);
 return '<article class="em-item">'+badge(c.status,labels[c.status])+' <strong>'+esc(c.label)+'</strong>'+
  '<div class="em-values"><span>Model '+value(c.actual,c.unit)+'</span><span>'+(bounds.join(' and ')||'See scope below')+'</span></div>'+
  '<p>'+esc(c.basis)+'</p><small>'+esc(c.source)+' · '+esc(c.kind)+' · '+esc(c.id)+'</small></article>';
}
function relatedRow(c){
 return '<article class="em-item">'+badge(c.status,labels[c.status]||c.status)+' <strong>'+esc(c.label||c.id.replaceAll('-',' '))+'</strong>'+
  (c.ratio!=null?'<div class="em-values">Sizing ratio '+value(c.ratio)+'×</div>':'')+
  (c.actual!=null?'<div class="em-values">Model '+value(c.actual,c.unit)+(c.required!=null?' · Reference '+value(c.required,c.unit):'')+'</div>':'')+
  '<p>'+esc(c.detail)+'</p><small>'+esc(c.origin)+' · '+esc(c.id)+'</small></article>';
}

const reported={
 conops:['itPowerKW','statedPowerKW'],compute:['itPowerKW','peakItPowerKW','statedPowerKW'],
 power:['generationPowerKW','solarAreaM2','itPowerKW','totalPowerKW','statedPowerKW'],
 thermal:['radiatorPlanformM2','radiatingAreaM2','radiatorStatedAreaM2'],
 mechanical:['deployedSpanM','deployedHeightM','deployableDimensionM','stowedHeightM'],
 mass:['massKg'],launch:['stowedHeightM'],launcher:['massKg','stowedHeightM']
};
function sourceEvidence(id,record){
 const ref=record.identity.reference,r=ref&&getReferenceCenter(ref.id);
 if(!r)return '<p>Custom design. No reference publication is associated with these inputs.</p>';
 const fields=relevantFields(id,r),mission=referenceMissionDescription(r.id,record.missionCase||ref.missionCase);
 const orbit=['orbit','conops','environment','prop','power','thermal'].includes(id);
 const items=(reported[id]||[]).map(key=>r.reported[key]).filter(q=>q?.value!=null);
 const sourceIds=new Set([...fields.flatMap(f=>f.sourceIds),...items.flatMap(q=>q.sourceIds),...(orbit?mission.sourceIds:[])]);
 const caution=ref.modified||ref.archived?'This design differs from the current recipe. The source describes its starting reference only.':'Source quantities retain their original definitions. Model inputs can differ.';
 return '<p>'+esc(r.shortName)+' · '+esc(r.revision)+'. '+esc(caution)+'</p>'+
  (orbit?'<article class="em-item"><strong>'+esc(mission.label)+'</strong><p>'+esc(mission.sourceOrbit)+'</p><p>'+esc(mission.allocations)+'</p>'+esc(mission.sourceIds.join(' · '))+'</article>':'')+
  items.map(q=>'<article class="em-item">'+badge(q.method?'derived':'reported',q.method?'Derived from source':'Reported value')+' <strong>'+value(q.value,q.unit)+'</strong><p>'+esc([q.basis,q.method,q.qualifier].filter(Boolean).join(' · '))+'</p><small>'+esc(q.sourceIds.join(' · '))+'</small></article>').join('')+
  fields.map(f=>'<article class="em-item">'+badge(f.evidence,evidenceClassLabels[f.evidence])+' <strong>'+esc(f.label)+'</strong> · '+esc(f.value??'Unknown')+'<p>'+esc(f.basis)+'</p><small>'+esc([f.location,...f.sourceIds].filter(Boolean).join(' · '))+'</small></article>').join('')+
  (!fields.length&&!items.length?'<p>No additional field for this discipline in the reviewed reference. Use the configured inputs and check-specific basis above.</p>':'')+
  [...sourceIds].map(key=>'<strong class="em-key">'+esc(key)+'</strong>'+citations([key])).join('');
}
function inputList(id,d){
 return '<dl class="em-inputs">'+traces[id].inputs.map(k=>{
  const c=inputs.get(k),v=d[k],shown=c?.options?.[v]??v;
  return '<div><dt>'+esc(c?.label||k)+'</dt><dd>'+value(shown,c?.unit)+'</dd><small>'+esc(roleLabels[inputRole(k)])+' · '+esc(k)+'</small></div>';
 }).join('')+'</dl>';
}
function method(report,record){
 const {id,checks}=report,t=traces[id],c=checks.find(c=>c.id===t.check);
 const h=record.identity.integrity;
 const ledger=['mass','launch','launcher','avionics','mechanical','power'].includes(id)?
  '<p>Launch stack '+value(h.launchKg,'kg')+' · Wet '+value(h.wetKg,'kg')+' · Dry '+value(h.dryKg,'kg')+' · Harness basis · '+esc(h.harnessBasis)+'</p>':'';
 return '<section class="em-method"><div class="em-label">Calculation trace · Model result</div><h3>'+esc(t.equation)+'</h3>'+
  (c?checkRow(c):'<p>Comparison unavailable for this configuration.</p>')+ledger+
  '<div class="em-code">Implementation · '+codeLink(t.file)+' · '+codeLink('design.js')+' · '+codeLink('mission-policy.js')+'</div></section>'+
  fold('Inputs and assumptions','<p>Configured values used in this study. See the source record for published and derived quantities.</p>'+inputList(id,record.configuration)+
   report.design.map(f=>'<div class="em-item"><strong>'+esc(f.label)+'</strong> · '+value(f.value,f.unit)+'<small>'+esc(f.basis)+'</small></div>').join(''))+
  fold('Reference evidence and sources',sourceEvidence(id,record));
}

// Reuse the trace in the running design. No reference numbers are substituted
// for edited inputs or cursor-dependent checks.
export function activeTrace(report,record){
 return '<div class="em em-active"><p>Active configuration · '+esc(record.identity.vehicleId)+' · '+esc(record.identity.missionCaseId)+'</p>'+
  method(report,record)+'<p>'+esc(traces[report.id].capability)+'</p>'+
  '<button type="button" class="btn" data-page="maturity">Compare six reference studies →</button></div>';
}

function axisText(report,axis){
 const {numerical:n,applicability:a,verification:v}=assessmentAxes(report);
 if(axis==='scope')return [a.status,a.outside?count(a.outside,'limit')+' exceeded':labels[a.status],a.unassessed+' unassessed'];
 if(axis==='evidence')return [v.status,labels[v.status]||v.status,count(v.pending,'review action')];
 return [n.status,n.shortfall?count(n.shortfall,'shortfall'):n.meets?n.meets+' met':'Unassessed',(n.shortfall?n.meets+' met · ':'')+n.unassessed+' open'];
}
function detailAxes(report){
 const {numerical:n,applicability:a,verification:v}=assessmentAxes(report);
 return '<div class="em-axes">'+[
  ['Numerical checks',n.status,n.shortfall?count(n.shortfall,'shortfall'):n.meets?'Assessed checks meet':'Unassessed',n.meets+' meet · '+n.unassessed+' unassessed · '+n.excluded+' N/A'],
  ['Model applicability',a.status,labels[a.status],a.inside+' in bounds · '+a.outside+' outside · '+a.unassessed+' unassessed'],
  ['Verification',v.status,labels[v.status]||v.status,'Independent acceptance '+v.acceptance+' · '+count(v.pending,'open action')]
 ].map(([title,status,label,note])=>'<div><span class="em-label">'+title+'</span>'+badge(status,label)+'<small>'+esc(note)+'</small></div>').join('')+'</div>';
}
export function renderEvidence(study,report,axis='numerical'){
 const r=getReferenceCenter(study.id),{identity:i,configuration:d}=study;
 const checks=report.checks,limits=report.applicability.checks;
 // The traced comparison is always expanded. List the remaining checks once.
 const remaining=checks.filter(c=>c.id!==traces[report.id].check);
 const issues=remaining.filter(c=>c.status==='shortfall'),missing=remaining.filter(c=>c.status==='unassessed');
 const other=remaining.filter(c=>['meets','not_applicable'].includes(c.status));
 const actions=report.reviewActions.map(a=>'<article class="em-item">'+badge(a.status,labels[a.status]||a.status)+' '+esc(a.description)+'<small>'+esc(a.id)+' · '+esc(a.owner)+'</small></article>').join('');
 const scope=fold('Model limits · '+report.applicability.counts.outside+' outside · '+report.applicability.counts.unassessed+' unassessed',
  '<p>Study bounds and installed interfaces apply only to this discipline.</p>'+['outside','unassessed','inside'].flatMap(k=>limits.filter(c=>c.status===k)).map(limitRow).join(''),axis==='scope');
 const evidence=fold('Verification actions · '+report.owner,actions,axis==='evidence');
 const linked=report.findings.length?fold('Related findings · '+report.findings.length,
  '<p>Sizing, assembly and route checks can overlap the preliminary design checks. They are counted separately.</p>'+report.findings.map(relatedRow).join(''),true):'';
 return '<div class="em-top"><div><span class="em-label">'+esc(r.shortName)+' · '+esc(referenceMissionCases[study.missionCase].label)+'</span><h2>'+esc(report.title)+'</h2></div>'+
  '<button class="btn" type="button" data-em-back>↑ Back to matrix</button></div>'+
  '<p>'+value(d.altitudeKm,'km')+' · '+value(d.inclinationDeg,'°')+' · '+value(d.missionYears,'yr')+' · '+esc(i.vehicleId)+' · '+esc(i.missionCaseId)+'</p>'+
  detailAxes(report)+'<p class="em-note">'+esc(traces[report.id].capability)+'</p>'+
  (axis==='scope'?scope:'')+(axis==='evidence'?evidence:'')+
  method(report,study)+
  (issues.length?'<h3>Additional numerical shortfalls</h3>'+issues.map(checkRow).join(''):'')+linked+
  (axis==='scope'?'':scope)+
  (missing.length?fold('Other unassessed checks · '+missing.length,missing.map(checkRow).join('')):'')+
  (other.length?fold('Other checks that meet or do not apply · '+other.length,other.map(checkRow).join('')):'')+
  (axis==='evidence'?'':evidence)+fold('Analysis limits and reference gaps',bullets(report.limitations)+'<h3>Unresolved for '+esc(r.shortName)+'</h3>'+bullets(r.unresolved))+
  '<small>'+esc(missionBaseline.id)+' · Rev '+esc(missionBaseline.revision)+' · '+esc(i.reference.revision)+' · '+esc(i.operationsId)+' · '+esc(i.analysisId)+'</small>';
}

const axes={numerical:'Numerical checks',scope:'Model applicability',evidence:'Verification'};
const filters={all:'All assessments',shortfall:'Numerical shortfalls',outside:'Outside model limits',missing:'Unassessed checks or limits',related:'Related findings'};
const choices=(options,name,selected)=>Object.entries(options).map(([k,v])=>'<button type="button" data-em-'+name+'="'+k+'" aria-pressed="'+(selected===k)+'">'+esc(v)+'</button>').join('');
const select=(options,name,selected)=>'<select aria-label="'+name+'">'+Object.entries(options).map(([k,v])=>'<option value="'+k+'"'+(selected===k?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select>';
const scenarios=Object.fromEntries(referenceCenterOrder.map(id=>[id,getReferenceCenter(id).shortName]));

export function renderMatrix(studies,state){
 const {missionCase,axis,filter,scenario}=state;
 const columns=studies.filter(s=>s.missionCase===missionCase&&(!scenario||s.id===scenario));
 const reports=columns.flatMap(s=>s.domains);
 const hits=reports.filter(r=>matchesFinding(r,filter));
 const rows=columns[0].domains.map((r,index)=>{
  const entries=columns.map(s=>s.domains[index]);
  if(!entries.some(e=>matchesFinding(e,filter)))return '';
  const cells=entries.map((d,i)=>{
   const s=columns[i],selected=s.id===state.id&&d.id===state.domain;
   const [status,top,bottom]=axisText(d,axis),extra=d.findings.length;
   const label=[scenarios[s.id],d.title,axes[axis],top,bottom,count(extra,'related finding')].join(' · ');
   return '<td><button type="button" data-em-study="'+s.id+'" data-em-domain="'+d.id+'" data-em-status="'+status+'" data-hit="'+matchesFinding(d,filter)+'" aria-label="'+esc(label)+'" aria-pressed="'+selected+'">'+
    '<strong>'+esc(top)+'</strong><small>'+esc(bottom)+'</small>'+(extra?'<span class="em-extra">+'+extra+' related</span>':'')+'</button></td>';
  }).join('');
  return '<tr><th scope="row">'+esc(r.title)+'</th>'+cells+'</tr>';
 }).join('');
 const description={
  numerical:'Counts exclude inapplicable checks. Open checks still need inputs or evidence.',
  scope:'Bounds apply to this discipline. Missing interface or study limits remain unassessed even when a numerical check meets its target.',
  evidence:'Open actions identify what reviewers still need. Independent acceptance is unrecorded for all six studies.'
 }[axis];
 return '<div class="em-top"><div><span class="em-label">Preliminary design review · '+columns.length+' × '+columns[0].domains.length+'</span><h2>Engineering maturity matrix</h2></div>'+
  '<div class="em-switch" role="group" aria-label="Mission case">'+choices(Object.fromEntries(Object.entries(referenceMissionCases).map(([k,v])=>[k,v.label])),'case',missionCase)+'</div></div>'+
  '<p>'+(missionCase==='source'?'Each reference uses its own mission and explicit assumptions.':'All designs use a 550 km circular orbit at 53° for five years.')+' These preliminary checks use conservative sizing. They exclude timeline replay and edits to your vehicle.</p>'+
  '<div class="em-tools"><div class="em-switch" role="group" aria-label="Assessment layer">'+choices(axes,'axis',axis)+'</div>'+
  '<label>Study '+select({'':'All six studies',...scenarios},'Study',scenario)+'</label><label>Show '+select(filters,'Findings',filter)+'</label></div>'+
  '<p>'+esc(description)+' Select a cell to inspect all three assessments. “Related” counts separate engineering findings.</p>'+
  '<div class="em-label" role="status">'+hits.length+' of '+reports.length+' assessments'+(filter!=='all'?' match · Other cells are dimmed for comparison':'')+'</div>'+
  (rows?'<div class="em-scroll" tabindex="0" role="region" aria-label="Engineering maturity matrix"><table><thead><tr><th scope="col">Engineering domain</th>'+
   columns.map(s=>'<th scope="col">'+esc(scenarios[s.id])+'<small>'+value(s.configuration.altitudeKm,'km')+' · '+value(s.configuration.missionYears,'yr')+'</small></th>').join('')+
   '</tr></thead><tbody>'+rows+'</tbody></table></div>':'<p class="em-note">No assessments match this filter. Select All assessments to see every domain.</p>');
}

let loaded;
function loadEvidence(){
 const path=document.querySelector('meta[name="maturity-studies"]').content;
 if(!loaded)loaded=fetch('./'+path).then(response=>{
  if(!response.ok)throw Error('Evidence unavailable');
  return response.json();
 }).then(unpackStudies).catch(error=>{loaded=null;throw error});
 return loaded;
}
export async function mountMatrix(host,options={}){
 const studies=await loadEvidence();
 if(!host.isConnected)return;
 const state={axis:'numerical',missionCase:options.missionCase==='common'?'common':'source',filter:'all',
  scenario:matchMedia('(max-width: 660px)').matches?(scenarios[options.id]?options.id:referenceCenterOrder[0]):'',id:'',domain:''};
 host.innerHTML='<section class="em panel"></section><section class="em panel em-detail" tabindex="-1" aria-label="Assessment detail" hidden></section>';
 const [matrix,detail]=host.children;
 const render=()=>{
  matrix.innerHTML=renderMatrix(studies,state);
  const study=studies.find(s=>s.id===state.id&&s.missionCase===state.missionCase);
  const report=study?.domains.find(d=>d.id===state.domain);
  detail.hidden=!report;
  detail.innerHTML=report?renderEvidence(study,report,state.axis):'';
 };
 host.addEventListener('change',e=>{
  const select=e.target.closest('select');if(!select)return;
  e.stopPropagation();
  const field=select.getAttribute('aria-label')==='Study'?'scenario':'filter';
  state[field]=select.value;state.id=state.domain='';render();
  matrix.querySelectorAll('select')[field==='scenario'?0:1].focus({preventScroll:true});
 });
 host.addEventListener('click',e=>{
  const button=e.target.closest('button');if(!button)return;
  e.stopPropagation();
  const {emAxis,emCase,emStudy,emDomain,emBack}=button.dataset;
  if(emStudy){
   state.id=emStudy;state.domain=emDomain;
   matrix.querySelector('[data-em-study][aria-pressed="true"]')?.setAttribute('aria-pressed','false');
   button.setAttribute('aria-pressed','true');
   const s=studies.find(s=>s.id===emStudy&&s.missionCase===state.missionCase);
   detail.innerHTML=renderEvidence(s,s.domains.find(d=>d.id===emDomain),state.axis);
   detail.hidden=false;detail.focus({preventScroll:true});detail.scrollIntoView({block:'start'});
  }else if(emBack!=null){
   const cell=matrix.querySelector('[data-em-study][aria-pressed="true"]');
   cell?.focus({preventScroll:true});
   cell?.scrollIntoView({block:'center',inline:'nearest'});
   matrix.querySelector('.em-scroll')?.scrollIntoView({block:'center'});
  }else if(emAxis||emCase){
   if(emAxis)state.axis=emAxis;
   if(emCase)state.missionCase=emCase;
   const scroll=matrix.querySelector('.em-scroll');
   const left=scroll?.scrollLeft,top=scroll?.scrollTop;
   if(emCase){state.id=state.domain=''}
   render();
   matrix.querySelector('.em-scroll')?.scrollTo(left||0,top||0);
   matrix.querySelector(emAxis?'[data-em-axis][aria-pressed="true"]':'[data-em-case][aria-pressed="true"]').focus({preventScroll:true});
  }
 });
 render();
}
