import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {SETTINGS_KEYS, validateSettingsConfig} from './src/settingsManager.js';

/**
 * Build a slider row backed by a GSettings integer key.
 *
 * @param {Gio.Settings} settings
 * @param {object} opts
 * @param {string} opts.key
 * @param {string} opts.title
 * @param {string} opts.subtitle
 * @param {number} opts.min
 * @param {number} opts.max
 * @param {number} [opts.step=1]
 * @returns {{ row: Adw.ActionRow, scale: Gtk.Scale, valueLabel: Gtk.Label }}
 */
function createSliderRow(settings, {key, title, subtitle, min, max, step = 1}) {
    const row = new Adw.ActionRow({
        title,
        subtitle,
    });

    const adjustment = new Gtk.Adjustment({
        lower: min,
        upper: max,
        step_increment: step,
        page_increment: 5,
        value: settings.get_int(key),
    });

    const valueLabel = new Gtk.Label({
        label: `${settings.get_int(key)}%`,
        width_chars: 5,
        xalign: 1,
        css_classes: ['numeric', 'dim-label'],
    });

    const scale = new Gtk.Scale({
        orientation: Gtk.Orientation.HORIZONTAL,
        adjustment,
        digits: 0,
        draw_value: false,
        hexpand: true,
        valign: Gtk.Align.CENTER,
        width_request: 180,
    });

    settings.bind(key, adjustment, 'value', Gio.SettingsBindFlags.DEFAULT);

    adjustment.connect('value-changed', () => {
        valueLabel.set_label(`${Math.round(adjustment.get_value())}%`);
    });

    row.add_suffix(scale);
    row.add_suffix(valueLabel);
    row.activatable_widget = scale;

    return {row, scale, valueLabel};
}

