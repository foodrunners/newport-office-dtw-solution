import { Component, type ReactNode, useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Box, Map as MapIcon, ChartNoAxesCombined, Wallet, Layers3, Network, Activity } from "lucide-react";
import "@fontsource-variable/dm-sans/index.css";
import "./style.css";
import { Building } from "./building";
import { Systems } from './systems';
import { Playback } from "./playback";
import { Site } from "./site";
import { Green } from "./green";
import { Planner } from "./planner";
import { assets, floors } from "./assets";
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
      <main className="paper">
        <h1>This view is unavailable.</h1>
        <p>Reload the file or select another view. No readings have been inferred.</p>
      </main>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const sync = (event: HashChangeEvent) => {
      const from = new URL(event.oldURL).hash.split("/");
      const to = location.hash.split("/");
      setHash(location.hash);
      // Keep the direction controls in view when the map is stacked above them.
      if (from[0] === "#site" && to[0] === "#site" && from[1] && from[1] === to[1]) return;
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const [route, sub, item,device,mode] = hash.slice(1).split("/");
  const section = pages.find((p) => p[0] === route)?.[0] ?? "building";
  const floor = floors.includes(Number(sub)) ? Number(sub) : 0;
  return (
    <>
      <header>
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
        <nav>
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
        {section === "simulation" ? (
          <Playback key={hash} initial={[sub, item, device, mode]} />
        ) : section==='systems'?(
          <Systems layerId={sub} zoneId={item} deviceId={device} cutaway={mode==='3d'}/>
        ):section === "site" ? (
          <Site stop={sub} next={item} />
        ) : section === "green" ? (
          <Green />
        ) : section === "cost" ? (
          <Planner key={sub} asset={assets.find((a) => a.id === sub)?.id} />
        ) : (
          <Building level={floor} active={item} />
        )}
      </Boundary>
    </>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
