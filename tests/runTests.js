import {runBatteryStateTests} from './batteryState.test.js';
import {runNotificationManagerTests} from './notificationManager.test.js';
import {runThresholdEngineTests} from './thresholdEngine.test.js';

const results = [
    runBatteryStateTests(),
    runThresholdEngineTests(),
    runNotificationManagerTests(),
];

const totalPassed = results.reduce((acc, r) => acc + r.passed, 0);
const totalFailed = results.reduce((acc, r) => acc + r.failed, 0);

print(`\nTotal: ${totalPassed} passed, ${totalFailed} failed`);

if (totalFailed > 0)
    imports.system.exit(1);
