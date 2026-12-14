<!--
Draft for the listing pull request on Zeus-SDR/zeus-community-features.
Title: feat(registry): add io.github.alarmguypro.gm102wattmeter 0.9.0
Replace every <...>, tick only what is true, and attach the pictures from
docs/screenshots. Delete this comment before posting.
-->
## Community feature release

- Feature ID: io.github.alarmguypro.gm102wattmeter
- Version: 0.9.0
- Source repository (public, matches `source.repository`): https://github.com/AlarmGuyPro/GM102WattMeter-Zeus
- Source commit (matches `source.commit`, contains `zeus-build.json`): `<40-character commit>` (tag `v0.9.0`)
- Contributor intake GitHub Releases HTTPS ZIP (matches `source.package`): https://github.com/AlarmGuyPro/GM102WattMeter-Zeus/releases/download/v0.9.0/io.github.alarmguypro.gm102wattmeter-0.9.0.zip
- SHA-256 (lowercase): `<sha256>`
- Expected Zeus-SDR custody URL: https://github.com/Zeus-SDR/zeus-community-features/releases/download/community-io.github.alarmguypro.gm102wattmeter-v0.9.0/io.github.alarmguypro.gm102wattmeter-0.9.0.zip
- Platforms: any (fully managed; no native code, no P/Invoke, no NuGet dependencies, only the .NET and ASP.NET Core shared frameworks)

## Submission checklist

- [ ] This pull request adds one feature or one new version of one feature.
- [ ] This listing pull request changes only `registry.json`.
- [ ] The entry uses `channel: "community"`, `verified: false`, and no
      `subscription` field.
- [ ] The new version includes `source` with the public repository, the full
      commit SHA the ZIP was built from, and the intake ZIP URL.
- [ ] That commit contains a `zeus-build.json` rebuild contract, a
      `global.json` pinning one exact SDK with `rollForward: "disable"`, and a
      `packages.lock.json` beside every project with NuGet packages, and the
      ZIP was built from that exact commit with that SDK.
- [ ] The embedded `plugin.json` and catalog agree on ID, version, SDK ABI, and
      minimum SDK version.
- [ ] The intake ZIP is the exact locally tested artifact, is available over
      HTTPS, and will not be replaced at this versioned URL.
- [ ] The public source repository contains the complete corresponding source,
      build files, license, notices, and a tag or commit for this exact version.
- [ ] The feature uses only the public SDK/browser API and does not contain,
      reconstruct, or depend on private Zeus logic or undocumented endpoints.
- [ ] PureSignal is untouched and the feature never auto-keys a transmitter.
- [ ] Capabilities and permissions are complete and no broader than necessary.
- [ ] Package license, third-party notices, manifest, and catalog metadata agree.
- [ ] UI CSS follows the token, selector-scoping, theme, scaling, keyboard, and
      state guidance in `CONTRIBUTING.md`, or this feature has no UI.
- [ ] For a visual feature, I attached the required dark/light, normal/narrow,
      200%-scaling, keyboard-focus, and applicable state screenshots below.
- [ ] I installed the ZIP locally and tested the declared platforms and operator
      states. Results are described below.
- [ ] All contributor-side commands in "Required local checks" pass. I
      understand the custody-download check becomes green only after maintainer
      intake.
- [ ] I will explain any Package security scan or Source rebuild finding in
      this pull request rather than changing tools, workflows, or the scanner
      allowlist.

## Capability and safety review

**What it is.** A panel for the GM-102 SWR & wattmeter kit: forward and
reflected power, SWR, net power and return loss, an SWR alarm, and the
meter's own settings (meter face, scales, peak hold, screen saver).

**Capabilities**
- `NetworkAccess` (`permissions.network: true`). Two uses, both
  operator-chosen in the panel:
  - The GM-102 Watt Meter desktop app on the same computer: HTTP to
    `127.0.0.1:<port>` only (default 8102), no proxy, redirects not followed.
    It reads the app's status stream and posts setting commands to the app.
  - A serial-to-network server (ser2net, socat, a device server): one raw
    TCP connection to the address and port the operator enters. Every
    address, including each one a name resolves to, must be loopback, RFC
    1918, link-local or IPv6 unique-local, and the connection is made to the
    checked address. Anything else is refused. Loopback is allowed on purpose,
    for a serial server on the same computer.
  - No Internet hosts, no discovery, no scanning, no listening sockets.
- `PersistSettings`: the connection (kind, address, ports, reconnect at
  start) and the panel's display and alarm choices. No credentials exist.
- No file-system read or write. No audio, logbook or other capability.

**Radio control and transmit**
- No `ReadRadioState` and no `ControlRadio`: the plugin has no access to the
  radio at all. It never keys a transmitter or changes any radio setting.
  PureSignal is not referenced.
