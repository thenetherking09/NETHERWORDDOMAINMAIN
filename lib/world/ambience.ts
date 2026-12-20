export const AMBIENCE_KEYS = [
  "wind",
  "bells",
  "torches",
  "chamber",
  "whispers",
] as const;

export type AmbienceKey = (typeof AMBIENCE_KEYS)[number];
export type AmbienceLevels = Record<AmbienceKey, number>;

export const DEFAULT_AMBIENCE_LEVELS: AmbienceLevels = {
  wind: 0.35,
  bells: 0.18,
  torches: 0.28,
  chamber: 0.2,
  whispers: 0.06,
};

export function normalizeAmbienceLevels(value: unknown): AmbienceLevels {
  const source =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  return Object.fromEntries(
    AMBIENCE_KEYS.map((key) => {
      const raw = source[key];
      const number = typeof raw === "number" ? raw : DEFAULT_AMBIENCE_LEVELS[key];
      return [key, Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : DEFAULT_AMBIENCE_LEVELS[key]];
    }),
  ) as AmbienceLevels;
}
