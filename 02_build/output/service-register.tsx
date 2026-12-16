import { useMemo, useRef, useState } from "react";
import { Download } from "lucide-react";
import { validateRegisterGeometry } from "./geometry-validation";
import { mappingByPoint } from "./historian";
import {
  defaultIfcCrosswalk,
  resolveIfcCrosswalk,
  syntheticConflictEntries,
} from "./ifc-crosswalk";
import { downloadTextFile, useServiceRegister } from "./local-clients";
import { searchRegister, type register } from "./register";
import type { Selection } from "./review";
import { zones } from "./services";

const systems = { cooling: "Cooling", power: "Electrical", bms: "BMS" };
const metrics = { cooling: "temp", power: "power", bms: "co2" } as const;

function save(model: typeof register): boolean {
  if (!validateRegisterGeometry(model).passed) return false;
  return downloadTextFile(
    "newport-l08-proposed.geojson",
    JSON.stringify(model),
    "application/geo+json",
  );
}

export function Register({ selected, zone, layer }: Selection) {
  const { mode, failed, model, summary, retry } = useServiceRegister();
  const local = mode === "local-api";
  const [query, setQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [conflictProbe, setConflictProbe] = useState(false);
  const exportScopeKey = `${selected || "L08-AHU"}:${query}:${conflictProbe}`;
  const [exportFailure, setExportFailure] = useState<{ key: string; message: string } | null>(null);
  const exportError = exportFailure?.key === exportScopeKey ? exportFailure.message : "";

  const geometry = useMemo(
    () => (summary ? summary.geometry : model ? validateRegisterGeometry(model) : null),
    [model, summary],
  );

  if (failed) {
    return (
      <div className="reg-outage" role="alert">
        <div>
          <h1>Register unavailable</h1>
          <p>
            The local service register API (<code>/api/v1/services.geojson</code> and{" "}
            <code>/api/v1/bim-gis/summary</code>) did not return a verified matching study revision.
            No stale fallback has been shown. Check the local server and rebuild if the model changed.
          </p>
        </div>
        <button
          className="secondary"
          type="button"
          onClick={() => {
            setExportFailure(null);
            retry();
          }}
        >
          Retry
        </button>
      </div>
    );
  }
  if (!model || !geometry) {
    return (
      <section className="device-record">
        <h1>Level 8 service register</h1>
        <p className="muted" aria-live="polite">
          Checking the local service register…
        </p>
      </section>
    );
  }

  const matches = searchRegister(model.features, query);
  const current = model.features.find((f) => f.id === (selected || "L08-AHU"));
  const p = current?.properties;
  const primaryRoute =
    p?.routes.find((r) => r.zone === zone && r.layer === layer) ?? p?.routes[0] ?? null;
  const historianPoint = p?.points.find((pt) => mappingByPoint.has(pt.id)) ?? null;
  const crosswalkEntries = conflictProbe
    ? syntheticConflictEntries
    : (summary?.ifcCrosswalk.entries ?? defaultIfcCrosswalk);
  const ifc = current ? resolveIfcCrosswalk(current.id, crosswalkEntries) : null;

  return (
    <>
      <div className="register-head">
        <div>
          <p className="kicker">Level 8 · Proposed services · Unified BIM / GIS graph</p>
          <b>{local ? "Local API · study model" : "Offline model"}</b> · No live readings
        </div>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setExportFailure(
              save(model)
                ? null
                : {
                    key: exportScopeKey,
                    message: "Export failed validation or browser download was blocked.",
                  },
            );
          }}
        >
          <Download size={16} /> Export GeoJSON
        </button>
      </div>
      {exportError && (
        <div className="alert" role="alert">
          {exportError}
        </div>
      )}
      <div className="bim-status" data-geometry-passed={geometry.passed ? "true" : "false"}>
        <b>
          {geometry.passed
            ? "Geometry checks passed"
            : `Geometry issues (${geometry.issues.length})`}
        </b>
        <span>
          Origin {geometry.origin[1].toFixed(5)}° N, {geometry.origin[0].toFixed(5)}° E · Axes{" "}
          {geometry.axes} · {geometry.mappedCount} mapped inside {geometry.floor} plate ·{" "}
          {geometry.unmappedCount} off-floor unmapped ({geometry.unmappedIds.join(", ")})
        </span>
      </div>
      <div className="register-grid">
        <section className="device-search">
          <label>
            Find equipment or point
            <input
              ref={searchInputRef}
              type="search"
              placeholder="AHU-S, L08-IAQ.CO2, airflow, metering…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <p className="muted" aria-live="polite">
            {matches.length} of {model.features.length} devices · search by point ID, device or
            function
          </p>
          <div className="device-index">
            {matches.map(({ id, properties: d }) => (
              <a
                key={id}
                href={`#review/assets/${id}`}
                aria-current={current?.id === id ? "true" : undefined}
              >
                <code>{id}</code>
                <span>{d.name}</span>
                <small className="muted">
                  {d.level} · {d.deviceFunction}
                </small>
              </a>
            ))}
            {!matches.length && (
              <div>
                <p>No match. Try a device, function, zone or point ID.</p>
                {query.trim() && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setQuery("");
                      searchInputRef.current?.focus();
                    }}
                  >
                    Clear search
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
        {current && p ? (
          <section className="device-record">
            <p className="kicker">
              {p.site} → {p.level} → {p.zones.join(", ")} → {p.services.join(", ")} → {current.id} →{" "}
              {p.points.length} {p.points.length === 1 ? "point" : "points"}
            </p>
            <h1>
              {p.tag} · {p.name}
            </h1>
            <p>
              <b>Function:</b> {p.deviceFunction} · <span>{p.scope}</span>
            </p>
            <p>{p.note}</p>
            <p className="muted">
              {current.geometry && p.locationMetresEastSouth
                ? `Diagram anchor ≈ ${current.geometry.coordinates[1].toFixed(5)}° N, ${current.geometry.coordinates[0].toFixed(5)}° E (${p.locationMetresEastSouth[0]} m E, ${p.locationMetresEastSouth[1]} m S) · inside L08 plate · not surveyed`
                : "No floor position · off-floor Plant device omitted from map placement"}
            </p>

            {primaryRoute && (
              <nav className="bim-jump-bar" aria-label="Follow selected device across views">
                <a
                  className="inline"
                  href={`#systems/${primaryRoute.layer}/${primaryRoute.zone}/${current.id}`}
                >
                  Floor plan ({primaryRoute.zone}) →
                </a>
                <a className="inline" href={`#site/device/${current.id}`}>
                  Site / GeoJSON map →
                </a>
                <a
                  className="inline"
                  href={`#simulation/reference/${primaryRoute.zone}/660/${metrics[primaryRoute.layer]}`}
                >
                  Zone trends ({primaryRoute.zone}) →
                </a>
                {historianPoint && (
                  <a
                    className="inline"
                    href={`#review/historian/recovery/${historianPoint.id}`}
                  >
                    Synthetic historian ({historianPoint.id}) →
                  </a>
                )}
              </nav>
            )}

            <h2>Open in 3D Building</h2>
            {p.zones.map((z) => (
              <div className="register-route" key={z}>
                <b>
                  {z} · {zones.find((x) => x.id === z)?.name}
                </b>
                {p.routes
                  .filter((r) => r.zone === z)
                  .map((r) => (
                    <a
                      key={r.layer}
                      href={`#building/8/${r.layer}/${z}/${current.id}`}
                      aria-current={z === zone && layer === r.layer ? "true" : undefined}
                    >
                      {systems[r.layer]} →
                    </a>
                  ))}
              </div>
            ))}

            <h2>Connected service chain</h2>
            <div className="chain-grid">
              <div>
                <p className="kicker">Upstream</p>
                {p.upstream.length ? (
                  <div className="chain-links">
                    {p.upstream.map((edge) => (
                      <a
                        key={`${edge.deviceId}-${edge.layer}-${edge.zone}-${edge.kind}`}
                        href={`#review/assets/${edge.deviceId}/${edge.zone}/${edge.layer}`}
                      >
                        <code>{edge.deviceId}</code> ({edge.zone} · {systems[edge.layer]})
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="muted">Boundary source in this study chain.</p>
                )}
              </div>
              <div>
                <p className="kicker">Downstream</p>
                {p.downstream.length ? (
                  <div className="chain-links">
                    {p.downstream.map((edge) => (
                      <a
                        key={`${edge.deviceId}-${edge.layer}-${edge.zone}-${edge.kind}`}
                        href={`#review/assets/${edge.deviceId}/${edge.zone}/${edge.layer}`}
                      >
                        <code>{edge.deviceId}</code> ({edge.zone} · {systems[edge.layer]})
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="muted">Terminal endpoint in this study chain.</p>
                )}
              </div>
            </div>

            <h2>Proposed BMS points</h2>
            {p.points.map((point) => (
              <div key={point.id} className="register-point">
                <code>{point.id}</code>
                <span>
                  {point.label} · {point.unit}
                </span>
                <small>{point.role}</small>
              </div>
            ))}
            {!p.points.length && <p>No point assigned in this study.</p>}
            {current.id === "L08-IAQ" && (
              <a className="inline" href="#review/data">
                Test CO₂ reading quality →
              </a>
            )}

            {ifc && (
              <section className="ifc-card" data-ifc-status={ifc.status}>
                <div className="ifc-head">
                  <div>
                    <p className="kicker">Synthetic IFC identity / property crosswalk (study only)</p>
                    <b>
                      {ifc.status === "mapped"
                        ? `Mapped · ${ifc.entry.ifcClass}`
                        : ifc.status === "revision-conflict"
                          ? "Revision conflict · mapping withheld"
                          : "Absent mapping · unmapped"}
                    </b>
                  </div>
                  <label className="ifc-toggle">
                    <input
                      type="checkbox"
                      checked={conflictProbe}
                      onChange={(e) => setConflictProbe(e.target.checked)}
                    />
                    Test revision-conflict probe (VAV-SE)
                  </label>
                </div>
                <p className="muted">{ifc.note}</p>
                {conflictProbe && current.id !== "VAV-SE" && (
                  <p className="muted">
                    The synthetic revision-conflict probe targets <code>VAV-SE</code>.{" "}
                    <a className="inline" href="#review/assets/VAV-SE/SE/cooling">
                      Jump to VAV-SE to inspect withheld conflict →
                    </a>
                  </p>
                )}
                {ifc.status === "mapped" && (
                  <dl className="ifc-meta">
                    <div>
                      <dt>Synthetic placeholder ref</dt>
                      <dd>
                        <code>{ifc.entry.syntheticRef}</code>
                      </dd>
                    </div>
                    <div>
                      <dt>Study revision</dt>
                      <dd>{ifc.entry.modelRevision}</dd>
                    </div>
                    <div>
                      <dt>Property set</dt>
                      <dd>
                        <code>{ifc.entry.propertySet}</code> ({ifc.entry.expectedProperties.join(", ")})
                      </dd>
                    </div>
                  </dl>
                )}
                {ifc.status === "revision-conflict" && (
                  <ul className="ifc-conflicts">
                    {ifc.conflicts.map((c) => (
                      <li
                        key={`${c.modelRevision}-${c.ifcClass}-${c.syntheticRef}-${c.propertySet}-${c.expectedProperties.join(",")}`}
                      >
                        <b>{c.modelRevision}</b>: <code>{c.ifcClass}</code> ·{" "}
                        <code>{c.syntheticRef}</code> · <code>{c.propertySet}</code>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="muted">
                  Synthetic crosswalk only — no imported IFC file, no invented real GlobalIds, no
                  claim of complete IFC support or approved positions.
                </p>
              </section>
            )}
          </section>
        ) : (
          <section className="device-record">
            <h1>Unknown device</h1>
            <p>
              No device matches “{selected}” in the Level 8 service register. Select one from the
              index or return to the default equipment record.
            </p>
            <a className="inline" href="#review/assets/L08-AHU">
              Inspect L08-AHU →
            </a>
          </section>
        )}
      </div>
      <p className="muted">
        GeoJSON covers the entire register, not this filter. Route membership is not proof of
        installed service. Approximate site reference · {model.attribution}.
      </p>
    </>
  );
}
