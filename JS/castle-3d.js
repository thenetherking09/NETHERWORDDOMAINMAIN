import * as THREE from "three";
import { FirstPersonCastleController } from "/JS/first-person-controller.js";
import { GALLERY_VAULTS } from "/lib/realm-rules.mjs";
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
    label: "F3 · EMPEROR",
    pos: new THREE.Vector3(0, 11.4, 13.8),
    target: new THREE.Vector3(0, 8.0, -1.0)
  },
  f2: {
    label: "F2 · 10 VAULTS",
    pos: new THREE.Vector3(0, 8.8, 17.8),
    target: new THREE.Vector3(0, 4.1, -1.5)
  },
  f1: {
    label: "F1 · GUEST HALL",
    pos: new THREE.Vector3(0, 6.4, 16.8),
    target: new THREE.Vector3(0, 1.0, 0)
  },
  b1: {
    label: "B1 · SOUL CHAMBER",
    pos: new THREE.Vector3(0, -0.3, 14.2),
    target: new THREE.Vector3(0, -3.5, 0)
  },
  outer: {
    label: "OUTER REALM",
    pos: new THREE.Vector3(0, 15.8, 34),
    target: new THREE.Vector3(0, 0.2, 10.5)
  }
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

/** Multi-part gothic cottage for Village of the Damned (plinth + timber posts + walls + gabled roof + chimney + lantern) */
function createVillageCottage(stoneMat, wallMat, timberMat, roofMat, lanternMat) {
  const house = new THREE.Group();
  const plinth = makeBox(2.3, 0.28, 2.3, stoneMat);
  plinth.position.y = 0.14;
  const body = makeBox(2.05, 1.4, 2.05, wallMat);
  body.position.y = 0.98;

  // Timber corner beams
  [[-0.98, -0.98], [0.98, -0.98], [-0.98, 0.98], [0.98, 0.98]].forEach(([bx, bz]) => {
    const beam = makeBox(0.18, 1.44, 0.18, timberMat);
    beam.position.set(bx, 0.98, bz);
    house.add(beam);
  });

  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.35, 4), roofMat);
  roof.position.y = 2.35;
  roof.rotation.y = Math.PI / 4;

  const chimney = makeBox(0.32, 0.95, 0.32, stoneMat);
  chimney.position.set(0.55, 2.35, -0.45);

  const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), lanternMat);
  lantern.position.set(0, 1.15, 1.12);

  const shadow = createContactShadow(1.65, 0.38);
  shadow.position.y = 0.015;

  house.add(plinth, body, roof, chimney, lantern, shadow);
  return house;
}

/** Multi-part hero pine tree (roots/plinth + gnarled trunk + 3 layered foliage tiers + contact shadow) */
function createWailingPine(scale, trunkMat, leafMat) {
  const tree = new THREE.Group();
  const roots = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 0.35, 6), trunkMat);
  roots.position.y = 0.175;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 1.65, 7), trunkMat);
  trunk.position.y = 1.05;
  const tier1 = new THREE.Mesh(new THREE.ConeGeometry(1.25, 1.35, 7), leafMat);
  tier1.position.y = 1.95;
  const tier2 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.2, 7), leafMat);
  tier2.position.y = 2.75;
  const tier3 = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.0, 7), leafMat);
  tier3.position.y = 3.45;
  const shadow = createContactShadow(1.25, 0.36);
  shadow.position.y = 0.015;
  tree.add(roots, trunk, tier1, tier2, tier3, shadow);
  tree.scale.setScalar(scale);
  return tree;
}

