import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { RotateCcw, RotateCw, Plus, Minus, Scan, ChevronRight } from "lucide-react";
import { buildModel, serviceGroup, top } from "./model";
import type { Trace } from './services';
import { assets } from "./assets";
import d from "../../01_evidence/output/district.json" with { type: "json" };

// Target, bearing, elevation, minimum visible width and height in metres.
const views = {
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

function release(obj:T.Object3D){
  obj.traverse((m) => {
    if (m instanceof T.Mesh) {
      m.geometry.dispose();
      m.material.dispose();
      if (m instanceof T.InstancedMesh) m.dispose();
    }
  });
}
function create(canvas: HTMLCanvasElement, level: number,cutaway:boolean) {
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
    scene.fog = new T.Fog(0xe7eff1, 635, 1000);
    const ground = new T.Mesh(
      new T.PlaneGeometry(2200, 2200),
      new T.MeshBasicMaterial({ color: 0xe1eaec }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.86;
    scene.add(ground);
  }
  const nodes = Array.from(canvas.parentElement?.querySelectorAll<HTMLElement>("[data-anchor]") ?? []);
  const compass = canvas.parentElement?.querySelector<HTMLElement>(".compass i");
  let mode: View = level ? "3D" : "Whole",
    angle = 0,
    tilt = 0,
    zoom = 1;
  const overlay = model.getObjectByName(level ? "equipment" : "crown");
  let circuits:T.Group|undefined;
  function focus(view: View) {
    mode = view;
    const [x, y, z, bearing, elevation] = views[mode];
    target.set(x, y, z);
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
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    const head = cutaway?34:w <= 930 ? 105 : 79,
      foot = cutaway?54:h < 520 ? 74 : 98;
    const fitWidth = cutaway ? 92 : views[mode][5];
    const fitHeight = cutaway ? 60 : views[mode][6];
    const unit = Math.max((fitHeight * h) / Math.max(160, h - head - foot), (fitWidth * h) / w) / zoom;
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
    for (const node of nodes) {
      if(!node.dataset.anchor)continue;
      const p = new T.Vector3()
        .fromArray((node.dataset.anchor ?? "").split(",").map(Number))
        .project(cam);
      node.style.left = `${(1 + p.x) * 50}%`;
      node.style.top = `${(1 - p.y) * 50}%`;
    }
  }
  function size() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio * 1.25, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    paint();
  }
  const observer = new ResizeObserver(size);
  observer.observe(canvas);
  focus(mode);
  size();
  const adjust = (dx: number, dy: number, k = 1) => {
    angle += dx;
    if (mode !== "Plan") tilt = T.MathUtils.clamp(tilt + dy, 0.12, 1.55);
    zoom = T.MathUtils.clamp(zoom * k, 0.65, 2.7);
    paint();
  };
  let previous: PointerEvent | undefined;
  canvas.onpointerdown = (e) => {
    previous = e;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (previous && e.pointerId === previous.pointerId) {
      adjust((previous.clientX - e.clientX) * 0.009, (e.clientY - previous.clientY) * 0.005);
      previous = e;
    }
  };
  canvas.onlostpointercapture = () => {
    previous = undefined;
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    adjust(0, 0, e.deltaY > 0 ? 0.92 : 1.09);
  };
  return {
    adjust,
    focus,
    showServices(t:Trace,id:string){
      if(circuits){scene.remove(circuits);release(circuits)}
      circuits=serviceGroup(t,id);
      scene.add(circuits);
      paint();
    },
    dispose() {
      observer.disconnect();
      canvas.onwheel = canvas.onpointerdown = canvas.onpointermove = canvas.onlostpointercapture = null;
      release(scene);
      light.shadow.dispose();
      renderer.dispose();
    },
  };
}
export function Viewer({ level, active,services }: { level: number; active?: string;services?:Trace }) {
  const cutaway=Boolean(services);
  const chosen=services && [...services.steps,...services.branches].find(d=>d.id===active);
  const ref = useRef<HTMLCanvasElement>(null),
    api = useRef<ReturnType<typeof create>>(null);
  const [fallback, setFallback] = useState(false);
  const initial = level ? "3D" : "Whole";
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
  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    const lost = () => setFallback(true);
    el.addEventListener("webglcontextlost", lost);
    try {
      api.current = create(el, level,cutaway);
      setFallback(!api.current);
    } catch {
      lost();
    }
    return () => {
      el.removeEventListener("webglcontextlost", lost);
      api.current?.dispose();
    };
  }, [level,cutaway]);
  useEffect(()=>{
    if(services && active)api.current?.showServices(services,active);
  },[services,active]);
  return (
    <div className={`view viewer ${level ? "isolated" : ""}`} data-view={mode}>
      <canvas
        ref={ref}
        aria-label={services?`Level 8 ${services.zone.name} ${services.layer} cutaway`: level ? `Level ${level} conceptual floor` : "Newport Plaza 3D concept"}
      />
      {!cutaway && <div className="viewtitle">
        <p className="kicker">{level ? "Office plate" : "Tanjong Pagar · Singapore"}</p>
        <h2>
          {level
            ? `Level 0${level}`
            : mode === "Roof"
              ? "Sky Pool · cover off"
              : mode === "Podium"
                ? "Anson terraces"
                : mode === "Sky gardens"
                  ? "Residential gardens"
                  : "Newport Plaza"}
        </h2>
      </div>}
      {!fallback ? (
        <>
          {!cutaway && <fieldset className="viewpoints" aria-label="Architectural views">
            {(level ? floorViews : buildingViews).map((name) => (
              <button type="button" key={name} aria-pressed={name === mode} onClick={() => focus(name)}>
                {name}
              </button>
            ))}
          </fieldset>}
          <div className="compass">
            <i>
              <b>N</b>
              <span />
            </i>
          </div>
          {cutaway?<span className="pin service-pin" hidden={!chosen?.location} data-anchor={chosen?.location?`${chosen.location[0]},5.2,${chosen.location[1]}`:''}>{chosen?.tag}</span>:level ? (
            assets
              .filter((a) => a.level === level)
              .map((a) => (
                <a
                  key={a.id}
                  href={`#building/${level}/${a.id}`}
                  className={`pin ${active === a.id ? "active" : ""}`}
                  data-anchor={[a.x, 3.25, a.z].join(",")}
                >
                  {a.label}
                </a>
              ))
          ) : (
            <div data-anchor={`4,${top(8)},-13`} className="flag">
              <a href="#building/9">
                L09 <ChevronRight size={13} />
              </a>
              <a href="#building/8">
                L08 <ChevronRight size={13} />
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
            {mode === "Plan" ? "Equipment hidden · Rotate or zoom" : "Drag to orbit · Scroll to zoom"}
          </div>
        </>
      ) : (
        <div className="fallback">
          {cutaway?'WebGL 2 unavailable · Choose Floor plan to trace services.':<><svg viewBox="-70 -50 140 100" role="img" aria-label="Site footprints">
            <polygon points={d.podium.map((p) => p.join(",")).join(" ")} fill="#abc9cc" />
            <polygon points={d.shaft.map((p) => p.join(",")).join(" ")} fill="#24626a" />
          </svg>
          WebGL 2 unavailable · Site outlines only</>}
        </div>
      )}
      <div className="credit">
        {level ? (
          mode === "Plan" ? (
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
  );
}
