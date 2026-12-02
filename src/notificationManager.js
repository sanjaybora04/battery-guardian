import {ThresholdEventType} from './thresholdEngine.js';

/**
 * Build a structured notification payload from a threshold event.
 * Pure function — testable without GNOME Shell.
 *
 * @param {{ type: string, percentage: number, state: import('./batteryState.js').BatteryState }} event
 * @returns {{ title: string, body: string, urgency: 'low'|'normal'|'critical', iconName: string, soundName: string }}
 */
export function buildNotificationPayload(event) {
    const pct = event.percentage;
    const stateLabel = event.state?.stateLabel ?? 'Unknown';

    switch (event.type) {
    case ThresholdEventType.CRITICAL_LOW:
        return {
            title: 'Battery critical',
            body: `Battery is at ${pct}% (${stateLabel}). Connect your charger immediately to avoid data loss.`,
            urgency: 'critical',
            iconName: 'battery-level-10-symbolic',
            soundName: 'battery-caution',
        };
    case ThresholdEventType.LOW:
        return {
            title: 'Battery low',
            body: `Battery is at ${pct}% (${stateLabel}). Connect your charger.`,
            urgency: 'normal',
            iconName: 'battery-level-20-symbolic',
            soundName: 'battery-low',
        };
    case ThresholdEventType.HIGH_CHARGE:
        return {
            title: 'High battery charge reached',
            body: `Battery is at ${pct}% (${stateLabel}). Consider unplugging the charger to preserve battery health.`,
            urgency: 'normal',
            iconName: 'battery-level-80-charging-symbolic',
            soundName: 'complete',
        };
    case ThresholdEventType.FULL_CHARGE:
        return {
            title: 'Battery fully charged',
            body: `Battery is at ${pct}% (${stateLabel}). You can unplug your charger.`,
            urgency: 'normal',
            iconName: 'battery-level-100-charged-symbolic',
            soundName: 'complete',
        };
    default:
        return {
            title: 'Battery status',
            body: `Battery is at ${pct}% (${stateLabel}).`,
            urgency: 'normal',
            iconName: 'battery-good-symbolic',
            soundName: 'bell',
        };
    }
}

/**
 * Manages GNOME Shell desktop notifications and optional sound alerts.
 * Uses dependency injection for MessageTray/Main so it can be unit tested.
 */
export class NotificationManager {
    /**
     * @param {object} [deps]
     * @param {object} [deps.messageTrayModule] GNOME Shell MessageTray module
     * @param {object} [deps.soundPlayer] Sound player with play_from_theme(name, desc, cancellable)
     */
    constructor(deps = {}) {
        this._messageTray = deps.messageTrayModule ?? null;
        this._soundPlayer = deps.soundPlayer ?? null;
        this._source = null;
        this._sourceDestroyId = 0;
        this._activeNotifications = new Set();
    }

    /**
     * Lazy-initialize GNOME Shell MessageTray and sound player when running inside Shell.
     */
    async initFromShell() {
        if (!this._messageTray) {
            const MessageTray = await import('resource:///org/gnome/shell/ui/messageTray.js');
            this._messageTray = MessageTray;
        }
        if (!this._soundPlayer && typeof global !== 'undefined' && global.display) {
            this._soundPlayer = global.display.get_sound_player?.() ?? null;
        }
    }

    _getOrCreateSource() {
        if (this._source)
            return this._source;

        if (!this._messageTray)
            return null;

        if (typeof this._messageTray.Source === 'function') {
            this._source = new this._messageTray.Source({
                title: 'Battery Guardian',
                iconName: 'battery-good-symbolic',
            });
            this._sourceDestroyId = this._source.connect('destroy', () => {
                this._source = null;
                this._sourceDestroyId = 0;
            });
            if (typeof this._messageTray.getSystemSource === 'function') {
                // Add custom source to Main.messageTray if available, else fall back to system source
                // Using system source ensures consistent system-level notification policy
                this._source.destroy();
                this._source = null;
                this._sourceDestroyId = 0;
                return this._messageTray.getSystemSource();
            }
            return this._source;
        }

        return this._messageTray.getSystemSource?.() ?? null;
    }

    /**
     * Dispatch a notification for a threshold event.
     *
     * @param {{ type: string, percentage: number, state: import('./batteryState.js').BatteryState }} event
     * @param {{ enableSound?: boolean }} [options]
     * @returns {boolean} True if notification was dispatched
     */
    notify(event, options = {}) {
        if (!this._messageTray)
            return false;

        const payload = buildNotificationPayload(event);
        const source = this._messageTray.getSystemSource?.() ?? this._getOrCreateSource();
        if (!source)
            return false;

        const Urgency = this._messageTray.Urgency ?? {LOW: 0, NORMAL: 1, CRITICAL: 3};
        const urgencyMap = {
            low: Urgency.LOW,
            normal: Urgency.NORMAL,
            critical: Urgency.CRITICAL,
        };

        const notification = new this._messageTray.Notification({
            source,
            title: payload.title,
            body: payload.body,
            iconName: payload.iconName,
            urgency: urgencyMap[payload.urgency] ?? Urgency.NORMAL,
            isTransient: payload.urgency !== 'critical',
        });

        this._activeNotifications.add(notification);
        notification.connect?.('destroy', () => {
            this._activeNotifications.delete(notification);
        });

        source.addNotification(notification);

        if (options.enableSound && this._soundPlayer) {
            try {
                this._soundPlayer.play_from_theme(
                    payload.soundName,
                    payload.title,
                    null
                );
            } catch {
                // Non-fatal if sound theme lacks the event sound
            }
        }

        return true;
    }

    /**
     * Clean up any active notifications and source references.
     */
    destroy() {
        for (const notification of this._activeNotifications) {
            try {
                notification.destroy?.();
            } catch {
                // Already destroyed
            }
        }
        this._activeNotifications.clear();

        if (this._source && this._sourceDestroyId !== 0) {
            this._source.disconnect(this._sourceDestroyId);
            this._sourceDestroyId = 0;
        }
        this._source = null;
        this._messageTray = null;
        this._soundPlayer = null;
    }
}
