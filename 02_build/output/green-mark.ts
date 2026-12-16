import { parseCanonicalUtc } from "./observation.ts";
import { register } from "./register.ts";
import { source as simulationSource } from "./simulation.ts";
import { layers, zones, type Layer, type Zone } from "./services.ts";

export const GREEN_MARK_SUMMARY_SCHEMA = "newport.green-mark-summary.v1";
export const GREEN_MARK_EXPORT_SCHEMA = "newport.green-mark-readiness-export.v1";

export type GreenMarkIndicatorId =
  | "efficiency"
  | "energy-by-system"
  | "renewable"
  | "iaq"
  | "work-orders"
  | "eui"
  | "mtbf"
  | "mttr"
  | "occupancy"
  | "benchmarking";

export type GreenMarkProbeId =
  | "unconnected"
  | "simulated-only"
  | "partial-coverage"
  | "incompatible-boundary"
  | "missing-gap"
  | "synthetic-rehearsal";

export type GreenMarkEvidenceStatus =
  | "missing-evidence"
  | "rejected-partial"
  | "rejected-incompatible"
  | "rejected-missing"
  | "rehearsal-schema-pass";

export type RequiredMetricSpec = Readonly<{
  key: string;
  label: string;
  unit: string;
  note: string;
}>;

export type GreenMarkIndicator = Readonly<{
  id: GreenMarkIndicatorId;
  layer: "Operational" | "Managerial";
  name: string;
  shortNeed: string;
  recommendedFirstStep: boolean;
  requiredMetrics: readonly RequiredMetricSpec[];
  proposedSources: readonly string[];
  proposedOwner: string;
  boundary: string;
  withholdRule: string;
  candidateScope: string;
  linkedDeviceIds: readonly string[];
  linkedPointIds: readonly string[];
  primaryRoute: Readonly<{ layer: Layer; zone: Zone["id"]; deviceId: string }>;
  incompatibleExample: string;
  partialExample: string;
}>;

export type MetricCheckResult = Readonly<{
  key: string;
  label: string;
  expectedUnit: string;
  observed: string;
  status: "schema-ok" | "missing" | "rejected";
  statusText: string;
  detail: string;
}>;

export type GreenMarkEvaluation = Readonly<{
  indicator: GreenMarkIndicator;
  probeId: GreenMarkProbeId;
  probeLabel: string;
  status: GreenMarkEvidenceStatus;
  badgeText: string;
  schemaValid: boolean;
  qualifiedForVerification: false;
  certificationClaim: false;
  provenance: "study-readiness-gate";
  scopedCoverage: Readonly<{
    scopeLabel: string;
    coveredMetrics: readonly string[];
    missingMetrics: readonly string[];
    coverageRatio: string;
    wholeBuildingValid: false;
  }>;
  metricChecks: readonly MetricCheckResult[];
  rejectionReasons: readonly string[];
  nextAction: string;
}>;

export type GreenMarkReadinessExport = Readonly<{
  schema: typeof GREEN_MARK_EXPORT_SCHEMA;
  exportedAtUtc: string;
  provenance: "study-readiness-pack";
  containsRealEvidence: false;
  qualifiedForVerification: false;
  certificationClaim: false;
  notice: string;
  indicatorId: GreenMarkIndicatorId;
  indicatorName: string;
  layer: "Operational" | "Managerial";
  probeId: GreenMarkProbeId;
  evaluationStatus: GreenMarkEvidenceStatus;
  badgeText: string;
  requiredMetrics: readonly RequiredMetricSpec[];
  proposedSources: readonly string[];
  proposedOwner: string;
  boundary: string;
  withholdRule: string;
  scopedCoverage: GreenMarkEvaluation["scopedCoverage"];
  metricChecks: readonly MetricCheckResult[];
  rejectionReasons: readonly string[];
  linkedDeviceIds: readonly string[];
  linkedPointIds: readonly string[];
}>;

export const greenMarkProbes: readonly Readonly<{
  id: GreenMarkProbeId;
  label: string;
  shortLabel: string;
  description: string;
}>[] = [
  {
    id: "unconnected",
    label: "Current state · No live feed connected",
    shortLabel: "No live feed",
    description: "Actual study baseline: zero approved operational exports connected.",
  },
  {
    id: "simulated-only",
    label: "Simulated input (simulation.newport.l08.v1)",
    shortLabel: "Simulated input",
    description: "Proves simulated Level 8 study outputs are rejected as Green Mark evidence.",
  },
  {
    id: "partial-coverage",
    label: "Partial coverage (single L8 metric / zone only)",
    shortLabel: "Partial data",
    description: "Missing companion metrics, calibration metadata or whole-building scope.",
  },
  {
    id: "incompatible-boundary",
    label: "Incompatible units or mismatched boundary",
    shortLabel: "Incompatible",
    description: "Wrong units, overlapping feeders or mismatched numerator/denominator area.",
  },
  {
    id: "missing-gap",
    label: "Missing observation interval / gap",
    shortLabel: "Missing gap",
    description: "Explicit observation gap withheld rather than coerced to zero or normal.",
  },
  {
    id: "synthetic-rehearsal",
    label: "Synthetic schema rehearsal (still not real evidence)",
    shortLabel: "Schema rehearsal",
    description: "All required fields populated synthetically — verifies gate without certifying.",
  },
];

