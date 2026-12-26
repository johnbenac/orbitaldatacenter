// Actual ZIP round trip using the bounded scenario from geometry-checks.mjs.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {posix} from 'node:path';
import {runInNewContext} from 'node:vm';
import {performance} from 'node:perf_hooks';
import {defaults,sizeDesign,inverseSolve} from './dist/design.js';
import {createSimulation} from './dist/model.js';
import {chronologicalAudit} from './dist/mission-worker.js';
import {makePacket,restoreFile,packetIdentity,scenarioRecord,referenceDossier} from './dist/exports.js';
import {designIdentity} from './dist/design-contract.js';
import {pdrDomainOrder} from './dist/pdr-assessment.js';
import {goldRules,reservedRules} from './dist/mission-gold-rules.js';
import {deploymentInterfacesFor} from './dist/architecture-trades.js';
import {buildReferenceDesign} from './dist/reference-configurations.js';
import {sampledSourceEnvironmentalCase} from './dist/reference-missions.js';
import {spacecraftMaterialRecord} from './dist/spacecraft-materials.js';

const started=performance.now(),plain=v=>JSON.parse(JSON.stringify(v));
const referenceId=process.argv[2],starter=referenceId?buildReferenceDesign(referenceId):defaults;
const study={...starter,missionYears:.003,serviceRoute:'relay',relayDownMbps:100,initialQueueGB:10000};
const hardware=sizeDesign(study),sim=createSimulation(hardware);
assert.equal(hardware.input.missionYears,.003);
assert.ok(sim.duration<2*86400,'Never run the long default mission in this export test');
console.log('PDR export: bounded mission',sim.duration,'seconds');
const audit=chronologicalAudit(hardware).result;

const module={exports:{}};
function require(name){throw Error('Unexpected bundled JSZip dependency '+name);}
runInNewContext(readFileSync(new URL('./dist/vendor/jszip.min.js',import.meta.url),'utf8'),{module,exports:module.exports,require,Buffer,Promise,setImmediate,clearImmediate,setTimeout,clearTimeout,ArrayBuffer,Uint8Array,Blob,TextEncoder,TextDecoder});
globalThis.JSZip=module.exports;
const event=sim.story('contact'),t=Number.isFinite(event.instant)?event.instant:Math.min(10000,sim.duration/2),view={page:'overview',chapter:Number.isFinite(event.instant)?'contact':'operations',domain:'orbit',phase:'B',camera:'spacecraft',preset:'reference',t,start:0,event};
const scenario={schema:'odc-scenario/1',modelVersion:'22.0',design:study,view};
const packet=await makePacket({scenario,hardware,sim,result:inverseSolve(study),snap:sim.at(t),day:sim.daySummary(0),events:sim.events(0,86400),audit});
const bytes=new Uint8Array(await packet.arrayBuffer());
const zip=await JSZip.loadAsync(bytes),files=Object.keys(zip.files).filter(path=>!zip.files[path].dir);
const text=async path=>{assert.ok(zip.file(path),'Missing archive file: '+path);return zip.file(path).async('text');};
const json=async path=>JSON.parse(await text(path));

const resources=await json('operations/resource-closure.json');
assert.equal(resources.vehicleId,designIdentity(hardware).vehicleId);
assert.equal(resources.window.status,'balanced');
assert.equal(resources.mission.status,'balanced',JSON.stringify(resources.mission.exceptions));
assert(resources.mission.days>=1);
assert.equal(resources.life[1].years,study.missionYears);
assert((await text('PDR.html')).includes('href="operations/resource-closure.json"'));
const physical=await json('mechanical/physical-closure.json');
assert.equal(physical.vehicleId,designIdentity(hardware).vehicleId);
assert(physical.balanced,JSON.stringify(physical.findings.filter(f=>f.blocking).slice(0,3)));
assert.equal(physical.poses.length,6);
assert(Math.abs(physical.totals.launchKg-hardware.launchKg)<1e-6);
assert(physical.assembly||physical.findings.some(f=>f.area==='Placement'),'Unverified geometry must stay visible');

