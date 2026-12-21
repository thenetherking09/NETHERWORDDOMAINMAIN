"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { Sparkles } from "@react-three/drei";
import * as THREE from "three";

export interface MovementVector {
  x: number;
  z: number;
}

type NavigationMode = "KEYBOARD" | "CLICK_TO_MOVE" | "TOUCH" | "ADAPTIVE";
type LightingProfile = "MOONLIT" | "TORCHLIT" | "CANDLELIT" | "IMPERIAL" | "CUSTOM";
type WeatherProfile = "CLEAR" | "MIST" | "FOG" | "RAIN";
type TimeOfDay = "DAWN" | "DAY" | "DUSK" | "NIGHT";

interface SceneProps {
  floor: string;
  movement: MovementVector;
  navigationMode: NavigationMode;
  reducedMotion: boolean;
  lightingProfile: LightingProfile;
  galleryPrimaryAccent?: string;
  gallerySecondaryAccent?: string;
  isHallOfFame?: boolean;
  weatherProfile: WeatherProfile;
  timeOfDay: TimeOfDay;
  fogDensity: number;
}


function useCastleStoneTexture() {
  return useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) return null;

    context.fillStyle = "#77716a";
    context.fillRect(0, 0, 512, 512);
    const image = context.getImageData(0, 0, 512, 512);
    for (let i = 0; i < image.data.length; i += 4) {
      const noise = Math.sin(i * 0.013 + Math.floor(i / 2048) * 0.71) * Math.cos(i * 0.0031);
      const grain = noise * 17;
      image.data[i] = Math.max(0, Math.min(255, 119 + grain));
      image.data[i + 1] = Math.max(0, Math.min(255, 113 + grain));
      image.data[i + 2] = Math.max(0, Math.min(255, 105 + grain));
      image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    context.strokeStyle = "rgba(25,22,20,.62)";
    context.lineWidth = 3;
    for (let row = 0; row < 8; row++) {
      const y = row * 64 + 1;
      context.beginPath(); context.moveTo(0, y); context.lineTo(512, y); context.stroke();
      const offset = row % 2 ? 0 : 32;
      for (let x = offset; x < 512; x += 128) {
        context.beginPath(); context.moveTo(x, y); context.lineTo(x, y + 64); context.stroke();
      }
    }
    context.strokeStyle = "rgba(205,195,179,.13)";
    context.lineWidth = 1;
    for (let row = 0; row < 8; row++) {
      context.beginPath(); context.moveTo(0, row * 64 + 4); context.lineTo(512, row * 64 + 4); context.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 2);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }, []);
}

function Pillar({ x, z, stone }: { x: number; z: number; stone: THREE.Texture | null }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 2.85, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.48, 0.68, 5.7, 24]} />
        <meshStandardMaterial map={stone} color="#aaa39a" roughness={0.96} metalness={0.02} />
      </mesh>
      <mesh position={[0, 5.75, 0]} castShadow>
        <boxGeometry args={[1.5, 0.32, 1.5]} />
        <meshStandardMaterial map={stone} color="#91877c" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.18, 0]} castShadow>
        <boxGeometry args={[1.55, 0.36, 1.55]} />
        <meshStandardMaterial map={stone} color="#756d65" roughness={0.98} />
      </mesh>
      <mesh position={[0, 0.43, 0]} castShadow>
        <cylinderGeometry args={[0.72, 0.72, 0.18, 12]} />
        <meshStandardMaterial color="#51463d" roughness={0.8} metalness={0.18} />
      </mesh>
    </group>
  );
}

function Torch({
  x,
  z,
  accent,
  reducedMotion,
  intensity,
}: {
  x: number;
  z: number;
  accent: string;
  reducedMotion: boolean;
  intensity: number;
}) {
  const lightRef = useRef<THREE.PointLight>(null);
  const flameRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const time = clock.getElapsedTime();
    if (lightRef.current) {
      lightRef.current.intensity = 1.25 + Math.sin(time * 8 + x) * 0.16 + Math.sin(time * 13) * 0.08;
    }
    if (flameRef.current) {
      flameRef.current.scale.y = 0.9 + Math.sin(time * 11 + z) * 0.12;
    }
  });

  return (
    <group position={[x, 2.55, z]}>
      <mesh position={[0, -0.48, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.12, 0.85, 8]} />
        <meshStandardMaterial color="#29201b" metalness={0.65} roughness={0.55} />
      </mesh>
      <mesh ref={flameRef} position={[0, 0.08, 0]}>
        <coneGeometry args={[0.13, 0.48, 7]} />
        <meshBasicMaterial color={accent} />
      </mesh>
      <pointLight ref={lightRef} position={[0, 0.25, 0.12]} color={accent} intensity={intensity} distance={7} decay={2} />
    </group>
  );
}

