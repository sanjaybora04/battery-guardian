/**
 * Compatibility adapter for locating and observing GNOME Shell's native
 * battery indicator without brittle assumptions across Shell versions.
 *
 * Verified target: GNOME Shell 50.1 (QuickSettings -> _system -> _indicator / _systemItem.powerToggle).
 */

/**
 * Inspect GNOME Shell's Main.panel to locate the native battery indicator actors.
 *
 * @param {object} mainModule GNOME Shell `Main` module
 * @returns {{
 *   supported: boolean,
 *   reason: string|null,
 *   quickSettings: object|null,
 *   systemIndicator: object|null,
 *   panelIcon: object|null,
 *   powerToggle: object|null,
 *   powerToggleIcon: object|null,
 * }}
 */
export function locateNativeBatteryIndicator(mainModule) {
    const quickSettings = mainModule?.panel?.statusArea?.quickSettings ?? null;
    if (!quickSettings) {
        return {
            supported: false,
            reason: 'Main.panel.statusArea.quickSettings is unavailable.',
            quickSettings: null,
            systemIndicator: null,
            panelIcon: null,
            powerToggle: null,
            powerToggleIcon: null,
        };
    }

    const systemIndicator = quickSettings._system ?? null;
    if (!systemIndicator) {
        return {
            supported: false,
            reason: 'quickSettings._system indicator is unavailable.',
            quickSettings,
            systemIndicator: null,
            panelIcon: null,
            powerToggle: null,
            powerToggleIcon: null,
        };
    }

    const panelIcon = systemIndicator._indicator ?? null;
    if (!panelIcon || typeof panelIcon.add_style_class_name !== 'function') {
        return {
            supported: false,
            reason: 'systemIndicator._indicator does not expose St.Widget style class APIs.',
            quickSettings,
            systemIndicator,
            panelIcon: null,
            powerToggle: null,
            powerToggleIcon: null,
        };
    }

    const powerToggle = systemIndicator._systemItem?.powerToggle ?? null;
    const powerToggleIcon = (powerToggle?._icon && typeof powerToggle._icon.add_style_class_name === 'function')
        ? powerToggle._icon
        : null;

    return {
        supported: true,
        reason: null,
        quickSettings,
        systemIndicator,
        panelIcon,
        powerToggle,
        powerToggleIcon,
    };
}
