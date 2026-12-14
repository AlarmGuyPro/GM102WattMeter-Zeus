// SPDX-License-Identifier: GPL-2.0-or-later
// Typed wrapper over the Zeus `callBackend` API. Every path is relative to
// /api/plugins/io.github.alarmguypro.gm102wattmeter/ and is served by the
// plugin's own backend; the panel never calls any other address.

/** The complete public browser API Zeus gives a feature module. */
export interface ZeusPluginApi {
  registerPanel(spec: { id: string; component: React.ComponentType }): void;
  callBackend(method: string, path: string, body?: unknown): Promise<Response>;
}

export type ConnectionState = "Disconnected" | "Connecting" | "Connected" | "Stale" | "Error";

export interface Reading {
  forward: number;
  reflected: number;
  net: number;
  swr: number | null;
  returnLossDb: number | null;
  peakForward: number | null;
  forwardFullScale: number;
  reflectedFullScale: number;
}

/** The meter's own settings by protocol tag. HT is in ms, SS in seconds; the rest are codes. */
export interface MeterSettings {
  MT: number; SF: number; SR: number; PI: number; PT: number;
  HP: number; HT: number; SS: number; DE: number; MS: number;
}

export type SettingTag = Exclude<keyof MeterSettings, "MS">;

/** How the plugin reaches the meter. */
export type LinkKind = "app" | "tcp" | "sim" | "sim-swr";

export interface LinkSettings {
  kind: LinkKind;
  appPort: number;
  tcpHost: string;
  tcpPort: number;
  autoConnect: boolean;
}

export interface MeterStatus {
  state: ConnectionState;
  port: string | null;
  error: string | null;
  frames: number;
  lastFrameAt: string | null;
  lastRawFrame: string | null;
  discardedBytes: number;
  reading: Reading | null;
  settings: MeterSettings | null;
  link: LinkSettings;
  version: string;
}

export type TrafficKind = "Rx" | "Tx" | "Info" | "Error";
export interface TrafficEntry { seq: number; at: string; kind: TrafficKind; text: string; hex: string | null }

export interface ConnectRequest { kind: LinkKind; appPort?: number; tcpHost?: string; tcpPort?: number }

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export interface MeterClient {
  status(): Promise<MeterStatus>;
  connect(request: ConnectRequest): Promise<MeterStatus>;
  disconnect(): Promise<MeterStatus>;
  setSetting(tag: SettingTag, value: number): Promise<void>;
  /** Saved display preferences, or null if none are saved. */
  loadPrefs(): Promise<unknown | null>;
  savePrefs(prefs: unknown): Promise<void>;
  trafficSince(after: number): Promise<{ entries: TrafficEntry[]; recordingRx: boolean }>;
  clearTraffic(): Promise<void>;
  setRecordRx(on: boolean): Promise<void>;
}

export function createClient(api: ZeusPluginApi): MeterClient {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await api.callBackend(method, path, body);
    } catch {
      throw new ApiError("Can't reach Zeus. Check that Zeus is still running.", 0);
    }
    let payload: unknown = null;
    const text = await response.text();
    if (text) {
      try { payload = JSON.parse(text); } catch { payload = null; }
    }
    if (!response.ok) {
      const p = payload as { error?: string } | null;
      throw new ApiError(p?.error ?? `The GM-102 plugin returned HTTP ${response.status}.`, response.status);
    }
    return payload as T;
  }

  return {
    status: () => call<MeterStatus>("GET", "/status"),
    connect: (request) => call<MeterStatus>("POST", "/connect", request),
    disconnect: () => call<MeterStatus>("POST", "/disconnect"),
    setSetting: async (tag, value) => { await call("POST", "/setting", { tag, value }); },
    loadPrefs: () => call<unknown | null>("GET", "/prefs"),
    savePrefs: async (prefs) => { await call("PUT", "/prefs", prefs); },
    trafficSince: (after) => call("GET", `/debug/log?after=${encodeURIComponent(String(after))}`),
    clearTraffic: async () => { await call("DELETE", "/debug/log"); },
    setRecordRx: async (on) => { await call("PUT", "/debug/record", { rx: on }); },
  };
}

/** How often the panel asks for a new reading, by what the meter is doing. */
export const POLL_MS = { transmitting: 120, idle: 300, away: 2000 } as const;

/**
 * Keeps asking the backend for the status and calls back with each one. Only
 * one request runs at a time. The pace follows the reading: fast while there
 * is forward power, slower at rest, slowest when nothing is connected or the
 * page is hidden. Returns a function that stops it.
 */
export function pollStatus(client: MeterClient, onStatus: (s: MeterStatus) => void, onLost: (message: string) => void): () => void {
  let alive = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = async () => {
    let delay: number = POLL_MS.away;
    try {
      const s = await client.status();
      if (!alive) return;
      onStatus(s);
      const active = s.state === "Connected" || s.state === "Connecting" || s.state === "Stale";
      const keyed = (s.reading?.forward ?? 0) >= 0.1 || (s.reading?.peakForward ?? 0) >= 0.1;
      if (active && !document.hidden) delay = s.state === "Connected" && keyed ? POLL_MS.transmitting : POLL_MS.idle;
    } catch (e) {
      if (!alive) return;
      onLost(e instanceof Error ? e.message : String(e));
    }
    if (alive) timer = setTimeout(tick, delay);
  };
  void tick();
  return () => { alive = false; if (timer !== undefined) clearTimeout(timer); };
}