function Architecture({
  floor,
  reducedMotion,
  lightingProfile,
  torchIntensity,
  galleryPrimaryAccent,
  gallerySecondaryAccent,
  isHallOfFame,
}: {
  floor: string;
  reducedMotion: boolean;
  lightingProfile: LightingProfile;
  torchIntensity: number;
  galleryPrimaryAccent?: string;
  gallerySecondaryAccent?: string;
  isHallOfFame?: boolean;
}) {
  const accent =
    galleryPrimaryAccent ??
    (lightingProfile === "IMPERIAL" || floor === "THIRD" ? "#e2b96e" :
    floor === "SECOND" ? "#b39ad5" :
    floor === "BASEMENT" ? "#8b9aa6" :
    "#d89a55");
  const windowAccent = gallerySecondaryAccent ?? (floor === "THIRD" ? "#6b5837" : "#303b4b");
  const stone = useCastleStoneTexture();

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.08, 0]} receiveShadow>
        <planeGeometry args={[18, 30]} />
        <meshStandardMaterial map={stone} color="#aaa39a" roughness={0.97} metalness={0.01} />
      </mesh>

      {Array.from({ length: 13 }).map((_, index) => (
        <mesh key={`floor-line-${index}`} position={[0, -0.065, -13.5 + index * 2.25]}>
          <boxGeometry args={[17.8, 0.018, 0.018]} />
          <meshStandardMaterial color="#55483b" roughness={1} />
        </mesh>
      ))}
      {Array.from({ length: 9 }).map((_, index) => (
        <mesh key={`floor-cross-${index}`} position={[-8 + index * 2, -0.065, 0]}>
          <boxGeometry args={[0.018, 0.018, 29.5]} />
          <meshStandardMaterial color="#51463d" roughness={1} />
        </mesh>
      ))}

      <mesh position={[0, 3, -15]} receiveShadow>
        <boxGeometry args={[18, 6.4, 0.55]} />
        <meshStandardMaterial map={stone} color="#999187" roughness={0.98} />
      </mesh>
      <mesh position={[-9, 3, 0]} receiveShadow>
        <boxGeometry args={[0.55, 6.4, 30]} />
        <meshStandardMaterial map={stone} color="#999187" roughness={0.98} />
      </mesh>
      <mesh position={[9, 3, 0]} receiveShadow>
        <boxGeometry args={[0.55, 6.4, 30]} />
        <meshStandardMaterial color="#171619" roughness={0.95} />
      </mesh>
      <mesh position={[0, 6.25, 0]}>
        <boxGeometry args={[18, 0.5, 30]} />
        <meshStandardMaterial map={stone} color="#77716b" roughness={0.98} />
      </mesh>

      {[-7, -2.5, 2.5, 7].flatMap((x) =>
        [-10.5, -3.5, 3.5, 10.5].map((z) => (
          <Pillar key={`pillar-${x}-${z}`} x={x} z={z} stone={stone} />
        )),
      )}

      {/* A pointed central arch and the heavy inner door. */}
      <mesh position={[0, 3.15, -14.55]} rotation={[0, 0, 0]}>
        <torusGeometry args={[2.35, 0.24, 14, 48, Math.PI]} />
        <meshStandardMaterial map={stone} color="#b1a697" roughness={0.93} metalness={0.02} />
      </mesh>
      <mesh position={[0, 1.65, -14.5]} castShadow>
        <boxGeometry args={[3.9, 3.3, 0.34]} />
        <meshStandardMaterial color="#100d0e" roughness={0.82} metalness={0.28} />
      </mesh>
      {[-1.25, -0.65, 0, 0.65, 1.25].map((x) => (
        <mesh key={`door-rivet-${x}`} position={[x, 1.6, -14.29]}>
          <sphereGeometry args={[0.055, 8, 8]} />
          <meshStandardMaterial color="#a48a5d" metalness={0.8} roughness={0.35} />
        </mesh>
      ))}
      <mesh position={[0, 1.65, -14.28]}>
        <boxGeometry args={[0.12, 3.1, 0.08]} />
        <meshStandardMaterial color="#65543e" metalness={0.8} roughness={0.4} />
      </mesh>

      {/* Repeating stone vault ribs create a high Gothic ceiling rhythm. */}
      {[-10.5, -5.25, 0, 5.25, 10.5].map((z) => (
        <group key={"vault-rib-" + z} position={[0, 5.78, z]}>
          <mesh position={[-4.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <torusGeometry args={[4.5, 0.13, 10, 32, Math.PI]} />
            <meshStandardMaterial map={stone} color="#716960" roughness={0.98} />
          </mesh>
          <mesh position={[4.5, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
            <torusGeometry args={[4.5, 0.13, 10, 32, Math.PI]} />
            <meshStandardMaterial map={stone} color="#716960" roughness={0.98} />
          </mesh>
        </group>
      ))}

      {/* Tall, restrained stained-glass panels. */}
      {[-5.1, 5.1].map((x) => (
        <group key={`window-${x}`} position={[x, 3.4, -14.58]}>
          <mesh>
            <boxGeometry args={[1.45, 3.2, 0.08]} />
            <meshStandardMaterial color={windowAccent} emissive={windowAccent} emissiveIntensity={gallerySecondaryAccent ? 0.12 : 0.55} roughness={0.5} />
          </mesh>
          <mesh position={[0, 0, 0.06]}>
            <boxGeometry args={[0.055, 3.25, 0.06]} />
            <meshStandardMaterial color="#8a7654" metalness={0.75} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.06]}>
            <boxGeometry args={[1.5, 0.055, 0.06]} />
            <meshStandardMaterial color="#8a7654" metalness={0.75} roughness={0.4} />
          </mesh>
        </group>
      ))}

      {/* Banners, ironwork and the suspended chandelier. */}
      {[-4.1, 4.1].map((x) => (
        <group key={`banner-${x}`} position={[x, 4.45, -13.8]}>
          <mesh>
            <planeGeometry args={[1.25, 2.25]} />
            <meshStandardMaterial color={galleryPrimaryAccent ?? (floor === "THIRD" ? "#5a4325" : "#431b22")} roughness={0.95} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 1.17, 0]}>
            <boxGeometry args={[1.38, 0.09, 0.09]} />
            <meshStandardMaterial color="#9a7c4e" metalness={0.65} roughness={0.42} />
          </mesh>
        </group>
      ))}
      <group position={[0, 5.55, -1.5]}>
        <mesh>
          <cylinderGeometry args={[0.045, 0.045, 1.3, 8]} />
          <meshStandardMaterial color="#6e5a3c" metalness={0.75} roughness={0.4} />
        </mesh>
        <mesh position={[0, -0.72, 0]}>
          <torusGeometry args={[1.1, 0.055, 8, 24]} />
          <meshStandardMaterial color="#796342" metalness={0.8} roughness={0.4} />
        </mesh>
        {Array.from({ length: 8 }).map((_, index) => {
          const angle = (index / 8) * Math.PI * 2;
          return (
            <group key={index} position={[Math.cos(angle) * 1.1, -0.72, Math.sin(angle) * 1.1]}>
              <mesh position={[0, -0.18, 0]}>
                <cylinderGeometry args={[0.035, 0.035, 0.35, 6]} />
                <meshStandardMaterial color="#6e5a3c" metalness={0.7} roughness={0.45} />
              </mesh>
              <mesh position={[0, -0.35, 0]}>
                <coneGeometry args={[0.07, 0.22, 6]} />
                <meshBasicMaterial color={accent} />
              </mesh>
            </group>
          );
        })}
      </group>

      {isHallOfFame ? (
        <group>
          {[-5.2, 0, 5.2].map((x) => (
            <group key={`hall-pedestal-${x}`} position={[x, 0, -5.5]}>
              <mesh position={[0, 0.42, 0]} castShadow>
                <boxGeometry args={[1.45, 0.84, 1.15]} />
                <meshStandardMaterial color="#30271d" roughness={0.76} />
              </mesh>
              <mesh position={[0, 0.88, 0]}>
                <boxGeometry args={[1.58, 0.12, 1.28]} />
                <meshStandardMaterial color="#b99a60" metalness={0.62} roughness={0.4} />
              </mesh>
              <mesh position={[0, 1.38, 0]}>
                <boxGeometry args={[0.82, 0.82, 0.72]} />
                <meshStandardMaterial color="#d9c9a5" roughness={0.68} />
              </mesh>
              <mesh position={[0, 1.9, 0]}>
                <sphereGeometry args={[0.32, 12, 12]} />
                <meshStandardMaterial color="#b99a60" metalness={0.55} roughness={0.42} />
              </mesh>
            </group>
          ))}
        </group>
      ) : null}
      <Torch x={-5.7} z={-4.4} accent={accent} reducedMotion={reducedMotion} intensity={torchIntensity} />
      <Torch x={5.7} z={-4.4} accent={accent} reducedMotion={reducedMotion} intensity={torchIntensity} />
      <Torch x={-5.7} z={5.5} accent={accent} reducedMotion={reducedMotion} intensity={torchIntensity} />
      <Torch x={5.7} z={5.5} accent={accent} reducedMotion={reducedMotion} intensity={torchIntensity} />

      {!reducedMotion ? (
        <Sparkles
          count={36}
          scale={[14, 5, 24]}
          size={1.1}
          speed={0.12}
          opacity={0.22}
          color={accent}
          position={[0, 2.7, -1]}
        />
      ) : null}
    </group>
  );
}

