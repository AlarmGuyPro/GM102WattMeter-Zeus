// SPDX-License-Identifier: GPL-2.0-or-later
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { LiveRegion, spokenReading, useAnnouncer, useReadingAnnouncements } from "./a11y";
import { resumeAudio, useAlarmSound, useSwrAlarm } from "./alarm";
import { pollStatus, type LinkKind, type MeterClient, type MeterStatus } from "./api";
import { fmtSwr } from "./geometry";
import { DEFAULT_PREFS, DISPLAY_MODES, sanitizePrefs, type Prefs } from "./prefs";
import { AlertsTab, DebugTab, MeterTab } from "./settings";
import { CSS, ROOT, c } from "./styles";
import { BarsView, FitStage, MetersView, StripView } from "./views";

type DrawerTab = "meter" | "alerts" | "debug";
/** How much chrome the panel has room for. */
type Layout = "full" | "compact" | "strip";

/** Design widths the views are laid out at before being scaled to fit: [landscape, portrait]. */
const STAGE: Record<Prefs["display"] | "strip", [number, number]> = {
  meters: [900, 520], bars: [900, 520], strip: [360, 190],
};

const LINK_CHOICES: { kind: LinkKind; label: string }[] = [
  { kind: "app", label: "GM-102 Watt Meter app on this computer" },
  { kind: "tcp", label: "Serial-to-network server" },
  { kind: "sim", label: "Simulator (no hardware)" },
  { kind: "sim-swr", label: "Simulator (high SWR), to try the alarm" },
];

const STATE_LABEL: Record<string, string> = {
  Connected: "Connected", Connecting: "Connecting…", Stale: "No Data", Error: "Can't Connect", Disconnected: "Not Connected",
};

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable);

/** Sets the DOM `inert` property, which React 18 and 19 spell differently as a prop. */
function useInert<T extends HTMLElement>(on: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => { if (ref.current) ref.current.inert = on; }, [on]);
  return ref;
}

