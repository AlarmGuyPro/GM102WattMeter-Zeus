// SPDX-License-Identifier: GPL-2.0-or-later
// Local preview only (never packaged): renders the real panel against a
// pretend callBackend so every state can be checked and screenshotted, or
// with ?backend=live against the plugin's real backend served by
// `dotnet run --project tests/Gm102WattMeter.Tests -- serve`.
//
//   ?scenario=normal|idle|caution|high|disconnected|error|connecting|stale|lost|loading
//   &theme=dark|light  &w=900  &h=560|auto  &display=meters|bars  &freeze=1
import { createRoot } from "react-dom/client";
import { createClient, type LinkSettings, type MeterSettings, type MeterStatus, type TrafficEntry, type ZeusPluginApi } from "../src/api";
import { MeterPanel } from "../src/MeterPanel";

const params = new URLSearchParams(location.search);
let scenario = params.get("scenario") ?? "normal";
const freeze = params.has("freeze");
document.documentElement.dataset.theme = params.get("theme") ?? "dark";
const root = document.getElementById("root")!;
if (params.get("w")) root.style.setProperty("--w", `${params.get("w")}px`);
if (params.get("h") === "auto") root.dataset.auto = "";
else if (params.get("h")) root.style.setProperty("--h", `${params.get("h")}px`);

const settings: MeterSettings = { MT: 0, SF: 1, SR: 0, PI: 0, PT: 1, HP: 1, HT: 500, SS: 10, DE: 1, MS: 0 };
let link: LinkSettings = { kind: "app", appPort: 8102, tcpHost: "", tcpPort: 4102, autoConnect: false };
let prefs: unknown = params.get("display") ? { display: params.get("display") } : null;
if (scenario === "caution" || scenario === "high") settings.SR = 1;
let frames = 0;
let seq = 0;
let recordingRx = true;
const log: TrafficEntry[] = [];
const started = Date.now();
const two = (n: number) => String(n).padStart(2, "0");

/** Forward and reflected watts for the scenario at this moment. */
function power(): [number, number] {
  const t = freeze ? 2.2 : ((Date.now() - started) / 1000) % 6;
  const keyed = t < 4;
  const wobble = freeze ? 0 : Math.sin(t * 7) * 3;
  switch (scenario) {
    case "idle": return [0, 0];
    case "caution": return keyed ? [96 + wobble, 20.4] : [0, 0];   // about 2.7 : 1
    case "high": return keyed ? [92 + wobble, 30] : [0, 0];        // about 3.7 : 1
    default: return keyed ? [100 + wobble, 1.7] : [0, 0];          // about 1.3 : 1
  }
}

function status(): MeterStatus {
  const base = { link, version: "0.9.0", discardedBytes: 0 };
  if (scenario === "disconnected")
    return { ...base, state: "Disconnected", port: null, error: null, frames: 0, lastFrameAt: null, lastRawFrame: null, reading: null, settings: null };
  if (scenario === "connecting")
    return { ...base, state: "Connecting", port: "GM-102 app", error: null, frames: 0, lastFrameAt: null, lastRawFrame: null, reading: null, settings: null };
  if (scenario === "error")
    return { ...base, state: "Error", port: "GM-102 app", frames: 0, lastFrameAt: null, lastRawFrame: null, reading: null, settings: null,
      error: "The GM-102 Watt Meter app isn't answering on port 8102. Start the app with the option --http-port 8102, or change the port here to match." };
  const stale = scenario === "stale";
  const [fwd, refl] = stale ? [0, 0] : power();
  const rho = fwd > 0 ? Math.sqrt(refl / fwd) : 0;
  const swr = fwd >= 0.1 ? (1 + rho) / (1 - rho) : null;
  if (!stale) frames++;
  const pw = (w: number) => w.toFixed(1).padStart(6, "0");
  const raw = `PF${pw(fwd)}PR${pw(refl)}MT${settings.MT}SF${settings.SF}SR${settings.SR}PI${settings.PI}PT${settings.PT}HP${settings.HP}HT${two(settings.HT / 100 - 1)}SS${two(settings.SS)}DE${settings.DE}MS${settings.MS}`;
  if (!stale && recordingRx) {
    log.push({ seq: ++seq, at: new Date().toISOString(), kind: "Rx", text: raw + "\\r\\n", hex: null });
    if (log.length > 400) log.splice(0, log.length - 400);
  }
  const full = settings.MS === 1 ? [10, 100, 1000] : [20, 200, 2000];
  return {
    ...base, state: stale ? "Stale" : "Connected", port: link.kind === "tcp" ? `${link.tcpHost}:${link.tcpPort}` : link.kind === "app" ? "GM-102 app" : "Simulator",
    error: null, frames, lastFrameAt: new Date(Date.now() - (stale ? 9000 : 0)).toISOString(), lastRawFrame: raw,
    reading: {
      forward: +fwd.toFixed(1), reflected: refl, net: +(fwd - refl).toFixed(1), swr: swr && +swr.toFixed(2),
      returnLossDb: refl > 0 && fwd > 0 ? +(10 * Math.log10(fwd / refl)).toFixed(1) : null,
      peakForward: +fwd.toFixed(1), forwardFullScale: full[settings.SF], reflectedFullScale: full[settings.SR],
    },
    settings: { ...settings },
  };
}

const json = (body: unknown, code = 200) =>
  new Response(JSON.stringify(body), { status: code, headers: { "content-type": "application/json" } });

const mock: ZeusPluginApi["callBackend"] = async (method, path, body: any) => {
  if (scenario === "loading") return new Promise<Response>(() => {});
  await new Promise((r) => setTimeout(r, 15));
  if (scenario === "lost") throw new TypeError("Failed to fetch");
  if (method === "GET" && path === "/status") return json(status());
  if (path === "/connect") {
    if (body.kind === "tcp" && body.tcpHost === "8.8.8.8")
      return json({ error: "8.8.8.8 isn't on this computer or the local network. The meter must be reached locally.", kind: "request" }, 400);
    link = { ...link, ...body, autoConnect: true };
    scenario = body.kind === "sim-swr" ? "high" : "normal";
    log.push({ seq: ++seq, at: new Date().toISOString(), kind: "Info", text: "Opened", hex: null });
    return json(status());
  }
  if (path === "/disconnect") { scenario = "disconnected"; link = { ...link, autoConnect: false }; return json(status()); }
  if (path === "/setting") {
    (settings as any)[body.tag] = body.value;
    log.push({ seq: ++seq, at: new Date().toISOString(), kind: "Tx", text: `${body.tag}${body.value}`, hex: null });
    return json({ sent: `${body.tag}${body.value}` });
  }
  if (path === "/prefs") { if (method === "PUT") { prefs = body; return json({ saved: true }); } return json(prefs); }
  if (path.startsWith("/debug/log")) {
    if (method === "DELETE") { log.length = 0; return json({ cleared: true }); }
    const after = Number(new URLSearchParams(path.split("?")[1] ?? "").get("after") ?? 0);
    return json({ entries: log.filter((e) => e.seq > after), recordingRx });
  }
  if (path === "/debug/record") { recordingRx = !!body.rx; return json({ recordingRx }); }
  return json({ error: "Not in the preview", kind: "request" }, 404);
};

// The same thing Zeus's callBackend does, for the dev host only.
const live: ZeusPluginApi["callBackend"] = (method, path, body) =>
  fetch(`/api/plugins/io.github.alarmguypro.gm102wattmeter${path}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const api: ZeusPluginApi = { registerPanel() {}, callBackend: params.get("backend") === "live" ? live : mock };
createRoot(root).render(<MeterPanel client={createClient(api)} />);
