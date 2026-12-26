import assert from 'node:assert/strict';
import {defaults,sizeDesign} from './dist/design.js';
import {designIdentity,roleLabels} from './dist/design-contract.js';
import {buildReferenceDesign} from './dist/reference-configurations.js';
import {legacyReferenceConfigurationRevision} from './dist/reference-configurations-r1.js';
import {activeReferenceStrip,renderConfigurationInspector} from './dist/reference-centers-ui.js';

function inspect(h){
 const before=JSON.stringify(h.input),id=designIdentity(h);
 const html=renderConfigurationInspector(h,'Test <variant>');
 assert.equal(JSON.stringify(h.input),before,'Viewing the configuration must leave the inputs intact');
 for(const key of ['vehicleId','missionCaseId','operationsId','analysisId'])assert.ok(html.includes(id[key]),key);
 assert.ok(html.includes(id.integrity.harnessBasis));
 for(const label of Object.values(roleLabels))assert.ok(html.includes(label),label);
 assert.match(html,/Test &lt;variant&gt;/);
 assert.doesNotMatch(html,/installedHarnessTakeoff|\[object Object\]|undefined|NaN|<variant>/);
 return html;
}

const id='redwire-8kw',h=sizeDesign(buildReferenceDesign(id));
assert.match(activeReferenceStrip({hardware:h}),/data-action="inspect-configuration"/);
assert.match(inspect(h),/All inputs match the original study/);
const common=sizeDesign(buildReferenceDesign(id,{missionCase:'common'}));
const comparison=inspect(common);
assert.match(comparison,/Installed hardware inputs unchanged/);
assert.match(comparison,/1500<\/td><td>550<\/td>/,'Compare the active case against its source orbit');
const mixed=sizeDesign({...h.input,trayKg:h.input.trayKg+1,duty:.25});
const edits=inspect(mixed).split('<details>')[0];
assert.match(edits,/2 input changes · 1 installed design change/);
assert.ok(edits.includes(roleLabels.operations));
assert.match(inspect(sizeDesign(buildReferenceDesign(id,{revision:legacyReferenceConfigurationRevision}))),/Archived study/);
assert.match(inspect(sizeDesign(defaults)),/no reference study/);
common.massLedger[0].kg+=1;
assert.match(inspect(common),/Check accounting/,'An inconsistent ledger must be visible');
console.log('PASS configuration inspector, grouped input changes, archived and custom studies, mass warning');
