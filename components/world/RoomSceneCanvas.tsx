"use client";

import type { CSSProperties } from "react";

type NavigationMode = "KEYBOARD" | "CLICK_TO_MOVE" | "TOUCH" | "ADAPTIVE";
type LightingProfile = "MOONLIT" | "TORCHLIT" | "CANDLELIT" | "IMPERIAL" | "CUSTOM";
type WeatherProfile = "CLEAR" | "MIST" | "FOG" | "RAIN";
type TimeOfDay = "DAWN" | "DAY" | "DUSK" | "NIGHT";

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
  navigationMode: NavigationMode;
  reducedMotion: boolean;
  lightingProfile: LightingProfile;
  galleryPrimaryAccent?: string;
  gallerySecondaryAccent?: string;
  isHallOfFame?: boolean;
  weatherProfile: WeatherProfile;
  timeOfDay: TimeOfDay;
  fogDensity: number;
}) {
  const accent = galleryPrimaryAccent ?? (lightingProfile === "IMPERIAL" || floor === "THIRD" ? "#c5a36a" : "#9b7954");
  const secondary = gallerySecondaryAccent ?? "#303b4b";

  return (
    <section
      className={`room-scene-shell room-scene-static ${isHallOfFame ? "room-scene-hall-of-fame" : ""} ${reducedMotion ? "motion-reduced" : ""}`}
      aria-label={`${roomName} illustrated castle environment`}
      data-navigation={navigationMode.toLowerCase()}
      data-weather={weatherProfile.toLowerCase()}
      data-time={timeOfDay.toLowerCase()}
      data-fog={Math.max(0, Math.min(1, fogDensity))}
    >
      <div className="static-room-art" aria-hidden="true" style={{ "--room-accent": accent, "--room-secondary": secondary } as CSSProperties}>
        <div className="static-room-moon" />
        <div className="static-room-window static-room-window-left" />
        <div className="static-room-window static-room-window-right" />
        <div className="static-room-arch static-room-arch-back" />
        <div className="static-room-arch static-room-arch-front" />
        <div className="static-room-door">
          <span className="static-room-door-seam" />
          <span className="static-room-door-handle" />
        </div>
        <div className="static-room-pillar static-room-pillar-left" />
        <div className="static-room-pillar static-room-pillar-right" />
        <div className="static-room-banner static-room-banner-left" />
        <div className="static-room-banner static-room-banner-right" />
        <div className="static-room-floor" />
        <div className="static-room-torch static-room-torch-left" />
        <div className="static-room-torch static-room-torch-right" />
        <div className="static-room-haze" />
      </div>
      <div className="room-scene-overlay">
        <p className="eyebrow">{floor} FLOOR · THE CASTLE</p>
        <h1>{roomName}</h1>
        <p>{description}</p>
        <span className="room-location-id">STATIC CASTLE VIEW · REGISTERED DOORWAYS BELOW</span>
      </div>
      <div className="room-scene-bottom-note">
        <span>ILLUSTRATED ENVIRONMENT</span>
        <span>LOW-POWER FRIENDLY</span>
        <span>ACCESS-CHECKED DOORWAYS</span>
      </div>
    </section>
  );
}
