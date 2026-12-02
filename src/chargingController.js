import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const POWER_SUPPLY_DIR = '/sys/class/power_supply';
const VALID_BATTERY_NAME_RE = /^(BAT\d+|BATT)$/;

/**
 * Known Linux kernel power_supply charge threshold attribute pairs,
 * ordered by preference (standard kernel ABI first, then vendor legacy).
 */
const THRESHOLD_ATTRIBUTE_PAIRS = Object.freeze([
    {
        driver: 'Linux power_supply (standard)',
        startAttr: 'charge_control_start_threshold',
        stopAttr: 'charge_control_end_threshold',
    },
    {
        driver: 'ThinkPad / vendor legacy',
        startAttr: 'charge_start_threshold',
        stopAttr: 'charge_stop_threshold',
    },
]);

/**
 * Read a single-line integer sysfs file safely.
 *
 * @param {string} path
 * @returns {number|null}
 */
function readSysfsInt(path) {
    try {
        const file = Gio.File.new_for_path(path);
        const [ok, bytes] = file.load_contents(null);
        if (!ok)
            return null;
        const text = new TextDecoder().decode(bytes).trim();
        const value = Number.parseInt(text, 10);
        return Number.isFinite(value) ? value : null;
    } catch {
        return null;
    }
}

/**
 * Check if a sysfs file exists and whether the current user can write to it.
 *
 * @param {string} path
 * @returns {{ exists: boolean, writable: boolean }}
 */
function probeSysfsFile(path) {
    try {
        const file = Gio.File.new_for_path(path);
        if (!file.query_exists(null))
            return {exists: false, writable: false};

        const info = file.query_info(
            Gio.FILE_ATTRIBUTE_ACCESS_CAN_WRITE,
            Gio.FileQueryInfoFlags.NONE,
            null
        );
        const writable = info.get_attribute_boolean(Gio.FILE_ATTRIBUTE_ACCESS_CAN_WRITE);
        return {exists: true, writable};
    } catch {
        return {exists: false, writable: false};
    }
}

/**
 * Write an integer value to a verified sysfs path without invoking any shell.
 *
 * @param {string} path
 * @param {number} value
 * @returns {boolean}
 */
function writeSysfsInt(path, value) {
    const file = Gio.File.new_for_path(path);
    const payload = new TextEncoder().encode(`${Math.trunc(value)}\n`);
    const [ok] = file.replace_contents(
        payload,
        null,
        false,
        Gio.FileCreateFlags.NONE,
        null
    );
    return ok;
}

/**
 * Detects and optionally controls hardware battery charging thresholds via sysfs.
 * Completely optional: when unsupported, monitoring and alerts continue unaffected.
 */
export class ChargingController {
    /**
     * @param {string} [baseDir='/sys/class/power_supply'] Overridable for testing
     */
    constructor(baseDir = POWER_SUPPLY_DIR) {
        this._baseDir = baseDir;
    }

    /**
     * Inspect sysfs power_supply entries for supported hardware charge thresholds.
     *
     * @returns {{
     *   supported: boolean,
     *   batteryName: string|null,
     *   driver: string|null,
     *   hasStartThreshold: boolean,
     *   hasStopThreshold: boolean,
     *   startPath: string|null,
     *   stopPath: string|null,
     *   startThreshold: number|null,
     *   stopThreshold: number|null,
     *   writable: boolean,
     *   statusMessage: string,
     * }}
     */
    detectCapability() {
        const base = Gio.File.new_for_path(this._baseDir);
        if (!base.query_exists(null)) {
            return this._unsupported('Power supply sysfs directory not found.');
        }

        const batteries = [];
        try {
            const enumerator = base.enumerate_children(
                'standard::name',
                Gio.FileQueryInfoFlags.NONE,
                null
            );
            let info;
            while ((info = enumerator.next_file(null)) !== null) {
                const name = info.get_name();
                if (VALID_BATTERY_NAME_RE.test(name))
                    batteries.push(name);
            }
            enumerator.close(null);
        } catch (err) {
            return this._unsupported(`Unable to scan ${this._baseDir}: ${err.message}`);
        }

        batteries.sort();
        if (batteries.length === 0)
            return this._unsupported('No battery devices found in /sys/class/power_supply.');

        for (const batteryName of batteries) {
            const batDir = GLib.build_filenamev([this._baseDir, batteryName]);
            for (const pair of THRESHOLD_ATTRIBUTE_PAIRS) {
                const startPath = GLib.build_filenamev([batDir, pair.startAttr]);
                const stopPath = GLib.build_filenamev([batDir, pair.stopAttr]);

                const startProbe = probeSysfsFile(startPath);
                const stopProbe = probeSysfsFile(stopPath);

                if (stopProbe.exists || startProbe.exists) {
                    const startVal = startProbe.exists ? readSysfsInt(startPath) : null;
                    const stopVal = stopProbe.exists ? readSysfsInt(stopPath) : null;
                    const writable = (stopProbe.exists ? stopProbe.writable : true) &&
                        (startProbe.exists ? startProbe.writable : true);

                    return {
                        supported: true,
                        batteryName,
                        driver: pair.driver,
                        hasStartThreshold: startProbe.exists,
                        hasStopThreshold: stopProbe.exists,
                        startPath: startProbe.exists ? startPath : null,
                        stopPath: stopProbe.exists ? stopPath : null,
                        startThreshold: startVal,
                        stopThreshold: stopVal,
                        writable,
                        statusMessage: writable
                            ? `Supported on ${batteryName} (${pair.driver}). Writable by current user.`
                            : `Supported on ${batteryName} (${pair.driver}), but sysfs attributes are read-only without a udev rule.`,
                    };
                }
            }
        }

        return this._unsupported(
            `Hardware charge threshold attributes are not exposed by ${batteries.join(', ')}.`
        );
    }

