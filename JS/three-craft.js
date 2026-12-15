import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export function detectSoftwareWebGL(canvas) {
  try {
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (!ext) return false;
    const rendererName = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "");
    return /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(rendererName);
  } catch {
    return false;
  }
}

export function setupCraftRenderer({ canvas, width, height, scene, exposure = 1.1 }) {
  const isSoftwareGl = detectSoftwareWebGL(canvas);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isSoftwareGl,
    powerPreference: "high-performance"
  });
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = false;

  // Generate RoomEnvironment PMREM on all devices so metallic & dark stone PBR surfaces never reflect black vacuum
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  return { renderer, isSoftwareGl };
}

export function createStoneTextureSet(renderer, { baseHex = "#1e1a2a", mortarHex = "#0c0a12", repeat = 4 } = {}) {
  const size = 256;
  const albedoCanvas = document.createElement("canvas");
  const bumpCanvas = document.createElement("canvas");
  albedoCanvas.width = bumpCanvas.width = size;
  albedoCanvas.height = bumpCanvas.height = size;

  const actx = albedoCanvas.getContext("2d");
  const bctx = bumpCanvas.getContext("2d");

  actx.fillStyle = mortarHex;
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = "#181818";
  bctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  const cols = 4;
  const colW = size / cols;

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const x = c * colW + offset + 2;
      const y = r * rowH + 2;
      const w = colW - 4;
      const h = rowH - 4;
      const shade = ((r * 17 + c * 31) & 15) - 7;

      actx.fillStyle = baseHex;
      actx.fillRect(x, y, w, h);
      actx.fillStyle = shade >= 0 ? `rgba(255,255,255,${shade * 0.008})` : `rgba(0,0,0,${-shade * 0.012})`;
      actx.fillRect(x, y, w, h);

      const bumpVal = 155 + shade * 4;
      bctx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
      bctx.fillRect(x, y, w, h);
    }
  }

  // Subtle surface grain
  for (let i = 0; i < 650; i += 1) {
    const gx = (i * 73) % size;
    const gy = (i * 137) % size;
    actx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.08)";
    actx.fillRect(gx, gy, 2, 2);
    bctx.fillStyle = i % 2 === 0 ? "rgba(220,220,220,0.12)" : "rgba(40,40,40,0.14)";
    bctx.fillRect(gx, gy, 2, 2);
  }

  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() || 1;

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeat, repeat);
  bumpMap.anisotropy = maxAniso;

  return { map, bumpMap };
}

export function createWoodTextureSet(renderer, { baseHex = "#342219", grainHex = "#1e120d", repeat = 2 } = {}) {
  const size = 256;
  const albedo = document.createElement("canvas");
  const bump = document.createElement("canvas");
  albedo.width = bump.width = size;
  albedo.height = bump.height = size;
  const actx = albedo.getContext("2d");
  const bctx = bump.getContext("2d");

  actx.fillStyle = baseHex;
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = "#888888";
  bctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 8) {
    actx.fillStyle = grainHex;
    actx.fillRect(0, y, size, 2);
    bctx.fillStyle = "#303030";
    bctx.fillRect(0, y, size, 2);
  }

  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() || 1;
  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeat, repeat);
  bumpMap.anisotropy = maxAniso;

  return { map, bumpMap };
}

let sharedShadowTex = null;
export function createContactShadow(radius = 1.6, opacity = 0.42) {
  if (!sharedShadowTex) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, "rgba(0,0,0,0.85)");
    g.addColorStop(0.65, "rgba(0,0,0,0.35)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    sharedShadowTex = new THREE.CanvasTexture(c);
  }
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 24),
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      opacity,
      depthWrite: false
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

export function makePlacardTexture(title, subtitle = "", accent = "#e5c366", bg = "#0b0912") {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
  ctx.fillStyle = accent;
  ctx.font = "bold 36px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(title || "").slice(0, 24), c.width / 2, subtitle ? 62 : 80);
  if (subtitle) {
    ctx.fillStyle = "#efe5d2";
    ctx.font = "20px monospace";
    ctx.fillText(String(subtitle || "").slice(0, 36), c.width / 2, 118);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Multi-part gothic portal doorway anchored cleanly at bottom-center (y = 0)
 * Parts: threshold step, left/right plinths, chamfered jambs, architrave lintel, keystone, inner portal glow, signboard.
 */
export function createGothicPortal({
  width = 2.6,
  height = 2.8,
  depth = 0.42,
  frameMat,
  trimMat,
  glowColor = "#e5c366",
  title = "",
  subtitle = ""
}) {
  const group = new THREE.Group();
  const jambW = 0.28;

  const threshold = new THREE.Mesh(new THREE.BoxGeometry(width + 0.46, 0.14, depth + 0.36), frameMat);
  threshold.position.set(0, 0.07, 0);

  const leftPlinth = new THREE.Mesh(new THREE.BoxGeometry(jambW + 0.14, 0.34, depth + 0.16), trimMat);
  leftPlinth.position.set(-width / 2 + jambW / 2, 0.31, 0);
  const rightPlinth = new THREE.Mesh(new THREE.BoxGeometry(jambW + 0.14, 0.34, depth + 0.16), trimMat);
  rightPlinth.position.set(width / 2 - jambW / 2, 0.31, 0);

  const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(jambW, height - 0.3, depth), frameMat);
  leftJamb.position.set(-width / 2 + jambW / 2, 0.32 + (height - 0.3) / 2, 0);
  const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(jambW, height - 0.3, depth), frameMat);
  rightJamb.position.set(width / 2 - jambW / 2, 0.32 + (height - 0.3) / 2, 0);

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(width + 0.42, 0.34, depth + 0.18), trimMat);
  lintel.position.set(0, height + 0.12, 0);

  const keystone = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), trimMat);
  keystone.position.set(0, height + 0.14, depth * 0.52);

  const portalMat = new THREE.MeshStandardMaterial({
    color: glowColor,
    emissive: glowColor,
    emissiveIntensity: 0.78,
    roughness: 0.18,
    metalness: 0.25,
    transparent: true,
    opacity: 0.8
  });
  const portalVeil = new THREE.Mesh(new THREE.PlaneGeometry(width - jambW * 2, height - 0.12), portalMat);
  portalVeil.position.set(0, 0.14 + (height - 0.12) / 2, 0);

  group.add(threshold, leftPlinth, rightPlinth, leftJamb, rightJamb, lintel, keystone, portalVeil);

  if (title) {
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 0.28, 0.78),
      new THREE.MeshBasicMaterial({ map: makePlacardTexture(title, subtitle, glowColor) })
    );
    signBoard.position.set(0, height + 0.72, depth * 0.45);
    group.add(signBoard);
  }

  return group;
}
