import {validateSettingsConfig} from './settingsManager.js';

/**
 * High-level visual/status condition of the battery.
 */
export const BatteryCondition = Object.freeze({
    MISSING: 'missing',
    CRITICAL: 'critical',
    LOW: 'low',
    NORMAL: 'normal',
    HIGH: 'high',
    FULL: 'full',
});

/**
 * Threshold crossing event types emitted for notifications.
 */
export const ThresholdEventType = Object.freeze({
    CRITICAL_LOW: 'critical-low',
    LOW: 'low',
    HIGH_CHARGE: 'high-charge',
    FULL_CHARGE: 'full-charge',
});

/**
 * Stateful threshold evaluation engine with hysteresis / re-arming logic.
 * Independently testable without GNOME Shell.
 */
export class ThresholdEngine {
    constructor() {
        this._previousState = null;
        this._armed = {
            critical: true,
            low: true,
            high: true,
            full: true,
        };
    }

    /**
     * Reset all armed flags and previous state.
     */
    reset() {
        this._previousState = null;
        this._armed = {
            critical: true,
            low: true,
            high: true,
            full: true,
        };
    }

    /**
     * Evaluate the current battery state against configuration.
     *
     * @param {import('./batteryState.js').BatteryState} state
     * @param {object} config
     * @returns {{
     *   condition: string,
     *   events: Array<{ type: string, percentage: number, state: import('./batteryState.js').BatteryState }>,
     *   validConfig: boolean,
     *   configErrors: string[]
     * }}
     */
    evaluate(state, config) {
        const validation = validateSettingsConfig(config);
        const events = [];

        if (!state || !state.isPresent) {
            this._previousState = state ?? null;
            return {
                condition: BatteryCondition.MISSING,
                events,
                validConfig: validation.valid,
                configErrors: validation.errors,
            };
        }

        const pct = state.percentage;
        const margin = Math.max(1, config.hysteresisMargin ?? 3);

        // If configuration is invalid (e.g., low >= high), still compute safe visual condition
        // without firing erratic notifications.
        if (!validation.valid) {
            this._previousState = state;
            return {
                condition: BatteryCondition.NORMAL,
                events,
                validConfig: false,
                configErrors: validation.errors,
            };
        }

        const {
            criticalThreshold,
            lowThreshold,
            highThreshold,
            enableNotifications,
            notifyOnDischarging,
            notifyOnCharging,
            notifyOnFull,
        } = config;

        // Re-arming based on hysteresis margins
        if (pct >= criticalThreshold + margin)
            this._armed.critical = true;
        if (pct >= lowThreshold + margin)
            this._armed.low = true;
        if (pct <= highThreshold - margin)
            this._armed.high = true;
        if (!state.isFullyCharged && pct <= 100 - margin)
            this._armed.full = true;

        let condition = BatteryCondition.NORMAL;

        if (state.isFullyCharged) {
            condition = BatteryCondition.FULL;

            if (enableNotifications && notifyOnFull && this._armed.full) {
                events.push({
                    type: ThresholdEventType.FULL_CHARGE,
                    percentage: state.roundedPercentage,
                    state,
                });
                this._armed.full = false;
                // Avoid firing HIGH_CHARGE after FULL_CHARGE
                this._armed.high = false;
            }
        } else if (state.isCharging) {
            if (pct >= highThreshold) {
                condition = BatteryCondition.HIGH;

                if (enableNotifications && notifyOnCharging && this._armed.high) {
                    events.push({
                        type: ThresholdEventType.HIGH_CHARGE,
                        percentage: state.roundedPercentage,
                        state,
                    });
                    this._armed.high = false;
                }
            } else if (pct <= criticalThreshold) {
                condition = BatteryCondition.CRITICAL;
            } else if (pct <= lowThreshold) {
                condition = BatteryCondition.LOW;
            } else {
                condition = BatteryCondition.NORMAL;
            }
        } else if (state.isDischarging || state.isEmpty) {
            if (state.isEmpty || pct <= criticalThreshold) {
                condition = BatteryCondition.CRITICAL;

                if (enableNotifications && notifyOnDischarging && this._armed.critical) {
                    events.push({
                        type: ThresholdEventType.CRITICAL_LOW,
                        percentage: state.roundedPercentage,
                        state,
                    });
                    this._armed.critical = false;
                    // Suppress redundant low alert when jumping directly to critical
                    this._armed.low = false;
                }
            } else if (pct <= lowThreshold) {
                condition = BatteryCondition.LOW;

                if (enableNotifications && notifyOnDischarging && this._armed.low) {
                    events.push({
                        type: ThresholdEventType.LOW,
                        percentage: state.roundedPercentage,
                        state,
                    });
                    this._armed.low = false;
                }
            } else {
                condition = BatteryCondition.NORMAL;
            }
        } else {
            // PENDING_CHARGE, PENDING_DISCHARGE, or UNKNOWN
            if (pct >= highThreshold)
                condition = BatteryCondition.HIGH;
            else if (pct <= criticalThreshold)
                condition = BatteryCondition.CRITICAL;
            else if (pct <= lowThreshold)
                condition = BatteryCondition.LOW;
            else
                condition = BatteryCondition.NORMAL;
        }

        this._previousState = state;

        return {
            condition,
            events,
            validConfig: true,
            configErrors: [],
        };
    }
}
