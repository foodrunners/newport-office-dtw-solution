import { parseCanonicalUtc } from "./observation.ts";

export const CHANGI_SUMMARY_SCHEMA = "newport.changi-transport-summary.v1";
export const CHANGI_EXPORT_SCHEMA = "newport.changi-transport-export.v1";

export type TransportMode = "rail" | "road";
export type ChangiTerminal = "T1" | "T2" | "T3" | "T4";

export type TransportModality =
  | "scheduled"
  | "predicted"
  | "observed-position"
  | "illustrative-motion";

export type TransportScenarioId =
  | "unconnected"
  | "rail-cancellation"
  | "rail-missing-leg"
  | "rail-after-midnight"
  | "rail-stale-update"
  | "road-missing-segment"
  | "road-closure-stale"
  | "fictional-rehearsal-complete";

export type LegComponent = "walk" | "wait" | "transfer" | "travel";

export type LegGateStatus =
  | "unconnected"
  | "cancelled"
  | "closed"
  | "missing"
  | "stale"
  | "out-of-calendar"
  | "rejected"
  | "fictional-pass";

export type ItineraryGateStatus =
  | "withheld-unconnected"
  | "suppressed-cancelled"
  | "suppressed-missing-leg"
  | "suppressed-stale"
  | "suppressed-after-midnight"
  | "suppressed-road-closure"
  | "rejected-invalid"
  | "fictional-rehearsal-pass";

export type ModalitySpec = Readonly<{
  id: TransportModality;
  label: string;
  badge: string;
  connectedInStudy: false;
  description: string;
}>;

export const TRANSPORT_MODALITIES: readonly ModalitySpec[] = [
  {
    id: "scheduled",
    label: "Scheduled timetable",
    badge: "SCHEDULED",
    connectedInStudy: false,
    description:
      "Static dated schedule (SMRT snapshot or local GTFS ZIP). Not live; carries no disruption or vehicle position proof.",
  },
  {
    id: "predicted",
    label: "Disruption / arrival prediction",
    badge: "PREDICTED",
    connectedInStudy: false,
    description:
      "Estimated time or disruption update subject to strict freshness expiry and cancellation overlay. An ETA is never a vehicle position.",
  },
  {
    id: "observed-position",
    label: "Observed position / road sensor",
    badge: "OBSERVED POSITION",
    connectedInStudy: false,
    description:
      "Time-stamped vehicle telemetry or permitted road-segment observation. None connected in Newport study.",
  },
  {
    id: "illustrative-motion",
    label: "Illustrative motion (demo)",
    badge: "ILLUSTRATIVE MOTION",
    connectedInStudy: false,
    description:
      "Diagrammatic train movement along mapped OSM track in Building and Site map. Independent of timetable, wall clock, ETA and real trains.",
  },
];

export const CHANGI_TERMINALS: readonly Readonly<{
  id: ChangiTerminal;
  label: string;
  requiresShuttle: boolean;
  railAccessNote: string;
  roadDropoffNote: string;
}>[] = [
  {
    id: "T1",
    label: "Terminal 1",
    requiresShuttle: false,
    railAccessNote: "CG2 Changi Airport station → Skytrain / pedestrian link to T1 (unverified duration).",
    roadDropoffNote: "Terminal 1 departure kerb drop-off → check-in concourse walk (unverified).",
  },
  {
    id: "T2",
    label: "Terminal 2",
    requiresShuttle: false,
    railAccessNote: "CG2 Changi Airport station → direct pedestrian link to T2 (unverified duration).",
    roadDropoffNote: "Terminal 2 departure kerb drop-off → check-in concourse walk (unverified).",
  },
  {
    id: "T3",
    label: "Terminal 3",
    requiresShuttle: false,
    railAccessNote: "CG2 Changi Airport station → direct pedestrian link to T3 (unverified duration).",
    roadDropoffNote: "Terminal 3 departure kerb drop-off → check-in concourse walk (unverified).",
  },
  {
    id: "T4",
    label: "Terminal 4 (shuttle transfer)",
    requiresShuttle: true,
    railAccessNote:
      "CG2 Changi Airport station → Terminal 2/4 shuttle bus transfer required (separate transfer leg; never collapsed).",
    roadDropoffNote: "Terminal 4 departure kerb drop-off → check-in concourse walk (unverified).",
  },
];

export type TransportScenarioMeta = Readonly<{
  id: TransportScenarioId;
  label: string;
  shortLabel: string;
  defaultMode: TransportMode;
  appliesTo: readonly TransportMode[];
  description: string;
}>;

export const changiScenarios: readonly TransportScenarioMeta[] = [
  {
    id: "unconnected",
    label: "Current state · No live feed connected",
    shortLabel: "No live feed",
    defaultMode: "rail",
    appliesTo: ["rail", "road"],
    description: "Actual Newport baseline: zero LTA/SMRT/road feeds, zero ETAs, zero observed positions.",
  },
  {
    id: "rail-cancellation",
    label: "Rail · Cancelled branch leg (EW4 → CG2, fictional)",
    shortLabel: "Rail cancelled leg",
    defaultMode: "rail",
    appliesTo: ["rail"],
    description: "Fictional disruption update cancels Tanah Merah → Changi Airport connection; total suppressed.",
  },
  {
    id: "rail-missing-leg",
    label: "Rail · Missing walk & terminal-access legs (fictional)",
    shortLabel: "Rail missing leg",
    defaultMode: "rail",
    appliesTo: ["rail"],
    description: "Fictional trunk schedule exists, but Newport walk and terminal access remain missing; total suppressed.",
  },
  {
    id: "rail-after-midnight",
    label: "Rail · After-midnight 00:10 SGT past 23:21 last connection (fictional)",
    shortLabel: "After midnight",
    defaultMode: "rail",
    appliesTo: ["rail"],
    description: "Evaluated after EW15 regular 23:21 last Changi Airport connection; refuses to invent overnight rail.",
  },
  {
    id: "rail-stale-update",
    label: "Rail · Stale disruption update (180 s ≥ 120 s limit, fictional)",
    shortLabel: "Rail stale update",
    defaultMode: "rail",
    appliesTo: ["rail"],
    description: "Observation time exceeds freshness limit despite recent receipt; delayed receipt cannot freshen expired data.",
  },
  {
    id: "road-missing-segment",
    label: "Road · Masked ECP corridor segment (fictional)",
    shortLabel: "Road missing segment",
    defaultMode: "road",
    appliesTo: ["road"],
    description: "Masking one required ECP segment suppresses any unsupported door-to-terminal road total.",
  },
  {
    id: "road-closure-stale",
    label: "Road · Incident closure + stale ECP sample (fictional)",
    shortLabel: "Road closure + stale",
    defaultMode: "road",
    appliesTo: ["road"],
    description: "City approach closed by incident while ECP condition sample is 360 s old (≥ 300 s limit); total suppressed.",
  },
  {
    id: "fictional-rehearsal-complete",
    label: "Fictional gate rehearsal · All legs fresh (still NOT a real ETA)",
    shortLabel: "Fictional rehearsal",
    defaultMode: "rail",
    appliesTo: ["rail", "road"],
    description: "Exercises complete leg & freshness gates synthetically; separates walk/wait/transfer/travel without real ETA.",
  },
];

export type TransportLegInput = Readonly<{
  id: string;
  label: string;
  component: LegComponent;
  modality: TransportModality | "unconnected";
  source: string;
  provenance: "unconnected" | "fictional-study-fixture";
  observedAtUtc: string | null;
  receivedAtUtc: string | null;
  maxAgeMs: number | null;
  durationMinutes: number | null;
  cancelled: boolean;
  closed: boolean;
  serviceDateCovered: boolean;
  throughTrainClaimed?: boolean;
  liveClaimed?: boolean;
  note: string;
}>;

export type TransportItineraryInput = Readonly<{
  mode: TransportMode;
  scenarioId: TransportScenarioId;
  terminal: ChangiTerminal;
  evaluatedAtUtc: string;
  legs: readonly TransportLegInput[];
}>;

