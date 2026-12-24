// SysMon Bar + Stats-style popups
//
// Six two-line monitor modules in the top bar, each its own panel button:
//
//   [thermo] 68°C        ● 7 KB/s     Sensor    GPU    CPU    RAM
//            2461 RPM    ● 25 KB/s    17W       18%    59%    79%
//
// Clicking a module opens that module's detail popup, laid out like the macOS
// Stats widgets: a centred header, a donut gauge with the headline value and
// icon/label stat rows beside it, centred section titles between hairlines,
// filled area charts, coloured-bullet detail rows, a stacked bar, the three
// average-load columns and a "Top processes" table.
//
// The popup is a normal PanelMenu popup, so the liquid-glass extension paints
// it with the same glass as every other panel menu; this file only builds the
// content. Everything is sampled from sysfs and /proc; nothing here touches
// the session, the panel controller or another extension's actors.

import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

const UPDATE_MS = 1000;
const HISTORY = 60;
const HWMON = '/sys/class/hwmon';
const DRM = '/sys/class/drm';

const CARD_W = 300;                        // matches the Stats widgets (~297-305 pt)
const CARD_PAD = 12;
const CONTENT_W = CARD_W - CARD_PAD * 2;   // 276
const CHART_H = 62;
const GAUGE_SIZE = 62;

const KINDS = ['temp', 'net', 'power', 'gpu', 'cpu', 'ram'];
const TITLES = {
    temp: 'Temps',
    net: 'Network',
    power: 'Sensors',
    gpu: 'GPU',
    cpu: 'CPU',
    ram: 'RAM',
};

// Stats' palette
const C_BLUE = [0.20, 0.48, 1.00];
const C_RED = [1.00, 0.27, 0.23];
const C_ORANGE = [1.00, 0.58, 0.00];
const C_CYAN = [0.20, 0.78, 0.85];
const C_PURPLE = [0.55, 0.44, 1.00];
const C_GRAY = [0.62, 0.62, 0.66];
const C_GREEN = [0.20, 0.78, 0.35];

// ---------- small sysfs/proc helpers ----------

function readText(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        if (!ok || bytes === null)
            return null;
        return new TextDecoder('utf-8').decode(bytes);
    } catch (e) {
        return null;
    }
}

function readNumber(path) {
    const text = readText(path);
    if (text === null)
        return null;
    const value = parseFloat(text.trim());
    return Number.isFinite(value) ? value : null;
}

function listDir(path) {
    const names = [];
    try {
        const file = Gio.File.new_for_path(path);
        const enumerator = file.enumerate_children(
            'standard::name,standard::type',
            Gio.FileQueryInfoFlags.NONE, null);
        let info;
        while ((info = enumerator.next_file(null)) !== null)
            names.push(info.get_name());
        enumerator.close(null);
    } catch (e) {
        return names;
    }
    return names;
}

function listPids() {
    const pids = [];
    try {
        const file = Gio.File.new_for_path('/proc');
        const enumerator = file.enumerate_children(
            'standard::name,standard::type',
            Gio.FileQueryInfoFlags.NONE, null);
        let info;
        while ((info = enumerator.next_file(null)) !== null) {
            const name = info.get_name();
            if (!/^\d+$/.test(name))
                continue;
            if (info.get_file_type() !== Gio.FileType.DIRECTORY)
                continue;
            pids.push(parseInt(name, 10));
        }
        enumerator.close(null);
    } catch (e) {
        // /proc is always there; nothing useful to do if it is not
    }
    return pids;
}

// ---------- samplers (pure reads, no state) ----------

const Sampler = {
    sensors() {
        let temp = null;
        let fan = null;

        for (const hwmon of listDir(HWMON)) {
            const base = `${HWMON}/${hwmon}`;
            const name = (readText(`${base}/name`) ?? '').trim();

            if (name === 'coretemp' || name === 'k10temp' || name === 'zenpower') {
                for (const file of listDir(base)) {
                    if (!/^temp\d+_input$/.test(file))
                        continue;
                    const value = readNumber(`${base}/${file}`);
                    if (value === null)
                        continue;
                    const celsius = value / 1000;
                    if (celsius > 0 && (temp === null || celsius > temp))
                        temp = celsius;
                }
            }

            if (fan === null || name === 'thinkpad') {
                for (const file of listDir(base)) {
                    if (!/^fan\d+_input$/.test(file))
                        continue;
                    const value = readNumber(`${base}/${file}`);
                    if (value !== null && value > 0) {
                        fan = value;
                        if (name === 'thinkpad')
                            break;
                    }
                }
            }
        }

        if (temp === null) {
            const fallback = readNumber(`${HWMON}/hwmon0/temp1_input`);
            if (fallback !== null)
                temp = fallback / 1000;
        }

        return {temp, fan};
    },

    // every temperature sensor this box exposes, grouped by the chip it
    // belongs to, in the order the Temps popup lists them
    sensorDetail() {
        let packageTemp = null;
        const cores = [];
        const extra = [];

        for (const hwmon of listDir(HWMON)) {
            const base = `${HWMON}/${hwmon}`;
            const name = (readText(`${base}/name`) ?? '').trim();

            if (name === 'coretemp' || name === 'k10temp' || name === 'zenpower') {
                for (const file of listDir(base)) {
                    const match = /^temp(\d+)_input$/.exec(file);
                    if (!match)
                        continue;
                    const value = readNumber(`${base}/${file}`);
                    if (value === null)
                        continue;
                    const celsius = value / 1000;
                    if (!(celsius > 0))
                        continue;
                    const label = (readText(`${base}/temp${match[1]}_label`) ?? '').trim();
                    if (label.startsWith('Package')) {
                        packageTemp = celsius;
                    } else if (/^Core \d+$/.test(label)) {
                        cores.push({label, index: parseInt(label.slice(5), 10), value: celsius});
                    }
                }
            } else if (name === 'nvme') {
                const value = readNumber(`${base}/temp1_input`);
                if (value !== null && value > 0)
                    extra.push({group: 'Storage', label: 'NVMe', value: value / 1000});
            } else if (name.startsWith('iwlwifi')) {
                const value = readNumber(`${base}/temp1_input`);
                if (value !== null && value > 0)
                    extra.push({group: 'Wireless', label: 'Wi-Fi', value: value / 1000});
            } else if (name === 'acpitz') {
                const value = readNumber(`${base}/temp1_input`);
                if (value !== null && value > 0)
                    extra.push({group: 'Other', label: 'ACPI', value: value / 1000});
            } else if (name.startsWith('BAT')) {
                const value = readNumber(`${base}/temp1_input`);
                if (value !== null && value > 0)
                    extra.push({group: 'Other', label: 'Battery', value: value / 1000});
            }
        }

        cores.sort((a, b) => a.index - b.index);
        return {packageTemp, cores, extra};
    },

    network() {
        const text = readText('/proc/net/dev');
        if (text === null)
            return null;

        let rx = 0;
        let tx = 0;
        const ifaces = [];
        for (const line of text.split('\n')) {
            const idx = line.indexOf(':');
            if (idx < 0)
                continue;
            const iface = line.slice(0, idx).trim();
            if (iface === 'lo' || iface === '')
                continue;
            const cols = line.slice(idx + 1).trim().split(/\s+/);
            if (cols.length < 9)
                continue;
            const ifaceRx = parseInt(cols[0], 10) || 0;
            const ifaceTx = parseInt(cols[8], 10) || 0;
            rx += ifaceRx;
            tx += ifaceTx;
            ifaces.push({iface, rx: ifaceRx, tx: ifaceTx});
        }
        return {rx, tx, ifaces};
    },

    // interface facts for the Network popup: name, state and MAC
    interfaceDetail() {
        // the interface that is actually carrying traffic wins; otherwise fall
        // back to the first non-loopback one, so the row never says "Down"
        // while Wi-Fi is up
        let upName = null;
        let anyName = null;
        let anyState = 'Down';
        for (const name of listDir('/sys/class/net')) {
            if (name === 'lo')
                continue;
            const state = (readText(`/sys/class/net/${name}/operstate`) ?? '').trim();
            if (state === 'up' && upName === null)
                upName = name;
            if (anyName === null) {
                anyName = name;
                anyState = state === 'down' ? 'Down' : state || 'Down';
            }
        }
        const active = upName ?? anyName;
        const status = upName !== null ? 'Up' : anyState;
        const mac = active !== null
            ? (readText(`/sys/class/net/${active}/address`) ?? '').trim() : '';
        return {name: active ?? '', status, mac};
    },

    localIp() {
        const text = readText('/proc/net/fib_trie');
        if (text === null)
            return '';
        const lines = text.split('\n');
        for (let i = 0; i < lines.length - 1; i++) {
            if (!/host LOCAL/.test(lines[i + 1]))
                continue;
            const match = /^\s*\|--\s+(\d+\.\d+\.\d+\.\d+)/.exec(lines[i]);
            if (!match)
                continue;
            const ip = match[1];
            if (ip.startsWith('127.') || ip === '0.0.0.0')
                continue;
            return ip;
        }
        return '';
    },

    cpu() {
        const text = readText('/proc/stat');
        if (text === null)
            return null;
        let total = null;
        const cores = [];
        for (const line of text.split('\n')) {
            const match = /^cpu(\d*)\s+(.*)$/.exec(line);
            if (!match)
                continue;
            const cols = match[2].trim().split(/\s+/).map(Number);
            if (cols.length < 4 || cols.some(v => Number.isNaN(v)))
                continue;
            const entry = {
                idle: cols[3] + (cols[4] ?? 0),
                total: cols.reduce((a, b) => a + b, 0),
                user: cols[0] + (cols[1] ?? 0),
                system: cols[2] + (cols[5] ?? 0) + (cols[6] ?? 0) + (cols[7] ?? 0),
                iowait: cols[4] ?? 0,
            };
            if (match[1] === '')
                total = entry;
            else
                cores.push(entry);
        }
        return {total, cores};
    },

    frequencies() {
        let sum = 0;
        let count = 0;
        let min = null;
        let max = null;
        for (const cpu of listDir('/sys/devices/system/cpu')) {
            if (!/^cpu\d+$/.test(cpu))
                continue;
            const value = readNumber(`/sys/devices/system/cpu/${cpu}/cpufreq/scaling_cur_freq`);
            if (value === null)
                continue;
            sum += value;
            count++;
            if (min === null || value < min)
                min = value;
            if (max === null || value > max)
                max = value;
        }
        if (count === 0)
            return null;
        return {avg: sum / count / 1e6, min: min / 1e6, max: max / 1e6};
    },

    load() {
        const text = readText('/proc/loadavg');
        if (text === null)
            return null;
        const cols = text.trim().split(/\s+/).slice(0, 3).map(Number);
        if (cols.length < 3 || cols.some(v => Number.isNaN(v)))
            return null;
        return cols;
    },

    uptime() {
        const text = readText('/proc/uptime');
        if (text === null)
            return null;
        const value = parseFloat(text.trim().split(/\s+/)[0]);
        return Number.isFinite(value) ? value : null;
    },

    memory() {
        const text = readText('/proc/meminfo');
        if (text === null)
            return null;
        const map = {};
        for (const line of text.split('\n')) {
            const idx = line.indexOf(':');
            if (idx < 0)
                continue;
            const value = parseFloat(line.slice(idx + 1).trim());
            if (Number.isFinite(value))
                map[line.slice(0, idx)] = value;
        }
        const total = map.MemTotal ?? 0;
        const available = map.MemAvailable ?? 0;
        const free = map.MemFree ?? 0;
        const buffers = map.Buffers ?? 0;
        const cached = (map.Cached ?? 0) + (map.SReclaimable ?? 0);
        const used = total - available;
        const swapTotal = map.SwapTotal ?? 0;
        const swapFree = map.SwapFree ?? 0;
        const slab = map.Slab ?? 0;
        const app = Math.max(0, used - buffers - cached);
        const wired = Math.max(0, buffers + slab);
        return {
            total,
            available,
            free,
            buffers,
            cached,
            slab,
            used,
            app,
            wired,
            swapTotal,
            swapUsed: swapTotal - swapFree,
            percent: total > 0 ? 100 * used / total : null,
        };
    },

    pressure() {
        const text = readText('/proc/pressure/memory');
        if (text === null)
            return null;
        const some = /some\s+avg10=([\d.]+)/.exec(text);
        const full = /full\s+avg10=([\d.]+)/.exec(text);
        return {
            some: some ? parseFloat(some[1]) : 0,
            full: full ? parseFloat(full[1]) : 0,
        };
    },

    gpuIdle() {
        for (const card of listDir(DRM)) {
            if (!/^card\d+$/.test(card))
                continue;
            const value = readNumber(`${DRM}/${card}/power/rc6_residency_ms`);
            if (value !== null)
                return value;
        }
        return null;
    },

    gpuDriver() {
        const text = readText(`${DRM}/card0/device/uevent`);
        if (text === null)
            return '';
        const match = /^DRIVER=(.+)$/m.exec(text);
        return match ? match[1].trim() : '';
    },

    power(raplPrevious) {
        const result = {
            watts: null,
            batteryWatts: null,
            raplWatts: null,
            rapl: null,
            energyWh: null,
            voltage: null,
            current: null,
            dcVoltage: null,
            dcCurrent: null,
            charge: null,
            capacity: null,
            status: '',
            acOnline: false,
        };

        for (const name of listDir('/sys/class/power_supply')) {
            if (name.startsWith('AC')) {
                const online = readText(`/sys/class/power_supply/${name}/online`);
                if (online !== null)
                    result.acOnline = online.trim() === '1';
                continue;
            }
            if (name.startsWith('ucsi') || name.includes('USBC')) {
                const voltage = readNumber(`/sys/class/power_supply/${name}/voltage_now`);
                const current = readNumber(`/sys/class/power_supply/${name}/current_now`);
                if (voltage !== null && voltage > 0 && result.dcVoltage === null)
                    result.dcVoltage = voltage / 1e6;
                if (current !== null && current > 0 && result.dcCurrent === null)
                    result.dcCurrent = current / 1e6;
                continue;
            }
            if (!name.startsWith('BAT'))
                continue;
            const base = `/sys/class/power_supply/${name}`;
            const micro = readNumber(`${base}/power_now`);
            if (micro !== null && micro > 0) {
                result.watts = micro / 1e6;
                result.batteryWatts = micro / 1e6;
            }
            const voltage = readNumber(`${base}/voltage_now`);
            if (voltage !== null && voltage > 0)
                result.voltage = voltage / 1e6;
            const current = readNumber(`${base}/current_now`);
            if (current !== null && current > 0)
                result.current = current / 1e6;
            const energy = readNumber(`${base}/energy_now`);
            if (energy !== null)
                result.charge = energy / 1e6;
            const energyFull = readNumber(`${base}/energy_full`);
            if (energyFull !== null)
                result.energyFull = energyFull / 1e6;
            const energyDesign = readNumber(`${base}/energy_full_design`);
            if (energyDesign !== null)
                result.energyFullDesign = energyDesign / 1e6;
            const capacity = readNumber(`${base}/capacity`);
            if (capacity !== null)
                result.capacity = capacity;
            const status = readText(`${base}/status`);
            if (status !== null)
                result.status = status.trim();
        }

        const micro = readNumber('/sys/class/powercap/intel-rapl:0/energy_uj');
        if (micro !== null) {
            result.energyWh = micro / 3.6e9;
            const now = GLib.get_monotonic_time() / 1e6;
            if (raplPrevious !== null && now > raplPrevious.time) {
                let delta = micro - raplPrevious.value;
                if (delta < 0)
                    delta += 2 ** 32;
                const watts = delta / 1e6 / (now - raplPrevious.time);
                result.raplWatts = watts;
                if (result.watts === null)
                    result.watts = watts;
                result.rapl = {value: micro, time: now};
            } else {
                result.rapl = {value: micro, time: now};
            }
        }

        return result;
    },

    process(pid) {
        const text = readText(`/proc/${pid}/stat`);
        if (text === null)
            return null;
        const open = text.indexOf('(');
        const close = text.lastIndexOf(')');
        if (open < 0 || close < 0 || close < open)
            return null;
        const comm = text.slice(open + 1, close);
        const rest = text.slice(close + 2).trim().split(/\s+/);
        if (rest.length < 22)
            return null;
        const utime = Number(rest[11]) || 0;
        const stime = Number(rest[12]) || 0;
        const rss = (Number(rest[21]) || 0) * 4096;
        return {pid, comm, ticks: utime + stime, rss};
    },
};

