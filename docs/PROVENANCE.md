# Where the code comes from

Everything in this repository was written for it, except the parts listed
here. All of it is GPL-2.0-or-later.

## From the GM-102 Watt Meter desktop app

Same author (KQ4WLR), https://github.com/AlarmGuyPro/GM102WattMeter, taken at
commit `51ae66d2f99caf37240630aa052c023081cbee04` (0.9.0 beta 3).

Copied with only an SPDX license line added at the top:

| Here | In the app |
|---|---|
| `src/Gm102WattMeter/Protocol/*.cs` | `src/GM102.Protocol/*.cs` |
| `src/Gm102WattMeter/Core/IMeterTransport.cs`, `MeterSession.cs`, `SimulatedTransport.cs`, `TrafficLog.cs` | `src/GM102.Core/` (same names) |

Adapted (same ideas and much of the same code, changed for Zeus):

| Here | In the app | What changed |
|---|---|---|
| `ui/src/geometry.ts` | `ui/src/geometry.ts` | SWR zone colors are Zeus tokens; zone names added |
| `ui/src/views.tsx` | `ui/src/views.tsx` | Meters, Bar Graphs and the strip only; every color is a Zeus token; no Antique or Nixie views |
| `ui/src/alarm.ts` | `ui/src/alarm.ts` | No window-level listeners; audio waits for a click or key press |
| `ui/src/a11y.tsx` | `ui/src/a11y.tsx` | Same announcements, wired to the plugin's status |
| `ui/src/settings.tsx`, `MeterPanel.tsx`, `styles.ts` | `ui/src/settings.tsx`, `debug.tsx`, `MeterPanel.tsx`, `styles.ts` | Rewritten for one Zeus panel: scoped class names, Zeus tokens only, no theme or color choices |
| `tests/Gm102WattMeter.Tests/ProtocolTests.cs` | `tests/GM102.Protocol.Tests/ProtocolTests.cs` | Ported from xUnit to the dependency-free runner |

The app's serial port code (System.IO.Ports) is deliberately not here: see
"Why not USB directly" in the README.

## From the Zeus community features catalog

https://github.com/Zeus-SDR/zeus-community-features, GPL-2.0-or-later.

| Here | There | Notes |
|---|---|---|
| `sdk/` | `sdk/` | The public plugin contracts, unchanged. Compiled against, never packaged. |
| `Directory.Build.props` | `Directory.Build.props` | Unchanged. |
| `src/Gm102WattMeter/build-package.ps1` | `templates/hello-world/build-package.ps1` | Reads the browser module from `ui/dist` and packs the operator README, license and notices. |
| `src/Gm102WattMeter/KQ4WLR.Gm102WattMeter.csproj`, `plugin.json` | `templates/hello-world/` | Started from the template. |

No private Zeus source, undocumented endpoint, DSP or radio protocol code, or
binary is used. The panel uses only `registerPanel` and `callBackend`.