export type LegGateResult = Readonly<{
  id: string;
  label: string;
  component: LegComponent;
  modality: TransportModality | "unconnected";
  modalityBadge: string;
  source: string;
  provenance: "unconnected" | "fictional-study-fixture";
  observedAtUtc: string | null;
  observedAtSgt: string | null;
  receivedAtUtc: string | null;
  ageSeconds: number | null;
  maxAgeSeconds: number | null;
  status: LegGateStatus;
  statusText: string;
  durationMinutes: number | null;
  reason: string;
  note: string;
}>;

export type RehearsalBreakdown = Readonly<{
  walkMinutes: number;
  waitMinutes: number;
  transferMinutes: number;
  travelMinutes: number;
  flightAllowanceNote: string;
}>;

export type TransportEvaluation = Readonly<{
  mode: TransportMode;
  scenarioId: TransportScenarioId;
  scenarioLabel: string;
  terminal: ChangiTerminal;
  evaluatedAtUtc: string;
  evaluatedAtSgt: string;
  status: ItineraryGateStatus;
  badgeText: string;
  liveFeedConnected: false;
  isRealEta: false;
  isObservedPosition: false;
  isThroughTrain: false;
  qualifiedForOperationalUse: false;
  busExpansionDeferred: true;
  provenance: "unconnected-study" | "fictional-study-fixture";
  liveEtaMinutes: null;
  rehearsalMinutes: number | null;
  breakdown: RehearsalBreakdown | null;
  requiredLegCount: number;
  passedLegCount: number;
  legs: readonly LegGateResult[];
  suppressionReasons: readonly string[];
  nextAction: string;
}>;

export type ChangiTransportExport = Readonly<{
  schema: typeof CHANGI_EXPORT_SCHEMA;
  exportedAtUtc: string;
  provenance: "fictional-study-gate";
  liveFeedConnected: false;
  containsRealEta: false;
  containsObservedPositions: false;
  containsLiveTraffic: false;
  throughTrainClaimed: false;
  qualifiedForOperationalUse: false;
  busExpansionDeferred: true;
  notice: string;
  mode: TransportMode;
  scenarioId: TransportScenarioId;
  terminal: ChangiTerminal;
  evaluatedAtUtc: string;
  evaluatedAtSgt: string;
  status: ItineraryGateStatus;
  badgeText: string;
  liveEtaMinutes: null;
  rehearsalMinutes: number | null;
  breakdown: RehearsalBreakdown | null;
  requiredLegCount: number;
  passedLegCount: number;
  legs: readonly LegGateResult[];
  suppressionReasons: readonly string[];
}>;

const REQUIRED_LEGS: Record<TransportMode, readonly { id: string; label: string; component: LegComponent }[]> = {
  rail: [
    { id: "walk-to-station", label: "Newport exit → EW15 Exit A", component: "walk" },
    { id: "rail-trunk", label: "EW15 Tanjong Pagar → EW4 Tanah Merah", component: "travel" },
    {
      id: "rail-transfer",
      label: "EW4 transfer + CG1/CG2 Changi Airport branch (connection, not through train)",
      component: "transfer",
    },
    { id: "terminal-access", label: "CG2 Changi Airport → Selected terminal", component: "walk" },
  ],
  road: [
    { id: "pickup-access", label: "Approved Newport pickup point + wait", component: "wait" },
    { id: "road-city-link", label: "Anson / Keppel Rd → MCE / ECP approach", component: "travel" },
    { id: "road-ecp-corridor", label: "ECP Eastbound → Changi Airport Blvd corridor", component: "travel" },
    { id: "terminal-dropoff", label: "Selected terminal drop-off + entry walk", component: "walk" },
  ],
};

const scenarioById = new Map(changiScenarios.map((s) => [s.id, s]));
const terminalById = new Map(CHANGI_TERMINALS.map((t) => [t.id, t]));
const modalityBadgeMap = new Map<TransportModality | "unconnected", string>([
  ["scheduled", "SCHEDULED"],
  ["predicted", "PREDICTED"],
  ["observed-position", "OBSERVED POSITION"],
  ["illustrative-motion", "ILLUSTRATIVE MOTION"],
  ["unconnected", "UNCONNECTED"],
]);

export function resolveTransportMode(raw?: string): TransportMode {
  return raw === "road" ? "road" : "rail";
}

export function resolveChangiTerminal(raw?: string): ChangiTerminal {
  return raw && terminalById.has(raw as ChangiTerminal) ? (raw as ChangiTerminal) : "T3";
}

export function resolveTransportScenario(raw?: string): TransportScenarioId {
  return raw && scenarioById.has(raw as TransportScenarioId)
    ? (raw as TransportScenarioId)
    : "unconnected";
}

export function resolveTravelSelection(
  selected?: string,
  zone?: string,
  layer?: string,
): { mode: TransportMode; scenarioId: TransportScenarioId; terminal: ChangiTerminal } {
  if (selected === "rail" || selected === "road") {
    const scenarioId = resolveTransportScenario(zone);
    const meta = scenarioById.get(scenarioId);
    const reconciled = meta?.appliesTo.includes(selected) ? scenarioId : "unconnected";
    return {
      mode: selected,
      scenarioId: reconciled,
      terminal: resolveChangiTerminal(layer),
    };
  }
  const scenarioId = resolveTransportScenario(selected);
  const meta = scenarioById.get(scenarioId);
  return {
    mode: meta?.defaultMode ?? "rail",
    scenarioId,
    terminal: resolveChangiTerminal(zone),
  };
}

