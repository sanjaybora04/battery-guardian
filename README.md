# Battery Guardian — GNOME Shell Extension

**Battery Guardian** is a native GNOME Shell extension that monitors your laptop battery via UPower over D-Bus and sends smart, hysteresis-protected desktop notifications when configurable charge/discharge thresholds are crossed.

---

## Features

- **Event-Driven UPower Monitoring**: Subscribes to `org.freedesktop.UPower` property changes, `DeviceAdded`/`DeviceRemoved`, D-Bus owner changes, and `org.freedesktop.login1` `PrepareForSleep` (suspend/resume) with zero polling.
- **Smart Threshold Engine with Hysteresis**:
  - Separate charging and discharging behavior (never sends low alerts while charging or high alerts while discharging).
  - Configurable Critical (default 10%), Low (default 20%), High (default 80%), and Re-arm Hysteresis Margin (default 3%) to prevent duplicate alerts when percentages fluctuate.
- **Native Desktop Notifications**: Uses GNOME Shell's `MessageTray` with urgency levels and optional theme sound alerts.
- **Native GTK 4 / Libadwaita Preferences**: Organized into General, Battery Thresholds, Notifications, and About sections with live threshold validation.

---

## Architecture

```
battery-guardian/
├── metadata.json                     # Extension metadata (UUID, GNOME Shell target)
├── extension.js                      # Extension lifecycle (enable/disable)
├── prefs.js                          # GTK 4 / Adw preferences UI
├── Makefile                          # Build, lint, test, pack, install targets
├── LICENSE                           # MIT License
├── README.md                         # Documentation & testing guide
├── schemas/
│   └── org.gnome.shell.extensions.battery-guardian.gschema.xml
├── src/
│   ├── batteryState.js               # Immutable normalized battery snapshot (UPowerGlib)
│   ├── batteryMonitor.js             # Event-driven UPower + login1 D-Bus monitor
│   ├── settingsManager.js            # Gio.Settings wrapper & validation
│   ├── thresholdEngine.js            # Pure threshold crossing & hysteresis engine
│   └── notificationManager.js        # MessageTray notifications & sound alerts
└── tests/
    ├── testUtils.js                  # Minimal GJS test runner & assertions
    ├── syntaxCheck.js                # GJS ESM import & file verification
    ├── batteryState.test.js          # BatteryState unit tests
    ├── thresholdEngine.test.js       # ThresholdEngine unit tests (11 scenarios)
    ├── notificationManager.test.js   # NotificationManager unit tests
    └── runTests.js                   # Unified test entry point
```

---

## Requirements & Compatibility

- **Tested Target**: **GNOME Shell 50.1**, **GJS 1.88.0**, **GTK 4**, **Libadwaita**.
- **Runtime Dependencies**: `upower` (`org.freedesktop.UPower` D-Bus service), `glib-compile-schemas`, `gnome-extensions`.

---

## Installation & Usage

```bash
make install
```

On Wayland, log out and log back in if this is a first-time install, then run:

```bash
make enable
```

To uninstall:

```bash
make uninstall
```

---

## Development & Testing

```bash
make check    # Validate metadata.json, compile schemas, check GJS imports
make test     # Run all 18 unit tests
make pack     # Build dist/battery-guardian@sanjay.github.io.shell-extension.zip
make logs     # Tail GNOME Shell journal logs
make clean    # Clean build artifacts
```
