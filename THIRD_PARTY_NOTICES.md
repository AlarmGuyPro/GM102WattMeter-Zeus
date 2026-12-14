# Third-party notices

GM-102 Watt Meter for Zeus is licensed under GPL-2.0-or-later (see `LICENSE`).

## Bundled in the package

Nothing from a third party. The package contains only the plugin's own
assembly, its browser module, `plugin.json`, this file, the README and the
license.

## Code shared with the GM-102 Watt Meter desktop app

The meter protocol (`src/Gm102WattMeter/Protocol`), the session, simulator and
traffic log (`src/Gm102WattMeter/Core`), and parts of the panel (`ui/src`)
come from the GM-102 Watt Meter desktop app by the same author (KQ4WLR),
GPL-2.0-or-later, https://github.com/AlarmGuyPro/GM102WattMeter. See
`docs/PROVENANCE.md` for the exact files and commit.

## Used at build or run time, not bundled

- **Zeus plugin contracts** (`sdk/Zeussdr.Zeus.Plugins.Contracts`),
  GPL-2.0-or-later, © Douglas J. Cerrato (KB2UKA), Christian Suarez (N9WAR)
  and contributors. Vendored unchanged from
  https://github.com/Zeus-SDR/zeus-community-features for compilation; the
  Zeus host supplies the assembly at run time.
- **.NET and ASP.NET Core shared frameworks** (MIT), provided by the Zeus host.
- **React** (MIT), provided by the Zeus host. The UI module imports it and
  does not bundle it.
- **esbuild** (MIT) and **TypeScript** (Apache-2.0), build tools only.

## Meter protocol

The GM-102's serial protocol (status string and setting commands) follows the
kit's published manual (rev 1.6). No GM-102 firmware or other vendor code is included.
