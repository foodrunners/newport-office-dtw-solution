import { useState, type FormEvent } from "react";
import { Download, Plus, Trash2 } from "lucide-react";
import { assets } from "./assets";
import { buildCostExport, type Line, parseAmount, totals, validateCostExport, validated } from "./cost";

const key = "newport.draft.v1";
const money = (cents: number) =>
  `S$${(cents / 100).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function load() {
  try {
    const raw = localStorage.getItem(key);
    return { raw, rows: validated(JSON.parse(raw ?? "[]")), blocked: false };
  } catch {
    return { raw: null, rows: [] as Line[], blocked: true };
  }
}
function download(rows: Line[]) {
  const pack = buildCostExport(rows);
  if (!validateCostExport(pack).valid) return;
  const a = document.createElement("a");
  a.download = "newport-draft.json";
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(pack, null, 2)], {
      type: "application/json",
    }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function Planner({ asset }: { asset?: string }) {
  const [data, setData] = useState(load);
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState<{ description?: boolean; value?: boolean }>({});
  const [year, setYear] = useState(new Date().getFullYear());
  const [removing, setRemoving] = useState("");
  function save(rows: Line[]) {
    try {
      if (data.blocked || data.raw !== localStorage.getItem(key)) {
        setError("Storage changed. Reload before making another change.");
        return false;
      }
      const raw = JSON.stringify(validated(rows));
      localStorage.setItem(key, raw);
      setData({ rows, raw, blocked: false });
      setError("");
      setInvalid({});
      setRemoving("");
      return true;
    } catch {
      setError("Not saved. Check browser storage or the size of your plan.");
      return false;
    }
  }
  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const input = new FormData(form);
    const description = String(input.get("description")).trim();
    const cents = parseAmount(String(input.get("value")));
    if (!description || !cents) {
      setInvalid({ description: !description, value: !cents });
      setError("Enter a description and a positive amount with up to 9 digits and 2 decimal places.");
      return;
    }
    const kind = input.get("kind") === "OPEX" ? "OPEX" : "CAPEX";
    if (
      save([
        { id: crypto.randomUUID(), asset: String(input.get("asset")), kind, year, cents, description },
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
            onClick={() => download(data.rows)}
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
            The saved plan could not be read. Storage may be blocked or the records invalid. No data was
            overwritten.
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
            {error && (
              <p id="cost-form-error" role="alert" className="alert">
                {error}
              </p>
            )}
            <section className="box ledger">
              <h2>Draft estimates · {year}</h2>
              {!lines.length && <p className="muted">No estimates recorded for this year.</p>}
              {lines.map((r) => (
                <div className="line" key={r.id}>
                  <div>
                    <b>{r.description}</b>
                    <p>
                      <a href={`#building/${r.asset.slice(2, 3)}/${r.asset}`} className="inline">
                        {r.asset}
                      </a>{" "}
                      · {r.kind}
                    </p>
                  </div>
                  <b>{money(r.cents)}</b>
                  {removing === r.id ? (
                    <div className="actions">
                      <button type="button" onClick={() => save(data.rows.filter((l) => l.id !== r.id))}>
                        Remove
                      </button>
                      <button type="button" onClick={() => setRemoving("")}>
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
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
