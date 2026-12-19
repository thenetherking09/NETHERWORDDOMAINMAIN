/**
 * First-person movement and interaction controller for Netherworld Castle.
 *
 * Approved controls only:
 *   W / A / S / D  walk
 *   Mouse          look around (while pointer-locked)
 *   E              interact with the object in the centre of view
 *   Shift          walk faster
 *   Escape         close an interaction or pause
 *   F              toggle the carried lantern
 */
import * as THREE from "three";

export class FirstPersonCastleController {
  constructor({
    camera,
    canvas,
    getTargets,
    onInteract,
    onPause = () => {},
    onCloseInteraction = () => {},
    onTargetChange = () => {},
    onToggleLantern = () => {},
    canMoveTo = () => true,
    getGroundHeight = () => 0,
    eyeHeight = 1.7,
    walkSpeed = 3.1,
    runSpeed = 5.0,
    interactionDistance = 3.2,
    sensitivity = 0.0021
  }) {
    if (!camera || !canvas) {
      throw new Error("FirstPersonCastleController requires a camera and canvas.");
    }

    this.camera = camera;
    this.canvas = canvas;
    this.getTargets = typeof getTargets === "function" ? getTargets : () => [];
    this.onInteract = typeof onInteract === "function" ? onInteract : () => {};
    this.onPause = onPause;
    this.onCloseInteraction = onCloseInteraction;
    this.onTargetChange = onTargetChange;
    this.onToggleLantern = onToggleLantern;
    this.currentTarget = null;
    this.canMoveTo = canMoveTo;
    this.getGroundHeight = typeof getGroundHeight === "function" ? getGroundHeight : () => 0;
    this.eyeHeight = eyeHeight;
    this.walkSpeed = walkSpeed;
    this.runSpeed = runSpeed;
    this.interactionDistance = interactionDistance;
    this.sensitivity = sensitivity;

    this.keys = new Set();
    this.raycaster = new THREE.Raycaster();
    this.direction = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.nextPosition = new THREE.Vector3();
    this.pitch = 0;
    this.isPaused = false;
    this.isDisposed = false;
    this.lastInteraction = null;

    this.camera.rotation.order = "YXZ";
    this.camera.position.y = this.eyeHeight;

    this.handleCanvasClick = () => this.requestPointerLock();
    this.handleMouseMove = (event) => this.onMouseMove(event);
    this.handleKeyDown = (event) => this.onKeyDown(event);
    this.handleKeyUp = (event) => this.onKeyUp(event);
    this.handlePointerLockChange = () => this.onPointerLockChange();
    this.handleBlur = () => this.keys.clear();

    this.canvas.addEventListener("click", this.handleCanvasClick);
    document.addEventListener("mousemove", this.handleMouseMove);
    document.addEventListener("keydown", this.handleKeyDown);
    document.addEventListener("keyup", this.handleKeyUp);
    document.addEventListener("pointerlockchange", this.handlePointerLockChange);
    window.addEventListener("blur", this.handleBlur);

    this.canvas.dataset.controlMode = "first-person";
  }

  get isLocked() {
    return document.pointerLockElement === this.canvas;
  }

  requestPointerLock() {
    if (this.isDisposed || this.isPaused || this.isLocked) return;
    this.canvas.requestPointerLock?.();
  }

  onPointerLockChange() {
    const locked = this.isLocked;
    this.canvas.dataset.pointerLocked = String(locked);
    if (!locked) this.keys.clear();
  }

  onMouseMove(event) {
    if (!this.isLocked || this.isPaused) return;
    this.camera.rotation.y -= event.movementX * this.sensitivity;
    this.pitch -= event.movementY * this.sensitivity;
    this.pitch = Math.max(-Math.PI / 2 + 0.04, Math.min(Math.PI / 2 - 0.04, this.pitch));
    this.camera.rotation.x = this.pitch;
    this.updateTarget();
  }