export const greenMarkIndicators: readonly GreenMarkIndicator[] = [
  {
    id: "iaq",
    layer: "Operational",
    name: "Indoor air quality",
    shortNeed: "Zone readings and agreed thresholds · CO₂, RH, temperature",
    recommendedFirstStep: true,
    requiredMetrics: [
      { key: "co2", label: "Zone carbon dioxide (CO₂)", unit: "ppm", note: "Calibrated zone sensor trend" },
      { key: "temp", label: "Room air temperature", unit: "°C", note: "Coincident occupied/unoccupied window" },
      { key: "rh", label: "Relative humidity", unit: "% RH", note: "Companion thermal comfort measurement" },
      { key: "calibration", label: "Calibration & placement metadata", unit: "record", note: "Verified sensor ID, serving zone and calibration date" },
    ],
    proposedSources: ["Approved BMS / IAQ sensor trend export", "Sensor calibration & placement register"],
    proposedOwner: "FM IAQ lead",
    boundary: "Verified sensor location, serving zone and agreed occupied/unoccupied window; L8 SE alone is not whole-building IAQ.",
    withholdRule: "Reject simulated or uncalibrated readings; expose missing intervals as gaps.",
    candidateScope: "L8 SE candidate sensor (L08-IAQ) — 1 of 4 L8 zones; not whole-building coverage.",
    linkedDeviceIds: ["L08-IAQ", "DDC", "BMS"],
    linkedPointIds: ["L08-IAQ.CO2", "L08-IAQ.TEMP", "L08-IAQ.RH"],
    primaryRoute: { layer: "bms", zone: "SE", deviceId: "L08-IAQ" },
    partialExample: "Only L08-IAQ.CO2 (ppm) provided for L8 SE without coincident TEMP (°C), RH (% RH), calibration metadata, or agreed multi-zone perimeter.",
    incompatibleExample: "CO₂ delivered in ppb instead of ppm (or mapped to unverified zone tag without calibration record).",
  },
  {
    id: "efficiency",
    layer: "Operational",
    name: "Total system efficiency",
    shortNeed: "ACMV power and coincident cooling load · kW/RT",
    recommendedFirstStep: false,
    requiredMetrics: [
      { key: "acmv_kw", label: "Coincident ACMV electrical power", unit: "kW", note: "Includes landlord AHU/pump & district cooling plant boundary" },
      { key: "cooling_rt", label: "Coincident cooling output", unit: "RT", note: "Verified thermal meter on agreed cooling perimeter" },
      { key: "kw_per_rt", label: "Plant efficiency ratio", unit: "kW/RT", note: "Computed only across matched intervals and perimeter" },
    ],
    proposedSources: ["Approved landlord power meter export", "District-cooling provider thermal meter export"],
    proposedOwner: "FM and district-cooling provider",
    boundary: "Same interval and agreed cooling-system perimeter across landlord plant and district-cooling interface.",
    withholdRule: "Withhold if provider/landlord energy coverage is unresolved.",
    candidateScope: "L8 cooling interface study (DCS / HX / PUMP / CHW / AHUs) — landlord & DCS metering boundary unconfirmed.",
    linkedDeviceIds: ["DCS", "HX", "PUMP", "CHW", "L08-AHU", "L08-AHU-N"],
    linkedPointIds: ["HX.ENERGY", "CHW.CHWS", "CHW.CHWR", "CHW.FLOW"],
    primaryRoute: { layer: "cooling", zone: "SE", deviceId: "CHW" },
    partialExample: "L8 sensible coil flow estimated without landlord electrical kW or district-cooling plant energy allocation.",
    incompatibleExample: "Tenant lighting/socket meter (MTR.KW) paired against cooling output, or unresolved landlord/DCS perimeter.",
  },
  {
    id: "energy-by-system",
    layer: "Operational",
    name: "Energy by major system",
    shortNeed: "Mapped submeter readings · kWh by end use",
    recommendedFirstStep: false,
    requiredMetrics: [
      { key: "submeter_kwh", label: "Interval submeter energy", unit: "kWh", note: "Matched interval readings per mapped feeder" },
      { key: "end_use_map", label: "End-use feeder mapping", unit: "schedule", note: "Non-overlapping tenant and landlord feeder register" },
    ],
    proposedSources: ["Approved submeter interval exports", "Verified electrical distribution & feeder schedule"],
    proposedOwner: "FM electrical lead",
    boundary: "Matched intervals with explicit non-overlapping tenant and landlord feeders.",
    withholdRule: "Reject allocation with overlapping or unmapped meters.",
    candidateScope: "L8 tenant submeter (MTR) covers lighting/sockets only; mechanical feeder (MCC) is separate and unverified.",
    linkedDeviceIds: ["LV", "MTR", "L08-DB", "MCC"],
    linkedPointIds: ["MTR.KW", "MTR.KWH"],
    primaryRoute: { layer: "power", zone: "SE", deviceId: "MTR" },
    partialExample: "Tenant board energy (MTR.KWH) exported without landlord mechanical feeder (MCC) or lighting/socket split.",
    incompatibleExample: "Overlapping parent/child meter totals double-counting tenant and landlord feeders.",
  },
  {
    id: "renewable",
    layer: "Operational",
    name: "Renewable generation",
    shortNeed: "Confirm applicability; inverter output · kW and cumulative kWh",
    recommendedFirstStep: false,
    requiredMetrics: [
      { key: "applicability", label: "Site applicability record", unit: "record", note: "Confirmed presence or explicit non-applicability" },
      { key: "pv_kw", label: "Inverter active output", unit: "kW", note: "Named installation when applicable" },
      { key: "pv_kwh", label: "Cumulative generation", unit: "kWh", note: "Matched reporting interval" },
    ],
    proposedSources: ["Owner asset register", "Approved inverter telemetry export (if installed)"],
    proposedOwner: "Owner / energy manager",
    boundary: "Named on-site installation and agreed reporting interval.",
    withholdRule: "Withhold if applicability is unconfirmed; absence is not zero generation.",
    candidateScope: "Whole-building applicability unconfirmed in public references; no inverter connected.",
    linkedDeviceIds: ["IN", "LV"],
    linkedPointIds: [],
    primaryRoute: { layer: "power", zone: "SE", deviceId: "L08-DB" },
    partialExample: "Site applicability not formally signed off; absence of feed cannot be recorded as 0 kWh.",
    incompatibleExample: "Unverified zero substitution or off-site certificate mixed into on-site inverter generation.",
  },
  {
    id: "work-orders",
    layer: "Operational",
    name: "Active work orders",
    shortNeed: "Maintenance records by current status and update time",
    recommendedFirstStep: false,
    requiredMetrics: [
      { key: "wo_ids", label: "Work-order & asset IDs", unit: "count", note: "Reconciled to agreed equipment register" },
      { key: "wo_status", label: "Status & last update timestamp", unit: "UTC", note: "Snapshot freshness verified before counting" },
    ],
    proposedSources: ["Approved read-only CMMS / maintenance-system export"],
    proposedOwner: "Maintenance manager",
    boundary: "Agreed asset population and verified snapshot timestamp.",
    withholdRule: "Withhold current counts when status freshness is unknown.",
    candidateScope: "Only synthetic study notes (SYNTH-WO-*) exist; no live CMMS export connected.",
    linkedDeviceIds: ["L08-AHU", "VAV-SE", "DDC"],
    linkedPointIds: ["L08-AHU.FAN_RUN", "DDC.COMMS"],
    primaryRoute: { layer: "cooling", zone: "SE", deviceId: "L08-AHU" },
    partialExample: "Synthetic study notes present without live CMMS export or verified snapshot timestamp.",
    incompatibleExample: "Stale snapshot with unknown status freshness or unmatched non-register asset IDs.",
  },
  {
    id: "eui",
    layer: "Managerial",
    name: "Energy use intensity",
    shortNeed: "Annual energy and approved gross floor area · kWh/m²/year",
    recommendedFirstStep: false,
    requiredMetrics: [
      { key: "annual_kwh", label: "Annual metered energy", unit: "kWh", note: "12-month billing / verified submeter total" },
      { key: "approved_gfa", label: "Approved gross floor area", unit: "m²", note: "Matching assessment premises boundary" },
      { key: "eui_ratio", label: "Energy use intensity", unit: "kWh/m²/year", note: "Same annual period and premises" },
    ],
    proposedSources: ["Utility billing & verified meter records", "Approved GFA / premises area schedule"],
    proposedOwner: "Energy manager",
    boundary: "Same annual 12-month period and identical premises for numerator (kWh) and denominator (m²).",
    withholdRule: "Reject mismatched area and meter coverage.",
    candidateScope: "No annual utility bills or approved GFA schedule supplied; L8 study cannot stand for whole building.",
    linkedDeviceIds: ["MTR", "LV"],
    linkedPointIds: ["MTR.KWH"],
    primaryRoute: { layer: "power", zone: "SE", deviceId: "MTR" },
    partialExample: "Single-day study energy or unverified L8 NLA without 12-month utility history and approved GFA.",
    incompatibleExample: "Mismatched area and meter coverage: L8 tenant kWh divided by whole-building mixed-use GFA.",
  },
  {
    id: "mtbf",
    layer: "Managerial",
    name: "Mean time between failures",
    shortNeed: "Equipment operating hours and failure events · h",
    recommendedFirstStep: false,
    requiredMetrics: [
      { key: "run_hours", label: "Equipment operating hours", unit: "h", note: "Verified runtime history for cohort" },
      { key: "failure_count", label: "Failure events & definition", unit: "count", note: "Consistent failure taxonomy across window" },
    ],
    proposedSources: ["BMS equipment runtime histories", "Approved maintenance incident register"],
    proposedOwner: "Maintenance manager",
    boundary: "Defined equipment cohort, consistent failure definition and multi-month history window.",
    withholdRule: "Withhold without runtime or a consistent failure definition.",
    candidateScope: "Candidate L8 cohort (L08-AHU, L08-AHU-N, PUMP) has no live runtime or incident history.",
    linkedDeviceIds: ["L08-AHU", "L08-AHU-N", "PUMP"],
    linkedPointIds: ["L08-AHU.FAN_RUN", "L08-AHU-N.FAN_RUN", "PUMP.RUN"],
    primaryRoute: { layer: "cooling", zone: "SE", deviceId: "L08-AHU" },
    partialExample: "Incident count supplied without verified runtime hours for the same AHU cohort.",
    incompatibleExample: "Mixed failure definitions or calendar hours substituted for verified runtime hours.",
  },
  {
    id: "mttr",
    layer: "Managerial",
    name: "Mean time to repair",
    shortNeed: "Failure and restoration timestamps · h",
    recommendedFirstStep: false,
    requiredMetrics: [
      { key: "failure_ts", label: "Failure detection timestamps", unit: "UTC", note: "Agreed clock convention across cohort" },
      { key: "restore_ts", label: "Verified restoration timestamps", unit: "UTC", note: "Exclude unresolved incidents and disclose exclusions" },
      { key: "repair_h", label: "Elapsed repair duration", unit: "h", note: "Completed repairs only" },
    ],
    proposedSources: ["Approved incident & restoration timestamp export"],
    proposedOwner: "Maintenance manager",
    boundary: "Same equipment cohort, history window and agreed UTC clock convention.",
    withholdRule: "Exclude unresolved incidents from completed-repair means; disclose exclusions.",
    candidateScope: "No real restoration timestamps supplied; synthetic study records are not repair logs.",
    linkedDeviceIds: ["L08-AHU", "VAV-SE", "DDC"],
    linkedPointIds: ["L08-AHU.FAN_RUN", "DDC.COMMS"],
    primaryRoute: { layer: "cooling", zone: "SE", deviceId: "VAV-SE" },
    partialExample: "Open incidents mixed with closed records without restoration timestamps or exclusion disclosure.",
    incompatibleExample: "Inconsistent local/UTC timestamps producing negative or unverified repair durations.",
  },
  {
    id: "occupancy",
    layer: "Managerial",
    name: "Zonal occupancy",
    shortNeed: "Aggregated people counts by zone and period",
    recommendedFirstStep: false,
    requiredMetrics: [
      { key: "headcount", label: "Aggregated zone people counts", unit: "people", note: "Non-identifiable aggregated counts only" },
      { key: "zone_period", label: "Verified zone IDs & aggregation periods", unit: "UTC", note: "Mapped to approved office zone boundaries" },
    ],
    proposedSources: ["Approved privacy-safe occupancy counting export"],
    proposedOwner: "Workplace manager",
    boundary: "Verified office zones and agreed aggregation periods; no identifiable individuals.",
    withholdRule: "Reject identifiable-person records or synthetic attendance.",
    candidateScope: "L8 simulation uses seeded synthetic attendance (seed 8045) — explicitly excluded as occupancy evidence.",
    linkedDeviceIds: ["L08-IAQ", "DDC"],
    linkedPointIds: ["L08-IAQ.CO2"],
    primaryRoute: { layer: "bms", zone: "SE", deviceId: "L08-IAQ" },
    partialExample: "CO₂ proxy values supplied without approved aggregated people-count export.",
    incompatibleExample: "Synthetic attendance schedule or identifiable badge-swipe PII submitted as zonal occupancy.",
  },
  {
    id: "benchmarking",
    layer: "Managerial",
    name: "Utility benchmarking",
    shortNeed: "Comparable electricity or water history and baseline",
    recommendedFirstStep: false,
    requiredMetrics: [
      { key: "elec_kwh", label: "Historical electricity consumption", unit: "kWh", note: "Verified utility bill series" },
      { key: "water_m3", label: "Historical water consumption", unit: "m³", note: "Matching premises and period" },
      { key: "baseline", label: "Comparable baseline & normalisation basis", unit: "record", note: "Documented weather/occupancy/premises boundary" },
    ],
    proposedSources: ["Utility electricity & water records", "Documented normalisation & baseline schedule"],
    proposedOwner: "Energy manager / finance",
    boundary: "Matching premises, periods and documented baseline conditions.",
    withholdRule: "Withhold comparisons with incompatible boundaries.",
    candidateScope: "No utility bills or baseline schedule supplied; office floors cannot be compared without premises alignment.",
    linkedDeviceIds: ["MTR", "LV"],
    linkedPointIds: ["MTR.KWH"],
    primaryRoute: { layer: "power", zone: "SE", deviceId: "MTR" },
    partialExample: "Electricity bills present without matching water history or documented baseline normalisation.",
    incompatibleExample: "Mixed-use tower utility totals benchmarked against office-only baseline without premises reconciliation.",
  },
];

