# 03 — The 17 extensions

All of them are vendored under `extensions/installed/<uuid>/` — the exact code that
was running, including local patches. `extensions/extensions.txt` is the enable
list `install.sh` applies.

| # | uuid | Name / version | Origin | Role in the look |
|---|---|---|---|---|
| 1 | `user-theme@gnome-shell-extensions.gcampax.github.com` | User Themes 79 | GNOME | lets a shell theme from `~/.themes` load at all |
| 2 | `blur-my-shell@aunetx` | Blur my Shell 80 | EGO | frosted backdrop for panel, overview, popups, apps |
| 3 | `liquid-glass@thinkingcoding1231.gmail.com` | Liquid Glass | [ryohsuke1231](https://github.com/ryohsuke1231/liquid-glass) | the refractive glass on dock, menus, notifications, OSD and app windows |
| 4 | `dash2dock-motion@unmade.space` | Dash2Dock Motion | [Unmade760](https://github.com/Unmade760/dash2dock-motion) | the dock: magnification, autohide, trash, running dots |
| 5 | `lintel@topbar` | Lintel | [eliotBenitez](https://github.com/eliotBenitez/lintel) | macOS-style panel, clock placement, Control Center mode |
| 6 | `just-perfection-desktop@just-perfection` | Just Perfection 38 | EGO | removes GNOME leftovers (Activities button, app menu, dash) |
| 7 | `macos-control-centre-lg@pulsar.local` | Pulsar CC 27 | this repo | macOS Control Center grid + Night Shift/Display/Sound/Microphone sliders |
| 8 | `macos-notification-center@pulsar.local` | macOS Notification Center | this repo | the drawer the clock opens: clock, weather, calendar, forecast, music, battery pods |
| 9 | `sysmon@pulsar.local` | SysMon Bar 5 | this repo | six-module bar widget (temp+fan, net, power, GPU, CPU, RAM) + Wi-Fi/volume/battery cluster |
| 10 | `cc-single@pulsar.local` | Single Control Center 1 | this repo | collapses GNOME's Quick Settings glyph into one Control Center button |
| 11 | `appmenu@ChathurangaBW.github.io` | AppMenu 15 | [ChathurangaBW](https://github.com/ChathurangaBW/AppMenu) | the Apple logo + focused app's menu in the panel |
| 12 | `appindicatorsupport@rgcjonas.gmail.com` | AppIndicator Support 66 | EGO | tray icons for background apps (KeePassXC, Telegram, Steam) |
| 13 | `monitor@astraext.github.io` | Astra Monitor 62 | [AstraExt](https://github.com/AstraExt/astra-monitor) | secondary system monitor; its headers are switched off here |
| 14 | `CoverflowAltTab@palatis.blogspot.com` | Coverflow Alt-Tab 88 | EGO | macOS-style window switcher |
| 15 | `compiz-alike-magic-lamp-effect@hermes83.github.com` | Compiz alike magic lamp 25 | EGO | the genie minimise/restore animation |
| 16 | `alcatraz@saikatnjm.github.io` | Alcatraz | [saikatnjm](https://github.com/saikatnjm/alcatraz) | app-launch UI |
| 17 | `spotlight@nin` | Spotlight 15 (2026.15) | [itsnin](https://github.com/itsnin/spotlight) | `Ctrl+Space` launcher: apps, files, calculator, system actions, settings panels |

Four of them (`@pulsar.local`) plus the SysMon bar are local work — they exist
nowhere upstream, which is why the code is committed rather than fetched.

## How they interact (read this before changing one)

- **The dock has two layers and they are not interchangeable.** Dock2Dock Motion
  draws the geometry and the icons; `liquid-glass` paints the slab
  (`enable-dock-glass=true`, `dock-corner-radius=24`, `dock-saturation=1.5`,
  `dock-glass-expand=3`). Blur my Shell's own dock blur is **off**
  (`blur-my-shell/dash-to-dock/blur=false`) precisely so the two do not fight.
  Turning on the BMS dock blur will not "add" to the glass; it will put a second
  frosted layer behind it.
- **The dock's tint comes from Dock2Dock Motion, not from CSS.**
  `transparency-mode='FIXED'` + `custom-background-color=true` +
  `background-color='rgb(26,26,30)'` + `background-opacity=0.0`. In `DEFAULT` or
  `DYNAMIC` mode the extension assigns a colour with no alpha and the dock goes
  opaque.
- **`lintel/control-center-mode='native'`.** In `native` the panel button opens
  GNOME's own Quick Settings, which `macos-control-centre-lg` then strips and
  refills with the macOS grid (`macos-control-centre-lg/layout`). Switching Lintel
  to `custom` swaps in Lintel's own popup instead and the grid disappears.
- **`cc-single` must enable after `macos-control-centre-lg`** on the source
  machine's ordering: the CC finds its button in the panel's right box at *its*
  enable time. If the order flips, the hide and the tight inset silently no-op and
  you get two Control Center glyphs.
- **`enable-menu-glass=false` but `enable-extra-menu-glass=true`.** The date menu /
  notification drawer paints its own glass, so the global menu profile stays off;
  the popups in `detected-extra-menus` (appmenu, sysmon modules, appindicator) get
  glassed individually.
- **Liquid Glass app glass is on for every window**
  (`enable-application-glass=true`, `application-glass-all-windows=true`,
  `application-content-opacity=0.85`). That is the "everything is slightly
  translucent" look. `application-content-opacity` is the single knob: 0.96 makes
  windows nearly opaque, 1.0 kills the effect.

## Settings that define the look

### liquid-glass (110 keys)

| Key | Value | Effect |
|---|---|---|
| `enable-dock-glass` | `true` | the dock slab |
| `enable-application-glass` / `application-glass-all-windows` | `true` / `true` | glass behind every window |
| `application-content-opacity` | `0.85` | how opaque app content is over the blur |
| `enable-extra-menu-glass` | `true` | glazes the popups listed in `detected-extra-menus` |
| `enable-menu-glass` | `false` | the date menu paints its own |
| `enable-quick-settings-glass` | `true` | Control Center tiles |
| `enable-notification-glass` / `enable-osd-glass` | `true` | notification cards, volume/brightness OSD |
| `dock-blur-radius` / `dock-corner-radius` / `dock-saturation` | `10` / `24` / `1.5` | dock material |
| `glass-ior` / `glass-rim-width` / `glass-displacement-scale` | `2.02` / `4.8` / `188.4` | the refraction shader |
| `menu-spring-*`, `quick-settings-spring-*` | stiffness 120, damping 22 | spring animation on open |

### dash2dock-motion (31 keys)

| Key | Value |
|---|---|
| `dock-position` / `dock-fixed` | `BOTTOM` / `false` (intellihide — hides behind a maximised window) |
| `icon-size-fixed` / `dash-max-icon-size` | `true` / `53` |
| `magnify-max-scale` / `magnify-effect-width` | `1.42` / `413` |
| `transparency-mode` | `FIXED` |
| `background-opacity` / `background-color` | `0.0` / `rgb(26,26,30)` |
| `running-indicator-style` | `DOT` |
| `show-trash` / `show-favorites` | `true` / `true` |
| `edge-distance` / `height-fraction` | `-4` / `1.0` |
| `preferred-monitor-by-connector` | `eDP-1` |

### blur-my-shell (panel + 10 sub-profiles)

| Section | Key values |
|---|---|
| `panel` | `blur=true`, `pipeline='pipeline_migrated_dynamic_blur_2'`, `corner-radius=0` |
| `dash-to-dock` | `blur=false` — liquid-glass owns the dock |
| `popup` | `blur=true`, `blur-quick-settings=true`, `style-popup=2`, `screenshot-corner-radius=36` |
| `overview` | `blur=true`, `pipeline='pipeline_liquid_glass'`, `style-components=2` |
| `applications` | `blur=true`, `pipeline='pipeline_liquid_glass'`, `opacity=255` |
| `appfolder`, `lockscreen`, `screenshot`, `window-list`, `coverflow-alt-tab` | single pipeline each |

### just-perfection (56 keys)

`panel-size=30`, `panel-button-padding-size=0`, `dash-icon-size=16`,
`activities-button=false`, `show-apps-button=false`, `dash=false`,
`window-picker-icon=false`, `workspace-switcher-should-show=false`,
`notification-banner-position=1`, `quick-settings-*=true`, `theme=true`.

### lintel (21 keys)

`appearance='translucent'`, `control-center-mode='native'`,
`clock-on-right=true`, `clock-date-mode='when-space-allows'`, `panel-height=5`,
`overview-mode='transparent'`, `notification-center-enabled=false` (the
`macos-notification-center` extension owns the clock's drawer),
`control-center-controls=['wifi','network','media','bluetooth','airdrop',
'stage-manager','screen-mirroring','dark-mode','focus','display','sound',
'night-light','screenshot','airplane','microphone','power-mode']`,
`weather-location` → city for the widget.

### macos-control-centre-lg (grid layout)

`macos-control-centre-lg/layout` is one JSON string: a 4-column grid —
`wifi`(2x1) `media`(2x1) / `bluetooth`(2x1) / `night`(2x1) `dark`(1x1) `shot`(1x1) /
`focus`(2x1) / `flyplay`(2x1) / `display`(4x1) / `sound`(4x1) / `mic`(4x1).
Edit it in the extension's preferences, not by hand.

### appmenu (8 keys)

`menu-icon='apple-logo'`, `show-os-icon=true`, `icon-size=15`,
`use-real-menus=true`, `lock-to-focused-app=true`.

### sysmon (7 keys)

`monochrome-mode=true`, `refresh-interval=1`, `show-cpu=true`, `show-ram=true`,
`show-swap=true`, `show-gpu=false`, `show-network=false`.

### The rest

- `monitor@astraext`: headers off (`*-header-show=false`), dark theme,
  `profiles` JSON carries this machine's sensor paths — expect to re-pick sensors
  on other hardware.
- `appindicatorsupport`: `icon-opacity=240`, `icon-size=0` (theme default).
- `CoverflowAltTab`: `switcher-background-color=(1,1,1)`.
- `compiz-alike-magic-lamp-effect`: `effect='default'`, `duration=500`,
  `x-tiles=15`, `y-tiles=20`.
- `user-theme`: `name='WhiteSur-Dark'` — the one key that makes the shell theme
  load.
- `alcatraz`, `cc-single`, `macos-notification-center`, `sysmon`: no GSettings
  schema; their configuration lives in their own JS/CSS.

## Loading behaviour (the reason install.sh says "log out")

Extension JavaScript is cached for the life of the shell process. On Wayland there
is no `Alt+F2 r`; `gnome-extensions disable/enable` re-runs the old module. dconf
values and `stylesheet.css` **do** apply live, everything else needs a logout.
