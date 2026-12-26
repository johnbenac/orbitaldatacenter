// The mission is evaluated against an installed vehicle. Resizing is an
// explicit proposal, never an effect of changing an orbit or service demand.
import {referenceAssociation} from './reference-configurations.js';
export const designContractRevision='ODC-DC-001 Rev D';
import {inputRole,isDesignParameter} from './design-inputs.js';
export {inputRole,roleLabels,isPolicyInput,groupDesignInputs} from './design-inputs.js';
const canonical=value=>Array.isArray(value)?'['+value.map(canonical).join(',')+']':value&&typeof value==='object'?'{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}':JSON.stringify(value);
const digest=value=>{
  const source=canonical(value);let n=2166136261;
  for(let i=0;i<source.length;i++){n^=source.charCodeAt(i);n=Math.imul(n,16777619);}
  return (n>>>0).toString(16).padStart(8,'0').toUpperCase();
};
// Engines can differ in the final bits of derived geometry. Quantize only
// the descriptive fingerprint. Explicit inputs and installed cuts stay exact.
// The nested physicalId also hashes unrounded coordinates, so use its full
// underlying geometry here instead. This never changes the simulation record.
function vehicleDigest({inputs,physicalArchitecture,...properties}){
  const {physicalId,...geometry}=physicalArchitecture||{};
  const portable=value=>{
    if(typeof value==='number'&&Number.isFinite(value))return Math.round(value*1e9)/1e9;
    if(Array.isArray(value))return value.map(portable);
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,v])=>[key,portable(v)]));
    return value;
  };
  return digest({inputs,...portable({...properties,physicalArchitecture:physicalArchitecture?geometry:null})});
}
export function designIdentity(h){
  const split={hardware:{},mission:{},operations:{},assumption:{},policy:{}};
  for(const [key,value] of Object.entries(h.input))if(isDesignParameter(key))split[inputRole(key)][key]=value;
  const integrity=configurationIntegrity(h);
  // Derived installation properties expose accidental mission-to-hardware
  // coupling even if an input was misclassified. They contain no workload rate.
  const installed={interfaceVersion:'ODC-ARCH-002 / model 22.0',physicalArchitecture:h.physicalArchitecture??null,energyInterfaces:h.energySystem?{electrical:h.energySystem.electrical,thermal:h.energySystem.thermal,coldControl:h.energySystem.coldControl}:null,computeInterfaces:h.serviceArchitecture?{trays:h.serviceArchitecture.compute.trayCount,extraHostModules:h.serviceArchitecture.compute.extraHostModules,hostRamGB:h.serviceArchitecture.compute.hostRamGB,fabric:h.serviceArchitecture.fabric}:null,inputs:split.hardware,topology:h.physicalArchitecture?.id??h.architectureFamilyId??'protected-core',trays:h.trays,chips:h.chips,memoryGB:h.memoryGB,storageTB:h.storageTB,solarM2:h.solarM2,radiatorM2:h.radiatorM2,batteryKWh:h.batteryKWh,propellantKg:h.propellantKg,bodyM:[h.bodyWidthM,h.bodyHeightM,h.bodyLengthM],basicDryKg:integrity.basicDryKg,
    tankVolumeL:h.tankVolumeL,tanks:h.propulsion?.tanks,engines:h.propulsion?.engines,
    cutInventoryId:h.installedHarnessAccounting?.cutInventoryId??null,
    massLedger:h.massLedger.filter(r=>r.group==='Hardware'||r.group==='Consumables').map(r=>({id:r.id,kg:r.kg}))};
  // Keep the joint mission ID for existing reports and saved scenarios.
  const mission={...split.mission,...split.operations};
  return {schema:'odc-design-contract/1',revision:designContractRevision,reference:referenceAssociation(h),vehicleId:'VEH-'+vehicleDigest(installed),missionId:'MIS-'+digest(mission),
    missionCaseId:'CASE-'+digest(split.mission),operationsId:'OPS-'+digest(split.operations),
    analysisId:'ANA-'+digest({assumption:split.assumption,policy:split.policy}),installed,integrity,
    mission,missionCase:split.mission,operations:split.operations,analysisBasis:split.assumption,controlledAllowances:split.policy};
}
export function classifyChanges(before,after){
  const out={hardware:[],mission:[],operations:[],assumption:[],policy:[]};
  for(const key of new Set([...Object.keys(before),...Object.keys(after)]))if(isDesignParameter(key)&&!Object.is(before[key],after[key]))out[inputRole(key)].push(key);
  return out;
}

// Verify quantities that can be reconciled without running a simulation or
// constructing the 3D scene. Resource margins and qualification are separate.
export function configurationIntegrity(h){
  const ledger=h.massLedger,issues=[],account=h.installedHarnessAccounting;
  const check=(label,a,b)=>{
    if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>1e-7)issues.push(label);
  };
  const total=group=>ledger.reduce((s,r)=>s+(r.group===group?r.kg:0),0);
  const basicDryKg=total('Hardware'),growth=total('Margin');
  if(new Set(ledger.map(r=>r.id)).size!==ledger.length)issues.push('Duplicate mass entry');
  if(ledger.some(r=>!Number.isFinite(r.kg)||r.kg<0))issues.push('Invalid mass entry');
  check('Growth allowance',growth,basicDryKg*h.input.structureMargin);
  check('Dry mass',h.dryKg,basicDryKg+growth);
  check('Loaded consumables',total('Consumables'),h.propellantKg+h.pressurantKg);
  check('Wet mass',h.wetKg,h.dryKg+total('Consumables'));
  check('Launch adapter',total('Launch only'),h.input.adapterKg);
  check('Launch stack',h.launchKg,h.wetKg+total('Launch only'));
  check('Mass ledger',h.launchKg,ledger.reduce((s,r)=>s+r.kg,0));
  check('Installed tray count',h.trays,h.rackLayout.installed);
  check('Compute inventory',h.trays,h.serviceArchitecture.compute.trayCount);
  if(h.physicalArchitecture?.surfaces){
    const area=type=>h.physicalArchitecture.surfaces.reduce((s,row)=>s+(row.type===type?row.areaM2:0),0);
    check('Photovoltaic area',area('pv'),h.solarM2);
    check('Radiator planform',area('rad'),h.radiatorM2);
  }
  const cableKg=ledger.find(r=>r.id==='cables')?.kg;
  check('Harness allocation',cableKg,h.energySystem.masses.harnessKg);
  const measured=account?.status==='installed-route-mass-adopted';
  if(account){
    const fabricKg=h.serviceArchitecture.fabric.cableMassKg;
    check('Electrical harness parent',account.parents['07.05'].allocatedKg,cableKg);
    check('Fabric cable parent',account.parents['01.04'].allocatedKg,fabricKg);
    check('Harness mass',account.totalMassKg,cableKg+fabricKg+(account.allocatedIntraArrayHarnessKg||0));
    if(measured)check('Installed cut inventory',account.externalPhysicalCutCount,h.input.installedHarnessTakeoff?.records?.length);
  }
  return {ok:issues.length===0,issues,basicDryKg,dryKg:h.dryKg,wetKg:h.wetKg,launchKg:h.launchKg,
    ledgerRows:ledger.length,harnessBasis:measured?'Installed route lengths':account?'Estimated route lengths':'Budget allocation',
    cutCount:account?.externalPhysicalCutCount??null,cableLengthM:account?.externalCableLengthM??account?.totalCableLengthM??null,
    allocatedCutCount:account?.allocatedIntraArrayConductorCount||0,allocatedLengthM:h.intraArrayHarnessAllocation?.totalConductorLengthM||0};
}