class InteractiveCastleWorld {
  constructor() {
    this.viewport = document.getElementById("castle-viewport");
    this.canvas = document.getElementById("castle-3d-canvas");
    if (!this.viewport || !this.canvas) return;

    this.interactiveTargets = [];
    this.animatedProps = [];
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
    this.camera.position.set(0, 1.7, 3.5);
    this.camera.lookAt(0, 1.7, 0);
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
      onTargetChange: (target) => {
        const prompt = document.getElementById("castle-interaction-prompt");
        const label = document.getElementById("castle-interaction-label");
        if (!prompt || !label) return;
        if (!target?.meta) {
          prompt.hidden = true;
          return;
        }
        label.textContent = target.meta.action === "door" ? "OPEN / CLOSE DOORS" : (target.meta.title || "INTERACT").toUpperCase();
        prompt.hidden = false;
      },
      canMoveTo: (next, current) => {
        // Keep the initial playable area on the existing Grand Hall platform.
        // Expanded room-to-room collision is added with the connected interior geometry.
        // Keep the player inside the enclosed Grand Hall until its connected
        // corridor and threshold collision volumes are implemented.
        return next.x >= -6.45 && next.x <= 6.45 && next.z >= -5.0 && next.z <= 5.0;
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


  /**
   * Physical first-person Grand Hall shell. This is deliberately a real room,
   * not another floating map platform: floor, enclosing walls, arches, pillars,
   * ceiling ribs, banners and a usable entrance door share one coordinate space.
   */
  buildGrandHallInterior() {
    const stone = new THREE.MeshStandardMaterial({ color: "#282331", roughness: 0.9, metalness: 0.08 });
    const edge = new THREE.MeshStandardMaterial({ color: "#51404a", roughness: 0.62, metalness: 0.32 });
    const darkWood = new THREE.MeshStandardMaterial({ color: "#24150f", roughness: 0.78, metalness: 0.08 });
    const iron = new THREE.MeshStandardMaterial({ color: "#17151c", roughness: 0.38, metalness: 0.78 });
    const gold = new THREE.MeshStandardMaterial({ color: "#b8944e", roughness: 0.3, metalness: 0.82 });
    const candle = new THREE.MeshStandardMaterial({
      color: "#ffd99a", emissive: "#ff9d42", emissiveIntensity: 1.45, roughness: 0.22
    });
    const hall = new THREE.Group();
    hall.name = "physical-grand-hall";

    // The existing first-floor slab remains the structural floor; these inset
    // tiles and border make the playable interior legible at eye level.
    const tileMat = new THREE.MeshStandardMaterial({ color: "#37313a", roughness: 0.88, metalness: 0.12 });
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
    const left = makeBox(0.48, wallHeight, 11.2, stone);
    left.position.set(-7.08, wallY, 0);
    const right = makeBox(0.48, wallHeight, 11.2, stone);
    right.position.set(7.08, wallY, 0);
    hall.add(left, right);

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
    this.greatHallDoorOpen = false;

    const doorMeta = {
      id: "grand-hall-great-doors",
      floor: "FLOOR 1 · GRAND HALL",
      title: "The Great Castle Doors",
      description: "The monumental entrance to the Netherworld Castle. The outer threshold and gate passage will be connected during the entrance-wing build.",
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
    }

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

    this.scene.add(hall);
    this.grandHallInterior = hall;
  }

  registerChamber(meshOrGroup, meta) {
    meshOrGroup.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.chamberMeta = meta;
        this.interactiveTargets.push(obj);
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
    const lanternMat = new THREE.MeshStandardMaterial({
      color: "#fde68a",
      emissive: "#f59e0b",
      emissiveIntensity: 1.2,
      roughness: 0.15
    });

    // Extended outdoor rolling perimeter terrain (no boxed void edges)
    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(52, 56, 0.6, 48),
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        map: groundMaps.map,
        bumpMap: groundMaps.bumpMap,
        bumpScale: 0.05,
        roughness: 0.92,
        metalness: 0.06
      })
    );
    ground.position.set(0, -0.5, 4);
    this.scene.add(ground);

