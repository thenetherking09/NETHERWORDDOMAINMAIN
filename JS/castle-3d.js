import * as THREE from "three";
import { FirstPersonCastleController } from "/JS/first-person-controller.js";
import { GALLERY_VAULTS, getRankIndex } from "/lib/realm-rules.mjs";
import {
  setupCraftRenderer,
  createStoneTextureSet,
  createWoodTextureSet,
  createContactShadow,
  makePlacardTexture,
  createGothicPortal
} from "/JS/three-craft.js";

const FLOOR_PRESETS = {
  all: {
    label: "ALL FLOORS",
    pos: new THREE.Vector3(0, 14.5, 31),
    target: new THREE.Vector3(0, 2.2, 0)
  },
  f3: {
    label: "F3 · IMPERIAL SANCTUM",
    pos: new THREE.Vector3(0, 11.4, 13.8),
    target: new THREE.Vector3(0, 8.0, -1.0)
  },
  f2: {
    label: "F2 · GALLERY WING",
    pos: new THREE.Vector3(0, 8.8, 17.8),
    target: new THREE.Vector3(0, 4.1, -1.5)
  },
  f1: {
    label: "F1 · GUEST HALL",
    pos: new THREE.Vector3(0, 6.4, 16.8),
    target: new THREE.Vector3(0, 1.0, 0)
  },
  b1: {
    label: "BASEMENT · CHAMBER OF SOULS",
    pos: new THREE.Vector3(0, -0.3, 14.2),
    target: new THREE.Vector3(0, -3.5, 0)
  },
};

// Pre-allocated math scratch objects outside render loop
const _scratchPointer = new THREE.Vector2();
const _scratchDir = new THREE.Vector3();
const _scratchRaycaster = new THREE.Raycaster();
const _scratchObj = new THREE.Object3D();
const _scratchColor = new THREE.Color();

function makeBox(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

/** Multi-part gothic tower turret (plinth + shaft + collar + crenellated crown + spire) */
function createCornerTower(height, stoneMat, trimMat, roofMat) {
  const tower = new THREE.Group();
  const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.06, 0.6, 8), trimMat);
  basePlinth.position.y = 0.3;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.86, height, 8), stoneMat);
  shaft.position.y = 0.6 + height / 2;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.8, 0.45, 8), trimMat);
  collar.position.y = 0.6 + height + 0.22;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.86, 1.7, 8), roofMat);
  spire.position.y = 0.6 + height + 1.25;
  tower.add(basePlinth, shaft, collar, spire);
  return tower;
}

class InteractiveCastleWorld {
  constructor() {
    this.viewport = document.getElementById("castle-viewport");
    this.canvas = document.getElementById("castle-3d-canvas");
    if (!this.viewport || !this.canvas) return;

    this.interactiveTargets = [];
    this.canAccessImperial = false;
    this.currentIdentity = null;
    this.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || false;
    this.residents = [];
    this.animatedProps = [];
    this.flickeringLights = [];
    this.floorGroups = {};
    this.vaultStatsMap = new Map();
    this.activeFloor = this.viewport.dataset.initialFloor || "all";
    this.selectedChamber = null;
    this.desiredCameraPos = null;
    this.desiredTargetPos = null;
    this.isTweening = false;
    this._renderRaf = 0;
    this._lastTime = performance.now();

    this.initScene();
    this.buildArchitecture();
    this.buildGrandHallInterior();
    this.bindUi();
    this.initEntranceGate();
    this.loadImperialAccess();
    this.loadLiveStats();

    if (!this.isSoftware) this.renderer.compile(this.scene, this.camera);
    this.animate();
  }

  initScene() {
    const width = this.viewport.clientWidth || window.innerWidth;
    const height = this.viewport.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#05040b");
    this.scene.fog = new THREE.FogExp2("#05040b", 0.0105);

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.2, 190);
    const preset = FLOOR_PRESETS[this.activeFloor] || FLOOR_PRESETS.all;
    this.camera.position.copy(preset.pos);

    const { renderer, isSoftwareGl } = setupCraftRenderer({
      canvas: this.canvas,
      width,
      height,
      scene: this.scene,
      exposure: 1.12
    });
    this.renderer = renderer;
    this.isSoftware = isSoftwareGl;

    // First-person is the primary way to experience the castle. The old orbit camera is retired.
    this.camera.position.set(0, 1.7, 11.2);
    this.camera.lookAt(0, 1.7, 10.2);
    this.lanternEnabled = false;
    this.carriedLantern = new THREE.SpotLight("#ffd99a", 2.2, 18, Math.PI * 0.19, 0.62, 1.2);
    this.carriedLantern.position.set(0, -0.12, 0.16);
    this.carriedLantern.target.position.set(0, -0.22, -1);
    this.carriedLantern.visible = false;
    this.carriedLantern.target.visible = false;
    this.carriedLantern.castShadow = false;
    this.carriedLanternGlow = new THREE.PointLight("#ffbf70", 0.55, 4.5, 1.8);
    this.carriedLanternGlow.position.set(0, -0.1, -0.12);
    this.carriedLanternGlow.visible = false;
    this.camera.add(this.carriedLantern, this.carriedLantern.target, this.carriedLanternGlow);
    this.firstPerson = new FirstPersonCastleController({
      camera: this.camera,
      canvas: this.canvas,
      getTargets: () => this.interactiveTargets,
      onInteract: (meta) => this.openPreview(meta),
      onPause: (paused) => {
        this.viewport.dataset.paused = String(paused);
        const tip = document.getElementById("castle-hover-tip");
        if (tip && paused) { tip.textContent = "PAUSED · Press Esc to resume"; tip.hidden = false; }
        else if (tip) tip.hidden = true;
      },
      onCloseInteraction: () => {
        const card = document.getElementById("chamber-preview-card");
        if (card) card.hidden = true;
      },
      onToggleLantern: () => {
        this.lanternEnabled = !this.lanternEnabled;
        this.carriedLantern.visible = this.lanternEnabled;
        this.carriedLantern.target.visible = this.lanternEnabled;
        this.carriedLanternGlow.visible = this.lanternEnabled;
        this.viewport.dataset.lantern = String(this.lanternEnabled);
      },
      onTargetChange: (target) => {
        const prompt = document.getElementById("castle-interaction-prompt");
        const label = document.getElementById("castle-interaction-label");
        const reticle = document.getElementById("castle-reticle");
        if (!prompt || !label) return;
        if (reticle) reticle.classList.toggle("active", Boolean(target?.meta));
        if (!target?.meta) {
          prompt.hidden = true;
          return;
        }
        label.textContent = target.meta.action === "door" ? "OPEN / CLOSE DOORS" : (target.meta.title || "INTERACT").toUpperCase();
        prompt.hidden = false;
      },
      getGroundHeight: (x, z, currentY = 1.7) => {
        // Resolve stacked floor footprints using the player's current elevation.
        if (currentY < 0 && !(x >= -6.5 && x <= -4.9 && z <= 4.8 && z >= -4.8) &&
            x >= -6.8 && x <= 6.8 && z >= -5.2 && z <= 5.2) return -3.8;
        if (currentY < 2.5 && x >= -6.5 && x <= -4.9 && z <= 4.8 && z >= -4.8) {
          return -Math.max(0, Math.min(3.8, (4.8 - z) / 9.6 * 3.8));
        }
        if (currentY > 5.4 && x >= -5.25 && x <= 5.25 && z >= -5.6 && z <= 3.2) return 7.6;
        if (currentY > 3.0 && x >= 3.55 && x <= 4.95 && z <= 3.8 && z >= -5.5) {
          return 3.8 + Math.max(0, Math.min(3.8, (3.8 - z) / 9.3 * 3.8));
        }
        if (currentY > 2.5 && x >= -13.6 && x <= 13.6 && z >= -7.0 && z <= 3.8) return 3.8;
        if (currentY <= 2.5 && x >= 5.0 && x <= 6.5 && z <= 3.8 && z >= -6.8) {
          return Math.max(0, Math.min(3.8, (3.8 - z) / 10.6 * 3.8));
        }
        return 0;
      },
      canMoveTo: (next) => {
        const x = next.x, z = next.z;
        const inGrandHall = x >= -6.45 && x <= 6.45 && z >= -5.0 && z <= 5.0;
        const inGateApproach = x >= -3.05 && x <= 3.05 && z >= 5.0 && z <= 12.2;
        const inOracleWalkway = x >= -14.8 && x <= -6.4 && z >= -2.2 && z <= 2.2 && next.y < 2.5;
        const inCommunityWalkway = x >= 6.4 && x <= 14.8 && z >= -2.2 && z <= 2.2 && next.y < 2.5;
        const onUpperGallery = next.y >= 5.2 && x >= -13.6 && x <= 13.6 && z >= -7.0 && z <= 3.8;
        const onImperialFloor = next.y >= 7.2 && x >= -5.25 && x <= 5.25 && z >= -5.6 && z <= 3.2;
        const onStair12 = x >= 5.0 && x <= 6.5 && z >= -6.8 && z <= 3.8;
        const onStair23 = x >= 3.55 && x <= 4.95 && z >= -5.5 && z <= 3.8;
        const enteringImperial = next.y >= 5.2 && (onImperialFloor || onStair23);
        if (enteringImperial && !this.canAccessImperial) return false;
        const onBasementStair = x >= -6.5 && x <= -4.9 && z >= -4.8 && z <= 4.8;
        const inBasement = next.y <= 0.5 && x >= -6.8 && x <= 6.8 && z >= -5.2 && z <= 5.2;
        return inGateApproach || inGrandHall || inOracleWalkway || inCommunityWalkway || onUpperGallery || onImperialFloor || onStair12 || onStair23 || onBasementStair || inBasement;
      }
    });
    this.camera.fov = 72;
    this.camera.updateProjectionMatrix();