  onKeyDown(event) {
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;

    if (event.key === "Escape") {
      event.preventDefault();
      if (this.lastInteraction) {
        this.lastInteraction = null;
        this.onCloseInteraction();
      } else {
        this.isPaused = !this.isPaused;
        if (this.isPaused && this.isLocked) document.exitPointerLock?.();
        this.onPause(this.isPaused);
      }
      return;
    }

    const key = event.key.toLowerCase();
    if (["w", "a", "s", "d", "shift"].includes(key)) {
      event.preventDefault();
      this.keys.add(key);
      return;
    }

    if (key === "f" && !event.repeat && !this.isPaused) {
      event.preventDefault();
      this.onToggleLantern();
      return;
    }

    if (key === "e" && !event.repeat && !this.isPaused) {
      event.preventDefault();
      this.interact();
    }
  }

  onKeyUp(event) {
    this.keys.delete(event.key.toLowerCase());
  }

  update(deltaSeconds) {
    if (this.isDisposed || this.isPaused || !this.isLocked) return;

    const dt = Math.min(Math.max(deltaSeconds || 0, 0), 0.05);
    if (dt === 0) return;

    this.forward.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.forward.y = 0;
    if (this.forward.lengthSq() > 0) this.forward.normalize();

    this.right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.right.y = 0;
    if (this.right.lengthSq() > 0) this.right.normalize();

    this.direction.set(0, 0, 0);
    if (this.keys.has("w")) this.direction.add(this.forward);
    if (this.keys.has("s")) this.direction.sub(this.forward);
    if (this.keys.has("d")) this.direction.add(this.right);
    if (this.keys.has("a")) this.direction.sub(this.right);

    if (this.direction.lengthSq() === 0) { this.updateTarget(); return; }
    this.direction.normalize();

    const speed = this.keys.has("shift") ? this.runSpeed : this.walkSpeed;
    this.nextPosition.copy(this.camera.position).addScaledVector(this.direction, speed * dt);
    this.nextPosition.y = this.getGroundHeight(this.nextPosition.x, this.nextPosition.z, this.camera.position.y) + this.eyeHeight;

    if (this.canMoveTo(this.nextPosition, this.camera.position)) {
      this.camera.position.copy(this.nextPosition);
    }
    this.updateTarget();
  }

  updateTarget() {
    if (!this.isLocked || this.isPaused) return this.setTarget(null);
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const targets = (this.getTargets() || []).filter((target) => {
      let current = target;
      while (current) {
        if (current.visible === false) return false;
        current = current.parent;
      }
      return true;
    });
    const hit = this.raycaster.intersectObjects(targets, true)
      .find((item) => item.distance <= this.interactionDistance);
    let object = hit?.object || null;
    let meta = null;
    while (object && !meta) {
      meta = object.userData?.interactionMeta || object.userData?.chamberMeta || null;
      object = object.parent;
    }
    this.setTarget(meta ? { meta, distance: hit.distance } : null);
  }

  setTarget(target) {
    const nextId = target?.meta?.id || null;
    const currentId = this.currentTarget?.meta?.id || null;
    if (nextId === currentId) return;
    this.currentTarget = target;
    this.onTargetChange(target);
  }

  interact() {
    if (!this.isLocked) {
      this.requestPointerLock();
      return;
    }

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const targets = (this.getTargets() || []).filter((target) => {
      let current = target;
      while (current) {
        if (current.visible === false) return false;
        current = current.parent;
      }
      return true;
    });

    const hit = this.raycaster.intersectObjects(targets, true)
      .find((item) => item.distance <= this.interactionDistance);
    if (!hit) return;

    let object = hit.object;
    let meta = null;
    while (object && !meta) {
      meta = object.userData?.interactionMeta || object.userData?.chamberMeta || null;
      object = object.parent;
    }
    if (!meta) return;

    this.lastInteraction = meta;
    this.onInteract(meta, hit);
  }

  closeInteraction() {
    this.lastInteraction = null;
    this.onCloseInteraction();
  }

  resume() {
    this.isPaused = false;
    this.onPause(false);
    this.requestPointerLock();
  }

  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.keys.clear();
    this.canvas.removeEventListener("click", this.handleCanvasClick);
    document.removeEventListener("mousemove", this.handleMouseMove);
    document.removeEventListener("keydown", this.handleKeyDown);
    document.removeEventListener("keyup", this.handleKeyUp);
    document.removeEventListener("pointerlockchange", this.handlePointerLockChange);
    window.removeEventListener("blur", this.handleBlur);
  }
}