const indicatorById = new Map<GreenMarkIndicatorId, GreenMarkIndicator>(
  greenMarkIndicators.map((ind) => [ind.id, ind]),
);

const probeById = new Map(greenMarkProbes.map((p) => [p.id, p]));

export function resolveGreenMarkIndicator(raw?: string): GreenMarkIndicator {
  if (raw && indicatorById.has(raw as GreenMarkIndicatorId)) {
    return indicatorById.get(raw as GreenMarkIndicatorId) as GreenMarkIndicator;
  }
  return indicatorById.get("iaq") as GreenMarkIndicator;
}

export function resolveGreenMarkProbe(raw?: string): GreenMarkProbeId {
  return raw && probeById.has(raw as GreenMarkProbeId)
    ? (raw as GreenMarkProbeId)
    : "unconnected";
}

export function evaluateGreenMarkEvidence(
  indicatorId: GreenMarkIndicatorId,
  probeId: GreenMarkProbeId = "unconnected",
): GreenMarkEvaluation {
  const indicator = resolveGreenMarkIndicator(indicatorId);
  const probe = probeById.get(probeId) ?? greenMarkProbes[0];
  const totalMetrics = indicator.requiredMetrics.length;

  if (probe.id === "unconnected") {
    const metricChecks: MetricCheckResult[] = indicator.requiredMetrics.map((m) => ({
      key: m.key,
      label: m.label,
      expectedUnit: m.unit,
      observed: "No live source connected",
      status: "missing",
      statusText: "MISSING · UNCONNECTED",
      detail: m.note,
    }));
    return {
      indicator,
      probeId: probe.id,
      probeLabel: probe.label,
      status: "missing-evidence",
      badgeText: "[WITHHELD · NO LIVE FEED]",
      schemaValid: false,
      qualifiedForVerification: false,
      certificationClaim: false,
      provenance: "study-readiness-gate",
      scopedCoverage: {
        scopeLabel: indicator.candidateScope,
        coveredMetrics: [],
        missingMetrics: indicator.requiredMetrics.map((m) => `${m.label} (${m.unit})`),
        coverageRatio: `0 / ${totalMetrics} required inputs`,
        wholeBuildingValid: false,
      },
      metricChecks,
      rejectionReasons: [
        "No approved read-only live source is connected for this indicator.",
        indicator.withholdRule,
      ],
      nextAction: `Confirm boundary with ${indicator.proposedOwner}, then request a scoped read-only export matching all ${totalMetrics} required inputs.`,
    };
  }

  if (probe.id === "simulated-only") {
    const metricChecks: MetricCheckResult[] = indicator.requiredMetrics.map((m) => ({
      key: m.key,
      label: m.label,
      expectedUnit: m.unit,
      observed: `Rejected source: ${simulationSource}`,
      status: "rejected",
      statusText: "REJECTED · SIMULATED",
      detail: "Simulated study model output cannot substitute for measured operational evidence.",
    }));
    return {
      indicator,
      probeId: probe.id,
      probeLabel: probe.label,
      status: "rejected-incompatible",
      badgeText: "[REJECTED · SIMULATED INPUT]",
      schemaValid: false,
      qualifiedForVerification: false,
      certificationClaim: false,
      provenance: "study-readiness-gate",
      scopedCoverage: {
        scopeLabel: `${indicator.candidateScope} · simulated inputs disqualified`,
        coveredMetrics: [],
        missingMetrics: indicator.requiredMetrics.map((m) => `${m.label} (${m.unit})`),
        coverageRatio: `0 / ${totalMetrics} verified inputs (simulated excluded)`,
        wholeBuildingValid: false,
      },
      metricChecks,
      rejectionReasons: [
        `Simulated readings (${simulationSource}) are rejected as Green Mark evidence — simulation proves workflow logic only, never building performance.`,
        indicator.withholdRule,
      ],
      nextAction: "Replace simulated dataset with an owner-approved, calibrated, read-only operational export.",
    };
  }

  if (probe.id === "partial-coverage") {
    const first = indicator.requiredMetrics[0];
    const rest = indicator.requiredMetrics.slice(1);
    const metricChecks: MetricCheckResult[] = [
      {
        key: first.key,
        label: first.label,
        expectedUnit: first.unit,
        observed: `Synthetic single-zone fixture (${first.unit})`,
        status: "schema-ok",
        statusText: "PARTIAL · SYNTHETIC ONLY",
        detail: "Present in L8 study slice only; lacks whole-building scope and real provenance.",
      },
      ...rest.map((m) => ({
        key: m.key,
        label: m.label,
        expectedUnit: m.unit,
        observed: "Absent from partial export",
        status: "missing" as const,
        statusText: "MISSING · REQUIRED",
        detail: m.note,
      })),
    ];
    return {
      indicator,
      probeId: probe.id,
      probeLabel: probe.label,
      status: "rejected-partial",
      badgeText: "[WITHHELD · PARTIAL COVERAGE]",
      schemaValid: false,
      qualifiedForVerification: false,
      certificationClaim: false,
      provenance: "study-readiness-gate",
      scopedCoverage: {
        scopeLabel: `${indicator.candidateScope} · partial inputs only`,
        coveredMetrics: [`${first.label} (${first.unit}) — synthetic L8 slice only`],
        missingMetrics: [
          ...rest.map((m) => `${m.label} (${m.unit})`),
          "Agreed assessment boundary (L8/L9 cannot represent whole building)",
        ],
        coverageRatio: `1 / ${totalMetrics} metrics (synthetic partial)`,
        wholeBuildingValid: false,
      },
      metricChecks,
      rejectionReasons: [
        `Partial data withheld: ${indicator.partialExample}`,
        "Scoped coverage is incomplete — L8/L9 study slices never represent whole-building verification.",
      ],
      nextAction: "Supply all companion metrics, calibration/metadata records, and confirm assessment perimeter.",
    };
  }

  if (probe.id === "incompatible-boundary") {
    const metricChecks: MetricCheckResult[] = indicator.requiredMetrics.map((m, idx) =>
      idx === 0
        ? {
            key: m.key,
            label: m.label,
            expectedUnit: m.unit,
            observed: `Incompatible unit / boundary vs expected ${m.unit}`,
            status: "rejected",
            statusText: "REJECTED · INCOMPATIBLE",
            detail: indicator.incompatibleExample,
          }
        : {
            key: m.key,
            label: m.label,
            expectedUnit: m.unit,
            observed: "Withheld pending boundary reconciliation",
            status: "missing",
            statusText: "WITHHELD · BOUNDARY",
            detail: m.note,
          },
    );
    return {
      indicator,
      probeId: probe.id,
      probeLabel: probe.label,
      status: "rejected-incompatible",
      badgeText: "[REJECTED · INCOMPATIBLE BOUNDARY / UNITS]",
      schemaValid: false,
      qualifiedForVerification: false,
      certificationClaim: false,
      provenance: "study-readiness-gate",
      scopedCoverage: {
        scopeLabel: `${indicator.candidateScope} · boundary / unit conflict`,
        coveredMetrics: [],
        missingMetrics: indicator.requiredMetrics.map((m) => `${m.label} (${m.unit})`),
        coverageRatio: `0 / ${totalMetrics} compatible inputs`,
        wholeBuildingValid: false,
      },
      metricChecks,
      rejectionReasons: [
        `Incompatible dataset rejected: ${indicator.incompatibleExample}`,
        indicator.withholdRule,
      ],
      nextAction: "Reconcile units, meter/area premises boundary and mapping revision before re-running gate.",
    };
  }

  if (probe.id === "missing-gap") {
    const metricChecks: MetricCheckResult[] = indicator.requiredMetrics.map((m, idx) =>
      idx === 0
        ? {
            key: m.key,
            label: m.label,
            expectedUnit: m.unit,
            observed: "null · explicit observation gap (not zero)",
            status: "missing",
            statusText: "MISSING · GAP WITHHELD",
            detail: "Missing interval detected inside reporting window; never coerced to zero or normal.",
          }
        : {
            key: m.key,
            label: m.label,
            expectedUnit: m.unit,
            observed: `Synthetic fixture (${m.unit})`,
            status: "schema-ok",
            statusText: "SCHEMA OK · SYNTHETIC",
            detail: "Present synthetically, but indicator remains withheld due to companion gap.",
          },
    );
    return {
      indicator,
      probeId: probe.id,
      probeLabel: probe.label,
      status: "rejected-missing",
      badgeText: "[WITHHELD · MISSING INTERVALS]",
      schemaValid: false,
      qualifiedForVerification: false,
      certificationClaim: false,
      provenance: "study-readiness-gate",
      scopedCoverage: {
        scopeLabel: `${indicator.candidateScope} · gap in reporting window`,
        coveredMetrics: indicator.requiredMetrics
          .slice(1)
          .map((m) => `${m.label} (${m.unit}) — synthetic fixture`),
        missingMetrics: [`${indicator.requiredMetrics[0].label} (${indicator.requiredMetrics[0].unit}) — observation gap`],
        coverageRatio: `${Math.max(0, totalMetrics - 1)} / ${totalMetrics} inputs (gap withheld)`,
        wholeBuildingValid: false,
      },
      metricChecks,
      rejectionReasons: [
        "Explicit missing interval detected in reporting window — missing values stay withheld (null) and never count as zero or normal.",
        indicator.withholdRule,
      ],
      nextAction: "Resolve observation gap at source and retain disclosed gap records alongside reconciled exports.",
    };
  }

  // synthetic-rehearsal: all schema fields populated synthetically — STILL never real evidence or certification!
  const metricChecks: MetricCheckResult[] = indicator.requiredMetrics.map((m) => ({
    key: m.key,
    label: m.label,
    expectedUnit: m.unit,
    observed: `Synthetic rehearsal value (${m.unit}) · canonical UTC`,
    status: "schema-ok",
    statusText: "SCHEMA OK · SYNTHETIC",
    detail: "Structure/units valid in rehearsal only; real operational provenance still absent.",
  }));
  return {
    indicator,
    probeId: probe.id,
    probeLabel: probe.label,
    status: "rehearsal-schema-pass",
    badgeText: "[SYNTHETIC REHEARSAL · NOT REAL EVIDENCE]",
    schemaValid: true,
    qualifiedForVerification: false,
    certificationClaim: false,
    provenance: "study-readiness-gate",
    scopedCoverage: {
      scopeLabel: `${indicator.candidateScope} · synthetic schema rehearsal only`,
      coveredMetrics: indicator.requiredMetrics.map((m) => `${m.label} (${m.unit}) — synthetic rehearsal`),
      missingMetrics: ["Owner-approved calibrated live export across agreed assessment boundary"],
      coverageRatio: `${totalMetrics} / ${totalMetrics} schema fields (0 real sources)`,
      wholeBuildingValid: false,
    },
    metricChecks,
    rejectionReasons: [
      "Synthetic rehearsal passed structural field and unit checks, but synthetic fixtures NEVER qualify as real Green Mark operational evidence or certification credit.",
    ],
    nextAction: `Use this export pack as the intake checklist with ${indicator.proposedOwner} to obtain an approved non-synthetic extract.`,
  };
}

