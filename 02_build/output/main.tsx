import { Component, type ReactNode, useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Box, Map as MapIcon, ChartNoAxesCombined, Wallet, Layers3, Network, Activity } from "lucide-react";
import "@fontsource-variable/dm-sans/index.css";
import "./style.css";
import { Building } from "./building";
import type { Study } from "./building-trends";
import { Systems } from './systems';
import { Playback } from "./playback";
import { Site } from "./site";
import { Green } from "./green";
import { Planner } from "./planner";
import { Review } from "./review";
import { assets } from "./assets";
const pages = [
  ["building", "Building", Box],
  ['systems','M&E',Network],
  ["simulation", "Simulation", Activity],
  ["site", "Site map", MapIcon],
  ["green", "Green Mark", ChartNoAxesCombined],
  ["cost", "Cost plan", Wallet],
] as const;
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="paper" tabIndex={-1}>
        <div className="wrap">
          <h1>This view is unavailable.</h1>
          <p>Reload the file or return to Building. No readings have been inferred.</p>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              location.hash = "building";
              this.setState({ failed: false });
            }}
          >
            Return to Building
          </button>
        </div>
      </main>
    ) : (
      this.props.children
    );
  }
}
function focusMain() {
  const main = document.querySelector<HTMLElement>("main");
  if (!main) return;
  if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
  main.focus();
}
function App() {
  // Keep the Building cursor in memory when drilling into a detail page.
  const [study, setStudy] = useState<Study>({ scenario: "reference", minute: 660 });
  const [hash, setHash] = useState(location.hash);
  const [navSeq, setNavSeq] = useState(0);
  const prevHash = useRef(location.hash);
  useEffect(() => {
    const sync = (event: HashChangeEvent) => {
      let oldHash = prevHash.current;
      if (event.oldURL) {
        try {
          oldHash = new URL(event.oldURL).hash;
        } catch {
          // Keep prevHash fallback if oldURL is empty or non-standard.
        }
      }
      const from = oldHash.split("/");
      const to = location.hash.split("/");
      prevHash.current = location.hash;
      setHash(location.hash);
      setNavSeq((n) => n + 1);
      if ((from[0] === "" || from[0] === "#building") && to[0] === "#building") return;
      // Keep the direction controls in view when the map is stacked above them.
      if (from[0] === "#site" && to[0] === "#site" && from[1] && from[1] === to[1]) return;
      // Avoid jump-scrolling when dropdowns/presets sync hash parameters inside the same detail tab.
      if (from[0] === "#green" && to[0] === "#green") return;
      if (
        from[0] === "#review" &&
        to[0] === "#review" &&
        from[1] === to[1] &&
        (to[1] === "historian" || to[1] === "travel" || to[1] === "investigation")
      ) {
        return;
      }
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const [route, sub, item,device,mode] = hash.slice(1).split("/");
  const section = route === "review" ? route : pages.find((p) => p[0] === route)?.[0] ?? "building";
  const floor = /^[1-9]\d?$/.test(sub) && Number(sub) <= 45 ? Number(sub) : 0;
  return (
    <>
      <header>
        <button type="button" className="skip-link" onClick={focusMain}>
          Skip to main content
        </button>
        <a className="brand" href="#building">
          <svg
            aria-hidden="true"
            width="34"
            height="36"
            viewBox="0 0 34 36"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          >
            <path d="M3 32V10L14 4v22l6-3V10l11-6v22l-10 6V19M9 29V13l5-3M25 26V13l6-3" />
          </svg>
          <span>Newport</span>
          <small>Office twin</small>
        </a>
        <nav aria-label="Primary navigation">
          {pages.map(([id, name, Icon]) => (
            <a key={id} href={`#${id}`} aria-current={section === id ? "page" : undefined}>
              <Icon size={17} strokeWidth={1.8} />
              {name}
            </a>
          ))}
        </nav>
        <div className="status">
          <Layers3 size={15} /> Study model
        </div>
      </header>
      <Boundary key={section}>
        {section === "review" ? (
          <Review tab={sub} selected={item} zone={device} layer={mode} />
        ) : section === "simulation" ? (
          <Playback initial={[sub, item, device, mode]} navSeq={navSeq} />
        ) : section==='systems'?(
          <Systems layerId={sub} zoneId={item} deviceId={device} cutaway={mode==='3d'}/>
        ):section === "site" ? (
          <Site stop={sub} next={item} />
        ) : section === "green" ? (
          <Green selected={sub} probe={item} />
        ) : section === "cost" ? (
          <Planner key={sub} asset={assets.find((a) => a.id === sub)?.id} />
        ) : (
          <Building
            study={study}
            setStudy={setStudy}
            level={floor}
            active={item}
            mrt={sub === "mrt"}
            selection={device}
            deviceId={mode}
          />
        )}
      </Boundary>
    </>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