export default class BatteryGuardianPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        window.set_default_size(640, 620);
        window.set_title('Battery Guardian');

        // ------------------------------------------------------------------
        // Page 1: General, Battery Thresholds, Notifications
        // ------------------------------------------------------------------
        const mainPage = new Adw.PreferencesPage({
            title: 'Thresholds & Alerts',
            icon_name: 'preferences-system-power-symbolic',
        });

        const validationBanner = new Adw.Banner({
            title: '',
            revealed: false,
        });

        // 1. General
        const generalGroup = new Adw.PreferencesGroup({
            title: 'General',
            description: 'Master controls for Battery Guardian alerts and monitoring.',
        });
        generalGroup.add(validationBanner);

        const enableNotificationsRow = new Adw.SwitchRow({
            title: 'Enable Notifications',
            subtitle: 'Show desktop alerts when battery thresholds are crossed',
        });
        settings.bind(
            SETTINGS_KEYS.ENABLE_NOTIFICATIONS,
            enableNotificationsRow,
            'active',
            Gio.SettingsBindFlags.DEFAULT
        );
        generalGroup.add(enableNotificationsRow);

        const hysteresisRow = createSliderRow(settings, {
            key: SETTINGS_KEYS.HYSTERESIS_MARGIN,
            title: 'Re-arm Hysteresis Margin',
            subtitle: 'Percentage buffer required before an alert can trigger again',
            min: 1,
            max: 15,
        });
        generalGroup.add(hysteresisRow.row);

        mainPage.add(generalGroup);

        // 2. Battery Thresholds
        const thresholdsGroup = new Adw.PreferencesGroup({
            title: 'Battery Thresholds',
            description: 'Configure critical, low, and high charge alert levels. Critical < Low < High.',
        });

        const criticalSlider = createSliderRow(settings, {
            key: SETTINGS_KEYS.CRITICAL_THRESHOLD,
            title: 'Critical Threshold',
            subtitle: 'Urgent warning while discharging',
            min: 2,
            max: 50,
        });
        thresholdsGroup.add(criticalSlider.row);

        const lowSlider = createSliderRow(settings, {
            key: SETTINGS_KEYS.LOW_THRESHOLD,
            title: 'Low Battery Threshold',
            subtitle: 'Standard warning while discharging (default: 20%)',
            min: 5,
            max: 90,
        });
        thresholdsGroup.add(lowSlider.row);

        const highSlider = createSliderRow(settings, {
            key: SETTINGS_KEYS.HIGH_THRESHOLD,
            title: 'High Charge Threshold',
            subtitle: 'Reminder to unplug while charging (default: 80%)',
            min: 50,
            max: 100,
        });
        thresholdsGroup.add(highSlider.row);

        mainPage.add(thresholdsGroup);

        // 3. Notifications
        const notificationsGroup = new Adw.PreferencesGroup({
            title: 'Notifications',
            description: 'Choose which battery events trigger notifications and sound alerts.',
        });

        const dischargingNotifyRow = new Adw.SwitchRow({
            title: 'Discharging Alerts',
            subtitle: 'Notify when battery drops below low or critical thresholds',
        });
        settings.bind(
            SETTINGS_KEYS.NOTIFY_ON_DISCHARGING,
            dischargingNotifyRow,
            'active',
            Gio.SettingsBindFlags.DEFAULT
        );
        notificationsGroup.add(dischargingNotifyRow);

        const chargingNotifyRow = new Adw.SwitchRow({
            title: 'Charging Alerts',
            subtitle: 'Notify when battery reaches the high charge threshold',
        });
        settings.bind(
            SETTINGS_KEYS.NOTIFY_ON_CHARGING,
            chargingNotifyRow,
            'active',
            Gio.SettingsBindFlags.DEFAULT
        );
        notificationsGroup.add(chargingNotifyRow);

        const fullNotifyRow = new Adw.SwitchRow({
            title: 'Fully Charged Alert',
            subtitle: 'Notify when battery reaches 100% / Fully Charged',
        });
        settings.bind(
            SETTINGS_KEYS.NOTIFY_ON_FULL,
            fullNotifyRow,
            'active',
            Gio.SettingsBindFlags.DEFAULT
        );
        notificationsGroup.add(fullNotifyRow);

        const soundRow = new Adw.SwitchRow({
            title: 'Sound Alerts',
            subtitle: 'Play a system notification sound when an alert is shown',
        });
        settings.bind(
            SETTINGS_KEYS.ENABLE_SOUND,
            soundRow,
            'active',
            Gio.SettingsBindFlags.DEFAULT
        );
        notificationsGroup.add(soundRow);

        mainPage.add(notificationsGroup);
        window.add(mainPage);

        // ------------------------------------------------------------------
        // Page 2: About
        // ------------------------------------------------------------------
        const aboutPage = new Adw.PreferencesPage({
            title: 'About',
            icon_name: 'help-about-symbolic',
        });

        const aboutGroup = new Adw.PreferencesGroup({
            title: 'About Battery Guardian',
        });

        aboutGroup.add(new Adw.ActionRow({
            title: 'Battery Guardian',
            subtitle: `Version ${this.metadata.version ?? 1} • Target GNOME Shell ${(this.metadata['shell-version'] ?? []).join(', ')}`,
        }));

        aboutGroup.add(new Adw.ActionRow({
            title: 'License',
            subtitle: 'MIT License',
        }));

        aboutPage.add(aboutGroup);
        window.add(aboutPage);

        // ------------------------------------------------------------------
        // Live Validation
        // ------------------------------------------------------------------
        const updateValidation = () => {
            const config = {
                criticalThreshold: settings.get_int(SETTINGS_KEYS.CRITICAL_THRESHOLD),
                lowThreshold: settings.get_int(SETTINGS_KEYS.LOW_THRESHOLD),
                highThreshold: settings.get_int(SETTINGS_KEYS.HIGH_THRESHOLD),
                hysteresisMargin: settings.get_int(SETTINGS_KEYS.HYSTERESIS_MARGIN),
            };
            const {valid, errors} = validateSettingsConfig(config);
            validationBanner.set_title(errors.join(' '));
            validationBanner.set_revealed(!valid);
        };

        const signalId = settings.connect('changed', updateValidation);
        updateValidation();

        window.connect('close-request', () => {
            settings.disconnect(signalId);
        });
    }
}
