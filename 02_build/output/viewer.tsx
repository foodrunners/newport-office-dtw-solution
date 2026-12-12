import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { RotateCcw, RotateCw, Plus, Minus, Scan, ChevronRight } from "lucide-react";
import { buildModel, top } from "./model";
import { assets } from "./assets";
import d from "../../01_evidence/output/district.json" with { type: "json" };

function create(canvas: HTMLCanvasElement, level: number) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true });
  if (!gl) return null;
  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true });
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 1600);
  const target = level ? new T.Vector3(-19, 1, 0) : new T.Vector3(-16, 98, 0);
  const light = new T.DirectionalLight(0xffefd4, 1.89);
  light.position.set(-150, 300, 160);
  scene.add(light, new T.HemisphereLight(0xe5f5ff, 0xa8bcc5, 2.04));
  const model = buildModel(level);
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
  let angle = level ? 0.23 : 0.68,
    tilt = level ? 1.04 : 0.38,
    zoom = 1;
  function paint() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    const unit =
      (level ? Math.max(91, (111 * h) / w) : Math.max(h < 490 ? 343 : 291, (190 * h) / w)) / zoom;
    cam.top = unit / 2;
    cam.bottom = -cam.top;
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
  size();
  const adjust = (dx: number, dy: number, k = 1) => {
    angle += dx;
    tilt = T.MathUtils.clamp(tilt + dy, 0.16, 1.55);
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
    reset() {
      angle = level ? 0.23 : 0.68;
      tilt = level ? 1.04 : 0.38;
      zoom = 1;
      paint();
    },
    dispose() {
      observer.disconnect();
      canvas.onwheel = canvas.onpointerdown = canvas.onpointermove = canvas.onlostpointercapture = null;
      scene.traverse((m) => {
        if (m instanceof T.Mesh) {
          m.geometry.dispose();
          m.material.dispose();
          if (m instanceof T.InstancedMesh) m.dispose();
        }
      });
      renderer.dispose();
    },
  };
}
export function Viewer({ level, active }: { level: number; active?: string }) {
  const ref = useRef<HTMLCanvasElement>(null),
    api = useRef<ReturnType<typeof create>>(null);
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    const lost = () => setFallback(true);
    el.addEventListener("webglcontextlost", lost);
    try {
      api.current = create(el, level);
      setFallback(!api.current);
    } catch {
      lost();
    }
    return () => {
      el.removeEventListener("webglcontextlost", lost);
      api.current?.dispose();
    };
  }, [level]);
  return (
    <div className={`view viewer ${level ? "isolated" : ""}`}>
      <canvas
        ref={ref}
        aria-label={level ? `Level ${level} conceptual floor` : "Newport Plaza 3D concept"}
      />
      <div className="viewtitle">
        <p className="kicker">{level ? "Office plate" : "Tanjong Pagar · Singapore"}</p>
        <h2>{level ? `Level 0${level}` : "Newport Plaza"}</h2>
      </div>
      {!fallback ? (
        <>
          <div className="compass">
            <i>
              <b>N</b>
              <span />
            </i>
          </div>
          {level ? (
            assets
              .filter((a) => a.level === level)
              .map((a) => (
                <a
                  key={a.id}
                  href={`#building/${level}/${a.id}`}
                  className={`pin ${active === a.id ? "active" : ""}`}
                  data-anchor={[a.x, 3.25, a.z].join(",")}
                >
                  {a.tag}
                </a>
              ))
          ) : (
            <div data-anchor={`4,${top(8)},3`} className="flag">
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
                ["Reset view", Scan, () => api.current?.reset()],
              ] as const
            ).map(([name, Icon, fn]) => (
              <button type="button" key={name} aria-label={name} title={name} onClick={fn}>
                <Icon />
              </button>
            ))}
          </div>
          <div className="hint">Drag to orbit · Scroll to zoom</div>
        </>
      ) : (
        <div className="fallback">
          <svg viewBox="-70 -50 140 100" role="img" aria-label="Site footprints">
            <polygon points={d.podium.map((p) => p.join(",")).join(" ")} fill="#abc9cc" />
            <polygon points={d.shaft.map((p) => p.join(",")).join(" ")} fill="#24626a" />
          </svg>
          WebGL 2 unavailable · Site outlines only
        </div>
      )}
      <div className="credit">
        {level ? (
          "Concept only · Illustrative M&E"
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
