import { useState } from "react";
import data from "../../01_evidence/output/live-data.md?raw";
import green from "../../01_evidence/output/green-mark-evidence.md?raw";
import travel from "../../01_evidence/output/lta-changi.md?raw";
import { replayFixture } from "./observation";
import { HistorianDrilldown } from "./review-historian";
import { InvestigationDrilldown } from "./review-investigation";
import { TravelGate } from "./review-travel";
import { Register } from "./service-register";
import "./review.css";

const cases = [
  ["fresh", "Valid observation"], ["conflict", "Two values at one time"], ["late", "Older sample arrives last"],
  ["duplicate", "Repeated sample"], ["range", "Beyond instrument range"], ["missing", "Missing reading"],
  ["units", "Wrong units"], ["mapping", "Malformed mapping"], ["simulation", "Simulation schema"], ["zero", "Numeric zero"],
];
function Replay() {
  const [age, setAge] = useState(59);
  const [example, setExample] = useState("fresh");
  const time = Date.UTC(2025, 0, 1);
  const mapping = { source: "fixture-study", tag: "zone-se", maxAgeMs: 60000, maxPpm: 5000 };
  const row = {
    schema: example === "simulation" ? "simulation.newport.l08.v1" : "newport.co2-fixture.v1",
    source: mapping.source, tag: mapping.tag, observedAt: new Date(time).toISOString(),
    unit: example === "units" ? "ppb" : "ppm", quality: example === "missing" ? "missing" : "good",
    value: example === "missing" ? null : example === "zero" ? 0 : example === "range" ? 5001 : 700,
  };
  const batch = [{ raw: row, receivedAt: time }];
  if (["conflict", "duplicate", "late"].includes(example)) {
    batch.push({ raw: { ...row, value: example === "duplicate" ? 700 : 950,
      observedAt: new Date(time - (example === "late" ? 10000 : 0)).toISOString() }, receivedAt: time + Math.min(age, 1) * 1000 });
  }
  const result = replayFixture(batch, example === "mapping" ? { ...mapping, tag: 42 } : mapping, time + age * 1000);
  return (
    <section className="replay">
      <div>
        <p className="kicker">Synthetic test · L08-IAQ.CO2</p>
        <h2>Can this value be shown?</h2>
        <p>Fictional sensor · expires at 60 s · range 0–5,000 ppm. Not a comfort limit.</p>
        <a className="inline" href="#review/assets/L08-IAQ/SE/bms">Inspect the proposed sensor →</a>
      </div>
      <div>
        <label>Replay case<select aria-label="Replay case" value={example} onChange={(e) => setExample(e.target.value)}>
          {cases.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select></label>
        <label>Sample age · {age} s<input aria-label="Sample age" aria-valuetext={`${age} seconds (${age >= 60 ? "expired" : "fresh"})`} type="range" min={0} max={120}
          value={age} onChange={(e) => setAge(Number(e.target.value))} /></label>
        <output>{result.state === "accepted" ? `${result.value} ppm · accepted fixture` : `Withheld · ${result.state}`}</output>
      </div>
    </section>
  );
}

// Render only the prose and pipe tables used by the three bundled notes. No HTML injection.
function Note({ text }: { text: string }) {
  const blocks = text.replace(/\r/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*|`/g, "").trim().split(/\n{2,}/);
  let sectionTitle = "";
  return <>{blocks.map((block) => {
    if (block.startsWith("# ")) {
      sectionTitle = block.slice(2).trim();
      return <h1 key={block}>{sectionTitle}</h1>;
    }
    if (block.startsWith("## ")) {
      sectionTitle = block.slice(3).trim();
      return <h2 key={block}>{sectionTitle}</h2>;
    }
    if (!block.startsWith("|")) return <p key={block}>{block}</p>;
    const [head, , ...rows] = block.split("\n").map((row) => row.split("|").slice(1, -1).map((s) => s.trim()));
    return <table key={block} aria-label={sectionTitle || head.join(" · ")}>
      <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map(([label, ...values]) => <tr key={label}>
        <th scope="row">{label}</th>{values.map((v, i) => <td key={head[i+1]} data-label={head[i+1]}>{v}</td>)}
      </tr>)}</tbody>
    </table>;
  })}</>;
}

const sections = [
  ["assets", "Service register"],
  ["investigation", "Investigation"],
  ["historian", "Historian"],
  ["data", "Reading quality"],
  ["green", "Green Mark"],
  ["travel", "Changi journey"],
];
export type Selection = { selected?: string; zone?: string; layer?: string };
export function Review({ tab, ...selection }: Selection & { tab: string }) {
  const current = sections.some(([id]) => id === tab) ? tab : "assets";
  return <main className="paper review"><div className="wrap">
    <nav className="review-links" aria-label="Review sections">{sections.map(([id, title]) =>
      <a key={id} href={`#review/${id}`} aria-current={current === id ? "page" : undefined}>{title}</a>)}
    </nav>
    <article>
      {current === "assets" ? <Register {...selection} /> : current === "investigation" ? <InvestigationDrilldown {...selection} /> : current === "historian" ? <HistorianDrilldown {...selection} /> : <>
        {current === "data" && <Replay />}
        {current === "travel" && <TravelGate {...selection} />}
        <Note text={current === "data" ? data : current === "green" ? green : travel} />
        <a className="inline" href={current === "travel" ? "#site" : current === "green" ? "#green" : "#systems/bms/SE/L08-IAQ"}>
          {current === "travel" ? "Open site map" : current === "green" ? "Open readiness checklist" : "Open SE monitoring path"} →
        </a>
      </>}
    </article>
  </div></main>;
}
