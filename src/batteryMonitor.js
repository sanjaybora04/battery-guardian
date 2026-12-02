import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {BatteryDeviceType, BatteryState} from './batteryState.js';

const UPOWER_BUS_NAME = 'org.freedesktop.UPower';
const UPOWER_OBJECT_PATH = '/org/freedesktop/UPower';
const UPOWER_INTERFACE = 'org.freedesktop.UPower';
const UPOWER_DEVICE_INTERFACE = 'org.freedesktop.UPower.Device';
const DISPLAY_DEVICE_PATH = '/org/freedesktop/UPower/devices/DisplayDevice';

const LOGIN1_BUS_NAME = 'org.freedesktop.login1';
const LOGIN1_OBJECT_PATH = '/org/freedesktop/login1';
const LOGIN1_MANAGER_INTERFACE = 'org.freedesktop.login1.Manager';

const UPOWER_XML = `
<node>
  <interface name="org.freedesktop.UPower">
    <method name="EnumerateDevices">
      <arg type="ao" direction="out" name="devices"/>
    </method>
    <signal name="DeviceAdded">
      <arg type="o" name="device"/>
    </signal>
    <signal name="DeviceRemoved">
      <arg type="o" name="device"/>
    </signal>
  </interface>
</node>`;

const UPOWER_DEVICE_XML = `
<node>
  <interface name="org.freedesktop.UPower.Device">
    <property name="Type" type="u" access="read"/>
    <property name="PowerSupply" type="b" access="read"/>
    <property name="IsPresent" type="b" access="read"/>
    <property name="Percentage" type="d" access="read"/>
    <property name="State" type="u" access="read"/>
    <property name="TimeToEmpty" type="x" access="read"/>
    <property name="TimeToFull" type="x" access="read"/>
    <property name="Energy" type="d" access="read"/>
    <property name="EnergyFull" type="d" access="read"/>
    <property name="EnergyRate" type="d" access="read"/>
    <property name="IconName" type="s" access="read"/>
  </interface>
</node>`;

const UPOWER_NODE_INFO = Gio.DBusNodeInfo.new_for_xml(UPOWER_XML);
const UPOWER_DEVICE_NODE_INFO = Gio.DBusNodeInfo.new_for_xml(UPOWER_DEVICE_XML);

/**
 * Monitors UPower over D-Bus without polling.
 * Handles missing batteries, multiple batteries (via DisplayDevice),
 * D-Bus service restarts, and system suspend/resume.
 */
export class BatteryMonitor {
    /**
     * @param {(state: BatteryState) => void} onStateChanged
     */
    constructor(onStateChanged) {
        this._onStateChanged = onStateChanged;
        this._currentState = BatteryState.missing();
        this._cancellable = new Gio.Cancellable();
        this._destroyed = false;

        this._upowerProxy = null;
        this._upowerSignalIds = [];
        this._deviceProxy = null;
        this._deviceSignalIds = [];
        this._login1SubscriptionId = 0;
        this._batteryCount = 0;
    }

    /** @returns {BatteryState} */
    get currentState() {
        return this._currentState;
    }

    /**
     * Connect to UPower and login1 D-Bus interfaces and emit initial state.
     */
    async start() {
        if (this._destroyed)
            return;

        this._subscribeSleepResume();
        await this._connectUPower();
    }

    /**
     * Force a refresh of the battery device selection and properties.
     */
    async refresh() {
        if (this._destroyed)
            return;
        await this._selectAndBindDevice();
    }

