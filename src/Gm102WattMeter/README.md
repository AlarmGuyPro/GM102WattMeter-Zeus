# GM-102 Watt Meter for Zeus 0.9.0

A Zeus panel for the **GM-102 SWR & Wattmeter** kit. It shows forward and
reflected power, SWR, net power and return loss, and lets you change the
meter's own settings from Zeus.

By KQ4WLR. GPL-2.0-or-later. Source and issues:
https://github.com/AlarmGuyPro/GM102WattMeter-Zeus

This is a community feature. It is not made or supported by the Zeus
maintainers or by the makers of the GM-102.

## What it does and doesn't do

- It reads the meter and can change the meter's own settings (meter face,
  scales, peak hold, screen saver).
- It never touches the radio. It asks Zeus for no radio access at all, so it
  can't key the transmitter, change frequency or power, or read radio state.
  The SWR alarm only shows and sounds a warning; it changes nothing.
- It talks only to this computer and your local network. Internet addresses
  are refused.

## Connecting to the meter

A Zeus community feature isn't allowed to open a USB serial port itself (see
"Why not USB directly" below), so the panel reaches the meter in one of these
ways. Pick one under **Connect Through**.

### 1. Through the GM-102 Watt Meter app (same computer)

The desktop app (https://github.com/AlarmGuyPro/GM102WattMeter, 0.9.0 beta 3
or later) keeps the meter's USB port and shares its readings with Zeus.

1. Start the app with the option `--http-port 8102`.
   - **Windows:** right-click the app's shortcut, choose Properties, and add
     ` --http-port 8102` to the end of the Target box, after the closing quote.
   - **macOS and Linux:** run `./GM102WattMeter --http-port 8102`.
2. In the app, connect to the meter as usual.
3. In the Zeus panel, choose **GM-102 Watt Meter app on this computer**, leave
   the port at 8102, and press **Connect**.

Both show the same readings, and a setting changed in one shows up in the
other. You can minimize the app (on Windows it can sit in the system tray).
Without the option the app picks a different port every time it starts, so
Zeus can't find it. Any free port number works as long as both sides match.

### 2. Through a serial-to-network server

For a meter plugged in to a computer running ser2net, socat or a similar
program, or to a serial device server. The server must pass the data through
unchanged (raw mode), at 115200 baud, 8 data bits, no parity, 1 stop bit, and
should raise both DTR and RTS when it opens the port (Linux does this by
default). DTR on with RTS off can make the meter drop off USB until it is
power cycled. The address must be on this computer or your local network.

Examples for a Linux computer where the meter is `/dev/ttyACM0`. Neither has
been checked with a real meter yet; please report how you get on.

ser2net 4 (`/etc/ser2net.yaml`):

```yaml
connection: &gm102
  accepter: tcp,4102
  connector: serialdev,/dev/ttyACM0,115200n81,local
  options:
    kickolduser: true
```

socat:

```sh
socat TCP-LISTEN:4102,reuseaddr,fork FILE:/dev/ttyACM0,b115200,raw,echo=0
```

These servers have no password. Anything on your network that can reach the
port can read the meter and change its settings. If Zeus runs on the same
computer, make the server listen on 127.0.0.1 only (ser2net: `accepter:
tcp,localhost,4102`; socat: `TCP-LISTEN:4102,bind=127.0.0.1,reuseaddr,fork`).

Then choose **Serial-to-network server**, enter the address and port, and
press **Connect**.

### 3. Simulator

**Simulator (no hardware)** is a pretend meter that keys up for four seconds
in every six, so you can try the panel with nothing plugged in. **Simulator
(high SWR)** steps through high SWR so you can see and hear the alarm.

The panel remembers the connection and reconnects when Zeus starts.
**Disconnect** stops that.

## The panel

- **Meters** or **Bar Graphs**: two ways to show the same readings. When the
  panel is made small it shows only forward power and SWR.
- The pill beside the title shows the state in words: Connected, Connecting,
  No Data (the link is open but the meter has gone quiet), Can't Connect, or
  Not Connected.
- The SWR reading is marked Good (under 1.5), Fair (1.5 to 2) or Poor (2 and
  over), by a word and a shape as well as by color.
- Colors, fonts, and light or dark all follow your Zeus theme.

## Settings

Open with the sliders button.

- **Meter:** the GM-102's own settings, the same as on its screen. They are
  greyed out until the meter is connected. A choice shows "…" until the meter
  reports it back.
- **Alerts:** the SWR alarm. Caution above 2.5 : 1 and High above 3.0 : 1 by
  default; both can be changed. The alarm runs only while there is 1 W or more
  of forward power, and SWR must stay over the level for half a second. It
  shows a frame and a label on the panel and can play a tone on this computer
  (the bell button mutes it). The browser only allows the tone after you have
  clicked or pressed a key in the Zeus window.
- **Debug:** connection details, the last status string from the meter, and a
  log of what was received and sent. Kept in memory only (the last 1,500
  lines) and cleared when Zeus closes.

## Keyboard and screen readers

Every control has a label and works from the keyboard. With the focus inside
the panel: **R** reads the current forward power, reflected power and SWR
aloud, **M** mutes or unmutes the alert tone, **Esc** closes Settings. The
keys do nothing while the focus is elsewhere in Zeus. The reading is spoken
shortly after you key up, and alarms are spoken at once (Settings, Alerts
turns this off). The system's "reduce motion" setting stops the alarm frame
from pulsing.

## What it stores and sends

- Stored in Zeus's own settings for this feature: how you connect (kind,
  address, ports), whether to reconnect at start, and your display and alarm
  choices. No passwords; there are none.
- Sent over the network: only the connection to the app on this computer
  (127.0.0.1) or to the serial server address you entered. Nothing goes to
  the Internet, and there is no telemetry.

## Permissions

- **NetworkAccess:** to reach the GM-102 app on this computer or a serial
  server on your local network. Every address is checked first; anything that
  isn't this computer or a private or link-local address is refused.
- **PersistSettings:** to remember the connection and your display choices.

No radio, audio, file or other permission is requested.

## Problems

- **"The GM-102 Watt Meter app isn't answering on port 8102."** The app isn't
  running, or it was started without `--http-port 8102`.
- **"The GM-102 Watt Meter app is running but isn't connected to the meter."**
  Connect to the meter in the app.
- **"The program on port … isn't the GM-102 Watt Meter app."** Something else
  is using that port. Pick another number on both sides.
- **"Nothing is listening at …"** The serial server isn't running, or the
  port number is wrong.
- **No Data.** The link is open but no status strings are arriving. Check the
  meter is switched on. Settings, Debug shows what is arriving. With a serial
  server, check the baud rate, raw mode, and that DTR and RTS are raised.
- **A setting doesn't change.** Check the Debug log for the line that was
  sent. Firmware Hold Time only applies when Peak Hold Type is Firmware.

## Why not USB directly

Zeus's community catalog rejects packages that call the operating system
directly or carry native libraries, and .NET's serial port support needs one
or the other on every system. Opening the port as a plain file doesn't work
either: the port can't be configured, and on Windows the meter sends nothing
until DTR is raised. If the Zeus maintainers allow serial ports for community
features, direct USB can be added; the rest of the plugin doesn't care where
the bytes come from.

## Tested

See `docs/HARDWARE-TESTING.md` in the source repository for what has and
hasn't been tested, including on which systems and with what hardware.