// Exercise the application's ZIP-import branch with a named byte container.
bytes.name='ODC-short-PDR.zip';bytes.size=bytes.length;
const restored=await restoreFile(bytes);
assert.deepEqual(restored,plain(scenarioRecord(scenario)));
const rebuilt=sizeDesign(restored.design);
assert.deepEqual(rebuilt.input,hardware.input,'ZIP import must recover every normalized design input');

const baseline=await json('mission-baseline/mission-baseline.json');
const processing=await json('ground-processing/processing-plan.json');
assert.deepEqual(processing,baseline.groundProcessing,'PDR and Mission Baseline must carry the same controlled campaign plan');
assert.deepEqual(await json('ground-processing/facility-and-gse.json'),processing.facility);
assert.equal(processing.launcher,hardware.input.launcher);assert.equal(processing.launchSite,hardware.input.launchSite);
assert.equal(processing.facility.missionApproval,'open');
assert.ok(processing.verification.every(row=>row.status==='Planned · evidence open'));
assert.equal(processing.designTargets.propellantKg,hardware.fuelKg+hardware.oxidizerKg);
assert.ok(!Object.keys(processing.designTargets).some(key=>/illustrated|energyAdded/i.test(key)),'Animation readings must not become design targets');
assert.match(await text('ground-processing/processing-plan.html'),/verification allocation/i);
assert.match(await text('ground-processing/verification-plan.csv'),/Planned · evidence open/);
const launchGround=await json('launch-ground/launch-ground-plan.json');
assert.deepEqual(launchGround,baseline.launchGround,'The PDR and Mission Baseline must agree on the selected pad and all service interfaces');
assert.equal(launchGround.launcher,hardware.input.launcher);assert.equal(launchGround.siteId,hardware.input.launchSite);
assert.deepEqual(await json('launch-ground/selected-site.json'),launchGround.site);
assert.deepEqual(await json('launch-ground/umbilical-design.json'),launchGround.umbilicals);
const sites=await json('launch-ground/site-catalog.json');
assert.ok(sites.sites.some(s=>s.id===launchGround.siteId));
assert.ok(Object.values(launchGround.evidence).every(s=>s==='open'),'An animation must not supply interface acceptance');
assert.ok(launchGround.umbilicals.connections.every(c=>c.interfaceStatus==='open'));
assert.match(await text('launch-ground/launch-ground-plan.html'),/Two physical disconnect boundaries/);
assert.match(await text('launch-ground/connection-register.csv'),/visual_release_met_s/);
assert.match(await text('launch-ground/interface-verification.csv'),/open/);
const record=await json('domains/assessments.json');
const identity=await json('design/configuration-contract.json');
const revision=await json('review-revision.json');
assert.equal(baseline.baseline.id,'ODC-MB-001');assert.equal(baseline.baseline.revision,'C');
assert.deepEqual(baseline.configuration.designInputs,plain(hardware.input));
assert.deepEqual(record.configuration,plain(hardware.input));
assert.deepEqual(record,baseline.domainAssessments);
assert.deepEqual(identity,record.identity);assert.deepEqual(identity,plain(designIdentity(rebuilt)));
const referenceInputs=identity.reference?{referenceCenterId:identity.reference.id,referenceCenterRevision:identity.reference.revision}:{};
// The routed cut schedule is a derived installation record. It travels
// with the archived configuration, outside the editable input groups.
const installation=record.configuration.installedHarnessTakeoff;
const derived=installation?{installedHarnessTakeoff:installation}:{};
if(installation){
 assert.equal(identity.installed.cutInventoryId,hardware.installedHarnessAccounting.cutInventoryId);
 assert.equal(installation.records.length,physical.integrity.cutCount);
 assert.deepEqual(installation,plain(hardware.input.installedHarnessTakeoff));
}
assert.deepEqual({...derived,...identity.installed.inputs,...identity.mission,...identity.analysisBasis,...identity.controlledAllowances,...referenceInputs},plain(hardware.input),'Configuration contract, installation and reference association must reconstruct all inputs exactly');
const groupedKeys=[...Object.keys(identity.installed.inputs),...Object.keys(identity.mission),...Object.keys(identity.analysisBasis),...Object.keys(identity.controlledAllowances)];
assert.equal(new Set(groupedKeys).size,groupedKeys.length,'No input can appear in two configuration groups');
assert.equal(revision.revision,packetIdentity(scenario,sim.duration).revision);
assert.equal(revision.mission_baseline_id,baseline.baseline.id);assert.equal(revision.mission_baseline_revision,baseline.baseline.revision);
assert.equal(record.scope.instantSeconds,t);assert.equal(record.scope.windowStartSeconds,0);assert.equal(record.scope.missionYears,.003);

