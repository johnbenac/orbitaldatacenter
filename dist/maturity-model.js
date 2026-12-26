// Trace the existing PDR checks. The equations describe selected comparisons,
// never a second solver or a replacement for the individual check statuses.
const trace=(check,equation,inputs,fields,capability,file)=>({
 check,equation,inputs:inputs.split(' '),fields:fields.split(' '),capability,file:'pdr-'+file+'.js'
});
export const traces={
 conops:trace('conops-work-rate','Scheduled rate = active work units per second × compute duty',
  'aiPurpose duty serviceOffersPerHour missionYears serviceRoute','program comms payload power',
  'Customer acceptance requires end-to-end delivery and quality records over the mission.','service'),
 environment:trace('environment-driver-order','Activity range = upper F10.7 bound − lower F10.7 bound',
  'solarDriver f107Floor f107Ceiling ap altitudeKm missionYears','thermal solar',
  'The nominal cycle cannot establish a radiation dose, debris risk or statistical environment.','resources'),
 orbit:trace('orbit-perigee','Perigee altitude = (6,378.137 km + reference altitude) × (1 − eccentricity) − 6,378.137 km',
  'altitudeKm ecc inclinationDeg raanDeg epoch missionYears','program',
  'A propagated orbit still needs navigation errors, tracking coverage and disposal analysis.','flight'),
 compute:trace('compute-memory','Installed memory (GB) = installed trays × accelerators per tray × GB per accelerator',
  'compute trayCount chipsPerTray chipGB paramsB bits batch context','payload power bus',
  'A memory fit leaves measured workload throughput, device behavior in space and quality open.','service'),
 data:trace('data-allocation','Storage headroom (GB) = 1,000 × usable media (TB) − planned storage (GB)',
  'storage storageTB diskModuleTB diskRead diskWrite inputSpoolGB','payload bus',
  'Peak queues, loss and checkpoint custody require a time history of the selected workload.','service'),
 comm:trace('comm-mean-uplink','Mean uplink = direct duty × usable direct rate + relay duty × allocated relay rate',
  'communicationsPackage serviceRoute customerUplinkMbps commandKbps contactFraction relayUpMbps relayAvailability codingEff','comms',
  'Contact timing, provider access and link availability need route-specific evidence.','service'),
 power:trace('power-eol-margin','End-of-life margin (%) = 100 × (available source − source demand) / available source',
  'powerArchitecture solarM2 pvEfficiency pvRetention solarDelivery batteryKWh duty missionYears','solar power',
  'Eclipse energy, mode loads and voltage limits need time histories and hardware tests.','resources'),
 thermal:trace('thermal-hot-area','Area headroom = installed planform − required planform. Required planform uses net heat, blocked emission, net flux and the relief area.',
  'radiatorM2 radiatorDesignK junctionLimitK emissivity absorptivity emissivityRetention alphaGrowth thermalMode','thermal payload.location',
  'A hot sizing point cannot establish temperature excursions or qualify the installed heat path.','resources'),
 attitude:trace('attitude-mode-separation','Separation = lower bound on first flexible frequency / body control bandwidth',
  'cmgMomentumNms cmgTorqueNm dipoleAm2 solarM2 radiatorM2','appendages envelope deployment solar.wings',
  'The beam estimate needs measured modes and coupled control stability analysis.','flight'),
 prop:trace('prop-mission-stock','Usable stock = load × (1 − reserve fraction − residual fraction). Demand includes known maneuvers and available drag estimates.',
  'engine propellantKg reserveFraction residualFraction isp trimDv maneuverDv disposalMethod missionYears','propulsion',
  'Unknown drag can increase a lower bound. Dispersion, plume effects and pressure safety still need review.','flight'),
 mass:trace('mass-launch-allocation','Headroom = mission allocation − launch stack. Stack = wet spacecraft + adapter.',
  'launchAllowanceKg adapterKg structureMargin propellantKg trayCount solarM2 radiatorM2','mass core bus',
  'Item growth allowances and measured installed masses require independent reconciliation.','resources'),
 launch:trace('launch-deck','Deck clearance = (shorter body side − outer diameter) / 2 for rings, or 10% of the shorter side − half lug size for pads',
  'launcher adapterKg architectureFamily launchSite axialPaddingM','launch core',
  'Geometric clearance leaves coupled loads, separation and insertion dispersions open.','flight'),
 launcher:trace('launcher-allocation','Allocation headroom = entered mission allowance − stack mass',
  'launcher launchAllowanceKg fairingM fairingLengthM radialPaddingM axialPaddingM altitudeKm inclinationDeg','launch mass envelope',
  'Only a mission-specific launch performance assessment and interface agreement can confirm accommodation.','flight'),
 mechanical:trace('mechanical-radial','Radial clearance (mm) = 1,000 × minimum signed stowed radial clearance (m) after motion allowance',
  'architectureFamily architectureSpanM architectureHeightM solarM2 radiatorM2 radialPaddingM fairingM','core envelope appendages deployment launch solar.wings',
  'Static fit needs continuous deployment checks, local structural analysis and mechanism tests.','resources'),
 avionics:trace('avionics-command-hold','Command hold (hours) = buffer (MB) × 8,000 / command rate (kbit/s) / 3,600',
  'commandKbps uplinkBufferMB hkPeriodS hkRecorderMB communicationsPackage','bus comms',
  'The queue budget assumes a constant command rate. Recovery and independent command paths need fault tests.','service'),
 software:trace('software-cpu','CPU headroom (%) = 100 × (available execution capacity − estimated use) / available execution capacity',
  'aiPurpose commandKbps hkPeriodS serviceRoute','bus',
  'Flight processor limits and concurrent task execution times are missing. Payload GPU capacity cannot supply them.','service')
};

export function relevantFields(id,reference){
 const groups=traces[id].fields;
 return (reference?.fieldEvidence||[]).filter(f=>groups.some(k=>f.id===k||f.id.startsWith(k+'.')));
}

// Keep the PDR population intact. Supplementary findings have a different
// denominator, and several screens cover the same physical constraint.
export function assessmentAxes(report){
 const {meets,shortfall,unassessed,not_applicable}=report.counts;
 const a=report.applicability;
 return {
  numerical:{status:report.numericalStatus,meets,shortfall,unassessed,excluded:not_applicable},
  applicability:{status:a.status,...a.counts},
  verification:{status:report.evidenceStatus,acceptance:report.evidence.independentAcceptance,
   pending:report.reviewActions.filter(row=>row.status==='open').length},
  related:report.findings?.length||0
 };
}

export function matchesFinding(report,filter){
 const {numerical:n,applicability:a,related}=assessmentAxes(report);
 return filter==='all'||filter==='shortfall'&&n.shortfall>0||filter==='outside'&&a.outside>0||
  filter==='missing'&&(n.unassessed>0||a.unassessed>0)||filter==='related'&&related>0;
}

// Whole records are shared between missions and architectures. Expand only
// the small evidence dataset, never the physical assemblies or replay histories.
export function unpackStudies(pack){
 if(pack.schema!=='odc-maturity/1')throw Error('Unsupported evidence format');
 const row=i=>{if(!pack.rows[i])throw Error('Missing evidence record');return pack.rows[i]};
 return pack.studies.map(s=>({...s,domains:s.domains.map(r=>({...r,
  checks:r.checks.map(row),design:r.design.map(row),reviewActions:r.reviewActions.map(row),
  limitations:r.limitations.map(row),applicability:{...r.applicability,checks:r.applicability.checks.map(row)}
 }))}));
}
