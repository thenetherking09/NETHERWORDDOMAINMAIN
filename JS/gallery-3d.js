import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GALLERY_VAULTS, normalizeVaultKey } from "/lib/realm-rules.mjs";
import { buildGallery3DPage, computeExhibitionSlotTransform, GALLERY_3D_PAGE_SIZE } from "/lib/gallery-3d-layout.mjs";
import {
  setupCraftRenderer,
  createStoneTextureSet,
  createContactShadow,
  makePlacardTexture,
  createGothicPortal
} from "/JS/three-craft.js";

const _pointer = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();

class Gallery3DStage {
  constructor() {
    this.stageEl = document.getElementById("gallery-3d-stage");
    this.canvas = document.getElementById("gallery-3d-canvas");
    if (!this.stageEl || !this.canvas) return;

    this.isOpen = false;
    this.initialized = false;
    this.currentVault = normalizeVaultKey(document.body.dataset.dedicatedVault) || "Otm";
    this.currentPage = 0;
    this.statsMap = new Map();
    this.realmConfig = {};
    this.interactiveTargets = [];
    this.exhibitGroup = null;
    this.activeTextures = [];
    this.activeVideos = [];
    this.selectedExhibit = null;
    this.keysDown = new Set();
    this._rafId = 0;
    this._renderRaf = 0;
    this._lastTime = performance.now();
    this.textureLoader = new THREE.TextureLoader();

    this.bindDom();
    if (this.isSoftware === undefined) {
      setInterval(() => {
        if (this.isOpen && this.isSoftware && this.activeVideos.some((v) => !v.paused && v.readyState >= 2)) {
          this.requestRender();
        }
      }, 140);
    }
  }

