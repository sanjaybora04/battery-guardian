export class TestRunner {
    constructor(suiteName) {
        this._suiteName = suiteName;
        this._passed = 0;
        this._failed = 0;
    }

    test(name, fn) {
        try {
            fn();
            this._passed++;
            print(`  [PASS] ${name}`);
        } catch (err) {
            this._failed++;
            printerr(`  [FAIL] ${name}: ${err.message}`);
            if (err.stack)
                printerr(err.stack);
        }
    }

    summary() {
        print(`Suite "${this._suiteName}": ${this._passed} passed, ${this._failed} failed`);
        return {passed: this._passed, failed: this._failed};
    }
}

export function assert(condition, message = 'Assertion failed') {
    if (!condition)
        throw new Error(message);
}

export function assertEqual(actual, expected, message = '') {
    if (actual !== expected) {
        const prefix = message ? `${message}: ` : '';
        throw new Error(`${prefix}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
}
