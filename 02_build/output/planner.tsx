import { useEffect, useRef, useState, type FormEvent } from "react";
import { Download, Plus, RefreshCw, Trash2 } from "lucide-react";
import { assets } from "./assets";
import {
  assetLevelFor,
  buildCostExport,
  clampPlanYear,
  isValidDraftDescription,
  type Line,
  parseAmount,
  totals,
  validateCostExport,
  validated,
} from "./cost";
import { downloadTextFile } from "./local-clients";

const key = "newport.draft.v1";
const money = (cents: number) =>
  `S$${(cents / 100).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function makeDraftId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
function load() {
  try {
    const raw = localStorage.getItem(key);
    return { raw, rows: validated(JSON.parse(raw ?? "[]")), blocked: false };
  } catch {
    return { raw: null, rows: [] as Line[], blocked: true };
  }
}
function download(rows: Line[]): boolean {
  try {
    const pack = buildCostExport(rows);
    if (!validateCostExport(pack).valid) return false;
    return downloadTextFile("newport-draft.json", JSON.stringify(pack, null, 2), "application/json");
  } catch {
    return false;
  }
}
export function Planner({ asset }: { asset?: string }) {
  const [data, setData] = useState(load);
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");
  const [staleStorage, setStaleStorage] = useState(false);
  const [invalid, setInvalid] = useState<{ description?: boolean; value?: boolean }>({});
  const [year, setYear] = useState(() => clampPlanYear(new Date().getFullYear()));
  const [removing, setRemoving] = useState("");
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const ledgerHeadingRef = useRef<HTMLHeadingElement>(null);
  const removeBtnRefs = useRef(new Map<string, HTMLButtonElement>());
  const restoreFocusId = useRef("");
  const [reloadFocusSeq, setReloadFocusSeq] = useState(0);

  useEffect(() => {
    if (removing) {
      cancelBtnRef.current?.focus();
    } else if (restoreFocusId.current) {
      const targetId = restoreFocusId.current;
      restoreFocusId.current = "";
      if (targetId === "__ledger__") {
        ledgerHeadingRef.current?.focus();
      } else {
        removeBtnRefs.current.get(targetId)?.focus();
      }
    }
  }, [removing]);
  useEffect(() => {
    if (reloadFocusSeq > 0 && !data.blocked) {
      ledgerHeadingRef.current?.focus();
    }
  }, [reloadFocusSeq, data.blocked]);
  function reloadDrafts() {
    const next = load();
    setData(next);
    setError("");
    setExportError("");
    setStaleStorage(false);
    setInvalid({});
    setRemoving("");
    if (!next.blocked) setReloadFocusSeq((n) => n + 1);
  }
  function save(rows: Line[]) {
    try {
      if (data.blocked || data.raw !== localStorage.getItem(key)) {
        setStaleStorage(true);
        setError("Storage changed. Reload saved drafts before making another change.");
        return false;
      }
      const raw = JSON.stringify(validated(rows));
      localStorage.setItem(key, raw);
      setData({ rows, raw, blocked: false });
      setError("");
      setExportError("");
      setStaleStorage(false);
      setInvalid({});
      setRemoving("");
      return true;
    } catch {
      setStaleStorage(false);
      setError("Not saved. Check browser storage or the size of your plan.");
      return false;
    }
  }
  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setExportError("");
    const form = e.currentTarget;
    const input = new FormData(form);
    const description = String(input.get("description")).trim();
    const validDescription = isValidDraftDescription(description);
    const cents = parseAmount(String(input.get("value")));
    if (!validDescription || !cents) {
      setInvalid({ description: !validDescription, value: !cents });
      setError(
        "Enter a single-line description (up to 96 characters, no control characters) and a positive amount with up to 9 digits and 2 decimal places.",
      );
      return;
    }
    const kind = input.get("kind") === "OPEX" ? "OPEX" : "CAPEX";
    if (
      save([
        { id: makeDraftId(), asset: String(input.get("asset")), kind, year, cents, description },
        ...data.rows,
      ])
    )
      form.reset();
  }
  const lines = data.rows.filter((row) => row.year === year);
  const sum = totals(lines, year);
  return (
    <main className="paper">
      <div className="wrap">
        <div className="between">
          <div>
            <p className="kicker">Facilities finance · SGD</p>
            <h1>Cost plan</h1>
          </div>
          <button
            type="button"
            className="secondary"
            disabled={!data.rows.length}
            onClick={() => {
              if (download(data.rows)) {
                setExportError("");
              } else {
                setExportError("Export failed validation. Reload saved drafts and retry.");
              }
            }}
          >
            <Download size={16} /> Export all years
          </button>
        </div>
        <p className="lede">
          One-time estimates for illustrative equipment. Drafts stay in this browser, not in the HTML
          file or a finance system.
        </p>
        {data.blocked ? (
          <div className="alert" role="alert">
            <span>
              The saved plan could not be read. Storage may be blocked or the records invalid. No
              data was overwritten.
            </span>
            <button type="button" className="secondary" onClick={reloadDrafts}>
              <RefreshCw size={14} /> Reload saved drafts
            </button>
          </div>
        ) : (
          <>
            <div className="budget">
              <label>
                Plan year
                <select
                  value={year}
                  onChange={(e) => {
                    setYear(Number(e.target.value));
                    setExportError("");
                    setRemoving("");
                  }}
                >
                  {Array.from({ length: 101 }, (_, i) => 2000 + i).map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </label>
              {(["OPEX", "CAPEX"] as const).map((k) => (
                <div key={k}>
                  <small>{k}</small>
                  <strong>{money(sum[k])}</strong>
                </div>
              ))}
            </div>
            <form onSubmit={add} className="box entry" noValidate>
              <h2>New estimate · {year}</h2>
              <label>
                Asset
                <select name="asset" defaultValue={asset ?? assets[0].id}>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.id} · {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Cost type
                <select name="kind">
                  <option>OPEX</option>
                  <option>CAPEX</option>
                </select>
              </label>
              <label className="desc">
                Description
                <input
                  maxLength={96}
                  placeholder="Scope of work"
                  name="description"
                  aria-invalid={invalid.description || undefined}
                  aria-describedby={invalid.description ? "cost-form-error" : undefined}
                  onChange={() => {
                    if (invalid.description) setInvalid((prev) => ({ ...prev, description: false }));
                  }}
                />
              </label>
              <label>
                Amount (SGD)
                <input
                  inputMode="decimal"
                  name="value"
                  placeholder="0.00"
                  aria-invalid={invalid.value || undefined}
                  aria-describedby={invalid.value ? "cost-form-error" : undefined}
                  onChange={() => {
                    if (invalid.value) setInvalid((prev) => ({ ...prev, value: false }));
                  }}
                />
              </label>
              <button type="submit" className="primary">
                <Plus size={16} /> Save cost
              </button>
            </form>
            {exportError && (
              <div role="alert" className="alert">
                <span>{exportError}</span>
              </div>
            )}
            {error && (
              <div id="cost-form-error" role="alert" className="alert">
                <span>{error}</span>
                {staleStorage && (
                  <button type="button" className="secondary" onClick={reloadDrafts}>
                    <RefreshCw size={14} /> Reload saved drafts
                  </button>
                )}
              </div>
            )}
            <section className="box ledger">
              <h2 ref={ledgerHeadingRef} tabIndex={-1}>
                Draft estimates · {year}
              </h2>
              {!lines.length && <p className="muted">No estimates recorded for this year.</p>}
              {lines.map((r) => (
                <div className="line" key={r.id}>
                  <div>
                    <b>{r.description}</b>
                    <p>
                      <a
                        href={`#building/${assetLevelFor(r.asset) ?? 8}/${r.asset}`}
                        className="inline"
                      >
                        {r.asset}
                      </a>{" "}
                      · {r.kind}
                    </p>
                  </div>
                  <b>{money(r.cents)}</b>
                  {removing === r.id ? (
                    <div className="actions">
                      <button
                        type="button"
                        onClick={() => {
                          const idx = lines.findIndex((l) => l.id === r.id);
                          restoreFocusId.current =
                            lines[idx + 1]?.id ?? lines[idx - 1]?.id ?? "__ledger__";
                          if (!save(data.rows.filter((l) => l.id !== r.id))) {
                            restoreFocusId.current = "";
                          }
                        }}
                      >
                        Remove
                      </button>
                      <button
                        ref={cancelBtnRef}
                        type="button"
                        onClick={() => {
                          restoreFocusId.current = r.id;
                          setRemoving("");
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      ref={(el) => {
                        if (el) removeBtnRefs.current.set(r.id, el);
                        else removeBtnRefs.current.delete(r.id);
                      }}
                      type="button"
                      aria-label={`Remove ${r.description}`}
                      onClick={() => setRemoving(r.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              ))}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