assert.deepEqual(record.domains.map(r=>r.id),pdrDomainOrder);assert.equal(record.domains.length,pdrDomainOrder.length);
const domainJson=files.filter(path=>/^domains\/[^/]+\/design-assessment\.json$/.test(path));
const graphics=files.filter(path=>/^domains\/[^/]+\/design-graphic\.svg$/.test(path));
assert.equal(domainJson.length,pdrDomainOrder.length);assert.equal(graphics.length,pdrDomainOrder.length);
let checks=0;
for(const report of record.domains){
 assert.deepEqual(await json(`domains/${report.id}/design-assessment.json`),report);
 const graphic=await text(`domains/${report.id}/design-graphic.svg`);
 assert.equal(graphic,report.graphic);assert.match(graphic,/<svg\b/);assert.match(graphic,/viewBox=/);
 assert.doesNotMatch(graphic,/NaN|Infinity|undefined/);
 assert.equal(report.vehicleId,identity.vehicleId);assert.equal(report.missionId,identity.missionId);
 assert.match(report.reviewStatus,/^Open/);
 assert.ok(report.reviewActions.every(action=>action.status==='open'&&action.closureEvidence===null));
 for(const supplemental of report.supplementalGraphics||[]){const svg=await text(`domains/${report.id}/${supplemental.id}.svg`);assert.equal(svg,supplemental.svg);assert.doesNotMatch(svg,/NaN|Infinity|undefined/);}
 assert.ok(['inside','outside','unassessed'].includes(report.applicability.status));
 assert.equal(report.evidenceStatus,'open');
 checks+=report.checks.length;
}

