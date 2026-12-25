# 02 — Settings reference

`dconf/desktop-theme.ini` holds **487 keys in 45 sections**. It is a normal dconf
keyfile: `dconf load / < dconf/desktop-theme.ini` applies all of it at once, and
`dconf dump /` produces the same shape back.

Section paths in the file are absolute (`[org/gnome/desktop/interface]`), which is
what `dconf load /` expects. A sub-path dumped on its own comes back as `[/]` —
`scripts/capture.sh` rewrites those headers, which is the one non-obvious part of
capturing a dconf tree.

## Desktop sections

| Section | What it sets here | Notable values |
|---|---|---|
| `org/gnome/desktop/interface` | theme names, fonts, colour scheme, key theme, cursor | `gtk-theme='WhiteSur-Dark'`, `icon-theme='MacTahoe-Glass'`, `cursor-theme='MacTahoe-light'`, `font-name='Inter 11'`, `gtk-key-theme='Mac'`, `color-scheme='prefer-dark'`, `accent-color='slate'`, `toolbar-style='text'`, `show-battery-percentage=true`, `enable-hot-corners=false`, `font-antialiasing='grayscale'` |
| `org/gnome/desktop/wm/preferences` | title bar and window buttons | `button-layout='close,minimize,maximize:'` (traffic lights on the left), `titlebar-font='Inter Bold 11'`, `theme='WhiteSur-Dark'` (Metacity, for X11 windows without CSD) |
| `org/gnome/desktop/wm/keybindings` | window actions | `close=['<Control>q']` |
| `org/gnome/desktop/background` | wallpaper | `picture-options='zoom'`, `color-shading-type='solid'`, `picture-uri` / `picture-uri-dark` → **placeholder**, resolved by `install.sh` |
| `org/gnome/desktop/calendar` | calendar | `show-weekdate=true` |
| `org/gnome/desktop/input-sources` | keyboard layouts | `sources=[('xkb','us')]` |
| `org/gnome/desktop/peripherals/keyboard` | keyboard | `numlock-state=true` |
| `org/gnome/desktop/peripherals/mouse` | mouse | `accel-profile='default'`, `speed=0.053` |
| `org/gnome/desktop/peripherals/touchpad` | touchpad | `two-finger-scrolling-enabled=true` (macOS behaviour), `speed=0.267` |
| `org/gnome/desktop/screensaver` | lock screen | same wallpaper as the desktop |
| `org/gnome/desktop/session` | idle | `idle-delay=0` (never blank) |
| `org/gnome/desktop/sound` | system sounds | `event-sounds=false`, `theme-name='__custom'` |
| `org/gnome/desktop/notifications` | banners | `show-banners=false` — the macOS drawer in this setup replaces them |
| `org/gnome/mutter` | window manager | `workspaces-only-on-primary=true` |
| `org/gnome/shell` | shell | `enabled-extensions` (17 uuids, see below), `disabled-extensions=@as []`, `favorite-apps` (18 entries, the dock order), `last-selected-power-profile='performance'`, `app-picker-layout` (app-grid arrangement), `disable-user-extensions=false` |
| `org/gnome/shell/keybindings` | shell keys | `screenshot=['<Control>p']`, `toggle-message-tray=['<Super>m']` |
| `org/gnome/settings-daemon/plugins/color` | Night Light | `night-light-enabled=true`, `night-light-temperature=4288`, schedule 23:00→11:00 |
| `org/gnome/settings-daemon/plugins/media-keys` | media keys | `volume-up/down=['<Control>Up/Down']`, `screensaver=['<Control>l']`, `control-center=['<Shift><Control>s']`, three custom bindings (`<Super>space` → ulauncher, two Zoom hotkey bridges) |
| `org/gnome/settings-daemon/plugins/power` | power | `sleep-inactive-ac-type='nothing'`, `sleep-inactive-battery-type='nothing'`, `idle-dim=false` |

## Extension sections

Everything under `org/gnome/shell/extensions/` belongs to one of the 17 installed
extensions. Per-extension purpose and the keys that matter are in
[03-extensions.md](03-extensions.md). The full key list is in the keyfile; the
largest sections are:

