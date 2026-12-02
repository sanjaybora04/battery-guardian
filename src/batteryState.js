import UPower from 'gi://UPowerGlib';

/**
 * UPower DeviceState enumeration mapped from gi://UPowerGlib.
 */
export const BatteryDeviceState = Object.freeze({
    UNKNOWN: UPower.DeviceState.UNKNOWN,
    CHARGING: UPower.DeviceState.CHARGING,
    DISCHARGING: UPower.DeviceState.DISCHARGING,
    EMPTY: UPower.DeviceState.EMPTY,
    FULLY_CHARGED: UPower.DeviceState.FULLY_CHARGED,
    PENDING_CHARGE: UPower.DeviceState.PENDING_CHARGE,
    PENDING_DISCHARGE: UPower.DeviceState.PENDING_DISCHARGE,
});

/**
 * UPower DeviceKind enumeration mapped from gi://UPowerGlib.
 */
export const BatteryDeviceType = Object.freeze({
    UNKNOWN: UPower.DeviceKind.UNKNOWN,
    LINE_POWER: UPower.DeviceKind.LINE_POWER,
    BATTERY: UPower.DeviceKind.BATTERY,
    UPS: UPower.DeviceKind.UPS,
});

/**
 * Clamp a numeric value to [min, max].
 *
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(value, min, max) {
    if (typeof value !== 'number' || Number.isNaN(value))
        return min;
    return Math.min(max, Math.max(min, value));
}

/**
 * Normalized, immutable snapshot of the primary battery state.
 */
export class BatteryState {
    /**
     * @param {object} [props]
     * @param {boolean} [props.isPresent=false]
     * @param {number} [props.percentage=0]
     * @param {number} [props.state=BatteryDeviceState.UNKNOWN]
     * @param {number} [props.timeToEmpty=0]
     * @param {number} [props.timeToFull=0]
     * @param {number} [props.energy=0]
     * @param {number} [props.energyFull=0]
     * @param {number} [props.energyRate=0]
     * @param {string|null} [props.objectPath=null]
     * @param {number} [props.batteryCount=0]
     */
    constructor(props = {}) {
        this.isPresent = Boolean(props.isPresent);
        this.percentage = clamp(Math.round((props.percentage ?? 0) * 100) / 100, 0, 100);
        this.state = typeof props.state === 'number'
            ? props.state
            : BatteryDeviceState.UNKNOWN;
        this.timeToEmpty = Math.max(0, Number(props.timeToEmpty) || 0);
        this.timeToFull = Math.max(0, Number(props.timeToFull) || 0);
        this.energy = Math.max(0, Number(props.energy) || 0);
        this.energyFull = Math.max(0, Number(props.energyFull) || 0);
        this.energyRate = Math.max(0, Number(props.energyRate) || 0);
        this.objectPath = props.objectPath ?? null;
        this.batteryCount = Math.max(0, Number(props.batteryCount) || 0);
        Object.freeze(this);
    }

    /** @returns {boolean} */
    get isCharging() {
        return this.state === BatteryDeviceState.CHARGING;
    }

    /** @returns {boolean} */
    get isDischarging() {
        return this.state === BatteryDeviceState.DISCHARGING ||
            this.state === BatteryDeviceState.PENDING_DISCHARGE;
    }

    /** @returns {boolean} */
    get isFullyCharged() {
        return this.state === BatteryDeviceState.FULLY_CHARGED;
    }

    /** @returns {boolean} */
    get isEmpty() {
        return this.state === BatteryDeviceState.EMPTY;
    }

    /** @returns {boolean} */
    get isPluggedIn() {
        return this.state === BatteryDeviceState.CHARGING ||
            this.state === BatteryDeviceState.FULLY_CHARGED ||
            this.state === BatteryDeviceState.PENDING_CHARGE;
    }

    /** @returns {number} Rounded integer percentage [0..100] */
    get roundedPercentage() {
        return Math.round(this.percentage);
    }

    /** @returns {string} Human-readable state description */
    get stateLabel() {
        switch (this.state) {
        case BatteryDeviceState.CHARGING:
            return 'Charging';
        case BatteryDeviceState.DISCHARGING:
            return 'Discharging';
        case BatteryDeviceState.EMPTY:
            return 'Empty';
        case BatteryDeviceState.FULLY_CHARGED:
            return 'Fully charged';
        case BatteryDeviceState.PENDING_CHARGE:
            return 'Plugged in (not charging)';
        case BatteryDeviceState.PENDING_DISCHARGE:
            return 'Pending discharge';
        default:
            return 'Unknown';
        }
    }

    /**
     * Check whether two BatteryState instances have identical observable values.
     *
     * @param {BatteryState|null} other
     * @returns {boolean}
     */
    equals(other) {
        if (!other)
            return false;
        return this.isPresent === other.isPresent &&
            this.percentage === other.percentage &&
            this.state === other.state &&
            this.timeToEmpty === other.timeToEmpty &&
            this.timeToFull === other.timeToFull &&
            this.energy === other.energy &&
            this.energyFull === other.energyFull &&
            this.energyRate === other.energyRate &&
            this.objectPath === other.objectPath &&
            this.batteryCount === other.batteryCount;
    }

    /**
     * Create a BatteryState representing a system with no battery.
     *
     * @returns {BatteryState}
     */
    static missing() {
        return new BatteryState({
            isPresent: false,
            percentage: 0,
            state: BatteryDeviceState.UNKNOWN,
            batteryCount: 0,
        });
    }

    /**
     * Build a BatteryState from a UPower D-Bus device proxy.
     *
     * @param {Gio.DBusProxy} proxy
     * @param {number} [batteryCount=1]
     * @returns {BatteryState}
     */
    static fromDBusProxy(proxy, batteryCount = 1) {
        if (!proxy)
            return BatteryState.missing();

        const readProp = (name, fallback) => {
            const val = proxy.get_cached_property(name);
            return val !== null ? val.unpack() : fallback;
        };

        return new BatteryState({
            isPresent: readProp('IsPresent', false),
            percentage: readProp('Percentage', 0),
            state: readProp('State', BatteryDeviceState.UNKNOWN),
            timeToEmpty: readProp('TimeToEmpty', 0),
            timeToFull: readProp('TimeToFull', 0),
            energy: readProp('Energy', 0),
            energyFull: readProp('EnergyFull', 0),
            energyRate: readProp('EnergyRate', 0),
            objectPath: proxy.get_object_path(),
            batteryCount,
        });
    }
}