export function formatUtcToSgt(utcIso: string): string {
  const ms = parseCanonicalUtc(utcIso);
  if (ms === undefined) return "Invalid UTC";
  const sgt = new Date(ms + 8 * 3600 * 1000);
  const y = sgt.getUTCFullYear();
  const mo = String(sgt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(sgt.getUTCDate()).padStart(2, "0");
  const h = String(sgt.getUTCHours()).padStart(2, "0");
  const mi = String(sgt.getUTCMinutes()).padStart(2, "0");
  const s = String(sgt.getUTCSeconds()).padStart(2, "0");
  return `${y}-${mo}-${d} ${h}:${mi}:${s} SGT`;
}

function terminalAccessComponent(terminal: ChangiTerminal): LegComponent {
  return terminal === "T4" ? "transfer" : "walk";
}

function terminalAccessMinutes(terminal: ChangiTerminal): number {
  return terminal === "T4" ? 14 : terminal === "T1" ? 8 : 5;
}

export function buildFictionalScenarioInput(
  mode: TransportMode,
  scenarioId: TransportScenarioId,
  terminal: ChangiTerminal = "T3",
): TransportItineraryInput {
  const tSpec = terminalById.get(terminal) ?? CHANGI_TERMINALS[2];
  const baseObserved = "2026-12-13T01:00:00.000Z"; // 09:00:00 SGT
  const baseReceived = "2026-12-13T01:00:02.000Z";
  const baseEvaluated = "2026-12-13T01:00:45.000Z"; // 45s age (< 120s & < 300s)

  if (mode === "rail") {
    const tLabel = `CG2 Changi Airport → ${tSpec.label}${tSpec.requiresShuttle ? " (shuttle bus)" : ""}`;
    if (scenarioId === "unconnected") {
      return {
        mode,
        scenarioId,
        terminal,
        evaluatedAtUtc: baseEvaluated,
        legs: [
          {
            id: "walk-to-station",
            label: "Newport exit → EW15 Exit A (~400 m straight line, unverified walk)",
            component: "walk",
            modality: "unconnected",
            source: "none",
            provenance: "unconnected",
            observedAtUtc: null,
            receivedAtUtc: null,
            maxAgeMs: null,
            durationMinutes: null,
            cancelled: false,
            closed: false,
            serviceDateCovered: false,
            note: "Straight-line distance is not an accessible walking path or luggage duration.",
          },
          {
            id: "rail-trunk",
            label: "EW15 Tanjong Pagar → EW4 Tanah Merah (East-West Line)",
            component: "travel",
            modality: "unconnected",
            source: "none",
            provenance: "unconnected",
            observedAtUtc: null,
            receivedAtUtc: null,
            maxAgeMs: 120_000,
            durationMinutes: null,
            cancelled: false,
            closed: false,
            serviceDateCovered: false,
            note: "No authorised GTFS export or live LTA disruption feed connected; regular last Changi connection 23:21 SGT.",
          },
          {
            id: "rail-transfer",
            label: "EW4 Tanah Merah transfer + CG1/CG2 Changi Airport branch (connection, not through train)",
            component: "transfer",
            modality: "unconnected",
            source: "none",
            provenance: "unconnected",
            observedAtUtc: null,
            receivedAtUtc: null,
            maxAgeMs: 120_000,
            durationMinutes: null,
            cancelled: false,
            closed: false,
            serviceDateCovered: false,
            note: "EW15 to Changi Airport requires changing trains at Tanah Merah (EW4); never a through train.",
          },
          {
            id: "terminal-access",
            label: tLabel,
            component: terminalAccessComponent(terminal),
            modality: "unconnected",
            source: "none",
            provenance: "unconnected",
            observedAtUtc: null,
            receivedAtUtc: null,
            maxAgeMs: null,
            durationMinutes: null,
            cancelled: false,
            closed: false,
            serviceDateCovered: false,
            note: tSpec.railAccessNote,
          },
        ],
      };
    }

    const completeRail: TransportLegInput[] = [
      {
        id: "walk-to-station",
        label: "Newport exit → EW15 Exit A (fictional accessible walk)",
        component: "walk",
        modality: "scheduled",
        source: "fictional-walk-audit-fixture",
        provenance: "fictional-study-fixture",
        observedAtUtc: baseObserved,
        receivedAtUtc: baseReceived,
        maxAgeMs: null,
        durationMinutes: 6,
        cancelled: false,
        closed: false,
        serviceDateCovered: true,
        note: "Fictional study walk allowance only — real accessible route with luggage is not surveyed.",
      },
      {
        id: "rail-trunk",
        label: "EW15 Tanjong Pagar → EW4 Tanah Merah (fictional GTFS + disruption check)",
        component: "travel",
        modality: "predicted",
        source: "fictional-lta-disruption-fixture",
        provenance: "fictional-study-fixture",
        observedAtUtc: baseObserved,
        receivedAtUtc: baseReceived,
        maxAgeMs: 120_000,
        durationMinutes: 27,
        cancelled: false,
        closed: false,
        serviceDateCovered: true,
        note: "Fictional trunk leg + freshness check (max age 120 s). Not a live LTA arrival or train position.",
      },
      {
        id: "rail-transfer",
        label: "EW4 Tanah Merah transfer + CG1/CG2 Changi Airport branch (connection, not through train)",
        component: "transfer",
        modality: "scheduled",
        source: "fictional-gtfs-branch-fixture",
        provenance: "fictional-study-fixture",
        observedAtUtc: baseObserved,
        receivedAtUtc: baseReceived,
        maxAgeMs: 120_000,
        durationMinutes: 13,
        cancelled: false,
        closed: false,
        serviceDateCovered: true,
        note: "Fictional transfer wait + branch travel at Tanah Merah (EW4). Explicit connection, never a through train.",
      },
      {
        id: "terminal-access",
        label: tLabel,
        component: terminalAccessComponent(terminal),
        modality: "scheduled",
        source: "fictional-terminal-transfer-fixture",
        provenance: "fictional-study-fixture",
        observedAtUtc: baseObserved,
        receivedAtUtc: baseReceived,
        maxAgeMs: null,
        durationMinutes: terminalAccessMinutes(terminal),
        cancelled: false,
        closed: false,
        serviceDateCovered: true,
        note: `${tSpec.railAccessNote} Fictional rehearsal value only.`,
      },
    ];

    if (scenarioId === "rail-cancellation") {
      return {
        mode,
        scenarioId,
        terminal,
        evaluatedAtUtc: baseEvaluated,
        legs: completeRail.map((leg) =>
          leg.id === "rail-transfer"
            ? {
                ...leg,
                modality: "predicted",
                durationMinutes: null,
                cancelled: true,
                note: "Fictional disruption update cancels EW4 → CG2 Changi Airport branch connection; cancelled leg disappears and total is suppressed.",
              }
            : leg,
        ),
      };
    }

    if (scenarioId === "rail-missing-leg") {
      return {
        mode,
        scenarioId,
        terminal,
        evaluatedAtUtc: baseEvaluated,
        legs: completeRail.map((leg) =>
          leg.id === "walk-to-station" || leg.id === "terminal-access"
            ? {
                ...leg,
                durationMinutes: null,
                note: "Missing leg duration / update in fictional dataset — stays explicitly unknown, never 0 min.",
              }
            : leg,
        ),
      };
    }

    if (scenarioId === "rail-after-midnight") {
      const afterMidnight = "2026-12-13T16:10:00.000Z"; // 00:10:00 SGT (+1 day), past EW15 23:21 last Changi connection
      return {
        mode,
        scenarioId,
        terminal,
        evaluatedAtUtc: afterMidnight,
        legs: completeRail.map((leg) =>
          leg.id === "rail-trunk" || leg.id === "rail-transfer"
            ? {
                ...leg,
                observedAtUtc: "2026-12-13T16:09:30.000Z",
                receivedAtUtc: "2026-12-13T16:09:32.000Z",
                durationMinutes: null,
                serviceDateCovered: false,
                note: "00:10 SGT is past EW15 regular last Changi Airport connection (23:21 SGT); no overnight through or branch train invented.",
              }
            : {
                ...leg,
                observedAtUtc: "2026-12-13T16:09:30.000Z",
                receivedAtUtc: "2026-12-13T16:09:32.000Z",
              },
        ),
      };
    }

    if (scenarioId === "rail-stale-update") {
      // Observed 180s before evaluation (01:03:00Z), even though received only 5s ago (01:02:55Z)
      return {
        mode,
        scenarioId,
        terminal,
        evaluatedAtUtc: "2026-12-13T01:03:00.000Z",
        legs: completeRail.map((leg) =>
          leg.id === "rail-trunk"
            ? {
                ...leg,
                observedAtUtc: "2026-12-13T01:00:00.000Z",
                receivedAtUtc: "2026-12-13T01:02:55.000Z",
                maxAgeMs: 120_000,
                note: "Fictional disruption update observed 180 s ago (received 5 s ago): delayed receipt cannot freshen expired source timestamp.",
              }
            : {
                ...leg,
                observedAtUtc: "2026-12-13T01:02:30.000Z",
                receivedAtUtc: "2026-12-13T01:02:32.000Z",
              },
        ),
      };
    }

    if (scenarioId === "fictional-rehearsal-complete") {
      return {
        mode,
        scenarioId,
        terminal,
        evaluatedAtUtc: baseEvaluated,
        legs: completeRail,
      };
    }

    // Fallback when a road-labelled scenario is requested in rail mode: fail closed on missing leg
    return {
      mode,
      scenarioId,
      terminal,
      evaluatedAtUtc: baseEvaluated,
      legs: completeRail.map((leg) =>
        leg.id === "rail-transfer"
          ? { ...leg, durationMinutes: null, note: "Leg withheld in cross-mode scenario check." }
          : leg,
      ),
    };
  }

  // Road conditions mode
  if (scenarioId === "unconnected") {
    return {
      mode,
      scenarioId,
      terminal,
      evaluatedAtUtc: baseEvaluated,
      legs: [
        {
          id: "pickup-access",
          label: "Approved Newport pickup point + wait",
          component: "wait",
          modality: "unconnected",
          source: "none",
          provenance: "unconnected",
          observedAtUtc: null,
          receivedAtUtc: null,
          maxAgeMs: null,
          durationMinutes: null,
          cancelled: false,
          closed: false,
          serviceDateCovered: false,
          note: "Pickup location and wait time are not evidenced in the static study map.",
        },
        {
          id: "road-city-link",
          label: "Anson / Keppel Rd → MCE / ECP approach",
          component: "travel",
          modality: "unconnected",
          source: "none",
          provenance: "unconnected",
          observedAtUtc: null,
          receivedAtUtc: null,
          maxAgeMs: 300_000,
          durationMinutes: null,
          cancelled: false,
          closed: false,
          serviceDateCovered: false,
          note: "No permitted LTA road-condition dataset or routable network connected.",
        },
        {
          id: "road-ecp-corridor",
          label: "ECP Eastbound → Changi Airport Blvd corridor",
          component: "travel",
          modality: "unconnected",
          source: "none",
          provenance: "unconnected",
          observedAtUtc: null,
          receivedAtUtc: null,
          maxAgeMs: 300_000,
          durationMinutes: null,
          cancelled: false,
          closed: false,
          serviceDateCovered: false,
          note: "Road conditions alone do not establish journey duration without validated routing and segment coverage.",
        },
        {
          id: "terminal-dropoff",
          label: `${tSpec.label} kerb drop-off + entry walk`,
          component: "walk",
          modality: "unconnected",
          source: "none",
          provenance: "unconnected",
          observedAtUtc: null,
          receivedAtUtc: null,
          maxAgeMs: null,
          durationMinutes: null,
          cancelled: false,
          closed: false,
          serviceDateCovered: false,
          note: tSpec.roadDropoffNote,
        },
      ],
    };
  }

  const completeRoad: TransportLegInput[] = [
    {
      id: "pickup-access",
      label: "Approved Newport pickup point + wait (fictional)",
      component: "wait",
      modality: "predicted",
      source: "fictional-pickup-fixture",
      provenance: "fictional-study-fixture",
      observedAtUtc: baseObserved,
      receivedAtUtc: baseReceived,
      maxAgeMs: 300_000,
      durationMinutes: 5,
      cancelled: false,
      closed: false,
      serviceDateCovered: true,
      note: "Fictional pickup wait only — no ride-hailing or taxi feed connected.",
    },
    {
      id: "road-city-link",
      label: "Anson / Keppel Rd → MCE / ECP approach (fictional segment)",
      component: "travel",
      modality: "predicted",
      source: "fictional-road-corridor-fixture",
      provenance: "fictional-study-fixture",
      observedAtUtc: baseObserved,
      receivedAtUtc: baseReceived,
      maxAgeMs: 300_000,
      durationMinutes: 8,
      cancelled: false,
      closed: false,
      serviceDateCovered: true,
      note: "Fictional city-approach segment estimate (max age 300 s). Not live LTA traffic.",
    },
    {
      id: "road-ecp-corridor",
      label: "ECP Eastbound → Changi Airport Blvd corridor (fictional segment)",
      component: "travel",
      modality: "predicted",
      source: "fictional-road-corridor-fixture",
      provenance: "fictional-study-fixture",
      observedAtUtc: baseObserved,
      receivedAtUtc: baseReceived,
      maxAgeMs: 300_000,
      durationMinutes: 17,
      cancelled: false,
      closed: false,
      serviceDateCovered: true,
      note: "Fictional ECP corridor segment estimate (max age 300 s). Not observed GPS traffic.",
    },
    {
      id: "terminal-dropoff",
      label: `${tSpec.label} kerb drop-off + entry walk (fictional)`,
      component: "walk",
      modality: "scheduled",
      source: "fictional-terminal-dropoff-fixture",
      provenance: "fictional-study-fixture",
      observedAtUtc: baseObserved,
      receivedAtUtc: baseReceived,
      maxAgeMs: null,
      durationMinutes: terminal === "T4" ? 5 : 4,
      cancelled: false,
      closed: false,
      serviceDateCovered: true,
      note: `${tSpec.roadDropoffNote} Fictional rehearsal value only.`,
    },
  ];

  if (scenarioId === "road-missing-segment") {
    return {
      mode,
      scenarioId,
      terminal,
      evaluatedAtUtc: baseEvaluated,
      legs: completeRoad.map((leg) =>
        leg.id === "road-ecp-corridor"
          ? {
              ...leg,
              durationMinutes: null,
              note: "Required ECP Eastbound corridor segment masked/missing — total strictly suppressed rather than estimated.",
            }
          : leg,
      ),
    };
  }

  if (scenarioId === "road-closure-stale") {
    return {
      mode,
      scenarioId,
      terminal,
      evaluatedAtUtc: "2026-12-13T01:06:00.000Z", // 360s after 01:00:00Z (>= 300s road limit)
      legs: completeRoad.map((leg) =>
        leg.id === "road-city-link"
          ? {
              ...leg,
              observedAtUtc: "2026-12-13T01:05:30.000Z",
              receivedAtUtc: "2026-12-13T01:05:32.000Z",
              durationMinutes: null,
              closed: true,
              note: "Fictional incident / carriageway closure on MCE/ECP approach; invalidates corridor total.",
            }
          : leg.id === "road-ecp-corridor"
            ? {
                ...leg,
                observedAtUtc: "2026-12-13T01:00:00.000Z",
                receivedAtUtc: "2026-12-13T01:05:50.000Z",
                maxAgeMs: 300_000,
                note: "Fictional ECP road sample observed 360 s ago (≥ 300 s limit) despite recent receipt; marked stale.",
              }
            : {
                ...leg,
                observedAtUtc: "2026-12-13T01:05:30.000Z",
                receivedAtUtc: "2026-12-13T01:05:32.000Z",
              },
      ),
    };
  }

  if (scenarioId === "fictional-rehearsal-complete") {
    return {
      mode,
      scenarioId,
      terminal,
      evaluatedAtUtc: baseEvaluated,
      legs: completeRoad,
    };
  }

  // Fallback for rail-labelled scenario requested in road mode: fail closed
  return {
    mode,
    scenarioId,
    terminal,
    evaluatedAtUtc: baseEvaluated,
    legs: completeRoad.map((leg) =>
      leg.id === "road-ecp-corridor"
        ? { ...leg, durationMinutes: null, note: "Corridor segment withheld in cross-mode scenario check." }
        : leg,
    ),
  };
}

export function evaluateTransportItinerary(input: TransportItineraryInput): TransportEvaluation {
  const validInput = Boolean(input && typeof input === "object" && !Array.isArray(input));
  const safeInput = validInput ? input : null;
  const mode = resolveTransportMode(safeInput?.mode);
  const terminal = resolveChangiTerminal(safeInput?.terminal);
  const scenario =
    (safeInput?.scenarioId ? scenarioById.get(safeInput.scenarioId) : undefined) ??
    changiScenarios[0];
  const requiredSpecs = REQUIRED_LEGS[mode];
  const rawEvaluatedAtUtc = typeof safeInput?.evaluatedAtUtc === "string" ? safeInput.evaluatedAtUtc : "";
  const evaluatedMs = parseCanonicalUtc(rawEvaluatedAtUtc);
  const evaluatedAtSgt = formatUtcToSgt(rawEvaluatedAtUtc);

  const inputById = new Map<string, TransportLegInput>();
  let duplicateOrInvalid = !validInput;
  const reasons: string[] = [];
  if (!validInput) {
    reasons.push("Invalid itinerary payload — fail closed.");
  } else if (!Array.isArray(safeInput?.legs)) {
    duplicateOrInvalid = true;
    reasons.push("Itinerary legs must be an array — fail closed.");
  } else {
    for (const leg of safeInput.legs) {
      if (
        !leg ||
        typeof leg !== "object" ||
        Array.isArray(leg) ||
        typeof leg.id !== "string" ||
        leg.id.trim().length === 0
      ) {
        duplicateOrInvalid = true;
        reasons.push("Malformed leg entry in itinerary — fail closed.");
        continue;
      }
      if (inputById.has(leg.id)) duplicateOrInvalid = true;
      inputById.set(leg.id, leg);
    }
  }

  if (evaluatedMs === undefined) {
    duplicateOrInvalid = true;
    reasons.push("Invalid canonical UTC evaluation timestamp — fail closed.");
  }

  let hasUnconnected = false;
  let hasCancelled = false;
  let hasClosed = false;
  let hasMissing = false;
  let hasStale = false;
  let hasOutOfCalendar = false;
  let hasRejected = duplicateOrInvalid;
  let allUnconnected = true;

  const legResults: LegGateResult[] = requiredSpecs.map((req) => {
    const leg = inputById.get(req.id);
    if (!leg) {
      allUnconnected = false;
      hasMissing = true;
      reasons.push(`Required leg "${req.label}" is omitted from the itinerary — total suppressed.`);
      return {
        id: req.id,
        label: req.label,
        component: req.component,
        modality: "unconnected",
        modalityBadge: "UNCONNECTED",
        source: "none",
        provenance: "unconnected",
        observedAtUtc: null,
        observedAtSgt: null,
        receivedAtUtc: null,
        ageSeconds: null,
        maxAgeSeconds: null,
        status: "missing",
        statusText: "MISSING · REQUIRED LEG",
        durationMinutes: null,
        reason: "Required itinerary leg omitted; partial legs cannot be summed.",
        note: "Supply verified leg inputs before evaluating door-to-terminal completeness.",
      };
    }

    const modalityBadge = modalityBadgeMap.get(leg.modality) ?? "UNCONNECTED";
    if (leg.provenance !== "unconnected" || leg.modality !== "unconnected") {
      allUnconnected = false;
    }

    // Hard truthfulness guardrails
    if (mode === "rail" && leg.throughTrainClaimed === true) {
      hasRejected = true;
      const reason =
        "EW15 to Changi Airport is a connection at Tanah Merah (EW4), never a through train.";
      reasons.push(reason);
      return {
        id: leg.id,
        label: leg.label,
        component: leg.component,
        modality: leg.modality,
        modalityBadge,
        source: leg.source,
        provenance: leg.provenance,
        observedAtUtc: leg.observedAtUtc,
        observedAtSgt: leg.observedAtUtc ? formatUtcToSgt(leg.observedAtUtc) : null,
        receivedAtUtc: leg.receivedAtUtc,
        ageSeconds: null,
        maxAgeSeconds: leg.maxAgeMs === null ? null : Math.round(leg.maxAgeMs / 1000),
        status: "rejected",
        statusText: "REJECTED · THROUGH-TRAIN CLAIM",
        durationMinutes: null,
        reason,
        note: leg.note,
      };
    }

    if (leg.liveClaimed === true) {
      hasRejected = true;
      const reason =
        "No live LTA/SMRT/road API feed is authorised or connected in Newport study; live claim rejected.";
      reasons.push(reason);
      return {
        id: leg.id,
        label: leg.label,
        component: leg.component,
        modality: leg.modality,
        modalityBadge,
        source: leg.source,
        provenance: leg.provenance,
        observedAtUtc: leg.observedAtUtc,
        observedAtSgt: leg.observedAtUtc ? formatUtcToSgt(leg.observedAtUtc) : null,
        receivedAtUtc: leg.receivedAtUtc,
        ageSeconds: null,
        maxAgeSeconds: leg.maxAgeMs === null ? null : Math.round(leg.maxAgeMs / 1000),
        status: "rejected",
        statusText: "REJECTED · UNVERIFIED LIVE CLAIM",
        durationMinutes: null,
        reason,
        note: leg.note,
      };
    }

    if (leg.modality === "illustrative-motion" || leg.modality === "observed-position") {
      hasRejected = true;
      const reason =
        leg.modality === "illustrative-motion"
          ? "Illustrative track motion is diagrammatic only and cannot supply journey times or ETAs."
          : "No observed vehicle position or live road sensor feed is connected in Newport study.";
      reasons.push(reason);
      return {
        id: leg.id,
        label: leg.label,
        component: leg.component,
        modality: leg.modality,
        modalityBadge,
        source: leg.source,
        provenance: leg.provenance,
        observedAtUtc: leg.observedAtUtc,
        observedAtSgt: leg.observedAtUtc ? formatUtcToSgt(leg.observedAtUtc) : null,
        receivedAtUtc: leg.receivedAtUtc,
        ageSeconds: null,
        maxAgeSeconds: leg.maxAgeMs === null ? null : Math.round(leg.maxAgeMs / 1000),
        status: "rejected",
        statusText: "REJECTED · INVALID MODALITY",
        durationMinutes: null,
        reason,
        note: leg.note,
      };
    }

    if (leg.provenance === "unconnected" || leg.modality === "unconnected") {
      hasUnconnected = true;
      return {
        id: leg.id,
        label: leg.label,
        component: leg.component,
        modality: "unconnected",
        modalityBadge: "UNCONNECTED",
        source: "none",
        provenance: "unconnected",
        observedAtUtc: null,
        observedAtSgt: null,
        receivedAtUtc: null,
        ageSeconds: null,
        maxAgeSeconds: leg.maxAgeMs === null ? null : Math.round(leg.maxAgeMs / 1000),
        status: "unconnected",
        statusText: "UNCONNECTED · NO FEED",
        durationMinutes: null,
        reason: "No authorised source connected for this leg.",
        note: leg.note,
      };
    }

    // Validate timestamps & clock monotonicity
    const obsMs = leg.observedAtUtc === null ? undefined : parseCanonicalUtc(leg.observedAtUtc);
    const recMs = leg.receivedAtUtc === null ? undefined : parseCanonicalUtc(leg.receivedAtUtc);
    const maxAgeSec = leg.maxAgeMs === null ? null : Math.round(leg.maxAgeMs / 1000);

    if (
      evaluatedMs === undefined ||
      obsMs === undefined ||
      recMs === undefined ||
      recMs < obsMs ||
      obsMs > evaluatedMs ||
      (leg.maxAgeMs !== null && (!Number.isFinite(leg.maxAgeMs) || leg.maxAgeMs <= 0))
    ) {
      hasRejected = true;
      const reason =
        "Invalid or reversed UTC timestamp (receivedAt < observedAt or future observation) — fail closed.";
      reasons.push(`${leg.label}: ${reason}`);
      return {
        id: leg.id,
        label: leg.label,
        component: leg.component,
        modality: leg.modality,
        modalityBadge,
        source: leg.source,
        provenance: leg.provenance,
        observedAtUtc: leg.observedAtUtc,
        observedAtSgt: leg.observedAtUtc ? formatUtcToSgt(leg.observedAtUtc) : null,
        receivedAtUtc: leg.receivedAtUtc,
        ageSeconds: null,
        maxAgeSeconds: maxAgeSec,
        status: "rejected",
        statusText: "REJECTED · CLOCK / TIMESTAMP",
        durationMinutes: null,
        reason,
        note: leg.note,
      };
    }

    const ageMs = evaluatedMs - obsMs;
    const ageSeconds = Math.round(ageMs / 1000);

    // Explicit cancellation check
    if (leg.cancelled) {
      hasCancelled = true;
      const reason = `Cancelled leg (${leg.label}) removed from active itinerary; door-to-terminal total suppressed.`;
      reasons.push(reason);
      return {
        id: leg.id,
        label: leg.label,
        component: leg.component,
        modality: leg.modality,
        modalityBadge,
        source: leg.source,
        provenance: leg.provenance,
        observedAtUtc: leg.observedAtUtc,
        observedAtSgt: formatUtcToSgt(leg.observedAtUtc ?? ""),
        receivedAtUtc: leg.receivedAtUtc,
        ageSeconds,
        maxAgeSeconds: maxAgeSec,
        status: "cancelled",
        statusText: "CANCELLED · SUPPRESSED",
        durationMinutes: null,
        reason,
        note: leg.note,
      };
    }

    // Explicit road closure check
    if (leg.closed) {
      hasClosed = true;
      const reason = `Road closure / incident on "${leg.label}" invalidates corridor travel estimate.`;
      reasons.push(reason);
      return {
        id: leg.id,
        label: leg.label,
        component: leg.component,
        modality: leg.modality,
        modalityBadge,
        source: leg.source,
        provenance: leg.provenance,
        observedAtUtc: leg.observedAtUtc,
        observedAtSgt: formatUtcToSgt(leg.observedAtUtc ?? ""),
        receivedAtUtc: leg.receivedAtUtc,
        ageSeconds,
        maxAgeSeconds: maxAgeSec,
        status: "closed",
        statusText: "CLOSED · INCIDENT",
        durationMinutes: null,
        reason,
        note: leg.note,
      };
    }

    // Calendar / service-window boundary (e.g. after EW15 23:21 last Changi connection)
    if (!leg.serviceDateCovered) {
      hasOutOfCalendar = true;
      const reason = `Outside verified service window for "${leg.label}" (after EW15 23:21 regular Changi connection or uncovered service date).`;
      reasons.push(reason);
      return {
        id: leg.id,
        label: leg.label,
        component: leg.component,
        modality: leg.modality,
        modalityBadge,
        source: leg.source,
        provenance: leg.provenance,
        observedAtUtc: leg.observedAtUtc,
        observedAtSgt: formatUtcToSgt(leg.observedAtUtc ?? ""),
        receivedAtUtc: leg.receivedAtUtc,
        ageSeconds,
        maxAgeSeconds: maxAgeSec,
        status: "out-of-calendar",
        statusText: "OUT OF SERVICE WINDOW",
        durationMinutes: null,
        reason,
        note: leg.note,
      };
    }

    // Freshness gate strictly measured from observedAtUtc (never receivedAtUtc!)
    if (leg.maxAgeMs !== null && ageMs >= leg.maxAgeMs) {
      hasStale = true;
      const reason = `Stale source update on "${leg.label}": observed ${ageSeconds} s ago (limit ${maxAgeSec} s); delayed receipt cannot freshen expired data.`;
      reasons.push(reason);
      return {
        id: leg.id,
        label: leg.label,
        component: leg.component,
        modality: leg.modality,
        modalityBadge,
        source: leg.source,
        provenance: leg.provenance,
        observedAtUtc: leg.observedAtUtc,
        observedAtSgt: formatUtcToSgt(leg.observedAtUtc ?? ""),
        receivedAtUtc: leg.receivedAtUtc,
        ageSeconds,
        maxAgeSeconds: maxAgeSec,
        status: "stale",
        statusText: "STALE · EXPIRED",
        durationMinutes: null,
        reason,
        note: leg.note,
      };
    }

    // Missing duration check (never coerced to zero)
    if (leg.durationMinutes === null) {
      hasMissing = true;
      const reason = `Missing leg duration or update on "${leg.label}" — explicitly unknown, never treated as zero or normal.`;
      reasons.push(reason);
      return {
        id: leg.id,
        label: leg.label,
        component: leg.component,
        modality: leg.modality,
        modalityBadge,
        source: leg.source,
        provenance: leg.provenance,
        observedAtUtc: leg.observedAtUtc,
        observedAtSgt: formatUtcToSgt(leg.observedAtUtc ?? ""),
        receivedAtUtc: leg.receivedAtUtc,
        ageSeconds,
        maxAgeSeconds: maxAgeSec,
        status: "missing",
        statusText: "MISSING · UNKNOWN",
        durationMinutes: null,
        reason,
        note: leg.note,
      };
    }

    if (!Number.isFinite(leg.durationMinutes) || leg.durationMinutes < 0) {
      hasRejected = true;
      const reason = `Invalid negative or non-finite duration on "${leg.label}".`;
      reasons.push(reason);
      return {
        id: leg.id,
        label: leg.label,
        component: leg.component,
        modality: leg.modality,
        modalityBadge,
        source: leg.source,
        provenance: leg.provenance,
        observedAtUtc: leg.observedAtUtc,
        observedAtSgt: formatUtcToSgt(leg.observedAtUtc ?? ""),
        receivedAtUtc: leg.receivedAtUtc,
        ageSeconds,
        maxAgeSeconds: maxAgeSec,
        status: "rejected",
        statusText: "REJECTED · INVALID DURATION",
        durationMinutes: null,
        reason,
        note: leg.note,
      };
    }

    return {
      id: leg.id,
      label: leg.label,
      component: leg.component,
      modality: leg.modality,
      modalityBadge,
      source: leg.source,
      provenance: leg.provenance,
      observedAtUtc: leg.observedAtUtc,
      observedAtSgt: formatUtcToSgt(leg.observedAtUtc ?? ""),
      receivedAtUtc: leg.receivedAtUtc,
      ageSeconds,
      maxAgeSeconds: maxAgeSec,
      status: "fictional-pass",
      statusText: "FICTIONAL · GATE PASS",
      durationMinutes: leg.durationMinutes,
      reason: "Structural leg completeness and freshness gate passed on fictional fixture data only.",
      note: leg.note,
    };
  });

  const passedLegCount = legResults.filter((l) => l.status === "fictional-pass").length;

  let status: ItineraryGateStatus;
  let badgeText: string;
  let nextAction: string;

  if (hasRejected) {
    status = "rejected-invalid";
    badgeText = "[REJECTED · INVALID INPUT / CLAIM]";
    nextAction =
      "Correct invalid timestamps, modality tags or through-train assumptions before re-running the gate.";
  } else if (allUnconnected || (hasUnconnected && passedLegCount === 0)) {
    status = "withheld-unconnected";
    badgeText = "[WITHHELD · NO LIVE FEED]";
    reasons.push(
      mode === "rail"
        ? "No authorised train GTFS export, disruption update feed or verified walking/terminal transfer dataset is connected."
        : "No permitted LTA road-condition feed, routable network or verified pickup/drop-off model is connected.",
    );
    reasons.push(
      "Silence or absence of alerts never proves normal service; bus expansion remains deferred.",
    );
    nextAction =
      mode === "rail"
        ? "Obtain an authorised Singapore rail GTFS export + disruption permission (server-side key only), verify Newport-to-EW15 walk and CG2-to-terminal transfer."
        : "Confirm permitted road-segment observations, routable network and pickup/drop-off points before calculating any road journey range.";
  } else if (hasCancelled) {
    status = "suppressed-cancelled";
    badgeText = "[SUPPRESSED · LEG CANCELLED]";
    nextAction =
      "Check official SMRT / LTA disruption notices; cancelled legs are never replaced with assumed connections.";
  } else if (hasClosed) {
    status = "suppressed-road-closure";
    badgeText = "[SUPPRESSED · ROAD CLOSURE]";
    nextAction =
      "Check official LTA road closure advisories and verify alternate routable corridor before issuing any estimate.";
  } else if (hasOutOfCalendar) {
    status = "suppressed-after-midnight";
    badgeText = "[SUPPRESSED · AFTER LAST CONNECTION]";
    nextAction =
      "EW15 regular last Changi Airport connection is 23:21 SGT; confirm special eve/holiday hours directly with SMRT or evaluate road alternatives once authorised.";
  } else if (hasStale) {
    status = "suppressed-stale";
    badgeText = "[SUPPRESSED · STALE UPDATE]";
    nextAction =
      "Wait for a fresh source-timestamped update inside the freshness window; stale inputs are never displayed as current conditions.";
  } else if (hasMissing || hasUnconnected || passedLegCount < requiredSpecs.length) {
    status = "suppressed-missing-leg";
    badgeText = "[SUPPRESSED · MISSING LEG]";
    nextAction =
      "Supply all required door-to-terminal legs (walk, wait, trunk/corridor, transfer and terminal access) before computing a total.";
  } else {
    status = "fictional-rehearsal-pass";
    badgeText = "[FICTIONAL REHEARSAL · NOT REAL ETA]";
    reasons.push(
      "All 4 required legs passed structural completeness and freshness checks on FICTIONAL study data — this is NOT a real travel time, live ETA, observed position or traffic report.",
    );
    nextAction =
      "Keep flight/check-in safety allowance separate; replace fictional fixtures with owner-authorised, licensed LTA/operator feeds behind a server-side adapter before operational use.";
  }

  let rehearsalMinutes: number | null = null;
  let breakdown: RehearsalBreakdown | null = null;
  if (status === "fictional-rehearsal-pass") {
    let walkMinutes = 0;
    let waitMinutes = 0;
    let transferMinutes = 0;
    let travelMinutes = 0;
    for (const leg of legResults) {
      const m = leg.durationMinutes ?? 0;
      if (leg.component === "walk") walkMinutes += m;
      else if (leg.component === "wait") waitMinutes += m;
      else if (leg.component === "transfer") transferMinutes += m;
      else travelMinutes += m;
    }
    rehearsalMinutes = walkMinutes + waitMinutes + transferMinutes + travelMinutes;
    breakdown = {
      walkMinutes,
      waitMinutes,
      transferMinutes,
      travelMinutes,
      flightAllowanceNote:
        "Flight check-in, baggage drop and security safety allowance are kept strictly separate and excluded from leg totals.",
    };
  }

  return {
    mode,
    scenarioId: scenario.id,
    scenarioLabel: scenario.label,
    terminal,
    evaluatedAtUtc: rawEvaluatedAtUtc,
    evaluatedAtSgt,
    status,
    badgeText,
    liveFeedConnected: false,
    isRealEta: false,
    isObservedPosition: false,
    isThroughTrain: false,
    qualifiedForOperationalUse: false,
    busExpansionDeferred: true,
    provenance: allUnconnected ? "unconnected-study" : "fictional-study-fixture",
    liveEtaMinutes: null,
    rehearsalMinutes,
    breakdown,
    requiredLegCount: requiredSpecs.length,
    passedLegCount,
    legs: legResults,
    suppressionReasons: reasons,
    nextAction,
  };
}

export function evaluateChangiScenario(
  mode: TransportMode,
  scenarioId: TransportScenarioId = "unconnected",
  terminal: ChangiTerminal = "T3",
): TransportEvaluation {
  return evaluateTransportItinerary(buildFictionalScenarioInput(mode, scenarioId, terminal));
}

export function buildChangiExport(
  evaluation: TransportEvaluation,
  exportedAtUtc = "2026-12-14T00:00:00.000Z",
): ChangiTransportExport {
  return {
    schema: CHANGI_EXPORT_SCHEMA,
    exportedAtUtc,
    provenance: "fictional-study-gate",
    liveFeedConnected: false,
    containsRealEta: false,
    containsObservedPositions: false,
    containsLiveTraffic: false,
    throughTrainClaimed: false,
    qualifiedForOperationalUse: false,
    busExpansionDeferred: true,
    notice:
      "Newport Changi transport readiness & gate check only. No live LTA/SMRT/road feed connected; no real ETA, observed vehicle position, live traffic or through-train claim. Bus expansion remains deferred.",
    mode: evaluation.mode,
    scenarioId: evaluation.scenarioId,
    terminal: evaluation.terminal,
    evaluatedAtUtc: evaluation.evaluatedAtUtc,
    evaluatedAtSgt: evaluation.evaluatedAtSgt,
    status: evaluation.status,
    badgeText: evaluation.badgeText,
    liveEtaMinutes: null,
    rehearsalMinutes: evaluation.rehearsalMinutes,
    breakdown: evaluation.breakdown,
    requiredLegCount: evaluation.requiredLegCount,
    passedLegCount: evaluation.passedLegCount,
    legs: evaluation.legs,
    suppressionReasons: evaluation.suppressionReasons,
  };
}

export function validateChangiExport(pack: ChangiTransportExport): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!pack || typeof pack !== "object" || Array.isArray(pack)) {
    return { valid: false, errors: ["Changi transport export payload must be an object"] };
  }
  if (pack.schema !== CHANGI_EXPORT_SCHEMA) {
    errors.push(`Unexpected export schema "${String(pack.schema)}"`);
  }
  if (pack.provenance !== "fictional-study-gate") {
    errors.push(`Export provenance must remain "fictional-study-gate"`);
  }
  if (pack.liveFeedConnected !== false) {
    errors.push("Study export must keep liveFeedConnected=false");
  }
  if (pack.containsRealEta !== false) {
    errors.push("Study export must keep containsRealEta=false");
  }
  if (pack.containsObservedPositions !== false) {
    errors.push("Study export must keep containsObservedPositions=false");
  }
  if (pack.containsLiveTraffic !== false) {
    errors.push("Study export must keep containsLiveTraffic=false");
  }
  if (pack.throughTrainClaimed !== false) {
    errors.push("Study export must keep throughTrainClaimed=false");
  }
  if (pack.qualifiedForOperationalUse !== false) {
    errors.push("Study export must keep qualifiedForOperationalUse=false");
  }
  if (pack.liveEtaMinutes !== null) {
    errors.push("Study export must keep liveEtaMinutes=null");
  }
  if (pack.busExpansionDeferred !== true) {
    errors.push("Study export must keep busExpansionDeferred=true");
  }
  if (parseCanonicalUtc(pack.exportedAtUtc) === undefined) {
    errors.push(`Non-canonical exportedAtUtc "${String(pack.exportedAtUtc)}"`);
  }
  if (parseCanonicalUtc(pack.evaluatedAtUtc) === undefined) {
    errors.push(`Non-canonical evaluatedAtUtc "${String(pack.evaluatedAtUtc)}"`);
  }
  if (typeof pack.evaluatedAtSgt !== "string" || pack.evaluatedAtSgt.trim().length === 0) {
    errors.push("Study export must carry a non-empty evaluatedAtSgt");
  }
  if (typeof pack.badgeText !== "string" || pack.badgeText.trim().length === 0) {
    errors.push("Study export must carry a non-empty badgeText");
  }
  if (
    typeof pack.requiredLegCount !== "number" ||
    !Number.isInteger(pack.requiredLegCount) ||
    pack.requiredLegCount <= 0
  ) {
    errors.push("Study export requiredLegCount must be a positive integer");
  }
  if (pack.mode !== "rail" && pack.mode !== "road") {
    errors.push(`Unsupported Changi transport mode "${String(pack.mode)}"`);
  }
  if (!terminalById.has(pack.terminal)) {
    errors.push(`Unknown Changi terminal "${String(pack.terminal)}"`);
  }
  if (!VALID_ITINERARY_STATUSES.has(pack.status)) {
    errors.push(`Unsupported Changi itinerary status "${String(pack.status)}"`);
  }
  if (pack.status !== "fictional-rehearsal-pass" && (pack.rehearsalMinutes !== null || pack.breakdown !== null)) {
    errors.push("Suppressed transport export must keep rehearsalMinutes=null and breakdown=null");
  }
  if (pack.status === "fictional-rehearsal-pass") {
    if (
      typeof pack.rehearsalMinutes !== "number" ||
      !Number.isFinite(pack.rehearsalMinutes) ||
      pack.rehearsalMinutes < 0 ||
      !isValidRehearsalBreakdown(pack.breakdown, pack.rehearsalMinutes)
    ) {
      errors.push("Fictional rehearsal export must carry non-negative finite rehearsalMinutes matching breakdown sum");
    }
    if (pack.passedLegCount !== pack.requiredLegCount) {
      errors.push("Fictional rehearsal export must pass all required legs");
    }
  }
  if (!Array.isArray(pack.legs) || pack.legs.length !== pack.requiredLegCount) {
    errors.push("Study export leg count must match requiredLegCount");
  } else {
    let actualPassed = 0;
    for (const leg of pack.legs) {
      const checked = inspectTransportLeg(leg);
      if (!checked.valid) {
        errors.push("Study export contains an invalid leg entry");
        break;
      }
      if (checked.passed) actualPassed += 1;
    }
    if (actualPassed !== pack.passedLegCount) {
      errors.push("Study export passedLegCount must match actual fictional-pass legs");
    }
  }
  if (
    !Array.isArray(pack.suppressionReasons) ||
    pack.suppressionReasons.length === 0 ||
    !pack.suppressionReasons.every((r) => typeof r === "string" && r.trim().length > 0)
  ) {
    errors.push("Study export must carry explicit suppression or rehearsal reasons");
  }
  if (typeof pack.notice !== "string" || pack.notice.trim().length === 0) {
    errors.push("Study export must carry an explicit non-live notice");
  }
  const scenarioMeta = scenarioById.get(pack.scenarioId);
  if (!scenarioMeta) {
    errors.push(`Unknown Changi scenario "${String(pack.scenarioId)}"`);
  } else if ((pack.mode === "rail" || pack.mode === "road") && !scenarioMeta.appliesTo.includes(pack.mode)) {
    errors.push(`Changi scenario "${pack.scenarioId}" does not apply to mode "${pack.mode}"`);
  }
  return { valid: errors.length === 0, errors };
}