export function buildGreenMarkExport(
  evaluation: GreenMarkEvaluation,
  exportedAtUtc = "2026-12-13T00:00:00.000Z",
): GreenMarkReadinessExport {
  return {
    schema: GREEN_MARK_EXPORT_SCHEMA,
    exportedAtUtc,
    provenance: "study-readiness-pack",
    containsRealEvidence: false,
    qualifiedForVerification: false,
    certificationClaim: false,
    notice:
      "Readiness gap & synthetic gate check only. Simulated and fixture readings are explicitly excluded from Green Mark evidence. No score, credit or certification is claimed.",
    indicatorId: evaluation.indicator.id,
    indicatorName: evaluation.indicator.name,
    layer: evaluation.indicator.layer,
    probeId: evaluation.probeId,
    evaluationStatus: evaluation.status,
    badgeText: evaluation.badgeText,
    requiredMetrics: evaluation.indicator.requiredMetrics,
    proposedSources: evaluation.indicator.proposedSources,
    proposedOwner: evaluation.indicator.proposedOwner,
    boundary: evaluation.indicator.boundary,
    withholdRule: evaluation.indicator.withholdRule,
    scopedCoverage: evaluation.scopedCoverage,
    metricChecks: evaluation.metricChecks,
    rejectionReasons: evaluation.rejectionReasons,
    linkedDeviceIds: evaluation.indicator.linkedDeviceIds,
    linkedPointIds: evaluation.indicator.linkedPointIds,
  };
}