/** The whole GM-102 panel. Colors, fonts and light/dark come from the Zeus theme. */
export function MeterPanel({ client }: { client: MeterClient }) {
  const [status, setStatus] = useState<MeterStatus | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<DrawerTab | null>(null);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const prefsLoaded = useRef(false);
  const [rootRef, rootSize] = useElementSize<HTMLDivElement>();
  const settingsButton = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const { message, say } = useAnnouncer();
  const formId = useId();

  // Connection form. Filled once from the saved settings, then the operator's to edit.
  const [kind, setKind] = useState<LinkKind>("app");
  const [appPort, setAppPort] = useState("8102");
  const [tcpHost, setTcpHost] = useState("");
  const [tcpPort, setTcpPort] = useState("4102");
  const formFilled = useRef(false);

  useEffect(() => pollStatus(client, (s) => { setStatus(s); setLost(null); }, (m) => setLost(m)), [client]);

  useEffect(() => {
    if (!status || formFilled.current) return;
    formFilled.current = true;
    setKind(status.link.kind);
    setAppPort(String(status.link.appPort));
    setTcpHost(status.link.tcpHost);
    setTcpPort(String(status.link.tcpPort));
  }, [status]);

  useEffect(() => {
    let alive = true;
    client.loadPrefs().then((p) => { if (alive && p) setPrefs(sanitizePrefs(p)); }).catch(() => {}).finally(() => { prefsLoaded.current = true; });
    return () => { alive = false; };
  }, [client]);

  // Save a moment after the last change, so dragging the volume slider is one save.
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const updatePrefs = useCallback((p: Prefs) => {
    setPrefs(p);
    if (!prefsLoaded.current) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { client.savePrefs(p).catch(() => {}); }, 400);
  }, [client]);
  useEffect(() => () => clearTimeout(saveTimer.current), []);

  const active = status != null && status.state !== "Disconnected";
  const live = status?.state === "Connected" && status.reading != null;

  // SWR alarm: frame, tone and spoken warning.
  const alarm = useSwrAlarm(status, prefs.alarm);
  useAlarmSound(alarm, prefs.alarm);
  useReadingAnnouncements(status, alarm, prefs.announce, say);

  // Settings is a dialog: focus moves into it when it opens and back to its button when it closes.
  const drawerOpen = drawer !== null;
  const wasOpen = useRef(false);
  useEffect(() => {
    if (drawerOpen) drawerRef.current?.focus();
    else if (wasOpen.current) settingsButton.current?.focus({ preventScroll: true });
    wasOpen.current = drawerOpen;
  }, [drawerOpen]);

  // A host box with no height of its own would collapse a panel that fits its height,
  // so in that case lay out by width instead. Decided once, before the first paint: the
  // panel is measured with its contents left out, when its height is only what the host gives it.
  const [autoFlow, setAutoFlow] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    if (autoFlow === null && rootSize.w > 0) setAutoFlow(rootSize.h < 8);
  }, [autoFlow, rootSize.w, rootSize.h]);
  const flow = autoFlow === true;

  // Pick how much chrome fits.
  const { w, h } = rootSize;
  const layout: Layout = w === 0 ? "full"
    : active && !drawerOpen && (w < 340 || (!flow && h < 210)) ? "strip"
    : w < 600 || (!flow && h < 400) ? "compact" : "full";

  const headerRef = useInert<HTMLElement>(drawerOpen && !flow);
  const scrollRef = useInert<HTMLDivElement>(drawerOpen && !flow);

  async function run(action: () => Promise<MeterStatus | void>) {
    setBusy(true); setError(null);
    try { const s = await action(); if (s) setStatus(s); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  }

  const connect = () => run(() => client.connect(
    kind === "app" ? { kind, appPort: Number(appPort) }
      : kind === "tcp" ? { kind, tcpHost, tcpPort: Number(tcpPort) }
      : { kind }));

  const toggleSound = () => {
    updatePrefs({ ...prefs, alarm: { ...prefs.alarm, sound: !prefs.alarm.sound } });
    say(prefs.alarm.sound ? "Alert tone muted." : "Alert tone on.");
  };

  // Keyboard, only while the focus is inside this panel: R reads the values aloud,
  // M mutes the tone, Esc closes settings. Nothing is listened for on the Zeus window.
  const onKeyDown = (e: React.KeyboardEvent) => {
    resumeAudio();
    if (e.key === "Escape" && drawer) { e.stopPropagation(); setDrawer(null); return; }
    if (e.ctrlKey || e.altKey || e.metaKey || isTyping(e.target)) return;
    if (e.key === "r" || e.key === "R") { e.preventDefault(); e.stopPropagation(); say(spokenReading(status), true); }
    else if ((e.key === "m" || e.key === "M") && prefs.alarm.enabled) { e.preventDefault(); e.stopPropagation(); toggleSound(); }
  };

  const state = lost ? "Error" : status?.state ?? "Disconnected";
  const viewId = layout === "strip" ? "strip" : prefs.display;
  const View = { meters: MetersView, bars: BarsView, strip: StripView }[viewId];
  // The alarm outlasts the reading by a moment; keep showing the SWR that caused it.
  const alarmSwr = useRef("");
  if (status?.reading?.swr != null && status.reading.forward >= 1) alarmSwr.current = fmtSwr(status.reading.swr);
  const portOk = (text: string) => /^\d{1,5}$/.test(text) && Number(text) >= 1 && Number(text) <= 65535;
  const canConnect = !busy && (kind === "app" ? portOk(appPort) : kind === "tcp" ? tcpHost.trim() !== "" && portOk(tcpPort) : true);

  return (
    <div ref={rootRef} className={ROOT} data-live={live} data-layout={layout} data-alarm={alarm} data-flow={autoFlow === null ? "probe" : flow ? "auto" : "fit"}
         onKeyDown={onKeyDown} onPointerDown={resumeAudio}>
      <style>{CSS}</style>
      <LiveRegion message={message} />

      <header ref={headerRef} className={c("header")}>
        <h2 className={c("title")}>GM-102</h2>
        <span className={c("pill")} data-state={state} role="status">
          <span className={c("dot")} aria-hidden="true" />
          {lost ? "Zeus Not Answering" : status == null ? "Loading…" : STATE_LABEL[state]}
          {!lost && active && status?.port ? ` · ${status.port}` : ""}
        </span>
        {active && !lost && <button className={c("btn", "disconnect")} data-small="" disabled={busy} onClick={() => run(() => client.disconnect())}>Disconnect</button>}
        <span className={c("spacer")} />
        <div className={c("tabs")} role="group" aria-label="Display mode">
          {DISPLAY_MODES.map((m) => (
            <button key={m.id} className={c("tab")} aria-pressed={prefs.display === m.id} onClick={() => updatePrefs({ ...prefs, display: m.id })}>{m.label}</button>
          ))}
        </div>
        {prefs.alarm.enabled && (
          <button className={c("icon-btn")} onClick={toggleSound} aria-pressed={!prefs.alarm.sound} aria-keyshortcuts="M"
                  aria-label="Mute alert tone" title={prefs.alarm.sound ? "Mute alert tone (M)" : "Alert tone is muted (M)"}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 20a2 2 0 0 0 4 0" />
              {!prefs.alarm.sound && <path d="M3 3l18 18" />}
            </svg>
          </button>
        )}
        <button ref={settingsButton} className={c("icon-btn")} aria-expanded={drawerOpen} aria-haspopup="dialog" aria-label="Settings" title="Settings"
                onClick={() => setDrawer(drawer ? null : "meter")}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" />
          </svg>
        </button>
      </header>

      <div ref={scrollRef} className={c("scroll")}>
        <button className={c("sr-only", "read-btn")} aria-keyshortcuts="R" onClick={() => say(spokenReading(status), true)}>Read the current values aloud (R)</button>

        {lost && (
          <div className={c("banner")} data-kind="error" role="alert"><b>The panel can't reach the plugin.</b> {lost}<small>It keeps trying every 2 seconds.</small></div>
        )}
        {!lost && status == null && <div className={c("banner")} role="status">Loading the meter's status…</div>}

        {!lost && status != null && !active && (
          <form className={c("connect")} aria-label="Connect to the meter" onSubmit={(e) => { e.preventDefault(); if (canConnect) void connect(); }}>
            <div className={c("connect-row")}>
              <label className={c("label")} htmlFor={`${formId}-kind`}>Connect Through</label>
              <select id={`${formId}-kind`} className={c("select")} value={kind} disabled={busy} onChange={(e) => setKind(e.target.value as LinkKind)}>
                {LINK_CHOICES.map((choice) => <option key={choice.kind} value={choice.kind}>{choice.label}</option>)}
              </select>
            </div>
            {kind === "app" && (
              <>
                <div className={c("connect-row")}>
                  <label className={c("inline-label")}>App Port
                    <input className={c("input", "mono")} data-port="" inputMode="numeric" maxLength={5} value={appPort} disabled={busy} onChange={(e) => setAppPort(e.target.value)} />
                  </label>
                </div>
                <p className={c("note")}>
                  The GM-102 Watt Meter app keeps the meter's USB port and shares its readings with Zeus on this computer.
                  Start the app with the option <span className={c("code")}>--http-port {portOk(appPort) ? appPort : "8102"}</span> and connect it to the meter, then press Connect here.
                </p>
              </>
            )}
            {kind === "tcp" && (
              <>
                <div className={c("connect-row")}>
                  <label className={c("inline-label")}>Address
                    <input className={c("input", "mono")} data-host="" maxLength={253} placeholder="192.168.1.50" value={tcpHost} disabled={busy} onChange={(e) => setTcpHost(e.target.value)} />
                  </label>
                  <label className={c("inline-label")}>Port
                    <input className={c("input", "mono")} data-port="" inputMode="numeric" maxLength={5} value={tcpPort} disabled={busy} onChange={(e) => setTcpPort(e.target.value)} />
                  </label>
                </div>
                <p className={c("note")}>
                  For a meter plugged in to a serial-to-network server such as ser2net or socat, on this computer or your local network.
                  The server must pass the meter's data through unchanged (raw mode).
                </p>
              </>
            )}
            {(kind === "sim" || kind === "sim-swr") && (
              <p className={c("note")}>A pretend meter, to try the panel with nothing plugged in. It keys up for four seconds in every six.</p>
            )}
            <div className={c("connect-row")}>
              <button className={c("btn")} data-primary="" type="submit" disabled={!canConnect}>{busy ? "Connecting…" : "Connect"}</button>
            </div>
          </form>
        )}

        {error && <div className={c("banner")} data-kind="error" role="alert"><b>That didn't work.</b> {error}</div>}
        {!lost && status?.state === "Error" && status.error && (
          <div className={c("banner")} data-kind="error" role="alert"><b>Can't connect to the meter.</b> {status.error}<small>Trying again every 2 seconds.</small></div>
        )}
        {!lost && status?.state === "Connecting" && !status.reading && layout !== "strip" && (
          <div className={c("banner")} role="status">Connecting to the meter…</div>
        )}
        {!lost && status?.state === "Stale" && (
          <div className={c("banner")} data-kind="warn" role="status"><b>No data from the meter.</b> The connection is open but the meter has stopped sending.<small>Check that the meter is switched on. Settings, Debug shows what is arriving.</small></div>
        )}

        {/* With nothing connected and little room, the connect form has the space to itself. */}
        {(active || lost || status == null || layout === "full") && <FitStage key={viewId} wide={STAGE[viewId][0]} narrow={STAGE[viewId][1]} fitHeight={!flow}><View status={lost ? null : status} /></FitStage>}
      </div>

      {/* Alarm: a frame around the panel and a chip that names it. The spoken warning comes from the live region. */}
      {alarm !== "none" && (
        <>
          <div className={c("alarm-frame")} data-level={alarm} aria-hidden="true" />
          <div className={c("alarm-chip")} data-level={alarm} aria-hidden="true">
            {alarm === "bad" ? "SWR HIGH" : "SWR CAUTION"} · {alarmSwr.current} · above {(alarm === "bad" ? prefs.alarm.badAt : prefs.alarm.warnAt).toFixed(1)}
          </div>
        </>
      )}

      {drawer && (
        <>
          <button className={c("scrim")} aria-label="Close settings" tabIndex={-1} onClick={() => setDrawer(null)} />
          <aside ref={drawerRef} className={c("drawer")} role="dialog" aria-modal={!flow} aria-label="GM-102 settings" tabIndex={-1}>
            <div className={c("drawer-head")}>
              <h2 className={c("drawer-title")}>Settings</h2>
              <button className={c("icon-btn")} aria-label="Close settings" title="Close settings" onClick={() => setDrawer(null)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            <div className={c("drawer-tabs")}>
              <div className={c("tabs")} role="tablist" aria-label="Settings sections">
                <button role="tab" className={c("tab")} aria-selected={drawer === "meter"} onClick={() => setDrawer("meter")}>Meter</button>
                <button role="tab" className={c("tab")} aria-selected={drawer === "alerts"} onClick={() => setDrawer("alerts")}>Alerts</button>
                <button role="tab" className={c("tab")} aria-selected={drawer === "debug"} onClick={() => setDrawer("debug")}>Debug</button>
              </div>
            </div>
            <div className={c("drawer-body")} role="tabpanel" aria-label={drawer === "meter" ? "Meter" : drawer === "alerts" ? "Alerts" : "Debug"}>
              {drawer === "meter" && <MeterTab client={client} settings={status?.settings ?? null} enabled={live && !lost} />}
              {drawer === "alerts" && <AlertsTab prefs={prefs} onChange={updatePrefs} />}
              {drawer === "debug" && <DebugTab client={client} status={status} />}
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
