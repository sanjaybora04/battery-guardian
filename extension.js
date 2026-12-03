import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {BatteryMonitor} from './src/batteryMonitor.js';
import {NotificationManager} from './src/notificationManager.js';
import {SettingsManager} from './src/settingsManager.js';
import {ThresholdEngine} from './src/thresholdEngine.js';

/**
 * Battery Guardian — GNOME Shell Extension entry point.
 */
export default class BatteryGuardianExtension extends Extension {
    enable() {
        this._enabled = true;

        this._settingsManager = new SettingsManager(
            this.getSettings(),
            () => this._onSettingsChanged()
        );
        this._thresholdEngine = new ThresholdEngine();
        this._notificationManager = new NotificationManager();
        this._batteryMonitor = new BatteryMonitor(state => this._onBatteryStateChanged(state));

        this._notificationManager.initFromShell().catch(err => {
            console.error(`[BatteryGuardian] Notification init failed: ${err.message}`);
        });

        this._batteryMonitor.start().catch(err => {
            console.error(`[BatteryGuardian] BatteryMonitor start failed: ${err.message}`);
        });
    }

    disable() {
        this._enabled = false;

        this._batteryMonitor?.destroy();
        this._batteryMonitor = null;

        this._notificationManager?.destroy();
        this._notificationManager = null;

        this._settingsManager?.destroy();
        this._settingsManager = null;

        this._thresholdEngine = null;
    }

    _onSettingsChanged() {
        if (!this._enabled || !this._settingsManager || !this._batteryMonitor)
            return;

        this._evaluateState(this._batteryMonitor.currentState);
    }

    _onBatteryStateChanged(state) {
        if (!this._enabled)
            return;

        this._evaluateState(state);
    }

    _evaluateState(state) {
        if (!this._enabled || !this._settingsManager || !this._thresholdEngine)
            return;

        const config = this._settingsManager.getConfig();
        const result = this._thresholdEngine.evaluate(state, config);

        if (!result.validConfig) {
            console.warn(`[BatteryGuardian] Invalid settings: ${result.configErrors.join(' ')}`);
        }

        for (const event of result.events) {
            this._notificationManager?.notify(event, {
                enableSound: config.enableSound,
            });
        }
    }
}
