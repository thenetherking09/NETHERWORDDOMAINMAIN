import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  setupCraftRenderer,
  createStoneTextureSet,
  createContactShadow,
  makePlacardTexture
} from "/JS/three-craft.js";

const _pointer = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();

class Oracle3DStage {
  constructor() {
    this.canvas = document.getElementById("oracle-3d-canvas");
    if (!this.canvas) return;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#05040b");
    this.scene.fog = new THREE.FogExp2("#05040b", 0.025);

    const width = window.innerWidth || 1280;
    const height = window.innerHeight || 720;

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.2, 110);
    this.camera.position.set(0, 4.4, 13.5);

    const { renderer, isSoftwareGl } = setupCraftRenderer({
      canvas: this.canvas,
      width,
      height,
      scene: this.scene,
      exposure: 1.15
    });
    this.renderer = renderer;
    this.isSoftware = isSoftwareGl;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(0, 2.2, -1.2);
    this.controls.enableDamping = !this.isSoftware;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 24;
    this.controls.maxPolarAngle = Math.PI * 0.48;
    this.controls.addEventListener("change", () => {
      if (this.isSoftware) this.requestRender();
    });

    this.textureLoader = new THREE.TextureLoader();
    this.activeTextures = [];
    this.activeVideos = [];
    this.interactiveFrames = [];
    this.projectionGroup = new THREE.Group();
    this.scene.add(this.projectionGroup);

    this.desiredTarget = new THREE.Vector3(0, 2.2, -1.2);
    this._renderRaf = 0;
    this._lastTime = performance.now();

    this.buildSanctumArchitecture();
    this.bindInteractions();

