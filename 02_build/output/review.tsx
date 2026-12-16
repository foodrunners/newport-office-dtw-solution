import { useState } from "react";
import data from "../../01_evidence/output/live-data.md?raw";
import green from "../../01_evidence/output/green-mark-evidence.md?raw";
import travel from "../../01_evidence/output/lta-changi.md?raw";
import { clampReplayAge, parseNoteBlocks } from "./note";
import { evaluateReplayCase, REPLAY_CASES, type ReplayCaseId } from "./observation";
import { HistorianDrilldown } from "./review-historian";
import { InvestigationDrilldown } from "./review-investigation";
import { TravelGate } from "./review-travel";
import { Register } from "./service-register";
import "./review.css";

function Replay() {
  const [age, setAge] = useState(59);
  const [example, setExample] = useState<ReplayCaseId>("fresh");
  const result = evaluateReplayCase(example, age);
  return (
    <section className="replay">
      <div>
        <p className="kicker">Synthetic test · L08-IAQ.CO2</p>
        <h1>Can this value be shown?</h1>
        <p>Fictional sensor · expires at 60 s · range 0–5,000 ppm. Not a comfort limit.</p>
        <a className="inline" href="#review/assets/L08-IAQ/SE/bms">Inspect the proposed sensor →</a>
      </div>
      <div>
        <label>Replay case<select aria-label="Replay case" value={example} onChange={(e) => setExample(e.target.value as ReplayCaseId)}>
          {REPLAY_CASES.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select></label>
        <label>Sample age · {age} s<input aria-label="Sample age" aria-valuetext={`${age} seconds (${age >= 60 ? "expired" : "fresh"})`} type="range" min={0} max={120}
          value={age} onChange={(e) => setAge(clampReplayAge(Number(e.target.value)))} /></label>
        <output aria-live="polite">{result.state === "accepted" ? `${result.value} ppm · accepted fixture` : `Withheld · ${result.state}`}</output>
      </div>
    </section>
  );
}

// Render only the prose, ordered lists and pipe tables used by the three bundled notes. No HTML injection.
function Note({ text, demoteHeadings = false }: { text: string; demoteHeadings?: boolean }) {
  const blocks = parseNoteBlocks(text);
  return <>{blocks.map((block) => {
    if (block.kind === "h1") {
      return demoteHeadings ? <h2 key={block.id}>{block.text}</h2> : <h1 key={block.id}>{block.text}</h1>;
    }
    if (block.kind === "h2") {
      return demoteHeadings ? <h3 key={block.id}>{block.text}</h3> : <h2 key={block.id}>{block.text}</h2>;
    }
    if (block.kind === "h3") {
      return demoteHeadings ? <h4 key={block.id}>{block.text}</h4> : <h3 key={block.id}>{block.text}</h3>;
    }
    if (block.kind === "p") return <p key={block.id}>{block.text}</p>;
    if (block.kind === "ol") {
      return <ol key={block.id}>{block.items.map((item) => <li key={item.id}>{item.text}</li>)}</ol>;
    }
    return <table key={block.id} aria-label={block.label}>
      <thead><tr>{block.headers.map((col) => <th key={col.id} scope="col">{col.label}</th>)}</tr></thead>
      <tbody>{block.rows.map((row) => <tr key={row.id}>
        <th scope="row">{row.label}</th>
        {row.cells.map((cell) => <td key={cell.id} data-label={cell.header}>{cell.value}</td>)}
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
        <Note
          text={current === "data" ? data : current === "green" ? green : travel}
          demoteHeadings={current === "data" || current === "travel"}
        />
        <a className="inline" href={current === "travel" ? "#site" : current === "green" ? "#green" : "#systems/bms/SE/L08-IAQ"}>
          {current === "travel" ? "Open site map" : current === "green" ? "Open readiness checklist" : "Open SE monitoring path"} →
        </a>
      </>}
    </article>
  </div></main>;
}
