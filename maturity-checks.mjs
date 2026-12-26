import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {referenceCenterOrder,getReferenceCenter} from './dist/reference-centers.js';
import {referenceMissionCases} from './dist/reference-missions.js';
import {pdrDomainOrder} from './dist/pdr-assessment.js';
import {visibleDomainIds} from './dist/domain-analysis.js';
import {traces,relevantFields,assessmentAxes,matchesFinding,unpackStudies} from './dist/maturity-model.js';
import {activeTrace,renderEvidence,renderMatrix} from './dist/maturity-ui.js';
import {getReferenceSource} from './dist/reference-evidence.js';
import {domainNav} from './dist/matrix-ui.js';

const read=file=>readFileSync(new URL('./dist/'+file,import.meta.url),'utf8');
const index=read('index.html'),name=index.match(/name="maturity-studies" content="([^"]+)"/)[1],data=read(name);
assert.equal(name,'maturity-studies-'+createHash('sha256').update(data).digest('hex').slice(0,16)+'.json');
assert(!index.includes('href="./'+name+'"'),'No startup fetch of the comparison dataset');
assert(!read('app.js').includes("from './maturity-ui.js'"));
assert.match(domainNav({phase:'A',domain:'conops'},'maturity'),/data-page="maturity"/);
const studies=unpackStudies(JSON.parse(data));
assert.deepEqual(new Set(Object.keys(traces)),new Set(visibleDomainIds));
assert.equal(studies.length,12);
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-8, a+' vs '+b);
const check=(s,id)=>s.domains.flatMap(r=>r.checks).find(c=>c.id===id);
let total=0;
for(const missionCase of Object.keys(referenceMissionCases)){
 const cases=studies.filter(s=>s.missionCase===missionCase);
 assert.deepEqual(cases.map(s=>s.id),referenceCenterOrder);
 for(const axis of ['numerical','scope','evidence']){
  const state={missionCase,axis,filter:'all'};
  assert.equal(renderMatrix(studies,state).match(/data-em-study=/g).length,96);
  assert.equal(renderMatrix(studies,{...state,scenario:cases[1].id}).match(/data-em-study=/g).length,16);
  for(const filter of ['missing','outside','shortfall','related']){
   const expected=cases.flatMap(s=>s.domains).filter(r=>matchesFinding(r,filter)).length;
   assert.equal((renderMatrix(studies,{...state,filter}).match(/data-hit="true"/g)||[]).length,expected);
  }
 }
 for(const s of cases){
  const ref=getReferenceCenter(s.id),d=s.configuration,h=s.identity.integrity;
  assert.equal(s.identity.reference.id,s.id);assert.equal(s.identity.reference.missionCase,missionCase);
  assert.deepEqual(s.domains.map(r=>r.id),pdrDomainOrder);
  assert.equal(h.ok,true);
  close(check(s,'environment-driver-order').actual,d.f107Ceiling-d.f107Floor);
  close(check(s,'orbit-perigee').actual,(6378.137+d.altitudeKm)*(1-d.ecc)-6378.137);
  close(check(s,'compute-memory').actual,d.trayCount*d.chipsPerTray*d.chipGB);
  close(check(s,'prop-mission-stock').actual,d.propellantKg*(1-d.reserveFraction-d.residualFraction));
  close(check(s,'mass-launch-allocation').actual,d.launchAllowanceKg-h.launchKg);
  close(check(s,'launcher-allocation').required,h.wetKg+d.adapterKg);
  close(check(s,'avionics-command-hold').actual,d.uplinkBufferMB*8000/d.commandKbps/3600);
  const power=s.domains.find(r=>r.id==='power');
  const available=power.design.find(f=>f.label==='End-of-life available source').value;
  const demand=power.design.find(f=>f.label==='EOL source / recharge demand').value;
  close(check(s,'power-eol-margin').actual,100*(available-demand)/available);
  for(const r of s.domains){
   total+=r.checks.length;
   const t=traces[r.id],axes=assessmentAxes(r);
   assert(r.checks.some(c=>c.id===t.check));
   for(const k of t.inputs)assert(Object.hasOwn(d,k),k);
   for(const f of relevantFields(r.id,ref))for(const key of f.sourceIds)assert(getReferenceSource(key),key);
   for(const [k,n] of Object.entries(r.counts))assert.equal(n,r.checks.filter(c=>c.status===k).length);
   for(const [k,n] of Object.entries(r.applicability.counts))assert.equal(n,r.applicability.checks.filter(c=>c.status===k).length);
   assert.equal(axes.numerical.status,r.counts.shortfall?'shortfall':r.counts.meets?'meets':'unassessed');
   assert.equal(axes.applicability.status,r.applicability.counts.outside?'outside':r.applicability.counts.unassessed?'unassessed':'inside');
   assert.equal(axes.verification.status,'open');assert.equal(axes.verification.acceptance,'unrecorded');
   assert(axes.verification.pending>0);
   const html=renderEvidence(s,r);
   assert.doesNotMatch(html,/undefined|NaN|\[object Object\]/);
   for(const text of [s.identity.vehicleId,t.check,t.file,'Reference evidence','Model limits','Verification actions',...r.checks.map(c=>c.id)])assert(html.includes(text),text);
  }
 }
}
for(const id of referenceCenterOrder){
 const [a,b]=studies.filter(s=>s.id===id);
 assert.equal(a.identity.vehicleId,b.identity.vehicleId);assert.notEqual(a.identity.missionCaseId,b.identity.missionCaseId);
 close(a.identity.integrity.launchKg,b.identity.integrity.launchKg);
 assert.equal(b.configuration.altitudeKm,550);
}
const red=studies[0],thermal=red.domains.find(d=>d.id==='thermal'),orbit=red.domains.find(d=>d.id==='orbit');
assert.equal(orbit.numericalStatus,'meets');assert.equal(orbit.applicability.status,'outside');
assert.equal(check(red,'software-cpu').actual,null);
assert.equal(red.domains.find(r=>r.id==='software').numericalStatus,'unassessed');
assert.equal(check(red,'thermal-hot-area').status,'shortfall');
// Differences of percentages are absolute percentage points. The direction
// of headroom reverses for an upper bound, and unknowns have no headroom.
const powerReport=red.domains.find(d=>d.id==='power');
assert.match(activeTrace(powerReport,red),/Headroom 5.10442 percentage points/);
assert.match(activeTrace(thermal,red),/Gap 7.38607 m²/);
const uncertain=red.domains.find(d=>d.id==='software');
assert.doesNotMatch(activeTrace(uncertain,red),/Headroom |Gap |Result 0 /);
const excess=structuredClone(thermal);
Object.assign(excess.checks.find(c=>c.id==='thermal-hot-area'),{actual:12,required:10,operator:'≤'});
assert.match(activeTrace(excess,red),/Gap 2 m²/);
assert.match(renderEvidence(red,thermal),/Published specification/);
assert.match(renderEvidence(red,thermal),/Project allocation/);
assert.match(renderEvidence(red,thermal),/rdw.com/);
const edited=structuredClone(red);
edited.configuration.radiatorM2=17.123;edited.identity.reference.modified=true;
assert.match(activeTrace(thermal,edited),/17.123/);
assert.doesNotMatch(activeTrace(thermal,red),/17.123/);
const starmind=studies.find(s=>s.id==='starmind-ai1'),mechanical=starmind.domains.find(d=>d.id==='mechanical');
assert.match(renderEvidence(starmind,mechanical),/36.47 m/);
assert.match(renderEvidence(starmind,starmind.domains.find(r=>r.id==='power')),/Derived from source/);
assert.match(renderEvidence(starmind,starmind.domains.find(r=>r.id==='avionics')),/284 of 496/);
assert.match(renderEvidence(starmind,starmind.domains.find(r=>r.id==='thermal')),/2 of 25/);
assert.throws(()=>unpackStudies({schema:'other'}));
console.log('PASS maturity · 6 references × 2 mission cases × 16 domains · '+total+' checks, traceability and independent axes');