// ---------- formatting ----------

function formatRateParts(bytesPerSecond) {
    if (bytesPerSecond === null || bytesPerSecond === undefined)
        return ['--', ''];
    const value = Math.max(0, bytesPerSecond);
    if (value < 1000)
        return [`${Math.round(value)}`, 'B/s'];
    if (value < 1e6)
        return [`${Math.round(value / 1000)}`, 'KB/s'];
    if (value < 1e9)
        return [`${(value / 1e6).toFixed(1)}`, 'MB/s'];
    return [`${(value / 1e9).toFixed(1)}`, 'GB/s'];
}

function formatRate(bytesPerSecond) {
    const [value, unit] = formatRateParts(bytesPerSecond);
    return unit ? `${value} ${unit}` : value;
}

function formatBytes(bytes) {
    if (bytes === null || bytes === undefined)
        return '--';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = Math.max(0, bytes);
    let index = 0;
    while (value >= 1024 && index < units.length - 1) {
        value /= 1024;
        index++;
    }
    return `${value >= 100 ? Math.round(value) : value.toFixed(value >= 10 ? 1 : 2)} ${units[index]}`;
}

function formatUptime(seconds) {
    if (seconds === null || seconds === undefined)
        return '--';
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (days > 0)
        return `${days} day${days === 1 ? '' : 's'}, ${hours} hour${hours === 1 ? '' : 's'}`;
    if (hours > 0)
        return `${hours} hour${hours === 1 ? '' : 's'}, ${minutes} min`;
    return `${minutes} min`;
}

function formatPercent(value) {
    if (value === null || value === undefined || Number.isNaN(value))
        return '--';
    return `${Math.round(value)}%`;
}

function rgbCss(color, alpha = 1) {
    return `rgba(${Math.round(color[0] * 255)}, ${Math.round(color[1] * 255)}, ${Math.round(color[2] * 255)}, ${alpha})`;
}

// ---------- drawing primitives ----------

function roundedRect(cr, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    cr.newSubPath();
    cr.arc(x + w - radius, y + radius, radius, -Math.PI / 2, 0);
    cr.arc(x + w - radius, y + h - radius, radius, 0, Math.PI / 2);
    cr.arc(x + radius, y + h - radius, radius, Math.PI / 2, Math.PI);
    cr.arc(x + radius, y + radius, radius, Math.PI, Math.PI * 1.5);
    cr.closePath();
}

class Gauge {
    constructor(size = GAUGE_SIZE) {
        this.widget = new St.Widget({width: size, height: size, style_class: 'stats-gauge'});
        this.widget.set_layout_manager(new Clutter.BinLayout());
        this.area = new St.DrawingArea({width: size, height: size});
        this.area.connect('repaint', area => this._draw(area));
        this.label = new St.Label({
            text: '0%',
            style_class: 'stats-gauge-label',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this.widget.add_child(this.area);
        this.widget.add_child(this.label);
        this.value = 0;
        this.color = C_BLUE;
    }

    set(value, color) {
        this.value = Math.max(0, Math.min(100, value ?? 0));
        if (color)
            this.color = color;
        this.area.queue_repaint();
    }

    _draw(area) {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        const cx = width / 2;
        const cy = height / 2;
        const lineWidth = Math.max(5, Math.round(width / 9));
        const radius = Math.min(width, height) / 2 - lineWidth / 2 - 1;

        cr.setLineWidth(lineWidth);
        cr.setLineCap(Cairo.LineCap.ROUND);
        cr.setSourceRGBA(1, 1, 1, 0.14);
        cr.arc(cx, cy, radius, 0, 2 * Math.PI);
        cr.stroke();

        const fraction = this.value / 100;
        if (fraction > 0.002) {
            cr.setSourceRGBA(this.color[0], this.color[1], this.color[2], 1);
            cr.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * fraction);
            cr.stroke();
        }
        cr.$dispose();
    }
}

class AreaChart {
    constructor(width = CONTENT_W, height = CHART_H) {
        this.area = new St.DrawingArea({width, height, style_class: 'stats-chart'});
        this.series = [];
        this.max = 100;
        this.area.connect('repaint', area => this._draw(area));
    }

    set(series, max) {
        this.series = series;
        this.max = max;
        this.area.queue_repaint();
    }

    _draw(area) {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        const pad = 1;

        for (const series of this.series) {
            const values = series.values.filter(v => Number.isFinite(v));
            if (values.length < 2)
                continue;
            const peak = Math.max(this.max, ...values.map(v => Math.abs(v)), 0.001);
            const step = (width - pad * 2) / (values.length - 1);
            const yOf = v => height - pad - (Math.max(0, v) / peak) * (height - pad * 2);

            cr.setSourceRGBA(series.color[0], series.color[1], series.color[2], 0.30);
            cr.moveTo(pad, height - pad);
            values.forEach((v, i) => cr.lineTo(pad + i * step, yOf(v)));
            cr.lineTo(pad + (values.length - 1) * step, height - pad);
            cr.closePath();
            cr.fill();

            cr.setSourceRGBA(series.color[0], series.color[1], series.color[2], 0.95);
            cr.setLineWidth(1.4);
            values.forEach((v, i) => {
                if (i === 0)
                    cr.moveTo(pad + i * step, yOf(v));
                else
                    cr.lineTo(pad + i * step, yOf(v));
            });
            cr.stroke();
        }
        cr.$dispose();
    }
}

// Network's history: upload above the midline, download below, mirrored.
class MirroredChart {
    constructor(width = CONTENT_W, height = CHART_H + 10) {
        this.widget = new St.Widget({width, height, style_class: 'stats-chart'});
        this.widget.set_layout_manager(new Clutter.BinLayout());
        this.area = new St.DrawingArea({width, height});
        this.area.connect('repaint', area => this._draw(area));
        this.topLabel = new St.Label({text: '', style_class: 'stats-axis-label', x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.START});
        this.bottomLabel = new St.Label({text: '', style_class: 'stats-axis-label', x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.END});
        this.widget.add_child(this.area);
        this.widget.add_child(this.topLabel);
        this.widget.add_child(this.bottomLabel);
        this.up = [];
        this.down = [];
        this.max = 1024;
    }

    set(up, down, max) {
        this.up = up;
        this.down = down;
        this.max = Math.max(1, max);
        this.topLabel.text = `+${formatRate(this.max)}`;
        this.bottomLabel.text = `-${formatRate(this.max)}`;
        this.area.queue_repaint();
    }

    _draw(area) {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        const mid = height / 2;
        const peak = Math.max(this.max, ...this.up, ...this.down, 1);
        const half = mid - 3;

        cr.setSourceRGBA(1, 1, 1, 0.12);
        cr.setLineWidth(1);
        cr.moveTo(0, mid + 0.5);
        cr.lineTo(width, mid + 0.5);
        cr.stroke();

        const draw = (values, sign, color) => {
            const points = values.filter(v => Number.isFinite(v));
            if (points.length < 2)
                return;
            const step = width / (points.length - 1);
            const yOf = v => mid - sign * (Math.max(0, v) / peak) * half;

            cr.setSourceRGBA(color[0], color[1], color[2], 0.28);
            cr.moveTo(0, mid);
            points.forEach((v, i) => cr.lineTo(i * step, yOf(v)));
            cr.lineTo(width, mid);
            cr.closePath();
            cr.fill();

            cr.setSourceRGBA(color[0], color[1], color[2], 0.95);
            cr.setLineWidth(1.3);
            points.forEach((v, i) => {
                if (i === 0)
                    cr.moveTo(i * step, yOf(v));
                else
                    cr.lineTo(i * step, yOf(v));
            });
            cr.stroke();
        };

        draw(this.up, 1, C_RED);
        draw(this.down, -1, C_BLUE);
        cr.$dispose();
    }
}

// The row of small per-core tracks under the CPU history chart.
class CoreBars {
    constructor(width = CONTENT_W, height = 12) {
        this.area = new St.DrawingArea({width, height, style_class: 'stats-cores'});
        this.values = [];
        this.area.connect('repaint', area => this._draw(area));
    }

    set(values) {
        this.values = values;
        this.area.queue_repaint();
    }

    _draw(area) {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        const count = this.values.length;
        if (count === 0) {
            cr.$dispose();
            return;
        }
        const gap = 3;
        const barWidth = (width - gap * (count - 1)) / count;
        const radius = 2;

        this.values.forEach((value, index) => {
            const x = index * (barWidth + gap);
            cr.setSourceRGBA(1, 1, 1, 0.10);
            roundedRect(cr, x, 0, barWidth, height, radius);
            cr.fill();

            const fraction = Math.max(0, Math.min(1, (value ?? 0) / 100));
            if (fraction > 0.02) {
                const color = index < count / 2 ? C_CYAN : C_PURPLE;
                cr.setSourceRGBA(color[0], color[1], color[2], 1);
                roundedRect(cr, x, height - height * fraction, barWidth, height * fraction, radius);
                cr.fill();
            }
        });
        cr.$dispose();
    }
}

class StackedBar {
    constructor(width = CONTENT_W, height = 8) {
        this.area = new St.DrawingArea({width, height, style_class: 'stats-stack'});
        this.segments = [];
        this.area.connect('repaint', area => this._draw(area));
    }

    set(segments) {
        this.segments = segments;
        this.area.queue_repaint();
    }

    _draw(area) {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        const total = this.segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
        if (total <= 0) {
            cr.$dispose();
            return;
        }
        let x = 0;
        for (const segment of this.segments) {
            const w = width * Math.max(0, segment.value) / total;
            if (w <= 0)
                continue;
            cr.setSourceRGBA(segment.color[0], segment.color[1], segment.color[2], 1);
            roundedRect(cr, x, 0, Math.max(1, w - 1), height, height / 2);
            cr.fill();
            x += w;
        }
        cr.$dispose();
    }
}

// Network's connectivity history: 4 rows of small squares.
class ConnectivityGrid {
    constructor(width = CONTENT_W, height = 38) {
        this.area = new St.DrawingArea({width, height, style_class: 'stats-grid'});
        this.samples = [];
        this.area.connect('repaint', area => this._draw(area));
    }

    set(samples) {
        this.samples = samples;
        this.area.queue_repaint();
    }