    /**
     * Apply hardware charge start/stop thresholds if supported and writable,
     * then read back sysfs values to verify they were accepted.
     *
     * @param {number} startThreshold
     * @param {number} stopThreshold
     * @returns {{ applied: boolean, verified: boolean, reason: string }}
     */
    applyThresholds(startThreshold, stopThreshold) {
        const start = Math.trunc(startThreshold);
        const stop = Math.trunc(stopThreshold);

        if (!Number.isFinite(start) || !Number.isFinite(stop)) {
            return {
                applied: false,
                verified: false,
                reason: 'Threshold values must be finite integers.',
            };
        }

        if (start < 10 || start > 95 || stop < 20 || stop > 100 || start >= stop) {
            return {
                applied: false,
                verified: false,
                reason: 'Invalid hardware threshold range (start must be 10–95, stop 20–100, and start < stop).',
            };
        }

        const cap = this.detectCapability();
        if (!cap.supported) {
            return {
                applied: false,
                verified: false,
                reason: cap.statusMessage,
            };
        }

        if (!cap.writable) {
            return {
                applied: false,
                verified: false,
                reason: 'Sysfs charge threshold files are not writable without elevated privileges or a udev rule.',
            };
        }

        try {
            // Write stop threshold first when raising, or start first when lowering,
            // to avoid kernel EINVAL when start >= current stop.
            if (cap.hasStartThreshold && cap.hasStopThreshold) {
                const currentStop = readSysfsInt(cap.stopPath) ?? 100;
                if (start >= currentStop) {
                    writeSysfsInt(cap.stopPath, stop);
                    writeSysfsInt(cap.startPath, start);
                } else {
                    writeSysfsInt(cap.startPath, start);
                    writeSysfsInt(cap.stopPath, stop);
                }
            } else if (cap.hasStopThreshold) {
                writeSysfsInt(cap.stopPath, stop);
            } else if (cap.hasStartThreshold) {
                writeSysfsInt(cap.startPath, start);
            }

            // Verify by reading back from sysfs
            const readBackStop = cap.hasStopThreshold ? readSysfsInt(cap.stopPath) : stop;
            const readBackStart = cap.hasStartThreshold ? readSysfsInt(cap.startPath) : start;

            const stopMatches = !cap.hasStopThreshold || readBackStop === stop;
            const startMatches = !cap.hasStartThreshold || readBackStart === start;

            if (stopMatches && startMatches) {
                return {
                    applied: true,
                    verified: true,
                    reason: `Hardware charge limit verified on ${cap.batteryName} (start: ${readBackStart ?? 'N/A'}%, stop: ${readBackStop ?? 'N/A'}%).`,
                };
            }

            return {
                applied: true,
                verified: false,
                reason: `Hardware readback mismatch (expected ${start}%/${stop}%, got ${readBackStart}%/${readBackStop}%).`,
            };
        } catch (err) {
            return {
                applied: false,
                verified: false,
                reason: `Failed to write sysfs charge thresholds: ${err.message}`,
            };
        }
    }

    _unsupported(message) {
        return {
            supported: false,
            batteryName: null,
            driver: null,
            hasStartThreshold: false,
            hasStopThreshold: false,
            startPath: null,
            stopPath: null,
            startThreshold: null,
            stopThreshold: null,
            writable: false,
            statusMessage: message,
        };
    }
}
