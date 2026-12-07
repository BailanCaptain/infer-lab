import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import city from "./city.json";
import {
  buildLandmarkVolumes,
  computeLandmarkCameraPose,
  type LandmarkProjection,
  type LandmarkVolume,
  parseCssColorToThree,
  projectLandmarkAnchor,
  stepCriticallyDampedVec3,
} from "./cityLandmarks";

export type { LandmarkProjection };

export interface CityScene {
  reset: () => void;
  tour: (enabled: boolean) => boolean;
  suspend: (paused: boolean) => void;
  focusLandmark?: (id: string | null) => void;
  dispose: () => void;
}
type Callbacks = {
  onLoad: () => void;
  onProgress: (percent: number) => void;
  onError: () => void;
  onInteract: () => void;
  onLandmarkSelect?: (id: string | null) => void;
  onLandmarkProject?: (projection: LandmarkProjection | null) => void;
};

type ThemeMode = "porcelain" | "basalt";

const FALLBACK_CANVAS: Record<ThemeMode, string> = {
  porcelain: "#f5f2ea",
  basalt: "#131716",
};

function resolveThemeMode(): ThemeMode {
  return document.documentElement.dataset.theme === "basalt" ? "basalt" : "porcelain";
}

function readCanvasColor(mode: ThemeMode): THREE.Color {
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--color-canvas");
  return parseCssColorToThree(raw, FALLBACK_CANVAS[mode]);
}