export function changiTransportSummary() {
  return {
    schema: CHANGI_SUMMARY_SCHEMA,
    provenance: "fictional-study-gate" as const,
    liveFeedConnected: false as const,
    containsRealEta: false as const,
    containsObservedPositions: false as const,
    containsLiveTraffic: false as const,
    throughTrainClaimed: false as const,
    qualifiedForOperationalUse: false as const,
    busExpansionDeferred: true as const,
    modalities: TRANSPORT_MODALITIES,
    terminals: CHANGI_TERMINALS.map((t) => ({
      id: t.id,
      label: t.label,
      requiresShuttle: t.requiresShuttle,
    })),
    defaultRail: evaluateChangiScenario("rail", "unconnected", "T3"),
    defaultRoad: evaluateChangiScenario("road", "unconnected", "T3"),
    scenarios: changiScenarios.map((s) => ({
      id: s.id,
      label: s.label,
      defaultMode: s.defaultMode,
      appliesTo: s.appliesTo,
    })),
  };
}

const VALID_ITINERARY_STATUSES = new Set<string>([
  "withheld-unconnected",
  "suppressed-cancelled",
  "suppressed-missing-leg",
  "suppressed-stale",
  "suppressed-after-midnight",
  "suppressed-road-closure",
  "rejected-invalid",
  "fictional-rehearsal-pass",
]);