    // Warm key + cool sky/ground HemisphereLight + violet rim light contrast
    const hemi = new THREE.HemisphereLight("#93a8ff", "#1c121b", 1.1);
    const key = new THREE.DirectionalLight("#ffd9a0", 1.9);
    key.position.set(16, 28, 22);
    const rim = new THREE.DirectionalLight("#7c3aed", 0.85);
    rim.position.set(-18, 12, -16);
    this.scene.add(hemi, key, rim);

    window.addEventListener("resize", () => {
      const w = this.viewport.clientWidth || window.innerWidth;
      const h = this.viewport.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      if (this.isSoftware) this.requestRender();
    });
  }


  createResident(name, role, position, accent, dialogue, destination) {
      const resident = new THREE.Group();
      resident.position.set(position[0], position[1], position[2]);
      const robeMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.88, metalness: 0.08 });
      const faceMat = new THREE.MeshStandardMaterial({ color: "#b99a82", roughness: 0.95 });
      const hoodMat = new THREE.MeshStandardMaterial({ color: "#17131d", roughness: 0.92, metalness: 0.04 });
      const insigniaMat = new THREE.MeshStandardMaterial({ color: "#d8b45f", emissive: "#6b4b18", emissiveIntensity: 0.22, roughness: 0.3, metalness: 0.82 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.43, 1.35, 10), robeMat);
      body.position.y = 0.92;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), faceMat);
      head.position.y = 1.78;
      const hood = new THREE.Mesh(new THREE.SphereGeometry(0.29, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hoodMat);
      hood.position.y = 1.84;
      const insignia = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), insigniaMat);
      insignia.position.set(0, 1.05, 0.39);
      resident.add(body, head, hood, insignia);
      const roleKeys = {
        "Gate Guard": "gate_guard",
        "Senior Chambermaid": "senior_chambermaid",
        "Castle Guide": "castle_guide",
        "Gallery Attendant": "gallery_attendant",
        "Archive Attendant": "archive_attendant",
        "Imperial Attendant": "imperial_attendant"
      };
      const meta = {
        id: `resident-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        action: "resident",
        residentRole: roleKeys[role] || "castle_staff",
        floor: "CASTLE HOUSEHOLD",
        title: name,
        description: dialogue,
        meta: role + (destination ? " · " + destination : ""),
        accent
      };
      resident.traverse((obj) => {
        if (obj.isMesh) {
          obj.userData.interactionMeta = meta;
          this.interactiveTargets.push(obj);
        }
      });
      resident.userData.residentMeta = meta;
      this.residents.push(resident);
      if (meta.residentRole === "imperial_attendant") resident.visible = false;
      return resident;
  }

  /**
   * Physical first-person Grand Hall shell. This is deliberately a real room,
   * not another floating map platform: floor, enclosing walls, arches, pillars,
   * ceiling ribs, banners and a usable entrance door share one coordinate space.
   */
  buildGrandHallInterior() {
    // Reuse the procedural PBR stone and timber surfaces across the hall so its interior matches the surrounding castle architecture.
    const stone = this.castleMaterials?.stone || new THREE.MeshStandardMaterial({ color: "#282331", roughness: 0.9, metalness: 0.08 });
    const edge = this.castleMaterials?.trim || new THREE.MeshStandardMaterial({ color: "#51404a", roughness: 0.62, metalness: 0.32 });
    const darkWood = this.castleMaterials?.wood || new THREE.MeshStandardMaterial({ color: "#24150f", roughness: 0.78, metalness: 0.08 });
    const iron = new THREE.MeshStandardMaterial({ color: "#17151c", roughness: 0.38, metalness: 0.78 });
    const gold = this.castleMaterials?.gold || new THREE.MeshStandardMaterial({ color: "#b8944e", roughness: 0.3, metalness: 0.82 });
    const candle = new THREE.MeshStandardMaterial({
      color: "#ffd99a", emissive: "#ff9d42", emissiveIntensity: 1.45, roughness: 0.22
    });
    const hall = new THREE.Group();
    hall.name = "physical-grand-hall";

    // The existing first-floor slab remains the structural floor; these inset
    // tiles and border make the playable interior legible at eye level.
    const tileMat = stone;
    for (let x = -5; x <= 5; x += 2) {
      for (let z = -4; z <= 4; z += 2) {
        const tile = makeBox(1.92, 0.035, 1.92, tileMat);
        tile.position.set(x, 0.145, z);
        hall.add(tile);
      }
    }

    const wallHeight = 5.8;
    const wallY = 0.12 + wallHeight / 2;
    // Rear wall and side walls close the room. The front wall is split around
    // the great entrance so the player can see the gate threshold.
    const rear = makeBox(14.2, wallHeight, 0.48, stone);
    rear.position.set(0, wallY, -5.58);
    hall.add(rear);
    // Side walls are split around real corridor openings into the Oracle
    // Walkway and Community Hall; the lintels preserve the Gothic wall rhythm.
    for (const side of [-1, 1]) {
      for (const z of [-3.65, 3.65]) {
        const segment = makeBox(0.48, wallHeight, 3.9, stone);
        segment.position.set(side * 7.08, wallY, z);
        hall.add(segment);
      }
      const lintel = makeBox(0.58, 1.15, 3.0, edge);
      lintel.position.set(side * 7.08, 5.25, 0);
      hall.add(lintel);
      const archPierA = makeBox(0.62, 4.7, 0.62, edge);
      archPierA.position.set(side * 7.08, 2.45, -1.2);
      const archPierB = makeBox(0.62, 4.7, 0.62, edge);
      archPierB.position.set(side * 7.08, 2.45, 1.2);
      hall.add(archPierA, archPierB);
    }

    const frontLeft = makeBox(5.35, wallHeight, 0.48, stone);
    frontLeft.position.set(-4.42, wallY, 5.58);
    const frontRight = makeBox(5.35, wallHeight, 0.48, stone);
    frontRight.position.set(4.42, wallY, 5.58);
    const entranceLintel = makeBox(3.45, 1.15, 0.72, edge);
    entranceLintel.position.set(0, 5.35, 5.58);
    hall.add(frontLeft, frontRight, entranceLintel);

    // Heavy timber double doors, hinged as one ceremonial gate leaf pair.
    const doorPivot = new THREE.Group();
    doorPivot.position.set(0, 0.15, 5.28);
    const doorLeft = makeBox(1.48, 4.65, 0.22, darkWood);
    doorLeft.position.set(-0.76, 2.32, 0);
    const doorRight = makeBox(1.48, 4.65, 0.22, darkWood);
    doorRight.position.set(0.76, 2.32, 0);
    const doorBandA = makeBox(3.05, 0.16, 0.3, iron);
    doorBandA.position.set(0, 1.25, 0);
    const doorBandB = makeBox(3.05, 0.16, 0.3, iron);
    doorBandB.position.set(0, 3.45, 0);
    const doorSeal = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), gold);
    doorSeal.position.set(0, 2.35, -0.18);
    doorPivot.add(doorLeft, doorRight, doorBandA, doorBandB, doorSeal);
    hall.add(doorPivot);
    this.greatHallDoor = doorPivot;
    // The authenticated arrival doors stand open so the Grand Hall is the
    // natural first space beyond the Signet threshold.
    this.greatHallDoorOpen = true;
    doorPivot.rotation.y = -Math.PI * 0.48;

    const doorMeta = {
      id: "grand-hall-great-doors",
      floor: "FLOOR 1 · GRAND HALL",
      title: "The Great Castle Doors",
      description: "The monumental entrance to the Netherworld Castle. The monumental Dark Castle Gate opens directly onto the Grand Hall, the first public chamber of the domain.",
      meta: "Grand Hall · Main Entrance",
      action: "door",
      accent: "#d6b46a"
    };
    doorPivot.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.interactionMeta = doorMeta;
        this.interactiveTargets.push(obj);
      }
    });

    // Repeating stone piers, carved capitals and Gothic ribs establish scale.
    for (const x of [-5.6, -2.9, 2.9, 5.6]) {
      for (const z of [-4.25, 4.25]) {
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.34, 5.35, 10), edge);
        pier.position.set(x, 2.82, z);
        const capital = makeBox(0.82, 0.28, 0.82, gold);
        capital.position.set(x, 5.48, z);
        const base = makeBox(0.8, 0.28, 0.8, edge);
        base.position.set(x, 0.3, z);
        hall.add(pier, capital, base);
      }
    }
    for (const x of [-4.2, 0, 4.2]) {
      const rib = makeBox(0.22, 0.24, 10.2, edge);
      rib.position.set(x, 5.78, 0);
      hall.add(rib);
    }
    const ceiling = makeBox(14.2, 0.32, 11.2, darkWood);
    ceiling.position.set(0, 6.05, 0);
    hall.add(ceiling);

    // Wall-mounted banners and warm sconces; emissive fixtures add atmosphere
    // without requiring autoplay audio or an external asset.
    for (const x of [-5.95, 5.95]) {
      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(1.35, 2.55),
        new THREE.MeshStandardMaterial({ color: x < 0 ? "#651b2a" : "#29223d", roughness: 0.92, side: THREE.DoubleSide })
      );
      banner.position.set(x, 3.45, -5.28);
      hall.add(banner);
      const bracket = makeBox(0.18, 0.18, 0.58, iron);
      bracket.position.set(x, 4.85, -5.18);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), candle);
      flame.position.set(x, 2.55, -5.05);
      const light = new THREE.PointLight("#ffad62", 1.25, 7, 2);
      light.position.copy(flame.position);
      hall.add(bracket, flame, light);
      this.flickeringLights.push({ light, flame, baseIntensity: 1.25, phase: this.flickeringLights.length * 1.71 });
    }

    // Central chandelier suspended above the hall's central aisle.
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.25, 8), iron);
    chain.position.set(0, 5.35, -0.4);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.075, 8, 24), gold);
    ring.position.set(0, 4.65, -0.4);
    ring.rotation.x = Math.PI / 2;
    hall.add(chain, ring);
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2;
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), candle);
      flame.position.set(Math.cos(angle), 4.65, -0.4 + Math.sin(angle));
      const light = new THREE.PointLight("#ffbd78", 0.55, 4.5, 2);
      light.position.copy(flame.position);
      hall.add(flame, light);
      this.flickeringLights.push({ light, flame, baseIntensity: 0.55, phase: this.flickeringLights.length * 1.37 });
    }

    // The Grand Hall contains two distinct, physically mounted public records.
    const membersDisplay = new THREE.Group();
    const membersBoard = makeBox(2.75, 1.62, 0.2, darkWood);
    membersBoard.position.set(-3.55, 2.7, -5.2);
    const membersFace = new THREE.Mesh(new THREE.PlaneGeometry(2.48, 1.35), new THREE.MeshBasicMaterial({
      map: makePlacardTexture("MEMBERS’ REGISTRY", "PUBLIC MEMBER LIST · TITLES · RANKS", "#d8bd83"), side: THREE.DoubleSide
    }));
    membersFace.position.set(-3.55, 2.7, -5.085);
    membersDisplay.add(membersBoard, membersFace);
    this.registerChamber(membersDisplay, {
      id: "grand-hall-members-registry", action: "scroll", scrollType: "members",
      floor: "FLOOR 1 · GRAND HALL", title: "Members’ Registry Decree",
      description: "The public register of members, showing only their permitted public names, ranks and titles.",
      meta: "Public member information · Private account details remain sealed", accent: "#d8bd83"
    });
    hall.add(membersDisplay);

    const emperorDisplay = new THREE.Group();
    const emperorBoard = makeBox(2.75, 1.62, 0.2, darkWood);
    emperorBoard.position.set(3.55, 2.7, -5.2);
    const emperorFace = new THREE.Mesh(new THREE.PlaneGeometry(2.48, 1.35), new THREE.MeshBasicMaterial({
      map: makePlacardTexture("EMPEROR’S DECREE", "IMPERIAL PROCLAMATIONS · RULES", "#f1d58a", "#21150e"), side: THREE.DoubleSide
    }));
    emperorFace.position.set(3.55, 2.7, -5.085);
    emperorDisplay.add(emperorBoard, emperorFace);
    this.registerChamber(emperorDisplay, {
      id: "grand-hall-emperors-decree", action: "scroll", scrollType: "decrees",
      floor: "FLOOR 1 · GRAND HALL", title: "Emperor’s Decree",
      description: "Official imperial announcements, rules and declarations issued by the Emperor or published by explicitly authorized administrators.",
      meta: "Official imperial record · Publication rights are permission-controlled", accent: "#f1d58a"
    });
    hall.add(emperorDisplay);

    // Grand Hall orientation plaque is a real interactable object.
    const registry = new THREE.Group();
    const plaque = makeBox(2.2, 1.35, 0.18, darkWood);
    plaque.position.set(0, 2.55, -5.22);
    const plaqueFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.05),
      new THREE.MeshBasicMaterial({ map: makePlacardTexture("THE GRAND HALL", "GUEST HALL · ROYAL REGISTRY", "#d8bd83"), side: THREE.DoubleSide })
    );
    plaqueFace.position.set(0, 2.55, -5.105);
    registry.add(plaque, plaqueFace);
    this.registerChamber(registry, {
      id: "grand-hall-registry",
      floor: "FLOOR 1 · GRAND HALL",
      title: "Grand Hall & Royal Registry",
      description: "The public heart of the castle: orientation, public decrees, the Royal Registry and access to authorized first-floor corridors.",
      meta: "Grand Hall · Public Orientation",
      href: "/registry",
      accent: "#d8bd83"
    });
    hall.add(registry);

    const contactArchway = createGothicPortal({
      width: 1.85, height: 2.8, frameMat: edge, trimMat: gold,
      glowColor: "#229ed9", title: "CONTACT ARCHWAY", subtitle: "DIRECT TELEGRAM"
    });
    contactArchway.position.set(6.45, 0.18, 0);
    contactArchway.rotation.y = -Math.PI / 2;
    this.registerChamber(contactArchway, {
      id: "grand-hall-contact-archway", floor: "FLOOR 1 · GRAND HALL",
      title: "Contact Archway",
      description: "Send a direct message or feature suggestion to the castle owner through Telegram.",
      meta: "Telegram · @thedevilalive", href: "https://t.me/thedevilalive", externalUrl: true, accent: "#229ed9"
    });
    hall.add(contactArchway);

    // Castle residents are household staff and guides, never quest givers.
    // The gate guard stands at the actual entrance threshold, not inside the hall.
    entranceForecourt.add(this.createResident("Captain Rowan", "Gate Guard", [-1.75, 0.18, 8.45], "#332b37",
      "“Welcome to Netherworld Castle. Bind your Signet at this gate; beyond it, every visitor first enters the Grand Hall. I can explain the entrance and the castle rules.”",
      "Dark Castle Gate"));

    hall.add(
      this.createResident("Mara", "Senior Chambermaid", [2.8, 0.18, -1.6], "#5b2632",
        "“Good day. I oversee the guest chambers and household order. If you need your chamber prepared or wish to understand the guest wing, I can show you the proper corridor.”",
        "First Floor Guest Chambers"),
      this.createResident("The Ashen Guide", "Castle Guide", [-2.6, 0.18, -1.8], "#3b3445",
        "“The castle is arranged by floor. The Chamber of Souls lies below; the Gallery Wing is above the Guest Hall; the Imperial Sanctum stands at the highest level, beyond its own permissions.”",
        "Grand Hall Orientation")
    );

    // Fine suspended dust catches the candlelight and gives the stone hall depth.
    // It remains nearly still when reduced-motion preferences are enabled.
    const moteCount = 110;
    const motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i += 1) {
      motePositions[i * 3] = (Math.random() - 0.5) * 12.4;
      motePositions[i * 3 + 1] = 0.55 + Math.random() * 4.7;
      motePositions[i * 3 + 2] = (Math.random() - 0.5) * 9.6;
    }
    const moteGeometry = new THREE.BufferGeometry();
    moteGeometry.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));
    const moteMaterial = new THREE.PointsMaterial({
      color: "#e8d5ad", size: 0.035, transparent: true, opacity: 0.34,
      depthWrite: false, sizeAttenuation: true
    });
    this.dustMotes = new THREE.Points(moteGeometry, moteMaterial);
    this.dustMotes.frustumCulled = false;
    hall.add(this.dustMotes);

    this.scene.add(hall);
    this.grandHallInterior = hall;
  }

  registerChamber(meshOrGroup, meta) {
    meshOrGroup.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.chamberMeta = meta;
        if (!this.interactiveTargets.includes(obj)) this.interactiveTargets.push(obj);
      }
    });
  }

  buildArchitecture() {
    const stoneMaps = createStoneTextureSet(this.renderer, { baseHex: "#201b2c", mortarHex: "#0b0912", repeat: 4 });
    const groundMaps = createStoneTextureSet(this.renderer, { baseHex: "#120f1b", mortarHex: "#07060b", repeat: 10 });
    const woodMaps = createWoodTextureSet(this.renderer, { baseHex: "#3a251a", grainHex: "#1c100a", repeat: 2 });

    const stoneMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: stoneMaps.map,
      bumpMap: stoneMaps.bumpMap,
      bumpScale: 0.04,
      roughness: 0.86,
      metalness: 0.12
    });
    const stoneTrim = new THREE.MeshStandardMaterial({
      color: "#312b42",
      roughness: 0.56,
      metalness: 0.34
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: "#e0b84c",
      roughness: 0.24,
      metalness: 0.86
    });
    const crimsonMat = new THREE.MeshStandardMaterial({
      color: "#881326",
      roughness: 0.42,
      metalness: 0.22
    });
    const woodMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: woodMaps.map,
      bumpMap: woodMaps.bumpMap,
      bumpScale: 0.03,
      roughness: 0.82,
      metalness: 0.08
    });
    this.castleMaterials = { stone: stoneMat, trim: stoneTrim, wood: woodMat, gold: goldMat, crimson: crimsonMat };
    const lanternMat = new THREE.MeshStandardMaterial({
      color: "#fde68a",
      emissive: "#f59e0b",
      emissiveIntensity: 1.2,
      roughness: 0.15
    });

    // The castle is the complete world. No village, forest, shrine or outdoor
    // mission terrain is built here; the entrance forecourt is authored as part
    // of the castle gate architecture and will connect to the Grand Hall.
    const entranceStone = new THREE.MeshStandardMaterial({ color: "#26212b", roughness: 0.9, metalness: 0.1 });
    const entranceTrim = new THREE.MeshStandardMaterial({ color: "#55434a", roughness: 0.55, metalness: 0.35 });
    const entranceForecourt = new THREE.Group();
    const thresholdWalk = makeBox(5.8, 0.22, 4.2, entranceStone);
    thresholdWalk.position.set(0, -0.08, 7.65);
    const thresholdRim = makeBox(6.1, 0.12, 4.5, entranceTrim);
    thresholdRim.position.set(0, -0.2, 7.65);
    entranceForecourt.add(thresholdWalk, thresholdRim);
    for (const x of [-3.15, 3.15]) {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.62, 5.4, 8), entranceStone);
      pier.position.set(x, 2.55, 9.35);
      const crown = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.6, 8), crimsonMat);
      crown.position.set(x, 6.0, 9.35);
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), lanternMat);
      lantern.position.set(x, 3.7, 8.95);
      const glow = new THREE.PointLight("#ffad62", 1.1, 6, 2);
      glow.position.copy(lantern.position);
      entranceForecourt.add(pier, crown, lantern, glow);
      this.flickeringLights.push({ light: glow, flame: lantern, baseIntensity: 1.1, phase: this.flickeringLights.length * 1.93 });
    }
    // Monumental open iron gate: the two leaves are swung back against the
    // gate piers so the visitor can physically walk through the threshold.
    const gateIron = new THREE.MeshStandardMaterial({ color: "#17191c", roughness: 0.38, metalness: 0.88 });
    const gateArch = makeBox(6.9, 0.42, 0.72, entranceTrim);
    gateArch.position.set(0, 5.18, 9.35);
    entranceForecourt.add(gateArch);
    const gateLeaves = [
      { hingeX: -2.72, panelX: 1.27, swing: -0.92 },
      { hingeX: 2.72, panelX: -1.27, swing: 0.92 }
    ];
    gateLeaves.forEach(({ hingeX, panelX, swing }) => {
      const leaf = new THREE.Group();
      leaf.position.set(hingeX, 0.12, 9.35);
      leaf.rotation.y = swing;
      const panel = makeBox(2.5, 4.55, 0.18, gateIron);
      panel.position.set(panelX, 2.28, 0);
      leaf.add(panel);
      for (let i = 0; i < 7; i += 1) {
        const bar = makeBox(0.075, 4.25, 0.12, gateIron);
        bar.position.set(panelX - 1.05 + i * 0.35, 2.28, -0.015);
        leaf.add(bar);
        const spear = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.28, 5), gateIron);
        spear.position.set(panelX - 1.05 + i * 0.35, 4.55, -0.015);
        leaf.add(spear);
      }
      for (const y of [0.72, 2.25, 3.82]) {
        const rail = makeBox(2.55, 0.12, 0.2, gateIron);
        rail.position.set(panelX, y, 0);
        leaf.add(rail);
      }
      entranceForecourt.add(leaf);
    });
    const gateHeader = new THREE.Mesh(
      new THREE.PlaneGeometry(5.4, 1.0),
      new THREE.MeshBasicMaterial({ map: makePlacardTexture("NETHERWORLD CASTLE", "THE IMPERIAL GOTHIC DOMAIN", "#d8bd83"), side: THREE.DoubleSide })
    );
    gateHeader.position.set(0, 4.5, 9.08);
    entranceForecourt.add(gateHeader);
    this.scene.add(entranceForecourt);
    this.floorGroups.entrance = entranceForecourt;

    // ======================================================================
    // BASEMENT (Y = -3.8): CHAMBER OF SOULS (/HTML/profile.html)
    // ======================================================================
    const b1Group = new THREE.Group();
    const b1Slab = makeBox(14.2, 0.4, 11.2, stoneMat);
    b1Slab.position.set(0, -3.72, 0);
    const b1Rim = makeBox(14.6, 0.14, 11.6, goldMat);
    b1Rim.position.set(0, -3.86, 0);

    // Personal Signet Heartstone (identity focus, not a reward or tribute altar)
    const signetPlinth = makeBox(2.8, 0.36, 2.8, stoneTrim);
    signetPlinth.position.set(0, -3.42, 0);
    const signetPedestal = makeBox(1.8, 0.52, 1.8, stoneMat);
    signetPedestal.position.set(0, -2.98, 0);
    const signetShadow = createContactShadow(1.6, 0.45);
    signetShadow.position.set(0, -3.58, 0);

    const signetHeartstone = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.92, 0),
      new THREE.MeshStandardMaterial({ color: "#b99a67", emissive: "#6e542b", emissiveIntensity: 0.28, roughness: 0.34, metalness: 0.52 })
    );
    signetHeartstone.position.set(0, -1.95, 0);
    this.animatedProps.push({ mesh: signetHeartstone, speed: 0.9, baseY: -1.95 });

    [[-4.4, -3.0], [4.4, -3.0], [-4.4, 3.0], [4.4, 3.0]].forEach(([x, z]) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 2.6, 8), stoneTrim);
      col.position.set(x, -2.32, z);
      const cap = makeBox(0.84, 0.24, 0.84, goldMat);
      cap.position.set(x, -0.95, z);
      b1Group.add(col, cap);
    });

    const b1Banner = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 1.3),
      new THREE.MeshBasicMaterial({ map: makePlacardTexture("B1 · CHAMBER OF SOULS", "IDENTITY · TITLE · PERSONAL CHAMBER", "#c084fc") })
    );
    b1Banner.position.set(0, -2.15, 5.25);
    b1Group.add(b1Slab, b1Rim, signetPlinth, signetPedestal, signetShadow, signetHeartstone, b1Banner);
    this.registerChamber(b1Group, {
      id: "chamber-of-souls",
      floor: "BASEMENT · B1",
      title: "Chamber of Souls",
      description: "Inspect your Signet identity, title and private Chamber of Souls. Customize your chamber, saved collections, preferences and privacy; noble suites remain separately access-controlled.",
      meta: "Basement Sanctuary · Profile & Personal Collections",
      href: "/HTML/profile.html",
      accent: "#c084fc"
    });
    this.scene.add(b1Group);
    this.floorGroups.b1 = b1Group;

    // A private-feeling west stair descends from the Grand Hall to the
    // Chamber of Souls, keeping the basement physically within the castle.
    const basementStair = new THREE.Group();
    const basementStepMat = new THREE.MeshStandardMaterial({ color: "#302a35", roughness: 0.9, metalness: 0.1 });
    for (let i = 0; i < 20; i += 1) {
      const step = makeBox(1.5, 0.22, 0.58, basementStepMat);
      step.position.set(-5.7, -0.095 - i * 0.19, 4.51 - i * 0.48);
      const nosing = makeBox(1.55, 0.045, 0.075, goldMat);
      nosing.position.set(-5.7, 0.02 - i * 0.19, 4.25 - i * 0.48);
      basementStair.add(step, nosing);
    }
    const basementRail = makeBox(0.14, 1.05, 9.3, stoneTrim);
    basementRail.position.set(-6.5, -1.65, 0);
    basementStair.add(basementRail);
    b1Group.add(basementStair);

    // ======================================================================
    // FLOOR 1 (Y = 0): GRAND GUEST HALL + FLOOR DIRECTORY + LEFT/RIGHT CORRIDORS
    // ======================================================================
    const f1Group = new THREE.Group();
    const f1Floor = makeBox(14.2, 0.36, 11.2, stoneMat);
    f1Floor.position.set(0, -0.06, 0);
    const f1Border = makeBox(14.6, 0.16, 11.6, goldMat);
    f1Border.position.set(0, -0.18, 0);

    // 4 Corner Gothic Turret Piers framing Grand Guest Hall
    [[-6.6, -4.8], [6.6, -4.8], [-6.6, 4.8], [6.6, 4.8]].forEach(([x, z]) => {
      const turret = createCornerTower(3.4, stoneMat, stoneTrim, crimsonMat);
      turret.position.set(x, 0.1, z);
      f1Group.add(turret);
    });

    // A physical orientation board replaces the former duplicate ledger.
    // The only two record displays in the Grand Hall are the Members' Registry
    // and the Emperor's Decree inside the hall itself.
    const floorDirectory = new THREE.Group();
    floorDirectory.position.set(0, 0.1, 1.2);
    const directoryStep = makeBox(2.5, 0.24, 2.5, stoneTrim);
    directoryStep.position.y = 0.12;
    const directoryColumn = makeBox(1.4, 0.9, 1.4, stoneMat);
    directoryColumn.position.y = 0.69;
    const directoryBoard = makeBox(3.5, 1.2, 0.16, woodMat);
    directoryBoard.position.y = 1.78;
    const directoryPlaque = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 0.92),
      new THREE.MeshBasicMaterial({
        map: makePlacardTexture("CASTLE DIRECTORY", "B1 · SOULS  |  F1 · GRAND HALL  |  F2 · GALLERY  |  F3 · SANCTUM", "#d8bd83", "#21150e"),
        side: THREE.DoubleSide
      })
    );
    directoryPlaque.position.set(0, 1.78, 0.09);
    const directoryShadow = createContactShadow(1.65, 0.42);
    directoryShadow.position.y = 0.02;
    floorDirectory.add(directoryStep, directoryColumn, directoryBoard, directoryPlaque, directoryShadow);
    this.registerChamber(floorDirectory, {
      id: "grand-hall-floor-directory",
      floor: "FLOOR 1 · GUEST HALL",
      title: "Castle Floor Directory",
      description: "A carved orientation board showing the four connected levels of the castle. Reach each level by its physical staircase; private chambers remain governed by Signet permissions.",
      meta: "Basement · First Floor · Second Floor · Third Floor",
      action: "info",
      accent: "#d8bd83"
    });
    f1Group.add(f1Floor, f1Border, floorDirectory);

    const lowerChamberDoors = [
      { title: "Commoner Chambers", rank: "Commoner", x: -4.7, z: -4.15, color: "#77716b" },
      { title: "Baronial Chambers", rank: "Baron", x: -1.6, z: -4.15, color: "#8f9aab" },
      { title: "Viscount Chambers", rank: "Viscount", x: 1.6, z: -4.15, color: "#8aabb8" },
      { title: "Count Chambers", rank: "Count", x: 4.7, z: -4.15, color: "#b69a78" }
    ];
    lowerChamberDoors.forEach(chamber => {
      const portal = createGothicPortal({
        width: 1.65, height: 2.55, frameMat: stoneTrim, trimMat: goldMat,
        glowColor: chamber.color, title: chamber.title.toUpperCase(), subtitle: "FIRST FLOOR · " + chamber.rank.toUpperCase()
      });
      portal.position.set(chamber.x, 0.12, chamber.z);
      portal.rotation.y = Math.PI;
      this.registerChamber(portal, {
        id: "rank-chamber-" + chamber.rank.toLowerCase(),
        floor: "FLOOR 1 · LOWER NOBILITY",
        title: chamber.title,
        description: "The " + chamber.rank + " chamber passage belongs to the lower noble floor. Your rank determines whether its private rooms may be entered.",
        meta: "Requires " + chamber.rank + " rank or higher",
        rankRequirement: chamber.rank,
        href: "/HTML/profile.html",
        accent: chamber.color
      });
      f1Group.add(portal);
    });



    // Left Walking Corridor -> Oracle Wing (/HTML/oracle.html)
    const leftCorridor = new THREE.Group();
    const leftDeck = makeBox(8.4, 0.3, 4.6, stoneMat);
    leftDeck.position.set(-10.6, -0.03, 0);
    const leftTrim = makeBox(8.6, 0.14, 4.8, goldMat);
    leftTrim.position.set(-10.6, -0.12, 0);
    const oraclePortal = createGothicPortal({
      width: 2.9,
      height: 3.0,
      frameMat: stoneTrim,
      trimMat: goldMat,
      glowColor: "#93c5fd",
      title: "ORACLE WALKWAY",
      subtitle: "3D SCRYING · LIVE VOICE"
    });
    oraclePortal.position.set(-12.5, 0.13, 0);
    oraclePortal.rotation.y = Math.PI * 0.18;
    leftCorridor.add(leftDeck, leftTrim, oraclePortal);
    this.registerChamber(leftCorridor, {
      id: "oracle-wing",
      floor: "FLOOR 1 · LEFT CORRIDOR",
      title: "Oracle Walkway",
      description: "Moon-silver corridor leading to 3D Scrying Sanctum, Storytelling with Images, and Live Gemini Oracle Voice.",
      meta: "Left Walkway · 3D Sanctum & Live Voice",
      href: "/HTML/oracle.html",
      accent: "#93c5fd"
    });
    f1Group.add(leftCorridor);

    // Right Walking Corridor -> Summoning & Community Room (/HTML/contact.html)
    const rightCorridor = new THREE.Group();
    const rightDeck = makeBox(8.4, 0.3, 4.6, stoneMat);
    rightDeck.position.set(10.6, -0.03, 0);
    const rightTrim = makeBox(8.6, 0.14, 4.8, crimsonMat);
    rightTrim.position.set(10.6, -0.12, 0);
    const contactPortal = createGothicPortal({
      width: 2.9,
      height: 3.0,
      frameMat: crimsonMat,
      trimMat: goldMat,
      glowColor: "#f87171",
      title: "ENVOY WALKWAY",
      subtitle: "COMMUNITY · DIPLOMACY · DECREES"
    });
    contactPortal.position.set(12.5, 0.13, 0);
    contactPortal.rotation.y = -Math.PI * 0.18;
    const communityPortal = createGothicPortal({
      width: 2.2,
      height: 2.7,
      frameMat: stoneTrim,
      trimMat: goldMat,
      glowColor: "#c084fc",
      title: "COMMUNITY HALL",
      subtitle: "MEMBER HALL · PUBLIC NOTICES"
    });
    communityPortal.position.set(8.2, 0.13, 0);
    communityPortal.rotation.y = -Math.PI * 0.18;
    rightCorridor.add(rightDeck, rightTrim, contactPortal);
    this.registerChamber(communityPortal, {
      id: "community-hall",
      floor: "FLOOR 1 · GRAND HALL WING",
      title: "Community Hall",
      description: "The public member hall for community posts, discussions, shared notices and moderated gatherings.",
      meta: "Public Community Hall",
      href: "/HTML/contact.html#community-hall",
      accent: "#c084fc"
    });
    this.registerChamber(rightCorridor, {
      id: "envoy-walkway",
      floor: "FLOOR 1 · RIGHT CORRIDOR",
      title: "Envoy Walkway",
      description: "The castle’s diplomatic passage for community messages, correspondence, public announcements and authorized council access.",
      meta: "Community · Diplomacy · Royal Decrees",
      href: "/HTML/contact.html#summoning-desk",
      accent: "#f87171"
    });
    f1Group.add(rightCorridor, communityPortal);

    this.scene.add(f1Group);
    this.floorGroups.f1 = f1Group;

    // ======================================================================
    // FLOOR 2 (Y = 3.8): 10 COLOR-CODED GALLERY VAULT CORRIDORS
    // ======================================================================
    const f2Group = new THREE.Group();
    const f2Deck = makeBox(27.8, 0.34, 10.8, stoneMat);
    f2Deck.position.set(0, 3.82, -1.6);
    const f2Trim = makeBox(28.2, 0.16, 11.2, goldMat);
    f2Trim.position.set(0, 3.7, -1.6);
    f2Group.add(f2Deck, f2Trim);

    // Grand Hall to Gallery Wing: broad stone stair run along the east wall.
    const stair12 = new THREE.Group();
    const stairStone = new THREE.MeshStandardMaterial({ color: "#38313a", roughness: 0.88, metalness: 0.12 });
    for (let i = 0; i < 20; i += 1) {
      const step = makeBox(1.65, 0.22, 0.62, stairStone);
      step.position.set(5.75, 0.19 + i * 0.19, 3.53 - i * 0.53);
      const nosing = makeBox(1.72, 0.045, 0.08, goldMat);
      nosing.position.set(5.75, 0.305 + i * 0.19, 3.24 - i * 0.53);
      stair12.add(step, nosing);
    }
    const stair12Rail = makeBox(0.16, 1.1, 10.5, stoneTrim);
    stair12Rail.position.set(6.62, 1.95, -1.5);
    stair12.add(stair12Rail);
    f1Group.add(stair12);

    // Gallery Wing to Imperial Sanctum: narrower, guarded upper stair.
    const stair23 = new THREE.Group();
    for (let i = 0; i < 20; i += 1) {
      const step = makeBox(1.45, 0.22, 0.58, stairStone);
      step.position.set(4.25, 3.99 + i * 0.19, 3.53 - i * 0.465);
      const nosing = makeBox(1.5, 0.045, 0.075, goldMat);
      nosing.position.set(4.25, 4.105 + i * 0.19, 3.27 - i * 0.465);
      stair23.add(step, nosing);
    }
    const upperRail = makeBox(0.14, 1.1, 9.2, stoneTrim);
    upperRail.position.set(5.03, 5.75, -0.85);
    stair23.add(upperRail);
    f2Group.add(stair23);

    GALLERY_VAULTS.forEach((vault, idx) => {
      const colIdx = idx % 5;
      const rowIdx = Math.floor(idx / 5);
      const x = (colIdx - 2) * 5.2;
      const z = rowIdx === 0 ? 1.4 : -3.8;
      const y = rowIdx === 0 ? 3.95 : 4.35;

      const bayMat = new THREE.MeshStandardMaterial({ color: vault.color, roughness: 0.48, metalness: 0.25 });
      const arch = createGothicPortal({
        width: 2.6,
        height: 2.4,
        frameMat: bayMat,
        trimMat: goldMat,
        glowColor: vault.accent,
        title: `${vault.numeral} · ${vault.label}`,
        subtitle: "GALLERY WING CORRIDOR"
      });
      arch.position.set(x, y, z);

      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        new THREE.MeshStandardMaterial({ color: vault.accent, emissive: vault.color, emissiveIntensity: 1.0, roughness: 0.15, metalness: 0.45 })
      );
      beacon.position.set(0, 3.45, 0);
      arch.add(beacon);
      this.animatedProps.push({ mesh: beacon, speed: 0.7 + idx * 0.07, baseY: 3.45 });

      if (vault.key === "HallOfFame") {
        const ivory = new THREE.MeshStandardMaterial({ color: "#e8dfc9", roughness: 0.42, metalness: 0.08 });
        const darkOak = new THREE.MeshStandardMaterial({ color: "#24170f", roughness: 0.72, metalness: 0.12 });
        const goldRelief = new THREE.MeshStandardMaterial({ color: "#f6d978", emissive: "#6b4b0b", emissiveIntensity: 0.18, metalness: 0.82, roughness: 0.22 });
        const hallBanner = new THREE.Mesh(
          new THREE.PlaneGeometry(2.0, 0.82),
          new THREE.MeshBasicMaterial({ map: makePlacardTexture("HALL OF FAME", "IMPERIAL COLLECTION", "#f6d978", "#24170f") })
        );
        hallBanner.position.set(0, 2.55, 0.18);
        arch.add(hallBanner);
        [-0.62, 0.62].forEach((offset, statueIndex) => {
          const pedestal = makeBox(0.56, 0.58, 0.56, darkOak);
          pedestal.position.set(offset, 0.34, 0.28);
          const capstone = makeBox(0.68, 0.1, 0.68, goldRelief);
          capstone.position.set(offset, 0.68, 0.28);
          const statueBody = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.72, 8), ivory);
          statueBody.position.set(offset, 1.12, 0.28);
          const statueHead = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), goldRelief);
          statueHead.position.set(offset, 1.58, 0.28);
          const statueCrown = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.28, 5), goldRelief);
          statueCrown.position.set(offset, 1.82, 0.28);
          const plaque = new THREE.Mesh(
            new THREE.PlaneGeometry(0.48, 0.22),
            new THREE.MeshBasicMaterial({ map: makePlacardTexture(statueIndex ? "HONOURED" : "DISTINGUISHED", "CASTLE ARCHIVE", "#f6d978", "#24170f") })
          );
          plaque.position.set(offset, 0.4, 0.575);
          arch.add(pedestal, capstone, statueBody, statueHead, statueCrown, plaque);
        });
      }

      this.registerChamber(arch, {
        id: `vault-${vault.key.toLowerCase()}`,
        vaultKey: vault.key,
        floor: "FLOOR 2 · ARCHIVE GALLERY",
        title: `${vault.numeral} · ${vault.label} Corridor`,
        description: vault.tagline,
        meta: "Checking archive counts...",
        href: `/HTML/gallery.html?vault=${encodeURIComponent(vault.key)}&view=3d`,
        accent: vault.accent
      });
      f2Group.add(arch);
    });

    f2Group.add(
      this.createResident("The Stag-Keeper", "Gallery Attendant", [-11.8, 3.98, 0.0], "#283b37",
        "“Welcome to the Gallery Wing. The ten archive corridors are arranged along this floor. The Hall of Fame is the gold-trimmed final collection; I can help you find a corridor or understand its collection rules.”",
        "Gallery Wing"),
      this.createResident("Keeper of Ashes", "Archive Attendant", [11.8, 3.98, 0.0], "#40352a",
        "“I maintain the archive records and collection order. The Hall of Fame preserves distinguished works and their records. Please ask if you need help locating an archive.”",
        "Hall of Fame")
    );
    const upperChamberDoors = [
      { title: "Marquisate Chambers", rank: "Marquis", x: -12.3, z: 3.0, color: "#a58ac7" },
      { title: "Ducal Chambers", rank: "Duke", x: 12.3, z: 3.0, color: "#c4a0d2" },
      { title: "Royal Chambers", rank: "King", x: 12.3, z: -3.8, color: "#d8b45e" }
    ];
    upperChamberDoors.forEach(chamber => {
      const portal = createGothicPortal({
        width: 1.8, height: 2.7, frameMat: stoneTrim, trimMat: goldMat,
        glowColor: chamber.color, title: chamber.title.toUpperCase(), subtitle: "SECOND FLOOR · " + chamber.rank.toUpperCase()
      });
      portal.position.set(chamber.x, 4.0, chamber.z);
      portal.rotation.y = chamber.x < 0 ? Math.PI / 2 : -Math.PI / 2;
      this.registerChamber(portal, {
        id: "rank-chamber-" + chamber.rank.toLowerCase(),
        floor: "FLOOR 2 · UPPER NOBILITY",
        title: chamber.title,
        description: "The " + chamber.rank + " chamber passage belongs to the upper noble floor. Rank and private chamber authorization are checked independently.",
        meta: "Requires " + chamber.rank + " rank or higher",
        rankRequirement: chamber.rank,
        href: "/HTML/profile.html",
        accent: chamber.color
      });
      f2Group.add(portal);
    });

    this.scene.add(f2Group);
    this.floorGroups.f2 = f2Group;

    // ======================================================================
    // FLOOR 3 (Y = 7.6): EMPEROR'S CONTROL ROOM (/admin/admin.html)
    // ======================================================================
    const f3Group = new THREE.Group();
    const f3Deck = makeBox(10.8, 0.36, 8.8, stoneMat);
    f3Deck.position.set(0, 7.72, -1.2);
    const f3GoldTrim = makeBox(11.2, 0.16, 9.2, goldMat);
    f3GoldTrim.position.set(0, 7.6, -1.2);

    // Multi-part Emperor's Throne & Crown Spire
    const dais1 = makeBox(3.4, 0.28, 3.0, stoneTrim);
    dais1.position.set(0, 8.03, -2.4);
    const dais2 = makeBox(2.4, 0.28, 2.2, crimsonMat);
    dais2.position.set(0, 8.31, -2.5);
    const throneSeat = makeBox(1.5, 0.55, 1.2, goldMat);
    throneSeat.position.set(0, 8.72, -2.8);
    const throneBack = makeBox(1.6, 2.2, 0.32, goldMat);
    throneBack.position.set(0, 9.55, -3.25);
    const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.12, 10, 24), goldMat);
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.set(0, 10.6, -1.2);
    const crownSpire = new THREE.Mesh(
      new THREE.ConeGeometry(1.05, 2.2, 6),
      new THREE.MeshStandardMaterial({ color: "#f5d061", emissive: "#b8860b", emissiveIntensity: 0.38, metalness: 0.85, roughness: 0.22 })
    );
    crownSpire.position.set(0, 11.8, -1.2);

    const f3Banner = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 1.3),
      new THREE.MeshBasicMaterial({ map: makePlacardTexture("F3 · IMPERIAL SANCTUM", "AUTHORITY · DECREES · REALM CONTROL", "#f5d061", "#1a050b") })
    );
    f3Banner.position.set(0, 9.65, 2.6);
    f3Group.add(f3Deck, f3GoldTrim, dais1, dais2, throneSeat, throneBack, crownRing, crownSpire, f3Banner);
    this.registerChamber(f3Group, {
      id: "emperor-control",
      floor: "FLOOR 3 · SOVEREIGN SPIRE",
      title: "Imperial Sanctum & Realm Control",
      description: "The Imperial Sanctum governs noble titles, chamber policies, delegated administration, decrees and castle systems.",
      meta: "Emperor / Empress and explicitly authorized administrators",
      action: "imperial",
      accent: "#f5d061"
    });
    f3Group.add(
      this.createResident("The Veiled Imperial Attendant", "Imperial Attendant", [0, 7.78, 1.5], "#33263d",
        "“You stand before the Imperial Sanctum. This floor is reserved for the Emperor and those explicitly authorized to enter. I cannot grant access; only the castle’s sovereign authority may do so.”",
        "Imperial Sanctum · Restricted")
    );
    this.scene.add(f3Group);
    this.floorGroups.f3 = f3Group;

    // The castle's exterior is limited to the gate threshold and forecourt.
    // All former village / forest / shrine gameplay structures are retired.
    this.floorGroups.entrance = entranceForecourt;
  }

  async loadImperialAccess() {
    try {
      const response = await fetch("/api/identity", { credentials: "same-origin", cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      const identity = data?.identity;
      this.currentIdentity = identity || null;
      const permissions = Array.isArray(identity?.permissions) ? identity.permissions : [];
      this.canAccessImperial = identity?.rank === "Emperor" || permissions.includes("chamber.imperial");
      this.canManageImperial = identity?.rank === "Emperor" || permissions.some(permission => String(permission).startsWith("ADMIN_"));
      this.viewport.dataset.imperialAccess = String(this.canAccessImperial);
    } catch {
      this.canAccessImperial = false;
      this.canManageImperial = false;
      this.viewport.dataset.imperialAccess = "false";
    }
  }

  focusFloor(floorKey) {
    const key = FLOOR_PRESETS[floorKey] ? floorKey : "f1";
    this.activeFloor = key;
    this.viewport.dataset.floor = key;

    document.querySelectorAll(".floor-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.floor === key);
    });

    // First-person exploration keeps connected floors visible together.
    Object.values(this.floorGroups).forEach((group) => { group.visible = true; });

    // Floor selection changes the visible architectural layer; it does not switch to an orbit camera.
    if (this.isSoftware) this.requestRender();
  }

  tweenCamera(pos, target) {
    // Preserve first-person eye height. Floor transitions will be physical stair/door routes.
    this.camera.position.y = 1.7;
    this.camera.lookAt(target.x, 1.7, target.z);
  }

  openPreview(meta) {
    if (!meta) return;
    if (meta.rankRequirement && !this.currentIdentity) {
      const tip = document.getElementById("castle-hover-tip");
      if (tip) { tip.textContent = "BIND YOUR SIGNET BEFORE ENTERING A PRIVATE CHAMBER."; tip.hidden = false; }
      return;
    }
    if (meta.rankRequirement && getRankIndex(this.currentIdentity?.rank) < getRankIndex(meta.rankRequirement)) {
      const tip = document.getElementById("castle-hover-tip");
      if (tip) { tip.textContent = "THIS CHAMBER REQUIRES " + meta.rankRequirement.toUpperCase() + " RANK."; tip.hidden = false; }
      return;
    }
    if (meta.permissionRequirement && !(this.currentIdentity?.permissions || []).includes(meta.permissionRequirement)) {
      const tip = document.getElementById("castle-hover-tip");
      if (tip) { tip.textContent = "YOUR SIGNET DOES NOT CARRY THE REQUIRED CHAMBER PERMISSION."; tip.hidden = false; }
      return;
    }
    if (meta.action === "door" && this.greatHallDoor) {
      this.greatHallDoorOpen = !this.greatHallDoorOpen;
      this.greatHallDoor.rotation.y = this.greatHallDoorOpen ? -Math.PI * 0.48 : 0;
      const tip = document.getElementById("castle-hover-tip");
      if (tip) {
        tip.textContent = this.greatHallDoorOpen ? "THE GREAT DOORS STAND OPEN" : "THE GREAT DOORS ARE CLOSED";
        tip.hidden = false;
      }
      return;
    }
    this.selectedChamber = meta;
    this.viewport.dataset.selectedRoom = meta.id;

    if (meta.action === "scroll") {
      if (meta.scrollType === "decrees") this.openEmperorDecree();
      else this.openRoyalScroll();
    }
    if (meta.action === "resident") {
      this.requestResidentInteraction(meta);
    }

    const card = document.getElementById("chamber-preview-card");
    if (!card) return;
    document.getElementById("chamber-card-floor").textContent = meta.floor;
    document.getElementById("chamber-card-title").textContent = meta.title;
    document.getElementById("chamber-card-desc").textContent = meta.description;

    let metaLine = meta.meta || "";
    if (meta.vaultKey && this.vaultStatsMap.has(meta.vaultKey)) {
      const s = this.vaultStatsMap.get(meta.vaultKey);
      metaLine = `${s.image_count} Plates · ${s.clip_count} Clips · Vault ${s.label}`;
    }
    document.getElementById("chamber-card-meta").textContent = metaLine;

    const enterBtn = document.getElementById("chamber-card-enter");
    enterBtn.onclick = null;
    enterBtn.hidden = false;
    if (meta.action === "scroll") {
      enterBtn.textContent = "UNROLL ROYAL SCROLL";
      enterBtn.href = "#royal-scroll-drawer";
      enterBtn.hidden = false;
    } else if (meta.action === "imperial") {
      if (this.canManageImperial) {
        enterBtn.textContent = "OPEN REALM CONTROL";
        enterBtn.href = "/admin/admin.html";
        enterBtn.hidden = false;
        enterBtn.onclick = null;
      } else {
        enterBtn.textContent = "CLOSE SANCTUM VIEW";
        enterBtn.href = "#";
        enterBtn.hidden = false;
        enterBtn.onclick = (event) => {
          event.preventDefault();
          card.hidden = true;
          this.firstPerson?.closeInteraction();
        };
      }
    } else if (meta.action === "info") {
      enterBtn.textContent = "CLOSE DIRECTORY";
      enterBtn.href = "#";
      enterBtn.hidden = false;
      enterBtn.onclick = (event) => {
        event.preventDefault();
        card.hidden = true;
        this.firstPerson?.closeInteraction();
      };
    } else if (meta.action === "resident") {
      enterBtn.textContent = "CLOSE CONVERSATION";
      enterBtn.href = "#";
      enterBtn.hidden = false;
      enterBtn.onclick = (event) => {
        event.preventDefault();
        card.hidden = true;
        this.firstPerson?.closeInteraction();
      };
    } else {
      enterBtn.textContent = meta.externalUrl ? "OPEN TELEGRAM" : "ENTER CHAMBER";
      enterBtn.href = meta.href || "#";
      enterBtn.target = meta.externalUrl ? "_blank" : "";
      enterBtn.rel = meta.externalUrl ? "noopener noreferrer" : "";
      enterBtn.hidden = false;
      enterBtn.onclick = null;
    }
    card.style.borderColor = meta.accent || "#d4af37";
    card.hidden = false;
  }

  async loadCastleStaff() {
    try {
      const response = await fetch("/api/castle-staff", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      const staff = Array.isArray(data.npcs) ? data.npcs : [];
      const byRole = new Map(staff.map(npc => [npc.metadata?.role, npc]));
      for (const resident of this.residents) {
        const meta = resident.userData.residentMeta;
        const npc = byRole.get(meta.residentRole);
        if (npc) {
          meta.npcId = npc.id;
          meta.location = npc.location;
          meta.availableActions = npc.available_actions || ["talk"];
          meta.description = npc.description || meta.description;
          resident.visible = true;
        } else if (meta.residentRole === "imperial_attendant") {
          resident.visible = false;
        }
      }
    } catch {
      // Keep ordinary household residents available with their authored
      // orientation dialogue; restricted imperial staff stay hidden.
    }
  }

  async requestResidentInteraction(meta) {
    if (!meta?.npcId || !meta.location) return;
    try {
      const response = await fetch("/api/castle-staff", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "interact",
          location: meta.location,
          npcId: meta.npcId,
          interaction: "talk"
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        meta.description = data.error || "The household member cannot speak with you at present.";
      } else {
        const result = data.result || {};
        meta.description = result.message || result.dialogue || meta.description;
      }
      const desc = document.getElementById("chamber-card-desc");
      if (desc && this.selectedChamber?.id === meta.id) desc.textContent = meta.description;
    } catch {
      // The authored dialogue remains visible if the staff registry is offline.
    }
  }

  async openEmperorDecree() {
    const drawer = document.getElementById("emperor-decree-drawer");
    const listEl = document.getElementById("emperor-decree-list");
    if (!drawer || !listEl) return;
    drawer.hidden = false;
    listEl.textContent = "Consulting the imperial record…";
    try {
      const response = await fetch("/api/leaderboard", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "The imperial record is sealed.");
      listEl.replaceChildren();
      const decrees = Array.isArray(data.recentDecrees) ? data.recentDecrees : [];
      if (!decrees.length) {
        const empty = document.createElement("p");
        empty.className = "imperial-decree-empty";
        empty.textContent = "No imperial decrees have been proclaimed yet.";
        listEl.appendChild(empty);
      } else {
        decrees.slice(0, 20).forEach((decree) => {
          const entry = document.createElement("article");
          entry.className = "imperial-decree-entry";
          const message = document.createElement("p");
          message.textContent = String(decree.message || "Imperial proclamation");
          entry.appendChild(message);
          if (decree.created_at || decree.createdAt) {
            const date = document.createElement("time");
            const rawDate = decree.created_at || decree.createdAt;
            const parsed = new Date(rawDate);
            if (!Number.isNaN(parsed.getTime())) {
              date.dateTime = parsed.toISOString();
              date.textContent = parsed.toLocaleString();
              entry.appendChild(date);
            }
          }
          listEl.appendChild(entry);
        });
      }
    } catch (error) {
      listEl.textContent = error.message || "The imperial record could not be reached.";
    }
  }

  async openRoyalScroll() {
    const drawer = document.getElementById("royal-scroll-drawer");
    if (!drawer) return;
    drawer.hidden = false;

    const listEl = document.getElementById("scroll-leaderboard-list");
    const decreesEl = document.getElementById("scroll-decrees-list");
    try {
      const res = await fetch("/api/leaderboard", { cache: "no-store" });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Scroll sealed.");

      document.getElementById("scroll-daily-visitors").textContent = String(data.dailyVisitors ?? 0);
      document.getElementById("scroll-daily-souls").textContent = String(data.dailySoulsBound ?? 0);
      document.getElementById("scroll-total-visitors").textContent = String(data.totalVisitors ?? 0);
      document.getElementById("scroll-total-souls").textContent = String(data.totalSoulsBound ?? 0);

      if (listEl) {
        listEl.replaceChildren();
        const rows = data.leaderboard || [];
        if (!rows.length) {
          const empty = document.createElement("p");
          empty.style.fontSize = "0.72rem";
          empty.style.color = "#988fa3";
          empty.textContent = "No members are listed in the public registry yet.";
          listEl.appendChild(empty);
        } else {
          rows.forEach((entry, idx) => {
            const row = document.createElement("div");
            row.className = "scroll-leader-row";
            const left = document.createElement("div");
            const name = document.createElement("span");
            name.className = "scroll-leader-name";
            name.textContent = `#${idx + 1} ${entry.displayName}`;
            const sub = document.createElement("span");
            sub.className = "scroll-leader-sub";
            sub.textContent = `${entry.rank}${entry.title ? " · " + entry.title : ""}`;
            left.append(name, sub);
            row.append(left);
            listEl.appendChild(row);
          });
        }
      }

      if (decreesEl) {
        decreesEl.replaceChildren();
        const decrees = data.recentDecrees || [];
        if (!decrees.length) {
          const p = document.createElement("p");
          p.style.fontSize = "0.7rem";
          p.style.color = "#988fa3";
          p.textContent = "No recent Royal Decrees proclaimed.";
          decreesEl.appendChild(p);
        } else {
          decrees.slice(0, 6).forEach((d) => {
            const item = document.createElement("div");
            item.className = "scroll-leader-row";
            item.textContent = d.message;
            decreesEl.appendChild(item);
          });
        }
      }
    } catch {
      if (listEl) listEl.textContent = "Royal Scroll ledger could not be reached.";
    }
  }

  async loadLiveStats() {
    try {
      const res = await fetch("/api/stats", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      for (const v of data.vaults || []) {
        this.vaultStatsMap.set(v.vault, v);
      }
    } catch {}
  }

  bindUi() {
    document.querySelectorAll(".floor-btn").forEach((btn) => {
      btn.addEventListener("click", () => this.focusFloor(btn.dataset.floor));
    });

    const dock = document.getElementById("castle-bottom-dock");
    const dockToggle = document.getElementById("castle-dock-toggle");
    dockToggle?.addEventListener("click", () => {
      const collapsed = dock?.classList.toggle("is-collapsed");
      dockToggle.setAttribute("aria-expanded", String(!collapsed));
      dockToggle.textContent = collapsed ? "▴ SHOW CONTROLS" : "▾ HIDE CONTROLS";
    });

    // Camera zoom controls are intentionally not bound in first-person mode.
    document.getElementById("map-reset-view")?.addEventListener("click", () => this.focusFloor("all"));
    document.getElementById("open-royal-scroll-btn")?.addEventListener("click", () => this.openRoyalScroll());
    document.getElementById("close-royal-scroll-btn")?.addEventListener("click", () => {
      document.getElementById("royal-scroll-drawer").hidden = true;
    });
    document.getElementById("close-emperor-decree-btn")?.addEventListener("click", () => {
      document.getElementById("emperor-decree-drawer").hidden = true;
    });
    document.getElementById("chamber-card-close")?.addEventListener("click", () => {
      document.getElementById("chamber-preview-card").hidden = true;
    });

    document.getElementById("chamber-card-enter")?.addEventListener("click", (e) => {
      if (this.selectedChamber?.action === "scroll") {
        e.preventDefault();
        if (this.selectedChamber.scrollType === "decrees") this.openEmperorDecree();
        else this.openRoyalScroll();
      }
    });

    window.addEventListener("keydown", (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
    });

    this.focusFloor(this.activeFloor);
  }

  async initEntranceGate() {
    const gate = document.getElementById("castle-entrance-gate");
    if (!gate) return;

    const params = new URLSearchParams(window.location.search);
    try {
      const res = await fetch("/api/members", { credentials: "same-origin", cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.authenticated && data.member) {
          gate.hidden = true;
          this.viewport.dataset.bound = "true";
          this.focusFloor(this.activeFloor);
          this.loadCastleStaff();
           this.loadImperialAccess();
          return;
        }
      }
    } catch {}

    gate.hidden = false;
    this.viewport.dataset.bound = "false";

    const nameInput = document.getElementById("name-input");
    const recInput = document.getElementById("recovery-key-input");
    const emperorBootstrapInput = document.getElementById("emperor-bootstrap-key-input");
    const submitBtn = document.getElementById("submit-name-btn");
    const toggleBtn = document.getElementById("toggle-recovery-mode");
    const statusEl = document.getElementById("account-status");
    const titleEl = document.getElementById("account-modal-title");
    const recPanel = document.getElementById("recovery-key-panel");
    const recDisplay = document.getElementById("recovery-key-display");
    const copyBtn = document.getElementById("copy-recovery-key");
    const finishBtn = document.getElementById("finish-account-setup");
    let restoreMode = false;

    const syncMode = (isRestore) => {
      restoreMode = isRestore;
      const isCanonicalEmperor = nameInput?.value.trim() === "NETHERWORLD DOMAIN EMPEROR";
      if (titleEl) titleEl.textContent = isRestore ? "RESTORE EXISTING SIGNET" : "THE CASTLE GATE";
      if (recInput) recInput.hidden = !isRestore;
      if (emperorBootstrapInput) {
        emperorBootstrapInput.hidden = isRestore || !isCanonicalEmperor;
        if (emperorBootstrapInput.hidden) emperorBootstrapInput.value = "";
      }
      if (submitBtn) submitBtn.textContent = isRestore ? "ENTER WITH KEY" : "BIND SIGNET & ENTER CASTLE";
      if (toggleBtn) toggleBtn.textContent = isRestore ? "BIND A NEW SIGNET" : "RESTORE AN EXISTING SIGNET";
      if (statusEl) statusEl.textContent = "";
    };

    nameInput?.addEventListener("input", () => syncMode(restoreMode));
    toggleBtn?.addEventListener("click", () => syncMode(!restoreMode));

    submitBtn?.addEventListener("click", async () => {
      const signet = nameInput?.value.trim() || "";
      const recoveryKey = recInput?.value.trim() || "";
      const bootstrapKey = emperorBootstrapInput?.value.trim() || "";
      const isCanonicalEmperor = signet === "NETHERWORLD DOMAIN EMPEROR";
      if (!signet) {
        if (statusEl) statusEl.textContent = "Speak a signet of 1–100 characters to enter.";
        return;
      }
      if (!restoreMode && signet.toUpperCase() === "NETHERWORLD DOMAIN EMPEROR" && !isCanonicalEmperor) {
        if (statusEl) statusEl.textContent = "The reserved Emperor Signet must use its exact canonical spelling.";
        return;
      }
      if (!restoreMode && isCanonicalEmperor && !bootstrapKey) {
        if (statusEl) statusEl.textContent = "The reserved Emperor Signet requires its one-time Founder verification key.";
        emperorBootstrapInput?.focus();
        return;
      }
      if (restoreMode && !recoveryKey) {
        if (statusEl) statusEl.textContent = "Enter your NK- recovery key.";
        return;
      }
      submitBtn.disabled = true;
      if (statusEl) statusEl.textContent = restoreMode ? "Unsealing signet..." : "Binding soul to the castle...";
      try {
        const res = await fetch("/api/members", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: restoreMode ? "recover" : "register",
            signet,
            ...(restoreMode ? { recoveryKey } : {}),
            ...(!restoreMode && isCanonicalEmperor ? { bootstrapKey } : {})
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          if (!restoreMode && res.status === 409) syncMode(true);
          throw new Error(data.error || "The gate remained shut.");
        }

        if (emperorBootstrapInput) {
          emperorBootstrapInput.value = "";
          emperorBootstrapInput.hidden = true;
        }
        localStorage.setItem("user-signet", data.member.signet);
        window.NetherWorldIdentityEngine?.hydrate();
        fetch("/api/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventType: "identify_self", visitorKey: localStorage.getItem("nether-visitor-key") || signet })
        }).catch(() => {});

        if (data.recoveryKey && recPanel && recDisplay) {
          recDisplay.textContent = data.recoveryKey;
          recPanel.hidden = false;
          submitBtn.hidden = true;
          toggleBtn.hidden = true;
          if (statusEl) statusEl.textContent = data.bootstrapWarning || (data.sovereignBound
            ? "The sole Emperor Signet is bound. Save your private recovery key, then cross the threshold."
            : "Save your private recovery key, then cross the threshold.");
        } else {
          gate.hidden = true;
          this.viewport.dataset.bound = "true";
          this.focusFloor("f1");
          this.loadCastleStaff();
           this.loadImperialAccess();
        }
      } catch (err) {
        if (statusEl) statusEl.textContent = err.message || "Unable to open the castle gate.";
      } finally {
        submitBtn.disabled = false;
      }
    });

    copyBtn?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(recDisplay?.textContent || "");
        if (statusEl) statusEl.textContent = "Recovery key copied.";
      } catch {}
    });

    finishBtn?.addEventListener("click", () => {
      gate.hidden = true;
      this.viewport.dataset.bound = "true";
      this.focusFloor("f1");
      this.loadCastleStaff();
           this.loadImperialAccess();
    });

    nameInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") submitBtn?.click(); });
    recInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") submitBtn?.click(); });
  }

  requestRender() {
    if (this._renderRaf) return;
    this._renderRaf = requestAnimationFrame(() => {
      this._renderRaf = 0;
      this.renderer.render(this.scene, this.camera);
    });
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    const now = performance.now();
    const dt = Math.min(0.1, (now - this._lastTime) * 0.001);
    this._lastTime = now;
    const t = now * 0.001;

    if (!this.reducedMotion) {
      for (const prop of this.animatedProps) {
        prop.mesh.rotation.y += 0.72 * dt * prop.speed;
        prop.mesh.position.y = prop.baseY + Math.sin(t * 1.6 * prop.speed) * 0.08;
      }
    }

    if (this.isTweening && this.desiredCameraPos && this.desiredTargetPos) {
      const alpha = 1 - Math.exp(-5.5 * dt);
      this.camera.position.lerp(this.desiredCameraPos, alpha);
      this.camera.lookAt(this.desiredTargetPos);
      if (this.camera.position.distanceTo(this.desiredCameraPos) < 0.04) {
        this.camera.position.copy(this.desiredCameraPos);
        this.camera.lookAt(this.desiredTargetPos);
        this.isTweening = false;
      }
    }

    for (const fixture of this.flickeringLights) {
      const variation = this.reducedMotion ? 0 : Math.sin(t * 8.2 + fixture.phase) * 0.085 + Math.cos(t * 13.4 + fixture.phase) * 0.04;
      fixture.light.intensity = fixture.baseIntensity + variation;
      if (fixture.flame && !this.reducedMotion) {
        const scale = 1 + variation * 0.22;
        fixture.flame.scale.set(scale, scale * 1.08, scale);
      }
    }
    if (this.dustMotes && !this.reducedMotion) {
      this.dustMotes.position.y = Math.sin(t * 0.32) * 0.045;
      this.dustMotes.rotation.y = Math.sin(t * 0.11) * 0.012;
    }

    this.firstPerson?.update(dt);
    this.renderer.render(this.scene, this.camera);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  window.__NETHER_CASTLE_3D__ = new InteractiveCastleWorld();
});
