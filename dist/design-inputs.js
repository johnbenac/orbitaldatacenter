// Shared by sizing, routing and the configuration inspector. Keep this module
// free of imports so no model needs to initialize the presentation layer.
const words=value=>new Set(value.trim().split(/\s+/));
const hardware=words(`communicationsPackage architectureFamily architectureSpanM architectureHeightM heatPumpCOP heatPumpColdK heatPumpHotK heatPumpColdCapacityKW heatPumpMassKg passiveTransportKWK passiveTransportCapacityKW passiveBusConductanceKWK powerArchitecture solarWingAspect radiatorPanelsPerBank compute storage battery pv coating engine trayCount solarM2 radiatorM2 batteryKWh storageTB propellantKg hostCores fabricGbps cmgMomentumNms cmgTorqueNm dipoleAm2 kaDishM opticalApertureM opticalTxW linkCapMbps uplinkBufferMB hkRecorderMB trayKw trayIdleKw chipsPerTray chipTF chipGB chipBW trayKg diskModuleTB diskModuleKg diskWrite diskRead diskWatts dwpd diskReserve pvEfficiency solarDelivery pvRetention batteryRetention packWhKg packWhL pvKgM2 chargeEff dischargeEff chargeC dischargeC socMin socMax emissivity absorptivity emissivityRetention alphaGrowth thermalResistanceKPerKw radiatorDesignK radKgM2 skinKgM2 blanketKgM2 blanketEffectiveEpsilon blanketOuterEpsilon blanketOuterAlpha penetrationWK isp thrustN fuelDensity oxidizerDensity mixtureRatio residualFraction tankFill shieldKgM2 adapterKg cd cpOffsetM packHeatKJkgK packCouplingWKkg opticalJitterUrad`);
const operations=words('duty idleComputePolicy pumpStandbyPolicy thermalMode attitude rollDeg pitchDeg yawDeg solarTiltDeg targetSOC link elevationDeg disposalMethod serviceRoute checkpointIntervalH');
const mission=words(`referenceMissionCase aiPurpose workload kvKB launcher network launchSite epoch altitudeKm ecc inclinationDeg raanDeg argPeriDeg meanAnomalyDeg missionYears yearsSupply launchAllowanceKg referenceKg requiredTps requiredLineMbps solarDriver solarCyclePhase ap f107Floor f107Ceiling appliedHeatKw initialCoreK initialBatteryK launchBoundaryK socInitial contactFraction codingEff trimDv maneuverDv disposalDv graveyardAltitudeKm disposalTargetPerigeeKm targetLatDeg targetLonDeg targetToleranceKm targetSearchHours fairingM fairingLengthM paramsB bits context batch promptTokens outputTokens latencyTargetS bytesPerToken bulkMbps initialQueueGB retainedGB commandKbps hkPeriodS voiceAudioKbps voiceTurnSeconds batchInputMB batchResultMB agentFanout agentMessageKB toolsPerTask toolCpuSeconds toolIOMB trainingStateBytes trainableFraction activationFraction pretrainParamsB activeParamFraction trainingTokensB fineTuneTokensM trainingStepTokens artifactReturnHours trainingBudgetDays datasetGB artifactBits customerUplinkMbps initialInputGB inputSpoolGB serviceOffersPerHour serviceConcurrency serviceDeadlineS ttftTargetS streamGapTargetS targetStreamTps liveQualityFraction voiceFirstAudioTargetS voiceInterruptionTargetS audioChunkMs vadEndpointMs voicePlaybackBufferMs batchResultSwing batchQualityFraction agentVerifyFraction agentSerialSteps earthToolFraction toolRttS humanSteeringS validationTarget baseCompatible artifactKind checkpointBytesPerParam corpusTokenBytes relayUpMbps relayDownMbps relayAvailability relayCycleS relayHandoverS relayRttMs groundEdgeMs earthITKw earthUsefulPerHour earthPUE earthQualityFraction earthDeadlineFraction earthEnergyPrice spaceEnergyPrice`);
const policy=words('structureMargin reserveFraction radialPaddingM axialPaddingM');
export const roleLabels=Object.freeze({hardware:'Installed design',mission:'Mission case',operations:'Operating policy',assumption:'Analysis basis',policy:'Controlled allowance'});
export function inputRole(key){
  if(operations.has(key))return 'operations';
  if(policy.has(key))return 'policy';
  if(hardware.has(key)||/^(junction|coldPlate|coolant|radiator|battery|enclosure)(Op|Surv|Survival)|^junctionLimitK$/.test(key))return 'hardware';
  return mission.has(key)?'mission':'assumption';
}
export const isPolicyInput=key=>policy.has(key);
export function groupDesignInputs(keys){
  const groups={mission:[],operations:[],hardware:[],assumption:[],policy:[]};
  for(const key of keys)groups[inputRole(key)].push(key);
  return groups;
}

export const isDesignParameter=key=>!['referenceCenterId','referenceCenterRevision','installedHarnessTakeoff'].includes(key);
export function installedInputs(input){
  return Object.fromEntries(Object.entries(input).filter(([key])=>inputRole(key)==='hardware'));
}
