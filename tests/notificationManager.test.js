import {BatteryDeviceState, BatteryState} from '../src/batteryState.js';
import {buildNotificationPayload, NotificationManager} from '../src/notificationManager.js';
import {ThresholdEventType} from '../src/thresholdEngine.js';
import {assert, assertEqual, TestRunner} from './testUtils.js';

function createMockMessageTray() {
    const added = [];
    const source = {
        addNotification(n) {
            added.push(n);
        },
    };
    class MockNotification {
        constructor(params) {
            Object.assign(this, params);
            this.destroyed = false;
        }
        connect() {
            return 1;
        }
        destroy() {
            this.destroyed = true;
        }
    }
    return {
        added,
        module: {
            Urgency: {LOW: 0, NORMAL: 1, CRITICAL: 3},
            Notification: MockNotification,
            getSystemSource: () => source,
        },
    };
}

export function runNotificationManagerTests() {
    const t = new TestRunner('NotificationManager');

    t.test('buildNotificationPayload formats low battery message with percentage and state', () => {
        const state = new BatteryState({isPresent: true, percentage: 19, state: BatteryDeviceState.DISCHARGING});
        const payload = buildNotificationPayload({
            type: ThresholdEventType.LOW,
            percentage: 19,
            state,
        });
        assertEqual(payload.title, 'Battery low');
        assert(payload.body.includes('19%'));
        assert(payload.body.includes('Discharging'));
        assertEqual(payload.urgency, 'normal');
    });

    t.test('buildNotificationPayload uses critical urgency for critical events', () => {
        const state = new BatteryState({isPresent: true, percentage: 8, state: BatteryDeviceState.DISCHARGING});
        const payload = buildNotificationPayload({
            type: ThresholdEventType.CRITICAL_LOW,
            percentage: 8,
            state,
        });
        assertEqual(payload.urgency, 'critical');
        assert(payload.body.includes('8%'));
    });

    t.test('notify() dispatches notification and respects enableSound', () => {
        const mockTray = createMockMessageTray();
        const playedSounds = [];
        const mockSoundPlayer = {
            play_from_theme(name) {
                playedSounds.push(name);
            },
        };

        const manager = new NotificationManager({
            messageTrayModule: mockTray.module,
            soundPlayer: mockSoundPlayer,
        });

        const state = new BatteryState({isPresent: true, percentage: 80, state: BatteryDeviceState.CHARGING});
        const ok = manager.notify(
            {type: ThresholdEventType.HIGH_CHARGE, percentage: 80, state},
            {enableSound: true}
        );

        assertEqual(ok, true);
        assertEqual(mockTray.added.length, 1);
        assertEqual(playedSounds.length, 1);
        assertEqual(mockTray.added[0].title, 'High battery charge reached');

        // Sound disabled
        manager.notify(
            {type: ThresholdEventType.LOW, percentage: 18, state},
            {enableSound: false}
        );
        assertEqual(mockTray.added.length, 2);
        assertEqual(playedSounds.length, 1);

        manager.destroy();
        assert(mockTray.added[0].destroyed);
        assert(mockTray.added[1].destroyed);
    });

    return t.summary();
}