const PILLAR_BLOCKERS = [-7, 7].flatMap((x) =>
  [-10.5, -3.5, 3.5, 10.5].map((z) => ({ x, z })),
);

function isBlocked(x: number, z: number): boolean {
  if (x < -8.05 || x > 8.05 || z < -13.4 || z > 13.4) return true;
  return PILLAR_BLOCKERS.some(
    (pillar) => Math.hypot(x - pillar.x, z - pillar.z) < 0.98,
  );
}

function PlayerController({
  movement,
  navigationMode,
  reducedMotion,
}: {
  movement: MovementVector;
  navigationMode: NavigationMode;
  reducedMotion: boolean;
}) {
  const playerRef = useRef<THREE.Group>(null);
  const targetRef = useRef<THREE.Vector3 | null>(null);
  const keysRef = useRef(new Set<string>());
  const directionRef = useRef(new THREE.Vector3());
  const cameraGoalRef = useRef(new THREE.Vector3());
  const nextPositionRef = useRef(new THREE.Vector3());

  useEffect(() => {
    if (navigationMode !== "KEYBOARD" && navigationMode !== "ADAPTIVE") {
      keysRef.current.clear();
      return;
    }

    const supportedKeys = new Set([
      "w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright",
    ]);

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (!supportedKeys.has(key)) return;
      event.preventDefault();
      keysRef.current.add(key);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      keysRef.current.delete(event.key.toLowerCase());
    };
    const onBlur = () => keysRef.current.clear();

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [navigationMode]);

  const moveToPoint = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    targetRef.current = new THREE.Vector3(
      THREE.MathUtils.clamp(event.point.x, -7.9, 7.9),
      0,
      THREE.MathUtils.clamp(event.point.z, -13.2, 13.2),
    );
  };

  useFrame(({ camera }, delta) => {
    const player = playerRef.current;
    if (!player) return;

    const keys = keysRef.current;
    const keyboardX =
      Number(keys.has("d") || keys.has("arrowright")) -
      Number(keys.has("a") || keys.has("arrowleft"));
    const keyboardZ =
      Number(keys.has("s") || keys.has("arrowdown")) -
      Number(keys.has("w") || keys.has("arrowup"));

    const direction = directionRef.current.set(
      movement.x + keyboardX,
      0,
      movement.z + keyboardZ,
    );

    if (direction.lengthSq() > 0.001) {
      targetRef.current = null;
      direction.normalize();
      const step = Math.min(delta, 0.05) * 3.4;
      const next = nextPositionRef.current.copy(player.position).addScaledVector(direction, step);
      if (!isBlocked(next.x, next.z)) {
        player.position.copy(next);
      } else {
        const nextX = player.position.x + direction.x * step;
        const nextZ = player.position.z + direction.z * step;
        if (!isBlocked(nextX, player.position.z)) player.position.x = nextX;
        if (!isBlocked(player.position.x, nextZ)) player.position.z = nextZ;
      }
    } else if (targetRef.current) {
      direction.copy(targetRef.current).sub(player.position);
      direction.y = 0;
      const distance = direction.length();
      if (distance < 0.16) {
        targetRef.current = null;
      } else {
        direction.normalize();
        const step = Math.min(delta, 0.05) * 3.4;
        const next = nextPositionRef.current.copy(player.position).addScaledVector(direction, step);
        if (!isBlocked(next.x, next.z)) {
          player.position.copy(next);
        } else {
          targetRef.current = null;
        }
      }
    }

    if (direction.lengthSq() > 0.001) {
      player.rotation.y = Math.atan2(direction.x, direction.z);
    }

    cameraGoalRef.current.set(
      player.position.x,
      player.position.y + 1.68,
      player.position.z + 0.08,
    );
    if (reducedMotion) {
      camera.position.copy(cameraGoalRef.current);
    } else {
      camera.position.lerp(
        cameraGoalRef.current,
        1 - Math.exp(-Math.min(delta, 0.05) * 3.8),
      );
    }
    camera.lookAt(
      player.position.x,
      player.position.y + 1.05,
      player.position.z - 0.6,
    );
  });

  return (
    <>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.035, 0]}
        onPointerDown={navigationMode === "KEYBOARD" ? undefined : moveToPoint}
      >
        <planeGeometry args={[17.5, 29.5]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <group ref={playerRef} position={[0, 0, 8]}>
        <pointLight position={[0.18, 1.25, -0.25]} color="#bd9860" intensity={0.18} distance={3.2} />
      </group>
    </>
  );
}