const VALID_GREEN_MARK_STATUSES = new Set<GreenMarkEvidenceStatus>([
  "missing-evidence",
  "rejected-partial",
  "rejected-incompatible",
  "rejected-missing",
  "rehearsal-schema-pass",
]);
const VALID_METRIC_CHECK_STATUSES = new Set<MetricCheckResult["status"]>([
  "schema-ok",
  "missing",
  "rejected",
]);

const VALID_LAYERS = new Set<string>(layers);
const VALID_ZONES = new Set<string>(zones.map((z) => z.id));
const VALID_DEVICE_IDS = new Set<string>(register.features.map((f) => f.id));

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidRequiredMetricSpec(item: unknown): boolean {
  if (!item || typeof item !== "object" || Array.isArray(item)) return false;
  const m = item as Record<string, unknown>;
  return (
    isNonEmptyString(m.key) &&
    isNonEmptyString(m.label) &&
    isNonEmptyString(m.unit) &&
    isNonEmptyString(m.note)
  );
}

function isValidMetricCheckItem(item: unknown): boolean {
  if (!item || typeof item !== "object" || Array.isArray(item)) return false;
  const c = item as Record<string, unknown>;
  return (
    isNonEmptyString(c.key) &&
    isNonEmptyString(c.label) &&
    isNonEmptyString(c.expectedUnit) &&
    isNonEmptyString(c.observed) &&
    VALID_METRIC_CHECK_STATUSES.has(c.status as MetricCheckResult["status"]) &&
    isNonEmptyString(c.statusText) &&
    isNonEmptyString(c.detail)
  );
}

