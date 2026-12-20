"use client";

import dynamic from "next/dynamic";
import { Component, useState, type ReactNode } from "react";
import type { MovementVector } from "./Scene3D";

const Scene3D = dynamic(
  () => import("./Scene3D").then((module) => module.Scene3D),
  {
    ssr: false,
    loading: () => (
      <div className="room-scene-loading" role="status">
        <span className="loading-rune">N</span>
        <span>Opening the chamber…</span>
      </div>
    ),
  },
);

class SceneErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function SceneFallback({
  roomName,
  description,
}: {
  roomName: string;
  description: string;
}) {
  return (
    <div className="room-scene-fallback">
      <div className="fallback-arch" aria-hidden="true" />
      <div className="fallback-pillars" aria-hidden="true" />
      <div className="fallback-copy">
        <span className="eyebrow">THE CASTLE · SPATIAL VIEW UNAVAILABLE</span>
        <h2>{roomName}</h2>
        <p>{description}</p>
        <span className="panel-status">USE THE REGISTERED DOORWAYS BELOW</span>
      </div>
    </div>
  );
}

export function RoomSceneCanvas({
  roomName,
  floor,
  description,
  navigationMode,
  reducedMotion,
  lightingProfile,
  galleryPrimaryAccent,
  gallerySecondaryAccent,
  isHallOfFame,
  weatherProfile,
  timeOfDay,
  fogDensity,
}: {
  roomName: string;
  floor: string;
  description: string;
  navigationMode: "KEYBOARD" | "CLICK_TO_MOVE" | "TOUCH" | "ADAPTIVE";
  reducedMotion: boolean;
  lightingProfile: "MOONLIT" | "TORCHLIT" | "CANDLELIT" | "IMPERIAL" | "CUSTOM";
  galleryPrimaryAccent?: string;
  gallerySecondaryAccent?: string;
  isHallOfFame?: boolean;
  weatherProfile: "CLEAR" | "MIST" | "FOG" | "RAIN";
  timeOfDay: "DAWN" | "DAY" | "DUSK" | "NIGHT";
  fogDensity: number;
}) {
  const [movement, setMovement] = useState<MovementVector>({ x: 0, z: 0 });
  const stopMovement = () => setMovement({ x: 0, z: 0 });
  const fallback = <SceneFallback roomName={roomName} description={description} />;

  return (
    <section className="room-scene-shell" aria-label={`${roomName} 3D room`}>
      <div className="room-scene-canvas">
        <SceneErrorBoundary fallback={fallback}>
          <Scene3D
            floor={floor}
            movement={movement}
            navigationMode={navigationMode}
            reducedMotion={reducedMotion}
            lightingProfile={lightingProfile}
            galleryPrimaryAccent={galleryPrimaryAccent}
            gallerySecondaryAccent={gallerySecondaryAccent}
            isHallOfFame={isHallOfFame}
            weatherProfile={weatherProfile}
            timeOfDay={timeOfDay}
            fogDensity={fogDensity}
          />
        </SceneErrorBoundary>
      </div>

      <div className="room-scene-overlay">
        <p className="eyebrow">{floor} FLOOR · SPATIAL ROOM</p>
        <h1>{roomName}</h1>
        <p>{description}</p>
        <span className="room-location-id">
          {navigationMode === "KEYBOARD"
            ? "WASD / ARROWS TO WALK"
            : navigationMode === "CLICK_TO_MOVE"
              ? "CLICK OR TAP THE FLOOR TO MOVE"
              : navigationMode === "TOUCH"
                ? "TAP THE FLOOR OR USE TOUCH CONTROLS"
                : "CLICK / TAP TO MOVE · WASD / ARROWS TO WALK"}
        </span>
      </div>

      <div className="room-scene-bottom-note">
        <span>CLICK-TO-MOVE</span>
        <span>KEYBOARD WALK</span>
        <span>TOUCH ADAPTIVE</span>
      </div>

      {navigationMode === "TOUCH" || navigationMode === "ADAPTIVE" ? (
      <div className="mobile-movement-pad" aria-label="Touch movement controls">
        <button
          type="button"
          aria-label="Move forward"
          onPointerDown={() => setMovement({ x: 0, z: -1 })}
          onPointerUp={stopMovement}
          onPointerCancel={stopMovement}
          onPointerLeave={stopMovement}
        >↑</button>
        <div>
          <button
            type="button"
            aria-label="Move left"
            onPointerDown={() => setMovement({ x: -1, z: 0 })}
            onPointerUp={stopMovement}
            onPointerCancel={stopMovement}
            onPointerLeave={stopMovement}
          >←</button>
          <button
            type="button"
            aria-label="Move backward"
            onPointerDown={() => setMovement({ x: 0, z: 1 })}
            onPointerUp={stopMovement}
            onPointerCancel={stopMovement}
            onPointerLeave={stopMovement}
          >↓</button>
          <button
            type="button"
            aria-label="Move right"
            onPointerDown={() => setMovement({ x: 1, z: 0 })}
            onPointerUp={stopMovement}
            onPointerCancel={stopMovement}
            onPointerLeave={stopMovement}
          >→</button>
        </div>
      </div>
      ) : null}
    </section>
  );
}