const VALID_LEG_STATUSES = new Set<string>([
  "unconnected",
  "cancelled",
  "closed",
  "missing",
  "stale",
  "out-of-calendar",
  "rejected",
  "fictional-pass",
]);

function isValidRehearsalBreakdown(breakdown: unknown, rehearsalMinutes: number): boolean {
  if (!breakdown || typeof breakdown !== "object" || Array.isArray(breakdown)) return false;
  const b = breakdown as Record<string, unknown>;
  if (
    typeof b.walkMinutes !== "number" ||
    !Number.isFinite(b.walkMinutes) ||
    b.walkMinutes < 0 ||
    typeof b.waitMinutes !== "number" ||
    !Number.isFinite(b.waitMinutes) ||
    b.waitMinutes < 0 ||
    typeof b.transferMinutes !== "number" ||
    !Number.isFinite(b.transferMinutes) ||
    b.transferMinutes < 0 ||
    typeof b.travelMinutes !== "number" ||
    !Number.isFinite(b.travelMinutes) ||
    b.travelMinutes < 0 ||
    typeof b.flightAllowanceNote !== "string" ||
    b.flightAllowanceNote.trim().length === 0
  ) {
    return false;
  }
  return rehearsalMinutes === b.walkMinutes + b.waitMinutes + b.transferMinutes + b.travelMinutes;
}

