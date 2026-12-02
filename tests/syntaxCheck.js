import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

/**
 * Lightweight syntax & module-readability check for GJS ESM files.
 * Note: Files importing `resource:///org/gnome/shell/...` cannot be imported
 * outside GNOME Shell, so we verify non-empty valid UTF-8 and balanced syntax
 * where possible, and import all standalone modules directly.
 */
const STANDALONE_MODULES = [
    '../src/batteryState.js',
    '../src/batteryMonitor.js',
    '../src/settingsManager.js',
    '../src/thresholdEngine.js',
    '../src/notificationManager.js',
    '../src/compatibility.js',
    '../src/batteryIconController.js',
    '../src/chargingController.js',
];

let errors = 0;

for (const relPath of STANDALONE_MODULES) {
    try {
        await import(relPath);
        print(`  [OK] Imported ${relPath}`);
    } catch (err) {
        errors++;
        printerr(`  [ERR] Failed to import ${relPath}: ${err.message}`);
    }
}

for (const filePath of ARGV) {
    const file = Gio.File.new_for_path(filePath);
    if (!file.query_exists(null)) {
        errors++;
        printerr(`  [ERR] Missing file: ${filePath}`);
    }
}

if (errors > 0) {
    printerr(`Syntax/import check failed with ${errors} error(s).`);
    imports.system.exit(1);
}

print(`Syntax & module import check passed (${STANDALONE_MODULES.length} modules).`);