/** Demand-driven architectural maquette viewer: 0 rAF when idle, zero-seam porcelain/basalt optics. */
export function createCityScene(host: HTMLDivElement, callbacks: Callbacks): CityScene {
  const scene = new THREE.Scene();
  const initialMode = resolveThemeMode();
  const initialBg = readCanvasColor(initialMode);
  const fog = new THREE.Fog(initialBg, 68, 175);
  scene.background = initialBg.clone();
  scene.fog = fog;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.domElement.setAttribute("role", "img");
  renderer.domElement.setAttribute("aria-label", "推理之旅城市模型，拖动旋转视角");
  host.appendChild(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.2, 280);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  controls.enablePan = false;
  controls.enableZoom = false;
  // OrbitControls 构造器会把内联 touchAction 设为 none；合体首页需要纵向滑动把页面滚进目录，横向拖动旋转城市。
  renderer.domElement.style.touchAction = "pan-y";
  controls.minDistance = 15;
  controls.maxDistance = 140;
  controls.minPolarAngle = Math.PI * 0.16;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.autoRotateSpeed = 0.22;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const reducedMotion = () => motion.matches || new URLSearchParams(location.search).has("nofx");
  const homeTarget = new THREE.Vector3(...city.camera.target);
  const homePosition = new THREE.Vector3();
  const landmarks = buildLandmarkVolumes(city.landmarks);
  const landmarksById = new Map<string, LandmarkVolume>(landmarks.map((lm) => [lm.id, lm]));
  let activeLandmark: LandmarkVolume | null = null;
  let lastProjectionKey = "";
  let transitionActive = false;
  const goalPosition = new THREE.Vector3();
  const goalTarget = new THREE.Vector3();
  const posVelocity = new THREE.Vector3();
  const targetVelocity = new THREE.Vector3();
  const lightMaterials = new Set<THREE.MeshStandardMaterial>();
  let disposed = false;
  let suspended = false;
  let frame: number | null = null;
  let inFrame = false;
  let dirty = true;
  let lastFrame = 0;
  let lastTourFrame = 0;
  const tourInterval = 1000 / 30;
  let renderCount = 0;
  let width = 1;
  let height = 1;
  let initialized = false;
  let userMoved = false;
  const hemi = new THREE.HemisphereLight(0xfffdf7, 0x6e7b74, 2.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(city.palette.light, 2.95);
  sun.position.set(-30, 52, 15);
  sun.target.position.set(0, 0, -12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 1, far: 130 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.08;
  sun.shadow.bias = -0.0002;
  scene.add(sun, sun.target);

  const warmSkyTint = new THREE.Color(0xfffdf7);
  const nightLampColor = new THREE.Color(0xffe7a1);

  function applyTheme() {
    const mode = resolveThemeMode();
    const canvasColor = readCanvasColor(mode);
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(canvasColor);
    } else {
      scene.background = canvasColor.clone();
    }
    fog.color.copy(canvasColor);
    if (mode === "basalt") {
      fog.near = 62;
      fog.far = 168;
      renderer.toneMappingExposure = 0.98;
      hemi.color.setHex(0x526d75);
      hemi.groundColor.setHex(0x141c1b);
      hemi.intensity = 1.38;
      sun.color.setHex(0x9ab4c6);
      sun.intensity = 0.88;
      for (const mat of lightMaterials) {
        mat.emissive.copy(nightLampColor);
        mat.emissiveIntensity = 1.15;
      }
    } else {
      fog.near = 68;
      fog.far = 175;
      renderer.toneMappingExposure = 1.06;
      hemi.color.copy(canvasColor).lerp(warmSkyTint, 0.35);
      hemi.groundColor.setHex(0x6e7b74);
      hemi.intensity = 2.15;
      sun.color.set(city.palette.light);
      sun.intensity = 2.95;
      for (const mat of lightMaterials) {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
    }
    host.dataset.themeMode = mode;
    invalidate();
  }

  function emitProjection(projection: LandmarkProjection | null) {
    if (!callbacks.onLandmarkProject) return;
    const key = projection
      ? `${projection.id}:${projection.x}:${projection.y}:${projection.visible ? 1 : 0}`
      : "null";
    if (key === lastProjectionKey) return;
    lastProjectionKey = key;
    callbacks.onLandmarkProject(projection);
  }

  function stopTransition() {
    transitionActive = false;
    posVelocity.set(0, 0, 0);
    targetVelocity.set(0, 0, 0);
  }

  function invalidate() {
    dirty = true;
    if (!disposed && !suspended && !document.hidden && !inFrame && frame === null)
      frame = requestAnimationFrame(draw);
  }
  function draw(now: number) {
    frame = null;
    if (disposed || suspended || document.hidden) return;
    // User input and landmark transitions run at full refresh; only unattended tour is capped at 30 FPS.
    if (controls.autoRotate && !transitionActive && !dirty && now - lastTourFrame < tourInterval) {
      frame = requestAnimationFrame(draw);
      return;
    }
    if (controls.autoRotate && !transitionActive) {
      // Keep the remainder so a 75 Hz display doesn't turn the 30 FPS tour into 25 FPS.
      lastTourFrame = now - ((now - lastTourFrame) % tourInterval);
    }
    inFrame = true;
    const delta = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
    lastFrame = now;
    if (transitionActive) {
      const stepDt = delta > 0 ? delta : 1 / 60;
      const posDone = stepCriticallyDampedVec3(camera.position, posVelocity, goalPosition, stepDt);
      const targetDone = stepCriticallyDampedVec3(controls.target, targetVelocity, goalTarget, stepDt);
      dirty = true;
      if (posDone && targetDone) {
        stopTransition();
      }
    }
    controls.update(delta);
    if (dirty) {
      renderer.render(scene, camera);
      host.dataset.renderCount = String(++renderCount);
      host.dataset.drawCalls = String(renderer.info.render.calls);
      host.dataset.triangles = String(renderer.info.render.triangles);
      host.dataset.cameraPosition = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
      if (activeLandmark) {
        emitProjection(projectLandmarkAnchor(activeLandmark, camera, width, height));
      }
      dirty = false;
    }
    inFrame = false;
    if (controls.autoRotate || transitionActive) frame = requestAnimationFrame(draw);
  }
  function focusLandmark(id: string | null) {
    if (disposed) return;
    if (id === null) {
      activeLandmark = null;
      emitProjection(null);
      if (
        camera.position.distanceToSquared(homePosition) < 1e-4 &&
        controls.target.distanceToSquared(homeTarget) < 1e-4
      ) {
        stopTransition();
        return;
      }
      if (reducedMotion()) {
        stopTransition();
        camera.position.copy(homePosition);
        controls.target.copy(homeTarget);
        controls.update();
        invalidate();
        return;
      }
      goalPosition.copy(homePosition);
      goalTarget.copy(homeTarget);
      transitionActive = true;
      lastFrame = 0;
      invalidate();
      return;
    }
    const landmark = landmarksById.get(id);
    if (!landmark) return;
    controls.autoRotate = false;
    activeLandmark = landmark;
    const pose = computeLandmarkCameraPose(
      landmark,
      homeTarget,
      homePosition,
      controls.minPolarAngle,
      controls.maxPolarAngle,
    );
    if (reducedMotion()) {
      stopTransition();
      camera.position.copy(pose.position);
      controls.target.copy(pose.target);
      controls.update();
      invalidate();
      return;
    }
    goalPosition.copy(pose.position);
    goalTarget.copy(pose.target);
    transitionActive = true;
    lastFrame = 0;
    invalidate();
  }
  function reset() {
    userMoved = false;
    controls.autoRotate = false;
    activeLandmark = null;
    stopTransition();
    emitProjection(null);
    camera.position.copy(homePosition);
    controls.target.copy(homeTarget);
    controls.update();
    callbacks.onInteract();
    invalidate();
  }
  const resize = () => {
    const bounds = host.getBoundingClientRect();
    width = bounds.width;
    height = Math.max(1, bounds.height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    // Bound fragment work on large / high-DPI displays without resizing during a drag.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25, Math.sqrt(2_500_000 / (width * height))));
    renderer.setSize(width, height);
    homePosition
      .copy(homeTarget)
      .add(new THREE.Vector3(...city.camera.offset).multiplyScalar(Math.max(1, 0.9 / camera.aspect)));
    if (!initialized || (!userMoved && !controls.autoRotate && !activeLandmark && !transitionActive)) {
      camera.position.copy(homePosition);
      controls.target.copy(homeTarget);
      initialized = true;
    }
    invalidate();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  applyTheme();
  const manager = new THREE.LoadingManager();
  const draco = new DRACOLoader(manager)
    .setDecoderPath(`${import.meta.env.BASE_URL}draco/`)
    .setWorkerLimit(1);
  const loader = new GLTFLoader(manager).setDRACOLoader(draco);
  function disposeModel(object: THREE.Object3D) {
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    object.traverse((item) => {
      if (!(item instanceof THREE.Mesh)) return;
      item.geometry.dispose();
      for (const material of Array.isArray(item.material) ? item.material : [item.material])
        materials.add(material);
    });
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      material.dispose();
    }
    for (const texture of textures) {
      texture.dispose();
      if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) texture.image.close();
    }
  }
  loader.load(
    `${import.meta.env.BASE_URL}models/${city.model}`,
    (gltf) => {
      if (disposed) {
        disposeModel(gltf.scene);
        return;
      }
      const model = gltf.scene;
      model.traverse((item) => {
        if (item instanceof THREE.Mesh) {
          item.castShadow = true;
          item.receiveShadow = true;
          const meshName = item.name.toLowerCase();
          const mats = Array.isArray(item.material) ? item.material : [item.material];
          for (const mat of mats) {
            if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
            const matName = mat.name.toLowerCase();
            if (meshName.includes("light") || matName.includes("light")) {
              lightMaterials.add(mat);
            } else if (meshName.includes("water") || matName.includes("water")) {
              mat.roughness = 0.34;
            }
          }
        }
      });
      scene.add(model);
      applyTheme();
      renderer.shadowMap.needsUpdate = true;
      host.dataset.sceneReady = "true";
      callbacks.onLoad();
      invalidate();
    },
    (event) => {
      if (!disposed && event.total) callbacks.onProgress(Math.round((event.loaded / event.total) * 100));
    },
    () => {
      if (!disposed) callbacks.onError();
    },
  );

  const interact = () => {
    userMoved = true;
    controls.autoRotate = false;
    stopTransition();
    callbacks.onInteract();
    invalidate();
  };
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      const hadLandmark = activeLandmark !== null;
      reset();
      if (hadLandmark) callbacks.onLandmarkSelect?.(null);
    }
  };
  const visibility = () => {
    if (document.hidden && frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    } else {
      lastFrame = 0;
      invalidate();
    }
  };
  const motionChange = () => {
    if (reducedMotion()) {
      controls.autoRotate = false;
      if (transitionActive) {
        stopTransition();
        camera.position.copy(goalPosition);
        controls.target.copy(goalTarget);
        controls.update();
      }
      callbacks.onInteract();
      invalidate();
    }
  };
  const lost = (event: Event) => {
    event.preventDefault();
    controls.autoRotate = false;
    stopTransition();
    callbacks.onError();
  };
  const onThemeChange = () => {
    if (!disposed) applyTheme();
  };
  const themeObserver = new MutationObserver(onThemeChange);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  window.addEventListener("infer-theme-change", onThemeChange);
  controls.addEventListener("start", interact);
  controls.addEventListener("change", invalidate);
  renderer.domElement.addEventListener("webglcontextlost", lost);
  window.addEventListener("keydown", key);
  document.addEventListener("visibilitychange", visibility);
  motion.addEventListener("change", motionChange);
  return {
    reset,
    focusLandmark,
    suspend: (paused) => {
      suspended = paused;
      if (paused && frame !== null) {
        cancelAnimationFrame(frame);
        frame = null;
      } else if (!paused) {
        lastFrame = 0;
        invalidate();
      }
    },
    tour: (enabled) => {
      if (enabled) {
        reset();
        lastTourFrame = performance.now();
      }
      controls.autoRotate = enabled && !reducedMotion();
      invalidate();
      return controls.autoRotate;
    },
    dispose: () => {
      disposed = true;
      if (frame !== null) cancelAnimationFrame(frame);
      themeObserver.disconnect();
      window.removeEventListener("infer-theme-change", onThemeChange);
      observer.disconnect();
      controls.dispose();
      manager.abort();
      draco.dispose();
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      window.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", visibility);
      motion.removeEventListener("change", motionChange);
      lightMaterials.clear();
      disposeModel(scene);
      sun.shadow.dispose();
      renderer.dispose();
      try {
        renderer.forceContextLoss();
      } catch {}
      renderer.domElement.remove();
      delete host.dataset.sceneReady;
      delete host.dataset.cameraPosition;
      delete host.dataset.themeMode;
    },
  };
}
