// SPDX-License-Identifier: GPL-2.0-or-later
// Regenerates docs/screenshots/*.png from the local preview (the real panel
// against a pretend backend, with stand-in theme tokens). Build it first:
//   cd ui && npm ci && npm run preview
// then: node tools/screenshots/shots.mjs
// Needs Playwright with a Chromium browser (npm i playwright; npx playwright install chromium).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const dir = path.join(repo, "ui/preview");
const out = process.env.SHOTS_OUT ?? path.join(repo, "docs/screenshots");
fs.mkdirSync(out, { recursive: true });

const server = http.createServer((req, res) => {
  let url = new URL(req.url, "http://x").pathname;
  if (url === "/") url = "/index.html";
  const file = path.join(dir, url);
  if (!file.startsWith(dir) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": url.endsWith(".js") ? "text/javascript" : "text/html" });
  fs.createReadStream(file).pipe(res);
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const problems = [];

/** Opens the preview, runs the steps, and saves a picture of the panel box. */
async function shot(name, query, { steps, scale = 2, viewport = { width: 1000, height: 760 }, reducedMotion = "reduce", wait = 1300 } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, reducedMotion });
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") problems.push(`${name}: ${m.text()}`); });
  await page.goto(`${base}/?${query}`);
  await page.waitForTimeout(wait);
  if (steps) await steps(page);
  await page.locator("#root").screenshot({ path: path.join(out, `${name}.png`) });
  await context.close();
  console.log(`  ${name}`);
}

const settings = (tab) => async (page) => {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  if (tab) await page.getByRole("tab", { name: tab }).click();
  await page.waitForTimeout(1300);
};

// Normal, in both themes and both displays
await shot("meters-dark", "scenario=normal&freeze=1");
await shot("meters-light", "scenario=normal&freeze=1&theme=light");
await shot("bars-dark", "scenario=normal&freeze=1&display=bars");
await shot("bars-light", "scenario=normal&freeze=1&display=bars&theme=light");
await shot("idle-dark", "scenario=idle");
// Warning and danger
await shot("swr-caution-dark", "scenario=caution&freeze=1");
await shot("swr-caution-light", "scenario=caution&freeze=1&theme=light&display=bars");
await shot("swr-high-dark", "scenario=high&freeze=1");
await shot("swr-high-light", "scenario=high&freeze=1&theme=light&display=bars");
// Empty, loading, error, disconnected
await shot("not-connected-dark", "scenario=disconnected");
await shot("not-connected-light", "scenario=disconnected&theme=light");
await shot("not-connected-network-dark", "scenario=disconnected", {
  steps: async (page) => {
    await page.getByLabel("Connect Through").selectOption("tcp");
    await page.getByLabel("Address").fill("8.8.8.8");
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await page.waitForTimeout(400);
  },
});
await shot("loading-dark", "scenario=loading");
await shot("connecting-dark", "scenario=connecting");
await shot("cant-connect-dark", "scenario=error");
await shot("cant-connect-light", "scenario=error&theme=light");
await shot("no-data-dark", "scenario=stale");
await shot("plugin-unreachable-dark", "scenario=lost");
// Settings
await shot("settings-meter-dark", "scenario=normal&freeze=1", { steps: settings("Meter") });
await shot("settings-alerts-light", "scenario=normal&freeze=1&theme=light", { steps: settings("Alerts") });
await shot("settings-debug-dark", "scenario=normal", { steps: settings("Debug") });
// Sizes: narrow, short, tiny, no height from the host, and 200% zoom
await shot("narrow-dark", "scenario=normal&freeze=1&w=420&h=640");
await shot("narrow-not-connected-light", "scenario=disconnected&theme=light&w=360&h=640");
await shot("short-dark", "scenario=normal&freeze=1&w=640&h=300");
await shot("strip-dark", "scenario=high&freeze=1&w=320&h=170");
await shot("auto-height-dark", "scenario=normal&freeze=1&w=700&h=auto", { viewport: { width: 1000, height: 1200 } });
await shot("zoom-200-dark", "scenario=normal&freeze=1&w=500&h=380", { scale: 4, viewport: { width: 500, height: 380 } });
await shot("zoom-200-settings-light", "scenario=normal&freeze=1&theme=light&w=500&h=380", { scale: 4, viewport: { width: 500, height: 380 }, steps: settings("Meter") });
// Keyboard focus
await shot("keyboard-focus-dark", "scenario=disconnected", {
  steps: async (page) => { for (let i = 0; i < 5; i++) await page.keyboard.press("Tab"); },
});
await shot("keyboard-focus-light", "scenario=normal&freeze=1&theme=light", {
  steps: async (page) => { for (let i = 0; i < 2; i++) await page.keyboard.press("Tab"); },
});

await browser.close();
server.close();
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`screenshots written to ${path.relative(process.cwd(), out)}`);
