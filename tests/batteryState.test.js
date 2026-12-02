import {BatteryDeviceState, BatteryState} from '../src/batteryState.js';
import {assert, assertEqual, TestRunner} from './testUtils.js';

export function runBatteryStateTests() {
    const t = new TestRunner('BatteryState');

    t.test('missing() returns non-present zeroed state', () => {
        const s = BatteryState.missing();
        assertEqual(s.isPresent, false);
        assertEqual(s.percentage, 0);
        assertEqual(s.state, BatteryDeviceState.UNKNOWN);
        assertEqual(s.batteryCount, 0);
        assertEqual(s.stateLabel, 'Unknown');
    });

    t.test('clamps out-of-range percentages safely', () => {
        const over = new BatteryState({isPresent: true, percentage: 135, state: BatteryDeviceState.CHARGING});
        const under = new BatteryState({isPresent: true, percentage: -12, state: BatteryDeviceState.DISCHARGING});
        assertEqual(over.percentage, 100);
        assertEqual(under.percentage, 0);
    });

    t.test('exposes UPower state helpers accurately', () => {
        const charging = new BatteryState({isPresent: true, percentage: 55, state: BatteryDeviceState.CHARGING});
        assert(charging.isCharging);
        assert(!charging.isDischarging);
        assert(charging.isPluggedIn);
        assertEqual(charging.stateLabel, 'Charging');

        const discharging = new BatteryState({isPresent: true, percentage: 40, state: BatteryDeviceState.DISCHARGING});
        assert(discharging.isDischarging);
        assert(!discharging.isCharging);
        assert(!discharging.isPluggedIn);
        assertEqual(discharging.stateLabel, 'Discharging');

        const full = new BatteryState({isPresent: true, percentage: 100, state: BatteryDeviceState.FULLY_CHARGED});
        assert(full.isFullyCharged);
        assert(full.isPluggedIn);
        assertEqual(full.stateLabel, 'Fully charged');
    });

    t.test('equals() compares all normalized fields', () => {
        const a = new BatteryState({isPresent: true, percentage: 58, state: BatteryDeviceState.DISCHARGING});
        const b = new BatteryState({isPresent: true, percentage: 58, state: BatteryDeviceState.DISCHARGING});
        const c = new BatteryState({isPresent: true, percentage: 57, state: BatteryDeviceState.DISCHARGING});
        assert(a.equals(b));
        assert(!a.equals(c));
        assert(!a.equals(null));
    });

    return t.summary();
}