    async _connectUPower() {
        try {
            const proxy = await new Promise((resolve, reject) => {
                Gio.DBusProxy.new_for_bus(
                    Gio.BusType.SYSTEM,
                    Gio.DBusProxyFlags.NONE,
                    UPOWER_NODE_INFO.lookup_interface(UPOWER_INTERFACE),
                    UPOWER_BUS_NAME,
                    UPOWER_OBJECT_PATH,
                    UPOWER_INTERFACE,
                    this._cancellable,
                    (source, res) => {
                        try {
                            resolve(Gio.DBusProxy.new_for_bus_finish(res));
                        } catch (err) {
                            reject(err);
                        }
                    }
                );
            });

            if (this._destroyed)
                return;

            this._upowerProxy = proxy;

            this._upowerSignalIds.push(
                proxy.connect('g-signal', (_proxy, _senderName, signalName) => {
                    if (signalName === 'DeviceAdded' || signalName === 'DeviceRemoved')
                        this._selectAndBindDevice().catch(e => console.error(`[BatteryGuardian] Device refresh failed: ${e.message}`));
                }),
                proxy.connect('notify::g-name-owner', () => {
                    if (proxy.g_name_owner) {
                        this._selectAndBindDevice().catch(e => console.error(`[BatteryGuardian] Reconnect failed: ${e.message}`));
                    } else {
                        this._unbindDevice();
                        this._emitState(BatteryState.missing());
                    }
                })
            );

            await this._selectAndBindDevice();
        } catch (err) {
            if (!err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.error(`[BatteryGuardian] Failed to connect to UPower: ${err.message}`);
            this._emitState(BatteryState.missing());
        }
    }

    async _enumerateDevices() {
        if (!this._upowerProxy)
            return [];

        return new Promise((resolve, reject) => {
            this._upowerProxy.call(
                'EnumerateDevices',
                null,
                Gio.DBusCallFlags.NONE,
                -1,
                this._cancellable,
                (proxy, res) => {
                    try {
                        const result = proxy.call_finish(res);
                        const [paths] = result.deep_unpack();
                        resolve(paths ?? []);
                    } catch (err) {
                        reject(err);
                    }
                }
            );
        });
    }

    async _createDeviceProxy(objectPath) {
        return new Promise((resolve, reject) => {
            Gio.DBusProxy.new_for_bus(
                Gio.BusType.SYSTEM,
                Gio.DBusProxyFlags.GET_INVALIDATED_PROPERTIES,
                UPOWER_DEVICE_NODE_INFO.lookup_interface(UPOWER_DEVICE_INTERFACE),
                UPOWER_BUS_NAME,
                objectPath,
                UPOWER_DEVICE_INTERFACE,
                this._cancellable,
                (source, res) => {
                    try {
                        resolve(Gio.DBusProxy.new_for_bus_finish(res));
                    } catch (err) {
                        reject(err);
                    }
                }
            );
        });
    }

    async _selectAndBindDevice() {
        if (this._destroyed || !this._upowerProxy)
            return;

        let devicePaths = [];
        try {
            devicePaths = await this._enumerateDevices();
        } catch (err) {
            if (!err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.warn(`[BatteryGuardian] EnumerateDevices error: ${err.message}`);
            this._unbindDevice();
            this._emitState(BatteryState.missing());
            return;
        }

        if (this._destroyed)
            return;

        const batteryPaths = [];
        for (const path of devicePaths) {
            if (path === DISPLAY_DEVICE_PATH)
                continue;
            try {
                const probe = await this._createDeviceProxy(path);
                if (this._destroyed)
                    return;
                const type = probe.get_cached_property('Type')?.unpack() ?? BatteryDeviceType.UNKNOWN;
                const isPowerSupply = probe.get_cached_property('PowerSupply')?.unpack() ?? false;
                const isPresent = probe.get_cached_property('IsPresent')?.unpack() ?? false;
                if (type === BatteryDeviceType.BATTERY && isPowerSupply && isPresent)
                    batteryPaths.push(path);
            } catch {
                // Ignore transient device removal during enumeration
            }
        }

        this._batteryCount = batteryPaths.length;

        if (this._batteryCount === 0) {
            this._unbindDevice();
            this._emitState(BatteryState.missing());
            return;
        }

        // Use DisplayDevice when multiple batteries are present (aggregated by UPower),
        // or the single physical battery directly when there is only one.
        const targetPath = this._batteryCount > 1 ? DISPLAY_DEVICE_PATH : batteryPaths[0];

        if (this._deviceProxy && this._deviceProxy.get_object_path() === targetPath) {
            this._emitState(BatteryState.fromDBusProxy(this._deviceProxy, this._batteryCount));
            return;
        }

        this._unbindDevice();

        try {
            const deviceProxy = await this._createDeviceProxy(targetPath);
            if (this._destroyed)
                return;

            this._deviceProxy = deviceProxy;
            this._deviceSignalIds.push(
                deviceProxy.connect('g-properties-changed', () => {
                    this._emitState(BatteryState.fromDBusProxy(this._deviceProxy, this._batteryCount));
                })
            );

            this._emitState(BatteryState.fromDBusProxy(deviceProxy, this._batteryCount));
        } catch (err) {
            if (!err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.error(`[BatteryGuardian] Failed to bind battery device ${targetPath}: ${err.message}`);
            this._emitState(BatteryState.missing());
        }
    }

    _subscribeSleepResume() {
        try {
            this._login1SubscriptionId = Gio.DBus.system.signal_subscribe(
                LOGIN1_BUS_NAME,
                LOGIN1_MANAGER_INTERFACE,
                'PrepareForSleep',
                LOGIN1_OBJECT_PATH,
                null,
                Gio.DBusSignalFlags.NONE,
                (_connection, _sender, _path, _iface, _signal, params) => {
                    const [sleeping] = params.deep_unpack();
                    if (!sleeping && !this._destroyed) {
                        // System just resumed from suspend; refresh UPower state
                        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                            this.refresh().catch(() => {});
                            return GLib.SOURCE_REMOVE;
                        });
                    }
                }
            );
        } catch (err) {
            console.warn(`[BatteryGuardian] Could not subscribe to login1 PrepareForSleep: ${err.message}`);
        }
    }

    _emitState(nextState) {
        if (this._destroyed)
            return;
        if (this._currentState.equals(nextState))
            return;
        this._currentState = nextState;
        this._onStateChanged?.(nextState);
    }

    _unbindDevice() {
        if (this._deviceProxy) {
            for (const id of this._deviceSignalIds)
                this._deviceProxy.disconnect(id);
            this._deviceSignalIds = [];
            this._deviceProxy = null;
        }
    }

    /**
     * Disconnect all D-Bus signals and release proxies.
     */
    destroy() {
        this._destroyed = true;
        this._cancellable.cancel();

        if (this._login1SubscriptionId !== 0) {
            Gio.DBus.system.signal_unsubscribe(this._login1SubscriptionId);
            this._login1SubscriptionId = 0;
        }

        this._unbindDevice();

        if (this._upowerProxy) {
            for (const id of this._upowerSignalIds)
                this._upowerProxy.disconnect(id);
            this._upowerSignalIds = [];
            this._upowerProxy = null;
        }

        this._onStateChanged = null;
    }
}