- The SWR alarm shows a frame and a label and can play a tone in the browser.
  It changes nothing on the radio or the meter.
- The only things it can change are the GM-102's own settings, and only when
  the operator picks one. Commands are built from a fixed table (tag plus a
  range-checked number); free text can't be sent.

**Serial port**
- The package does not open a serial port. It contains no P/Invoke, no
  native library and no `System.IO.Ports`. The meter's bytes arrive over the
  network from a program that holds the port. If serial access is ever
  allowed for community features, a direct transport could be added in a
  later version.

**Debug view**
- Memory only, the newest 1,500 lines, cleared when Zeus closes. It holds the
  meter's status strings and the commands sent. Nothing is written to disk.

**Provenance**
- `sdk/Zeussdr.Zeus.Plugins.Contracts` is vendored unchanged from this
  repository for compilation only (not in the ZIP).
- The meter protocol, session, simulator and traffic log, and parts of the
  panel, come from my own GM-102 Watt Meter desktop app
  (https://github.com/AlarmGuyPro/GM102WattMeter, GPL-2.0-or-later). The
  source repository's `docs/PROVENANCE.md` lists the files and the commit.
- The protocol follows the kit's published manual (rev 1.6). No vendor code.

## Validation evidence

- Build and tests: .NET SDK 10.0.116 (pinned in `global.json`); 43/43 tests
  pass (protocol, serial-over-TCP against a pretend server, the app link
  against a pretend app, the local-address rule, every endpoint with the
  plugin mounted the way Zeus mounts it). CI builds, tests and packages on
  Linux x64 and arm64, Windows x64, macOS arm64 and x64: `<link to the CI run for the release commit>`.
- Catalog checks against this ZIP from catalog `main` at `<catalog commit>`:
  - `verify-source-build.ps1` from a fresh clone of the release commit: `<result>`
  - `PackageSecurityScan scan`: `<result>` (expected: clear, 0 fail, 0 review, 3 info)
  - `validate-package.ps1`, `validate-registry.ps1`,
    `validate-community-submission.ps1`, the schema checks and the rest of
    "Required local checks": `<result>`
- Installed in Zeus and tested on: `<each OS and architecture actually tested, with the Zeus version>`
- Real GM-102: `<what was tested: through the app, through a serial server, which settings>`
- Failure states checked: app not running, app running but not connected to
  the meter, another program on the port, serial server refusing, meter
  silent (No Data), an Internet address entered, the plugin unreachable from
  the panel.
- Not tested: `<be exact; for example Windows arm64, Firefox, Safari>`

### UI screenshots (required for visual features)

`<attach the files from docs/screenshots in the source repository>`

These are from the feature's local preview with stand-in token values, at 2x.
`<Add or replace with pictures taken inside Zeus if you have them.>`

- Dark / light, normal: meters-dark.png, meters-light.png, bars-dark.png, bars-light.png
- Narrow: narrow-dark.png, narrow-not-connected-light.png; short: short-dark.png; smallest: strip-dark.png; host box with no height: auto-height-dark.png
- 200% scaling: zoom-200-dark.png, zoom-200-settings-light.png
- Keyboard focus: keyboard-focus-dark.png, keyboard-focus-light.png
- Loading: loading-dark.png, connecting-dark.png
- Empty / disconnected: not-connected-dark.png, not-connected-light.png, idle-dark.png
- Error: cant-connect-dark.png, cant-connect-light.png, not-connected-network-dark.png (refused address), plugin-unreachable-dark.png
- Unavailable / stale: no-data-dark.png
- Warning: swr-caution-dark.png, swr-caution-light.png
- Danger: swr-high-dark.png, swr-high-light.png (this is a high-SWR warning; the feature has no transmit state of its own)
- Selected and settings: settings-meter-dark.png, settings-alerts-light.png, settings-debug-dark.png

## Review and publication

Maintainer custody gate (completed by either maintainer after content review):

- [ ] Source, provenance, permissions, UI, licensing, and operator-safety
      evidence have been reviewed.
- [ ] Package security scan and Source rebuild matches package are green, and
      every review finding (and the `security-review-required` label, if set)
      has been resolved by reading the source.
- [ ] The protected-main custody workflow mirrored and re-downloaded the exact
      SHA-256-verified bytes without executing feature code.
- [ ] `registry.json` uses the resulting immutable Zeus-SDR custody URL and all
      required checks are green.

I understand that either Douglas J. Cerrato (KB2UKA / `@Kb2uka`) or Christian
Suarez (N9WAR / `@iamexemplar`) may validate and merge this contribution. After
merge to protected `main`, Zeus will include the listing in
**Features → Community** after its catalog cache refreshes; users must still
choose to install it.
