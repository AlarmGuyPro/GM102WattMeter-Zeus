// SPDX-License-Identifier: GPL-2.0-or-later
// The panel's own display preferences. Colors, fonts and light/dark all come
// from the Zeus theme, so there is nothing to choose there.

export type DisplayMode = "meters" | "bars";

export interface AlarmPrefs {
  enabled: boolean;
  /** SWR above this shows the caution alarm. */
  warnAt: number;
  /** SWR above this shows the high alarm and repeats the tone. */
  badAt: number;
  sound: boolean;
  /** 0 to 1. */
  volume: number;
}

export interface Prefs {
  display: DisplayMode;
  alarm: AlarmPrefs;
  /** Speak readings and alarms to screen readers. */
  announce: boolean;
}

export const DEFAULT_ALARM: AlarmPrefs = { enabled: true, warnAt: 2.5, badAt: 3.0, sound: true, volume: 0.5 };
export const DEFAULT_PREFS: Prefs = { display: "meters", alarm: DEFAULT_ALARM, announce: true };

export const DISPLAY_MODES: { id: DisplayMode; label: string }[] = [
  { id: "meters", label: "Meters" },
  { id: "bars", label: "Bar Graphs" },
];

export function sanitizePrefs(raw: unknown): Prefs {
  const p = (raw && typeof raw === "object" ? raw : {}) as Partial<Prefs>;
  return {
    display: DISPLAY_MODES.some((m) => m.id === p.display) ? p.display! : DEFAULT_PREFS.display,
    alarm: sanitizeAlarm(p.alarm),
    announce: p.announce !== false,
  };
}

function sanitizeAlarm(raw: unknown): AlarmPrefs {
  const a = (raw && typeof raw === "object" ? raw : {}) as Partial<AlarmPrefs>;
  const num = (v: unknown, lo: number, hi: number, dflt: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
  const warnAt = Math.round(num(a.warnAt, 1.2, 9.5, DEFAULT_ALARM.warnAt) * 10) / 10;
  // The high level is always above the caution level.
  const badAt = Math.max(Math.round(num(a.badAt, 1.3, 10, DEFAULT_ALARM.badAt) * 10) / 10, Math.round((warnAt + 0.1) * 10) / 10);
  return {
    enabled: a.enabled !== false,
    warnAt, badAt,
    sound: a.sound !== false,
    volume: num(a.volume, 0, 1, DEFAULT_ALARM.volume),
  };
}