function inspectTransportLeg(leg: unknown): { valid: boolean; passed: boolean } {
  if (!leg || typeof leg !== "object" || Array.isArray(leg)) return { valid: false, passed: false };
  const l = leg as Record<string, unknown>;
  if (
    typeof l.id !== "string" ||
    l.id.trim().length === 0 ||
    typeof l.label !== "string" ||
    l.label.trim().length === 0 ||
    typeof l.component !== "string" ||
    typeof l.modalityBadge !== "string" ||
    typeof l.status !== "string" ||
    !VALID_LEG_STATUSES.has(l.status) ||
    typeof l.statusText !== "string" ||
    typeof l.source !== "string" ||
    typeof l.note !== "string"
  ) {
    return { valid: false, passed: false };
  }
  if (
    l.observedAtUtc !== null &&
    (typeof l.observedAtUtc !== "string" || parseCanonicalUtc(l.observedAtUtc) === undefined)
  ) {
    return { valid: false, passed: false };
  }
  if (
    l.receivedAtUtc !== null &&
    (typeof l.receivedAtUtc !== "string" || parseCanonicalUtc(l.receivedAtUtc) === undefined)
  ) {
    return { valid: false, passed: false };
  }
  if (
    l.ageSeconds !== null &&
    (typeof l.ageSeconds !== "number" || !Number.isFinite(l.ageSeconds) || l.ageSeconds < 0)
  ) {
    return { valid: false, passed: false };
  }
  if (
    l.maxAgeSeconds !== null &&
    (typeof l.maxAgeSeconds !== "number" || !Number.isFinite(l.maxAgeSeconds) || l.maxAgeSeconds <= 0)
  ) {
    return { valid: false, passed: false };
  }
  if (l.status === "fictional-pass") {
    if (
      typeof l.durationMinutes !== "number" ||
      !Number.isFinite(l.durationMinutes) ||
      l.durationMinutes < 0
    ) {
      return { valid: false, passed: false };
    }
    return { valid: true, passed: true };
  }
  if (l.durationMinutes !== null) {
    return { valid: false, passed: false };
  }
  return { valid: true, passed: false };
}