    if (this.isSoftware) {
      setInterval(() => {
        if (this.activeVideos.some((v) => !v.paused && v.readyState >= 2)) {
          this.requestRender();
        }
      }, 140);
      this.requestRender();
    } else {
      this.animate();
    }
  }

  buildSanctumArchitecture() {
    const hemi = new THREE.HemisphereLight("#8ab4f8", "#1a0e1d", 1.15);
    const key = new THREE.DirectionalLight("#ffe4b8", 1.85);
    key.position.set(7, 16, 10);
    this.crystalLight = new THREE.PointLight("#d4af37", 2.8, 28, 1.4);
    this.crystalLight.position.set(0, 3.2, 0.5);
    this.scene.add(hemi, key, this.crystalLight);

    const stoneMaps = createStoneTextureSet(this.renderer, { baseHex: "#171324", mortarHex: "#07060b", repeat: 7 });
    const floorMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: stoneMaps.map,
      bumpMap: stoneMaps.bumpMap,
      bumpScale: 0.035,
      roughness: 0.72,
      metalness: 0.16
    });
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(16, 16.5, 0.45, 36), floorMat);
    floor.position.y = -0.225;
    this.scene.add(floor);

    const obsidianMat = new THREE.MeshStandardMaterial({ color: "#141020", roughness: 0.42, metalness: 0.35 });
    const brassMat = new THREE.MeshStandardMaterial({ color: "#d4af37", roughness: 0.25, metalness: 0.85 });

    // Central Stepped Scrying Dais
    const daisBase = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.2, 0.36, 12), obsidianMat);
    daisBase.position.y = 0.18;
    const daisUpper = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.25, 0.28, 12), obsidianMat);
    daisUpper.position.y = 0.5;
    const ringTrim = new THREE.Mesh(new THREE.TorusGeometry(2.02, 0.055, 10, 48), brassMat);
    ringTrim.rotation.x = Math.PI / 2;
    ringTrim.position.y = 0.65;
    const daisShadow = createContactShadow(3.6, 0.48);
    daisShadow.position.y = 0.02;
    this.scene.add(daisBase, daisUpper, ringTrim, daisShadow);

    // Levitating Astrolabe & Scrying Crystal
    this.astrolabe = new THREE.Group();
    this.astrolabe.position.set(0, 2.15, 0.4);

    this.outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.045, 10, 48), brassMat);
    this.innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.035, 10, 40), brassMat);
    this.innerRing.rotation.x = Math.PI / 3;
    const crystalMat = new THREE.MeshStandardMaterial({
      color: "#c084fc",
      emissive: "#7c3aed",
      emissiveIntensity: 0.85,
      roughness: 0.12,
      metalness: 0.25
    });
    this.crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), crystalMat);
    this.astrolabe.add(this.outerRing, this.innerRing, this.crystal);
    this.scene.add(this.astrolabe);

    // 6 Carved Stone Rune Pillars encircling the Sanctum (0°,60°,120°.. keeping 90° camera sightline clear)
    const pillarCount = 6;
    for (let i = 0; i < pillarCount; i += 1) {
      const angle = (i / pillarCount) * Math.PI * 2;
      const radius = 10.6;
      const px = Math.cos(angle) * radius;
      const pz = Math.sin(angle) * radius - 1.2;

      const pGroup = new THREE.Group();
      pGroup.position.set(px, 0, pz);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 1.4), obsidianMat);
      plinth.position.y = 0.275;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 6.2, 8), obsidianMat);
      shaft.position.y = 3.6;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.35, 1.2), brassMat);
      cap.position.y = 6.85;
      const lantern = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshBasicMaterial({ color: "#f6d887" })
      );
      lantern.position.y = 7.35;
      const shadow = createContactShadow(1.3, 0.45);
      shadow.position.y = 0.02;
      pGroup.add(plinth, shaft, cap, lantern, shadow);
      this.scene.add(pGroup);
    }
  }

  bindInteractions() {
    window.addEventListener("resize", () => {
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 720;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      if (this.isSoftware) this.requestRender();
    });

    let downPos = { x: 0, y: 0 };
    const cast = (clientX, clientY) => {
      const rect = this.canvas.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, this.camera);
      return _raycaster.intersectObjects(this.interactiveFrames, false);
    };

    this.canvas.addEventListener("pointerdown", (e) => {
      downPos = { x: e.clientX, y: e.clientY };
    });

    this.canvas.addEventListener("pointermove", (e) => {
      const hits = cast(e.clientX, e.clientY);
      this.canvas.style.cursor = hits.length ? "pointer" : "grab";
    });

    this.canvas.addEventListener("pointerup", (e) => {
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
      const hits = cast(e.clientX, e.clientY);
      const data = hits[0]?.object?.userData?.frameMeta;
      if (!data) return;

      if (data.type === "video" && data.videoEl) {
        if (data.videoEl.paused) data.videoEl.play().catch(() => {});
        else data.videoEl.pause();
      } else if (data.vault && data.number && window.__ORACLE_STAGE_HOOKS__?.pullPlate) {
        window.__ORACLE_STAGE_HOOKS__.pullPlate(data.vault, data.number);
      }
    });
  }

  clearProjections() {
    this.interactiveFrames = [];
    for (const vid of this.activeVideos) {
      try {
        vid.pause();
        vid.removeAttribute("src");
        vid.load();
      } catch {}
    }
    this.activeVideos = [];
    for (const tex of this.activeTextures) {
      try { tex.dispose(); } catch {}
    }
    this.activeTextures = [];

    this.projectionGroup.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose?.();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose?.());
        else obj.material?.dispose?.();
      }
    });
    this.projectionGroup.clear();
  }

  createDisplayPedestal({ x, y = 0, z, rotY = 0, width = 2.8, height = 3.5, title, subtitle, accent = "#e5c366", imageUrl, clipUrl = null, meta = {} }) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotY;

    const stoneMat = new THREE.MeshStandardMaterial({ color: "#191527", roughness: 0.72, metalness: 0.2 });
    const trimMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.28, metalness: 0.72 });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.5, 1.0), stoneMat);
    plinth.position.y = 0.25;
    const frameBack = new THREE.Mesh(new THREE.BoxGeometry(width + 0.24, height + 0.24, 0.18), trimMat);
    frameBack.position.y = 0.65 + height * 0.5;

    let artMat;
    let videoEl = null;
    if (clipUrl) {
      videoEl = document.createElement("video");
      videoEl.src = clipUrl;
      videoEl.muted = true;
      videoEl.loop = true;
      videoEl.playsInline = true;
      videoEl.crossOrigin = "anonymous";
      videoEl.preload = "auto";
      videoEl.addEventListener("loadeddata", () => { if (this.isSoftware) this.requestRender(); });
      videoEl.addEventListener("canplay", () => { if (this.isSoftware) this.requestRender(); });
      videoEl.addEventListener("seeked", () => { if (this.isSoftware) this.requestRender(); });
      videoEl.play().catch(() => {});
      this.activeVideos.push(videoEl);

      const vTex = new THREE.VideoTexture(videoEl);
      vTex.colorSpace = THREE.SRGBColorSpace;
      this.activeTextures.push(vTex);
      artMat = new THREE.MeshBasicMaterial({ map: vTex });
    } else {
      artMat = new THREE.MeshBasicMaterial({ color: "#1b1628" });
      if (imageUrl) {
        this.textureLoader.load(
          imageUrl,
          (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
            artMat.color.set("#ffffff");
            artMat.map = tex;
            artMat.needsUpdate = true;
            this.activeTextures.push(tex);
            if (this.isSoftware) this.requestRender();
          },
          undefined,
          () => {}
        );
      }
    }

    const artPlane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), artMat);
    artPlane.position.set(0, 0.65 + height * 0.5, 0.11);

    const placardTex = makePlacardTexture(title || "ORACLE VISION", subtitle || "", accent);
    this.activeTextures.push(placardTex);
    const placard = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.max(2.2, width * 0.88), 0.54),
      new THREE.MeshBasicMaterial({ map: placardTex })
    );
    placard.position.set(0, 0.68, 0.52);

    const shadow = createContactShadow(width * 0.72, 0.45);
    shadow.position.y = 0.03;

    group.add(plinth, frameBack, artPlane, placard, shadow);
    artPlane.userData.frameMeta = { ...meta, type: clipUrl ? "video" : "image", videoEl };
    frameBack.userData.frameMeta = { ...meta, type: clipUrl ? "video" : "image", videoEl };
    this.interactiveFrames.push(artPlane, frameBack);
    this.projectionGroup.add(group);
  }

  showArchiveRelic({ vault = "Otm", number = 1, imageUrl, clipUrl = null }) {
    this.clearProjections();
    this.crystalLight.color.set("#e5c366");
    this.desiredTarget.set(0, 2.5, -3.2);

    if (clipUrl) {
      // Side-by-side 3D Plate Plaque + Live Video Clip Scrying Monolith
      this.createDisplayPedestal({
        x: -2.4,
        z: -4.2,
        rotY: 0.24,
        width: 2.7,
        height: 3.4,
        title: `${String(vault).toUpperCase()} #${number}`,
        subtitle: "PULLED ARCHIVE PLATE",
        accent: "#e5c366",
        imageUrl,
        meta: { vault, number }
      });
      this.createDisplayPedestal({
        x: 2.3,
        z: -4.0,
        rotY: -0.24,
        width: 4.1,
        height: 2.6,
        title: `▶ LIVE SCRYING CLIP`,
        subtitle: "CLICK SCREEN TO PLAY / PAUSE",
        accent: "#f87171",
        clipUrl,
        meta: { vault, number }
      });
    } else {
      this.createDisplayPedestal({
        x: 0,
        z: -4.2,
        rotY: 0,
        width: 3.1,
        height: 3.85,
        title: `${String(vault).toUpperCase()} PLATE #${number}`,
        subtitle: "ORACLE ARCHIVE SUMMON",
        accent: "#e5c366",
        imageUrl,
        meta: { vault, number }
      });
    }

    if (this.isSoftware) this.requestRender();
  }

  showStoryFrames(frames = [], metadata = {}) {
    this.clearProjections();
    this.crystalLight.color.set("#c084fc");
    this.desiredTarget.set(0, 2.4, -3.4);

    const list = Array.isArray(frames) ? frames.slice(0, 3) : [];
    if (!list.length) return;

    const total = list.length;
    const spacing = 3.55;
    list.forEach((frame, idx) => {
      const offset = idx - (total - 1) / 2;
      const x = offset * spacing;
      const z = -4.6 + Math.abs(offset) * 0.65;
      const rotY = -offset * 0.28;
      this.createDisplayPedestal({
        x,
        z,
        rotY,
        width: 2.75,
        height: 3.4,
        title: frame.title || metadata.title || `SCENE ${idx + 1}`,
        subtitle: frame.caption || "ORACLE STORYBOARD",
        accent: frame.accent || "#c084fc",
        imageUrl: frame.imageUrl,
        meta: { vault: frame.vault, number: frame.number, title: frame.title }
      });
    });

    if (this.isSoftware) this.requestRender();
  }

  resetScryingStage() {
    this.clearProjections();
    this.crystalLight.color.set("#d4af37");
    this.desiredTarget.set(0, 2.2, -1.2);
    if (this.isSoftware) this.requestRender();
  }

  requestRender() {
    if (this._renderRaf) return;
    this._renderRaf = requestAnimationFrame(() => {
      this._renderRaf = 0;
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    const now = performance.now();
    const dt = Math.min(0.1, (now - this._lastTime) * 0.001);
    this._lastTime = now;

    if (this.astrolabe) {
      this.outerRing.rotation.y += dt * 0.42;
      this.outerRing.rotation.x += dt * 0.18;
      this.innerRing.rotation.z -= dt * 0.55;
      this.crystal.rotation.y += dt * 0.7;
      this.astrolabe.position.y = 2.15 + Math.sin(now * 0.0018) * 0.14;
    }

    const alpha = 1 - Math.exp(-4.5 * dt);
    this.controls.target.lerp(this.desiredTarget, alpha);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const stage = new Oracle3DStage();
  if (stage.renderer) window.__ORACLE_3D__ = stage;
});