    _draw(area) {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        const columns = 32;
        const rows = 4;
        const gap = 2;
        const cell = Math.min((width - gap * (columns - 1)) / columns,
            (height - gap * (rows - 1)) / rows);
        const total = columns * rows;
        const start = Math.max(0, this.samples.length - total);

        for (let i = 0; i < total; i++) {
            const row = Math.floor(i / columns);
            const column = i % columns;
            const sample = this.samples[start + i];
            const online = sample === true;
            cr.setSourceRGBA(online ? C_GREEN[0] : 1, online ? C_GREEN[1] : 1,
                online ? C_GREEN[2] : 1, online ? 0.85 : 0.08);
            roundedRect(cr, column * (cell + gap), row * (cell + gap), cell, cell, 1);
            cr.fill();
        }
        cr.$dispose();
    }
}

// ---------- card building blocks ----------

function makeRule() {
    return new St.Widget({style_class: 'stats-rule', x_expand: true});
}

function makeSection(text) {
    const row = new St.BoxLayout({vertical: false, style_class: 'stats-section'});
    const left = new St.Widget({style_class: 'stats-section-line', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
    const label = new St.Label({text, style_class: 'stats-section-label', y_align: Clutter.ActorAlign.CENTER});
    const right = new St.Widget({style_class: 'stats-section-line', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
    row.add_child(left);
    row.add_child(label);
    row.add_child(right);
    return {row, label};
}

function ellipsize(label) {
    label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    label.clutter_text.single_line_mode = true;
    return label;
}

function makeIcon(name, size = 13) {
    return new St.Icon({icon_name: name, icon_size: size, style_class: 'stats-icon', y_align: Clutter.ActorAlign.CENTER});
}

function makeStat(iconName, valueText, labelText) {
    const row = new St.BoxLayout({vertical: false, style_class: 'stats-stat'});
    const text = new St.BoxLayout({vertical: true, style_class: 'stats-stat-text'});
    const value = ellipsize(new St.Label({text: valueText, style_class: 'stats-stat-value'}));
    const label = ellipsize(new St.Label({text: labelText, style_class: 'stats-stat-label'}));
    text.add_child(value);
    text.add_child(label);
    row.add_child(makeIcon(iconName));
    row.add_child(text);
    return {row, value, label};
}

function makeRow(labelText, bulletColor) {
    const row = new St.BoxLayout({vertical: false, x_expand: true, style_class: 'stats-row'});
    if (bulletColor) {
        row.add_child(new St.Widget({
            style_class: 'stats-bullet',
            y_align: Clutter.ActorAlign.CENTER,
            style: `background-color: ${rgbCss(bulletColor)};`,
        }));
    }
    const label = ellipsize(new St.Label({
        text: labelText,
        style_class: 'stats-row-label',
        x_expand: true,
        x_align: Clutter.ActorAlign.START,
        y_align: Clutter.ActorAlign.CENTER,
    }));
    const value = new St.Label({
        text: '--',
        style_class: 'stats-row-value',
        x_align: Clutter.ActorAlign.END,
        y_align: Clutter.ActorAlign.CENTER,
    });
    row.add_child(label);
    row.add_child(value);
    return {row, label, value};
}

function makeColumn(labelText) {
    const box = new St.BoxLayout({vertical: true, style_class: 'stats-column', x_expand: true});
    const label = ellipsize(new St.Label({text: labelText, style_class: 'stats-column-label', x_align: Clutter.ActorAlign.CENTER}));
    const value = new St.Label({text: '--', style_class: 'stats-column-value', x_align: Clutter.ActorAlign.CENTER});
    box.add_child(label);
    box.add_child(value);
    return {box, label, value};
}

function makeTile(letter, color) {
    const tile = new St.Bin({style_class: 'stats-tile', style: `background-color: ${rgbCss(color)};`});
    tile.x_align = Clutter.ActorAlign.CENTER;
    tile.y_align = Clutter.ActorAlign.CENTER;
    const label = new St.Label({text: letter, style_class: 'stats-tile-label'});
    label.x_align = Clutter.ActorAlign.CENTER;
    label.y_align = Clutter.ActorAlign.CENTER;
    tile.set_child(label);
    return tile;
}

const TILE_COLORS = [
    [0.32, 0.42, 0.62], [0.42, 0.34, 0.56], [0.28, 0.48, 0.42],
    [0.55, 0.38, 0.32], [0.34, 0.44, 0.58], [0.46, 0.40, 0.30],
];

function tileColorFor(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++)
        hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
    return TILE_COLORS[hash % TILE_COLORS.length];
}

function makeTableHeader(columns) {
    const row = new St.BoxLayout({vertical: false, x_expand: true, style_class: 'stats-table-head'});
    row.add_child(new St.Label({
        text: columns[0],
        style_class: 'stats-table-head-label',
        x_expand: true,
        x_align: Clutter.ActorAlign.START,
    }));
    for (let i = 1; i < columns.length; i++) {
        row.add_child(new St.Label({
            text: columns[i],
            style_class: 'stats-table-head-label',
            x_align: Clutter.ActorAlign.END,
        }));
    }
    return row;
}

function makeTableRow(name) {
    const row = new St.BoxLayout({vertical: false, x_expand: true, style_class: 'stats-table-row'});
    const tile = makeTile((name[0] ?? '?').toUpperCase(), tileColorFor(name));
    row.add_child(tile);
    const label = ellipsize(new St.Label({text: name, style_class: 'stats-proc-name', x_expand: true, x_align: Clutter.ActorAlign.START}));
    row.add_child(label);
    const value = new St.Label({text: '--', style_class: 'stats-proc-value', x_align: Clutter.ActorAlign.END});
    row.add_child(value);
    return {row, tile, label, value};
}

function makeFanRow(color = C_BLUE) {
    const row = new St.BoxLayout({vertical: false, x_expand: true, style_class: 'stats-row'});
    const label = new St.Label({
        text: 'Fan #0',
        style_class: 'stats-row-label',
        x_expand: true,
        x_align: Clutter.ActorAlign.START,
        y_align: Clutter.ActorAlign.CENTER,
    });
    const bar = new St.DrawingArea({width: 96, height: 6, style_class: 'stats-fan-bar'});
    bar._fraction = 0;
    bar.connect('repaint', area => {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        cr.setSourceRGBA(1, 1, 1, 0.14);
        roundedRect(cr, 0, 0, width, height, height / 2);
        cr.fill();
        const fraction = Math.max(0, Math.min(1, bar._fraction ?? 0));
        if (fraction > 0.01) {
            cr.setSourceRGBA(color[0], color[1], color[2], 1);
            roundedRect(cr, 0, 0, Math.max(height, width * fraction), height, height / 2);
            cr.fill();
        }
        cr.$dispose();
    });
    const value = new St.Label({
        text: '--',
        style_class: 'stats-row-value',
        x_align: Clutter.ActorAlign.END,
        y_align: Clutter.ActorAlign.CENTER,
    });
    row.add_child(label);
    row.add_child(bar);
    row.add_child(value);
    return {row, bar, value};
}

// ---------- Wi-Fi / volume / battery ----------

// the icon a GNOME status indicator is currently showing (they keep updating
// while cc-single keeps them invisible)
function visibleIconName(indicator) {
    if (!indicator)
        return null;
    try {
        if (indicator._icon?.icon_name)
            return indicator._icon.icon_name;
        const children = indicator.get_children?.() ?? [];
        for (const child of children) {
            if (child.visible && child.icon_name)
                return child.icon_name;
        }
        for (const child of children) {
            if (child.icon_name)
                return child.icon_name;
        }
    } catch (e) {
        // indicator torn down mid-update
    }
    return null;
}

function runAsync(argv, callback) {
    try {
        const proc = Gio.Subprocess.new(argv,
            Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        proc.communicate_utf8_async(null, null, (p, res) => {
            let text = '';
            try {
                const [, stdout] = p.communicate_utf8_finish(res);
                text = stdout ?? '';
            } catch (e) {
                text = '';
            }
            callback(text);
        });
    } catch (e) {
        callback('');
    }
}

function openSettingsApp(desktopFile) {
    try {
        const app = Shell.AppSystem.get_default().lookup_app(desktopFile);
        if (!app)
            return;
        Main.overview.hide();
        Main.panel.closeQuickSettings?.();
        app.activate();
    } catch (e) {
        logError(e, 'sysmon: opening settings');
    }
}

// nmcli -t escapes ':' inside fields
function splitEscaped(line) {
    const parts = [];
    let current = '';
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '\\' && i + 1 < line.length) {
            current += line[i + 1];
            i++;
        } else if (ch === ':') {
            parts.push(current);
            current = '';
        } else {
            current += ch;
        }
    }
    parts.push(current);
    return parts;
}

function parseWifiList(text) {
    const bySsid = new Map();
    for (const line of (text ?? '').split('\n')) {
        if (!line.trim())
            continue;
        const parts = splitEscaped(line);
        if (parts.length < 4)
            continue;
        const inUse = parts[0].trim() === '*';
        const signal = parseInt(parts[1], 10);
        const ssid = parts[2];
        const security = parts[3];
        if (!ssid || Number.isNaN(signal))
            continue;
        const entry = {ssid, signal, security, inUse};
        const previous = bySsid.get(ssid);
        if (!previous || (inUse && !previous.inUse) || (inUse === previous.inUse && signal > previous.signal))
            bySsid.set(ssid, entry);
    }
    const list = [...bySsid.values()];
    list.sort((a, b) => (b.inUse - a.inUse) || (b.signal - a.signal));
    return list;
}

function wifiIconFor(signal) {
    if (signal >= 75)
        return 'network-wireless-signal-excellent-symbolic';
    if (signal >= 50)
        return 'network-wireless-signal-good-symbolic';
    if (signal >= 25)
        return 'network-wireless-signal-ok-symbolic';
    return 'network-wireless-signal-weak-symbolic';
}

// True while the charger is in. The /sys status word alone cannot answer this:
// "Discharging" and "Not charging" both *contain* "charging", so a substring
// test kept the glyph green for the whole discharge.
function batteryPlugged(power) {
    if (power?.acOnline === true)
        return true;
    return /^(charging|full|not charging)$/i.test((power?.status ?? '').trim());
}

// macOS-style battery: filled rounded body, percentage inside, bolt while
// charging. Cairo for the shape, PangoCairo for the digits so the placement is
// exact. Colour: green + bolt on AC, white on battery, amber below 50 %,
// red below 20 %.
class BatteryGlyph {
    constructor(width = 30, height = 14) {
        this.widget = new St.Widget({width, height, style_class: 'sysmon-battery'});
        this.widget.y_align = Clutter.ActorAlign.CENTER;
        this.widget.set_layout_manager(new Clutter.BinLayout());
        this.area = new St.DrawingArea({width, height});
        this.area.connect('repaint', area => this._draw(area));
        this.widget.add_child(this.area);
        this.percent = null;
        this.charging = false;
        this.present = false;
    }

    set(percent, charging, present) {
        this.percent = percent;
        this.charging = charging;
        this.present = present;
        this.widget.visible = present;
        if (present)
            this.area.queue_repaint();
    }

    _draw(area) {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        const bodyW = width - 4;
        const bodyH = height - 2;
        const percent = this.percent ?? 100;

        let fill = [1, 1, 1];
        if (this.charging)
            fill = [0.19, 0.82, 0.35];
        else if (percent < 20)
            fill = [1.0, 0.27, 0.23];
        else if (percent < 50)
            fill = [1.0, 0.72, 0.10];

        cr.setSourceRGBA(fill[0], fill[1], fill[2], 0.95);
        roundedRect(cr, 0, 1, bodyW, bodyH, 3);
        cr.fill();
        roundedRect(cr, bodyW + 0.5, 1 + bodyH / 2 - 2, 3, 4, 1);
        cr.fill();

        const text = `${Math.round(this.percent ?? 0)}`;
        const layout = PangoCairo.create_layout(cr);
        layout.set_font_description(Pango.FontDescription.from_string('Sans Bold 8'));
        layout.set_text(text, -1);
        const [textW, textH] = layout.get_pixel_size();
        const cx = this.charging ? bodyW / 2 - 3 : bodyW / 2;
        cr.setSourceRGBA(0.05, 0.05, 0.05, 0.9);
        cr.moveTo(cx - textW / 2, (height - textH) / 2);
        PangoCairo.show_layout(cr, layout);

        if (this.charging) {
            cr.setSourceRGBA(0.05, 0.05, 0.05, 0.9);
            cr.moveTo(bodyW - 1, 3);
            cr.lineTo(bodyW - 6, 8);
            cr.lineTo(bodyW - 2.5, 8);
            cr.lineTo(bodyW - 4.5, 12);
            cr.lineTo(bodyW + 0.5, 6.5);
            cr.lineTo(bodyW - 3, 6.5);
            cr.closePath();
            cr.fill();
        }
        cr.$dispose();
    }
}

function makeMenuRow(text) {
    const row = new St.BoxLayout({vertical: false, x_expand: true, style_class: 'sysmon-menu-row'});
    const label = ellipsize(new St.Label({
        text,
        style_class: 'sysmon-menu-label',
        x_expand: true,
        x_align: Clutter.ActorAlign.START,
    }));
    const value = new St.Label({text: '', style_class: 'sysmon-menu-value', x_align: Clutter.ActorAlign.END});
    row.add_child(label);
    row.add_child(value);
    return {row, label, value};
}

function makeAction(text, callback) {
    const button = new St.Button({style_class: 'sysmon-menu-action', x_expand: true});
    button.set_child(new St.Label({text, style_class: 'sysmon-menu-action-label', x_align: Clutter.ActorAlign.CENTER}));
    button.connect('clicked', callback);
    return button;
}

// Wi-Fi: the networks nmcli can see, with the connected one marked
// iOS-style switch: a rounded track with a knob, no menu chrome
const ToggleSwitch = GObject.registerClass({
    Signals: {'user-toggled': {param_types: [GObject.TYPE_BOOLEAN]}},
}, class ToggleSwitch extends St.Bin {
    _init() {
        super._init({
            style_class: 'sysmon-switch',
            y_align: Clutter.ActorAlign.CENTER,
            reactive: true,
            track_hover: true,
        });
        this._on = false;
        this._knob = new St.Widget({style_class: 'sysmon-switch-knob'});
        this.set_child(this._knob);
        this.connect('button-release-event', () => {
            this.setState(!this._on);
            this.emit('user-toggled', this._on);
            return Clutter.EVENT_STOP;
        });
    }

    get state() {
        return this._on;
    }

    // quiet update from the radio state: does not emit user-toggled
    setState(on) {
        this._on = !!on;
        this._knob.translation_x = this._on ? 16 : 0;
        if (this._on)
            this.add_style_class_name('sysmon-switch-on');
        else
            this.remove_style_class_name('sysmon-switch-on');
    }
});

const WifiButton = GObject.registerClass(
class WifiButton extends PanelMenu.Button {
    _init() {
        super._init(0.5, 'Wi-Fi', false);
        this.add_style_class_name('sysmon-status');
        this.icon = new St.Icon({
            icon_name: 'network-wireless-symbolic',
            icon_size: 16,
            style_class: 'system-status-icon',
        });
        this.add_child(this.icon);

        const card = new St.BoxLayout({vertical: true, style_class: 'sysmon-menu'});

        // header: title + state on the left, switch on the right
        const head = new St.BoxLayout({vertical: false, style_class: 'sysmon-menu-head'});
        const titles = new St.BoxLayout({vertical: true, x_expand: true, style_class: 'sysmon-wifi-titles'});
        this.title = new St.Label({text: 'Wi-Fi', style_class: 'sysmon-menu-title'});
        this.subtitle = ellipsize(new St.Label({text: 'Scanning…', style_class: 'sysmon-menu-sub'}));
        titles.add_child(this.title);
        titles.add_child(this.subtitle);
        head.add_child(titles);

        this.toggle = new ToggleSwitch();
        this.toggle.connect('user-toggled', (_switch, on) => {
            this.subtitle.text = on ? 'Turning on…' : 'Turning off…';
            runAsync(['nmcli', 'radio', 'wifi', on ? 'on' : 'off'], () => {
                GLib.timeout_add(GLib.PRIORITY_DEFAULT, 800, () => {
                    this._refresh();
                    return GLib.SOURCE_REMOVE;
                });
            });
        });
        head.add_child(this.toggle);
        card.add_child(head);

        card.add_child(new St.Widget({style_class: 'sysmon-rule'}));

        this.knownLabel = new St.Label({text: 'Known Networks', style_class: 'sysmon-wifi-section'});
        this.knownList = new St.BoxLayout({vertical: true, style_class: 'sysmon-menu-list'});
        card.add_child(this.knownLabel);
        card.add_child(this.knownList);

        this.otherLabel = new St.Label({text: 'Other Networks', style_class: 'sysmon-wifi-section'});
        this.list = new St.BoxLayout({vertical: true, style_class: 'sysmon-menu-list'});
        card.add_child(this.otherLabel);
        card.add_child(this.list);

        this.empty = new St.Label({text: 'No networks found', style_class: 'sysmon-menu-sub'});
        card.add_child(this.empty);
        card.add_child(makeAction('Wi-Fi Settings', () => openSettingsApp('gnome-wifi-panel.desktop')));
        this.menu.box.add_child(card);

        this._knownRows = [];
        this._rows = [];
        for (let i = 0; i < 3; i++)
            this.knownList.add_child(this._makeRow(this._knownRows));
        for (let i = 0; i < 12; i++)
            this.list.add_child(this._makeRow(this._rows));

        this._busy = false;
        this._timerId = 0;
        this.menu.connect('open-state-changed', (_menu, open) => {
            if (open) {
                this._refresh();
                this._startTimer();
            } else {
                this._stopTimer();
            }
        });
    }

    _makeRow(bucket) {
        const row = new St.BoxLayout({vertical: false, x_expand: true, style_class: 'sysmon-wifi-row'});
        const badge = new St.Bin({style_class: 'sysmon-wifi-badge', y_align: Clutter.ActorAlign.CENTER});
        const icon = new St.Icon({icon_name: wifiIconFor(100), icon_size: 13, style_class: 'sysmon-wifi-icon'});
        badge.set_child(icon);
        const name = ellipsize(new St.Label({
            text: '',
            style_class: 'sysmon-menu-label',
            x_expand: true,
            x_align: Clutter.ActorAlign.START,
        }));
        const check = new St.Icon({icon_name: 'object-select-symbolic', icon_size: 12, style_class: 'sysmon-wifi-check'});
        const lock = new St.Icon({icon_name: 'changes-prevent-symbolic', icon_size: 12, style_class: 'sysmon-wifi-lock'});
        const signal = new St.Label({text: '', style_class: 'sysmon-menu-value'});
        row.add_child(badge);
        row.add_child(name);
        row.add_child(check);
        row.add_child(lock);
        row.add_child(signal);
        bucket.push({row, icon, name, check, lock, signal});
        return row;
    }

    _startTimer() {
        this._stopTimer();
        this._timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15000, () => {
            this._refresh();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopTimer() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = 0;
        }
    }

    _refresh() {
        if (this._busy)
            return;
        this._busy = true;
        runAsync(['nmcli', '-t', '-f', 'WIFI', 'general'], state => {
            this.toggle.setState(String(state ?? '').trim().toLowerCase().startsWith('enabled'));
            runAsync(['nmcli', '-t', '-f', 'IN-USE,SIGNAL,SSID,SECURITY', 'device', 'wifi', 'list'], text => {
                this._busy = false;
                this._apply(parseWifiList(text));
            });
        });
    }

    _apply(networks) {
        const known = networks.filter(network => network.inUse);
        const others = networks.filter(network => !network.inUse);
        const connected = known[0];
        this.subtitle.text = connected ? `Connected to ${connected.ssid}` : 'Not connected';

        const fill = (bucket, list, showSignal) => {
            bucket.forEach((row, index) => {
                const network = list[index];
                row.row.visible = !!network;
                if (!network)
                    return;
                row.icon.icon_name = wifiIconFor(network.signal);
                row.name.text = network.ssid;
                row.check.visible = network.inUse;
                row.lock.visible = !!network.security && network.security !== '--';
                row.signal.visible = showSignal;
                row.signal.text = `${network.signal}%`;
                row.name.opacity = network.inUse ? 255 : 205;
            });
        };

        fill(this._knownRows, known, false);
        fill(this._rows, others, true);
        this.knownLabel.visible = known.length > 0;
        this.otherLabel.visible = others.length > 0;
        this.empty.visible = networks.length === 0;

        const probe = GLib.getenv('SYSMON_DEBUG');
        if (probe) {
            GLib.file_set_contents(`${probe}.wifi`, [
                `subtitle: ${this.subtitle.text}`,
                `toggle: ${this.toggle.state}`,
                `known: ${known.map(network => network.ssid).join(' | ')}`,
                `other: ${others.slice(0, 4).map(network => network.ssid).join(' | ')}`,
                `visible-other-rows: ${this._rows.filter(row => row.row.visible).length}`,
            ].join('\n') + '\n');
        }
    }

    update(m) {
        this.icon.icon_name = visibleIconName(Main.panel.statusArea.quickSettings?._network)
            ?? 'network-wireless-symbolic';
        if (this.menu.isOpen && m)
            this.icon.icon_name = this.icon.icon_name;
    }

    cleanup() {
        this._stopTimer();
    }
});

// Volume: a slider bound to the shell's own output stream
const VolumeButton = GObject.registerClass(
class VolumeButton extends PanelMenu.Button {
    _init() {
        super._init(0.5, 'Sound', false);
        this.add_style_class_name('sysmon-status');
        this.icon = new St.Icon({
            icon_name: 'audio-volume-high-symbolic',
            icon_size: 16,
            style_class: 'system-status-icon',
        });
        this.add_child(this.icon);

        const card = new St.BoxLayout({vertical: true, style_class: 'sysmon-menu'});
        const head = new St.BoxLayout({vertical: false, style_class: 'sysmon-menu-head'});
        head.add_child(new St.Label({text: 'Sound', style_class: 'sysmon-menu-title', x_expand: true}));
        this.percent = new St.Label({text: '--', style_class: 'sysmon-menu-value'});
        head.add_child(this.percent);
        card.add_child(head);

        this.slider = new Slider(0);
        this.slider.add_style_class_name('sysmon-slider');
        this.slider.x_expand = true;
        card.add_child(this.slider);

        this.muteRow = makeMenuRow('Mute');
        card.add_child(this.muteRow.row);
        card.add_child(makeAction('Sound Settings', () => openSettingsApp('gnome-sound-panel.desktop')));
        this.menu.box.add_child(card);

        this._updating = false;
        this._signals = [];
        this._timerId = 0;
        this._writeId = 0;
        this.slider.connect('notify::value', () => {
            if (this._updating)
                return;
            this.percent.text = `${Math.round(this.slider.value * 100)}%`;
            this._write(this.slider.value);
        });

        this.muteRow.row.reactive = true;
        this.muteRow.row.connect('button-press-event', () => {
            this._toggleMute();
            return Clutter.EVENT_STOP;
        });

        this.menu.connect('open-state-changed', (_menu, open) => {
            if (open) {
                this._bind();
                this._startTimer();
            } else {
                this._unbind();
                this._stopTimer();
            }
        });
    }

    // the shell's own output stream, when the session has one
    _output() {
        const output = Main.panel.statusArea.quickSettings?._volumeOutput;
        return output?._stream && output?._control ? output : null;
    }

    _startTimer() {
        this._stopTimer();
        this._timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2000, () => {
            if (!this._output())
                this._sync();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopTimer() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = 0;
        }
        if (this._writeId) {
            GLib.source_remove(this._writeId);
            this._writeId = 0;
        }
    }

    _write(value) {
        const output = this._output();
        if (output) {
            output._stream.volume = Math.round(value * output._control.get_vol_max_norm());
            output._stream.push_volume();
            return;
        }
        // no Gvc stream (e.g. a nested shell): go through wpctl, debounced so a
        // drag does not spawn a process per pixel
        if (this._writeId)
            GLib.source_remove(this._writeId);
        this._writeId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 180, () => {
            this._writeId = 0;
            runAsync(['wpctl', 'set-volume', '@DEFAULT_AUDIO_SINK@', value.toFixed(2)], () => {});
            return GLib.SOURCE_REMOVE;
        });
    }

    _toggleMute() {
        const output = this._output();
        if (output) {
            const stream = output._stream;
            stream.change_is_muted(!stream.is_muted);
            return;
        }
        runAsync(['wpctl', 'set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle'], () => {
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
                this._sync();
                return GLib.SOURCE_REMOVE;
            });
        });
    }

    _bind() {
        const output = Main.panel.statusArea.quickSettings?._volumeOutput;
        const stream = output?._stream;
        this._sync();
        if (stream && this._signals.length === 0) {
            this._signals.push([stream, stream.connect('notify::volume', () => this._sync())]);
            this._signals.push([stream, stream.connect('notify::is-muted', () => this._sync())]);
        }
    }

    _unbind() {
        for (const [stream, id] of this._signals) {
            try {
                stream.disconnect(id);
            } catch (e) {
                // stream gone
            }
        }
        this._signals = [];
    }

    _sync() {
        const output = this._output();
        if (output) {
            const stream = output._stream;
            const level = Math.min(1, stream.volume / output._control.get_vol_max_norm());
            this._apply(level, stream.is_muted);
            return;
        }
        runAsync(['wpctl', 'get-volume', '@DEFAULT_AUDIO_SINK@'], text => {
            const match = /Volume:\s*([\d.]+)/.exec(text ?? '');
            if (!match)
                return;
            this._apply(parseFloat(match[1]), /MUTED/i.test(text ?? ''));
        });
    }

    _apply(level, muted) {
        this._updating = true;
        this.slider.value = level;
        this._updating = false;
        this.percent.text = muted ? 'Muted' : `${Math.round(level * 100)}%`;
        this.muteRow.value.text = muted ? 'On' : 'Off';
    }

    update(m) {
        this.icon.icon_name = visibleIconName(Main.panel.statusArea.quickSettings?._volumeOutput)
            ?? 'audio-volume-high-symbolic';
        if (this.menu.isOpen)
            this._sync();
    }

    cleanup() {
        this._unbind();
        this._stopTimer();
    }
});

