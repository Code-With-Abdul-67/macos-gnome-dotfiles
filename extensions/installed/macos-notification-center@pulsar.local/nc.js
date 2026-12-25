/* macOS Notification Center - implementation for Pulsar OS.
 *
 * This file is imported by extension.js with a cache-busting query, so a plain
 * `gnome-extensions disable/enable` reloads it: no logout needed while working
 * on the drawer. Everything that can change lives here; extension.js is only
 * the thin shell the shell caches.
 *
 * Integrated with real Month Calendar Grid, GNOME Weather location,
 * Liquid Glass shader integration, MPRIS album art, UPower connected devices.
 */
import Cairo from 'gi://cairo';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import Soup from 'gi://Soup?version=3.0';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const NONE = Gio.DBusCallFlags.NONE;
const MPRIS_PREFIX = 'org.mpris.MediaPlayer2.';
const MPRIS_PATH = '/org/mpris/MediaPlayer2';
const PLAYER_IFACE = 'org.mpris.MediaPlayer2.Player';
const LG_UUID = 'liquid-glass@thinkingcoding1231.gmail.com';

/* The world clock card's cities. The panel lists the same ones, so the list
 * lives here once instead of inside the refresher. */
const CITY_LIST = [
    {name: 'Cupertino', tz: 'America/Los_Angeles'},
    {name: 'Tokio', tz: 'Asia/Tokyo'},
    {name: 'Sídney', tz: 'Australia/Sydney'},
    {name: 'París', tz: 'Europe/Paris'},
];

/* i18n strings dictionary */
const STRINGS = {
    es: {
        NOTIFICATIONS: 'NOTIFICACIONES',
        CLEAR_ALL: 'Borrar todo',
        EXPAND: 'Desplegar',
        COLLAPSE: 'Contraer',
        NO_NOTIFICATIONS: 'Sin notificaciones pendientes',
        MORE_NOTIFS: '+%d notificaciones más... (Toca para desplegar)',
        WIDGETS: 'WIDGETS',
        TODAY: 'HOY',
        NO_EVENTS: 'Sin eventos hoy',
        SCHEDULED: 'Evento programado',
        TASKS: 'Tareas',
        ALL_DONE: 'Todo al día hoy',
        NO_TASKS: 'Sin tareas pendientes',
        PERFORMANCE: 'Rendimiento Pulsar',
        OPTIMAL: 'SISTEMA ÓPTIMO',
        CPU: 'CPU',
        MEMORY: 'MEMORIA',
        UPTIME: 'TIEMPO ACTIVO',
        FREE: 'Libre',
        NOW: 'Ahora',
        UPDATED: 'Actualizado',
        MUSIC: 'Música',
        NO_MEDIA: 'Sin reproducción',
        BATTERY: 'Batería',
        CHARGING: 'Cargando',
        WORLD_CLOCK: 'Reloj mundial',
        SAME_TIME: 'Misma hora',
        AHEAD: '+%dh',
        BEHIND: '-%dh',
        CLEAR_SKY: 'Despejado',
        FEW_CLOUDS: 'Poco nuboso',
        CLOUDY: 'Nublado',
        RAIN: 'Lluvia',
        SNOW: 'Nieve',
        THUNDERSTORM: 'Tormenta',
        FOG: 'Niebla',
        WEATHER: 'Clima',
        PRECIPITATION: 'Precipitación',
        WIND: 'Viento',
        NONE_FOR_10D: 'Ninguna en 10d',
        EDIT_WIDGETS: 'Editar widgets',
        DONE: 'Listo',
        CLOCK: 'Reloj',
        PANEL_10DAY: 'Previsión de 10 días',
        PANEL_NO_DATA: 'Sin datos de previsión',
        PANEL_SOON: 'Panel en camino',
        PANEL_OPEN_CALENDAR: 'Abrir Calendario',
        PANEL_CALENDAR: 'Calendario',
        PANEL_ALLDAY: 'Todo el día',
        PANEL_OPEN_TASKS: 'Abrir Recordatorios',
        PANEL_POWER_SETTINGS: 'Ajustes de energía',
        PANEL_LOAD: 'Carga media',
        PANEL_DISCHARGING: 'Descargando',
        PANEL_ON_POWER: 'Conectado a la red',
        PANEL_OPEN_CLOCKS: 'Abrir Relojes',
        PANEL_OPEN_MONITOR: 'Abrir Monitor',
        PANEL_PREVIOUS: 'Anterior',
        PANEL_NEXT: 'Siguiente',
        PANEL_PLAY: 'Reproducir',
        PANEL_PAUSE: 'Pausa',
        PANEL_SHUFFLE: 'Aleatorio',
        PANEL_REPEAT: 'Repetir',
        CAL_DAYS: ['D', 'L', 'M', 'X', 'J', 'V', 'S'],
    },
    en: {
        NOTIFICATIONS: 'NOTIFICATIONS',
        CLEAR_ALL: 'Clear All',
        EXPAND: 'Expand',
        COLLAPSE: 'Collapse',
        NO_NOTIFICATIONS: 'No notifications',
        MORE_NOTIFS: '+%d more notifications... (Click to expand)',
        WIDGETS: 'WIDGETS',
        TODAY: 'TODAY',
        NO_EVENTS: 'No events today',
        SCHEDULED: 'Scheduled event',
        TASKS: 'Reminders',
        ALL_DONE: 'All clear today',
        NO_TASKS: 'No tasks scheduled',
        PERFORMANCE: 'Pulsar Performance',
        OPTIMAL: 'SYSTEM OPTIMAL',
        CPU: 'CPU',
        MEMORY: 'MEMORY',
        UPTIME: 'UPTIME',
        FREE: 'Free',
        NOW: 'Now',
        UPDATED: 'Updated',
        MUSIC: 'Music',
        NO_MEDIA: 'Not playing',
        BATTERY: 'Battery',
        CHARGING: 'Charging',
        WORLD_CLOCK: 'World Clock',
        SAME_TIME: 'Same time',
        AHEAD: '+%dh',
        BEHIND: '-%dh',
        CLEAR_SKY: 'Clear',
        FEW_CLOUDS: 'Partly Cloudy',
        CLOUDY: 'Cloudy',
        RAIN: 'Rain',
        SNOW: 'Snow',
        THUNDERSTORM: 'Thunderstorm',
        FOG: 'Fog',
        WEATHER: 'Weather',
        PRECIPITATION: 'Precipitation',
        WIND: 'Wind',
        NONE_FOR_10D: 'None for 10d',
        EDIT_WIDGETS: 'Edit Widgets',
        DONE: 'Done',
        CLOCK: 'Clock',
        PANEL_10DAY: '10-Day Forecast',
        PANEL_NO_DATA: 'No forecast data',
        PANEL_SOON: 'Panel coming soon',
        PANEL_OPEN_CALENDAR: 'Open Calendar',
        PANEL_CALENDAR: 'Calendar',
        PANEL_ALLDAY: 'All day',
        PANEL_OPEN_TASKS: 'Open Reminders',
        PANEL_POWER_SETTINGS: 'Energy Settings',
        PANEL_LOAD: 'Load average',
        PANEL_DISCHARGING: 'On battery',
        PANEL_ON_POWER: 'On power',
        PANEL_OPEN_CLOCKS: 'Open Clocks',
        PANEL_OPEN_MONITOR: 'Open Monitor',
        PANEL_PREVIOUS: 'Previous',
        PANEL_NEXT: 'Next',
        PANEL_PLAY: 'Play',
        PANEL_PAUSE: 'Pause',
        PANEL_SHUFFLE: 'Shuffle',
        PANEL_REPEAT: 'Repeat',
        CAL_DAYS: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
    }
};

function getLocale() {
    const langs = GLib.get_language_names();
    for (const l of langs) {
        if (l.startsWith('es')) return 'es';
    }
    return 'en';
}

function t(key, ...args) {
    const loc = getLocale();
    const dict = STRINGS[loc] || STRINGS.en;
    let str = dict[key] || STRINGS.en[key] || key;
    if (args.length > 0 && typeof str === 'string') {
        for (const arg of args) {
            str = str.replace(/%[ds]/, String(arg));
        }
    }
    return str;
}

const CALENDAR_SERVER_XML = `
<node>
  <interface name="org.gnome.Shell.CalendarServer">
    <method name="SetTimeRange">
      <arg type="x" direction="in" name="since"/>
      <arg type="x" direction="in" name="until"/>
      <arg type="b" direction="in" name="force_reload"/>
    </method>
    <signal name="EventsAddedOrUpdated">
      <arg type="a(ssxxa{sv})" name="events"/>
    </signal>
    <signal name="EventsRemoved">
      <arg type="as" name="ids"/>
    </signal>
  </interface>
</node>`;

let ICON_DIR = '';

/* Liquid Glass clears the background of the widgets it recognises inside a
 * pod, and it puts back the style it had captured the first time it saw the
 * widget. A widget that already carries this exact string is left alone
 * entirely: that is how the Control Centre protects the album art, which
 * would otherwise snap back to the previous track at every colour resample.
 * The string has to match exactly. */
const LG_OVERRIDE = 'background-color: transparent !important;';

function symbol(name) {
    try {
        return Gio.icon_new_for_string(`${ICON_DIR}/${name}-symbolic.svg`);
    } catch (e) {
        return Gio.ThemedIcon.new_with_default_fallbacks('image-missing');
    }
}

function icon(name, cls = '', size = 16) {
    const props = {
        style_class: `mac-nc-icon ${cls}`,
        x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER,
        icon_size: size,
    };
    if (name.startsWith('nc:'))
        props.gicon = symbol(name.slice(3));
    else
        props.icon_name = name;
    return new St.Icon(props);
}

/* The animation timings are shared with the Control Centre: both read the same
 * file, so a change there moves the Notification Centre too. A missing file is
 * not an error — the values below are the ones the file ships with. */
const ANIM_FILE = GLib.build_filenamev([
    GLib.get_home_dir(), '.config', 'pulsar-cc', 'animazione.json',
]);

let ANIM = null;

function animazione() {
    if (ANIM)
        return ANIM;
    ANIM = {
        enabled: true,
        enterScale: 0.96,
        enterDuration: 240,
        enterSettle: 150,
        enterOvershoot: 1.02,
        enterRise: 4,
        popScale: 1.12,
        popDown: 110,
        popUp: 230,
    };
    try {
        const [ok, bytes] = GLib.file_get_contents(ANIM_FILE);
        if (ok) {
            const j = JSON.parse(new TextDecoder('utf-8').decode(bytes));
            if (j && typeof j === 'object')
                Object.assign(ANIM, j);
        }
    } catch (e) {
        /* the defaults are enough */
    }
    return ANIM;
}

/* Geometry probe.
 *
 * When /tmp/pulsar-nc-debug exists the drawer dumps its real geometry to the
 * journal every time it opens: the size of every pod, the corner radius its CSS
 * actually resolves to, and whether Liquid Glass will paint it (the
 * `quick-toggle` class). That is the only honest way to check the corners
 * without a working screenshot of an open popup — the screenshot portal closes
 * the menu before capturing it.
 *
 *     touch /tmp/pulsar-nc-debug      # on
 *     rm /tmp/pulsar-nc-debug         # off
 */
const DEBUG_FLAG = '/tmp/pulsar-nc-debug';
/* A second, separate flag: when it exists, opening the drawer makes the
 * extension walk through every widget panel in turn (see _provaPannelli). */
const DEBUG_PANELS = '/tmp/pulsar-nc-debug-pannelli';

function debugOn() {
    try {
        return GLib.file_test(DEBUG_FLAG, GLib.FileTest.EXISTS);
    } catch (e) {
        return false;
    }
}

function debug(msg) {
    if (debugOn())
        console.log(`pulsar-nc-dbg: ${msg}`);
}

/* Launches the first command that actually exists.
 *
 * `cmd` is either one command or a list of alternatives. A single string like
 * "gnome-calendar || xdg-open calendar:" does NOT work: Gio parses the string
 * into argv, so the shell operators are passed to the first program as
 * arguments and nothing is ever opened. Each alternative is therefore resolved
 * (and checked against PATH) explicitly. */
function launch(cmd) {
    for (const candidate of (Array.isArray(cmd) ? cmd : [cmd])) {
        try {
            const [ok, argv] = GLib.shell_parse_argv(candidate);
            if (!ok || argv.length === 0)
                continue;
            if (argv[0].includes('/')) {
                if (!GLib.file_test(argv[0], GLib.FileTest.IS_EXECUTABLE))
                    continue;
            } else if (!GLib.find_program_in_path(argv[0])) {
                continue;
            }
            Gio.AppInfo.create_from_commandline(candidate, null,
                Gio.AppInfoCreateFlags.NONE).launch([], null);
            return;
        } catch (e) {
            console.warn(`macos-nc: failed to launch ${candidate}: ${e}`);
        }
    }
}

function later(ms, fn) {
    return GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        try {
            fn();
        } catch (e) {}
        return GLib.SOURCE_REMOVE;
    });
}

/* Pick the player that is actually doing something.
 *
 * More than one MPRIS name is often on the bus (a browser, a stopped player,
 * a tray icon): taking the first one in ListNames order made the widget show an
 * empty card while another player was playing. Each candidate is asked for its
 * status and metadata, and the one that is playing wins, then the paused ones,
 * then the ones that at least have a track. */
function findPlayer(cb) {
    try {
        Gio.DBus.session.call('org.freedesktop.DBus', '/org/freedesktop/DBus',
            'org.freedesktop.DBus', 'ListNames', null, GLib.VariantType.new('(as)'),
            NONE, -1, null, (c, r) => {
                let names = [];
                try {
                    names = c.call_finish(r).deepUnpack()[0]
                        .filter(n => n.startsWith(MPRIS_PREFIX));
                } catch (e) {
                    cb(null);
                    return;
                }
                if (!names.length) {
                    cb(null);
                    return;
                }
                let migliore = null;
                let migliorPunteggio = -1;
                let rimasti = names.length;
                for (const nome of names) {
                    Gio.DBus.session.call(nome, MPRIS_PATH,
                        'org.freedesktop.DBus.Properties', 'GetAll',
                        GLib.Variant.new('(s)', [PLAYER_IFACE]),
                        GLib.VariantType.new('(a{sv})'), NONE, -1, null, (cc, rr) => {
                            let punteggio = -1;
                            try {
                                const props = cc.call_finish(rr).deepUnpack()[0];
                                const stato = props['PlaybackStatus']?.deepUnpack();
                                const meta = props['Metadata']?.deepUnpack() ?? {};
                                const titolo = meta['xesam:title']?.deepUnpack();
                                punteggio = 0;
                                if (stato === 'Playing')
                                    punteggio += 4;
                                else if (stato === 'Paused')
                                    punteggio += 2;
                                if (titolo)
                                    punteggio += 1;
                            } catch (e) {}
                            if (punteggio > migliorPunteggio) {
                                migliorPunteggio = punteggio;
                                migliore = nome;
                            }
                            rimasti -= 1;
                            if (rimasti === 0)
                                cb(migliore);
                        });
                }
            });
    } catch (e) {
        cb(null);
    }
}

/* Public API used by extension.js: one instance, created on enable.
 * `h.path` is the folder the extension is loaded from (used to find icons/). */
export function crea(h) {
    return new MacOSNotificationCenter(h);
}

class MacOSNotificationCenter {
    constructor(h) {
        this._h = h;
        this._path = h.path;
    }

