export const SCHEMA_ID = 'org.gnome.shell.extensions.battery-guardian';

export const SETTINGS_KEYS = Object.freeze({
    LOW_THRESHOLD: 'low-threshold',
    CRITICAL_THRESHOLD: 'critical-threshold',
    HIGH_THRESHOLD: 'high-threshold',
    HYSTERESIS_MARGIN: 'hysteresis-margin',
    ENABLE_NOTIFICATIONS: 'enable-notifications',
    NOTIFY_ON_DISCHARGING: 'notify-on-discharging',
    NOTIFY_ON_CHARGING: 'notify-on-charging',
    NOTIFY_ON_FULL: 'notify-on-full',
    ENABLE_SOUND: 'enable-sound',
    ENABLE_ICON_COLORING: 'enable-icon-coloring',
    ENABLE_HARDWARE_CHARGE_LIMIT: 'enable-hardware-charge-limit',
    HARDWARE_CHARGE_START: 'hardware-charge-start-threshold',
    HARDWARE_CHARGE_STOP: 'hardware-charge-stop-threshold',
});

/**
 * Validate threshold configuration invariants.
 *
 * @param {object} config
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateSettingsConfig(config) {
    const errors = [];
    const {
        criticalThreshold,
        lowThreshold,
        highThreshold,
        hysteresisMargin,
        hardwareChargeStart,
        hardwareChargeStop,
    } = config;

    if (criticalThreshold >= lowThreshold)
        errors.push('Critical threshold must be strictly lower than the low threshold.');

    if (lowThreshold >= highThreshold)
        errors.push('Low threshold must be strictly lower than the high threshold.');

    if (criticalThreshold < 2 || criticalThreshold > 50)
        errors.push('Critical threshold must be between 2% and 50%.');

    if (lowThreshold < 5 || lowThreshold > 90)
        errors.push('Low threshold must be between 5% and 90%.');

    if (highThreshold < 50 || highThreshold > 100)
        errors.push('High threshold must be between 50% and 100%.');

    if (hysteresisMargin !== undefined && (hysteresisMargin < 1 || hysteresisMargin > 15))
        errors.push('Hysteresis margin must be between 1% and 15%.');

    if (hardwareChargeStart !== undefined && hardwareChargeStop !== undefined) {
        if (hardwareChargeStart >= hardwareChargeStop)
            errors.push('Hardware charge start threshold must be lower than stop threshold.');
    }

    return {
        valid: errors.length === 0,
        errors,
    };
}

/**
 * Wraps Gio.Settings with typed accessors, validation, and lifecycle cleanup.
 */
export class SettingsManager {
    /**
     * @param {Gio.Settings} gioSettings
     * @param {() => void} [onChanged]
     */
    constructor(gioSettings, onChanged = null) {
        this._settings = gioSettings;
        this._onChanged = onChanged;
        this._signalId = 0;

        if (this._onChanged) {
            this._signalId = this._settings.connect('changed', () => {
                this._onChanged?.();
            });
        }
    }

    /** @returns {Gio.Settings} */
    get gioSettings() {
        return this._settings;
    }

    /**
     * Read all settings into a plain validated config object.
     *
     * @returns {object}
     */
    getConfig() {
        const raw = {
            lowThreshold: this._settings.get_int(SETTINGS_KEYS.LOW_THRESHOLD),
            criticalThreshold: this._settings.get_int(SETTINGS_KEYS.CRITICAL_THRESHOLD),
            highThreshold: this._settings.get_int(SETTINGS_KEYS.HIGH_THRESHOLD),
            hysteresisMargin: this._settings.get_int(SETTINGS_KEYS.HYSTERESIS_MARGIN),
            enableNotifications: this._settings.get_boolean(SETTINGS_KEYS.ENABLE_NOTIFICATIONS),
            notifyOnDischarging: this._settings.get_boolean(SETTINGS_KEYS.NOTIFY_ON_DISCHARGING),
            notifyOnCharging: this._settings.get_boolean(SETTINGS_KEYS.NOTIFY_ON_CHARGING),
            notifyOnFull: this._settings.get_boolean(SETTINGS_KEYS.NOTIFY_ON_FULL),
            enableSound: this._settings.get_boolean(SETTINGS_KEYS.ENABLE_SOUND),
            enableIconColoring: this._settings.get_boolean(SETTINGS_KEYS.ENABLE_ICON_COLORING),
            enableHardwareChargeLimit: this._settings.get_boolean(SETTINGS_KEYS.ENABLE_HARDWARE_CHARGE_LIMIT),
            hardwareChargeStart: this._settings.get_int(SETTINGS_KEYS.HARDWARE_CHARGE_START),
            hardwareChargeStop: this._settings.get_int(SETTINGS_KEYS.HARDWARE_CHARGE_STOP),
        };

        return raw;
    }

    /**
     * Validate current settings.
     *
     * @returns {{ valid: boolean, errors: string[] }}
     */
    validate() {
        return validateSettingsConfig(this.getConfig());
    }

    /**
     * Disconnect signal handlers and release Gio.Settings reference.
     */
    destroy() {
        if (this._settings && this._signalId !== 0) {
            this._settings.disconnect(this._signalId);
            this._signalId = 0;
        }
        this._onChanged = null;
        this._settings = null;
    }
}