// Battery: percentage, state and the numbers behind it
const BatteryButton = GObject.registerClass(
class BatteryButton extends PanelMenu.Button {
    _init() {
        super._init(0.5, 'Battery', false);
        this.add_style_class_name('sysmon-status');
        this.glyph = new BatteryGlyph();
        this.add_child(this.glyph.widget);

        const card = new St.BoxLayout({vertical: true, style_class: 'sysmon-menu'});
        const head = new St.BoxLayout({vertical: false, style_class: 'sysmon-menu-head'});
        head.add_child(new St.Label({text: 'Battery', style_class: 'sysmon-menu-title', x_expand: true}));
        this.percent = new St.Label({text: '--', style_class: 'sysmon-menu-value'});
        head.add_child(this.percent);
        card.add_child(head);

        this.rows = new Map();
        for (const [key, label] of [
            ['status', 'Status'],
            ['time', 'Time left'],
            ['energy', 'Energy'],
            ['voltage', 'Voltage'],
            ['current', 'Current'],
            ['health', 'Health'],
        ]) {
            const {row, value} = makeMenuRow(label);
            card.add_child(row);
            this.rows.set(key, value);
        }
        card.add_child(makeAction('Power Settings', () => openSettingsApp('gnome-power-panel.desktop')));
        this.menu.box.add_child(card);
        this.menu.connect('open-state-changed', (_menu, open) => {
            if (open)
                this._fill();
        });
    }

    update(m) {
        const power = m.power ?? {};
        const present = power.capacity !== null && power.capacity !== undefined;
        const charging = batteryPlugged(power);
        this.glyph.set(power.capacity ?? null, charging, present);
        this.percent.text = present ? `${Math.round(power.capacity)}%` : '--';
        this._power = power;
        if (this.menu.isOpen)
            this._fill();
    }

    _fill() {
        const power = this._power ?? {};
        this.rows.get('status').text = power.status || '--';
        const charge = power.charge ?? null;
        const watts = power.watts ?? null;
        if (charge !== null && watts !== null && watts > 0.5) {
            const charging = /^charging/i.test((power.status ?? '').trim());
            const full = power.energyFull ?? charge;
            const hours = charging ? (full - charge) / watts : charge / watts;
            this.rows.get('time').text = hours > 0 && hours < 100
                ? `${Math.floor(hours)}h ${String(Math.round((hours % 1) * 60)).padStart(2, '0')}m` : '--';
        } else {
            this.rows.get('time').text = '--';
        }
        this.rows.get('energy').text = charge === null ? '--' : `${charge.toFixed(2)} Wh`;
        this.rows.get('voltage').text = power.voltage == null ? '--' : `${power.voltage.toFixed(2)} V`;
        this.rows.get('current').text = power.current == null ? '--' : `${power.current.toFixed(2)} A`;
        this.rows.get('health').text = power.energyFull && power.energyFullDesign
            ? `${Math.round(100 * power.energyFull / power.energyFullDesign)}%` : '--';
    }
});