  bindDom() {
    const enterBtns = [
      document.getElementById("enter-3d-gallery-btn"),
      document.getElementById("enter-3d-vault-btn")
    ].filter(Boolean);
    enterBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const activeVault = btn.dataset.vault || window.__GALLERY_CURRENT_VAULT__ || this.currentVault;
        this.open(activeVault);
      });
    });

    document.getElementById("g3d-exit-btn")?.addEventListener("click", () => this.close());
    document.getElementById("g3d-dock-toggle")?.addEventListener("click", () => {
      const dock = document.getElementById("gallery-3d-dock");
      const btn = document.getElementById("g3d-dock-toggle");
      const collapsed = dock?.classList.toggle("is-collapsed");
      if (btn) {
        btn.setAttribute("aria-expanded", String(!collapsed));
        btn.textContent = collapsed ? "▴ SHOW CONTROLS" : "▾ HIDE CONTROLS";
      }
    });

    document.getElementById("g3d-prev-set")?.addEventListener("click", () => {
      if (this.currentPage > 0) this.loadVaultPage(this.currentVault, this.currentPage - 1);
    });
    document.getElementById("g3d-next-set")?.addEventListener("click", () => {
      this.loadVaultPage(this.currentVault, this.currentPage + 1);
    });
    document.getElementById("g3d-jump-clips")?.addEventListener("click", () => {
      const clips = window.ArchiveClips?.[this.currentVault] || [];
      if (!clips.length) return;
      const m = String(clips[0]).match(/^(\d+)-/);
      const firstClipPlate = m ? Number(m[1]) : 1;
      const targetPage = Math.max(0, Math.floor((firstClipPlate - 1) / GALLERY_3D_PAGE_SIZE));
      this.loadVaultPage(this.currentVault, targetPage);
    });

    const vaultSelect = document.getElementById("g3d-vault-select");
    if (vaultSelect) {
      vaultSelect.replaceChildren();
      GALLERY_VAULTS.forEach((v) => {
        const opt = document.createElement("option");
        opt.value = v.key;
        opt.textContent = `${v.numeral} · ${v.label}`;
        vaultSelect.appendChild(opt);
      });
      vaultSelect.value = this.currentVault;
      vaultSelect.addEventListener("change", () => {
        this.loadVaultPage(vaultSelect.value, 0);
      });
    }

    document.getElementById("g3d-inspect-close")?.addEventListener("click", () => {
      const card = document.getElementById("g3d-inspect-card");
      if (card) card.hidden = true;
    });

    document.getElementById("g3d-inspect-theater")?.addEventListener("click", () => {
      if (!this.selectedExhibit) return;
      if (typeof window.__GALLERY_OPEN_PLATE__ === "function") {
        this.close();
        window.__GALLERY_OPEN_PLATE__(this.selectedExhibit.vault, this.selectedExhibit.number);
      }
    });

    document.getElementById("g3d-video-toggle")?.addEventListener("click", () => {
      const vid = this.activeVideos[0];
      if (!vid) return;
      if (vid.paused) vid.play().catch(() => {});
      else vid.pause();
      const btn = document.getElementById("g3d-video-toggle");
      if (btn) btn.textContent = vid.paused ? "▶ PLAY CLIP" : "❚❚ PAUSE CLIP";
    });
  }

  async ensureData() {
    if (this.statsMap.size > 0) return;
    try {
      const [statsRes, cfgRes] = await Promise.all([
        fetch("/api/stats", { cache: "no-store" }),
        fetch("/api/config", { cache: "no-store" })
      ]);
      if (statsRes.ok) {
        const sData = await statsRes.json();
        (sData.vaults || []).forEach((v) => this.statsMap.set(v.vault, v));
      }
      if (cfgRes.ok) {
        this.realmConfig = await cfgRes.json();
      }
    } catch {}
  }

  initThree() {
    if (this.initialized) return;
    this.initialized = true;
    const width = this.stageEl.clientWidth || window.innerWidth;
    const height = this.stageEl.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#05040a");
    this.scene.fog = new THREE.FogExp2("#05040a", 0.022);

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.2, 120);
    this.camera.position.set(0, 3.8, 14.5);

    const { renderer, isSoftwareGl } = setupCraftRenderer({
      canvas: this.canvas,
      width,
      height,
      scene: this.scene,
      exposure: 1.12
    });
    this.renderer = renderer;
    this.isSoftware = isSoftwareGl;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(0, 2.0, -3.5);
    this.controls.enableDamping = !this.isSoftware;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 2.5;
    this.controls.maxDistance = 30;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.addEventListener("change", () => {
      if (this.isSoftware) this.requestRender();
    });

    this.hemiLight = new THREE.HemisphereLight("#93c5fd", "#1b1420", 1.1);
    this.keyLight = new THREE.DirectionalLight("#ffe4b8", 1.75);
    this.keyLight.position.set(8, 16, 12);
    this.vaultGlowLight = new THREE.PointLight("#e5c366", 2.2, 34, 1.5);
    this.vaultGlowLight.position.set(0, 5.2, -6);
    this.scene.add(this.hemiLight, this.keyLight, this.vaultGlowLight);

    // Static grounded marble colonnade hall
    const floorMaps = createStoneTextureSet(this.renderer, { baseHex: "#15121f", mortarHex: "#06050a", repeat: 8 });
    const floorMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: floorMaps.map,
      bumpMap: floorMaps.bumpMap,
      bumpScale: 0.035,
      roughness: 0.72,
      metalness: 0.16
    });
    const hallFloor = new THREE.Mesh(new THREE.BoxGeometry(22, 0.4, 34), floorMat);
    hallFloor.position.set(0, -0.2, -2);
    this.scene.add(hallFloor);

    const carpetMat = new THREE.MeshStandardMaterial({ color: "#2d0c18", roughness: 0.85, metalness: 0.05 });
    const runner = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.04, 30), carpetMat);
    runner.position.set(0, 0.02, -2);
    this.runnerMat = carpetMat;
    this.scene.add(runner);

    // Architectural side piers flanking corridor
    const stoneTrim = new THREE.MeshStandardMaterial({ color: "#282236", roughness: 0.62, metalness: 0.25 });
    const brassMat = new THREE.MeshStandardMaterial({ color: "#d4af37", roughness: 0.28, metalness: 0.82 });
    this.brassMat = brassMat;

    [-7.8, 7.8].forEach((x) => {
      for (let z = -12; z <= 8; z += 5) {
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 1.1), stoneTrim);
        plinth.position.set(x, 0.225, z);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 6.2, 8), stoneTrim);
        col.position.set(x, 3.5, z);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.32, 0.96), brassMat);
        cap.position.set(x, 6.75, z);
        this.scene.add(plinth, col, cap);
      }
    });

    this.exhibitGroup = new THREE.Group();
    this.scene.add(this.exhibitGroup);

    window.addEventListener("resize", () => {
      if (!this.isOpen) return;
      const w = this.stageEl.clientWidth || window.innerWidth;
      const h = this.stageEl.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      if (this.isSoftware) this.requestRender();
    });

    // Raycast selection & hover
    const hoverTip = document.getElementById("g3d-hover-tip");
    let downPos = { x: 0, y: 0 };
    const cast = (clientX, clientY) => {
      const rect = this.canvas.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, this.camera);
      return _raycaster.intersectObjects(this.interactiveTargets, false);
    };

    this.canvas.addEventListener("pointerdown", (e) => { downPos = { x: e.clientX, y: e.clientY }; });
    this.canvas.addEventListener("pointermove", (e) => {
      const hits = cast(e.clientX, e.clientY);
      const hitMeta = hits[0]?.object?.userData?.exhibitMeta;
      if (hitMeta && hoverTip) {
        hoverTip.textContent = hitMeta.title + (hitMeta.clipUrl ? " · ▶ CLIP" : "");
        hoverTip.style.left = `${Math.min(window.innerWidth - 210, e.clientX + 12)}px`;
        hoverTip.style.top = `${Math.max(54, e.clientY - 30)}px`;
        hoverTip.hidden = false;
        this.canvas.style.cursor = "pointer";
      } else if (hoverTip) {
        hoverTip.hidden = true;
        this.canvas.style.cursor = "grab";
      }
    });
    this.canvas.addEventListener("pointerup", (e) => {
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
      const hits = cast(e.clientX, e.clientY);
      const hitMeta = hits[0]?.object?.userData?.exhibitMeta;
      if (hitMeta) this.inspectExhibit(hitMeta);
    });

    window.addEventListener("keydown", (e) => {
      if (!this.isOpen || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      this.keysDown.add(e.code);
      if (e.code === "Escape") this.close();
    });
    window.addEventListener("keyup", (e) => this.keysDown.delete(e.code));
  }

  clearExhibits() {
    this.interactiveTargets = [];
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
    if (this.exhibitGroup) {
      this.exhibitGroup.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose?.();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose?.());
          else obj.material?.dispose?.();
        }
      });
      this.exhibitGroup.clear();
    }
  }

  async loadVaultPage(vaultInput, page = 0) {
    this.currentVault = normalizeVaultKey(vaultInput) || "Otm";
    const stats = this.statsMap.get(this.currentVault);
    const totalImages = Number(stats?.image_count || 0);
    const clipList = window.ArchiveClips?.[this.currentVault] || [];
    const data = buildGallery3DPage({
      vaultInput: this.currentVault,
      totalImages,
      page,
      pageSize: GALLERY_3D_PAGE_SIZE,
      clipList,
      hallOfFame: this.realmConfig?.hallOfFame || []
    });
    this.currentPage = data.page;

    const vaultSelect = document.getElementById("g3d-vault-select");
    if (vaultSelect) vaultSelect.value = this.currentVault;
    const pageLabel = document.getElementById("g3d-page-label");
    if (pageLabel) {
      pageLabel.textContent = data.isEmpty
        ? `${data.vaultMeta.label} · AWAITING MEDIA`
        : `${data.vaultMeta.label} · SET ${data.page + 1}/${data.totalPages} (${data.totalItems} PLATES)`;
    }
    const jumpClipsBtn = document.getElementById("g3d-jump-clips");
    if (jumpClipsBtn) jumpClipsBtn.hidden = clipList.length === 0;
    const videoToggleBtn = document.getElementById("g3d-video-toggle");
    if (videoToggleBtn) videoToggleBtn.hidden = data.clipsInSlice.length === 0;

    // Color-code 3D hall lighting & runner to match this vault
    this.vaultGlowLight.color.set(data.vaultMeta.accent);
    this.runnerMat.color.set(data.vaultMeta.color);
    this.runnerMat.color.multiplyScalar(0.45);
    this.scene.fog.color.set("#05040a");

    this.clearExhibits();

    const frameStone = new THREE.MeshStandardMaterial({ color: "#1c1828", roughness: 0.78, metalness: 0.16 });
    const vaultMetal = new THREE.MeshStandardMaterial({ color: data.vaultMeta.color, roughness: 0.35, metalness: 0.55 });
    const accentGlowMat = new THREE.MeshStandardMaterial({
      color: data.vaultMeta.accent,
      emissive: data.vaultMeta.color,
      emissiveIntensity: 0.75,
      roughness: 0.2
    });

    // Head of corridor: Sovereign Archway positioned cleanly behind the cinema monolith
    const headPortal = createGothicPortal({
      width: 4.8,
      height: 5.0,
      frameMat: frameStone,
      trimMat: vaultMetal,
      glowColor: data.vaultMeta.accent,
      title: `CORRIDOR ${data.vaultMeta.numeral} · ${data.vaultMeta.label}`,
      subtitle: data.vaultMeta.tagline
    });
    headPortal.position.set(0, 0, -17.2);
    this.exhibitGroup.add(headPortal);

    // Live 3D Video Clip Screen Monolith if any video clip exists in vault
    if (data.clipsInSlice.length > 0) {
      const clipInfo = data.clipsInSlice[0];
      const video = document.createElement("video");
      video.src = clipInfo.clipUrl;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.crossOrigin = "anonymous";
      video.preload = "auto";
      video.addEventListener("loadeddata", () => { if (this.isSoftware) this.requestRender(); });
      video.addEventListener("canplay", () => { if (this.isSoftware) this.requestRender(); });
      video.addEventListener("seeked", () => { if (this.isSoftware) this.requestRender(); });
      video.play().catch(() => {});
      this.activeVideos.push(video);

      const vTex = new THREE.VideoTexture(video);
      vTex.colorSpace = THREE.SRGBColorSpace;
      this.activeTextures.push(vTex);

      const monolith = new THREE.Group();
      monolith.position.set(0, 0, -10.8);

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.55, 1.4), frameStone);
      plinth.position.y = 0.275;
      const casing = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.2, 0.42), vaultMetal);
      casing.position.y = 2.25;
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(4.6, 2.65),
        new THREE.MeshBasicMaterial({ map: vTex })
      );
      screen.position.set(0, 2.25, 0.23);
      const clipSign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.4, 0.65),
        new THREE.MeshBasicMaterial({ map: makePlacardTexture(`LIVE CLIP · PLATES ${clipInfo.start}–${clipInfo.end}`, clipInfo.filename, data.vaultMeta.accent) })
      );
      clipSign.position.set(0, 4.25, 0.24);
      const shadow = createContactShadow(3.0, 0.45);
      shadow.position.y = 0.03;

      monolith.add(plinth, casing, screen, clipSign, shadow);
      const clipMeta = {
        vault: this.currentVault,
        number: clipInfo.start,
        title: `${data.vaultMeta.label} CLIP (${clipInfo.start}–${clipInfo.end})`,
        imageUrl: `/gallery/${encodeURIComponent(this.currentVault)}/${clipInfo.start}.jpg`,
        clipUrl: clipInfo.clipUrl
      };
      screen.userData.exhibitMeta = clipMeta;
      casing.userData.exhibitMeta = clipMeta;
      this.interactiveTargets.push(screen, casing);
      this.exhibitGroup.add(monolith);
    }

    if (data.isEmpty) {
      // Atmospheric empty vault plinths waiting for GitHub uploads
      for (let i = 0; i < 4; i += 1) {
        const slot = computeExhibitionSlotTransform(i, 4);
        const stand = new THREE.Group();
        stand.position.set(slot.x, 0, slot.z);
        stand.rotation.y = slot.rotY;

        const base = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 1.0), frameStone);
        base.position.y = 0.4;
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), accentGlowMat);
        crystal.position.y = 1.6;
        const placard = new THREE.Mesh(
          new THREE.PlaneGeometry(2.1, 0.65),
          new THREE.MeshBasicMaterial({ map: makePlacardTexture(`${data.vaultMeta.label} SLOT ${i + 1}`, `AWAITING /gallery/${this.currentVault}/`, data.vaultMeta.accent) })
        );
        placard.position.set(0, 2.6, 0);
        const shadow = createContactShadow(1.3, 0.4);
        shadow.position.y = 0.03;
        stand.add(base, crystal, placard, shadow);
        this.exhibitGroup.add(stand);
      }
      if (this.isSoftware) this.requestRender();
      return;
    }

    // Build 3D composite Exhibition Pedestals for every plate in the current slice
    data.items.forEach((item, idx) => {
      const slot = computeExhibitionSlotTransform(idx, data.items.length);
      const exhibit = new THREE.Group();
      exhibit.position.set(slot.x, 0, slot.z);
      exhibit.rotation.y = slot.rotY;

      const plinthBase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.9), frameStone);
      plinthBase.position.y = 0.225;
      const easelShaft = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.95, 0.32), vaultMetal);
      easelShaft.position.y = 0.85;
      const frameBack = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.6, 0.16), vaultMetal);
      frameBack.position.y = 2.45;
      const artMat = new THREE.MeshBasicMaterial({ color: "#191525" });
      const artPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.82, 2.28), artMat);
      artPlane.position.set(0, 2.45, 0.09);

      const placardTex = makePlacardTexture(
        `#${item.number}`,
        item.clipUrl ? "▶ INCLUDES VIDEO CLIP" : data.vaultMeta.label,
        data.vaultMeta.accent
      );
      this.activeTextures.push(placardTex);
      const placard = new THREE.Mesh(
        new THREE.PlaneGeometry(1.8, 0.45),
        new THREE.MeshBasicMaterial({ map: placardTex })
      );
      placard.position.set(0, 0.72, 0.47);
      const shadow = createContactShadow(1.45, 0.42);
      shadow.position.y = 0.03;

      exhibit.add(plinthBase, easelShaft, frameBack, artPlane, placard, shadow);
      artPlane.userData.exhibitMeta = item;
      frameBack.userData.exhibitMeta = item;
      this.interactiveTargets.push(artPlane, frameBack);
      this.exhibitGroup.add(exhibit);

      this.textureLoader.load(
        item.imageUrl,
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
    });

    if (this.isSoftware) this.requestRender();
  }

  inspectExhibit(meta) {
    this.selectedExhibit = meta;
    const card = document.getElementById("g3d-inspect-card");
    const title = document.getElementById("g3d-inspect-title");
    const sub = document.getElementById("g3d-inspect-sub");
    const thumb = document.getElementById("g3d-inspect-thumb");
    if (title) title.textContent = meta.title;
    if (sub) sub.textContent = meta.clipUrl ? "Linked video clip active in corridor cinema monolith" : "Plate relic from this corridor";
    if (thumb) {
      thumb.src = meta.imageUrl;
      thumb.alt = meta.title;
    }
    if (card) card.hidden = false;
  }

  open(vault = "Otm") {
    this.isOpen = true;
    this.stageEl.hidden = false;
    document.body.classList.add("has-3d-gallery-open");
    this.initThree();

    const w = this.stageEl.clientWidth || window.innerWidth;
    const h = this.stageEl.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);

    this.ensureData().then(() => {
      this.loadVaultPage(vault, 0);
    });

    if (this.isSoftware) {
      this.requestRender();
    } else if (!this._rafId) {
      this._lastTime = performance.now();
      this.animate();
    }
  }

  close() {
    this.isOpen = false;
    this.stageEl.hidden = true;
    document.body.classList.remove("has-3d-gallery-open");
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
    for (const vid of this.activeVideos) {
      try { vid.pause(); } catch {}
    }
  }

  requestRender() {
    if (this._renderRaf) return;
    this._renderRaf = requestAnimationFrame(() => {
      this._renderRaf = 0;
      if (!this.isOpen) return;
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });
  }

  animate() {
    if (!this.isOpen) {
      this._rafId = 0;
      return;
    }
    this._rafId = requestAnimationFrame(() => this.animate());
    const now = performance.now();
    const dt = Math.min(0.1, (now - this._lastTime) * 0.001);
    this._lastTime = now;

    // Smooth WASD / Arrow walkthrough inside 3D Gallery Corridor
    if (this.keysDown.size > 0) {
      const speed = 7.5 * dt;
      this.camera.getWorldDirection(_forward);
      _forward.y = 0;
      _forward.normalize();
      _right.crossVectors(_forward, this.camera.up).normalize();
      _move.set(0, 0, 0);
      if (this.keysDown.has("KeyW") || this.keysDown.has("ArrowUp")) _move.add(_forward);
      if (this.keysDown.has("KeyS") || this.keysDown.has("ArrowDown")) _move.sub(_forward);
      if (this.keysDown.has("KeyD") || this.keysDown.has("ArrowRight")) _move.add(_right);
      if (this.keysDown.has("KeyA") || this.keysDown.has("ArrowLeft")) _move.sub(_right);
      if (_move.lengthSq() > 0) {
        _move.normalize().multiplyScalar(speed);
        this.camera.position.add(_move);
        this.controls.target.add(_move);
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const stage = new Gallery3DStage();
  window.__GALLERY_3D_STAGE__ = stage;
  const params = new URLSearchParams(window.location.search);
  if (params.get("view") === "3d") {
    stage.open(params.get("vault") || document.body.dataset.dedicatedVault || "Otm");
  }
});
