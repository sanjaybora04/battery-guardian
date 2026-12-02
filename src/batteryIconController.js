import {BatteryCondition} from './thresholdEngine.js';
import {locateNativeBatteryIndicator} from './compatibility.js';

const CONDITION_CLASS_MAP = Object.freeze({
    [BatteryCondition.CRITICAL]: 'battery-guardian-critical',
    [BatteryCondition.LOW]: 'battery-guardian-low',
    [BatteryCondition.HIGH]: 'battery-guardian-high',
    [BatteryCondition.FULL]: 'battery-guardian-full',
});

const ALL_GUARDIAN_CLASSES = Object.freeze(Object.values(CONDITION_CLASS_MAP));

/**
 * Customizes the existing native GNOME Shell battery icon color via CSS classes
 * without creating duplicate indicators or breaking existing menus/tooltips.
 */
export class BatteryIconController {
    /**
     * @param {object} mainModule GNOME Shell `Main` module
     */
    constructor(mainModule) {
        this._main = mainModule;
        this._lastCondition = BatteryCondition.NORMAL;
        this._lastEnabled = true;

        this._quickSettings = null;
        this._systemIndicator = null;
        this._panelIcon = null;
        this._powerToggle = null;
        this._powerToggleIcon = null;

        this._signals = [];
        this._panelSignals = [];
        this._unsupportedLogged = false;
    }

    /**
     * Attach to the native battery indicator and watch for recreation.
     */
    enable() {
        this._bindNativeIndicator();
        this._watchPanelChanges();
    }

    /**
     * Apply the visual condition to the native battery icon.
     *
     * @param {string} condition BatteryCondition value
     * @param {boolean} enabled Whether icon color customization is enabled
     */
    applyCondition(condition, enabled) {
        this._lastCondition = condition;
        this._lastEnabled = enabled;

        if (!this._panelIcon) {
            this._bindNativeIndicator();
            if (!this._panelIcon)
                return;
        }

        // Only color the icon when a battery is actually shown (never color system-shutdown-symbolic)
        const batteryVisible = this._powerToggle ? Boolean(this._powerToggle.visible) : true;
        const targetClass = (enabled && batteryVisible && condition !== BatteryCondition.MISSING)
            ? (CONDITION_CLASS_MAP[condition] ?? null)
            : null;

        this._syncActorClasses(this._panelIcon, targetClass);
        if (this._powerToggleIcon)
            this._syncActorClasses(this._powerToggleIcon, targetClass);
    }

    _syncActorClasses(actor, targetClass) {
        if (!actor)
            return;

        for (const cls of ALL_GUARDIAN_CLASSES) {
            if (cls !== targetClass && actor.has_style_class_name?.(cls))
                actor.remove_style_class_name(cls);
        }

        if (targetClass && !actor.has_style_class_name?.(targetClass))
            actor.add_style_class_name(targetClass);
    }

    _clearActorClasses(actor) {
        if (!actor)
            return;

        for (const cls of ALL_GUARDIAN_CLASSES) {
            if (actor.has_style_class_name?.(cls))
                actor.remove_style_class_name(cls);
        }
    }

    _bindNativeIndicator() {
        this._unbindNativeIndicator();

        const info = locateNativeBatteryIndicator(this._main);
        if (!info.supported) {
            if (!this._unsupportedLogged) {
                console.warn(`[BatteryGuardian] Native battery icon customization unavailable: ${info.reason}`);
                this._unsupportedLogged = true;
            }
            return;
        }

        this._unsupportedLogged = false;
        this._quickSettings = info.quickSettings;
        this._systemIndicator = info.systemIndicator;
        this._panelIcon = info.panelIcon;
        this._powerToggle = info.powerToggle;
        this._powerToggleIcon = info.powerToggleIcon;

        if (this._powerToggle) {
            this._connectSignal(this._powerToggle, 'notify::visible', () => {
                this.applyCondition(this._lastCondition, this._lastEnabled);
            });
        }

        if (this._systemIndicator) {
            this._connectSignal(this._systemIndicator, 'destroy', () => {
                this._unbindNativeIndicator();
            });
        }

        if (this._quickSettings) {
            this._connectSignal(this._quickSettings, 'destroy', () => {
                this._unbindNativeIndicator();
            });
        }

        this.applyCondition(this._lastCondition, this._lastEnabled);
    }

    _watchPanelChanges() {
        const indicators = this._main?.panel?.statusArea?.quickSettings?._indicators;
        if (indicators && typeof indicators.connect === 'function') {
            const id = indicators.connect('child-added', () => {
                if (!this._panelIcon)
                    this._bindNativeIndicator();
            });
            this._panelSignals.push({obj: indicators, id});
        }

        if (this._main?.sessionMode && typeof this._main.sessionMode.connect === 'function') {
            const id = this._main.sessionMode.connect('updated', () => {
                this.applyCondition(this._lastCondition, this._lastEnabled);
            });
            this._panelSignals.push({obj: this._main.sessionMode, id});
        }
    }

    _connectSignal(obj, signalName, handler) {
        if (!obj || typeof obj.connect !== 'function')
            return;
        const id = obj.connect(signalName, handler);
        this._signals.push({obj, id});
    }

    _unbindNativeIndicator() {
        this._clearActorClasses(this._panelIcon);
        this._clearActorClasses(this._powerToggleIcon);

        for (const {obj, id} of this._signals) {
            try {
                obj.disconnect(id);
            } catch {
                // Actor may already be disposed
            }
        }
        this._signals = [];

        this._quickSettings = null;
        this._systemIndicator = null;
        this._panelIcon = null;
        this._powerToggle = null;
        this._powerToggleIcon = null;
    }

    /**
     * Restore original icon appearance, disconnect all signals, and release references.
     */
    destroy() {
        for (const {obj, id} of this._panelSignals) {
            try {
                obj.disconnect(id);
            } catch {
                // Already disposed
            }
        }
        this._panelSignals = [];

        this._unbindNativeIndicator();
        this._main = null;
    }
}