// ---------- popup cards ----------

class Card {
    constructor(kind) {
        this.kind = kind;
        this.root = new St.BoxLayout({vertical: true, style_class: 'stats-card'});

        const head = new St.BoxLayout({vertical: false, style_class: 'stats-head'});
        head.add_child(makeIcon('utilities-system-monitor-symbolic', 14));
        const title = new St.Label({
            text: TITLES[kind],
            style_class: 'stats-head-title',
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        head.add_child(title);
        head.add_child(makeIcon('emblem-system-symbolic', 14));
        this.root.add_child(head);
        this.root.add_child(makeRule());

        this.rows = new Map();
    }

    addRow(parent, label, key, bulletColor) {
        const {row, value} = makeRow(label, bulletColor);
        parent.add_child(row);
        this.rows.set(key, value);
        return value;
    }

    addTable(parent, key, count) {
        parent.add_child(makeTableHeader(['Process', 'Usage']));
        const rows = [];
        for (let i = 0; i < count; i++) {
            const entry = makeTableRow('');
            parent.add_child(entry.row);
            rows.push(entry);
        }
        this.rows.set(key, rows);
        return rows;
    }

    setTable(rows, entries, format) {
        for (let i = 0; i < rows.length; i++) {
            const entry = entries[i];
            const row = rows[i];
            row.row.visible = !!entry;
            if (!entry)
                continue;
            row.label.text = entry.name;
            row.value.text = format(entry);
            row.tile.style = `background-color: ${rgbCss(tileColorFor(entry.name))};`;
            const tileLabel = row.tile.get_child();
            if (tileLabel)
                tileLabel.text = (entry.name[0] ?? '?').toUpperCase();
        }
    }

    refresh() {
        // implemented by the subclasses
    }
}

class TempCard extends Card {
    constructor() {
        super('temp');
        this.fan = makeFanRow(C_GREEN);
        this.root.add_child(this.fan.row);
        this.root.add_child(makeSection('Temperatures').row);

        this.tempRows = new St.BoxLayout({vertical: true, style_class: 'stats-list'});
        this.root.add_child(this.tempRows);

        this.packageRow = makeRow('CPU Package', C_ORANGE);
        this.tempRows.add_child(this.packageRow.row);
        this.coreRows = [];
        for (let i = 0; i < 12; i++) {
            const entry = makeRow(`Core ${i}`, C_BLUE);
            this.tempRows.add_child(entry.row);
            this.coreRows.push(entry);
        }
        this.extraRows = new Map();
        for (const group of ['Storage', 'Wireless', 'Other']) {
            const entry = makeRow(group, C_GRAY);
            this.tempRows.add_child(entry.row);
            this.extraRows.set(group, entry);
        }
    }

    refresh(m) {
        const detail = m.sensorDetail ?? {packageTemp: null, cores: [], extra: []};
        const cores = detail.cores;

        this.fan.value.text = m.fan === null ? '--' : `${Math.round(m.fan)} RPM`;
        this.fan.bar._fraction = m.fan === null ? 0 : Math.min(1, m.fan / 6000);
        this.fan.bar.queue_repaint();

        this.packageRow.label.text = 'CPU Package';
        this.packageRow.value.text = detail.packageTemp === null || detail.packageTemp === undefined
            ? '--' : `${detail.packageTemp.toFixed(1)}°C`;

        this.coreRows.forEach((row, index) => {
            const core = cores[index];
            row.row.visible = !!core;
            if (!core)
                return;
            row.label.text = core.label;
            row.value.text = `${core.value.toFixed(1)}°C`;
        });

        for (const [group, row] of this.extraRows) {
            const entry = detail.extra.find(item => item.group === group);
            row.row.visible = !!entry;
            if (!entry)
                continue;
            row.label.text = entry.label;
            row.value.text = `${entry.value.toFixed(1)}°C`;
        }
    }
}

class NetCard extends Card {
    constructor() {
        super('net');

        const block = new St.BoxLayout({vertical: false, style_class: 'stats-block'});
        const left = new St.BoxLayout({vertical: true, style_class: 'stats-block-col'});
        const right = new St.BoxLayout({vertical: true, style_class: 'stats-block-col'});

        this.upload = makeStat('go-up-symbolic', '--', 'Upload');
        this.download = makeStat('go-down-symbolic', '--', 'Download');
        this.upload.value.add_style_class_name('stats-value-up');
        this.download.value.add_style_class_name('stats-value-down');
        left.add_child(this.upload.row);
        left.add_child(this.download.row);

        this.online = makeStat('network-workgroup-symbolic', '--', 'Internet connection');
        this.latency = makeStat('preferences-system-time-symbolic', '--', 'Latency');
        this.jitter = makeStat('utilities-system-monitor-symbolic', '--', 'Jitter');
        right.add_child(this.online.row);
        right.add_child(this.latency.row);
        right.add_child(this.jitter.row);

        block.add_child(left);
        block.add_child(right);
        this.root.add_child(block);

        this.root.add_child(makeSection('Usage history').row);
        this.chart = new MirroredChart();
        this.root.add_child(this.chart.widget);

        this.root.add_child(makeSection('Connectivity history').row);
        this.grid = new ConnectivityGrid();
        this.root.add_child(this.grid.area);

        this.root.add_child(makeSection('Details').row);
        const details = new St.BoxLayout({vertical: true, style_class: 'stats-list'});
        this.root.add_child(details);
        this.addRow(details, 'Total upload:', 'totalUp', C_RED);
        this.addRow(details, 'Total download:', 'totalDown', C_BLUE);

        this.root.add_child(makeSection('Interface').row);
        const iface = new St.BoxLayout({vertical: true, style_class: 'stats-list'});
        this.root.add_child(iface);
        this.addRow(iface, 'Network:', 'ifaceName');
        this.addRow(iface, 'Status:', 'ifaceStatus');
        this.addRow(iface, 'Physical address:', 'ifaceMac');

        this.root.add_child(makeSection('Address').row);
        const address = new St.BoxLayout({vertical: true, style_class: 'stats-list'});
        this.root.add_child(address);
        this.addRow(address, 'Local IP:', 'localIp');
    }

    refresh(m) {
        const [downValue, downUnit] = formatRateParts(m.down);
        const [upValue, upUnit] = formatRateParts(m.up);
        this.upload.value.text = upUnit ? `${upValue} ${upUnit}` : upValue;
        this.download.value.text = downUnit ? `${downValue} ${downUnit}` : downValue;

        this.online.value.text = m.online ? 'Online' : 'Offline';
        this.latency.value.text = '--';
        this.jitter.value.text = '--';

        this.chart.set(m.history.up, m.history.down, m.netPeak);
        this.grid.set(m.connectivity);

        this.rows.get('totalUp').text = formatBytes(m.netTotals.tx);
        this.rows.get('totalDown').text = formatBytes(m.netTotals.rx);
        this.rows.get('ifaceName').text = m.iface.name || '--';
        this.rows.get('ifaceStatus').text = m.iface.status || '--';
        this.rows.get('ifaceMac').text = m.iface.mac || '--';
        this.rows.get('localIp').text = m.localIp || '--';
    }
}

class PowerCard extends Card {
    constructor() {
        super('power');

        this.fan = makeFanRow();
        this.root.add_child(this.fan.row);

        this.root.add_child(makeSection('Temperature').row);
        const temps = new St.BoxLayout({vertical: true, style_class: 'stats-list'});
        this.root.add_child(temps);
        this.addRow(temps, 'CPU Package:', 'cpuTemp');
        this.addRow(temps, 'NVMe:', 'nvmeTemp');
        this.addRow(temps, 'Wi-Fi:', 'wifiTemp');

        this.root.add_child(makeSection('Voltage').row);
        const volts = new St.BoxLayout({vertical: true, style_class: 'stats-list'});
        this.root.add_child(volts);
        this.addRow(volts, 'Battery:', 'batteryVolts');
        this.addRow(volts, 'DC In:', 'dcVolts');

        this.root.add_child(makeSection('Current').row);
        const amps = new St.BoxLayout({vertical: true, style_class: 'stats-list'});
        this.root.add_child(amps);
        this.addRow(amps, 'Battery:', 'batteryAmps');
        this.addRow(amps, 'DC In:', 'dcAmps');

        this.root.add_child(makeSection('Power').row);
        const power = new St.BoxLayout({vertical: true, style_class: 'stats-list'});
        this.root.add_child(power);
        this.addRow(power, 'System Total:', 'sysWatts');
        this.addRow(power, 'Average System Total:', 'avgWatts');
        this.addRow(power, 'Battery:', 'batteryWatts');

        this.root.add_child(makeSection('Energy').row);
        const energy = new St.BoxLayout({vertical: true, style_class: 'stats-list'});
        this.root.add_child(energy);
        this.addRow(energy, 'Total System Consumption:', 'energy');
    }

    refresh(m) {
        const power = m.power ?? {};
        const detail = m.sensorDetail ?? {packageTemp: null, extra: []};

        this.fan.value.text = m.fan === null ? '--' : `${Math.round(m.fan)} RPM`;
        this.fan.bar._fraction = m.fan === null ? 0 : Math.min(1, m.fan / 6000);
        this.fan.bar.queue_repaint();

        const nvme = detail.extra.find(item => item.label === 'NVMe');
        const wifi = detail.extra.find(item => item.label === 'Wi-Fi');
        this.rows.get('cpuTemp').text = detail.packageTemp === null || detail.packageTemp === undefined
            ? '--' : `${detail.packageTemp.toFixed(1)}°C`;
        this.rows.get('nvmeTemp').text = nvme ? `${nvme.value.toFixed(1)}°C` : '--';
        this.rows.get('wifiTemp').text = wifi ? `${wifi.value.toFixed(1)}°C` : '--';

        this.rows.get('batteryVolts').text = power.voltage === null || power.voltage === undefined
            ? '--' : `${power.voltage.toFixed(3)}V`;
        this.rows.get('dcVolts').text = power.dcVoltage === null || power.dcVoltage === undefined
            ? '--' : `${power.dcVoltage.toFixed(3)}V`;
        this.rows.get('batteryAmps').text = power.current === null || power.current === undefined
            ? '--' : `${power.current.toFixed(2)}A`;
        this.rows.get('dcAmps').text = power.dcCurrent === null || power.dcCurrent === undefined
            ? '--' : `${power.dcCurrent.toFixed(2)}A`;

        this.rows.get('sysWatts').text = power.raplWatts === null || power.raplWatts === undefined
            ? '--' : `${power.raplWatts.toFixed(2)}W`;
        this.rows.get('avgWatts').text = m.powerAverage === null || m.powerAverage === undefined
            ? '--' : `${m.powerAverage.toFixed(2)}W`;
        this.rows.get('batteryWatts').text = power.batteryWatts === null || power.batteryWatts === undefined
            ? '--' : `${power.batteryWatts.toFixed(2)}W`;
        this.rows.get('energy').text = power.energyWh === null || power.energyWh === undefined
            ? '--' : `${Math.round(power.energyWh)}Wh`;
    }
}

class GpuCard extends Card {
    constructor() {
        super('gpu');
        const block = new St.BoxLayout({vertical: false, style_class: 'stats-block'});
        this.gauge = new Gauge();
        block.add_child(this.gauge.widget);

        const stats = new St.BoxLayout({vertical: true, style_class: 'stats-stats'});
        this.idleStat = makeStat('utilities-system-monitor-symbolic', '--', 'Idle residency');
        this.driverStat = makeStat('drive-harddisk-symbolic', '--', 'Driver');
        this.engineStat = makeStat('computer-symbolic', '--', 'Engine');
        stats.add_child(this.idleStat.row);
        stats.add_child(this.driverStat.row);
        stats.add_child(this.engineStat.row);
        block.add_child(stats);
        this.root.add_child(block);

        this.root.add_child(makeSection('Usage history').row);
        this.chart = new AreaChart();
        this.root.add_child(this.chart.area);
    }

    refresh(m) {
        this.gauge.set(m.gpu ?? 0, C_BLUE);
        this.gauge.label.text = formatPercent(m.gpu);
        this.idleStat.value.text = m.gpu === null ? '--' : formatPercent(100 - m.gpu);
        this.driverStat.value.text = m.gpuDriver || '--';
        this.engineStat.value.text = 'render';
        this.chart.set([{values: m.history.gpu, color: C_BLUE}], 100);
    }
}

class CpuCard extends Card {
    constructor() {
        super('cpu');
        const block = new St.BoxLayout({vertical: false, style_class: 'stats-block'});
        this.gauge = new Gauge();
        block.add_child(this.gauge.widget);

        const stats = new St.BoxLayout({vertical: true, style_class: 'stats-stats'});
        this.freqStat = makeStat('speedometer-symbolic', '--', 'Frequency');
        this.uptimeStat = makeStat('preferences-system-time-symbolic', '--', 'Uptime');
        stats.add_child(this.freqStat.row);
        stats.add_child(this.uptimeStat.row);
        block.add_child(stats);
        this.root.add_child(block);

        this.root.add_child(makeSection('Usage history').row);
        this.chart = new AreaChart();
        this.root.add_child(this.chart.area);
        this.cores = new CoreBars();
        this.root.add_child(this.cores.area);

        this.root.add_child(makeSection('Details').row);
        const details = new St.BoxLayout({vertical: true, style_class: 'stats-list'});
        this.root.add_child(details);
        this.addRow(details, 'System:', 'system', C_RED);
        this.addRow(details, 'User:', 'user', C_BLUE);
        this.addRow(details, 'Idle:', 'idle', C_GRAY);
        this.addRow(details, 'I/O wait:', 'iowait', C_CYAN);

        this.root.add_child(makeSection('Frequency').row);
        const freq = new St.BoxLayout({vertical: true, style_class: 'stats-list'});
        this.root.add_child(freq);
        this.addRow(freq, 'All cores:', 'freqAvg');
        this.addRow(freq, 'Slowest core:', 'freqMin');
        this.addRow(freq, 'Fastest core:', 'freqMax');

        this.root.add_child(makeSection('Average load').row);
        const columns = new St.BoxLayout({vertical: false, style_class: 'stats-columns'});
        this.loadColumns = [
            makeColumn('1 minute'),
            makeColumn('5 minutes'),
            makeColumn('15 minutes'),
        ];
        for (const column of this.loadColumns)
            columns.add_child(column.box);
        this.root.add_child(columns);

        this.root.add_child(makeSection('Top processes').row);
        const table = new St.BoxLayout({vertical: true, style_class: 'stats-table'});
        this.root.add_child(table);
        this.topRows = this.addTable(table, 'top', 8);
    }

    refresh(m) {
        this.gauge.set(m.cpu ?? 0, C_BLUE);
        this.gauge.label.text = formatPercent(m.cpu);
        this.freqStat.value.text = m.frequencies === null ? '--' : `${m.frequencies.avg.toFixed(2)} GHz`;
        this.uptimeStat.value.text = formatUptime(m.uptime);

        this.chart.set([{values: m.history.cpu, color: C_BLUE}], 100);
        this.cores.set(m.coreLoads);

        this.rows.get('system').text = formatPercent(m.cpuSystem);
        this.rows.get('user').text = formatPercent(m.cpuUser);
        this.rows.get('idle').text = formatPercent(m.cpuIdle);
        this.rows.get('iowait').text = formatPercent(m.cpuIowait);

        this.rows.get('freqAvg').text = m.frequencies === null ? '--' : `${Math.round(m.frequencies.avg * 1000)} MHz`;
        this.rows.get('freqMin').text = m.frequencies === null ? '--' : `${Math.round(m.frequencies.min * 1000)} MHz`;
        this.rows.get('freqMax').text = m.frequencies === null ? '--' : `${Math.round(m.frequencies.max * 1000)} MHz`;

        const load = m.load ?? [null, null, null];
        this.loadColumns.forEach((column, index) => {
            column.value.text = load[index] === null ? '--' : load[index].toFixed(2);
        });

        this.setTable(this.topRows, m.procs.cpu, entry => `${entry.value.toFixed(1)}%`);
    }
}

class RamCard extends Card {
    constructor() {
        super('ram');
        const block = new St.BoxLayout({vertical: false, style_class: 'stats-block'});
        this.gauge = new Gauge();
        block.add_child(this.gauge.widget);

        const stats = new St.BoxLayout({vertical: true, style_class: 'stats-stats'});
        this.usageStat = makeStat('computer-symbolic', '--', 'Usage');
        this.pressureStat = makeStat('utilities-system-monitor-symbolic', '--', 'Memory pressure');
        this.swapStat = makeStat('drive-harddisk-symbolic', '--', 'SWAP');
        stats.add_child(this.usageStat.row);
        stats.add_child(this.pressureStat.row);
        stats.add_child(this.swapStat.row);
        block.add_child(stats);
        this.root.add_child(block);

        this.root.add_child(makeSection('Usage history').row);
        this.chart = new AreaChart();
        this.root.add_child(this.chart.area);

        this.root.add_child(makeSection('Details').row);
        this.usedRow = makeRow('Used:', null);
        this.root.add_child(this.usedRow.row);
        this.stack = new StackedBar();
        this.root.add_child(this.stack.area);

        const details = new St.BoxLayout({vertical: true, style_class: 'stats-list'});
        this.root.add_child(details);
        this.addRow(details, 'App:', 'app', C_BLUE);
        this.addRow(details, 'Wired:', 'wired', C_ORANGE);
        this.addRow(details, 'Cached:', 'cached', C_CYAN);
        this.addRow(details, 'Free:', 'free', C_GRAY);
        this.pressureRow = makeRow('Memory pressure:', null);
        this.root.add_child(this.pressureRow.row);

        this.root.add_child(makeSection('Top processes').row);
        const table = new St.BoxLayout({vertical: true, style_class: 'stats-table'});
        this.root.add_child(table);
        this.topRows = this.addTable(table, 'top', 8);
    }

    refresh(m) {
        const memory = m.memory ?? {};
        this.gauge.set(memory.percent ?? 0, C_BLUE);
        this.gauge.label.text = formatPercent(memory.percent);

        const usedBytes = (memory.used ?? 0) * 1024;
        this.usageStat.value.text = formatBytes(usedBytes);
        this.pressureStat.value.text = formatPercent(m.pressure?.some ?? 0);
        this.swapStat.value.text = formatBytes((memory.swapUsed ?? 0) * 1024);

        this.chart.set([{values: m.history.ram, color: C_BLUE}], 100);

        this.usedRow.value.text = formatBytes(usedBytes);
        const app = (memory.app ?? 0) * 1024;
        const wired = (memory.wired ?? 0) * 1024;
        const cached = (memory.cached ?? 0) * 1024;
        const free = (memory.free ?? 0) * 1024;
        this.stack.set([
            {value: app, color: C_BLUE},
            {value: wired, color: C_ORANGE},
            {value: cached, color: C_CYAN},
            {value: free, color: C_GRAY},
        ]);
        this.rows.get('app').text = formatBytes(app);
        this.rows.get('wired').text = formatBytes(wired);
        this.rows.get('cached').text = formatBytes(cached);
        this.rows.get('free').text = formatBytes(free);

        const pressure = m.pressure?.some ?? 0;
        this.pressureRow.value.text = pressure < 10 ? 'Normal' : pressure < 50 ? 'Warning' : 'Critical';

        this.setTable(this.topRows, m.procs.rss, entry => formatBytes(entry.rss));
    }
}

const CARD_CLASSES = {
    temp: TempCard,
    net: NetCard,
    power: PowerCard,
    gpu: GpuCard,
    cpu: CpuCard,
    ram: RamCard,
};

// ---------- the sampler state every widget reads from ----------

class Monitor {
    constructor() {
        this.history = {
            cpu: [], ram: [], gpu: [], up: [], down: [], temp: [], power: [],
        };
        this.temp = null;
        this.fan = null;
        this.sensorDetail = null;
        this.up = 0;
        this.down = 0;
        this.netPeak = 1024;
        this.netTotals = {rx: 0, tx: 0};
        this.netIfaces = [];
        this.localIp = '';
        this.iface = {name: '', status: '', mac: ''};
        this.online = false;
        this.connectivity = [];
        this.cpu = null;
        this.cpuUser = null;
        this.cpuSystem = null;
        this.cpuIdle = null;
        this.cpuIowait = null;
        this.coreCount = 0;
        this.coreLoads = [];
        this.frequencies = null;
        this.load = null;
        this.uptime = null;
        this.memory = null;
        this.pressure = null;
        this.gpu = null;
        this.gpuDriver = '';
        this.power = null;
        this.powerAverage = null;
        this.procs = {cpu: [], rss: []};
        this._previous = {
            net: null,
            cpu: null,
            gpu: null,
            rapl: null,
            procs: new Map(),
            tick: 0,
            connect: 0,
            powerSum: 0,
            powerCount: 0,
        };
    }

    _push(key, value) {
        const list = this.history[key];
        list.push(value);
        if (list.length > HISTORY)
            list.shift();
    }

    tick({procs = false, sensorDetail = false} = {}) {
        const now = GLib.get_monotonic_time() / 1000;
        const elapsed = this._previous.tick > 0 ? now - this._previous.tick : UPDATE_MS;
        this._previous.tick = now;

        const sensors = Sampler.sensors();
        this.temp = sensors.temp;
        this.fan = sensors.fan;
        this.sensorDetail = sensorDetail ? Sampler.sensorDetail() : null;
        this._push('temp', this.temp);

        const net = Sampler.network();
        if (net !== null && this._previous.net !== null) {
            const seconds = Math.max(0.2, elapsed / 1000);
            this.up = Math.max(0, (net.tx - this._previous.net.tx) / seconds);
            this.down = Math.max(0, (net.rx - this._previous.net.rx) / seconds);
        } else {
            this.up = 0;
            this.down = 0;
        }
        this.netTotals = net !== null ? {rx: net.rx, tx: net.tx} : {rx: 0, tx: 0};
        this.netIfaces = net !== null ? net.ifaces : [];
        this._previous.net = net;
        this._push('up', this.up);
        this._push('down', this.down);
        this.netPeak = Math.max(1024, ...this.history.up, ...this.history.down);
        this.localIp = Sampler.localIp();
        this.iface = Sampler.interfaceDetail();
        this.online = this.iface.status === 'Up';

        if (now - this._previous.connect > 10000) {
            this._previous.connect = now;
            this.connectivity.push(this.online);
            if (this.connectivity.length > 128)
                this.connectivity.shift();
        }

        const cpu = Sampler.cpu();
        if (cpu !== null && cpu.total !== null && this._previous.cpu?.total) {
            const totalDelta = cpu.total.total - this._previous.cpu.total.total;
            const idleDelta = cpu.total.idle - this._previous.cpu.total.idle;
            if (totalDelta > 0) {
                this.cpu = Math.min(100, Math.max(0, 100 * (totalDelta - idleDelta) / totalDelta));
                this.cpuUser = Math.max(0, 100 * (cpu.total.user - this._previous.cpu.total.user) / totalDelta);
                this.cpuSystem = Math.max(0, 100 * (cpu.total.system - this._previous.cpu.total.system) / totalDelta);
                this.cpuIdle = Math.max(0, 100 * idleDelta / totalDelta);
                this.cpuIowait = Math.max(0, 100 * (cpu.total.iowait - this._previous.cpu.total.iowait) / totalDelta);
            }
            this.coreLoads = cpu.cores.map((core, index) => {
                const before = this._previous.cpu.cores[index];
                if (!before)
                    return 0;
                const total = core.total - before.total;
                const idle = core.idle - before.idle;
                return total > 0 ? Math.min(100, Math.max(0, 100 * (total - idle) / total)) : 0;
            });
        }
        this.coreCount = cpu !== null ? cpu.cores.length : 0;
        this._previous.cpu = cpu;
        this._push('cpu', this.cpu);
        this.frequencies = Sampler.frequencies();
        this.load = Sampler.load();
        this.uptime = Sampler.uptime();

        this.memory = Sampler.memory();
        this.pressure = Sampler.pressure();
        this._push('ram', this.memory?.percent ?? null);

        const residency = Sampler.gpuIdle();
        if (residency !== null && this._previous.gpu !== null) {
            const elapsedMs = now - this._previous.gpu.time;
            if (elapsedMs > 0) {
                const idle = 100 * (residency - this._previous.gpu.value) / elapsedMs;
                this.gpu = Math.min(100, Math.max(0, 100 - idle));
            }
        }
        this._previous.gpu = residency === null ? null : {value: residency, time: now};
        this._push('gpu', this.gpu);
        if (!this.gpuDriver)
            this.gpuDriver = Sampler.gpuDriver();

        this.power = Sampler.power(this._previous.rapl);
        this._previous.rapl = this.power.rapl;
        this._push('power', this.power.watts);
        if (this.power.raplWatts !== null) {
            this._previous.powerSum += this.power.raplWatts;
            this._previous.powerCount++;
            this.powerAverage = this._previous.powerSum / this._previous.powerCount;
        }

        if (procs) {
            const byName = new Map();
            const next = new Map();
            const pids = listPids();
            for (const pid of pids) {
                const entry = Sampler.process(pid);
                if (entry === null)
                    continue;
                next.set(pid, entry);
                const before = this._previous.procs.get(pid);
                let percent = 0;
                if (before && elapsed > 0 && entry.ticks >= before.ticks)
                    percent = Math.min(100, 100 * (entry.ticks - before.ticks) / (elapsed / 10));
                const current = byName.get(entry.comm);
                if (current) {
                    current.value += percent;
                    current.rss += entry.rss;
                } else {
                    byName.set(entry.comm, {name: entry.comm, value: percent, rss: entry.rss});
                }
            }
            const list = [...byName.values()];
            this.procs = {
                cpu: list.slice().sort((a, b) => b.value - a.value).slice(0, 8),
                rss: list.slice().sort((a, b) => b.rss - a.rss).slice(0, 8),
            };
            this._previous.procs = next;
        } else {
            this.procs = {cpu: [], rss: []};
            this._previous.procs = new Map();
        }
    }
}

// ---------- the bar modules ----------

function makeStack() {
    return new St.BoxLayout({
        vertical: true,
        y_align: Clutter.ActorAlign.CENTER,
        x_align: Clutter.ActorAlign.START,
        style_class: 'sysmon-stack',
    });
}

function makeValue(text) {
    return new St.Label({
        text,
        y_align: Clutter.ActorAlign.CENTER,
        x_align: Clutter.ActorAlign.START,
        style_class: 'sysmon-value',
    });
}

function makeLabel(text) {
    return new St.Label({
        text,
        y_align: Clutter.ActorAlign.CENTER,
        x_align: Clutter.ActorAlign.START,
        style_class: 'sysmon-label',
    });
}

function makeModule() {
    return new St.BoxLayout({
        y_align: Clutter.ActorAlign.CENTER,
        style_class: 'sysmon-mod',
    });
}

function buildModule(kind) {
    const widget = makeModule();
    const labels = {};

    if (kind === 'temp') {
        widget.add_child(new St.Icon({
            icon_name: 'temperature-symbolic',
            icon_size: 15,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'sysmon-icon',
        }));
        const stack = makeStack();
        labels.a = makeValue('--°C');
        labels.b = makeValue('-- RPM');
        stack.add_child(labels.a);
        stack.add_child(labels.b);
        widget.add_child(stack);
    } else if (kind === 'net') {
        const dots = new St.BoxLayout({
            vertical: true,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'sysmon-dots',
        });
        dots.add_child(new St.Widget({style_class: 'sysmon-dot sysmon-dot-up'}));
        dots.add_child(new St.Widget({style_class: 'sysmon-dot sysmon-dot-down'}));
        const stack = makeStack();
        labels.a = makeValue('--');
        labels.b = makeValue('--');
        stack.add_child(labels.a);
        stack.add_child(labels.b);
        widget.add_child(dots);
        widget.add_child(stack);
    } else {
        const stack = makeStack();
        stack.add_child(makeLabel(TITLES[kind]));
        labels.a = makeValue('--');
        stack.add_child(labels.a);
        widget.add_child(stack);
    }

    return {widget, labels};
}

// ---------- panel buttons ----------

const SysMonButton = GObject.registerClass(
class SysMonButton extends PanelMenu.Button {
    _init(kind, monitor) {
        super._init(0.5, TITLES[kind], false);
        this.kind = kind;
        this._monitor = monitor;
        this.add_style_class_name('sysmon-button');
        this.add_style_class_name(`sysmon-button-${kind}`);

        const {widget, labels} = buildModule(kind);
        this.add_child(widget);
        this._barLabels = labels;

        this._card = new CARD_CLASSES[kind]();
        // The CPU and RAM cards are taller than the space under the panel, and
        // the shell clamps an oversized popup to the monitor. liquid-glass sizes
        // the glass it draws behind the menu from menu.box's *allocated* height
        // (uiManager.js, _firstHeight([actor, menu.box])), so a clamped popup
        // loses its rounded bottom corners, hairline border and shadow and reads
        // as a flat slab. Scroll the card and cap the viewport to the monitor so
        // every popup keeps its glass frame.
        this._view = new St.ScrollView({
            style_class: 'stats-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: true,
        });
        this._view.set_child(this._card.root);
        this.menu.box.add_child(this._view);

        this._alive = true;
        this.connect('destroy', () => {
            this._alive = false;
            this._card = null;
            this._view = null;
        });
        this.menu.connect('destroy', () => {
            this._card = null;
        });

        this.menu.connect('open-state-changed', (_menu, open) => {
            if (!open)
                return;
            if (this._card)
                this._card.refresh(this._monitor);
            this._fitToMonitor();
        });
    }

    // Keep the popup inside the work area so its glass frame stays complete:
    // a popup taller than the screen is clamped by the shell, and liquid-glass
    // then paints a corner-less slab behind it.
    _fitToMonitor() {
        if (!this._view || !this._card)
            return;
        const monitor = Main.layoutManager.findMonitorForActor(this) ??
            Main.layoutManager.primaryMonitor;
        if (!monitor)
            return;
        const limit = Math.max(240, monitor.height - 96);
        const [, natural] = this._card.root.get_preferred_height(-1);
        const height = Math.min(natural, limit);
        this._view.set_height(height);
        if (this._debugPath)
            log(`sysmon fit ${this.kind}: natural=${natural} limit=${limit} height=${height}`);
    }

    updateBar(m) {
        const labels = this._barLabels;
        switch (this.kind) {
        case 'temp':
            labels.a.text = m.temp === null ? '--°C' : `${Math.round(m.temp)}°C`;
            labels.b.text = m.fan === null ? '-- RPM' : `${Math.round(m.fan)} RPM`;
            break;
        case 'net': {
            const [upValue, upUnit] = formatRateParts(m.up);
            const [downValue, downUnit] = formatRateParts(m.down);
            labels.a.text = `${upValue} ${upUnit}`.trim();
            labels.b.text = `${downValue} ${downUnit}`.trim();
            break;
        }
        case 'power':
            labels.a.text = m.power?.watts == null ? '--' : `${Math.round(m.power.watts)}W`;
            break;
        case 'gpu':
            labels.a.text = m.gpu === null ? '--%' : `${Math.round(m.gpu)}%`;
            break;
        case 'cpu':
            labels.a.text = m.cpu === null ? '--%' : `${Math.round(m.cpu)}%`;
            break;
        case 'ram':
            labels.a.text = m.memory?.percent == null ? '--%' : `${Math.round(m.memory.percent)}%`;
            break;
        }
    }
});

// ---------- extension ----------

export default class SysMonExtension extends Extension {
    enable() {
        this._monitor = new Monitor();
        this._buttons = [];
        this._placing = false;

        for (const kind of KINDS) {
            const button = new SysMonButton(kind, this._monitor);
            Main.panel.addToStatusArea(`sysmon-${kind}`, button, 0, 'right');
            this._buttons.push(button);
        }

        this._tickItems = [];
        for (const button of this._buttons)
            this._track(button, true);

        // Wi-Fi / volume / battery, right after the metrics
        this._statusButtons = [
            new WifiButton(),
            new VolumeButton(),
            new BatteryButton(),
        ];
        const roles = ['sysmon-wifi', 'sysmon-volume', 'sysmon-battery'];
        this._statusButtons.forEach((button, index) => {
            Main.panel.addToStatusArea(roles[index], button, 0, 'right');
            button.update(this._monitor);
            this._track(button, false);
        });
        this._placeBeforeControlCenter();

        // liquid-glass discovers panel menus by walking Main.panel.statusArea and
        // only rescans on a panel-box change or one of its own settings. Its scan
        // can land before these nine buttons exist, which leaves every popup
        // unglazed for the rest of the session — the glass is painted behind the
        // menu, so nothing downstream can add it later. Nudging the setting it
        // listens to forces one rescan now that all the menus are in the panel.
        for (const ms of [1200, 4000])
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                this._nudgeMenuGlass();
                return GLib.SOURCE_REMOVE;
            });

        this._anchors = [];
        for (const box of [Main.panel._rightBox, Main.panel._leftBox, Main.panel._centerBox]) {
            this._anchors.push([box, box.connect('child-added', () => this._placeBeforeControlCenter())]);
        }
        this._retryIds = [1500, 4000, 8000].map(ms =>
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                this._placeBeforeControlCenter();
                return GLib.SOURCE_REMOVE;
            }));

        this._debugPath = GLib.getenv('SYSMON_DEBUG');
        if (!this._debugPath) {
            const flag = GLib.build_filenamev([GLib.get_home_dir(), '.cache', 'sysmon-debug-on']);
            if (GLib.file_test(flag, GLib.FileTest.EXISTS))
                this._debugPath = GLib.build_filenamev([GLib.get_home_dir(), '.cache', 'sysmon-debug.txt']);
        }

        const openList = (GLib.getenv('SYSMON_OPEN') ?? '').split(',').map(s => s.trim()).filter(s => s);
        if (openList.length > 0) {
            this._openId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 4000, () => {
                this._openId = 0;
                const byName = {wifi: 0, volume: 1, battery: 2};
                for (const kind of openList) {
                    try {
                        if (kind in byName) {
                            this._statusButtons[byName[kind]]?.menu.open();
                            continue;
                        }
                        const button = this._buttons.find(b => b.kind === kind);
                        button?.menu.open();
                    } catch (e) {
                        logError(e, `sysmon: opening ${kind}`);
                    }
                }
                return GLib.SOURCE_REMOVE;
            });
        }

        // The shell disposes the panel's actors before it disables extensions,
        // so a tick that lands in between would poke dead widgets; stop ticking
        // as soon as the display starts closing.
        this._shuttingDown = false;
        this._closingId = 0;
        const stopTicking = () => {
            this._shuttingDown = true;
        };
        try {
            this._closingId = global.display.connect('closing', stopTicking);
        } catch (e) {
            this._closingId = 0;
        }
        try {
            this._shutdownId = global.connect('shutdown', stopTicking);
        } catch (e) {
            this._shutdownId = 0;
        }

        // Test hook, no mouse needed: writing a module name to
        // ~/.cache/sysmon-open opens that menu once and deletes the file, so a
        // popup can be screenshot through the session portal on a box where
        // nothing can click. Idle when the file does not exist.
        this._triggerPath = GLib.build_filenamev([GLib.get_home_dir(), '.cache', 'sysmon-open']);
        this._triggerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
            let wanted = null;
            try {
                const [ok, bytes] = GLib.file_get_contents(this._triggerPath);
                if (ok)
                    wanted = new TextDecoder().decode(bytes).trim();
            } catch (e) {
                wanted = null;
            }
            if (!wanted)
                return GLib.SOURCE_CONTINUE;
            try {
                Gio.File.new_for_path(this._triggerPath).delete(null);
            } catch (e) {
                // file already gone
            }
            const byName = {wifi: 0, volume: 1, battery: 2};
            const button = wanted in byName
                ? this._statusButtons?.[byName[wanted]]
                : this._buttons?.find(b => b.kind === wanted);
            try {
                button?.menu?.open();
            } catch (e) {
                logError(e, `sysmon: opening ${wanted} from the trigger file`);
            }
            return GLib.SOURCE_CONTINUE;
        });

        this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, UPDATE_MS, () => {
            try {
                this._tick();
            } catch (e) {
                logError(e, 'sysmon: update failed');
            }
            return GLib.SOURCE_CONTINUE;
        });
        this._tick();
    }

    // A plain-object record per widget: `alive` is a JS boolean, so a tick that
    // lands while the shell tears the panel down never touches a disposed
    // GObject (which logs a CRITICAL even inside try/catch).
    _track(button, isMetric) {
        const record = {button, isMetric, alive: true};
        try {
            button.connect('destroy', () => {
                record.alive = false;
            });
        } catch (e) {
            // already gone
        }
        this._tickItems.push(record);
        return record;
    }

    _tick() {
        if (this._shuttingDown)
            return;

        const monitor = this._monitor;
        const openKinds = [];
        for (const record of this._tickItems) {
            if (!record.alive || !record.isMetric)
                continue;
            try {
                if (record.button.menu?.isOpen)
                    openKinds.push(record.button.kind);
            } catch (e) {
                record.alive = false;
            }
        }

        monitor.tick({
            procs: openKinds.includes('cpu') || openKinds.includes('ram') || !!this._debugPath,
            sensorDetail: openKinds.includes('temp') || openKinds.includes('power') || !!this._debugPath,
        });

        for (const record of this._tickItems) {
            if (!record.alive)
                continue;
            try {
                if (record.isMetric) {
                    record.button.updateBar(monitor);
                    if (record.button.menu?.isOpen && record.button._card)
                        record.button._card.refresh(monitor);
                } else {
                    record.button.update(monitor);
                }
            } catch (e) {
                record.alive = false;
            }
        }

        this._dumpDebug();
    }

    // Flip the setting liquid-glass watches so its PanelMenuManager rescans the
    // panel and picks up every menu we own. No-op when it is not installed or
    // when the user has turned extra-menu glass off.
    _nudgeMenuGlass() {
        try {
            // The schema id is the full extension UUID, while its dconf path is
            // the shorter /org/gnome/shell/extensions/liquid-glass/.
            const id = 'org.gnome.shell.extensions.liquid-glass@thinkingcoding1231.gmail.com';
            let schema = Gio.SettingsSchemaSource.get_default()?.lookup(id, true);
            if (!schema) {
                const dir = GLib.build_filenamev([
                    GLib.get_home_dir(),
                    '.local/share/gnome-shell/extensions',
                    'liquid-glass@thinkingcoding1231.gmail.com',
                    'schemas',
                ]);
                const source = Gio.SettingsSchemaSource.new_from_directory(
                    dir, Gio.SettingsSchemaSource.get_default(), false);
                schema = source?.lookup(id, true);
            }
            if (!schema)
                return;

            const settings = new Gio.Settings({settings_schema: schema});
            if (!settings.get_boolean('enable-extra-menu-glass'))
                return;

            settings.set_boolean('enable-extra-menu-glass', false);
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
                settings.set_boolean('enable-extra-menu-glass', true);
                return GLib.SOURCE_REMOVE;
            });
        } catch (e) {
            // liquid-glass absent or its schema moved: nothing to nudge
        }
    }

    _placeBeforeControlCenter() {
        const box = Main.panel._rightBox;
        if (!box || this._placing)
            return;

        this._placing = true;
        try {
            let target = null;
            let child = box.get_first_child();
            while (child) {
                const inner = child.get_first_child?.() ?? null;
                const classes = `${child.style_class ?? ''} ${inner?.style_class ?? ''}`;
                if (/cc-single|control-centre|control-center|macos-cc/.test(classes))
                    target = child;
                child = child.get_next_sibling();
            }

            const items = [...(this._buttons ?? []), ...(this._statusButtons ?? [])].filter(Boolean);
            for (const item of items) {
                const container = item.container;
                if (!container)
                    continue;
                if (container.get_parent() !== box)
                    box.add_child(container);
                if (target)
                    box.set_child_below_sibling(container, target);
            }
        } catch (e) {
            logError(e, 'sysmon: placing the cluster failed');
        } finally {
            this._placing = false;
        }

        this._placeClock();
        this._tagTrayIcons();
    }

    // macOS keeps the date/time at the far right end of the bar. Lintel can do
    // this too (clock-on-right), but GNOME's panel re-parents the date menu on
    // session-mode updates, so re-assert it here as well.
    _placeClock() {
        this._clockCalls = (this._clockCalls ?? 0) + 1;
        const box = Main.panel._rightBox;
        const container = Main.panel.statusArea.dateMenu?.container;
        this._clockInfo = `box=${!!box} container=${!!container}`;
        if (!box || !container)
            return;
        try {
            const parent = container.get_parent();
            this._clockInfo = `parentClass="${parent?.style_class ?? 'none'}" isRight=${parent === box} isCenter=${parent === Main.panel._centerBox} isLeft=${parent === Main.panel._leftBox} next=${!!container.get_next_sibling()} n=${parent?.get_n_children?.() ?? -1} idx=${parent?.get_children?.().indexOf(container) ?? -1}`;
            if (parent === box && container.get_next_sibling() === null)
                return;
            // Clutter will not reparent on add_child(); remove first
            parent?.remove_child(container);
            box.add_child(container);
            this._clockMoves = (this._clockMoves ?? 0) + 1;
        } catch (e) {
            logError(e, 'sysmon: moving the clock failed');
        }
    }

    // Third-party tray icons are individual panel buttons, so each one carries
    // the theme's 12 px inset on both sides — that is the wide gap between
    // them. Tag them so the stylesheet can tighten it.
    _tagTrayIcons() {
        const box = Main.panel._rightBox;
        let child = box?.get_first_child?.() ?? null;
        while (child) {
            try {
                const button = child.get_first_child?.() ?? null;
                if (button?.add_style_class_name && !button.has_style_class_name('sysmon-tray')) {
                    const inner = button.get_first_child?.() ?? null;
                    const classes = `${button.style_class ?? ''} ${inner?.style_class ?? ''}`;
                    if (/appindicator|tray-icon|status-notifier/.test(classes))
                        button.add_style_class_name('sysmon-tray');
                }
            } catch (e) {
                // disposed child, or not a panel button
            }
            child = child.get_next_sibling();
        }
    }

    // Third-party tray icons are individual panel buttons, so each one carries
    // the theme's 12 px inset on both sides — that is the wide gap between
    // them. Tag them so the stylesheet can tighten it.
    _tagTrayIcons() {
        const box = Main.panel._rightBox;
        let child = box?.get_first_child?.() ?? null;
        while (child) {
            try {
                const button = child.get_first_child?.() ?? null;
                if (button?.add_style_class_name && !button.has_style_class_name('sysmon-tray')) {
                    const inner = button.get_first_child?.() ?? null;
                    const classes = `${button.style_class ?? ''} ${inner?.style_class ?? ''}`;
                    if (/appindicator|tray-icon|status-notifier/.test(classes))
                        button.add_style_class_name('sysmon-tray');
                }
            } catch (e) {
                // disposed child, or not a panel button
            }
            child = child.get_next_sibling();
        }
    }

    // macOS puts the date/time at the far right end of the bar; GNOME parks it
    // in the centre box.


    _dumpDebug() {
        if (!this._debugPath)
            return;

        const lines = [];
        const guard = (label, fn) => {
            try {
                fn();
            } catch (e) {
                lines.push(`${label}: <gone>`);
            }
        };

        try {
            for (const record of this._tickItems) {
                if (!record.alive || !record.isMetric)
                    continue;
                const button = record.button;
                guard(`bar ${button.kind}`, () => {
                    const labels = button._barLabels;
                    const pair = labels.b ? `${labels.a.text} / ${labels.b.text}` : labels.a.text;
                    lines.push(`${button.kind}: ${pair}`);
                });
            }

            for (const record of this._tickItems) {
                if (!record.alive || !record.isMetric)
                    continue;
                const button = record.button;
                guard(`card ${button.kind}`, () => {
                    const card = button._card;
                    if (!card)
                        throw new Error('card is gone');
                    card.refresh(this._monitor);
                    const [minW, natW, minH, natH] = card.root.get_preferred_size();
                    lines.push(`card ${button.kind} pref minW=${minW} natW=${natW} minH=${minH} natH=${natH}`);
                    lines.push(`  size=${card.root.get_width()}x${card.root.get_height()} box=${button.menu?.box?.get_width() ?? 0}x${button.menu?.box?.get_height() ?? 0}`);
                    for (const [key, label] of card.rows) {
                        if (Array.isArray(label)) {
                            lines.push(`  ${key}: ${label.filter(r => r.row.visible).map(r => `${r.label.text}=${r.value.text}`).join(' | ')}`);
                        } else {
                            lines.push(`  ${key}: ${label.text}`);
                        }
                    }
                    if (card.gauge)
                        lines.push(`  gauge: ${card.gauge.label.text}`);
                    for (const key of ['upload', 'download', 'online', 'latency', 'jitter',
                        'usageStat', 'pressureStat', 'swapStat', 'freqStat', 'uptimeStat',
                        'idleStat', 'driverStat', 'engineStat']) {
                        if (card[key])
                            lines.push(`  ${key}: ${card[key].value.text} (${card[key].label.text})`);
                    }
                    for (const column of card.loadColumns ?? [])
                        lines.push(`  load ${column.label.text}: ${column.value.text}`);
                    if (card.fan)
                        lines.push(`  fan: ${card.fan.value.text}`);
                    if (card.coreRows) {
                        const coreText = [card.packageRow, ...card.coreRows, ...card.extraRows.values()]
                            .filter(r => r.row.visible)
                            .map(r => `${r.label.text}=${r.value.text}`)
                            .join(' | ');
                        lines.push(`  temps: ${coreText}`);
                    }
                    lines.push(`  menu open: ${button.menu?.isOpen} scale=${button.menu?.actor?.get_scale?.().join('x') ?? '?'}`);
                    lines.push(`  box-classes: ${button.menu?.box?.style_class ?? '?'} actor-classes: ${button.menu?.actor?.style_class ?? '?'}`);
                    lines.push(`  inline-style: ${card.upload?.value?.style ?? card.rows.get('system')?.style ?? ''}`);
                    lines.push(`  rule-h: ${card.root.get_children()[1]?.get_height() ?? 0} section-h: ${card.root.get_children()[2]?.get_height() ?? 0}`);
                    lines.push(`  child-w: max=${Math.max(...card.root.get_children().map(c => c.get_width()))} card=${card.root.get_width()}`);
                });
            }

            guard('status', () => {
                for (const record of this._tickItems) {
                    if (!record.alive || record.isMetric)
                        continue;
                    const button = record.button;
                    const name = button.constructor.name;
                    const extra = button.glyph
                        ? `battery=${button.percent.text} charging=${button.glyph.charging} present=${button.glyph.present}`
                        : `icon=${button.icon?.icon_name}`;
                    lines.push(`status ${name}: ${extra} menu=${button.menu?.isOpen} w=${button.get_width()}`);
                    if (button.rows && Array.isArray(button.rows)) {
                        const shown = button.rows.filter(r => r.row.visible)
                            .map(r => `${r.name.text}${r.check.visible ? '*' : ''}=${r.signal.text}`);
                        lines.push(`  wifi rows: ${shown.join(' | ')}`);
                        lines.push(`  wifi subtitle: ${button.subtitle.text}`);
                    }
                    if (button.slider && button.muteRow) {
                        lines.push(`  volume: ${button.percent.text} mute=${button.muteRow.value.text} slider=${button.slider.value.toFixed(2)}`);
                    }
                    if (button.rows instanceof Map) {
                        button._fill?.();
                        lines.push(`  battery rows: ${[...button.rows].map(([k, v]) => `${k}=${v.text}`).join(' ')}`);
                    }
                }
            });

            guard('panel', () => {
                const describe = box => {
                    const kids = [];
                    let child = box?.get_first_child?.() ?? null;
                    let index = 0;
                    while (child) {
                        const inner = child.get_first_child?.() ?? null;
                        kids.push(`${index}:${inner?.style_class ?? child.style_class ?? '?'}`);
                        child = child.get_next_sibling();
                        index++;
                    }
                    return kids.join(' | ');
                };
                lines.push(`statusArea: ${Object.keys(Main.panel.statusArea).join(' | ')}`);
                lines.push(`buttons: ${this._buttons.map(b => `${b.kind}:${b.get_width()}x${b.get_height()}`).join(' ')}`);
                lines.push(`rightBox: ${describe(Main.panel._rightBox)}`);
                for (const [name, box] of [['left', Main.panel._leftBox], ['center', Main.panel._centerBox], ['right', Main.panel._rightBox]]) {
                    let child = box?.get_first_child?.() ?? null;
                    let i = 0;
                    while (child) {
                        const inner = child.get_first_child?.() ?? null;
                        lines.push(`  ${name}[${i}] class="${child.style_class ?? ''}" inner="${inner?.style_class ?? ''}" n=${child.get_n_children?.() ?? 0} name="${child.get_accessible_name?.() ?? ''}" w=${child.get_width()} x=${child.get_x()}`);
                        child = child.get_next_sibling();
                        i++;
                    }
                }
                const dm = Main.panel.statusArea.dateMenu;
                lines.push(`clockMoves=${this._clockMoves ?? 0} clockCalls=${this._clockCalls ?? 0} info=${this._clockInfo ?? ''} centerChildren=${Main.panel._centerBox?.get_n_children?.() ?? 0}`);
                lines.push(`dateMenu parent=${dm?.container?.get_parent?.() === Main.panel._rightBox ? 'right' : dm?.container?.get_parent?.() === Main.panel._centerBox ? 'center' : dm?.container?.get_parent?.() === Main.panel._leftBox ? 'left' : 'other'} w=${dm?.container?.get_width() ?? 0}`);
                lines.push(`quickSettings open: ${Main.panel.statusArea.quickSettings?.menu?.isOpen} source=${Main.panel.statusArea.quickSettings?.menu?.sourceActor?.style_class ?? '?'}`);
                lines.push(`closing-signal: ${this._closingId !== 0}`);
            });

            GLib.file_set_contents(this._debugPath, `${lines.join('\n')}\n`);
        } catch (e) {
            // debug hook only
        }
    }

    disable() {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }

        if (this._openId) {
            GLib.source_remove(this._openId);
            this._openId = 0;
        }

        if (this._triggerId) {
            GLib.source_remove(this._triggerId);
            this._triggerId = 0;
        }

        if (this._closingId) {
            try {
                global.display.disconnect(this._closingId);
            } catch (e) {
                // display already gone
            }
            this._closingId = 0;
        }
        if (this._shutdownId) {
            try {
                global.disconnect(this._shutdownId);
            } catch (e) {
                // global already gone
            }
            this._shutdownId = 0;
        }

        for (const [box, id] of this._anchors ?? [])
            box.disconnect(id);
        this._anchors = [];

        for (const id of this._retryIds ?? [])
            GLib.source_remove(id);
        this._retryIds = [];

        for (const button of this._buttons ?? [])
            button.destroy();
        this._buttons = [];

        for (const button of this._statusButtons ?? []) {
            button.cleanup?.();
            button.destroy();
        }
        this._statusButtons = [];
        this._monitor = null;
    }
}