    // Instanced natural perimeter rock/tree ring enclosing the outer grounds seamlessly
    const pineCrownGeo = new THREE.ConeGeometry(1.1, 3.6, 7);
    const pineInstMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.16
    });
    const ringCount = 44;
    const perimeterPines = new THREE.InstancedMesh(pineCrownGeo, pineInstMat, ringCount);
    for (let i = 0; i < ringCount; i += 1) {
      const angle = (i / ringCount) * Math.PI * 2;
      // Leave clear sightline at the front camera entrance corridor
      const radius = (angle > 1.15 && angle < 2.0) ? 42 : 29 + (i % 5) * 2.4;
      const px = Math.cos(angle) * radius;
      const pz = Math.sin(angle) * radius + 4;
      const sc = 0.85 + ((i * 7) % 30) / 100; // ±15% scale variance
      _scratchObj.position.set(px, 1.55 * sc - 0.2, pz);
      _scratchObj.rotation.set(0, i * 0.7, 0);
      _scratchObj.scale.set(sc, sc, sc);
      _scratchObj.updateMatrix();
      perimeterPines.setMatrixAt(i, _scratchObj.matrix);
      _scratchColor.setHSL(0.42 + (i % 4) * 0.015, 0.34, 0.11 + (i % 3) * 0.025);
      perimeterPines.setColorAt(i, _scratchColor);
    }
    perimeterPines.instanceMatrix.needsUpdate = true;
    if (perimeterPines.instanceColor) perimeterPines.instanceColor.needsUpdate = true;
    this.scene.add(perimeterPines);

    // Offset stone walkways on ground (Y >= -0.20, clear of ground top at -0.20)
    const pathMat = new THREE.MeshStandardMaterial({ color: "#5f4b2a", roughness: 0.78, metalness: 0.14 });
    const pathToVillage = makeBox(12.5, 0.06, 1.2, pathMat);
    pathToVillage.position.set(-7.5, -0.17, 6);
    pathToVillage.rotation.y = -0.52;
    const pathToForest = makeBox(12.5, 0.06, 1.2, pathMat);
    pathToForest.position.set(7.5, -0.17, 6);
    pathToForest.rotation.y = 0.52;
    const pathToShrine = makeBox(1.3, 0.06, 13.5, pathMat);
    pathToShrine.position.set(0, -0.17, 9.5);
    this.scene.add(pathToVillage, pathToForest, pathToShrine);

    // ======================================================================
    // BASEMENT (Y = -3.8): CHAMBER OF SOULS (/HTML/profile.html)
    // ======================================================================
    const b1Group = new THREE.Group();
    const b1Slab = makeBox(14.2, 0.4, 11.2, stoneMat);
    b1Slab.position.set(0, -3.72, 0);
    const b1Rim = makeBox(14.6, 0.14, 11.6, goldMat);
    b1Rim.position.set(0, -3.86, 0);

    // Composite Soul Altar (stepped plinth + basin + glowing crystal + radial shadow)
    const altarPlinth = makeBox(2.8, 0.36, 2.8, stoneTrim);
    altarPlinth.position.set(0, -3.42, 0);
    const altarPedestal = makeBox(1.8, 0.52, 1.8, stoneMat);
    altarPedestal.position.set(0, -2.98, 0);
    const soulShadow = createContactShadow(1.6, 0.45);
    soulShadow.position.set(0, -3.58, 0);

    const soulPrism = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.92, 0),
      new THREE.MeshStandardMaterial({ color: "#c084fc", emissive: "#7c3aed", emissiveIntensity: 0.95, roughness: 0.15, metalness: 0.65 })
    );
    soulPrism.position.set(0, -1.95, 0);
    this.animatedProps.push({ mesh: soulPrism, speed: 0.9, baseY: -1.95 });

    [[-4.4, -3.0], [4.4, -3.0], [-4.4, 3.0], [4.4, 3.0]].forEach(([x, z]) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 2.6, 8), stoneTrim);
      col.position.set(x, -2.32, z);
      const cap = makeBox(0.84, 0.24, 0.84, goldMat);
      cap.position.set(x, -0.95, z);
      b1Group.add(col, cap);
    });

    const b1Banner = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 1.3),
      new THREE.MeshBasicMaterial({ map: makePlacardTexture("B1 · CHAMBER OF SOULS", "RANK · TITLE · CHAMBERS", "#c084fc") })
    );
    b1Banner.position.set(0, -2.15, 5.25);
    b1Group.add(b1Slab, b1Rim, altarPlinth, altarPedestal, soulShadow, soulPrism, b1Banner);
    this.registerChamber(b1Group, {
      id: "chamber-of-souls",
      floor: "BASEMENT · B1",
      title: "Chamber of Souls",
      description: "Inspect your rank, Title, Permissions, customize your visitor chamber, or claim a Noble Chamber (Baron+).",
      meta: "Basement Sanctuary · Profile & Shrine Cards",
      href: "/HTML/profile.html",
      accent: "#c084fc"
    });
    this.scene.add(b1Group);
    this.floorGroups.b1 = b1Group;

    // ======================================================================
    // FLOOR 1 (Y = 0): GRAND GUEST HALL + ROYAL SCROLL + LEFT/RIGHT CORRIDORS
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

    // Composite Royal Scroll Pedestal
    const scrollPedestal = new THREE.Group();
    scrollPedestal.position.set(0, 0.1, 1.2);
    const pedStep = makeBox(2.5, 0.24, 2.5, stoneTrim);
    pedStep.position.y = 0.12;
    const pedColumn = makeBox(1.4, 0.9, 1.4, stoneMat);
    pedColumn.position.y = 0.69;
    const scrollTube = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.55, 16), goldMat);
    scrollTube.rotation.z = Math.PI / 2;
    scrollTube.position.y = 1.48;
    const scrollPlaque = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 0.85),
      new THREE.MeshBasicMaterial({ map: makePlacardTexture("ROYAL SCROLL", "DAILY COUNTS & LEADERBOARD", "#f5d061") })
    );
    scrollPlaque.position.set(0, 2.25, 0);
    const scrollShadow = createContactShadow(1.65, 0.42);
    scrollShadow.position.y = 0.02;
    scrollPedestal.add(pedStep, pedColumn, scrollTube, scrollPlaque, scrollShadow);
    this.animatedProps.push({ mesh: scrollTube, speed: 0.45, baseY: 1.48 });
    this.registerChamber(scrollPedestal, {
      id: "royal-scroll",
      floor: "FLOOR 1 · GUEST HALL",
      title: "Royal Scroll & Leaderboard",
      description: "Daily visitor counts, bound souls, and the Castle Rank & Soul Tribute Leaderboard.",
      meta: "Click to unroll the Scroll Ledger",
      action: "scroll",
      accent: "#f5d061"
    });
    f1Group.add(f1Floor, f1Border, scrollPedestal);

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
      title: "ORACLE WING",
      subtitle: "3D SCRYING · LIVE VOICE"
    });
    oraclePortal.position.set(-12.5, 0.13, 0);
    oraclePortal.rotation.y = Math.PI * 0.18;
    leftCorridor.add(leftDeck, leftTrim, oraclePortal);
    this.registerChamber(leftCorridor, {
      id: "oracle-wing",
      floor: "FLOOR 1 · LEFT CORRIDOR",
      title: "Oracle Wing",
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
      title: "COMMUNITY & SUMMONS",
      subtitle: "RIGHT CORRIDOR · COUNCIL"
    });
    contactPortal.position.set(12.5, 0.13, 0);
    contactPortal.rotation.y = -Math.PI * 0.18;
    rightCorridor.add(rightDeck, rightTrim, contactPortal);
    this.registerChamber(rightCorridor, {
      id: "contact-community-wing",
      floor: "FLOOR 1 · RIGHT CORRIDOR",
      title: "Summoning & Community Room",
      description: "Public Hall, Baron+ Council Chamber, Royal Decrees ledger, and rank-privileged Sovereign Summons.",
      meta: "Right Walkway · Community & Contact",
      href: "/HTML/contact.html",
      accent: "#f87171"
    });
    f1Group.add(rightCorridor);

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
        subtitle: "3D GALLERY VAULT"
      });
      arch.position.set(x, y, z);

      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        new THREE.MeshStandardMaterial({ color: vault.accent, emissive: vault.color, emissiveIntensity: 1.0, roughness: 0.15, metalness: 0.45 })
      );
      beacon.position.set(0, 3.45, 0);
      arch.add(beacon);
      this.animatedProps.push({ mesh: beacon, speed: 0.7 + idx * 0.07, baseY: 3.45 });

      this.registerChamber(arch, {
        id: `vault-${vault.key.toLowerCase()}`,
        vaultKey: vault.key,
        floor: "FLOOR 2 · ARCHIVE GALLERY",
        title: `${vault.numeral} · ${vault.label} Vault`,
        description: vault.tagline,
        meta: "Checking archive counts...",
        href: `/HTML/gallery.html?vault=${encodeURIComponent(vault.key)}&view=3d`,
        accent: vault.accent
      });
      f2Group.add(arch);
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
      new THREE.MeshBasicMaterial({ map: makePlacardTexture("F3 · EMPEROR CONTROL", "ROYAL REGISTRY & BROADCASTS", "#f5d061", "#1a050b") })
    );
    f3Banner.position.set(0, 9.65, 2.6);
    f3Group.add(f3Deck, f3GoldTrim, dais1, dais2, throneSeat, throneBack, crownRing, crownSpire, f3Banner);
    this.registerChamber(f3Group, {
      id: "emperor-control",
      floor: "FLOOR 3 · SOVEREIGN SPIRE",
      title: "Emperor's Control Room",
      description: "Promote Commoners up to King, assign Noble Chambers, manage Shrine Cards, and issue voice-over broadcasts.",
      meta: "Emperor Access Only",
      href: "/admin/admin.html",
      accent: "#f5d061"
    });
    this.scene.add(f3Group);
    this.floorGroups.f3 = f3Group;

    // ======================================================================
    // OUTER REALM GROUNDS: COMPOSITE VILLAGE, WAILING FOREST, SHRINE
    // ======================================================================
    const outerGroup = new THREE.Group();

    // 1. Village of the Damned (-14, 0, 10)
    const villageGroup = new THREE.Group();
    villageGroup.position.set(-14, -0.18, 10);
    [[-1.8, 0, 0], [1.9, 1.2, 0.4], [0.1, -2.1, -0.3]].forEach(([hx, hz, rot]) => {
      const cottage = createVillageCottage(stoneTrim, stoneMat, woodMat, crimsonMat, lanternMat);
      cottage.position.set(hx, 0, hz);
      cottage.rotation.y = rot;
      villageGroup.add(cottage);
    });
    const villageSign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 1.1),
      new THREE.MeshBasicMaterial({ map: makePlacardTexture("VILLAGE OF DAMNED", "TRADE · QUESTS · LOOT", "#fbbf24") })
    );
    villageSign.position.set(0, 3.85, 0.8);
    villageGroup.add(villageSign);
    this.registerChamber(villageGroup, {
      id: "village",
      floor: "OUTER REALM · WEST",
      title: "Village of the Damned",
      description: "Speak with Mara the Bone-Merchant and The Ashen Beggar. Trade with rank discounts and earn Soul Tribute.",
      meta: "NPCs · Trading · Quests",
      href: "/HTML/village.html",
      accent: "#fbbf24"
    });

    // 2. Forest of Wailing Souls (+14, 0, 10)
    const forestGroup = new THREE.Group();
    forestGroup.position.set(14, -0.18, 10);
    const leafMat = new THREE.MeshStandardMaterial({ color: "#123b2c", roughness: 0.86, metalness: 0.04 });
    [[-1.9, -0.9, 0.95], [1.8, 0.7, 1.18], [0.2, -2.1, 0.88], [-0.4, 1.9, 1.08]].forEach(([tx, tz, sc]) => {
      const pine = createWailingPine(sc, woodMat, leafMat);
      pine.position.set(tx, 0, tz);
      forestGroup.add(pine);
    });
    const forestSign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 1.1),
      new THREE.MeshBasicMaterial({ map: makePlacardTexture("WAILING FOREST", "HUNT · INVESTIGATE · LOOT", "#34d399") })
    );
    forestSign.position.set(0, 4.4, 0.8);
    forestGroup.add(forestSign);
    this.registerChamber(forestGroup, {
      id: "forest",
      floor: "OUTER REALM · EAST",
      title: "Forest of Wailing Souls",
      description: "Cross paths with The Wailing Huntsman and Hollow Stag-Keeper. Hunt trophies and unlock hidden paths.",
      meta: "Combat · Investigation · Tribute",
      href: "/HTML/blackthorn-forest.html",
      accent: "#34d399"
    });

    // 3. Shrine of the Nether Emperor (0, 0, 16)
    const shrineGroup = new THREE.Group();
    shrineGroup.position.set(0, -0.18, 16);
    const shrineDais1 = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.1, 0.42, 8), stoneTrim);
    shrineDais1.position.y = 0.21;
    const shrineDais2 = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.7, 0.36, 8), goldMat);
    shrineDais2.position.y = 0.6;
    [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]].forEach(([ox, oz]) => {
      const obelisk = makeBox(0.38, 1.85, 0.38, stoneMat);
      obelisk.position.set(ox, 1.25, oz);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.52, 4), goldMat);
      tip.position.set(ox, 2.43, oz);
      tip.rotation.y = Math.PI / 4;
      shrineGroup.add(obelisk, tip);
    });
    const shrineShadow = createContactShadow(2.2, 0.42);
    shrineShadow.position.y = 0.79;
    const rubyCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({ color: "#fb7185", emissive: "#be123c", emissiveIntensity: 1.05, roughness: 0.12, metalness: 0.55 })
    );
    rubyCrystal.position.set(0, 2.1, 0);
    this.animatedProps.push({ mesh: rubyCrystal, speed: 1.1, baseY: 2.1 });
    const shrineSign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 1.1),
      new THREE.MeshBasicMaterial({ map: makePlacardTexture("EMPEROR'S SHRINE", "SACRIFICE FOR <30S CARDS", "#fb7185") })
    );
    shrineSign.position.set(0, 3.9, 0.8);
    shrineGroup.add(shrineDais1, shrineDais2, shrineShadow, rubyCrystal, shrineSign);
    this.registerChamber(shrineGroup, {
      id: "shrine",
      floor: "OUTER REALM · SOUTH",
      title: "Shrine of the Nether Emperor",
      description: "Sacrifice earned Soul Tribute at the altar to claim rare Shrine Gallery Cards for <30s video downloads.",
      meta: "Sacrifice · Under-30s Video Cards",
      href: "/HTML/sealed-shrine.html",
      accent: "#fb7185"
    });

    outerGroup.add(villageGroup, forestGroup, shrineGroup);
    this.scene.add(outerGroup);
    this.floorGroups.outer = outerGroup;
  }

  focusFloor(floorKey) {
    const key = FLOOR_PRESETS[floorKey] ? floorKey : "all";
    this.activeFloor = key;
    this.viewport.dataset.floor = key;

    document.querySelectorAll(".floor-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.floor === key);
    });

    Object.entries(this.floorGroups).forEach(([gKey, group]) => {
      let show = true;
      if (key === "b1" && (gKey === "f1" || gKey === "f2" || gKey === "f3")) show = false;
      if (key === "f1" && (gKey === "f2" || gKey === "f3")) show = false;
      if (key === "f2" && gKey === "f3") show = false;
      group.visible = show;
    });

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
      this.openRoyalScroll();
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
    if (meta.action === "scroll") {
      enterBtn.textContent = "UNROLL ROYAL SCROLL";
      enterBtn.href = "#royal-scroll-drawer";
    } else {
      enterBtn.textContent = "ENTER CHAMBER";
      enterBtn.href = meta.href;
    }
    card.style.borderColor = meta.accent || "#d4af37";
    card.hidden = false;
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
          empty.textContent = "No bound souls recorded on the Royal Scroll yet.";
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
            sub.textContent = `${entry.rank}${entry.title ? " · " + entry.title : ""} · ${entry.chamber}`;
            left.append(name, sub);
            const score = document.createElement("span");
            score.className = "scroll-leader-score";
            score.textContent = `⚡ ${entry.soulTribute}`;
            row.append(left, score);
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
    document.getElementById("chamber-card-close")?.addEventListener("click", () => {
      document.getElementById("chamber-preview-card").hidden = true;
    });

    document.getElementById("chamber-card-enter")?.addEventListener("click", (e) => {
      if (this.selectedChamber?.action === "scroll") {
        e.preventDefault();
        this.openRoyalScroll();
      }
    });

    const hoverTip = document.getElementById("castle-hover-tip");
    let downPos = { x: 0, y: 0 };

    const updateRay = (clientX, clientY) => {
      const rect = this.canvas.getBoundingClientRect();
      _scratchPointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _scratchPointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _scratchRaycaster.setFromCamera(_scratchPointer, this.camera);
      const visibleTargets = this.interactiveTargets.filter((obj) => {
        let cur = obj;
        while (cur) {
          if (cur.visible === false) return false;
          cur = cur.parent;
        }
        return true;
      });
      return _scratchRaycaster.intersectObjects(visibleTargets, false);
    };

    this.canvas.addEventListener("pointerdown", (e) => {
      downPos = { x: e.clientX, y: e.clientY };
    });

    this.canvas.addEventListener("pointermove", (e) => {
      const hits = updateRay(e.clientX, e.clientY);
      const hitMeta = hits[0]?.object?.userData?.chamberMeta;
      if (hitMeta && hoverTip) {
        hoverTip.textContent = `${hitMeta.floor} · ${hitMeta.title}`;
        hoverTip.style.left = `${Math.min(window.innerWidth - 220, e.clientX + 14)}px`;
        hoverTip.style.top = `${Math.max(54, e.clientY - 34)}px`;
        hoverTip.hidden = false;
        this.canvas.style.cursor = "pointer";
      } else if (hoverTip) {
        hoverTip.hidden = true;
        this.canvas.style.cursor = "grab";
      }
    });

    this.canvas.addEventListener("pointerup", (e) => {
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist > 6) return;
      const hits = updateRay(e.clientX, e.clientY);
      const hitMeta = hits[0]?.object?.userData?.chamberMeta;
      if (hitMeta) this.openPreview(hitMeta);
    });

    window.addEventListener("keydown", (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      if (e.key === "0") this.focusFloor("all");
      if (e.key === "1") this.focusFloor("f1");
      if (e.key === "2") this.focusFloor("f2");
      if (e.key === "3") this.focusFloor("f3");
      if (e.key === "b" || e.key === "B") this.focusFloor("b1");
      if (e.key === "o" || e.key === "O") this.focusFloor("outer");
    });

    this.focusFloor("f1");
  }

  async initEntranceGate() {
    const gate = document.getElementById("castle-entrance-gate");
    if (!gate) return;

    const params = new URLSearchParams(window.location.search);
    if (params.get("autostart") === "1") {
      gate.hidden = true;
      this.viewport.dataset.bound = "true";
      this.focusFloor(this.activeFloor);
      return;
    }

    try {
      const res = await fetch("/api/members", { credentials: "same-origin", cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.authenticated && data.member) {
          gate.hidden = true;
          this.viewport.dataset.bound = "true";
          this.focusFloor(this.activeFloor);
          return;
        }
      }
    } catch {}

    gate.hidden = false;
    this.viewport.dataset.bound = "false";

    const nameInput = document.getElementById("name-input");
    const recInput = document.getElementById("recovery-key-input");
    const submitBtn = document.getElementById("submit-name-btn");
    const toggleBtn = document.getElementById("toggle-recovery-mode");
    const statusEl = document.getElementById("account-status");
    const titleEl = document.getElementById("account-modal-title");
    const recPanel = document.getElementById("recovery-key-panel");
    const recDisplay = document.getElementById("recovery-key-display");
    const copyBtn = document.getElementById("copy-recovery-key");
    const finishBtn = document.getElementById("finish-account-setup");
    const guestBtn = document.getElementById("enter-as-guest-btn");
    let restoreMode = false;

    const syncMode = (isRestore) => {
      restoreMode = isRestore;
      if (titleEl) titleEl.textContent = isRestore ? "RESTORE EXISTING SIGNET" : "THE CASTLE GATE";
      if (recInput) recInput.hidden = !isRestore;
      if (submitBtn) submitBtn.textContent = isRestore ? "ENTER WITH KEY" : "BIND SOUL & ENTER CASTLE";
      if (toggleBtn) toggleBtn.textContent = isRestore ? "BIND A NEW SIGNET" : "RESTORE AN EXISTING SIGNET";
      if (statusEl) statusEl.textContent = "";
    };

    toggleBtn?.addEventListener("click", () => syncMode(!restoreMode));

    guestBtn?.addEventListener("click", () => {
      gate.hidden = true;
      this.viewport.dataset.bound = "guest";
      this.focusFloor("f1");
    });

    submitBtn?.addEventListener("click", async () => {
      const signet = nameInput?.value.trim() || "";
      const recoveryKey = recInput?.value.trim() || "";
      if (!signet) {
        if (statusEl) statusEl.textContent = "Speak a signet of 1–100 characters to enter.";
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
            ...(restoreMode ? { recoveryKey } : {})
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          if (!restoreMode && res.status === 409) syncMode(true);
          throw new Error(data.error || "The gate remained shut.");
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
          if (statusEl) statusEl.textContent = "Save your private recovery key, then cross the threshold.";
        } else {
          gate.hidden = true;
          this.viewport.dataset.bound = "true";
          this.focusFloor("f1");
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

    for (const prop of this.animatedProps) {
      prop.mesh.rotation.y += 0.72 * dt * prop.speed;
      prop.mesh.position.y = prop.baseY + Math.sin(t * 1.6 * prop.speed) * 0.08;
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

    this.firstPerson?.update(dt);
    this.renderer.render(this.scene, this.camera);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  window.__NETHER_CASTLE_3D__ = new InteractiveCastleWorld();
});
