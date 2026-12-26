# Engine interface

**Workbench/model 21.0 · Mission Baseline ODC-MB-001 Rev B · architecture ODC-01 Rev I.** This is a configurable preliminary-design model. Numerical capability, domain-specific study/interface applicability, and evidence/independent acceptance are separate outputs.

`import {createSimulation} from './model.js'`; `createSimulation(design)` memoizes by object identity and returns `{at(t),window(start,duration,count=180),events(start,duration),mission(count=90),daySummary(start),modelNotes}`. Window and mission return arrays of flat numeric states, events arrays of `{id,type,label,start,end,station?}`. `at(t)` seconds since model epoch returns flat unit-suffixed state. Core fields `t, altitudeKm, orbitNumber, betaDeg, eclipse, station, stationECI, positionECI, velocityECI, sunECI, deployment, dishAzDeg, dishElDeg, windowAgeYears, solarKW, loadKW, batteryKWh, socPct, junctionK, radiatorK, queueGB, deliveredGB, goodputMbps, lineMbps, uplinkMbps, terminalKW, cmgKW, momentumNms, torqueNm, dragN, propellantKg, burn, desat, tokensPerSec, activeFraction`. ECI positions/velocities km and km/s. `station` is a name or null; `stationECI` is km or null. Extra fields documented by source. Times default to seconds, all GB/TB decimal. Detailed contact events are `type:'contact'`. Events predictably clipped at requested range only in display, stored start/end times ideally span the physical episode. `mission` is a representative-day reduced-order sweep with periodic checkpoint state, indicated in the output; detailed nearby windows integrate operational states. Model notes enumerate resolution and boundaries.
createSimulation takes sized hardware h from sizeDesign; also accepts flat input via sizeDesign. API extra keys include perigeeKm,apogeeKm,periodSec,rangeKm,elevationDeg,stationLatDeg,stationLonDeg,earthRotationRad,shadowSeconds (daySummary),generationKW (=solarKW),itKW,storageKW,pumpKW,chargeKW,dischargeKW,unmetKW,curtailedKW,batteryK,availableKWh,coolantK,coldPlateK,grossEmissionKW,absorbedKW,netRejectionKW,thermalMarginK,unloadTorqueNm,torqueXNm,torqueYNm,torqueZNm,magFieldUT,pointingErrorDeg,ramAreaM2,densityKgM3,dragImpulseNs,propellantUsedKg,fuelKg,oxidizerKg,tankFillPct,deliveredGB,uploadedGB,generatedGB,droppedGB,freeTB,prefillPerSec,perUserTps,goodputMbps,lineMbps,contact (boolean),groundLink ('Ka','Optical','S-band',null). modelNotes array of strings. daySummary returns {minSocPct,maxJunctionK,shadowSeconds,contactSeconds,contactCount,eclipseCount,deliveredGB,generatedGB,uploadedGB,peakQueueGB,maxLoadKW,unmetKWh,propellantUsedKg,...}. mission returns array with typical states plus minSocPct,maxJunctionK,peakQueueGB sampled in each representative day, and coarse projection flag.

Chronological verification is available as `await sim.runAudit(({days,totalDays})=>updateProgress(), {signal})`. Its result includes `annual`, `energyKWh`, `eventTotals`, `dayStats`, first operational crossing with slacks, `finalState` and whole-mission extrema. The same sim adopts the resulting daily checkpoints. The solar weather driver accepts `nominal` or `observed`; the latter replays monthly 2009–2019 NRC Canada F10.7 values via NOAA PSL, with monthly interpolation used as the daily proxy and neighboring months as the 81-day proxy. ECSS-E-ST-10-04C Rev.1 Table G-4 supplies the JB-2006 density envelope. Projected states use 90-day representative quadrature with a one-day fast-state spinup and continuous integration across each selected window. All reported lifetime totals preserve cumulative counters; `dayGeneratedGB`, `dayDeliveredGB` etc are named separately. `slewFraction`, `slewTorqueNm`, `slewMomentumNms`, `ramBody` and `orbitLost` are available on live snapshots.

`silhouette.js` builds the projected convex hull of the instrument bus and four wing and two radiator rectangles. It splits the integration line at every projected vertex and edge intersection, unions covered intervals, and tabulates directional samples at 5° for fast repeated evaluations. Partial deployment blends stowed and deployed reference areas. The pressure-center lever remains an editable assumption. Thermal integration carries separate battery, equipment/fluid-loop and radiator stores, with algebraic local junction/cold-plate temperatures and an exterior enclosure equilibrium. RF, clear-sky optical and orbit propagation use the simplifying assumptions enumerated in `modelNotes`.

`textGeneratedGB`, `textDeliveredGB`, `textDroppedGB`, `textQueueGB`, `bulkQueueGB`, `bulkDeliveredGB`, `tokensDelivered`, `textGoodputMbps` and `bulkGoodputMbps` separate generated output text from initial backlog and bulk files. Text has first access to recorder writes and downlink slots. `commandDemandKbps`, `commandGoodputKbps`, `uplinkQueueMB`, `uplinkGeneratedMB`, `uplinkDroppedMB`, and `uploadedGB` track ground command generation, finite buffering and actual packet reception through a separately acquired S-band channel. `daySummary` and chronological annual rows include `tokensDelivered`, `textGeneratedGB`, `textDeliveredGB`, `textDroppedGB`, `bulkDeliveredGB`, `commandDroppedMB`, and `uploadedGB` for the interval. Mission plot samples retain cumulative values and use the `day` prefix for daily deltas. The interactive control set configures a fixed mission-wide operating policy.

## Installed configuration and mission separation

[`design-inputs.js`](dist/design-inputs.js) separates installed hardware, mission cases, operating policies, analysis assumptions and controlled allowances. In [`design-contract.js`](dist/design-contract.js), `designIdentity(h)` reports `vehicleId`, `missionCaseId`, `operationsId` and `analysisId`. The combined `missionId` remains available to existing consumers. The vehicle record includes physical equipment quantities, geometry, the dry ledger, installed electrical/thermal interfaces and the fabric installation. Orbit, duration, workload, duty, service targets and route allocations evaluate that installation. They do not refill tanks, add converters, change pipe bores, increase fabric ports or expand a radiator. An explicit hardware input or accepted sizing proposal creates a revised installed configuration. Launch-only adapter accounting remains distinct from separated spacecraft mass.

Construction uses the neutral panel position (0°) and the nominal 15% growth allowance for the installation alignment datum. Commands still move the articulated panels in flight. Changing an analysis allowance updates the budget without moving installed hardware. The Configuration panel compares the current case with its source study and reconciles the ledger, equipment, surface areas and harness inventory. A balanced ledger does not establish route clearance or qualification.

The vehicle ID uses nine decimal places for derived geometry, other calculated quantities and estimated cut lengths so that floating-point noise across browsers does not change the identifier. It uses the geometry itself in place of its internal unrounded checksum. Explicit hardware inputs and installed lengths retain their original precision. This rule applies only to identification. All calculations, exports of physical quantities and route admission checks keep their existing precision.

Cable lengths belong to the saved installation. The vehicle record distinguishes individual cuts even when their total mass is unchanged. A matching legacy takeoff can migrate using the exact original key. An incompatible or incomplete takeoff cannot replace a valid installation. The inspector distinguishes native route lengths, estimated lengths and allocated mass. Run `node configuration-integrity-checks.mjs` and `node configuration-inspector-checks.mjs` for the six-reference regression and presentation checks.

