# GM-102 Watt Meter for Zeus

A [Zeus SDR](https://zeussdr.com) community feature for the **GM-102 SWR &
Wattmeter** kit. It adds a panel to Zeus that shows forward and reflected
power, SWR, net power and return loss, and lets you change the meter's own
settings.

By KQ4WLR, GPL-2.0-or-later. It is the Zeus companion to the
[GM-102 Watt Meter desktop app](https://github.com/AlarmGuyPro/GM102WattMeter)
and shares its meter code.

| Meters | Bar graphs (light theme) |
|---|---|
| ![Meters](docs/screenshots/meters-dark.png) | ![Bar graphs](docs/screenshots/bars-light.png) |
| **SWR alarm** | **Meter settings** |
| ![SWR high alarm](docs/screenshots/swr-high-dark.png) | ![Meter settings](docs/screenshots/settings-meter-dark.png) |

The pictures are from the local preview with stand-in theme colors, not from
inside Zeus. In Zeus the panel takes its colors and fonts from your theme.

**Status: 0.9.0, not released yet.** It has been tested with simulated meters
only, not yet inside Zeus and not yet with a real GM-102 through the plugin.
See [docs/HARDWARE-TESTING.md](docs/HARDWARE-TESTING.md).

## For operators

How to connect the meter, what each setting does, and what to do when
something doesn't work is in the guide that ships inside the package:
[src/Gm102WattMeter/README.md](src/Gm102WattMeter/README.md).

In short: the panel reads the meter through the GM-102 Watt Meter app running
on the same computer (start the app with `--http-port 8102`), or through a
serial-to-network server on your local network. It reads the meter only and
never touches the radio.

## How it fits together

```
GM-102 ── USB ── GM-102 Watt Meter app ── 127.0.0.1 ──┐
GM-102 ── USB ── ser2net / socat ── local network ────┼── plugin backend ── callBackend ── panel
                              built-in simulators ────┘   (in Zeus)                        (in Zeus)
```

- `src/Gm102WattMeter/` is the backend (.NET 10). `Protocol/` and `Core/` are
  the meter protocol and session from the desktop app. `Link/` holds the two
  transports. `Api/` is the HTTP surface Zeus mounts under
  `/api/plugins/io.github.alarmguypro.gm102wattmeter/`.
- `ui/` is the panel (React, TypeScript), built to one ESM module. It uses
  only `registerPanel` and `callBackend`, only the public Zeus style tokens,
  and class names under `io-github-alarmguypro-gm102wattmeter`.
- `sdk/` is the public Zeus plugin contract, copied unchanged from the
  catalog. It is compiled against and never packaged.
- `tests/` is a dependency-free test runner: protocol, both transports
  against a pretend app and a pretend serial server, and every endpoint.

The plugin declares `NetworkAccess` and `PersistSettings` and nothing else.
It has no radio capability, so Zeus gives it no way to read or change the
radio.

### Why it doesn't open the USB port itself

The catalog's security scan rejects P/Invoke and native libraries, and .NET's
`System.IO.Ports` needs one or the other on every operating system. Reading
the port as a plain file can't set the port up, and on Windows the meter
sends nothing until DTR is raised. So for now the bytes arrive over the
network from something that is allowed to hold the port. Everything behind
`IMeterTransport` is the same either way, so a direct serial transport can be
added if the Zeus maintainers allow it
([catalog issue 20](https://github.com/Zeus-SDR/zeus-community-features/issues/20)
asks the same question for another feature).

## Building

Needs the .NET SDK pinned in `global.json`, Node.js 22 and PowerShell 7.

```sh
(cd ui && npm ci --ignore-scripts && npm run typecheck && npm run build)
dotnet build Gm102WattMeter.Zeus.slnx -c Release
dotnet run --project tests/Gm102WattMeter.Tests -c Release
pwsh src/Gm102WattMeter/build-package.ps1
```

The ZIP and its `.sha256` land in `artifacts/io.github.alarmguypro.gm102wattmeter/`.

### Trying the panel without Zeus

```sh
(cd ui && npm run preview)
dotnet run --project tests/Gm102WattMeter.Tests -c Release -- serve 5102
```

Open http://127.0.0.1:5102/?backend=live for the real backend with the
preview page, or http://127.0.0.1:5102/?scenario=high for a pretend backend
(`normal`, `idle`, `caution`, `high`, `disconnected`, `connecting`, `error`,
`stale`, `lost`, `loading`; add `&theme=light`, `&w=420&h=640`, `&h=auto`).
This is a development aid only; it is not how Zeus hosts the plugin.

## Releasing and the Zeus catalog

[docs/CATALOG-SUBMISSION.md](docs/CATALOG-SUBMISSION.md) has the steps, the
registry entry and the checks the catalog asks for.

## License

GPL-2.0-or-later. See [LICENSE](LICENSE),
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and
[docs/PROVENANCE.md](docs/PROVENANCE.md).