export function isValidGreenMarkEvaluation(
  value: unknown,
  expected?: { indicatorId?: GreenMarkIndicatorId; probeId?: GreenMarkProbeId },
): value is GreenMarkEvaluation {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const ev = value as Record<string, unknown>;
  if (
    ev.provenance !== "study-readiness-gate" ||
    ev.qualifiedForVerification !== false ||
    ev.certificationClaim !== false ||
    typeof ev.schemaValid !== "boolean" ||
    !VALID_GREEN_MARK_STATUSES.has(ev.status as GreenMarkEvidenceStatus) ||
    ev.schemaValid !== (ev.status === "rehearsal-schema-pass") ||
    !probeById.has(ev.probeId as GreenMarkProbeId) ||
    !isNonEmptyString(ev.probeLabel) ||
    !isNonEmptyString(ev.badgeText) ||
    !isNonEmptyString(ev.nextAction)
  ) {
    return false;
  }
  if (expected?.probeId && ev.probeId !== expected.probeId) return false;

  const ind = ev.indicator as Record<string, unknown> | undefined;
  const canonicalIndicator =
    ind && typeof ind === "object" && !Array.isArray(ind)
      ? indicatorById.get(ind.id as GreenMarkIndicatorId)
      : undefined;
  if (
    !ind ||
    typeof ind !== "object" ||
    Array.isArray(ind) ||
    !canonicalIndicator ||
    ind.layer !== canonicalIndicator.layer ||
    !isNonEmptyString(ind.name) ||
    !isNonEmptyString(ind.proposedOwner) ||
    !isNonEmptyString(ind.boundary) ||
    !isNonEmptyString(ind.withholdRule) ||
    !isNonEmptyString(ind.candidateScope) ||
    !Array.isArray(ind.proposedSources) ||
    ind.proposedSources.length === 0 ||
    !ind.proposedSources.every(isNonEmptyString) ||
    !Array.isArray(ind.requiredMetrics) ||
    ind.requiredMetrics.length !== canonicalIndicator.requiredMetrics.length ||
    !ind.requiredMetrics.every(isValidRequiredMetricSpec) ||
    !Array.isArray(ind.linkedDeviceIds) ||
    ind.linkedDeviceIds.length === 0 ||
    !ind.linkedDeviceIds.every((id) => typeof id === "string" && VALID_DEVICE_IDS.has(id)) ||
    !Array.isArray(ind.linkedPointIds) ||
    !ind.linkedPointIds.every(isNonEmptyString)
  ) {
    return false;
  }
  if (expected?.indicatorId && ind.id !== expected.indicatorId) return false;

  const route = ind.primaryRoute as Record<string, unknown> | undefined;
  if (
    !route ||
    typeof route !== "object" ||
    Array.isArray(route) ||
    typeof route.layer !== "string" ||
    !VALID_LAYERS.has(route.layer) ||
    typeof route.zone !== "string" ||
    !VALID_ZONES.has(route.zone) ||
    typeof route.deviceId !== "string" ||
    !VALID_DEVICE_IDS.has(route.deviceId)
  ) {
    return false;
  }

  const coverage = ev.scopedCoverage as Record<string, unknown> | undefined;
  if (
    !coverage ||
    typeof coverage !== "object" ||
    Array.isArray(coverage) ||
    coverage.wholeBuildingValid !== false ||
    !isNonEmptyString(coverage.scopeLabel) ||
    !isNonEmptyString(coverage.coverageRatio) ||
    !Array.isArray(coverage.coveredMetrics) ||
    !coverage.coveredMetrics.every(isNonEmptyString) ||
    !Array.isArray(coverage.missingMetrics) ||
    !coverage.missingMetrics.every(isNonEmptyString)
  ) {
    return false;
  }

  if (
    !Array.isArray(ev.rejectionReasons) ||
    ev.rejectionReasons.length === 0 ||
    !ev.rejectionReasons.every(isNonEmptyString)
  ) {
    return false;
  }

  if (
    !Array.isArray(ev.metricChecks) ||
    ev.metricChecks.length !== canonicalIndicator.requiredMetrics.length ||
    !ev.metricChecks.every(isValidMetricCheckItem)
  ) {
    return false;
  }
  return true;
}

