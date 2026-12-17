import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as T from "three";
import { StationPins, TrainPlayer } from "./building-rail";
import { directions, stations } from "./mrt";
import { railModel, type RailChoice } from "./rail-model";
import { RotateCcw, RotateCw, Plus, Minus, Scan, ChevronRight } from "lucide-react";
import { airOverlay, buildModel, serviceGroup, top } from "./model";
import { AirGuide } from "./air-guide";
import { zones, type Trace, type Zone } from "./services";
import { assets } from "./assets";
import d from "../../01_evidence/output/district.json" with { type: "json" };

// Target, bearing, elevation, minimum visible width and height in metres.
const views = {
  MRT: [239, 0, -174, -0.14, 0.86, 778, 476],
  Whole: [-13, 103, 0, 0.66, 0.32, 150, 243],
  Podium: [1, 26, 1, 1.13, 0.49, 132, 110],
  "Sky gardens": [-25, 158, 0, 0.88, 0.15, 78, 119],
  Roof: [-26, 210, 1, 0, 1.36, 69, 68],
  "3D": [-16, 1, 1, 0.21, 1.02, 104, 78],
  Plan: [-16, 0, 1, 0, Math.PI / 2 - 0.0001, 94, 63],
} as const;
type View = keyof typeof views;
const buildingViews: View[] = ["Whole", "Podium", "Sky gardens", "Roof"];
const floorViews: View[] = ["3D", "Plan"];

