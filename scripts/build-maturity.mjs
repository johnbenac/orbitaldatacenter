// Static PDR screens only. No cursor, playback, audit or edited configuration
// is interchangeable with one of these controlled comparison columns.
import {writeFileSync,readFileSync,readdirSync,unlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {referenceCenterOrder} from '../dist/reference-centers.js';
import {referenceMissionCases} from '../dist/reference-missions.js';
import {referenceStudySnapshot} from '../dist/reference-centers-ui.js';
import {assessPdrDomains} from '../dist/pdr-assessment.js';
import {traces} from '../dist/maturity-model.js';
import {buildElectricalArchitecture} from '../dist/electrical-architecture.js';
import {matchStarmindConstruction} from '../dist/starmind-construction-cache.js';

const dist=new URL('../dist/',import.meta.url);
const resources={
 chemicalBurnClearance:'prop',solar:'power',battery:'power',powerDistribution:'power',
 coolantTransport:'thermal',thermal:'thermal',fabricCapacity:'compute',decodeThroughput:'compute',
 residentMemory:'compute',onboardLatency:'compute',storage:'data',serviceStorage:'data',diskLife:'data',
 inputLink:'comm',downlink:'comm',artifact:'comm',propellant:'prop',mass:'mass',massPdr:'mass',
 launcherReference:'launcher',fairing:'launcher',launchInterface:'launch',validInputs:'conops'
};
function findings(h,a,domains){
 const rows=Object.fromEntries(domains.map(d=>[d.id,[]]));
 for(const c of a.shortfalls){
  if(domains.some(d=>d.checks.some(k=>k.id===c.id&&k.status===c.status)))continue;
  const owner=resources[c.id]||(c.id.startsWith('energy-')?'power':c.id.startsWith('thermal-')?'thermal':null);
  if(!owner)throw Error('Assign a discipline to '+c.id);
  rows[owner].push({id:c.id,label:c.label,status:c.status,ratio:c.ratio,
   detail:c.basis||c.detail||'Separate conservative sizing check. A zero ratio can also flag an unavailable design solution.',origin:'Sizing'});
 }
 const assembly=h.assemblyChecks||h.physicalArchitecture?.checks||[];
 for(const c of assembly){
  if(c.status==='meets'||c.id.endsWith('-allocation')&&assembly.some(k=>k.id+'-allocation'===c.id&&k.status===c.status))continue;
  const owner=c.id.startsWith('field-of-regard')||c.id==='service-verification'?'comm':
   c.id==='launch-envelope'?'launcher':c.id==='launch-interface-geometry'?'launch':
   c.id==='payload-accommodation'?'compute':c.id==='recorder-accommodation'?'data':'mechanical';
  const {id,label,status,actual,required,unit,detail}=c;
  rows[owner].push({id,label,status,actual,required,unit,detail,origin:'Assembly'});
 }
 if(a.referenceId==='starmind-ai1'){
  const asset=matchStarmindConstruction(h,buildElectricalArchitecture(h));
  if(!asset)throw Error('Starmind route capture does not match the assessed vehicle');
  for(const [owner,key,lines,bad] of [
   ['avionics','Electrical routing',asset.electrical,c=>c.planningIssues?.length],
   ['avionics','Service withdrawal',asset.electrical,c=>c.servicePlanningIssues?.length],
   ['thermal','Fluid routing',asset.fluid,c=>c.routingPlan?.ok===false]
  ]){
   const affected=lines.filter(bad);
   if(affected.length)rows[owner].push({id:key,status:'open',origin:'Route planner',label:key,
    detail:affected.length+' of '+lines.length+' paths flagged, including '+affected.slice(0,3).map(c=>c.id).join(', ')+'. Planner findings require review. Counts can overlap.'});
  }
 }
 return rows;
}

export function generateStudies(){
 const studies=[],rows=[],ids=new Map();
 const row=value=>{
  const key=JSON.stringify(value);
  if(!ids.has(key)){ids.set(key,rows.length);rows.push(value)}
  return ids.get(key);
 };
 for(const missionCase of Object.keys(referenceMissionCases))for(const id of referenceCenterOrder){
  const {hardware:h,assessment:a}=referenceStudySnapshot(id,{missionCase});
  const record=assessPdrDomains({h}),issues=findings(h,a,record.domains);
  const {reference,vehicleId,missionCaseId,operationsId,analysisId,integrity}=record.identity;
  const configuration=Object.fromEntries([...new Set(Object.values(traces).flatMap(t=>t.inputs))].map(k=>[k,h.input[k]]));
  const domains=record.domains.map(d=>{
   const {id,title,owner,numericalStatus,counts,evidenceStatus,evidence,applicability:scope}=d;
   return {id,title,owner,numericalStatus,counts,evidenceStatus,evidence,
    checks:d.checks.map(({owner,...c})=>row(c)),design:d.design.map(row),
    applicability:{status:scope.status,counts:scope.counts,checks:scope.checks.map(row)},
    reviewActions:d.reviewActions.map(row),limitations:d.limitations.map(row),findings:issues[id]};
  });
  studies.push({id,missionCase,identity:{reference,vehicleId,missionCaseId,operationsId,analysisId,integrity},configuration,domains});
 }
 return {schema:'odc-maturity/1',studies,rows};
}

export function buildStudies(check=false){
 const data=JSON.stringify(generateStudies()),hash=createHash('sha256').update(data).digest('hex').slice(0,16);
 const name='maturity-studies-'+hash+'.json',target=new URL(name,dist);
 const stale=readdirSync(dist).filter(f=>/^maturity-studies-[a-f0-9]{16}\.json$/.test(f)&&f!==name);
 if(check){
  if(stale.length||readFileSync(target,'utf8')!==data)throw Error('Rebuild the maturity studies and package the opening page');
 }else{
  writeFileSync(target,data);
  for(const f of stale)unlinkSync(new URL(f,dist));
 }
 console.log(name+' · '+data.length+' characters');
 return JSON.parse(data);
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1]))buildStudies(process.argv.includes('--check'));
