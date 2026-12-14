# What has been tested

Written for 0.9.0. Update it as things are checked.

## Tested

| What | Where | How |
|---|---|---|
| Meter protocol: parsing, framing, commands, SWR math | Linux x64 (dev container) | Unit tests |
| Session: reconnect, stale detection, peak hold | Linux x64 | Tests against the built-in simulators |
| Serial-over-TCP transport: readings, settings, refused, silent server, local-address rule | Linux x64 | Tests against a pretend serial server on 127.0.0.1 |
| GM-102 app transport: readings, settings, app not connected, app error, wrong program on the port, app closing | Linux x64 | Tests against a pretend app with the same Host and header checks |
| Every backend endpoint, saved settings, restart, damaged settings | Linux x64 | Tests with the plugin hosted the way Zeus mounts it |
| The real GM-102 Watt Meter app (0.9.0 beta 3, built from source, headless, its own simulator) feeding the plugin; a setting changed from the panel arriving in the app | Linux x64 | By hand with the dev host and a headless browser |
| The panel: every state, dark and light, wide, narrow, short, strip, no host height, 200% zoom, keyboard focus, reduced motion | Chromium (headless), React 19 and React 18 | Preview page, pretend backend; pictures in `docs/screenshots` |
| Zeus package validator and security scan | Linux x64 | Catalog tools at commit `b2bde14`: valid, scan clear |
| Zeus rebuild-from-source check | Linux x64 | See `docs/CATALOG-SUBMISSION.md` |
| Build, tests, package, validator and scan | Linux x64 and arm64, Windows x64, macOS arm64 and x64 | GitHub Actions on every push (see the Actions tab for the result of a given commit) |

## Not tested yet

These need the operator's station. Until they are done, the listing should
not claim them.

1. **Inside Zeus at all.** The plugin has only run in the test host, which
   mounts it the same way but is not Zeus. Check on each system you want to
   claim (Windows, Linux, macOS): it installs from the ZIP, the panel appears
   under Meters, it connects, settings save across a Zeus restart, and
   disabling the feature stops it cleanly.
2. **Real Zeus theme.** The screenshots use stand-in colors. Look at the panel
   in Zeus's dark and light themes: text contrast, the alarm frame, the
   selected-tab underline, and the reflected-power color.
3. **Real GM-102 through the app** (Windows is the operator's setup): start
   the app with `--http-port 8102`, connect it to the meter, connect the
   panel. Check the readings match the meter's screen while transmitting into
   a dummy load, that each setting in Settings, Meter changes the meter, and
   that closing the app shows "isn't answering" and reopening it recovers by
   itself.
4. **Real GM-102 through ser2net or socat.** The README examples are
   untested. Check readings arrive, a setting change works, and unplugging
   the meter is reported.
5. **Update rate.** Through the app the panel gets at most 20 readings a
   second from the app and asks about 8 times a second while transmitting.
   Check the needle feels right on SSB and CW.
6. **Alarm tone in Zeus's own window.** The tone needs the browser's audio to
   be allowed; check it sounds after one click in Zeus.
7. **Windows arm64.** Never built or run there (no CI runner used). The
   package is managed code only, so it should work, but it is untested.
8. **Firefox and Safari.** Only Chromium was used. Matters only if Zeus is
   used from those browsers.

## Carried over from the desktop app

The app's own open hardware questions apply here too, since the protocol code
is the same (see `docs/HARDWARE-TESTING.md` in the app's repository): whether
commands need a line ending, the code for the Digital meter face (assumed
`MT2`), and whether `DE` can be set from the computer.