export function Scene3D({
  floor,
  movement,
  navigationMode,
  reducedMotion,
  lightingProfile,
  galleryPrimaryAccent,
  gallerySecondaryAccent,
  isHallOfFame,
  weatherProfile,
  timeOfDay,
  fogDensity,
}: SceneProps) {
  const lighting = {
    MOONLIT: { ambient: 0.42, torch: 0.72, key: "#aabbd4", keyIntensity: 0.72 },
    TORCHLIT: { ambient: 0.34, torch: 1.4, key: "#987a5b", keyIntensity: 0.28 },
    CANDLELIT: { ambient: 0.28, torch: 0.86, key: "#b99b70", keyIntensity: 0.22 },
    IMPERIAL: { ambient: 0.58, torch: 1.35, key: "#e2c58e", keyIntensity: 0.95 },
    CUSTOM: { ambient: 0.48, torch: 1, key: "#aab5c4", keyIntensity: 0.58 },
  }[lightingProfile];

  const time = {
    DAWN: { background: "#17131a", keyScale: 0.82 },
    DAY: { background: "#1b1a1d", keyScale: 1.16 },
    DUSK: { background: "#171117", keyScale: 0.76 },
    NIGHT: { background: "#09090d", keyScale: 0.68 },
  }[timeOfDay];

  const weatherBoost = { CLEAR: 0, MIST: 0.12, FOG: 0.26, RAIN: 0.08 }[weatherProfile];
  const effectiveFog = Math.min(0.95, Math.max(0, fogDensity + weatherBoost));
  const fogNear = 6 + (1 - effectiveFog) * 7;
  const fogFar = 18 + (1 - effectiveFog) * 25;

  return (
    <Canvas
      camera={{ position: [0, 3, 14], fov: 56, near: 0.1, far: 70 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
    >
      <color attach="background" args={[time.background]} />
      <fog attach="fog" args={[time.background, fogNear, fogFar]} />
      <ambientLight intensity={lighting.ambient} color={lightingProfile === "TORCHLIT" ? "#c59a69" : "#aaa6a0"} />
      <hemisphereLight args={["#9aa4b1", "#211915", lighting.ambient * 0.7]} />
      <directionalLight
        position={[-5, 10, 6]}
        intensity={lighting.keyIntensity * time.keyScale}
        color={lighting.key}
      />
      <pointLight position={[0, 5.5, -7]} intensity={lighting.ambient * 0.8} color={lightingProfile === "IMPERIAL" ? "#d8b878" : "#c4b49a"} distance={18} />
      <Architecture
        floor={floor}
        reducedMotion={reducedMotion}
        lightingProfile={lightingProfile}
        torchIntensity={lighting.torch}
        galleryPrimaryAccent={galleryPrimaryAccent}
        gallerySecondaryAccent={gallerySecondaryAccent}
        isHallOfFame={isHallOfFame}
      />
      {!reducedMotion && weatherProfile === "MIST" ? (
        <Sparkles count={42} scale={[16, 4, 28]} size={2.2} speed={0.035} opacity={0.11} color="#aeb8c5" position={[0, 1.8, -1]} />
      ) : null}
      {!reducedMotion && weatherProfile === "FOG" ? (
        <Sparkles count={64} scale={[16, 4, 28]} size={2.8} speed={0.025} opacity={0.16} color="#aeb8c5" position={[0, 1.7, -1]} />
      ) : null}
      {!reducedMotion && weatherProfile === "RAIN" ? (
        <Sparkles count={90} scale={[16, 5, 28]} size={0.45} speed={0.8} opacity={0.16} color="#9fb2ca" position={[0, 3, -1]} />
      ) : null}
      <PlayerController
        movement={movement}
        navigationMode={navigationMode}
        reducedMotion={reducedMotion}
      />
    </Canvas>
  );
}