export function isValidTransportEvaluation(
  payload: unknown,
  expected?: { mode?: TransportMode; scenarioId?: TransportScenarioId; terminal?: ChangiTerminal },
): payload is TransportEvaluation {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  const p = payload as Record<string, unknown>;
  const scenarioMeta =
    typeof p.scenarioId === "string"
      ? scenarioById.get(p.scenarioId as TransportScenarioId)
      : undefined;
  if (
    (p.mode !== "rail" && p.mode !== "road") ||
    !scenarioMeta ||
    !scenarioMeta.appliesTo.includes(p.mode) ||
    typeof p.terminal !== "string" ||
    !terminalById.has(p.terminal as ChangiTerminal)
  ) {
    return false;
  }
  if (expected?.mode !== undefined && p.mode !== expected.mode) return false;
  if (expected?.scenarioId !== undefined && p.scenarioId !== expected.scenarioId) return false;
  if (expected?.terminal !== undefined && p.terminal !== expected.terminal) return false;

  if (
    p.liveFeedConnected !== false ||
    p.isRealEta !== false ||
    p.isObservedPosition !== false ||
    p.isThroughTrain !== false ||
    p.qualifiedForOperationalUse !== false ||
    p.busExpansionDeferred !== true ||
    (p.provenance !== "unconnected-study" && p.provenance !== "fictional-study-fixture") ||
    typeof p.scenarioLabel !== "string" ||
    p.scenarioLabel.trim().length === 0 ||
    p.liveEtaMinutes !== null ||
    typeof p.badgeText !== "string" ||
    p.badgeText.trim().length === 0 ||
    typeof p.status !== "string" ||
    !VALID_ITINERARY_STATUSES.has(p.status) ||
    typeof p.evaluatedAtUtc !== "string" ||
    parseCanonicalUtc(p.evaluatedAtUtc) === undefined ||
    typeof p.evaluatedAtSgt !== "string" ||
    p.evaluatedAtSgt.trim().length === 0 ||
    typeof p.nextAction !== "string" ||
    p.nextAction.trim().length === 0 ||
    typeof p.requiredLegCount !== "number" ||
    !Number.isInteger(p.requiredLegCount) ||
    p.requiredLegCount <= 0 ||
    typeof p.passedLegCount !== "number" ||
    !Number.isInteger(p.passedLegCount) ||
    p.passedLegCount < 0 ||
    p.passedLegCount > p.requiredLegCount ||
    !Array.isArray(p.suppressionReasons) ||
    p.suppressionReasons.length === 0 ||
    !p.suppressionReasons.every((r) => typeof r === "string" && r.trim().length > 0) ||
    !Array.isArray(p.legs) ||
    p.legs.length !== p.requiredLegCount
  ) {
    return false;
  }

  if (p.status === "fictional-rehearsal-pass") {
    if (
      p.passedLegCount !== p.requiredLegCount ||
      typeof p.rehearsalMinutes !== "number" ||
      !Number.isFinite(p.rehearsalMinutes) ||
      p.rehearsalMinutes < 0 ||
      !isValidRehearsalBreakdown(p.breakdown, p.rehearsalMinutes)
    ) {
      return false;
    }
  } else if (p.rehearsalMinutes !== null || p.breakdown !== null) {
    return false;
  }

  let actualPassedLegs = 0;
  for (const leg of p.legs) {
    const checked = inspectTransportLeg(leg);
    if (!checked.valid) return false;
    if (checked.passed) actualPassedLegs += 1;
  }
  return actualPassedLegs === p.passedLegCount;
}
