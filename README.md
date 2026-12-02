# Battery Guardian — GNOME Shell Extension

**Battery Guardian** is a native GNOME Shell extension that monitors your laptop battery via UPower over D-Bus, recolors the **existing** GNOME top-bar battery icon according to battery condition, sends smart hysteresis-protected desktop notifications, and optionally manages hardware charging thresholds when supported by your laptop firmware.

---

## Features

- **Native Battery Icon Customization**: Recolors GNOME Shell's existing top-bar battery icon (`#panel .power-status`) and Quick Settings power toggle icon without creating any duplicate indicators or altering the native menu, percentage label, or tooltip.
  - **Critical** (`<= critical-threshold`): Red (`#e01b24`)
  - **Low** (`<= low-threshold`): Orange (`#ff7800`)
  - **Normal**: Default GNOME theme color
  - **High while charging** (`>= high-threshold`): Green (`#33d17a`)
  - **Fully charged**: Green (`#2ec27e`)
- **Event-Driven UPower Monitoring**: Subscribes to `org.freedesktop.UPower` property changes, `DeviceAdded`/`DeviceRemoved`, D-Bus owner changes, and `org.freedesktop.login1` `PrepareForSleep` (suspend/resume) with zero polling.
- **Smart Threshold Engine with Hysteresis**:
  - Separate charging and discharging behavior (never sends low alerts while charging or high alerts while discharging).
  - Configurable Critical (default 10%), Low (default 20%), High (default 80%), and Re-arm Hysteresis Margin (default 3%) to prevent duplicate alerts when percentages fluctuate.
- **Optional Hardware Charging Thresholds**: Detects Linux `/sys/class/power_supply/BAT*` charge control attributes (`charge_control_start_threshold`/`charge_control_end_threshold` and ThinkPad legacy attributes) and verifies any applied settings via sysfs readback.
- **Native GTK 4 / Libadwaita Preferences**: Organized into General, Battery Thresholds, Notifications, Icon Appearance, Hardware Charging Control, and About sections with live threshold validation.

---

## Software Alerts vs. Hardware Charging Limits

| Capability | How It Works | Requires Root? | Works on All Laptops? |
|---|---|---|---|
| **Software Alerts & Icon Coloring** | Monitors UPower over D-Bus and sends desktop notifications / updates panel icon CSS | No | Yes |
| **Hardware Charging Limits** | Writes start/stop thresholds to `/sys/class/power_supply/BAT*/charge_control_*_threshold` so firmware physically stops charging | Read: No<br>Write: Root or `udev` rule | Only on laptops whose kernel driver exposes charge control attributes (e.g., ThinkPad, ASUS, Framework) |

Battery Guardian never claims charging has been physically limited unless the sysfs write succeeds **and** is verified by reading the attribute back.

---

## Architecture

```
battery-guardian/
├── metadata.json                     # Extension metadata (UUID, GNOME Shell target)
├── extension.js                      # Extension lifecycle (enable/disable)
├── prefs.js                          # GTK 4 / Adw preferences UI
├── stylesheet.css                    # Scoped panel & Quick Settings icon CSS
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
│   ├── notificationManager.js        # MessageTray notifications & sound alerts
│   ├── compatibility.js              # GNOME Shell version-isolated indicator lookup
│   ├── batteryIconController.js      # Native icon CSS class controller
│   └── chargingController.js         # Safe sysfs hardware charge-limit detection/control
└── tests/
    ├── testUtils.js                  # Minimal GJS test runner & assertions
    ├── syntaxCheck.js                # GJS ESM import & file verification
    ├── batteryState.test.js          # BatteryState unit tests
    ├── thresholdEngine.test.js       # ThresholdEngine unit tests (11 scenarios)
    ├── notificationManager.test.js   # NotificationManager unit tests
    └── runTests.js                   # Unified test entry point
```

---

## Requirements & Compatibility Report