    /* Banner placement: macOS drops notification banners in the top-right
     * corner, GNOME centres them.
     *
     * Measured on this build (dump behind /tmp/pulsar-nc-debug):
     *   tray   full monitor width, below the panel
     *   bin    `_bannerBin`, x_expand=true, x_align=CENTER -- but the tray's
     *          BinLayout ignores that alignment and lays the bin out at x=0
     *          the moment it stops expanding, so aligning the BIN cannot work.
     *   banner FILL + x_expand=true, so it stretches over the whole bin and
     *          only the theme's `width: 34em` keeps it narrow, which St
     *          centres inside the allocation.
     * So the bin is restored to exactly what the shell built and the banner
     * itself is pinned to the right edge. The banner is a fresh actor for
     * every notification, hence the `notify::visible` hook. */
    _placeBanner() {
        const mt = Main.messageTray;
        const bin = mt?._bannerBin;
        if (!bin)
            return;
        bin.x_expand = true;
        bin.set_x_align(Clutter.ActorAlign.CENTER);

        const id = mt.connect('notify::visible', () => {
            if (!mt.visible || !mt._banner)
                return;
            const ban = mt._banner;
            const aid = ban.connect('notify::allocation',
                () => this._offsetBanner());
            this._ids.push([ban, aid]);
            this._offsetBanner();
            if (debugOn()) {
                GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
                    this._dumpBanner('shown+400ms');
                    return GLib.SOURCE_REMOVE;
                });
            }
        });
        this._ids.push([mt, id]);
        if (debugOn())
            this._dumpBanner('enable');
    }

    /* The banner is centred by St, not by an alignment property: the theme
     * gives `.notification-banner` a fixed `width: 34em` and St centres a
     * fixed-width box inside whatever allocation it gets, so x_align on the
     * bin and on the banner both do nothing (measured). A transform is not
     * part of layout, so it moves the banner without touching the hover
     * region, the click targets or the slide-in animation. Re-applied on
     * every allocation because the banner is a new actor per notification
     * and its width is not known until it has been laid out. */
    _offsetBanner() {
        const mt = Main.messageTray;
        const ban = mt?._banner;
        if (!ban)
            return;
        const trayW = mt.width;
        const banW = ban.width;
        if (!trayW || !banW)
            return;
        const gap = 12;
        const centredLeft = (trayW - banW) / 2;
        const wantedLeft = trayW - banW - gap;
        ban.translation_x = Math.round(wantedLeft - centredLeft);
    }

    _dumpBanner(tag) {
        try {
            const mt = Main.messageTray;
            const bin = mt?._bannerBin;
            const ban = mt?._banner;
            const p = a => a ? `${a.get_transformed_position().join(',')} ${a.width}x${a.height}` : 'none';
            const al = a => a ? `align=${a.x_align}/${a.y_align} exp=${a.x_expand}/${a.y_expand}` : 'none';
            GLib.file_set_contents('/tmp/pulsar-nc-banner.txt', [
                `tag    ${tag}`,
                `tray   ${p(mt)}`,
                `bin    ${p(bin)} ${al(bin)}`,
                `banner ${p(ban)} ${al(ban)} tx=${ban?.translation_x}`,
            ].join('\n') + '\n');
        } catch (e) {
        }
    }

    enable() {
        ICON_DIR = `${this._path}/icons`;
        this._dateMenu = Main.panel.statusArea.dateMenu;
        this._ids = [];
        this._subs = [];
        this._removed = [];
        this._cards = [];
        this._notifTrayConns = [];
        this._notifSrcConns = [];
        this._pollId = 0;
        this._weatherPollId = 0;
        this._soupSession = new Soup.Session();
        this._soupSession.timeout = 10;
        this._weatherData = null;
        this._mprisPlayer = null;
        this._mprisPlaying = false;
        this._mprisSeekTime = 0;
        this._notifsExpanded = false;
        this._calendarEvents = [];
        this._calendarProxy = null;
        this._lastCpuTotal = 0;
        this._lastCpuIdle = 0;
        /* What the Performance and Battery panels read (see _refreshBatteryAndSystem). */
        this._sys = {cpu: 0, memFree: 0, memTotal: 0, uptime: '', load: ''};
        this._batteryDevices = [];
        this._mprisTitle = null;
        this._mprisArtist = null;
        this._mprisArtUrl = '';
        /* Track progress, kept as the reading plus the moment it was taken:
         * the panel draws a bar that has to move every second while the poll
         * below only asks MPRIS every 1.5, so it extrapolates from here. */
        this._mprisLength = 0;
        this._mprisPosition = 0;
        this._mprisPosTime = 0;
        this._mprisShuffle = false;
        this._mprisLoop = 'None';
        this._dead = false;
        this._startupRefreshPending = true;

        try {
            this._ifaceSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        } catch (e) {
            this._ifaceSettings = null;
        }

        this._applyTransparentContainer(true);
        this._placeBanner();
        this._initCalendarProxy();
        const uiStartedAt = debugOn() ? GLib.get_monotonic_time() : 0;
        this._buildUI();
        if (uiStartedAt)
            debug(`startup build UI: ${((GLib.get_monotonic_time() - uiStartedAt) / 1000).toFixed(2)}ms`);

        this._pan = null;
        this._loadPannelli();

        this._removed = [];
        if (this._dateMenu?.menu?.box) {
            const box = this._dateMenu.menu.box;
            const kids = box.get_children();
            kids.forEach((child, i) => {
                if (child === this._root)
                    return;
                let cname = '';
                try { cname = (child.get_name && child.get_name()) || child.name || ''; } catch (e) {}
                let cctor = '';
                try { cctor = (child.constructor && child.constructor.name) || ''; } catch (e) {}
                if (cname === 'liquid-glass-toggle-host' || cctor === 'LayoutOpaqueActor')
                    return;
                this._removed.push([child, i]);
                box.remove_child(child);
            });
            if (this._root.get_parent() !== box)
                box.add_child(this._root);
        }

        try {
            if (this._dateMenu?.menu?._boxPointer) {
                this._dateMenu.menu._boxPointer.setSourceAlignment(0.92);
            }
        } catch (e) {}

        if (this._dateMenu?.menu) {
            this._ids.push([this._dateMenu.menu, this._dateMenu.menu.connect('open-state-changed', (_m, open) => {
                this._logClick(`open-state-changed ${open}`);
                if (open) {
                    this._applyTransparentContainer(true);
                    this._applyResponsiveScale();
                    if (this._dateMenu?.menu?._boxPointer?._border) {
                        this._dateMenu.menu._boxPointer._border.visible = false;
                    }
                    this._animateDrawer(true);
                    this._probeAnim('open');
                    /* liquid-glass paints the backdrop from a stage copy that can be
                     * one frame old (and it is reused whenever the redraw
                     * clip does not cover the glass rect). A drawer opened right
                     * after a window/workspace switch could then show plain
                     * desktop while its grab is alive — clicks and the
                     * three-finger swipe swallowed with nothing visible to
                     * explain it. Force a few full repaints instead. */
                    const nudge = () => {
                        try {
                            global.stage.queue_redraw();
                        } catch (e) {}
                        try {
                            Main.layoutManager.uiGroup.queue_redraw();
                        } catch (e) {}
                    };
                    nudge();
                    later(16, nudge);
                    later(140, nudge);
                    this._queryTodayEvents();
                    this._refresh();
                    this._refreshNotifications();
                    this._updateLiquidGlass();
                    later(700, () => this._dumpGeometry());
                    this._startPolling();
                    /* Safety net: the opening animation starts at opacity 0. If
                     * it is ever interrupted (a second open, a close landing in
                     * the same frame) the popup would hold its grab while being
                     * invisible — clicks and the three-finger workspace swipe
                     * then go nowhere and it reads as "the panel is closed but
                     * the area is blocked". Forcing the final values after the
                     * animation makes that state impossible. */
                    later(520, () => this._settleOpen());
                } else {
                    this._stopPolling();
                    /* Leave the drawer in its normal state: a panel left open
                     * would be rebuilt on the next open with stale data. */
                    try {
                        this._pan?.azzera();
                    } catch (e) {}
                    /* A sheet left open would greet the next open with the
                     * gallery instead of the widgets. */
                    try {
                        this._toggleGallery(false);
                    } catch (e) {}
                    this._animateDrawer(false);
                    this._probeAnim('close');
                    /* Then make sure the popup really is gone: a boxpointer left
                     * mapped at opacity 0 by an interrupted close is invisible
                     * and eats every click and swipe over its rectangle. */
                    later(600, () => this._healPopup());
                }
            })]);
        }

        if (Main.layoutManager) {
            this._ids.push([Main.layoutManager, Main.layoutManager.connect('monitors-changed', () => this._applyResponsiveScale())]);
        }

        this._subs = [
            Gio.DBus.session.signal_subscribe(null, 'org.freedesktop.DBus.Properties',
                'PropertiesChanged', MPRIS_PATH, null, Gio.DBusSignalFlags.NONE,
                () => this._refreshMedia()),
            Gio.DBus.session.signal_subscribe('org.freedesktop.DBus', 'org.freedesktop.DBus',
                'NameOwnerChanged', null, null, Gio.DBusSignalFlags.NONE,
                () => later(200, () => this._refreshMedia())),
        ];

        this._fetchWeather();
        this._weatherPollId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 900, () => {
            this._fetchWeather();
            return GLib.SOURCE_CONTINUE;
        });

        this._refresh();
        this._updateLiquidGlass();
        this._startPanelTrigger();
        /* Every menu that opens from the bar comes up glazed, including the ones
         * liquid-glass's own scan never sees. */
        this._installMenuGlassAll();
        /* Closing the Control Center leaves its glass painted on screen for about
         * a second: the menu is already unmapped (no actor at that spot 150 ms
         * after close), so what stays is stale pixels the compositor has not
         * repainted. Nothing in the actor tree owns it, so queue redraws of the
         * stage over the second after the close — that repaints the region and
         * the empty rectangle disappears. */
        try {
            const qs = Main.panel.statusArea.quickSettings?.menu;
            if (qs) {
                this._qsCloseId = qs.connect('open-state-changed', (_m, open) => {
                    if (open)
                        return;
                    for (const t of [0, 50, 120, 250, 500, 900, 1300]) {
                        later(t, () => {
                            try {
                                Main.layoutManager.uiGroup.queue_redraw();
                            } catch (e) {}
                            try {
                                global.stage.queue_redraw();
                            } catch (e) {}
                            /* A redraw alone does not always clear it: the glass
                             * is composited by an off-screen effect, so the layer
                             * has to be recomposited. A 1/255 opacity step is
                             * invisible but forces exactly that. */
                            try {
                                Main.layoutManager.uiGroup.opacity = 254;
                            } catch (e) {}
                            later(30, () => {
                                try {
                                    Main.layoutManager.uiGroup.opacity = 255;
                                } catch (e) {}
                            });
                        });
                    }
                });
            }
        } catch (e) {}

        /* liquid-glass detects panel menus with a scan that can run before a
         * third-party bar extension has built its buttons — the popups then stay
         * flat until something forces a rescan. Flipping the switch off and on
         * re-runs it, so a login can no longer leave the bar half glazed. */
        later(1500, () => {
            try {
                const s = Main.extensionManager?.lookup?.('liquid-glass@thinkingcoding1231.gmail.com')
                    ?.stateObj?.getSettings?.();
                if (!s)
                    return;
                s.set_boolean('enable-extra-menu-glass', false);
                later(250, () => {
                    try {
                        s.set_boolean('enable-extra-menu-glass', true);
                    } catch (e) {}
                });
            } catch (e) {}
        });
        /* A boxpointer left invisible-but-mapped by an earlier session is
         * exactly the "area is blocked" rectangle: clear it on load. */
        this._healPopup();
        later(1200, () => this._healPopup());
        /* Diagnostics for "the clock click does nothing": a press that never
         * arrives, a click that never reaches the menu, and the popup's own
         * open/close each land in /tmp/pulsar-nc-click.txt. */
        try {
            const btn = Main.panel.statusArea.dateMenu;
            if (btn) {
                this._ids.push([btn, btn.connect('button-press-event', () => {
                    let xy = '';
                    try {
                        const [px, py] = global.get_pointer();
                        xy = ` at ${px},${py}`;
                    } catch (e) {}
                    this._logClick(`press${xy}`);
                    return Clutter.EVENT_PROPAGATE;
                })]);
            }
        } catch (e) {}
        later(1500, () => this._dumpBuild());
    }

    /* The drawer's open/close motion, macOS style: the whole popup slides in
     * from the right screen edge and slides back out on close.
     *
     * Driven by a frame ticker rather than Clutter.ease(): a transition on
     * menu.box does not run on the way out (measured with _probeAnim — the
     * translation is already at its target on the first 16 ms sample, so the
     * drawer used to just vanish), while a ticker always moves.
     *
     * Only menu.box is touched. Never remove_all_transitions() on
     * menu.actor / menu._boxPointer: GNOME hides the boxpointer inside the
     * completion callback of its own close animation, and killing that leaves
     * it mapped at opacity 0 — invisible, and eating every click. */
    _animateDrawer(open) {
        const box = this._dateMenu?.menu?.box;
        if (!box)
            return;
        if (this._animTick) {
            try { GLib.source_remove(this._animTick); } catch (e) {}
            this._animTick = 0;
        }
        try { box.remove_all_transitions(); } catch (e) {}
        /* The close has to finish inside GNOME's own boxpointer close
         * animation (~200 ms) or the popup gets hidden mid-slide. */
        const dur = open ? 300 : 180;
        /* Travel: the drawer is flush with the right screen edge, so sliding
         * in from that edge reads as the macOS Notification Center. */
        const off = 96;
        const t0 = GLib.get_monotonic_time();
        const tick = () => {
            if (this._dead) {
                this._animTick = 0;
                return GLib.SOURCE_REMOVE;
            }
            const el = (GLib.get_monotonic_time() - t0) / 1000;
            const t = Math.min(1, el / dur);
            /* open: ease-out-quint (fast, then settles); close: ease-in
             * (leaves slowly, then snaps away). */
            const p = open ? 1 - Math.pow(1 - t, 3) : t * t * t;
            try {
                /* The property, NOT set_translation(x, y): on this build that
                 * method requires THREE arguments and a two-argument call
                 * throws a TypeError which a try/catch swallows — that is
                 * exactly why the drawer never actually slid before. */
                box.translation_x = Math.round(off * (open ? 1 - p : p));
                box.opacity = Math.round(255 * (open ? p : 1 - p));
            } catch (e) {}
            if (t >= 1) {
                this._animTick = 0;
                try {
                    box.translation_x = 0;
                    box.opacity = 255;
                } catch (e) {}
                return GLib.SOURCE_REMOVE;
            }
            return GLib.SOURCE_CONTINUE;
        };
        tick();
        this._animTick = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, tick);
    }

    /* Flag-gated sampler for the open/close animation: records the box's
     * translation, opacity and scale plus the clock pod's absolute position
     * every 40 ms. Screenshots cannot show a 400 ms transition, and console.log
     * never reaches the journal on GNOME 50, so this is the only way to see
     * what actually happens between the two end states. */
    _probeAnim(tag) {
        if (!debugOn())
            return;
        const out = [];
        const t0 = GLib.get_monotonic_time();
        let n = 0;
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
            try {
                const menu = this._dateMenu?.menu;
                const box = menu?.box;
                const card = this._clockCard;
                const [cx, cy] = card ? card.get_transformed_position() : [0, 0];
                out.push(`${Math.round((GLib.get_monotonic_time() - t0) / 1000)}ms ` +
                    `tx=${box ? Math.round(box.translation_x) : '?'} ` +
                    `op=${box ? box.opacity : '?'} ` +
                    `sc=${box ? box.scale_x.toFixed(3) : '?'} ` +
                    `open=${menu?.isOpen} ` +
                    `card=${Math.round(cx)},${Math.round(cy)}`);
            } catch (e) {
                out.push(`err ${e}`);
            }
            if (++n < 45)
                return GLib.SOURCE_CONTINUE;
            try {
                GLib.file_set_contents('/tmp/pulsar-nc-anim.txt', `${tag}\n${out.join('\n')}\n`);
            } catch (e) {}
            return GLib.SOURCE_REMOVE;
        });
    }

    /* Written, not logged: console.log does not reach the journal on GNOME 50,
     * and the devkit shell's stdout is the only other channel. Gated on the
     * debug flag, so a normal login never touches the disk. This is how the new
     * widget layout is proven to have been built, and how big each pod came
     * out, without a screenshot. */
    _dumpBuild() {
        if (!debugOn())
            return;
        try {
            const size = a => {
                try {
                    const [w, h] = a.get_transformed_size();
                    return `${Math.round(w)}x${Math.round(h)}`;
                } catch (e) {
                    return '?';
                }
            };
            const lines = [`sidebar ${size(this._root)}`];
            const nat = a => {
                try {
                    const [, h] = a.get_preferred_height(-1);
                    return Math.round(h);
                } catch (e) {
                    return '?';
                }
            };
            lines.push(`scroll ${size(this._scroll)} content ${size(this._scroll?.get_child())}`);
            lines.push(`wbox ${size(this._widgetsBox)} nat=${nat(this._widgetsBox)}`);
            lines.push(`grid ${size(this._grid)} nat=${nat(this._grid)} visible=${this._grid?.visible}`);
            for (const card of this._cards ?? [])
                lines.push(`card ${card.get_style_class_name()} ${size(card)} nat=${nat(card)} visible=${card.visible} kids=${card.get_n_children()}`);
            lines.push(`gallery ${size(this._gallery)} visible=${this._gallery.visible}`);
            lines.push(`pill ${size(this._editPill)} nat=${nat(this._editPill)}`);
            lines.push(`clock ${size(this._clockFace)} nat=${nat(this._clockFace)}`);
            lines.push(`wm city=${this._wmCity?.text} temp=${this._wmTemp?.text} hi=${this._wmHi?.text} lo=${this._wmLo?.text} precip=${this._wmPrecip?.text} wind=${this._wmWind?.text}`);
            lines.push(`cal ${this._calWeekday?.text} ${this._calBigDay?.text} ${this._calMonthHeader?.text} rows=${this._calGrid?.get_n_children()}`);
            try {
                const walk = (a, d) => {
                    if (!a || d > 4)
                        return;
                    let cls = '';
                    try {
                        cls = a.get_style_class_name ? a.get_style_class_name() : '';
                    } catch (e) {}
                    lines.push(`  ${' '.repeat(d)}cal-tree ${a.constructor?.name} [${cls}] nat=${nat(a)}`);
                    try {
                        for (const c of a.get_children())
                            walk(c, d + 1);
                    } catch (e) {}
                };
                walk(this._calendarCard, 0);
            } catch (e) {
                lines.push(`cal-tree failed ${e}`);
            }
            lines.push(`wcard ${size(this._weatherCard)} nat=${nat(this._weatherCard)} hourly=${this._forecastRow?.get_n_children()} daily=${this._dailyBox?.get_n_children()}`);
            lines.push(`pods ${JSON.stringify(this._podState)}`);
            try {
                const menu = this._dateMenu?.menu;
                const pos = a => {
                    const [x, y] = a.get_transformed_position();
                    const [w, h] = a.get_transformed_size();
                    return `${Math.round(x)},${Math.round(y)} ${Math.round(w)}x${Math.round(h)}`;
                };
                lines.push(`menu actor ${pos(menu.actor)} box ${pos(menu.box)}`);
                lines.push(`root at ${pos(this._root)}`);
                try {
                    const m = Main.layoutManager.primaryMonitor;
                    lines.push(`monitor ${m.width}x${m.height} scale=${St.ThemeContext.get_for_stage(global.stage).scale_factor}`);
                } catch (e) {}
                lines.push(`geom scroll ${pos(this._scroll)} content ${pos(this._scroll?.get_child())}`);
                lines.push(`geom wbox ${pos(this._widgetsBox)} grid ${pos(this._grid)}`);
                for (const card of this._cards ?? [])
                    lines.push(`geom card ${pos(card)} ${card.get_style_class_name().split(' ').pop()}`);
                for (const c of this._grid?.get_children() ?? [])
                    lines.push(`geom gridchild ${pos(c)}`);
            } catch (e) {
                lines.push(`menu geom failed ${e}`);
            }
            if (this._galleryLog)
                lines.push(`galleryLog ${this._galleryLog}`);
            GLib.file_set_contents('/tmp/pulsar-nc-build.txt', `${lines.join('\n')}\n`);
        } catch (e) {}
    }

    /* Called shortly after every open: whatever the opening animation did, the
     * popup ends fully opaque, untransformed and unscaled. This is what keeps a
     * half-finished animation from leaving an invisible popup holding the grab
     * (invisible popup = clicks and workspace swipes swallowed with nothing on
     * screen to explain it). */
    _settleOpen() {
        try {
            const menu = this._dateMenu?.menu;
            if (!menu || !menu.isOpen)
                return;
            if (menu.box) {
                try {
                    menu.box.remove_all_transitions();
                    menu.box.translation_x = 0;
                    menu.box.translation_y = 0;
                    menu.box.opacity = 255;
                } catch (e) {}
            }
            /* The boxpointer only ever gets its opacity put back — its own
             * close animation owns the hide, so its transitions stay. */
            try {
                if (menu._boxPointer && menu._boxPointer.opacity !== 255)
                    menu._boxPointer.opacity = 255;
            } catch (e) {}
        } catch (e) {}
    }

    /* GNOME hides the boxpointer inside the completion callback of its own close
     * animation. Anything that removes that animation's transitions kills the
     * callback, and the boxpointer then stays mapped at opacity 0 — invisible,
     * but still the topmost reactive actor over the drawer's rectangle, so every
     * click and every three-finger swipe there goes to it. Measured live:
     * `BoxPointer[liquid-glass-transparent mac-nc-datemenu] vis=true mapped=true
     * react=true op=0 rect=1110,30 386x628` with `menu.isOpen=false`. This puts
     * it back; it runs at enable and 600 ms after every close. */
    _healPopup() {
        try {
            const menu = this._dateMenu?.menu;
            const bp = menu?._boxPointer;
            if (!menu || !bp || menu.isOpen)
                return;
            if (bp.visible) {
                try {
                    bp.remove_all_transitions();
                } catch (e) {}
                bp.visible = false;
            }
            try {
                bp.opacity = 255;
                bp.translation_x = 0;
                bp.translation_y = 0;
                bp.set_scale(1, 1);
            } catch (e) {}
            try {
                if (menu.box) {
                    menu.box.opacity = 255;
                    menu.box.translation_x = 0;
                    menu.box.translation_y = 0;
                }
            } catch (e) {}
        } catch (e) {}
    }

    /* A grid scan of the drawer's former region: every point's topmost REACTIVE
     * actor. If any shell actor (anything that is not the window group or the
     * desktop background) shows up there while the popup is closed, that is the
     * thing eating the clicks. */
    _scanInput() {
        const out = [];
        try {
            const menu = this._dateMenu?.menu;
            let active = null;
            try {
                active = Main.panel?.menuManager?._activeMenu?.sourceActor;
            } catch (e) {}
            out.push(`menu isOpen=${menu?.isOpen} modalCount=${Main.modalCount} activeMenu=${active ? 'yes' : 'none'}`);
            try {
                const [px, py] = global.get_pointer();
                out.push(`pointer ${px},${py}`);
            } catch (e) {}
            const hits = new Map();
            for (let x = 1000; x <= 1439; x += 20) {
                for (let y = 40; y <= 720; y += 20) {
                    let a = null;
                    try {
                        a = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
                    } catch (e) {
                        continue;
                    }
                    if (!a)
                        continue;
                    let cls = '';
                    try {
                        cls = a.get_style_class_name ? a.get_style_class_name() : '';
                    } catch (e) {}
                    const key = `${a.constructor?.name}[${cls}]`;
                    if (!hits.has(key)) {
                        let pos = null;
                        let size = null;
                        try {
                            pos = a.get_transformed_position();
                            size = a.get_transformed_size();
                        } catch (e) {}
                        hits.set(key, {
                            first: `${x},${y}`,
                            rect: pos && size ? `${Math.round(pos[0])},${Math.round(pos[1])} ${Math.round(size[0])}x${Math.round(size[1])}` : '?',
                            count: 0,
                            sample: null,
                        });
                    }
                    const h = hits.get(key);
                    h.count++;
                    if (!h.sample) {
                        try {
                            h.sample = `vis=${a.visible} mapped=${a.mapped} react=${a.reactive} op=${a.opacity}`;
                        } catch (e) {}
                    }
                }
            }
            out.push(`--- ${hits.size} distinct actors under the pointer`);
            for (const [key, h] of hits)
                out.push(`${key} n=${h.count} first=${h.first} ${h.sample} rect=${h.rect}`);
        } catch (e) {
            out.push(`scan failed ${e}`);
        }
        try {
            GLib.file_set_contents('/tmp/pulsar-nc-scan.txt', `${out.join('\n')}\n`);
        } catch (e) {}
    }

    /* Which actor answers the pointer where the drawer was, once it is closed.
     * `get_actor_at_pos` is the shell's own answer to "what is under the
     * mouse", so a name here is the actor that would swallow the click. */
    _dumpInput() {
        const out = [];
        try {
            const menu = this._dateMenu?.menu;
            const st = a => {
                try {
                    return `vis=${a.visible} mapped=${a.mapped} react=${a.reactive} op=${a.opacity}`;
                } catch (e) {
                    return '?';
                }
            };
            out.push(`menu isOpen=${menu?.isOpen} modalCount=${Main.modalCount} actor ${st(menu?.actor)} box ${st(menu?.box)}`);
            out.push(`root ${st(this._root)} gallery=${this._gallery?.visible} grid=${this._grid?.visible}`);
            /* Is the content still inside the menu the clock actually toggles?
             * An extension that swaps dateMenu.menu (menu-set) leaves our root
             * in a menu nobody opens: the click then toggles an empty popup. */
            try {
                const live = Main.panel.statusArea.dateMenu?.menu;
                let chain = [];
                let a = this._root;
                let g = 0;
                while (a && g++ < 8) {
                    let cls = '';
                    try {
                        cls = a.get_style_class_name ? a.get_style_class_name() : '';
                    } catch (e) {}
                    chain.push(`${a.constructor?.name}[${cls}]`);
                    a = a.get_parent();
                }
                out.push(`live menu same=${live === menu} rootInLiveBox=${live?.box ? chain.length > 0 : false}`);
                out.push(`root chain: ${chain.join(' < ')}`);
            } catch (e) {
                out.push(`chain failed ${e}`);
            }
        } catch (e) {
            out.push(`state failed ${e}`);
        }
        try {
            const mon = Main.layoutManager.primaryMonitor;
            const points = [
                [mon.width - 200, 120],
                [mon.width - 100, 300],
                [mon.width - 40, 600],
            ];
            for (const [x, y] of points) {
                out.push(`--- pick ${x},${y}`);
                for (const mode of [Clutter.PickMode.REACTIVE, Clutter.PickMode.ALL]) {
                    let a = null;
                    try {
                        a = global.stage.get_actor_at_pos(mode, x, y);
                    } catch (e) {
                        out.push(`  pick failed: ${e}`);
                        continue;
                    }
                    const chain = [];
                    let guard = 0;
                    while (a && guard++ < 14) {
                        let cls = '';
                        try {
                            cls = a.get_style_class_name ? a.get_style_class_name() : '';
                        } catch (e) {}
                        let extra = '';
                        try {
                            extra = ` vis=${a.visible} mapped=${a.mapped} react=${a.reactive} op=${a.opacity}`;
                        } catch (e) {}
                        chain.push(`${a.constructor?.name}[${cls}]${extra}`);
                        try {
                            a = a.get_parent();
                        } catch (e) {
                            a = null;
                        }
                    }
                    out.push(`  ${mode === Clutter.PickMode.ALL ? 'ALL' : 'REACTIVE'}: ${chain.join(' < ')}`);
                }
            }
        } catch (e) {
            out.push(`failed ${e}`);
        }
        try {
            /* Every reactive actor in the shell's UI layer whose rect covers the
             * drawer's former area, mapped or not: an invisible one that is
             * still mapped is exactly the thing that eats clicks and swipes. */
            const x0 = 1046, y0 = 47, x1 = 1440, y1 = 700;
            const found = [];
            const walk = (a, d) => {
                if (!a || d > 4)
                    return;
                let pos = null;
                let size = null;
                try {
                    pos = a.get_transformed_position();
                    size = a.get_transformed_size();
                } catch (e) {}
                let cls = '';
                try {
                    cls = a.get_style_class_name ? a.get_style_class_name() : '';
                } catch (e) {}
                let info = null;
                try {
                    info = `vis=${a.visible} mapped=${a.mapped} react=${a.reactive} op=${a.opacity}`;
                } catch (e) {}
                if (pos && size && size[0] > 0 && size[1] > 0 &&
                    pos[0] < x1 && pos[0] + size[0] > x0 && pos[1] < y1 && pos[1] + size[1] > y0) {
                    found.push(`${' '.repeat(d)}${a.constructor?.name}[${cls}] ${info} at ${Math.round(pos[0])},${Math.round(pos[1])} ${Math.round(size[0])}x${Math.round(size[1])}`);
                }
                let kids = [];
                try {
                    kids = a.get_children();
                } catch (e) {}
                for (const k of kids)
                    walk(k, d + 1);
            };
            walk(Main.layoutManager.uiGroup, 0);
            out.push(`--- uiGroup actors over the drawer area (${found.length})`);
            for (const line of found.slice(0, 40))
                out.push(line);
        } catch (e) {
            out.push(`walk failed ${e}`);
        }
        try {
            GLib.file_set_contents('/tmp/pulsar-nc-input.txt', `${out.join('\n')}\n`);
        } catch (e) {}
    }

    /* Every press that reaches the clock, every click it reports, and every
     * open/close of the drawer — one line each, so a click that does nothing
     * can be told apart from a click that never arrives. */
    _logClick(what) {
        /* Gated on the debug flag: a normal login must not write a file on
         * every open and close. */
        if (!debugOn())
            return;
        try {
            const menu = this._dateMenu?.menu;
            const line = `${new Date().toISOString()} ${what} isOpen=${menu?.isOpen} modal=${Main.modalCount}\n`;
            const path = '/tmp/pulsar-nc-click.txt';
            let prev = '';
            try {
                const [ok, bytes] = GLib.file_get_contents(path);
                if (ok)
                    prev = new TextDecoder().decode(bytes);
            } catch (e) {}
            GLib.file_set_contents(path, prev + line);
        } catch (e) {}
    }

    /* liquid-glass's own panel manager only walks `statusArea` buttons, so a
     * menu opened from anywhere else never gets glass: the network submenu
     * nested inside astra-monitor's popup, the desktop menu, the app-menu
     * search. Hook PopupMenu.open and attach liquid-glass's own UIManager to
     * the ones it missed, so *every* menu that opens comes up glazed.
     *
     * UIManager is imported from liquid-glass's dist with a cache-buster: it is
     * the very class that paints the glazed popups, so the result is identical
     * to the menus liquid-glass handles itself, and nothing in its code is
     * patched. */
    _installMenuGlassAll() {
        if (this._glazeOrig)
            return;
        const self = this;
        this._glazedMenus = new Map();
        this._glazeOrig = PopupMenu.PopupMenu.prototype.open;
        PopupMenu.PopupMenu.prototype.open = function (...args) {
            try {
                self._glazeMenu(this);
            } catch (e) {}
            return self._glazeOrig.apply(this, args);
        };
        try {
            const file = GLib.build_filenamev([
                GLib.get_home_dir(), '.local/share/gnome-shell/extensions',
                'liquid-glass@thinkingcoding1231.gmail.com', 'dist', 'uiManager.js',
            ]);
            import(`${Gio.File.new_for_path(file).get_uri()}?v=${Date.now()}`)
                .then(mod => {
                    if (this._dead)
                        return;
                    this._UIManager = mod.UIManager;
                    debug('menu glass: UIManager loaded');
                })
                .catch(e => debug(`menu glass: UIManager load failed ${e}`));
        } catch (e) {}
    }

    _glazeMenu(menu) {
        if (!this._UIManager || !menu || !menu.box || !menu.actor || this._glazedMenus.has(menu))
            return;
        /* Already glazed by liquid-glass itself? Leave it alone. */
        let p = menu.box;
        let g = 0;
        while (p && g++ < 6) {
            if (p.has_style_class_name?.('liquid-glass-menu-root'))
                return;
            p = p.get_parent();
        }
        const sa = Main.panel.statusArea;
        /* The clock's drawer and the Control Center both have their own glass
         * managers. Attaching UIManager to the Quick Settings menu makes the CC
         * close itself ~700 ms after opening and leaves a modal grab behind
         * (measured), so it is left to macos-control-centre-lg. */
        if (menu === sa?.dateMenu?.menu || menu === sa?.quickSettings?.menu)
            return;
        try {
            if (menu.sourceActor instanceof St.Entry)
                return; /* a text-entry menu: glass behind a caret reads wrong */
        } catch (e) {}
        const ext = Main.extensionManager?.lookup?.('liquid-glass@thinkingcoding1231.gmail.com')?.stateObj;
        const settings = ext?.getSettings?.() ?? null;
        if (!settings || !ext?.path)
            return;
        let mgr = null;
        try {
            mgr = new this._UIManager(ext.path, settings, {log: m => debug(m)}, {menu},
                false, 'enable-extra-menu-glass', 'panel-menu',
                `menu:${menu.sourceActor?.constructor?.name ?? 'extra'}`, false);
            mgr.setup();
            this._glazedMenus.set(menu, mgr);
            debug(`menu glass: attached to ${menu.box.get_style_class_name?.() ?? 'menu'}`);
            this._glazeLog(`attached ${menu.box.get_style_class_name?.() ?? 'menu'}`);
        } catch (e) {
            try {
                mgr?.cleanup();
            } catch (e2) {}
            debug(`menu glass: attach failed (${e})`);
            this._glazeLog(`failed ${menu.box.get_style_class_name?.() ?? 'menu'} (${e})`);
        }
    }

    /* Debug-gated trace of the glaze hook: which menus it attached to and which
     * it skipped, so "this popup is still flat" can be answered from a file. */
    _glazeLog(msg) {
        if (!debugOn())
            return;
        try {
            const path = '/tmp/pulsar-nc-glaze.txt';
            let prev = '';
            try {
                const [ok, bytes] = GLib.file_get_contents(path);
                if (ok)
                    prev = new TextDecoder().decode(bytes);
            } catch (e) {}
            GLib.file_set_contents(path, `${prev}${new Date().toISOString()} ${msg}\n`);
        } catch (e) {}
    }

    _uninstallMenuGlassAll() {
        if (this._glazeOrig) {
            try {
                PopupMenu.PopupMenu.prototype.open = this._glazeOrig;
            } catch (e) {}
            this._glazeOrig = null;
        }
        for (const mgr of this._glazedMenus?.values() ?? []) {
            try {
                mgr.cleanup();
            } catch (e) {}
        }
        this._glazedMenus?.clear();
        this._UIManager = null;
    }

    /* A file trigger, so the drawer can be opened (and therefore photographed)
     * without a mouse: `printf open > ~/.cache/pulsar-nc-open` opens it,
     * `close` closes it, `gallery` opens it on the Edit Widgets sheet and
     * `edit-off` leaves the sheet. It is inert while the file is absent, so it
     * costs nothing at login — and it is the only way to judge a popup without
     * the user's hand. */
    _startPanelTrigger() {
        this._triggerPath = GLib.build_filenamev([GLib.get_home_dir(), '.cache', 'pulsar-nc-open']);
        this._triggerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            if (this._dead)
                return GLib.SOURCE_REMOVE;
            let wanted = null;
            try {
                const [ok, bytes] = GLib.file_get_contents(this._triggerPath);
                if (ok)
                    wanted = new TextDecoder().decode(bytes).trim();
            } catch (e) {}
            if (!wanted)
                return GLib.SOURCE_CONTINUE;
            try {
                Gio.File.new_for_path(this._triggerPath).delete(null);
            } catch (e) {}
            try {
                const menu = this._dateMenu?.menu;
                const report = msg => {
                    try {
                        GLib.file_set_contents('/tmp/pulsar-nc-trigger.txt',
                            `${new Date().toISOString()} ${msg}\n`);
                    } catch (e) {}
                };
                if (wanted === 'open') {
                    if (menu && !menu.isOpen) {
                        menu.open();
                        report(`open() called isOpen=${menu.isOpen} actor=${!!menu.actor} visible=${menu.actor?.visible}`);
                    } else {
                        report(`skipped: menu=${!!menu} isOpen=${menu?.isOpen}`);
                    }
                    later(1200, () => this._dumpBuild());
                } else if (wanted === 'close') {
                    menu?.close();
                    report('closed');
                } else if (wanted === 'gallery') {
                    if (menu && !menu.isOpen)
                        menu.open();
                    later(600, () => this._toggleGallery(true));
                    report('gallery');
                } else if (wanted === 'edit-off') {
                    this._toggleGallery(false);
                    report('edit-off');
                } else if (wanted === 'clear') {
                    this._clearAllNotifications();
                    report('cleared');
                } else if (wanted === 'who') {
                    this._dumpInput();
                    report('input dumped');
                } else if (wanted === 'scan') {
                    this._scanInput();
                    report('scan dumped');
                } else if (wanted === 'toggle') {
                    /* Exactly what a click on the clock runs (PanelMenu.Button
                     * calls menu.toggle()). */
                    menu?.toggle();
                    report(`toggle() isOpen=${menu?.isOpen}`);
                } else if (wanted === 'toggle2') {
                    menu?.toggle();
                    report(`toggle2 isOpen=${menu?.isOpen}`);
                } else if (wanted === 'panel-toggle') {
                    /* The shell's own entry point for a click on the clock
                     * (panel.js `_toggleMenu`). If this opens the drawer, the
                     * whole handler chain is fine and only the physical event is
                     * going astray. */
                    const btn = Main.panel.statusArea.dateMenu;
                    try {
                        Main.panel._toggleMenu(btn);
                    } catch (e) {
                        report(`panel-toggle failed ${e}`);
                    }
                    report(`panel-toggle isOpen=${menu?.isOpen}`);
                } else if (wanted === 'panel-toggle2') {
                    Main.panel._toggleMenu(Main.panel.statusArea.dateMenu);
                    report(`panel-toggle2 isOpen=${menu?.isOpen}`);
                } else if (wanted === 'actions') {
                    /* Who else has grabbed the clock button. Lintel's Tahoe
                     * Notification Center attaches a ClickGesture to it. */
                    const btn = Main.panel.statusArea.dateMenu;
                    const out = [];
                    try {
                        const btn = Main.panel.statusArea.dateMenu;
                        out.push(`actions on dateMenu: ${(btn.get_actions ? btn.get_actions() : []).length}`);
                        /* A gesture attached to a CHILD claims the press before
                         * the button's own one, and children are not reactive,
                         * so a plain pick would never show it. Walk the subtree. */
                        const walk = (a, d) => {
                            if (!a || d > 4)
                                return;
                            let cls = '';
                            try {
                                cls = a.get_style_class_name ? a.get_style_class_name() : '';
                            } catch (e) {}
                            let acts = [];
                            try {
                                acts = a.get_actions ? a.get_actions() : [];
                            } catch (e) {}
                            if (acts.length) {
                                const names = acts.map(x => {
                                    try {
                                        return `${x.constructor?.name}(enabled=${x.enabled})`;
                                    } catch (e) {
                                        return '?';
                                    }
                                });
                                let txt = '';
                                try {
                                    txt = a.get_text ? `"${a.get_text()}"` : '';
                                } catch (e) {}
                                let own = '';
                                try {
                                    const act = acts[0].get_actor?.();
                                    own = act ? `actionActor=${act.constructor?.name}` : 'actionActor=none';
                                } catch (e) {}
                                let sel = '';
                                try {
                                    sel = ` selectable=${a.selectable} editable=${a.editable}`;
                                } catch (e) {}
                                out.push(`${' '.repeat(d)}${a.constructor?.name}${txt}[${cls}] react=${a.reactive}${sel} ${own} actions=${names.join(',')}`);
                            }
                            let kids = [];
                            try {
                                kids = a.get_children();
                            } catch (e) {}
                            for (const k of kids)
                                walk(k, d + 1);
                        };
                        walk(btn, 0);
                        /* Is that gesture pair normal for every label in the
                         * panel, or only on the clock? If every St.Label's text
                         * carries it, it is the St default and not the cause. */
                        let labels = 0;
                        let withActs = 0;
                        const scan = a => {
                            if (!a)
                                return;
                            let n = 0;
                            try {
                                n = a.get_children().length;
                            } catch (e) {}
                            try {
                                if (a instanceof St.Label) {
                                    labels++;
                                    if (a.clutter_text?.get_actions?.().length)
                                        withActs++;
                                }
                            } catch (e) {}
                            for (let i = 0; i < n; i++) {
                                try {
                                    scan(a.get_child_at_index(i));
                                } catch (e) {}
                            }
                        };
                        scan(Main.panel);
                        out.push(`panel labels=${labels} labelsWithTextActions=${withActs}`);
                    } catch (e) {
                        out.push(`actions failed ${e}`);
                    }
                    try {
                        const s = new Gio.Settings({schema_id: 'org.gnome.shell.extensions.lintel'});
                        out.push(`lintel notification-center-enabled=${s.get_boolean('notification-center-enabled')}`);
                    } catch (e) {
                        out.push(`lintel settings: ${e}`);
                    }
                    try {
                        GLib.file_set_contents('/tmp/pulsar-nc-actions.txt', `${out.join('\n')}\n`);
                    } catch (e) {}
                    report('actions dumped');
                } else if (wanted === 'bar') {
                    /* Every button actually in the right box, with its menu's
                     * glass state — the complete "which icons are left" list. */
                    const out = [];
                    const st = a => {
                        try {
                            return a.get_style_class_name?.() ?? '';
                        } catch (e) {
                            return '?';
                        }
                    };
                    const glassOf = menu => {
                        try {
                            let p = menu?.box;
                            let g = 0;
                            while (p && g++ < 8) {
                                if (p.has_style_class_name?.('liquid-glass-menu-root'))
                                    return true;
                                p = p.get_parent();
                            }
                        } catch (e) {}
                        return false;
                    };
                    const scanBox = (box, where) => {
                        let kids = [];
                        try {
                            kids = box.get_children();
                        } catch (e) {}
                        for (const c of kids) {
                            /* Lintel wraps every button in a St.Bin container,
                             * so the menu lives on the bin's child. */
                            let btn = c;
                            try {
                                const inner = c.get_first_child?.();
                                if (inner && inner.menu)
                                    btn = inner;
                            } catch (e) {}
                            let cls = st(btn);
                            let menu = btn.menu;
                            let role = '';
                            try {
                                role = btn._role ?? btn.constructor?.name ?? '';
                            } catch (e) {}
                            let menuCls = '';
                            try {
                                menuCls = menu?.box?.get_style_class_name?.() ?? '';
                            } catch (e) {}
                            out.push(`${where} [${cls}] role=${role} menu=${menu ? 'yes' : 'no'} glass=${menu ? glassOf(menu) : '-'} menuCls="${menuCls}"`);
                            /* containers holding several buttons */
                            try {
                                if (c.get_n_children?.() > 1)
                                    scanBox(c, `${where} >`);
                            } catch (e) {}
                        }
                    };
                    scanBox(Main.panel._rightBox, 'right');
                    scanBox(Main.panel._leftBox, 'left');
                    scanBox(Main.panel._centerBox, 'center');
                    try {
                        GLib.file_set_contents('/tmp/pulsar-nc-bar.txt', `${out.join('\n')}\n`);
                    } catch (e) {}
                    report('bar dumped');
                } else if (wanted === 'lgt') {
                    /* After a CC close, sample liquid-glass's own actors every
                     * 100 ms: a glass actor that becomes visible at the panel's
                     * rectangle is the leftover rectangle. */
                    const lines = [];
                    const menu = Main.panel.statusArea.quickSettings?.menu;
                    const btn = Main.panel.statusArea['cc-single'];
                    const sample = tag => {
                        const found = [];
                        const walk = (a, d) => {
                            if (!a || d > 12)
                                return;
                            let nm = '';
                            try {
                                nm = a.get_name?.() ?? '';
                            } catch (e) {}
                            if (nm.includes('liquid-glass') && a.opacity > 0 && (a.mapped || a.visible)) {
                                try {
                                    const [x, y] = a.get_transformed_position();
                                    const [w, h] = a.get_transformed_size();
                                    found.push(`${nm.replace('liquid-glass-', '')}` +
                                        `(m=${a.mapped} v=${a.visible} op=${a.opacity}` +
                                        ` ${Math.round(x)},${Math.round(y)} ${Math.round(w)}x${Math.round(h)})`);
                                } catch (e) {}
                            }
                            let kids = [];
                            try {
                                kids = a.get_children();
                            } catch (e) {}
                            for (const k of kids)
                                walk(k, d + 1);
                        };
                        walk(Main.layoutManager.uiGroup, 0);
                        lines.push(`${tag} ${found.length ? found.join(' ') : '(none)'}`);
                        try {
                            GLib.file_set_contents('/tmp/pulsar-nc-lgt.txt', `${lines.join('\n')}\n`);
                        } catch (e) {}
                    };
                    if (!btn?.toggleQuickSettings || !menu) {
                        report('lgt: no cc-single');
                    } else {
                        btn.toggleQuickSettings();
                        later(900, () => {
                            btn.toggleQuickSettings();
                            sample('close+0');
                            for (let i = 1; i <= 14; i++)
                                later(i * 100, () => sample(`close+${i * 100}`));
                        });
                        report('lgt started');
                    }
                } else if (wanted === 'ccclose') {
                    /* Frame-by-frame view of the CC close: every 100 ms for
                     * 1.4 s, what is still visible and how opaque. */
                    const btn = Main.panel.statusArea['cc-single'];
                    const menu = Main.panel.statusArea.quickSettings?.menu;
                    const lines = [];
                    const ccChild = () => {
                        try {
                            return menu.box.get_children()
                                .find(c => (c.get_style_class_name?.() ?? '').includes('mac-cc'));
                        } catch (e) {
                            return null;
                        }
                    };
                    const sample = tag => {
                        try {
                            const cc = ccChild();
                            let bpOp = -1;
                            try {
                                bpOp = menu._boxPointer?.opacity ?? -1;
                            } catch (e) {}
                            lines.push(`${tag} menuOpen=${menu.isOpen}` +
                                ` actor(vis=${menu.actor.visible} op=${menu.actor.opacity})` +
                                ` box(vis=${menu.box.visible} map=${menu.box.mapped} op=${menu.box.opacity})` +
                                ` bpOp=${bpOp}` +
                                ` cc=${cc ? `vis=${cc.visible} op=${cc.opacity} x=${Math.round(cc.get_transformed_position()[0])}` : '-'}`);
                        } catch (e) {
                            lines.push(`${tag} err ${e}`);
                        }
                        try {
                            GLib.file_set_contents('/tmp/pulsar-nc-ccclose.txt', `${lines.join('\n')}\n`);
                        } catch (e) {}
                    };
                    if (!btn?.toggleQuickSettings || !menu) {
                        report('ccclose: no cc-single');
                    } else {
                        btn.toggleQuickSettings();
                        later(1000, () => {
                            sample('open');
                            btn.toggleQuickSettings();
                            sample('close+0');
                            for (let i = 1; i <= 14; i++)
                                later(i * 100, () => sample(`close+${i * 100}`));
                        });
                        report('ccclose started');
                    }
                } else if (wanted === 'ghost') {
                    /* After the CC closes, find every mapped actor that covers a
                     * big area on the right of the screen: one of them is the
                     * empty glass rectangle that is left behind. */
                    const hits = [];
                    const probe = tag => {
                        hits.push(`--- ${tag}`);
                        const walk = (a, d) => {
                            if (!a || d > 12)
                                return;
                            try {
                                if (a.mapped && a.visible && a.opacity > 0) {
                                    const [x, y] = a.get_transformed_position();
                                    const [w, h] = a.get_transformed_size();
                                    if (w > 150 && h > 150 && x + w > 1000 && y < 700) {
                                        let cls = '';
                                        let nm = '';
                                        try {
                                            cls = a.get_style_class_name?.() ?? '';
                                        } catch (e) {}
                                        try {
                                            nm = a.get_name?.() ?? '';
                                        } catch (e) {}
                                        hits.push(`  [${cls}${nm ? ` #${nm}` : ''}] op=${a.opacity}` +
                                            ` at=${Math.round(x)},${Math.round(y)} ${Math.round(w)}x${Math.round(h)}` +
                                            ` parent=[${(() => {
                                                try {
                                                    return a.get_parent()?.get_style_class_name?.() ?? '';
                                                } catch (e) {
                                                    return '';
                                                }
                                            })()}]`);
                                    }
                                }
                            } catch (e) {}
                            let kids = [];
                            try {
                                kids = a.get_children();
                            } catch (e) {}
                            for (const k of kids)
                                walk(k, d + 1);
                        };
                        walk(Main.layoutManager.uiGroup, 0);
                        try {
                            GLib.file_set_contents('/tmp/pulsar-nc-ghost.txt', `${hits.join('\n')}\n`);
                        } catch (e) {}
                    };
                    const btn = Main.panel.statusArea['cc-single'];
                    if (!btn?.toggleQuickSettings) {
                        report('ghost: no cc-single');
                    } else {
                        btn.toggleQuickSettings();
                        later(900, () => {
                            btn.toggleQuickSettings();
                            later(150, () => probe('close+150ms'));
                            later(600, () => probe('close+600ms'));
                        });
                        report('ghost probe started');
                    }
                } else if (wanted === 'lg') {
                    /* Every liquid-glass actor in the shell, with where it sits.
                     * A glass actor left at the menu's position after the menu
                     * closed is the ghost rectangle seen for a second. */
                    const lines = [];
                    const dump = tag => {
                        lines.push(`--- ${tag}`);
                        const walk = (a, d) => {
                            if (!a || d > 10)
                                return;
                            let cls = '';
                            let nm = '';
                            try {
                                cls = a.get_style_class_name?.() ?? '';
                            } catch (e) {}
                            try {
                                nm = a.get_name?.() ?? '';
                            } catch (e) {}
                            if (cls.includes('liquid-glass') || nm.includes('liquid-glass')) {
                                try {
                                    const [x, y] = a.get_transformed_position();
                                    const [w, h] = a.get_transformed_size();
                                    lines.push(`  [${cls}${nm ? ` #${nm}` : ''}]` +
                                        ` vis=${a.visible} op=${a.opacity} mapped=${a.mapped}` +
                                        ` at=${Math.round(x)},${Math.round(y)} ${Math.round(w)}x${Math.round(h)}`);
                                } catch (e) {}
                            }
                            let kids = [];
                            try {
                                kids = a.get_children();
                            } catch (e) {}
                            for (const k of kids)
                                walk(k, d + 1);
                        };
                        walk(Main.layoutManager.uiGroup, 0);
                        try {
                            GLib.file_set_contents('/tmp/pulsar-nc-lg.txt', `${lines.join('\n')}\n`);
                        } catch (e) {}
                    };
                    dump('before');
                    const btn = Main.panel.statusArea['cc-single'];
                    const menu = Main.panel.statusArea.quickSettings?.menu;
                    if (!btn?.toggleQuickSettings || !menu) {
                        report('lg: no cc-single');
                    } else {
                        btn.toggleQuickSettings();
                        later(900, () => {
                            dump('cc-open');
                            btn.toggleQuickSettings();
                            later(120, () => dump('close+120ms'));
                            later(600, () => dump('close+600ms'));
                            later(1200, () => dump('close+1200ms'));
                        });
                        report('lg dumped');
                    }
                } else if (wanted === 'cctoggle') {
                    /* Open and close the Control Center through cc-single (the
                     * glyph the user actually clicks) and log where the popup
                     * sits over the next second, to see the close jump. */
                    const btn = Main.panel.statusArea['cc-single'];
                    const menu = Main.panel.statusArea.quickSettings?.menu;
                    const bp = menu?._boxPointer;
                    const lines = [];
                    const snap = tag => {
                        try {
                            const [mx, my] = menu.box.get_transformed_position();
                            const [bx, by] = bp ? bp.get_transformed_position() : [0, 0];
                            lines.push(`${tag} open=${menu.isOpen} box=${Math.round(mx)},${Math.round(my)}` +
                                ` bp=${Math.round(bx)},${Math.round(by)}` +
                                ` tx=${Math.round(menu.actor.translation_x)}` +
                                ` src=${menu.sourceActor?.constructor?.name ?? '-'}` +
                                ` vis=${menu.box.visible}/${menu.box.mapped} op=${menu.box.opacity}` +
                                ` actorVis=${menu.actor.visible} actorOp=${menu.actor.opacity}`);
                            /* Every child of the menu box: this is where a ghost
                             * rectangle would be coming from. */
                            for (const c of menu.box.get_children()) {
                                let cls = '';
                                let name = '';
                                try {
                                    cls = c.get_style_class_name?.() ?? '';
                                } catch (e) {}
                                try {
                                    name = c.get_name?.() ?? '';
                                } catch (e) {}
                                lines.push(`    [${cls}${name ? ` #${name}` : ''}]` +
                                    ` vis=${c.visible} op=${c.opacity} mapped=${c.mapped}` +
                                    ` pos=${Math.round(c.get_transformed_position()[0])},${Math.round(c.get_transformed_position()[1])}` +
                                    ` size=${Math.round(c.get_transformed_size()[0])}x${Math.round(c.get_transformed_size()[1])}`);
                            }
                        } catch (e) {
                            lines.push(`${tag} err ${e}`);
                        }
                        try {
                            GLib.file_set_contents('/tmp/pulsar-nc-cct.txt', `${lines.join('\n')}\n`);
                        } catch (e) {}
                    };
                    if (!btn?.toggleQuickSettings) {
                        report('cctoggle: cc-single missing');
                    } else {
                        /* Who closes the menu? Log the stack of the close. */
                        const id = menu.connect('open-state-changed', (_m, open) => {
                            if (open)
                                return;
                            let st = '';
                            try {
                                st = new Error('close trace').stack ?? '';
                            } catch (e) {}
                            try {
                                GLib.file_set_contents('/tmp/pulsar-nc-cct-stack.txt', `${st}\n`);
                            } catch (e) {}
                            menu.disconnect(id);
                        });
                        btn.toggleQuickSettings();
                        snap('opened');
                        later(1200, () => {
                            snap('before-close');
                            btn.toggleQuickSettings();
                            try {
                                GLib.file_set_contents('/tmp/pulsar-nc-closed.txt',
                                    `${Date.now()}\n`);
                            } catch (e) {}
                            snap('close-0ms');
                            for (const t of [80, 160, 240, 400, 700, 1100])
                                later(t, () => snap(`close+${t}ms`));
                        });
                        report('cctoggle started');
                    }
                } else if (wanted === 'cc') {
                    /* Open the Control Center and watch it: the glaze hook must
                     * not close the menu it just glazed. */
                    const sa = Main.panel.statusArea.quickSettings;
                    const log = [];
                    const snap = tag => {
                        try {
                            log.push(`${tag} isOpen=${sa.menu.isOpen} modal=${Main.modalCount}`);
                            GLib.file_set_contents('/tmp/pulsar-nc-cc.txt', `${log.join('\n')}\n`);
                        } catch (e) {}
                    };
                    try {
                        sa.menu.open(BoxPointer.PopupAnimation.FULL);
                        snap('immediately');
                        later(250, () => snap('250ms'));
                        later(700, () => snap('700ms'));
                        later(1500, () => snap('1500ms'));
                        later(2500, () => snap('2500ms'));
                        report('cc opened');
                    } catch (e) {
                        report(`cc failed ${e}`);
                    }
                } else if (wanted === 'bg') {
                    /* The desktop background menu — never glazed by liquid-glass,
                     * and the only unglazed menu I can open without a click. It is
                     * the test for the glaze hook. */
                    const bm = Main.layoutManager._bgManagers?.[0]?._backgroundMenu;
                    if (!bm) {
                        report('bg: no background menu');
                    } else {
                        try {
                            bm.open();
                            report('bg opened');
                        } catch (e) {
                            report(`bg failed ${e}`);
                        }
                    }
                } else if (wanted === 'nested') {
                    /* Open the submenu nested inside astra-monitor's popup — the
                     * one liquid-glass's statusArea scan never reaches. */
                    const sa = Main.panel.statusArea['monitor@astraext.github.io'];
                    let found = null;
                    const find = (a, d) => {
                        if (!a || d > 4 || found)
                            return;
                        let kids = [];
                        try {
                            kids = a.get_children();
                        } catch (e) {}
                        for (const k of kids) {
                            if (k.menu?.box)
                                found = k;
                            else
                                find(k, d + 1);
                        }
                    };
                    try {
                        find(sa?.menu?.box, 0);
                    } catch (e) {}
                    if (!found) {
                        report('nested: none found');
                    } else {
                        try {
                            found.menu.open();
                            later(1200, () => {
                                try {
                                    let cls = '';
                                    let glass = false;
                                    let p = found.menu.box;
                                    let g = 0;
                                    while (p && g++ < 6) {
                                        if (p.has_style_class_name?.('liquid-glass-menu-root'))
                                            glass = true;
                                        p = p.get_parent();
                                    }
                                    cls = found.menu.box.get_style_class_name?.() ?? '';
                                    GLib.file_set_contents('/tmp/pulsar-nc-menu.txt',
                                        `nested isOpen=${found.menu.isOpen} glassRoot=${glass} classes="${cls}"\n`);
                                } catch (e) {}
                            });
                            report('nested opened');
                        } catch (e) {
                            report(`nested failed ${e}`);
                        }
                    }
                } else if (wanted.startsWith('menu:')) {
                    /* Open any panel menu by role, e.g. `menu:sysmon-cpu`, so its
                     * pixels can be shot with the portal instead of asking for a
                     * click. */
                    const role = wanted.slice(5);
                    const sa = Main.panel.statusArea?.[role];
                    try {
                        if (sa?.menu) {
                            /* Open with the SAME animation a click uses. Opening
                             * with no animation is not the same code path in
                             * liquid-glass, so a still screenshot taken that way
                             * can flatter a popup that is flat on a real click. */
                            sa.menu.open(BoxPointer.PopupAnimation.FULL);
                            later(1200, () => {
                                try {
                                    const box = sa.menu.box;
                                    const [w, h] = box.get_transformed_size();
                                    const [px, py] = box.get_transformed_position();
                                    let cls = '';
                                    try {
                                        cls = box.get_style_class_name?.() ?? '';
                                    } catch (e) {}
                                    GLib.file_set_contents('/tmp/pulsar-nc-menu.txt',
                                        `role=${role} isOpen=${sa.menu.isOpen} box=${Math.round(w)}x${Math.round(h)} at=${Math.round(px)},${Math.round(py)} classes="${cls}"\n`);
                                } catch (e) {}
                            });
                            report(`menu ${role} opened`);
                        } else {
                            report(`menu ${role}: no menu`);
                        }
                    } catch (e) {
                        report(`menu ${role} failed ${e}`);
                    }
                } else if (wanted === 'glass') {
                    /* For every panel menu: is liquid-glass attached to it?
                     * A glazed menu has a `liquid-glass-menu-root` parent and a
                     * `liquid-glass-transparent` boxpointer; an unglazed one has
                     * neither, and its box paints the theme's flat background. */
                    const out = [];
                    const roles = ['dateMenu', 'quickSettings', 'sysmon-temp', 'sysmon-net',
                        'sysmon-power', 'sysmon-gpu', 'sysmon-cpu', 'sysmon-ram',
                        'sysmon-wifi', 'sysmon-volume', 'sysmon-battery'];
                    /* Plus every other statusArea entry, so the list is complete
                     * rather than the ones we remembered. */
                    try {
                        for (const k of Object.keys(Main.panel.statusArea)) {
                            if (!roles.includes(k))
                                roles.push(k);
                        }
                    } catch (e) {}
                    for (const role of roles) {
                        let sa = null;
                        try {
                            sa = Main.panel.statusArea[role];
                        } catch (e) {}
                        if (!sa) {
                            out.push(`${role}: (no statusArea entry)`);
                            continue;
                        }
                        let cls = '';
                        try {
                            cls = sa.menu?.box?.get_style_class_name?.() ?? '';
                        } catch (e) {}
                        let glassRoot = false;
                        let bp = '';
                        try {
                            let p = sa.menu?.box;
                            let g = 0;
                            while (p && g++ < 6) {
                                if (p.has_style_class_name?.('liquid-glass-menu-root'))
                                    glassRoot = true;
                                p = p.get_parent();
                            }
                        } catch (e) {}
                        try {
                            bp = sa.menu?._boxPointer?.get_style_class_name?.() ?? '';
                        } catch (e) {}
                        out.push(`${role}: box="${cls}" glassRoot=${glassRoot} bp="${bp}"`);
                    }
                    try {
                        GLib.file_set_contents('/tmp/pulsar-nc-glass.txt', `${out.join('\n')}\n`);
                    } catch (e) {}
                    /* Second pass: every menu box in the shell, whatever owns
                     * it — Lintel's system menu, Spotlight, the notch — so the
                     * list is not limited to statusArea entries. */
                    try {
                        const seen = new Set();
                        const lines = [];
                        const walk = (a, d) => {
                            if (!a || d > 8)
                                return;
                            let cls = '';
                            try {
                                cls = a.get_style_class_name?.() ?? '';
                            } catch (e) {}
                            if (cls.includes('popup-menu-content') || cls.includes('popup-menu-boxpointer') ||
                                cls.includes('quick-settings') || cls.includes('liquid-glass-menu-root')) {
                                const key = `${cls}|${a.get_transformed_position?.()[0]}`;
                                if (!seen.has(key)) {
                                    seen.add(key);
                                    let glass = false;
                                    let p = a;
                                    let g = 0;
                                    while (p && g++ < 8) {
                                        if (p.has_style_class_name?.('liquid-glass-menu-root'))
                                            glass = true;
                                        p = p.get_parent();
                                    }
                                    let owner = '';
                                    try {
                                        const d = a._delegate;
                                        const src = d?.sourceActor;
                                        owner = ` delegate=${d?.constructor?.name ?? '-'}` +
                                            ` source=${src?.constructor?.name ?? '-'}` +
                                            ` sourceCls=${src?.get_style_class_name?.() ?? '-'}` +
                                            ` role=${src?._role ?? '-'}`;
                                    } catch (e) {
                                        owner = ' owner?';
                                    }
                                    lines.push(`[${cls}] glass=${glass}${owner}`);
                                }
                            }
                            let kids = [];
                            try {
                                kids = a.get_children();
                            } catch (e) {}
                            for (const k of kids)
                                walk(k, d + 1);
                        };
                        walk(Main.layoutManager.uiGroup, 0);
                        GLib.file_set_contents('/tmp/pulsar-nc-menus.txt', `${lines.join('\n')}\n`);
                    } catch (e) {
                        try {
                            GLib.file_set_contents('/tmp/pulsar-nc-menus.txt', `walk failed ${e}\n`);
                        } catch (e2) {}
                    }
                    report('glass dumped');
                } else if (wanted === 'clock') {
                    /* What answers a click on the clock itself. */
                    const btn = Main.panel.statusArea.dateMenu;
                    const out = [];
                    const st = a => {
                        try {
                            const [x, y] = a.get_transformed_position();
                            const [w, h] = a.get_transformed_size();
                            return `${a.constructor?.name}[${a.get_style_class_name?.() ?? ''}] vis=${a.visible} mapped=${a.mapped} react=${a.reactive} at ${Math.round(x)},${Math.round(y)} ${Math.round(w)}x${Math.round(h)}`;
                        } catch (e) {
                            return `? (${e})`;
                        }
                    };
                    try {
                        out.push(`button ${st(btn.container)}`);
                        const [bx, by] = btn.container.get_transformed_position();
                        const [bw, bh] = btn.container.get_transformed_size();
                        const px = Math.round(bx + bw / 2);
                        const py = Math.round(by + bh / 2);
                        out.push(`probe ${px},${py}`);
                        for (const mode of [Clutter.PickMode.REACTIVE, Clutter.PickMode.ALL]) {
                            let a = global.stage.get_actor_at_pos(mode, px, py);
                            const chain = [];
                            let g = 0;
                            while (a && g++ < 10) {
                                chain.push(st(a));
                                try {
                                    a = a.get_parent();
                                } catch (e) {
                                    a = null;
                                }
                            }
                            out.push(`${mode === Clutter.PickMode.ALL ? 'ALL' : 'REACTIVE'}: ${chain.join(' < ')}`);
                        }
                    } catch (e) {
                        out.push(`failed ${e}`);
                    }
                    try {
                        GLib.file_set_contents('/tmp/pulsar-nc-clock.txt', `${out.join('\n')}\n`);
                    } catch (e) {}
                    report('clock dumped');
                }
            } catch (e) {
                try {
                    GLib.file_set_contents('/tmp/pulsar-nc-trigger.txt', `ERROR ${e}\n${e?.stack ?? ''}\n`);
                } catch (e2) {}
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    disable() {
        // Anything already in flight (D-Bus replies, Soup requests, the poll)
        // must not touch the widgets after this point: writing to a destroyed
        // St actor logs "Object ... has been already disposed" on every tick.
        this._dead = true;
        this._stopPolling();
        if (this._qsCloseId) {
            try {
                Main.panel.statusArea.quickSettings?.menu?.disconnect(this._qsCloseId);
            } catch (e) {}
            this._qsCloseId = 0;
        }
        this._uninstallMenuGlassAll();

        try {
            this._pan?.azzera();
        } catch (e) {}
        this._pan = null;

        if (this._weatherPollId) {
            GLib.source_remove(this._weatherPollId);
            this._weatherPollId = 0;
        }

        if (this._clockTickId) {
            GLib.source_remove(this._clockTickId);
            this._clockTickId = 0;
        }
        this._clockFace = null;

        if (this._triggerId) {
            GLib.source_remove(this._triggerId);
            this._triggerId = 0;
        }

        if (this._soupSession) {
            try {
                this._soupSession.abort();
            } catch (e) {}
            this._soupSession = null;
        }

        for (const id of this._subs ?? []) {
            try {
                Gio.DBus.session.signal_unsubscribe(id);
            } catch (e) {}
        }
        this._subs = [];

        for (const [obj, id] of this._ids ?? []) {
            try {
                obj.disconnect(id);
            } catch (e) {}
        }
        this._ids = [];

        if (this._notifTrayConns) {
            const mt = Main.messageTray;
            for (const id of this._notifTrayConns) {
                try {
                    if (mt) mt.disconnect(id);
                } catch (e) {}
            }
            this._notifTrayConns = [];
        }
        this._notifTrayBound = false;

        for (const [src, ...conns] of this._notifSrcConns ?? []) {
            for (const cid of conns) {
                try {
                    if (src && cid) src.disconnect(cid);
                } catch (e) {}
            }
        }
        this._notifSrcConns = [];
        if (this._watchedSources) this._watchedSources.clear();

        this._applyTransparentContainer(false);

        if (this._root) {
            try {
                this._dateMenu?.menu?.box?.remove_child(this._root);
                this._root.destroy();
            } catch (e) {}
            this._root = null;
        }

        for (const [child, i] of this._removed ?? []) {
            try {
                this._dateMenu?.menu?.box?.insert_child_at_index(child, i);
            } catch (e) {}
        }
        this._removed = [];

        this._dateMenu = null;
        this._calendarProxy = null;
    }

    /* False as soon as disable() runs (or before the drawer is built): every
     * asynchronous callback checks this before touching an actor. */
    _isAlive() {
        return !this._dead && !!this._root;
    }

    _applyTransparentContainer(enable) {
        const menu = this._dateMenu?.menu;
        if (!menu) return;
        const cls = 'mac-nc-datemenu';
        const transparentStyle = 'background: transparent !important; background-color: transparent !important; border: none !important; border-image: none !important; background-image: none !important; box-shadow: none !important; margin: 0 !important; padding: 0 !important;';

        for (const actor of [menu.actor, menu.box, menu._boxPointer, menu._boxPointer?.bin]) {
            if (!actor) continue;
            if (enable) {
                actor.add_style_class_name(cls);
                try { actor.set_style(transparentStyle); } catch (e) {}
            } else {
                actor.remove_style_class_name(cls);
                try { actor.set_style(null); } catch (e) {}
            }
        }

        if (menu.box) {
            if (enable) {
                menu.box.remove_style_class_name('popup-menu-content');
                menu.box.remove_style_class_name('datemenu-popover');
            } else {
                menu.box.add_style_class_name('popup-menu-content');
                menu.box.add_style_class_name('datemenu-popover');
            }
        }

        if (menu._boxPointer) {
            if (enable) {
                menu._boxPointer.remove_style_class_name('popup-menu-boxpointer');
                menu._boxPointer.remove_style_class_name('popup-menu');
                menu._boxPointer.remove_style_class_name('panel-menu');
                if (menu._boxPointer._border) {
                    menu._boxPointer._border.visible = false;
                }
            } else {
                menu._boxPointer.add_style_class_name('popup-menu-boxpointer');
                menu._boxPointer.add_style_class_name('popup-menu');
                menu._boxPointer.add_style_class_name('panel-menu');
                if (menu._boxPointer._border) {
                    menu._boxPointer._border.visible = true;
                    menu._boxPointer._border.opacity = 255;
                }
            }
        }

        try {
            if (global.blur_my_shell?._popup) {
                const pb = global.blur_my_shell._popup;
                for (const actor of [menu.actor, menu.box, menu._boxPointer, menu._boxPointer?.bin, this._root, this._scroll, this._content]) {
                    if (actor && pb.surfaces?.has(actor)) {
                        pb.destroy_blur(actor);
                    }
                }
            }
        } catch (e) {}
    }

    _applyResponsiveScale() {
        if (!this._root) return;
        try {
            const monitor = Main.layoutManager.primaryMonitor;
            if (!monitor) return;
            const panelHeight = Main.panel?.height || 32;
            // Leave 90px safe area at the bottom so it never collides into the dock
            const availableHeight = Math.max(350, monitor.height - panelHeight - 90);

            // Natural 1:1 scale on all screens to preserve sharpness and avoid miniature UI
            this._root.set_scale(1.0, 1.0);

            if (this._scroll) {
                this._scroll.set_style(`max-height: ${availableHeight}px;`);
            }
        } catch (e) {
            console.warn(`macos-nc: responsive scale error: ${e}`);
        }
    }

    _isLiquidGlassActive() {
        try {
            const ext = Main.extensionManager?.lookup?.(LG_UUID);
            if (!ext) return false;
            return ext.state === 1 || !!ext.stateObj;
        } catch (e) {
            return false;
        }
    }

    _watchNotifSource(source) {
        if (!source) return;
        try {
            if (!this._watchedSources) this._watchedSources = new Set();
            if (this._watchedSources.has(source)) return;
            this._watchedSources.add(source);

            const c1 = source.connect('notification-added', () => this._refreshNotifications());
            const c2 = source.connect('notification-removed', () => this._refreshNotifications());
            const c3 = source.connect('destroy', () => {
                if (this._watchedSources) this._watchedSources.delete(source);
                this._refreshNotifications();
            });
            if (!this._notifSrcConns) this._notifSrcConns = [];
            this._notifSrcConns.push([source, c1, c2, c3]);
        } catch (e) {}
    }

    _bindNotifTray() {
        if (this._notifTrayBound) return;
        try {
            const mt = Main.messageTray;
            if (!mt) return;
            this._notifTrayBound = true;
            if (!this._notifTrayConns) this._notifTrayConns = [];
            if (mt.connect) {
                this._notifTrayConns.push(mt.connect('source-added', (_m, src) => {
                    this._watchNotifSource(src);
                    this._refreshNotifications();
                }));
                this._notifTrayConns.push(mt.connect('source-removed', () => this._refreshNotifications()));
                this._notifTrayConns.push(mt.connect('queue-changed', () => this._refreshNotifications()));
            }
            const srcs = mt.getSources ? mt.getSources() : [];
            for (let i = 0; i < srcs.length; i++)
                this._watchNotifSource(srcs[i]);
        } catch (e) {}
    }

    _updateLiquidGlass() {
        const active = this._isLiquidGlassActive();

        for (const card of this._cards ?? []) {
            if (!card) continue;
            try {
                if (active)
                    card.add_style_class_name('quick-toggle');
                else
                    card.remove_style_class_name('quick-toggle');
            } catch (e) {}
        }
        try {
            if (this._notifList) {
                for (const child of this._notifList.get_children()) {
                    if (!child) continue;
                    if (child.has_style_class_name('mac-nc-notif-card') ||
                        child.has_style_class_name('mac-nc-empty-card') ||
                        child.has_style_class_name('mac-nc-more-notifs-btn')) {
                        if (active)
                            child.add_style_class_name('quick-toggle');
                        else
                            child.remove_style_class_name('quick-toggle');
                        try { child.set_style('background-color: transparent !important;'); } catch (e) {}
                    }
                }
            }
        } catch (e) {}
    }

    /* See DEBUG_FLAG at the top of the file. */
    _dumpGeometry() {
        if (!debugOn()) return;
        const info = a => {
            try {
                const [w, h] = a.get_transformed_size();
                let r = -1;
                try {
                    const node = a.get_theme_node();
                    r = node ? Math.round(node.get_border_radius(St.Corner.TOPLEFT)) : -1;
                } catch (e) {
                    r = -2;
                }
                const pod = a.has_style_class_name('quick-toggle') ? 'glass' : 'plain';
                return `${Math.round(w)}x${Math.round(h)} css-radius=${r} ${pod}`;
            } catch (e) {
                return `? (${e})`;
            }
        };
        try {
            const [w, h] = this._root ? this._root.get_transformed_size() : [0, 0];
            debug(`sidebar ${Math.round(w)}x${Math.round(h)} cards=${(this._cards ?? []).length}`);
        } catch (e) {}

        for (const card of this._cards ?? []) {
            try {
                debug(`widget  ${card.get_style_class_name()}  ${info(card)}`);
            } catch (e) {
                debug(`widget  ${card.get_style_class_name()}  (misura fallita: ${e})`);
            }
        }
        /* Where the pieces of the music pod really are: the number after
         * "centro" is the distance of the piece from the middle of the pod,
         * zero means centred. */
        try {
            const card = this._musicCard;
            const cx = card ? card.get_transformed_position()[0] : 0;
            const cw = card ? card.get_transformed_size()[0] : 0;
            const dove = a => {
                if (!a)
                    return 'assente';
                const x = a.get_transformed_position()[0];
                const w = a.get_transformed_size()[0];
                const scarso = x - cx - (cw - w) / 2;
                return `${Math.round(w)}px a x=${Math.round(x - cx)} (${scarso >= 0 ? '+' : ''}${Math.round(scarso)} dal centro del pod)`;
            };
            debug(`musica chiuso: pod ${Math.round(cw)}px | copertina ${dove(this._musicArt)} | blocco ${dove(this._musicArea)} | titolo ${dove(this._musicTitle)}`);
        } catch (e) {}
        /* Where the pieces of the music pod really are: an artwork that is not
         * in the middle of its own pod has to be told apart from a pod that is
         * not in the middle of the drawer. The number after "centro" is the
         * distance of the piece from the middle of the pod: zero means
         * centred. */
        try {
            const card = this._musicCard;
            if (card) {
                const [cx] = card.get_transformed_position();
                const [cw] = card.get_transformed_size();
                const dove = a => {
                    if (!a)
                        return 'assente';
                    const x = a.get_transformed_position()[0];
                    const w = a.get_transformed_size()[0];
                    const scarso = x - cx - (cw - w) / 2;
                    return `${Math.round(w)}px a x=${Math.round(x - cx)} (${scarso >= 0 ? '+' : ''}${Math.round(scarto)} dal centro del pod)`;
                };
                debug(`musica chiuso: pod ${Math.round(cw)}px | copertina ${dove(this._musicArt)} | blocco ${dove(this._musicArea)}`);
            }
        } catch (e) {}
        try {
            const kids = this._notifList ? this._notifList.get_children() : [];
            debug(`notifications=${kids.length}`);
            for (const k of kids)
                debug(`notif   ${k.get_style_class_name()}  ${info(k)}`);
        } catch (e) {}
        /* The calendar is the only card whose height depends on the month
         * (five or six week rows), so it is the one that can overflow. */
        try {
            if (this._calGrid) {
                const [gw, gh] = this._calGrid.get_transformed_size();
                debug(`calendar grid ${Math.round(gw)}x${Math.round(gh)} rows=${this._calGrid.get_n_children()}`);
            }
            const inner = this._calendarCard ? this._calendarCard.get_first_child() : null;
            if (inner) {
                const [iw, ih] = inner.get_transformed_size();
                debug(`calendar inner ${Math.round(iw)}x${Math.round(ih)}`);
            }
        } catch (e) {}

        /* Optional: walk through every panel in turn and let each one log its
         * own measurement. A second flag, so opening the drawer normally stays
         * quiet. */
        try {
            if (GLib.file_test(DEBUG_PANELS, GLib.FileTest.EXISTS))
                this._provaPannelli();
        } catch (e) {}
    }

    /* Debug only (DEBUG_PANELS): open each widget's panel in turn, 900ms apart,
     * and close it. Every builder is exercised — and measured — without anyone
     * having to click, which matters because the screenshot portal closes the
     * popup before it can be captured. */
    _provaPannelli() {
        if (!this._pan) {
            debug('pannelli: pannelli.js non caricato');
            return;
        }
        const prove = [
            ['weather', () => this._weatherCard],
            ['calendar', () => this._calendarCard],
            ['reminders', () => this._remindersCard],
            ['system', () => this._systemCard],
            ['music', () => this._musicCard],
            ['battery', () => this._batteryCard],
            ['worldclock', () => this._worldClockCard],
        ];
        let i = 0;
        const passo = () => {
            if (!this._isAlive())
                return;
            if (i >= prove.length) {
                debug('pannelli: prova finita');
                try {
                    this._pan.azzera();
                } catch (e) {}
                return;
            }
            const [chiave, prendi] = prove[i++];
            try {
                this._pan.azzera();
                this._pan.apri(chiave, prendi(), null);
            } catch (e) {
                debug(`pannelli: ${chiave} fallito (${e})`);
            }
            later(900, passo);
        };
        passo();
    }

    _initCalendarProxy() {
        try {
            const ProxyClass = Gio.DBusProxy.makeProxyWrapper(CALENDAR_SERVER_XML);
            new ProxyClass(
                Gio.DBus.session,
                'org.gnome.Shell.CalendarServer',
                '/org/gnome/Shell/CalendarServer',
                (proxy, error) => {
                    if (error) return;
                    this._calendarProxy = proxy;
                    this._calendarProxy.connectSignal('EventsAddedOrUpdated', (_p, _s, [events]) => {
                        this._calendarEvents = events || [];
                        this._refreshCalendar();
                    });
                    this._calendarProxy.connectSignal('EventsRemoved', () => {
                        this._refreshCalendar();
                    });
                    this._queryTodayEvents();
                }
            );
        } catch (e) {}
    }

    _queryTodayEvents() {
        if (!this._calendarProxy) return;
        try {
            const now = GLib.DateTime.new_now_local();
            const startOfDay = GLib.DateTime.new_local(now.get_year(), now.get_month(), now.get_day_of_month(), 0, 0, 0);
            const endOfDay = GLib.DateTime.new_local(now.get_year(), now.get_month(), now.get_day_of_month(), 23, 59, 59);

            this._calendarProxy.SetTimeRangeRemote(
                startOfDay.to_unix(),
                endOfDay.to_unix(),
                true
            );
        } catch (e) {}
    }

    _refresh() {
        if (!this._isAlive()) return;
        const t0 = GLib.get_monotonic_time();
        const step = (name, fn) => {
            const s = GLib.get_monotonic_time();
            try {
                fn();
            } catch (e) {}
            debug(`refresh ${name}: ${((GLib.get_monotonic_time() - s) / 1000).toFixed(2)}ms`);
        };
        step('calendar', () => this._refreshCalendar());
        step('bind', () => this._bindNotifTray());
        step('notifications', () => this._refreshNotifications());
        step('clocks', () => this._refreshWorldClocks());
        step('media', () => this._refreshMedia());
        step('weather', () => this._refreshWeatherUI());
        step('battery', () => this._refreshBatteryAndSystem());
        debug(`refresh total: ${((GLib.get_monotonic_time() - t0) / 1000).toFixed(2)}ms`);
        if (this._startupRefreshPending) {
            this._startupRefreshPending = false;
            debug(`startup first refresh: ${((GLib.get_monotonic_time() - t0) / 1000).toFixed(2)}ms`);
        }
    }

    _startPolling() {
        if (this._pollId) return;
        this._pollId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
            try {
                if (!this._dateMenu?.menu?.isOpen) {
                    this._pollId = 0;
                    return GLib.SOURCE_REMOVE;
                }
                this._updateLiveClocks();
                this._refreshMedia();
                this._refreshBatteryAndSystem();
                /* An open panel is a snapshot, so it is the panel's own job to
                 * say what has to be redrawn on every tick (cpu, battery,
                 * clock hands, track). */
                try {
                    this._pan?.aggiorna?.();
                } catch (e) {}
            } catch (e) {}
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopPolling() {
        if (this._pollId) {
            GLib.source_remove(this._pollId);
            this._pollId = 0;
        }
    }

    /* Build Entire UI Layout */
    /* ---------- widget detail panels (Fase 2) ----------
     * pannelli.js holds the panels. It is imported with a cache-busting query
     * on every enable, exactly as extension.js imports nc.js, so editing the
     * panels needs a disable/enable and never a login. */
    _helperPannelli() {
        return {
            t,
            icon,
            symbol,
            anim: animazione(),
            launch,
            later,
            cards: () => this._cards ?? [],
            weather: () => this._weatherData,
            iconOf: code => this._getWeatherIconAndName(code),
            cities: () => CITY_LIST,
            events: () => this._calendarEvents ?? [],
            system: () => this._sys,
            battery: () => this._batteryDevices ?? [],
            music: () => ({
                hasPlayer: !!this._mprisPlayer,
                playing: !!this._mprisPlaying,
                title: this._mprisTitle,
                artist: this._mprisArtist,
                artUrl: this._mprisArtUrl,
                /* Microseconds, straight from MPRIS. */
                length: this._mprisLength,
                position: this._mprisPosition,
                posTime: this._mprisPosTime,
                /* The state of the shuffle and of the repeat. */
                shuffle: !!this._mprisShuffle,
                loop: this._mprisLoop || 'None',
            }),
            mp: {
                play: () => this._mprisCmd('PlayPause', true),
                next: () => this._mprisCmd('Next', false),
                prev: () => this._mprisCmd('Previous', false),
                shuffle: () => this._impostaShuffle(!this._mprisShuffle),
                repeat: () => this._mprisRepeat(),
                /* The bar of the big player: a fraction of the track. */
                seek: f => this._seekTo(f),
                positionNow: () => this._posizioneOra(),
                /* The "..." of the phone brings the player to the front. */
                raise: () => this._mprisRaise(),
            },
            /* The album art as a local path: a remote cover is downloaded and
             * cached, because St cannot load an http image by itself. */
            art: (url, cb) => this._artPath(url, cb),
            /* System volume through PipeWire (wpctl): the music panel's
             * slider is the same one the Quick Settings use. */
            volume: {
                get: cb => this._getVolume(cb),
                set: v => this._setVolume(v),
                toggleMute: () => this._toggleMute(),
            },
            lgOverride: LG_OVERRIDE,
            log: msg => debug(msg),
        };
    }

    _loadPannelli() {
        try {
            const uri = Gio.File.new_for_path(
                GLib.build_filenamev([this._path, 'pannelli.js'])).get_uri();
            import(`${uri}?v=${Date.now()}`).then(mod => {
                if (this._dead)
                    return;
                this._pan = mod.crea(this, this._helperPannelli());
            }).catch(e => console.warn(`macos-nc: pannelli.js could not be loaded: ${e}`));
        } catch (e) {
            console.warn(`macos-nc: pannelli.js could not be loaded: ${e}`);
        }
    }

    /* Hand a widget pod to pannelli.js: the panel opens inside the card's own
     * glass, and the pod is the anchor. `bersaglio` lets a card that holds
     * live controls (the music card's play button) open from its header only,
     * so the controls keep their own clicks.
     *
     * Clutter.ClickAction is gone in Clutter 51; ClickGesture is what St.Button
     * itself uses. The handler claims the sequence by returning true, which is
     * also what keeps a click on an inner button from reaching the card.
     *
     * A pod that is itself a button (the calendar) already has a gesture of its
     * own, and two gestures on the same actor cancel each other: there the
     * button's own `clicked` signal is used instead. */
    _pannello(card, chiave, bersaglio, escludi) {
        if (!card)
            return;
        try {
            if (card instanceof St.Button) {
                /* The pod *is* a button: instead of adding a second gesture (the
                 * button's own would cancel it), its `clicked` signal is used —
                 * and "disarming" it while its panel is open is switching
                 * `reactive` off, which is the same contract the gesture path
                 * gets through `gesto.enabled`. Inner buttons keep their own
                 * clicks: they are separate reactive actors. */
                const interruttore = {
                    get enabled() {
                        return card.reactive;
                    },
                    set enabled(v) {
                        card.reactive = v;
                    },
                };
                card.connect('clicked', () => {
                    if (!card.reactive || !this._pan)
                        return;
                    try {
                        this._pan.apri(chiave, card, interruttore);
                    } catch (e) {
                        console.warn(`macos-nc: panel ${chiave}: ${e}`);
                    }
                });
                return;
            }
            /* One gesture per target: the same gesture on an actor and on its
             * ancestor would fire twice for one click, and the panel would
             * open and close right away. */
            const bersagli = Array.isArray(bersaglio) ? bersaglio.filter(x => x) : [bersaglio || card];
            const esclusi = Array.isArray(escludi) ? escludi.filter(x => x) : (escludi ? [escludi] : []);
            for (const b of bersagli) {
                const g = new Clutter.ClickGesture();
                g.connect('recognize', (gesto) => {
                    if (!this._pan)
                        return true;
                    /* If the click landed on (or inside) an excluded actor, let it
                     * pass through to the control's own handler. */
                    try {
                        const [x, y] = gesto.get_coords ? gesto.get_coords() : [null, null];
                        if (x !== null && y !== null) {
                            for (const ex of esclusi) {
                                try {
                                    if (!ex || !ex.get_transformed_position)
                                        continue;
                                    const [exX, exY] = ex.get_transformed_position();
                                    const [exW, exH] = ex.get_transformed_size();
                                    if (x >= exX && x <= exX + exW && y >= exY && y <= exY + exH)
                                        return true;
                                } catch (e) {}
                            }
                        }
                    } catch (e) {}
                    try {
                        this._pan.apri(chiave, card, g);
                    } catch (e) {
                        console.warn(`macos-nc: panel ${chiave}: ${e}`);
                    }
                    return true;
                });
                b.add_action(g);
            }
        } catch (e) {
            console.warn(`macos-nc: panel ${chiave} not wired: ${e}`);
        }
    }

    _buildUI() {
        this._cards = [];

        this._root = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-sidebar',
            reactive: true,
            x_expand: true,
        });

        const scroll = new St.ScrollView({
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            /* The scrollbar must not take width from the content: when it
             * did, opening a panel made the whole grid narrower (the pods
             * were squeezed) and everything inside looked out of place. */
            overlay_scrollbars: true,
            style_class: 'mac-nc-scroll',
            x_expand: true,
            y_expand: true,
        });
        this._scroll = scroll;

        const content = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-content',
            x_expand: true,
        });

        // 1. Notifications Section
        this._notifSection = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-section',
            x_expand: true,
        });

        const notifHeader = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-notif-header',
            x_expand: true,
        });
        this._notifTitle = new St.Label({
            text: `${t('NOTIFICATIONS')} (0)`,
            style_class: 'mac-nc-section-title',
            x_expand: true,
        });
        notifHeader.add_child(this._notifTitle);

        this._expandBtn = new St.Button({
            label: t('EXPAND'),
            style_class: 'mac-nc-clear-btn',
            can_focus: true,
            visible: false,
        });
        this._expandBtn.connect('clicked', () => {
            this._notifsExpanded = !this._notifsExpanded;
            this._expandBtn.label = this._notifsExpanded ? t('COLLAPSE') : t('EXPAND');
            this._refreshNotifications();
        });
        notifHeader.add_child(this._expandBtn);

        this._clearBtn = new St.Button({
            label: t('CLEAR_ALL'),
            style_class: 'mac-nc-clear-btn',
            can_focus: true,
            visible: false,
        });
        this._clearBtn.connect('clicked', () => this._clearAllNotifications());
        notifHeader.add_child(this._clearBtn);

        this._notifSection.add_child(notifHeader);

        this._notifList = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-section mac-nc-notif-list',
            x_expand: true,
        });
        this._notifSection.add_child(this._notifList);
        content.add_child(this._notifSection);

        /* 2. Widgets — the arrangement of the reference: a square analog clock
         * beside the compact weather, then the wide calendar, then the tall
         * forecast. These four are always there; everything else is an
         * optional pod that the "Edit Widgets" sheet switches on, so the panel
         * matches the reference out of the box instead of stacking every pod
         * the extension can build.
         *
         * There is no section title: the reference has none and the drawer is
         * calmer without one. */
        this._widgetsBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-widgets',
            x_expand: true,
        });

        this._gallery = this._buildGallery();
        this._gallery.visible = false;
        this._widgetsBox.add_child(this._gallery);

        const grid = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-widget-stack',
            x_expand: false,
            x_align: Clutter.ActorAlign.CENTER,
            width: 354,
        });
        this._grid = grid;
        this._widgetsBox.add_child(grid);

        // Row 1: analog clock (square) + compact weather (square)
        const row1 = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-row',
            x_expand: true,
        });
        this._clockCard = this._buildClockCard();
        this._weatherMiniCard = this._buildWeatherMiniCard();
        row1.add_child(this._clockCard);
        row1.add_child(this._weatherMiniCard);
        grid.add_child(row1);

        // Row 2: calendar (wide)
        this._calendarCard = this._buildCalendarCard();
        grid.add_child(this._calendarCard);
        this._pannello(this._calendarCard, 'calendar');

        // Row 3: forecast (tall)
        this._weatherCard = this._buildWeatherDetailCard();
        grid.add_child(this._weatherCard);
        this._pannello(this._weatherCard, 'weather');

        /* Optional pods. Built once, hidden until the sheet enables them; each
         * keeps the detail panel it always had. */
        const rowPods = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-row',
            x_expand: true,
        });
        this._musicCard = this._buildMusicCard();
        this._batteryCard = this._buildBatteryCard();
        rowPods.add_child(this._musicCard);
        rowPods.add_child(this._batteryCard);
        grid.add_child(rowPods);
        /* The music pod opens from its header and from the block with the
         * cover and the name: the transport has its own clicks and does not
         * interfere. One gesture per target only: the artwork lives inside
         * that block, and a second gesture on it would fire twice for one
         * click and close the panel right after opening it. */
        this._pannello(this._musicCard, 'music', [this._musicHeader, this._musicArea]);
        this._pannello(this._batteryCard, 'battery');

        this._systemCard = this._buildSystemActivityCard();
        grid.add_child(this._systemCard);
        this._pannello(this._systemCard, 'system');

        this._remindersCard = this._buildRemindersCard();
        grid.add_child(this._remindersCard);
        this._pannello(this._remindersCard, 'reminders');

        this._worldClockCard = this._buildWorldClockCard();
        grid.add_child(this._worldClockCard);
        this._pannello(this._worldClockCard, 'worldclock');

        this._cards.push(this._clockCard, this._weatherMiniCard, this._calendarCard,
            this._weatherCard, this._musicCard, this._batteryCard,
            this._systemCard, this._remindersCard, this._worldClockCard);

        this._podsRow = rowPods;
        this._pods = {
            music: this._musicCard,
            battery: this._batteryCard,
            system: this._systemCard,
            reminders: this._remindersCard,
            worldclock: this._worldClockCard,
        };

        this._editPill = this._buildEditPill();
        this._widgetsBox.add_child(this._editPill);

        content.add_child(this._widgetsBox);
        this._applyPodState();
        scroll.set_child(content);
        this._root.add_child(scroll);
        this._applyResponsiveScale();
    }

    /* 1. Notifications UI */
    _refreshNotifications() {
        if (!this._isAlive()) return;
        if (this._suppressNotifRefresh) return;
        if (!this._notifList) return;
        this._notifList.destroy_all_children();

        const notifs = [];
        const seen = new Set();

        const addNotif = (n) => {
            if (!n || n._destroyed || seen.has(n)) return;
            seen.add(n);
            notifs.push(n);
        };

        try {
            // GNOME Shell 51 / messageTray sources
            const sources = Main.messageTray?.getSources?.() || [];
            for (let s = 0; s < sources.length; s++) {
                const src = sources[s];
                const ns = src?.notifications || [];
                for (let n = 0; n < ns.length; n++) {
                    addNotif(ns[n]);
                }
            }
        } catch (e) {}

        try {
            // Active notifications in messageTray queue
            const queue = Main.messageTray?._notificationQueue || [];
            for (let q = 0; q < queue.length; q++) {
                addNotif(queue[q]);
            }
        } catch (e) {}

        try {
            // CalendarMessageList / MessageView messages
            const mv = Main.panel.statusArea.dateMenu?._messageList?._messageView;
            if (mv && mv.messages) {
                for (const msg of mv.messages) {
                    if (msg?.notifications) {
                        for (const n of msg.notifications) {
                            addNotif(n);
                        }
                    } else if (msg?.notification) {
                        addNotif(msg.notification);
                    }
                }
            }
        } catch (e) {}

        // Fallback for older messageList notificationSection
        try {
            if (notifs.length === 0) {
                const notifModel = Main.panel.statusArea.dateMenu?._messageList?._notificationSection?._model;
                if (notifModel?.get_n_items) {
                    const count = notifModel.get_n_items();
                    for (let i = 0; i < count; i++) {
                        addNotif(notifModel.get_item(i));
                    }
                } else if (Main.panel.statusArea.dateMenu?._messageList?._notificationSection?._messages) {
                    for (const m of Main.panel.statusArea.dateMenu._messageList._notificationSection._messages) {
                        addNotif(m);
                    }
                }
            }
        } catch (e) {}

        // Sort: newest first
        try {
            notifs.sort((a, b) => {
                const ta = a.datetime?.to_unix ? a.datetime.to_unix() : (a._time || 0);
                const tb = b.datetime?.to_unix ? b.datetime.to_unix() : (b._time || 0);
                return tb - ta;
            });
        } catch (e) {}

        const total = notifs.length;
        this._notifTitle.text = `${t('NOTIFICATIONS')} (${total})`;
        this._clearBtn.visible = (total > 0);
        /* No notifications, no section: the reference has no "nothing to see"
         * card taking 150px off the top of the widget column. The header and
         * its Clear All come back the moment one arrives. */
        if (this._notifSection)
            this._notifSection.visible = total > 0;

        if (total === 0) {
            this._expandBtn.visible = false;
            const emptyCard = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mac-nc-card mac-nc-empty-card quick-toggle',
                x_expand: true,
                x_align: Clutter.ActorAlign.CENTER,
            });
            if (this._isLiquidGlassActive())
                emptyCard.add_style_class_name('quick-toggle');
            emptyCard.add_child(icon('nc:messages', 'mac-nc-empty-icon', 16));
            emptyCard.add_child(new St.Label({
                text: t('NO_NOTIFICATIONS'),
                style_class: 'mac-nc-empty-notif',
            }));
            this._notifList.add_child(emptyCard);
            return;
        }

        const maxVisible = this._notifsExpanded ? total : Math.min(3, total);
        this._expandBtn.visible = (total > 3);

        for (let i = 0; i < maxVisible; i++) {
            const notif = notifs[i];
            const card = this._buildNotificationCard(notif);
            this._notifList.add_child(card);
        }

        if (!this._notifsExpanded && total > 3) {
            const remaining = total - 3;
            const moreBtn = new St.Button({
                style_class: 'mac-nc-card mac-nc-more-notifs-btn quick-toggle',
                can_focus: true,
                reactive: true,
                x_expand: true,
            });
            if (this._isLiquidGlassActive())
                moreBtn.add_style_class_name('quick-toggle');
            const moreBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                x_align: Clutter.ActorAlign.CENTER,
            });
            moreBox.add_child(new St.Label({
                text: t('MORE_NOTIFS', remaining),
                style_class: 'mac-nc-more-label',
            }));
            moreBtn.set_child(moreBox);
            moreBtn.connect('clicked', () => {
                this._notifsExpanded = true;
                this._expandBtn.label = t('COLLAPSE');
                this._refreshNotifications();
            });
            this._notifList.add_child(moreBtn);
        }
    }

    _buildNotificationCard(notification) {
        const card = new St.Button({
            style_class: 'mac-nc-card mac-nc-notif-card quick-toggle',
            can_focus: true,
            reactive: true,
            x_expand: true,
        });
        if (this._isLiquidGlassActive())
            card.add_style_class_name('quick-toggle');

        const box = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });

        const topRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-notif-top',
            x_expand: true,
        });

        let gicon = notification.gicon || notification.icon;
        if (!gicon && notification.source?.icon) gicon = notification.source.icon;
        if (!gicon && notification.source?.gicon) gicon = notification.source.gicon;
        if (!gicon && notification.source?.app?.get_icon?.()) gicon = notification.source.app.get_icon();

        const appIcon = new St.Icon({
            gicon: gicon || Gio.ThemedIcon.new_with_default_fallbacks('dialog-information-symbolic'),
            style_class: 'mac-nc-notif-icon',
            icon_size: 16,
        });
        topRow.add_child(appIcon);

        const appTitle = notification.source?.title || notification.source?.name || notification.source?.app?.get_name?.() || 'Sistema';
        const appLabel = new St.Label({
            text: appTitle,
            style_class: 'mac-nc-notif-app',
            x_expand: true,
        });
        topRow.add_child(appLabel);

        let timeStr = t('NOW');
        try {
            if (notification.datetime) {
                const now = GLib.DateTime.new_now_local();
                const diffSec = now.difference(notification.datetime) / 1000000;
                if (diffSec < 60) {
                    timeStr = t('NOW');
                } else if (diffSec < 3600) {
                    timeStr = `${Math.floor(diffSec / 60)}m`;
                } else if (diffSec < 86400) {
                    timeStr = notification.datetime.format('%H:%M');
                } else {
                    timeStr = notification.datetime.format('%d/%m');
                }
            }
        } catch (e) {}
        const timeLabel = new St.Label({
            text: timeStr,
            style_class: 'mac-nc-notif-time',
        });
        topRow.add_child(timeLabel);

        const closeBtn = new St.Button({
            style_class: 'mac-nc-notif-close',
            can_focus: true,
            reactive: true,
        });
        closeBtn.set_child(icon('window-close-symbolic', 'mac-nc-mini-icon', 10));
        closeBtn.connect('clicked', () => {
            try {
                if (typeof notification.destroy === 'function') notification.destroy(1);
                else if (typeof notification.close === 'function') notification.close();
            } catch (e) {}
            this._refreshNotifications();
        });
        topRow.add_child(closeBtn);
        box.add_child(topRow);

        const titleText = notification.title || notification.summary || '';
        if (titleText) {
            const title = new St.Label({
                text: titleText,
                style_class: 'mac-nc-notif-title',
            });
            title.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            box.add_child(title);
        }

        const bodyText = notification.bannerBodyText || notification.body || '';
        if (bodyText) {
            const body = new St.Label({
                text: bodyText,
                style_class: 'mac-nc-notif-body',
            });
            body.clutter_text.line_wrap = true;
            body.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            box.add_child(body);
        }

        card.set_child(box);
        card.connect('clicked', () => {
            try {
                if (typeof notification.activate === 'function') notification.activate();
                else if (typeof notification.source?.open === 'function') notification.source.open();
            } catch (e) {}
            this._dateMenu?.menu?.close();
        });
        return card;
    }

    _clearAllNotifications() {
        /* GNOME Shell 51 keeps the live notifications on the message tray
         * sources; the old message-list model no longer exists. Destroying the
         * notifications is what actually clears them, and the notification-
         * removed handlers would rebuild the list once per notification, so
         * they are muted until the sweep is over. */
        this._suppressNotifRefresh = true;
        try {
            const sources = Main.messageTray?.getSources?.() || [];
            for (const src of sources) {
                for (const n of [...(src.notifications || [])]) {
                    try {
                        n.destroy();
                    } catch (e) {}
                }
            }
        } catch (e) {}
        try {
            const notifSection = Main.panel.statusArea.dateMenu?._messageList?._notificationSection;
            if (notifSection?.clear) notifSection.clear();
            else if (notifSection?._model?.clear) notifSection._model.clear();
        } catch (e) {}
        this._suppressNotifRefresh = false;
        this._refreshNotifications();
    }

    /* ---------------------------------------------------------------------
     * The reference widgets: analog clock, compact weather, wide calendar,
     * tall forecast — plus the sheet behind the "Edit Widgets" pill.
     * ------------------------------------------------------------------- */

    /* Analog clock, drawn with Cairo: sixty tick marks would be sixty actors,
     * and a DrawingArea repaints once a second for free. */
    _buildClockCard() {
        const card = new St.Button({
            style_class: 'mac-nc-card mac-nc-square mac-nc-clock-card quick-toggle',
            can_focus: true,
            reactive: true,
            x_expand: false,
        });

        const face = new St.DrawingArea({
            style_class: 'mac-nc-clock-face',
            x_expand: true,
            y_expand: true,
            x_align: Clutter.ActorAlign.FILL,
            y_align: Clutter.ActorAlign.FILL,
        });
        face.connect('repaint', () => this._drawClock(face));
        card.set_child(face);
        this._clockFace = face;
        /* Fixed geometry in JS: the theme's `.mac-nc-square` width/height is a
         * percentage declaration that this St parser drops, so the two squares
         * of the top row are sized here instead of trusting CSS. */
        card.width = 169;
        card.height = 168;

        this._clockTickId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            if (this._dead)
                return GLib.SOURCE_REMOVE;
            try {
                this._clockFace?.queue_repaint();
            } catch (e) {}
            return GLib.SOURCE_CONTINUE;
        });
        return card;
    }

    _drawClock(area) {
        let cr = null;
        try {
            cr = area.get_context();
            const [w, h] = area.get_surface_size();
            if (!w || !h)
                return;
            const cx = w / 2;
            const cy = h / 2;
            const r = Math.min(w, h) / 2 - 2;
            const now = GLib.DateTime.new_now_local();
            const hour = now.get_hour() % 12;
            const minute = now.get_minute();
            const second = now.get_second();

            cr.setLineCap(Cairo.LineCap.ROUND);

            /* Minute ticks: long and bright on the hours, hairline between. */
            for (let i = 0; i < 60; i++) {
                const a = i / 60 * Math.PI * 2;
                const major = i % 5 === 0;
                const len = major ? r * 0.06 : r * 0.032;
                const r0 = r * 0.93;
                const r1 = r0 - len;
                cr.setLineWidth(major ? 1.8 : 1.0);
                cr.setSourceRGBA(1, 1, 1, major ? 0.85 : 0.32);
                cr.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
                cr.lineTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1);
                cr.stroke();
            }

            /* The numbers, centred on their own glyph box. */
            cr.selectFontFace('Inter', Cairo.FontSlant.NORMAL, Cairo.FontWeight.NORMAL);
            cr.setFontSize(r * 0.2);
            cr.setSourceRGBA(1, 1, 1, 0.96);
            for (let n = 1; n <= 12; n++) {
                const a = n / 12 * Math.PI * 2;
                const rr = r * 0.72;
                const s = String(n);
                const ext = cr.textExtents(s);
                cr.moveTo(cx + Math.sin(a) * rr - ext.width / 2 - ext.xBearing,
                    cy - Math.cos(a) * rr + ext.height / 2 - ext.yBearing);
                cr.showText(s);
            }

            const hand = (angle, len, width, alpha) => {
                cr.setLineWidth(width);
                cr.setSourceRGBA(1, 1, 1, alpha);
                cr.moveTo(cx - Math.sin(angle) * r * 0.12, cy + Math.cos(angle) * r * 0.12);
                cr.lineTo(cx + Math.sin(angle) * len, cy - Math.cos(angle) * len);
                cr.stroke();
            };
            const aH = (hour + minute / 60) / 12 * Math.PI * 2;
            const aM = (minute + second / 60) / 60 * Math.PI * 2;
            const aS = second / 60 * Math.PI * 2;
            hand(aH, r * 0.44, r * 0.085, 1);
            hand(aM, r * 0.66, r * 0.055, 1);
            hand(aS, r * 0.78, 1.1, 0.9);

            cr.setSourceRGBA(1, 1, 1, 1);
            cr.arc(cx, cy, r * 0.035, 0, Math.PI * 2);
            cr.fill();
        } catch (e) {
            /* A repaint must never throw into the compositor. */
        } finally {
            try {
                cr?.$dispose();
            } catch (e) {}
        }
    }

    /* Compact weather: city + condition glyph, the big temperature, the day's
     * high/low, and the two lines the reference puts under them. */
    _buildWeatherMiniCard() {
        const card = new St.Button({
            style_class: 'mac-nc-card mac-nc-square mac-nc-weather-mini quick-toggle',
            can_focus: true,
            reactive: true,
            x_expand: false,
        });
        card.width = 169;
        card.height = 168;

        const box = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-card-inner mac-nc-wm',
            x_expand: true,
            y_expand: true,
        });

        const top = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_expand: true,
            style_class: 'mac-nc-wm-top',
        });
        const cityRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_expand: true,
            style_class: 'mac-nc-wm-cityrow',
        });
        this._wmCity = new St.Label({text: '—', style_class: 'mac-nc-wm-city'});
        this._wmCity.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        cityRow.add_child(this._wmCity);
        const locIcon = icon('find-location-symbolic', 'mac-nc-wm-loc', 9);
        cityRow.add_child(locIcon);
        top.add_child(cityRow);

        this._wmIcon = icon('weather-clear-night-symbolic', 'mac-nc-wm-icon', 18);
        this._wmIcon.x_align = Clutter.ActorAlign.END;
        top.add_child(this._wmIcon);
        box.add_child(top);

        const mid = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_expand: true,
            style_class: 'mac-nc-wm-mid',
        });
        this._wmTemp = new St.Label({
            text: '--°',
            style_class: 'mac-nc-wm-temp',
            x_expand: true,
            y_align: Clutter.ActorAlign.START,
        });
        mid.add_child(this._wmTemp);

        const hilo = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-wm-hilo',
            y_align: Clutter.ActorAlign.END,
            x_align: Clutter.ActorAlign.END,
        });
        this._wmHi = new St.Label({text: '↑--°', style_class: 'mac-nc-wm-hi', x_align: Clutter.ActorAlign.END});
        this._wmLo = new St.Label({text: '↓--°', style_class: 'mac-nc-wm-lo', x_align: Clutter.ActorAlign.END});
        hilo.add_child(this._wmHi);
        hilo.add_child(this._wmLo);
        mid.add_child(hilo);
        box.add_child(mid);

        const rows = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-wm-rows',
            x_expand: true,
            y_expand: true,
            y_align: Clutter.ActorAlign.END,
        });
        const addRow = key => {
            const row = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mac-nc-wm-row',
                x_expand: true,
            });
            row.add_child(new St.Label({text: key, style_class: 'mac-nc-wm-key'}));
            const value = new St.Label({text: '—', style_class: 'mac-nc-wm-val', x_expand: true});
            value.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            row.add_child(value);
            rows.add_child(row);
            return value;
        };
        this._wmPrecip = addRow(t('PRECIPITATION'));
        this._wmWind = addRow(t('WIND'));
        box.add_child(rows);

        card.set_child(box);
        return card;
    }

    _rule() {
        return new St.Widget({style_class: 'mac-nc-rule', x_expand: true, height: 1});
    }

    /* Tall forecast: current conditions, the next six hours, the next five
     * days with a range bar each — the layout of the reference. */
    _buildWeatherDetailCard() {
        const card = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-card mac-nc-wide mac-nc-weather-card mac-nc-wcard quick-toggle',
            reactive: true,
            x_expand: true,
        });

        const cur = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-wcur',
            x_expand: true,
        });
        const curLeft = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        /* No city line and no location glyph: the reference widget puts the
         * big temperature alone on the left (the compact pod above still
         * carries the city name). */
        this._weatherCity = new St.Label({text: '—', style_class: 'mac-nc-weather-city'});
        this._weatherCity.clutter_text.ellipsize = Pango.EllipsizeMode.END;

        this._weatherTemp = new St.Label({text: '--°', style_class: 'mac-nc-weather-temp'});
        curLeft.add_child(this._weatherTemp);
        cur.add_child(curLeft);

        const curRight = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-wcur-right',
            x_align: Clutter.ActorAlign.END,
        });
        this._weatherIcon = icon('weather-clear-symbolic', 'mac-nc-weather-big-icon', 26);
        this._weatherIcon.x_align = Clutter.ActorAlign.END;
        this._weatherCondName = new St.Label({
            text: '—',
            style_class: 'mac-nc-wcond',
            x_align: Clutter.ActorAlign.END,
        });
        this._weatherHiLo = new St.Label({
            text: 'H:-- L:--',
            style_class: 'mac-nc-whilo',
            x_align: Clutter.ActorAlign.END,
        });
        /* No big condition glyph: the reference has just "Clear" over
         * "H:25° L:14°" on the right. The actor is still created so the
         * refresher keeps a valid target. */
        curRight.add_child(this._weatherCondName);
        curRight.add_child(this._weatherHiLo);
        cur.add_child(curRight);
        card.add_child(cur);

        card.add_child(this._rule());

        this._forecastRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-hrow',
            x_expand: true,
        });
        card.add_child(this._forecastRow);

        card.add_child(this._rule());

        this._dailyBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-daily',
            x_expand: true,
        });
        card.add_child(this._dailyBox);
        return card;
    }

    _buildEditPill() {
        const btn = new St.Button({
            style_class: 'mac-nc-edit-pill',
            can_focus: true,
            reactive: true,
            x_align: Clutter.ActorAlign.CENTER,
            /* Liquid Glass blanks the background of anything it samples in the
             * menu; the marker string makes it skip this actor and the colour
             * after it is the one that sticks. */
            style: `${LG_OVERRIDE} background-color: rgba(255, 255, 255, 0.16) !important;`,
        });
        btn.set_child(new St.Label({text: t('EDIT_WIDGETS'), style_class: 'mac-nc-edit-label'}));
        btn.connect('clicked', () => this._toggleGallery());
        return btn;
    }

    /* The sheet: the optional pods, each with a switch. It replaces the widget
     * grid while it is open, which is what the reference's "Edit Widgets"
     * button does on the Mac. */
    _buildGallery() {
        const sheet = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-gallery',
            x_expand: true,
        });

        const head = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-gallery-head',
            x_expand: true,
        });
        head.add_child(new St.Label({
            text: t('WIDGETS'),
            style_class: 'mac-nc-gallery-title',
            x_expand: true,
        }));
        const done = new St.Button({
            style_class: 'mac-nc-gallery-done',
            can_focus: true,
            reactive: true,
        });
        done.set_child(new St.Label({text: t('DONE'), style_class: 'mac-nc-gallery-done-label'}));
        done.connect('clicked', () => this._toggleGallery(false));
        head.add_child(done);
        sheet.add_child(head);

        const list = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-gallery-list',
            x_expand: true,
        });
        const entries = [
            ['reminders', 'nc:reminders', t('TASKS')],
            ['music', 'audio-x-generic-symbolic', t('MUSIC')],
            ['battery', 'nc:battery', t('BATTERY')],
            ['system', 'nc:chart', t('PERFORMANCE')],
            ['worldclock', 'nc:worldclock', t('WORLD_CLOCK')],
        ];
        this._galleryRows = {};
        for (const [key, iconName, label] of entries) {
            const row = new St.Button({
                style_class: 'mac-nc-gallery-row',
                can_focus: true,
                reactive: true,
                x_expand: true,
            });
            const box = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mac-nc-gallery-row-box',
                x_expand: true,
            });
            box.add_child(icon(iconName, 'mac-nc-gallery-icon', 16));
            box.add_child(new St.Label({
                text: label,
                style_class: 'mac-nc-gallery-label',
                x_expand: true,
            }));
            const sw = this._buildSwitch();
            box.add_child(sw.actor);
            row.set_child(box);
            row.connect('clicked', () => {
                this._podState = this._podState || this._readPodState();
                this._podState[key] = !this._podState[key];
                this._writePodState();
                this._applyPodState();
            });
            list.add_child(row);
            this._galleryRows[key] = {row, sw};
        }
        sheet.add_child(list);
        return sheet;
    }

    /* A range bar drawn with Cairo. The track+fill pair of St.Widgets did not
     * work on this box: the track's width did not stick, so every row ended up
     * with a track as wide as its own white segment and the segments never
     * lined up with each other or with the ends of the bar. One DrawingArea per
     * row, with the two fractions known up front, is exact. */
    _buildRangeBar(offFrac, lenFrac, width) {
        const area = new St.DrawingArea({
            style_class: 'mac-nc-bar',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        area.width = width;
        area.height = 5;
        const off = Math.max(0, Math.min(1, offFrac));
        const len = Math.max(0.05, Math.min(1 - off, lenFrac));
        area.connect('repaint', () => {
            let cr = null;
            try {
                cr = area.get_context();
                const [w, h] = area.get_surface_size();
                const r = h / 2;
                const capsule = (x, ww) => {
                    cr.newSubPath();
                    cr.arc(x + ww - r, r, r, -Math.PI / 2, Math.PI / 2);
                    cr.arc(x + r, r, r, Math.PI / 2, 3 * Math.PI / 2);
                    cr.closePath();
                };
                cr.setSourceRGBA(1, 1, 1, 0.18);
                capsule(0, w);
                cr.fill();
                cr.setSourceRGBA(1, 1, 1, 1);
                capsule(off * w, len * w);
                cr.fill();
            } catch (e) {
                /* a repaint must never throw into the compositor */
            } finally {
                try {
                    cr?.$dispose();
                } catch (e) {}
            }
        });
        return area;
    }

    /* The switch is drawn, not assembled from a bin and a widget: St.Bin and
     * Clutter.BinLayout both insisted on centring the knob inside the track
     * (measured: 14px of margin on each side), and the track's CSS fill was
     * blanked by Liquid Glass. Cairo has no such opinions. */
    _buildSwitch() {
        let on = false;
        const area = new St.DrawingArea({
            style_class: 'mac-nc-switch',
            x_align: Clutter.ActorAlign.END,
            y_align: Clutter.ActorAlign.CENTER,
        });
        area.width = 34;
        area.height = 20;

        area.connect('repaint', () => {
            let cr = null;
            try {
                cr = area.get_context();
                const [w, h] = area.get_surface_size();
                const r = h / 2;
                const round = (x, y, ww, hh, rr) => {
                    cr.newSubPath();
                    cr.arc(x + ww - rr, y + rr, rr, -Math.PI / 2, 0);
                    cr.arc(x + ww - rr, y + hh - rr, rr, 0, Math.PI / 2);
                    cr.arc(x + rr, y + hh - rr, rr, Math.PI / 2, Math.PI);
                    cr.arc(x + rr, y + rr, rr, Math.PI, 3 * Math.PI / 2);
                    cr.closePath();
                };
                if (on)
                    cr.setSourceRGBA(0.19, 0.82, 0.35, 1);
                else
                    cr.setSourceRGBA(1, 1, 1, 0.22);
                round(0, 0, w, h, r);
                cr.fill();
                cr.setSourceRGBA(1, 1, 1, 1);
                cr.arc(on ? w - r : r, h / 2, r - 3, 0, Math.PI * 2);
                cr.fill();
            } catch (e) {
                /* a repaint must never throw into the compositor */
            } finally {
                try {
                    cr?.$dispose();
                } catch (e) {}
            }
        });

        return {
            actor: area,
            set(v) {
                on = !!v;
                try {
                    area.queue_repaint();
                } catch (e) {}
            },
        };
    }

    _toggleGallery(force) {
        try {
            this._galleryLog = `${new Date().toISOString()} force=${force} before=${this._gallery?.visible}\n${new Error().stack}\n`;
        } catch (e) {}
        try {
            const open = typeof force === 'boolean' ? force : !this._gallery.visible;
            this._gallery.visible = open;
            this._grid.visible = !open;
            this._editPill.visible = !open;
            if (open)
                this._applyPodState();
        } catch (e) {}
    }

    _podStatePath() {
        const dir = GLib.build_filenamev([GLib.get_user_config_dir(), 'pulsar-cc']);
        GLib.mkdir_with_parents(dir, 0o755);
        return GLib.build_filenamev([dir, 'widgets.json']);
    }

    _readPodState() {
        const state = {
            music: false,
            battery: false,
            system: false,
            reminders: false,
            worldclock: false,
        };
        try {
            const path = this._podStatePath();
            if (GLib.file_test(path, GLib.FileTest.EXISTS)) {
                const [ok, bytes] = GLib.file_get_contents(path);
                if (ok) {
                    const data = JSON.parse(new TextDecoder().decode(bytes));
                    for (const key of Object.keys(state)) {
                        if (typeof data[key] === 'boolean')
                            state[key] = data[key];
                    }
                }
            }
        } catch (e) {}
        return state;
    }

    _writePodState() {
        try {
            GLib.file_set_contents(this._podStatePath(), JSON.stringify(this._podState || {}));
        } catch (e) {}
    }

    _applyPodState() {
        if (!this._pods)
            return;
        if (!this._podState)
            this._podState = this._readPodState();
        for (const [key, card] of Object.entries(this._pods)) {
            if (!card)
                continue;
            const on = !!this._podState[key];
            try {
                card.visible = on;
            } catch (e) {}
            try {
                this._galleryRows?.[key]?.sw.set(on);
            } catch (e) {}
        }
        try {
            this._podsRow.visible = !!(this._podState.music || this._podState.battery);
        } catch (e) {}
    }

    _hourLabel(h) {
        const ap = h >= 12 ? 'PM' : 'AM';
        const h12 = h % 12 === 0 ? 12 : h % 12;
        return `${h12}${ap}`;
    }

    _dayLabel(iso) {
        try {
            const [y, m, d] = String(iso).split('-').map(Number);
            if (!y || !m || !d)
                return String(iso);
            /* Noon, so no timezone can push the date to the day before. */
            const dt = GLib.DateTime.new(GLib.TimeZone.new_local(), y, m, d, 12, 0, 0);
            return (dt && dt.format('%a')) || String(iso);
        } catch (e) {
            return String(iso);
        }
    }

    /* At night the clear sky is a moon, exactly as in the reference. */
    _weatherIconName(code, atHour) {
        const info = this._getWeatherIconAndName(code);
        if (code === 0 || code === 1) {
            const h = atHour ?? GLib.DateTime.new_now_local().get_hour();
            if (h < 6 || h >= 18)
                return code === 0 ? 'weather-clear-night-symbolic' : 'weather-few-clouds-night-symbolic';
        }
        return info.icon;
    }

    /* 2. Calendar Widget (Real Interactive Month Grid) */
    _buildCalendarCard() {
        const card = new St.Button({
            style_class: 'mac-nc-card mac-nc-wide mac-nc-calendar-card quick-toggle',
            can_focus: true,
            reactive: true,
            x_expand: true,
        });

        const box = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-card-inner mac-nc-cal-wide',
            x_expand: true,
            y_expand: true,
        });

        /* Left column: the weekday, the day number, today's events — the
         * three lines the reference stacks on the left of the grid. */
        const left = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-cal-left',
            y_expand: true,
        });
        this._calWeekday = new St.Label({text: '', style_class: 'mac-nc-cal-weekday'});
        this._calBigDay = new St.Label({text: '', style_class: 'mac-nc-cal-bigday'});
        this._calEventText = new St.Label({
            text: t('NO_EVENTS'),
            style_class: 'mac-nc-cal-event',
        });
        this._calEventText.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        left.add_child(this._calWeekday);
        left.add_child(this._calBigDay);
        left.add_child(this._calEventText);
        box.add_child(left);

        const right = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-cal-right',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._calMonthHeader = new St.Label({
            text: '',
            style_class: 'mac-nc-cal-month-title',
        });
        right.add_child(this._calMonthHeader);

        // Day of week labels, Sunday first — the order of the reference.
        const headerRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-cal-row mac-nc-cal-headrow',
            x_expand: true,
        });
        const dayHeaders = t('CAL_DAYS');
        for (const h of dayHeaders) {
            headerRow.add_child(new St.Label({
                text: h,
                style_class: 'mac-nc-cal-header-day',
            }));
        }
        right.add_child(headerRow);

        this._calGrid = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-cal-grid',
            x_expand: true,
        });
        right.add_child(this._calGrid);

        box.add_child(right);
        card.set_child(box);
        /* A click opens this card's own panel (Fase 2): launching GNOME Calendar
         * moved inside it, so the widget behaves like every other one. */
        return card;
    }

    _refreshCalendar() {
        if (!this._isAlive()) return;
        const now = GLib.DateTime.new_now_local();
        const year = now.get_year();
        const month = now.get_month(); // 1-12
        const todayDay = now.get_day_of_month();

        if (this._calMonthHeader) {
            const monthName = now.format('%B') || '';
            this._calMonthHeader.text = monthName.toUpperCase();
        }
        if (this._calWeekday) {
            const dayName = now.format('%A') || '';
            this._calWeekday.text = dayName.toUpperCase();
        }
        if (this._calBigDay)
            this._calBigDay.text = String(todayDay);

        if (this._calGrid) {
            this._calGrid.destroy_all_children();

            const firstDay = new Date(year, month - 1, 1).getDay(); // 0 is Sun
            const startCol = firstDay; // Sunday is the first column, as in the reference
            const daysInMonth = new Date(year, month, 0).getDate();
            const daysInPrevMonth = new Date(year, month - 1, 0).getDate();

            let rowBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mac-nc-cal-row',
                x_expand: true,
                x_align: Clutter.ActorAlign.CENTER,
            });

            // Prev month trailing
            for (let i = startCol - 1; i >= 0; i--) {
                const cell = new St.Bin({style_class: 'mac-nc-cal-cell'});
                cell.set_child(new St.Label({
                    text: String(daysInPrevMonth - i),
                    style_class: 'mac-nc-cal-day-label mac-nc-cal-other-month',
                }));
                rowBox.add_child(cell);
            }

            // Current month days
            for (let d = 1; d <= daysInMonth; d++) {
                const isToday = (d === todayDay);
                const cell = new St.Bin({style_class: 'mac-nc-cal-cell'});

                if (isToday) {
                    const bubble = new St.Bin({
                        style_class: 'mac-nc-cal-today-bubble',
                        /* Liquid Glass erases the background of everything
                         * inside a pod: the marker makes it skip this one,
                         * and the colour after it is the one that sticks.
                         * White with a black number, as in the reference. */
                        style: `${LG_OVERRIDE} background-color: #ffffff !important;`,
                        x_align: Clutter.ActorAlign.CENTER,
                        y_align: Clutter.ActorAlign.CENTER,
                    });
                    bubble.set_child(new St.Label({
                        text: String(d),
                        style_class: 'mac-nc-cal-day-label mac-nc-cal-today-num',
                    }));
                    cell.set_child(bubble);
                } else {
                    cell.set_child(new St.Label({
                        text: String(d),
                        style_class: 'mac-nc-cal-day-label',
                    }));
                }

                rowBox.add_child(cell);

                if (rowBox.get_n_children() === 7) {
                    this._calGrid.add_child(rowBox);
                    rowBox = new St.BoxLayout({
                        orientation: Clutter.Orientation.HORIZONTAL,
                        style_class: 'mac-nc-cal-row',
                        x_expand: true,
                        x_align: Clutter.ActorAlign.CENTER,
                    });
                }
            }

            // Next month leading
            let nextD = 1;
            while (rowBox.get_n_children() > 0 && rowBox.get_n_children() < 7) {
                const cell = new St.Bin({style_class: 'mac-nc-cal-cell'});
                cell.set_child(new St.Label({
                    text: String(nextD++),
                    style_class: 'mac-nc-cal-day-label mac-nc-cal-other-month',
                }));
                rowBox.add_child(cell);
            }
            if (rowBox.get_n_children() > 0) {
                this._calGrid.add_child(rowBox);
            }
        }

        if (this._calEventText) {
            if (this._calendarEvents && this._calendarEvents.length > 0) {
                const first = this._calendarEvents[0];
                const summary = first[1] || t('SCHEDULED');
                this._calEventText.text = summary;
            } else {
                this._calEventText.text = t('NO_EVENTS');
            }
        }
    }

    /* 3. Tasks Widget (Square) */
    _buildRemindersCard() {
        const card = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-card mac-nc-square mac-nc-reminders-card quick-toggle',
            reactive: true,
            x_expand: false,
        });

        const header = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-card-header',
        });
        const reminderIcon = icon('object-select-symbolic', 'mac-nc-reminders-icon-bg', 12);
        try {
            /* Same as the calendar bubble: the glass would erase the orange. */
            reminderIcon.set_style(`${LG_OVERRIDE} background-color: #ff9f0a !important;`);
        } catch (e) {}
        header.add_child(reminderIcon);
        header.add_child(new St.Label({
            text: t('TASKS'),
            style_class: 'mac-nc-card-title',
        }));
        card.add_child(header);

        const spacer = new St.Widget({y_expand: true});
        card.add_child(spacer);

        const list = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-reminders-list',
        });

        const row = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-card-header',
        });
        row.add_child(icon('emblem-ok-symbolic', 'mac-nc-check-icon', 14));
        const statusLabel = new St.Label({
            text: t('ALL_DONE'),
            style_class: 'mac-nc-reminders-status',
        });
        statusLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        statusLabel.clutter_text.line_wrap = false;
        row.add_child(statusLabel);
        list.add_child(row);

        const subLabel = new St.Label({
            text: t('NO_TASKS'),
            style_class: 'mac-nc-reminders-sub',
        });
        subLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        subLabel.clutter_text.line_wrap = false;
        list.add_child(subLabel);
        card.add_child(list);
        return card;
    }

    /* 4. Performance Widget (Wide Card) */
    _buildSystemActivityCard() {
        const card = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-card mac-nc-wide mac-nc-stocks-card quick-toggle',
            reactive: true,
            x_expand: true,
        });

        const header = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-card-header',
            x_expand: true,
        });
        header.add_child(icon('utilities-system-monitor-symbolic', 'mac-nc-stocks-icon', 14));
        header.add_child(new St.Label({
            text: t('PERFORMANCE'),
            style_class: 'mac-nc-card-title',
            x_expand: true,
        }));
        header.add_child(new St.Label({
            text: t('OPTIMAL'),
            style_class: 'mac-nc-stocks-status',
        }));
        card.add_child(header);

        const row = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-stocks-row',
            x_expand: true,
        });

        // CPU
        const cpuCol = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mac-nc-stock-col', x_expand: true});
        cpuCol.add_child(new St.Label({text: t('CPU'), style_class: 'mac-nc-stock-sym'}));
        this._cpuVal = new St.Label({text: '12%', style_class: 'mac-nc-stock-price'});
        cpuCol.add_child(this._cpuVal);
        cpuCol.add_child(new St.Label({text: 'Normal', style_class: 'mac-nc-stock-delta positive'}));
        row.add_child(cpuCol);

        // Memory
        const memCol = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mac-nc-stock-col', x_expand: true});
        memCol.add_child(new St.Label({text: t('MEMORY'), style_class: 'mac-nc-stock-sym'}));
        this._memVal = new St.Label({text: '4.2 GB', style_class: 'mac-nc-stock-price'});
        memCol.add_child(this._memVal);
        memCol.add_child(new St.Label({text: t('FREE'), style_class: 'mac-nc-stock-delta positive'}));
        row.add_child(memCol);

        // Uptime
        const upCol = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mac-nc-stock-col', x_expand: true});
        upCol.add_child(new St.Label({text: t('UPTIME'), style_class: 'mac-nc-stock-sym'}));
        this._uptimeVal = new St.Label({text: '2h 15m', style_class: 'mac-nc-stock-price'});
        upCol.add_child(this._uptimeVal);
        upCol.add_child(new St.Label({text: 'Pulsar OS', style_class: 'mac-nc-stock-delta positive'}));
        row.add_child(upCol);

        card.add_child(row);
        return card;
    }

    /* Reads what the Performance and Battery panels show. The values are kept
     * on the instance (`_sys`) instead of only being written into the card's
     * labels: the panels are snapshots that also refresh while open. */
    _refreshBatteryAndSystem() {
        if (!this._isAlive()) return;
        // Read CPU (the difference between two samples: the first of a session
        // has nothing to compare against and is skipped)
        try {
            const [ok, contents] = GLib.file_get_contents('/proc/stat');
            if (ok) {
                const line = new TextDecoder().decode(contents).split('\n')[0];
                const parts = line.split(/\s+/).slice(1).map(Number);
                const idle = parts[3] + (parts[4] || 0);
                const total = parts.reduce((a, b) => a + b, 0);

                if (this._lastCpuTotal > 0) {
                    const diffTotal = total - this._lastCpuTotal;
                    const diffIdle = idle - this._lastCpuIdle;
                    if (diffTotal > 0) {
                        const usage = Math.round(100 * (1 - diffIdle / diffTotal));
                        this._sys.cpu = usage;
                        if (this._cpuVal) this._cpuVal.text = `${usage}%`;
                    }
                }
                this._lastCpuTotal = total;
                this._lastCpuIdle = idle;
            }
        } catch (e) {}

        // Read Memory: free and total, so the panel can show "used of total"
        try {
            const [ok, contents] = GLib.file_get_contents('/proc/meminfo');
            if (ok) {
                const text = new TextDecoder().decode(contents);
                const availMatch = text.match(/MemAvailable:\s+(\d+)\s+kB/);
                const totalMatch = text.match(/MemTotal:\s+(\d+)\s+kB/);
                const toGb = v => parseInt(v, 10) / (1024 * 1024);
                if (availMatch) {
                    this._sys.memFree = toGb(availMatch[1]);
                    if (this._memVal) this._memVal.text = `${this._sys.memFree.toFixed(1)} GB`;
                }
                if (totalMatch) this._sys.memTotal = toGb(totalMatch[1]);
            }
        } catch (e) {}

        // Read Uptime
        try {
            const [ok, contents] = GLib.file_get_contents('/proc/uptime');
            if (ok) {
                const seconds = Math.floor(parseFloat(new TextDecoder().decode(contents).split(' ')[0]));
                const hours = Math.floor(seconds / 3600);
                const mins = Math.floor((seconds % 3600) / 60);
                this._sys.uptime = `${hours}h ${mins}m`;
                if (this._uptimeVal) this._uptimeVal.text = this._sys.uptime;
            }
        } catch (e) {}

        // Load average: the three standard samples (1, 5 and 15 minutes)
        try {
            const [ok, contents] = GLib.file_get_contents('/proc/loadavg');
            if (ok) {
                const p = new TextDecoder().decode(contents).trim().split(/\s+/);
                this._sys.load = `${p[0]}  ${p[1]}  ${p[2]}`;
            }
        } catch (e) {}

        this._queryBatteryDevices();
    }

    _queryBatteryDevices() {
        try {
            Gio.DBus.system.call('org.freedesktop.UPower', '/org/freedesktop/UPower',
                'org.freedesktop.UPower', 'EnumerateDevices', null,
                GLib.VariantType.new('(ao)'), NONE, -1, null, (conn, res) => {
                    try {
                        const paths = conn.call_finish(res).deepUnpack()[0];
                        const devices = [];

                        let pending = paths.length;
                        if (pending === 0) {
                            this._updateBatteryUI(devices);
                            return;
                        }

                        for (const path of paths) {
                            conn.call('org.freedesktop.UPower', path,
                                'org.freedesktop.DBus.Properties', 'GetAll',
                                GLib.Variant.new('(s)', ['org.freedesktop.UPower.Device']),
                                GLib.VariantType.new('(a{sv})'), NONE, -1, null, (c, r) => {
                                    pending--;
                                    try {
                                        const props = c.call_finish(r).deepUnpack()[0];
                                        const type = props['Type']?.deepUnpack() ?? 0;
                                        const percentage = Math.round(props['Percentage']?.deepUnpack() ?? 0);
                                        const state = props['State']?.deepUnpack() ?? 0;
                                        const model = props['Model']?.deepUnpack() ?? '';
                                        const isPresent = props['IsPresent']?.deepUnpack() ?? true;

                                        if (isPresent && (type === 2 || type === 5 || type === 6 || type === 9)) {
                                            let iconName = 'battery-good-symbolic';
                                            let name = model || t('BATTERY');
                                            if (type === 5) { iconName = 'input-mouse-symbolic'; name = model || 'Mouse'; }
                                            else if (type === 6) { iconName = 'input-keyboard-symbolic'; name = model || 'Keyboard'; }
                                            else if (type === 9) { iconName = 'audio-headphones-symbolic'; name = model || 'Headset'; }
                                            else if (state === 1) { iconName = 'battery-good-charging-symbolic'; }

                                            devices.push({name, percentage, iconName, state, type});
                                        }
                                    } catch (e) {}

                                    if (pending === 0) {
                                        this._updateBatteryUI(devices);
                                    }
                                });
                        }
                    } catch (e) {
                        this._updateBatteryUI([]);
                    }
                });
        } catch (e) {
            this._updateBatteryUI([]);
        }
    }

    _updateBatteryUI(devices) {
        if (!this._isAlive()) return;
        /* Kept for the battery panel; the card is rebuilt from the same list. */
        this._batteryDevices = devices;
        if (!this._batteryList) return;
        this._batteryList.destroy_all_children();

        if (devices.length === 0) {
            const row = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mac-nc-battery-row',
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
            });
            row.add_child(icon('ac-adapter-symbolic', 'mac-nc-device-icon', 14));
            const devLabel = new St.Label({
                text: 'Alimentación CA',
                style_class: 'mac-nc-device-name',
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
            });
            devLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            devLabel.clutter_text.line_wrap = false;
            devLabel.set_style('max-width: 65px;');
            row.add_child(devLabel);
            const levelLabel = new St.Label({
                text: '100%',
                style_class: 'mac-nc-device-level',
                x_align: Clutter.ActorAlign.END,
                y_align: Clutter.ActorAlign.CENTER,
            });
            levelLabel.set_style('min-width: 38px; text-align: right;');
            row.add_child(levelLabel);
            this._batteryList.add_child(row);
            return;
        }

        for (const dev of devices) {
            const row = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'mac-nc-battery-row',
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
            });
            row.add_child(icon(dev.iconName, 'mac-nc-device-icon', 14));
            const devLabel = new St.Label({
                text: dev.name,
                style_class: 'mac-nc-device-name',
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
            });
            devLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            devLabel.clutter_text.line_wrap = false;
            devLabel.set_style('max-width: 65px;');
            row.add_child(devLabel);
            const levelLabel = new St.Label({
                text: `${dev.percentage}%`,
                style_class: 'mac-nc-device-level',
                x_align: Clutter.ActorAlign.END,
                y_align: Clutter.ActorAlign.CENTER,
            });
            levelLabel.set_style('min-width: 38px; text-align: right;');
            row.add_child(levelLabel);
            this._batteryList.add_child(row);
        }
    }

    /* 5. Weather Widget (Wide Card) */
    _buildWeatherCard() {
        const card = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-card mac-nc-wide mac-nc-weather-card quick-toggle',
            reactive: true,
            x_expand: true,
        });

        const topRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_expand: true,
        });

        const cityBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        this._weatherCity = new St.Label({text: '', style_class: 'mac-nc-weather-city'});
        this._weatherCond = new St.Label({text: '—', style_class: 'mac-nc-weather-condition'});
        cityBox.add_child(this._weatherCity);
        cityBox.add_child(this._weatherCond);
        topRow.add_child(cityBox);

        this._weatherTemp = new St.Label({text: '--°', style_class: 'mac-nc-weather-temp'});
        topRow.add_child(this._weatherTemp);

        this._weatherIcon = icon('weather-clear-symbolic', 'mac-nc-weather-big-icon', 28);
        topRow.add_child(this._weatherIcon);
        card.add_child(topRow);

        this._forecastRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-weather-forecast-row',
            x_expand: true,
        });
        card.add_child(this._forecastRow);
        return card;
    }

    /* The city of the weather card, in order of authority:
     *  1. the location configured in the shell/Weather (the same one the
     *     calendar popover uses), when the user has set one;
     *  2. the last position resolved from the network, cached on disk;
     *  3. a fresh IP lookup, cached for a day.
     * The old hardcoded "A Coruña" was the mockup's city: it is kept only as
     * the last resort when there is no network at all. */
    _locationCachePath() {
        const dir = GLib.build_filenamev([GLib.get_user_config_dir(), 'pulsar-cc']);
        GLib.mkdir_with_parents(dir, 0o755);
        return GLib.build_filenamev([dir, 'posizione.json']);
    }

    _readLocationCache() {
        try {
            const path = this._locationCachePath();
            if (!GLib.file_test(path, GLib.FileTest.EXISTS))
                return null;
            const [ok, contents] = GLib.file_get_contents(path);
            if (!ok)
                return null;
            const data = JSON.parse(new TextDecoder().decode(contents));
            const lat = Number(data.lat);
            const lon = Number(data.lon);
            if (!Number.isFinite(lat) || !Number.isFinite(lon))
                return null;
            return {
                name: String(data.name || ''),
                lat,
                lon,
                ts: Number(data.ts) || 0,
                fixed: data.fixed === true,
            };
        } catch (e) {
            return null;
        }
    }

    _writeLocationCache(loc) {
        try {
            GLib.file_set_contents(this._locationCachePath(), JSON.stringify({
                name: loc.name,
                lat: loc.lat,
                lon: loc.lon,
                ts: Math.floor(Date.now() / 1000),
            }));
        } catch (e) {}
    }

    _getConfiguredLocation() {
        /* Both schemas have stored the same tuple over the years: the first
         * element of the variant is the city name, the fourth holds the
         * coordinates in radians. A schema that is not installed simply
         * throws and the next one is tried. */
        for (const schema of ['org.gnome.shell.weather', 'org.gnome.Weather']) {
            try {
                const settings = new Gio.Settings({schema_id: schema});
                const locs = settings.get_value('locations').deepUnpack();
                if (!locs || locs.length === 0)
                    continue;
                const inner = locs[0][1];
                if (!inner || !inner[0])
                    continue;
                let lat = 43.36;
                let lon = -8.41;
                const coords = inner[3];
                if (coords && coords.length > 0) {
                    lat = coords[0][0] * 180 / Math.PI;
                    lon = coords[0][1] * 180 / Math.PI;
                }
                return {name: String(inner[0]), lat, lon};
            } catch (e) {}
        }
        return null;
    }

    _lookupLocationByIp(stale) {
        if (!this._soupSession)
            return;
        const session = this._soupSession;
        const msg = Soup.Message.new('GET', 'https://ipwho.is/');
        session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null, (_s, res) => {
            let loc = null;
            try {
                const bytes = session.send_and_read_finish(res);
                if (bytes && msg.get_status() === Soup.Status.OK) {
                    const data = JSON.parse(new TextDecoder().decode(bytes.get_data()));
                    const lat = Number(data?.latitude);
                    const lon = Number(data?.longitude);
                    if (data && data.success !== false &&
                        Number.isFinite(lat) && Number.isFinite(lon)) {
                        loc = {
                            name: String(data.city || data.region || ''),
                            lat,
                            lon,
                        };
                    }
                }
            } catch (e) {}
            if (!loc && stale)
                loc = {name: stale.name, lat: stale.lat, lon: stale.lon};
            if (!loc) {
                log('weather: the IP lookup failed, falling back to the mockup city');
                loc = {name: 'A Coruña', lat: 43.36, lon: -8.41};
            }
            if (loc.name && loc !== stale) {
                log(`weather: city from the IP geolocation: ${loc.name} (${loc.lat}, ${loc.lon})`);
                this._writeLocationCache(loc);
            }
            this._requestWeather(loc);
        });
    }

    _fetchWeather() {
        if (!this._soupSession) return;

        const configured = this._getConfiguredLocation();
        if (configured) {
            log(`weather: city from the desktop settings: ${configured.name}`);
            this._requestWeather(configured);
            return;
        }

        const cached = this._readLocationCache();
        const now = Math.floor(Date.now() / 1000);
        if (cached && (cached.fixed || now - cached.ts < 24 * 3600)) {
            log(`weather: city from the cache: ${cached.name}`);
            this._requestWeather(cached);
            return;
        }
        this._lookupLocationByIp(cached);
    }

    _requestWeather(loc) {
        if (!this._soupSession) return;
        const session = this._soupSession;
        /* `daily` + 10 days feeds both the forecast pod and its detail panel;
         * `precipitation_sum` is what turns into "None for 10d" on the compact
         * weather pod, and the current block adds the wind it prints under
         * it. One request, one payload. */
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code,wind_speed_10m&hourly=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&forecast_days=10&timezone=auto`;

        const msg = Soup.Message.new('GET', url);
        session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null, (_s, res) => {
            try {
                const bytes = session.send_and_read_finish(res);
                if (msg.get_status() === 200 && bytes) {
                    const data = JSON.parse(new TextDecoder().decode(bytes.get_data()));
                    data.cityName = loc.name;
                    this._weatherData = data;
                    this._refreshWeatherUI();
                }
            } catch (e) {}
        });
    }

    _getWeatherIconAndName(code) {
        if (code === 0) return {icon: 'weather-clear-symbolic', name: t('CLEAR_SKY')};
        if (code >= 1 && code <= 3) return {icon: 'weather-few-clouds-symbolic', name: t('FEW_CLOUDS')};
        if (code >= 45 && code <= 48) return {icon: 'weather-fog-symbolic', name: t('FOG')};
        if (code >= 51 && code <= 67) return {icon: 'weather-showers-symbolic', name: t('RAIN')};
        if (code >= 71 && code <= 77) return {icon: 'weather-snow-symbolic', name: t('SNOW')};
        if (code >= 80 && code <= 82) return {icon: 'weather-showers-symbolic', name: t('RAIN')};
        if (code >= 95) return {icon: 'weather-storm-symbolic', name: t('THUNDERSTORM')};
        return {icon: 'weather-overcast-symbolic', name: t('CLOUDY')};
    }

    _refreshWeatherUI() {
        if (!this._isAlive()) return;
        const data = this._weatherData;
        if (!data || !this._weatherMiniCard) return;

        const current = data.current || {};
        const cityName = data.cityName || '—';
        const code = current.weather_code ?? 0;
        const info = this._getWeatherIconAndName(code);
        const iconName = this._weatherIconName(code);
        const temp = current.temperature_2m != null ? Math.round(current.temperature_2m) : null;

        const daily = data.daily || {};
        const highs = daily.temperature_2m_max || [];
        const lows = daily.temperature_2m_min || [];
        const hi = highs.length ? Math.round(highs[0]) : null;
        const lo = lows.length ? Math.round(lows[0]) : null;
        const deg = v => (v == null || Number.isNaN(v) ? '--°' : `${v}°`);

        /* Compact pod */
        if (this._wmCity) this._wmCity.text = cityName;
        if (this._wmTemp) this._wmTemp.text = deg(temp);
        if (this._wmHi) this._wmHi.text = `↑${deg(hi)}`;
        if (this._wmLo) this._wmLo.text = `↓${deg(lo)}`;
        if (this._wmIcon) this._wmIcon.icon_name = iconName;

        let precipText = '—';
        const psum = daily.precipitation_sum || [];
        if (psum.length) {
            let total = 0;
            for (let i = 0; i < Math.min(psum.length, 10); i++)
                total += Number(psum[i]) || 0;
            precipText = total > 0.05 ? `${total.toFixed(1)} mm` : t('NONE_FOR_10D');
        }
        if (this._wmPrecip) this._wmPrecip.text = precipText;
        const wind = current.wind_speed_10m != null ? `${Math.round(current.wind_speed_10m)} km/h` : '—';
        if (this._wmWind) this._wmWind.text = wind;

        /* Tall pod */
        if (this._weatherCity) this._weatherCity.text = cityName;
        if (this._weatherTemp) this._weatherTemp.text = deg(temp);
        if (this._weatherCondName) this._weatherCondName.text = info.name;
        if (this._weatherHiLo) this._weatherHiLo.text = `H:${deg(hi)} L:${deg(lo)}`;
        if (this._weatherIcon) this._weatherIcon.icon_name = iconName;

        /* Hourly strip: the next six hours, one column each. */
        const hourly = data.hourly || {};
        if (this._forecastRow && hourly.temperature_2m) {
            this._forecastRow.destroy_all_children();
            const nowHour = GLib.DateTime.new_now_local().get_hour();
            for (let i = 1; i <= 6; i++) {
                const h = (nowHour + i) % 24;
                const hTemp = hourly.temperature_2m[h];
                const hCode = (hourly.weather_code || [])[h] ?? 0;
                const col = new St.BoxLayout({
                    orientation: Clutter.Orientation.VERTICAL,
                    style_class: 'mac-nc-hcol',
                    x_expand: true,
                });
                col.add_child(new St.Label({
                    text: this._hourLabel(h),
                    style_class: 'mac-nc-htime',
                }));
                col.add_child(icon(this._weatherIconName(hCode, h), 'mac-nc-hicon', 16));
                col.add_child(new St.Label({
                    text: hTemp != null ? `${Math.round(hTemp)}°` : '--°',
                    style_class: 'mac-nc-htemp',
                }));
                this._forecastRow.add_child(col);
            }
        }

        /* Five days, each with the bar of its low-to-high range on a shared
         * scale — the reference's forecast rows. */
        if (this._dailyBox) {
            this._dailyBox.destroy_all_children();
            const times = daily.time || [];
            const n = Math.min(times.length, 5);
            let gMin = Infinity;
            let gMax = -Infinity;
            for (let i = 0; i < n; i++) {
                const l = Number(lows[i]);
                const h = Number(highs[i]);
                if (!Number.isNaN(l)) gMin = Math.min(gMin, l);
                if (!Number.isNaN(h)) gMax = Math.max(gMax, h);
            }
            if (!Number.isFinite(gMin) || !Number.isFinite(gMax) || gMax - gMin < 1) {
                gMin = 0;
                gMax = 1;
            }
            const span = gMax - gMin;
            const BAR = 84;
            for (let i = 0; i < n; i++) {
                const loI = Number(lows[i]);
                const hiI = Number(highs[i]);
                const dCode = (daily.weather_code || [])[i] ?? 0;
                const row = new St.BoxLayout({
                    orientation: Clutter.Orientation.HORIZONTAL,
                    style_class: 'mac-nc-drow',
                    x_expand: true,
                });
                row.add_child(new St.Label({text: this._dayLabel(times[i]), style_class: 'mac-nc-dday'}));
                row.add_child(icon(this._weatherIconName(dCode, 12), 'mac-nc-dicon', 15));
                row.add_child(new St.Label({text: `${Math.round(loI)}°`, style_class: 'mac-nc-dlo'}));

                const bar = this._buildRangeBar((loI - gMin) / span, (hiI - loI) / span, BAR);
                row.add_child(bar);

                row.add_child(new St.Label({text: `${Math.round(hiI)}°`, style_class: 'mac-nc-dhi'}));
                this._dailyBox.add_child(row);
            }
        }
    }

    /* 6. Music Widget (Square) with Real Cover Art
     *
     * The disposition is the one of the Control Centre's media tile: the
     * artwork in the top-left corner, the title and the artist under it, and
     * the transport as a row of three plain glyphs centred in the width of the
     * pod (two elastic spacers split the leftover space in half). The glyphs
     * are the Apple's ones the Control Centre uses as well.
     *
     * The panel of this pod opens from its header only: the transport has its
     * own clicks, and a gesture on the whole card would swallow them. */
    _buildMusicCard() {
        const card = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-card mac-nc-square mac-nc-podcasts-card quick-toggle',
            reactive: true,
            x_expand: false,
        });

        const header = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-card-header',
            reactive: true,
        });
        header.add_child(icon('audio-x-generic-symbolic', 'mac-nc-mini-white', 12));
        header.add_child(new St.Label({
            text: t('MUSIC'),
            style_class: 'mac-nc-card-title-white',
        }));
        card.add_child(header);
        this._musicHeader = header;

        /* The artwork is the BACKGROUND of the box, not an icon inside it:
         * that is the only way St crops it with the rounded corners and keeps
         * it centred when the album art is not square. The Liquid Glass
         * override keeps the extension from wiping that background.
         *
         * It is reactive: clicking the picture opens the panel, and that is
         * the easiest target the pod has. */
        this._musicArt = new St.Widget({
            style_class: 'mac-nc-music-art',
            style: LG_OVERRIDE,
            /* Not reactive: the click has to reach the block that carries the
             * open-panel gesture, not stop on the picture. */
            reactive: false,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.START,
        });

        this._musicTitle = new St.Label({
            text: 'Pulsar Music',
            style_class: 'mac-nc-music-title',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._musicTitle.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._musicArtist = new St.Label({
            text: t('NO_MEDIA'),
            style_class: 'mac-nc-music-artist',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._musicArtist.clutter_text.ellipsize = Pango.EllipsizeMode.END;

        /* The cover and the name are one block, and that whole block opens the
         * panel: it is the easy target the pod was missing. */
        const area = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-music-area',
            x_expand: true,
            y_expand: true,
            y_align: Clutter.ActorAlign.START,
        });
        area.add_child(this._musicArt);
        area.add_child(this._musicTitle);
        area.add_child(this._musicArtist);
        card.add_child(area);
        this._musicArea = area;

        const comandi = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-music-controls',
            x_expand: true,
            y_expand: true,
            y_align: Clutter.ActorAlign.END,
        });
        const spazio = () => new St.Widget({x_expand: true});
        const trasporto = (nomeIcona, etichetta, classe, metodo) => {
            const b = new St.Button({
                style_class: 'mac-nc-music-btn',
                can_focus: true,
                reactive: true,
                child: icon(nomeIcona, classe, 16),
            });
            try {
                b.set_accessible_name(String(etichetta));
            } catch (e) {}
            b.connect('clicked', () => this._mprisCmd(metodo, false));
            return b;
        };
        this._musicPrev = trasporto('nc:rewind', t('PANEL_PREVIOUS'), 'mac-nc-music-icon', 'Previous');
        this._musicNext = trasporto('nc:forward', t('PANEL_NEXT'), 'mac-nc-music-icon', 'Next');
        this._playBtn = new St.Button({
            style_class: 'mac-nc-music-btn',
            can_focus: true,
            reactive: true,
        });
        this._playIcon = icon('nc:play', 'mac-nc-music-play-icon', 18);
        this._playBtn.set_child(this._playIcon);
        this._playBtn.connect('clicked', () => this._togglePlayback());
        comandi.add_child(spazio());
        comandi.add_child(this._musicPrev);
        comandi.add_child(this._playBtn);
        comandi.add_child(this._musicNext);
        comandi.add_child(spazio());
        card.add_child(comandi);
        this._musicControls = comandi;

        return card;
    }

    /* The album art, as a local path.
     *
     * A remote cover (some players hand out an http URL) is downloaded once
     * and cached: St cannot load an http image by itself. The Control Centre
     * does exactly the same, so both read the same file when they can. */
    _artPath(url, cb) {
        if (!url) {
            cb(null);
            return;
        }
        if (url.startsWith('file://')) {
            cb(decodeURIComponent(url.slice(7)));
            return;
        }
        if (!url.startsWith('http')) {
            cb(null);
            return;
        }
        const somma = GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, url, -1);
        const cache = GLib.build_filenamev([GLib.get_user_cache_dir(), `macos-nc-art-${somma}.jpg`]);
        if (GLib.file_test(cache, GLib.FileTest.EXISTS)) {
            cb(cache);
            return;
        }
        try {
            const session = new Soup.Session();
            const msg = Soup.Message.new('GET', url);
            session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null, (sess, res) => {
                try {
                    const bytes = sess.send_and_read_finish(res);
                    if (msg.get_status() !== Soup.Status.OK) {
                        cb(null);
                        return;
                    }
                    GLib.file_set_contents(cache, bytes.get_data());
                    cb(cache);
                } catch (e) {
                    cb(null);
                }
            });
        } catch (e) {
            cb(null);
        }
    }

    /* System volume, read and written through wpctl (PipeWire).
     *
     * The read is asynchronous: a synchronous spawn would block the shell's
     * main loop, and the drawer has to stay smooth. The two writes are cheap
     * and fire-and-forget, so they are spawned directly (wpctl exits at once).
     * Every call is guarded: on a system without wpctl the slider simply does
     * nothing instead of logging an error every tick. */
    _getVolume(cb) {
        let proc = null;
        try {
            proc = Gio.Subprocess.new(
                ['wpctl', 'get-volume', '@DEFAULT_AUDIO_SINK@'],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            cb(0, false);
            return;
        }
        proc.communicate_utf8_async(null, null, (p, res) => {
            try {
                const [, out] = p.communicate_utf8_finish(res);
                const m = /Volume:\s*([0-9.]+)/i.exec(out || '');
                const v = m ? Math.max(0, Math.min(1, parseFloat(m[1]))) : 0;
                cb(v, /\[MUTED\]/i.test(out || ''));
            } catch (e) {
                cb(0, false);
            }
        });
    }

    _setVolume(v) {
        try {
            Gio.Subprocess.new(
                ['wpctl', 'set-volume', '@DEFAULT_AUDIO_SINK@', String(v)],
                Gio.SubprocessFlags.NONE);
        } catch (e) {}
    }

    _toggleMute() {
        try {
            Gio.Subprocess.new(
                ['wpctl', 'set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle'],
                Gio.SubprocessFlags.NONE);
        } catch (e) {}
    }

    /* Paint the artwork of the closed pod. */
    _setMusicArt(url) {
        const box = this._musicArt;
        if (!box)
            return;
        if (!url) {
            try {
                box.set_style(LG_OVERRIDE);
            } catch (e) {}
            return;
        }
        this._artPath(url, path => {
            if (!path || !this._isAlive() || this._mprisArtUrl !== url)
                return;
            try {
                box.set_style(`${LG_OVERRIDE} background-image: url("file://${path}"); background-size: cover;`);
            } catch (e) {}
        });
    }

    _refreshMedia() {
        if (!this._isAlive()) return;
        findPlayer(busName => {
            // The callback may land after disable() destroyed the widgets.
            if (!this._isAlive()) return;
            if (!busName) {
                this._mprisPlayer = null;
                this._mprisPlaying = false;
                this._mprisTitle = null;
                this._mprisArtist = null;
                this._mprisArtUrl = '';
                this._mprisLength = 0;
                this._mprisPosition = 0;
                this._mprisPosTime = 0;
                if (this._musicTitle) this._musicTitle.text = 'Pulsar Music';
                if (this._musicArtist) this._musicArtist.text = t('NO_MEDIA');
                if (this._playIcon) this._playIcon.gicon = symbol('play');
                if (this._musicArt) this._setMusicArt('');
                return;
            }
            this._mprisPlayer = busName;

            Gio.DBus.session.call(busName, MPRIS_PATH, 'org.freedesktop.DBus.Properties',
                'GetAll', GLib.Variant.new('(s)', [PLAYER_IFACE]),
                GLib.VariantType.new('(a{sv})'), NONE, -1, null, (c, res) => {
                    try {
                        const props = c.call_finish(res).deepUnpack()[0];
                        const status = props['PlaybackStatus']?.deepUnpack() ?? 'Stopped';
                        const meta = props['Metadata']?.deepUnpack() ?? {};
                        const title = meta['xesam:title']?.deepUnpack() ?? 'Pulsar Music';
                        const artist = meta['xesam:artist']?.deepUnpack()?.[0] ?? meta['xesam:albumArtist']?.deepUnpack()?.[0] ?? 'Pulsar OS';
                        const artUrl = meta['mpris:artUrl']?.deepUnpack() ?? '';
                        const length = Number(meta['mpris:length']?.deepUnpack() ?? 0);
                        const position = Number(props['Position']?.deepUnpack() ?? 0);
                        /* The shuffle and the repeat of the phone's player. A
                         * player that does not expose them at all must not
                         * reset the choice we just made from the panel. */
                        const hasShuffle = props['Shuffle'] !== undefined;
                        const hasLoop = props['LoopStatus'] !== undefined;
                        const shuffle = !!props['Shuffle']?.deepUnpack();
                        const loop = String(props['LoopStatus']?.deepUnpack() ?? 'None');

                        this._mprisPlaying = (status === 'Playing');
                        /* The artwork is only repainted when the track changes:
                         * rebuilding it on every poll tick would be a busy loop. */
                        const artePrima = this._mprisArtUrl;
                        /* Kept for the music panel: the card writes them into
                         * its labels, the panel reads them here. */
                        this._mprisTitle = title;
                        this._mprisArtist = artist;
                        this._mprisArtUrl = artUrl;
                        this._mprisLength = Number.isFinite(length) ? length : 0;
                        /* Just after a seek the player can still answer with
                         * the old position for a moment: keeping our own value
                         * stops the bar from jumping back under the finger. */
                        const dopoSeek = this._mprisSeekTime &&
                            (GLib.get_monotonic_time() - this._mprisSeekTime) < 700000;
                        if (!dopoSeek) {
                            this._mprisPosition = Number.isFinite(position) ? position : 0;
                            this._mprisPosTime = GLib.get_monotonic_time();
                        }
                        if (hasShuffle)
                            this._mprisShuffle = shuffle;
                        if (hasLoop)
                            this._mprisLoop = loop;
                        if (this._musicTitle) this._musicTitle.text = title;
                        if (this._musicArtist) this._musicArtist.text = artist;
                        if (this._playIcon) {
                            this._playIcon.gicon = symbol(this._mprisPlaying ? 'pause' : 'play');
                        }

                        if (artUrl !== artePrima && this._musicArt)
                            this._setMusicArt(artUrl);
                    } catch (e) {}
                });
        });
    }

    /* MPRIS transport. PlayPause is the card's play button; Next/Previous come
     * from the music panel. With no player running, play launches one. */
    _mprisCmd(method, lancioSeAssente) {
        if (!this._mprisPlayer) {
            if (lancioSeAssente)
                launch(['rhythmbox', 'spotify', 'amberol', 'elisa']);
            return;
        }
        try {
            Gio.DBus.session.call(this._mprisPlayer, MPRIS_PATH, PLAYER_IFACE, method,
                null, null, NONE, -1, null, () => this._refreshMedia());
        } catch (e) {}
    }

    _togglePlayback() {
        this._mprisCmd('PlayPause', true);
    }

    /* Write an MPRIS property. The shuffle and the repeat are properties, not
     * methods: they live on org.freedesktop.DBus.Properties.Set, with the
     * interface name in the message itself (ssv). Sending Set to the Player
     * interface — as this did before — made the bus answer UnknownMethod and
     * the buttons looked dead on every player. */
    _mprisSetProp(nome, valore) {
        if (!this._mprisPlayer)
            return;
        debug(`MPRIS Set ${nome} on ${this._mprisPlayer}`);
        try {
            Gio.DBus.session.call(this._mprisPlayer, MPRIS_PATH,
                'org.freedesktop.DBus.Properties', 'Set',
                GLib.Variant.new('(ssv)', [PLAYER_IFACE, nome, valore]),
                null, NONE, -1, null, (c, r) => {
                    try {
                        c.call_finish(r);
                    } catch (e) {
                        debug(`MPRIS Set ${nome} failed: ${e.message}`);
                    }
                    this._refreshMedia();
                });
        } catch (e) {
            debug(`MPRIS Set ${nome} could not be sent: ${e.message}`);
        }
    }

    /* Where the track is right now, not where it was at the last poll: the
     * poll is coarse and the line has to be at the right second. */
    _posizioneOra() {
        let posizione = Number(this._mprisPosition) || 0;
        if (this._mprisPlaying && this._mprisPosTime) {
            const trascorso = GLib.get_monotonic_time() - this._mprisPosTime;
            if (trascorso > 0)
                posizione += trascorso;
        }
        const lunghezza = Number(this._mprisLength) || 0;
        if (lunghezza > 0)
            posizione = Math.min(posizione, lunghezza);
        return Math.max(0, posizione);
    }

    /* Jump to a fraction of the track (0..1). MPRIS only offers a relative
     * Seek in microseconds, so the offset is computed from the position we
     * know. The local position is moved at once: the next GetAll can still
     * return the old value for a moment, and the bar would jump back. */
    _seekTo(frazione) {
        if (!this._mprisPlayer)
            return;
        const lunghezza = Number(this._mprisLength) || 0;
        if (lunghezza <= 0)
            return;
        const f = Math.max(0, Math.min(1, Number(frazione) || 0));
        const destinazione = Math.round(lunghezza * f);
        const delta = destinazione - Math.round(this._posizioneOra());
        debug(`seek -> ${Math.round(destinazione / 1e6)}s (${delta >= 0 ? '+' : ''}${Math.round(delta / 1e6)}s)`);
        try {
            Gio.DBus.session.call(this._mprisPlayer, MPRIS_PATH, PLAYER_IFACE,
                'Seek', GLib.Variant.new('(x)', [delta]), null,
                NONE, -1, null, (c, r) => {
                    try {
                        c.call_finish(r);
                    } catch (e) {
                        debug(`seek failed: ${e.message}`);
                    }
                    this._mprisPosition = destinazione;
                    this._mprisPosTime = GLib.get_monotonic_time();
                    this._mprisSeekTime = this._mprisPosTime;
                    this._refreshMedia();
                });
        } catch (e) {}
    }

    /* Bring the player to the front. MPRIS has Raise() for exactly this, and
     * Sidra answers with CanRaise=true. If the call is refused (or no player
     * is on the bus) the player's desktop entry is started instead: Sidra is
     * called "sidra.desktop" (its MPRIS DesktopEntry), so it is the real app
     * that opens, not a look-alike. */
    _mprisRaise() {
        if (!this._mprisPlayer) {
            this._launchPlayer();
            return;
        }
        try {
            Gio.DBus.session.call(this._mprisPlayer, MPRIS_PATH,
                'org.mpris.MediaPlayer2', 'Raise', null, null,
                NONE, -1, null, (c, r) => {
                    try {
                        c.call_finish(r);
                        debug(`raise ok: ${this._mprisPlayer}`);
                    } catch (e) {
                        debug(`raise failed: ${e.message}`);
                        this._launchPlayer();
                    }
                });
        } catch (e) {
            this._launchPlayer();
        }
    }

    _launchPlayer() {
        for (const id of ['sidra.desktop', 'com.apple.android.music.desktop']) {
            try {
                const app = Gio.DesktopAppInfo.new(id);
                if (app) {
                    app.launch([], null);
                    return;
                }
            } catch (e) {}
        }
        launch(['sidra', 'gnome-music', 'spotify', 'rhythmbox', 'amberol', 'elisa']);
    }

    /* The new state is written here *before* the call on purpose: many players
     * expose Shuffle and LoopStatus but ignore the write, and without a local
     * state the button would look dead (and the next click would send the same
     * value again). _refreshMedia() only overwrites these when the player
     * actually reports the property. */
    _impostaShuffle(v) {
        this._mprisShuffle = !!v;
        debug(`shuffle -> ${this._mprisShuffle ? 'on' : 'off'} (player ${this._mprisPlayer || 'none'})`);
        this._mprisSetProp('Shuffle', new GLib.Variant('b', !!v));
    }

    /* The repeat cycles like the phone's: none, all, one. */
    _mprisRepeat() {
        const ordine = ['None', 'Playlist', 'Track'];
        const i = ordine.indexOf(this._mprisLoop || 'None');
        const prossimo = ordine[(i + 1) % ordine.length];
        this._mprisLoop = prossimo;
        debug(`loop -> ${prossimo} (player ${this._mprisPlayer || 'none'})`);
        this._mprisSetProp('LoopStatus', new GLib.Variant('s', prossimo));
    }

    /* 7. Battery Widget (Square) */
    _buildBatteryCard() {
        const card = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-card mac-nc-square mac-nc-battery-card quick-toggle',
            reactive: true,
            x_expand: false,
        });

        const header = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-card-header',
        });
        header.add_child(icon('battery-good-symbolic', 'mac-nc-battery-icon', 14));
        header.add_child(new St.Label({
            text: t('BATTERY'),
            style_class: 'mac-nc-card-title',
        }));
        card.add_child(header);

        this._batteryList = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-battery-list',
            x_expand: true,
            y_expand: true,
        });
        card.add_child(this._batteryList);
        return card;
    }

    /* 8. World Clock (Wide Card) */
    _buildWorldClockCard() {
        const card = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mac-nc-card mac-nc-wide mac-nc-worldclock-card quick-toggle',
            reactive: true,
            x_expand: true,
        });

        const header = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-card-header',
        });
        header.add_child(icon('preferences-system-time-symbolic', 'mac-nc-worldclock-icon', 14));
        header.add_child(new St.Label({
            text: t('WORLD_CLOCK'),
            style_class: 'mac-nc-card-title',
        }));
        card.add_child(header);

        this._clocksRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style_class: 'mac-nc-clocks-row',
            x_expand: true,
        });
        card.add_child(this._clocksRow);
        return card;
    }

    _refreshWorldClocks() {
        if (!this._isAlive()) return;
        if (!this._clocksRow) return;
        this._clocksRow.destroy_all_children();

        const cities = CITY_LIST;

        this._clockLabels = [];
        const localNow = GLib.DateTime.new_now_local();

        for (const city of cities) {
            const tz = GLib.TimeZone.new_identifier(city.tz) || GLib.TimeZone.new_utc();
            const cityTime = localNow.to_timezone(tz);

            const col = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                style_class: 'mac-nc-clock-col',
                x_expand: true,
            });

            col.add_child(new St.Label({
                text: city.name,
                style_class: 'mac-nc-clock-city',
            }));

            const diffHours = Math.round((cityTime.to_unix() - localNow.to_unix()) / 3600);
            let diffText = t('SAME_TIME');
            if (diffHours > 0) diffText = t('AHEAD', diffHours);
            else if (diffHours < 0) diffText = t('BEHIND', Math.abs(diffHours));

            col.add_child(new St.Label({
                text: diffText,
                style_class: 'mac-nc-clock-offset',
            }));

            const timeLabel = new St.Label({
                text: cityTime.format('%H:%M') || '12:00',
                style_class: 'mac-nc-clock-time',
            });
            this._clockLabels.push({label: timeLabel, tz});
            col.add_child(timeLabel);

            this._clocksRow.add_child(col);
        }
    }

    _updateLiveClocks() {
        if (!this._isAlive()) return;
        if (!this._clockLabels) return;
        const localNow = GLib.DateTime.new_now_local();
        for (const item of this._clockLabels) {
            const cityTime = localNow.to_timezone(item.tz);
            item.label.text = cityTime.format('%H:%M') || '12:00';
        }
    }
}
