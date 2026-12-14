// SPDX-License-Identifier: GPL-2.0-or-later
// All GM-102 panel CSS. Every selector sits under the feature-owned root class
// and uses only the public Zeus design tokens (no raw colors), so the panel
// follows the operator's theme in dark and light modes.
//
// State colors are used for what they mean in Zeus: --ok for a good SWR,
// --amber for the caution level, --tx for the high (danger) level, --accent for
// the selected choice and for the forward power indicator. Every state is also
// named in text, so color is never the only sign.

export const ROOT = "io-github-alarmguypro-gm102wattmeter";

/** Prefixed secondary class name: c("card") -> "io-github-...__card". */
export const c = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).map((n) => `${ROOT}__${n}`).join(" ");

const r = `.${ROOT}`;
const e = (name: string) => `.${ROOT}__${name}`;

/** A token color laid over the panel surface, for tinted backgrounds. */
const tint = (token: string, percent: number, base = "var(--bg-2)") => `color-mix(in srgb, var(${token}) ${percent}%, ${base})`;
const veil = (percent: number) => `color-mix(in srgb, var(--bg-0) ${percent}%, transparent)`;

export const CSS = `
${r} {
  position: relative; color: var(--fg-1); background: var(--bg-1);
  font-family: var(--font-sans); font-size: 12px; font-weight: 400; line-height: 1.4;
  height: 100%; min-height: 96px; overflow: hidden; box-sizing: border-box; container-type: inline-size;
  display: flex; flex-direction: column;
}
/* A host box with no height of its own: lay out by width and let the panel grow. */
${r}[data-flow="auto"] { height: auto; overflow: visible; }
/* Measuring what height the host gives the panel: nothing inside counts. */
${r}[data-flow="probe"] { min-height: 0; }
${r}[data-flow="probe"] > * { display: none; }
${r} *, ${r} *::before, ${r} *::after { box-sizing: border-box; }
${r} :focus-visible { outline: 2px solid var(--accent-bright); outline-offset: 2px; }
${r} :where(button, select, input) { font: inherit; color: inherit; }
${e("mono")} { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
${e("scroll")} { flex: 1; min-height: 0; overflow: auto; padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 10px; }

/* Screen-reader-only text; a focused control inside becomes visible so keyboard users can see it. */
${e("sr-only")} { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
${e("read-btn")}:focus-visible { position: static; width: auto; height: auto; margin: 0; padding: 4px 10px; clip-path: none; align-self: flex-start;
  border-radius: var(--r-sm); border: 1px solid var(--line-strong); background: var(--bg-2); color: var(--fg-0); }
${e("kbd")} { font-family: var(--font-mono); font-size: 11px; padding: 0 5px; border-radius: var(--r-xs); border: 1px solid var(--line-strong); background: var(--bg-inset); color: var(--fg-0); }
${e("range")} { accent-color: var(--accent); flex: 0 1 180px; min-width: 100px; }
${e("checkbox")} { accent-color: var(--accent); width: 16px; height: 16px; flex: none; }

/* Fit: a view laid out at a design width, scaled to the space available */
${e("fit")} { flex: 1 1 0; min-height: 0; min-width: 0; display: grid; place-items: center; overflow: hidden; }
${r}[data-flow="auto"] ${e("fit")} { flex: none; }
${e("stage")} { transform-origin: 0 0; container-type: inline-size; }

/* Header */
${e("header")} { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; padding: 10px 12px 0; }
${e("title")} { margin: 0; font-size: 13px; font-weight: 700; color: var(--fg-0); }
${e("pill")} { display: inline-flex; align-items: center; gap: 6px; padding: 2px 9px; border-radius: var(--r-lg);
  background: var(--bg-inset); border: 1px solid var(--line); color: var(--fg-2); font-size: 11px; font-weight: 600; white-space: nowrap;
  flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
${e("dot")} { width: 7px; height: 7px; border-radius: 50%; background: var(--fg-3); flex: none; }
${e("pill")}[data-state="Connected"] { color: var(--fg-0); border-color: var(--ok); background: ${tint("--ok", 14)}; }
${e("pill")}[data-state="Connected"] ${e("dot")} { background: var(--ok); }
${e("pill")}[data-state="Connecting"], ${e("pill")}[data-state="Stale"] { border-color: var(--amber); }
${e("pill")}[data-state="Connecting"] ${e("dot")}, ${e("pill")}[data-state="Stale"] ${e("dot")} { background: var(--amber); }
${e("pill")}[data-state="Error"] { border-color: var(--tx); }
${e("pill")}[data-state="Error"] ${e("dot")} { background: var(--tx); }
${e("spacer")} { flex: 1; }
${e("tabs")} { display: inline-flex; gap: 2px; padding: 2px; border-radius: var(--r-sm); background: var(--bg-inset); border: 1px solid var(--line); flex-wrap: wrap; }
${e("tab")} { min-height: 26px; border: 0; background: transparent; color: var(--fg-2); padding: 2px 10px; border-radius: var(--r-xs); cursor: pointer; font-size: 12px; }
${e("tab")}:hover { color: var(--fg-0); }
${e("tab")}[aria-pressed="true"], ${e("tab")}[aria-selected="true"] { background: var(--bg-3); color: var(--fg-0); font-weight: 600; box-shadow: inset 0 -2px 0 var(--accent); }
${e("icon-btn")} { width: 30px; height: 30px; display: inline-grid; place-items: center; border-radius: var(--r-sm);
  border: 1px solid var(--line); background: var(--bg-2); color: var(--fg-1); cursor: pointer; padding: 0; flex: none; }
${e("icon-btn")}:hover { border-color: var(--line-strong); color: var(--fg-0); }
${e("icon-btn")}[aria-pressed="true"] { border-color: var(--accent); color: var(--accent-bright); }

/* Compact panel: less chrome */
${r}[data-layout="compact"] ${e("title")}, ${r}[data-layout="compact"] ${e("tabs")}:not([role="tablist"]) { display: none; }
${r}[data-layout="compact"] ${e("header")} { padding: 6px 8px 0; gap: 6px; }
${r}[data-layout="compact"] ${e("scroll")} { padding: 8px; gap: 8px; }
/* Strip: the reading only. The buttons sit in a small row above it. */
${r}[data-layout="strip"] ${e("header")} { padding: 4px 6px 0; gap: 4px; }
${r}[data-layout="strip"] ${e("title")}, ${r}[data-layout="strip"] ${e("tabs")}:not([role="tablist"]), ${r}[data-layout="strip"] ${e("disconnect")} { display: none; }
${r}[data-layout="strip"] ${e("pill")} { padding: 1px 7px; font-size: 10px; }
${r}[data-layout="strip"] ${e("icon-btn")} { width: 24px; height: 24px; }
${r}[data-layout="strip"] ${e("scroll")} { padding: 4px 6px 6px; gap: 4px; }
${e("strip")} { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
${e("strip-cell")} { display: flex; flex-direction: column; gap: 2px; padding: 8px 12px 10px; border-radius: var(--r-md); background: var(--bg-2); border: 1px solid var(--line); min-width: 0; }
${e("strip-value")} { font-size: 40px; font-weight: 500; line-height: 1.05; color: var(--fg-0); white-space: nowrap; }
${e("strip-value")} ${e("unit")} { font-size: 15px; }
${e("strip-bar")} { display: block; height: 6px; border-radius: var(--r-xs); background: var(--bg-inset); border: 1px solid var(--line); overflow: hidden; margin-top: 4px; }
${e("strip-bar")} span { display: block; height: 100%; transition: width var(--dur-fast) linear; }
${r}[data-live="false"] ${e("strip-value")} { opacity: .45; }

/* SWR alarm: a frame around the panel and a chip that says what it is. */
${e("alarm-frame")} { position: absolute; inset: 0; z-index: 4; pointer-events: none; border-radius: inherit;
  --gm102-alarm: var(--amber); box-shadow: inset 0 0 0 4px var(--gm102-alarm), inset 0 0 36px 4px ${`color-mix(in srgb, var(--gm102-alarm) 55%, transparent)`};
  animation: ${ROOT}-pulse 1.3s var(--ease-out) infinite alternate; }
${e("alarm-frame")}[data-level="bad"] { --gm102-alarm: var(--tx); animation-duration: .65s; }
@keyframes ${ROOT}-pulse { from { opacity: .25; } to { opacity: 1; } }
${e("alarm-chip")} { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); z-index: 4; pointer-events: none;
  padding: 3px 12px; border-radius: var(--r-lg); font-size: 12px; font-weight: 700; letter-spacing: .03em; white-space: nowrap;
  color: var(--fg-0); background: ${tint("--amber", 28)}; border: 1px solid var(--amber); }
${e("alarm-chip")}[data-level="bad"] { background: ${tint("--tx", 28)}; border-color: var(--tx); }
${r}[data-layout="strip"] ${e("alarm-chip")} { bottom: 2px; font-size: 10px; padding: 0 8px; }

/* Controls */
${e("btn")} { min-height: 28px; padding: 3px 12px; border-radius: var(--r-sm); border: 1px solid var(--line-strong);
  background: var(--bg-2); color: var(--fg-1); cursor: pointer; font-weight: 500; white-space: nowrap; }
${e("btn")}:hover:not(:disabled) { border-color: var(--accent); color: var(--fg-0); }
${e("btn")}:disabled { opacity: .5; cursor: default; }
${e("btn")}[data-primary] { background: ${tint("--accent", 30)}; border-color: var(--accent); color: var(--fg-0); font-weight: 600; }
${e("btn")}[data-small] { min-height: 24px; padding: 1px 9px; font-size: 11px; }
${e("select")}, ${e("input")} { min-height: 28px; padding: 3px 8px; border-radius: var(--r-sm); border: 1px solid var(--line-strong);
  background: var(--bg-inset); color: var(--fg-1); min-width: 0; }
${e("select")} { cursor: pointer; }
${e("select")} option { background: var(--bg-2); color: var(--fg-0); }
${e("connect")} { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: var(--r-md);
  background: var(--bg-2); border: 1px solid var(--line); }
${e("connect-row")} { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
${e("connect-row")} ${e("select")} { flex: 1 1 220px; max-width: 360px; }
${e("connect-row")} ${e("input")}[data-host] { flex: 1 1 160px; max-width: 260px; }
${e("connect-row")} ${e("input")}[data-port] { width: 84px; }
${e("inline-label")} { display: inline-flex; align-items: center; gap: 6px; color: var(--fg-2); }
${e("banner")} { padding: 7px 10px; border-radius: var(--r-md); border: 1px solid var(--line); background: var(--bg-2); color: var(--fg-1); }
${e("banner")}[data-kind="error"] { border-color: var(--tx); background: ${tint("--tx", 8)}; }
${e("banner")}[data-kind="warn"] { border-color: var(--amber); background: ${tint("--amber", 8)}; }
${e("banner")} small { display: block; color: var(--fg-2); margin-top: 2px; font-size: 11px; }
${e("banner")} b { color: var(--fg-0); }

/* Shared cards */
${e("card")} { background: var(--bg-2); border: 1px solid var(--line); border-radius: var(--r-lg); padding: 14px 16px; min-width: 0; }
${e("card-head")} { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; width: 100%; }
${e("label")} { font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--fg-2); }
${e("sub")} { font-size: 12px; color: var(--fg-2); }
${e("unit")} { font-size: .4em; color: var(--fg-2); }
${e("needle")} { transition: all var(--dur-fast) linear; }
${r}[data-live="false"] ${e("needle")} { opacity: .35; }
${e("level")} { display: inline-flex; align-items: center; gap: 5px; }
${e("level")}::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--fg-3); }
${e("level")}[data-level="good"]::before { background: var(--ok); }
${e("level")}[data-level="warn"]::before { background: var(--amber); border-radius: 1px; }
${e("level")}[data-level="bad"]::before { background: var(--tx); border-radius: 0; transform: rotate(45deg); }

/* Meters */
${e("meters")} { display: grid; grid-template-columns: minmax(260px, 5fr) minmax(0, 7fr); gap: 14px; }
${e("gauge-card")} { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 12px 14px 8px; }
${e("gauge-svg")} { width: 100%; height: auto; display: block; }
${e("gauge-text")} { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
${e("meters-side")} { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
${e("meters-pair")} { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
${e("stats")} { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
${e("stat-label")} { font-size: 12px; color: var(--fg-2); }
${e("stat-value")} { font-size: 22px; color: var(--fg-0); margin-top: 2px; }
${e("stat-value")} ${e("unit")} { font-size: 12px; }
${e("stat-text")} { font-size: 14px; font-weight: 600; color: var(--fg-0); margin-top: 6px; }

/* Bars */
${e("bars-view")} { display: flex; flex-direction: column; gap: 14px; }
${e("bar-card")} { display: grid; grid-template-columns: 170px minmax(0, 1fr); gap: 20px; align-items: center; padding: 16px 20px; }
${e("bar-value")} { font-size: 44px; font-weight: 500; line-height: 1.05; color: var(--fg-0); }
${e("bar-value")} ${e("unit")} { font-size: 16px; }
${e("segs")} { display: flex; gap: 3px; height: 34px; }
${e("segs")} span { flex: 1; border-radius: var(--r-xs); transition: background var(--dur-fast) linear, opacity var(--dur-fast) linear; }
${e("ticks")} { position: relative; height: 16px; margin-top: 6px; font-family: var(--font-mono); font-size: 11px; color: var(--fg-2); }
${e("ticks")} span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
${e("ticks")} span:first-child { transform: none; }
${e("ticks")} span:last-child { transform: translateX(-100%); }

/* Settings drawer */
${e("scrim")} { position: absolute; inset: 0; background: ${veil(55)}; z-index: 5; border: 0; padding: 0; cursor: default; }
${e("drawer")} { position: absolute; top: 0; right: 0; bottom: 0; width: min(420px, 100%); z-index: 6; background: var(--bg-2);
  border-left: 1px solid var(--panel-border); display: flex; flex-direction: column; }
${r}[data-flow="auto"] ${e("drawer")} { position: relative; width: 100%; border-left: 0; border-top: 1px solid var(--panel-border); }
${r}[data-flow="auto"] ${e("scrim")} { display: none; }
${e("drawer-head")} { display: flex; align-items: center; gap: 10px; padding: 10px 12px 8px; }
${e("drawer-title")} { margin: 0; font-size: 14px; font-weight: 700; color: var(--fg-0); flex: 1; }
${e("drawer-tabs")} { padding: 0 12px 6px; }
${e("drawer-body")} { flex: 1; overflow: auto; padding: 4px 12px 16px; display: flex; flex-direction: column; gap: 10px; }
${e("section-title")} { margin: 8px 0 0; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: var(--fg-2); font-weight: 600; }
${e("field")} { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
${e("field-name")} { color: var(--fg-1); }
${e("seg")} { display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--bg-inset); flex-wrap: wrap; }
${e("seg-btn")} { min-height: 26px; padding: 2px 10px; border: 0; border-radius: var(--r-xs); background: transparent; color: var(--fg-2); cursor: pointer; }
${e("seg-btn")}:hover:not(:disabled) { color: var(--fg-0); }
${e("seg-btn")}[aria-pressed="true"] { background: var(--bg-3); color: var(--fg-0); font-weight: 600; box-shadow: inset 0 -2px 0 var(--accent); }
${e("seg-btn")}[data-pending] { box-shadow: inset 0 -2px 0 var(--amber); font-style: italic; }
${e("seg-btn")}:disabled { cursor: default; opacity: .55; }
${e("note")} { margin: 0; color: var(--fg-2); font-size: 12px; line-height: 1.5; }
${e("check")} { display: inline-flex; align-items: center; gap: 8px; color: var(--fg-1); cursor: pointer; min-height: 24px; }
${e("toolbar")} { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
${e("steps")} { margin: 0; padding-left: 18px; color: var(--fg-1); display: flex; flex-direction: column; gap: 4px; }
${e("code")} { font-family: var(--font-mono); font-size: 11px; padding: 1px 5px; border-radius: var(--r-xs); background: var(--bg-inset); border: 1px solid var(--line); color: var(--fg-0); overflow-wrap: anywhere; }

/* Debug */
${e("kv")} { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 3px 12px; margin: 0; font-size: 12px; }
${e("kv-name")} { color: var(--fg-2); }
${e("kv-value")} { margin: 0; overflow-wrap: anywhere; color: var(--fg-0); }
${e("log")} { height: 220px; overflow: auto; margin: 0; padding: 6px 8px; border-radius: var(--r-md); background: var(--bg-inset); border: 1px solid var(--line);
  font-family: var(--font-mono); font-size: 11px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--fg-1); }
${e("log-line")}[data-kind="Tx"] { color: var(--accent-bright); }
${e("log-line")}[data-kind="Info"] { color: var(--fg-2); }
${e("log-line")}[data-kind="Error"] { color: var(--fg-0); font-weight: 600; }
${e("log-line")}[data-kind="Error"]::before { content: "! "; color: var(--tx); }
${e("log-time")} { color: var(--fg-3); margin-right: 8px; }
${e("raw")} { font-family: var(--font-mono); font-size: 11px; padding: 5px 8px; border-radius: var(--r-sm); background: var(--bg-inset); border: 1px solid var(--line); overflow-wrap: anywhere; color: var(--fg-0); }

@container (max-width: 760px) {
  ${e("meters")} { grid-template-columns: 1fr; }
  ${e("bar-card")} { grid-template-columns: 1fr; gap: 10px; }
}
@container (max-width: 480px) {
  ${e("meters-pair")} { grid-template-columns: 1fr; }
  ${e("stats")} { grid-template-columns: 1fr 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  ${e("needle")}, ${e("segs")} span, ${e("strip-bar")} span { transition: none; }
  /* No pulsing: the alarm frame stays solid. */
  ${e("alarm-frame")} { animation: none; opacity: 1; }
}
`;