function release(obj: T.Object3D) {
  const geometries = new Set<T.BufferGeometry>();
  const materials = new Set<T.Material>();
  obj.traverse((m) => {
    if (m instanceof T.Mesh || m instanceof T.Line || m instanceof T.Points) {
      geometries.add(m.geometry);
      if (Array.isArray(m.material)) {
        for (const mat of m.material) materials.add(mat);
      } else {
        materials.add(m.material);
      }
      if (m instanceof T.InstancedMesh) m.dispose();
    }
  });
  for (const g of geometries) g.dispose();
  for (const mat of materials) mat.dispose();
}
function create(canvas: HTMLCanvasElement, level: number, cutaway: boolean, mrt: boolean) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true });
  if (!gl) return null;
  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true });
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 1600);
  const target = new T.Vector3();
  const light = new T.DirectionalLight(0xffefd4, 1.89);
  // A fixed studio sun, not a time-of-day or solar study. Only refresh the
  // depth texture when the cover or equipment changes visibility.
  light.target.position.set(-13, level ? 0 : 98, 0);
  light.position.copy(light.target.position).add(new T.Vector3(125, 300, 175));
  light.castShadow = true;
  const radius = level ? 62 : 148;
  Object.assign(light.shadow.camera, {
    left: -radius,
    right: radius,
    top: radius,
    bottom: -radius,
    near: 140,
    far: 620,
  });
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.mapSize.setScalar(Math.min(renderer.capabilities.maxTextureSize, 2048));
  light.shadow.normalBias = 0.13;
  light.shadow.bias = -0.00013;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  scene.add(light, light.target, new T.HemisphereLight(0xe5f5ff, 0xa8bcc5, 1.94));
  const model = buildModel(level);
  model.traverse((part) => {
    if (part instanceof T.Mesh && part.material instanceof T.MeshLambertMaterial) {
      part.castShadow = !part.material.transparent;
      part.receiveShadow = true;
    }
  });
  scene.add(model);
  if (!level) {
    if (!mrt) scene.fog = new T.Fog(0xe7eff1, 635, 1000);
    const ground = new T.Mesh(
      new T.PlaneGeometry(2200, 2200),
      new T.MeshBasicMaterial({ color: 0xe1eaec }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.86;
    scene.add(ground);
  }
  const rail = mrt ? railModel() : undefined;
  if (rail) scene.add(rail.group);
  const compass = canvas.parentElement?.querySelector<HTMLElement>(".compass i");
  let mode: View = mrt ? "MRT" : level ? "3D" : "Whole",
    angle = 0,
    tilt = 0,
    zoom = 1;
  const overlay = model.getObjectByName(level ? "equipment" : "crown");
  let circuits: T.Group | undefined;
  let air: ReturnType<typeof airOverlay>;
  let airRouteKey = "";
  let airPhase = 0;
  let disposed = false;
  function focus(view: View) {
    if (disposed) return;
    mode = view;
    const [x, y, z, bearing, elevation] = views[mode];
    target.set(level >= 10 ? -26 : level > 0 && level <= 5 ? 0 : x, y, z);
    angle = bearing;
    tilt = elevation;
    zoom = 1;
    const visible = !cutaway && mode !== "Plan" && mode !== "Roof";
    if (overlay && overlay.visible !== visible) {
      overlay.visible = visible;
      renderer.shadowMap.needsUpdate = true;
    }
    paint();
  }
  function paint() {
    if (disposed) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    const head = mrt ? 112 : cutaway ? 58 : w <= 930 ? 105 : 79,
      foot = cutaway ? 74 : h < 520 ? 74 : 98;
    const fitWidth = cutaway ? 92 : level >= 10 ? 79 : level > 0 && level <= 7 ? 136 : views[mode][5];
    const fitHeight = cutaway ? 60 : views[mode][6];
    const unit = Math.max((fitHeight * h) / Math.max(160, h - head - foot), (fitWidth * h) / w) / zoom;
    // Keep the train legible on phones. Only the symbol scales, never its track position.
    if (rail) rail.train.scale.setScalar(T.MathUtils.clamp((46 * unit) / (68 * h), 1, 1.65));
    cam.top = unit * (0.5 + (head - foot) / (2 * h));
    cam.bottom = cam.top - unit;
    cam.right = (unit * w) / h / 2;
    cam.left = -cam.right;
    cam.position.setFromSphericalCoords(620, Math.PI / 2 - tilt, angle).add(target);
    cam.lookAt(target);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    renderer.render(scene, cam);
    if (compass) {
      const north = new T.Vector3(0, 0, -1).transformDirection(cam.matrixWorldInverse);
      compass.style.transform = `rotate(${Math.atan2(north.x, north.y)}rad)`;
    }
    locate();
  }
  function locate() {
    const anchors = canvas.parentElement?.querySelectorAll<HTMLElement>("[data-anchor]") ?? [];
    for (const node of anchors) {
      if (!node.dataset.anchor) continue;
      const coords = node.dataset.anchor.split(",").map(Number);
      if (coords.length !== 3 || coords.some((n) => !Number.isFinite(n))) continue;
      const p = new T.Vector3().fromArray(coords).project(cam);
      node.style.left = `${(1 + p.x) * 50}%`;
      node.style.top = `${(1 - p.y) * 50}%`;
      if (node.classList.contains("flag")) {
        // Keep the label beside the podium as the projected zone moves.
        const w = canvas.clientWidth;
        const margin = Math.min(w / 2 - 104, (35 * w) / cam.right + 12);
        node.style.setProperty("--stem", `${Math.max(10, margin - (p.x * w) / 2)}px`);
      }
    }
  }
  function size() {
    if (disposed) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio * 1.25, 2));
    renderer.setSize(w, h, false);
    paint();
  }
  const observer = new ResizeObserver(size);
  observer.observe(canvas);
  focus(mode);
  size();
  const adjust = (dx: number, dy: number, k = 1) => {
    if (disposed) return;
    angle += dx;
    if (mode !== "Plan") tilt = T.MathUtils.clamp(tilt + dy, 0.12, 1.55);
    zoom = T.MathUtils.clamp(zoom * k, 0.65, 2.7);
    paint();
  };
  // Pick the named envelope, not the instanced city, plants or decorative bands.
  const faces = model.children.filter((part) =>
    /^(glass|office|slab|envelope|garden|terrace)-\d+$/.test(part.name),
  );
  let down: PointerEvent | undefined;
  canvas.onpointerup = (event) => {
    if (!down || down.pointerId !== event.pointerId || level || mrt || mode === "Roof") return;
    down = undefined;
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        (2 * (event.clientX - bounds.left)) / bounds.width - 1,
        1 - (2 * (event.clientY - bounds.top)) / bounds.height,
      ),
      cam,
    );
    const hit = ray.intersectObjects(faces, false)[0];
    if (hit) location.hash = `building/${hit.object.name.split("-")[1]}`;
  };
  let previous: PointerEvent | undefined;
  canvas.onpointerdown = (e) => {
    down = e.button === 0 ? e : undefined;
    previous = e;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic or cancelled pointers may not be capturable.
    }
  };
  canvas.onpointermove = (e) => {
    if (previous && e.pointerId === previous.pointerId) {
      if (down && Math.hypot(down.clientX - e.clientX, down.clientY - e.clientY) > 4) down = undefined;
      adjust((previous.clientX - e.clientX) * 0.009, (e.clientY - previous.clientY) * 0.005);
      previous = e;
    }
  };
  canvas.onlostpointercapture = () => {
    down = previous = undefined;
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    adjust(0, 0, e.deltaY > 0 ? 0.92 : 1.09);
  };
  return {
    adjust,
    focus,
    flag(zone: Zone) {
      if (disposed) return;
      const node = canvas.parentElement?.querySelector<HTMLElement>(".flag");
      if (node) {
        node.dataset.anchor = `${zone.badge[0]},${top(8)},${zone.badge[1]}`;
        locate();
      }
    },
    train(choice: RailChoice, t: number) {
      if (disposed) return;
      rail?.move(choice, t);
      renderer.render(scene, cam);
    },
    moveAir(phase: number) {
      if (disposed || !air || !Number.isFinite(phase)) return;
      airPhase = phase;
      air.move(phase);
      renderer.render(scene, cam);
    },
    showServices(t: Trace, id: string) {
      if (disposed) return;
      const nextRouteKey = `${t.layer}:${t.zone.id}`;
      if (nextRouteKey !== airRouteKey) {
        airRouteKey = nextRouteKey;
        airPhase = 0;
      }
      if (circuits) {
        scene.remove(circuits);
        release(circuits);
      }
      circuits = serviceGroup(t, id);
      air = airOverlay(t);
      if (air) {
        if (airPhase !== 0) air.move(airPhase);
        circuits.add(air.group);
      }
      scene.add(circuits);
      paint();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      canvas.onwheel =
        canvas.onpointerup =
        canvas.onpointerdown =
        canvas.onpointermove =
        canvas.onlostpointercapture =
          null;
      circuits = undefined;
      air = undefined;
      airRouteKey = "";
      airPhase = 0;
      release(scene);
      light.shadow.dispose();
      renderer.dispose();
    },
  };
}
export function Viewer({
  level,
  active,
  services,
  rail,
  zone = zones[3],
}: {
  level: number;
  active?: string;
  services?: Trace;
  rail?: RailChoice;
  zone?: Zone;
}) {
  const mrt = Boolean(rail);
  const cutaway = Boolean(services);
  const chosen = services && [...services.steps, ...services.branches].find((d) => d.id === active);
  const ref = useRef<HTMLCanvasElement>(null),
    api = useRef<ReturnType<typeof create>>(null);
  const [fallback, setFallback] = useState(false);
  const move = useCallback((choice: RailChoice, t: number) => api.current?.train(choice, t), []);
  const moveAir = useCallback((phase: number) => api.current?.moveAir(phase), []);
  const initial = mrt ? "MRT" : level ? "3D" : "Whole";
  const [mode, setMode] = useState<View>(initial);
  const selected = useRef(active);
  function focus(name: View) {
    api.current?.focus(name);
    setMode(name);
  }
  useEffect(() => {
    if (active && active !== selected.current && mode === "Plan" && api.current) {
      api.current.focus("3D");
      setMode("3D");
    }
    selected.current = active;
  }, [active, mode]);
  useLayoutEffect(() => {
    setMode(initial);
    if (!ref.current) return;
    const el = ref.current;
    const lost = (event?: Event) => {
      event?.preventDefault();
      api.current?.dispose();
      api.current = null;
      setFallback(true);
    };
    el.addEventListener("webglcontextlost", lost);
    try {
      api.current = create(el, level, cutaway, mrt);
      setFallback(!api.current);
    } catch {
      lost();
    }
    return () => {
      el.removeEventListener("webglcontextlost", lost);
      api.current?.dispose();
      api.current = null;
    };
  }, [level, cutaway, initial, mrt]);
  useLayoutEffect(() => {
    if (!level && !mrt) api.current?.flag(zone);
  }, [zone, level, mrt]);
  useLayoutEffect(() => {
    if (services && active) api.current?.showServices(services, active);
  }, [services, active]);
  return (
    <>
      <div className={`view viewer ${level ? "isolated" : ""}`} data-view={mode}>
        <canvas
          ref={ref}
          tabIndex={fallback ? -1 : 0}
          aria-roledescription="3D model viewer"
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown + - 0 Home"
          onKeyDown={(e) => {
            if (!api.current || e.ctrlKey || e.altKey || e.metaKey) return;
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              api.current.adjust(-0.22, 0);
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              api.current.adjust(0.22, 0);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              api.current.adjust(0, 0.14);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              api.current.adjust(0, -0.14);
            } else if (e.key === "+" || e.key === "=") {
              e.preventDefault();
              api.current.adjust(0, 0, 1.15);
            } else if (e.key === "-" || e.key === "_") {
              e.preventDefault();
              api.current.adjust(0, 0, 0.87);
            } else if (e.key === "0" || e.key === "Home") {
              e.preventDefault();
              focus(initial);
            }
          }}
          aria-label={
            rail
              ? `Newport and MRT · ${rail.code} simulated train`
              : services
                ? `Level 8 ${services.zone.name} ${services.layer} cutaway`
                : level
                  ? `Level ${level} conceptual floor`
                  : "Newport Plaza 3D concept"
          }
        />
        {!cutaway && (
          <div className="viewtitle">
            <p className="kicker">
              {rail
                ? "Simulated movement · Not live"
                : level
                  ? level === 8 || level === 9
                    ? "Office plate"
                    : "Exterior study"
                  : "Tanjong Pagar · Singapore"}
            </p>
            <p className="viewtitle-title">
              {rail
                ? "Newport & MRT"
                : level
                  ? `Level ${String(level).padStart(2, "0")}`
                  : mode === "Roof"
                    ? "Sky Pool · cover off"
                    : mode === "Podium"
                      ? "Anson terraces"
                      : mode === "Sky gardens"
                        ? "Residential gardens"
                        : "Newport Plaza"}
            </p>
          </div>
        )}
        {!fallback ? (
          <>
            {!cutaway && !rail && (
              <fieldset className="viewpoints" aria-label="Architectural views">
                {(level ? floorViews : buildingViews).map((name) => (
                  <button
                    type="button"
                    key={name}
                    aria-pressed={name === mode}
                    onClick={() => focus(name)}
                  >
                    {name}
                  </button>
                ))}
              </fieldset>
            )}
            <div className="compass" aria-hidden="true">
              <i>
                <b>N</b>
                <span />
              </i>
            </div>
            {rail ? (
              <StationPins {...rail} />
            ) : cutaway ? (
              <span
                className="pin service-pin"
                hidden={!chosen?.location}
                data-anchor={chosen?.location ? `${chosen.location[0]},5.2,${chosen.location[1]}` : ""}
              >
                {chosen?.tag}
              </span>
            ) : level ? (
              assets
                .filter((a) => a.level === level)
                .map((a) => (
                  <a
                    key={a.id}
                    href={`#building/${level}/${a.id}`}
                    className={`pin ${active === a.id ? "active" : ""}`}
                    aria-current={active === a.id ? "true" : undefined}
                    data-anchor={[a.x, 3.25, a.z].join(",")}
                  >
                    {a.label}
                  </a>
                ))
            ) : (
              <div data-anchor="" className="flag">
                <a href="#building/9">
                  L09 <ChevronRight size={13} />
                </a>
                <a href={`#building/8/zone/${zone.id}`} title={`Level 8 · ${zone.name} trends`}>
                  L08 · {zone.id} <ChevronRight size={13} />
                </a>
              </div>
            )}
            <div className="tools">
              {(
                [
                  ["Rotate left", RotateCcw, () => api.current?.adjust(-0.35, 0)],
                  ["Rotate right", RotateCw, () => api.current?.adjust(0.35, 0)],
                  ["Zoom out", Minus, () => api.current?.adjust(0, 0, 0.83)],
                  ["Zoom in", Plus, () => api.current?.adjust(0, 0, 1.2)],
                  ["Reset view", Scan, () => focus(initial)],
                ] as const
              ).map(([name, Icon, fn]) => (
                <button type="button" key={name} aria-label={name} title={name} onClick={fn}>
                  <Icon />
                </button>
              ))}
            </div>
            <div className="hint">
              {mode === "Plan"
                ? "Rotate or zoom"
                : !mrt && !level && mode !== "Roof"
                  ? "Select a floor · Drag to orbit · Scroll to zoom"
                  : "Drag to orbit · Scroll to zoom"}
            </div>
          </>
        ) : (
          <div className="fallback" role="status">
            {cutaway && services ? (
              <>
                <p>WebGL 2 unavailable · 2D floor plan and point schedule remain available.</p>
                <div className="fallback-links">
                  <a
                    className="inline"
                    href={`#systems/${services.layer}/${services.zone.id}${active ? `/${active}` : ""}`}
                  >
                    Open 2D Floor plan
                  </a>
                  <a className="inline" href="#site">
                    Open Site map
                  </a>
                </div>
              </>
            ) : rail ? (
              <>
                <svg viewBox="-70 -50 140 100" role="img" aria-label="Site footprints">
                  <polygon points={d.podium.map((p) => p.join(",")).join(" ")} fill="#abc9cc" />
                  <polygon points={d.shaft.map((p) => p.join(",")).join(" ")} fill="#24626a" />
                </svg>
                <p>WebGL 2 unavailable · Site outlines only</p>
                <div className="fallback-links">
                  <a
                    className="inline"
                    href={`#site/${stations[rail.code].entrance}/${directions[rail.code][rail.way].nextCode}`}
                  >
                    Open {rail.code} service hours
                  </a>
                  <a className="inline" href="#review/travel">
                    Open Changi travel gate
                  </a>
                </div>
              </>
            ) : (
              <>
                <svg viewBox="-70 -50 140 100" role="img" aria-label="Site footprints">
                  <polygon points={d.podium.map((p) => p.join(",")).join(" ")} fill="#abc9cc" />
                  <polygon points={d.shaft.map((p) => p.join(",")).join(" ")} fill="#24626a" />
                </svg>
                <p>WebGL 2 unavailable · Site outlines only</p>
                <div className="fallback-links">
                  <a className="inline" href="#site">
                    Open Site map
                  </a>
                  {level === 8 && (
                    <a className="inline" href={`#systems/cooling/${zone.id}`}>
                      Open 2D Floor plan
                    </a>
                  )}
                </div>
              </>
            )}
          </div>
        )}
        <div className="credit">
          {level ? (
            level !== 8 && level !== 9 ? (
              "Concept only · Exterior model"
            ) : mode === "Plan" ? (
              "Indicative plan · Equipment hidden"
            ) : (
              "Concept only · Illustrative M&E"
            )
          ) : (
            <>
              Approx. geometry ·{" "}
              <a target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/copyright">
                © OpenStreetMap contributors
              </a>
            </>
          )}
        </div>
      </div>
      {services?.layer === "cooling" && !fallback && <AirGuide route={services} move={moveAir} />}
      {rail && !fallback && <TrainPlayer key={`${rail.code}-${rail.way}`} choice={rail} move={move} />}
    </>
  );
}