| Section | Keys | Notes |
|---|---|---|
| `liquid-glass` | 110 | every profile: blur radius, corner radius, tint, refraction, spring animation |
| `astra-monitor` | 92 | includes a 12 KB `profiles` JSON blob — hardware sensor paths, so it is machine-specific |
| `just-perfection` | 56 | which shell elements exist at all |
| `dash2dock-motion` | 31 | dock geometry, magnification, transparency mode |
| `lintel` | 21 | panel appearance, Control Center mode, widget list |
| `blur-my-shell` (+ 10 sub-sections) | 70 | one pipeline per surface |
| `sysmon` | 7 | which modules the bar shows |
| `user-theme` | 1 | `name='WhiteSur-Dark'` |

## Two keys worth understanding before you change anything

**`enabled-extensions` is a whitelist, and it drifts.** The source machine had 30
uuids for the 16 extensions installed at the time; the 14 extras pointed at
directories that no longer existed and failed silently at login. The shipped file
lists only the extensions that exist
that exist. The original list, for reference:

```
compiz-alike-magic-lamp-effect@hermes83.github.com, CoverflowAltTab@palatis.blogspot.com,
glassygnome@emiapwil, logomenu@aryan_k, openbar@neuromorph,
argos@pew.worldwidemann.com, quick-settings-tweaks@qwreey,
freon@UshakovVasilii_Github.yahoo.com, appmenu@ChathurangaBW.github.io,
macos-dock@vinnytherobot.github.io, mbpbat@prithvivishak.gmail.com,
monitor@astraext.github.io, colorful-battery-indicator@aneruam,
battery-power-mode-indicator@nirmaladvani.github.com,
speed-meter@mojahid.lunecode.com, sysmonitor@talhasiddique7,
just-perfection-desktop@just-perfection, vitalsWidget@ctrln3rd.github.com,
appindicatorsupport@rgcjonas.gmail.com, sysmon@pulsar.local, cc-single@pulsar.local,
lintel@topbar, user-theme@gnome-shell-extensions.gcampax.github.com,
macos-control-centre@pulsar.local, blur-my-shell@aunetx, alcatraz@saikatnjm.github.io,
liquid-glass@thinkingcoding1231.gmail.com, macos-notification-center@pulsar.local,
dash2dock-motion@unmade.space, macos-control-centre-lg@pulsar.local
```

**One personal value is included on purpose.** `lintel`'s `weather-location` is
the city the weather widget was configured for. It is city-level only, and without
it that widget renders empty. Change it in Lintel's preferences if you are not in
the same place.

## What was left out of the snapshot

Sections that exist in a full `dconf dump /` but describe *application state*
rather than the desktop, and are therefore not in the keyfile:

`org/gnome/calculator` (history tape) · `org/gnome/evolution*` (mail/calendar
accounts) · `org/gnome/nm-applet/eap/*` (WiFi profiles) · `org/gnome/shotwell` ·
`org/gnome/file-roller` · `org/gnome/gnome-system-monitor` ·
`org/gnome/TextEditor`, `org/gnome/Totem`, `org/gnome/clocks/state`,
`org/gnome/control-center` window state · `org/gnome/portal/filechooser/*` ·
`org/gtk/settings/file-chooser` · `org/gnome/desktop/notifications/application/*`
(per-app rules) · `org/gnome/desktop/app-folders` (SuSE/Pardus leftovers) ·
`org/gnome/shell` `command-history`, `looking-glass-history`,
`welcome-dialog-last-shown-version` · `org/gnome/shell/weather`,
`org/gnome/shell/world-clocks` (saved locations) · `apps/seahorse`,
`ca/desrt/dconf-editor` · every section belonging to an extension that is no
longer installed (`dash-to-panel`, `dash2dock-lite`, `freon`, `openbar`,
`quick-settings-tweaks`, `speed-meter`, `vitals`, `vitalswidget`, `macosdock`,
`Logo-menu`, `battery-power-mode-indicator`, `pulsar-os-global-menu`, …).

A full raw dump is still written by `scripts/capture.sh` — to
`~/.local/share/macos-gnome-dotfiles/`, outside the repo, last 10 kept.