export function validateGreenMarkExport(pack: GreenMarkReadinessExport): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!pack || typeof pack !== "object" || Array.isArray(pack)) {
    return { valid: false, errors: ["Green Mark export payload must be an object"] };
  }
  if (pack.schema !== GREEN_MARK_EXPORT_SCHEMA) {
    errors.push(`Unexpected export schema "${String(pack.schema)}"`);
  }
  if (pack.provenance !== "study-readiness-pack") {
    errors.push(`Export provenance must stay "study-readiness-pack"`);
  }
  if (pack.containsRealEvidence !== false) {
    errors.push("Study export must keep containsRealEvidence=false");
  }
  if (pack.qualifiedForVerification !== false) {
    errors.push("Study export must keep qualifiedForVerification=false");
  }
  if (pack.certificationClaim !== false) {
    errors.push("Study export must keep certificationClaim=false");
  }
  const canonicalIndicator = indicatorById.get(pack.indicatorId);
  if (!canonicalIndicator) {
    errors.push(`Unknown Green Mark indicator "${String(pack.indicatorId)}"`);
  } else if (pack.layer !== canonicalIndicator.layer) {
    errors.push(`Indicator layer "${String(pack.layer)}" does not match canonical "${canonicalIndicator.layer}"`);
  }
  if (!isNonEmptyString(pack.indicatorName)) {
    errors.push("Study export must carry a non-empty indicatorName");
  }
  if (!isNonEmptyString(pack.badgeText)) {
    errors.push("Study export must carry a non-empty badgeText");
  }
  if (!isNonEmptyString(pack.proposedOwner)) {
    errors.push("Study export must carry a non-empty proposedOwner");
  }
  if (!isNonEmptyString(pack.boundary)) {
    errors.push("Study export must carry a non-empty boundary");
  }
  if (!isNonEmptyString(pack.withholdRule)) {
    errors.push("Study export must carry a non-empty withholdRule");
  }
  if (
    !Array.isArray(pack.proposedSources) ||
    pack.proposedSources.length === 0 ||
    !pack.proposedSources.every(isNonEmptyString)
  ) {
    errors.push("Study export must list non-empty proposedSources");
  }
  if (
    !Array.isArray(pack.requiredMetrics) ||
    pack.requiredMetrics.length === 0 ||
    (canonicalIndicator && pack.requiredMetrics.length !== canonicalIndicator.requiredMetrics.length) ||
    !pack.requiredMetrics.every(isValidRequiredMetricSpec)
  ) {
    errors.push("Study export must list valid requiredMetrics matching the indicator");
  }
  if (
    !Array.isArray(pack.linkedDeviceIds) ||
    pack.linkedDeviceIds.length === 0 ||
    !pack.linkedDeviceIds.every((id) => typeof id === "string" && VALID_DEVICE_IDS.has(id))
  ) {
    errors.push("Study export must list valid canonical linkedDeviceIds");
  }
  if (!Array.isArray(pack.linkedPointIds) || !pack.linkedPointIds.every(isNonEmptyString)) {
    errors.push("Study export linkedPointIds must be an array of non-empty strings");
  }
  if (!probeById.has(pack.probeId)) {
    errors.push(`Unknown Green Mark probe "${String(pack.probeId)}"`);
  }
  if (!VALID_GREEN_MARK_STATUSES.has(pack.evaluationStatus)) {
    errors.push(`Unsupported Green Mark evaluationStatus "${String(pack.evaluationStatus)}"`);
  }
  if (parseCanonicalUtc(pack.exportedAtUtc) === undefined) {
    errors.push(`Non-canonical exportedAtUtc "${String(pack.exportedAtUtc)}"`);
  }
  if (
    !pack.scopedCoverage ||
    typeof pack.scopedCoverage !== "object" ||
    Array.isArray(pack.scopedCoverage)
  ) {
    errors.push("Study export must carry a valid scopedCoverage object");
  } else {
    if (pack.scopedCoverage.wholeBuildingValid !== false) {
      errors.push("Study export must keep scopedCoverage.wholeBuildingValid=false");
    }
    if (!isNonEmptyString(pack.scopedCoverage.scopeLabel)) {
      errors.push("Study export must carry a non-empty scopedCoverage.scopeLabel");
    }
    if (!isNonEmptyString(pack.scopedCoverage.coverageRatio)) {
      errors.push("Study export must carry a non-empty scopedCoverage.coverageRatio");
    }
    if (
      !Array.isArray(pack.scopedCoverage.coveredMetrics) ||
      !pack.scopedCoverage.coveredMetrics.every(isNonEmptyString) ||
      !Array.isArray(pack.scopedCoverage.missingMetrics) ||
      !pack.scopedCoverage.missingMetrics.every(isNonEmptyString)
    ) {
      errors.push("Study export scopedCoverage metrics lists must contain non-empty strings");
    }
  }
  if (
    !Array.isArray(pack.metricChecks) ||
    pack.metricChecks.length === 0 ||
    (canonicalIndicator && pack.metricChecks.length !== canonicalIndicator.requiredMetrics.length) ||
    !pack.metricChecks.every(isValidMetricCheckItem)
  ) {
    errors.push("Study export must list valid required metric checks");
  }
  if (
    !Array.isArray(pack.rejectionReasons) ||
    pack.rejectionReasons.length === 0 ||
    !pack.rejectionReasons.every(isNonEmptyString)
  ) {
    errors.push("Study export must state explicit rejection or withholding reasons");
  }
  if (typeof pack.notice !== "string" || pack.notice.trim().length === 0) {
    errors.push("Study export must carry an explicit non-certification notice");
  }
  return { valid: errors.length === 0, errors };
}

export function greenMarkSummary() {
  return {
    schema: GREEN_MARK_SUMMARY_SCHEMA,
    provenance: "study-readiness-gate" as const,
    certificationClaim: false as const,
    qualifiedForVerification: false as const,
    indicatorCount: greenMarkIndicators.length,
    recommendedFirstStep: "iaq" as const,
    defaultEvaluation: evaluateGreenMarkEvidence("iaq", "unconnected"),
    indicators: greenMarkIndicators.map((i) => ({
      id: i.id,
      layer: i.layer,
      name: i.name,
      proposedOwner: i.proposedOwner,
      requiredMetricCount: i.requiredMetrics.length,
      linkedDeviceIds: i.linkedDeviceIds,
    })),
  };
}