- **Tested Target**: **GNOME Shell 50.1**, **GJS 1.88.0**, **GTK 4**, **Libadwaita**.
- **Runtime Dependencies**: `upower` (`org.freedesktop.UPower` D-Bus service), `glib-compile-schemas`, `gnome-extensions`.
- **Compatibility Isolation**:
  - `src/compatibility.js` isolates traversal of `Main.panel.statusArea.quickSettings._system._indicator` and `_systemItem.powerToggle._icon`.
  - If an unsupported GNOME Shell layout is detected, Battery Guardian logs a warning and degrades gracefully (monitoring and notifications continue to work without crashing Shell).
  - Only GNOME Shell `"50"` is declared in `metadata.json` because that is the version verified on this system.

---

## Installation

### From Packaged ZIP

```bash
make pack
gnome-extensions install --force dist/battery-guardian@sanjay.github.io.shell-extension.zip
```

Or in one step:

```bash
make install
```

Then log out and back in (on Wayland) or restart GNOME Shell, and enable the extension:

```bash
make enable
```

### Uninstallation

```bash
make uninstall
```

---

## Development, Building & Testing

```bash
# Compile GSettings schema
make compile-schemas

# Validate metadata.json and GJS ES module imports
make check

# Run all automated unit tests (18 tests)
make test

# Build installable extension ZIP in dist/
make pack

# Watch GNOME Shell logs for Battery Guardian output
make logs

# Remove build artifacts
make clean
```

---

## Hardware Compatibility & `udev` Setup

Standard monitoring and notifications work without root privileges.

If your laptop exposes `/sys/class/power_supply/BAT0/charge_control_end_threshold` (or `charge_stop_threshold`) and you want Battery Guardian to apply hardware limits without root escalation, create a `udev` rule such as `/etc/udev/rules.d/99-battery-charge-threshold.rules`:

```udev
SUBSYSTEM=="power_supply", KERNEL=="BAT[0-9]*", TEST=="charge_control_end_threshold", RUN+="/bin/chgrp video /sys$devpath/charge_control_end_threshold", RUN+="/bin/chmod g+w /sys$devpath/charge_control_end_threshold"
SUBSYSTEM=="power_supply", KERNEL=="BAT[0-9]*", TEST=="charge_control_start_threshold", RUN+="/bin/chgrp video /sys$devpath/charge_control_start_threshold", RUN+="/bin/chmod g+w /sys$devpath/charge_control_start_threshold"
```

Reload udev rules (`sudo udevadm control --reload-rules && sudo udevadm trigger`) and ensure your user is in the `video` group.

---

## Manual Integration Testing Checklist

1. **Install & Enable**: Run `make install && make enable` (restart session on Wayland if newly installed). Confirm `gnome-extensions info battery-guardian@sanjay.github.io` shows `Enabled: Yes`.
2. **No Duplicate Indicator**: Verify only one battery icon appears in the top-right panel and clicking it opens the standard GNOME Quick Settings menu.
3. **Preferences UI**: Run `gnome-extensions prefs battery-guardian@sanjay.github.io`. Verify all 6 sections render cleanly, sliders update labels, and setting `Low >= High` reveals the validation banner.
4. **Live UPower Readings**: Compare `upower -d` output with icon state. Temporarily set High Threshold below your current charging percentage (e.g., 50% while plugged in at 60%) to verify the icon turns green and the high-charge notification appears once.
5. **Icon Restoration on Disable**: Run `make disable` while the icon is colored; verify the icon immediately reverts to the default GNOME theme color.
6. **Suspend / Resume**: Suspend and resume the laptop; verify Battery Guardian refreshes UPower state without errors in `make logs`.
7. **Hardware Capability Status**: Open Preferences → **Icon & Hardware** and verify the detected hardware status matches `/sys/class/power_supply/BAT*`.

---

## Troubleshooting & Known Limitations

- **Hardware Charge Control Unavailable**: Many consumer laptops (including ACPI-only `BAT0` devices without vendor firmware charge-control drivers) do not expose `charge_control_*_threshold` in sysfs. In this case, hardware controls remain disabled in Preferences while monitoring, icon coloring, and notifications work normally.
- **Wayland Session Reload**: Newly installed extensions on Wayland require logging out and back in before GNOME Shell discovers the extension UUID.
- **GNOME Shell Private APIs**: Recoloring the native indicator relies on `quickSettings._system._indicator` in GNOME Shell 50. Future GNOME Shell major releases may rename internal properties; `src/compatibility.js` guards against this safely.
