// SPDX-License-Identifier: GPL-2.0-or-later
// The settings drawer: the meter's own settings, the SWR alarm, and a debug view.
import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import type { MeterClient, MeterSettings, MeterStatus, SettingTag, TrafficEntry } from "./api";
import { playAlert } from "./alarm";
import type { AlarmPrefs, Prefs } from "./prefs";
import { c } from "./styles";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface Choice { value: number; label: string }

/* ───────────────────────── Meter: the GM-102's own settings ───────────────────────── */

export function MeterTab({ client, settings, enabled }: { client: MeterClient; settings: MeterSettings | null; enabled: boolean }) {
  const [pending, setPending] = useState<Partial<Record<SettingTag, number>>>({});
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  // A pending choice is done once the meter reports it back.
  useEffect(() => {
    if (!settings) return;
    setPending((p) => {
      const next = { ...p };
      for (const k of Object.keys(next) as SettingTag[]) if (settings[k] === next[k]) delete next[k];
      return next;
    });
  }, [settings]);

  const scales = useMemo(() => (settings?.MS === 1 ? ["10 W", "100 W", "1000 W"] : ["20 W", "200 W", "2000 W"]), [settings?.MS]);

  async function set(tag: SettingTag, value: number) {
    setError(null);
    setPending((p) => ({ ...p, [tag]: value }));
    try { await client.setSetting(tag, value); }
    catch (e) {
      setPending((p) => { const n = { ...p }; delete n[tag]; return n; });
      setError(errText(e));
    }
  }

  const seg = (tag: SettingTag, label: string, choices: Choice[], disabled = false) => {
    const current = settings?.[tag];
    return (
      <div className={c("field")} key={tag}>
        <span className={c("field-name")} id={`${id}-${tag}`}>{label}</span>
        <div className={c("seg")} role="group" aria-labelledby={`${id}-${tag}`}>
          {choices.map((ch) => (
            <button key={ch.value} className={c("seg-btn")} aria-pressed={current === ch.value} data-pending={pending[tag] === ch.value ? "" : undefined}
                    disabled={!enabled || disabled} onClick={() => current !== ch.value && void set(tag, ch.value)}>
              {ch.label}{pending[tag] === ch.value ? " …" : ""}
            </button>
          ))}
        </div>
      </div>
    );
  };
  const pick = (tag: SettingTag, label: string, choices: Choice[], disabled = false) => (
    <label className={c("field")} key={tag}>
      <span className={c("field-name")}>{label}</span>
      <select className={c("select")} value={pending[tag] ?? settings?.[tag] ?? ""} disabled={!enabled || disabled}
              onChange={(e) => void set(tag, Number(e.target.value))}>
        {settings == null && <option value="">—</option>}
        {choices.map((ch) => <option key={ch.value} value={ch.value}>{ch.label}</option>)}
      </select>
    </label>
  );
  const opts = (labels: string[]) => labels.map((label, value) => ({ value, label }));

  return (
    <>
      <p className={c("note")}>These change the GM-102 itself, the same as its own settings screen.{!enabled && " Connect to the meter to change them."}</p>
      <h3 className={c("section-title")}>Meter Display</h3>
      {seg("MT", "Meter Face", opts(["Needle", "Bars", "Digital"]))}
      {seg("PI", "Needle Shows", opts(["Forward", "Reflected"]))}
      <h3 className={c("section-title")}>Scales</h3>
      {seg("SF", "Forward Scale", opts(scales))}
      {seg("SR", "Reflected Scale", opts(scales))}
      <div className={c("field")}><span className={c("field-name")}>Scale Range</span><span className={c("sub")}>{settings == null ? "—" : settings.MS === 1 ? "10 / 100 / 1000 W" : "20 / 200 / 2000 W"} (set at the meter)</span></div>
      <h3 className={c("section-title")}>Peak Hold</h3>
      {seg("PT", "Reading Mode", opts(["Normal", "Peak Hold"]))}
      {seg("HP", "Peak Hold Type", opts(["Hardware", "Firmware"]))}
      {pick("HT", "Firmware Hold Time", Array.from({ length: 20 }, (_, i) => ({ value: (i + 1) * 100, label: `${(i + 1) * 100} ms` })), settings?.HP !== 1)}
      <h3 className={c("section-title")}>Screen Saver</h3>
      {pick("SS", "Turn Screen Off After", Array.from({ length: 16 }, (_, i) => ({ value: i, label: i === 0 ? "Never" : `${i} s` })))}
      {seg("DE", "Wake Screen On", opts(["Touch or Power", "Touch Only"]))}
      {error && <div className={c("banner")} data-kind="error" role="alert"><b>Couldn't change the setting.</b> {error}</div>}
    </>
  );
}

/* ───────────────────────── Alerts: SWR alarm and spoken readings ───────────────────────── */

export function AlertsTab({ prefs, onChange }: { prefs: Prefs; onChange: (p: Prefs) => void }) {
  const a = prefs.alarm;
  const set = (patch: Partial<AlarmPrefs>) => onChange({ ...prefs, alarm: { ...a, ...patch } });
  const thresholds = useMemo(() => Array.from({ length: 36 }, (_, i) => Math.round((1.5 + i * 0.1) * 10) / 10), []);
  const round1 = (v: number) => Math.round(v * 10) / 10;

  return (
    <>
      <h3 className={c("section-title")}>SWR Alarm</h3>
      <label className={c("check")}>
        <input className={c("checkbox")} type="checkbox" checked={a.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
        Warn me when SWR is high
      </label>
      <label className={c("field")}>
        <span className={c("field-name")}>Caution Above</span>
        <select className={c("select")} value={a.warnAt} disabled={!a.enabled}
                onChange={(e) => { const v = Number(e.target.value); set({ warnAt: v, badAt: Math.max(a.badAt, round1(v + 0.1)) }); }}>
          {thresholds.map((t) => <option key={t} value={t}>{t.toFixed(1)} : 1</option>)}
        </select>
      </label>
      <label className={c("field")}>
        <span className={c("field-name")}>High Above</span>
        <select className={c("select")} value={a.badAt} disabled={!a.enabled}
                onChange={(e) => { const v = Number(e.target.value); set({ badAt: v, warnAt: Math.min(a.warnAt, round1(v - 0.1)) }); }}>
          {thresholds.filter((t) => t > 1.5).map((t) => <option key={t} value={t}>{t.toFixed(1)} : 1</option>)}
        </select>
      </label>
      <label className={c("check")}>
        <input className={c("checkbox")} type="checkbox" checked={a.sound} disabled={!a.enabled} onChange={(e) => set({ sound: e.target.checked })} />
        Play an alert tone
      </label>
      <label className={c("field")}>
        <span className={c("field-name")}>Tone Volume</span>
        <input className={c("range")} type="range" min={0} max={100} step={5} value={Math.round(a.volume * 100)} disabled={!a.enabled || !a.sound}
               aria-valuetext={`${Math.round(a.volume * 100)} percent`}
               onChange={(e) => set({ volume: Number(e.target.value) / 100 })} />
      </label>
      <div className={c("toolbar")}>
        <button className={c("btn")} data-small="" onClick={() => playAlert("warn", a.volume)}>Test Caution Tone</button>
        <button className={c("btn")} data-small="" onClick={() => playAlert("bad", a.volume)}>Test High Tone</button>
      </div>
      <p className={c("note")}>
        The alarm only runs while you are transmitting (1 W or more forward), and SWR must stay over the level for half a second.
        The panel shows a frame and the words "SWR caution" or "SWR high". The caution tone plays once; the high tone repeats until SWR drops.
        The tone plays on this computer, not on the meter. The alarm never changes anything on the radio.
      </p>

      <h3 className={c("section-title")}>Screen Reader</h3>
      <label className={c("check")}>
        <input className={c("checkbox")} type="checkbox" checked={prefs.announce} onChange={(e) => onChange({ ...prefs, announce: e.target.checked })} />
        Speak the reading when I key up, and speak alarms
      </label>
      <p className={c("note")}>
        With the keyboard focus in this panel, press <kbd className={c("kbd")}>R</kbd> to hear the current forward power, reflected power and SWR,
        and <kbd className={c("kbd")}>M</kbd> to mute or unmute the alert tone. <kbd className={c("kbd")}>Esc</kbd> closes Settings.
        These keys do nothing while the focus is elsewhere in Zeus.
      </p>
    </>
  );
}

/* ───────────────────────── Debug: what is arriving ───────────────────────── */

/** Lines kept on screen. */
const MAX_LINES = 400;

const fmtTime = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
};

/** One log line. Memoized: a line never changes, so only new lines are rendered on each poll. */
const LogLine = memo(function LogLine({ entry }: { entry: TrafficEntry }) {
  return (
    <div className={c("log-line")} data-kind={entry.kind}>
      <span className={c("log-time")}>{fmtTime(entry.at)}</span>{entry.kind.toUpperCase().padEnd(5, " ")} {entry.text}
    </div>
  );
});

export function DebugTab({ client, status }: { client: MeterClient; status: MeterStatus | null }) {
  const [entries, setEntries] = useState<TrafficEntry[]>([]);
  const [paused, setPaused] = useState(false);
  const [recordRx, setRecordRx] = useState(true);
  const [hideRx, setHideRx] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastSeq = useRef(0);
  const logRef = useRef<HTMLDivElement>(null);

  // Ask for new log lines once a second while this tab is open and not paused. Only one
  // request runs at a time, and a line is only ever added once.
  useEffect(() => {
    if (paused) return;
    let alive = true;
    let inFlight = false;
    const tick = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const page = await client.trafficSince(lastSeq.current);
        if (!alive) return;
        setError(null);
        setRecordRx(page.recordingRx);
        const fresh = page.entries.filter((e) => e.seq > lastSeq.current);
        if (fresh.length) {
          lastSeq.current = fresh[fresh.length - 1].seq;
          setEntries((old) => {
            const newest = old.length ? old[old.length - 1].seq : 0;
            return [...old, ...fresh.filter((e) => e.seq > newest)].slice(-MAX_LINES);
          });
        }
      } catch (e) { if (alive) setError(errText(e)); }
      finally { inFlight = false; }
    };
    void tick();
    const timer = setInterval(tick, 1000);
    return () => { alive = false; clearInterval(timer); };
  }, [client, paused]);

  const shown = hideRx ? entries.filter((e) => e.kind !== "Rx") : entries;
  useEffect(() => {
    if (!paused && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [shown.length, paused]);

  return (
    <>
      <h3 className={c("section-title")}>Connection</h3>
      <dl className={c("kv")}>
        <dt className={c("kv-name")}>State</dt><dd className={c("kv-value")}>{status?.state ?? "—"}{status?.error ? ` · ${status.error}` : ""}</dd>
        <dt className={c("kv-name")}>Connected Through</dt><dd className={c("kv-value")}>{status?.port ?? "—"}</dd>
        <dt className={c("kv-name")}>Status Strings</dt><dd className={c("kv-value")}>{status?.frames ?? 0}</dd>
        <dt className={c("kv-name")}>Last One At</dt><dd className={c("kv-value")}>{status?.lastFrameAt ? fmtTime(status.lastFrameAt) : "—"}</dd>
        <dt className={c("kv-name")}>Bytes Skipped</dt><dd className={c("kv-value")}>{status?.discardedBytes ?? 0}</dd>
        <dt className={c("kv-name")}>Plugin Version</dt><dd className={c("kv-value")}>{status?.version ?? "—"}</dd>
      </dl>
      <div>
        <div className={c("sub")}>Last Status String</div>
        <div className={c("raw")}>{status?.lastRawFrame ?? "—"}</div>
      </div>

      <h3 className={c("section-title")}>Traffic Log</h3>
      <div className={c("toolbar")}>
        <label className={c("check")}>
          <input className={c("checkbox")} type="checkbox" checked={!hideRx} onChange={(e) => setHideRx(!e.target.checked)} />
          Show received data
        </label>
        <label className={c("check")}>
          <input className={c("checkbox")} type="checkbox" checked={recordRx}
                 onChange={(e) => { setRecordRx(e.target.checked); client.setRecordRx(e.target.checked).catch((x) => setError(errText(x))); }} />
          Record received data
        </label>
      </div>
      <div className={c("toolbar")}>
        <button className={c("btn")} data-small="" aria-pressed={paused} onClick={() => setPaused(!paused)}>{paused ? "Resume" : "Pause"}</button>
        <button className={c("btn")} data-small="" onClick={() => { client.clearTraffic().then(() => { setEntries([]); }).catch((x) => setError(errText(x))); }}>Clear</button>
      </div>
      {error && <div className={c("banner")} data-kind="error" role="alert"><b>Couldn't read the log.</b> {error}</div>}
      <div ref={logRef} className={c("log")} role="log" aria-label="Traffic log" tabIndex={0}>
        {shown.length === 0
          ? <span className={c("note")}>{paused ? "Paused." : hideRx ? "No connection events yet. Tick \"Show received data\" to see every status string." : "Nothing received yet."}</span>
          : shown.map((entry) => <LogLine key={entry.seq} entry={entry} />)}
      </div>
      <p className={c("note")}>Kept in memory only (the last 1,500 lines) and cleared when Zeus closes. Nothing is written to disk.</p>
    </>
  );
}
