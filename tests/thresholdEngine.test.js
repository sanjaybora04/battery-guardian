import {BatteryDeviceState, BatteryState} from '../src/batteryState.js';
import {BatteryCondition, ThresholdEngine, ThresholdEventType} from '../src/thresholdEngine.js';
import {assert, assertEqual, TestRunner} from './testUtils.js';

function defaultConfig(overrides = {}) {
    return {
        criticalThreshold: 10,
        lowThreshold: 20,
        highThreshold: 80,
        hysteresisMargin: 3,
        enableNotifications: true,
        notifyOnDischarging: true,
        notifyOnCharging: true,
        notifyOnFull: true,
        enableSound: true,
        enableIconColoring: true,
        ...overrides,
    };
}

function makeState(percentage, state = BatteryDeviceState.DISCHARGING, isPresent = true) {
    return new BatteryState({isPresent, percentage, state});
}

export function runThresholdEngineTests() {
    const t = new TestRunner('ThresholdEngine');

    t.test('Low battery threshold crossing while discharging', () => {
        const engine = new ThresholdEngine();
        const cfg = defaultConfig();

        const r1 = engine.evaluate(makeState(25, BatteryDeviceState.DISCHARGING), cfg);
        assertEqual(r1.condition, BatteryCondition.NORMAL);
        assertEqual(r1.events.length, 0);

        const r2 = engine.evaluate(makeState(19, BatteryDeviceState.DISCHARGING), cfg);
        assertEqual(r2.condition, BatteryCondition.LOW);
        assertEqual(r2.events.length, 1);
        assertEqual(r2.events[0].type, ThresholdEventType.LOW);
        assertEqual(r2.events[0].percentage, 19);
    });

    t.test('Critical threshold crossing while discharging', () => {
        const engine = new ThresholdEngine();
        const cfg = defaultConfig();

        engine.evaluate(makeState(20, BatteryDeviceState.DISCHARGING), cfg);
        const rCrit = engine.evaluate(makeState(10, BatteryDeviceState.DISCHARGING), cfg);
        assertEqual(rCrit.condition, BatteryCondition.CRITICAL);
        assertEqual(rCrit.events.length, 1);
        assertEqual(rCrit.events[0].type, ThresholdEventType.CRITICAL_LOW);
    });

    t.test('High charging threshold crossing while charging', () => {
        const engine = new ThresholdEngine();
        const cfg = defaultConfig();

        const r1 = engine.evaluate(makeState(78, BatteryDeviceState.CHARGING), cfg);
        assertEqual(r1.condition, BatteryCondition.NORMAL);
        assertEqual(r1.events.length, 0);

        const r2 = engine.evaluate(makeState(80, BatteryDeviceState.CHARGING), cfg);
        assertEqual(r2.condition, BatteryCondition.HIGH);
        assertEqual(r2.events.length, 1);
        assertEqual(r2.events[0].type, ThresholdEventType.HIGH_CHARGE);
    });

    t.test('Threshold equality triggers at exact boundary', () => {
        const engine = new ThresholdEngine();
        const cfg = defaultConfig({lowThreshold: 20, highThreshold: 80});

        const rLow = engine.evaluate(makeState(20, BatteryDeviceState.DISCHARGING), cfg);
        assertEqual(rLow.condition, BatteryCondition.LOW);
        assertEqual(rLow.events.length, 1);
        assertEqual(rLow.events[0].type, ThresholdEventType.LOW);

        const rHigh = engine.evaluate(makeState(80, BatteryDeviceState.CHARGING), cfg);
        assertEqual(rHigh.condition, BatteryCondition.HIGH);
        assertEqual(rHigh.events.length, 1);
        assertEqual(rHigh.events[0].type, ThresholdEventType.HIGH_CHARGE);
    });

    t.test('Charging-to-discharging transition does not fire high alert and handles low alert', () => {
        const engine = new ThresholdEngine();
        const cfg = defaultConfig();

        // Charging at 85% -> fires HIGH_CHARGE once
        const r1 = engine.evaluate(makeState(85, BatteryDeviceState.CHARGING), cfg);
        assertEqual(r1.events.length, 1);
        assertEqual(r1.events[0].type, ThresholdEventType.HIGH_CHARGE);

        // Unplugged at 85% -> no alerts, condition NORMAL
        const r2 = engine.evaluate(makeState(85, BatteryDeviceState.DISCHARGING), cfg);
        assertEqual(r2.condition, BatteryCondition.NORMAL);
        assertEqual(r2.events.length, 0);
    });

    t.test('Discharging-to-charging transition suppresses low alerts', () => {
        const engine = new ThresholdEngine();
        const cfg = defaultConfig();

        // Plugged in at 15% (below low threshold) -> should NOT fire LOW alert while charging
        const r = engine.evaluate(makeState(15, BatteryDeviceState.CHARGING), cfg);
        assertEqual(r.condition, BatteryCondition.LOW);
        assertEqual(r.events.length, 0);
    });

    t.test('Duplicate notification prevention when fluctuating around threshold', () => {
        const engine = new ThresholdEngine();
        const cfg = defaultConfig({lowThreshold: 20, hysteresisMargin: 3});

        const r1 = engine.evaluate(makeState(20, BatteryDeviceState.DISCHARGING), cfg);
        assertEqual(r1.events.length, 1);

        // Fluctuates 21% -> 19% -> 22% -> 20% (never reaches 20 + 3 = 23%)
        assertEqual(engine.evaluate(makeState(21, BatteryDeviceState.DISCHARGING), cfg).events.length, 0);
        assertEqual(engine.evaluate(makeState(19, BatteryDeviceState.DISCHARGING), cfg).events.length, 0);
        assertEqual(engine.evaluate(makeState(22, BatteryDeviceState.DISCHARGING), cfg).events.length, 0);
        assertEqual(engine.evaluate(makeState(20, BatteryDeviceState.DISCHARGING), cfg).events.length, 0);
    });

    t.test('Re-arming notification behavior after crossing hysteresis margin', () => {
        const engine = new ThresholdEngine();
        const cfg = defaultConfig({lowThreshold: 20, hysteresisMargin: 3});

        // First trigger at 19%
        assertEqual(engine.evaluate(makeState(19, BatteryDeviceState.DISCHARGING), cfg).events.length, 1);

        // Charge up to 24% (>= 20 + 3 = 23%) -> re-arms LOW
        assertEqual(engine.evaluate(makeState(24, BatteryDeviceState.CHARGING), cfg).events.length, 0);

        // Discharge back to 20% -> triggers again
        const rRearmed = engine.evaluate(makeState(20, BatteryDeviceState.DISCHARGING), cfg);
        assertEqual(rRearmed.events.length, 1);
        assertEqual(rRearmed.events[0].type, ThresholdEventType.LOW);
    });

    t.test('Invalid settings (low >= high or critical >= low) rejected safely', () => {
        const engine = new ThresholdEngine();
        const badCfg = defaultConfig({lowThreshold: 85, highThreshold: 80});

        const r = engine.evaluate(makeState(15, BatteryDeviceState.DISCHARGING), badCfg);
        assertEqual(r.validConfig, false);
        assert(r.configErrors.length > 0);
        assertEqual(r.events.length, 0);
        assertEqual(r.condition, BatteryCondition.NORMAL);
    });

    t.test('Missing battery handled gracefully', () => {
        const engine = new ThresholdEngine();
        const cfg = defaultConfig();

        const r = engine.evaluate(BatteryState.missing(), cfg);
        assertEqual(r.condition, BatteryCondition.MISSING);
        assertEqual(r.events.length, 0);
    });

    t.test('Fully charged state emits FULL_CHARGE once and avoids duplicate HIGH_CHARGE', () => {
        const engine = new ThresholdEngine();
        const cfg = defaultConfig();

        const r1 = engine.evaluate(makeState(100, BatteryDeviceState.FULLY_CHARGED), cfg);
        assertEqual(r1.condition, BatteryCondition.FULL);
        assertEqual(r1.events.length, 1);
        assertEqual(r1.events[0].type, ThresholdEventType.FULL_CHARGE);

        // Repeated updates while full do not re-notify
        const r2 = engine.evaluate(makeState(100, BatteryDeviceState.FULLY_CHARGED), cfg);
        assertEqual(r2.events.length, 0);
    });

    return t.summary();
}