function csvRows(source){
 const rows=[];let cells=[],cell='',quoted=false;
 for(let i=0;i<source.length;i++){
  const c=source[i];
  if(c==='"'){if(quoted&&source[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
  else if(c===','&&!quoted){cells.push(cell);cell='';}
  else if((c==='\r'||c==='\n')&&!quoted){if(c==='\r'&&source[i+1]==='\n')i++;cells.push(cell);rows.push(cells);cells=[];cell='';}
  else cell+=c;
 }
 if(cell||cells.length){cells.push(cell);rows.push(cells);}
 assert.equal(quoted,false,'CSV quote must be closed');
 const keys=rows.shift();return rows.map(row=>{assert.equal(row.length,keys.length);return Object.fromEntries(keys.map((key,i)=>[key,row[i]]));});
}
const exportedChecks=csvRows(await text('domains/requirements-and-evidence.csv'));
assert.equal(exportedChecks.length,checks);
assert.equal(new Set(exportedChecks.map(c=>c.id)).size,checks);
for(const report of record.domains)for(const check of report.checks){
 const row=exportedChecks.find(c=>c.id===check.id);assert.ok(row);
 assert.equal(row.status,check.status);assert.equal(row.vehicleId,identity.vehicleId);assert.equal(row.missionId,identity.missionId);
 assert.deepEqual(JSON.parse(row.ruleIds),check.ruleIds);
}

const program=await json('mission-baseline/architecture-program.json');
assert.deepEqual(program,baseline.architectureProgram);assert.equal(program.graphics.length,7);assert.equal(program.gaps.length,12);assert.equal(program.workProducts.length,6);
assert.deepEqual(program.deploymentInterfaces,plain(deploymentInterfacesFor(hardware)),'Architecture export must preserve the selected family commissioning stages, authorities, gates and evidence products');
for(const graphic of program.graphics)assert.equal(await text(`interfaces/${graphic.id}.svg`),graphic.svg);
assert.deepEqual(await json('design/energy-system.json'),plain(hardware.energySystem));
assert.deepEqual(await json('design/service-architecture.json'),plain(hardware.serviceArchitecture));
assert.deepEqual(await json('design/architecture-trade.json'),plain(hardware.architecture));
assert.deepEqual(await json('design/applicability.json'),plain(hardware.applicability));
assert.deepEqual(await json('design/physical-architecture.json'),plain(hardware.physicalArchitecture));
assert.deepEqual(await json('design/source-environment.json'),plain(sampledSourceEnvironmentalCase(hardware)));
assert.deepEqual(await json('design/architecture-assessment.json'),plain(hardware.assemblyChecks));
const dossier=await json('design/design-reference.json');
assert.deepEqual(dossier,plain(referenceDossier(hardware)));
assert.equal(dossier.activeStudy.assessment.qualificationStatus,'open');
assert.deepEqual(dossier.activeStudy.physicalArchitecture,plain(hardware.physicalArchitecture));
assert.deepEqual(dossier.activeStudy.launchInterface,plain(hardware.payloadInterface));
if(referenceId){
 assert.equal(dossier.association.id,referenceId);
 assert.ok(dossier.activeStudy.fieldEvidence.length>0);
 assert.ok(dossier.activeStudy.sourceEnvironment.samples.length>0);
 assert.ok(dossier.activeStudy.assessment.sourceEnvironmentChecks.length>0);
 assert.deepEqual((await json('reference/design-reference-comparison.json')).activeStudy,dossier.activeStudy);
}
if(dossier.activeStudy.sourcePointComparison)assert.deepEqual(await json('reference/source-thermal-comparison.json'),dossier.activeStudy.sourcePointComparison);
const mel=await json('design/master-equipment-list.json');assert.ok(Math.abs(mel.totals.closureKg)<1e-8);
assert.equal(mel.rows.find(r=>r.wbs==='02.03').interfaceDefinition.family.primaryV,hardware.energySystem.electrical.family.primaryV);
const materialRecord=await json('reference/spacecraft-material-library.json'),surfaceDetails=await json('design/material-surface-assignments.json');
assert.deepEqual(materialRecord,plain(spacecraftMaterialRecord(hardware)),'Standalone material register must preserve this exact spacecraft and evidence boundary');
assert.equal(materialRecord.revision,mel.materialLibraryRevision);assert.deepEqual(surfaceDetails,mel.surfaceDetails);
const surfaceCsv=csvRows(await text('design/material-surface-assignments.csv')),materialSourcesCsv=csvRows(await text('reference/material-sources.csv'));
assert.equal(surfaceCsv.length,surfaceDetails.length);assert.equal(materialSourcesCsv.length,materialRecord.sources.length);
const materialById=new Map(materialRecord.materials.map(material=>[material.id,material])),materialSourceById=new Map(materialRecord.sources.map(source=>[source.id,source]));
assert.equal(materialRecord.assignments.length,surfaceDetails.length);
for(const detail of surfaceDetails){
 const parent=mel.rows.find(row=>row.wbs===detail.parentWbs),csvRow=surfaceCsv.find(row=>row.id===detail.id),raw=materialRecord.assignments.find(row=>row.id===detail.id);
 assert(parent&&parent.surfaceDetailIds.includes(detail.id),'Each material detail must link to an additive MEL parent');
 assert.equal(detail.massAccounting,'included-in-parent');assert(!Object.hasOwn(detail,'extendedMassKg'),'A finish must not become an extra additive mass row');
 assert.equal(materialById.get(detail.materialId)?.textureId,detail.textureId);
 assert.equal(raw?.materialId,detail.materialId);assert.equal(csvRow?.materialId,detail.materialId);
 assert.deepEqual(JSON.parse(csvRow.evidence),detail.evidence);assert.deepEqual(JSON.parse(csvRow.accountedInWbs),detail.accountedInWbs);
 assert.deepEqual(JSON.parse(csvRow.selectionSourceUrls),detail.selectionSourceUrls);
 assert(detail.evidence.sourceIds.every(id=>materialSourceById.has(id)),'Export must retain all assignment evidence sources');
}
for(const source of materialRecord.sources){const row=materialSourcesCsv.find(item=>item.id===source.id);assert.equal(row.url,source.url);assert.equal(row.boundary,source.boundary);}
for(const row of mel.rows)assert(row.materialDescription,'Material identity must survive the full equipment export');
assert.match(await text('mission-baseline/architecture-program.html'),/Architecture and engineering interfaces/);
const illumination=await json('operations/seasonal-illumination.json');assert.equal(illumination.samples.length,50);assert.equal(illumination.continuousSunClaim,false);

const html=await text('domains/preliminary-designs.html');
for(const id of pdrDomainOrder)assert.ok(html.includes(`data-pdr-domain="${id}"`));
const embedded=html.match(/<script type="application\/json" id="pdr-domain-record">([\s\S]*?)<\/script>/);
assert.ok(embedded);assert.deepEqual(JSON.parse(embedded[1]),record);
const main=await text('PDR.html');
if(['orbital-1-202606','orbital-1-202609'].includes(hardware.input.referenceCenterId)){
 const b=await json('reference/orbital.json'),june=hardware.input.referenceCenterId.endsWith('06');
 assert.equal(b.plant.id,hardware.input.referenceCenterId);
 assert.equal(b.plant.vehicle,june?'VEH-88B39F8F':'VEH-BFE78069');
 assert.deepEqual(Object.keys(b.plant.reported).sort(),june?['deployedSpanM','generationPowerKW','massKg']:['statedPowerKW']);
 assert.equal(b.trials.length,june?1:3);
 assert(main.includes('href="reference/orbital.json"'));
 for(const file of ['equipment','rack','boxes','cables','fluid','deployment','issues','checks','boundaries','sweep']){
  const path='reference/orbital-'+file+'.csv';
  assert(main.includes('href="'+path+'"')&&(await text(path)).trim().split('\n').length>1);
 }
}else assert(!zip.file('reference/orbital.json'));
if(hardware.input.referenceCenterId==='starcloud-3'){
 const b=await json('reference/starcloud.json');
 assert.equal(b.plant.vehicle,'VEH-00F09834');
 assert.equal(b.baseline.design.consistent,false);
 assert.equal(b.trials.light.design.consistent,true);
 assert(main.includes('href="reference/starcloud.json"'));
 for(const file of ['power','angles','mass','folds','deployment','densities','redesign']){
  const path='reference/starcloud-'+file+'.csv';
  assert(main.includes('href="'+path+'"')&&(await text(path)).trim().split('\n').length>1);
 }
}else assert(!zip.file('reference/starcloud.json'));
if(hardware.input.referenceCenterId==='starmind-ai1'){
 const b=await json('reference/starmind.json');
 assert.equal(b.plant.vehicle,'VEH-ACCF3946');
 assert.equal(b.baseline.averageMet,false);
 assert(b.baseline.continuousKW>70&&b.baseline.continuousKW<73);
 assert(main.includes('href="reference/starmind.json"'));
 assert((await text('reference/starmind-capacity.csv')).includes('continuousKW'));
 assert((await text('reference/starmind-trades.csv')).includes('computeTflops'));
 assert((await text('reference/starmind-routing.csv')).includes('Loop 1 supply'));
 assert((await text('reference/starmind-rack.csv')).includes('dataOpen'));
}else assert(!zip.file('reference/starmind.json'));
if(hardware.input.referenceCenterId==='star-catcher-self-powered'){
 const b=await json('reference/starcatcher-benchmark.json');
 assert.equal(b.nominal.vehicle,'VEH-857A0E1E');
 assert.equal(b.audit.status,'reconciled');
 assert.equal(b.audit.totals.cuts,537);
 assert(b.baseline.savingKg<0&&b.baseline.active.violations.includes('coldKW'));
 assert(main.includes('href="reference/starcatcher-benchmark.json"'));
 assert((await text('reference/starcatcher-temperature.csv')).includes('breakEvenKgM2'));
 assert((await text('reference/starcatcher-orbit.csv')).includes('coldC'));
}else assert(!zip.file('reference/starcatcher-benchmark.json'));
if(dossier.activeStudy.sourcePointComparison){
 const b=await json('reference/redwire-benchmark.json');
 assert.deepEqual(b.comparison.map(r=>r.sourceMaximumC),[48,66]);
 assert(b.baseline.points.every(r=>r.fields.panelC.length===2704&&Math.abs(r.residualW)<1e-5));
 assert(main.includes('href="reference/redwire-benchmark.json"'));
 assert((await text('reference/redwire-sensitivity.csv')).includes('One path out'));
 if(referenceId==='redwire-8kw')assert.equal(b.installation.inputs.emittingM2,hardware.radiatorEmissionAreaM2);
}else assert(!zip.file('reference/redwire-benchmark.json'));
assert(main.includes('href="mechanical/physical-closure.json"'));
assert(main.includes('Physical realization'));
assert.ok(main.includes('href="domains/preliminary-designs.html"'));
assert.ok(main.includes('href="mission-baseline/mission-baseline.html"'));
assert.ok(main.includes('href="design/material-surface-assignments.csv"'),'The printable review must link to its material detail register');
assert.ok(main.includes('href="reference/spacecraft-material-library.json"'),'The printable review must link to material selection evidence');
assert.match(main,/does not record flight qualification or independent PDR acceptance/);
assert.match(record.reviewStatus,/^Open/);assert.match(baseline.reviewStatus,/^Open/);
const qualification=await json('thermal/qualification.json');
assert.equal(qualification.assessmentStatus,'unassessed');assert.match(qualification.assessmentType,/not qualification evidence/);
assert.deepEqual(qualification.missionBaseline,{id:baseline.baseline.id,revision:baseline.baseline.revision});

// Every relative HTML/SVG resource reference must resolve inside the archive.
const missing=[],checkedLinks=[];
for(const path of files.filter(path=>/\.(?:html|svg)$/.test(path))){
 const content=await text(path);
 for(const match of content.matchAll(/\b(?:href|src|xlink:href)\s*=\s*(["'])(.*?)\1/g)){
  const url=match[2].replaceAll('&amp;','&');
  if(!url||/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url))continue;
  const relative=url.split(/[?#]/)[0];if(!relative)continue;
  const target=posix.normalize(posix.join(posix.dirname(path),decodeURIComponent(relative)));
  checkedLinks.push({path,url,target});if(!zip.file(target))missing.push({path,url,target});
 }
}
assert.deepEqual(missing,[],'All local HTML and graphic assets must be packaged');

assert.equal(baseline.goldRules.rules.length,77);assert.equal(baseline.goldRules.reserved.length,59);
assert.deepEqual(baseline.goldRules.rules,plain(goldRules));assert.deepEqual(baseline.goldRules.reserved,plain(reservedRules));
assert.equal(csvRows(await text('mission-baseline/goddard-rule-dispositions.csv')).length,77);
assert.deepEqual(await json('mission-baseline/margin-policy.json'),baseline.marginPolicy);
assert.deepEqual(await json('mission-baseline/pdr-evidence.json'),baseline.pdrEvidence);
assert.deepEqual(await json('mission-baseline/equipment-maturity.json'),baseline.currentAssessment.maturity);

console.log(JSON.stringify({status:'PASS',seconds:+((performance.now()-started)/1000).toFixed(2),missionSeconds:sim.duration,archiveBytes:packet.size,files:files.length,domains:record.domains.length,graphics:graphics.length,checks,configurationInputs:Object.keys(record.configuration).length,vehicleId:identity.vehicleId,missionId:identity.missionId,localLinksChecked:checkedLinks.length,missingAssets:missing.length,roundTrip:'exact',thermalAssessmentStatus:qualification.assessmentStatus,pdrAcceptance:'open'},null,2));