The sized hardware record carries four shared design products:

| Record | Definition and consumers |
| --- | --- |
| `h.architecture` | Selected central-core design and matched compact-backbone/local-radiator candidates from `architecture-trades.js`. Alternative mass and packaging estimates retain the common mission/resource boundary; they do not replace the operational geometry. |
| `h.applicability` | Controlled hardware, mission-life and model limits. `inside`, `outside` and `unassessed` bounds describe applicability, not qualification. |
| `h.energySystem` | Installed source conversion, voltage/current paths, routed harnesses, hydraulic loop, finite cold-control equipment and their mass/power allocations. |
| `h.serviceArchitecture` | Repeated compute/host units, local memory placement, finite fabric, terminal/gateway interface, Earth-service route and assurance provisions. |

The controlled comparison mission is 550 km circular, 53° inclination and five years, with no continuous-sunlight credit. `seasonalIllumination(h)` samples 25 dates in the first and last mission year using the existing Sun/J₂ geometry. The zero-beta circular eclipse remains the conservative energy-sizing bound. Seasonal samples do not silently reduce installed battery or array requirements, and eccentric-orbit results retain their approximation status. The selected architecture has narrower scale limits than some optional component families; choosing a higher-voltage family does not remove the separate appendage, core, tray or life boundaries.

## Electrical and hydraulic interfaces

[`energy-system.js`](dist/energy-system.js) derives hardware from installed capacities and geometry. Counts stop at the selected family's limits; excess requested capability remains a shortfall. The two selectable electrical families are project allocations:

| Interface | `reference120` | `highPower400` |
| --- | --- | --- |
| Regulated primary bus | 120 V | 400 V |
| Conversion-module class | 3 kW | 12 kW |
| Payload / flight-service rails | 48 V / 28 V | 48 V / 28 V |
| Electronics study limit | 80 kW | 320 kW |
| Evidence boundary | Public 120/28 V modular power precedent; ODC counts, 48 V adaptation and ratings need application evidence | Development architecture requiring its own hardware, insulation, plasma/arcing, EMC and qualification evidence |

