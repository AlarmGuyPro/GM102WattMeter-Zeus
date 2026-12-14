// SPDX-License-Identifier: GPL-2.0-or-later
// Shared maths for the gauge drawings.

/** Point on a circle; angles in degrees, 0 = east, counter-clockwise (y grows downward in SVG). */
export function pt(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
}

/** Clockwise SVG arc from angle a0 down to angle a1. */
export function arc(cx: number, cy: number, r: number, a0: number, a1: number) {
  const [x0, y0] = pt(cx, cy, r, a0);
  const [x1, y1] = pt(cx, cy, r, a1);
  const large = a0 - a1 > 180 ? 1 : 0;
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Position on an SWR scale: 1.0 at the start, 3.0 at 85%, the rest compressed up to 10. */
export function swrPos(swr: number) {
  if (swr <= 1) return 0;
  if (swr <= 3) return ((swr - 1) / 2) * 0.85;
  return Math.min(1, 0.85 + ((Math.min(swr, 10) - 3) / 7) * 0.15);
}

export type Level = "good" | "warn" | "bad" | undefined;

export function swrLevel(swr: number | null | undefined): Level {
  if (swr == null) return undefined;
  if (swr < 1.5) return "good";
  if (swr < 2.0) return "warn";
  return "bad";
}

/** Zeus state tokens: healthy, warning and danger. Each level is always named in text as well. */
const LEVEL_TOKEN = { good: "var(--ok)", warn: "var(--amber)", bad: "var(--tx)" } as const;
export const levelColor = (l: Level) => (l ? LEVEL_TOKEN[l] : "var(--fg-3)");
/** Words for the fixed zones on the SWR scale. "Caution" and "High" are kept for the alarm, whose levels the operator sets. */
export const levelName = (l: Level) => (l === "good" ? "Good" : l === "warn" ? "Fair" : l === "bad" ? "Poor" : "—");

/** Ticks for a power scale: 0, quarter points and full scale. */
export function powerTicks(full: number): { at: number; label: string }[] {
  return [0, 0.25, 0.5, 0.75, 1].map((f) => ({ at: f, label: `${+(full * f).toFixed(1)}` }));
}

export const SWR_TICKS = [1, 1.5, 2, 3, 10].map((v) => ({ at: swrPos(v), label: v === 10 ? "∞" : String(v) }));

/** Match the meter: 0.1 W resolution on the 10/20 W scales, whole watts above. */
export function fmtWatts(w: number | null | undefined, fullScale?: number) {
  if (w == null) return "—";
  return fullScale !== undefined && fullScale > 20 ? Math.round(w).toString() : w.toFixed(1);
}

export function fmtSwr(swr: number | null | undefined) {
  if (swr == null) return "—";
  return swr >= 9.95 ? ">10" : swr.toFixed(2);
}
