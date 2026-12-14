// SPDX-License-Identifier: GPL-2.0-or-later
// Bundles the GM-102 panel as one ESM module. React is provided by the Zeus
// host, so `react` and `react/jsx-runtime` stay external.
import { build } from "esbuild";

const preview = process.argv.includes("--preview");

await build({
  entryPoints: ["src/index.tsx"],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  external: ["react", "react/jsx-runtime"],
  // Kept outside the .NET project folder, as the catalog's rebuild check requires.
  outfile: "dist/gm102wattmeter.js",
  legalComments: "inline",
  minify: false,
  sourcemap: false,
  banner: { js: "// SPDX-License-Identifier: GPL-2.0-or-later\n// GM-102 Watt Meter for Zeus (c) KQ4WLR. Source: https://github.com/AlarmGuyPro/GM102WattMeter-Zeus" },
  logLevel: "info",
});

if (preview) {
  // Local-only harness with a pretend backend, used to check every state and
  // take the review screenshots. Never packaged.
  await build({
    entryPoints: ["preview/preview.tsx"],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    outfile: "preview/dist/preview.js",
    logLevel: "info",
  });
}