The [Crisa GHPS source](https://www.crisa.airbus.com/sites/g/files/jlcbta176/files/2024-10/V3.%200278_24_18_GHPS%20Unit_Datasheet_4-.Airbus%20Crisa.pdf) documents a 120/28 V, 3 kW modular architecture and a 30 kW unit example. It does not supply the workbench's 80/320 kW family limits or 400 V qualification. [Crisa's PCDU overview](https://www.crisa.airbus.com/en/airbus-crisas-solutions/power-electronics/power-management-and-distribution-pcdus) distinguishes MPPT and direct-energy-transfer architectures. ODC selects MPPT; the choice and all application differences are recorded in `energySources`.

`energySolarDelivery(h,inputKW)` caps source input at installed MPPT capacity, applies source-harness loss and conversion efficiency, and returns bus delivery, component losses and curtailment. `solarDelivery` includes active-cell packing and array mismatch only. `energyRuntime(h,...)` separately calculates 48 V payload conversion, 28 V service conversion, quiescent demand, routed load-harness loss and primary-harness loss. Current follows actual branch power and voltage. Harness sizing uses installed route length, finite conductor sizes, a project current-density allocation and voltage-drop screen. These loss terms feed the bus and heat ledgers once. Battery charge/discharge limits are bounded by both the existing pack C-rate and installed bidirectional conversion; `chargeEff`/`dischargeEff` already include that battery path.

The selected thermal architecture is pressurized liquid ammonia with one common pump station, a duty/cold-standby pump pair, two isolatable parallel radiator branches and an accumulator. It is not a pair of independent redundant loops. Hardware mass separates line metal, fittings, pumps, accumulator and fluid from radiator metal and tray cold plates already carried elsewhere. Darcy–Weisbach and minor losses, parallel cold plates/radiator passages and a finite pump curve determine the operating point. Flow velocity, differential/absolute pressure, expansion volume and family bore/pump limits remain explicit screens. Pump curves and constant fluid properties are project estimates. The implemented property span is 260–315 K; pressure and vapor-pressure checks do not substitute for a correlated property model or material/seal qualification. The source register identifies the [NASA ISS thermal-control precedent](https://www.nasa.gov/pdf/473486main_iss_atcs_overview.pdf) and [NIST ammonia phase data](https://webbook.nist.gov/cgi/cbook.cgi?ID=C7664417&Mask=4), together with their application limits.

## Compute, service route and checkpoint custody

[`service-architecture.js`](dist/service-architecture.js) defines a repeated tray with included host resources, local accelerator memory, a 48 V branch, cold-plate interface and an inter-tray port. Complete terrestrial server references retain their included hosts/NICs once. Extra host modules, external switch hardware, cable and controller mass/power are added only in their separate boundaries. A contiguous replica placement or balanced training shard map tests local device memory and the occupied device count; aggregate memory alone does not prove that a real application supports that partition.

`fabricGbps` is requested useful per-tray worker bandwidth. The hardware model chooses 25/50/100/200/400 Gbit/s physical ports with an 80% usable allocation. Single-stage or bounded leaf–spine topology determines switch/port counts, bisection and routing support. Rates are capped at installed useful capacity, including finite storage-controller interfaces. A request above the maximum remains visible. The 80% factor is a protocol/payload allocation; it is not a NASA resource margin. Source device performance does not qualify flight packaging, radiation response or measured application collectives.

The selected optical modem has a 2 Gbit/s line-rate allocation and at most 1,600 Mbit/s of customer service per direction. Requested relay up/down rates are project service assumptions capped by that interface and the gateway. The relay blackout is `max(relayHandoverS, 35 s)` in each allocated cycle. One installed terminal cannot acquire two independently pointed peers simultaneously, so the model grants no make-before-break service. Hybrid operation uses an acquired direct link during appropriate relay outages. A periodic relay schedule has no receiver ephemeris or guaranteed provider access. Direct optical capacity is a clear-sky calculation; site weather and diversity require separate evidence. Independent S-band command/housekeeping stays outside payload load shedding and customer-data custody.

Training reserves `2 × restartGB` for A/B checkpoints. [`checkpointWriteStep`](dist/data-custody.js) retains the complete slot while the alternate slot is pending. New save requests start only when no prior package is in progress; requests arriving during a write are deferred. The write consumes the installed storage capacity left after incoming customer data. Final-artifact serialization uses the remaining write capacity after checkpoint traffic. A recovery point commits atomically in the model only when the whole pending package has drained. A partial write neither advances `lastCompleteUnits` nor replaces the previous complete slot.

Snapshot fields distinguish cumulative write traffic, bytes still pending, completed saves and the latest committed work: `aiCheckpointWriteGB`, `aiCheckpointPendingGB`, `aiCheckpointCommits`, `aiCheckpointCompleteUnits`, `aiCheckpointDeferred` and `aiCheckpointCommitS`. `aiCheckpointCustodyProjected` marks reduced-order custody estimates. Detailed/chronological integration retains discrete pending-write and commit behavior; a representative-day extrapolation is not a reconstructed commit timeline. This is a nominal storage-custody state machine. Checksums, authenticated software recovery, radiation behavior and interruption recovery are verification requirements, not simulated failure events.

## Guided flight and disposal

`sim.story(id)` returns one lazy chapter with its stable event ID, start, end, and preferred instant. `sim.story()` returns the ordered ten chapters. The first sixty days are integrated chronologically. A subsequent representative-day preview positions later events. A completed mission audit supplies chronological checkpoints for all dates. Short missions can lack a particular operational event. Such a chapter returns its searched interval and reason. Prelaunch integration runs at MET −3600 to −600 seconds, followed by the pad until liftoff. The selected vehicle’s geographic pad rotates with Earth. A spherical direct-ascent screen uses the launch UTC, pad latitude, longitude and requested inclination to compute the candidate insertion plane, heading and insertion state. The kinematic loft reaches that state at MET 540 s. The selected carrier then determines payload release. Conventional carriers release at insertion. The Starship cargo study opens its retained door at MET 540 s, releases at 575 s and clears the spacecraft by 635 s. Release transfers pointing authority to the spacecraft and removes the launch adapter from its mass properties. The launch workspace reports position and plane mismatches for an independently specified orbit. The launch-site change review can adopt site-compatible target angles. Exact imported design angles remain reviewable. The path omits range-safety corridors, doglegs and vehicle trajectory optimization.

The mission chooses `disposalMethod` in the initial design. `sim.disposal()` and `audit.terminal` return the selected route, achieved outcome, actual burns, fuel used, elapsed times, and Earth-fixed ground track. `start` marks first ignition, `cutoff` marks last engine cutoff, and `end` marks surface impact or arrival at the raised orbit. Trapped residuals remain unavailable. Routine reboost protects the selected terminal allocation and the separate maneuver reserve. Failed candidate maneuvers inhibit ignition.

**Raised circular orbit.** Finite prograde thrust near the original perigee raises apogee. A second finite prograde burn is centered on transfer apogee and stops at the desired semimajor axis. The local trial requires both final apsides to lie within 5 km of the target. `burns` contains start/end, role, propellant and delivered Δv for each burn. `finalPerigeeKm` and `finalApogeeKm` are achieved radii minus Earth radius. The vehicle remains in orbit. Orbital lifetime, reentry safety and regulatory compliance are outside this route calculation.

**Targeted reentry.** The default design aims at the fixed South Pacific coordinate 48.9° S, 123.4° W. The solver screens ignition opportunities within the specified final search hours and the last 18% of the mission, estimating the impact phase with two nominal trajectory propagations and searching each intervening ground track. The scheduling estimate includes 65% of initial propellant. The final burn uses actual remaining inventory, finite retrograde thrust and osculating-perigee cutoff. Coordinates outside the orbital latitude envelope are infeasible. A closest executable trajectory can explicitly miss the requested target radius. `targetMet` describes its nominal impact relative to that radius.

**Conditional surface ellipse.** At the descending 120 km interface, `entry`, the spacecraft hardware model stops. A nonlifting, nonablating surviving reference body continues to the spherical surface under central gravity and aerodynamic drag. Relative velocity subtracts the co-rotating atmosphere. The 1976 U.S. Standard Atmosphere geometric-height density samples are log interpolated from sea level to 120 km. The editable ballistic coefficient sets drag. Independent perturbations in entry speed, heading, density scale and ballistic coefficient are propagated to surface. Their symmetric differences supply an east/north covariance matrix in km². Its eigenvalues times −2 ln(0.05) set the squared 95% Gaussian semiaxes. Bearing is clockwise from true north. The ellipse is conditional on survival and the stated uncertainty model. It is distinct from spacecraft-fragment dispersion, a predicted safe zone or a casualty assessment. `entryPoint`, `impact`, `targetErrorKm`, `footprint` and `groundTrack` are available for maps and PDR. After termination, inventories hold the last modeled spacecraft values. `payloadServiceSeconds` and `activeComputeSeconds` in the audit count actual service and processing intervals independently of the terminal trajectory.

The enclosure exchanges heat with the equipment/fluid-loop store through the blanket and modeled seam conductance. The exterior radiative equilibrium receives directional direct light, albedo and Earth IR, averaged over the six bus sides. `enclosureLeakKW` is positive outward. `energyKWh.enclosureOutward` integrates this signed flux. The inner skin, participating frame and installed equipment contribute to `loopCapacityKJK`. `thermalCapacityKJK` reports the combined loop/equipment and radiator capacities; the battery retains its own capacity.

## Thermal state, limits and evidence

`thermal-limits.js` specifies independent operating and survival limits for six modeled nodes. `thermalNodes` maps each component to its temperature and the four scalar design keys. Bounds are assumed engineering requirements and serialize with the design. The survival interval encloses the operating interval. Changes to requirements leave the installed-hardware temperature solution unchanged.

`s.thermalQualification` contains the actual temperature, current component state, activity, applicable band, signed nearest-bound margin and classification. Powered idle and powered computing both use operating limits. The two coolant-side nodes use delivered pump power. An exposed radiator continues in service during eclipse and after a workload stops. Outer insulation switches from a prescribed launch boundary to exposed passive service at separation. Pack activity follows actual charge/discharge power above 1 W. The preflight payload is on ground hold. No observations are accrued after the final propagated state. Separate controls can power-down idle processors, stop a following coolant pump and prescribe the initial core, battery, and launch boundary temperatures.

[`stepThermalNetwork`](dist/thermal-network.js) advances **three finite stores**: the battery, the equipment/fluid loop and the radiator. In the inventory, `packK` is battery temperature, `loopK` is the equipment/mean-fluid temperature, and `heat` is radiator temperature. Snapshots expose these as `batteryK`, `loopK` and `radiatorK`. The loop receives served equipment dissipation, assigned electrical/source-conversion heat and loop cold-control heat. The radiator receives absorbed environmental heat and its heater. Battery conversion loss and its heater enter the battery. The independently applied-heat experiment replaces equipment dissipation while retaining finite heaters, source-conversion effects and battery loss.

The backward-Euler balance uses updated temperatures in both exchange terms and the radiator's fourth-power emission. In kW, seconds and kJ/K, its structure is:

$$
\begin{aligned}
C_\ell\frac{T_\ell^+-T_\ell}{\Delta t}
 &= Q_\ell-Q_{\rm enclosure}+G_b(T_b^+-T_\ell^+)-G_r(T_\ell^+-T_r^+),\\
C_r\frac{T_r^+-T_r}{\Delta t}
 &= Q_r+G_r(T_\ell^+-T_r^+)-k(T_r^+)^4,\\
C_b\frac{T_b^+-T_b}{\Delta t}
 &= Q_b-G_b(T_b^+-T_\ell^+).
\end{aligned}
$$

Here `k` includes the current emitting geometry, coating and space-view terms. A scalar implicit solve resolves radiation after eliminating the linear coupled temperatures. Internal exchanges cancel when the three equations are summed. `thermalResidualKW` reports the discrete energy-balance residual, and `loopToRadiatorKW` reports the actual signed exchange.

The installed battery, loop and radiator heaters have finite ratings and separate thermostat/PWM allocations. Their electrical draw is charged to the power system and their delivered heat goes to the corresponding store. Cold bypass/mixing changes `G_r`, using the allocated loop temperature band, delivered pump support and admitted/deployed radiator branch fraction. It does **not** change physical radiator area, coating properties or absorbed environmental flux. A cold radiator can therefore continue to cool radiatively while the warm loop is bypassed. Inadequate heater power, flow or pressure capacity remains a shortfall; the model adds no unlimited survival power.

`energyTemperatureLadder(h,...)` derives local reported temperatures from the mean loop state and physical transport quantities. With heat transport `Q` in kW, flow `mDot` in kg/s and fluid heat capacity `cp` in J/(kg·K), the fluid rise is `1000 × Q / (mDot × cp)`. Supply and return are placed symmetrically about the mean loop temperature. Per-tray IT power then raises the cold plate above the return fluid through the allocated cold-plate/fluid resistance, and raises the junction above the cold plate through `thermalResistanceKPerKw`. That input is specifically the **per-tray junction-to-cold-plate** resistance. There is no 0.35/0.65 division of a single junction-to-radiator drop. `coolantK` is the modeled return-side value; `loopK` is the mean finite-store value.

Finite temperatures produced by a numerical guard do not establish valid heat transport. `thermalTransportApplicable`, `fluidPropertyInRange`, `liquidPressureMarginPa` and `freezeSeparationK` expose flow, constant-property, liquid-pressure and freezing boundaries. Six component review temperatures are derived from the three integrated stores and the local/enclosure relationships. They are not six independently integrated thermal masses. Temperature requirements are evaluated after the physical temperature solution; a changed allowable does not make hardware run warmer or cooler.

`sim.thermalWindow(start, span)` integrates a selected interval of up to 31 days from the existing trajectory checkpoints. Its rows report the node/state duration in seconds, Tmin and Tmax and their MET, separate hot/cold event counts, seconds and first/last crossings. Its `excursions` lists individual intervals. The model estimates crossing times by linear interpolation of one-sided integration-interval temperatures. Changes of operating state, illumination or workload can produce one-sided extrema. The detailed frame length is at most 60 s. Windows after day 60 use the representative-day initial inventory until a chronological audit is available.

`audit.thermal` has the same summary rows across the integrated mission from liftoff through actual termination. Annual bins also carry thermal rows. Daily records retain the first thermal violation. The legacy field name `thermalQualifiedUntilS` means elapsed time to the first modeled thermal excursion, or the full modeled coverage when none occurred. It is not a hardware-qualification result. `physicalLifetimeSeconds` also considers the other simulated operational constraints and is capped at modeled hardware coverage. A later disposal outcome remains in `firstCrossing` as a separate mission-outcome record; it cannot extend hardware lifetime or become the binding label for an earlier hardware-coverage boundary. The analytic sizing envelope separately evaluates a nominal design point. Supplier limits, uncertainty, test correlation and accepted qualification evidence remain separate PDR gates.

`deriveBound(summary,id,state,side,marginK)` returns the observed extremum and instant, state coverage, provenance, the unconstrained requirement and the proposed compatible threshold. For a minimum the required rating extends down from the observed cold case. For a maximum it extends up from the observed hot case. Neighboring bounds constrain the single solved parameter. Infeasible and unobserved targets have null proposed values. The calculation neither changes installed hardware nor establishes a manufacturer's qualification rating.

`node disposal-engine-test.mjs --five-year` requests the long chronological disposal regression. Results must be read with that run's installed ledger, mission inputs and model revision. Earlier 4.03 t mass and exact disposal-consumption, orbit or footprint examples belonged to an older model and are not current Rev I/model 21.0 reference results. Terminal-dynamics calculations can still be inspected when an equipment rating was exceeded earlier; that does not grant useful service or disposal acceptance to the preceding mission.

### Redwire engineering benchmark

Open `?reference=redwire` for a steady-state experiment independent of mission playback.
The [Redwire study](https://rdw.com/wp-content/uploads/2026/05/RDW26-053-ODC-Power-Thermal-Study-White-Paper-R11-Digital.pdf#page=10)
reports maximum compute-module interface temperatures of 48 °C at 8 kW and 66 °C at
10 kW on printed page 9. These maxima are comparison outputs only. The 10 kW point
does not increase the installed electrical allocation.

`passive-panel.js` balances heat in square finite volumes in kelvins and watts. A 1 m
spreader feeds capped radial paths on a 3.25 m two-sided radiator. Each path has a
pickup and a condenser. Distributed bonds conserve each bank's total conductance as
the grid changes. The local module contact drop is heat flux divided by areal
conductance. A separate service strap bypasses the payload pipes. At or above aggregate
pipe capacity the experiment withholds temperatures because the drop is indeterminate
at the cap or the energy balance is impossible above it.

`redwire-benchmark.js` retains the earlier uniform estimate alongside the spatial peak.
The nominal 12-path model predicts 54.7 and 75.1 °C. Redistributing the same capacity
and conductance over 24 paths puts both peaks below the reported values. Pipe layout,
contact properties, heat concentration, surface blockage and service routing remain
assumptions. The installation comparison changes credited area first, then IT load and
coating under the same environment. A separate daily orbit sweep compares the allocated
1,500 km orbit with two lower orbits. It does not predict transient temperatures.

Run `node redwire-benchmark-checks.mjs --all` for conservation, contact, outages,
grid refinement, shadow geometry and all six vehicle identities in both mission cases.
The benchmark's JSON download includes the last trial. Redwire review packets carry
the reference fields, installation comparison when applicable and a sensitivity CSV.
Trials leave sizing, simulation state, acceptance status and review baselines unchanged.

### Star Catcher self-powered engineering benchmark

Open `?reference=starcatcher` for an independent comparison at matched IT demand.
The [Star Catcher analytical study](https://www.star-catcher.com/news/the-orbital-data-center-power-problem-and-how-to-solve-it)
uses 250 kW and PUE 1.3, implying 192.31 kW of IT. Its approximate 100 to 150 °C lift
does not establish compressor performance or a qualified operating envelope.

`starcatcher-benchmark.js` solves three related questions separately.

1. What must the plant deliver? Calculate cooling COP as a fraction of reversible
   COP at the refrigerant temperatures. Iterate electrical losses with compressor work.
   All regulated bus demand except compressor work reaches the cold store. Rejection
   includes the work once. Compare the same calculation with passive transport and a
   5 K drop. Panel area uses net radiated flux per square metre of planform.
2. What would each option weigh? Size array, panel and eclipse storage on paper at the
   same load and orbit, accounting for charge and discharge losses. Include transport
   and its dedicated electrical feeds once. Divide the added non-panel mass by area
   saved to obtain the crossover panel density when the area saving is positive.
   The baseline assumes zero incremental passive transport mass. It retains one
   powered assembly even when the required work exceeds its rating. Negative margins
   indicate engineering work and preclude declaring the design feasible.
3. What does the installed equipment deliver? A two-store integration enforces drive,
   cooling, distribution and storage limits over one eclipse and recharge interval.
   The initial pack is full within its allowed range. Compressor trips interrupt lift.
   The integration stops if lift becomes nonpositive. Compare both energy residuals,
   final state of charge, temperatures and the unmet IT demand. The original mission
   playback keeps its installed constant-COP model and configuration identity.

The water cycle uses selected states from [NISTIR 5078, Table 1](https://www.nist.gov/system/files/documents/srd/NISTIR5078-Tab1.pdf).
The liquid transport calculation is a separate hydraulic sensitivity. The vehicle has
no selected charge, pressure-rated hardware or high-temperature qualification.

`starcatcher-audit.js` measures archived installation paths, independently sums circuit
cuts, mass and I²R, and checks rotary feeder mass and volume. Regenerate fixed inputs
with `node scripts/build-starcatcher-installation.mjs` after an intentional installation
change. The fast lane compares every saved field against a new reconstruction. The
browser computes each trial locally. The review packet uses the fixed reference and
includes the installation, assumptions, temperature sweep and time history.

Run `node starcatcher-benchmark-checks.mjs --all` for all six vehicles and both mission
cases, and `node pdr-export-checks.mjs star-catcher-self-powered` for archive verification.

### Orbital spacecraft revisions

Open `?reference=orbital` to assess the fixed June or September vehicle. Trials stay
local to this view. Neither selection changes the active mission. The JSON download
contains one revision, its reference values, the current trial and the limitations.
Each matching design review packet includes only its fixed revision, even when the
mission in the packet has edits. The Evolution comparison always uses the original
study allocations.

- The [June announcement](https://orbital.inc/press/orbital-100000-constellation.html)
  associates about 100 kW of solar generation with a roughly 100 m, two-tonne
  vehicle. `VEH-88B39F8F` uses a 35 kW IT load, 24 generic trays and one fabric
  switch. Three trays per server equivalent illustrate the eight-server description.
  At 5,125 kg wet this implementation misses the mass goal by 3,125 kg even though
  it matches the generation and span. The launch adapter is additional.
- The [September agreement](https://www.reflexaerospace.com/press-releases/orbital-selects-reflex-as-exclusive-satellite-platform-partner-space-data-center-constellation)
  describes a peak approaching 250 kW. Treat 250 as a test point. `VEH-BFE78069`
  allocates 128 trays, 17 switches, a 78% active schedule and a dedicated bus. Its
  25,445 kg wet mass and 351.7 m span are outputs of this study alone. The folded
  radiator misses the proxy fairing by 2.16 m radially and fails the passage check.

#### Power and heat

Each calculation reads a single schedule. The September cases put the peak at
the IT equipment, solve the IT share of a regulated load before recharge, or cap
the beginning-of-life array while leaving the installed IT request visible. Use
the same array degradation on a capped source. The common continuous-load sweep
shows the effects of pushing each installation beyond its rating. Its tray estimates
scale the original watts per tray. The losses still use the fixed conductors and
service loads. The resulting area estimates are preliminary sizing requirements.

In a circular 650 km orbit, assume normal solar incidence in sunlight. Compute
powered idle and peak demand separately with `energyRuntime`. Heaters are off
and the pump and control loads enter once. Add uniform recharge for eclipse draw
including both charge and discharge efficiencies. Check branch ratings at peak
and invert array I²R losses before the MPPT. `energySolarDelivery` clips the
available input to the installed converters. Neither a lighter load nor a lower
duty silently changes the installed connectors, pump, battery or radiator.

The larger of the two phase-mean heat rates sets the flow at 8 K rise. Include
MPPT heat and charging losses in sunlight and pack discharge losses in eclipse.
Keep array harness heat outside the coolant loop. Bound return temperature by
the ammonia property range, vapor pressure and component limits. Subtract half
the bulk rise and the film and bond drops before evaluating net radiation. Use
one sunlit side, absorbed albedo and Earth IR from the disk model, with one or
two emitting faces. Hold the film term constant and scale bond conductance with
area in the inverse radiator calculation. This is a hot operating screen. Cold
survival and thermal transients require separate analyses.

Two bisections answer different questions. For a fixed duty, find the highest
feasible IT peak up to the request. For a fixed peak, find the largest fraction
of rapid active intervals in both orbital phases. All instantaneous electrical
limits still apply. At 80° beta in year zero, September needs 6.09 kg/s at the
default 250 kW IT peak. The loop delivers 2.21 kg/s. Its heat and power ceiling
is 78.2 kW peak at 78% active, or 70.4 kW continuous. At 250 kW the calculated
13.3% duty upper bound presumes buffering. It cannot establish burst duration.
The 250 kW bus case yields about 231 kW of requested IT before cooling limits.

#### Physical evidence and reproduction

`scripts/build-orbital-study.mjs` reconstructs each installed graph, reconciles
equipment masses to the vehicle ledger and reads the native scene offline. The
June hook includes the controlled rack conductors. September stops at mounted
interfaces and receives no credit for those paths. Both screens compare cut length
to the maximum connector chord and test each plug stroke plus one bend radius
against foreign equipment boxes. These tests can reject a layout. They cannot
establish a complete cable route or approve a continuous sweep.

A 1 mm outward search, limited to 350 mm and the bus width, moves the deployment
controller and its connector datums together in the screening model. For June,
21 mm clears the 5 mm box review band. Both exits still intersect tray 19.
At 199 mm both lead envelopes clear with positive straight-chord allowance. The
controller, installed reference wiring and mass properties remain unchanged.
Confirm attachment, routes, access and inertia before adopting the trial.

The fluid survey runs at 17 deployment samples, including sequence boundaries,
before joint electrical and plumbing replanning. The existing 45-pose rigid-body
screen is separate. June retains nine local bend or tangent findings. September
retains twelve, including the second coolant loop. Deployed tube centerlines
include propulsion lines. Reconcile fittings, supports, bores and routed lengths
with the hydraulic and structural budgets before making a flight claim.

Run `node orbital-study-checks.mjs --native` to compare both complete extractions.
Regenerate with `node scripts/build-orbital-study.mjs` and then
`python3 scripts/package-opening.py` after intentional vehicle changes.
Use `node pdr-export-checks.mjs orbital-1-202606` and
`node pdr-export-checks.mjs orbital-1-202609` for the two packages. After building
the site, run `python3 scripts/check-orbital-ui.py` with Playwright and Chromium.

### Starcloud-3 mass and power trade

Open `?reference=starcloud` to inspect the fixed `VEH-00F09834` reference.
The [October tour](https://www.sourcery.vc/p/breaking-23b-starcloud-factory-tour)
provides the approximately 2 t, 235 kW and 2 × 25 packing goals. The
[manufacturer concept](https://www.starcloud.com/starcloud-3) describes a
2,000+ kg class flat vehicle with deployable cooling. Keep the earlier May case
separate. The comparison treats wet vehicle mass as the target and adds the
adapter only for launch. The company has not furnished a matching mass ledger,
electrical boundary, duty schedule or launch interface in those sources.

The model uses the workbench tray allocation, common ammonia pump, both radiator
branches and the original 400 V network. `energyRuntime` resolves branch losses
with heaters off and service demand including the pump, controls and terminals
once. `energySolarDelivery` clips sunlight at the MPPT limit. Solve the low-current
root of P − kP² = (bus + recharge) / efficiency to recover required array power.
Array conductors heat the wings. The difference between input and accepted power
is curtailment. Uniform charging replaces eclipse discharge every revolution.

- **Array** caps normal-incidence beginning-of-life generation at 235 kW and
  retains the original radiators. The user selects a separate IT goal.
- **Bus** solves for IT demand with total regulated loads at 235 kW.
- **Continuous IT** puts 235 kW through the payload branch.
- **Peak IT** converts powered idle and full endpoints separately. Their weighted
  average sets the heat and energy balances. Source and branch checks still see
  the peak. Fast cycling assumes thermal buffering and needs transient analysis.

Use the common panel normal at zero relative pitch. For an angle toward the
orbit plane, PV incidence is cos(tilt) and the largest absolute radial projection
is |cos(beta − tilt)|. The hot bound combines direct incidence, albedo at local
noon and the two-sided Earth disk integral. Hold the larger of sunlight and
eclipse heat against that environment. A one-face trial removes emission only.
This sizes a conservative hot point and cannot predict seasonal availability.

The allowed panel temperature subtracts half the actual fluid rise, the liquid
film drop and the area-scaled bond drop from the admissible return temperature.
The liquid pressure, property window and package limits all apply. A larger
allowed rise leaves pump flow fixed. The 8 K reference transfers 171.98 kW,
limiting continuous IT to 147.01 kW at 80° beta and beginning of life. A 235 kW
IT load would require 269.06 kW rejection and a 12.52 K rise.

The second calculation sizes **new** PV and radiator surfaces for the requested
load. It retains the conversion ratings, operating flow and reference loss model.
Each cell recomputes wet mass from both specific masses, remaining equipment,
battery, 15% dry growth and consumables. The retained case preserves the
reference remainder and pack. The other budgets are illustrative requirements.

| Other equipment budget | Dry equipment | Consumables | Battery |
|---|---:|---:|---:|
| 1,000 kg including growth | 800 kg | 80 kg | 300 Wh/kg |
| 600 kg including growth | 480 kg | 48 kg | 400 Wh/kg |

Size new packs for the larger of eclipse energy, discharge and recharge rates,
with a 10 kWh minimum. The 30° lightweight trial has 888.31 m² PV, 450.58 m²
radiator, 14 K allowed rise, 0.35 and 0.8 kg/m² and the 1,000 kg budget. It
requires a 91.7% reduction of other dry equipment and yields 1,810.42 kg wet.
The study has no evidence for that reduction. Green cells only establish
arithmetic compatibility. Propulsion, materials, routing, stiffness, lifetime
and launch acceptance require new designs and evidence.

The original deployment frames drive the diagram and the reconstructed
accordion conductors and constant-length U-hoses. Sample every stage boundary
and 1% interval. Translated lanes share the same fold. Use the extreme lanes and
mirrored hoses to bound radial reach at stow. This exposes service protrusions
outside the nominal folded box. The maximum feasible packed radiator gauge
gives each vehicle 1/50 of the entire historical cargo cylinder before taper or
other hardware. Non-nesting slabs at the installed gauge exceed that budget.
Sampled lengths and bend checks cannot establish full swept clearance.

A first-mode Rayleigh estimate uses the deployed reference mass distribution,
assumed effective locked-arm EI and harmonic forcing. The relay screen carries a
fraction of RMS tip slope into a pointing allocation. One of two allocated
[laser terminals](https://www.businesswire.com/news/home/20260526670395/en/Starcloud-to-Integrate-SpaceXs-Starlink-Mini-Lasers-Into-Its-Orbital-Data-Center-Constellation)
may acquire the next relay in advance. Range, jitter, gateway, handover and
reserved rates limit delivery. Receiver analysis and provider service remain open.

Regenerate with `node scripts/build-starcloud-study.mjs` and
`python3 scripts/package-opening.py`. Run `node starcloud-study-checks.mjs --all`,
`node pdr-export-checks.mjs starcloud-3` and `python3 scripts/check-starcloud-ui.py`
after building the site. The local JSON includes the selected trial. The PDR
archive preserves the fixed baseline and preset trials independently of edits.


### Starmind AI1 sustained capacity

Open `?reference=starmind` for the independent, fixed AI1 study. The
[SpaceX overview](https://www.spacex.com/spacexai/starmind) gives 175 kW average
and 250 kW peak. The August snapshot in the reference dossier supplies the array
and radiator fields. The [NVIDIA platform announcement](https://nvidianews.nvidia.com/news/nvidia-launches-vera-rubin-nvl72-space-computing-platform-in-partnership-with-spacex)
describes the 72 GPU and 36 CPU NVLink system. The installed 128 wired trays are
the project's generic proxy. No supplier rack dimensions, token rates, flight mass
or thermal qualification follow from this allocation.

`starmind-installation.js` joins each tray slot to its power cut, worker port and
leaf. It reconciles the assembly list and checks the endpoints of the shipped
capture. The 496 external cuts have 267 bounded searches and 17 clearance
findings. 112 also have a bend deficit. The 128 mounted feeds separately require
a withdrawal sequence. Both internal Loop 1 pipes exhausted their search. Hold
these paths open pending rerouting and retest. Preserve mass even when a path is
shorter or fails. The earlier H11 static collector review used another execution
stage. Its 109 unowned failures cannot be combined with the current counts.

The normalized inputs come from `node scripts/build-starmind-study.mjs`. The
interactive solver runs in the browser and the regression suite independently
rebuilds the input schedule. The generic mission model and identity remain intact.

- Solve the lower-current root of P = I(V − IR) including contact resistance for
  each 48 V tray, 48 V switch and operating 28 V drive. Two duty pumps share no
  flow with their spares. Compare running current with both the original four-way
  allocation and the contact rating. Keep aggregate service and primary losses
  on their own circuits. Rate the text workload separately from full switch load.
- Solve the pressure intersection on each independent loop and cap shaft demand
  at the available electrical input with the selected efficiency. The independent
  hydraulic check includes rotary losses and reproduces the installed operating point. Compare flow × cp × 8 K with
  panel rejection at a permissible return temperature. Derive the panel ceiling
  from the return limit less half the fluid rise and the finite conductance drop.
  Evaluate both 320 m² and 160 m² of emitting area. A trial change in panel area
  scales bond conductance. The film coefficient and piping remain fixed.
- Find the largest load fraction satisfying continuous limits by bisection.
  Include eclipse discharge and uniform recharge, array conversion losses and
  the hotter of the two steady periods. Test full-rack duty separately. Full
  service after an outage presumes a successful spare start and isolation of
  failed equipment. The single pulse assumes 5 K of sensible storage in each
  live tray and immediate maximum heat transfer. This optimistic upper bound
  requires validation with transient temperature and controller measurements.
- Assess deployed and folded geometry separately. Integrate transverse demand
  over the uniform wing and the eight leaf centers on each blade. Exclude hinges,
  unassigned masses and dynamic amplification. Equal sharing at 3 g gives only
  the demand at each allocated launch lug. Retain the original hardware geometry
  for every thermal sensitivity. Strength and redesigned packaging remain open.

Run `node starmind-study-checks.mjs --all` for numerical cases and all six vehicles,
`node pdr-export-checks.mjs starmind-ai1` for the fixed report and route register,
and `python3 scripts/check-starmind-ui.py` with Playwright Chromium after assembly.
The standalone JSON includes the current trial. Review archives include the fixed
reference even when the active spacecraft has been edited.

## Attitude, articulated power and heat

The mission inventory carries an inertial attitude quaternion, angular rates, wing and radiator encoders, and steerable terminal boresights. Scheduled maneuver preparation, unloading, terminal acquisition and mission phases select the guidance reference. A snapshot exposes both the commanded mode and the achieved pose. Random-access playback propagates from the preceding accepted checkpoint, carrying the body pose, CMG encoders and mechanism momentum together. Terminal pursuit follows the moving Earth station from that checkpoint. The terminal must complete acquisition and lie inside its travel cone and half-beamwidth residual before Ka or optical data can pass. The optical receiver additionally incurs a separate jitter loss. Relay service has an assumed availability schedule without a receiver ephemeris.

Two radiator roots open outward to a clearance cant set by the face-mounted installation (up to 89.96°). After both outer hinges lock, independent span-axis drives trim within ±105° at up to 0.75°/s. The clearance interlock narrows the upper bank’s cant if the rotary sweep could enter the moving terminal envelopes. Each bank’s trim limit also keeps its sheet within its own side of the bank pair. When these limits prevent edge-on pointing, the thermal balance includes the remaining illumination. Sunlit tracking seeks zero direct solar projection. In eclipse a cold loop unwinds the span drive before bringing the root closer to its cold-protection cant. A warm loop reduces Earth view and can prepoint for sunrise in the final 40 seconds of shadow. Cold protection starts 8 K above the higher of the loop and radiator operating minima and releases 5 K warmer. These rates, margins, and the two-axis installation are study choices. Before a chemical burn trim returns to zero before cant returns to ±45°.

Power uses the positive cosine of the achieved photovoltaic normal and solar vector, followed by installed source-conversion and harness limits. Heat rejection uses both sides of the exposed radiator geometry. Direct sunlight heats the Sun-facing side. For planetary loads the solver integrates the absolute projected cosine over the finite Earth disk and divides by π. The corresponding two-face disk factor ranges from 0 to 1. Averaging over the two emitting faces gives an open-space fraction of one minus half this factor. Planetary radiance uses 237 W/m² infrared and an illustrative 0.30 diffuse albedo scaled by the local solar zenith cosine. The closed-form disk integral includes the visible planetary limb for a bank pointing edge-on to Earth. Self-shadowing and panel-to-panel radiation are omitted. Direct, reflected and infrared terms add to absorbed power. The same procedure area-weights the opposing enclosure faces. The battery, loop and radiator stores advance on the mission clock with drive power included, and the local chip/cold-plate ladder follows their current transport state. Coolant admission and bypass affect thermal coupling independently of exposed emitting geometry.

The tracking drive allocation is 12 W plus 24 W per degree/s of the summed absolute representative wing and two radiator-head rates, with the summed rate capped at 2°/s. The allocation describes all four installed wing drives and both radiator drives together. Steerable terminal motion adds 6 W per degree/s, capped at 4°/s. These are engineering assumptions. Motors follow their nominal command profile under the electrical regulation assumption. A hard brownout and subsequent attitude-control recovery are outside the model.

After deployment, the drag model caches exact projected unions of the bus, four wing blankets and two radiator banks in nearest 5° bins for the ram direction and three encoder angles. Gravity-gradient torque uses the current radial vector and full component-based inertia tensor about the vehicle center of mass. Body motion conserves total inertial angular momentum under internal actuation and integrates external torque. Moving appendages and terminal heads contribute their relative angular momentum. Four single-gimbal CMGs provide bounded torque through their current steering Jacobian. Reported stored momentum is the magnitude of their actual vector sum. Chemical ignition checks the actual thrust-axis alignment, configuration-dependent mass and plume clearance, and angular authority to follow the rotating velocity direction. Once admitted, the burn trajectory assumes nominal velocity-vector tracking. The raised-orbit second ignition is screened independently.

After separation, the CMG electrical allocation follows the achieved gimbal-rate duty. The largest absolute gimbal speed sets a cluster duty fraction between zero and one, interpolating the installed idle and maneuver power allocations.

```js
const duty = clamp(maxAbsGimbalRate / Math.max(0.001, gimbalRateLimitRadS), 0, 1);
const cmgKW = (idleW + duty * (maneuverW - idleW)) / 1000;
```

This interpolation is an engineering power estimate. Terminal acquisition and post-contact parking can produce brief CMG power transients. Steady tracking demand follows the ongoing actuator motion and can be higher or lower than the demand immediately before contact. The contact regression samples acquisition, transfer and parking, checks the terminal-induced mechanism momentum, and verifies the gimbal limits, power-law closure and angular-momentum balance.

Flight reference material and the guidance equations are recorded in `dist/attitude-guidance.js`, `dist/attitude-dynamics.js` and `dist/attitude-inertia.js`. NASA's environmental heat formulation provides the one-face nadir disk-factor cross-check and reflected-flux basis at https://ntrs.nasa.gov/api/citations/20160012100/downloads/20160012100.pdf.

## Preliminary design assessment and export interface

`assessPdrDomains({h,s,day,view,sim,domainIds})` in [`pdr-assessment.js`](dist/pdr-assessment.js) assembles the sixteen domain records for the selected installed vehicle and mission. `domainIds` can select a workspace without performing unrelated domain assessments. Each record retains its original `graphic`, its design/check/evidence products, and any `supplementalGraphics: [{id,title,svg}]`.

### Engineering maturity and evidence

Open `?reference=maturity` for the six fixed reference studies. Each mission case has 96 cells.
The source and common columns use the same installed vehicles. Each cell uses
`assessPdrDomains({h})` without a cursor, day, mission audit or simulated delivery record.
The conservative resource screen retains its own environmental bounds. Time-dependent
checks can therefore be unassessed here and have a result in the active workspace.
The active trace reads the current report and inputs, including modifications.

Each domain in [maturity-model.js](dist/maturity-model.js) maps a representative check to
its equation, input keys, capability limits and applicable reference evidence. The inspector
also lists the remaining checks, bound sources, GOLD rule pages and open review actions.
Reported numbers and source derivations retain their own units and qualifications.
Missing field matches imply no source support for that field. They never imply zero.
Related resource, assembly and route findings may overlap and are kept outside the PDR counts.

After changing the model, recipes, PDR checks, evidence mapping or construction findings,
run `node scripts/build-maturity.mjs` and then `python3 scripts/package-opening.py`.
The generator shares repeated rows and names its JSON by content. Only the matrix fetches it.
Use `node scripts/build-maturity.mjs --check` for a fresh comparison against the solver.
The fast gate runs `node maturity-checks.mjs` to check identities, units, selected equations,
coverage, missing values, evidence links and the three status axes.

### Physical realization and mass closure

Open `?reference=physical` to review the active vehicle and mission clock. The same record
is available as JSON and in the PDR ZIP at `mechanical/physical-closure.json`.
[Physical closure](dist/physical-closure.js) maps each equipment row to its ledger account.
Multiple rows can share one account. Only the parent contributes to vehicle mass.
Cable cuts, terminations, embedded solar leads, avionics cards and installation pieces
explain their parents. Load paths can overlap when one appendage supports another.

The six mass states cover launch, separation, half deployment, full deployment, an empty
liquid inventory and the selected mission instant. Dry growth follows the station shares.
The empty case is a limiting calculation. The mission case uses actual remaining inventory.
The check rebuilds first moments, sums tensor contributions and tests principal moments
and symmetry. The 1 mg residual tolerance is for arithmetic consistency.

The dedicated worker in [physical-assembly.js](dist/physical-assembly.js) uses an isolated
base flight model. It checks chassis occupancy, pressure vessels, battery centers, panel
frames, stowed support seats and tube endpoints. Geometry samples include the quarter,
half and three-quarter deployment poses. The 0.1 mm comparison is a numerical tolerance.
No native route search runs in this pass. Final routing detours and supplier tolerances
remain open. Missing worker support leaves an explicit finding in the export.

Same-frame equipment envelopes and spherical pressure vessels use signed surface gaps.
Pairs closer than 5 mm enter the review list. This screening distance is a study choice.
A projected overlap can reflect shared packaging. Installation tooling, detailed fasteners,
continuous motion, loads and qualification require independent evidence.
The equipment list defers thumbnail routing until requested on families without retained
construction. The interactive part viewer retains the full geometry.

Run `node physical-closure-checks.mjs --all` for both mission cases of every reference.
The fast lane includes the Redwire case and negative tests for missing, duplicated and
offsetting masses, mismatched geometry, interference and separation timing.

### Assessment status

The status contract has three axes.

| Field | Meaning |
| --- | --- |
| `numericalStatus` / `numericalScope` | Aggregate of assessed numerical comparisons. `meets` means known screens meet; unassessed checks still remain. |
| `applicability.status` | `inside`, `outside` or `unassessed` for explicitly mapped study limits, installed interfaces and model coverage. The record includes the relevant boundary checks and provenance. |
| `evidenceStatus` / `evidence` / `reviewStatus` | Evidence and independent acceptance. These remain open until the corresponding evidence and review decisions exist. |

`screenStatus` remains as a compatibility summary. New consumers should preserve the three axes instead of interpreting any single status as domain closure. `pdrApplicabilityMap` attaches drag-source bounds only to the disciplines using that model, electrical/hydraulic limits to their receiving domains, and fabric/route bounds to the relevant payload/service domains. For example, a requested orbit above the annual drag source range can invalidate propulsion-maintenance sizing while leaving an unchanged compute installation inside its hardware study bounds. A launch-mass shortfall can coexist with an applicable geometry calculation.

[`architecture-trades.js`](dist/architecture-trades.js) supplies the controlled reference and matched alternatives, `structuralBounds(h)`, `navigationAllocation(h)`, `radiationAndLife(h)` and `propulsionUncertaintyBound(h,nominal)`. The mechanical model carries equivalent-beam stiffness bounds, a conservative longeron-only project load case, explicit material-property requirements and factored mechanism torque requirements. They do not establish measured modes, approved material allowables or provider coupled loads. Body sensor/alignment/control/flexible allocations and terminal fine residual are separated. The runtime still uses ideal attitude/state knowledge.

The propulsion sensitivity uses the carried predicted wet mass, 2% lower Isp, 2% maneuver-execution addition, twice the nominal drag-equivalent Δv, the greater of configured trim and the 5 m/s insertion allocation, and a 0.1 m/s navigation allocation. Protected disposal, trapped residual and the 1% gauging allocation are counted once. Operational reserve is available to that sensitivity and is not multiplied again. These are controlled deterministic project allocations; provider/receiver/engine distributions and correlations are still required for the adopted statistical 3σ assessment. Shielding similarly remains an areal/material-path allocation with no dose or SEE probability inferred.

The quantitative PDR exports the following matching records and views:

| Package path | Content |
| --- | --- |
| `mission-baseline/mission-baseline.json` and `.html` | Rev B management approach, GOLD dispositions, margin policy, maturity and evidence products, and current domain/program records. |
| `mission-baseline/architecture-program.json` and `.html` | Selected architecture, reference mission, owned work products, gap implementation and source-normalized public comparisons. |
| `design/configuration-contract.json` | Installed, mission, analysis and controlled-allowance boundaries with reproducible identifiers. |
| `design/energy-system.json`, `design/service-architecture.json` | Installed power/thermal, compute/fabric and service interface definitions. |
| `design/architecture-trade.json`, `design/applicability.json` | Matched topology estimates and the configured study envelope. |
| `interfaces/*.svg` | Seven architecture-program drawings: seasonal illumination, matched architecture, electrical single-line, thermal transport, compute fabric, Earth-service route and structural/control bounds. |
| `domains/<domain>/design-assessment.json` and SVGs | Seventeen original domain graphics, eight supplemental domain graphics, and the corresponding numerical/applicability/evidence records. |
| `domains/preliminary-designs.html` | Offline register, complete domain graphics, applicability tables and embedded machine-readable domain record. |
| `operations/seasonal-illumination.json` | First/last-year sampled geometry and the separate conservative sizing bound. |
| `reference/public-architecture-comparisons.json` | Dated reference configurations, source boundaries and lessons adopted in the design. |

The public references are comparison evidence rather than substitutes for the installed design. Their power boundaries, mission orbits, maturity and launch configurations remain distinct. The mission boundary is one complete operational spacecraft per launch with attached deployment; it receives no external compute, beamed power, external cooling or on-orbit assembly credit. Ground networks and any relay are explicitly external services.

Model scope remains preliminary: the nominal annual drag budget supports circular cases within the 100–900 km source table; flexible structural/control response, detailed slosh and optical jitter are not integrated flight plants; thermal hydraulics use allocated pump curves and bounded constant properties; relay access is a scheduling sensitivity; direct optical weather availability is unassessed; and part-specific radiation, heritage, life and recovery evidence remains open. The mission model represents nominal operation and gradual degradation. Numerical regression, an applicable study envelope, or a favorable simulated service interval does not record hardware qualification or independent PDR acceptance.


## Fixed installation inertia and startup work

Body-fixed cable supports and worker optical hardware use cached transforms and
inertia tensors. The moving-mass query excludes fixed pieces before constructing
their tensors. Component stations reuse grouped installation pieces. These caches
invalidate on an electrical mass revision, a replacement material schedule, or a
replacement optical placement list; moving payload frames remain evaluated for
the requested pose. The arithmetic and summation order are unchanged.

`installation-inertia-cache-checks.mjs` checks fixed/moving classification,
replacement and revision invalidation, and exact numerical parity across poses.
The existing inertia suite remains applicable. Mission-window preparation reports
its power, payload-transfer and thermal-summary work separately, so completion of
the integration loop no longer leaves an apparently finished progress display
while the summaries are still being calculated.

Opening an early flight window no longer starts the complete mission sweep in the
background. The prepared window is already chronological; the model continues to
resolve early windows on demand. A projected or late seek, the existing 60-day
playback boundary, explicit mission/PDR analysis, and disposal preparation still
request the shared full-history job. Pausing does not cancel an analysis explicitly
requested elsewhere. `flight-audit-demand-checks.mjs` exercises those application
paths, pending-seek completion, deduplication, and cancellation.

## Integrated resource closure

Open `?reference=resources` for the active vehicle and clock. The page uses the existing
simulation window. Changing the clock prepares the next window in a cancellable worker.
The first day for the stock Redwire vehicle includes the same counters as a new run.

- `dist/resource-flows.js` collects additional accepted interval flows and opening and
  closing inventories. The simulation retains fixed-size counters per window. It never
  invokes a sizing solve to erase an operational deficit.
- `dist/resource-closure.js` checks signed energy, inventory, throughput and impulse
  equations. The tolerance is 1e-7 in the stated units plus 1e-9 times the sum of the
  absolute terms. Positive terms enter the account. Outflows and increases in stored
  energy have negative signs. Missing evidence remains unassessed. A clock cutting
  through an integration interval requires review because the endpoint is reintegrated
  while the flows retain the original interval mean.
- The panel distinguishes a residual from demand the spacecraft could not serve.
  The array boundary is available power before bus dispatch. Converter heat uses
  harvested power. The thermal model does not return the potential array feeder loss
  or the SOC ceiling adjustment to an enclosure node. An applied-heat study replaces
  equipment dissipation. Burn controls are included in auxiliary power, tracking
  drives in joints and AI products in output traffic. Compressor work enters the hot
  side once. Only reboost offsets accumulated drag.
- Life margins use the same installed hardware and zero-beta sizing environment at
  both ages. The sequential maneuver estimate and the conservative operational
  reboost floor have distinct mass bases. The mission audit checks active days
  individually and compares consecutive inventories across midnight. The PDR packet
  includes these findings and the selected window in `operations/resource-closure.json`.

Run `node resource-closure-checks.mjs` for packaged replay and fault injection.
Use `--all` for the first 7,300 seconds of each source and common mission, a
power-starved vehicle and a diagnostic heat case. Run
`node pdr-export-checks.mjs redwire-8kw` to exercise a bounded chronological audit,
archive creation and import. Regenerate the opening record after simulation changes
with `node scripts/build-first-day.mjs` followed by `python3 scripts/package-opening.py`.
